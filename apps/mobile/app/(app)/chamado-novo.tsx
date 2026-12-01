import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { Botao, Campo, Tela, Titulo, s } from '@/components/ui';
import { api, enviarArquivo } from '@/lib/api';
import { useAcao } from '@/lib/hooks';
import { cores } from '@/lib/theme';

const CATEGORIAS = [
  ['PNEU', '🛞 Pneu'],
  ['BATERIA', '🔋 Bateria'],
  ['PANE', '⚙️ Pane'],
  ['ACIDENTE', '🚨 Acidente'],
  ['ROUBO_FURTO', '🚓 Roubo/furto'],
  ['OUTRO', '💬 Outro'],
] as const;

export default function NovoChamado() {
  const [categoria, setCategoria] = useState<string | null>(null);
  const [descricao, setDescricao] = useState('');
  const [fotos, setFotos] = useState<Array<{ uri: string; storageKey: string }>>([]);
  const abrir = useAcao(async () => {
    let coords = {};
    const p = await Location.requestForegroundPermissionsAsync();
    if (p.granted) {
      const pos = await Location.getCurrentPositionAsync({}).catch(() => null);
      if (pos) coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    }
    return api('/me/chamados', { method: 'POST', body: { categoria, descricao, fotos: fotos.map((f) => ({ storageKey: f.storageKey })), ...coords } });
  }, { sucesso: 'Chamado aberto. A central já foi avisada e responde por aqui.', onSucesso: () => router.back() });

  async function adicionarFoto() {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) return;
    const r = await ImagePicker.launchCameraAsync({ quality: 0.6 });
    if (r.canceled || !r.assets[0]) return;
    const up = await enviarArquivo<{ storageKey: string }>('/uploads', r.assets[0].uri, { pasta: 'chamados' });
    setFotos([...fotos, { uri: r.assets[0].uri, storageKey: up.storageKey }]);
  }

  return (
    <Tela>
      <Titulo sub="Sua localização é enviada automaticamente.">O que aconteceu?</Titulo>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        {CATEGORIAS.map(([v, t]) => (
          <Pressable key={v} onPress={() => setCategoria(v)} style={{ paddingVertical: 10, paddingHorizontal: 14, borderRadius: 99, backgroundColor: categoria === v ? cores.azul : cores.branco, borderWidth: 1, borderColor: cores.borda }}>
            <Text style={{ color: categoria === v ? cores.branco : cores.navy, fontWeight: '600' }}>{t}</Text>
          </Pressable>
        ))}
      </View>
      {(categoria === 'ACIDENTE' || categoria === 'ROUBO_FURTO') && <Text style={[s.sub, { color: cores.vermelho, marginBottom: 10 }]}>Em caso de emergência ligue 190 / 192. A central Mobloc será acionada como prioridade.</Text>}
      <Campo rotulo="Descreva o problema" value={descricao} onChangeText={setDescricao} multiline style={[s.input, { height: 110, textAlignVertical: 'top', paddingTop: 12 }]} />
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {fotos.map((f) => <Image key={f.storageKey} source={{ uri: f.uri }} style={{ width: 72, height: 72, borderRadius: 10 }} />)}
        <Pressable onPress={() => void adicionarFoto()} style={{ width: 72, height: 72, borderRadius: 10, borderWidth: 2, borderStyle: 'dashed', borderColor: cores.borda, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 26 }}>📷</Text></Pressable>
      </View>
      <Botao titulo="Abrir chamado" desabilitado={!categoria || descricao.length < 5} carregando={abrir.isPending} onPress={() => abrir.mutate(undefined)} style={{ marginTop: 18 }} />
    </Tela>
  );
}
