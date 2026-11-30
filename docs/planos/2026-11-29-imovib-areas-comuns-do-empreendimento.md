# Imovib: áreas comuns do Empreendimento na área construída, com custo próprio

## Pedido original

Sessão de 29/11/2026, à noite (plano da captação `docs/planos/2026-11-28-portal-investidor-captacao.md`, item 1.3).
O usuário perguntou, sobre "A área comum de 50 m² (item 1.3)":

> "aonde voce esta venda essa informacao?"

Conferido: os 50 m² eram a área comum das UNIDADES na versão de 16/11; hoje as unidades têm 0 e o Empreendimento
tem 880 m² na aba Áreas comuns (Corredor 30, Estacionamento 1 350, Estacionamento 2 500) — e o estudo não lê essa
aba. Perguntado ("Faço o estudo passar a somar essas áreas na área construída?"), o usuário respondeu:

> "Somar, com custo próprio"

A opção dizia: "As áreas comuns entram com um custo por m² separado (ex.: garagem mais barata), digitado no estudo."

## O que existe hoje (conferido em 29/11)

- Com Empreendimento vinculado, a estrutura do estudo vem das unidades do Empreendimento
  (`derivarEstruturaDoEmpreendimento`, utils/imovibEstrutura.ts): tipologias = unidades agrupadas; área comum = a
  `common_area` de cada unidade. A tabela `empreendimento_common_areas` (aba Áreas comuns) não é lida.
- O motor (utils/imovibMotor.ts) soma área construída = privativa + comum dos blocos e custo de obra = área ×
  `construction_cost_sqm` de cada bloco.
- Só o Garden está vinculado a um estudo hoje; nele as unidades têm área comum 0 e a aba tem 880 m² (não vendáveis)
  — sem risco de contar duas vezes.
- `CAMPOS_DO_MOTOR` entra na consulta do estudo: coluna nova vai ao banco ANTES do código (senão 42703).

## Itens

### 1. Coluna do custo — migration (com autorização)

**O que muda:** `imovib_studies.common_area_cost_sqm NUMERIC` (nulo = sem custo próprio: a área entra só na área
construída e na eficiência). Entra em `CAMPOS_DO_MOTOR` e no tipo `ImovibStudy`.

**Como sei que terminou:** migration aplicada com o "sim" do usuário; coluna conferida no banco; guarda
`imovibCamposDoMotor.test.ts` verde.

### 2. O estudo lê a aba Áreas comuns — 🔧

**O que muda:** o vínculo carrega as áreas comuns NÃO vendáveis do Empreendimento; `estrutura.area_comum` = a soma.

**Como sei que terminou:** teste: Garden (30 + 350 + 500) → `estrutura.area_comum` = 880; área vendável fora.

### 3. Motor: área construída e custo — 🔧

**O que muda:** área comum do Empreendimento entra em área comum e área construída; custo de obra += área ×
`common_area_cost_sqm`. No CAPEX simplificado, a área única padrão continua sendo a das torres e o comum entra com o
custo próprio.

**Como sei que terminou:** teste: estudo com 4.072 m² privativos + 880 m² comuns a R$ 1.500/m² → construída 4.952 m²,
custo da obra + R$ 1.320.000; sem custo próprio, construída 4.952 m² e custo igual ao de antes.

### 4. Campo na aba Orçamento (CAPEX) — 🔧

**O que muda:** no bloco "Por torre: custo de obra e preço de venda", a linha "Áreas comuns do empreendimento: 880 m²
· Custo [ ] /m² = R$ …". Só aparece com área comum do Empreendimento.

**Como sei que terminou:** teste da tela: a linha mostra 880 m² e salvar grava `common_area_cost_sqm`.

## Fora do escopo

- Áreas comuns vendáveis (lojas, vagas vendáveis): seguem fora da área comum.
- Rateio do custo comum por torre.

## Status

29/11/2026: **3 de 4 itens com código e teste; o 1 (migration) escrito e NÃO aplicado** — falta o "sim" do usuário,
e ela vai ao banco ANTES do merge.
- 1: `aplicar_20271129994000_imovib_custo_area_comum.sql`; `common_area_cost_sqm` em `CAMPOS_DO_MOTOR`, no tipo e no
  memorial de premissas (a trava do memorial exige).
- 2: `carregarVinculos` lê `empreendimento_common_areas` (4ª consulta); `estrutura.area_comum`.
- 3: motor soma a área comum na construída e o custo próprio no custo de obra
  (`__tests__/imovibAreasComunsDoEmpreendimento.test.ts`).
- 4: linha "Áreas comuns do empreendimento" no CAPEX (`__tests__/components/ImovibCapexAreaComum.test.tsx`).
- Efeito no Garden ao aplicar: área construída 4.072 → 4.952 m²; custo de obra muda só depois de digitar o custo.
