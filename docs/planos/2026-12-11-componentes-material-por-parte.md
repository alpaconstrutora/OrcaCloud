# Móveis, louças e escadas com material por parte — frente 3c, entrega 2 (11/12/2026)

## Pedido original

> "Além de cadastro de modelos de componentes também um editor de componentes do mesmo jeito que o revit tem editor
> de … família e materiais"

A entrega 1 da 3c (PR #1016, no ar desde 11/12/2026) deu aos móveis, louças e escadas modelo com variações, editor com
prévia, tipo "Outro" e item de orçamento. Desenho da entrega 1: `docs/planos/2026-12-11-componentes-com-modelo.md`.
Esta é a **entrega 2**: o material de cada parte, com cor e hachura, e a escada no orçamento por parte.

Decisões do usuário:

- **(11/12, na entrega 1)** Entrega 2 = material por parte com cor e hachura: louça (corpo, assento), bancada (tampo,
  cuba), móvel (caixa, frente), escada (degrau, espelho, corrimão), e a escada no orçamento por parte.
- **(11/12, nesta conversa) O corrimão NÃO entra no modelo de escada.** Corrimão continua sendo o guarda-corpo do
  tipo corrimão, que já tem peças, material, 3D e orçamento por metro. Motivos aceitos: uma operação, um lugar; evita
  orçar o mesmo metro duas vezes; a escada encostada na parede e a aberta pedem corrimões diferentes, e o guarda-corpo
  desenhado cobre os dois. Fica como ideia futura um botão "Lançar corrimão" no painel da escada, que criaria o
  guarda-corpo no lugar. **Não entra agora.**
- **(11/12, nesta conversa) Móveis e louças:** no 3D, as fatias do modelo pronto ganham a cor da parte; peça sem
  modelo 3D (caixa) é pintada inteira pela parte principal. Na planta, a peça é preenchida com a cor e a hachura da
  parte principal. A escada: material do degrau e do espelho, 3D separando piso de espelho, planta pintando os degraus.
- **(11/12) Onde se edita:** só no editor de modelos. A peça recebe os materiais ao aplicar o modelo e ao "atualizar
  as peças", como na esquadria.

## Como é hoje (levantado em origin/main, 11/12/2026)

- **3D do componente** (`components/blueprint/Blueprint3DViewer.tsx`): tipo com modelo pronto (`utils/blueprintModelos3d.ts`,
  `MODELOS_3D`, Kenney CC0) carrega o `.glb` e só ajusta escala e posição (`encaixeDoModelo`) — a cor é a do arquivo.
  Tipo sem modelo (climatização, TANQUE, OUTRO) e peça sugerida viram uma caixa com cor fixa por família (LOUCA
  `#f8fafc`, ARMARIO `#b08968`, …).
- **Os `.glb` já vêm partidos.** Pedaços (mesh) e fatias de material por tipo:

  | Tipo | Fatias de material | Pedaços |
  |---|---|---|
  | VASO | carpetWhite, metalLight, metalDark, _defaultMat (o `cover` é `_defaultMat`) | toilet, **cover** |
  | LAVATORIO | _defaultMat (o corpo: 182 triângulos), metalLight, carpetWhite (2) | bathroomSink |
  | BOX | carpetWhite, metalDark, glass, metal | shower, doorLeft, doorRight |
  | BANCADA | wood, metal, metalDark, metalLight, woodDark, _defaultMat — tampo e cuba **não** são fatias separadas | kitchenSink, **door** |
  | BANCADA_SECA | metal, wood, woodDark | kitchenCabinet, **door** |
  | ARMARIO | wood, metal | bookcaseClosedDoors, **doorLeft, doorRight** |
  | CRIADO | wood, metal | cabinetBedDrawer, **door, drawer** |
  | ESCRIVANINHA | wood, metal | desk, **drawer** |
  | ESTANTE, RACK, MESA_JANTAR, CADEIRA | wood | um só |
  | CAMA_CASAL | carpetWhite, wood, metal, carpet | bedDouble, cover, pillow… |
  | SOFA | carpet, wood | loungeSofa |
  | GELADEIRA, FOGAO, MAQUINA | metais, vidro | corpo + porta |

- **Planta do componente** (`BlueprintCanvas.tsx` ~8330): polígono da caixa preenchido com cor chapada (técnica:
  `COR_COMPONENTE_FUNDO`; humanizada: cor da família), e por cima os traços de `linhasDoMobiliario`
  (`utils/blueprintSimbolosMobiliario.ts`), a mesma função do PDF técnico, do humanizado e da miniatura. Sem hachura.
- **Escada:** 3D numa só `BufferGeometry` (`geometriaDaEscada`, um prisma por fatia, cor `#94a3b8`); planta com fundo
  `COR_ESCADA_FUNDO` e uma linha por degrau. Medidas em `QuantidadeEscada` (`quantities.ts`): `degraus`, `larguraM`,
  `pisoM`, `espelhoM`, `comprimentoInclinadoM`, `areaPlantaM2`. Orçamento só pelas medidas genéricas `DEGRAUS` (UN) e
  `AREA_ESCADA` (M2), sem `itemCode` nem partes.
- **Aparência do material** (molde a seguir): `utils/blueprintMateriais.ts` (`hachuraDoMaterial`, `opacidadeDoMaterial`,
  `indicePorCodigo`), `utils/blueprintAparenciaDaParte.ts` (esquadria: `aparenciaDaParte`, `corDaPeca3d`,
  `pinturasDasPartes`) e `aparenciaDaPeca` do guarda-corpo. O editor passa `bibliotecaDaAparencia.porCodigo` ao 3D e
  ao canvas. O editor de esquadria escolhe material por parte com `SeletorDeMaterial`.
- **Orçamento por parte** (molde): `gerarLancamentosDasPartesDeEsquadria` (`utils/blueprintBudget.ts`) — código da parte
  na peça, medida do desenho publicado, unidade errada ou código fora do catálogo vira divergência.

## Objetivos

1. **Partes dos móveis e louças.** Cada tipo de componente com modelo 3D (e o Outro) tem uma lista fixa de partes,
   declarada numa tabela só (`PARTES_DO_COMPONENTE`, por tipo). Conjunto não tem partes (os filhos têm). As partes:
   - `CORPO` (louça e equipamento: o corpo; móveis: a caixa/estrutura) — a **principal** de todo tipo;
   - `FRENTE` (portas e gavetas: pedaços `door*`, `drawer*`);
   - `ASSENTO` (o pedaço `cover` do vaso);
   - `TAMPO` e `CUBA` (bancada).
   Rótulo por tipo (ex.: no armário, `CORPO` se chama "Caixa"). Tipo de climatização: só `CORPO`.
   Cada tipo declara também **qual parte pinta a planta** (`parteEmPlanta`): `CORPO` por padrão; na bancada, `TAMPO`
   (é o que se vê de cima). *Decisão minha, depois da revisão do desenho.*
2. **Editor:** o editor de modelo de componente (entrega 1) ganha um bloco "Materiais" com um `SeletorDeMaterial` por
   parte do tipo de base. A prévia 3D e a de planta mostram as cores ao vivo. O editor de escada ganha "Degrau" e
   "Espelho" (rampa: só "Piso").
3. **Peça:** os códigos vão para a peça (kernel) ao aplicar o modelo, no lote "aplicar às N" e no "atualizar as peças".
4. **3D:** cada fatia do `.glb` que pertence a uma parte com material ganha a cor (e a opacidade) do material; metal
   e vidro que não são parte (torneira, puxador, ferragem) ficam como estão. Caixa (sem modelo, ou peça sugerida):
   cor da parte principal. Sem material: tudo como hoje.
5. **Planta:** com material na parte principal, o polígono da peça é preenchido com a cor dele e a hachura dele por
   cima, embaixo dos traços do símbolo — na tela, no PDF técnico, no humanizado e na miniatura (uma função só).
6. **Escada:** 3D com o piso dos degraus e o espelho em superfícies separadas, cada uma com a cor do seu material;
   planta com o fundo da escada na cor e hachura do degrau.
7. **Orçamento da escada por parte** (desenho publicado):
   - Degrau: `UN` → nº de degraus; `M2` → **área em planta da escada** (`areaPlantaM2`: degraus **e patamar**, que o
     3D e a planta também pintam com o material do degrau; rampa: comprimento inclinado × largura);
     `M` → degraus × largura. *Decisão minha: o patamar pintado de granito tem de estar orçado.*
   - Espelho: `M2` → degraus × largura × espelho; `M` → degraus × largura; `UN` → degraus. Rampa não tem espelho.
   - Outra unidade, ou código fora do catálogo → divergência, nunca linha. Bloco próprio na prévia, "Escadas — partes".
   - As linhas por parte **somam** com as medidas genéricas de hoje (`DEGRAUS`, `AREA_ESCADA`) — a mesma regra que o
     usuário escolheu para a esquadria (item inteiro + partes somam). O bloco próprio deixa a soma à vista antes de
     aplicar. *Decisão minha, pela coerência com a esquadria.*

## Não-objetivos

- Corrimão da escada (decisão acima).
- Orçar as partes dos móveis e louças. O item inteiro da entrega 1 segue sendo a linha deles; as partes são aparência.
- Fachada e corte dos móveis com material.
- Textura (imagem) no 3D, trocar os modelos Kenney, ou editar o material da parte na peça solta (uma operação, um lugar).
- Guarda-corpo, muro e vaga no editor comum.

## Anti-objetivos (falharia mesmo "funcionando")

- Desenho antigo mudar de hash: o campo novo é opcional e omitido quando vazio.
- Orçamento de versão publicada mudar porque o cadastro foi editado depois: a linha vem só do desenho publicado.
- Código de parte sem item no catálogo ou com unidade errada sumir calado.
- A cor da parte "vazar" para a torneira, o puxador ou o vidro (o vaso inteiro bege porque o assento é bege).
- Peça sem material ficar diferente de hoje.

## Restrições

- Kernel: `Componente.materiais?` e `Escada.materiais?` (`Partial<Record<Parte, string>>`, códigos aparados, sem
  espaço, chaves em ordem fixa no canônico, objeto omitido quando vazio). Parte que o tipo não tem é recusada (erro
  legível). Trocar o tipo do componente tira os materiais (como a entrega 1 tira o modelo e o item). Na escada,
  trocar escada ↔ rampa **guarda** o material do espelho e a rampa só o ignora — a mesma regra do `alvoEspelhoMm`
  (ir e voltar de tipo não apaga o que o usuário ajustou). *Decisão minha.* Bump para **0.121.0**
  pela receita: suíte antes, `build-planta-api-kernel.mjs`, goldens e marcos, `plantaApi.test` por último.
- Cadastro: os modelos de componente e escada são linhas de `blueprint_element_types` com `propriedades jsonb` — os
  materiais vão em `propriedades.materiais`. **Sem migration.**
- `codigosDoQuantitativo`/resolução de itens precisa receber os códigos das partes da escada (lição E9.2: código fora
  da lista cai em "não encontrado").
- Padrões de UI (campo `h-9 bg-white border-gray-300`, botão desligado diz o motivo, `check-ui-standard.sh`).
- Repositório público: só dados sintéticos nos testes.

## Abordagens consideradas

1. **Pintar as fatias do modelo pronto pela parte (ESCOLHIDA).** A tabela por tipo diz qual pedaço/fatia é qual parte;
   o 3D troca só a cor dessas. Mantém os modelos bons que já existem; o custo é a tabela, que precisa ser conferida
   olhando o 3D.
2. **Gerar a peça por partes (caixas paramétricas).** Pinta tudo com exatidão, mas troca modelos bons por blocos e
   refaz o 3D de todos os tipos. Descartada.
3. **Material só para orçamento/lista, cor única.** Não atende "cor e hachura por parte". Descartada.

Para o corrimão: (a) desenhado junto com a escada, (b) seguir no guarda-corpo. Escolhida **(b)** (ver decisões).

## O desenho

### Partes (utils, uma fonte só)

- `utils/blueprintPartesDoComponente.ts`:
  - `type ParteDoComponente = 'CORPO' | 'FRENTE' | 'ASSENTO' | 'TAMPO' | 'CUBA'` (o tipo mora no kernel, que valida).
  - `PARTES_DO_COMPONENTE: Record<TipoDeComponente, readonly { parte, rotulo }[]>` — conjunto: `[]`; todo outro tipo
    começa por `CORPO`.
  - `parteDaFatia(tipoId, nomeDoPedaco, nomeDaFatia): ParteDoComponente | null` — a regra de cada `.glb`. Regra-base
    (decisão minha, a conferir no 3D de cada tipo): pedaço `door*`/`drawer*` → `FRENTE`; `cover` do vaso → `ASSENTO`;
    nos demais pedaços, as fatias "de corpo" (`wood`, `woodDark`, `carpetWhite`, `carpet`) → `CORPO`; metal e vidro →
    `null` (não pinta). Bancada: `TAMPO` e `CUBA` são fatias a identificar olhando o `kitchenSink`; o que não for tampo
    nem cuba fica `CORPO`/`FRENTE`. Os corpos de louça são `_defaultMat` (lavatório, `cover` do vaso): a regra-base
    trata `_defaultMat` como fatia de corpo.
  - **Bancada (tampo × cuba):** o `kitchenSink.glb` é um pedaço só e a cuba divide o metal com a torneira. Decisão minha:
    as duas partes ficam (o usuário as pediu) e o 3D separa **pela geometria** — faces voltadas para cima no nível do
    tampo = `TAMPO`; faces de metal abaixo desse nível = `CUBA`; o resto segue a regra-base. Conferir no 3D; se a
    torneira cair na cuba, aceita-se (as duas são metal) e o caso vai para o relatório.
  - `aparenciaDaParteDoComponente(parte, codigo, porCodigo)` no molde de `aparenciaDaParte` (cor, opacidade, hachura).
- `type ParteDaEscada = 'DEGRAU' | 'ESPELHO'`, no kernel.

### Kernel (0.121.0)

- Campos, validação e canônico como nas Restrições. `AddComponente`/`SetComponenteProps` e `AddEscada`/`SetEscadaProps`
  aceitam `materiais` (`null` limpa). Rampa aceita e guarda `ESPELHO`; o 3D, a planta e o orçamento o ignoram.
- Assinatura/quadro: o Quantitativo › Componentes não muda nesta entrega (o modelo já diferencia).

### Aplicar e atualizar

- `camposDoComponente`/campos da escada (entrega 1) passam a levar `materiais` do modelo; o "atualizar as peças"
  segue a mesma regra dos outros campos (o que a peça mudou à mão, não; o resto, sim — `seguir`).

### Editor

- Bloco "Materiais" no comum, abaixo do item de orçamento: uma linha por parte do tipo de base (`SeletorDeMaterial`,
  biblioteca da organização, opção "Sem material"). Trocar o tipo de base ao criar limpa os materiais de partes que o
  novo tipo não tem. As prévias recebem `porCodigo`.

### 3D

- `ModeloGltf`: depois de clonar a cena, percorre os pedaços; para cada fatia com `parteDaFatia ≠ null` e material
  nessa parte, troca o `material` por um clone com a cor/opacidade da aparência (clone, nunca o material
  compartilhado do cache do `.glb`). Sem material → nada muda.
- Caixa: cor da aparência de `CORPO` quando houver; senão a de hoje.
- Escada: `geometriaDaEscada` passa a devolver duas geometrias — topos (piso) e laterais (espelho e lados) — cada uma
  num mesh com a cor do seu material, ou `#94a3b8` sem material.

### Planta

- Uma função `pinturaDoComponenteEmPlanta(c, porCodigo)` → `{ fundo, hachura } | null`, usada pelo canvas e pelos PDFs
  antes dos traços de `linhasDoMobiliario`. A hachura usa `linhasDoPadrao` recortada ao polígono da peça.
- Escada: mesmo esquema com o material do `DEGRAU` sobre o contorno (degraus e patamar).

### Orçamento

- `gerarLancamentosDasPartesDaEscada(model, itens, ctx)` no molde de `gerarLancamentosDasPartesDeEsquadria`: agrupa
  por (parte, código), mede pelas regras do objetivo 7 a partir de `QuantidadeEscada`, id estável
  `bp:${studyId}:escada-parte:${parte}:${code}`, memória de cálculo com as variáveis. Bloco "Escadas — partes".
- `codigosDasPartesDaEscada(model)` entra na resolução de itens do serviço.

## O que fica para quem constrói

- A tabela `parteDaFatia` de cada tipo: conferir no 3D, tipo a tipo, que a cor cai no lugar certo (sobretudo bancada e
  cama). Tipo cuja fatia não dá para separar fica só com `CORPO`.
- Rótulos das partes por tipo.
- A cor da escada sem material e o recorte da hachura no polígono.

## Pedido de 12/12/2026 — os pequenos adiados da entrega 2

Pergunta minha, ao fechar a entrega 2 (PR #1033): *"o degrau em unidade ou em metro conta os espelhos (16), não os pisos
(15). […] Quer que passe a contar os pisos?"* Resposta do usuário (sessão 474ee34d, 12/12/2026):

> sim
> sobre os Pequenos que deixou para depois, pretende fazer em que momento?

O usuário já tinha delegado o momento ("os pequenos adiados decida voce o melhor momento para ataca-los"). Decisão minha:
agora, numa frente só (`3c-pequenos`), um PR.

| # | O que muda | Como sei que terminou |
|---|---|---|
| 1 | Degrau em `UN`/`M` conta os PISOS (espelhos − 1; o topo do último espelho é o piso de cima — `medirEscada`). Espelho segue contando espelhos. | `blueprintBudgetPartesDaEscada.test.ts`: 16 espelhos → 15 un, 15 × 1,20 m ✅ |
| 2 | Escada e rampa no mesmo código de degrau, item em un/m: a escada orça; a rampa vira divergência só dela (antes a linha inteira caía). | mesmo arquivo, 2 casos (un e m²) ✅ |
| 3 | Modelo do cadastro com parte que o tipo não tem: aplicar ignora a parte (antes o kernel recusava o comando). Usa o `materiaisDasPartes` que já existia. | `blueprintAplicarModelo.test.ts`, componente e escada ✅ |
| 4 | 3D: os materiais clonados da pintura são liberados (`dispose`) ao repintar ou desmontar a peça. | `blueprint3dPartes.test.ts`: `pinturaDoGltf` devolve só os clones ✅ |
| 5 | Box: o vidro da porta tinge e segue transparente quando o material não declara opacidade; opacidade declarada vale. | `blueprint3dPartes.test.ts` ✅ |
| 6 | Máquina: a Frente pinta o aro de `metal` da `washerDoor` (498 triângulos; o `_defaultMat` são 4). O vidro da escotilha não pinta. | `blueprintPartesDoComponente.test.ts` ✅ |
| 7 | `GRUPOS_EM_BLOCO_PROPRIO` sai do meio dos imports do `PainelOrcamento`. | leitura do arquivo ✅ |

## Pedido de 12/12/2026 (2) — vidro e contador da rampa

Sessão 474ee34d, 12/12/2026, depois do PR #1036:

> implementar:
> 1. Um vidro cuja transparência venha da textura, e não da opacidade, ficaria opaco ao ser pintado. Os arquivos 3D que usamos hoje não têm esse caso. Sempre vidro com transparencia (real)
> 2. No painel de orçamento, a divergência da rampa entra no contador de "linhas recusadas", mesmo quando a linha da escada foi gerada.

| # | O que muda | Como sei que terminou |
|---|---|---|
| 1 | Vidro é sempre vidro: a fatia transparente no arquivo é tingida e nunca fica mais opaca que a do arquivo, nem com 100% declarado (revoga o "100% declarado fica opaco" do PR #1036). `transparent` segue o original, então o alfa da textura (BLEND com opacity 1) não some. A opacidade declarada só vale se deixa o vidro mais transparente. Fora do vidro nada muda. | `blueprint3dPartes.test.ts`: 0,5 → 0,5 com 100%; 0,3 com 30%; textura (1, transparent) mantida ✅ |
| 2 | A divergência da rampa (`parcial: true`) sai do contador "linha(s) recusada(s)" e vai para um aviso âmbar "linha(s) gerada(s) com parte de fora". | `PainelOrcamento.test.tsx`, 2 casos ✅; `blueprintBudgetPartesDaEscada.test.ts` (`parcial`) ✅ |
