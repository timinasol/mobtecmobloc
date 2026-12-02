import FaceDetection from '@react-native-ml-kit/face-detection';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import {
  avancarDesafio,
  INSTRUCAO_DESAFIO,
  MENSAGEM_PROBLEMA,
  novoEstado,
  problemaRosto,
  rostoFrontal,
  sortearDesafios,
  type EstadoDesafio,
  type LeituraRosto,
  type ProvaVida,
} from '@mobloc/shared';
import { Botao, Card, Tela, Titulo, s } from '@/components/ui';
import { api, enviarArquivo } from '@/lib/api';
import { useGet } from '@/lib/hooks';
import { cores } from '@/lib/theme';

/**
 * Verificação de identidade: só a selfie, com prova de vida no aparelho (Google ML Kit).
 * A câmera frontal analisa quadros em sequência, pede desafios sorteados (piscar, sorrir,
 * virar o rosto) e só tira a selfie final com o rosto de frente depois de todos cumpridos.
 * A equipe aprova o cadastro no painel.
 */
const TEMPO_LIMITE_MS = 45_000;

type Fase = 'inicio' | 'camera' | 'enviando' | 'enviado';

async function lerQuadro(camera: CameraView): Promise<LeituraRosto> {
  const foto = await camera.takePictureAsync({ quality: 0.25, skipProcessing: true, shutterSound: false });
  const rostos = await FaceDetection.detect(foto.uri, { classificationMode: 'all', performanceMode: 'fast', minFaceSize: 0.15 });
  const r = rostos[0];
  if (!r) return { rostos: 0 };
  return {
    rostos: rostos.length,
    tamanho: r.frame.width / Math.min(foto.width, foto.height),
    olhoEsquerdo: r.leftEyeOpenProbability,
    olhoDireito: r.rightEyeOpenProbability,
    sorriso: r.smilingProbability,
    yaw: r.rotationY,
  };
}

