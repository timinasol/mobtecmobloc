import Link from 'next/link';
import { BatteryCharging, Bike, FileSignature, Headphones, QrCode, Smartphone, UserRound, Wallet } from 'lucide-react';

const ITENS = [
  { icone: Bike, texto: 'Alugue a moto e escolha o plano' },
  { icone: Wallet, texto: 'Pague com PIX ou cartão' },
  { icone: FileSignature, texto: 'Assine o contrato pelo celular' },
  { icone: QrCode, texto: 'Libere a moto lendo o QR Code' },
  { icone: BatteryCharging, texto: 'Veja bateria e tempo, e renove' },
  { icone: Headphones, texto: 'Fale com o suporte' },
];

/** Seção própria do site para o acesso do locatário (webapp em /app), separada do acesso da equipe. */
export function AreaCliente() {
  return (
    <section id="area-do-cliente" aria-labelledby="titulo-area-cliente" className="scroll-mt-16 bg-bg px-4 py-16">
      <div data-reveal className="mx-auto grid max-w-6xl gap-8 rounded-3xl border-2 border-brand-blue bg-white p-6 shadow-sm sm:p-10 md:grid-cols-[1.2fr_1fr] md:items-center">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full bg-brand-blue px-3 py-1 text-xs font-bold uppercase tracking-wider text-white">
            <UserRound className="h-4 w-4" aria-hidden /> Área do cliente
          </p>
          <h2 id="titulo-area-cliente" className="mt-4 text-3xl font-extrabold sm:text-4xl">Sua locação inteira, no seu celular</h2>
          <p className="mt-3 text-muted">É pela Área do cliente que você aluga e acompanha a sua moto. Abre no navegador, sem baixar app da loja.</p>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            {ITENS.map(({ icone: I, texto }) => (
              <li key={texto} className="flex items-center gap-3 text-sm font-medium">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-blue/10 text-brand-blue">
                  <I className="h-4 w-4" aria-hidden />
                </span>
                {texto}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl bg-brand-navy p-6 text-white">
          <p className="text-lg font-bold">Acesse agora</p>
          <p className="mt-1 text-sm text-white/75">Já tem conta? Entre com CPF ou e-mail e senha. Primeira vez? Crie a sua em poucos minutos.</p>
          <div className="mt-5 grid gap-3">
            <Link href="/app/entrar" className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-white font-bold text-brand-navy hover:bg-white/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow">
              <UserRound className="h-5 w-5" aria-hidden /> Entrar na Área do cliente
            </Link>
            <Link href="/app/cadastro" className="inline-flex h-12 items-center justify-center rounded-lg font-semibold text-white ring-1 ring-white/50 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow">
              Criar minha conta
            </Link>
          </div>
          <p className="mt-5 flex items-start gap-2 text-xs text-white/75">
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> Dica: no celular, adicione à tela de início para abrir como um app e receber os avisos da sua locação.
          </p>
        </div>
      </div>
    </section>
  );
}
