# Imovib: tipo de distribuição do resultado

## Pedido original

Sessão de 30/11/2026, manhã (plano da captação `docs/planos/2026-11-28-portal-investidor-captacao.md`, item 5.3).
O usuário perguntou:

> "onde eu escolho o tipo de distribuição?"

Respondido que não havia campo (o app só calcula a distribuição simples) e proposto o campo "Tipo de distribuição",
o usuário respondeu:

> "1. Quer esse campo? sim
> 2. Se sim, o Garden vai usar qual dos dois tipos e, no preferencial, qual retorno mínimo? simples"

Perguntado se o cálculo do retorno preferencial entrava agora, o usuário escolheu:

> "Só simples agora (Recomendado)"

A opção dizia: "Campo com 'Simples' ativa e mostrada ao investidor no portal. 'Retorno preferencial' aparece na lista,
desligada e com o motivo; o cálculo dela é feito quando um estudo for usar."

## O que existe hoje (conferido em 30/11)

- A regra simples está fixa no código: `partilhaDasDistribuicoes` (utils/imovibFontes.ts) devolve primeiro o capital
  e reparte o lucro pela participação das fontes; `utils/imovibSocios.ts` faz o mesmo entre os sócios; o simulador do
  portal (`InvestmentSimulator`) reparte o resultado na proporção do aporte.
- O Garden não tem fonte de recursos nem sócio cadastrado: o campo não muda número nenhum dele.

## Itens

### 1. Coluna `imovib_studies.distribution_type` — migration (com autorização)

**O que muda:** `distribution_type text NOT NULL DEFAULT 'simples'`, CHECK só `'simples'`
(`aplicar_20271130910000_imovib_tipo_de_distribuicao.sql`). O código funciona sem ela (ausente = simples); só gravar
pela tela falha até a migration.

**Como sei que terminou:** migration aplicada com o "sim" do usuário; coluna conferida no banco.

### 2. Campo na aba Capital — 🔧

**O que muda:** "Tipo de distribuição" no card Aportes e distribuições, com a regra escrita embaixo do rótulo;
"Retorno preferencial (ainda não calculado)" desligado na lista. `ImovibSelectRow` saiu de ImovibCapitalForm para
arquivo próprio (com `indisponiveis`).

**Como sei que terminou:** `__tests__/components/ImovibTipoDeDistribuicao.test.tsx` (Simples escolhida, regra na
tela, preferencial desligado com o motivo).

### 3. O simulador do portal diz a regra — 🔧

**O que muda:** linha "Distribuição simples: o capital aportado volta primeiro; o lucro é dividido na proporção da
participação." no rodapé do simulador. Fixa em simples: é a única calculada, e o simulador reparte na proporção do
aporte. Quando o preferencial existir, o tipo vem da versão publicada (vitrine).

**Como sei que terminou:** mesmo teste (simulador mostra a frase).

## Fora do escopo

- Cálculo do retorno preferencial (decisão do usuário: "Só simples agora").
- Termos da oferta (item 31 do plano da captação) — usarão `textoDaDistribuicao`.

## Status

30/11/2026: **3 de 3 itens feitos.** Migration do item 1 aplicada com o "pode aplicar" do usuário; no banco,
`distribution_type text NOT NULL DEFAULT 'simples'`, CHECK só 'simples', 1 estudo, 1 simples.
