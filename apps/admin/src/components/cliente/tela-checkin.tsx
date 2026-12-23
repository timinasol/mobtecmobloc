'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CheckCircle2, CircleX } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { lerQrCheckin } from '@mobloc/shared';
import { ApiError } from '@/lib/api';
import { apiCliente } from '@/lib/cliente/api';
import { useGet } from '@/lib/cliente/hooks';
import { localizacaoAtual } from '@/lib/cliente/navegador';
import { LeitorQr } from './leitor-qr';
import { Aviso, Botao, BotaoLink, Cartao, Carregando, Selo, Tela } from './ui';

interface Situacao {
  locacao: null | { id: string; plano: string; duracaoDias: number; duracao: string; moto: { nome: string; cor: string } };
  itens: Array<{ item: string; rotulo: string; ok: boolean; detalhe: string }>;
  pronto: boolean;
  /** EQUIPE: um usuário autorizado da empresa lê o QR na entrega; o cliente só acompanha. */
  quemLibera?: 'EQUIPE' | 'CLIENTE';
}

type Fase = 'conferir' | 'camera' | 'liberando' | 'liberada';

/**
 * Check-in da locação: confere cadastro, reserva, contrato, pagamento e vistoria; o cliente lê o QR
 * Code colado na moto e o webapp pede a liberação (desbloqueio) com a localização do celular.
 * `qrInicial` vem do link https://<painel>/app/checkin/<token> aberto pela câmera — nunca libera sozinho.
 */
