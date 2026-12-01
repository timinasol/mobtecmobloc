import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { Card, Carregando, Selo, Tela, Titulo, Vazio, s } from '@/components/ui';
import { useGet } from '@/lib/hooks';
import { status } from '@/lib/status';
import { brl, cores, data } from '@/lib/theme';

export interface Fatura { id: string; tipo: string; descricao: string | null; valorCentavos: number; vencimento: string; status: string; metodo: string; pagoEm: string | null; pixQrCode: string | null; boletoUrl: string | null; boletoLinhaDigitavel: string | null; cobrancaExpiraEm: string | null }

export default function Pagamentos() {
  const [aba, setAba] = useState<'abertos' | 'pagos'>('abertos');
  const { data: faturas, isLoading } = useGet<Fatura[]>('/me/pagamentos', { status: aba });
  return (
    <Tela scroll={false}>
      <Titulo sub="PIX, cartão ou boleto">Pagamentos</Titulo>
      <View style={{ flexDirection: 'row', backgroundColor: cores.branco, borderRadius: 12, padding: 4, marginBottom: 14 }}>
        {(['abertos', 'pagos'] as const).map((a) => (
          <Pressable key={a} onPress={() => setAba(a)} style={{ flex: 1, padding: 10, borderRadius: 10, backgroundColor: aba === a ? cores.azul : 'transparent' }}>
            <Text style={{ textAlign: 'center', fontWeight: '600', color: aba === a ? cores.branco : cores.navy }}>{a === 'abertos' ? 'Em aberto' : 'Pagos'}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={[s.sub, { marginBottom: 10 }]}>⚠️ Faturas vencidas podem levar ao bloqueio da moto após o período de tolerância. O desbloqueio é automático após o pagamento.</Text>
      {isLoading ? <Carregando /> : (
        <FlatList
          data={faturas}
          keyExtractor={(f) => f.id}
          ListEmptyComponent={<Vazio texto={aba === 'abertos' ? 'Nenhuma fatura em aberto 🎉' : 'Nenhum pagamento ainda.'} />}
          renderItem={({ item: f }) => (
            <Pressable onPress={() => router.push(`/(app)/pagamento/${f.id}`)}>
              <Card>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={s.valor}>{brl(f.valorCentavos)}</Text>
                  <Selo texto={status(f.status)[0]} cor={status(f.status)[1]} />
                </View>
                <Text style={s.sub}>{f.descricao ?? f.tipo} · {f.status === 'PAGO' ? `pago em ${data(f.pagoEm)}` : `vence ${data(f.vencimento)}`}</Text>
              </Card>
            </Pressable>
          )}
        />
      )}
    </Tela>
  );
}
