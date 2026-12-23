'use client';
import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { ehIphone, instalado } from '@/lib/cliente/push';
import { Botao, Cartao } from './ui';

interface EventoInstalar extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Atalho para colocar o webapp na tela de início (Android/Chrome oferece o botão; iPhone é pelo Compartilhar). */
export function InstalarApp() {
  const [evento, setEvento] = useState<EventoInstalar | null>(null);
  const [jaInstalado, setJaInstalado] = useState(true);

  useEffect(() => {
    setJaInstalado(instalado());
    const pegar = (e: Event) => {
      e.preventDefault();
      setEvento(e as EventoInstalar);
    };
    window.addEventListener('beforeinstallprompt', pegar);
    return () => window.removeEventListener('beforeinstallprompt', pegar);
  }, []);

  if (jaInstalado || (!evento && !ehIphone())) return null;
  return (
    <Cartao>
      <p className="flex items-center gap-2 font-semibold text-brand-navy">
        <Download className="h-5 w-5 text-brand-blue" aria-hidden /> Mobloc na tela de início
      </p>
      <p className="mt-1 text-sm text-muted">
        {evento ? 'Abra o Mobloc com um toque, como um aplicativo.' : 'No Safari, toque em Compartilhar e depois em “Adicionar à Tela de Início”.'}
      </p>
      {evento && (
        <Botao
          variante="contorno"
          className="mt-3"
          onClick={async () => {
            await evento.prompt();
            const r = await evento.userChoice;
            if (r.outcome === 'accepted') setJaInstalado(true);
            setEvento(null);
          }}
        >
          Instalar o Mobloc
        </Botao>
      )}
    </Cartao>
  );
}
