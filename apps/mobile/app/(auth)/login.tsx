import { Image, Text, View } from 'react-native';
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { mascaraLogin } from '@mobloc/shared';
import { Botao, Campo, Tela, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { cores } from '@/lib/theme';
import logo from '../../assets/logo-mobloc.png';

export default function Login() {
  const { entrar } = useAuth();
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  return (
    <Tela>
      <View style={{ alignItems: 'center', marginVertical: 40 }}>
        <Image source={logo} style={{ width: 220, height: 50 }} resizeMode="contain" accessibilityLabel="Mobloc" />
        <Text style={[s.sub, { marginTop: 10 }]}>Sua moto elétrica, sem burocracia</Text>
      </View>
      <Campo rotulo="CPF ou e-mail" value={login} onChangeText={(v) => setLogin(mascaraLogin(v))} autoCapitalize="none" keyboardType="email-address" autoComplete="username" />
      <Campo rotulo="Senha" value={senha} onChangeText={setSenha} secureTextEntry autoComplete="password" />
      {!!erro && <Text style={{ color: cores.vermelho, marginBottom: 8 }}>{erro}</Text>}
      <Botao
        titulo="Entrar"
        carregando={carregando}
        onPress={async () => {
          setErro('');
          setCarregando(true);
          try {
            await entrar(login, senha);
            router.replace('/(app)/(tabs)');
          } catch (e) {
            setErro((e as Error).message);
          } finally {
            setCarregando(false);
          }
        }}
      />
      <Link href="/(auth)/recuperar" style={{ color: cores.azul, textAlign: 'center', marginTop: 18 }}>Esqueci minha senha</Link>
      <Botao titulo="Criar conta" variante="secundario" onPress={() => router.push('/(auth)/cadastro')} style={{ marginTop: 28 }} />
    </Tela>
  );
}
