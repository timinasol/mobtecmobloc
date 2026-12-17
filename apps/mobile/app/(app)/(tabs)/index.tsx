import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LocalRetirada, type PontoRetirada } from '@/components/local-retirada';
import { MotoIcone } from '@/components/moto-icone';
import { TempoLocacao } from '@/components/tempo-locacao';
import { Barra, Botao, Card, Carregando, Selo, s } from '@/components/ui';
import { useGet } from '@/lib/hooks';
import { status } from '@/lib/status';
import { brl, cores, data } from '@/lib/theme';

interface Atual {
  locacao: null | {
    id: string;
    status: string;
    dataInicio: string;
    dataFimEfetiva?: string;
    dataFim: string;
    plano: { nome: string };
    moto: { nome?: string; modelo: string; marca: string; cor: string; bateriaAtual: number | null; bloqueada: boolean; autonomiaKm: number | null; pontoRetirada: PontoRetirada | null };
    pagamentos: Array<{ id: string; valorCentavos: number; vencimento: string; status: string }>;
    contratos: Array<{ id: string; tipo: string; status: string }>;
  };
  reserva?: null | {
    id: string;
    status: 'AGUARDANDO_PAGAMENTO' | 'CONFIRMADA';
    expiraEm: string;
    prazoInicio?: string;
    plano: { nome: string; valorCentavos: number; caucaoCentavos: number } | null;
    moto: { nome?: string; modelo: string; marca: string; cor: string; bateriaAtual: number | null; autonomiaKm: number | null; pontoRetirada: PontoRetirada | null };
    pagamentos: Array<{ id: string; status: string; valorCentavos: number }>;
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

        {atual.isLoading ? <Carregando /> : !l && atual.data?.reserva ? (
          <Reserva r={atual.data.reserva} />
        ) : !l ? (
          <Card>
            <Text style={s.valor}>Você ainda não tem uma moto</Text>
            <Text style={s.sub}>Escolha um modelo e saia rodando hoje mesmo.</Text>
            <Botao titulo="Ver motos disponíveis" onPress={() => router.push('/(app)/(tabs)/motos')} />
          </Card>
        ) : (
          <>
            <Card>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <MotoIcone cor={l.moto.cor} />
                <View style={{ flex: 1 }}>
                  <Text style={s.rotulo}>Minha moto</Text>
                  <Text style={[s.titulo, { fontSize: 20 }]}>{l.moto.nome || `${l.moto.marca} ${l.moto.modelo}`}</Text>
                  <Text style={s.sub}>{[l.moto.cor, l.moto.nome ? `${l.moto.marca} ${l.moto.modelo}` : null].filter(Boolean).join(' · ')}</Text>
                </View>
              </View>
              <View style={{ marginTop: 10 }}>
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

            {l.status === 'AGUARDANDO_CHECKIN' && (
              <Card style={{ borderColor: cores.azul, borderWidth: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Ionicons name="qr-code-outline" size={28} color={cores.azul} />
                  <Text style={[s.valor, { fontSize: 17, flexShrink: 1 }]}>Sua moto está pronta para liberar</Text>
                </View>
                <Text style={[s.sub, { marginTop: 6 }]}>Ao lado da moto, faça o check-in lendo o QR Code dela. O tempo da locação começa a contar a partir da liberação.</Text>
                <Botao titulo="Fazer check-in" onPress={() => router.push('/(app)/checkin')} style={{ marginTop: 12 }} />
              </Card>
            )}

            {p && l.status !== 'AGUARDANDO_CHECKIN' && (
              <Card>
                <Text style={[s.rotulo, { marginBottom: 8 }]}>Plano {l.plano.nome}</Text>
                <TempoLocacao inicio={l.dataInicio} fim={l.dataFimEfetiva ?? l.dataFim} corMoto={l.moto.cor} />
                {(l.status === 'ATIVA' || l.status === 'VENCIDA') && <Botao titulo="Renovar" variante="secundario" onPress={() => router.push({ pathname: '/(app)/renovar', params: { id: l.id } })} />}
              </Card>
            )}

            <LocalRetirada ponto={l.moto.pontoRetirada} titulo={l.status === 'PENDENTE_ASSINATURA' || l.status === 'PENDENTE_VISTORIA' ? 'Local de retirada' : 'Local de devolução'} />

            {l.moto.bloqueada && l.status !== 'AGUARDANDO_CHECKIN' && (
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

function Reserva({ r }: { r: NonNullable<Atual['reserva']> }) {
  const aberto = r.pagamentos.find((pg) => pg.status === 'PENDENTE' || pg.status === 'ATRASADO');
  return (
    <>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <MotoIcone cor={r.moto.cor} />
          <View style={{ flex: 1 }}>
            <Text style={s.rotulo}>Moto reservada</Text>
            <Text style={[s.titulo, { fontSize: 20 }]}>{r.moto.nome || `${r.moto.marca} ${r.moto.modelo}`}</Text>
            <Text style={s.sub}>{[r.moto.cor, r.moto.nome ? `${r.moto.marca} ${r.moto.modelo}` : null].filter(Boolean).join(' · ')}{r.plano ? ` · plano ${r.plano.nome}` : ''}</Text>
            <Text style={[s.sub, { fontSize: 12, marginTop: 2 }]}>Na retirada, procure a moto {r.moto.cor ? `${r.moto.cor.toLowerCase()} ` : ''}com o nome {r.moto.nome || r.moto.modelo}.</Text>
          </View>
        </View>
        <View style={{ marginTop: 10 }}>
          <Selo texto={status(r.status)[0]} cor={status(r.status)[1]} />
        </View>
        <View style={{ marginTop: 14 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={s.rotulo}>⚡ Bateria</Text>
            <Text style={s.valor}>{r.moto.bateriaAtual ?? '—'}%</Text>
          </View>
          <Barra pct={r.moto.bateriaAtual ?? 0} cor={cores.amarelo} />
        </View>
        {r.prazoInicio && (
          <View style={{ marginTop: 16 }}>
            <Text style={[s.rotulo, { marginBottom: 8 }]}>{r.status === 'AGUARDANDO_PAGAMENTO' ? 'Prazo para pagar' : 'Prazo para retirar'}</Text>
            <TempoLocacao
              inicio={r.prazoInicio}
              fim={r.expiraEm}
              corMoto={r.moto.cor}
              rotuloInicio={r.status === 'AGUARDANDO_PAGAMENTO' ? 'Reservada em' : 'Confirmada em'}
              rotuloFim={r.status === 'AGUARDANDO_PAGAMENTO' ? 'Pagar até' : 'Retirar até'}
              avisoVencida="O prazo da reserva acabou. Fale com a central."
            />
          </View>
        )}
        <Text style={[s.sub, { marginTop: 12 }]}>
          {r.status === 'AGUARDANDO_PAGAMENTO' ? 'Pague dentro do prazo para garantir a moto.' : 'Na retirada você assina o contrato e faz a vistoria.'}
        </Text>
        {aberto && <Botao titulo={`Pagar ${brl(aberto.valorCentavos)}`} onPress={() => router.push(`/(app)/pagamento/${aberto.id}`)} />}
      </Card>
      <LocalRetirada ponto={r.moto.pontoRetirada} />
    </>
  );
}
