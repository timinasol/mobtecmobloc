'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, LogOut, MessageCircle, QrCode, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Field, Input } from '@/components/ui/primitives';
import { post, useAcao, useGet } from '@/hooks/use-api';
import { useRealtime } from '@/lib/realtime';
import { telefoneLegivel } from '@/lib/utils';

type Estado = 'conectado' | 'conectando' | 'desconectado' | 'sem_instancia';
interface Qr { estado: Estado; qrCodigo: string | null; qrImagem: string | null; codigoPareamento: string | null }

const ROTULO: Record<Estado, { texto: string; tom: 'verde' | 'azul' | 'neutro' }> = {
  conectado: { texto: 'Número conectado', tom: 'verde' },
  conectando: { texto: 'Aguardando leitura do QR Code', tom: 'azul' },
  desconectado: { texto: 'Número desconectado', tom: 'neutro' },
  sem_instancia: { texto: 'Número ainda não conectado', tom: 'neutro' },
};
const CHAVE = ['/admin/integracoes/whatsapp/conexao'];
/** O QR do WhatsApp expira em ~20 s; renovamos enquanto a tela está aberta, por até 3 minutos. */
const RENOVAR_MS = 20_000;
const LIMITE_MS = 180_000;

/** Conexão do número de WhatsApp na Evolution API (dentro de Integrações → WhatsApp, já salva). */
export function WhatsappConexao() {
  const [qr, setQr] = useState<Qr | null>(null);
  const [expirou, setExpirou] = useState(false);
  const inicio = useRef(0);
  const aguardando = !!qr && !expirou;
  // Fora da leitura do QR, confere a cada 30 s: a conexão pode cair no celular (aparelho removido, sem internet).
  const conexao = useGet<{ estado: Estado; numero: string | null; nome: string | null; tempoReal: boolean }>('/admin/integracoes/whatsapp/conexao', undefined, { refetchInterval: aguardando ? 3000 : 30_000 });
  const estado = conexao.data?.estado;
  const { refetch } = conexao;
  useRealtime('whatsapp:conexao', useCallback(() => void refetch(), [refetch]));

  const conectar = useAcao(() => post<Qr>('/admin/integracoes/whatsapp/conectar'), { invalidar: [CHAVE], onSucesso: setQr });
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const desconectar = useAcao(() => post('/admin/integracoes/whatsapp/desconectar'), {
    sucesso: 'WhatsApp desconectado',
    invalidar: [CHAVE],
    onSucesso: () => {
      setQr(null);
      setConfirmarSaida(false);
    },
  });
  const [telefone, setTelefone] = useState('');
  const teste = useAcao(() => post('/admin/integracoes/whatsapp/mensagem-teste', { telefone }), { sucesso: 'Mensagem de teste enviada', invalidar: [CHAVE] });

  const iniciar = () => {
    inicio.current = Date.now();
    setExpirou(false);
    conectar.mutate(undefined);
  };

  // Renova o QR enquanto ninguém lê; para ao conectar ou após o limite.
  const { mutate } = conectar;
  useEffect(() => {
    if (!aguardando) return;
    if (estado === 'conectado') {
      setQr(null);
      return;
    }
    const t = setInterval(() => {
      if (Date.now() - inicio.current > LIMITE_MS) setExpirou(true);
      else mutate(undefined);
    }, RENOVAR_MS);
    return () => clearInterval(t);
  }, [aguardando, estado, mutate]);

  const r = aguardando && estado !== 'conectado' ? ROTULO.conectando : estado ? ROTULO[estado] : null;
  return (
    <section aria-labelledby="wpp-conexao" className="space-y-4 rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="wpp-conexao" className="font-semibold">Número de WhatsApp</h3>
        {r ? <Badge tom={r.tom}>{r.texto}</Badge> : conexao.isError ? <Badge tom="neutro">Servidor indisponível</Badge> : null}
      </div>

      {estado === 'conectado' ? (
        <>
          <div className="space-y-1 text-sm">
            <p className="flex items-center gap-2 text-success"><CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden /> Os avisos aos clientes já saem por este número.</p>
            {conexao.data?.numero && (
              <p>
                Conectado como <strong>{telefoneLegivel(conexao.data.numero)}</strong>{conexao.data.nome ? ` (${conexao.data.nome})` : ''}. Confira no celular em <strong>Dispositivos conectados</strong>.
              </p>
            )}
            <p className="text-muted">
              {conexao.data?.tempoReal ? 'Mensagens em tempo real ligadas: veja e responda em Atendimento → WhatsApp.' : 'Mensagens em tempo real desligadas: falta WHATSAPP_WEBHOOK_BASE_URL na API (vem na atualização da VPS).'}
            </p>
          </div>
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-start"
            onSubmit={(e) => {
              e.preventDefault();
              if (telefone.replace(/\D/g, '').length >= 10) teste.mutate(undefined);
            }}
          >
            <Field label="Enviar mensagem de teste para" dica="Com DDD. Ex.: (34) 98888-7777" className="min-w-0 sm:flex-1">
              <Input className="h-11" name="telefone" type="tel" inputMode="tel" autoComplete="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} />
            </Field>
            <Button size="lg" type="submit" variant="outline" className="sm:mt-6" loading={teste.isPending} disabled={telefone.replace(/\D/g, '').length < 10}>
              <MessageCircle className="h-4 w-4" aria-hidden /> Enviar teste
            </Button>
          </form>
          {confirmarSaida ? (
            <div role="alert" className="space-y-2 rounded-lg bg-red-50 p-3 text-sm">
              <p>Desconectar o número de WhatsApp? Os avisos aos clientes por WhatsApp param até conectar de novo pelo QR Code.</p>
              <div className="flex flex-wrap gap-2">
                <Button size="lg" type="button" variant="danger" loading={desconectar.isPending} onClick={() => desconectar.mutate(undefined)}>Desconectar número</Button>
                <Button size="lg" type="button" variant="outline" onClick={() => setConfirmarSaida(false)}>Manter conectado</Button>
              </div>
            </div>
          ) : (
            <Button size="lg" type="button" variant="ghost" className="text-danger" onClick={() => setConfirmarSaida(true)}>
              <LogOut className="h-4 w-4" aria-hidden /> Desconectar número
            </Button>
          )}
        </>
      ) : aguardando ? (
        <div className="space-y-3">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
            <li>No celular da empresa, abra o WhatsApp.</li>
            <li>Toque em <strong className="text-brand-navy">Mais opções ⋮</strong> (ou Configurações) → <strong className="text-brand-navy">Dispositivos conectados</strong> → <strong className="text-brand-navy">Conectar dispositivo</strong>.</li>
            <li>Aponte a câmera para o código abaixo.</li>
          </ol>
          <div className="flex justify-center rounded-lg bg-white p-4" aria-live="polite">
            {qr.qrImagem ? (
              <img src={qr.qrImagem} alt="QR Code para conectar o WhatsApp" className="h-56 w-56" />
            ) : qr.qrCodigo ? (
              <QRCodeSVG value={qr.qrCodigo} size={224} role="img" aria-label="QR Code para conectar o WhatsApp" />
            ) : (
              <p className="py-16 text-center text-sm text-muted">Gerando o QR Code…</p>
            )}
          </div>
          {qr.codigoPareamento && <p className="text-center text-sm">Ou use o código de pareamento: <strong className="font-mono tracking-widest">{qr.codigoPareamento}</strong></p>}
          <p className="text-center text-xs text-muted">O código se renova sozinho. Esta tela fecha a etapa assim que o número conectar.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted">
            {expirou ? 'O QR Code expirou sem leitura. Gere um novo quando estiver com o celular em mãos.' : 'Conecte o número da empresa lendo um QR Code com o WhatsApp do celular, como no WhatsApp Web.'}
          </p>
          <Button size="lg" type="button" loading={conectar.isPending} onClick={iniciar}>
            {expirou ? <RefreshCw className="h-4 w-4" aria-hidden /> : <QrCode className="h-4 w-4" aria-hidden />} {expirou ? 'Gerar novo QR Code' : 'Conectar número'}
          </Button>
        </div>
      )}
    </section>
  );
}
