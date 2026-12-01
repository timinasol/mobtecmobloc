import { Redirect } from 'expo-router';
import { Carregando } from '@/components/ui';
import { useAuth } from '@/lib/auth';

export default function Index() {
  const { usuario, carregando } = useAuth();
  if (carregando) return <Carregando />;
  return <Redirect href={usuario ? '/(app)/(tabs)' : '/(auth)/login'} />;
}
