import { useCallback, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Botao, s } from '@/components/ui';
import { api } from '@/lib/api';
import { useGet } from '@/lib/hooks';
import { useRealtime } from '@/lib/realtime';
import { cores, dataHora } from '@/lib/theme';

interface Msg { id: string; texto: string; deAtendente: boolean; criadaEm: string }

export default function Chat() {
  const { data, refetch } = useGet<Msg[]>('/me/chat');
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const lista = useRef<FlatList<Msg>>(null);
  useRealtime('chat:mensagem', useCallback(() => void refetch(), [refetch]));

  async function enviar() {
    if (!texto.trim()) return;
    setEnviando(true);
    try {
      await api('/me/chat', { method: 'POST', body: { texto } });
      setTexto('');
      await refetch();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <SafeAreaView style={s.tela} edges={['bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        <FlatList
          ref={lista}
          data={data}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16, gap: 8 }}
          onContentSizeChange={() => lista.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={<Text style={[s.sub, { textAlign: 'center' }]}>Envie uma mensagem — nossa central responde por aqui.</Text>}
          renderItem={({ item: m }) => (
            <View style={{ alignSelf: m.deAtendente ? 'flex-start' : 'flex-end', maxWidth: '80%', backgroundColor: m.deAtendente ? cores.branco : cores.azul, borderRadius: 16, padding: 12, borderWidth: m.deAtendente ? 1 : 0, borderColor: cores.borda }}>
              <Text style={{ color: m.deAtendente ? cores.navy : cores.branco }}>{m.texto}</Text>
              <Text style={{ fontSize: 10, marginTop: 4, color: m.deAtendente ? cores.muted : '#ffffffaa' }}>{dataHora(m.criadaEm)}</Text>
            </View>
          )}
        />
        <View style={{ flexDirection: 'row', gap: 8, padding: 12, borderTopWidth: 1, borderColor: cores.borda, backgroundColor: cores.branco }}>
          <TextInput value={texto} onChangeText={setTexto} placeholder="Digite sua mensagem" style={[s.input, { flex: 1 }]} />
          <Botao titulo="Enviar" carregando={enviando} onPress={() => void enviar()} style={{ marginTop: 0 }} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
