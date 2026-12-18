# Paredes BIM — medidas pelo corpo real e ligação pela linha de localização

> **Para quem executa:** usar superpowers:subagent-driven-development ou superpowers:executing-plans, tarefa por tarefa. Passos em checkbox (`- [ ]`).

**Objetivo:** as medidas de parede (comprimento, faces, volume, camadas) saem do corpo real recortado nas junções, e as paredes passam a poder se ligar pela LINHA DE LOCALIZAÇÃO (eixo ou face), como no Revit.

**Arquitetura:** Fase 1 cria UMA função de corpo da parede no kernel, construída sobre `mitraDaPonta`/`poligonoDaJuncao` (`utils/blueprintKernel/juncoes.ts`, que o 3D já usa e que não sobrepõe paredes), e faz quantitativo, painel, IFC e DXF lerem dela. A Fase 2 começa por um estudo com decisão do usuário (como achar ambientes quando a ponta para na face) e só depois vira tarefas.

**Tech:** TypeScript 5.8, Vitest, kernel `utils/blueprintKernel/` (versão `blueprint-kernel-ts-0.130.0`), quantitativo `quant-1.31.0`.

**Origem (17/12/2026):** DXF da "Planta 06/12/2026 v2" aberto no AutoCAD. O usuário: *"Fisicamente uma parede termina na face externa na parede que se liga. Da forma que está hoje todas as medidas das paredes ficam erradas"* e *"se nosso objetivo é termos um app BIM e precisamos de precisão das medidas a opção [ligar pela face] parece ser indispensável"*. Referência: Revit — a parede se liga no encontro das linhas de localização (eixo OU face, conforme a parede); depois o programa une as camadas (núcleo com núcleo, acabamento com acabamento); mudar a espessura mantém a linha de localização parada.

Medido no DXF real (179 paredes): comprimento pelo eixo 650,26 m × 621,88 m de face a face (+4,4 %); 164 pontas em T somam 2,25 m² de planta contados duas vezes (≈ 6,3 m³ a 2,80 m); 12 pontas ficaram 25–30 mm fora do eixo da vizinha — faces alinhadas de espessuras diferentes (200/150, 200/140) que não se ligam hoje.

## O que já existe e fica (não refazer)

| Revit | App | Onde |
|---|---|---|
| Linha de localização escolhida ao desenhar | ✅ `Wall.alinhamento` `'EIXO' \| 'ESQUERDA' \| 'DIREITA'` | `model.ts` (campo), `eixoDaParede` geom.ts:696 |
| Espessura muda e a linha de localização fica parada | ✅ `deslocamentoParaManterFace` | model.ts:470, BlueprintEditor.tsx:4621 |
| Ligação no encontro das linhas de localização | ❌ só eixo (decisão de 27/08/2026, model.ts:260) | arrangement.ts:672/750 |
| Corpo recortado face a face | ✅ só no 3D/elevação (`mitraDaPonta`, `poligonoDaJuncao`) | juncoes.ts:257/362 |
| Medidas pelo corpo | ❌ quantitativo usa `wallLength` (eixo) | quantities.ts:1804 |

Já corretos e fora do escopo: área de piso pela face interna (`areaRecuada`, quantities.ts:1280), "livre entre faces" no painel (`faceInternaMm`), cotas da prancha por face.

## Restrições globais

- Coordenada em mm INTEIRO (`assertIntegerMm`, model.ts:6810) — polígono de corpo é DERIVADO, pode ter fração, mas nunca vai para o payload canônico.
- Nada de geometria derivada no payload canônico: o hash do modelo NÃO muda na Fase 1 (mesmo `KERNEL_VERSION`).
- Mudança de número no quantitativo = bump `quant-1.31.0 → quant-1.32.0` com a entrada de histórico no objeto (padrão de quantities.ts:179-235) e os pinos de teste atualizados.
- Repositório público: nada do Garden nem de DXF real em `__tests__`; prova em caso real fica em `C:/tmp`.
- Nome de camada DXF ≤ 31, `[A-Z0-9$_-]` (trava `blueprintDxfNomesDeCamada.test.ts`).
- Parede curva (`arco`) e cortina de vidro ficam com a medida de hoje na Fase 1 (o corpo de arco não usa `mitraDaPonta`) — declarado na cobertura.
- Texto de tela em português, sem caixa alta; `check-ui-standard.sh` nos `.tsx` tocados.

## Decisões que este plano fixa

1. **Comprimento da parede = área do corpo ÷ espessura.** É o comprimento que, vezes espessura e altura, dá o volume real. Canto em L de espessuras iguais: igual ao eixo (a mitra divide o quadrado do canto). T: eixo − meia espessura da hospedeira. Ponta livre: igual ao eixo. O comprimento pelo eixo continua existindo (`comprimentoEixoM`) — é o que se edita.
2. **Duas faces medidas separadamente** (`faceEsquerdaMm`, `faceDireitaMm`, relativas a `a → b`). Reboco/pintura de cada lado saem da sua face, não de "uma face × 2".
3. **Miolo de junção de 3+ pontas** (`poligonoDaJuncao`) entra no volume, dividido IGUALMENTE entre as paredes de MAIOR espessura que chegam ao vértice. Sem isso, o "T de eixo partilhado" (dois trechos colineares + ramo) perderia massa.
4. **Camada:** área de face de cada camada = comprimento da reta paralela ao eixo no meio daquela camada, recortada pela mitra (interpolação linear entre as duas faces pela posição da camada — a mesma do 3D, Blueprint3DViewer.tsx:546), × altura − vãos − cedido.
4b. **Cruzamento em X** (duas paredes que se atravessam no meio do vão, nenhuma cortada ali — achado na planta real: 0,31 m² contados duas vezes): a mais FINA é a interrompida e perde a faixa `t_outra/|sen θ|` nas duas faces; espessuras iguais, cada uma perde metade. Ponta que morre dentro do corpo da outra continua sendo T (mitra), não cruzamento.
5. **DXF:** o contorno é o corpo de cada parede + miolos; arestas compartilhadas por dois corpos não são desenhadas (sai a silhueta unida). Os retângulos de hoje vão para `PLANTA-PAREDES-CORPO`, criada desligada (cor negativa no R12).

