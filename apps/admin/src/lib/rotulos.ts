/** Rótulos em português para os enums da API (nunca mostrar o valor cru na tela). */
const ROTULOS: Record<string, string> = {
  // perfis
  SUPER_ADMIN: 'Super admin', ADMIN: 'Administrador', FINANCEIRO: 'Financeiro', OPERACAO: 'Operação',
  ATENDIMENTO: 'Atendimento', VISTORIADOR: 'Vistoriador', CLIENTE: 'Cliente',
  // planos
  DIARIO: 'Diário', SEMANAL: 'Semanal', QUINZENAL: 'Quinzenal', MENSAL: 'Mensal', PERSONALIZADO: 'Personalizado',
  // pagamentos
  PIX: 'PIX', CARTAO: 'Cartão', BOLETO: 'Boleto', DINHEIRO: 'Dinheiro', MULTIPLO: 'Várias formas', CREDITO: 'Crédito', DEBITO: 'Débito',
  LOCACAO: 'Locação', RENOVACAO: 'Renovação', RESERVA: 'Reserva', CAUCAO: 'Caução', MULTA: 'Multa', AVARIA: 'Avaria',
  // vistoria / comandos
  ENTREGA: 'Entrega', DEVOLUCAO: 'Devolução', BLOQUEIO: 'Bloqueio', DESBLOQUEIO: 'Desbloqueio', SISTEMA: 'Sistema', USUARIO: 'Usuário',
  // documentos
  SELFIE: 'Selfie', RG_FRENTE: 'RG (frente)', RG_VERSO: 'RG (verso)', CNH: 'CNH', COMPROVANTE_RESIDENCIA: 'Comprovante de residência',
  BOLETIM_OCORRENCIA: 'Boletim de ocorrência',
  // contratos
  CONTRATO: 'Contrato', ADITIVO: 'Aditivo',
  // cercas
  PERMITIDA: 'Permitida', PATIO: 'Pátio', PROIBIDA: 'Proibida', ALERTA: 'Somente alerta', ENTRADA: 'Entrada', SAIDA: 'Saída',
  // alertas
  SAIDA_CERCA: 'Saída da cerca', ENTRADA_AREA_PROIBIDA: 'Entrada em área proibida', BATERIA_BAIXA: 'Bateria baixa',
  RASTREADOR_OFFLINE: 'Rastreador offline', MOVIMENTO_SEM_LOCACAO: 'Movimento sem locação', MOVIMENTO_COM_BLOQUEIO: 'Movimento com bloqueio',
  BLOQUEIO_PENDENTE: 'Bloqueio pendente', INADIMPLENCIA: 'Inadimplência', VIOLACAO: 'Violação', LOCACAO_VENCIDA: 'Locação vencida',
  DEVOLUCAO_NO_PONTO: 'Chegou ao ponto de devolução',
  LOCACAO_APP: 'Reserva pelo app', PAGAMENTO_INFORMADO: 'PIX para conferir', PIX_INFORMADO: 'PIX para conferir',
  CLIENTE_NOVO: 'Cliente novo', KYC_PENDENTE: 'Cadastro para aprovar', RESERVA_NOVA: 'Reserva', LOCACAO_NOVA: 'Locação aberta',
  CONTRATO_ASSINADO: 'Contrato assinado', PAGAMENTO_RECEBIDO: 'Pagamento recebido', MOTO_LIBERADA: 'Moto liberada',
  // manutenção / sinistro / chamados
  PREVENTIVA: 'Preventiva', CORRETIVA: 'Corretiva', ROUBO: 'Roubo', FURTO: 'Furto', ACIDENTE: 'Acidente', INCENDIO: 'Incêndio',
  PNEU: 'Pneu', BATERIA: 'Bateria', PANE: 'Pane', ROUBO_FURTO: 'Roubo ou furto', OUTRO: 'Outro',
  // checklist da vistoria
  PNEUS: 'Pneus', FREIOS: 'Freios', FAROIS: 'Faróis', RETROVISORES: 'Retrovisores', CARENAGEM: 'Carenagem',
  CARREGADOR: 'Carregador', CHAVE: 'Chave', ACESSORIOS: 'Acessórios',
  // status de moto (para textos fora do <Status/>)
  DISPONIVEL: 'Disponível', RESERVADA: 'Reservada', LOCADA: 'Locada', MANUTENCAO: 'Manutenção', BLOQUEADA: 'Bloqueada',
  SINISTRADA: 'Sinistrada', INATIVA: 'Inativa',
};

/** "LOCACAO_VENCIDA" → "Locação vencida". Valor desconhecido vira texto legível. */
export function rotulo(valor: string | null | undefined): string {
  if (!valor) return '—';
  const r = ROTULOS[valor];
  if (r) return r;
  const t = valor.replace(/_/g, ' ').toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
