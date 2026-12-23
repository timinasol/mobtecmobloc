'use client';
import { useEffect, useState } from 'react';
import { BellRing, Share } from 'lucide-react';
import { toast } from 'sonner';
import { ativarPush, cancelarPush, estadoPush, type EstadoPush } from '@/lib/cliente/push';
import { Botao, Cartao } from './ui';

const TEXTO: Record<EstadoPush, string> = {
  ligado: 'Você recebe avisos de pagamento, vencimento e da central neste aparelho.',
  desligado: 'Ligue para receber avisos de pagamento, vencimento e respostas da central neste aparelho.',
  bloqueado: 'As notificações foram bloqueadas no navegador. Libere em Configurações do site (cadeado ao lado do endereço) e volte aqui.',
  'instalar-iphone': 'No iPhone, os avisos chegam depois de colocar o Mobloc na tela de início.',
  indisponivel: 'Este navegador não recebe notificações. Os avisos continuam chegando por WhatsApp e e-mail.',
};

/** Liga/desliga as notificações do navegador neste aparelho (WhatsApp e e-mail seguem de qualquer jeito). */
export function NotificacoesPush() {
  const [estado, setEstado] = useState<EstadoPush | null>(null);
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    void estadoPush().then(setEstado);
  }, []);

  async function alternar() {
    setCarregando(true);
    try {
      if (estado === 'ligado') {
        await cancelarPush();
        setEstado('desligado');
      } else {
        const novo = await ativarPush();
        setEstado(novo);
        if (novo === 'ligado') toast.success('Notificações ligadas neste aparelho.');
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setCarregando(false);
    }
  }

  if (!estado) return null;
  return (
    <Cartao destaque={estado === 'desligado' ? 'azul' : undefined}>
      <p className="flex items-center gap-2 font-semibold text-brand-navy">
        <BellRing className="h-5 w-5 text-brand-blue" aria-hidden /> Notificações neste aparelho
      </p>
      <p className="mt-1 text-sm text-muted">{TEXTO[estado]}</p>
      {estado === 'instalar-iphone' && (
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-brand-navy">
          <li>
            No Safari, toque em <Share className="inline h-4 w-4 align-text-bottom" aria-label="Compartilhar" />.
          </li>
          <li>Escolha “Adicionar à Tela de Início”.</li>
          <li>Abra o Mobloc pelo ícone e ligue as notificações aqui.</li>
        </ol>
      )}
      {(estado === 'ligado' || estado === 'desligado') && (
        <Botao variante={estado === 'ligado' ? 'contorno' : 'primario'} carregando={carregando} onClick={() => void alternar()} className="mt-3">
          {estado === 'ligado' ? 'Desligar notificações' : 'Ligar notificações'}
        </Botao>
      )}
    </Cartao>
  );
}
