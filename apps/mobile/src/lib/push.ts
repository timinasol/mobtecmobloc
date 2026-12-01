import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { api } from './api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: true, shouldShowBanner: true, shouldShowList: true }),
});

/** Registra o token Expo Push e envia para a API (vencimento, bloqueio, bateria, cerca, suporte...). */
export async function registrarPush(): Promise<string | null> {
  if (!Device.isDevice) return null;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', { name: 'Mobloc', importance: Notifications.AndroidImportance.HIGH, lightColor: '#2E66A5' });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return null;
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  // TODO(push): preencher extra.eas.projectId no app.json após `eas init`.
  const token = (await Notifications.getExpoPushTokenAsync(projectId && !projectId.startsWith('TODO') ? { projectId } : undefined)).data;
  await api('/me', { method: 'PATCH', body: { expoPushToken: token } });
  return token;
}
