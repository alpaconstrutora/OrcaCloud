-- ============================================================================
-- Materiais num lugar só — C2 (16/12/2026)
-- Plano: docs/planos/2026-12-16-materiais-em-composicoes.md
--
-- Os 30 códigos da biblioteca de materiais da Planta (`blueprint_materials`,
-- "INT-…") viram INSUMOS de "Base: ALPA" — a base própria compartilhada com as
-- 4 organizações que os têm. MESMO CÓDIGO (os desenhos, versões publicadas e
-- modelos citam o código: nada é regravado), nome e unidade de INSUMO (o que se
-- compra: bloco em UN, argamassa em M3, tinta em L), preço 0 (a lista mostra
-- "sem preço"), grupo "Planta Inteligente", e as propriedades de desenho
-- copiadas para `propriedades_desenho` (JSON plano, as chaves de `propriedades`
-- sobem ao nível de cima).
--
-- Fonte: a linha mais recente de cada código (os valores são IGUAIS em todas as
-- organizações — conferido em 16/12). `blueprint_materials` NÃO é alterada: a
-- Planta continua lendo dela até a C5.
--
-- Idempotente: `custom_items.code` é único no sistema; código que já existe
-- fica como está (ON CONFLICT DO NOTHING).
--
-- ⚠️ APLICAR À MÃO, só com OK do usuário:
--    npx supabase db query --linked -f supabase/migrations/aplicar_20271216200000_materiais_da_planta_na_base_propria.sql
--    NUNCA `supabase db push`.
-- ============================================================================

SET lock_timeout = '5s';

WITH base AS (
    SELECT id FROM public.custom_databases WHERE name = 'Base: ALPA'
),
insumo (codigo, descricao, unidade) AS (VALUES
    ('INT-BLOCO-CER-9',        'Bloco cerâmico de vedação 9 cm',               'UN'),
    ('INT-BLOCO-CER-14',       'Bloco cerâmico de vedação 14 cm',              'UN'),
    ('INT-BLOCO-CER-19',       'Bloco cerâmico de vedação 19 cm',              'UN'),
    ('INT-BLOCO-CONC-14',      'Bloco de concreto 14 cm',                      'UN'),
    ('INT-BLOCO-CONC-19',      'Bloco de concreto 19 cm',                      'UN'),
    ('INT-REBOCO',             'Argamassa de reboco/emboço',                   'M3'),
    ('INT-CHAPISCO',           'Argamassa de chapisco',                        'M3'),
    ('INT-CONTRAPISO',         'Argamassa de contrapiso',                      'M3'),
    ('INT-ARGAMASSA-COLANTE',  'Argamassa colante',                            'KG'),
    ('INT-PINTURA-ACRILICA',   'Tinta acrílica',                               'L'),
    ('INT-CONCRETO',           'Concreto usinado (estrutura)',                 'M3'),
    ('INT-CONCRETO-C25',       'Concreto usinado fck 25 MPa',                  'M3'),
    ('INT-CONCRETO-C30',       'Concreto usinado fck 30 MPa',                  'M3'),
    ('INT-MADEIRAMENTO',       'Madeira para telhado (ripa, caibro e terça)',  'M3'),
    ('INT-CERAMICA',           'Cerâmica',                                     'M2'),
    ('INT-EPS',                'EPS (isopor)',                                 'M2'),
    ('INT-GC-INOX',            'Corrimão de aço inox',                         'M'),
    ('INT-GC-VIDRO',           'Guarda-corpo de vidro laminado',               'M2'),
    ('INT-GESSO',              'Placa de gesso acartonado',                    'M2'),
    ('INT-IMPERMEABILIZACAO',  'Manta asfáltica',                              'M2'),
    ('INT-LA-ROCHA',           'Lã de rocha',                                  'M2'),
    ('INT-LAMINADO',           'Piso laminado',                                'M2'),
    ('INT-MANTA-ACUSTICA',     'Manta acústica',                               'M2'),
    ('INT-MONTANTE-70',        'Montante de aço 70 mm e câmara',               'M2'),
    ('INT-PLACA-RU',           'Placa de gesso RU 12,5 mm',                    'M2'),
    ('INT-PLACA-ST',           'Placa de gesso ST 12,5 mm',                    'M2'),
    ('INT-PORCELANATO',        'Porcelanato',                                  'M2'),
    ('INT-RODAPE-PORC',        'Rodapé de porcelanato',                        'M'),
    ('INT-TELHA-CERAMICA',     'Telha cerâmica',                               'M2'),
    ('INT-TELHA-FIBROCIMENTO', 'Telha de fibrocimento',                        'M2')
),
material AS (
    SELECT DISTINCT ON (codigo) *
      FROM public.blueprint_materials
     ORDER BY codigo, updated_at DESC
)
INSERT INTO public.custom_items (code, description, unit, price, type, category, composition, database_id, propriedades_desenho)
SELECT i.codigo, i.descricao, i.unidade, 0, 'INPUT', 'Planta Inteligente', NULL, b.id,
       NULLIF(
         jsonb_strip_nulls(jsonb_build_object(
           'fabricante',        NULLIF(btrim(m.fabricante), ''),
           'densidadeKgM3',     m.densidade_kg_m3,
           'condutividadeWmK',  m.condutividade_w_mk,
           'funcao',            m.funcao,
           'espessuraPadraoMm', m.espessura_padrao_mm,
           'cor',               m.cor
         )) || COALESCE(m.propriedades, '{}'::jsonb),
         '{}'::jsonb)
  FROM insumo i
  JOIN material m ON m.codigo = i.codigo
 CROSS JOIN base b
ON CONFLICT (code) DO NOTHING;
