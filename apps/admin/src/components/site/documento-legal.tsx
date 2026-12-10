import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CIDADE, DOCUMENTOS_ATUALIZADOS_EM, EMPRESA, WHATSAPP_EXIBICAO, linkWhatsApp } from './dados';

/** Moldura das páginas legais do site (padrão: documento de leitura). */
export function DocumentoLegal({ titulo, resumo, children }: { titulo: string; resumo: string; children: ReactNode }) {
  return (
    <>
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-4">
          <Link href="/" aria-label="Mobloc, início">
            <Image src="/logo-mobloc.png" alt="Mobloc" width={120} height={27} priority className="h-auto w-[120px]" />
          </Link>
          <nav aria-label="Documentos" className="flex gap-2 text-sm">
            <Link href="/privacidade" className="inline-flex min-h-11 items-center px-2 hover:text-brand-blue">Privacidade</Link>
            <Link href="/termos" className="inline-flex min-h-11 items-center px-2 hover:text-brand-blue">Termos</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-3xl font-bold text-brand-navy">{titulo}</h1>
        <p className="mt-2 text-muted">{resumo}</p>
        <p className="mt-1 text-sm text-muted">Atualizado em {DOCUMENTOS_ATUALIZADOS_EM}.</p>
        <article className="documento-legal mt-8 space-y-4 leading-relaxed text-brand-navy">{children}</article>
      </main>
      <footer className="border-t border-border bg-white">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-8 text-sm text-muted">
          <Link href="/" className="inline-flex min-h-11 items-center hover:text-brand-navy">Início</Link>
          <Link href="/privacidade" className="inline-flex min-h-11 items-center hover:text-brand-navy">Política de privacidade</Link>
          <Link href="/termos" className="inline-flex min-h-11 items-center hover:text-brand-navy">Termos de uso</Link>
          <Link href="/excluir-conta" className="inline-flex min-h-11 items-center hover:text-brand-navy">Excluir conta</Link>
          <span>© {new Date().getFullYear()} Mobloc · {CIDADE}</span>
        </div>
      </footer>
    </>
  );
}

export function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-3 pt-4">
      <h2 className="text-xl font-semibold">{titulo}</h2>
      {children}
    </section>
  );
}

export function Contato() {
  return (
    <ul className="list-disc space-y-1 pl-6">
      {EMPRESA.razaoSocial && <li>{EMPRESA.razaoSocial}{EMPRESA.cnpj && <>, CNPJ {EMPRESA.cnpj}</>}</li>}
      {EMPRESA.emailPrivacidade && <li>E-mail: <a className="text-brand-blue underline" href={`mailto:${EMPRESA.emailPrivacidade}`}>{EMPRESA.emailPrivacidade}</a></li>}
      <li>WhatsApp: <a className="text-brand-blue underline" href={linkWhatsApp('Olá! Tenho uma solicitação sobre meus dados pessoais (LGPD).')} target="_blank" rel="noopener noreferrer">{WHATSAPP_EXIBICAO}</a></li>
    </ul>
  );
}