## Foco de revisão (entradas que os testes da tarefa dona precisam cobrir)

1. T com espessuras diferentes (ramo 200 numa hospedeira 150) — volume total = área da união × altura, sem sobra nem buraco. → Tarefa 1.
2. Canto agudo (< 30°) — a mitra bate no teto `MITRA_MAX`; o comprimento não pode ficar negativo nem maior que eixo + 4·meia. → Tarefa 1.
3. Parede curta presa entre duas outras (comprimento de eixo ≤ soma das meias espessuras) — corpo degenerado: área ≥ 0, sem `NaN`. → Tarefa 1.
4. Porta perto do encontro, com o vão invadindo a parte recortada da face — área líquida da face nunca negativa. → Tarefa 3.
5. Estudo antigo republicado — linha de orçamento ligada por `uid` mantém o dono e só muda o número. → Tarefa 3.

---

## FASE 1 — medidas pelo corpo real (sem mudar a ligação)

### Tarefa 1: corpo da parede no kernel

**Arquivos:**
- Criar: `utils/blueprintKernel/corpoDaParede.ts`
- Modificar: `utils/blueprintKernel/index.ts` (reexportar)
- Teste: `__tests__/blueprintCorpoDaParede.test.ts`

**Interfaces — produz:**
```ts
export interface CorpoDaParede {
  wallId: ObjectId;
  /** Contorno em planta, anti-horário, já recortado pelas mitras das duas pontas. */
  poligono: Point[];
  areaPlantaMm2: number;
  /** areaPlantaMm2 / thicknessMm (decisão 1). */
  comprimentoMm: number;
  faceEsquerdaMm: number;   // lado +rot90(a→b)
  faceDireitaMm: number;
  /** Parte dos miolos de 3+ pontas atribuída a esta parede (decisão 3), mm². */
  mioloMm2: number;
}
export function corpoDaParede(walls: Wall[], wall: Wall): CorpoDaParede;
export function corposDoNivel(model: BlueprintModel, levelId: ObjectId): Map<ObjectId, CorpoDaParede>;
export function faceDaCamadaMm(corpo: CorpoDaParede, wall: Wall, indiceCamada: number): number; // decisão 4
```

- [ ] **Passo 1: testes que falham** — em `blueprintCorpoDaParede.test.ts`, montando com `applyBatch(emptyModel(), AddLevel + AddWall…)`:
  - `L 150/150 de 4000 e 3000 de eixo: comprimentos 4000 e 3000; faces 4075/3925 e 3075/2925; soma das áreas = área da união (4075×150 + 2925×150)`.
  - `T: ramo 150 de 2000 até o eixo de hospedeira 200 de 6000 → ramo comprimento 1900, hospedeira 6000; soma das áreas = 6000×200 + 1900×150`.
  - `T de espessura maior que a hospedeira: ramo 200 em hospedeira 150 → ramo 2000 − 75 = 1925`.
  - `T de eixo partilhado (hospedeira em dois trechos colineares + ramo): miolo inteiro nos dois trechos de maior espessura, metade em cada; soma de (área + miolo) = área da união`.
  - `ponta livre: corpo = retângulo, comprimento = wallLength`.
  - `canto de 20°: comprimento finito, ≤ eixo + 4·meia espessura, sem NaN`.
  - `parede de 120 entre duas de 200 (eixo 120): área ≥ 0, sem NaN`.
  - `faceDaCamadaMm: parede 4 camadas (25/140/10/25) num L — a camada do meio fica entre as duas faces, interpolada pela posição`.
- [ ] **Passo 2:** `npx vitest run __tests__/blueprintCorpoDaParede.test.ts` → FALHA (módulo não existe).
- [ ] **Passo 3:** implementar. O polígono são as 4 retas de face deslocadas de `±thicknessMm/2`, cortadas nas pontas pelos avanços de `mitraDaPonta(walls, wall, 'a'|'b')`; `walls` recortado ao nível. Miolo: para cada vértice com `poligonoDaJuncao(...) !== null`, a área vai para as paredes de maior `thicknessMm` do leque (`pontasNaJuncao`), dividida igualmente. Parede com `arco` ou `cortina`: devolver o retângulo de `wallLength` (medida de hoje).
- [ ] **Passo 4:** rodar o teste → PASSA. Rodar também `npx vitest run __tests__/blueprintJuncoes.test.ts` (não pode mudar).
- [ ] **Passo 5:** commit `feat(kernel): corpo da parede recortado nas junções (base das medidas)`.

**Resultado da Tarefa 1 na planta real de 06/12 (179 paredes, 17/12/2026):** soma pelo eixo 111,95 m² de planta; soma dos corpos + miolos 109,51 m²; área da UNIÃO (grade de 10 mm) 109,33 m². Contagem dupla: 2,63 m² → 0,18 m². O resto vem todo de encontros DESALINHADOS (pontas a 25 mm uma da outra — paredes alinhadas pela face, de espessuras diferentes, que hoje não se ligam), cada ponta com o seu miolo. É o caso da Fase 2; não se remenda aqui.

