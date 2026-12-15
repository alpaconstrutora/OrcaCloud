# Planta — lote pela topografia, "substituir o lote?" em todo caminho e ponto de origem comum nas importações

## Pedido original (14/12/2026, literal)

> "o lote fica no pavimento e sua respectiva elevacão que ele foi inserido. Como é gerado o lote e terreno atualmente?"

> "no garden muro e lote foi importado com a planta."

> "somente grave que divisa do lote e muro quanto importando com a planta herda a elevacão do pavimento importado."

> "outra maneira de criar o lote é importado do empreendimemto. verifique"

> "das duas maneiras e o usuário escolhe.
> Mas nào elimina as outras maneiras de criar lote.
> A segundo importate é atraves da importação (dwg por exemplo), pois traz o contorno exato do terreno.
> Quando ja existir um lote criado e o usuário importe ou crie outro de alguma o app deve perguntar se ele quer substituir o lote existente.
>
> importante também, e o primeiro mais importante é o lote criado atraves de topografica, pois alem do contorno exato também traz a elevação exata.
> implementar uma forma de inserir um ponto de origem ou um ponto que o usuário escolher para que uma importação caixa na mesma coordenada que a outra"

Respostas do usuário às perguntas do plano (14/12):
- Cota do lote pela topografia → **"Ponto que eu escolher"** (vértice ou RN; sugestão o meio da frente).
- Muros ao substituir o lote → **"Pergunta junto"** (opção "Substituir e apagar também os N muros", não é o padrão).

## Contexto

O usuário definiu a regra do lote (14/12/2026). As fontes, em ordem de importância:

1. **Topografia** — a mais importante. O arquivo do topógrafo traz o contorno exato **e a elevação exata**.
2. **Importação** (DWG/DXF etc.) — traz o contorno exato.
3. **Empreendimento** — pelas duas formas que já existem, à escolha do usuário:
   - o botão "Criar lote pela ficha";
   - o passo "Lote" de "Construir pelo Empreendimento".
4. **As demais continuam** — ferramenta Terreno, Digitar, Mapa, traço do PDF e Linha → Terreno.

Duas exigências novas:
- **Lote existente:** quando já existe lote e o usuário cria ou importa outro por **qualquer** caminho, o app **pergunta se quer substituir**.
- **Ponto de origem:** um ponto de origem, ou um ponto escolhido pelo usuário, **para uma importação cair na mesma coordenada que outra**.

Regra já gravada na memória: o lote e o muro ficam no pavimento em que foram inseridos e herdam a elevação dele.

**Decisões do usuário (14/12):**
- **Cota do lote pela topografia:** o usuário escolhe um ponto do levantamento (vértice ou RN; sugestão: o meio da frente). A cota desse ponto = elevação do pavimento em que o lote entra. As outras cotas ficam guardadas, relativas a ela.
- **Muros ao substituir:** a mesma pergunta oferece "Substituir e apagar também os N muros". Não é o padrão.

**O que o código faz hoje (mapeado em 14/12):**
- **Detecção do lote existente: três critérios diferentes.**
  - Em todo o estudo: Digitar, Mapa, ficha.
  - Só no pavimento ativo: DXF, Collada, PDF, Linha, Construir.
  - Nenhum: ferramenta Terreno.
- **Reações quando já existe lote:**
  - **Pergunta:** Digitar, DXF/Collada, PDF e Linha. O DXF e o Collada substituem sem perguntar quando falta o provedor de confirmação (`&& confirmar`).
  - **Recusa:** o Mapa.
  - **Esconde a opção:** topografia e botão da ficha.
  - **Dá erro:** o passo Construir ("O estudo já tem divisas de lote…").
  - **Soma lados sem avisar:** ferramenta Terreno.
  - **No kernel:** `DuplicateLevel` e colar copiam as divisas do lote, criando um segundo lote calado.
  - Textos de pergunta: três variantes.
- **Topografia → lote** (`lancarLoteDoArquivo`, `BlueprintEditor.tsx:2372`):
  - já cria o anel a partir do polígono do arquivo, dos pontos com código de divisa ou da envoltória;
  - perde a **cota**, o **nome do vértice** (M1…) e o código;
  - não amarra a cota ao desenho. `Georreferencia.elevacaoM` exige latitude/longitude, e o levantamento local não tem.
  - Os pontos com cota ficam fora do kernel (`blueprint_study_levantamento`).
