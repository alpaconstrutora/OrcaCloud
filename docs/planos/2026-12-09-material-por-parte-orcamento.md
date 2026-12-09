# Material por parte da esquadria — 1º passo: orçamento (frente 3a)

Data: 09/12/2026. Frente: `material-por-parte`.

## Pedido original

Do pedido de Quantitativos › Componentes: *"Além de cadastro de modelos de componentes também um editor de componentes
do mesmo jeito que o revit tem editor de … família e materiais"*. A frente 3 foi dividida em 3a (material por parte),
3b (editor com variações e prévia — no ar, PR #1010) e 3c (móveis, louças e escadas com modelo).

Para a 3a, o usuário decidiu (09/12/2026):
- **Ordem:** *"comece pelo orçamento (o código do material de cada parte) depois hachura e 3d"*.
- **Item inteiro × partes:** opção **(b)**: os dois **somam**. O item inteiro do modelo (ex.: kit porta, em `un`) continua
  gerando a sua linha, e cada parte com material gera a sua (ex.: vidro em `m²`). A prévia mostra as partes num bloco
  separado para que uma contagem dobrada fique visível antes de aplicar.
- **Caminho:** o código de cada parte vai para a PEÇA (kernel), e a medida sai do desenho publicado, com a mesma geometria
  do 3D (aprovado com "sim").
- **Folha cega ou de vidro é do MODELO, não de regra fixa.** Primeiro o usuário respondeu *"Esquadrias de correr sem parte
  fixa e todos de vidro"*. Quando propus apenas corrigir a regra fixa, ele perguntou *"estamos criando um editor de
  componentes de portas e janelas para criarmos todo tipo que o usuario quiser, entao por que regra fixa?"*. Por isso
  cada folha (e a bandeira) declara o **pano**: cego ou vidro. Sem declaração, vale o padrão corrigido, em que correr
  é sempre vidro.

## Por que

Hoje o modelo de esquadria tem um item só (`esquadria.itemCode`). No orçamento, cada modelo declarado vira uma linha:
`un` conta as peças e `m²` soma a área dos vãos (`gerarLancamentosDeEsquadrias`, `utils/blueprintBudget.ts`). Não há
como orçar o vidro em m², o marco em metro ou a folha à parte, que é como a SINAPI e o fornecedor cotam. A aparência
(hachura e 3D) vem depois e vai ler o mesmo material de cada parte, por isso o código fica gravado já nesta etapa.

## Objetivos

1. No editor de modelos (3b), o modelo de esquadria ganha um **material por parte**: Marco (`CAIXILHO`), Folha
   (`FOLHA`), Vidro (`VIDRO`) e Travessa da bandeira (`TRAVESSA`). O material é escolhido na biblioteca de materiais da
   organização e gravado pelo **código**.
2. O código de cada parte é copiado para a peça ao aplicar o modelo, como já acontece com nome, item, folhas e vidro.
   Isso vale em todos os caminhos que aplicam modelo: painel da esquadria, importação DXF pareada e "atualizar peças"
   da 3b.
3. Ao gerar o orçamento de uma versão publicada, cada parte com código vira uma linha, medida pela geometria das
   partes. A trava de unidade continua: unidade incompatível gera divergência, nunca uma linha.
4. A prévia do orçamento mostra essas linhas num bloco próprio, **"Esquadrias — partes"**.

## Fora deste passo (não-objetivos)

- Hachura e 3D com a aparência do material: são os próximos passos da 3a. Eles vão ler os mesmos códigos gravados aqui.
- Guarda-corpo (gradil, montante): vem na sequência, com desenho próprio depois de olhar a geometria dele.
- Ferragens (fechadura, dobradiça): não são parte desenhada. Ficam no item inteiro.
- Editar o material da parte na peça solta. Uma operação, um lugar: o material da parte se edita no modelo, e a peça
  recebe ao aplicar ou atualizar.

## Anti-objetivos (falharia mesmo "funcionando")

- Orçamento de uma versão já publicada mudar porque alguém editou o cadastro de modelos depois. A linha vem SÓ do
  desenho publicado (procedência do snapshot, RF-121).
- Medida da parte discordar do que o 3D mostra. Uma só geometria.
- Código de parte sem item no catálogo, ou com unidade errada, sumir calado. Sempre divergência.
- Desenhos antigos mudarem de hash.

## Restrições

- Kernel: campo opcional, omitido no canônico quando ausente ou vazio, para que desenhos antigos mantenham o hash.
  Bump para **0.118.0** pela receita conhecida: suíte antes, `build-planta-api-kernel.mjs`, goldens e marcos, e
  `__tests__/plantaApi.test.ts` por último.
- `utils/blueprintFolhas.ts` importa do kernel, então o kernel não pode importar dele. A geometria fica em utils e a
  medida também; o kernel só carrega os códigos.
- Banco: `blueprint_opening_types` ganha a coluna `materiais jsonb NOT NULL DEFAULT '{}'`. A migration é aplicada com
  `npx supabase db query --linked -f`, **nunca `db push`**. **A aprovação deste documento autoriza aplicar essa migration.**
- Padrões de UI do app (campo `h-9 bg-white border-gray-300`, botão desligado diz o motivo, `check-ui-standard.sh`).
- Repositório público: só dados sintéticos nos testes.

## Abordagens consideradas

1. **Código na peça (kernel) + medida pela geometria do 3D, gerada no serviço de orçamento. ESCOLHIDA.** Segue o
   precedente da camada da parede (a peça carrega `itemCode`) e o da armadura e das sub-regiões (medidas a partir do
   `model` dentro do `blueprintBudgetService`).
2. **Código só no cadastro, resolvido pelo nome na hora do orçamento.** Descartada: editar o cadastro mudaria em
   silêncio o orçamento de versão publicada, e a peça com largura própria perderia o vínculo.
3. **Medir as partes dentro de `computeQuantities` (kernel).** Descartada: obrigaria a copiar a geometria das folhas
   para dentro do kernel (a dependência é no sentido contrário), e a cópia passaria a discordar do 3D.

## O desenho

### Kernel (0.118.0)

- **Pano da folha:** `FolhaDaEsquadria.pano?: 'CEGO' | 'VIDRO'` e `BandeiraDaEsquadria.pano?: 'CEGO' | 'VIDRO'`. É
  omitido no canônico quando ausente, então desenhos antigos mantêm o hash. Valor fora dos dois é recusado.
  - `panoDaFolha(kind, folha)`, no kernel, dá o pano em vigor: o declarado; senão, o padrão. O padrão é janela =
    VIDRO, porta ou janela de correr (`sliding`, e a folha `CORRER` de qualquer vão) = VIDRO, folha FIXA = VIDRO, porta
    de abrir e as demais = CEGO.
  - O padrão muda uma coisa no desenho existente: a porta de correr já desenhada passa a aparecer de vidro no 3D (era
    madeira). O hash não muda, porque o padrão não é gravado.
  - O orçamento e o 3D leem o pano só por essa função.

- `type ParteDaEsquadria = 'CAIXILHO' | 'FOLHA' | 'VIDRO' | 'TRAVESSA'`, definido no kernel.
  `MaterialDaPecaDaEsquadria` em `blueprintFolhas.ts` passa a ser esse tipo.
- `Esquadria.materiais?: Partial<Record<ParteDaEsquadria, string>>`, com códigos aparados e sem espaço. Parte ausente
  ou código vazio = sem material.
  - Canônico: o objeto é omitido quando vazio; dentro dele, as chaves vão em ordem fixa.
  - Comandos que gravam `esquadria` (`AddOpening`, `SetOpeningEsquadria`) aceitam e normalizam. Código com espaço é
    recusado com erro legível, como no `validarMaterial`.
- `assinaturaDaEsquadria` inclui os materiais **só quando presentes**: dois P1 com vidros diferentes são dois tipos no
  quadro, e o desenho antigo agrupa como hoje.
- `QuantidadePorEsquadria` (o quadro) ganha `materiais` copiado da peça. É o que `codigosDoQuantitativo` usa para buscar
  os itens no catálogo antes da prévia: a lição do E9.2 é que código fora dessa lista cai em "não encontrado".

### Geometria das partes (utils, uma fonte só)

- O material de cada folha no 3D e na medida passa a ser `panoDaFolha` (CEGO → `FOLHA`, VIDRO → `VIDRO`), em vez da
  regra embutida em `pecas3dDasFolhas` (`!janela && mecanismo !== 'FIXA'`). Isso vale também para as folhas
  telescópicas (3 ou 4 de correr), que eram sempre `FOLHA`. A bandeira segue o pano dela (padrão VIDRO).
- Extrair de `pecas3dDasFolhas` a parte que não depende da parede: os retângulos de cada parte **no plano do vão**
  (`u` ao longo, `v` na altura), com o material. Por exemplo, `retangulosDasPartes(o): { parte, larguraMm, alturaMm }[]`.
  O `pecas3dDasFolhas` passa a montar as caixas 3D a partir disso, sem mudar o resultado (os testes atuais do 3D
  continuam verdes).
- **Abertura sem `configuracao`** (decisão de quem constrói, depois da revisão): **não** usa `configuracaoPadrao`. Hoje o
  3D desenha só o furo quando não há folhas, então medir com o padrão orçaria um caixilho que o desenho não tem. Duas
  defesas:
  - no editor, o modelo com material em alguma parte exige folhas configuradas. O `validarGrupo` ganha o motivo
    "Configure as folhas para orçar as partes";
  - no orçamento, a peça com código de parte e sem folhas (importada antes, vão de passagem, porta de correr embutida)
    gera **divergência**, com a contagem por modelo: "N peça(s) de P1 sem folhas desenhadas — configure as folhas para
    orçar o vidro". Nunca uma linha zerada.
- **Código numa parte que a esquadria não tem** (ex.: Travessa sem bandeira; decisão de quem constrói): o editor só
  oferece as partes que as folhas e a bandeira do modelo produzem. Se ainda assim uma peça tiver medida zero naquela
  parte, ela não entra, sem divergência: não há o que comprar, e a prévia não se enche de avisos sobre algo que o
  usuário não pode corrigir.

### Medida por parte

A unidade do item decide qual medida vale, como hoje:

| Parte | Unidade linear/área | `un` |
|---|---|---|
| Marco (`CAIXILHO`) | **m**: soma do comprimento de batentes, verga, peitoril do quadro e montantes | 1 jogo por esquadria |
| Folha (`FOLHA`) | **m²**: área das folhas cegas | nº de folhas cegas |
| Vidro (`VIDRO`) | **m²**: área dos panos de vidro (folhas de vidro + bandeira) | nº de panos |
| Travessa (`TRAVESSA`) | **m**: comprimento das travessas | nº de travessas |

- Unidade fora dessas → divergência com o texto da trava atual ("…nenhuma linha foi gerada — o número sairia
  plausível e errado"). A equivalência de unidades (`resolverUnidadeDaMedida`) vale como nas outras linhas.
- Só peças da fase **NOVO** entram, como no quadro de esquadrias.

### Orçamento

- `gerarLancamentosDasPartesDeEsquadria(model, itensPorCodigo, ctx, equivalencias)` em `utils/blueprintBudget.ts`,
  chamada no `blueprintBudgetService` junto das outras e somada ao resultado.
- **Uma linha por (parte, código)**, somando todas as esquadrias: "Vidro · VID-6 — 12,40 m²".
  - A memória de cálculo lista a contribuição de cada modelo.
  - Id determinístico `bp:${studyId}:esquadria-parte:${parte}:${codigo}`: regerar substitui em vez de empilhar.
- `group: 'Esquadrias — partes'`: o bloco próprio na prévia.
- A linha do item inteiro do modelo (`gerarLancamentosDeEsquadrias`) não muda (decisão b).

### Cadastro e editor de modelos

- `blueprint_opening_types.materiais jsonb NOT NULL DEFAULT '{}'`, lido e gravado pelo serviço.
- `TipoDeEsquadria.materiais` entra no **comum do grupo** (`ComumDoGrupo`, 3b): vale para todas as variações.
- No `PainelFolhas` (usado no editor de modelos e no painel da peça), cada folha e a bandeira ganham o seletor
  **Pano: Cego / Vidro**, já mostrando o padrão em vigor. Escolher grava `pano` na configuração. Na peça, isso segue a
  regra da 3b: o modelo é o lugar de editar, e o painel da peça mexe na configuração como hoje.
- No editor (`EditorDeModeloDeEsquadria`), dentro de "Comum a todas as variações", entra a seção **"Materiais por parte"**
  com quatro linhas (Marco, Folha, Vidro, Travessa da bandeira). Cada linha tem um `SeletorDeMaterial` filtrado pelas
  unidades que a parte aceita (Marco: m e un; Folha: m² e un; Vidro: m² e un; Travessa: m e un) e "limpar".
- Todo lugar que copia o modelo para a peça passa a copiar `materiais` também:
  - `blueprintAplicarTipoDeEsquadria`;
  - `camposDaAberturaPeloModelo` (DXF);
  - `comandosParaAtualizarPecas` (override da 3b: igual ao antigo segue o novo);
  - `dadosDasVariacoes`.

## O que fica para quem constrói

- O nome exato das funções e onde o seletor de material busca a biblioteca no editor. O `BlueprintEditor` já carrega
  materiais para o `PainelCamadas`; reusar esse estado.
- Os textos de divergência, desde que digam a parte, o código e o que fazer.
- Como a memória de cálculo formata a contribuição por modelo.

## Verificação

- Testes que falham antes:
  - pano: porta de correr de 2 folhas sem declaração mede vidro; folha declarada CEGO numa janela mede folha; o 3D
    pinta pelo pano; o hash do desenho antigo não muda;
  - kernel: os materiais vão para o hash só quando presentes, e o código com espaço é recusado;
  - geometria das partes: porta 80×210 de 1 folha; janela 2 folhas de vidro com bandeira;
  - medida por unidade: m, m², un, e unidade errada gerando divergência;
  - orçamento: duas portas com o mesmo vidro somam numa linha, e o item inteiro continua;
  - editor: escolher o vidro grava em todas as variações;
  - aplicar o modelo copia os materiais.
- Typecheck, `check-ui-standard.sh`, suíte completa, PR com CI todo verde, merge com a guarda e `conferir-producao.sh`.
- No app: modelo com vidro em m², aplicar, publicar a versão, gerar a prévia do orçamento e ver o bloco
  "Esquadrias — partes".
