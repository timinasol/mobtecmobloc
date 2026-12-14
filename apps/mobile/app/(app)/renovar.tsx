import { rotuloDuracaoPlano } from '@mobloc/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Botao, Card, Tela, Titulo, s } from '@/components/ui';
import { api } from '@/lib/api';
import { useAcao, useGet } from '@/lib/hooks';
import { brl, cores } from '@/lib/theme';

interface Plano { id: string; nome: string; duracaoDias: number; duracaoHoras: number | null; valorCentavos: number }

export default function Renovar() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: planos } = useGet<Plano[]>('/planos');
  const [planoId, setPlanoId] = useState<string | null>(null);
  const renovar = useAcao(() => api<{ pagamentos?: Array<{ id: string }> }>(`/me/locacoes/${id}/renovar`, { method: 'POST', body: { planoId } }), {
    onSucesso: (r) => {
      const pag = r.pagamentos?.[0];
      router.replace(pag ? `/(app)/pagamento/${pag.id}` : '/(app)/(tabs)');
    },
  });
  return (
    <Tela>
      <Titulo sub="O novo período começa quando o atual termina — você não perde nenhum dia.">Renovar locação</Titulo>
      {planos?.map((p) => (
        <Pressable key={p.id} onPress={() => setPlanoId(p.id)}>
          <Card style={{ borderColor: planoId === p.id ? cores.azul : cores.borda, borderWidth: planoId === p.id ? 2 : 1 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={s.valor}>{p.nome} · {rotuloDuracaoPlano(p)}</Text>
              <Text style={[s.valor, { color: cores.azul }]}>{brl(p.valorCentavos)}</Text>
            </View>
          </Card>
        </Pressable>
      ))}
      <Botao titulo="Renovar e pagar" desabilitado={!planoId} carregando={renovar.isPending} onPress={() => renovar.mutate(undefined)} />
      <Text style={[s.sub, { textAlign: 'center' }]}>Um aditivo de renovação será gerado para você assinar no app.</Text>
    </Tela>
  );
}
