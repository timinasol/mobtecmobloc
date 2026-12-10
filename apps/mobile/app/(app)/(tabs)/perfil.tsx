import { router } from 'expo-router';
import { Alert, Linking, Pressable, Share, Switch, Text, View } from 'react-native';
import { Card, Linha, Tela, Titulo, s } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useGet } from '@/lib/hooks';
import { cores } from '@/lib/theme';
import { mascaraCpf, mascaraTelefone } from '@mobloc/shared';

interface Me { nome: string; email: string; cpf: string | null; telefone: string | null; clienteProfile: { statusKyc: string; logradouro: string | null; numero: string | null; cidade: string | null; uf: string | null } | null }

export default function Perfil() {
  const { sair, biometria } = useAuth();
  const { data: me } = useGet<Me>('/me');
  const itens: Array<[string, () => void]> = [
    ['Verificação de identidade', () => router.push('/(app)/documentos')],
    ['Cartões salvos', () => router.push('/(app)/cartoes')],
    ['Minhas vistorias', () => router.push('/(app)/vistorias')],
    ['Notificações', () => router.push('/(app)/notificacoes')],
  ];

  async function exportar() {
    const dados = await api('/me/lgpd/exportar');
    await Share.share({ message: JSON.stringify(dados, null, 2), title: 'Meus dados Mobloc' });
  }

  function excluir() {
    Alert.alert('Excluir conta', 'Seus dados pessoais serão anonimizados (LGPD). Registros financeiros obrigatórios são mantidos sem identificação. Continuar?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: async () => {
          try {
            await api('/me', { method: 'DELETE', body: { confirmar: true } });
            await sair();
            router.replace('/(auth)/login');
          } catch (e) {
            Alert.alert('Não foi possível excluir', (e as Error).message);
          }
        },
      },
    ]);
  }

  return (
    <Tela>
      <Titulo>Perfil</Titulo>
      <Card>
        <Text style={s.valor}>{me?.nome}</Text>
        <Linha rotulo="E-mail" valor={me?.email ?? ''} />
        <Linha rotulo="CPF" valor={mascaraCpf(me?.cpf ?? '')} />
        <Linha rotulo="Celular" valor={mascaraTelefone(me?.telefone ?? '')} />
        <Linha rotulo="Endereço" valor={`${me?.clienteProfile?.logradouro ?? ''}, ${me?.clienteProfile?.numero ?? ''} · ${me?.clienteProfile?.cidade ?? ''}/${me?.clienteProfile?.uf ?? ''}`} />
        <Linha rotulo="Cadastro" valor={me?.clienteProfile?.statusKyc ?? ''} />
      </Card>
      <Card>
        {itens.map(([t, a]) => (
          <Pressable key={t} onPress={a} style={s.linha}><Text style={s.valor}>{t}</Text><Text style={s.sub}>›</Text></Pressable>
        ))}
        {biometria.disponivel && (
          <View style={s.linha}><Text style={s.valor}>Entrar com biometria</Text><Switch value={biometria.ativa} onValueChange={(v) => void biometria.alternar(v)} trackColor={{ true: cores.azul }} /></View>
        )}
      </Card>
      <Card>
        <Text style={s.rotulo}>Privacidade (LGPD)</Text>
        <Pressable onPress={() => void exportar()} style={s.linha}><Text style={s.valor}>Exportar meus dados</Text><Text style={s.sub}>›</Text></Pressable>
        <Pressable onPress={() => void Linking.openURL('https://mobtec.com.br/privacidade')} style={s.linha}><Text style={s.valor}>Política de privacidade</Text><Text style={s.sub}>›</Text></Pressable>
        <Pressable onPress={() => void Linking.openURL('https://mobtec.com.br/termos')} style={s.linha}><Text style={s.valor}>Termos de uso</Text><Text style={s.sub}>›</Text></Pressable>
        <Pressable onPress={excluir} style={s.linha}><Text style={[s.valor, { color: cores.vermelho }]}>Excluir minha conta</Text></Pressable>
      </Card>
      <Pressable onPress={async () => { await sair(); router.replace('/(auth)/login'); }}><Text style={{ color: cores.vermelho, textAlign: 'center', marginTop: 10, fontWeight: '600' }}>Sair</Text></Pressable>
    </Tela>
  );
}
