'use client';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, LockOpen, QrCode, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { LeitorQr } from '@/components/cliente/leitor-qr';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { post } from '@/hooks/use-api';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

interface Resultado { locacao: { id: string; status: string }; liberacao: 'ENVIADO' | 'JA_NO_ESTADO' | 'AGENDADO' }

/**
 * Liberação da moto na entrega: um usuário autorizado (permissão "Liberar a moto lendo o QR Code dela") lê o QR
 * colado na moto. A API confere que é a moto desta locação e que contrato, pagamento e vistoria estão em dia,
 * e só então manda o desbloqueio. A locação começa a contar nesse momento.
 */
export function LiberarMotoQr({ locacaoId, moto, onLiberada }: { locacaoId: string; moto: string; onLiberada?: () => void }) {
  const { tem } = useAuth();
  const qc = useQueryClient();
  const [lendo, setLendo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [feito, setFeito] = useState<Resultado['liberacao'] | null>(null);

  if (!tem('vistorias.liberar_moto')) {
    return (
      <Card className="flex gap-3">
        <ShieldAlert className="h-6 w-6 shrink-0 text-brand-yellow" aria-hidden />
        <div>
          <p className="font-semibold">A moto continua bloqueada</p>
          <p className="mt-1 text-sm text-muted">Só um usuário autorizado libera a moto lendo o QR Code dela. Chame o responsável pela entrega.</p>
        </div>
      </Card>
    );
  }

  async function liberar(qr: string) {
    setLendo(false);
    setEnviando(true);
    setErro('');
    try {
      const r = await post<Resultado>(`/locacoes/${locacaoId}/liberar-qr`, { qr });
      setFeito(r.liberacao);
      toast.success(r.liberacao === 'AGENDADO' ? 'Liberação enviada: a moto desbloqueia assim que o rastreador responder.' : 'Moto liberada. A locação começou agora.');
      void qc.invalidateQueries();
      onLiberada?.();
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Não deu para liberar agora. Tente de novo.');
    } finally {
      setEnviando(false);
    }
  }

  if (feito) {
    return (
      <Card className="flex gap-3 border-success/40">
        <CheckCircle2 className="h-6 w-6 shrink-0 text-success" aria-hidden />
        <div>
          <p className="font-semibold">Moto liberada</p>
          <p className="mt-1 text-sm text-muted">{moto} desbloqueada. O tempo da locação começou a contar agora.</p>
        </div>
      </Card>
    );
  }

  return (
    <Card>
      <div className="flex gap-3">
        <LockOpen className="h-6 w-6 shrink-0 text-brand-blue" aria-hidden />
        <div className="min-w-0">
          <p className="font-semibold">Liberar a moto</p>
          <p className="mt-1 text-sm text-muted">
            Leia o QR Code colado na {moto}. O sistema confere se é a moto certa, se o contrato está assinado e o pagamento confirmado, e então desbloqueia.
          </p>
        </div>
      </div>
      {erro && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-danger">{erro}</p>}
      <Button className="mt-4 min-h-12 w-full" loading={enviando} onClick={() => setLendo(true)}>
        <QrCode className="h-5 w-5" aria-hidden /> {erro ? 'Ler o QR de novo' : 'Ler QR Code da moto'}
      </Button>
      {lendo && <LeitorQr onLer={(t) => void liberar(t)} onCancelar={() => setLendo(false)} />}
    </Card>
  );
}
