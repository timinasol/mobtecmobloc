import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { PanResponder, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { cores } from '@/lib/theme';

export interface AssinaturaPadRef {
  limpar: () => void;
  vazia: () => boolean;
  /** PNG da assinatura como data URI (fundo branco). */
  exportar: () => Promise<string>;
}

interface SvgComDataUrl {
  toDataURL: (cb: (base64: string) => void, opts?: { width: number; height: number }) => void;
}

/**
 * Quadro de assinatura nativo (react-native-svg), sem WebView — a WebView fechava o app em alguns
 * Android. O traço é desenhado em SVG e exportado em PNG pelo próprio react-native-svg.
 */
export const AssinaturaPad = forwardRef<AssinaturaPadRef, { altura?: number }>(function AssinaturaPad({ altura = 260 }, ref) {
  const [tracos, setTracos] = useState<string[]>([]);
  const atual = useRef('');
  const [, redesenhar] = useState(0);
  const [largura, setLargura] = useState(0);
  const svg = useRef<SvgComDataUrl | null>(null);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          const { locationX: x, locationY: y } = e.nativeEvent;
          atual.current = `M${x.toFixed(1)},${y.toFixed(1)}`;
          redesenhar((n) => n + 1);
        },
        onPanResponderMove: (e) => {
          const { locationX: x, locationY: y } = e.nativeEvent;
          atual.current += ` L${x.toFixed(1)},${y.toFixed(1)}`;
          redesenhar((n) => n + 1);
        },
        onPanResponderRelease: () => {
          const t = atual.current;
          atual.current = '';
          if (t) setTracos((ts) => [...ts, t.includes('L') ? t : `${t} l0.1,0.1`]);
        },
      }),
    [],
  );

  useImperativeHandle(ref, () => ({
    limpar: () => {
      atual.current = '';
      setTracos([]);
    },
    vazia: () => tracos.length === 0,
    exportar: () =>
      new Promise<string>((resolve, reject) => {
        if (!svg.current) return reject(new Error('Quadro de assinatura indisponível.'));
        svg.current.toDataURL((b64) => resolve(`data:image/png;base64,${b64}`), { width: Math.round(largura) || 600, height: altura });
      }),
  }), [tracos, largura, altura]);

  return (
    <View
      style={{ height: altura, borderWidth: 1, borderColor: cores.borda, borderRadius: 12, overflow: 'hidden', backgroundColor: cores.branco }}
      onLayout={(e: LayoutChangeEvent) => setLargura(e.nativeEvent.layout.width)}
      accessibilityLabel="Quadro de assinatura. Desenhe sua assinatura com o dedo."
      {...pan.panHandlers}
    >
      {largura > 0 && (
        <View pointerEvents="none">
        <Svg ref={(r) => { svg.current = r as unknown as SvgComDataUrl | null; }} width={largura} height={altura}>
          <Rect x={0} y={0} width={largura} height={altura} fill="#FFFFFF" />
          {[...tracos, atual.current].filter(Boolean).map((d, i) => (
            <Path key={i} d={d} stroke={cores.navy} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          ))}
        </Svg>
        </View>
      )}
    </View>
  );
});
