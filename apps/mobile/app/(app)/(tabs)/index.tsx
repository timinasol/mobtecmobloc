import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Barra, Botao, Card, Carregando, Selo, s } from '@/components/ui';
import { useGet } from '@/lib/hooks';
import { status } from '@/lib/status';
import { brl, cores, corVidaUtil, data } from '@/lib/theme';

interface Atual {
  locacao: null | {
    id: string;
    status: string;
    dataInicio: string;
    dataFimEfetiva?: string;
    dataFim: string;
    plano: { nome: string };
    moto: { modelo: string; marca: string; cor: string; bateriaAtual: number | null; bloqueada: boolean; autonomiaKm: number | null };
    pagamentos: Array<{ id: string; valorCentavos: number; vencimento: string; status: string }>;
    contratos: Array<{ id: string; tipo: string; status: string }>;
  };
  progresso?: { totalDias: number; diasRestantes: number; percentualDecorrido: number; vencendo: boolean; vencida: boolean };
  situacao?: string;
  chassiMascarado?: string;
}
interface Me { nome: string; clienteProfile: { statusKyc: string; motivoReprovacao: string | null } | null }

export default function MinhaMoto() {
  const me = useGet<Me>('/me');
  const atual = useGet<Atual>('/me/locacao-atual');
  const kyc = me.data?.clienteProfile?.statusKyc;
  const l = atual.data?.locacao;
  const p = atual.data?.progresso;

  return (
    <SafeAreaView style={s.tela} edges={['top']}>
      <ScrollView contentContainerStyle={s.conteudo} refreshControl={<RefreshControl refreshing={atual.isFetching} onRefresh={() => { void atual.refetch(); void me.refetch(); }} />}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <Text style={s.titulo}>Olá, {me.data?.nome.split(' ')[0] ?? ''} 👋</Text>
          <Ionicons name="notifications-outline" size={26} color={cores.navy} onPress={() => router.push('/(app)/notificacoes')} accessibilityLabel="Notificações" />
        </View>

        {kyc && kyc !== 'APROVADO' && (
          <Card style={{ borderColor: cores.amarelo, borderWidth: 2 }}>
            <Text style={s.valor}>{kyc === 'EM_ANALISE' ? 'Cadastro em análise ⏳' : kyc === 'REPROVADO' ? 'Cadastro não aprovado' : 'Complete seu cadastro'}</Text>
            <Text style={s.sub}>{kyc === 'EM_ANALISE' ? 'Avisaremos assim que for aprovado.' : kyc === 'REPROVADO' ? me.data?.clienteProfile?.motivoReprovacao ?? '' : 'Tire uma selfie de verificação para alugar.'}</Text>
            {kyc !== 'EM_ANALISE' && <Botao titulo={kyc === 'REPROVADO' ? 'Refazer a selfie' : 'Tirar selfie'} variante="secundario" onPress={() => router.push('/(app)/documentos')} />}
          </Card>
        )}

        {atual.isLoading ? <Carregando /> : !l ? (
          <Card>
            <Text style={s.valor}>Você ainda não tem uma moto</Text>
            <Text style={s.sub}>Escolha um modelo e saia rodando hoje mesmo.</Text>
            <Botao titulo="Ver motos disponíveis" onPress={() => router.push('/(app)/(tabs)/motos')} />
          </Card>
        ) : (
          <>
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <View>
                  <Text style={[s.titulo, { fontSize: 20 }]}>{l.moto.marca} {l.moto.modelo}</Text>
                  <Text style={s.sub}>{l.moto.cor} · chassi {atual.data?.chassiMascarado}</Text>
                </View>
                <Selo texto={status(atual.data?.situacao ?? l.status)[0]} cor={status(atual.data?.situacao ?? l.status)[1]} />
              </View>
              <View style={{ marginTop: 18 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={s.rotulo}>⚡ Bateria</Text>
                  <Text style={s.valor}>{l.moto.bateriaAtual ?? '—'}%</Text>
                </View>
                <Barra pct={l.moto.bateriaAtual ?? 0} cor={cores.amarelo} />
                {!!l.moto.autonomiaKm && l.moto.bateriaAtual !== null && <Text style={[s.sub, { fontSize: 12 }]}>≈ {Math.round((l.moto.autonomiaKm * l.moto.bateriaAtual) / 100)} km de autonomia</Text>}
              </View>
            </Card>

            {p && (
              <Card>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={s.rotulo}>Plano {l.plano.nome}</Text>
                  <Text style={s.valor}>{p.vencida ? 'Vencida' : `${p.diasRestantes} dia(s) restantes`}</Text>
                </View>
                <Barra pct={p.percentualDecorrido} cor={corVidaUtil(p.percentualDecorrido)} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                  <Text style={s.sub}>{data(l.dataInicio)}</Text>
                  <Text style={s.sub}>{data(l.dataFimEfetiva ?? l.dataFim)}</Text>
                </View>
                {(l.status === 'ATIVA' || l.status === 'VENCIDA') && <Botao titulo="Renovar" variante="secundario" onPress={() => router.push({ pathname: '/(app)/renovar', params: { id: l.id } })} />}
              </Card>
            )}

            {l.moto.bloqueada && (
              <Card style={{ borderColor: cores.vermelho, borderWidth: 2 }}>
                <Text style={[s.valor, { color: cores.vermelho }]}>🔒 Moto bloqueada</Text>
                <Text style={s.sub}>Regularize o pagamento: o desbloqueio é automático após a confirmação.</Text>
              </Card>
            )}

            {l.contratos.filter((c) => c.status === 'PENDENTE').map((c) => (
              <Card key={c.id} style={{ borderColor: cores.azul, borderWidth: 2 }}>
                <Text style={s.valor}>📝 {c.tipo === 'CONTRATO' ? 'Contrato' : 'Aditivo'} aguardando sua assinatura</Text>
                <Botao titulo="Ler e assinar" onPress={() => router.push(`/(app)/contrato/${c.id}`)} />
              </Card>
            ))}

            {l.pagamentos.map((pg) => (
              <Card key={pg.id} style={pg.status === 'ATRASADO' ? { borderColor: cores.vermelho, borderWidth: 2 } : undefined}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={s.valor}>{brl(pg.valorCentavos)}</Text>
                  <Selo texto={status(pg.status)[0]} cor={status(pg.status)[1]} />
                </View>
                <Text style={s.sub}>Vence em {data(pg.vencimento)}{pg.status === 'ATRASADO' ? ' · a moto pode ser bloqueada após a tolerância' : ''}</Text>
                <Botao titulo="Pagar agora" onPress={() => router.push(`/(app)/pagamento/${pg.id}`)} />
              </Card>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