### Tarefa 2: quantitativo pelo corpo (quant-1.32.0)

**Arquivos:**
- Modificar: `utils/blueprintKernel/quantities.ts` (paredes ~1803-1880, totais ~2078, perímetros ~2141/2173, `POLITICA_PADRAO.version` :236)
- Modificar: os 18 testes que fixam `quant-1.31.0` (achar com `grep -rl "quant-1.31.0" __tests__`)
- Teste: `__tests__/blueprintQuantidadePeloCorpo.test.ts`

**Interfaces — consome:** `corposDoNivel`, `faceDaCamadaMm` (Tarefa 1). **Produz** em `QuantidadeParede`:
```ts
comprimentoM: number;          // agora = corpo.comprimentoMm / 1000
comprimentoEixoM: number;      // novo: wallLength / 1000
faceEsquerdaM: number; faceDireitaM: number;               // novos
areaFaceEsquerdaLiquidaM2: number; areaFaceDireitaLiquidaM2: number; // novos
// areaFaceBrutaM2 / areaFaceLiquidaM2 seguem = comprimento × altura (média das faces), p/ não quebrar consumidores
// volumeM3 = (areaPlanta + miolo) × altura − vãos × espessura − cedido
```
E `QuantidadeCamada.areaFaceM2` = `faceDaCamadaMm × altura − vãos − cedido` (decisão 4).

- [ ] **Passo 1: testes que falham:**
  - `L 150: comprimentoM 4,0 e 3,0 (= eixo); faceEsquerdaM 4,075 / faceDireitaM 3,925; volume total = união × altura`.
  - `T: ramo comprimentoM = 1,9 (era 2,0); totais.volumeAlvenariaM3 cai exatamente 0,1 × 0,15 × altura`.
  - `porta de 800 a 50 mm do canto: areaFace*LiquidaM2 ≥ 0 nas duas faces`.
  - `versão = 'quant-1.32.0'`.
  - `uid da parede igual antes e depois — a linha de orçamento continua da mesma parede` (estudo com de-para ligado; só o número muda).
  - Ambiente: `rodapé derivado e revestimento derivado medem pelo perímetro da FACE INTERNA (mesma conta de areaRecuada para o perímetro), não por s.perimeterMm`.
- [ ] **Passo 2:** rodar → FALHA.
- [ ] **Passo 3:** implementar; função auxiliar `perimetroRecuadoMm(ring, paredes)` ao lado de `areaRecuada` (mesma premissa: recuo de t/2 por aresta e correção de canto). Entrada de histórico: `// quant-1.32.0 (17/12/2026): parede medida pelo CORPO recortado nas junções — comprimento = área/espessura, faces separadas, miolo de 3+ pontas no volume, camada pela reta da camada; rodapé e revestimento derivados pela face interna. Pedido: "Fisicamente uma parede termina na face … da forma que está hoje todas as medidas das paredes ficam erradas".` Atualizar os pinos `quant-1.31.0`.
- [ ] **Passo 4:** rodar o novo teste + `npx vitest run blueprintQuantities blueprintVolumeEFace blueprintRodape blueprintAcabamentos blueprintAreaUtilNasSaidas` → PASSA (onde o número mudou por causa da regra nova, o teste muda COM comentário dizendo o porquê; nenhum teste muda sem a conta escrita ao lado).
- [ ] **Passo 5:** commit `fix(quantitativo): parede medida pelo corpo real (quant-1.32.0)`.

### Tarefa 3: orçamento, painel e IFC leem as medidas novas

**Arquivos:**
- Modificar: `utils/blueprintBudget.ts` (~908-927: `AREA_PAREDE_DUAS_FACES` = esquerda + direita líquidas; `AREA_PAREDE_UMA_FACE` segue `areaFaceLiquidaM2`)
- Modificar: `components/blueprint/PainelParedeSelecionada.tsx` (~563/638): mostrar "Comprimento (eixo)" editável como hoje + "Comprimento real", "Face esquerda", "Face direita" só leitura, valor no padrão de campo (nunca cinza)
- Modificar: `utils/blueprintIfc.ts` (`Qto_WallBaseQuantities` ~1543): `Length` = comprimento real; acrescentar `GrossSideArea`, `NetSideArea`, `GrossVolume`, `NetVolume` do quantitativo
- Teste: `__tests__/blueprintBudget*.test.ts` existente, `__tests__/components/PainelParedeSelecionada*.test.tsx`, `__tests__/blueprintIfc.test.ts`

- [ ] **Passo 1: testes que falham:** duas faces = soma das faces (L assimétrico dá ≠ 2 × uma face); painel mostra "Comprimento real 1,90 m" no ramo do T; IFC do T tem `IFCQUANTITYLENGTH('Length',$,$,1.9…)` e `NetVolume`.
- [ ] **Passo 2:** rodar → FALHA. **Passo 3:** implementar. **Passo 4:** rodar → PASSA; `bash scripts/check-ui-standard.sh components/blueprint/PainelParedeSelecionada.tsx` → 0.
- [ ] **Passo 5:** commit `feat(planta): painel, orçamento e IFC com o comprimento real e as duas faces`.

### Tarefa 4: DXF com a silhueta unida