- **Importações não têm origem comum.**
  - O DXF usa a ancoragem padrão `ORIGEM`: o canto mínimo do **que entra** vai para (0,0). Esse canto muda com camadas, região e lote, por isso duas importações do mesmo CAD não coincidem. É a provável causa do Térreo × lote do Garden; hipótese, não verificada.
  - O `dx, dy` só fica guardado na prancha de fundo.
  - `Georreferencia.projetada` (E/N/CRS) existe, mas nenhum importador usa.

## Onde trabalhar e convivência

- **Frente nova:** `scripts/nova-frente.sh planta-lote-origem`.
  - Plano versionado em `docs/planos/2026-12-14-lote-topografia-e-origem.md`, com a seção Estado e o pedido literal.
  - Ler `orçacloud-saas/CLAUDE.md` antes.
  - Preservar CRLF.
- **Outra sessão mexe na Planta** (kernel 0.126.0 hoje):
  - checar `gh pr list` e os commits recentes do main antes de cada fase;
  - a fase de kernel (L0) sai **sozinha e pequena**;
  - rebase e CI de novo se o main andar;
  - porta própria;
  - não editar `conferencias.json`;
  - sem `git stash`.
- **Sem migration de banco:** tudo é payload do kernel ou tabela que já existe.
- **Testes:** só com dados sintéticos (repo público). **Não mexer no Garden** (o usuário disse: só para teste).
- **Merge:** feito por mim, com todos os jobs verdes e o main parado. Conferir em produção depois.

## Fases (um PR por fase)

### L0 — Kernel 0.127.0: origem do projeto, cota do vértice, sem lote duplicado

Em `utils/blueprintKernel/` (`model.ts`, `commands.ts`, `canonical.ts`, `units.ts`), seguindo o padrão de `georreferencia`/`SetGeorreferencia`:

1. **`BlueprintModel.origemDoProjeto?`**
   - Campos: `{ xM, yM, sistema: 'LOCAL' | 'UTM', crs?, cotaM?, definidaPor }`.
   - É a coordenada **do arquivo**, em metros, que corresponde ao (0,0) do desenho, mais a cota absoluta do zero.
   - Comando `SetOrigemDoProjeto` (validação numérica; `null` apaga).
   - Entra no hash, como a georreferência. Com sistema UTM, grava também `georreferencia.projetada` no mesmo lote de comandos, quando houver georreferência.
2. **`VerticeDoTerreno.cotaM?`**
   - Cota do vértice no sistema do levantamento.
   - Não reaproveitar `altitudeM`: ela é elipsoidal, do SIGEF.
   - `SetVerticeDoTerreno` passa a aceitar `cotaM`.
3. **Sem duplicação calada do lote:** `DuplicateLevel` (`commands.ts:6049`) e `DuplicateEntities` (colar, `:6170`) deixam de copiar divisas `kind: 'TERRENO'`. A propagação por tipo já exclui (`:7208`).
4. **Cota do zero do desenho:** `cotaZeroDoTerrenoM` (`BlueprintEditor.tsx:5703`) passa a ler `origemDoProjeto.cotaM`. Ordem: essa cota, depois `georreferencia.elevacaoM`, depois a média do terreno.
5. **Entregas junto:** versão do kernel, leitura de payload antigo (campos ausentes), regerar `supabase/functions/planta-api/kernel.bundle.mjs` e testes do hash (o payload sem os campos novos mantém o hash).

### L1 — Um lote por estudo: "Substituir o lote?" em todo caminho

- **Novo `utils/blueprintSubstituirLote.ts` (puro):**
  - `loteDoEstudo(model)` → `{ levelId, divisas, fechado, muros }` | null, olhando o estudo inteiro;
  - `comandosParaApagarLote(model, { muros })`: `DeleteBoundary` de todas as `TERRENO`, `RemoverVerticeDoTerreno` de todos os vértices e, opcionalmente, `DeleteMuro` dos muros do pavimento do lote antigo.
  - Extrair o bloco `apagar` de `comandosDoLote` (`utils/blueprintLoteDigitado.ts:521`) e o de `comandosDoTerreno` (`utils/blueprintLoteDeLinhas.ts:289`) para cá, para os dois usarem.
