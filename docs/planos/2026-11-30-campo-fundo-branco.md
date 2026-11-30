# Campo de formulário com fundo branco e borda gray-300 (app inteiro)

## Pedido original

> Sessão: 462630c1-3630-4e26-bfb6-5b228e8d975f · 30/11/2026

1ª mensagem (com print de RH › Editar Colaborador › aba Organizacional):

> veja print. identifique a cor interna do campo

2ª mensagem (com prints de Editar Colaborador › Documentos e de Incorporação › Empreendimento › Visão Geral):

> 1. em recursos humanos > colaboradores > Editar Colaborador: temos essa cor dentro do campos editaveis (ver print)
> 2. em incorporação > emprendimento: a cor é a mesma do fundo.
>
> Do ponto de vista de UI e UX. qual é a melhor opcao para padronizarmos no app?

3ª mensagem, depois da recomendação (branco + `border-gray-300`, hover `gray-400`, cinza só
no desabilitado/só-leitura, paleta `gray`):

> de acordo

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 30/11 | Cinza (Colaborador) ou branco (Empreendimento) como padrão do campo editável? | Branco, com borda `gray-300` (mais forte que a `gray-200` do Empreendimento) |
| 30/11 | Estados | hover `gray-400`; foco azul (o de hoje); desabilitado/só-leitura `bg-gray-50` com valor escuro |

## O que foi medido (pixels dos prints)

- Colaborador: campo `#F8FAFC` (slate-50), borda `#E2E8F0` (slate-200); no mesmo
  formulário, Centro de Custo `#FFFFFF` e Plano de Contas `#F9FAFB` (gray-50) — três tons.
- Empreendimento: campo `#FFFFFF`, borda `#E5E7EB` (gray-200), sobre card `#FFFFFF`.
- Contraste contra o branco: gray-200 1,24:1 · slate-50 1,05:1 · gray-300 1,47:1 · gray-400 2,54:1.

## Plano

1. **Guia** — `docs/ui_ux_guia_unificado.md` §37 nova + linha nos dois checklists + exemplos do
   §5.1/§5.3 e o `disabled:` do §32 atualizados.
   *Pronto quando:* §37 existe com tabela de estados, motivo e trava.
2. **Codemod** (scratch `codemod_fundo.py`) em `components/**/*.tsx` — `<input>`/`<select>`/
   `<textarea>`/`<MoneyCentsInput>` e `triggerClassName`, constantes locais resolvidas, fora
   `<td>`/checkbox/escuro/transparente/sem moldura/`cursor-not-allowed`.
   *Pronto quando:* varredura pós-codemod só mostra os casos de fora de propósito.
3. **Gatilhos dos seletores** — `HierarchicalSelect` (base de CostCenter/PlanoContas),
   `SupplierSelect`, `ClientSelect`, `UnitSelect`, `ui/CreatableCombobox`: padrão branco +
   gray-300 e `disabled:bg-gray-50` no lugar de `disabled:opacity-*`.
   *Pronto quando:* os dois tamanhos (`sm`/`md`) iguais e sem `opacity` no desabilitado.
4. **Sobras à mão** — `ObraTypesManager`, `PayrollEventModal`, `ScheduleGantt`, `ServicesVisit`.
5. **Trava** — `__tests__/campoFundoBrancoGuard.test.ts` (catraca).
   *Pronto quando:* passa com BASELINE exato.
6. **Verificação** — typecheck, `check-ui-standard.sh` nos arquivos tocados (antes × depois),
   telas dos prints no navegador.

## Estado

- [x] 1. Guia §37
- [x] 2. Codemod — 3.904 campos em 662 arquivos
- [x] 3. Gatilhos dos seletores (5 componentes)
- [x] 4. Sobras à mão (4 arquivos)
- [x] 5. Trava — 5 testes passando, BASELINE = 1 (pílula de status em `ServicesOpportunityDetail`)
- [ ] 6. Verificação — typecheck ✅ (0 erros); `check-ui-standard.sh` ✅ (93 achados antes = 93 depois,
  todos dívida antiga); telas no navegador: pendente

## Fora de propósito (ficou como está)

- Campo dentro de `<td>` (100) — §7.1 tem régua própria (preenchido × vazio).
- Edição em linha `bg-transparent` (83) e campo sem borda e sem fundo (273) — moldura é de outro elemento.
- Painel escuro (27) — Planta/telas `bg-gray-900`.
- Estilo "não editável" declarado (`cursor-not-allowed`): células de parcela paga do `DealModal`,
  campo travado do `ResetPassword`.
- Moldura `<div focus-within:>` em volta de input sem borda (orçamento, busca do topo do `Layout`):
  não é lida pelo codemod nem pela trava.

## Verificação

```bash
npx vitest run __tests__/campoFundoBrancoGuard.test.ts
npm run typecheck
```

E abrir RH › Colaboradores › Editar Colaborador (abas Organizacional e Documentos) e
Incorporação › Empreendimento › Visão Geral: campos brancos com borda visível, Centro de Custo
e Plano de Contas iguais aos demais.
