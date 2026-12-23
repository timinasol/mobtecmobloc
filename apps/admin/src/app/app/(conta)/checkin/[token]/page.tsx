'use client';
import { useParams } from 'next/navigation';
import { TelaCheckin } from '@/components/cliente/tela-checkin';

/** Aberto pelo QR Code da moto lido com a câmera comum do celular (https://<painel>/app/checkin/<token>). */
export default function CheckinPorLink() {
  const { token } = useParams<{ token: string }>();
  return <TelaCheckin qrInicial={token} />;
}
