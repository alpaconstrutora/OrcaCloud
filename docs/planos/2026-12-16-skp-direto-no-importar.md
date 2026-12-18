# Ler o .skp direto em "Importar do SketchUp" (OpenSKP)

## Pedido original

> avalie esse repositorio https://github.com/ingelibre/ingetrazo
>
> Aprofunde nos dois
>
> Frente para 1 e 2
>
> atualizar status de implementacao e pendencias e incluir levar segundo plano na proxima etapa se houver
>
> iniciar f3
>
> as pendencias nao foram resolvidas no f3? → (oferecido: começar pela hipótese mudada, medindo antes) → sim
>
> por que resolver uma pendencia por vez? resolva tudo de uma vez nao e melhor? → (proposto: segurar o F4 na frente,
> juntar as pendências que não dependem do usuário e publicar num PR só; F2 perguntado à parte) → Posso seguir assim? sim
>
> (oferecido: experimentar a leitura instanciada do OpenSKP, conferindo parede a parede; e pedir ao OpenSKP a face
> solta com tag oculta) → Sim
>
> (oferecido: publicar o pedido com o texto mostrado; abrir frente para o vazamento de tag oculta; exportar o
> BERNARDINO em .dae) → Sim
>
> nao tenho a maquete do bernardino
>
> (perguntado, com a planta do TERRAÇO: as 5 linhas vermelhas são mesmo a platibanda, que deveria virar parede?)
> sao paredes
>
> (perguntado: publicar aceitando as 3–4 "paredes" suspeitas da fachada do predio4?) → aim (sim)
>
> (oferecido: trocar a leitura do .skp para a cena instanciada — nomes dos grupos de volta, abrir mais rápido) → faça
>
> qual sua sugestão? iniciar F8, resolver: Ainda vale: uma face solta numa tag oculta continua entrando na importação.
> atacar pendencias? → (sugerido: 1. o usuário importa um .skp do Garden; 2. diagnosticar a fachada grande; 3. a face
> solta espera o OpenSKP) → Siga na ordem sugerida
>
> (proposto: acrescentar "entorno" e "vizinh" à regra padrão de ignorar pelo nome) → Sim

Sessão: cc91c517-aaa3-41e5-80d6-c6a03373bd00 · 16/12/2026.

