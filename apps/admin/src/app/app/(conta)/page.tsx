'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlarmClock, Bell, FileSignature, Lock, QrCode, Repeat, Undo2, Zap } from 'lucide-react';
import { MotoIcone } from '@/components/moto';
import { LocalRetirada, type PontoRetirada } from '@/components/cliente/local-retirada';
import { StatusCliente } from '@/components/cliente/status';
import { TempoLocacao } from '@/components/cliente/tempo-locacao';
import { Barra, Botao, BotaoLink, Cartao, Carregando, Confirmar, Tela, Vazio } from '@/components/cliente/ui';
import { apiCliente } from '@/lib/cliente/api';
import { useAcao, useGet } from '@/lib/cliente/hooks';
import type { Me } from '@/lib/cliente/tipos';
import { brl, data, hora } from '@/lib/utils';

/** A moto como o cliente vê: "Veículo Preto - Mobloc" (só cor e marca da locadora). */
interface MotoAtual { nome: string; cor: string | null; bateriaAtual: number | null; autonomiaKm: number | null; pontoRetirada: PontoRetirada | null }
interface Atual {
  locacao: null | {
    id: string;
    status: string;
    dataInicio: string;
    dataFimEfetiva?: string;
    dataFim: string;
    plano: { nome: string };
    moto: MotoAtual & { bloqueada: boolean };
    pagamentos: Array<{ id: string; valorCentavos: number; vencimento: string; status: string }>;
    contratos: Array<{ id: string; tipo: string; status: string }>;
  };
  reserva?: null | {
    id: string;
    status: 'AGUARDANDO_PAGAMENTO' | 'CONFIRMADA';
    expiraEm: string;
    prazoInicio?: string;
    peloApp?: boolean;
    plano: { nome: string; valorCentavos: number; caucaoCentavos: number } | null;
    moto: MotoAtual;
    pagamentos: Array<{ id: string; status: string; valorCentavos: number }>;
  };
  progresso?: { totalDias: number; diasRestantes: number; percentualDecorrido: number; vencendo: boolean; vencida: boolean };
  situacao?: string;
}


function Bateria({ moto }: { moto: MotoAtual }) {
  const b = moto.bateriaAtual;
  return (
    <div className="mt-4">
      <div className="flex items-center justify-between text-sm">
        <span className="inline-flex items-center gap-1 text-muted">
          <Zap className="h-4 w-4 text-brand-navy" aria-hidden /> Bateria
        </span>
        <span className="text-lg font-bold tabular-nums text-brand-navy">{b ?? '—'}%</span>
      </div>
      <Barra pct={b ?? 0} rotulo="Carga da bateria" />
      {!!moto.autonomiaKm && b !== null && <p className="mt-1 text-xs text-muted">≈ {Math.round((moto.autonomiaKm * b) / 100)} km de autonomia</p>}
    </div>
  );
}

function CabecalhoMoto({ moto, rotulo, status }: { moto: MotoAtual; rotulo: string; status: string }) {
  return (
    <>
      <div className="flex items-center gap-3">
        <MotoIcone cor={moto.cor} tamanho="lg" />
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted">{rotulo}</p>
          <p className="text-xl font-bold leading-tight text-brand-navy">{moto.nome}</p>
        </div>
      </div>
      <div className="mt-3">
        <StatusCliente valor={status} />
      </div>
    </>
  );
}

