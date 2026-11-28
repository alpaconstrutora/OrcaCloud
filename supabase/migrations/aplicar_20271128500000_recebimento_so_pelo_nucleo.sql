-- aplicar_20271128500000_recebimento_so_pelo_nucleo.sql
--
-- Recebimento (docs/planos/2026-11-27-recebimento-mobile.md, pendência pós-Fase 6;
-- pedido do usuário de 28/11/2026: "Resolva … impedir que alguém grave uma
-- conferência direto no banco, fora da função do servidor").
-- Prova: scripts/teste-recebimento-so-pelo-nucleo.sql.
--
-- Desde a Fase 6 (#801) NENHUMA tela grava conferência direto: app logado, celular,
-- link e computador gravam pela Edge `pedido-recebimento` → núcleo
-- `_recebimento_registrar_core` (SECURITY DEFINER, atômico com status e versão do
-- pedido, autoria gravada). Mas `anon` e `authenticated` ainda tinham INSERT/UPDATE/
-- DELETE nas três tabelas — a RLS (`purchase_order_is_buyer`, qualquer membro da org)
-- deixava gravar uma conferência por fora: sem mexer no status do pedido, sem
-- parcelas, sem trava de versão. Este arquivo tira esses privilégios.
--
-- Fica:
--   · SELECT para authenticated (as telas leem pela RLS de sempre);
--   · UPDATE em purchase_discrepancies para authenticated — é como o comprador
--     RESOLVE a divergência no computador (`discrepancyService.updateStatus`, RLS do comprador).
-- Quem grava continua gravando (todas SECURITY DEFINER, dono postgres):
-- `_recebimento_registrar_core`, `discrepancy_supplier_respond`,
-- `supplier_portal_respond_discrepancy` (conferido em pg_proc, 28/11).
--
-- Rollback: GRANT INSERT, UPDATE, DELETE ON <as três> TO authenticated (e anon, se for o caso).
-- ⚠️ Aplicar à mão, da pasta de uma frente LIGADA ao projeto.

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.purchase_receipts      FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.purchase_receipt_items FROM anon, authenticated;
REVOKE INSERT, DELETE, TRUNCATE         ON public.purchase_discrepancies FROM anon, authenticated;
REVOKE UPDATE                           ON public.purchase_discrepancies FROM anon;
