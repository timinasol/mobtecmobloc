import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { lerQrCheckin } from '@mobloc/shared';
import { Botao, Card, Carregando, Selo, Tela, Titulo, s } from '@/components/ui';
import { api, type ApiError } from '@/lib/api';
import { useGet } from '@/lib/hooks';
import { cores } from '@/lib/theme';

interface Situacao {
  locacao: null | { id: string; plano: string; duracaoDias: number; moto: { marca: string; modelo: string; cor: string } };
  itens: Array<{ item: string; rotulo: string; ok: boolean; detalhe: string }>;
  pronto: boolean;
}

type Fase = 'conferir' | 'camera' | 'liberando' | 'liberada';

/**
 * Check-in da locação: confere cadastro, reserva, contrato, pagamento e vistoria; o cliente lê o QR
 * Code colado na moto e o app pede a liberação (desbloqueio) com a localização do celular.
 * `qrInicial` vem do link mobloc://checkin/<token> (câmera do celular) — nunca libera sozinho.
 */
export function TelaCheckin({ qrInicial }: { qrInicial?: string }) {
  const sit = useGet<Situacao>('/me/checkin');
  const qc = useQueryClient();
  const [permissao, pedirPermissao] = useCameraPermissions();
  const [fase, setFase] = useState<Fase>('conferir');
  const [qr, setQr] = useState<string | undefined>(qrInicial && lerQrCheckin(qrInicial) ? qrInicial : undefined);
  const [erro, setErro] = useState('');
  const lido = useRef(false);

  async function abrirCamera() {
    const p = permissao?.granted ? permissao : await pedirPermissao();
    if (!p.granted) {
      setErro('Libere a câmera nos ajustes do celular para ler o QR Code da moto.');
      return;
    }
    setErro('');
    lido.current = false;
    setFase('camera');
  }

  function aoLer(texto: string) {
    if (lido.current) return;
    lido.current = true;
    if (!lerQrCheckin(texto)) {
      setErro('Esse QR Code não é de uma moto Mobloc. Leia o código colado na moto.');
      setFase('conferir');
      return;
    }
    setQr(texto);
    setErro('');
    setFase('conferir');
  }

  async function localizacao(): Promise<{ lat?: number; lng?: number }> {
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) return {};
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      return { lat: pos.coords.latitude, lng: pos.coords.longitude };
    } catch {
      return {};
    }
  }

  async function liberar() {
    if (!qr) return;
    setErro('');
    setFase('liberando');
    try {
      const pos = await localizacao();
      await api('/me/checkin', { body: { qr, ...pos } });
      await qc.invalidateQueries();
      setFase('liberada');
    } catch (e) {
      const err = e as ApiError;
      if (err.code === 'LOCALIZACAO_OBRIGATORIA') setErro('Ative a localização do celular para confirmar que você está ao lado da moto.');
      else setErro(err.message || 'Não deu para liberar agora. Tente de novo.');
      if (err.code === 'QR_DE_OUTRA_MOTO' || err.code === 'QR_INVALIDO') setQr(undefined);
      setFase('conferir');
    }
  }

  if (fase === 'camera') {
    return (
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={(r) => aoLer(r.data)} />
        <View style={est.moldura} pointerEvents="none" accessible={false}>
          <View style={est.quadro} />
        </View>
        <View style={est.rodape}>
          <Text style={est.instrucao}>Aponte para o QR Code colado na moto</Text>
          <Botao titulo="Cancelar" variante="contorno" onPress={() => setFase('conferir')} />
        </View>
      </View>
    );
  }

  if (sit.isLoading) return <Carregando />;
  const d = sit.data;

  if (fase === 'liberada') {
    return (
      <Tela>
        <View style={{ alignItems: 'center', marginTop: 32, marginBottom: 24 }}>
          <Ionicons name="checkmark-circle" size={88} color={cores.verde} />
          <Text style={[s.titulo, { marginTop: 12, textAlign: 'center' }]} accessibilityLiveRegion="polite">Moto liberada!</Text>
          <Text style={[s.sub, { textAlign: 'center' }]}>Boa viagem. O tempo da locação começou a contar agora.</Text>
        </View>
        <Botao titulo="Ver minha locação" onPress={() => router.replace('/(app)/(tabs)')} />
      </Tela>
    );
  }

  if (!d?.locacao) {
    return (
      <Tela>
        <Titulo sub="Não há locação esperando liberação agora.">Check-in</Titulo>
        <Text style={s.sub}>O check-in fica disponível depois que a equipe faz a vistoria de entrega da moto.</Text>
        <Botao titulo="Voltar ao início" variante="contorno" onPress={() => router.replace('/(app)/(tabs)')} style={{ marginTop: 16 }} />
      </Tela>
    );
  }

  const l = d.locacao;
  return (
    <Tela>
      <Titulo sub={`${l.moto.marca} ${l.moto.modelo} · ${l.moto.cor} · plano ${l.plano}`}>Liberar sua moto</Titulo>

      <Card>
        <Text style={[s.rotulo, { marginBottom: 8 }]}>1. Conferência</Text>
        {d.itens.map((i) => (
          <View key={i.item} style={est.item} accessible accessibilityLabel={`${i.rotulo}: ${i.ok ? 'ok' : i.detalhe}`}>
            <Ionicons name={i.ok ? 'checkmark-circle' : 'close-circle'} size={22} color={i.ok ? cores.verde : cores.vermelho} />
            <View style={{ flex: 1 }}>
              <Text style={s.valor}>{i.rotulo}</Text>
              {!i.ok && <Text style={[s.sub, { fontSize: 13 }]}>{i.detalhe}</Text>}
            </View>
          </View>
        ))}
        {!d.pronto && <Text style={[s.sub, { marginTop: 8 }]}>Resolva os itens pendentes ou fale com a equipe no balcão.</Text>}
      </Card>

      <Card>
        <Text style={[s.rotulo, { marginBottom: 8 }]}>2. QR Code da moto</Text>
        {qr ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Selo texto="QR Code lido" cor={cores.verde} />
            <Botao titulo="Ler de novo" variante="contorno" onPress={() => void abrirCamera()} style={{ paddingHorizontal: 16, marginTop: 0 }} />
          </View>
        ) : (
          <>
            <Text style={[s.sub, { marginBottom: 4 }]}>Fique ao lado da moto e leia o QR Code colado nela.</Text>
            <Botao titulo="Ler QR Code da moto" variante="secundario" desabilitado={!d.pronto} onPress={() => void abrirCamera()} />
          </>
        )}
      </Card>

      {!!erro && (
        <Card style={{ borderColor: cores.vermelho, borderWidth: 2 }}>
          <Text style={[s.valor, { color: cores.vermelho }]} accessibilityLiveRegion="assertive">{erro}</Text>
          {erro.includes('ajustes') && <Botao titulo="Abrir ajustes" variante="contorno" onPress={() => void Linking.openSettings()} />}
        </Card>
      )}

      <Text style={[s.sub, { marginBottom: 8 }]}>3. Ao liberar, a moto é desbloqueada e o tempo do plano ({l.duracaoDias} {l.duracaoDias === 1 ? 'dia' : 'dias'}) começa a contar.</Text>
      <Botao titulo="Liberar moto" desabilitado={!d.pronto || !qr} carregando={fase === 'liberando'} onPress={() => void liberar()} />
    </Tela>
  );
}

const est = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: cores.borda },
  moldura: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  quadro: { width: 240, height: 240, borderRadius: 20, borderWidth: 4, borderColor: cores.amarelo },
  rodape: { position: 'absolute', left: 16, right: 16, bottom: 40, gap: 12 },
  instrucao: { color: '#fff', fontSize: 16, fontWeight: '600', textAlign: 'center' },
});
