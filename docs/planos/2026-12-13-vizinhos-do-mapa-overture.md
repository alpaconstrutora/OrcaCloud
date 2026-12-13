# Vizinhos do mapa (Overture) na Planta, na Maquete e no Espelho de Vendas 3D

## Pedido original

> o slide 2 sugeriu fazer os predios em 3d usando o three.js. por que essa solucao foi descartada?

Sessão 96585c1d-10ba-4f05-beb4-7d3b5c352810 · 13/12/2026. Contexto: post de Instagram com 7 prompts
"OpenStreetMap → three.js" (slide 2 = levantar os prédios do mapa em 3D). Antes, na mesma sessão, o OpenStreetMap
de Cambuí-MG estava vazio (8 prédios em 1 km), o Overture tinha os contornos mas sem altura, e o Google
Photorealistic 3D foi testado e abandonado pelo usuário ("De perto ficou pessimo!").

Pedidos seguintes, mesma sessão e data:

> sim

(resposta a "Posso fazer uma prova rápida fora do repositório … os 213 contornos ao redor do lote levantados a 6 m")
— prova feita em `C:\D\ORÇACLOUD\spike-overture3d` (fora do repo): 911 vizinhos em 300 m, altura estimada, limpo de
longe e de perto.

> sim

(resposta a "Aprova o caminho para eu planejar a versão no app?")

> A Maquete deixa de buscar o OpenStreetMap ao vivo e passa a usar só a lista gravada? sim
> Posso começar pela fase 1? sim

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 12/12/2026 | Google Photorealistic 3D Tiles no Espelho? | Não — "de perto ficou péssimo; cidade pequena não funciona". Print do Google também não (Geo Guidelines proíbem uso imobiliário). |
| 13/12/2026 | Levar os blocos do Overture ao app? | Sim. |
| 13/12/2026 | A Maquete deixa de buscar o OpenStreetMap ao vivo e passa a usar só a lista gravada? | Sim (uma fonte; o Overture já traz os prédios do OSM com as alturas deles). |
| 13/12/2026 | Começar pela fase 1? | Sim. Migration só com autorização própria. |

## O que já existia (conferido em origin/main ddcf19c31)

- **Maquete da Planta** (`hooks/usePrediosDaMaquete.ts`, `utils/blueprintMaqueteOsm.ts`): busca ao vivo os prédios
  do OpenStreetMap nos ladrilhos vetoriais do OpenFreeMap (só com estilo Maquete + relevo + georreferência) e
  desenha no 3D da Planta. Não chega ao Espelho.
- **Espelho 3D** (`components/espelho3d/Espelho3DCena.tsx`): desenha `espelho_entorno.vizinhos` (prismas em mm do
  desenho), que hoje vêm só dos vizinhos **por divisa** da gaveta de Insolação (`solDaMassa.entorno`).
- **Overture**: os prédios saem em PMTiles (`overturemaps-extras-us-west-2…/tiles/<release>/buildings.pmtiles`,
  CORS `*`, zoom 0–14, camada `building` com `height`, `num_floors`, `class`, `names`); a versão atual vem de
  `https://stac.overturemaps.org/catalog.json` (`latest`), que guarda só as duas últimas. A documentação pede para
  não usar esses ladrilhos como mapa de produção → **buscar uma vez por clique e gravar**, nunca a cada abertura.
  Medido 13/12 no lote do Garden: 1 ladrilho z14 ≈ 823 KB, < 1 s, 3.451 prédios.
- **Garden** (estudo `cdae4205…`): sem georreferência e sem linha em `blueprint_study_entorno` (13/12).

## Plano

### Fase 1 — Buscar e gravar os prédios do mapa (este PR)

1. `supabase/migrations/aplicar_20271213400000_predios_do_mapa_no_entorno.sql` — coluna
   `blueprint_study_entorno.predios_do_mapa jsonb NULL` (objeto). **Pronto quando:** aplicada com autorização,
   `information_schema` mostra a coluna, ACL/RLS da tabela iguais às de antes.
2. `utils/blueprintPrediosDoMapa.ts` (puro) — formato gravado (`versao 1`, fonte, release, buscadoEm, centro, raio,
   atribuição, prédios em lat/lon com `alturaM` e `origemDaAltura` MAPA | ANDARES | ESTIMADA | MANUAL), leitura da
   camada `building` de um ladrilho (recortado no ladrilho, sem subsolo), regra da altura (altura do mapa → andares ×
   3 m → estimada pela área: < 70 m² 3,5 m; > 350 m² 8,5 m; senão 6 m), corte pelo raio, sanitização da coluna e
   "buscar de novo" mantendo as alturas MANUAIS pelo id. **Pronto quando:** `__tests__/blueprintPrediosDoMapa.test.ts`
   passa.