**Arquivos:**
- Modificar: `utils/blueprintDxf.ts` (`retanguloDaParede` :464-486, `juntasDasCamadas` ~500, constante nova `PAREDES_CORPO: 'PLANTA-PAREDES-CORPO'`, texto de cobertura :1611)
- Teste: `__tests__/blueprintDxfSilhuetaDasParedes.test.ts`

- [ ] **Passo 1: testes que falham:** `L e T: PLANTA-PAREDES não tem aresta interna entre dois corpos (nenhum segmento aparece em dois corpos)`; `T 200/150: nenhum ponto de PLANTA-PAREDES fica além da face de trás da hospedeira (o ramo não atravessa)`; `PLANTA-PAREDES-CORPO existe e sai desligada (62 negativo)`; cobertura diz "contorno unido".
- [ ] **Passo 2:** FALHA. **Passo 3:** implementar — segmentos de todos os corpos + miolos do nível; remover os que aparecem duas vezes (com tolerância de 0,5 mm); escrever o resto como LINE/POLYLINE em `PLANTA-PAREDES`.
- [ ] **Passo 4:** PASSA + `blueprintDxfNomesDeCamada.test.ts`. **Prova no AutoCAD:** exportar o DXF de um estudo e abrir no AutoCAD 2024 desta máquina pelo `accoreconsole` (memória `reference_accoreconsole_conferir_dxf_dwg`), contando entidades; o script termina com `(setvar "FILEDIA" 1)`.
- [ ] **Passo 5:** commit `feat(dxf): paredes como silhueta unida; retângulos numa camada desligada`.

### Tarefa 5: conferência no caso real (Garden) e publicação

- [ ] Rodar o quantitativo antigo × novo no estudo Garden (script em `C:/tmp`, fora do repo): comprimento total, volume, faces, nº de paredes cujo número mudou. Esperado na ordem do DXF medido: comprimento −3 a −5 %, volume menor nos T.
- [ ] Mostrar a tabela ao usuário ANTES do merge, com a nota do que muda em orçamentos já ligados.
- [ ] Suíte: `npx vitest run --changed origin/main`, `npx vitest run Guard guard`, tsc com `--max-old-space-size=12288`; PR; merge pela regra fixa; `conferir-producao.sh`.

---

## FASE 2 — ligação pela linha de localização (Revit)

O que impede hoje: o arranjo planar (`buildArrangement`, arrangement.ts:724) acha ambientes pelos EIXOS e exige ponta a ≤ 5 mm do eixo da vizinha; ponta na face vira vértice solto e o ambiente some. Vários reparos levam a ponta ao eixo (`encostosSemJuncao` :1132, `cantosEncostados` :1215, `extensoesAteEncontrar` :1350, `acabarJuncoes` do DXF, `comandosDeConexao`).

### Tarefa F2-0: estudo de como achar ambientes com ligação pela face (decisão do usuário)

Duas abordagens, medidas nas plantas reais (Garden + `C:/D/ORÇACLOUD/referencias-dxf`), sem mexer no app:

- **A — arranjo sobre as linhas de localização:** o arranjo recebe a linha de localização de cada parede em vez do eixo. Simples, mas o anel do ambiente mistura eixo e face quando as paredes foram desenhadas de jeitos diferentes, e `areaRecuada` (que recua t/2 de cada aresta) deixa de valer.
- **B — ambientes pelos vazios entre os corpos (como o "room bounding" do Revit):** o arranjo recebe as FACES dos corpos (Tarefa 1) + separadores/limites; o ambiente nasce já na face interna. Não depende de vértice coincidir — ponta na face, faces alinhadas de espessuras diferentes e T pela face fecham sozinhos. Muda o significado de `Space.ring` (passa a ser face interna) → bump de kernel e revisão de todos os consumidores do anel.

Entregável: tabela por planta — nº de ambientes e área de cada um hoje × A × B; casos que só B fecha (as 12 pontas de 25–30 mm do Garden). **Para aqui e pede a escolha ao usuário.** As tarefas F2-1…F2-n (ferramentas que param a ponta na linha de localização, reparos que deixam de puxar ao eixo, importador DXF ligando pela face, espessura que mantém a ligação na face) são escritas depois da escolha, num adendo a este plano.

## ADENDO — Fase 2 pela opção B (escolha do usuário em 17/12/2026)

**O que o estudo F2-0 mediu (Garden, "Planta 06/12/2026", 784 ambientes em 8 pavimentos):** 1481 das 1488 paredes não têm `alinhamento` (são EIXO), então a opção A não muda nada nos dados de hoje. A B — arranjo sobre a silhueta dos corpos (paredes + guarda-corpos) e separadores — acha **784 de 784** ambientes, cada um no mesmo lugar que hoje. Para isso, o separador desenhado a até 5 mm da face é levado à linha dela; sem isso, sobram 14, que são um canto da Torre B × 7 andares, onde o separador está a 0,5–1,5 mm da face. A diferença na área útil por ambiente fica em mediana 0, p90 0,016 m² e máximo 0,075 m²; no total, 6425,63 → 6424,14 m². Tempo: ~33 ms por pavimento. Num caso mínimo (sala 4 × 3 m, paredes de 150 mm, uma ponta 25 ou 75 mm antes do eixo), hoje dá 0 ambientes e a B dá 1, com 10,9725 m².

