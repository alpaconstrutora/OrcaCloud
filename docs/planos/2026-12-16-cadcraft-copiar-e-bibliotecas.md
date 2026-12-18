# CadCraft: copiar os motores de borda (A), os de média prioridade (B) e usar bibliotecas prontas (C)

## Pedido original

> avalie esse repositorio
> https://github.com/getcadcraft

> Compare todas as funcionalidades com o orcacloud e entao avaliamos qual copiaf ou dsenvolver proprio

> Vamos fazer a,b e c.. inicie por onde achar melhor

Sessão do VS Code, 16/12/2026. As letras A, B e C são as da comparação entregue na mesma sessão. Ela está
transcrita abaixo, em "O que A, B e C querem dizer", para o plano não depender da conversa.

### O que A, B e C querem dizer (a proposta aceita)

**A — copiar, prioridade alta**
1. Leitor e gravador de DWG do CadCraft (`app/dwg/`, cc-dwg, Apache-2.0). Ele substitui o libredwg da edge function
   `dwg-converter`, que roda no servidor, tem 9,5 MB, limite de 30 MB e não grava. Também libera "Exportar DWG".
2. Os motores de levantamento sobre PDF do TakeoffCraft: escala lida do texto, clique na linha mede, preencher cômodo,
   contagem automática de símbolos, comparar revisões. A tela é nossa, dentro do Orçamento.
3. TIN com restrições (Delaunay restrito), volume entre superfícies por prismas e diagrama de Bruckner (CivilCraft).
   Resolve o limite que o nosso próprio código declara: "Não é uma CDT" (`utils/blueprintTopografia.ts`).

**B — copiar, prioridade média**
1. Leitor de SketchUp `.skp`.
2. Comparação vetorial de PDF (`vecdiff.js`) e gravação de anotações, para a revisão de projeto no GED.
3. Contagem exata de blocos em DWG/DXF (`cadcount.js`).
4. Motor de rede pluvial e de esgoto de loteamento (`pipes.js`, `hydro.js`), com os parâmetros trocados pelos da NBR.

**C — usar uma biblioteca pronta**
1. Exportar glTF: `GLTFExporter` do three, que já é dependência.
2. Render realista: `three-gpu-pathtracer`. Isso conversa com a pendência do render por IA (Synaps F14).
3. Conflitos contra IFC de terceiros: `three-mesh-bvh`.
4. Corte (planos de recorte) no Visualizador IFC: os planos de recorte do próprio three.

### Regras de toda cópia (valem para A e B)

- O código copiado mora em `vendor/cadcraft-<módulo>/`, sem alteração, com `LICENSE`, `NOTICE` e o commit de origem
  em `ORIGEM.md`. Alteração nossa, se houver, fica marcada `ORCACLOUD:` e listada no `ORIGEM.md` (Apache-2.0 §4b).
- O nome "CadCraft" nunca aparece na tela (`TRADEMARKS.md` deles).
- Antes de entrar, o módulo passa por uma auditoria: rede, disco, `eval`/`new Function` e imports de fora da pasta.
- O código foi gerado por IA e o projeto diz que ele foi "checado por testes automatizados, ainda não por uma pessoa em
  projeto real". Por isso cada módulo é provado com **os nossos arquivos reais**. Esses arquivos ficam fora do
  repositório, porque ele é público: a prova vai para `C:/tmp/` e o teste do repositório usa fixture sintética.
- A integração fica na borda: o arquivo é lido, vira os dados que já temos (DXF em texto, comandos do kernel) e o kernel
  continua sendo o nosso (milímetro inteiro, hash, `uid`).

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 16/12/2026 | Fazer quais itens da comparação? | "Vamos fazer a,b e c" |
| 16/12/2026 | Por onde começar? | "inicie por onde achar melhor": começo pelo A1 (DWG), que é base de A2/B3 e o de maior risco |

Decisões que ficam com o usuário **antes** de construir (não assumir):
- **A2:** por onde a pessoa entra no levantamento sobre PDF (qual tela e qual botão) e para onde vai o que ela mede (linha
  do orçamento? composição? insumo?).
- **B2:** onde a revisão de PDF vive (GED, Obra, Planta) e se a lista de pendências vira Tarefas ("uma operação, um lugar").
- **B4:** quais NBR e quais parâmetros (chuva/IDF da cidade, recobrimento, declividades).
- **C2:** render realista no app × render por IA (F14): são a mesma pendência ou duas?
- **A1c:** quando desligar a edge function `dwg-converter`.

## Plano

### A1 — DWG pelo cc-dwg

