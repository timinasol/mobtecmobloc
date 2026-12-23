'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Bell, ChevronRight, ClipboardCheck, CreditCard, Download, FileText, KeyRound, LogOut, ScanFace, Shield, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { mascaraCpf, mascaraTelefone } from '@mobloc/shared';
import { InstalarApp } from '@/components/cliente/instalar-app';
import { NotificacoesPush } from '@/components/cliente/notificacoes-push';
import { rotuloCliente } from '@/components/cliente/status';
import { CodigoConvenio } from '@/components/cliente/codigo-convenio';
import { Cartao, Carregando, Confirmar, ItemLink, Linha, Tela } from '@/components/cliente/ui';
import { apiCliente } from '@/lib/cliente/api';
import { useCliente } from '@/lib/cliente/auth';
import { useGet } from '@/lib/cliente/hooks';
import { baixarArquivo } from '@/lib/cliente/navegador';

interface Perfil { nome: string; email: string; cpf: string | null; telefone: string | null; clienteProfile: { statusKyc: string; logradouro: string | null; numero: string | null; cidade: string | null; uf: string | null } | null }

const icone = 'h-5 w-5 text-brand-blue';
const linhaBotao = 'flex min-h-12 w-full items-center gap-3 border-b border-border py-2 text-left font-medium last:border-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue';

export default function PerfilPage() {
  const { sair } = useCliente();
  const router = useRouter();
  const { data: me, isLoading } = useGet<Perfil>('/me');
  const [confirmar, setConfirmar] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [exportando, setExportando] = useState(false);
  const p = me?.clienteProfile;

  async function exportar() {
    setExportando(true);
    try {
      const dados = await apiCliente('/me/lgpd/exportar');
      baixarArquivo(JSON.stringify(dados, null, 2), 'meus-dados-mobloc.json', 'application/json');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExportando(false);
    }
  }

  async function excluir() {
    setExcluindo(true);
    try {
      await apiCliente('/me', { method: 'DELETE', body: { confirmar: true } });
      await sair();
      router.replace('/app/entrar');
    } catch (e) {
      toast.error((e as Error).message);
      setExcluindo(false);
    }
  }

  return (
    <Tela titulo="Perfil">
      {isLoading || !me ? (
        <Carregando linhas={2} />
      ) : (
        <Cartao>
          <p className="mb-1 text-lg font-bold text-brand-navy">{me.nome}</p>
          <Linha rotulo="E-mail" valor={<span className="break-all">{me.email}</span>} />
          <Linha rotulo="CPF" valor={me.cpf ? mascaraCpf(me.cpf) : '—'} />
          <Linha rotulo="Celular" valor={me.telefone ? mascaraTelefone(me.telefone) : '—'} />
          {p?.logradouro && <Linha rotulo="Endereço" valor={`${p.logradouro}, ${p.numero ?? 's/n'} · ${p.cidade ?? ''}/${p.uf ?? ''}`} />}
          {p && <Linha rotulo="Cadastro" valor={rotuloCliente(p.statusKyc === 'PENDENTE' ? 'PENDENTE_DOCUMENTOS' : p.statusKyc)[0]} />}
        </Cartao>
      )}

      <CodigoConvenio />
      <NotificacoesPush />
      <InstalarApp />

      <Cartao>
        <ItemLink href="/app/verificacao" icone={<ScanFace className={icone} aria-hidden />}>
          Verificação de identidade
        </ItemLink>
        <ItemLink href="/app/perfil/senha" icone={<KeyRound className={icone} aria-hidden />}>
          Trocar senha
        </ItemLink>
        <ItemLink href="/app/perfil/cartoes" icone={<CreditCard className={icone} aria-hidden />}>
          Cartões salvos
        </ItemLink>
        <ItemLink href="/app/vistorias" icone={<ClipboardCheck className={icone} aria-hidden />}>
          Minhas vistorias
        </ItemLink>
        <ItemLink href="/app/notificacoes" icone={<Bell className={icone} aria-hidden />}>
          Notificações
        </ItemLink>
      </Cartao>

      <Cartao>
        <h2 className="mb-1 text-sm font-semibold text-brand-navy">Privacidade (LGPD)</h2>
        <button type="button" onClick={() => void exportar()} disabled={exportando} className={`${linhaBotao} text-brand-navy disabled:opacity-50`}>
          <Download className={icone} aria-hidden />
          <span className="flex-1">{exportando ? 'Preparando arquivo…' : 'Baixar meus dados'}</span>
          <ChevronRight className="h-5 w-5 text-muted" aria-hidden />
        </button>
        <ItemLink href="/privacidade" icone={<Shield className={icone} aria-hidden />}>
          Política de privacidade
        </ItemLink>
        <ItemLink href="/termos" icone={<FileText className={icone} aria-hidden />}>
          Termos de uso
        </ItemLink>
        <button type="button" onClick={() => setConfirmar(true)} className={`${linhaBotao} text-danger`}>
          <Trash2 className="h-5 w-5" aria-hidden />
          <span className="flex-1">Excluir minha conta</span>
        </button>
      </Cartao>

      <button
        type="button"
        onClick={async () => {
          await sair();
          router.replace('/app/entrar');
        }}
        className="mx-auto flex min-h-12 items-center gap-2 rounded-xl px-6 font-semibold text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
      >
        <LogOut className="h-5 w-5" aria-hidden /> Sair
      </button>

      <Confirmar
        aberto={confirmar}
        titulo="Excluir sua conta Mobloc?"
        texto={
          <>
            Seus dados pessoais serão anonimizados (LGPD) e você sai deste aparelho. Registros financeiros obrigatórios ficam guardados sem identificação. <strong className="text-brand-navy">Não dá para desfazer.</strong>
          </>
        }
        acao="Excluir minha conta"
        carregando={excluindo}
        onConfirmar={() => void excluir()}
        onCancelar={() => setConfirmar(false)}
      />
    </Tela>
  );
}
