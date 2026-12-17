import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Image, Pressable, Text, View } from 'react-native';
import type { PontoRetirada } from '@/components/local-retirada';
import { MotoIcone } from '@/components/moto-icone';
import { Card, Carregando, Campo, Tela, Titulo, Vazio, s } from '@/components/ui';
import { useGet } from '@/lib/hooks';
import { brl, cores } from '@/lib/theme';

export interface MotoDisponivel { id: string; nome?: string; modelo: string; marca: string; cor: string; ano: number; autonomiaKm: number | null; potenciaW: number | null; bateriaAtual: number | null; valorDiariaRefCentavos: number | null; fotos: Array<{ url?: string }>; pontoRetirada: PontoRetirada | null }

export default function Motos() {
  const [busca, setBusca] = useState('');
  const { data, isLoading } = useGet<MotoDisponivel[]>('/me/motos-disponiveis', { busca: busca || undefined });
  return (
    <Tela scroll={false}>
      <Titulo sub="Escolha, reserve ou alugue agora">Motos disponíveis</Titulo>
      <Campo rotulo="Buscar por nome, cor ou modelo" value={busca} onChangeText={setBusca} placeholder="Ex.: azul" />
      {isLoading ? <Carregando /> : (
        <FlatList
          data={data}
          keyExtractor={(m) => m.id}
          ListEmptyComponent={<Vazio texto="Nenhuma moto disponível agora." />}
          renderItem={({ item: m }) => (
            <Pressable onPress={() => router.push({ pathname: '/(app)/moto/[id]', params: { id: m.id, json: JSON.stringify(m) } })}>
              <Card style={{ flexDirection: 'row', gap: 14 }}>
                <View style={{ width: 84, height: 84, borderRadius: 12, backgroundColor: cores.bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                  {m.fotos[0]?.url ? <Image source={{ uri: m.fotos[0].url }} style={{ width: 84, height: 84 }} /> : <MotoIcone cor={m.cor} tamanho={72} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.valor}>{m.nome || `${m.marca} ${m.modelo}`}</Text>
                  <Text style={s.sub}>{[m.cor, m.nome ? `${m.marca} ${m.modelo}` : null, m.ano].filter(Boolean).join(' · ')}{m.autonomiaKm ? ` · ${m.autonomiaKm} km` : ''}</Text>
                  <Text style={s.sub}>⚡ {m.bateriaAtual ?? '—'}% {m.pontoRetirada ? `· ${m.pontoRetirada.nome}` : ''}</Text>
                  {!!m.valorDiariaRefCentavos && <Text style={[s.valor, { color: cores.azul, marginTop: 4 }]}>a partir de {brl(m.valorDiariaRefCentavos)}/dia</Text>}
                </View>
              </Card>
            </Pressable>
          )}
        />
      )}
    </Tela>
  );
}
