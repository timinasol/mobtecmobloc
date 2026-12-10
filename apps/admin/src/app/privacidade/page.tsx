import type { Metadata } from 'next';
import Link from 'next/link';
import { Contato, DocumentoLegal, Secao } from '@/components/site/documento-legal';

export const metadata: Metadata = { title: 'Política de privacidade', description: 'Como a Mobloc coleta, usa e protege seus dados pessoais (LGPD).' };

export default function Privacidade() {
  return (
    <DocumentoLegal titulo="Política de privacidade" resumo="Como a Mobloc trata seus dados no site, no painel e no app, conforme a LGPD (Lei 13.709/2018).">
      <Secao titulo="1. Quem cuida dos seus dados">
        <p>A Mobloc, empresa de locação de motos elétricas, é a controladora dos dados pessoais tratados no app Mobloc e neste site. Fale com a gente sobre privacidade por:</p>
        <Contato />
      </Secao>
      <Secao titulo="2. Dados que coletamos">
        <ul className="list-disc space-y-2 pl-6">
          <li><strong>Cadastro:</strong> nome, CPF, e-mail, telefone, data de nascimento, endereço e, quando informado, dados da CNH.</li>
          <li><strong>Verificação de identidade:</strong> selfie com prova de vida (piscar, sorrir ou virar o rosto). A análise de prova de vida acontece no seu aparelho; a foto é guardada criptografada e revisada pela nossa equipe.</li>
          <li><strong>Locação:</strong> contrato, assinatura, vistorias com fotos da moto, hodômetro, bateria e avarias.</li>
          <li><strong>Pagamentos:</strong> faturas, status de pagamento e cartões salvos. Os dados do cartão são processados pelo nosso parceiro de pagamentos; não guardamos o número completo do cartão.</li>
          <li><strong>Localização da moto:</strong> as motos têm rastreador. Durante a locação registramos posição, velocidade, ignição e bateria da moto para segurança, cobrança e recuperação em caso de roubo.</li>
          <li><strong>Localização do aparelho:</strong> só quando você abre um chamado de suporte ou assina o contrato, e só com a sua permissão.</li>
          <li><strong>Dados técnicos:</strong> IP, modelo do aparelho e token de notificações, para segurança da conta e para enviar avisos.</li>
        </ul>
      </Secao>
      <Secao titulo="3. Para que usamos">
        <ul className="list-disc space-y-2 pl-6">
          <li>Executar o contrato de locação: cadastro, reserva, entrega, renovação, devolução e suporte.</li>
          <li>Prevenir fraudes e confirmar sua identidade (verificação com selfie).</li>
          <li>Cobrar, enviar lembretes de vencimento e, em caso de atraso além da tolerância do contrato, bloquear a moto com segurança (somente parada).</li>
          <li>Proteger a frota: alertas de cerca virtual, bateria baixa, movimento indevido e recuperação de motos.</li>
          <li>Cumprir obrigações legais, fiscais e regulatórias.</li>
        </ul>
        <p>As bases legais são a execução do contrato, o cumprimento de obrigação legal, o legítimo interesse (segurança da frota e prevenção a fraudes) e, para a selfie de verificação, o seu consentimento e a prevenção à fraude na identificação (art. 11 da LGPD).</p>
      </Secao>
      <Secao titulo="4. Com quem compartilhamos">
        <p>Somente com fornecedores necessários ao serviço, que tratam os dados sob nossas instruções:</p>
        <ul className="list-disc space-y-2 pl-6">
          <li>processamento de pagamentos (PIX, boleto e cartão);</li>
          <li>assinatura eletrônica de contratos;</li>
          <li>rastreamento das motos;</li>
          <li>envio de notificações (push, e-mail e WhatsApp);</li>
          <li>hospedagem e armazenamento dos sistemas.</li>
        </ul>
        <p>Também podemos compartilhar dados com autoridades quando a lei exigir ou em caso de roubo ou sinistro da moto. Não vendemos seus dados.</p>
      </Secao>
      <Secao titulo="5. Por quanto tempo guardamos">
        <p>Enquanto sua conta estiver ativa. Depois da exclusão, seus dados pessoais são anonimizados. Mantemos apenas os registros financeiros e contratuais que a lei obriga a guardar, pelo prazo legal.</p>
      </Secao>
      <Secao titulo="6. Segurança">
        <p>Conexões com HTTPS, documentos e selfies criptografados (AES-256), acesso restrito por perfil e registro de auditoria de quem acessou dados sensíveis.</p>
      </Secao>
      <Secao titulo="7. Seus direitos">
        <p>Você pode pedir confirmação, acesso, correção, portabilidade, anonimização ou eliminação dos seus dados e revogar consentimentos. No app, em <strong>Perfil</strong>, você exporta seus dados e exclui sua conta sozinho. Veja também <Link href="/excluir-conta" className="text-brand-blue underline">como excluir sua conta</Link>.</p>
      </Secao>
      <Secao titulo="8. Crianças">
        <p>O serviço é só para maiores de 18 anos. Não coletamos dados de menores de idade de propósito.</p>
      </Secao>
      <Secao titulo="9. Mudanças">
        <p>Quando esta política mudar, avisamos no app e atualizamos a data no topo desta página.</p>
      </Secao>
    </DocumentoLegal>
  );
}
