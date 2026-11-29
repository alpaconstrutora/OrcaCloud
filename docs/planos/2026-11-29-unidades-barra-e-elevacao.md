# Torres e Unidades — ordem das abas, elevação em Unidades e Áreas comuns, barra única em Unidades

## Pedido original

> 1. mover aba area comuns para logo depois da aba unidades
> 2. incluir coluna Elevação na tabela da aba area comuns.
> 3. Na aba torres, onde é feito o cadastro de pavimentos e também a elevação dos pavimentos. Essa informação de elevação deve ir automaticamente nas abas unidades e areas comuns. Ao seja ao selecionar o pavimento de uma unidades ou de uma area comum a elevação ja é automaticamente puxada.
> porem permita inserção manual de elevação.
> 4. Na aba unidades, retirar a coluna comum m2.
> 5. Na aba unidades temos botões espalhados em tres linhas. Vamos colocar todos em uma aba de botões padrao do app (Exportar planilha;, importar planilha; Gerar a partir dos pavimentos; Gerar em série; nova unidade; filtro grupo; classificacao; expandir/recolher; ajuste de largura de colunas e configurar colunas). Adicione também uma barra de pesquisa.

> Sessão: VS Code · 29/11/2026 (logo depois do #827 — planilha de Unidades e Áreas comuns)

Respostas do usuário às duas perguntas:

- A linha "Na Planta Inteligente, arrumar as unidades" → **"Levar para dentro da barra"**.
- Sem a coluna Comum m² → *"Area comum ganhou aba propria chamada áreas comuns. a totalização deve considerar os dados desta aba refererente a areas comuns"*.

## Decisões

| Decisão | Por quê |
|---|---|
| Coluna nova `elevacao_m` em `empreendimento_units` e `empreendimento_common_areas`: **só a digitada**; null = segue o pavimento | a do pavimento continua uma conta só (`estruturaDaTorre`); mudar o pavimento muda junto |
| O campo vem **preenchido** com a do pavimento; salvar igual à dele grava null | valor de campo nunca em placeholder cinza; salvar sem mexer não congela a elevação |
| Trocar o pavimento puxa a elevação do novo | "ao selecionar o pavimento … a elevação já é automaticamente puxada" |
| Área comum: elevação do 1º andar do pavimento-modelo; a coluna mostra a faixa (+3,00 → +27,00 m) | a área é a de um andar e se repete |
| Totais (Total geral da aba Unidades, card da torre) = áreas comuns da aba, sem as vendáveis | resposta do usuário; o KPI "Área comum nas unidades" da aba Áreas comuns segue conferindo o rateio |
| Barra única = toolbar acoplada §5.2 (a anatomia da StandardTable), tabela à mão continua | a tabela de Unidades tem edição em linha, setas de ordem, lote — migrar para StandardTable seria reescrever |
| Ordem na Planta = `FilterPopover` (padrão "Pela posição" neutro); a explicação no `title` | resposta do usuário; §5.4 |
| Busca ativa desliga as setas e o "Ordenar por número" | a ordem de um subconjunto filtrado gravaria errado |
| Só leitura: a UnitEditor desliga o que edita e deixa buscar, agrupar, colunas e Exportar | antes o `<fieldset>` do pai desligava tudo, e Exportar estava fora dele |
| "Área comum" sai também do Agrupar das unidades | o Agrupar segue as colunas da tabela |
| Planilha (2º pedido, mesma frente): coluna "Elevação (m)" editável nas duas planilhas; sai a que vale; igual à do pavimento = null; em branco não mexe | o PR ainda não tinha entrado e os arquivos são os mesmos; reimportar a exportação = sem mudança |
| Massa da Planta: **não** implementada — decisão pendente do usuário | a massa desenha pisos inteiros (a unidade é uma fatia do piso, sem altura própria) e a área comum entra só como ambiente declarado no nível; elevação por unidade exigiria uma capacidade nova (piso desnivelado) |

## Plano

1. Migration `aplicar_20271129100000_elevacao_unidades_areas_comuns.sql` (só ADD COLUMN; aplicar **antes do merge** — `UNIT_COLS`/`COMMON_AREA_COLS` listam a coluna).
2. `utils/empreendimentoElevacao.ts`: `pisosDaTorre`, `elevacaoDoAndar`, `elevacaoEfetiva`, `textoDaElevacao`, `elevacaoParaGravar` (+ `lerElevacao`/`fmtElevacao`, reexportados de `FloorEditor`).
3. `UnitFormFields`: campo "Elevação (m)" com `elevacaoDoAndar`; `unitFormToPayload(v, elevacaoDoAndar)`.
4. `UnitEditor`: barra única com busca; sem Comum m²; Elevação ordenável e editável na linha; `acoesDaBarra` e `somenteLeitura`.
5. `AreasComunsSecao`: coluna e campo Elevação; `onAreasChange`.
6. `TowerEditor`: ordem das abas; planilha na barra; carrega as áreas comuns; totais pela aba Áreas comuns.

## Estado

- Migration aplicada pelo usuário em 29/11 e conferida (as duas colunas, numeric(10,3)).
- Conferido no Garden Cambuhy (só leitura, 0 escrita): ordem das abas; barra única; sem Comum m²; Total geral com a área comum da aba (Corredor 30 m²); busca "004" = 1 linha; Nova unidade puxa a elevação do pavimento ("A do pavimento"); Áreas comuns com coluna Elevação e campo puxado; exportar → reimportar = 43 sem mudança.
