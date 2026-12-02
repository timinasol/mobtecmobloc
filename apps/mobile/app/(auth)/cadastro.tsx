import { Linking, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useState } from 'react';
import { apenasDigitos, isCpfValido, isDataBrValida, mascaraCep, mascaraCpf, mascaraData, mascaraTelefone, mascaraUf } from '@mobloc/shared';
import { Botao, Campo, Tela, Titulo, s } from '@/components/ui';
import { api, TENANT_SLUG } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cores } from '@/lib/theme';

/** Cadastro em 3 etapas: dados → endereço → acesso + termos. Depois vem a selfie com prova de vida (KYC). */
export default function Cadastro() {
  const { aplicarSessao } = useAuth();
  const [etapa, setEtapa] = useState(0);
  const [f, setF] = useState({ nome: '', cpf: '', dataNascimento: '', telefone: '', cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', email: '', senha: '', cnhNumero: '' });
  const [aceite, setAceite] = useState(false);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  const nascimentoISO = () => {
    const [d, m, a] = f.dataNascimento.split('/');
    return `${a}-${m}-${d}`;
  };

  async function buscarCep(cep: string) {
    cep = mascaraCep(cep);
    set('cep')(cep);
    const limpo = cep.replace(/\D/g, '');
    if (limpo.length !== 8) return;
    try {
      const r = await fetch(`https://viacep.com.br/ws/${limpo}/json/`);
      const j = (await r.json()) as { logradouro?: string; bairro?: string; localidade?: string; uf?: string; erro?: boolean };
      if (!j.erro) setF((x) => ({ ...x, cep, logradouro: j.logradouro ?? '', bairro: j.bairro ?? '', cidade: j.localidade ?? '', uf: j.uf ?? '' }));
    } catch {
      /* preenchimento manual */
    }
  }

  async function concluir() {
    setErro('');
    setCarregando(true);
    try {
      const r = await api<{ token: string; user: { id: string; nome: string; email: string; role: string; tenantId: string } }>('/auth/cadastro', {
        body: {
          tenantSlug: TENANT_SLUG,
          nome: f.nome,
          cpf: f.cpf,
          email: f.email,
          telefone: apenasDigitos(f.telefone),
          senha: f.senha,
          dataNascimento: nascimentoISO(),
          endereco: { cep: f.cep, logradouro: f.logradouro, numero: f.numero, complemento: f.complemento || undefined, bairro: f.bairro, cidade: f.cidade, uf: f.uf },
          cnhNumero: f.cnhNumero || undefined,
          aceiteTermos: true,
        },
      });
      await aplicarSessao(r.token, r.user);
      router.replace('/(app)/documentos');
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setCarregando(false);
    }
  }

  const etapaValida = [
    f.nome.length >= 3 && isCpfValido(f.cpf) && isDataBrValida(f.dataNascimento) && f.telefone.replace(/\D/g, '').length >= 10,
    f.cep.replace(/\D/g, '').length === 8 && !!f.logradouro && !!f.numero && !!f.bairro && !!f.cidade && f.uf.length === 2,
    /\S+@\S+\.\S+/.test(f.email) && f.senha.length >= 8 && aceite,
  ][etapa];

  return (
    <Tela>
      <Titulo sub={`Etapa ${etapa + 1} de 3`}>{['Seus dados', 'Endereço', 'Acesso'][etapa]}</Titulo>
      {etapa === 0 && (
        <>
          <Campo rotulo="Nome completo" value={f.nome} onChangeText={set('nome')} />
          <Campo rotulo="CPF" value={f.cpf} onChangeText={(v) => set('cpf')(mascaraCpf(v))} keyboardType="number-pad" />
          {!!f.cpf && f.cpf.replace(/\D/g, '').length === 11 && !isCpfValido(f.cpf) && <Text style={{ color: cores.vermelho, marginTop: -8, marginBottom: 8 }}>CPF inválido</Text>}
          <Campo rotulo="Data de nascimento (DD/MM/AAAA)" value={f.dataNascimento} onChangeText={(v) => set('dataNascimento')(mascaraData(v))} keyboardType="number-pad" />
          {f.dataNascimento.length === 10 && !isDataBrValida(f.dataNascimento) && <Text style={{ color: cores.vermelho, marginTop: -8, marginBottom: 8 }}>Data inválida</Text>}
          <Campo rotulo="Celular com DDD" value={f.telefone} onChangeText={(v) => set('telefone')(mascaraTelefone(v))} keyboardType="phone-pad" />
          <Campo rotulo="CNH (opcional)" value={f.cnhNumero} onChangeText={(v) => set('cnhNumero')(apenasDigitos(v, 11))} keyboardType="number-pad" />
        </>
      )}
      {etapa === 1 && (
        <>
          <Campo rotulo="CEP" value={f.cep} onChangeText={buscarCep} keyboardType="number-pad" />
          <Campo rotulo="Rua" value={f.logradouro} onChangeText={set('logradouro')} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Campo rotulo="Número" value={f.numero} onChangeText={set('numero')} /></View>
            <View style={{ flex: 2 }}><Campo rotulo="Complemento" value={f.complemento} onChangeText={set('complemento')} /></View>
          </View>
          <Campo rotulo="Bairro" value={f.bairro} onChangeText={set('bairro')} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 3 }}><Campo rotulo="Cidade" value={f.cidade} onChangeText={set('cidade')} /></View>
            <View style={{ flex: 1 }}><Campo rotulo="UF" value={f.uf} onChangeText={(v) => set('uf')(mascaraUf(v))} maxLength={2} autoCapitalize="characters" /></View>
          </View>
        </>
      )}
      {etapa === 2 && (
        <>
          <Campo rotulo="E-mail" value={f.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" />
          <Campo rotulo="Senha (mín. 8 caracteres)" value={f.senha} onChangeText={set('senha')} secureTextEntry />
          <Pressable onPress={() => setAceite(!aceite)} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginVertical: 10 }} accessibilityRole="checkbox" accessibilityState={{ checked: aceite }}>
            <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: cores.azul, backgroundColor: aceite ? cores.azul : 'transparent' }} />
            <Text style={[s.sub, { flex: 1 }]}>
              Li e aceito os <Text style={{ color: cores.azul }} onPress={() => void Linking.openURL('https://mobtec.com.br/termos')}>Termos de Uso</Text> e a <Text style={{ color: cores.azul }} onPress={() => void Linking.openURL('https://mobtec.com.br/privacidade')}>Política de Privacidade</Text> (LGPD).
            </Text>
          </Pressable>
        </>
      )}
      {!!erro && <Text style={{ color: cores.vermelho }}>{erro}</Text>}
      <Botao titulo={etapa < 2 ? 'Continuar' : 'Criar conta'} desabilitado={!etapaValida} carregando={carregando} onPress={() => (etapa < 2 ? setEtapa(etapa + 1) : void concluir())} />
      {etapa > 0 && <Botao titulo="Voltar" variante="contorno" onPress={() => setEtapa(etapa - 1)} />}
    </Tela>
  );
}