**A1a. Ler DWG no navegador** (substitui a edge function na leitura)
- O que muda:
  - `vendor/cadcraft-dwg/`: cópia do `app/dwg/` (commit `828900a`): os 35 arquivos que `read.js` e `write.js` usam, byte a
    byte, com `LICENSE`, `NOTICE`, `TRADEMARKS.md`, `ORIGEM.md` e o nosso `read.d.ts` (o `write.d.ts` entra no A1b).
  - `utils/dwgParaDxf.ts`: o modelo do cc-dwg vira DXF ASCII com o que os nossos leitores usam (`$INSUNITS`, camadas,
    blocos com `ATTDEF`, LINE, ARC, CIRCLE, LWPOLYLINE, POLYLINE/VERTEX 2D e 3D, INSERT com ATTRIB, TEXT, MTEXT,
    POINT, 3DFACE, e ELLIPSE/SPLINE como recusa com nome).
  - Um worker faz a leitura e a conversão fora da tela (`utils/dwgLeitura.ts` + `utils/dwgLeitura.worker.ts`).
  - `services/blueprintDwgService.ts` deixa de chamar a function.
  - `PainelImportarDxf` e `PainelTopografia` passam a dizer "convertido no seu navegador".
- Como sei que terminou:
  1. Comparador fora do repositório: para cada um dos 11 DWG reais da máquina, `lerDxf` do DXF do libredwg (o mesmo wasm
     da function, rodado no Node) × `lerDxf` do DXF do cc-dwg dão os MESMOS segmentos, arcos, inserções, textos e
     recusas por camada. Toda diferença restante é explicada uma a uma.
  2. O mesmo para `lerDxfTopografia` nos DWG de topografia (TERRENO, CURVAS_NIVEL, Locação estacas).
  3. Testes do repositório (fixture sintética) verdes, e `--changed` + travas `Guard`.
  4. No app: um DWG real importado na Planta e um na Topografia, pelo caminho do usuário.

**A1b. Exportar DWG**
- O que muda: um botão "DWG" ao lado do "DXF" da exportação. O nosso DXF passa pelo `dxf-model.js` do CadCraft e depois
  pelo `writeDwg` (2013 ou 2018).
- Como sei que terminou:
  1. O DWG gravado, relido pelo **libredwg** (oráculo independente do gravador), dá as mesmas contagens do DXF de origem.
  2. O usuário abre o arquivo no AutoCAD dele. O próprio CadCraft declara que nunca testou no AutoCAD, então este item só
     fecha com a confirmação do usuário.
- Como ficou (18/12/2026):
  - `dxf-model.js` foi copiado byte a byte de `app/` (mesmo commit). Vieram junto `write.d.ts` e `dxf-model.d.ts`, que são nossos.
  - `utils/dxfParaDwg.ts` faz a conversão. Por padrão grava R2018 (AC1032). Lança erro, em vez de gravar um arquivo
    incompleto calado, se alguma entidade fosse ficar de fora.
  - `montarDwg` e `exportarDwg` carregam o gravador só no clique. O botão "DWG" fica entre DXF e IFC, em Versões ›
    Para outros programas.
  - Achado no AutoCAD: `readDxfModel` não lê os traços do tipo de linha (grupo 49), e EIXO e TRACEJADO saíam contínuos.
    O AUDIT acusava "Continuous Pattern Length Not Zero". `dxfParaDwg` completa os traços a partir do próprio DXF.
- Prova (Garden inteiro, com cotas, eixos e elétrica: 26.113 LINE, 2.360 POLYLINE e 5.729 TEXT):
  1. libredwg relendo o DWG em R2018 e em R2013: `lerDxf` dá os mesmos 36.952 segmentos, o mesmo comprimento
     total ao milímetro, os mesmos 5.729 textos e as mesmas camadas do DXF.
  2. AutoCAD 2024 (accoreconsole) abre 34.202 entidades, 61 camadas e INSUNITS 4, com AUDIT de 0 erros, e salva de novo.
  3. Falta o usuário abrir no AutoCAD dele.

**A1c. Desligar a edge function `dwg-converter`**
- O que muda: a pasta `supabase/functions/dwg-converter/` sai do repositório (sai junto o código GPL do libredwg) e a
  function é removida do projeto Supabase pelo usuário.
- Como sei que terminou: a pasta não existe em `origin/main`, nada chama `dwg-converter`, e o usuário confirmou a remoção.
- Depende de: A1a no ar e confirmado pelo usuário.

### A2 — Levantamento sobre PDF avulso
- Antes: as duas decisões de A2 acima.
- O que muda: os motores `scaletext`, `pickpath`, `roomfill`, `match`, `overlay` e `qchanges` copiados para `vendor/`, e uma
  tela nossa dentro do Orçamento.
- Como sei que terminou: um PDF real de projeto (prefeitura do Garden) com a escala lida da folha, uma parede medida
  por clique, um cômodo medido por preenchimento, um símbolo contado na folha toda, e o resultado numa linha de
  orçamento pelo caminho que o usuário escolher.

### A3 — TIN com restrições, volume por prismas, Bruckner
- O que muda: `tin.js`, `surface-volume.js` e `masshaul.js` em `vendor/`. A topografia passa a triangular respeitando as
  linhas de quebra, e o volume entre superfícies passa a ser calculado por prismas.
- Como sei que terminou:
  1. A frase "Não é uma CDT" sai de `utils/blueprintTopografia.ts`.
  2. Teste em que uma linha de quebra cruza triângulos, e nenhuma aresta a atravessa.
  3. O volume do platô do Garden pelo método novo é comparado com o atual, e a diferença é explicada.

