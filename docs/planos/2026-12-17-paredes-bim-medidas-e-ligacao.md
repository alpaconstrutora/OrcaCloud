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

---

## Ordem e publicação

Fase 1 em 4 PRs (Tarefas 1, 2, 3, 4), cada um com CI verde e merge pela regra fixa; Tarefa 5 antes do merge da Tarefa 2 (é ela que muda número de orçamento). Fase 2 começa só depois da Fase 1 no ar e da escolha da F2-0.
