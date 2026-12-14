import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as Device from 'expo-device';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AssinaturaPad, type AssinaturaPadRef } from '@/components/assinatura-pad';
import { Botao, Carregando, s } from '@/components/ui';
import { api } from '@/lib/api';
import { useAcao, useGet } from '@/lib/hooks';
import { cores } from '@/lib/theme';

interface Contrato { id: string; tipo: string; status: string; conteudoRenderizado: string; provedorAssinatura?: string; statusExterno?: string | null }

/** Assinatura eletrônica: leitura obrigatória até o fim → aceite → desenho da assinatura (+ selfie opcional). */
export default function ContratoTela() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: contratos } = useGet<Contrato[]>('/me/contratos');
  const c = contratos?.find((x) => x.id === id);
  const [leu, setLeu] = useState(false);
  const [aceite, setAceite] = useState(false);
  const [etapa, setEtapa] = useState<'leitura' | 'assinatura'>('leitura');
  const [selfie, setSelfie] = useState<string | null>(null);
  const assinaturaRef = useRef<AssinaturaPadRef>(null);
  const [exportando, setExportando] = useState(false);
  const [alturaTela, setAlturaTela] = useState(0);

  const assinar = useAcao(async (assinaturaBase64: string) => {
    let coords: { lat?: number; lng?: number } = {};
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.granted) {
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
      if (pos) coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    }
    return api(`/me/contratos/${id}/assinar`, {
      method: 'POST',
      body: { leituraCompleta: true, aceite: true, assinaturaBase64, ...(selfie ? { selfieBase64: selfie } : {}), ...coords, dispositivo: `${Device.manufacturer ?? ''} ${Device.modelName ?? ''} (${Device.osName} ${Device.osVersion})`.trim() },
    });
  }, { sucesso: 'Contrato assinado! Agora é só retirar sua moto no ponto.', onSucesso: () => router.replace('/(app)/(tabs)') });

  const reenviar = useAcao(() => api(`/me/contratos/${id}/reenviar`, { method: 'POST', body: {} }), { sucesso: 'Reenviamos o link para o seu e-mail/WhatsApp.' });

  async function tirarSelfie() {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) return;
    const r = await ImagePicker.launchCameraAsync({ cameraType: ImagePicker.CameraType.front, quality: 0.5, base64: true });
    if (!r.canceled && r.assets[0]?.base64) setSelfie(`data:image/jpeg;base64,${r.assets[0].base64}`);
  }

  async function baixarPdf() {
    try {
      const r = await api<{ url: string }>(`/me/contratos/${id}/pdf`);
      await Linking.openURL(r.url);
    } catch {
      Alert.alert('PDF indisponível', 'Não deu para abrir o PDF agora. Tente de novo em instantes.');
    }
  }

  async function confirmarAssinatura() {
    const pad = assinaturaRef.current;
    if (!pad || pad.vazia()) {
      Alert.alert('Assinatura vazia', 'Desenhe sua assinatura no quadro.');
      return;
    }
    setExportando(true);
    try {
      assinar.mutate(await pad.exportar());
    } catch {
      Alert.alert('Ops', 'Não deu para ler a assinatura. Limpe e desenhe de novo.');
    } finally {
      setExportando(false);
    }
  }

  if (!c) return <Carregando />;
  if (c.status === 'ASSINADO') {
    return (
      <SafeAreaView style={[s.tela, s.conteudo]}>
        <Text style={s.titulo}>Contrato assinado ✅</Text>
        <Botao titulo="Baixar PDF assinado" onPress={() => void baixarPdf()} />
      </SafeAreaView>
    );
  }

  if (c.provedorAssinatura === 'CLICKSIGN') {
    return (
      <SafeAreaView style={[s.tela, s.conteudo]} edges={['bottom']}>
        <Text style={s.titulo}>Assine pela Clicksign ✍️</Text>
        <Text style={[s.sub, { marginTop: 8, lineHeight: 21 }]}>
          Enviamos o {c.tipo === 'CONTRATO' ? 'contrato' : 'aditivo'} para assinatura eletrônica pela Clicksign. Abra o link que chegou no seu e-mail{'\n'}(ou WhatsApp), confira o documento e confirme com o código recebido.
        </Text>
        <Text style={[s.sub, { marginTop: 8 }]}>Assim que você assinar, o app atualiza sozinho.</Text>
        <Botao titulo="Reenviar link de assinatura" onPress={() => reenviar.mutate(undefined)} carregando={reenviar.isPending} />
        <Botao titulo="Ver o contrato (PDF)" variante="contorno" onPress={() => void baixarPdf()} />
      </SafeAreaView>
    );
  }

  if (etapa === 'assinatura') {
    return (
      <SafeAreaView style={[s.tela, { padding: 16 }]} edges={['bottom']}>
        <Text style={s.rotulo}>Assine no quadro abaixo</Text>
        <AssinaturaPad ref={assinaturaRef} />
        <Botao titulo="Limpar" variante="contorno" onPress={() => assinaturaRef.current?.limpar()} />
        <Botao titulo={selfie ? 'Selfie capturada ✓' : 'Adicionar selfie (opcional)'} variante="contorno" onPress={() => void tirarSelfie()} />
        <Botao titulo="Confirmar assinatura" carregando={assinar.isPending || exportando} onPress={() => void confirmarAssinatura()} />
        <Text style={[s.sub, { fontSize: 12, textAlign: 'center' }]}>Registramos data/hora, IP, dispositivo e localização como evidências, junto com o hash SHA-256 do documento.</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.tela} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={{ padding: 20 }}
        onScroll={({ nativeEvent: e }) => {
          if (e.layoutMeasurement.height + e.contentOffset.y >= e.contentSize.height - 40) setLeu(true);
        }}
        scrollEventThrottle={200}
        onLayout={(e) => setAlturaTela(e.nativeEvent.layout.height)}
        onContentSizeChange={(_, h) => {
          if (alturaTela > 0 && h <= alturaTela + 40) setLeu(true);
        }}
      >
        {(c.conteudoRenderizado ?? '').split(/\n{2,}/).map((par, i) => (
          <Text key={i} style={{ color: cores.navy, fontSize: 14, lineHeight: 22, marginBottom: 12 }}>{par}</Text>
        ))}
      </ScrollView>
      <View style={{ padding: 16, borderTopWidth: 1, borderColor: cores.borda, backgroundColor: cores.branco }}>
        {!leu && <Text style={[s.sub, { textAlign: 'center' }]}>Role até o fim para continuar ↓</Text>}
        <Pressable disabled={!leu} onPress={() => setAceite(!aceite)} style={{ flexDirection: 'row', gap: 10, opacity: leu ? 1 : 0.4, marginVertical: 8 }}>
          <Text style={{ fontSize: 18 }}>{aceite ? '☑' : '☐'}</Text>
          <Text style={[s.sub, { flex: 1 }]}>Li integralmente e concordo com os termos deste {c.tipo === 'CONTRATO' ? 'contrato' : 'aditivo'}.</Text>
        </Pressable>
        <Botao titulo="Assinar" desabilitado={!leu || !aceite} onPress={() => setEtapa('assinatura')} />
        <Pressable onPress={() => void baixarPdf()}><Text style={{ color: cores.azul, textAlign: 'center', marginTop: 10 }}>Ver PDF</Text></Pressable>
      </View>
    </SafeAreaView>
  );
}