3. `services/prediosDoMapaService.ts` — catálogo → PMTiles (`pmtiles`) → ladrilhos z14 da caixa → `lerLadrilho`
   (`utils/geo/mvt.ts`, já existente). Erros em português. **Pronto quando:** teste com rede simulada passa, e a
   busca real no lote do Garden devolve a mesma ordem de grandeza da prova (≈ 600–900 prédios em 250 m).
4. `services/blueprintEntornoService.ts` + `types/blueprint.ts` — ler `predios_do_mapa`, gravar só essa coluna
   (upsert, sem tocar nos vizinhos por divisa). **Pronto quando:** a gravação relê a linha e devolve o que ficou.
5. `hooks/useBlueprintEntorno.ts` — expõe `prediosDoMapa` e `buscarPrediosDoMapa(centro)`. **Pronto quando:** teste
   do hook (ou do painel) cobre carregar, buscar, gravar e manter a altura manual.
6. `components/blueprint/PainelInsolacao.tsx` — bloco "Prédios do mapa" no Entorno: resumo (quantos, de onde veio a
   altura, versão, data, atribuição), botão "Buscar prédios do mapa" / "Buscar de novo", desligado com o motivo
   quando o estudo não tem georreferência. **Pronto quando:** teste de componente cobre motivo, busca ok e erro;
   `check-ui-standard.sh` limpo.
7. `components/blueprint/BlueprintEditor.tsx` — liga o painel ao hook: centro = centro do terreno (ou o ponto da
   georreferência sem terreno). **Pronto quando:** tsc limpo e, no app local, o botão busca e grava no estudo.

### Fase 2 — Maquete e Espelho usam a lista gravada

- Maquete desenha os prédios gravados (sai a busca ao vivo do OpenFreeMap; a nota manda buscar quando não há lista).
- "Enviar entorno ao Espelho 3D" leva também os prédios do mapa até ~200 m; o sol da Planta usa os mais próximos.
- Espelho mostra a atribuição (Overture, OpenStreetMap) quando os vizinhos estão à vista.
- Medir desempenho no celular e o tamanho do que vai ao portal.

### Fase 3 — Altura prédio a prédio

- Clique no prédio no 3D da Planta → campo Altura (m) e "voltar à estimada" (origem MANUAL).

### Fase 4 — Caso real Garden

- Georreferenciar o estudo (conferir os números com o usuário), buscar, ajustar a Matriz, enviar ao Espelho, abrir o
  link do comprador no celular.

## Estado

- [x] Fase 1 — 7 de 7 (13/12). Item 1: migration APLICADA com autorização do usuário ("sim", 13/12) por
  `db query -f`; conferido depois: coluna `jsonb`, CHECK de objeto, ACL e a única policy (`blueprint_study_entorno_org`)
  iguais às de antes, `check-rls-postura.sh` limpo nas 9 verificações. Item 7: conferência no app local
  (`c:/tmp/pwtest/conferencia-predios-do-mapa.cjs`, conta de conferência, 2 plantas "ZZ TESTE" arquivadas no fim):
  sem georreferência o botão fica desligado com o motivo; georreferenciada no ponto do Garden, a busca gravou 519
  prédios (centro = ponto da georreferência, sem terreno) em ~2,4 s, 151 KB, vizinhos por divisa intactos; reaberta,
  mostra o gravado; 0 erro no console. Itens 2–6 com teste: `blueprintPrediosDoMapa`, `prediosDoMapaService`, `useBlueprintEntornoPrediosDoMapa`,
  `PrediosDoMapaNaInsolacao`. Busca REAL no Garden (`OVERTURE_REDE=1 npx vitest run prediosDoMapaOvertureRede`):
  Overture 2026-11-18.0, 5.850 prédios nos 2 ladrilhos, **497 em 250 m**, todos com altura ESTIMADA, 145 KB gravados,
  ~2 s. ⚠️ A migration tem de estar aplicada ANTES do merge: sem a coluna, o `select` do entorno falha e a gaveta cai
  no modo "só nesta sessão" também para os vizinhos por divisa.
