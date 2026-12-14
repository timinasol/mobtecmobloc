import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { apenasDigitos, mascaraCartao, mascaraValidadeCartao } from '@mobloc/shared';
import { Alert, Linking, Pressable, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Botao, Campo, Card, Carregando, Selo, Tela, Titulo, s } from '@/components/ui';
import { api } from '@/lib/api';
import { useAcao, useGet } from '@/lib/hooks';
import { tokenizarCartao } from '@/lib/pagarme';
import { useRealtime } from '@/lib/realtime';
import { status } from '@/lib/status';
import { brl, cores, data, dataHora } from '@/lib/theme';
import type { Fatura } from '../(tabs)/pagamentos';

type Metodo = 'PIX' | 'CARTAO' | 'BOLETO';

export default function Pagamento() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const lista = useGet<Fatura[]>('/me/pagamentos');
  const cfg = useGet<{ provider: string; publicKey: string | null; pagamentoOnline?: boolean }>('/pagamentos/config-publica');
  const cartoes = useGet<Array<{ id: string; bandeira: string | null; ultimos4: string | null }>>('/me/cartoes');
  const [metodo, setMetodo] = useState<Metodo>('PIX');
  const [cartao, setCartao] = useState({ numero: '', nome: '', validade: '', cvv: '', salvar: true });
  const [cartaoId, setCartaoId] = useState<string | null>(null);
  const f = lista.data?.find((x) => x.id === id);
  // Confirmação do PIX chega em tempo real (webhook do gateway → API → Socket.IO).
  useRealtime<{ pagamentoId: string }>('pagamento:confirmado', useCallback((e) => {
    if (e.pagamentoId === id) {
      void lista.refetch();
      Alert.alert('Pagamento confirmado ✅', 'Obrigado!');
    }
  }, [id, lista]));

  const cobrar = useAcao(async () => {
    if (metodo !== 'CARTAO') return api<Fatura>(`/pagamentos/${id}/cobrar`, { method: 'POST', body: { metodo } });
    if (cartaoId) return api<Fatura>(`/pagamentos/${id}/cobrar`, { method: 'POST', body: { metodo, cartaoId } });
    if (!cfg.data?.publicKey && cfg.data?.provider !== 'mock') throw new Error('Pagamento com cartão indisponível no momento.');
    const cardToken = cfg.data?.provider === 'mock' ? `tok_mock_${cartao.numero.slice(-4)}` : await tokenizarCartao(cfg.data!.publicKey!, cartao);
    return api<Fatura>(`/pagamentos/${id}/cobrar`, { method: 'POST', body: { metodo, cardToken, salvarCartao: cartao.salvar } });
  }, { onSucesso: (r) => { void lista.refetch(); if (r.status === 'PAGO') Alert.alert('Pagamento aprovado ✅', 'Obrigado!'); } });

  if (!f || cfg.isLoading) return <Carregando />;
  const pago = f.status === 'PAGO';
  // Sem gateway real a empresa recebe no balcão; o app não gera cobrança simulada.
  const online = cfg.data?.pagamentoOnline !== false;
  return (
    <Tela>
      <Titulo sub={f.descricao ?? f.tipo}>{brl(f.valorCentavos)}</Titulo>
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={s.sub}>Vencimento {data(f.vencimento)}</Text>
          <Selo texto={status(f.status)[0]} cor={status(f.status)[1]} />
        </View>
        {pago && <Text style={[s.valor, { color: cores.verde, marginTop: 8 }]}>Pago em {dataHora(f.pagoEm)}</Text>}
      </Card>

      {!pago && !online && (
        <Card>
          <Text style={s.valor}>Pague na loja Mobloc</Text>
          <Text style={[s.sub, { marginTop: 6 }]}>O pagamento pelo app ainda não está disponível. Pague no balcão; assim que a equipe registrar, esta fatura aparece como paga aqui.</Text>
          <Botao titulo="Falar com a central" variante="secundario" onPress={() => router.push('/(app)/(tabs)/suporte')} />
        </Card>
      )}

      {!pago && online && (
        <>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
            {(['PIX', 'CARTAO', 'BOLETO'] as const).map((m) => (
              <Pressable key={m} onPress={() => setMetodo(m)} style={{ flex: 1, padding: 12, borderRadius: 12, backgroundColor: metodo === m ? cores.azul : cores.branco, borderWidth: 1, borderColor: cores.borda }}>
                <Text style={{ textAlign: 'center', fontWeight: '600', color: metodo === m ? cores.branco : cores.navy }}>{m === 'CARTAO' ? 'Cartão' : m === 'BOLETO' ? 'Boleto' : 'PIX'}</Text>
              </Pressable>
            ))}
          </View>

          {metodo === 'PIX' && f.pixQrCode && f.metodo === 'PIX' ? (
            <Card style={{ alignItems: 'center' }}>
              <QRCode value={f.pixQrCode} size={210} />
              <Text style={[s.sub, { marginTop: 10 }]}>Válido até {dataHora(f.cobrancaExpiraEm)}</Text>
              <Botao titulo="Copiar código PIX" variante="secundario" style={{ alignSelf: 'stretch' }} onPress={async () => { await Clipboard.setStringAsync(f.pixQrCode!); Alert.alert('Copiado!', 'Cole no app do seu banco.'); }} />
              <Text style={[s.sub, { textAlign: 'center' }]}>A confirmação é automática em poucos segundos.</Text>
            </Card>
          ) : metodo === 'BOLETO' && f.boletoLinhaDigitavel ? (
            <Card>
              <Text style={s.rotulo}>Linha digitável</Text>
              <Text selectable style={s.valor}>{f.boletoLinhaDigitavel}</Text>
              <Botao titulo="Copiar" variante="secundario" onPress={() => void Clipboard.setStringAsync(f.boletoLinhaDigitavel!)} />
              {!!f.boletoUrl && <Botao titulo="Abrir boleto" variante="contorno" onPress={() => void Linking.openURL(f.boletoUrl!)} />}
            </Card>
          ) : metodo === 'CARTAO' ? (
            <Card>
              {cartoes.data?.map((c) => (
                <Pressable key={c.id} onPress={() => setCartaoId(cartaoId === c.id ? null : c.id)} style={[s.linha, { borderBottomColor: cartaoId === c.id ? cores.azul : cores.borda }]}>
                  <Text style={s.valor}>{c.bandeira?.toUpperCase()} •••• {c.ultimos4}</Text>
                  <Text style={{ color: cores.azul }}>{cartaoId === c.id ? '✓' : 'usar'}</Text>
                </Pressable>
              ))}
              {!cartaoId && (
                <>
                  <Campo rotulo="Número do cartão" value={cartao.numero} onChangeText={(v) => setCartao({ ...cartao, numero: mascaraCartao(v) })} keyboardType="number-pad" />
                  <Campo rotulo="Nome impresso" value={cartao.nome} onChangeText={(v) => setCartao({ ...cartao, nome: v })} autoCapitalize="characters" />
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}><Campo rotulo="Validade (MM/AA)" value={cartao.validade} onChangeText={(v) => setCartao({ ...cartao, validade: mascaraValidadeCartao(v) })} keyboardType="number-pad" /></View>
                    <View style={{ flex: 1 }}><Campo rotulo="CVV" value={cartao.cvv} onChangeText={(v) => setCartao({ ...cartao, cvv: apenasDigitos(v, 4) })} keyboardType="number-pad" secureTextEntry /></View>
                  </View>
                  <Pressable onPress={() => setCartao({ ...cartao, salvar: !cartao.salvar })}><Text style={s.sub}>{cartao.salvar ? '☑' : '☐'} Salvar cartão para próximas renovações</Text></Pressable>
                  <Text style={[s.sub, { fontSize: 12, marginTop: 6 }]}>🔒 Os dados do cartão vão direto para a Pagar.me; a Mobloc não armazena o número.</Text>
                </>
              )}
            </Card>
          ) : null}

          {!(metodo === 'PIX' && f.pixQrCode && f.metodo === 'PIX') && !(metodo === 'BOLETO' && f.boletoLinhaDigitavel) && (
            <Botao titulo={metodo === 'CARTAO' ? 'Pagar com cartão' : metodo === 'PIX' ? 'Gerar PIX' : 'Gerar boleto'} carregando={cobrar.isPending} onPress={() => cobrar.mutate(undefined)} />
          )}
        </>
      )}
    </Tela>
  );
}