**Decisão de desenho deste adendo — o anel de eixo fica, e o vazio entra ao lado dele.** A F2-0 previa que `Space.ring` passasse a ser a face interna. O mapa dos consumidores mudou isso: ~650 usos de `.ring` em ~110 arquivos leem o anel como EIXO. Alguns exemplos:
- `areaRecuada`;
- `aberturasDoAmbiente` e `ladoSemParede`, por colinearidade exata com o eixo;
- `paredeDoLado`, com 5 mm;
- privativa NBR 12721 (`blueprintUnidades.ts:444`, eixo + meia parede externa);
- IFC `GrossFloorArea`, planilha, orçamento, API, hash canônico e id posicional.

Por isso o adendo faz assim:
- **Quem decide que ambiente existe e onde é o vazio** (B).
- `Space.ring` passa a ser **derivado do vazio**: cada lado é levado da face até o eixo da parede que o limita, sem deslocamento no separador e até o eixo do guarda-corpo no guarda-corpo. Com isso, os 110 arquivos e o hash não mudam para o ambiente que já fechava.
- O vazio vira um campo novo, `Space.vazio`. Ele não entra no payload canônico, porque é recalculado na leitura (`canonical.ts:3246`), como o anel.
- As medidas de face (área útil, rodapé, revestimento, vãos) passam a ler o vazio. O eixo continua sendo o que é de eixo: privativa NBR, área de eixo, `GrossFloorArea`.

### Restrições do adendo

- `Space.vazio` NUNCA vai para o payload canônico nem para o hash; `Space.ring` mantém o significado (eixo).
- Ambiente que já fecha hoje: anel derivado com os vértices IGUAIS aos de 0.130.0 (critério de aceite no caso real, F2-1). Se não forem iguais, parar e mostrar ao usuário.
- Tolerância do separador na face = `DEFAULT_TOLERANCE_MM` (5 mm, units.ts:978), a mesma do arranjo de hoje.
- Pilar solto no meio da sala continua sem partir o ambiente e sem virar buraco (decisão do kernel 0.9.0). Ele só entra como corpo quando a pegada toca o corpo de uma parede (o caso de hoje de `pontesEstruturais`).
- Cada tarefa = um PR, com CI verde e merge pela regra fixa. Antes do merge, a tabela antes × depois no Garden é mostrada ao usuário sempre que algum número muda (F2-1, F2-2).

### Tarefa F2-1: ambientes pelos vazios entre os corpos (kernel 0.131.0)

**Arquivos:**
- `utils/blueprintKernel/arrangement.ts`: `segmentosDoNivel` passa a devolver a silhueta e os separadores, e `buildArrangement` passa a descartar a face dentro de corpo e a derivar o anel de eixo.
- `utils/blueprintKernel/corpoDaParede.ts`: novas `corposDoArranjo` e `silhuetaDosCorpos`; `silhuetaDasParedes` passa a chamar `silhuetaDosCorpos`.
- `model.ts`: `Space.vazio`.
- `units.ts`: `KERNEL_VERSION` 0.131.0.
- Teste novo: `__tests__/blueprintAmbientePeloVazio.test.ts`.

**Interfaces (produz):**
- `corposDoArranjo(model, levelId): CorpoDoArranjo[]`, com `{ poligono: Point[]; origem: OrigemDoLado }`, onde `OrigemDoLado = { tipo: 'PAREDE'; wallId } | { tipo: 'GUARDA_CORPO'; id } | { tipo: 'PILAR'; id } | { tipo: 'LIMITE'; boundaryId }`.
- `silhuetaDosCorpos(corpos): (TrechoDeContorno & { origem: OrigemDoLado })[]`.
- `Space.vazio?: { ring: Point[]; holes: Point[][]; origens: OrigemDoLado[] }`, com `origens[i]` = origem do lado `ring[i] → ring[i+1]`, e as origens dos furos em seguida, na mesma ordem.

**Passos:**
- [ ] Escrever os testes (todos com a conta ao lado do número):
  - sala 4×3 m, paredes de 150 fechadas no eixo → 1 ambiente, `ring` = o de 0.130.0, área do `vazio` 3,85 × 2,85 = 10,9725 m²;
  - ponta 25 e 75 mm antes do eixo → 1 ambiente (hoje 0), `ring` = retângulo de eixo 4 × 3;
  - ponta 76 mm antes (1 mm além da face) → 0 ambientes, porque é vão de verdade;
  - T de espessuras 200/150 com faces alinhadas e ponta na face → fecha;
  - separador a 1,5 mm da face → mesmo resultado que com ele exato na face;
  - separador puxado até o eixo (trecho dentro do corpo, como grava `blueprintSeparadorNaParede`) → nenhum ambiente dentro do corpo;
  - pilar solto no meio → sem furo, mesma área sem ele; parede cortada por pilar → mesma área de antes do corte;
  - varanda em U fechada por guarda-corpo → fecha;
  - sala com parede diagonal → `ring` igual ao de 0.130.0 vértice a vértice.
- [ ] Rodar e ver falhar.
- [ ] Implementar:
  - Corpos e silhueta.
  - Separadores projetados na silhueta: ponta a ≤ 5 mm vai para o ponto mais próximo da linha.
  - Arranjo dos segmentos, descartando a face cujo ponto interior (`interiorPoint`) cai em algum corpo.
  - Anel de eixo: cada lado se desloca para fora pela distância da face ao eixo da origem (0 no LIMITE); lados vizinhos colineares se fundem; cruzar as retas vizinhas dá os vértices. O vértice a ≤ 0,5 mm de uma ponta ou cruzamento de eixos vira esse ponto exato.
  - Furo derivado com área ≤ 0 (parede solta numa sala) é descartado, como hoje.
  - Memória do arranjo pela assinatura da ENTRADA (paredes com espessura, guarda-corpos, limites, peças), calculada antes da silhueta.
