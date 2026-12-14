import { useLocalSearchParams } from 'expo-router';
import { TelaCheckin } from '@/components/checkin';

/** Aberto pelo link mobloc://checkin/<token> (QR lido pela câmera do celular). */
export default function CheckinPorLink() {
  const { token } = useLocalSearchParams<{ token: string }>();
  return <TelaCheckin qrInicial={token} />;
}
