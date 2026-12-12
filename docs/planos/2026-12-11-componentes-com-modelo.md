# Móveis, louças e escadas com modelo — frente 3c (11/12/2026)

## Pedido original

> "Além de cadastro de modelos de componentes também um editor de componentes do mesmo jeito que o revit tem editor
> de … família e materiais"

A frente 3 foi dividida em 3a (material por parte, com aparência), 3b (editor com variações e prévia) e 3c (móveis,
louças e escadas com modelo). A 3a e a 3b estão no ar para a esquadria (#1010, #1011, #1013) e para o guarda-corpo
(#1014, #1015). Esta é a 3c.

Decisões do usuário (11/12/2026):

- **Profundidade C:** o modelo leva nome, medidas, variações com prévia, item de orçamento e — na 2ª entrega —
  material por parte com aparência. A peça passa a entrar no orçamento.
- **Duas entregas.**
  - Entrega 1: nome do modelo na peça; editor com variações e prévia; tipo "Outro (genérico)"; item de orçamento do
    móvel e da louça; escada com modelo e variações.
  - Entrega 2: material por parte com cor e hachura — louça (corpo, assento), bancada (tampo, cuba), móvel (caixa,
    frente), escada (degrau, espelho, corrimão) — e a escada no orçamento por parte.
- **Base nos tipos que existem:** cada modelo parte de um dos tipos de componente de hoje (herda desenho, ponto e
  grupo). *"Falta bastante. Mas vamos fazer essa primeira leva e deixe pronto para novas adições."* Daí o tipo
  "Outro" e a regra "tipo novo = uma entrada na lista".
- **Caminho 1:** um editor só, comum a todas as famílias, em vez de um editor por família ou de uma tabela nova.

**Este documento detalha a ENTREGA 1.** A entrega 2 terá desenho próprio, sobre esta.

## Como é hoje

- **Cadastro:** os modelos de móvel/louça e de escada já existem como linhas de `blueprint_element_types`, famílias
  `COMPONENTE` e `ESCADA` (aba "Móveis e louças" e "Escadas" em `TelaModelosDeComponentes`, que reusa
  `TelaCatalogoDeTipos` filtrada). Não há semente de COMPONENTE. A escada tem duas sementes (escada e rampa 1,20 m).
- **Propriedades** (`utils/blueprintTipos.ts`):
  - `PropriedadesDeComponente {familia:'COMPONENTE', tipoId, familiaDoComponente, larguraMm, profundidadeMm, alturaMm}`;
  - `PropriedadesDeEscada {familia:'ESCADA', tipo, larguraMm, alvoEspelhoMm}`.
- **Aplicar:** o painel da peça (`PainelComponenteSelecionado`, `PainelEscadaSelecionada`) tem o `SeletorDeTipo`,
  que copia só as medidas. **A peça não guarda o nome do modelo** — `Componente` e `Escada` não têm `modelo`
  (guarda-corpo, muro e vaga têm, desde o kernel 0.117.0). O Quantitativo mostra o rótulo do tipo ("Vaso sanitário").
- **Tipos de componente:** 28 fixos no kernel (`TIPOS_DE_COMPONENTE` + `CATALOGO_DE_COMPONENTES`,
  `utils/blueprintKernel/model.ts:~2250`), cada um com rótulo, família, medidas, símbolo 2D e, quando pede, o ponto
  hidráulico (`ligaAoPonto`) ou elétrico (`ligaAoPontoEletrico`). O símbolo em planta sai de
  `utils/blueprintSimbolosMobiliario.ts`; o 3D usa modelos glTF por tipo. Os pontos ligados são DERIVADOS da ficha
  pelo `tipoId` (`pontoHidraulicoDoComponente`, `pontoEletricoDoComponente`), e ~30 lugares leem
  `CATALOGO_DE_COMPONENTES[c.tipoId]` direto.
- **Orçamento:** móvel e louça **não entram**. A escada entra por degraus (UN) e pegada (m²).
- **Editor da 3b:** `EditorDeModeloDeEsquadria.tsx` (Sheet largo: comum + tabela de variações à esquerda, prévia à
  direita; Gravar desligado diz o motivo), com as funções puras `blueprintVariacoesDeEsquadria`,
  `blueprintAtualizarPecasDoModelo` e `blueprintGravarModeloDeEsquadria` (excluir → atualizar → criar, a pergunta
  "N peças usam … — atualizar?", o lote que um Ctrl+Z desfaz). As variações da esquadria usam a coluna `grupo` de
  `blueprint_opening_types`.

## O que será construído (entrega 1)

### 1. Kernel (bump para 0.120.0)

- `Componente` ganha, todos opcionais e omitidos quando ausentes (o hash das fixtures antigas não muda):
  - `modelo?: string` — o nome do modelo, como no guarda-corpo (máx. 80 caracteres; `null`/`''` limpa);
  - `itemCode?: string` e `descricao?: string` — o item de orçamento copiado do modelo, como no guarda-corpo;
  - `ligaAoPonto?` e `ligaAoPontoEletrico?` — **só no tipo `OUTRO`** (o kernel recusa em outro tipo): o ponto que a
    peça genérica pede.
- `Escada` ganha `modelo?: string`.
- `AddComponente`/`SetComponenteProps` e `AddEscada`/`SetEscadaProps` aceitam os campos novos.
- **Tipo `OUTRO`** entra em `TIPOS_DE_COMPONENTE`: rótulo "Outro", família `MOBILIARIO` (o modelo escolhe outra),
  símbolo `CAIXA`, 600 × 600 × 900, sem ponto.
- **A ficha da PEÇA:** uma função `fichaDaPeca(c: Componente): FichaDoComponente` junta a ficha do tipo com o ponto
  declarado na peça `OUTRO`. Quem decide ponto, símbolo ou família passa a ler dela, não de
  `CATALOGO_DE_COMPONENTES[c.tipoId]`. É isso que deixa "pronto para novas adições": **tipo novo = uma entrada em
  `TIPOS_DE_COMPONENTE`/`CATALOGO_DE_COMPONENTES` + o seu desenho em `blueprintSimbolosMobiliario`** (e, se quiser, o
  glTF); nada mais muda.
- A receita do bump é a conhecida (suíte antes, sed da versão, `build-planta-api-kernel`, goldens e marcos).

### 2. Dados do modelo (sem migration)

- `PropriedadesDeComponente` ganha `itemCode?`, `descricao?`, `ligaAoPonto?`, `ligaAoPontoEletrico?` (estes dois só
  com `tipoId: 'OUTRO'`) e `grupo?: string`.
- `PropriedadesDeEscada` ganha `grupo?: string`.
- **Variações:** as linhas de mesma família e mesmo `propriedades.grupo` são as variações de um modelo, como a coluna
  `grupo` da esquadria — mas dentro do `jsonb`, sem coluna nova e sem escrever no banco fora do app. Cada variação
  continua sendo um modelo completo, com nome próprio ("Vaso Ravena · 40"), e é o nome que vai para a peça.
- **Comum × próprio:**
  - Móvel/louça — comum: tipo de base, grupo do componente, item de orçamento, ponto (no `OUTRO`), altura do piso;
    próprio: largura, profundidade, altura.
  - Escada — comum: tipo (escada/rampa), espelho alvo; próprio: largura.
- **Modelos antigos** sem `grupo` seguem funcionando; abrir no editor faz deles a 1ª variação de um grupo com o
  próprio nome (a regra da 3b).
- **Semente** ("Semear padrões" da aba Móveis e louças): um modelo por tipo de base (exceto conjuntos e `OUTRO`), com
  o nome e as medidas do catálogo. As sementes de escada continuam.

### 3. Um editor comum (caminho 1)

- Extrair do `EditorDeModeloDeEsquadria` a **casca comum** `EditorDeModeloComVariacoes`: Sheet largo; nome do modelo;
  um espaço para o formulário do COMUM; a tabela de variações (nome, medidas próprias, "no desenho", "+ Variação",
  excluir com `useConfirm`); um espaço para a PRÉVIA; Gravar desligado com o motivo.
- Cada família pluga a sua parte:
  - **Esquadria:** o formulário e a prévia de hoje — o comportamento do editor das esquadrias não muda (os testes
    atuais dele seguram isso).
  - **Móvel/louça:** tipo de base (um seletor agrupado por grupo do componente), grupo do componente, altura do piso,
    item de orçamento (código + descrição, como no editor da esquadria), e — só no `OUTRO` — o ponto hidráulico e o
    elétrico que ele pede. Prévia: planta pelo `blueprintSimbolosMobiliario` (o `OUTRO` mostra o nome dentro da
    caixa) e o 3D pequeno e preguiçoso, como na 3b.
  - **Escada:** tipo e espelho alvo; largura por variação. Prévia: planta de um lance reto sintético e o 3D com dois
    pavimentos sintéticos.
- O nome da variação segue a regra da 3b (`nomeDaVariacao`), e o nome é único por organização dentro da família.
- **Abertura:** "Editar" na linha das abas Móveis e louças e Escadas abre o editor no lugar do drawer de propriedades
  de hoje; "Novo modelo" também. As abas de guarda-corpo, muro e vaga não mudam nesta frente.

### 4. Aplicar e atualizar as peças

- **Aplicar no painel da peça:** o `SeletorDeTipo` de componente e de escada passa a gravar `modelo` (e, no componente,
  `itemCode`/`descricao` e o ponto do `OUTRO`) num comando só, pelo `comandoDoModelo` estendido às famílias
  `COMPONENTE` e `ESCADA`. Um Ctrl+Z desfaz.
- **O tipo de base da peça não muda por modelo** (decisão minha, 11/12). Hoje `camposDoComponente` copia `tipoId` e
  `familia`, e o seletor lista todos os modelos — aplicar um modelo de vaso numa pia vira vaso. Passa a ser:
  - o seletor do painel lista só os modelos do MESMO `tipoId` da peça (e os de `OUTRO` só para peça `OUTRO`);
  - no editor, o tipo de base só se escolhe ao criar o modelo; num modelo que já existe ele fica travado (o campo diz
    por quê). Assim o "Atualizar" nunca troca símbolo, glTF ou ponto de uma peça.
- **Ponto do `OUTRO` ao aplicar/atualizar** (decisão minha): grava na peça o ponto que ela pede, mas não lança nem
  remove terminal — o lançamento continua pelo "Lançar ponto" que o painel já tem. O lote do Ctrl+Z mexe só na peça.
- **"Salvar modelo" a partir da peça** (o botão do `SeletorDeTipo`) continua como hoje, em todas as famílias
  (decisão minha: tirá-lo mexeria em guarda-corpo, muro e vaga, fora desta frente). O modelo salvo assim nasce sem
  `grupo` e leva o item de orçamento e o ponto do `OUTRO` que a peça tiver.
- **Aplicar em lote pelo tipo** (decisão do usuário, 11/12 — opção B). O seletor de modelo do painel ganha "Aplicar a
  todas as N peças deste tipo sem modelo": aplica o modelo escolhido a toda peça do desenho com o mesmo `tipoId` (ou
  com o tipo da escada) e SEM `modelo`, num lote só — um Ctrl+Z desfaz. Peça que já tem modelo não muda. O N aparece no
  botão; com N = 0 o botão fica desligado e diz por quê. Escada também ganha o lote.
  - "No desenho" e o "Atualizar" do editor contam e alcançam só as peças com `modelo` (não há casamento por medidas).
- **Inserir pela biblioteca:** fora desta entrega — a peça nasce sem modelo, como hoje, e recebe o modelo pelo painel.
- **Gravar um modelo usado no desenho:** a mesma pergunta da 3b ("N peças deste desenho usam … — atualizar?",
  Atualizar / Só o modelo), com a mesma regra: campo igual ao modelo antigo segue o novo; campo ajustado na peça fica;
  renomear troca o nome; tudo num lote. "No desenho" conta pelo `modelo` da peça (não mais pela assinatura das
  medidas); peça sem `modelo` não conta.

### 5. Orçamento e Quantitativo

- **Quantitativo › Componentes:** o Tipo da linha é o `modelo` quando houver (como já é no guarda-corpo).
- **Orçamento:** um gerador novo, `gerarLancamentosDeComponentes`, no molde de `gerarLancamentosDeGuardaCorpos`: as
  peças com `itemCode` agrupadas por código viram uma linha em UN (a contagem de peças). Item não encontrado ou cotado
  em outra unidade que não UN é divergência. Peça sem código não entra. Os conjuntos (`CONJUNTO_*`) não contam — contam
  os filhos. A fase de reforma (peça existente ou demolida) segue o que o Quantitativo de componentes já faz hoje —
  quem constrói confere e repete, sem regra nova.
- A escada segue no orçamento de hoje; o orçamento por parte é da entrega 2.
- **Contar a louça duas vezes** (decisão minha): uma composição de peça de instalação cadastrada pela organização pode
  já incluir a louça no ponto hidráulico. Nenhuma semente faz isso; o gerador não tenta detectar, e o resumo do
  orçamento mostra as duas linhas, cada uma com a sua procedência.

## Fora desta entrega

- Material por parte, cor e hachura (entrega 2).
- Desenho próprio dos tipos que faltam (banheira, bidê, cuba de apoio, churrasqueira…): até lá, entram pelo `OUTRO`.
- Pareamento de modelo na importação DXF (o pareamento é por camada, e móvel do DXF vem como bloco).
- Guarda-corpo, muro e vaga migrarem para o editor comum.

## Restrições

- Repositório público: só dados sintéticos nos testes.
- Nunca `supabase db push`; esta entrega não precisa de migration.
- Padrões de UI: `check-ui-standard.sh` nas telas tocadas, drawer padrão (§26), rótulos sem caixa alta, botão
  desligado diz o motivo, nada abaixo de tabela.
- Uma operação, um lugar: o modelo se cria, edita e exclui só na tela Modelos de componentes.

## O que fica com quem constrói

- A divisão exata da casca comum × a parte de cada família, desde que o editor da esquadria não mude por fora.
- O desenho da prévia da escada (lance reto com a largura e o espelho da variação).
- Os nomes das funções puras novas, no padrão das da 3b.