- **Uma pergunta só**, helper `perguntarSubstituirLote(escolher, lote)` usando `useEscolha` (§14, nunca o diálogo nativo):
  - **Título:** "Substituir o lote atual?"
  - **Texto:** diz onde está o lote atual ("em Torre A · Pavimento 1") e o que sai (divisas, medidas de escritura, nomes e cotas dos vértices).
  - **Opções:**
    - "Substituir o lote";
    - "Substituir e apagar também os N muros", só quando houver muros;
    - na Linha → Terreno, também "Juntar ao lote atual", que continua existindo.
  - Cancelar não faz nada.
- **Ligar em todos os caminhos:**
  - **Ferramenta Terreno:** pergunta ao armar se já houver lote **fechado**. Lote aberto no mesmo pavimento continua sendo desenhado.
  - **Digitar:** sai a caixinha "Substituir o lote atual", entra a pergunta única. O modo editar continua sem pergunta.
  - **Mapa do lote:** deixa de recusar e pergunta.
  - **Traço do PDF, Linha → Terreno, DXF/DWG e Collada:** passam a olhar o estudo inteiro. Sem provedor de confirmação, **não** substitui.
  - **Topografia:** a opção deixa de sumir e pergunta.
  - **Ficha:** o botão "Criar lote pela ficha" aparece também com lote existente e pergunta.
  - **Construir, passo Lote:** pergunta em vez de dar erro.
- **O lote novo** entra no pavimento ativo, na elevação dele, inclusive quando o antigo estava em outro pavimento.
- Rodar `check-ui-standard.sh` nos `.tsx` tocados.

### L2 — Lote pela topografia de primeira classe (contorno + cota exata)

1. **Ação "Criar lote pelo levantamento"**, a primeira das opções de lote na aba Terreno e em Dados do lote.
   - Abre a importação que já existe: `importarLevantamento`, com CSV/TXT PNEZD, LandXML, DXF/DWG, KML e GeoJSON (`utils/blueprintTopografiaImportacao.ts`).
   - Vai direto ao passo do lote, que já existe (`ContornoImportado`: polígono do arquivo / pontos com código de divisa / envoltória).
   - Vários contornos (N `<Parcel>`, N polilinhas): escolher com `ContornosDoLoteImportado.tsx`, que já existe.
2. **O contorno mantém nome, código e cota:**
   - `ContornoImportado.pontos` vira `{ x, y, cotaM?, nome?, codigo? }`, capturado em `importarPontos` (os brutos já têm isso);
   - o polígono do DXF passa a guardar o Z, que hoje vira 0 em `:905` e `:993`.
3. **Escolha da cota de referência (decisão do usuário):**
   - lista dos vértices e dos pontos com código RN do arquivo, com a sugestão "meio da frente". Sem frente marcada, o primeiro vértice M, ou o primeiro;
   - a cota escolhida = elevação do pavimento ativo;
   - a tela mostra "zero do desenho = cota X m" e a menor e a maior cota do lote, relativas.
4. **Lançar (um lote só de comandos, um Ctrl+Z):**
   - a pergunta de L1, se já houver lote;
   - `AddBoundary` TERRENO;
   - `SetVerticeDoTerreno` com nome, `tipo` (M/P/V pelo código), `cotaM` e `metodo`;
   - `SetOrigemDoProjeto` com `cotaM` = cota escolhida − elevação do pavimento ÷ 1000 e, se o arquivo for UTM/local, `xM`/`yM` (liga com L3).
   - Se `origemDoProjeto.cotaM` já existir e for diferente, pergunta se mantém ou troca, mostrando a diferença.
5. **Aparecer:**
   - cota por vértice no quadro "Divisas do lote" (`PainelDivisas`/Dados do lote), em coluna nova;
   - o terreno 3D e o corte usam a nova cota do zero (via L0.4);
   - o levantamento continua salvo em `blueprint_study_levantamento`, como hoje, e alimenta a TIN.

### L3 — Ponto de origem comum nas importações

