import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { apenasDigitos, mascaraCartao, mascaraValidadeCartao } from '@mobloc/shared';
import { Alert, Pressable, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Botao, Campo, Card, Carregando, Selo, Tela, Titulo, s } from '@/components/ui';
import { api } from '@/lib/api';
import { useAcao, useGet } from '@/lib/hooks';
import { tokenizarCartao } from '@/lib/pagarme';
import { useRealtime } from '@/lib/realtime';
import { status } from '@/lib/status';
import { brl, cores, data, dataHora } from '@/lib/theme';
import type { Fatura } from '../(tabs)/pagamentos';

type Forma = 'PIX' | 'CARTAO' | 'LOJA';

const FORMAS: Array<{ id: Forma; titulo: string; texto: string }> = [
  { id: 'PIX', titulo: 'PIX', texto: 'Na hora, confirmação automática' },
  { id: 'CARTAO', titulo: 'Cartão de crédito', texto: 'À vista ou parcelado' },
  { id: 'LOJA', titulo: 'Pagar na loja', texto: 'Dinheiro, PIX ou cartão (crédito/débito) no balcão' },
];

function PagarNaLoja() {
  return (
    <Card>
      <Text style={s.valor}>Pague no balcão da Mobloc</Text>
      <Text style={[s.sub, { marginTop: 6 }]}>Aceitamos dinheiro, PIX e cartão de crédito ou débito (dá para parcelar no crédito e até dividir entre formas). Assim que a equipe registrar, esta fatura aparece como paga aqui.</Text>
      <Botao titulo="Falar com a central" variante="contorno" onPress={() => router.push('/(app)/(tabs)/suporte')} />
    </Card>
  );
}

