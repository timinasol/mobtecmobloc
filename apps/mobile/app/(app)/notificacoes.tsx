import { useEffect } from 'react';
import { Text } from 'react-native';
import { Card, Tela, Titulo, Vazio, s } from '@/components/ui';
import { api } from '@/lib/api';
import { useGet } from '@/lib/hooks';
import { cores, dataHora } from '@/lib/theme';

interface Notif { id: string; titulo: string; corpo: string; criadaEm: string; lidaEm: string | null }

export default function Notificacoes() {
  const { data } = useGet<Notif[]>('/me/notificacoes');
  useEffect(() => {
    void api('/me/notificacoes/lidas', { method: 'POST', body: {} });
  }, []);
  return (
    <Tela>
      <Titulo>Notificações</Titulo>
      {data?.length ? data.map((n) => (
        <Card key={n.id} style={!n.lidaEm ? { borderColor: cores.amarelo, borderWidth: 2 } : undefined}>
          <Text style={s.valor}>{n.titulo}</Text>
          <Text style={s.sub}>{n.corpo}</Text>
          <Text style={[s.sub, { fontSize: 11 }]}>{dataHora(n.criadaEm)}</Text>
        </Card>
      )) : <Vazio texto="Nenhuma notificação." />}
    </Tela>
  );
}
