import * as Updates from 'expo-updates';
import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cores } from '@/lib/theme';

/** Intervalo mínimo entre verificações ao voltar para o app. */
const INTERVALO_MS = 30 * 60 * 1000;

/**
 * Atualização automática (servidor próprio na API: /api/v1/app-updates).
 * Ao abrir o app a versão nova já é baixada em segundo plano (checkAutomatically ON_LOAD) e entra
 * na próxima abertura. Aqui também verificamos ao voltar para o app e, quando a versão nova
 * estiver baixada, mostramos um aviso para aplicar na hora — sem interromper o que a pessoa faz.
 */
export function AvisoAtualizacao() {
  const [pronta, setPronta] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const ultima = useRef(0);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;
    let ativo = true;
    const verificar = async () => {
      if (Date.now() - ultima.current < INTERVALO_MS) return;
      ultima.current = Date.now();
      try {
        const r = await Updates.checkForUpdateAsync();
        if (!r.isAvailable) return;
        const f = await Updates.fetchUpdateAsync();
        if (ativo && f.isNew) setPronta(true);
      } catch {
        // Sem internet ou servidor fora: tenta de novo na próxima vez.
      }
    };
    void verificar();
    const sub = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') void verificar();
    });
    return () => {
      ativo = false;
      sub.remove();
    };
  }, []);

  if (!pronta) return null;
  return (
    <View style={[s.aviso, { bottom: insets.bottom + 16 }]} accessibilityLiveRegion="polite">
      <Text style={s.txt}>Nova versão do app pronta.</Text>
      <Pressable
        accessibilityRole="button"
        disabled={aplicando}
        onPress={() => {
          setAplicando(true);
          Updates.reloadAsync().catch(() => setAplicando(false));
        }}
        style={({ pressed }) => [s.botao, { opacity: pressed || aplicando ? 0.8 : 1 }]}
      >
        <Text style={s.botaoTxt}>{aplicando ? 'Atualizando…' : 'Atualizar agora'}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  aviso: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: cores.navy,
    borderRadius: 12,
    paddingVertical: 8,
    paddingLeft: 16,
    paddingRight: 8,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  txt: { color: cores.branco, fontSize: 14, flexShrink: 1 },
  botao: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 8, backgroundColor: cores.amarelo },
  botaoTxt: { color: cores.navy, fontWeight: '700', fontSize: 14 },
});