- [ ] Rodar os testes novos, `npx vitest run arrangement Arranjo Ambiente Guard guard` e a suíte afetada (`--changed origin/main`); `tsc` sem erro. Subir a versão nos testes que a fixam e regenerar o bundle da planta-api.
- [ ] Caso real (script em C:/tmp, fora do repo):
  - 784 de 784 ambientes, e quantos anéis com vértices iguais aos de hoje (esperado: todos);
  - `recomputeSpaces` a frio e depois de 1 comando, hoje × novo;
  - quantos ambientes passam a existir no Garden e nas 3 plantas de `referencias-dxf`.
  Mostrar ao usuário antes do merge.

**Como a F2-1 ficou (implementada em 17/12/2026, diferenças em relação ao texto acima):**
- **Anel de eixo pelo arranjo de sempre, não derivado.** 450 dos 784 anéis do Garden têm vértices colineares, nos pontos onde outra parede encosta pelo lado de fora, e nenhum anel derivado do vazio os reproduz. Por isso os dois arranjos rodam:
  - o vazio que cai em UM ambiente de eixo herda o anel dele intacto;
  - só o ambiente que apenas o vazio fecha (ou o de eixo que o vazio parte em dois) ganha anel derivado.
  - Garden: 784 de 784 idênticos, `payload.spaces` idêntico. Plantas de `referencias-dxf`: 45/23/41/138 idênticos, nenhum novo.
- **Toda ponte de hoje vira corpo:** em linha, até o pilar e do guarda-corpo, cada uma como retângulo da sua espessura. O pilar nunca é corpo, só as pontes dele, e o pilar solto continua sem furo.
- **Vão ≤ 5 mm na face fecha**, pelo mesmo encaixe de vértices do arranjo de hoje; 10 mm não fecha.
- **"Dentro de corpo" considera também a faixa reta de cada parede.** Duas paredes iguais sobrepostas (o grupo espelhado) deixavam frestas de 0,005 m² na mitra.
- **`vazio.origens` passou para a F2-2**, onde é usado.
- **Ambiente de eixo sem vazio** (lascas de 0,00–0,01 m² que os corpos cobrem, nos DXF crus) fica sem `vazio`.
- **Desempenho:** a junção recebe só as paredes vizinhas (grade) e a união também usa grade, e os resultados são idênticos aos de antes. Com isso:
  - Garden, 1 parede mudada: 11 → 25 ms;
  - planta de 792 paredes: 61 → 116 ms.

### Tarefa F2-2: medidas pelo vazio (quant-1.34.0)

**Arquivos:**
- `utils/blueprintKernel/quantities.ts`: `areaUtilDoAmbiente`, área de piso em `computeQuantities`, `ladosRecuados` → `ladosDoVazio`, `aberturasDoAmbiente` e `ladoSemParede` pela origem.
- `utils/blueprintRodape.ts` e `utils/blueprintRevestimento.ts`.
- Os que medem área útil com `areaRecuada(sp.ring)` por conta própria:
  - blueprintAvaliacao.ts:172, blueprintGerador.ts:1476, blueprintConferenciaDoPrograma.ts:160, blueprintDepartamentos.ts:136, blueprintNbr5410.ts:153/232, blueprintPontosEletricosDoNivel.ts:111, blueprintPotenciaPadrao.ts:126, blueprintRegras.ts:690/731 e blueprintCargaTermica.ts:210 — passam a chamar `areaUtilDoAmbiente`;
  - quem não descontava furo passa a descontar.

**Interfaces:**
- `ladosDoVazio(space): LadoRecuado[]` (mesmo tipo de hoje, `{a, b, comprimentoMm}`), só os lados de origem PAREDE.
- `aberturasDoAmbiente(space, model)` = aberturas das paredes cujo `wallId` aparece em `vazio.origens` (mesmo pavimento).
- `ladoSemParede` = origem ≠ PAREDE.
- Sem `vazio` (modelo antigo em teste) → cai no caminho de hoje.

**Passos:**
- [ ] Testes (conta ao lado):
  - sala 4×3 → área útil 10,9725 m², rodapé 2 × (3,85 + 2,85) − porta;
  - porta numa parede limitada só pela face → descontada do rodapé (hoje não, por colinearidade com o eixo);
  - furo descontado em todos os consumidores trocados;
  - números dos testes existentes que mudam, cada um com a conta.
- [ ] Ver falhar → implementar → passar; `tsc`; `--changed`; `Guard guard`.
- [ ] Tabela antes × depois por ambiente no Garden (área útil, rodapé, revestimento) mostrada ao usuário antes do merge.

