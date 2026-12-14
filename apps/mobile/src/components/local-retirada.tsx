import { Ionicons } from '@expo/vector-icons';
import { Linking, Platform, Text, View } from 'react-native';
import { Botao, Card, s } from '@/components/ui';
import { cores } from '@/lib/theme';

export interface PontoRetirada {
  nome: string;
  endereco: string;
  lat: string | number;
  lng: string | number;
  telefone: string | null;
  horario: string | null;
}

/** Rota até o ponto (navegação passo a passo), com o site do Google Maps como reserva. */
function comoChegar(p: PontoRetirada) {
  const destino = `${Number(p.lat)},${Number(p.lng)}`;
  const web = `https://www.google.com/maps/dir/?api=1&destination=${destino}`;
  const app = Platform.OS === 'ios' ? `maps:?daddr=${destino}` : `google.navigation:q=${destino}`;
  Linking.openURL(app).catch(() => Linking.openURL(web).catch(() => undefined));
}

/** Onde retirar (e devolver) a moto, com atalho para o mapa e para ligar. */
export function LocalRetirada({ ponto, titulo = 'Local de retirada' }: { ponto: PontoRetirada | null | undefined; titulo?: string }) {
  if (!ponto) {
    return (
      <Card>
        <Text style={s.rotulo}>{titulo}</Text>
        <Text style={s.sub}>A central combina com você onde retirar a moto.</Text>
      </Card>
    );
  }
  return (
    <Card>
      <Text style={s.rotulo}>{titulo}</Text>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
        <Ionicons name="location" size={24} color={cores.azul} style={{ marginTop: 2 }} />
        <View style={{ flex: 1 }}>
          <Text style={s.valor}>{ponto.nome}</Text>
          <Text style={s.sub}>{ponto.endereco}</Text>
          {!!ponto.horario && <Text style={s.sub}>Funciona {ponto.horario}</Text>}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Botao titulo="Como chegar" onPress={() => comoChegar(ponto)} style={{ flex: 1 }} />
        {!!ponto.telefone && <Botao titulo="Ligar" variante="contorno" onPress={() => void Linking.openURL(`tel:${ponto.telefone!.replace(/\D/g, '')}`)} style={{ flex: 1 }} />}
      </View>
    </Card>
  );
}
