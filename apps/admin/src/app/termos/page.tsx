import type { Metadata } from 'next';
import Link from 'next/link';
import { Contato, DocumentoLegal, Secao } from '@/components/site/documento-legal';

export const metadata: Metadata = { title: 'Termos de uso', description: 'Regras de uso do app e do site da Mobloc.' };

export default function Termos() {
  return (
    <DocumentoLegal titulo="Termos de uso" resumo="Regras para usar o app e o site da Mobloc. A locação de cada moto segue o contrato que você assina no app.">
      <Secao titulo="1. O serviço">
        <p>A Mobloc aluga motos elétricas. Pelo app você se cadastra, escolhe um plano, paga, assina o contrato, acompanha a locação, renova e fala com o suporte.</p>
      </Secao>
      <Secao titulo="2. Quem pode usar">
        <p>Maiores de 18 anos, com CPF válido e cadastro aprovado na verificação de identidade. Você é responsável pelas informações que fornece e pelo sigilo da sua senha.</p>
      </Secao>
      <Secao titulo="3. Contrato de locação">
        <p>Valores, caução, franquia, prazos, vistorias, avarias e devolução estão no contrato de cada locação, que você lê e assina no app antes de retirar a moto. Se algo nestes termos for diferente do contrato, vale o contrato.</p>
      </Secao>
      <Secao titulo="4. Pagamentos e atraso">
        <p>As cobranças vencem nas datas do plano. Enviamos lembretes antes do vencimento. Depois do prazo de tolerância do contrato, a moto pode ser bloqueada remotamente. O bloqueio só é enviado com a moto parada, nunca em movimento. Quando o pagamento é confirmado, a moto é desbloqueada automaticamente.</p>
      </Secao>
      <Secao titulo="5. Rastreamento">
        <p>Todas as motos têm rastreador. A localização da moto é registrada para segurança, cobrança e recuperação, como descrito na <Link href="/privacidade" className="text-brand-blue underline">política de privacidade</Link>.</p>
      </Secao>
      <Secao titulo="6. Uso proibido">
        <ul className="list-disc space-y-2 pl-6">
          <li>Emprestar, sublocar ou entregar a moto a terceiros sem autorização.</li>
          <li>Remover, desligar ou mexer no rastreador.</li>
          <li>Usar a moto fora das áreas permitidas no contrato.</li>
          <li>Fraudar o cadastro, a verificação de identidade ou os pagamentos.</li>
        </ul>
      </Secao>
      <Secao titulo="7. Encerramento">
        <p>Você pode excluir sua conta quando não houver locação em andamento nem débitos em aberto. Podemos suspender contas em caso de fraude ou violação destes termos.</p>
      </Secao>
      <Secao titulo="8. Contato">
        <Contato />
      </Secao>
    </DocumentoLegal>
  );
}