export default function Documentos() {
  const { data: enviados } = useGet<Array<{ tipo: string; provaVidaOk: boolean }>>('/me/documentos');
  const jaVerificado = !!enviados?.some((d) => d.tipo === 'SELFIE' && d.provaVidaOk);
  const [permissao, pedirPermissao] = useCameraPermissions();
  const [fase, setFase] = useState<Fase>('inicio');
  const [instrucao, setInstrucao] = useState('');
  const [aviso, setAviso] = useState('');
  const [passo, setPasso] = useState({ atual: 0, total: 0 });
  const camera = useRef<CameraView>(null);
  const ativo = useRef(false);

  useEffect(() => () => {
    ativo.current = false;
  }, []);

  async function comecar() {
    const p = permissao?.granted ? permissao : await pedirPermissao();
    if (!p.granted) {
      Alert.alert('Câmera bloqueada', 'Libere a câmera para tirar a selfie de verificação.', [
        { text: 'Agora não', style: 'cancel' },
        { text: 'Abrir ajustes', onPress: () => void Linking.openSettings() },
      ]);
      return;
    }
    setAviso('');
    setFase('camera');
  }

  /** Roda quando a câmera está pronta: desafios → selfie frontal → envio. */
  async function verificar() {
    if (ativo.current || !camera.current) return;
    ativo.current = true;
    const desafios = sortearDesafios(2);
    const inicio = Date.now();
    let quadros = 0;
    try {
      for (const [i, desafio] of desafios.entries()) {
        setPasso({ atual: i + 1, total: desafios.length + 1 });
        setInstrucao(INSTRUCAO_DESAFIO[desafio]);
        let estado: EstadoDesafio = novoEstado(desafio);
        while (!estado.concluido) {
          if (!ativo.current || !camera.current) return;
          if (Date.now() - inicio > TEMPO_LIMITE_MS) throw new Error('TEMPO');
          const leitura = await lerQuadro(camera.current);
          quadros++;
          const problema = problemaRosto(leitura);
          setAviso(problema ? MENSAGEM_PROBLEMA[problema] : '');
          estado = avancarDesafio(estado, leitura);
        }
      }

      setPasso({ atual: desafios.length + 1, total: desafios.length + 1 });
      setInstrucao('Agora olhe para a câmera, sem sorrir');
      let selfie: string | null = null;
      while (!selfie) {
        if (!ativo.current || !camera.current) return;
        if (Date.now() - inicio > TEMPO_LIMITE_MS) throw new Error('TEMPO');
        const leitura = await lerQuadro(camera.current);
        quadros++;
        const problema = problemaRosto(leitura);
        setAviso(problema ? MENSAGEM_PROBLEMA[problema] : '');
        if (!rostoFrontal(leitura)) continue;
        // Foto final em qualidade de documento; confere de novo que é um rosto de frente.
        const foto = await camera.current.takePictureAsync({ quality: 0.8, shutterSound: false });
        const final = await FaceDetection.detect(foto.uri, { classificationMode: 'all', performanceMode: 'accurate' });
        const r = final[0];
        if (final.length === 1 && r && Math.abs(r.rotationY) <= 15) selfie = foto.uri;
      }

      ativo.current = false;
      setFase('enviando');
      const provaVida: ProvaVida = {
        versao: 'mlkit-1',
        desafios,
        quadrosAnalisados: quadros,
        duracaoMs: Date.now() - inicio,
        concluidaEm: new Date().toISOString(),
      };
      await enviarArquivo('/me/documentos', selfie, { tipo: 'SELFIE', provaVida: JSON.stringify(provaVida) });
      await api('/me/kyc/enviar', { method: 'POST', body: {} });
      setFase('enviado');
    } catch (e) {
      ativo.current = false;
      setFase('inicio');
      setAviso(
        (e as Error).message === 'TEMPO'
          ? 'Não deu tempo. Procure um lugar bem iluminado, tire óculos escuros ou boné e tente de novo.'
          : `Não foi possível concluir: ${(e as Error).message}`,
      );
    }
  }

  function cancelar() {
    ativo.current = false;
    setFase('inicio');
  }

  if (fase === 'camera') {
    return (
      <View style={{ flex: 1, backgroundColor: cores.navy }}>
        <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="front" mirror onCameraReady={() => void verificar()} />
        <View style={est.moldura} pointerEvents="none" accessible={false}>
          <View style={est.circulo} />
        </View>
        <View style={est.topo}>
          <Text style={est.passo} accessibilityLiveRegion="polite">
            Passo {passo.atual} de {passo.total || 3}
          </Text>
          <Text style={est.instrucao} accessibilityLiveRegion="assertive">
            {instrucao || 'Preparando a câmera…'}
          </Text>
          {!!aviso && <Text style={est.aviso}>{aviso}</Text>}
        </View>
        <View style={est.rodape}>
          <Botao titulo="Cancelar" variante="contorno" onPress={cancelar} style={{ backgroundColor: cores.branco }} />
        </View>
      </View>
    );
  }

  if (fase === 'enviando') {
    return (
      <Tela>
        <Titulo sub="Isso leva só alguns segundos.">Enviando sua selfie…</Titulo>
      </Tela>
    );
  }

  if (fase === 'enviado' || jaVerificado) {
    return (
      <Tela>
        <Titulo sub="Nossa equipe confere seu cadastro e avisa pelo app assim que for aprovado.">Selfie enviada!</Titulo>
        <Botao titulo="Ir para o início" onPress={() => router.replace('/(app)/(tabs)')} />
        {jaVerificado && fase !== 'enviado' && <Botao titulo="Refazer a selfie" variante="contorno" onPress={() => void comecar()} />}
      </Tela>
    );
  }

  return (
    <Tela>
      <Titulo sub="Só uma selfie, sem documento. Ela é criptografada e usada apenas para conferir que é você.">Verifique sua identidade</Titulo>
      <Card>
        <Text style={s.valor}>Como funciona</Text>
        <Text style={[s.sub, { marginTop: 6 }]}>1. Encaixe o rosto no círculo, com boa luz.</Text>
        <Text style={s.sub}>2. Faça os gestos que aparecerem na tela (piscar, sorrir ou virar o rosto).</Text>
        <Text style={s.sub}>3. Olhe para a câmera: a selfie é tirada sozinha.</Text>
        <Text style={[s.sub, { marginTop: 6 }]}>Tire óculos escuros, boné e máscara. Foto de foto ou de tela não passa.</Text>
      </Card>
      {!!aviso && <Text style={{ color: cores.vermelho, marginBottom: 8 }} accessibilityLiveRegion="polite">{aviso}</Text>}
      <Botao titulo="Tirar selfie" onPress={() => void comecar()} />
    </Tela>
  );
}

const est = StyleSheet.create({
  moldura: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  circulo: { width: 260, height: 340, borderRadius: 170, borderWidth: 4, borderColor: cores.branco },
  topo: { position: 'absolute', top: 48, left: 16, right: 16, backgroundColor: 'rgba(43,58,88,0.85)', borderRadius: 16, padding: 16 },
  passo: { color: cores.branco, fontSize: 13, opacity: 0.85 },
  instrucao: { color: cores.branco, fontSize: 22, fontWeight: '700', marginTop: 4 },
  aviso: { color: cores.amarelo, fontSize: 15, marginTop: 8, fontWeight: '600' },
  rodape: { position: 'absolute', bottom: 32, left: 16, right: 16 },
});
