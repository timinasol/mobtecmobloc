import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { cores } from '@/lib/theme';

const icone = (nome: keyof typeof Ionicons.glyphMap) => ({ color, size }: { color: string; size: number }) => <Ionicons name={nome} color={color} size={size} />;

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: cores.azul, tabBarInactiveTintColor: cores.muted, tabBarStyle: { borderTopColor: cores.borda } }}>
      <Tabs.Screen name="index" options={{ title: 'Minha moto', tabBarIcon: icone('flash') }} />
      <Tabs.Screen name="motos" options={{ title: 'Motos', tabBarIcon: icone('bicycle') }} />
      <Tabs.Screen name="pagamentos" options={{ title: 'Pagamentos', tabBarIcon: icone('card') }} />
      <Tabs.Screen name="suporte" options={{ title: 'Suporte', tabBarIcon: icone('chatbubbles') }} />
      <Tabs.Screen name="perfil" options={{ title: 'Perfil', tabBarIcon: icone('person') }} />
    </Tabs>
  );
}
