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

function abrirMapa(p: PontoRetirada) {
  const q = `${Number(p.lat)},${Number(p.lng)}`;
  const nome = encodeURIComponent(p.nome);
  const url = Platform.OS === 'ios' ? `maps:0,0?q=${nome}@${q}` : `geo:0,0?q=${q}(${nome})`;
  Linking.openURL(url).catch(() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${q}`));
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
        <Botao titulo="Abrir no mapa" variante="contorno" onPress={() => abrirMapa(ponto)} style={{ flex: 1 }} />
        {!!ponto.telefone && <Botao titulo="Ligar" variante="contorno" onPress={() => void Linking.openURL(`tel:${ponto.telefone!.replace(/\D/g, '')}`)} style={{ flex: 1 }} />}
      </View>
    </Card>
  );
}
