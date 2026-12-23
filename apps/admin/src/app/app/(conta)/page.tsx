'use client';
import Link from 'next/link';
import { Bell, FileSignature, Lock, QrCode, Zap } from 'lucide-react';
import { MotoIcone } from '@/components/moto';
import { LocalRetirada, type PontoRetirada } from '@/components/cliente/local-retirada';
import { StatusCliente } from '@/components/cliente/status';
import { TempoLocacao } from '@/components/cliente/tempo-locacao';
import { Barra, BotaoLink, Cartao, Carregando, Tela, Vazio } from '@/components/cliente/ui';
import { useGet } from '@/lib/cliente/hooks';
import type { Me } from '@/lib/cliente/tipos';
import { brl, data } from '@/lib/utils';

interface MotoAtual { nome?: string | null; modelo: string; marca: string; cor: string | null; bateriaAtual: number | null; autonomiaKm: number | null; pontoRetirada: PontoRetirada | null }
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
    plano: { nome: string; valorCentavos: number; caucaoCentavos: number } | null;
    moto: MotoAtual;
    pagamentos: Array<{ id: string; status: string; valorCentavos: number }>;
  };
  progresso?: { totalDias: number; diasRestantes: number; percentualDecorrido: number; vencendo: boolean; vencida: boolean };
  situacao?: string;
}

const nomeMoto = (m: MotoAtual) => m.nome || `${m.marca} ${m.modelo}`;
const apoioMoto = (m: MotoAtual) => [m.cor, m.nome ? `${m.marca} ${m.modelo}` : null].filter(Boolean).join(' · ');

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
          <p className="truncate text-xl font-bold text-brand-navy">{nomeMoto(moto)}</p>
          {apoioMoto(moto) && <p className="truncate text-sm text-muted">{apoioMoto(moto)}</p>}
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
              <p className="mt-1 text-sm text-muted">Ao lado da moto, aponte a câmera do celular para o QR Code dela. O tempo da locação começa a contar na liberação.</p>
              <BotaoLink href="/app/checkin" className="mt-3">
                Fazer check-in
              </BotaoLink>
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

function Reserva({ r }: { r: NonNullable<Atual['reserva']> }) {
  const aberto = r.pagamentos.find((pg) => pg.status === 'PENDENTE' || pg.status === 'ATRASADO');
  const aguardando = r.status === 'AGUARDANDO_PAGAMENTO';
  return (
    <>
      <Cartao>
        <CabecalhoMoto moto={r.moto} rotulo={`Moto reservada${r.plano ? ` · plano ${r.plano.nome}` : ''}`} status={r.status} />
        <p className="mt-2 text-sm text-muted">
          Na retirada, procure a moto {r.moto.cor ? `${r.moto.cor.toLowerCase()} ` : ''}com o nome {r.moto.nome || r.moto.modelo}.
        </p>
        <Bateria moto={r.moto} />
        {r.prazoInicio && (
          <div className="mt-4">
            <h2 className="mb-2 text-sm font-semibold text-brand-navy">{aguardando ? 'Prazo para pagar' : 'Prazo para retirar'}</h2>
            <TempoLocacao
              inicio={r.prazoInicio}
              fim={r.expiraEm}
              corMoto={r.moto.cor}
              rotuloInicio={aguardando ? 'Reservada em' : 'Confirmada em'}
              rotuloFim={aguardando ? 'Pagar até' : 'Retirar até'}
              avisoVencida="O prazo da reserva acabou. Fale com a central."
            />
          </div>
        )}
        <p className="mt-3 text-sm text-muted">{aguardando ? 'Pague dentro do prazo para garantir a moto.' : 'Na retirada você assina o contrato e faz a vistoria.'}</p>
        {aberto && (
          <BotaoLink href={`/app/pagamentos/${aberto.id}`} className="mt-3">
            Pagar {brl(aberto.valorCentavos)}
          </BotaoLink>
        )}
      </Cartao>
      <LocalRetirada ponto={r.moto.pontoRetirada} />
    </>
  );
}

