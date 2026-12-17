-- Limpeza dos dados de teste da produção.
-- Uso: ./deploy/mobloc.sh limpar-testes  (faz backup, mostra o que sai e só apaga depois de você digitar APAGAR)
--
-- Sai do banco:
--   • locações CANCELADAS (e renovações delas) com pagamentos, formas de recebimento, contratos,
--     assinaturas, vistorias, fotos e avarias; reservas ligadas a elas;
--   • reservas CANCELADAS/EXPIRADAS sem locação e sem pagamento pago;
--   • pagamentos CANCELADOS soltos (sem locação nem reserva);
--   • planos desativados com "teste" no nome (exclusão lógica, como o botão Excluir do painel).
-- Fica: clientes, motos, auditoria e log de atividade (histórico de quem fez o quê).
-- Arquivos no storage (PDFs, fotos) ficam órfãos e não atrapalham.
--
-- Variável psql: apagar = 0 (só mostra) | 1 (apaga, numa transação só)

\set ON_ERROR_STOP on
BEGIN;

CREATE TEMP TABLE t_loc ON COMMIT DROP AS
WITH RECURSIVE arvore AS (
  SELECT id FROM locacoes WHERE status = 'CANCELADA'
  UNION
  SELECT l.id FROM locacoes l JOIN arvore a ON l."locacaoOrigemId" = a.id
)
SELECT id FROM arvore;

CREATE TEMP TABLE t_res ON COMMIT DROP AS
SELECT r.id FROM reservas r
WHERE r."locacaoId" IN (SELECT id FROM t_loc)
   OR (r."locacaoId" IS NULL AND r.status IN ('CANCELADA', 'EXPIRADA')
       AND NOT EXISTS (SELECT 1 FROM pagamentos p WHERE p."reservaId" = r.id AND p.status = 'PAGO'));

CREATE TEMP TABLE t_pag ON COMMIT DROP AS
SELECT id FROM pagamentos
WHERE "locacaoId" IN (SELECT id FROM t_loc)
   OR "reservaId" IN (SELECT id FROM t_res)
   OR (status = 'CANCELADO' AND "locacaoId" IS NULL AND "reservaId" IS NULL);

CREATE TEMP TABLE t_plano ON COMMIT DROP AS
SELECT p.id FROM planos p
WHERE p.ativo = false AND p."deletedAt" IS NULL AND p.nome ILIKE '%teste%'
  AND NOT EXISTS (SELECT 1 FROM locacoes l WHERE l."planoId" = p.id AND l.id NOT IN (SELECT id FROM t_loc));

-- Trava: uma renovação ainda em uso dentro da árvore de uma locação cancelada para tudo.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM locacoes WHERE id IN (SELECT id FROM t_loc)
             AND status NOT IN ('CANCELADA', 'ENCERRADA', 'VENCIDA')) THEN
    RAISE EXCEPTION 'Há renovação em andamento ligada a uma locação cancelada. Cancele-a no painel e rode de novo.';
  END IF;
END $$;

\echo
\echo '=== Locações que saem ==='
SELECT l.status, u.nome AS cliente, m.nome AS moto, pl.nome AS plano,
       to_char(l."createdAt" AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') AS criada_em,
       round(l."valorCentavos" / 100.0, 2) AS valor
FROM locacoes l
JOIN users u ON u.id = l."clienteId" JOIN motos m ON m.id = l."motoId" JOIN planos pl ON pl.id = l."planoId"
WHERE l.id IN (SELECT id FROM t_loc) ORDER BY l."createdAt";

\echo '=== Pagamentos que saem ==='
SELECT status, tipo, metodo, count(*) AS qtd, round(sum("valorCentavos") / 100.0, 2) AS total
FROM pagamentos WHERE id IN (SELECT id FROM t_pag) GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;

\echo '=== Resumo ==='
SELECT (SELECT count(*) FROM t_loc) AS locacoes,
       (SELECT count(*) FROM t_res) AS reservas,
       (SELECT count(*) FROM t_pag) AS pagamentos,
       (SELECT count(*) FROM contratos WHERE "locacaoId" IN (SELECT id FROM t_loc)) AS contratos,
       (SELECT count(*) FROM vistorias WHERE "locacaoId" IN (SELECT id FROM t_loc)) AS vistorias,
       (SELECT string_agg(nome, ', ') FROM planos WHERE id IN (SELECT id FROM t_plano)) AS planos;

\if :apagar
  UPDATE sinistros SET "locacaoId" = NULL WHERE "locacaoId" IN (SELECT id FROM t_loc);
  DELETE FROM avarias WHERE "locacaoId" IN (SELECT id FROM t_loc) OR "pagamentoId" IN (SELECT id FROM t_pag);
  DELETE FROM vistorias WHERE "locacaoId" IN (SELECT id FROM t_loc);  -- fotos vão junto (cascade)
  DELETE FROM assinaturas_contrato WHERE "contratoId" IN (SELECT id FROM contratos WHERE "locacaoId" IN (SELECT id FROM t_loc));
  DELETE FROM contratos WHERE "locacaoId" IN (SELECT id FROM t_loc);
  DELETE FROM pagamentos WHERE id IN (SELECT id FROM t_pag);           -- formas de recebimento vão junto (cascade)
  DELETE FROM reservas WHERE id IN (SELECT id FROM t_res);
  DELETE FROM locacoes WHERE id IN (SELECT id FROM t_loc);
  UPDATE planos SET "deletedAt" = now(), "updatedAt" = now() WHERE id IN (SELECT id FROM t_plano);
  COMMIT;
  \echo 'Limpeza concluída.'
\else
  ROLLBACK;
\endif