export default function Pagamento() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const lista = useGet<Fatura[]>('/me/pagamentos');
  const cfg = useGet<{ provider: string; publicKey: string | null; pagamentoOnline?: boolean }>('/pagamentos/config-publica');
  const cartoes = useGet<Array<{ id: string; bandeira: string | null; ultimos4: string | null }>>('/me/cartoes');
  const [forma, setForma] = useState<Forma>('PIX');
  const [cartao, setCartao] = useState({ numero: '', nome: '', validade: '', cvv: '', salvar: true });
  const [cartaoId, setCartaoId] = useState<string | null>(null);
  const [parcelas, setParcelas] = useState(1);
  const f = lista.data?.find((x) => x.id === id);
  // Confirmação do PIX chega em tempo real (webhook do gateway → API → Socket.IO).
  useRealtime<{ pagamentoId: string }>('pagamento:confirmado', useCallback((e) => {
    if (e.pagamentoId === id) {
      void lista.refetch();
      Alert.alert('Pagamento confirmado', 'Obrigado!');
    }
  }, [id, lista]));

  const cobrar = useAcao(async () => {
    if (forma === 'PIX') return api<Fatura>(`/pagamentos/${id}/cobrar`, { method: 'POST', body: { metodo: 'PIX' } });
    if (cartaoId) return api<Fatura>(`/pagamentos/${id}/cobrar`, { method: 'POST', body: { metodo: 'CARTAO', cartaoId, parcelas } });
    if (!cfg.data?.publicKey && cfg.data?.provider !== 'mock') throw new Error('Pagamento com cartão indisponível no momento.');
    const cardToken = cfg.data?.provider === 'mock' ? `tok_mock_${cartao.numero.slice(-4)}` : await tokenizarCartao(cfg.data!.publicKey!, cartao);
    return api<Fatura>(`/pagamentos/${id}/cobrar`, { method: 'POST', body: { metodo: 'CARTAO', cardToken, salvarCartao: cartao.salvar, parcelas } });
  }, { onSucesso: (r) => { void lista.refetch(); if (r.status === 'PAGO') Alert.alert('Pagamento aprovado', 'Obrigado!'); } });

  if (!f || cfg.isLoading) return <Carregando />;
  const pago = f.status === 'PAGO';
  // Sem gateway real a empresa recebe no balcão; o app não gera cobrança simulada.
  const online = cfg.data?.pagamentoOnline !== false;
  const pixPronto = forma === 'PIX' && !!f.pixQrCode && f.metodo === 'PIX';
  const cartaoPronto = !!cartaoId || (apenasDigitos(cartao.numero).length >= 13 && cartao.nome.trim().length >= 3 && cartao.validade.length === 5 && cartao.cvv.length >= 3);
  const maxParcelas = f.valorCentavos >= 10000 ? 12 : f.valorCentavos >= 5000 ? 3 : 1;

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

      {!pago && !online && <PagarNaLoja />}

      {!pago && online && (
        <>
          <Text style={[s.rotulo, { marginTop: 4 }]}>Como você quer pagar?</Text>
          <View accessibilityRole="radiogroup" style={{ gap: 8, marginBottom: 12 }}>
            {FORMAS.map((m) => {
              const ativo = forma === m.id;
              return (
                <Pressable key={m.id} accessibilityRole="radio" accessibilityState={{ checked: ativo }} onPress={() => setForma(m.id)}
                  style={{ minHeight: 56, padding: 14, borderRadius: 12, backgroundColor: ativo ? `${cores.azul}14` : cores.branco, borderWidth: 2, borderColor: ativo ? cores.azul : cores.borda }}>
                  <Text style={[s.valor, { color: ativo ? cores.azul : cores.navy }]}>{m.titulo}</Text>
                  <Text style={s.sub}>{m.texto}</Text>
                </Pressable>
              );
            })}
          </View>

          {forma === 'LOJA' && <PagarNaLoja />}

          {forma === 'PIX' && pixPronto && (
            <Card style={{ alignItems: 'center' }}>
              <QRCode value={f.pixQrCode!} size={210} />
              <Text style={[s.sub, { marginTop: 10 }]}>Válido até {dataHora(f.cobrancaExpiraEm)}</Text>
              <Botao titulo="Copiar código PIX" variante="secundario" style={{ alignSelf: 'stretch' }} onPress={async () => { await Clipboard.setStringAsync(f.pixQrCode!); Alert.alert('Copiado!', 'Cole no app do seu banco.'); }} />
              <Text style={[s.sub, { textAlign: 'center' }]}>A confirmação é automática em poucos segundos.</Text>
            </Card>
          )}

          {forma === 'CARTAO' && (
            <Card>
              {cartoes.data?.map((c) => (
                <Pressable key={c.id} accessibilityRole="radio" accessibilityState={{ checked: cartaoId === c.id }} onPress={() => setCartaoId(cartaoId === c.id ? null : c.id)} style={[s.linha, { minHeight: 44, borderBottomColor: cartaoId === c.id ? cores.azul : cores.borda }]}>
                  <Text style={s.valor}>{c.bandeira?.toUpperCase()} •••• {c.ultimos4}</Text>
                  <Text style={{ color: cores.azul, fontWeight: '600' }}>{cartaoId === c.id ? 'Selecionado' : 'Usar este'}</Text>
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
                  <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: cartao.salvar }} style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => setCartao({ ...cartao, salvar: !cartao.salvar })}>
                    <Text style={s.sub}>{cartao.salvar ? '☑' : '☐'} Salvar cartão para as próximas renovações</Text>
                  </Pressable>
                </>
              )}
              {maxParcelas > 1 && (
                <>
                  <Text style={[s.rotulo, { marginTop: 8 }]}>Parcelas</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {Array.from({ length: maxParcelas }, (_, k) => k + 1).map((n) => (
                      <Pressable key={n} accessibilityRole="radio" accessibilityState={{ checked: parcelas === n }} onPress={() => setParcelas(n)}
                        style={{ minWidth: 64, minHeight: 44, paddingHorizontal: 10, justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: parcelas === n ? cores.azul : cores.borda, backgroundColor: parcelas === n ? cores.azul : cores.branco }}>
                        <Text style={{ textAlign: 'center', fontWeight: '600', color: parcelas === n ? cores.branco : cores.navy }}>{n === 1 ? 'À vista' : `${n}x`}</Text>
                      </Pressable>
                    ))}
                  </View>
                  {parcelas > 1 && <Text style={[s.sub, { marginTop: 6 }]}>{parcelas}x de {brl(Math.round(f.valorCentavos / parcelas))}</Text>}
                </>
              )}
              <Text style={[s.sub, { fontSize: 12, marginTop: 8 }]}>Os dados do cartão vão direto para a Pagar.me; a Mobloc não guarda o número.</Text>
            </Card>
          )}

          {forma === 'PIX' && !pixPronto && <Botao titulo="Gerar PIX" carregando={cobrar.isPending} onPress={() => cobrar.mutate(undefined)} />}
          {forma === 'CARTAO' && (
            <Botao titulo={parcelas > 1 ? `Pagar ${parcelas}x de ${brl(Math.round(f.valorCentavos / parcelas))}` : `Pagar ${brl(f.valorCentavos)}`} desabilitado={!cartaoPronto} carregando={cobrar.isPending} onPress={() => cobrar.mutate(undefined)} />
          )}
        </>
      )}
    </Tela>
  );
}
