import Image from 'next/image';
import Link from 'next/link';
import {
  BatteryCharging,
  Bike,
  ChevronDown,
  Headphones,
  IdCard,
  Leaf,
  Menu,
  MessageCircle,
  PiggyBank,
  QrCode,
  ShieldCheck,
  UserRound,
  Wallet,
} from 'lucide-react';
import { AreaCliente } from '@/components/site/area-cliente';
import { Planos } from '@/components/site/planos';
import { CartaoMoto } from '@/components/site/cartao-moto';
import { Revelar } from '@/components/site/revelar';
import { Vitrine } from '@/components/site/vitrine';
import { CIDADE, CORES, MOTO_ALTURA, MOTO_LARGURA, WHATSAPP_EXIBICAO, linkWhatsApp } from '@/components/site/dados';

const NAV = [
  ['#planos', 'Planos'],
  ['#como-funciona', 'Como funciona'],
  ['#cores', 'Cores'],
  ['#duvidas', 'Dúvidas'],
] as const;

const BENEFICIOS = [
  { icone: IdCard, titulo: 'Sem CNH', texto: 'Moto elétrica de baixa potência. Basta documento oficial com foto.' },
  { icone: PiggyBank, titulo: 'Gaste menos', texto: 'Recarga custa centavos perto da gasolina. Sobra mais no fim do dia.' },
  { icone: ShieldCheck, titulo: 'Rastreada 24h', texto: 'Toda a frota é monitorada. Mais segurança para você e para a moto.' },
  { icone: Headphones, titulo: 'Suporte de verdade', texto: 'Pneu, bateria ou pane: fale com a gente e resolvemos rápido.' },
];

const PASSOS = [
  { icone: UserRound, titulo: 'Crie sua conta', texto: 'Na Área do cliente, pelo celular: seus dados e uma selfie. Sem baixar app.' },
  { icone: Bike, titulo: 'Escolha moto e plano', texto: 'Veja as motos disponíveis, as cores e o preço de cada plano, com a caução.' },
  { icone: Wallet, titulo: 'Pague e assine', texto: 'PIX ou cartão na Área do cliente, ou no balcão. O contrato você assina pelo celular.' },
  { icone: QrCode, titulo: 'Libere com o QR', texto: 'Vistoria rápida na retirada, aponte a câmera para o QR da moto e saia rodando.' },
];

const REQUISITOS = [
  'Ter 18 anos ou mais',
  'Documento oficial com foto (RG ou CNH)',
  'CPF',
  'Selfie para validar o cadastro',
];

const FAQ = [
  ['Preciso de CNH?', 'Não. Nossas motos elétricas são de baixa potência e dispensam CNH. Pedimos só documento oficial com foto e uma análise rápida de cadastro.'],
  ['Como funciona a caução?', 'A caução é de R$ 600 e pode ser parcelada em 3x de R$ 200. Ela é devolvida quando você entrega a moto, descontadas eventuais avarias. Na locação por hora, a garantia é uma pré-autorização de ~R$ 300 no cartão.'],
  ['Serve para trabalhar com entrega?', 'Serve, e é para isso que ela foi pensada. Os planos semanal, quinzenal e mensal saem bem mais em conta por dia para quem roda todo dia com app.'],
  ['Como recarrego a bateria?', 'Na tomada, como um celular. A gente explica tudo na retirada.'],
  ['E se eu atrasar o pagamento?', 'Você recebe lembretes antes do vencimento. Depois do prazo de tolerância a moto é bloqueada remotamente, sempre com ela parada, e liberada assim que o pagamento é confirmado.'],
  ['Onde posso rodar?', `Dentro da área de circulação de ${CIDADE.split(',')[0]}, informada na contratação.`],
];

