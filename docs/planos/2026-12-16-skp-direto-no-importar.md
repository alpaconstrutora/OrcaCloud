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
- [ ] F2 — fora (decisão de 16/12: caminho (a)); só se o usuário pedir os nomes de volta

## Pendências

- ~~F3~~ e ~~hipótese mudada lenta~~ feitos (17/12, F3 + F4): hipótese mudada 0,1–0,2 s no TERRAÇO.
- Abrir o `.skp` leva 19–30 s no TERRAÇO (a conversão do OpenSKP), sem travar a tela. Não mexido.
- **Face solta com tag oculta entra na importação**: o OpenSKP 1.11 só expõe tag por instância na cena (`parseSkp`
  tem `Face.layer`, a cena não). Resolver pede mudança no OpenSKP (relatar ao projeto, sem arquivo de cliente) ou
  ler pelo `parseSkp`. Na prática o SketchUp põe tag em grupo/componente; só vale atacar se aparecer caso real.
- **Nomes de grupo perdidos com `.skp`** ("ignorar móvel/instalação pelo nome" e o lote pelo nome do grupo não
  valem para `.skp`; valem para `.dae`) → F2, só se pedido.
- **`.skp` de 110–155 MB** usa ~3 GB na Worker: passou no Chromium desta máquina; em máquina com pouca memória a
  aba pode cair (a mensagem manda exportar o `.dae`). Sem medição em máquina fraca.
- Fora deste plano: `__tests__/sindicoPortalDocumentosEdital.test.ts` falha só no Windows (procura `\n` e o
  checkout local é CRLF); no CI (LF) passa.

## Verificação

`.skp` reais ficam fora do repositório (é público): conferência na máquina, como `dxfPlantasReais.test.ts`.
