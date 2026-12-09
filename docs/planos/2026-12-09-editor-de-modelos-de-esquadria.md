# Editor de modelos de esquadria — frente 3b (09/12/2026)

## Pedido original

> "Além de cadastro de modelos de componentes também um editor de componentes do mesmo jeito que o revit tem editor
> de … família e materiais"

Decisões do usuário:

- O editor é paramétrico, sem geometria livre (09/12).
- A frente 3 se divide em três:
  - 3a: material com aparência, por parte;
  - 3b: editor com variações e prévia;
  - 3c: móveis, louças e escadas com modelo.
  - A **3b vem primeiro**.
- **Editar um modelo usado no desenho: perguntar ao gravar.** A tela pergunta "N peças deste desenho usam a P1 —
  atualizar?". Outros desenhos não mudam, e um Ctrl+Z desfaz.

## Como é hoje

- **Modelo de esquadria:** é uma linha de `blueprint_opening_types`, com nome único por organização, e o drawer de
  `TabelaDeModelosDeEsquadria` a edita.
- **A peça e o modelo:** a peça guarda uma CÓPIA (`esquadria.nome`, medidas, `configuracao`, `vidro`), e editar o
  modelo não muda a peça. "No desenho" conta pela chave `kind:nome` (`chaveDoUsoDeEsquadria`).
- **Aplicar o modelo:** é `comandosParaAplicarTipoNoModelo` (tipo inteiro, num lote).
- **Sem prévia:** não há prévia de uma esquadria sozinha. O que existe e serve:
  - planta pelo desenhista do PDF (`desenharPlanta` / `desenharAberturas`, `utils/blueprintExport.ts`);
  - elevação pelas folhas (`simboloDaElevacao`, `utils/blueprintFolhas.ts:395`);
  - 3D pelo `Blueprint3DViewer` montado com um desenho sintético e `semControles`, como em
    `EnviarCorteDaUnidade.tsx:209`.

## O que será construído

### 1. Variações (família → tipos, como no Revit)

- **Coluna nova:** `blueprint_opening_types` ganha `grupo text null`. As linhas de mesmo `grupo` são as variações de um
  modelo ("P1"). Cada variação continua sendo um modelo completo, com nome próprio ("P1 · 80"), e é o nome que vai para
  a peça.
- **Kernel:** nada muda. Quantitativo, orçamento e IFC seguem agrupando como hoje.
- **Comum e próprio:**
  - É COMUM ao grupo: tipo, altura, peitoril, embutida, folhas, vidro e item de orçamento. Mudar um deles muda todas as
    variações.
  - É de cada variação: a largura. A altura também pode ser, quando o tipo pede: uma janela 100 × 120 e outra
    100 × 150.
- **Modelos antigos:** os sem grupo continuam funcionando como hoje. "Criar variação" num modelo sem grupo põe o grupo
  nele, que passa a ser a 1ª variação.
- **Migration:** `aplicar_20271209200000_blueprint_opening_types_grupo.sql`, aplicada com `db query -f`, nunca com
  `db push`. **Precisa de autorização do usuário.**

### 2. Tela do editor

- **Abertura:** "Editar" na linha do modelo (aba Portas ou Janelas) abre o editor no lugar do drawer de hoje.
- **Formato:** é um drawer largo (Sheet, §26), com o formulário à esquerda e a prévia à direita.
- **Formulário:**
  - **Comum:** nome do grupo; tipo (porta, porta de correr, janela); altura; peitoril; folhas e bandeira, reusando
    `PainelFolhas` com um adaptador; vidro; item de orçamento (código + descrição, pelo `SeletorDeMaterial`).
  - **Variações:** tabela com nome, largura, altura (quando própria) e "no desenho" (usos); "+ Variação" e excluir com
    `useConfirm`.
- **Prévia:**
  - mostra a variação selecionada na tabela;
  - **Planta:** uma parede sintética com a esquadria, pelo mesmo desenhista do PDF, para ser igual ao desenho.
  - **Elevação:** `simboloDaElevacao`.
  - **3D:** pequeno, preguiçoso (React.lazy), sem controles, e atualiza ao editar com um debounce curto.
- **Gravar:**
  - desligado com o motivo: nome vazio, nome repetido na organização, largura fora de 300–6000 mm, ou folhas inválidas
    (a regra do kernel);
  - grava todas as variações de uma vez, pelo serviço de hoje mais `grupo`.

### 3. Atualizar as peças do desenho (decisão A)

Depois de gravar, se o desenho aberto tem peças com o nome de alguma variação alterada (antes ou depois de renomear):

- **A pergunta:** uma confirmação (`useConfirm`) diz "12 peças deste desenho usam P1 · 80, P1 · 90 — atualizar com o
  modelo novo?". Os botões são Atualizar e Só o modelo.