**Como a F2-2 ficou (implementada em 17/12/2026, diferenças em relação ao texto acima):**
- A origem de cada lado mora em `Space.vazio.origens` (`OrigemDoLado`: PAREDE com id, PAREDE `null` = miolo de junção, GUARDA_CORPO, LIMITE), calculada no arranjo por uma sonda 1 mm para fora do lado. Fica fora do payload canônico; os goldens do kernel não mudaram, então o kernel segue 0.131.0.
- "Lado com material" é tudo o que não é LIMITE: o guarda-corpo continua recebendo rodapé, como já recebia.
- Os vãos de um lado são achados pela POSIÇÃO: a parede cuja face corre sobre o lado (paralela, a meia espessura do eixo, ±2 mm). Assim o lado que passa por duas paredes alinhadas pega os vãos das duas, e o vão na parte da parede que dá para o vizinho fica de fora. `vaosDoVazio` devolve cada vão com a largura que cai no ambiente, e é isso que se desconta de rodapé e revestimento (a porta na ponta da parede, metade atrás de cada cômodo, desconta metade de cada um; a porta na parede solta no meio da sala desconta dos dois lados).
- Rodapé e revestimento derivados e os geradores andam pelos lados do vazio, furos incluídos (a parede solta e o núcleo levam rodapé).
- Garden (784 ambientes): área útil total 6425,63 → 6424,14 m² (119 mudam, nenhum acima de 5 %). Rodapé total 5988 → 7529 m. Duas causas: (1) a regra antiga descontava 2615 vãos (2915 m), mais que o dobro do que existe (611 vãos de piso, 670 m: o máximo dos dois lados é 1340 m); a nova desconta 1229 (1329 m). (2) Os 95 ambientes com rodapé ZERO, cercados por separadores desenhados na face das paredes, passam a ter rodapé onde há parede atrás. Os 67 que descem são os de anel de eixo torto (lado que vai e volta), medidos agora pelo vazio.
- Prédio automático: a área útil antiga ficava maior onde o anel de eixo saía torto em 3 mm (o recuo só valia para o lado exatamente alinhado à parede). O vazio corrige isso, e a NBR 5410 pede menos pontos: R4 798 → 777 terminais, e menos eletroduto cruzando porta nos prédios maiores.

### Tarefa F2-3: saídas pelo vazio

**Arquivos:** `utils/blueprintIfc.ts:3204` (`emitirAmbiente`: `IfcSpace` extrudado do `vazio.ring`, como o Revit exporta o room no limite; `GrossFloorArea` segue o eixo, `NetFloorArea` = útil) e `utils/blueprintDxf.ts:1134` (polilinha AMBIENTES = `vazio.ring`). A prancha e o canvas continuam pintando `ring`, porque o preenchimento fica escondido sob a parede.

- [ ] Testes: IFC da sala 4×3 com `IfcSpace` de 3850 × 2850; DXF com a polilinha AMBIENTES nos mesmos cantos.
- [ ] Ver falhar → implementar → passar.
- [ ] Abrir o DXF real no accoreconsole (cópia, FILEDIA 1 no fim).

### Tarefa F2-4: ferramentas e reparos param na linha de localização

Com a F2-1, a ponta na face já fecha o ambiente; levar ao eixo deixa de ser necessário. Muda:
- `utils/blueprintSeparadorNaParede.ts`: o traço fica onde o ímã o pôs, na face, e não ganha mais o prolongamento até o eixo.
- `encostosSemJuncao`, `cantosEncostados` e `extensoesAteEncontrar` (arrangement.ts:1132/1215/1350, Revisão de pontas e diagnóstico do editor): a ponta que já está dentro do corpo da vizinha deixa de ser apontada. A extensão vai até a LINHA DE LOCALIZAÇÃO do alvo: o eixo para `EIXO`, ou a face escolhida em `alinhamento`.
- `utils/blueprintEstenderAteFace.ts`: sai o aviso de que a face não fecha o ambiente; o atalho "até o eixo" fica só para quem quer.
- `utils/dxfParaKernel.ts` (`encostarNasFaces`, P2.34): a ponta importada fica na face, onde o DXF a desenhou.
- Ferramenta de desenho: o ímã na parede vizinha prende a ponta na linha de localização dela.

- [ ] Testes por item:
  - separador de face a face divide a sala sem trecho dentro da parede;
  - ponta na face não aparece na revisão;
  - extensão até a face de uma parede `ESQUERDA`;
  - DXF com T pela face → mesma quantidade de ambientes e comprimento pelo corpo igual ao de antes.
- [ ] `npx vitest run __tests__/dxfPlantasReais.test.ts` (só nesta máquina): mesmos ambientes nas 3 plantas.

