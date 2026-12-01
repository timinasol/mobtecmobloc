import { Image, ScrollView, Text, View } from 'react-native';
import { Card, Tela, Titulo, Vazio, s } from '@/components/ui';
import { useGet } from '@/lib/hooks';
import { brl, cores, dataHora } from '@/lib/theme';

interface Vistoria { id: string; tipo: string; realizadaEm: string; bateriaPercentual: number | null; hodometroKm: number | null; checklistItens: Array<{ item: string; ok: boolean; observacao?: string | null }>; fotos: Array<{ id: string; posicao: string; url: string }>; avarias: Array<{ id: string; item: string; descricao: string; valorCentavos: number }> }

export default function Vistorias() {
  const { data } = useGet<Vistoria[]>('/me/vistorias');
  return (
    <Tela>
      <Titulo sub="Registros de entrega e devolução da sua moto">Vistorias</Titulo>
      {data?.length ? data.map((v) => (
        <Card key={v.id}>
          <Text style={s.valor}>{v.tipo === 'ENTREGA' ? '📦 Entrega' : '↩️ Devolução'} · {dataHora(v.realizadaEm)}</Text>
          <Text style={s.sub}>Bateria {v.bateriaPercentual ?? '—'}% · {v.hodometroKm ?? '—'} km</Text>
          <ScrollView horizontal style={{ marginVertical: 10 }}>
            {v.fotos.map((f) => <Image key={f.id} source={{ uri: f.url }} style={{ width: 90, height: 90, borderRadius: 10, marginRight: 8 }} accessibilityLabel={f.posicao} />)}
          </ScrollView>
          {v.checklistItens.map((c) => (
            <View key={c.item} style={s.linha}><Text style={s.sub}>{c.item}</Text><Text style={{ color: c.ok ? cores.verde : cores.vermelho, fontWeight: '600' }}>{c.ok ? 'OK' : c.observacao ?? 'Problema'}</Text></View>
          ))}
          {v.avarias.map((a) => <Text key={a.id} style={[s.sub, { color: cores.vermelho }]}>Avaria: {a.descricao} — {brl(a.valorCentavos)}</Text>)}
        </Card>
      )) : <Vazio texto="Nenhuma vistoria ainda." />}
    </Tela>
  );
}
