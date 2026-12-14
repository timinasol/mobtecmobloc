import { Redirect, Stack, type ErrorBoundaryProps } from 'expo-router';
import { Text, View } from 'react-native';
import { Botao, s } from '@/components/ui';
import { useEffect } from 'react';
import { useAuth } from '@/lib/auth';
import { registrarPush } from '@/lib/push';
import { cores } from '@/lib/theme';

export default function AppLayout() {
  const { usuario, carregando } = useAuth();
  useEffect(() => {
    if (usuario) void registrarPush().catch(() => undefined);
  }, [usuario]);
  if (!carregando && !usuario) return <Redirect href="/(auth)/login" />;
  return (
    <Stack screenOptions={{ headerTintColor: cores.navy, headerStyle: { backgroundColor: cores.bg }, headerShadowVisible: false, headerBackTitle: 'Voltar' }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="documentos" options={{ title: 'Verificação' }} />
      <Stack.Screen name="moto/[id]" options={{ title: 'Moto' }} />
      <Stack.Screen name="pagamento/[id]" options={{ title: 'Pagamento' }} />
      <Stack.Screen name="renovar" options={{ title: 'Renovar locação' }} />
      <Stack.Screen name="contrato/[id]" options={{ title: 'Contrato' }} />
      <Stack.Screen name="checkin/index" options={{ title: 'Check-in' }} />
      <Stack.Screen name="checkin/[token]" options={{ title: 'Check-in' }} />
      <Stack.Screen name="chamado-novo" options={{ title: 'Abrir chamado' }} />
      <Stack.Screen name="chat" options={{ title: 'Central Mobloc' }} />
      <Stack.Screen name="vistorias" options={{ title: 'Vistorias' }} />
      <Stack.Screen name="notificacoes" options={{ title: 'Notificações' }} />
      <Stack.Screen name="cartoes" options={{ title: 'Cartões' }} />
    </Stack>
  );
}

/** Erro numa tela: mostra o motivo e deixa tentar de novo, em vez de fechar o app. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={[s.tela, s.conteudo, { justifyContent: 'center' }]}>
      <Text style={s.titulo}>Algo deu errado nesta tela</Text>
      <Text style={[s.sub, { marginTop: 8 }]}>Tente de novo. Se continuar, mande um print desta mensagem para a central.</Text>
      <Text selectable style={[s.sub, { marginTop: 12, fontSize: 12 }]}>{error.message}</Text>
      <Botao titulo="Tentar de novo" onPress={() => void retry()} style={{ marginTop: 16 }} />
    </View>
  );
}
