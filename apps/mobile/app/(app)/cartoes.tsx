import { Alert, Pressable, Text } from 'react-native';
import { Card, Tela, Titulo, Vazio, s } from '@/components/ui';
import { api } from '@/lib/api';
import { useAcao, useGet } from '@/lib/hooks';
import { cores } from '@/lib/theme';

interface Cartao { id: string; bandeira: string | null; ultimos4: string | null; validadeMes: number | null; validadeAno: number | null; principal: boolean }

export default function Cartoes() {
  const { data } = useGet<Cartao[]>('/me/cartoes');
  const remover = useAcao((id: string) => api(`/me/cartoes/${id}`, { method: 'DELETE' }), { sucesso: 'Cartão removido' });
  return (
    <Tela>
      <Titulo sub="Cartões ficam guardados na Pagar.me (tokenizados). Adicione um ao pagar com cartão.">Cartões salvos</Titulo>
      {data?.length ? data.map((c) => (
        <Card key={c.id}>
          <Text style={s.valor}>{c.bandeira?.toUpperCase()} •••• {c.ultimos4} {c.principal ? '· principal' : ''}</Text>
          <Text style={s.sub}>Validade {String(c.validadeMes ?? '').padStart(2, '0')}/{c.validadeAno}</Text>
          <Pressable onPress={() => Alert.alert('Remover cartão?', '', [{ text: 'Cancelar' }, { text: 'Remover', style: 'destructive', onPress: () => remover.mutate(c.id) }])}>
            <Text style={{ color: cores.vermelho, marginTop: 8 }}>Remover</Text>
          </Pressable>
        </Card>
      )) : <Vazio texto="Nenhum cartão salvo." />}
    </Tela>
  );
}