### B1 — SketchUp `.skp`
- Como sei que terminou: um `.skp` real abre no mesmo caminho do COLLADA, com as paredes reconhecidas.

### B2 — Comparação vetorial de PDF e anotações
- Antes: a decisão de B2.
- Como sei que terminou: duas revisões reais da mesma prancha comparadas, com as nuvens nas mudanças, e o resultado
  guardado onde o usuário escolher.

### B3 — Contagem de blocos em DWG/DXF
- Como sei que terminou: num DWG real, a contagem por bloco bate com a do libredwg mais o nosso leitor. A contagem
  aparece onde o A2 decidir.

### B4 — Rede pluvial e de esgoto de loteamento
- Antes: a decisão de B4.
- Como sei que terminou: uma rede de um loteamento de teste dimensionada, com o memorial mostrando de qual NBR saiu cada
  parâmetro.

### C1 — Exportar glTF
- Como sei que terminou: o `.glb` de um estudo real abre no Blender com pavimentos e peças nomeados.

### C2 — Render realista (`three-gpu-pathtracer`)
- Antes: a decisão de C2.
- Como sei que terminou: uma imagem de um estudo real gerada no app.

### C3 — Conflitos contra IFC de terceiros (`three-mesh-bvh`)
- Como sei que terminou: o IFC estrutural real (Eberick) como referência acusa conflito com uma tubulação da Planta.

### C4 — Corte no Visualizador IFC
- Como sei que terminou: uma caixa de corte num IFC real no Visualizador BIM.

## Estado

- [x] A1a — feito (17/12): os 4 itens de "Como sei que terminou" conferidos.
  - [x] 1 e 2. Comparador (17/12): nos 11 DWG reais, `lerDxf` e `lerDxfTopografia` do DXF do libredwg × do DXF do cc-dwg
    dão os MESMOS segmentos, arcos, inserções, textos, recusas e entidades de topografia. As diferenças restantes são
    todas de acento que o libredwg estraga: 57 textos do "1 - ALTAIR CASA 1" (R2000: "PROPRIET�RIO") e 1 MTEXT longo da
    prefeitura (o "ç" cortado na emenda de 250 caracteres). O cc-dwg acerta as duas.
    A comparação achou 3 defeitos do `lerDxf` que valiam também para o DXF importado direto, corrigidos com teste:
    (a) o ponto (0, 0) do cabeçalho da POLYLINE virava um segmento saindo da origem; (b) a camada e o flag 70 de cada
    VERTEX sobrescreviam os da polilinha (curva de nível inteira na camada "0"; o "fechada" apagado); (c) MTEXT longo
    perdia o começo (o código 1 sobrescrevia os pedaços do 3). E segmento de comprimento ~1e-13 (ruído do double com
    coordenada UTM) passou a ser descartado como o de comprimento zero.
  - [x] 3. Testes: `blueprintDwgService` com DWG sintético gravado pelo próprio cc-dwg (R2000 e R2018, acento, cortado);
    `dxfLeitor` (+3); telas. `--changed origin/main` 822 verdes, travas `Guard` 195 verdes, `tsc`, build, XSS e
    `check-ui-standard` limpos.
  - [x] Extra: no Chrome (`c:/tmp/pwtest/prova-dwg-navegador.cjs`), o serviço do app lê os 11 DWG por Web Worker, no dev
    e no worker EMPACOTADO do build, e o DXF sai idêntico, byte a byte, ao do Node; nenhuma chamada a Edge Function;
    o maior (5,8 MB) em 1,3 s.
  - [x] 4. No app, logado com a conta do usuário (liberada por ele em 17/12), planta descartável arquivada no fim
    (`c:/tmp/pwtest/conferencia-dwg-a1a.cjs`): Planta › Do DXF/DWG com "1 - ALTAIR CASA 1.dwg" (AC1015, 939 KB, 451 ms:
    "convertido para DXF no seu navegador", 23 camadas/blocos para parear, 803 paredes plausíveis) e Terreno ›
    Levantamento com "CURVAS_NIVEL_ALTAIR_RV00.DWG" (AC1027, prévia com o mesmo rótulo). Leitura por Web Worker, 0
    chamadas à Edge Function, 0 erro de página; prints olhados.
- [ ] A1b
- [x] A1c — feito (17/12): o usuário confirmou ("Sim"); a function `dwg-converter` foi apagada do projeto Supabase
  (`supabase functions delete`: lista 65 → 64, a URL responde 404) e a pasta + o bloco do `config.toml` saíram do
  repositório. Cópia fora do repositório, para o oráculo do A1b: `C:/tmp/prova-dwg/libredwg-oraculo/`.
- [ ] A2 (decisão pendente)
- [ ] A3
- [ ] B1
- [ ] B2 (decisão pendente)
- [ ] B3
- [ ] B4 (decisão pendente)
- [ ] C1
- [ ] C2 (decisão pendente)
- [ ] C3
- [ ] C4

## Verificação

Cada item tem a sua prova acima. A regra geral: arquivo real da máquina, comparado com um oráculo independente quando
houver (libredwg para DWG), resultado fora do repositório, e no fim o caminho do usuário no app.
