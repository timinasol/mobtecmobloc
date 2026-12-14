import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import { duracaoCurta, hexDaCor } from '@mobloc/shared';
import { s } from '@/components/ui';
import { cores, corVidaUtil, dataHora } from '@/lib/theme';

const ICONE = 30;
const ALTURA = 14;

function useAgora(intervaloMs: number) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), intervaloMs);
    return () => clearInterval(t);
  }, [intervaloMs]);
  return agora;
}

/**
 * Tempo de locação como barra de carregamento: enche do início ao fim do período,
 * com a moto (na cor dela) andando na ponta. Atualiza sozinha; tocar alterna
 * entre o tempo que falta e o tempo já usado.
 */
export function TempoLocacao({ inicio, fim, corMoto }: { inicio: string; fim: string; corMoto: string }) {
  const agora = useAgora(15_000);
  const ini = new Date(inicio).getTime();
  const fimMs = new Date(fim).getTime();
  const total = Math.max(1, fimMs - ini);
  const usado = Math.min(Math.max(0, agora - ini), total);
  const restante = fimMs - agora;
  const vencida = restante <= 0;
  const pct = Math.round((usado / total) * 1000) / 10;
  const [mostrarUsado, setMostrarUsado] = useState(false);
  const [largura, setLargura] = useState(0);
  const anim = useRef(new Animated.Value(0)).current;
  const primeira = useRef(true);

  useEffect(() => {
    let vivo = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduzir) => {
      if (!vivo) return;
      if (reduzir || !primeira.current) anim.setValue(pct);
      else Animated.timing(anim, { toValue: pct, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
      primeira.current = false;
    });
    return () => {
      vivo = false;
    };
  }, [pct, anim]);

  const corBarra = vencida ? cores.vermelho : corVidaUtil(pct);
  const larguraFill = anim.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] });
  const posMoto = anim.interpolate({ inputRange: [0, 100], outputRange: [0, Math.max(0, largura - ICONE)] });

  const destaque = vencida ? `Venceu há ${duracaoCurta(-restante)}` : mostrarUsado ? `${duracaoCurta(usado)} de uso` : `Faltam ${duracaoCurta(restante)}`;
  const apoio = vencida ? 'Renove para continuar rodando.' : mostrarUsado ? `${pct.toLocaleString('pt-BR')}% do período` : `de ${duracaoCurta(total)} contratados`;

  return (
    <Pressable
      onPress={() => setMostrarUsado((v) => !v)}
      accessibilityRole="button"
      accessibilityLabel={`Tempo de locação. ${destaque}. ${apoio}`}
      accessibilityHint="Toque para alternar entre o tempo que falta e o tempo usado"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
    >
      <Text style={[s.titulo, { fontSize: 22, color: vencida ? cores.vermelho : cores.navy }]}>{destaque}</Text>
      <Text style={s.sub}>{apoio}</Text>

      <View style={{ marginTop: 14, height: ICONE + 4, justifyContent: 'flex-end' }} onLayout={(e: LayoutChangeEvent) => setLargura(e.nativeEvent.layout.width)}>
        <Animated.View style={{ position: 'absolute', top: 0, left: 0, transform: [{ translateX: posMoto }] }}>
          <MaterialCommunityIcons name="moped-electric" size={ICONE - 4} color={hexDaCor(corMoto)} style={{ textShadowColor: cores.branco, textShadowRadius: 2 }} />
        </Animated.View>
      </View>
      <View style={{ height: ALTURA, borderRadius: 99, backgroundColor: cores.borda, overflow: 'hidden' }}>
        <Animated.View style={{ height: '100%', width: larguraFill, borderRadius: 99, backgroundColor: corBarra }} />
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
        <View>
          <Text style={[s.sub, { fontSize: 12 }]}>Retirada</Text>
          <Text style={s.valor}>{dataHora(inicio)}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[s.sub, { fontSize: 12 }]}>Devolução</Text>
          <Text style={s.valor}>{dataHora(fim)}</Text>
        </View>
      </View>
      <Text style={[s.sub, { fontSize: 12, marginTop: 8, textAlign: 'center' }]}>
        Toque na barra para ver {mostrarUsado ? 'quanto falta' : 'quanto já usou'}
      </Text>
    </Pressable>
  );
}