- [x] Fase 2 — 4 de 4 (13/12). Sem migration (o `atribuicao` é campo novo do jsonb `espelho_entorno`, que o CHECK e
  as RPCs repassam como vêm).
  - Maquete: desenha a lista GRAVADA (`prediosDoMapaNoDesenho`, pela georreferência de agora); saiu
    `hooks/usePrediosDaMaquete.ts` (OpenFreeMap ao vivo). Sem lista, a nota manda buscar em Conferência › Insolação.
    Harness `docs/spikes/terreno-grande-3d` (`?osm=1&estilo=MAQUETE&lat=-22.6134814&lon=-46.0578915`): 362 prédios do
    Overture sobre o relevo, 0 erro.
  - Sol da Planta (gaveta, Estudo de massa e 3D): vizinhos por divisa + prédios do mapa com o centro a até 60 m do
    centro do lote; o prédio com o centro DENTRO do lote sai (é o que o projeto substitui). Com a Maquete ligada, o 3D
    deixa os prédios do mapa para ela (sem prisma duplicado).
  - Espelho: "Enviar entorno" leva os declarados + os do mapa até 200 m, com `atribuicao`; o Espelho escreve
    "Vizinhos: © Overture Maps Foundation · © colaboradores do OpenStreetMap" quando os vizinhos estão à vista.
  - Medido (rede, `OVERTURE_REDE=1 npx vitest run prediosDoMapaOvertureRede`): no Garden, **314 prédios em 200 m =
    56 KB** no `espelho_entorno`. Celular (Pixel 7 emulado, CPU 4× mais lenta, harness do Espelho com `?entorno=`):
    girando, **31 quadros/s com os 314 × 35 com 2 vizinhos**; 0 erro.
  - Achado e corrigido: o prédio cortado na divisa de dois ladrilhos vem em 2 PEÇAS com o MESMO id (fase 1) → chaves
    repetidas no React. O desenho ganhou `chave` única por peça; o `id` continua o do prédio (a altura à mão da fase 3
    vale para as duas peças).
  - Conferência no app (`c:/tmp/pwtest/conferencia-vizinhos-do-mapa-f2.cjs`, conta de conferência, planta "ZZ TESTE"
    arquivada): lote 20 × 40 m no ponto do Garden, 519 prédios gravados em ~3 s, linha de uso na gaveta, 3D com os
    prédios do mapa em volta do lote, 0 erro no console.
- [x] Fase 3 — 13/12. Sem migration (campo novo `alturaDoMapa` dentro do jsonb `predios_do_mapa`).
  - Clicar num prédio do mapa no 3D da Planta (o da Maquete, ou o prisma do sol `mapa:<chave>`) abre o cartão
    `CartaoDoPredioDoMapa` sobre o 3D: altura e de onde veio, campo "Altura (m)" (1 a 300 m, vírgula aceita), "Gravar
    altura" e "Voltar à do mapa" (desligados com o motivo no título), Esc/X fecham. O prédio em foco fica âmbar. É o
    único lugar onde se corrige a altura; a gaveta conta os corrigidos e diz "clique nele no 3D".
  - `corrigirAlturaDoPredio` (pura) vale para TODAS as peças do prédio (mesmo id), guarda a do mapa em
    `alturaDoMapa`; "voltar" usa a guardada (sem ela, a estimada pela área). Buscar de novo mantém a manual e troca a
    guardada pela do mapa novo. O hook grava e relê do banco.
  - Desenhando o platô, os prédios não recebem o mouse (o clique vai ao relevo, como antes).
  - Conferência no app (`c:/tmp/pwtest/conferencia-vizinhos-do-mapa-f3.cjs`, planta "ZZ TESTE" arquivada): clique na
    grade achou um prédio; 25 m gravados (banco: MANUAL 25 com a do mapa 6 m ESTIMADA guardada), o prédio cresce no
    3D; "Voltar à do mapa" devolve 6 m ESTIMADA; Esc fecha; 0 erro no console.
- [ ] Fase 4

## Riscos

- Os ladrilhos do Overture "não são para produção" e o endereço muda a cada versão (só 2 guardadas): mitigado
  buscando pelo catálogo, uma vez por clique, e gravando; falha vira motivo em português e a lista gravada fica.
- Licença: Overture `building` é ODbL (fontes com licença por prédio). A atribuição aparece onde os prédios aparecem.
- Alturas estimadas: a origem fica gravada por prédio; a fase 3 corrige à mão.

## Verificação

- `node --max-old-space-size=12288 node_modules/typescript/bin/tsc --noEmit -p .`
- `npx vitest run blueprintPrediosDoMapa PainelInsolacao migrationsPrefixo` + `npx vitest run Guard guard`
- `bash scripts/check-ui-standard.sh components/blueprint/PainelInsolacao.tsx`
- App local: estudo georreferenciado → Insolação → "Buscar prédios do mapa" → conferir a linha no banco.
