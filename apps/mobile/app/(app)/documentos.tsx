import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { Alert, Pressable, Text, View } from 'react-native';
import { Botao, Card, Tela, Titulo, s } from '@/components/ui';
import { api, enviarArquivo } from '@/lib/api';
import { useAcao, useGet } from '@/lib/hooks';
import { cores } from '@/lib/theme';

const DOCS = [
  { tipo: 'SELFIE', titulo: 'Selfie', dica: 'Rosto visível, sem óculos escuros', camera: 'front' as const },
  { tipo: 'CNH', titulo: 'CNH (ou RG abaixo)', dica: 'Foto nítida, documento aberto', camera: 'back' as const },
  { tipo: 'RG_FRENTE', titulo: 'RG — frente', dica: 'Se não tiver CNH', camera: 'back' as const },
  { tipo: 'RG_VERSO', titulo: 'RG — verso', dica: '', camera: 'back' as const },
  { tipo: 'COMPROVANTE_RESIDENCIA', titulo: 'Comprovante de residência', dica: 'Opcional', camera: 'back' as const },
];

export default function Documentos() {
  const { data: enviados, refetch } = useGet<Array<{ tipo: string }>>('/me/documentos');
  const tipos = new Set(enviados?.map((d) => d.tipo));
  const enviarAnalise = useAcao(() => api<{ statusKyc: string }>('/me/kyc/enviar', { method: 'POST', body: {} }), {
    sucesso: 'Documentos enviados para análise. Avisaremos pelo app!',
    onSucesso: () => router.replace('/(app)/(tabs)'),
  });

  async function capturar(tipo: string, camera: 'front' | 'back') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return Alert.alert('Permissão necessária', 'Autorize a câmera para enviar os documentos.');
    const r = await ImagePicker.launchCameraAsync({ quality: 0.7, cameraType: camera === 'front' ? ImagePicker.CameraType.front : ImagePicker.CameraType.back });
    if (r.canceled || !r.assets[0]) return;
    try {
      await enviarArquivo('/me/documentos', r.assets[0].uri, { tipo });
      void refetch();
    } catch (e) {
      Alert.alert('Falha no envio', (e as Error).message);
    }
  }

  const pronto = tipos.has('SELFIE') && (tipos.has('CNH') || tipos.has('RG_FRENTE'));
  return (
    <Tela>
      <Titulo sub="Seus documentos são criptografados e usados apenas para análise do cadastro.">Verificação de identidade</Titulo>
      {DOCS.map((d) => (
        <Pressable key={d.tipo} onPress={() => void capturar(d.tipo, d.camera)}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: tipos.has(d.tipo) ? cores.verde : cores.bg }}>
              <Text style={{ color: tipos.has(d.tipo) ? cores.branco : cores.muted, fontSize: 16 }}>{tipos.has(d.tipo) ? '✓' : '📷'}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.valor}>{d.titulo}</Text>
              {!!d.dica && <Text style={s.sub}>{d.dica}</Text>}
            </View>
          </Card>
        </Pressable>
      ))}
      <Botao titulo="Enviar para análise" desabilitado={!pronto} carregando={enviarAnalise.isPending} onPress={() => enviarAnalise.mutate(undefined)} />
    </Tela>
  );
}