1. **Ancoragem nova `PONTO_DE_ORIGEM`** em `utils/ancoragemImportacao.ts`, `deslocamentoDaImportacao`:
   - `dx = −origem.xM·1000`, `dy = −origem.yM·1000`, nas unidades do arquivo já convertidas para mm;
   - usada por DXF/DWG (`PainelImportarDxf.tsx:536`), IFC e Collada;
   - na topografia (`AncoragemDaImportacao`, `utils/blueprintTopografiaImportacao.ts:59`), como opção ao lado de DIRETO, CENTRO_DO_LOTE e GEORREFERENCIA.
   - O fundo gerado do DXF já herda o mesmo `dx, dy` (`dxfParaFundo.ts:100`).
2. **Padrão no seletor "Posição":**
   - com origem definida, "Ponto de origem do projeto" vem marcado;
   - sem origem, a primeira importação mostra marcado "Esta importação define o ponto de origem do projeto", que grava `SetOrigemDoProjeto` com o ponto do arquivo que foi para (0,0).
   - Arquivos do mesmo CAD ou do mesmo sistema (UTM do topógrafo) passam a cair no mesmo lugar sozinhos.
3. **"Por um ponto"**, para arquivos de sistemas diferentes (DWG do arquiteto × UTM do topógrafo):
   - o usuário clica um ponto na prévia do arquivo e o ponto correspondente no desenho (reaproveita `onArmarClique`/`pontoClicado`, `PainelImportarDxf.tsx:174`);
   - ou digita as coordenadas do arquivo;
   - o deslocamento sai do par de pontos.
4. **Painel "Ponto de origem do projeto"**, em Dados do lote › Onde fica, junto da georreferência (`PainelTerreno.tsx`):
   - mostra X/Y do arquivo, sistema/CRS, cota do zero e quem definiu;
   - permite digitar, limpar e trocar, com Ctrl+Z.
   - Botão desligado sempre diz o motivo.

**Depois (fora deste plano):** "Alinhar pavimento por ponto" para o que já foi importado. Exige corrigir antes o mover-tudo, que deixa para trás etiquetas, guarda-corpos e muros (`TranslateEntities`, `PainelSelecaoMultipla`).

## Verificação

- **Vitest (sintético):**
  - L0: hash igual sem os campos novos; `SetOrigemDoProjeto`/`cotaM` ida e volta canônica; `DuplicateLevel`/colar sem TERRENO.
  - L1: `loteDoEstudo` e `comandosParaApagarLote`, com e sem muros e com lote em outro pavimento. Para cada caminho: pergunta aparece, cancelar não muda nada e substituir troca. DXF sem provedor não substitui.
  - L2: CSV PNEZD e LandXML sintéticos com M1…M4 e cotas viram divisas + vértices nomeados com `cotaM`; o ponto escolhido define a cota do zero; DXF com polilinha 3D mantém o Z.
  - L3: dois DXF sintéticos do mesmo "CAD" com camadas diferentes caem no mesmo lugar com `PONTO_DE_ORIGEM`; "por um ponto" dá o `dx, dy` esperado; a topografia UTM usa a origem.
  - Suítes vizinhas: `blueprintLoteDigitado*`, `blueprintLoteDeLinhas*`, `blueprintTopografiaImportacao*`, `PainelImportarDxf*`, `BlueprintEditor`, `orgContextGuard`.
- **Checagens:** `tsc` com `--max-old-space-size=12288`; contagem só pelo reporter JSON; `check-ui-standard.sh` em cada `.tsx` tocado.
- **Tela:** roteiro Playwright avulso em `c:/tmp/pwtest/`, com `SO_SESSAO=1`, porta própria e fora de `conferencias.json`, numa **planta descartável** (`criarPlantaDescartavel`), nunca no Garden. Roteiro:
  1. importar levantamento sintético → lote com M1…M4 e cotas;
  2. importar DXF do mesmo sistema → cai em cima do lote;
  3. desenhar lote com a ferramenta → pergunta "Substituir?" com a opção dos muros.

## Estado

- [x] L0 — kernel 0.127.0 (origem do projeto, cota do vértice, um lote só) — no ar: #1101 (b7946d341, 14/12)
- [x] L1 — "Substituir o lote?" em todo caminho — no ar: #1102 (18faed79b, 14/12): `utils/blueprintSubstituirLote.ts` (`loteDoEstudo`,
  `comandosParaApagarLote`, `perguntaDeSubstituirLote`, `decidirSobreOLote`); ligado em Terreno (ao armar), Digitar (sai a
  caixinha), Mapa (deixa de recusar), ficha (botão com lote), Construir (pergunta em vez de erro), topografia, PDF,
  Linha → Terreno, DXF/DWG e Collada (estudo inteiro; sem provedor, o lote atual fica)
