# Portal do Investidor: premissas, orçamento por etapa e fluxo de caixa (item 33 do plano da captação)

## Pedido original

Sessão de 29/11/2026, à noite, continuação do plano `docs/planos/2026-11-28-portal-investidor-captacao.md`.

Na pergunta das seções novas de captação (item 27), o usuário escolheu, nesta ordem:

> "Termos da oferta, Calendário de aportes, Premissas e cronograma, Produto e quem constrói"

Depois do item 32 no ar, o usuário pediu:

> "siga em frente com o que depende so de voce."

O item 33 do plano da captação diz: "premissas explícitas do estudo, orçamento por etapa e cronograma
físico-financeiro, lidos da versão publicada (nada digitado de novo)".

## O que existe hoje (conferido em 29/11)

- A versão publicada congela a edição do investidor (`snapshot.calculo.investidor`), que o link já recebe
  (`fn_investor_portal_get_versao` devolve `calculo`). Nela, prontas e iguais às do PDF:
  - seção **Premissas** — tabela Grupo × Premissa × Valor (Garden: 55 linhas) e a frase "'Padrão' é o valor do
    sistema para campo vazio.";
  - seção **Cronograma** — marcos (Garden: 9);
  - seção **Fluxo de caixa anual** — Ano × Receitas × Custos × Caixa do ano × Acumulado (Garden: 3 anos);
  - `graficos.curvaS`, `graficos.marcos`, `graficos.vendas`, `graficos.fluxoAnual`.
- A aba Viabilidade do link (`ImovibPainelDoInvestidor.tsx`) já mostra a curva de caixa ("Caixa e exposição") e o
  cronograma ("Cronograma e vendas": marcos e vendas por mês). NÃO mostra a tabela de premissas nem o fluxo anual —
  esses só estão no PDF.
- **Orçamento por etapa não está congelado.** A aba CAPEX do estudo calcula o valor de cada rubrica pelo motor
  (`capexValorPorRubrica`, com inflação mês a mês) e soma por categoria ("1. Terreno" … "9. Contingência"). A regra
  da Fase 6 (plano 2026-11-15) é que o investidor só lê números congelados ("o PDF da versão sai igual para sempre")
  — rodar o motor no portal daria números que podem mudar com uma correção futura do motor.

## Decisões minhas (o usuário pode corrigir)

- Orçamento por etapa entra no congelamento a partir de agora (`graficos.orcamento`, opcional). A versão atual do
  Garden (16/11) não tem; aparece na versão nova do Garden, que o item 1 do plano da captação já exige. Versão sem
  o campo: a parte do orçamento não aparece (item 19: seção vazia não aparece para o investidor).
- Etapas: "Terreno" (custo do terreno + rubricas de "1. Terreno"), "Obra (custo direto)" (custo de construção do
  estudo) e cada categoria do CAPEX de "2." em diante, com o nome sem o número; só etapas com valor; linha de total.
- As três tabelas num cartão só, "Premissas, orçamento e fluxo", no fim do painel (a regra "nada abaixo de tabela"
  do guia §6.14: nada vem depois delas). Premissas (55 linhas) recolhida, "Ver as premissas do estudo".

## Itens

### 1. Função pura `orcamentoPorEtapa` — 🔧

**O que muda:** `utils/orcamentoPorEtapa.ts`: recebe as rubricas (categoria e id), o valor de cada uma no cálculo, o
custo do terreno e o de construção; devolve `{ etapa, valor }[]` na ordem das categorias, e o total.

**Como sei que terminou:** teste: terreno + rubricas de "1." viram "Terreno"; construção vira "Obra (custo direto)";
"10. Pós-obra" depois de "9. Contingência"; categoria sem valor não aparece; total = soma.

### 2. Congelar o orçamento na versão — 🔧

**O que muda:** `graficosDoEstudo` (utils/imovibCalculoDaVersao.ts) grava `orcamento` com a função do item 1 e os
números do motor no congelamento. `DadosDosGraficos.orcamento` opcional (versões antigas não têm).

**Como sei que terminou:** teste: congelar um estudo de fixture grava `graficos.orcamento` com a soma igual ao total
do CAPEX do motor (terreno + construção + rubricas).

### 3. Cartão "Premissas, orçamento e fluxo" na aba Viabilidade — 🔧

**O que muda:** no fim de `ImovibPainelDoInvestidor`, com versão publicada: orçamento por etapa (se a versão tiver),
fluxo de caixa anual (`graficos.fluxoAnual`) e a tabela de premissas da seção congelada (recolhida). Vale no link
(`accent="portal"`, kit §24) e na prévia do gestor.

**Como sei que terminou:** teste: versão com as três → três tabelas com os valores congelados; versão sem
`orcamento` (o Garden de hoje) → só fluxo e premissas; sem versão publicada → o cartão não aparece. No link do Tiago,
conferido pelo usuário (fluxo e premissas; o orçamento só com a versão nova).

### 4. Registrar no plano da captação — 📄

**O que muda:** item 33 do plano da captação aponta para este plano, com o status.

**Como sei que terminou:** registro no arquivo.

## Fora do escopo

- Recalcular as versões já publicadas para ganhar o orçamento: versão publicada não muda (decisão de 15/11).
- Cronograma físico-financeiro mês a mês além do que já existe (curva de caixa + marcos + fluxo anual).
- PDF: o orçamento por etapa não entra no relatório nesta etapa.

## Status

29/11/2026: **4 de 4 itens feitos** (o 3 falta ser visto pelo usuário no link).
- 1: `utils/orcamentoPorEtapa.ts` + `__tests__/orcamentoPorEtapa.test.ts`.
- 2: `graficosDoEstudo` grava `orcamento` (teste em `__tests__/imovibCalculoDaVersao.test.ts`: soma = terreno +
  obra + rubricas do motor). Vale para versões publicadas a partir de agora.
- 3: cartão "Premissas, orçamento e fluxo" no fim da aba Viabilidade
  (`__tests__/components/PainelPremissasOrcamentoFluxo.test.tsx`). No Garden de hoje (versão de 16/11): fluxo e
  premissas; o orçamento entra com a versão nova (item 1 do plano da captação).
- 4: item 33 do plano da captação atualizado.