function BotaoWhatsApp({ className = '', texto = 'Chamar no WhatsApp' }: { className?: string; texto?: string }) {
  return (
    <a
      href={linkWhatsApp()}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-brand-green px-6 font-bold text-brand-navy transition-colors hover:bg-brand-green/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow ${className}`}
    >
      <MessageCircle className="h-5 w-5" aria-hidden /> {texto}
    </a>
  );
}

export default function Home() {
  return (
    <>
      <header className="sticky top-0 z-50 border-b border-border bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
          <Link href="/" aria-label="Mobloc, início">
            <Image src="/logo-mobloc.png" alt="Mobloc" width={128} height={29} priority className="h-auto w-[108px] sm:w-[128px]" />
          </Link>
          <nav aria-label="Principal" className="hidden gap-7 text-sm font-medium md:flex">
            {NAV.map(([href, rotulo]) => (
              <a key={href} href={href} className="hover:text-brand-blue">{rotulo}</a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <a
              href={linkWhatsApp()}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-brand-navy ring-1 ring-border hover:bg-bg md:inline-flex"
            >
              <MessageCircle className="h-4 w-4 text-success" aria-hidden /> WhatsApp
            </a>
            <Link
              href="/app"
              className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-lg bg-brand-blue px-3 text-sm font-semibold text-white hover:bg-brand-blue/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue sm:px-4"
            >
              <UserRound className="h-4 w-4" aria-hidden /> Área do cliente
            </Link>
            <details className="group relative md:hidden">
              <summary className="flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-lg hover:bg-bg" aria-label="Abrir menu">
                <Menu className="h-5 w-5" aria-hidden />
              </summary>
              <nav aria-label="Menu" className="absolute right-0 top-12 w-56 rounded-xl border border-border bg-white p-2 shadow-lg">
                {NAV.map(([href, rotulo]) => (
                  <a key={href} href={href} className="block rounded-lg px-3 py-3 text-sm font-medium hover:bg-bg">{rotulo}</a>
                ))}
                <Link href="/app" className="mt-1 flex items-center gap-2 rounded-lg bg-brand-blue px-3 py-3 text-sm font-semibold text-white"><UserRound className="h-4 w-4" aria-hidden /> Área do cliente</Link>
                <div className="my-2 border-t border-border" />
                <Link href="/login" className="block rounded-lg px-3 py-3 text-xs text-muted hover:bg-bg">Acesso da equipe Mobloc</Link>
              </nav>
            </details>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative isolate overflow-hidden bg-brand-navy text-white">
          {/* Fundo vivo: estrada de energia e riscos de velocidade */}
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
            <div className="estrada absolute -left-1/4 bottom-[-30%] h-[80%] w-[150%]" />
            {[
              ['18%', '2.8s', '0s', 'w-40'],
              ['46%', '3.6s', '1.2s', 'w-64'],
              ['72%', '3.1s', '2.1s', 'w-52'],
              ['88%', '4.2s', '0.6s', 'w-72'],
            ].map(([top, dur, atraso, w]) => (
              <span
                key={top}
                className={`risco absolute left-0 h-px ${w} bg-gradient-to-r from-transparent via-brand-yellow/70 to-transparent`}
                style={{ top, '--dur': dur, '--atraso': atraso } as React.CSSProperties}
              />
            ))}
          </div>
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-14 pt-12 md:grid-cols-[1.1fr_1fr] md:pb-16 md:pt-10">
            <div>
              <p data-reveal className="text-xs font-semibold uppercase tracking-[0.2em] sm:text-sm">
                Locação de <span className="text-brand-green">motos elétricas</span> · {CIDADE}
              </p>
              <h1 data-reveal style={{ '--reveal-delay': '100ms' } as React.CSSProperties} className="mt-5 text-5xl font-extrabold uppercase italic leading-[0.95] tracking-tight sm:text-6xl lg:text-7xl">
                Alugue sua moto
                <span className="mt-2 block text-3xl sm:text-4xl lg:text-5xl">
                  e faça mais <span className="text-brand-green">entregas!</span>
                </span>
              </h1>
              <p data-reveal style={{ '--reveal-delay': '200ms' } as React.CSSProperties} className="mt-6 max-w-md text-lg text-white/80">
                Moto 100% elétrica, <strong className="text-white">sem CNH</strong>, a partir de <strong className="text-white">R$ 37 por dia</strong> no plano mensal. Economia e liberdade para o seu dia a dia.
              </p>
              <div data-reveal style={{ '--reveal-delay': '300ms' } as React.CSSProperties} className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link
                  href="/app/cadastro"
                  className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-white px-5 font-bold text-brand-navy hover:bg-white/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow"
                >
                  <UserRound className="h-5 w-5" aria-hidden /> Alugar pela Área do cliente
                </Link>
                <BotaoWhatsApp texto="Dúvidas no WhatsApp" className="whitespace-nowrap px-5" />
              </div>
              <p data-reveal style={{ '--reveal-delay': '350ms' } as React.CSSProperties} className="mt-3 text-sm text-white/70">
                Já é cliente? <Link href="/app/entrar" className="inline-flex min-h-11 items-center font-semibold text-white underline underline-offset-4">Entre na Área do cliente</Link> · <a href="#planos" className="inline-flex min-h-11 items-center font-semibold text-white underline underline-offset-4">Ver planos</a>
              </p>
              <ul data-reveal style={{ '--reveal-delay': '400ms' } as React.CSSProperties} className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/80">
                <li className="flex items-center gap-2"><IdCard className="h-4 w-4 text-brand-yellow" aria-hidden /> Sem CNH</li>
                <li className="flex items-center gap-2"><BatteryCharging className="h-4 w-4 text-brand-yellow" aria-hidden /> Recarga na tomada</li>
                <li className="flex items-center gap-2"><Leaf className="h-4 w-4 text-brand-yellow" aria-hidden /> Zero gasolina</li>
              </ul>
            </div>
            <Vitrine />
          </div>
        </section>

        <AreaCliente />

        {/* Benefícios */}
        <section aria-labelledby="titulo-beneficios" className="bg-white">
          <div className="mx-auto max-w-6xl px-4 py-16">
            <h2 id="titulo-beneficios" className="sr-only">Por que alugar com a Mobloc</h2>
            <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
              {BENEFICIOS.map(({ icone: I, titulo, texto }, i) => (
                <div key={titulo} data-reveal style={{ '--reveal-delay': `${i * 100}ms` } as React.CSSProperties}>
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-blue/10 text-brand-blue">
                    <I className="h-6 w-6" aria-hidden />
                  </span>
                  <h3 className="mt-4 text-lg font-bold">{titulo}</h3>
                  <p className="mt-1 text-sm text-muted">{texto}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Planos */}
        <section id="planos" aria-labelledby="titulo-planos" className="scroll-mt-16">
          <div className="mx-auto max-w-6xl px-4 py-20">
            <div data-reveal className="mx-auto mb-10 max-w-2xl text-center">
              <h2 id="titulo-planos" className="text-3xl font-extrabold sm:text-4xl">Escolha o plano que cabe no seu bolso</h2>
              <p className="mt-3 text-muted">Quanto mais tempo, menos você paga por dia. Preço claro, sem surpresa.</p>
            </div>
            <div data-reveal style={{ '--reveal-delay': '100ms' } as React.CSSProperties}>
              <Planos />
            </div>
          </div>
        </section>

        {/* Como funciona */}
        <section id="como-funciona" aria-labelledby="titulo-como" className="scroll-mt-16 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-20">
            <h2 id="titulo-como" data-reveal className="text-3xl font-extrabold sm:text-4xl">Tudo pela Área do cliente, em 4 passos</h2>
            <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {PASSOS.map(({ icone: I, titulo, texto }, i) => (
                <li key={titulo} data-reveal style={{ '--reveal-delay': `${i * 100}ms` } as React.CSSProperties} className="rounded-2xl bg-bg p-6 transition-transform duration-300 hover:-translate-y-1">
                  <div className="flex items-center justify-between">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-blue text-white">
                      <I className="h-5 w-5" aria-hidden />
                    </span>
                    <span className="text-4xl font-extrabold italic text-brand-navy/15">{i + 1}</span>
                  </div>
                  <h3 className="mt-5 text-lg font-bold">{titulo}</h3>
                  <p className="mt-1 text-sm text-muted">{texto}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Cores */}
        <section id="cores" aria-labelledby="titulo-cores" className="scroll-mt-16">
          <div className="mx-auto max-w-6xl px-4 py-20">
            <div data-reveal className="max-w-2xl">
              <h2 id="titulo-cores" className="text-3xl font-extrabold sm:text-4xl">4 cores. Mesma economia.</h2>
              <p className="mt-3 text-muted">Escolha a que combina com você. Disponibilidade sujeita à frota do dia.</p>
            </div>
            <ul className="mt-10 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {CORES.map((c, i) => (
                <li key={c.id} data-reveal style={{ '--reveal-delay': `${i * 100}ms` } as React.CSSProperties}>
                  <CartaoMoto cor={c} />
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Requisitos */}
        <section aria-labelledby="titulo-requisitos" className="bg-brand-blue text-white">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 md:grid-cols-2 md:items-center">
            <div>
              <h2 id="titulo-requisitos" data-reveal className="text-3xl font-extrabold sm:text-4xl">O que você precisa</h2>
              <p className="mt-3 text-white/85">Sem burocracia. Separe isso e chame a gente.</p>
            </div>
            <ul className="grid gap-3">
              {REQUISITOS.map((r, i) => (
                <li key={r} data-reveal style={{ '--reveal-delay': `${i * 100}ms` } as React.CSSProperties} className="flex items-center gap-3 rounded-xl bg-white/10 px-4 py-3 font-medium ring-1 ring-white/20">
                  <ShieldCheck className="h-5 w-5 shrink-0 text-brand-yellow" aria-hidden /> {r}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* FAQ */}
        <section id="duvidas" aria-labelledby="titulo-duvidas" className="scroll-mt-16 bg-white">
          <div className="mx-auto max-w-3xl px-4 py-20">
            <h2 id="titulo-duvidas" data-reveal className="text-3xl font-extrabold sm:text-4xl">Dúvidas frequentes</h2>
            <div className="mt-8 divide-y divide-border border-y border-border">
              {FAQ.map(([pergunta, resposta]) => (
                <details key={pergunta} className="group">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold group-open:text-brand-blue">
                    {pergunta}
                    <ChevronDown className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
                  </summary>
                  <p className="pb-5 text-muted">{resposta}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* CTA final */}
        <section aria-labelledby="titulo-cta" className="px-4 py-20">
          <div data-reveal className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-brand-navy px-6 py-12 text-white sm:px-12 md:py-16">
            <div className="relative z-10 max-w-xl">
              <h2 id="titulo-cta" className="text-4xl font-extrabold uppercase italic leading-none sm:text-5xl">
                Conquiste a sua <span className="text-brand-green">liberdade!</span>
              </h2>
              <p className="mt-4 text-white/80">Crie sua conta na Área do cliente e alugue pelo celular. Dúvidas? WhatsApp {WHATSAPP_EXIBICAO}.</p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link href="/app/cadastro" className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-white px-6 font-bold text-brand-navy hover:bg-white/90">
                  <UserRound className="h-5 w-5" aria-hidden /> Criar minha conta
                </Link>
                <BotaoWhatsApp className="w-full sm:w-auto" />
              </div>
            </div>
            <Image
              src={CORES[0]!.imagem}
              alt=""
              width={MOTO_LARGURA}
              height={MOTO_ALTURA}
              sizes="320px"
              className="vitrine-flutua pointer-events-none absolute -bottom-10 right-0 hidden h-auto w-[300px] opacity-95 md:block lg:right-10"
            />
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 text-sm text-muted md:flex-row md:items-center md:justify-between">
          <div>
            <Image src="/logo-mobloc.png" alt="Mobloc" width={110} height={25} className="h-auto w-[110px]" />
            <p className="mt-3">Locação de motos elétricas · {CIDADE}</p>
          </div>
          <div className="flex flex-col gap-2 md:items-end">
            <a href={linkWhatsApp()} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-navy hover:text-brand-blue">
              WhatsApp {WHATSAPP_EXIBICAO}
            </a>
            <Link href="/app" className="font-semibold text-brand-blue hover:text-brand-navy">Área do cliente</Link>
            <Link href="/login" className="hover:text-brand-navy">Acesso da equipe</Link>
            <div className="flex gap-4">
              <Link href="/privacidade" className="hover:text-brand-navy">Privacidade</Link>
              <Link href="/termos" className="hover:text-brand-navy">Termos</Link>
              <Link href="/excluir-conta" className="hover:text-brand-navy">Excluir conta</Link>
            </div>
            <p>© {new Date().getFullYear()} Mobloc</p>
          </div>
        </div>
      </footer>

      {/* WhatsApp flutuante (celular) */}
      <a
        href={linkWhatsApp()}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chamar no WhatsApp"
        className="fixed bottom-4 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-brand-green text-brand-navy shadow-lg ring-4 ring-white md:hidden"
      >
        <MessageCircle className="h-6 w-6" aria-hidden />
      </a>
      <Revelar />
    </>
  );
}
