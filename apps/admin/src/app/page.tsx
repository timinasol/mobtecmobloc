import Image from 'next/image';
import Link from 'next/link';
import { BatteryCharging, CalendarClock, FileSignature, Headphones, MapPin, ShieldCheck, Smartphone, Zap } from 'lucide-react';
import { PlanosPublicos } from './planos-publicos';

const PASSOS = [
  { icone: Smartphone, titulo: 'Baixe o app', texto: 'Cadastro com CPF, selfie e documento. A aprovação sai rapidinho.' },
  { icone: Zap, titulo: 'Escolha sua moto', texto: 'Veja modelos, cores e autonomia disponíveis perto de você.' },
  { icone: FileSignature, titulo: 'Pague e assine', texto: 'PIX, cartão ou boleto. O contrato é assinado pelo próprio celular.' },
  { icone: MapPin, titulo: 'Retire e rode', texto: 'Vistoria rápida no pátio e pronto: é só sair rodando.' },
];

const VANTAGENS = [
  { icone: ShieldCheck, titulo: 'Moto rastreada 24h', texto: 'Toda a frota é monitorada. Mais segurança para você e para a moto.' },
  { icone: BatteryCharging, titulo: 'Bateria na palma da mão', texto: 'Acompanhe o nível de carga e receba aviso quando estiver baixa.' },
  { icone: CalendarClock, titulo: 'Renove em 1 minuto', texto: 'Escolha o novo período no app, pague e siga rodando.' },
  { icone: Headphones, titulo: 'Suporte de verdade', texto: 'Pneu, bateria, pane ou acidente: abra um chamado com sua localização.' },
];

const FAQ = [
  ['Preciso de CNH?', 'As motos elétricas da Mobloc são de baixa potência e não exigem emplacamento. Ainda assim, pedimos documento com foto e análise de cadastro.'],
  ['Como funciona a caução?', 'Ela é paga junto com o primeiro período e devolvida na entrega da moto, descontadas eventuais avarias.'],
  ['E se eu atrasar o pagamento?', 'Você recebe lembretes antes do vencimento. Após o período de tolerância, a moto é bloqueada remotamente — sempre com ela parada, por segurança — e liberada assim que o pagamento é confirmado.'],
  ['Onde posso rodar?', 'Dentro da área de circulação da sua cidade, mostrada no app.'],
];

export default function Home() {
  return (
    <main>
      <header className="sticky top-0 z-50 border-b border-border/60 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Image src="/logo-mobloc.png" alt="Mobloc" width={132} height={30} priority />
          <nav className="hidden gap-6 text-sm font-medium md:flex">
            <a href="#como-funciona" className="hover:text-brand-blue">Como funciona</a>
            <a href="#planos" className="hover:text-brand-blue">Planos</a>
            <a href="#duvidas" className="hover:text-brand-blue">Dúvidas</a>
          </nav>
          <Link href="/login" className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-bg">Área da equipe</Link>
        </div>
      </header>

      <section className="bg-white">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 md:grid-cols-2 md:py-24">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-brand-yellow/20 px-3 py-1 text-xs font-semibold text-brand-navy">
              <Zap className="h-3.5 w-3.5" /> 100% elétrica · zero combustível
            </span>
            <h1 className="mt-4 text-4xl font-bold leading-tight md:text-5xl">
              Sua moto elétrica, <span className="text-brand-blue">sem burocracia.</span>
            </h1>
            <p className="mt-4 max-w-lg text-lg text-muted">
              Alugue por dia, semana ou mês. Pague pelo app, assine pelo celular e acompanhe a bateria em tempo real.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#baixar" className="rounded-lg bg-brand-blue px-6 py-3 font-semibold text-white hover:bg-brand-blue/90">Quero alugar</a>
              <a href="#planos" className="rounded-lg bg-brand-yellow px-6 py-3 font-semibold text-brand-navy hover:bg-brand-yellow/90">Ver planos</a>
            </div>
          </div>
          <div className="relative rounded-3xl bg-bg p-10">
            <div className="absolute -right-3 -top-3 rounded-2xl bg-brand-yellow px-4 py-2 text-sm font-bold shadow">⚡ até 100 km por carga</div>
            <Image src="/logo-mobloc.png" alt="" width={520} height={120} className="mx-auto w-full" />
            <div className="mt-8 grid grid-cols-3 gap-3 text-center text-sm">
              {[['Rastreada', '24h'], ['Renovação', 'no app'], ['Pagamento', 'PIX']].map(([a, b]) => (
                <div key={a} className="rounded-xl bg-white p-3 shadow-sm">
                  <p className="text-muted">{a}</p>
                  <p className="font-semibold">{b}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="como-funciona" className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="text-3xl font-bold">Como funciona</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PASSOS.map(({ icone: I, titulo, texto }, i) => (
            <div key={titulo} className="rounded-2xl border border-border bg-white p-6">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-blue text-white"><I className="h-5 w-5" /></span>
                <span className="text-sm font-semibold text-muted">Passo {i + 1}</span>
              </div>
              <h3 className="mt-4 text-lg font-semibold">{titulo}</h3>
              <p className="mt-1 text-sm text-muted">{texto}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-brand-navy text-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 md:grid-cols-4">
          {VANTAGENS.map(({ icone: I, titulo, texto }) => (
            <div key={titulo}>
              <I className="h-7 w-7 text-brand-yellow" />
              <h3 className="mt-3 font-semibold">{titulo}</h3>
              <p className="mt-1 text-sm text-white/70">{texto}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="planos" className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="text-3xl font-bold">Planos</h2>
        <p className="mt-2 text-muted">Valores por período. A caução é devolvida no fim da locação.</p>
        <PlanosPublicos />
      </section>

      <section id="duvidas" className="bg-white">
        <div className="mx-auto max-w-3xl px-4 py-16">
          <h2 className="text-3xl font-bold">Dúvidas frequentes</h2>
          <div className="mt-6 divide-y divide-border">
            {FAQ.map(([p, r]) => (
              <details key={p} className="group py-4">
                <summary className="cursor-pointer list-none font-semibold group-open:text-brand-blue">{p}</summary>
                <p className="mt-2 text-sm text-muted">{r}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section id="baixar" className="mx-auto max-w-6xl px-4 py-16">
        <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-brand-blue p-10 text-white md:flex-row md:items-center">
          <div>
            <h2 className="text-3xl font-bold">Baixe o app Mobloc</h2>
            <p className="mt-2 text-white/80">Disponível para Android e iOS.</p>
          </div>
          <div className="flex gap-3">
            {/* TODO(lojas): links reais da Google Play e App Store após a publicação (Fase 7). */}
            <span className="rounded-xl bg-white px-5 py-3 font-semibold text-brand-navy">Google Play</span>
            <span className="rounded-xl bg-white px-5 py-3 font-semibold text-brand-navy">App Store</span>
          </div>
        </div>
      </section>

      <footer className="border-t border-border bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-muted">
          <Image src="/logo-mobloc.png" alt="Mobloc" width={110} height={25} />
          <p>© {new Date().getFullYear()} Mobloc · Locação de motos elétricas · Uberlândia/MG</p>
        </div>
      </footer>
    </main>
  );
}
