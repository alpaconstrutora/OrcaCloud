-- PAREADOR DE CAMADAS (15/12/2026): o destino "Porta (abrir e correr, pelo desenho)" — papel PORTA, o mesmo do palpite
-- pelo nome: a camada mista lê o arco (porta de abrir) e a folha (porta de correr); o modelo, se houver, vai para as de
-- abrir. Só AMPLIA o CHECK de `papel`: mesmo nome, as 9 de antes e PORTA. Tabela nova, sem dado legado a conferir.
SET lock_timeout = '5s';

ALTER TABLE public.blueprint_pareamentos_dxf
  DROP CONSTRAINT IF EXISTS blueprint_pareamentos_dxf_papel_check;

ALTER TABLE public.blueprint_pareamentos_dxf
  ADD CONSTRAINT blueprint_pareamentos_dxf_papel_check
  CHECK (papel IN ('PAREDE', 'ABRIR', 'CORRER', 'PORTA', 'JANELA', 'GUARDA_CORPO', 'MURO', 'TERRENO', 'COMPONENTE', 'FUNDO'));
