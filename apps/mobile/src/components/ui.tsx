import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { cores } from '@/lib/theme';

export function Tela({ children, scroll = true, style }: { children: ReactNode; scroll?: boolean; style?: ViewStyle }) {
  return (
    <SafeAreaView style={[s.tela, style]} edges={['top']}>
      {scroll ? <ScrollView contentContainerStyle={s.conteudo} keyboardShouldPersistTaps="handled">{children}</ScrollView> : <View style={[s.conteudo, { flex: 1 }]}>{children}</View>}
    </SafeAreaView>
  );
}

export function Titulo({ children, sub }: { children: ReactNode; sub?: string }) {
  return (
    <View style={{ marginBottom: 16 }}>
      <Text style={s.titulo}>{children}</Text>
      {sub && <Text style={s.sub}>{sub}</Text>}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Botao({ titulo, onPress, variante = 'primario', carregando, desabilitado, style }: { titulo: string; onPress?: () => void; variante?: 'primario' | 'secundario' | 'contorno' | 'perigo'; carregando?: boolean; desabilitado?: boolean; style?: ViewStyle }) {
  const bg = { primario: cores.azul, secundario: cores.amarelo, contorno: cores.branco, perigo: cores.vermelho }[variante];
  const fg = variante === 'secundario' ? cores.navy : variante === 'contorno' ? cores.navy : cores.branco;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={desabilitado || carregando}
      style={({ pressed }) => [s.botao, { backgroundColor: bg, opacity: desabilitado ? 0.5 : pressed ? 0.85 : 1, borderWidth: variante === 'contorno' ? 1 : 0 }, style]}
    >
      {carregando ? <ActivityIndicator color={fg} /> : <Text style={[s.botaoTxt, { color: fg }]}>{titulo}</Text>}
    </Pressable>
  );
}

export function Campo({ rotulo, ...p }: TextInputProps & { rotulo: string }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.rotulo}>{rotulo}</Text>
      <TextInput placeholderTextColor={cores.muted} style={s.input} {...p} />
    </View>
  );
}

export function Selo({ texto, cor = cores.azul }: { texto: string; cor?: string }) {
  return <Text style={[s.selo, { color: cor, backgroundColor: `${cor}1A` }]}>{texto}</Text>;
}

export function Linha({ rotulo, valor }: { rotulo: string; valor: ReactNode }) {
  return (
    <View style={s.linha}>
      <Text style={s.sub}>{rotulo}</Text>
      {typeof valor === 'string' || typeof valor === 'number' ? <Text style={s.valor}>{valor}</Text> : valor}
    </View>
  );
}

export function Carregando() {
  return <ActivityIndicator style={{ marginTop: 40 }} color={cores.azul} />;
}

export function Vazio({ texto }: { texto: string }) {
  return <Text style={[s.sub, { textAlign: 'center', marginTop: 24 }]}>{texto}</Text>;
}

/** Barra de progresso (vida útil da locação, bateria). */
export function Barra({ pct, cor }: { pct: number; cor: string }) {
  return (
    <View style={s.barraFundo}>
      <View style={[s.barra, { width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: cor }]} />
    </View>
  );
}

export const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.bg },
  conteudo: { padding: 20, paddingBottom: 40 },
  titulo: { fontSize: 24, fontWeight: '700', color: cores.navy },
  sub: { fontSize: 14, color: cores.muted, marginTop: 2 },
  valor: { fontSize: 15, fontWeight: '600', color: cores.navy },
  card: { backgroundColor: cores.branco, borderRadius: 16, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: cores.borda },
  botao: { height: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, borderColor: cores.borda, marginTop: 8 },
  botaoTxt: { fontSize: 16, fontWeight: '600' },
  rotulo: { fontSize: 13, fontWeight: '600', color: cores.navy, marginBottom: 6 },
  input: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.branco, paddingHorizontal: 14, fontSize: 16, color: cores.navy },
  selo: { alignSelf: 'flex-start', fontSize: 12, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, overflow: 'hidden' },
  linha: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: cores.borda },
  barraFundo: { height: 10, borderRadius: 99, backgroundColor: cores.borda, overflow: 'hidden', marginTop: 8 },
  barra: { height: '100%', borderRadius: 99 },
});