/** Tela inicial do locatário: a moto dele, o tempo que resta e o que precisa fazer agora. */
export default function MinhaMoto() {
  const me = useGet<Me>('/me');
  const atual = useGet<Atual>('/me/locacao-atual', undefined, { refetchInterval: 60_000 });
  // Esperando liberação: quem lê o QR da moto (a equipe, na entrega, ou o próprio cliente) é configuração da empresa.
  const aguardando = atual.data?.locacao?.status === 'AGUARDANDO_CHECKIN';
  const checkin = useGet<{ quemLibera?: 'EQUIPE' | 'CLIENTE' }>(aguardando ? '/me/checkin' : null, undefined, { refetchInterval: aguardando ? 15_000 : undefined });
  const liberaEquipe = checkin.data?.quemLibera !== 'CLIENTE';
  const kyc = me.data?.clienteProfile?.statusKyc;
  const l = atual.data?.locacao;
  const primeiroNome = me.data?.nome.split(' ')[0];

  return (
    <Tela
      titulo={primeiroNome ? `Olá, ${primeiroNome}` : 'Minha moto'}
      acoes={
        <Link href="/app/notificacoes" aria-label="Notificações" className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-white text-brand-navy shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue">
          <Bell className="h-5 w-5" aria-hidden />
        </Link>
      }
    >
      {kyc && kyc !== 'APROVADO' && (
        <Cartao destaque="amarelo">
          <p className="font-semibold text-brand-navy">{kyc === 'EM_ANALISE' ? 'Cadastro em análise' : kyc === 'REPROVADO' ? 'Cadastro não aprovado' : 'Complete seu cadastro'}</p>
          <p className="mt-0.5 text-sm text-muted">
            {kyc === 'EM_ANALISE' ? 'Avisamos você assim que for aprovado.' : kyc === 'REPROVADO' ? me.data?.clienteProfile?.motivoReprovacao || 'Fale com a central para entender o motivo.' : 'Tire uma selfie de verificação para alugar.'}
          </p>
          {kyc !== 'EM_ANALISE' && (
            <BotaoLink href="/app/verificacao" variante="secundario" className="mt-3">
              {kyc === 'REPROVADO' ? 'Refazer a selfie' : 'Tirar selfie'}
            </BotaoLink>
          )}
        </Cartao>
      )}

      {atual.isLoading ? (
        <Carregando />
      ) : !l && atual.data?.reserva ? (
        <Reserva r={atual.data.reserva} />
      ) : !l ? (
        <Vazio titulo="Você ainda não tem uma moto" texto="Escolha um modelo e saia rodando hoje mesmo." acao={<BotaoLink href="/app/motos">Ver motos disponíveis</BotaoLink>} />
      ) : (
        <>
          <Cartao>
            <CabecalhoMoto moto={l.moto} rotulo="Minha moto" status={atual.data?.situacao ?? l.status} />
            <Bateria moto={l.moto} />
          </Cartao>

          {l.status === 'AGUARDANDO_CHECKIN' && (
            <Cartao destaque="azul">
              <p className="flex items-center gap-2 text-lg font-semibold text-brand-navy">
                <QrCode className="h-7 w-7 shrink-0 text-brand-blue" aria-hidden /> Sua moto está pronta para liberar
              </p>
              {liberaEquipe ? (
                <p className="mt-1 text-sm text-muted">A equipe da Mobloc libera a moto agora, na entrega, lendo o QR Code dela. O tempo da locação começa a contar na liberação.</p>
              ) : (
                <>
                  <p className="mt-1 text-sm text-muted">Ao lado da moto, aponte a câmera do celular para o QR Code dela. O tempo da locação começa a contar na liberação.</p>
                  <BotaoLink href="/app/checkin" className="mt-3">
                    Fazer check-in
                  </BotaoLink>
                </>
              )}
            </Cartao>
          )}

          {atual.data?.progresso && l.status !== 'AGUARDANDO_CHECKIN' && (
            <Cartao>
              <h2 className="mb-2 text-sm font-semibold text-brand-navy">Plano {l.plano.nome}</h2>
              <TempoLocacao inicio={l.dataInicio} fim={l.dataFimEfetiva ?? l.dataFim} corMoto={l.moto.cor} />
              {(l.status === 'ATIVA' || l.status === 'VENCIDA') && (
                <BotaoLink href={`/app/renovar/${l.id}`} variante="secundario" className="mt-3">
                  Renovar
                </BotaoLink>
              )}
            </Cartao>
          )}

          <LocalRetirada ponto={l.moto.pontoRetirada} titulo={l.status === 'PENDENTE_ASSINATURA' || l.status === 'PENDENTE_VISTORIA' ? 'Local de retirada' : 'Local de devolução'} />

          {l.moto.bloqueada && l.status !== 'AGUARDANDO_CHECKIN' && (
            <Cartao destaque="vermelho">
              <p className="flex items-center gap-2 font-semibold text-danger">
                <Lock className="h-5 w-5" aria-hidden /> Moto bloqueada
              </p>
              <p className="mt-0.5 text-sm text-muted">Regularize o pagamento: o desbloqueio é automático assim que ele for confirmado.</p>
            </Cartao>
          )}

          {(l.status === 'PENDENTE_ASSINATURA' || l.status === 'PENDENTE_VISTORIA') && <Desistir tipo="locacao" id={l.id} />}

          {l.contratos
            .filter((c) => c.status === 'PENDENTE')
            .map((c) => (
              <Cartao key={c.id} destaque="azul">
                <p className="flex items-center gap-2 font-semibold text-brand-navy">
                  <FileSignature className="h-5 w-5 text-brand-blue" aria-hidden /> {c.tipo === 'CONTRATO' ? 'Contrato' : 'Aditivo'} aguardando sua assinatura
                </p>
                <BotaoLink href={`/app/contrato/${c.id}`} className="mt-3">
                  Ler e assinar
                </BotaoLink>
              </Cartao>
            ))}

          {l.pagamentos.map((pg) => (
            <Cartao key={pg.id} destaque={pg.status === 'ATRASADO' ? 'vermelho' : undefined}>
              <div className="flex items-center justify-between gap-3">
                <p className="text-lg font-bold text-brand-navy">{brl(pg.valorCentavos)}</p>
                <StatusCliente valor={pg.status} />
              </div>
              <p className="text-sm text-muted">
                Vence em {data(pg.vencimento)}
                {pg.status === 'ATRASADO' ? ' · a moto pode ser bloqueada depois da tolerância' : ''}
              </p>
              <BotaoLink href={`/app/pagamentos/${pg.id}`} className="mt-3">
                Pagar agora
              </BotaoLink>
            </Cartao>
          ))}
        </>
      )}
    </Tela>
  );
}

