# Portal do Investidor: calendário de aportes (item 32 do plano da captação)

## Pedido original

Sessão de 29/11/2026, à noite, continuação do plano `docs/planos/2026-11-28-portal-investidor-captacao.md`.

Na pergunta das seções novas de captação (item 27), o usuário escolheu, nesta ordem:

> "Termos da oferta, Calendário de aportes, Premissas e cronograma, Produto e quem constrói"

Perguntado o que faltava da minha parte, propus "o teste do 26 e a investigação do 1.6 agora; depois o plano do 32",
e o usuário respondeu:

> "sim"

Perguntado como o investidor do Garden aporta ("A versão do estudo não diz isso. Ela tem só a curva de caixa (36
meses, com o pico de necessidade de R$ 6.059.583 no mês 28) e nenhuma fonte de investidor cadastrada"), o usuário
respondeu:

> "Seguir a curva (Recomendado)"

A opção dizia: "Em cada mês, o investidor aporta a parte dele do capital novo que a obra exige, na proporção aporte
÷ R$ 6.059.583. O calendário sai sozinho da versão publicada (do mês 1 ao 28 no Garden)." Isso responde também a
pergunta 5.2 do plano da captação (chamadas de capital: de uma vez ou em parcelas).

## O que existe hoje (conferido em 29/11)

- A versão publicada congela o cálculo do investidor (`snapshot.calculo.investidor`), com a curva de caixa mês a
  mês em `graficos.curvaS` (`{ name, net, acc }`; `name` é "Mês N" sem data-base, ou "jan/27" com ela) e a exposição
  máxima em `indicadores.exposicaoMaxima`.
- Garden (versão de 16/11): 36 meses; exposição máxima R$ 6.059.583,32 no mês 28; mês 1 sozinho pede
  R$ 3.302.733,97 (54% do pico — o terreno). Sem `base_date` (os meses saem numerados), sem fontes de investidor e
  sem sócios na versão.
- O simulador (`components/investor/InvestmentSimulator.tsx`) já calcula a participação como aporte ÷ exposição
  máxima, com os números da vitrine (`fn_oportunidade_na_vitrine`). A vitrine NÃO leva a curva: ela só chega no
  detalhe, pela versão (`fn_investor_portal_get_versao`).
- O investidor já vê a curva (gráfico "Curva S" na aba Viabilidade): mandar a curva na vitrine não expõe dado novo.

## Regra do calendário

Capital novo do mês m = quanto a necessidade acumulada (o pior acumulado negativo até m) cresce em m:

```
necessidade(m) = max(0, max_{k ≤ m} −acc(k))
capitalNovo(m) = necessidade(m) − necessidade(m−1)
parcela(m)     = capitalNovo(m) × aporte ÷ exposicaoMaxima
```

A soma das parcelas é o aporte (a necessidade final é a exposição máxima). Meses em que a curva sobe (o projeto
devolve caixa) não têm parcela. Centavos: arredonda cada parcela e o resíduo vai para a última.

## Itens

### 1. Função pura `calendarioDeAportes` — 🔧

**O que muda:** `utils/calendarioDeAportes.ts`: recebe a curva (`{ name, acc }[]`), a exposição máxima e o aporte;
devolve `{ mes, rotulo, valor }[]` só dos meses com parcela, e o total.

**Como sei que terminou:** teste: Garden (curva real da versão) com aporte de R$ 500.000 → soma exata R$ 500.000,00;
1ª parcela ≈ 54,5% (mês 1); nenhuma parcela depois do mês 28; mês em que o acumulado sobe não tem parcela; curva sem
exposição → lista vazia.

### 2. A vitrine leva a curva — 🔧 + migration (com autorização)

**O que muda:** `fn_oportunidade_na_vitrine` devolve `curva_de_exposicao` (só `name` e `acc` de cada mês da versão) e
o tipo `InvestorOpportunity` ganha o campo. No app (gestor), `listOpportunities` lê o mesmo da versão.

**Como sei que terminou:** migration aplicada com o "sim" do usuário; no banco, a vitrine do Garden com 36 meses;
teste: o caminho do gestor e o do link entregam a mesma curva ao simulador.

### 3. Calendário no simulador — 🔧

**O que muda:** abaixo dos três números do simulador, "Calendário de aportes" (recolhido por padrão, "Ver o calendário
de aportes"): uma linha por mês com parcela (rótulo do mês e valor) e a linha do total. Muda junto com o valor
digitado. Frase: "Estimativa pela curva de caixa da versão publicada; as chamadas de capital de verdade seguem a SPE."
Vale no portal (link) e no "Ver" do gestor — o simulador é o mesmo.

**Como sei que terminou:** teste: aporte de R$ 500.000 no Garden → região "Calendário de aportes" com a 1ª linha
"Mês 1" e o total R$ 500.000; trocar para R$ 1.000.000 dobra a 1ª parcela; sem curva, o calendário não aparece. No
link do Tiago, conferido pelo usuário.

### 4. Registrar no plano da captação — 📄

**O que muda:** no plano `2026-11-28-portal-investidor-captacao.md`, a decisão 5.2 ("Seguir a curva") na tabela de
decisões e o item 32 apontando para este plano.

**Como sei que terminou:** os dois registros no arquivo.

## Fora do escopo

- Chamadas de capital reais (`capital_calls` da SPE): o calendário é estimativa; quando houver SPE ligada, comparar
  estimado × chamado é outro item.
- Data-base no estudo do Garden: sem ela os meses saem "Mês N" (dado do usuário, versão nova — item 1 do plano da
  captação).
- PDF do investidor: o calendário não entra no relatório nesta etapa.

## Status

29/11/2026: **4 de 4 itens feitos.**
- 1: `utils/calendarioDeAportes.ts` + `__tests__/calendarioDeAportes.test.ts` (curva real do Garden: R$ 500.000 →
  Mês 1 R$ 272.521,54; meses 2–5 sem parcela; último no mês 28; soma exata).
- 2: migration `aplicar_20271129992000_portal_investidor_curva_na_vitrine.sql` aplicada (vitrine do Garden com 36
  meses, ACL igual); gestor lê a curva no embed da versão (`__tests__/oportunidadeCurvaDoGestor.test.ts`, inclusive
  "salvar não manda a curva").
- 3: "Ver o calendário de aportes" no simulador (`__tests__/components/SimuladorCalendarioDeAportes.test.tsx`).
  Falta só o usuário ver no link do Tiago.
- 4: decisão 5.2 e item 32 registrados no plano da captação.
