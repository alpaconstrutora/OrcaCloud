-- Página de venda configurável, F1: a configuração gravada no Empreendimento (15/12/2026,
-- docs/planos/2026-12-15-pagina-de-venda.md).
--
-- `empreendimentos.pagina_de_venda` = { formato: 'FACHADA_QUE_ACENDE', versao: 1, publicada, titulo,
-- imagens: { noite, acesa, dia } (cada uma { url, path, url_celular, path_celular } no bucket empreendimento-midia),
-- largura, altura, fachadas: [FachadaDaVista], paradas: [unit_id…] }. Lida com tolerância pelo app
-- (utils/paginaDeVenda/fachadaQueAcende.ts → paginaDeVendaDoEmpreendimento); o CHECK só garante a forma mínima.
-- Gravada pelo app na aba "Página de venda" (UPDATE comum, RLS de hoje em `empreendimentos`). Os links públicos só a
-- recebem na F2, por função própria — esta migration não expõe nada a ninguém.
--
-- REGRA #7: nenhuma policy nem função nova. A coluna fica sob as duas policies de hoje (membros da org e, só leitura,
-- a org do condomínio). Conteúdo: imagens públicas da fachada, a grade e ids de unidade — nada de pessoa, preço ou
-- negociação.
-- Idempotente (ADD COLUMN IF NOT EXISTS, constraint recriada).

ALTER TABLE public.empreendimentos ADD COLUMN IF NOT EXISTS pagina_de_venda jsonb;
ALTER TABLE public.empreendimentos DROP CONSTRAINT IF EXISTS empreendimentos_pagina_de_venda_check;
ALTER TABLE public.empreendimentos ADD CONSTRAINT empreendimentos_pagina_de_venda_check CHECK (
    pagina_de_venda IS NULL OR (
        jsonb_typeof(pagina_de_venda) = 'object'
        AND jsonb_typeof(pagina_de_venda -> 'formato') = 'string'
    )
);
COMMENT ON COLUMN public.empreendimentos.pagina_de_venda IS
    'Página de venda (formato escolhido na lista do app, hoje FACHADA_QUE_ACENDE): imagens, grade da fachada e paradas.';
