# Portal do Cliente: versão celular

## Pedido original
> faça um plano para criacao de versão mobile do portal do cliente
>
> Sessão 708dea0d · 29/11/2026 · plano aprovado no plan mode

## Decisões tomadas com o usuário
| Data | Pergunta | Resposta |
|---|---|---|
| 29/11 | Casca própria + hook (padrão Corretor/Treinamentos) ou completar dentro do `ClientArea`? | **Completar dentro do `ClientArea`** |
| 29/11 | O que incomoda hoje no celular? | Abas quebradas/espremidas · não parece app · prévia do gestor |
| 29/11 | Caso real para validar | **Todas as categorias**: Vendas, Locação, Serviços e Condomínio, cada uma pelo link de um cliente real |

## Contexto
O portal já tem um layout de celular. Ele vive dentro de `components/ClientArea.tsx` (5022 linhas em `origin/main` 45adc41b), em ramos `md:hidden` / `hidden md:block`:
- A barra inferior (`ClientArea.tsx:4452-4513`) tem sempre 4 abas + "Mais", porque é pelo "Mais" que se chega à Ajuda. Os rótulos são `text-[9px] font-black uppercase`.
- A folha "Mais" fica em `:4516-4560`.
- Dashboard, Contratos, Financeiros, Diário e Documentos têm versão de celular.