- [x] L2 — lote pela topografia com cota — no ar: #1105 (8e251af35, 14/12): o contorno de `importarPontos` traz nome/código/cota
  (código de divisa, polilinha DXF com Z/elevação, `<Start>` 3D do LandXML, e o ponto medido a até 5 cm do vértice);
  `utils/blueprintLoteDaTopografia.ts` (referências = vértices com cota + RN, sugerida = 1º marco; a cota escolhida =
  elevação do pavimento → `SetOrigemDoProjeto.cotaM`; vértices com nome/tipo/cota); escolha da cota na importação;
  pergunta "Trocar a cota do zero?" quando já havia outra; coluna "Cota (m)" no Quadro de divisas; botão "Levantamento"
  primeiro no grupo Lote. ⚠️ "meio da frente" não dá na importação (o lote novo ainda não tem frente): fica o 1º marco.
- [x] L3a — ponto de origem nas importações — no ar: #1106 (30650ed65, 14/12): Posição "Ponto de origem do projeto"
  (`PONTO_DE_ORIGEM`, `dx,dy = −origem·1000`) no DXF/DWG, IFC, SketchUp e na topografia (AUTO usa a origem quando há);
  sem origem, a primeira importação a define (caixinha marcada, `SetOrigemDoProjeto` com o ponto do arquivo que foi
  para o zero; `components/blueprint/OrigemDaImportacao.tsx`); o levantamento que lança o lote grava a origem junto da
  cota; painel "Ponto de origem do projeto" em Dados do lote › Onde fica (X/Y do arquivo, sistema — com nome é UTM,
  vazio é local —, cota do zero, Limpar). De passagem: com lote FECHADO a topografia não oferecia lançar outro (lacuna
  do L1) — passa a oferecer e perguntar.
- [x] L3b — "Por um ponto" — no ar: #1108 (8bc4b9627, 14/12): Posição "Por um ponto" no DXF/DWG; o canto do arquivo apontado na
  prévia (encaixa no canto do arquivo mais perto, até 50 cm) e o canto do desenho apontado com o ímã do editor (o clique
  armado do canvas passa a devolver também o ponto encaixado), ou os dois digitados em m; o Importar espera os dois e
  diz qual falta. Qualquer posição que jogue o desenho a mais de 900 m do zero é recusada na tela (antes só "Manter as
  coordenadas"). IFC e SketchUp ficam só com a origem do projeto (não têm prévia para apontar).
- [ ] Conferência na tela (14/12, planta descartável, levantamento e DXF sintéticos): achou que o PRIMEIRO levantamento
  (sem lote nem origem) ficava em "Direto" — com a origem típica do topógrafo, (1.000; 1.000) m, o lote caía a 1 km do
  zero, o desenho o recusava e a origem gravada era (0; 0). Corrigido: o Automático encosta o canto do lote no zero
  (`CANTO_NA_ORIGEM`, como "Encostar na origem" do DXF) quando os pontos passam de 900 m. Depois disso, as 19
  verificações da tela passaram (lote M1…M4 com cota, origem (1.000; 1.000) m, DXF caindo 10 m × 5,075 m de M1 como no
  arquivo, pergunta "Substituir o lote atual?"). Roteiro avulso: `c:/tmp/pwtest/conferencia-lote-origem.cjs`.
  Depois (#1110, no ar). Dois pontos pedidos em seguida: (1) coordenada local acima de 5.000 era lida como mm (um sistema
  em (500.100; 300.050) m virava um lote de 3 × 2 cm) — a unidade passa a ser decidida pelo TAMANHO do levantamento
  (`pareceMilimetro`), conferido na tela: 600 m², M1 no zero, 19/19; (2) um 400 no console numa rodada com o fundo do DXF
  marcado — não se repetiu em duas rodadas (fundo marcado; e recarregando no meio do envio, o tempo da original), com o
  roteiro registrando endereço e corpo de todo 400; sem endereço não há o que atribuir.