**Como a F2-4a ficou (17/12/2026). A F2-4 saiu em dois PRs: F2-4a (separador, revisão de pontas, textos do estender) e F2-4b (importador DXF, que pede as 3 plantas reais):**
- Separador (`trechosDoSeparador`): o traço sai sempre num trecho só. Cada ponta que cai a até 50 mm de um corpo de parede (eixo ± t/2, que passa t/2 da ponta) vai para a FACE: a ponta curta avança até ela, e a que entrou no corpo (no eixo, por exemplo) recua até ela. A ponta solta no meio do cômodo e a parede paralela ao traço não mexem. Some a ligação pelo eixo e o corte em L em dois trechos.
- Revisão de pontas: só aparece o reparo que MUDA O CORPO. `reparoMudaOCorpo` compara a área das peças de corpo das paredes num raio de 3 m antes e depois do movimento, e aceita a partir de 50 mm². Medido num T (hospedeira de 200 mm, ramo de 150 mm), com a ponta do ramo em y = 0, 60 e 100: dois ambientes e o mesmo volume nos três casos, por isso nenhum é apontado. Com a ponta em 103 mm, sobra um vão de 3 mm e o ambiente não fecha, então a extensão é apontada. No L de 150 mm, com as pontas em 3960/40, o volume é igual ao do L no eixo e o canto não é apontado. Com as pontas em 3925/75, a quina de fora fica vazia (−0,063 m³) e o canto é apontado.
- `extensoesAteEncontrar` leva a ponta até a linha de localização do alvo: o eixo, ou a face de `alinhamento` (DIREITA/ESQUERDA).
- Estender até a face: o botão "até o eixo" continua, com o título dizendo que a medida sai igual.
- Ímã da ferramenta de desenho: não precisou de código, porque `encaixeGeometrico` já prende nas faces.
- Garden: a revisão aponta 0 encostos, 0 cantos e 10 extensões, antes e depois, com as mesmas 10 (vãos reais de 770 a 1086 mm). Todas as paredes estão no EIXO e nenhuma ponta para na face. A mudança só aparece em plantas desenhadas pela face e nos traços novos de separador; os separadores já gravados não mudam.
- Complemento (mesmo dia): `pontasSoltasDoNivel` (Revisão de pontas, círculos âmbar, detector de vãos, Juntar paralelas) contava como solta toda ponta de grau 1 no grafo de eixos, e a ponta na face, que a F2-4a deixa onde está, aparecia como solta. Agora a sonda olha 1 mm além da ponta: se ali há corpo de uma parede que CRUZA (não paralela, ângulo ≥ 15°), a ponta está ligada. A paralela sobreposta continua solta, porque o corpo soma duas vezes. Garden: 96 soltas antes e depois, a mesma lista; 11 → 27 ms nos 20 pavimentos.
- Importador DXF (a F2-4b do plano) NÃO mudou. A ponta na face e a ponta no eixo dão o mesmo corpo e os mesmos ambientes, e as etapas depois do encosto (`fecharCantos`, rabicho, `contarPontasSoltas`) contam pelo eixo. Deixar a ponta na face faria `fecharCantos` tomá-la por solta e juntá-la num canto com outra ponta a até 300 mm. Decisão com o usuário.

### Tarefa F2-5: mudar a espessura mantém a ligação na face

Parede que encolhe abre vão na ponta da vizinha que morria na face dela; parede que engrossa só sobrepõe, e a união resolve isso.

**Arquivo:** o comando de troca de espessura em `commands.ts`, junto de `deslocamentoParaManterFace` (BlueprintEditor.tsx:4621). Regra: as pontas de outras paredes do mesmo pavimento que estavam na face que se move (≤ 5 mm, dentro da extensão da parede) andam com ela, na direção da própria parede.

- [ ] Testes:
  - T, B morrendo na face de A; A de 150 → 100 `EIXO` → a ponta de B anda 25 mm, a sala segue fechada e o corpo de B fica 25 mm mais longo;
  - A `ESQUERDA` → a face traçada não anda e B não se mexe se estiver nela.
- [ ] Ver falhar → implementar → passar.

**Como a F2-5 ficou (17/12/2026, kernel 0.133.0):**
- A regra mora no kernel. `faceOndeAPontaMorre` decide qual ponta conta como "na face":
  - fica a ±5 mm da face e fora da faixa do eixo;
  - cai dentro da extensão da hospedeira;
  - cruza com ela (não é paralela);
  - a outra ponta da parede fica do mesmo lado, fora do corpo.
- `pontaNaFaceNova` leva a ponta até a face nova pela reta da própria parede.
- Quem usa a regra:
  - `SetThickness` e `SetWallLayers`, antes de gravar a espessura nova;
  - `pontasDeslocadas`, ou seja, `TranslateEntities` com `manterJuncoes` e a prévia do arraste no canvas. A ponta presa só pela face vai para a face nova e não puxa a ponta da hospedeira a canto nenhum.
- O lote do editor numa parede traçada pela face (espessura + translação do eixo) dá certo sem código no editor: a face traçada fica e a ponta nela não se mexe; a outra face anda a diferença inteira e leva a ponta junto.
- Separadores na face andam junto.
- Na ponta `a`, as aberturas ficam no mesmo lugar do mundo (o offset compensa). Se alguma sairia da parede, essa ponta fica onde está.
- A faceta de parede curva não anda pela ponta.
- O arraste sem `manterJuncoes` continua sendo o MOVE do CAD.
- Nenhum golden, marco ou plantaApi muda com a string antiga (7 arquivos, 23 testes); a versão sobe só pelo hash.

### Pontos de revisão (sem teste nas tarefas acima, mais prováveis de morder primeiro)

1. Separador entre 5 e 20 mm da face: cria uma faixa fina, como hoje a 5–20 mm do eixo. O comportamento é igual ao de hoje, mas vale olhar no Garden se aparece alguma.
2. Pavimento cópia: a memória do arranjo pela entrada tem de reaproveitar o tipo, como hoje. Medir no Garden (16 andares) que o comando não ficou mais lento.
3. Parede curva ou poligonal (se houver no modelo): corpo e silhueta precisam cobrir o mesmo formato do 3D.
4. Etiqueta (`aplicarEtiquetas`) por ponto no `ring`: com o anel de eixo derivado igual ao de hoje, nada muda. Para o ambiente NOVO (que só a B fecha), a etiqueta continua por ponto.
5. Diff entre versões (`blueprintDiff.ts:225`) pela chave do anel: estável enquanto o anel derivado for igual.

### Ordem

F2-1 → F2-2 → F2-3 → F2-4 → F2-5, um PR cada. F2-1 e F2-2 param para o usuário ver a tabela do Garden antes do merge.

---

## Ordem e publicação

Fase 1 em 4 PRs (Tarefas 1, 2, 3, 4), cada um com CI verde e merge pela regra fixa; Tarefa 5 antes do merge da Tarefa 2 (é ela que muda número de orçamento). Fase 2 começa só depois da Fase 1 no ar e da escolha da F2-0.