O que falta:
1. **Não parece app.** O celular não tem cabeçalho: a casca com saudação e menu de conta (`:4182-4298`) é `hidden md:flex`. Os rótulos ficam em caixa alta, o que fere a catraca "rótulo sem caixa alta" (#348). Com 5 abas ou menos, a barra continua mostrando "Mais" mesmo assim.
2. **Abas espremidas.** `renderObra` (Curva S Recharts, `:2564`), `renderCronogramaFinanceiro` (`:2710`) e `renderJornada` (`:2838`) não têm desenho de celular. As abas Visual, Personalização, Suporte e Manutenção (`:4640-4975`), além de `client/CondominioTab`, `UnidadeTab` e `AssembleiasCondominio`, quase não usam classe responsiva. Estado real só depois do diagnóstico (F0).
3. **A prévia do gestor** (`:4369-4380`) monta `ClientArea isPreview` sem token dentro de `MobilePreviewFrame`. Como `isStandalone = !!portalToken`, a prévia não renderiza a casca do link. O que o gestor vê difere do que o cliente vê.

O resultado esperado: pelo link, no celular (390 px), o cliente de cada categoria vê um app com cabeçalho, barra inferior e todas as abas legíveis, sem rolagem horizontal. A prévia do gestor mostra exatamente isso.

## Regras que valem aqui
- **REGRA #8:** criar a frente `git worktree add /c/D/frentes/portal-cliente-celular origin/main`, com `npm ci` próprio e sem junção de `node_modules`. O checkout de integração está 1884 commits atrás; nada se lê de lá.
- **REGRA #6:** o 1º commit copia este plano para `docs/planos/2026-11-29-portal-cliente-celular.md`, com o pedido literal. O plano é atualizado a cada item.
- **REGRA #1:** ler `docs/ui_ux_guia_unificado.md` inteiro antes de editar, com atenção a §15 Responsividade, §20.2 gutter, §8 status sem pílula e §23 chrome de app mobile. Depois rodar `bash scripts/check-ui-standard.sh` em cada `.tsx` tocado.
- **Portal só lê por RPC de token.** Nenhuma consulta direta a tabela. Este plano não cria RPC nova; se algum item precisar de uma, entram REGRA #7 + REVOKE.

## Plano

### F0 — Diagnóstico antes de mexer
- **F0.1 Tokens dos 4 casos reais.** Uma consulta de leitura em `client_portal_tokens` + `clients`, via `npx supabase db query --linked`, escolhe 1 cliente ativo por categoria (Vendas, Locação, Serviços, Condomínio). Os tokens ficam só no scratchpad.
  - *Pronto quando* houver 4 links válidos anotados no plano (nome do cliente + categoria, sem o token).
- **F0.2 Prints de antes.** Script Playwright em `C:/tmp/pwtest/portal-cliente-celular/antes.js`, com viewport 390×844, `isMobile` e `hasTouch`. Ele abre cada aba liberada de cada link e grava, por aba, o print, `document.documentElement.scrollWidth` e a presença de `<table>` visível.
  - *Pronto quando* a tabela "categoria × aba → largura/tabela/observação" estiver no plano. É ela que fecha a lista de abas da F2.

#### Resultado da F0 (29/11, frente em `origin/main` 9052b60e, `npx vite` local apontando para o banco de produção)
**F0.1:** o banco tem 5 links ativos e não vencidos, e **nenhum é de cliente de Serviços**.

| Categoria | Cliente | Abas |
|---|---|---|
| Condomínio | Benedito José Ferreira | 3 configuradas à mão: financeiro, manutencao, condominio |
| Locação | Tamara Salles Barbosa | 3 à mão: dashboard, contratos, financeiro |
| Vendas | Aline Aparecida de Oliveira Braga | 5 à mão |
| Venda e Condomínio | José Roberto Gomes | 6 à mão |
| Venda e Condomínio | Gabriela Guimenti | sem configuração: preset Vendas + condomínio, **12 abas** |

**F0.2:** 29 abas medidas a 390×844. As 4 "Financeiro" e a "Vendas › Financeiro" do script falharam ao abrir pelo "Mais", mas a mesma aba foi medida nos outros links.

| O que se mediu | Resultado |
|---|---|
| Rolagem horizontal da página | **nenhuma**: `scrollWidth = 390` nas 29 |
| `<table>` visível | **nenhuma** |
| Elemento passando da borda | só as sub-abas do Condomínio (faixa rolável, de propósito) e um enfeite `absolute` da Personalização (r=454, cortado pelo pai) |
| Painel "Abas do Portal do Cliente" no fim do print | **falso alarme**: é o `Sheet` do gestor, sempre montado e fechado. Fica fora da tela no aparelho (top 884 > 844, conferido com rolagem real); só aparece porque o print de página inteira estica a janela |

O que está ruim de verdade, visto nos prints:
1. **Não parece app.** Não há cabeçalho de celular. Cada aba abre com um "hero" de cor diferente: Início azul ou laranja conforme a categoria, Contratos/Documentos/Diário/Suporte laranja, Financeiro azul com uma seta "voltar" dentro da própria aba. No Início de Vendas, o "Primeiros passos" vem **acima** da saudação "Olá, …". A pílula do logo no hero sai vazia.
2. **Caixa alta e rótulos ruins.** Barra em `text-[9px] font-black uppercase`, com rótulos cortados por `split(' ')[0]`: "MINHA" (Minha Jornada) e "DADOS" (Dados da Unidade). Também "NENHUM CONTRATO AINDA", "TOTAL PAGO", "VER FINANCEIRO".
3. **"Mais" com ≤5 abas.** Benedito e Tamara (3 abas) têm 3 abas + "Mais", e o "Mais" só contém a Ajuda.
4. **Conteúdo de demonstração para cliente real.** Na aba Visual de Gabriela, o `ProjectGallery` mostra imagens quebradas ("Work Progress"), "Câmera ao Vivo" e "O Sonho vs A Realidade" com 2 fotos fixas do Unsplash (`ClientArea.tsx:4714`). Na Personalização, o `FinishSelection` mostra acabamentos fixos no código ("Porcelanato Calacata Gold", `components/FinishSelection.tsx:17`), com imagem quebrada.
5. **Obra, Jornada e Cronograma não puderam ser julgados.** Nenhum dos 5 clientes tem planejamento ligado, então as abas mostram o estado vazio ("Cronograma ainda não disponível", "Nenhum planejamento carregado"). A Curva S, dita espremida no plano, não foi vista com dado real.

**Consequência para a F2:** "abas espremidas" não se confirmou como estouro de largura. A F2 passa a ser **unificar o desenho de cada aba sob a casca da F1**: um cabeçalho só, sem hero colorido por aba, sem caixa alta, e o "voltar" do Financeiro removido. Obra, Jornada e Cronograma só entram depois de existir um caso real com planejamento (decisão pendente com o usuário).

### F1 — Casca de app no celular (`components/ClientArea.tsx` + `utils/clientPortalTabs.ts`)
- **F1.1 Regra da barra num utilitário só.** Extrair a divisão "≤5 → todas na barra; >5 → 4 + Mais" de `utils/brokerPortalTabs.ts:50-67` para um helper genérico, por exemplo `utils/barraDoCelular.ts`: `dividirNaBarra(habilitadas, ordem, lugares = 5)`. O `abasDoCelular` do corretor passa a chamá-lo. `utils/clientPortalTabs.ts` ganha `ORDEM_DO_CELULAR_CLIENTE` e `abasDoCelularCliente(enabledTabIds)`.
  - Ordem proposta, editável: dashboard, financeiro, condominio, obra, documentos, contratos, manutencao, suporte, unidade, jornada, cronograma-ff, diario, visual, personalizacao.
  - *Pronto quando* `__tests__/barraDoCelular.test.ts` cobrir 3, 5 e 6+ abas, e `__tests__/brokerPortalTabsMobile.test.ts` seguir verde sem alteração.
- **F1.2 Cabeçalho de celular.** Um `<header>` `md:hidden`, sticky, `h-14`, nos moldes de `components/broker/BrokerPortalMobile.tsx:164`.
  - Conteúdo: "Olá, {apelidoCliente}", título da aba (vem de `TAB_META`, `:4010`), botão de Ajuda e avatar.
  - O avatar abre uma folha de conta (`absolute`, como `BrokerPortalMobile.tsx:442-488`) com Meus dados (o `Sheet` atual de `ClientPortalMyData`), Ajuda e Sair (só com `onLogout`). O sino de mensagens também vai para o cabeçalho.
  - *Pronto quando*, a 390 px pelo link, o cabeçalho aparece com saudação e título, o avatar abre a folha e Meus dados e Sair funcionam.
- **F1.3 Barra inferior refeita.**
  - Usa `abasDoCelularCliente`. "Mais" só aparece quando sobra aba, já que a Ajuda passou para o cabeçalho.
  - Rótulos curtos vêm de um mapa `ROTULO_CURTO_CLIENTE` em vez de `label.split(' ')[0]`, em `text-[11px] font-medium`, sem caixa alta.
  - Alvo de toque de pelo menos 44 px, `aria-current` na aba ativa e `<nav aria-label="Seções do portal">`.
  - Mantém `data-tour="menu"`, `aba-*` e `mobile-mais`, para o tour do `PortalHelp` continuar achando os alvos.
  - A folha "Mais" perde `uppercase/font-black` e o `rounded-[2rem]` fora do padrão.
  - *Pronto quando* um cliente com 5 abas (Condomínio) não tiver "Mais" e um de Vendas tiver 4 + Mais; o tour automático do 1º acesso ainda percorrer a barra; e `check-ui-standard.sh ClientArea.tsx` sair com 0.
- **F1.4 Acabamento nativo** (skill `mobile-native`).
  - Altura `supports-[height:100dvh]` no lugar de `min-h-screen`. O meta viewport já tem `viewport-fit=cover` (`index.html:5`).
  - `pt-[env(safe-area-inset-top)]` no cabeçalho.
  - `-webkit-tap-highlight-color: transparent` e `touch-action: manipulation` nos botões da casca.
  - Inputs dos formulários do portal (chamado, OS) com fonte de pelo menos 16 px no celular, para o iOS não dar zoom.
  - *Pronto quando* o print a 390×844 mostrar cabeçalho e barra sem sobrepor conteúdo e, ao focar o campo do chamado, o `visualViewport.scale` continuar 1.

### F2 — Abas espremidas (um item por aba que a F0 marcar; base conhecida abaixo)
Em todas: no celular, cartões em vez de `<table>`, gráfico com altura e legenda próprias, e gutter de 16 px (§20.2). O desenho do computador não muda.
- **F2.1 `renderObra`.** A Curva S fica com altura de cerca de 220 px, legenda embaixo e menos ticks. As etapas viram cartões (nome, %, datas).
- **F2.2 `renderCronogramaFinanceiro`.** A tabela vira cartões por etapa ou mês, com um total no topo.
- **F2.3 `renderJornada`.** A linha do tempo fica vertical no celular.
- **F2.4 `components/client/CondominioTab.tsx`** e **`AssembleiasCondominio.tsx`.** As sub-abas viram um segmento rolável e a votação cabe em 390 px.
- **F2.5 `components/client/UnidadeTab.tsx`**, mais as abas **Visual, Personalização, Suporte e Manutenção** (inline em `ClientArea:4640-4975`).
- *Pronto quando* (vale por item): no script `depois.js`, a aba nos 4 links tem `scrollWidth ≤ 390`, nenhuma `<table>` visível, e o print está anexado ao plano. A 1440 px, o print do computador fica igual ao de antes.

### F3 — Prévia do gestor = o que o cliente vê
- **F3.1** Na prévia (`previaDoGestor`, `:176`), a casca de celular da F1 aparece igual à do link. As condições do cabeçalho e da barra passam a ser `isStandalone || previaDoGestor` (só nos ramos `md:hidden`), sem ligar as ações de escrita: votar e assinar já vêm desligados na prévia.
- **F3.2** Uma barra de status falsa, só na prévia, igual a `BrokerPortalMobile.tsx:65-86`, mais `data-modo="previa"/"aparelho"` na raiz. Tour automático desligado na prévia (já é assim, `:5008`).
- **F3.3** A prévia respeita as abas configuradas do cliente (`clients.portal_tabs`), não `ALL_TABS`.
- *Pronto quando*, a 1440 px, logado como gestor (o usuário digita a senha), "Prévia Mobile" de um cliente de cada categoria mostra o mesmo cabeçalho, a mesma barra e as mesmas abas que o link desse cliente a 390 px (comparação lado a lado no plano).

### F4 — Provas e publicação
- **F4.1** Vitest: `__tests__/barraDoCelular.test.ts`, mais os testes existentes do portal (`clientPortalAbaInicial`, `clientPortalAssembleias`, `components/ClientPortalAjuda`, `portalUnidade`, `condominioPortalCliente`), todos verdes.
- **F4.2** `check-ui-standard.sh` em cada `.tsx` tocado sai com 0.
- **F4.3** PR com todos os jobs do CI verdes (conferir a lista de pesados), merge feito por mim, e `conferir-producao.sh` com um texto novo da casca, por exemplo o `aria-label` da barra.
- **F4.4** Caso real em produção: os 4 links abertos a 390 px pelo script `depois.js`, com os prints no plano.

## Decisões tomadas depois da F0 (29/11)
| Pergunta | Resposta |
|---|---|
| Como validar Obra, Jornada e Cronograma (nenhum link tem planejamento) e Serviços (nenhum link ativo)? | **O usuário gera no app** os links de um cliente com obra planejada e de um de Serviços. Não gravo nada no banco. |
| Visual e Personalização mostram demonstração fixa no código (Unsplash, "Câmera ao Vivo", "Porcelanato Calacata Gold") a cliente real | **Plano separado**: fora deste plano |
| F2: os heros coloridos de cada aba (o guia §20 pede decisão explícita para tirá-los) | **Tirar os heros**: o cabeçalho branco é o único topo, e cada aba começa no conteúdo (números em cartões brancos, sem caixa alta, sem a seta "voltar", sem o segundo "Olá") |
| Publicar a F1 antes da F2? | **Sim**: a F1 sai num PR próprio e a F2 vem em outro |

## Estado
- [x] **F0**: tokens + prints de antes (resultado acima).
- **F1: 4 de 4**
  - [x] F1.1 `utils/barraDoCelular.ts` (`dividirNaBarra`), com o corretor delegando a ele. `ORDEM_DO_CELULAR_CLIENTE`, `abasDoCelularCliente` e `ROTULO_CURTO_CLIENTE` em `utils/clientPortalTabs.ts`. Teste `__tests__/barraDoCelular.test.ts` (3, 5, 6+ e os casos reais) verde; `brokerPortalTabsMobile` verde sem alteração.
  - [x] F1.2 Cabeçalho de celular: saudação, título da aba, sino, ajuda e avatar. O avatar abre a folha de conta com Meus dados, Ajuda e Sair.
    - O sino virou função única (`renderSino`).
    - **Defeito achado e corrigido:** o painel de notificações abria e fechava no mesmo toque, porque o ouvinte de clique fora no `document` era ligado durante o próprio clique. Medido por MutationObserver: abriu 1×, aberto 0. Corrigido com `stopPropagation`; depois: aberto 1.
    - Nos heros de Início/Locação/Serviços saiu a linha de cima, que o cabeçalho já mostra: pílula vazia, sino que não abria nada e avatar decorativo.
  - [x] F1.3 Barra inferior refeita:
    - `<nav aria-label="Seções do portal">`, `aria-current`, botões de 56 px, rótulos de 11 px sem caixa alta.
    - "Mais" só quando sobra aba.
    - A folha "Mais" saiu da caixa alta e do `rounded-[2rem]`.
    - Fora da casca do link (cliente/gestor no app), o "Mais" continua levando à Ajuda.
  - [x] F1.4 Acabamento:
    - Raiz com `min-h-dvh`; cabeçalho com `safe-area-inset-top`; `touch-manipulation` e tap highlight desligado na barra.
    - Os 5 campos do formulário de chamado em `text-base md:text-sm` (16 px no celular).
    - ⚠️ O "não dar zoom no iOS" foi garantido pela fonte de 16 px; **não foi medido em iPhone**, porque o Chromium não emula o zoom do Safari.
  - Prova (`C:/tmp/pwtest/portal-cliente-celular/casca.js`, 5 links reais, 390×844): **TUDO OK**.

    | Cliente | Barra | Abre em |
    |---|---|---|
    | Benedito | Financeiro, Condomínio, Manutenção (sem "Mais") | Financeiro |
    | Tamara | Início, Financeiro, Contratos (sem "Mais") | Início |
    | José Roberto | Financeiro, Condomínio, Documentos, Contratos + Mais | Condomínio |
    | Gabriela | Início, Financeiro, Condomínio, Obra + Mais | Início |
    | Aline | Início, Financeiro, Obra, Contratos, Jornada (sem "Mais") | Início |

    Em todos: barra com 57 px dentro da tela, cabeçalho preso no topo ao rolar, conta e Meus dados abrindo, painel de notificações dentro dos 390 px. `depois.js`: 29 abas, `scrollWidth` 390 em todas e nenhuma `<table>`.
  - `npm run typecheck` exit 0; `check-ui-standard.sh ClientArea.tsx` exit 0. Vitest: 18 arquivos do portal, 244/244.
  - `ClientPortalAjuda.test.tsx` foi reescrito para a regra nova. Os 2 testes que descreviam "Mais permanente com a Ajuda" viraram 4: 5 abas sem Mais; 6 abas 4+Mais sem Ajuda; 2 abas com a Ajuda pela conta; fora da casca o Mais leva à Ajuda.
- **F2: heros no ar** (PR #854, squash `ef9c754c`). Só os ramos de celular foram tocados; todos os trechos do diff caem entre `══ MOBILE ══` e `══ DESKTOP ══`, ou em `renderMobileHome`/`renderMobileFinanceiro`.
  - [x] Saem os heros que só repetiam o título: Contratos, Diário, Documentos e Suporte, e o Financeiro de Locação e de Serviços. A contagem ("1 contrato disponível") virou a linha de abertura da lista.
  - [x] Saem o "Olá, …" e o subtítulo dos 3 Inícios (a saudação está no cabeçalho) e a seta "voltar" + "FINANCEIRO" do Financeiro de Vendas.
  - [x] Os blocos de números (Início de Vendas, Locação e Serviços; Financeiro de Vendas) viraram cartão branco `rounded-[10px]` no gutter: texto escuro, donut no coral do portal, botão "Ver financeiro" em coral claro.
    - Os cartões de baixo deixaram de se sobrepor (`-mt-*` virou `mt-4`).
    - Locação e Serviços passaram a cancelar o gutter como as demais abas, porque somavam 32 px de lado.
  - [x] Tipografia dos ramos de celular: rótulos de 8–10 px viraram `text-xs`, `font-black` virou `font-semibold`, sem `uppercase`/`tracking`; `rounded-2xl` virou `rounded-[10px]` (§16); pílulas de status `bg-*-100 rounded-full` viraram texto colorido (§8). Os atalhos do Início usam `ROTULO_CURTO_CLIENTE` ("Jornada", não "Minha").
  - Prova:
    - `depois.js` nos 5 links: 29 abas, `scrollWidth` 390 em todas, nenhuma `<table>`.
    - Prints conferidos: Início de Vendas e de Locação, Financeiro de Vendas e de Locação, Contratos, Documentos, Diário e Suporte.
    - `typecheck` exit 0; `check-ui-standard` exit 0; Vitest 18 arquivos, 244/244.
  - [ ] Obra, Jornada e Cronograma com dado real: aguardam os links que o usuário vai gerar.
  - Fora: `client/UnidadeTab.tsx` tem uma faixa coral no cartão da ficha que é a mesma do computador (componente compartilhado), por isso não foi tocada.
- **F3: 2 de 3**
  - [x] F3.1 Casca na prévia: `cascaCelular = isStandalone || previaDoGestor`.
  - [x] F3.2 `data-modo="previa"/"aparelho"` na raiz, e a faixa da barra de status reservada na prévia (`pt-7`, a moldura desenha o entalhe por cima). O tour automático já era desligado na prévia.
  - [ ] F3.3 Prova visual da prévia logado como gestor: pendente (precisa do login do usuário). As abas da prévia já são as configuradas: na prévia `isAdmin` é falso, então `tabs` = liberadas.
- **F4: 3 de 4**
  - [x] F1 no ar pelo PR #851, squash `24197b11`.
    - CI no SHA do PR: leves, tsc/travas/build e seleção de pesados verdes. A matriz de pesados foi pulada porque a seleção saiu vazia, já que nenhum pesado importa os 7 arquivos.
    - `conferir-producao.sh "Seções do portal" "Mais seções"`: o domínio serve `24197b1` e os dois textos estão no bundle.
  - [x] F2 no ar pelo PR #854, squash `ef9c754c`.
    - CI verde no SHA `55b08dbf`. A matriz de pesados foi pulada pela mesma razão do #851: a seleção saiu vazia.
    - `conferir-producao.sh`: o domínio serve `570b32a`, que contém o `ef9c754c`, e a classe nova do cartão está no bundle.
  - [x] F4.4 Os 5 links reais em PRODUÇÃO (`https://orcacloud.vercel.app`), a 390×844, em 29/11:
    - `casca.js` **TUDO OK**: barra, cabeçalho preso, conta, Meus dados e notificações.
    - `depois.js`: 29 abas com `scrollWidth` 390 e nenhuma `<table>`.
  - [ ] Pendentes, que dependem do usuário:
    - F3.3: a prévia do gestor conferida logada.
    - Obra, Jornada e Cronograma com planejamento real, e uma conta de Serviços. Faltam os links, que o usuário vai gerar no app.


## Fora de escopo
- Separar `ClientArea` em casca + hook: foi decidido não fazer.
- PWA instalável.
- Admin usando o app no celular. A visão do gestor dentro do `<Layout>` não muda.