export function TelaCheckin({ qrInicial }: { qrInicial?: string }) {
  const sit = useGet<Situacao>('/me/checkin');
  const qc = useQueryClient();
  const router = useRouter();
  const [fase, setFase] = useState<Fase>('conferir');
  const [qr, setQr] = useState<string | undefined>(qrInicial && lerQrCheckin(qrInicial) ? qrInicial : undefined);
  const [erro, setErro] = useState('');

  function aoLer(texto: string) {
    if (!lerQrCheckin(texto)) {
      setErro('Esse QR Code não é de uma moto Mobloc. Leia o código colado na moto.');
      setFase('conferir');
      return;
    }
    setQr(texto);
    setErro('');
    setFase('conferir');
  }

  async function liberar() {
    if (!qr) return;
    setErro('');
    setFase('liberando');
    try {
      const pos = await localizacaoAtual();
      await apiCliente('/me/checkin', { body: { qr, ...(pos ?? {}) } });
      await qc.invalidateQueries({ queryKey: ['cliente'] });
      setFase('liberada');
    } catch (e) {
      const err = e as ApiError;
      if (err instanceof ApiError && err.code === 'LOCALIZACAO_OBRIGATORIA') setErro('Permita a localização para este site: é como confirmamos que você está ao lado da moto.');
      else setErro(err.message || 'Não deu para liberar agora. Tente de novo.');
      if (err instanceof ApiError && (err.code === 'QR_DE_OUTRA_MOTO' || err.code === 'QR_INVALIDO')) setQr(undefined);
      setFase('conferir');
    }
  }

  if (fase === 'camera') return <LeitorQr onLer={aoLer} onCancelar={() => setFase('conferir')} />;

  if (sit.isLoading) {
    return (
      <Tela voltar="/app">
        <Carregando />
      </Tela>
    );
  }
  const d = sit.data;

  if (fase === 'liberada') {
    return (
      <Tela>
        <div className="mb-6 mt-8 text-center">
          <CheckCircle2 className="mx-auto h-20 w-20 text-success" aria-hidden />
          <h1 className="mt-3 text-2xl font-bold text-brand-navy" role="status">
            Moto liberada!
          </h1>
          <p className="text-muted">Boa viagem. O tempo da locação começou a contar agora.</p>
        </div>
        <Botao onClick={() => router.replace('/app')}>Ver minha locação</Botao>
      </Tela>
    );
  }

  if (!d?.locacao) {
    return (
      <Tela titulo="Check-in" sub="Não há locação esperando liberação agora." voltar="/app">
        <p className="mb-4 text-sm text-muted">O check-in fica disponível depois que a equipe faz a vistoria de entrega da moto.</p>
        <BotaoLink href="/app" variante="contorno">
          Voltar ao início
        </BotaoLink>
      </Tela>
    );
  }

  const l = d.locacao;
  if (d.quemLibera !== 'CLIENTE') {
    return (
      <Tela titulo="Liberação da moto" sub={`${l.moto.nome} · plano ${l.plano}`} voltar="/app">
        <Cartao>
          <h2 className="mb-2 text-sm font-semibold text-brand-navy">Conferência</h2>
          <ul>
            {d.itens.map((i) => (
              <li key={i.item} className="flex items-start gap-3 border-b border-border py-2 last:border-0">
                {i.ok ? <CheckCircle2 className="h-6 w-6 shrink-0 text-success" aria-label="ok" /> : <CircleX className="h-6 w-6 shrink-0 text-danger" aria-label="pendente" />}
                <div>
                  <p className="font-medium text-brand-navy">{i.rotulo}</p>
                  {!i.ok && <p className="text-sm text-muted">{i.detalhe}</p>}
                </div>
              </li>
            ))}
          </ul>
        </Cartao>
        <p className="mb-4 text-sm text-muted">
          {d.pronto
            ? 'Tudo certo. A equipe da Mobloc libera a moto na entrega, lendo o QR Code dela. O tempo do plano começa a contar nesse momento.'
            : 'Resolva os itens pendentes. Depois, a equipe libera a moto na entrega, lendo o QR Code dela.'}
        </p>
        <BotaoLink href="/app" variante="contorno">
          Voltar ao início
        </BotaoLink>
      </Tela>
    );
  }
  return (
    <Tela titulo="Liberar sua moto" sub={`${l.moto.nome} · plano ${l.plano}`} voltar="/app">
      <Cartao>
        <h2 className="mb-2 text-sm font-semibold text-brand-navy">1. Conferência</h2>
        <ul>
          {d.itens.map((i) => (
            <li key={i.item} className="flex items-start gap-3 border-b border-border py-2 last:border-0">
              {i.ok ? <CheckCircle2 className="h-6 w-6 shrink-0 text-success" aria-label="ok" /> : <CircleX className="h-6 w-6 shrink-0 text-danger" aria-label="pendente" />}
              <div>
                <p className="font-medium text-brand-navy">{i.rotulo}</p>
                {!i.ok && <p className="text-sm text-muted">{i.detalhe}</p>}
              </div>
            </li>
          ))}
        </ul>
        {!d.pronto && <p className="mt-2 text-sm text-muted">Resolva os itens pendentes ou fale com a equipe no balcão.</p>}
      </Cartao>

      <Cartao>
        <h2 className="mb-2 text-sm font-semibold text-brand-navy">2. QR Code da moto</h2>
        {qr ? (
          <div className="flex items-center justify-between gap-3">
            <Selo tom="verde">QR Code lido</Selo>
            <Botao variante="contorno" className="w-auto" onClick={() => setFase('camera')}>
              Ler de novo
            </Botao>
          </div>
        ) : (
          <>
            <p className="mb-3 text-sm text-muted">Fique ao lado da moto e leia o QR Code colado nela.</p>
            <Botao variante="secundario" disabled={!d.pronto} onClick={() => setFase('camera')}>
              Ler QR Code da moto
            </Botao>
          </>
        )}
      </Cartao>

      {erro && <Aviso>{erro}</Aviso>}

      <p className="mb-3 text-sm text-muted">3. Ao liberar, a moto é desbloqueada e o tempo do plano ({l.duracao}) começa a contar.</p>
      <Botao disabled={!d.pronto || !qr} carregando={fase === 'liberando'} onClick={() => void liberar()}>
        Liberar moto
      </Botao>
    </Tela>
  );
}
