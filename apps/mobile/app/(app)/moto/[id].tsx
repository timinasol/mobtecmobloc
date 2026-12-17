import { rotuloDuracaoPlano } from '@mobloc/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { LocalRetirada } from '@/components/local-retirada';
import { MotoIcone } from '@/components/moto-icone';
import { Botao, Card, Linha, Tela, s } from '@/components/ui';
import { api } from '@/lib/api';
import { useAcao, useGet } from '@/lib/hooks';
import { brl, cores } from '@/lib/theme';
import type { MotoDisponivel } from '../(tabs)/motos';

interface Plano { id: string; nome: string; duracaoDias: number; duracaoHoras: number | null; valorCentavos: number; caucaoCentavos: number; franquiaKm: number | null }

export default function MotoDetalhe() {
  const { id, json } = useLocalSearchParams<{ id: string; json?: string }>();
  const moto = json ? (JSON.parse(json) as MotoDisponivel) : null;
  const { data: planos } = useGet<Plano[]>('/planos');
  const [planoId, setPlanoId] = useState<string | null>(null);
  const plano = planos?.find((p) => p.id === planoId);
  const reservar = useAcao(() => api<{ pagamento: { id: string } }>('/me/reservas', { method: 'POST', body: { motoId: id, planoId } }), {
    onSucesso: (r) => {
      Alert.alert('Moto reservada!', 'Pague em até 30 minutos para confirmar. Depois é só retirar no ponto e assinar o contrato.');
      router.replace(`/(app)/pagamento/${r.pagamento.id}`);
    },
  });
  return (
    <Tela>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 }}>
        <MotoIcone cor={moto?.cor} tamanho={72} />
        <View style={{ flex: 1 }}>
          <Text style={s.titulo}>{moto ? moto.nome || `${moto.marca} ${moto.modelo}` : 'Moto'}</Text>
          <Text style={s.sub}>{[moto?.cor, moto?.nome ? `${moto.marca} ${moto.modelo}` : null, moto?.ano].filter(Boolean).join(' · ')}</Text>
        </View>
      </View>
      <Card>
        <Linha rotulo="Autonomia" valor={moto?.autonomiaKm ? `${moto.autonomiaKm} km` : '—'} />
        <Linha rotulo="Potência" valor={moto?.potenciaW ? `${moto.potenciaW} W` : '—'} />
        <Linha rotulo="Bateria agora" valor={`${moto?.bateriaAtual ?? '—'}%`} />
      </Card>
      <LocalRetirada ponto={moto?.pontoRetirada} />
      <Text style={s.rotulo}>Escolha o plano</Text>
      {planos?.map((p) => (
        <Pressable key={p.id} onPress={() => setPlanoId(p.id)}>
          <Card style={{ borderColor: planoId === p.id ? cores.azul : cores.borda, borderWidth: planoId === p.id ? 2 : 1 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={s.valor}>{p.nome}</Text>
              <Text style={[s.valor, { color: cores.azul }]}>{brl(p.valorCentavos)}</Text>
            </View>
            <Text style={s.sub}>{rotuloDuracaoPlano(p)} · caução {brl(p.caucaoCentavos)} · {p.franquiaKm ? `${p.franquiaKm} km` : 'km livre'}</Text>
          </Card>
        </Pressable>
      ))}
      {plano && <Text style={[s.sub, { marginVertical: 8 }]}>Total do 1º pagamento: <Text style={s.valor}>{brl(plano.valorCentavos + plano.caucaoCentavos)}</Text> (a caução é devolvida no fim)</Text>}
      <Botao titulo="Reservar e pagar" desabilitado={!planoId} carregando={reservar.isPending} onPress={() => reservar.mutate(undefined)} />
      <Text style={[s.sub, { textAlign: 'center', marginTop: 10 }]}>Após o pagamento, a moto fica reservada para você até a retirada.</Text>
    </Tela>
  );
}