/**
 * Arrependimento: antes de retirar a moto o cliente desiste e recebe 100% do que pagou.
 * Depois da retirada (vistoria de entrega), só pela central.
 */
function Desistir({ tipo, id }: { tipo: 'reserva' | 'locacao'; id: string }) {
  const [aberto, setAberto] = useState(false);
  const [devolucao, setDevolucao] = useState<string | null>(null);
  const desistir = useAcao(
    () => apiCliente<{ devolucao: string | null }>(tipo === 'reserva' ? `/me/reservas/${id}/cancelar` : `/me/locacoes/${id}/arrependimento`, { method: 'POST' }),
    {
      sucesso: tipo === 'reserva' ? 'Reserva cancelada' : 'Locação cancelada',
      onSucesso: (r) => {
        setAberto(false);
        setDevolucao(r.devolucao);
      },
    },
  );
  if (devolucao) {
    return (
      <Cartao destaque="azul">
        <p className="font-semibold text-brand-navy">Pedido de devolução registrado</p>
        <p className="mt-0.5 text-sm text-muted">{devolucao} A equipe já foi avisada.</p>
      </Cartao>
    );
  }
  return (
    <>
      <Botao variante="contorno" onClick={() => setAberto(true)}>
        <Undo2 className="h-4 w-4" aria-hidden /> Desistir e receber o valor de volta
      </Botao>
      <Confirmar
        aberto={aberto}
        titulo={tipo === 'reserva' ? 'Desistir desta reserva?' : 'Desistir desta locação?'}
        texto={
          <>
            A moto é liberada para outra pessoa. Como você ainda não retirou, devolvemos <strong>100% do valor pago</strong> pelo mesmo meio de pagamento.
          </>
        }
        acao="Desistir e pedir devolução"
        carregando={desistir.isPending}
        onConfirmar={() => desistir.mutate(undefined)}
        onCancelar={() => setAberto(false)}
      />
    </>
  );
}

