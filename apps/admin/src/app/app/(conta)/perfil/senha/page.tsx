'use client';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Botao, Cartao, Campo, Tela } from '@/components/cliente/ui';
import { ApiError } from '@/lib/api';
import { apiCliente } from '@/lib/cliente/api';

type Erros = Partial<Record<'atual' | 'nova' | 'confirmar', string>>;

export default function TrocarSenha() {
  const router = useRouter();
  const [f, setF] = useState({ atual: '', nova: '', confirmar: '' });
  const [erros, setErros] = useState<Erros>({});
  const [enviando, setEnviando] = useState(false);

  const validar = (k: keyof Erros, v = f): string | undefined => {
    if (k === 'atual') return v.atual ? undefined : 'Informe a senha que você usa hoje.';
    if (k === 'nova') return v.nova.length >= 8 ? undefined : 'Use ao menos 8 caracteres.';
    return v.confirmar === v.nova ? undefined : 'As senhas não são iguais.';
  };
  // Erro aparece ao sair de um campo preenchido e some ao voltar a digitar nele.
  const sair = (k: keyof Erros) => () => f[k] && setErros((e) => ({ ...e, [k]: validar(k) }));
  const mudar = (k: keyof Erros) => (e: { target: { value: string } }) => {
    setF({ ...f, [k]: e.target.value });
    setErros((x) => ({ ...x, [k]: undefined }));
  };

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    const todos: Erros = { atual: validar('atual'), nova: validar('nova'), confirmar: validar('confirmar') };
    setErros(todos);
    if (todos.atual || todos.nova || todos.confirmar) return;
    setEnviando(true);
    try {
      await apiCliente('/auth/trocar-senha', { method: 'POST', body: { senhaAtual: f.atual, novaSenha: f.nova } });
      toast.success('Senha trocada. Use a nova senha no próximo acesso.');
      router.replace('/app/perfil');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'SENHA_INCORRETA') setErros({ atual: 'Essa não é a senha atual. Confira e tente de novo.' });
      else toast.error((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Tela titulo="Trocar senha" voltar="/app/perfil">
      <Cartao>
        <form onSubmit={(e) => void enviar(e)} noValidate>
          <Campo rotulo="Senha atual" type="password" autoComplete="current-password" value={f.atual} onChange={mudar('atual')} onBlur={sair('atual')} erro={erros.atual} />
          <Campo rotulo="Nova senha" type="password" autoComplete="new-password" value={f.nova} onChange={mudar('nova')} onBlur={sair('nova')} erro={erros.nova} dica="Pelo menos 8 caracteres." />
          <Campo rotulo="Repita a nova senha" type="password" autoComplete="new-password" value={f.confirmar} onChange={mudar('confirmar')} onBlur={sair('confirmar')} erro={erros.confirmar} />
          <Botao type="submit" carregando={enviando} className="mt-2 w-full">
            Trocar senha
          </Botao>
        </form>
      </Cartao>
      <p className="px-1 text-sm text-muted">
        Esqueceu a senha atual? Saia da conta e toque em Esqueci minha senha na tela de entrada.
      </p>
    </Tela>
  );
}
