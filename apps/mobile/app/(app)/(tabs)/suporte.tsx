import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Linking, Pressable, Text, View } from 'react-native';
import { Botao, Card, Selo, Tela, Titulo, Vazio, s } from '@/components/ui';
import { useGet } from '@/lib/hooks';
import { status } from '@/lib/status';
import { cores, dataHora } from '@/lib/theme';

interface Chamado { id: string; categoria: string; descricao: string; status: string; resposta: string | null; createdAt: string }

export default function Suporte() {
  const { data: chamados } = useGet<Chamado[]>('/me/chamados');
  const { data: contatos } = useGet<{ whatsapp: string; telefone: string }>('/me/contatos');
  return (
    <Tela>
      <Titulo sub="Estamos aqui para ajudar">Suporte</Titulo>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {[
          { icone: 'construct' as const, txt: 'Problema na moto', acao: () => router.push('/(app)/chamado-novo') },
          { icone: 'chatbubbles' as const, txt: 'Chat com a central', acao: () => router.push('/(app)/chat') },
        ].map((b) => (
          <Pressable key={b.txt} onPress={b.acao} style={{ flex: 1 }}>
            <Card style={{ alignItems: 'center', paddingVertical: 22 }}>
              <Ionicons name={b.icone} size={30} color={cores.azul} />
              <Text style={[s.valor, { marginTop: 8, textAlign: 'center' }]}>{b.txt}</Text>
            </Card>
          </Pressable>
        ))}
      </View>
      {contatos && (
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
          <Botao titulo="WhatsApp" variante="contorno" style={{ flex: 1 }} onPress={() => void Linking.openURL(`https://wa.me/${contatos.whatsapp.replace(/\D/g, '')}`)} />
          <Botao titulo="Ligar" variante="contorno" style={{ flex: 1 }} onPress={() => void Linking.openURL(`tel:${contatos.telefone}`)} />
        </View>
      )}
      <Text style={[s.rotulo, { marginTop: 8 }]}>Meus chamados</Text>
      {chamados?.length ? chamados.map((c) => (
        <Card key={c.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={s.valor}>{c.categoria.replace('_', '/')}</Text>
            <Selo texto={status(c.status)[0]} cor={status(c.status)[1]} />
          </View>
          <Text style={s.sub}>{c.descricao}</Text>
          {!!c.resposta && <Text style={[s.sub, { color: cores.navy, marginTop: 6 }]}>💬 {c.resposta}</Text>}
          <Text style={[s.sub, { fontSize: 12 }]}>{dataHora(c.createdAt)}</Text>
        </Card>
      )) : <Vazio texto="Nenhum chamado aberto." />}
    </Tela>
  );
}
