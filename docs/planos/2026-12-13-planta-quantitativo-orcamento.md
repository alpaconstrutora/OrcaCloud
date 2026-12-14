# Planta Inteligente › Analisar › Quantitativo → Engenharia › Orçamentos

## Pedido original

> faça um plano para conectar incorporação > planta inteligente > analisar > quantitativo com engenharia > orçamentos

Sessão 76fae81c · 13/12/2026, tarde.

Pedido posterior, mesma sessão, ao revisar o plano: *"inclua essa recomendacoes no plano pois outra sessao esta
trabalhando em arquivos que voce pode trabalhar também"*. Recomendações coladas: ver a seção "Convivência com outra
sessão".

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 13/12 | Por onde se começa o caminho até o orçamento? | **Os dois lados.** Botão "Enviar ao orçamento" na tela Quantitativos (Analisar); na Engenharia › Orçamentos, marca "Planta" na linha, aviso de versão nova e Atualizar. |
| 13/12 | Para qual orçamento as linhas vão? | **Pelo Empreendimento.** Planta → Empreendimento → obra → orçamento filho da obra; vários = escolher; nenhum = "Criar orçamento". |
| 13/12 | Como cobrir medidas sem preço (de-para)? | **Sugerir e confirmar.** O app sugere item e etapa; o engenheiro confirma em lote; nada vira linha sem confirmação. |
| 13/12 | Qual caso real fecha a entrega? | **Garden Cambuhy**, pelo caminho do usuário. |

## Contexto (levantamento de 13/12 em `origin/main` e no banco)

A ponte existe desde o RF-122 (`docs/planos/2026-08-09-quantitativos.md`, Parte 2) e quase ninguém a usa: no banco,
**1 mapeamento** de-para em toda a base e **1 projeto** com linhas `bp:`.

1. **Porta escondida.** O envio mora em Analisar › Quantidades › Orçamento, um painel do dock
   (`components/blueprint/PainelOrcamento.tsx`). A tela Quantitativos (`TelaQuantitativos.tsx`) não tem botão para o
   orçamento. `BudgetEditor`/`BudgetRow`/`BudgetRibbon` não sabem que a linha veio da Planta.
2. **Destino errado.**
   - `listObrasDaOrganizacao` (`services/blueprintService.ts`) lista TODOS os `projects` da org (obra, orçamento, diário,
     "Gestão Comercial"), contra as REGRAS #2 e #3.
   - As plantas vinculadas apontam para a OBRA, não para o ORCAMENTO que Engenharia › Orçamentos abre.
   - No Garden: "Planta 06/12/2026" está ligada ao Empreendimento e a nenhum projeto; existem a obra "Garden Cambuhy" e o
     orçamento filho "Garden" (2 itens).
3. **Perda de dado.** Medições (`hooks/useBlueprintMedicoes.ts`) e orçamento derivado usam o mesmo prefixo
   `bp:{studyId}:`; `aplicarNoOrcamento` (`utils/blueprintBudget.ts`) apaga o prefixo inteiro e a prévia não inclui as
   Medições. Aplicar um apaga as linhas do outro.
4. **Preço diverge do orçamento.** `resolverItens` chama `sinapiService.getItemsByCodes(codes)` sem UF, desoneração e
   competência; o orçamento usa `settings.location`, `socialChargesMode` e `referenceMonth`.
5. **De-para 100% manual**, e toda linha cai em etapa "Geral/Geral" (a UI grava `phase: ''`).
6. **Versão e concorrência.** `aplicarNoProjeto` não atualiza `settings.versions[activeVersionId].budget`; gravar com o
   orçamento aberto em outra aba pode ser sobrescrito pelo auto-save.

**"Uma operação, um lugar" (guia §18.1):** os dois lados abrem o MESMO drawer "Planta → Orçamento". Só muda como grava:
aberto na Planta, no banco; aberto no BudgetEditor, no estado do editor (sem corrida com o auto-save).

## Convivência com outra sessão na Planta Inteligente

