# Imovib: ligar e desligar o Comitê por estudo

## Pedido original

Sessão de 30/11/2026, manhã (continuação do plano da captação `docs/planos/2026-11-28-portal-investidor-captacao.md`).
Depois de perguntar "Qual o sentido de ter comite?" e ver a aba Comitê do Garden com 6 gates pendentes, o usuário
pediu:

> "implemente um botão para habilitar e desabilitar comite. De acordo com o tamanho do impreendimento ou necessidade. Acionamos ou o comite"

## O que existe hoje (conferido em 30/11)

- A aba Comitê (`components/ImovibComiteTab.tsx`) é o único lugar que usa o comitê: gates 1–6, decisões em
  `imovib_committee_decisions`, dossiê em PDF e o aviso de pendências que travam (riscos altos em aberto e due
  diligence crítica). Nada fora dela lê o comitê (nem a Oportunidade nem o Portal do Investidor).
- Só owner/admin da organização decide gates (`useImovibEhAdminDaOrg`).
- A versão congelada copia o estudo inteiro (`imovibService.montarCopiaDoEstudo`); restaurar/editar uma versão
  regrava no estudo toda coluna presente na cópia.

## Decisões minhas (o usuário pode corrigir)

- Liga/desliga **por estudo**, na própria aba Comitê (uma operação, um lugar). Padrão: ligado (o estudo que já
  existe continua igual).
- Desligado: a aba mostra só o aviso "Comitê desligado neste estudo" e o botão "Ligar comitê"; não lê decisões,
  riscos nem due diligence. Desligar pede confirmação e **não apaga** decisões — voltam ao religar.
- Quem liga/desliga: o mesmo de quem decide gates (owner/admin da organização, com edição do estudo).
- A coluna fica **fora da versão congelada**: restaurar uma versão antiga não religa o comitê, e o investidor não a
  recebe.

## Itens

### 1. Coluna `imovib_studies.comite_ativo` — migration (com autorização)

**O que muda:** `comite_ativo boolean NOT NULL DEFAULT true` (`aplicar_20271130900000_imovib_comite_ativo.sql`).
O código funciona sem ela (ausente = ligado); só o botão falha até a migration.

**Como sei que terminou:** migration aplicada com o "sim" do usuário; coluna conferida no banco.

### 2. Botão na aba Comitê — 🔧

**O que muda:** "Desligar comitê" ao lado de "Baixar dossiê"; desligado, a aba mostra o aviso e "Ligar comitê".
Sem permissão, o botão fica desligado e diz por quê.

**Como sei que terminou:** `__tests__/components/ImovibComiteTab.test.tsx` (desligar confirma, grava false e tira os
gates; estudo desligado não lê nada e ligar grava true; sem admin, o botão diz o motivo).

### 3. Fora da versão congelada — 🔧

**O que muda:** `montarCopiaDoEstudo` tira `comite_ativo` da cópia.

**Como sei que terminou:** `__tests__/imovibVersaoDoRelatorio.test.ts` (congelar com o comitê desligado → a cópia
não tem a chave).

## Fora do escopo

- Ligar o comitê automaticamente pelo porte (VGV, unidades): o usuário disse "acionamos" — a decisão é de quem usa.
- Esconder a aba Comitê: ela é o único lugar do botão.

## Status

30/11/2026: **3 de 3 itens feitos.** Migration do item 1 aplicada com o "pode aplicar" do usuário; no banco,
`comite_ativo boolean NOT NULL DEFAULT true`, 1 estudo, 1 ligado.
