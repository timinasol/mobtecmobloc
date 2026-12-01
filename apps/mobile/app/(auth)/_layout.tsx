import { Stack } from 'expo-router';
import { cores } from '@/lib/theme';

export default function AuthLayout() {
  return <Stack screenOptions={{ headerTintColor: cores.navy, headerStyle: { backgroundColor: cores.bg }, headerShadowVisible: false, headerTitle: '' }} />;
}