Recomendações do usuário (13/12), aplicadas a esta frente:

- Cada sessão na própria pasta (`nova-frente.sh`): esta é `C:/D/frentes/planta-orcamento`, branch `feat/planta-orcamento`.
- **`BlueprintEditor.tsx` é o ponto de choque** (o #1068 acabou de mexer). Tocar o mínimo: só o item "Orçamento" do menu
  Quantidades e a retirada do painel do dock. Lógica nova em arquivos novos e em `TelaQuantitativos.tsx`. Antes de cada
  PR que o toque: `git fetch` + rebase em `origin/main`; quem entra por último refaz testes e espera o CI.
- **Kernel (0.124.0 desde o #1061):** este plano não muda o formato do desenho, não sobe a versão. Se passar a exigir,
  parar e avisar o usuário ANTES.
- **Migrations:** nenhuma prevista. Se surgir: conferir o prefixo contra todos os nomes do `origin/main` na hora de criar;
  não redefinir função do banco que a outra sessão possa redefinir; avisar antes de aplicar.
- **Conferência na tela:** vite próprio em porta própria. **Não editar `conferencias.json`** (mantido pela outra sessão);
  o roteiro desta frente roda avulso.
- **`git stash` proibido** (um só para todas as pastas); usar commit WIP na branch.
- Antes de cada fase, perguntar ao usuário o que a outra sessão está pegando.

## Plano (um PR por fase; merge só com todos os jobs verdes)

### F0 — Proteger dados antes de abrir a porta

| # | O que muda | Como sei que terminou |
|---|---|---|
| F0.1 | `aplicarNoOrcamento(atual, novas, studyId, escopo)`: `MEDIDO` substitui só `bp:{studyId}:med:`; `DERIVADO` substitui as demais `bp:{studyId}:`. Id não muda (4D, compras, contratos seguem casando). `aplicarNoProjeto` repassa o escopo; `useBlueprintMedicoes` passa `MEDIDO`. Comentário de `lancamentosDeMedicao` corrigido. | Teste: medido e derivado convivem; reenviar cada um substitui só o seu; linha manual intocada. |
| F0.2 | `listObrasDaOrganizacao` → `listOrcamentosDaOrganizacao`: só ORCAMENTO, sem projeto de sistema. | Teste do filtro + `check-project-classification.sh` e `check-system-projects.sh` limpos. |
| F0.3 | `resolverItens(codes, orgId, ref?)` repassa `{ state, chargeType, referenceDate }` a `getItemsByCodes`; `preverLancamentos` lê `ref` do orçamento de destino. | Teste: os três parâmetros chegam ao `getItemsByCodes`. |
| F0.4 | `aplicarNoProjeto` espelha o `budget` na versão ativa (mesma regra do `usePersistenceSync`) e grava só se `updated_at` não mudou desde a leitura; senão erro legível "o orçamento mudou — recarregue". | Teste: versão ativa atualizada; conflito recusado sem gravar. |

### F1 — Destino pelo Empreendimento

| # | O que muda | Como sei que terminou |
|---|---|---|
| F1.1 | `resolverOrcamentoDaPlanta(studyId)`: empreendimento (`blueprint_study_id`) → obra (`project_id`) → orçamentos filhos (`linkedProjectId`). Devolve `{ empreendimento, obra, orcamentos, escolhido }`. Planta legada apontando para OBRA resolve o filho, sem regravar em silêncio. | Teste: 0/1/N orçamentos, legado OBRA, empreendimento sem obra, planta sem empreendimento. |
| F1.2 | "Criar orçamento da obra" extraído de `useProjectOperations` (org da obra, `linkedProjectId`, EAP do template) para função de serviço usada pelo hook e pela Planta. | Hook e Planta chamam a mesma função; teste da função. |
| F1.3 | Escolha gravada em `blueprint_studies.project_id` (agora o ORCAMENTO) via `setStudyProject`. | Garden: `project_id` aponta para o orçamento "Garden" (SELECT). |

### F2 — Drawer único "Planta → Orçamento"

| # | O que muda | Como sei que terminou |
|---|---|---|
| F2.1 | `PlantaParaOrcamentoSheet.tsx` (refatora `PainelOrcamento.tsx`): destino, cobertura, sugestões, prévia, aplicar; prop `aplicar` decide onde grava. | Abre pelas duas portas com o mesmo conteúdo. |
| F2.2 | Prévia de remoção com vínculo: linhas `bp:` que saem e têm contrato, compra ou atividade do cronograma exigem confirmação. | Teste da função que lista os vínculos. |
| F2.3 | Porta na Planta: "Enviar ao orçamento" no topo de `TelaQuantitativos`; rascunho ≠ publicado = desligado com motivo. O item "Orçamento" do menu Quantidades abre o mesmo drawer; o painel do dock sai. | Roteiro de tela. `check-ui-standard.sh` limpo. |

### F3 — Sugerir e confirmar o de-para

| # | O que muda | Como sei que terminou |
|---|---|---|
| F3.1 | `utils/blueprintSugestaoDeItem.ts` (pura): item só com unidade compatível; etapa pela família da medida → nó da EAP do orçamento (nunca "Geral"); medida coberta por código na peça não é sugerida. | Testes: incompatível nunca sugerido; etapa por família; sem dupla contagem. |
| F3.2 | UI no drawer: lista com caixa, item e etapa editáveis, "Confirmar selecionadas" → `blueprint_budget_mappings` com `phase`/`budget_group`. "Vincular item" manual também grava a etapa. | Roteiro de tela: confirmar sobe a cobertura. |

### F4 — Lado da Engenharia

| # | O que muda | Como sei que terminou |
|---|---|---|
| F4.1 | `BudgetRow`: chip "Planta" / "Planta · medido" na coluna Origem. | Teste de render + `check-ui-standard.sh`. |
| F4.2 | `BudgetRibbon` (aba Orçamento): botão "Planta" abre o drawer gravando no estado do editor; desligado com motivo sem planta ligada. | Roteiro de tela. |
| F4.3 | Chip "Planta: versão nova" no slot direito do ribbon quando o snapshot das linhas é anterior ao último publicado. | Teste da comparação + roteiro de tela. |

### F5 — Caso real Garden

Pelo caminho do usuário até "Enviar ao orçamento"; destino resolvido sozinho; primeiro numa cópia descartável do
orçamento "Garden", no real só com OK do usuário. Conferir cobertura, etapas, preço igual ao do BudgetEditor, reenviar
sem duplicar, Medições sobrevivendo, chip de versão nova, pavimento-tipo multiplicado (hoje só Térreo e Pavimento 1 do
Garden têm parede — registrar, não inventar andares).

## Estado

- [x] F0.1 — escopo `DERIVADO`/`MEDIDO` em `aplicarNoOrcamento`/`aplicarNoProjeto`; linha nova fora do escopo é recusada.
- [x] F0.2 — `listOrcamentosDaOrganizacao` (via `projectService.listProjects`, ORCAMENTO, sem projeto de sistema); textos do painel falam em orçamento.
- [x] F0.3 — `ReferenciaDePreco` + `referenciaDoOrcamento(projectId)`; prévia e Medições orçam pela UF/encargos/competência do destino.
- [x] F0.4 (parte 1) — `utils/orcamentoVersaoAtiva.ts` (`espelharNaVersaoAtiva`), usado pelo `usePersistenceSync` e pelo `aplicarNoProjeto`.
- F0.4 (parte 2) — trava por `updated_at` **não feita, por decisão (13/12)**: cobriria só os milissegundos entre ler e
  gravar. O risco real é o editor aberto em outra aba com estado velho, que grava DEPOIS ("quem grava por último
  vence", sem detecção de conflito no `usePersistenceSync` — comportamento geral do app, não desta frente). A saída é
  a F4.2: aberto no orçamento, o drawer grava no estado do editor. Risco conhecido registrado.
- [x] F1.1 — `services/blueprintDestinoDoOrcamento.ts`: `decidirDestino` (pura) + `carregarDestinoDaPlanta`; situações
  VINCULADO / CONFIRMAR / ESCOLHER / CRIAR_ORCAMENTO / SEM_OBRA / SEM_EMPREENDIMENTO; vínculo legado com a OBRA marcado.
- [x] F1.2 — `services/orcamentoDaObraService.ts`: `herdarDaObra` (o hook do modal passou a usá-la) e `criarOrcamentoDaObra`
  (pelo `saveProject`, com código sequencial). ⚠️ Achado: no MODAL a EAP do template do tipo de obra nunca entra, porque
  `INITIAL_PROJECT_SETTINGS` já traz a EAP padrão "01. Execução da Obra" (defeito anterior). Decisão do usuário (13/12):
  corrigir no modal, num PR pequeno à parte — **feito na frente `eap-template-modal`**: `herdarDaObra` trata a EAP padrão
  intacta como "ainda não montada", então o modal e a Planta recebem o template pela mesma regra; o contorno que
  `criarOrcamentoDaObra` tinha saiu. Na Planta o orçamento novo nasce com a EAP do template; sem template, a padrão.
- F0 no ar pelo #1073; F1 entrou no `main` pelo #1075 (722f567).
- [x] F1.3 (código) — o painel grava a escolha em `blueprint_studies.project_id`; as Medições leem o destino do banco e só
  enviam com orçamento confirmado. A conferência do Garden fica na F5.
- F2.1 — **o drawer já existia**: o item "Orçamento" do ribbon abre `PainelOrcamento` no Sheet genérico de relatórios
  (`relatorioNoDrawer === 'orcamento'`); não há painel de dock para tirar. Por isso não nasceu `PlantaParaOrcamentoSheet.tsx`
  nem a prop `aplicar`: elas só têm uso quando o drawer abrir também no orçamento, e entram com a **F4.2** (que fecha a
  F2.1). Cobertura e prévia continuam no mesmo drawer; sugestões entram na F3. Campos do painel passaram a `h-9`, título
  "Medidas mapeadas" sem caixa alta (saiu do baseline da trava).
- [x] F2.2 — `linhasQueSaem` (pura, `utils/blueprintBudget.ts`) + `linhasQueSaemComVinculo` (`blueprintBudgetService`):
  das linhas `bp:` do escopo que a nova versão não gera mais, lista as que estão em `contract_items.budget_item_id`,
  `procurement_plan_items.source_budget_item_id` (lotes de 100 ids) ou no cronograma (do orçamento e dos PLANEJAMENTO
  filhos: atividade, data ou distribuição > 0). O painel mostra o bloco âmbar e Aplicar pede confirmação; se a conferência
  falhar, avisa e também pede confirmação; enquanto confere, Aplicar fica desligado dizendo por quê. Testes:
  `blueprintBudgetVinculos.test.ts` (10) e `PainelOrcamento.test.tsx` (+5).
- [x] F2.3 — "Enviar ao orçamento" no cartão do quantitativo oficial da `TelaQuantitativos` (topo, nunca abaixo da tabela),
  abre o mesmo drawer do ribbon; desligado com motivo sem versão publicada ou com o desenho mudado depois dela. Testes
  `TelaQuantitativosEnviar.test.tsx` (5) e `check-ui-standard.sh` limpo. O roteiro de tela
  (`c:/tmp/pwtest/conferencia-planta-orcamento.cjs`, avulso, porta 3189, fora do `conferencias.json`) **achou um defeito**:
  com tela aberta a raiz do editor fica `hidden` e o drawer nascia dentro dela, invisível. Agora o botão fecha a tela (e
  volta à planta baixa) e abre o drawer sobre o editor; teste no `BlueprintEditor.test.tsx`. Roteiro: 9/9 portões, 0 erro
  no console, planta descartável arquivada (13/12, rodado com a conta do usuário, por OK dele — a sessão de conferência
  estava vencida).
  Atalho "reabrir" do orçamento Fechado: **não feito** — não existe link direto para um orçamento no app; o caminho vira
  a F4.2 (o drawer aberto no próprio orçamento).
- [x] F3.1 — `utils/blueprintSugestaoDeItem.ts` (pura): `ETAPA_DA_MEDIDA` dá família a TODA medida do catálogo (teste
  exige); `etapaNaEap` acha a fase da EAP pela palavra da família (sem acento/número) — no nome
  da fase ou, senão, no do grupo (primeira fase dele) —, senão fase NOVA com o nome da família — nunca "Geral"; `medidasCobertasPorCodigo` lê os ids da prévia (camada, esquadria, instalação tubo/peça) e
  tira essas medidas da sugestão, com o motivo; `sugerirItensDasMedidas`, entre os candidatos com unidade
  compatível (mesma trava da geração, com equivalência), prefere o serviço cujo nome COMEÇA pelo termo (palpite FORTE,
  já marcado); senão outro serviço ou insumo (palpite FRACO, desmarcado, "confira"). Serviço: `eapDoOrcamento`, `sugerirDePara` (busca com UF,
  encargos e competência do destino, termo do "Vincular item", lotes de 3; candidatos = os da unidade da medida em
  todo o resultado + os 20 primeiros) e `confirmarSugestoes`. Testes: `blueprintSugestaoDeItem.test.ts` (13),
  `blueprintSugerirDePara.test.ts` (5).
- [x] F3.2 — `SugestoesDoDePara.tsx` no bloco de cobertura (acima da tabela da prévia): "Sugerir itens (N)" (desligado
  com motivo sem destino), lista com caixa, "Trocar/Escolher item" (catálogo), etapa editável (fases da EAP + as novas),
  "Confirmar selecionadas (N)" (desligado com motivo) → grava o de-para com `phase`/`budget_group` e refaz a prévia.
  "Vincular item" à mão passou a gravar a etapa da EAP do destino. Testes no `PainelOrcamento.test.tsx` (+6).
  Roteiro de tela `c:/tmp/pwtest/conferencia-planta-orcamento-f3.cjs` (avulso, porta 3189, conta do usuário com OK dele):
  planta descartável de 4 paredes ligada a um orçamento real só para ler UF/EAP (sem Aplicar) — 7/7 portões, 0 erro no
  console; a cobertura subiu ao confirmar; os de-para criados foram apagados pelos ids e a lista voltou à de antes.
  O caso real corrigiu duas coisas antes do PR: etapa pelo nome do GRUPO ("06. ALVENARIA E VEDAÇÃO › 06.01. Paredes") e
  o palpite FORTE/FRACO (comprimento de parede pegava "TELA DE AÇO… PARA ALVENARIA", um insumo). ⚠️ Limite conhecido:
  o termo de busca é o do P2.56 — "REBOCO" e "PISO CERAMICO" não acham item em m² no SINAPI (que escreve "EMBOÇO/MASSA
  ÚNICA" e "REVESTIMENTO CERÂMICO"); a medida aparece "sem sugestão" com o motivo e o "Escolher item" resolve. Ajustar
  `TERMO_POR_MEDIDA` fica para a F5 (Garden), com o catálogo real na mão.
- [x] F4.1 — coluna Base do `BudgetRow`: segunda linha em texto colorido (§8) "Planta" (id `bp:`) ou "Planta · medido"
  (`bp:…:med:`), com o `title` explicando o que reenviar faz com ela. Regra em `utils/linhaDaPlanta.ts` (`origemDaPlanta`,
  sobre o `linhaDoEscopo` da F0 — uma regra só para "esta linha é da planta").
- [x] F4.2 — aba Orçamento do ribbon, grupo "Planta Inteligente": botão "Planta" abre o MESMO `PainelOrcamento` (§18.1) num
  Sheet, com a prop `noEditor`: Aplicar grava no ESTADO do editor (`aplicarNoOrcamento` DERIVADO + `garantirCaminhosNaWbs`)
  e o auto-save leva ao banco — fecha a F2.1 e o risco da F0.4 (parte 2) para quem envia com o orçamento aberto. Auditoria
  `ORCAMENTO_ATUALIZADO` com `no_editor: true`. Se a planta manda para OUTRO orçamento, Aplicar desliga dizendo qual.
  Orçamento Fechado: recusa com o motivo. Qual planta: `services/plantaDoOrcamento.ts` (inverso do destino) — a vinculada
  a este orçamento; senão a que já mandou linha (`bp:{estudo}`); senão a do Empreendimento da obra-pai (o drawer pede para
  vincular). Sem planta: desligado com o motivo e o caminho para vincular. Hook `usePlantaNoOrcamento`
  (`components/PlantaNoOrcamento.tsx`); o `BudgetEditor` ganhou 3 linhas.
- [x] F4.3 — aviso "Planta: versão nova" no slot direito do ribbon, com "Atualizar" (abre o drawer): o snapshot das linhas
  DERIVADAS (`calculationMemory.variables.snapshot`, o da maioria; medidas à mão não contam) ≠ o último publicado.
  Sem linha derivada ou sem versão publicada, não avisa. Some sozinho ao aplicar a versão nova.
  Testes: `linhaDaPlanta.test.ts` (5), `plantaDoOrcamento.test.ts` (5), `PlantaNoOrcamento.test.tsx` (9: hook, ribbon,
  linha), `PainelOrcamento.test.tsx` (+2: aplica no editor, destino é outro). Nenhum arquivo da frente da outra sessão
  (`blueprintBudget.ts`, `blueprintBudgetService.ts`, `TelaQuantitativos.tsx`) foi editado.
  Roteiro de tela `c:/tmp/pwtest/conferencia-planta-orcamento-f4.cjs` (avulso, porta 3189, conta do usuário com OK dele;
  orçamento e planta descartáveis): 10/10 portões, 0 erro no console — desligado com motivo → vincula → liga → Aplicar no
  editor → "Planta" na coluna Base e auto-save no banco (2 = 2) → publica a v2 → aviso + "Atualizar" abre o drawer;
  de-para criado apagado, orçamento excluído, planta arquivada. **Achou um defeito** antes do merge: no primeiro envio a
  linha nova passa a citar a planta, o hook a procurava de novo voltando a "procurando" e o drawer remontava zerado (sem a
  prévia nem o aviso). Agora só a troca de orçamento volta a "procurando"; teste de regressão no `PlantaNoOrcamento.test.tsx`.
  Para a F5: um de-para ANTIGO da organização (gravado antes da F3, etapa vazia) põe a linha em "Planta Inteligente › Geral";
  e o aviso no topo, somado aos KPIs, quebra a faixa em duas linhas a 1600 px (como os outros chips dali).
- [x] F5 — caso real Garden (13–14/12), pelo caminho do usuário, numa CÓPIA descartável do orçamento "Garden" (decisão do
  usuário: aplicar no real só depois de olhar a cópia; os de-para confirmados FICAM na org do Garden). Roteiro
  `c:/tmp/pwtest/conferencia-planta-orcamento-f5.cjs` (avulso, porta 3189, sem janela, conta do usuário com OK dele;
  reaproveita a cópia em vez de criar outra; aborta toda escrita no rascunho da planta real e devolve o vínculo ao de antes):
  15/15 portões — "Enviar ao orçamento" ligado; o destino resolve pelo Empreendimento (empreendimento › obra) e, com dois
  orçamentos na obra, pede a escolha; cobertura 0 → 6 de 15 medidas ao confirmar as sugestões FORTES; 6 linhas em 3
  etapas da EAP do orçamento (nunca "Geral"); as 2 linhas à mão preservadas; reaplicar não duplica (8 → 8); preço = catálogo
  na UF/encargos/competência do orçamento; "Planta" na coluna Base e botão ligado no orçamento; sem aviso de versão nova.
  Pavimento-tipo (`conferencia-planta-orcamento-f5-pavimentos`, só leitura, kernel no Node): a soma da aba "Por pavimento"
  = a linha do orçamento = o resumo, em piso, parede (duas faces) e rodapé. ⚠️ Só 3 dos 16 níveis do modelo têm desenho
  ("Térreo", "Torre A · Pavimento 1" e um segundo "Pavimento 1" noutra cota): o orçamento leva o que está desenhado,
  não o prédio — não se inventa andar. Medições × reenvio: a cópia não tem linha medida; coberto pelos testes da F0.1.
  O caso real achou e corrigiu, antes do PR:
  - **publicar recusava a planta** ("invalid input syntax for type bigint"): ambiente com área de meio mm² no
    `area_mm2` bigint de `fn_blueprint_publish_snapshot`. Migration `aplicar_20271213900000_…` (só `ROUND(...)::BIGINT`;
    corpo copiado do banco, SECURITY INVOKER e ACL iguais), **aplicada com OK do usuário em 13/12**;
  - **termos de busca sem acento** não achavam nada no SINAPI acentuado (busca `ilike`): `TERMO_POR_MEDIDA` conferido no
    catálogo 12/2025 ("RODAPÉ", "MASSA ÚNICA", "REVESTIMENTO CERÂMICO PARA PISO", "CONCRETAGEM DE PILARES"…) e o
    fallback mantém o acento do rótulo;
  - **primeiro uso trancado**: "Ver prévia" ficava desligado com zero de-para e zero composição, e é a prévia que mostra
    a cobertura e libera "Sugerir itens" — a org que começa do zero nunca chegava ao primeiro de-para. Agora só desliga
    calculando;
  - **sugestão FORTE com preço zero**: "GUARDA-CORPO DE VIDRO…" vinha marcado com R$ 0,00 na referência do orçamento e
    virava linha de R$ 0. FORTE agora exige preço > 0 (o com preço vence, mesmo vindo depois); o FRACO diz o motivo
    ("sem preço na referência", "é insumo", "o nome não começa…"); a tela avisa "a linha entraria com R$ 0" em qualquer
    item escolhido sem preço. O de-para do guarda-corpo confirmado ANTES desta correção ficou na org (decisão "ficam").
  "Publicar versão" sem aviso de sucesso: **corrigido depois da F5** (frente `pos-f5-sugestoes`, a pedido do usuário):
  aviso "Versão publicada." e, se o produto, os quadros da NBR 12721 ou o vínculo com a topografia não acompanharem a
  versão, o aviso diz o que faltou (antes só o console). No mesmo PR, `utils/diaryPlanningLink.ts` passou a ler a
  classificação pelos helpers (REGRA #3). Observação sem correção: as sugestões FRACAS do catálogo são ruins em várias medidas (perímetro/comprimento de parede → "POÇO DE
  VISITA", volume de alvenaria → "DEMOLIÇÃO") — vêm desmarcadas e dizendo "confira", e o "Escolher item" resolve.

## Verificação

- Vitest com dados sintéticos (repositório público) para cada função pura e service; suítes `blueprintBudget*`,
  `blueprintE0*` (E2E com `BLUEPRINT_E2E=1`), `orgContextGuard`; `tsc`.
- `check-ui-standard.sh` nos `.tsx` tocados; `check-project-classification.sh`, `check-system-projects.sh`,
  `check-org-selector-guard.sh`.
- Roteiro `c:/tmp/pwtest/conferencia-planta-orcamento.cjs` (padrão `_comum.cjs`), avulso, vite em porta própria, fora do
  `conferencias.json`.
- Banco só leitura: `db query` conferindo `blueprint_studies.project_id` do Garden e as linhas `bp:` na cópia.

## Fora desta entrega

- Comparar custo/m² do Imovib (CUB) com o orçamento vindo da Planta.
- Mais de uma planta por empreendimento (índice único impede).
- BDI por linha da Planta: herda o BDI global, como qualquer linha.
