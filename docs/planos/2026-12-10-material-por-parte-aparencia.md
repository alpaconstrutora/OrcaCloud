# Material por parte da esquadria — 2º passo: aparência (fachada, corte e 3D) (frente 3a)

Data: 10/12/2026. Frente: `material-aparencia`. Passo anterior: `2026-12-09-material-por-parte-orcamento.md` (PR #1011,
ajustes #1012).

## Pedido original

Do pedido de Quantitativos › Componentes: *"Além de cadastro de modelos de componentes também um editor de componentes
do mesmo jeito que o revit tem editor de … família e materiais"*. Para a 3a o usuário fixou a ordem *"comece pelo
orçamento (o código do material de cada parte) depois hachura e 3d"*; o orçamento está no ar. Em 10/12/2026 ele pediu
*"iniciar as próximas etapas"* e decidiu:

- **Onde no 2D:** opção **(b) — fachada e corte**. A planta fica como está.
- **Onde mora a aparência:** caminho **1** — no MATERIAL DA BIBLIOTECA, lido na hora de desenhar. A peça continua
  guardando só o código do material de cada parte (gravado no passo anterior).
- **PDF de uma revisão com a biblioteca de hoje:** opção **(a) — aceitar**. O PDF exportado usa a aparência da
  biblioteca no momento da exportação; o hash do carimbo garante geometria e quantidades, não cores. Sem registro da
  biblioteca no carimbo, na revisão ou no GED.

## Por que

O modelo de esquadria já diz de que material é cada parte (marco, folha, vidro, travessa), mas o desenho ignora: a
fachada mostra um vão branco com as linhas das folhas, o corte mostra um retângulo branco onde atravessa a esquadria, e
o 3D pinta cada parte com uma cor fixa por função (`Blueprint3DViewer.tsx`, `pecasDeEsquadria`). A biblioteca de
materiais tem `cor`, editável em Materiais, que ninguém lê. No Revit o material carrega a aparência e toda família que o
usa a mostra; mudar o material muda todos os desenhos. É isso que se quer aqui.

## Objetivos

1. **O material da biblioteca ganha aparência:** além da `cor` (já existe), uma **hachura** (um dos 9 padrões que o
   desenho já tem, com escala e giro) e uma **opacidade no 3D**. Edita-se na tela Materiais.
2. **Fachada** (tela e PDF): cada parte da esquadria com material é desenhada como retângulo preenchido na cor do
   material, com a hachura dele por cima; as linhas das folhas (símbolo de abertura) continuam por cima de tudo.
3. **Corte** (tela, PDF e DXF): quando o plano de corte atravessa a esquadria, desenha-se o **perfil cortado** — as
   partes que o plano atravessa, no plano (profundidade na parede × altura): marco de verga e peitoril, travessa, a
   faixa do vidro ou da folha cega. Preenchimento e hachura pelo material, como na fachada.
4. **3D:** cada peça da esquadria toma a cor e a opacidade do material da parte.
5. **Mudou o material na biblioteca → todos os desenhos mudam**, sem tocar em peça, modelo ou versão.

## Fora deste passo (não-objetivos)

- **Planta baixa.** Decisão do usuário.
- **Camadas de parede, piso, forro:** continuam com a hachura escolhida na camada. O material da biblioteca NÃO passa a
  decidir a hachura delas neste passo.
- **Guarda-corpo e muro no 3D:** continuam com as cores por tipo de hoje. O guarda-corpo é o próximo passo da 3a.
- **Textura/imagem no 3D, rugosidade, metalicidade:** ficam como hoje por parte.
- **DXF com preenchimento ou hachura:** o DXF continua sem hachura, por regra (`blueprintDxf.ts`, "Não exporta:
  materiais, hachuras…"). Ele ganha só o CONTORNO do perfil cortado.
- **Novos padrões de hachura** (ex.: um "vidro" com reflexo): não. Vidro usa o que o usuário escolher dos 9.
- **Exportação Collada/IFC:** continua com as cores de hoje.

## Anti-objetivos (falharia mesmo "funcionando")

- **Desenho sem material mudar de aparência na fachada ou no 3D.** Parte sem código, código fora da biblioteca, ou
  material sem cor E sem hachura: cai exatamente no desenho de hoje (vão branco + símbolo; cores fixas por função no 3D).
  Cada campo vale sozinho: só cor = preenchido sem hachura; só hachura = hachura sobre o branco do vão.
- **Hash do desenho mudar.** A aparência não entra no modelo nem no kernel; nenhum marco/golden do kernel muda.
- **Tela e PDF divergirem.** Uma função só decide a aparência de uma parte; tela, PDF e 3D chamam a mesma.
- **Perfil do corte discordar do 3D.** O perfil sai de `retangulosDasPartes` — a mesma geometria do 3D e da medida do
  orçamento.
- **Uma hachura densa travar a tela.** Vale o `LIMITE_DE_SEGMENTOS` que `linhasDoPadrao` já impõe.

## Restrições

- Repositório PÚBLICO: testes só com dados sintéticos.
- Sem migration: hachura e opacidade moram em `blueprint_materials.propriedades` (jsonb, já existe).
- Sem bump de kernel.
- Padrão de UI do projeto na tela Materiais (`check-ui-standard.sh`, rótulos sem caixa alta, campo `h-9`, fundo branco +
  `border-gray-300`, botão desligado diz o motivo).
- Merge só com todos os jobs verdes; nunca `supabase db push`.

## Abordagens consideradas

1. **Aparência no material da biblioteca, lida na hora de desenhar** — ESCOLHIDA pelo usuário. Fonte única, muda tudo
   de uma vez, sem kernel. Custo: quem desenha precisa receber a biblioteca; onde ela não chega, cai no desenho de hoje.
2. **Copiar a aparência para a peça** (como o nome do modelo). Desenho autossuficiente, mas mudar a biblioteca não chega
   ao desenho sem "Atualizar peças do modelo", e cada ajuste é bump de kernel + marcos regravados.
3. **Cor por parte no próprio modelo de esquadria.** Mais rápido, mas o mesmo alumínio seria pintado de novo em cada
   modelo — o oposto de um editor de materiais.

## O desenho

### Aparência no material (biblioteca)

- `utils/blueprintMateriais.ts`: `propriedades.hachura?: HachuraDaCamada` (o mesmo tipo e as mesmas faixas de escala e
  giro que a camada usa — `assertHachuraDaCamada` como regra) e `propriedades.opacidadePct?: number` (inteiro 10–100).
  `validarMaterial` recusa hachura inválida e opacidade fora da faixa, com mensagem em português.
- Leitores puros: `hachuraDoMaterial(m): HachuraDaCamada | null` e `opacidadeDoMaterial(m): number | null` (0–1), que
  toleram `propriedades` antiga/sem os campos (devolvem null).
- **Tela Materiais:** no drawer do material, junto da cor: "Hachura" (Nenhuma + os 9 padrões, rótulos de
  `ROTULO_DO_PADRAO_DE_MATERIAL`), "Escala da hachura (%)" e "Giro da hachura (°)" (só aparecem com padrão escolhido), e
  "Opacidade no 3D (%)". Gravar preserva as demais chaves de `propriedades`.

### A aparência de uma parte (uma função, três desenhos)

- Novo `utils/blueprintAparenciaDaParte.ts`:
  `aparenciaDaParte(parte: ParteDaEsquadria, codigo: string | undefined, materiais: ReadonlyMap<string, Material> | undefined): { cor: string | null; hachura: HachuraDaCamada | null; opacidade: number | null; doMaterial: boolean }`.
  - Achou o material pelo código → os campos dele (cada um null se o material não declara).
  - Não achou (sem código, sem biblioteca, código desconhecido) → `doMaterial: false` e tudo null.
  - Quem desenha aplica o seu próprio "de hoje" nos nulls: na fachada, nada (o vão branco); no 3D, a cor/opacidade fixa
    da parte; no corte, o preenchimento neutro (abaixo).
- `materiaisPorCodigo(lista)` monta o mapa uma vez por desenho.

### Fachada

- `utils/blueprintElevation.ts`: `AberturaElevacao` ganha `partes?: { parte; uMin; uMax; vMin; vMax }[]` (as de
  `retangulosDasPartes`, levadas ao plano da fachada com a MESMA conversão de `folhasNaFachada` — dobradiça, sentido do
  eixo, cota do pavimento) e `materiais?: Partial<Record<ParteDaEsquadria, string>>` (cópia dos códigos da peça).
  Ausentes quando a abertura não tem configuração.
- Tela (`ElevationCanvas.tsx`) e PDF (`desenharElevacao` em `utils/blueprintExport.ts`), dentro do vão já pintado de
  branco: para cada parte com `doMaterial` e `cor`, retângulo cheio na cor; com `hachura`, as linhas de
  `linhasDoPadrao` recortadas no retângulo (base 0). Depois as linhas do símbolo, como hoje. Parte sem material: nada
  (fica o branco de hoje).
- Ordem de pintura: vidro e folha cega, depois travessa, depois marco (o marco por cima nas bordas).

### Corte

- Nova função pura `perfilDaEsquadriaNoCorte(o, parede, sNoEixo, trecho)` (perto de `blueprintCorte.ts`, usando
  `retangulosDasPartes`): converte `sNoEixo` para o `u` local da abertura (respeitando `hingeAtStart`), pega as partes
  cujo `[u0, u1]` contém esse `u` e devolve cada uma como retângulo no plano do corte: largura = `espessuraMm` centrada
  em `atravessaMm` (posta dentro do `trecho.uMin…uMax` da parede, com o sinal do lado do corte), altura = `v0…v1` + cota
  do pavimento.
- `ItemCortado.vaos[]` ganha `openingId` e `perfil?: { parte; uMin; uMax; vMin; vMax }[]` e `materiais?`.
- Desenho (tela, PDF): o vão branco de hoje, depois cada retângulo do perfil — cheio na cor do material (ou no **neutro
  de corte**: marco/travessa cinza-escuro, folha cega cinza-médio, vidro azul-claro), hachura do material por cima,
  contorno fino. DXF: só os contornos dos retângulos, na camada das aberturas do corte.
- **Corte oblíquo à parede (chamada minha):** as partes são escolhidas pelo ponto em que o plano cruza o EIXO da parede, e
  o perfil (calculado na espessura da parede) é esticado na largura do `trecho` cortado — a mesma simplificação do vão
  de hoje, que ocupa o trecho inteiro. Interseção exata fica de fora.
- **Aberturas ATRÁS do plano de corte** são vistas, não cortadas: ganham o tratamento da fachada (intencional).
- **Chamada minha:** o perfil aparece em TODO corte que atravessa uma esquadria configurada, com ou sem material — é
  geometria, não aparência. Isso muda cortes existentes (antes: retângulo branco). Aberturas sem configuração e
  `passage` seguem como hoje.

### 3D

- `Blueprint3DViewer.tsx`: `pecasDeEsquadria` passa a carregar o código do material da parte (da `esquadria.materiais`
  da abertura). A cor e a opacidade vêm de `aparenciaDaParte`; null → as de hoje (`#bae6fd`/0,4 no vidro etc.).
  `transparent`/`depthWrite` seguem a opacidade final (< 1 = transparente). Seleção continua azul.

### Como a biblioteca chega

- **De qual organização (chamada minha):** a da ORG DONA DO ESTUDO (`study.organization_id`), não a do seletor do topo.
  A aparência é do desenho; com o seletor em "Todas" ou noutra org, o mesmo estudo não pode mudar de cor, e dois
  materiais de mesmo código em orgs diferentes não podem disputar. O editor carrega essa biblioteca à parte para a
  aparência (o `SeletorDeMaterial` continua com a do seletor, como hoje).
- **Material desativado mantém a aparência (chamada minha):** a busca inclui inativos. Desativar quer dizer "não oferecer
  para escolhas novas", não "apagar a cor das peças que já o usam".

- Props opcionais `materiais?: readonly Material[]` em `ElevationCanvas`, `Blueprint3DViewer` (via `Blueprint3DTab`) e em
  `OpcoesExportacao` (PDF). `BlueprintEditor` passa `biblioteca.materiais` nos três; o serviço de exportação repassa.
- Onde não chega (`TelaUnidades`, `EnviarCorteDaUnidade`, prévia do editor de modelo): desenho de hoje. **Chamada
  minha:** a prévia do editor de modelo (`PreviaDaEsquadria`) recebe os materiais também, porque é onde se escolhe o
  material — ver a cor ali é o retorno imediato da escolha.

## O que fica para quem constrói

- Nome exato dos campos novos na projeção e os cinzas do "neutro de corte" (próximos dos tons de hoje).
- Em que camada DXF vão os contornos do perfil (a das aberturas na vista, se já existe).
- Como a fachada vista "de dentro" espelha as partes — usar a mesma conversão de `folhasNaFachada` resolve.

## Verificação

- Testes puros (falham antes): `aparenciaDaParte` (achou/não achou/sem cor), `validarMaterial` (hachura e opacidade),
  partes na fachada (posição igual à das folhas, dobradiça dos dois lados), `perfilDaEsquadriaNoCorte` (corte no meio
  de uma janela de 2 folhas de correr: marco de verga e de peitoril + duas faixas de vidro nos trilhos; corte fora do
  vão: nada; porta de abrir cega: folha), DXF do corte com os contornos.
- Componentes: Materiais grava hachura/opacidade preservando `propriedades`; `ElevationCanvas`/3D com e sem biblioteca
  (sem = desenho de hoje).
- Typecheck, `check-ui-standard.sh` em `TelaMateriais.tsx`, suíte.
- No app: material "Alumínio branco" com cor, "Vidro" com hachura diagonal e opacidade 30 %, um modelo de janela com os
  dois; fachada, corte pela janela e 3D; mudar a cor do alumínio na biblioteca e ver os três mudarem.
