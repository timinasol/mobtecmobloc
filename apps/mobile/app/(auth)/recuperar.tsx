import { Alert } from 'react-native';
import { router } from 'expo-router';
import { useState } from 'react';
import { mascaraLogin } from '@mobloc/shared';
import { Botao, Campo, Tela, Titulo } from '@/components/ui';
import { api, TENANT_SLUG } from '@/lib/api';

export default function Recuperar() {
  const [login, setLogin] = useState('');
  const [carregando, setCarregando] = useState(false);
  return (
    <Tela>
      <Titulo sub="Enviaremos um link por e-mail e WhatsApp.">Recuperar senha</Titulo>
      <Campo rotulo="CPF ou e-mail" value={login} onChangeText={(v) => setLogin(mascaraLogin(v))} autoCapitalize="none" />
      <Botao
        titulo="Enviar"
        carregando={carregando}
        onPress={async () => {
          setCarregando(true);
          try {
            await api('/auth/recuperar-senha', { body: { tenantSlug: TENANT_SLUG, login } });
            Alert.alert('Verifique seu e-mail', 'Se o cadastro existir, você receberá as instruções em instantes.');
            router.back();
          } finally {
            setCarregando(false);
          }
        }}
      />
    </Tela>
  );
}
