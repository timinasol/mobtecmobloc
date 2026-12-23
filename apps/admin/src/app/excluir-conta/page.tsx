import type { Metadata } from 'next';
import Link from 'next/link';
import { Contato, DocumentoLegal, Secao } from '@/components/site/documento-legal';

export const metadata: Metadata = { title: 'Excluir conta', description: 'Como excluir sua conta do app Mobloc e o que acontece com seus dados.' };

export default function ExcluirConta() {
  return (
    <DocumentoLegal titulo="Excluir sua conta Mobloc" resumo="Você pode excluir sua conta do app Mobloc a qualquer momento, sem falar com ninguém.">
      <Secao titulo="Pelo app">
        <ol className="list-decimal space-y-2 pl-6">
          <li>Abra o Mobloc em <Link href="/app/entrar" className="text-brand-blue underline">/app</Link> (ou pelo ícone na tela de início) e entre na sua conta.</li>
          <li>Toque em <strong>Perfil</strong>.</li>
          <li>Toque em <strong>Excluir minha conta</strong> e confirme.</li>
        </ol>
        <p>Antes de excluir, você pode tocar em <strong>Exportar meus dados</strong> para baixar uma cópia.</p>
      </Secao>
      <Secao titulo="Sem acesso ao app">
        <p>Peça a exclusão pelo canal abaixo, a partir do telefone ou e-mail cadastrado. Respondemos em até 15 dias.</p>
        <Contato />
      </Secao>
      <Secao titulo="O que é apagado">
        <p>Nome, CPF, e-mail, telefone, endereço, data de nascimento, CNH, selfie e documentos são apagados ou anonimizados. Seu acesso ao app é encerrado.</p>
      </Secao>
      <Secao titulo="O que é mantido">
        <p>Registros financeiros e contratuais que a lei obriga a guardar (faturas, pagamentos e contratos), sem identificação direta, pelo prazo legal.</p>
      </Secao>
      <Secao titulo="Quando não é possível excluir na hora">
        <p>Se houver locação em andamento ou pagamento em aberto, encerre a locação e quite os débitos primeiro. O app avisa o que falta.</p>
      </Secao>
    </DocumentoLegal>
  );
}