function Reserva({ r }: { r: NonNullable<Atual['reserva']> }) {
  const aberto = r.pagamentos.find((pg) => pg.status === 'PENDENTE' || pg.status === 'ATRASADO');
  const aguardando = r.status === 'AGUARDANDO_PAGAMENTO';
  return (
    <>
      {r.peloApp && <PrazoRetirada expiraEm={r.expiraEm} pago={!aguardando} />}
      <Cartao>
        <CabecalhoMoto moto={r.moto} rotulo={`Moto reservada${r.plano ? ` · plano ${r.plano.nome}` : ''}`} status={r.status} />
        <p className="mt-2 text-sm text-muted">Na retirada, procure o {r.moto.nome.replace(' - ', ' da ')} no ponto indicado abaixo.</p>
        <Bateria moto={r.moto} />
        {r.prazoInicio && (
          <div className="mt-4">
            <h2 className="mb-2 text-sm font-semibold text-brand-navy">{r.peloApp ? 'Prazo para retirar' : aguardando ? 'Prazo para pagar' : 'Prazo para retirar'}</h2>
            <TempoLocacao
              inicio={r.prazoInicio}
              fim={r.expiraEm}
              corMoto={r.moto.cor}
              rotuloInicio={aguardando ? 'Reservada em' : 'Confirmada em'}
              rotuloFim={r.peloApp || !aguardando ? 'Retirar até' : 'Pagar até'}
              avisoVencida="O prazo da reserva acabou. Fale com a central."
            />
          </div>
        )}
        <p className="mt-3 text-sm text-muted">{aguardando ? 'Pague agora pelo app para garantir a moto.' : 'Na retirada você assina o contrato e faz a vistoria.'}</p>
        {aberto && (
          <BotaoLink href={`/app/pagamentos/${aberto.id}`} className="mt-3">
            Pagar {brl(aberto.valorCentavos)}
          </BotaoLink>
        )}
        <BotaoLink href={`/app/motos?trocar=${r.id}`} variante="secundario" className="mt-2">
          <Repeat className="h-4 w-4" aria-hidden /> Trocar de moto
        </BotaoLink>
      </Cartao>
      <LocalRetirada ponto={r.moto.pontoRetirada} />
      <Desistir tipo="reserva" id={r.id} />
    </>
  );
}

/** Reserva feita pelo app: o prazo de retirada em destaque, com contagem em minutos. */
function PrazoRetirada({ expiraEm, pago }: { expiraEm: string; pago: boolean }) {
  const agora = useAgora();
  const restante = Math.max(0, new Date(expiraEm).getTime() - agora);
  const min = Math.floor(restante / 60_000);
  const seg = Math.floor((restante % 60_000) / 1000);
  const urgente = restante <= 10 * 60_000;
  return (
    <section
      aria-label="Prazo para retirar a moto"
      className={`mb-3 rounded-2xl p-4 text-white ${urgente ? 'bg-danger' : 'bg-brand-deep'}`}
    >
      <p className="flex items-center gap-2 text-sm font-semibold">
        <AlarmClock className="h-5 w-5 shrink-0" aria-hidden /> Retire a moto até {hora(expiraEm)}
      </p>
      <p className="mt-1 text-4xl font-bold tabular-nums" aria-live="off">
        {restante > 0 ? `${String(min).padStart(2, '0')}:${String(seg).padStart(2, '0')}` : 'Prazo encerrado'}
      </p>
      <p className="mt-1 text-sm text-white/90">
        {restante > 0
          ? `${pago ? 'Pagamento confirmado. ' : 'Pague pelo app e '}vá até o ponto de retirada. Se não retirar dentro do prazo, você perde a reserva e a moto volta para a frota.`
          : 'A reserva expirou. Se você já pagou, o valor vira crédito ou é devolvido: fale com a central.'}
      </p>
    </section>
  );
}

function useAgora() {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return agora;
}

