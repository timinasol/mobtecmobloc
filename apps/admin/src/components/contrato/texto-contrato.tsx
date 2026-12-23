import { Fragment, type ReactNode } from 'react';

/** Negrito com **texto**. */
function rico(texto: string): ReactNode {
  return texto.split(/\*\*/).map((t, i) => (i % 2 ? <strong key={i} className="font-semibold">{t}</strong> : <Fragment key={i}>{t}</Fragment>));
}

/** Mostra o texto do contrato com a marcação do modelo: "# " título, "## " cláusula, "| a | b |" tabela, "---" quebra, **negrito**. */
export function TextoContrato({ texto }: { texto: string }) {
  const blocos: ReactNode[] = [];
  const linhas = texto.split('\n');
  let par: string[] = [];
  let tab: string[][] = [];
  const k = () => blocos.length;
  const fecharPar = () => {
    if (par.length) blocos.push(<p key={k()} className="mb-3 whitespace-pre-line">{rico(par.join('\n'))}</p>);
    par = [];
  };
  const fecharTab = () => {
    if (tab.length)
      blocos.push(
        <dl key={k()} className="mb-3 divide-y divide-border overflow-hidden rounded-xl border border-border text-sm">
          {tab.map(([a = '', b = ''], i) => (
            <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 px-3 py-2">
              <dt className="font-medium text-muted">{a}</dt>
              <dd className="break-words">{rico(b)}</dd>
            </div>
          ))}
        </dl>,
      );
    tab = [];
  };
  for (const bruta of linhas) {
    const l = bruta.trim();
    if (/^\|.*\|$/.test(l)) {
      fecharPar();
      tab.push(l.slice(1, -1).split('|').map((c) => c.trim()));
      continue;
    }
    fecharTab();
    if (!l) fecharPar();
    else if (l === '---') {
      fecharPar();
      blocos.push(<hr key={k()} className="my-5 border-border" />);
    } else if (l.startsWith('## ')) {
      fecharPar();
      blocos.push(<h3 key={k()} className="mb-2 mt-5 text-sm font-bold uppercase tracking-wide text-brand-blue">{l.slice(3)}</h3>);
    } else if (l.startsWith('# ')) {
      fecharPar();
      blocos.push(<h2 key={k()} className="mb-4 text-center text-base font-bold text-brand-navy">{l.slice(2)}</h2>);
    } else par.push(bruta);
  }
  fecharPar();
  fecharTab();
  return <>{blocos}</>;
}
