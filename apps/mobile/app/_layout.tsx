import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AvisoAtualizacao } from '@/components/atualizacao';
import { AuthProvider } from '@/lib/auth';
import { cores } from '@/lib/theme';

export default function RootLayout() {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1 } } }));
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerTintColor: cores.navy, headerStyle: { backgroundColor: cores.bg }, headerShadowVisible: false, contentStyle: { backgroundColor: cores.bg }, headerBackTitle: 'Voltar' }}>
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="(auth)" options={{ headerShown: false }} />
            <Stack.Screen name="(app)" options={{ headerShown: false }} />
          </Stack>
          <AvisoAtualizacao />
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