- **A conta** é a função pura `comandosParaAtualizarPecas(model, antes, depois)`, em
  `utils/blueprintAtualizarPecasDoModelo.ts`:
  - **Campo igual ao modelo antigo** segue o novo.
  - **Campo diferente do modelo antigo** foi ajustado na peça (largura do vão medido na importação, altura mexida à
    mão) e **fica**. É o "override" do Revit.
  - **Renomear** troca o nome nas peças.
  - **A peça que não cabe mais na parede** com a medida nova fica como está e entra num aviso ("2 peças não cabem
    com 90 cm — ficaram com a medida antiga").
  - Tudo vai num lote (`runBatch`): um Ctrl+Z desfaz.
- **O que não muda:** outros desenhos.

### Fora da 3b

- Material por parte e aparência no 2D/3D (3a).
- Guarda-corpo, muro, vaga, móveis/louças e escadas: continuam com o formulário de hoje até a 3c.
- Textura em imagem: o roteiro da Planta já decidiu "sem renderização realista". Fica cor, hachura e transparência na
  3a.

## Tarefas (cada uma com teste que falha antes)

1. **Migration e serviço.**
   - `grupo` em `blueprint_opening_types`.
   - `TipoDeEsquadria.grupo: string | null`.
   - `listOpeningTypes` devolve o grupo; `saveOpeningType` e `updateOpeningType` gravam.
   - Teste: o serviço mapeia `grupo` nos dois sentidos.
2. **Variações (pura)** em `utils/blueprintVariacoesDeEsquadria.ts`.
   - Funções: `variacoesDoGrupo(tipos, grupo)`, `nomeDaVariacao(grupo, larguraMm, alturaMm?)` e
     `aplicarComumAoGrupo(variacoes, comum)`.
   - `validarGrupo(variacoes, outrosNomes)` devolve o primeiro motivo ou null.
   - Teste: mudar o comum muda todas as variações; a largura fica; nome repetido é recusado com o motivo.
3. **Atualizar peças (pura)** em `utils/blueprintAtualizarPecasDoModelo.ts`.
   - Testes:
     - a peça igual ao modelo segue o novo;
     - a peça com largura própria mantém a largura;
     - renomear troca o nome;
     - a peça que não cabe fica e é contada;
     - um Ctrl+Z (`applyBatch` + desfazer) volta tudo.
4. **Prévia 2D:** `components/blueprint/PreviaDaEsquadria.tsx` (planta + elevação, SVG).
   - Teste: a porta de abrir mostra o arco; a janela de correr de 2 folhas mostra 2 folhas na elevação.
5. **Prévia 3D:** o `Blueprint3DViewer` preguiçoso, com o desenho sintético da tarefa 4.
   - Teste: o desenho sintético tem 1 parede e 1 abertura com as medidas da variação.
6. **Editor:** `components/blueprint/EditorDeModeloDeEsquadria.tsx`, ligado no lugar do drawer de
   `TabelaDeModelosDeEsquadria`; a tabela agrupa as linhas por `grupo`.
   - Testes:
     - editar o comum reflete nas variações;
     - "+ Variação" cria "P1 · 90";
     - Gravar desligado diz o motivo;
     - gravar chama o serviço com todas as variações.
7. **Pergunta de atualizar no BlueprintEditor.**
   - Teste: com 2 peças usando "P1 · 80", gravar mostra a pergunta; Atualizar roda um lote; Só o modelo não mexe no
     desenho.
8. **Verificação:**
   - typecheck;
   - `check-ui-standard.sh` nas telas novas;
   - suíte completa (isolando as instáveis conhecidas);
   - PR, CI verde, merge com a guarda e `conferir-producao.sh`;
   - conferir no app com um modelo real.

## Decisões tomadas na execução (09/12/2026)

Cada uma com o custo se estiver errada.

- **Vidro** vai no comum, sem edição no editor (fica para a 3a, material por parte). Custo: quem quiser trocar o vidro
  ainda usa o painel da peça.
- **Item de orçamento** é código + descrição em campos simples, como no drawer antigo, e não o `SeletorDeMaterial`.
  Custo: sem busca no catálogo de insumos dentro do editor.
- **Altura por variação** (não comum): portas de 210 e 220 no mesmo modelo. As folhas e a bandeira são conferidas na
  altura de cada variação (`validarGrupo`).
- **Modelo antigo sem grupo:** ao abrir, o grupo nasce com o nome dele e ele é a 1ª variação — o nome da peça não muda.
  Na tabela, o modelo sem grupo é o próprio grupo.
- **Tarefa 7 virou função pura** (`utils/blueprintGravarModeloDeEsquadria.ts`, com dependências injetadas) em vez de
  teste dentro do `BlueprintEditor`: a ordem de gravar (excluir → atualizar pelo id → criar), a pergunta, o lote e os
  avisos ficam testados sem montar o editor de 15 mil linhas. O `BlueprintEditor` só liga serviço, `useConfirm` e
  `tentarLote`.
- **Recusa do lote não é calada:** `tentarLote` (não `runBatch`, que devolve `[]` também na recusa) — recusou, o aviso
  diz que o modelo foi gravado e as peças ficaram como estavam.
- **Aviso do resultado** usa o próprio `useConfirm` com `hideCancel` ("Entendi"): o editor não tem aviso geral.
- **Variação nova de modelo existente** nasce na organização do modelo; modelo novo pergunta a organização
  (`resolverOrgDeEscrita('single')`).
- **Troca de nomes entre duas variações** (A↔B) num mesmo gravar pode bater na chave única (org, nome) no meio do
  caminho. Raro; o erro aparece no editor e nada se perde. Fica como está.
