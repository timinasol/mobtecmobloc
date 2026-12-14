-- Renovação assinada aguardando a confirmação do pagamento para valer
ALTER TYPE "StatusLocacao" ADD VALUE 'PENDENTE_PAGAMENTO' AFTER 'PENDENTE_VISTORIA';
-- Alertas de segurança da locação: vencimento e chegada ao ponto de devolução
ALTER TYPE "TipoAlerta" ADD VALUE 'LOCACAO_VENCIDA';
ALTER TYPE "TipoAlerta" ADD VALUE 'DEVOLUCAO_NO_PONTO';
