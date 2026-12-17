# Ler o .skp direto em "Importar do SketchUp" (OpenSKP)

## Pedido original

> avalie esse repositorio https://github.com/ingelibre/ingetrazo
>
> Aprofunde nos dois
>
> Frente para 1 e 2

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
| 16/12 | Caminho (a) ou (b); teto de tamanho do `.skp` | _pendente_ |

## Plano

- **F0** `utils/colladaParaKernel.ts` — `<triangles>` lido por laço, sem `push(...)`. Pronto quando: teste
  "um <triangles> com 300 mil triângulos num <p> só não estoura a pilha" em `__tests__/colladaParaKernel.test.ts`
  falha antes (RangeError) e passa depois.
- **F1** (depende da decisão) `package.json` + leitor `.skp` em `utils/` + `PainelImportarCollada.tsx`: aceitar `.skp`,
  ler fora da thread da tela, filtrar tags ocultas, passar pelo mesmo `prepararCollada`. Pronto quando: TERRAÇO r8
  `.skp` dá as mesmas 35 paredes / 144,3 m do `.dae` do SketchUp, conferido na tela.
- **F2** (só se (b)): triângulos com nome, para manter "ignorar móvel pelo nome" e o lote por grupo. Pronto quando a
  divergência (a)×(b) estiver explicada e o TERRAÇO bater com a referência.

## Estado

- [x] F0 — nesta frente
- [ ] F1 — aguarda decisão
- [ ] F2 — aguarda decisão

## Verificação

`.skp` reais ficam fora do repositório (é público): conferência na máquina, como `dxfPlantasReais.test.ts`.