O "1" é o achado da avaliação: o IngeTrazo lê `.skp` com o **OpenSKP** (MIT,
<https://github.com/iamahsanmehmood/openskp>), que tem pacote TypeScript (`openskp` no npm, deps `earcut`,
`fflate`, `flatbuffers`). O OrçaCloud hoje recusa o `.skp` ("binário fechado... exporte COLLADA") em
`components/blueprint/PainelImportarCollada.tsx`. O "2" (unidade do DXF de topografia) é outra frente
(`topografia-unidade-dxf`, PR #1166).

## O que o spike mediu (16/12, Node 24, 11 `.skp` reais de C:/D/ALPA, fora do repo)

- Leu todos, de 2015 (MFC) a 2026 (VFF), sem erro. Nomes de grupo/componente/tag chegam em 100% das peças (`meshIndex`).
- Caminho **(a)** `buildScene` → `toDAE` → `prepararCollada`: no TERRAÇO r8 dá **35 paredes / 144,3 m**, igual ao
  `.dae` exportado pelo próprio SketchUp (única referência real). Pavimentos: 2 × 1 na referência (não explicado).
- Caminho **(b)** `glbPrimitives` → triângulos do kernel com nome: 37 paredes / 172,5 m — diverge da referência,
  causa não achada.
- **(a) perde os nomes**: o `toDAE` junta tudo por material. Com isso, "grupos com nome de móvel/instalação são
  ignorados" (texto do painel) deixa de valer para o `.skp`.
- O OpenSKP não aplica tag oculta (`layerHidden`); o TERRAÇO tem 4. Filtrar no `include` do `toDAE`.
- Memória: até ~40 MB de `.skp` fica abaixo de 3 GB no Node; 110–155 MB passam de 4 GB (não cabe numa aba).
- Navegador: `buildScene` + `toDAE` = 198 KB min / 72 KB gzip; `fs`/`path` saem no tree-shaking.
- **Defeito achado, independe do OpenSKP**: `.dae` grande (TERRAÇO, 153 MB) quebrava com "Maximum call stack size
  exceeded" em `utils/colladaParaKernel.ts` (`tris.push(...lerP(p))`). → F0.

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 16/12 | Caminho (a) `toDAE`→`prepararCollada`, ou (b) triângulos com nome | **(a)**: igual ao .dae, aceitando perder os nomes com .skp |
| 16/12 | `.skp` grande (110–155 MB passaram de 4 GB): teto ~40 MB ou tentar sempre | **Tentar sempre**, fora do fio da tela; se faltar memória, a mensagem manda exportar o .dae |

## Plano

- **F0** `utils/colladaParaKernel.ts` — `<triangles>` lido por laço, sem `push(...)`. Pronto quando: teste
  "um <triangles> com 300 mil triângulos num <p> só não estoura a pilha" em `__tests__/colladaParaKernel.test.ts`
  falha antes (RangeError) e passa depois.
- **F1** `package.json` (`openskp`), `utils/skpParaCollada.ts` (+ `.worker.ts`), `utils/skpEmSegundoPlano.ts`,
  `PainelImportarCollada.tsx`: aceitar `.skp`, ler numa Web Worker (sem Worker: no fio da tela, importado sob
  demanda), filtrar tags ocultas por grupo/componente, passar pelo mesmo `prepararCollada`. Pronto quando:
  `__tests__/skpParaCollada.test.ts` (3) e o caso do `.skp` em `BlueprintEditor.test.tsx` passam; TERRAÇO r8 `.skp`
  dá as mesmas 35 paredes / 144,3 m do `.dae` do SketchUp; e a Worker roda no navegador de verdade.
  ⚠️ Face SOLTA com tag oculta não é filtrada (o OpenSKP 1.11 não expõe a tag por face) — escrito no código e no teste.
- **F3 — reconhecimento em segundo plano.** Antes do F3, `PainelImportarCollada.tsx` chama
  `prepararCollada(texto.xml, opcoes)` num `useMemo` no fio da tela: ~19 s travados no TERRAÇO (vale para `.skp` e
  `.dae` grandes), e **de novo a cada opção mudada** no painel (o `useMemo` depende de `opcoes`). Levar para a
  mesma Web Worker do F1 (ou uma irmã), com o mesmo recuo sem Worker (jsdom):
  - a Worker guarda o XML/triângulos e recalcula só o reconhecimento quando as opções mudam (o XML de 229 MB não
    volta a atravessar a fronteira);
  - o painel também usa `r.triangulos` (`gruposComSuperficie`, contorno do lote): devolver já calculados ou em
    `Float32Array` transferido — nunca o array de objetos por `postMessage` (cópia estruturada de milhões de itens);
  - enquanto calcula: "Reconhecendo paredes…" com o painel utilizável e o botão Importar desligado dizendo o motivo.
  Pronto quando: teste do painel com Worker falsa mostra o estado "reconhecendo" e o resultado; os testes atuais
  (jsdom, sem Worker) seguem passando; no Chromium com o TERRAÇO a maior pausa da página fica < 200 ms do arquivo
  escolhido até a lista de paredes, e trocar uma opção não trava.
- **F2** (só se (b)): triângulos com nome, para manter "ignorar móvel pelo nome" e o lote por grupo. Pronto quando a
  divergência (a)×(b) estiver explicada e o TERRAÇO bater com a referência.

## Estado

- [x] F0 — no ar (#1167, 17/12)
- [x] F1 — no ar (#1180, 17/12; produção conferida em 4b8eb34). Conferido na máquina:
  - TERRAÇO real lido direto = `.dae` exportado do MESMO arquivo salvo, parede a parede (35 paredes, 144,3 m,
    base 10 / altura 1290 mm, nenhuma só num dos dois). Na primeira comparação as bases divergiam (−12 m × 92 mm):
    era erro do modelo (platibanda descendo 12 m), confirmado e corrigido pelo usuário no SketchUp; o `.dae` antigo
    não tinha saído do estado salvo. Lição: `.dae` de referência só vale exportado do mesmo arquivo salvo.
  - Worker do build de produção (`vite preview`) no Chromium com o mesmo `.skp` (111 MB): 17 s, buffer transferido,
    maior pausa da página 64 ms, 4 tags ocultas avisadas.
  - Fica como antes (não é do F1): o reconhecimento das paredes (`prepararCollada`) roda no fio da tela, ~19 s
    neste modelo — igual a importar o `.dae` grande hoje. → F3.
- [x] F3 — reconhecimento em segundo plano (17/12, "iniciar f3"):
  - `utils/reconhecimentoDoCollada.ts` (o motor: abrir, reconhecer, contorno; guarda o arquivo e os triângulos),
    `.worker.ts` (a ponte) e `utils/reconhecimentoEmSegundoPlano.ts` (a sessão: um pedido por vez, o pedido novo do
    mesmo tipo tira o que esperava na fila, Worker caída = mensagem de exportar o `.dae`). Substitui
    `skpEmSegundoPlano.ts` e `skpParaCollada.worker.ts` do F1.
  - O painel mostra "Reconhecendo as paredes…" (com Cancelar) e, ao mudar uma hipótese, mantém o resultado anterior
    com "Reconhecendo de novo…"; o Importar espera dizendo o motivo. Fechar o painel ou Cancelar termina a Worker.
  - O leitor do .skp é passado ao motor: a Worker o importa direto (o formato `iife` das Workers do projeto não
    aceita `import()` dentro dela); sem Worker, sob demanda — o OpenSKP segue fora do bundle do editor.
  - Medido no Chromium, build de produção, TERRAÇO real (abrir → reconhecer → contorno → reconhecer de novo):
    `.skp` 111 MB: 19 s + 22 s + 0,1 s + 14 s, maior pausa da página **32 ms**, 35 paredes / 144,3 m;
    `.dae` 153 MB: 0,3 s + 8 s + 0,1 s + 19 s, maior pausa **32 ms**, 35 paredes / 144,3 m.
- [x] F4 — hipótese mudada rápida (17/12, "sim"). Medido antes de mexer (TERRAÇO, Node): ler 1,9–3,0 s, planos
  0,2 s, **achar as paredes 6,7–16,2 s** — o tempo estava em `paredesDosPlanos`, que comparava cada plano com todos
  os outros, duas vezes (25–35 mil planos). Feito:
  - `indiceDosPlanos` (faixas de 1° de direção, com a volta em ±90°, e ordem de `d`): candidatos sem comparar todos;
    as mesmas condições de antes sobre um superconjunto, na mesma ordem. Antigo × novo no TERRAÇO (.dae e .skp, três
    hipóteses): **idênticos**; o reconhecimento inteiro de 9–18 s para 2–3 s.
  - `lerParaReconhecer` / `reconhecerNoLido`: o motor guarda o arquivo lido (triângulos e planos); só "ignorar grupos
    pelo nome" relê. Reaproveitado = lido de novo nas 8 comparações no TERRAÇO.
  - Chromium, build de produção, TERRAÇO: `.skp` reconhecer 22 → 2,5 s, hipótese mudada 14 → 0,18 s; `.dae` 8 → 2,1 s
    e 19 → 0,12 s; maior pausa da página 32 ms. Abrir o `.skp` (OpenSKP) segue 19–30 s — não mexido.
- [x] F5 — as pendências que não dependem do usuário, junto com o F4 no mesmo PR (17/12):
  - **`.skp` grande**. Medido no Chrome instalado (build de produção, só abrir): `.skp` reais de 107, 122, 144 e
    162 MB abriram; os de 183 e 203 MB esgotaram a memória do JavaScript (≈4 GB por aba) e **a aba inteira parou** —
    não chega erro nenhum à página (nem `onerror` da Worker; uma trava Web Locks também não ajuda: a página morre
    junto). No Node, sem esse teto, o de 251 e o de 504 MB param no `toDAE` ("Invalid string length": texto acima de
    ~512 MB; o TERRAÇO dá 384 MB de COLLADA). Em C:/D/ALPA, 136 dos 1.162 `.skp` têm 150 MB ou mais. Feito, mantendo
    "tentar sempre": a partir de 150 MB o painel avisa ANTES de ler (pode fechar a aba; como deixar o arquivo mais
    leve) e lê só com "Ler mesmo assim"; o "Invalid string length" virou mensagem em português com a saída.
  - **Abrir o `.skp` (19–30 s)**: perfil de CPU no TERRAÇO — o tempo é do OpenSKP: normais suavizadas para desenho
    (`addSide`/`buildLocalFaceGroups`/`smoothCornerNormals`, que o reconhecimento não usa), formatar os números do
    XML (`fmtFloat`) e coleta de lixo. Sem opção para pular as normais. O `buildInstancedScene` (uma cópia por
    definição, não por colocação) mediu 13,7 s / 3,0 GB no TERRAÇO (contra ~28 s / 4,8 GB) e 47,6 s / 6,5 GB no de
    251 MB (contra 8,8 GB) — ganho que não resolve os grandes e pede um caminho de leitura novo, com o risco de
    divergir das 35 paredes de referência como o caminho (b) divergiu. Não mexido; ver Pendências.
  - **Face solta com tag oculta**: contado em 80 `.skp` reais de C:/D/ALPA (77 lidos): 12 têm tag oculta, só 2 têm
    face marcada direto com tag oculta — 29 de 182.366 faces e 11 de 536.427 (teto: não confere se o grupo dela já
    sai por outra tag). Sem caminho pela API pública do OpenSKP (`parseToRaw` não é exportado). Não mexido.
- [x] Experimento — leitura instanciada (`buildInstancedScene`, 17/12, sem código no repositório): triângulos direto
  da cena instanciada, com o nome de cada grupo. TERRAÇO: as mesmas 35 paredes do caminho atual e do `.dae` do
  SketchUp, metade do tempo, nomes reais ("Agrupar#9"). Mas em 3 de 7 `.skp` reais as paredes mudam (BERNARDINO
  79 × 83, predio4 35 × 22, predio9 27 × 28) com a geometria igual a menos de 1 mm: o RECONHECEDOR é sensível a
  ruído sub-milimétrico (uma causa achada: parede paralela ao eixo x com ruído em `nx` cai em −90° e +90° e o
  plano vira dois; corrigir só ela não bastou). Não trocado. Achou o vazamento abaixo.
- [x] F6 — tag oculta HERDADA (17/12): peça com tag visível DENTRO de grupo com tag oculta passava (a malha do
  OpenSKP só diz a tag mais próxima). No TERRAÇO, 237.833 triângulos de árvores da tag "TREE" dentro de "GARDEN 1";
  o `.dae` do SketchUp tem só as cópias visíveis. `sobTagOculta`: a árvore da cena marca quem está debaixo de tag
  oculta; a malha é casada por definição + posição + profundidade (coincidência ambígua = fica). Depois: TERRAÇO
  1.005.763 triângulos (= a leitura instanciada), predio4 e predio9 −31 mil cada; paredes iguais nos 7 `.skp`.
- [x] Pedido ao OpenSKP (face solta com tag oculta, repro sintético): https://github.com/iamahsanmehmood/openskp/issues/951
- [x] F7 — reconhecedor estável a ruído (17/12). Sem o `.dae` do BERNARDINO, o critério passou a ser: 0,001 mm de
  ruído nos vértices (3 sementes) e a leitura instanciada não podem mudar NENHUMA parede. Causas achadas e tiradas,
  uma a uma, nos 7 `.skp` reais: (1) caixinhas fixas de 0,5° × 5 mm com d pela normal de cada triângulo (longe da
  origem o erro da normal vira mm); (2) o corte do círculo em ±90°, onde fica toda parede alinhada a y; (3) limite de
  largura nos agrupamentos, que cortava contínuos onde o ruído mandasse — no predio4 há face larga em quase todo
  centésimo de grau perto de 0°, e um plano a 0,46° da parede a tornava "fina"; (4) triângulo degenerado (fio de
  27 mm, Apto 32) virando face vertical de altura zero; (5) medidas exatamente no limite (FOLGA de 0,5 mm). Agora:
  grupos de direção por pico (só faces ≥ 20 mm), círculo aberto no maior vão, plano novo num salto de d > 5,5 mm.
  Duas regras do pareamento mudaram de base: "fino" vale por TRECHO (a jardineira 2 m adiante no mesmo alinhamento
  tirava a platibanda), e parede inteira dentro de outra mais grossa sai (o vidro no meio do vão — antes só saía por
  dividir o plano com a folha da porta). Resultado: os 7 `.skp` iguais com os 3 ruídos e com a leitura instanciada.
  Paredes (produção → agora, `prepararCollada`): TERRAÇO 35 → 42 (as 35 + as 5 de platibanda confirmadas pelo
  usuário + 2 trechos de platibanda), Apto 32 10 → 18 (paredes internas de 1 m, como as outras desse modelo),
  predio4 22 → 62 (a maioria do contorno; 3–4 na linha da fachada com janelas, 264–547 mm × 2,5 m, parecem
  armário/esquadria), predio9 28 → 50, BERNARDINO 83 → 85, SALA REUNIAO 1 → 1, SALA 305 0 → 1.
  Chromium (build, Worker): TERRAÇO 42 paredes / 190,8 m, reconhecer 1,9 s, maior pausa 22 ms.
- [x] F2 / F8 — leitura pela cena instanciada (17/12, pedido "faça"). `utils/lerSkp.ts` (era `skpParaCollada.ts`)
  lê `buildInstancedScene` direto em triângulos do kernel, sem passar por COLLADA: grupo oculto e tag oculta (também
  herdada) ficam de fora pela árvore da cena; a origem de cada triângulo é o nome real mais próximo (grupo, ou a
  definição quando a instância não tem nome) e "ignorar pelo nome" testa a cadeia inteira (estante dentro de
  "Mobiliário" sai). `frontSideOnly` NÃO é usado: tirar a cópia do verso mudava paredes em 1–2 mm. Conferência nos 7
  `.skp` reais (Node, regra de ignorar desligada): os mesmos triângulos e as mesmas paredes da leitura antiga, 0
  diferenças. Abrir: TERRAÇO 58 → 24 s, predio4 46 → 5 s, predio9 57 → 13 s, SALA REUNIAO 11 → 4 s, Apto 32 4,5 → 2,2 s;
  memória TERRAÇO 3,9 → 2,8 GB. Com a regra de ignorar ligada, o predio4 ganha 6 paredes (62 → 68): na leitura antiga
  o nome do nó era o do MATERIAL, e "ALUMINIO" casava com `/lumin/` (luminária) — os caixilhos saíam por engano.
  Chromium (build, Worker): TERRAÇO 42 paredes / 190,8 m, abrir 20,6 s, reconhecer 1,6 s; e abriram .skp que antes
  derrubavam a aba: 187 MB (18,6 s), 238 MB (76 s), 256 MB (31 s), 302 MB (67 s), 391 MB (158 s), 480 MB (218 s);
  maior pausa 33–35 ms, nenhum erro. Aviso de arquivo grande passou de 150 para 300 MB e fala da demora.
- [x] F9 — entorno ignorado pelo nome (18/12). Diagnóstico da FACHADA NOVA r107: 2.140 das 2.285 paredes vinham do
  grupo "Vizinhanca do barulho pro entorno" (o prédio vizinho, ~34 andares); do modelo, 145. A regra padrão ganhou
  `entorno|vizinh`: r107 2.285 → 158, r106 2.276 → 150; os outros 7 `.skp` sem mudança. Tempo (Node, r107): OpenSKP
  36 s, triângulos 2,5 s, planos 16 s, pareamento 6,5 s — o peso são 7 milhões de triângulos de esquadria e planta
  ("Janela+Integrada…", "Janelas maxim-ar", "Swiss Cheese Plant"); sem o entorno, reconhecer 20 → 17,7 s.

## Pendências

- ~~F3~~ e ~~hipótese mudada lenta~~ feitos (17/12, F3 + F4): hipótese mudada 0,1–0,2 s no TERRAÇO.
- ~~Abrir o `.skp` leva 19–30 s no TERRAÇO~~ — com a leitura instanciada (F8), ~20 s no navegador e 24 s no Node
  (era 58 s); o resto é o próprio OpenSKP.
- **Face solta com tag oculta entra na importação** (2 de 77 `.skp` reais, ≤ 40 faces — F5): o OpenSKP 1.11 só
  expõe tag por instância na cena. Pedido aberto no projeto: openskp#951.
- ~~Reconhecedor sensível a ruído sub-milimétrico~~ resolvido (F7); a troca de leitura veio no F8.
- **Caixa alta e funda vira parede** (F7, predio4): sem o "fino" valendo pelo plano inteiro, um armário de 2,5 m
  encostado (ou camadas da fachada com janela) pareia como parede de 264–547 mm. É geometria igual à de parede; o
  filtro é o nome do grupo ou apagar na Planta.
- ~~Nomes de grupo perdidos com `.skp`~~ — voltaram (F8). Nos modelos reais, a maioria dos grupos se chama
  "Agrupar#N" (o nome que o SketchUp dá), e esses não ajudam a ignorar nada.
- `emendarColineares` (a emenda de vãos livres, compartilhada com o importador DXF) compara cada parede com todas:
  12 mil paredes sintéticas = 1,3 s; no TERRAÇO real, ~30 ms. Na fachada de 2.285 paredes não era o que pesava (F9).
- **Modelo de render com milhões de triângulos de esquadria leva 17–24 s para reconhecer** (F9): o peso é separar os
  planos (16 s no r107). Ignorar janela pelo nome pode estragar a leitura dos vãos — não feito sem medir.
- ~~`.skp` acima de ~160 MB derruba a aba~~ — com o F8 abriram até 480 MB (o maior medido). Acima de 300 MB o painel
  avisa que demora minutos; acima de 480 MB não foi medido.
- Fora deste plano: `__tests__/sindicoPortalDocumentosEdital.test.ts` falha só no Windows (procura `\n` e o
  checkout local é CRLF); no CI (LF) passa.

## Verificação

`.skp` reais ficam fora do repositório (é público): conferência na máquina, como `dxfPlantasReais.test.ts`.
