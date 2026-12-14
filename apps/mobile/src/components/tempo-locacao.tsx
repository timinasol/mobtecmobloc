import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Text, View, type LayoutChangeEvent } from 'react-native';
import { contagemRegressiva, duracaoCurta, hexDaCor, percentualRestante } from '@mobloc/shared';
import { s } from '@/components/ui';
import { cores, dataHora } from '@/lib/theme';

const ICONE = 30;
const ALTURA = 16;

function useAgora(intervaloMs: number) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), intervaloMs);
    return () => clearInterval(t);
  }, [intervaloMs]);
  return agora;
}

/** Cor pelo que resta: verde com folga, amarelo na metade final, vermelho perto do fim. */
function corRestante(pct: number) {
  if (pct <= 15) return cores.vermelho;
  if (pct <= 50) return cores.amarelo;
  return cores.verde;
}

/**
 * Tempo de locação em tempo real: a barra começa cheia (100%) e vai esvaziando a cada segundo
 * até o fim do período, com a moto (na cor dela) na ponta. Mostra a contagem regressiva e o
 * percentual que ainda resta.
 */
export function TempoLocacao({ inicio, fim, corMoto, rotuloInicio = 'Início', rotuloFim = 'Devolução', avisoVencida = 'Renove para continuar rodando.' }: {
  inicio: string;
  fim: string;
  corMoto: string;
  rotuloInicio?: string;
  rotuloFim?: string;
  avisoVencida?: string;
}) {
  const agora = useAgora(1000);
  const ini = new Date(inicio).getTime();
  const fimMs = new Date(fim).getTime();
  const total = Math.max(1, fimMs - ini);
  const restante = fimMs - agora;
  const vencida = restante <= 0;
  const naoComecou = agora < ini;
  const pct = percentualRestante(ini, fimMs, agora);
  const [largura, setLargura] = useState(0);
  const cor = vencida ? cores.vermelho : corRestante(pct);
  const posMoto = Math.max(0, ((largura - ICONE) * pct) / 100);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={vencida ? `Prazo vencido há ${duracaoCurta(-restante)}` : `Faltam ${duracaoCurta(restante)}, ${Math.round(pct)}% do prazo`}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <View style={{ flexShrink: 1 }}>
          <Text style={[s.sub, { fontSize: 12 }]}>{vencida ? 'Venceu há' : naoComecou ? 'Começa em' : 'Tempo restante'}</Text>
          <Text style={[s.titulo, { fontSize: 26, color: vencida ? cores.vermelho : cores.navy, fontVariant: ['tabular-nums'] }]}>
            {contagemRegressiva(vencida ? -restante : naoComecou ? ini - agora : restante)}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[s.titulo, { fontSize: 26, color: cor, fontVariant: ['tabular-nums'] }]}>{pct.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%</Text>
          <Text style={[s.sub, { fontSize: 12 }]}>de {duracaoCurta(total)}</Text>
        </View>
      </View>

      <View style={{ marginTop: 12, height: ICONE + 2 }} onLayout={(e: LayoutChangeEvent) => setLargura(e.nativeEvent.layout.width)}>
        <View style={{ position: 'absolute', bottom: 0, left: posMoto }}>
          <MaterialCommunityIcons name="moped-electric" size={ICONE - 4} color={hexDaCor(corMoto)} style={{ transform: [{ scaleX: -1 }] }} />
        </View>
      </View>
      <View style={{ height: ALTURA, borderRadius: 99, backgroundColor: cores.borda, overflow: 'hidden' }}>
        <View style={{ height: '100%', width: `${pct}%`, borderRadius: 99, backgroundColor: cor }} />
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
        <View>
          <Text style={[s.sub, { fontSize: 12 }]}>{rotuloInicio}</Text>
          <Text style={s.valor}>{dataHora(inicio)}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[s.sub, { fontSize: 12 }]}>{rotuloFim}</Text>
          <Text style={s.valor}>{dataHora(fim)}</Text>
        </View>
      </View>
      {vencida && <Text style={[s.sub, { marginTop: 8, color: cores.vermelho }]}>{avisoVencida}</Text>}
    </View>
  );
}
