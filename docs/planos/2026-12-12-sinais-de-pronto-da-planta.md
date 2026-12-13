# Sinais de "pronto" da Planta Inteligente (para os roteiros de conferência)

## Pedido original

> Por que os testes com a planta inteligente são tão demorados?

Resposta da sessão: os roteiros de conferência Playwright (`c:/tmp/pwtest/conferencia-*.cjs`, fora do
repositório) esperam 35–51 s em `waitForTimeout` fixos por não saber quando o editor está pronto. Foram
propostas 3 ações; o usuário respondeu:

> Faça os 3

Sessão de 12/12/2026. Este plano é a **ação 2**: sinais de "pronto" no editor, para o roteiro esperar o
sinal em vez de tempo fixo. (As ações 1 e 3 — e a troca dos `waitForTimeout` nos roteiros — são de outras
frentes; os roteiros não são editados aqui.)

## Decisões tomadas

| Data | Pergunta | Resposta |
|---|---|---|
| 12/12/2026 | Formato do sinal do 3D: contador de quadros ou "pronto"? | **Os dois úteis, sem custo por quadro**: `data-3d-cena` (sobe a cada troca de modelo) + `data-3d-pronto="nao"/"sim"`. Um contador de quadros escrito a cada quadro custaria um `setAttribute` por quadro para sempre; o "sim" para de escrever ao ficar pronto. A cena permite esperar o 3D da edição NOVA (cena maior que a lida antes de editar, e `data-3d-pronto="sim"`). |
| 12/12/2026 | Quando o 3D está pronto? | Depois de **2 quadros** desenhados da cena atual (o 1º `useFrame` roda antes do 1º render) com **nenhum `.glb` pendente** no Suspense. Peça que entra no Suspense depois do pronto derruba para "nao" até chegar. |
| 12/12/2026 | `limpo` (nada editado) no `data-rascunho`? | Vira `salvo` — para quem espera, os dois dizem "nada por gravar". O vocabulário pedido é `salvo | sujo | salvando | erro`. |
| 12/12/2026 | `data-planta-estado` nas vistas sem canvas 2D (3D, fachada, corte)? | `pronta` assim que o rascunho carregou; o 3D tem o próprio sinal. Exigir o canvas 2D nelas travaria o roteiro para sempre (a vista é lembrada em `localStorage`). |
| 12/12/2026 | Como o 2D avisa o 1º desenho sem custo? | Prop `onPrimeiroDesenho` do `BlueprintCanvas`, num efeito declarado DEPOIS do efeito de desenho (efeitos rodam na ordem), uma vez por montagem: um `setState` por carga, nunca por quadro. Recarregar desmonta o canvas e o aviso volta a valer. |
| 12/12/2026 | `data-ferramenta` (opcional)? | Feito: custa um atributo e o roteiro já tropeçou na ferramenta Parede lembrada. |

## Plano

1. **`utils/blueprintSinaisDePronto.ts`** (novo) — `sinalDoRascunho`, `estadoDaPlanta`, classe `SinalDo3d`
   (escreve no DOM por `setAttribute`) e o registro `<canvas>` → sinal.
   *Pronto quando:* `__tests__/components/BlueprintSinaisDePronto.test.tsx` passa (inclui "custo zero depois
   do pronto: o quadro não toca mais no DOM").
2. **`components/blueprint/BlueprintCanvas.tsx`** — prop `onPrimeiroDesenho`.
   *Pronto quando:* o editor fica `pronta` só depois da montagem do canvas (teste do item 3).
3. **`components/blueprint/BlueprintEditor.tsx`** — raiz com `data-planta-estado`, `data-rascunho`
   (do MESMO `editor.saveState` do rótulo "Rascunho salvo") e `data-ferramenta`.
   *Pronto quando:* `BlueprintEditor.test.tsx` › "sinais de pronto" passa: `carregando`→`pronta` com o
   `loadBranchModel` segurado, e `sujo`→`salvando`→`salvo` com o `saveDraft` segurado.
4. **`components/blueprint/Blueprint3DViewer.tsx`** — `data-3d-cena`/`data-3d-pronto` no contêiner;
   `ContadorDeQuadros` dentro do `<Canvas>`; `PecaPendente` no fallback do Suspense dos `.glb`. Vale para
   toda prévia que usa o viewer (`PreviaDoComponente`, `PreviaDaEsquadria`, `PreviaDaEscada`,
   `EnviarCorteDaUnidade`, aba 3D).
   *Pronto quando:* typecheck limpo; o comportamento do sinal é o do item 1 (o 3D não roda no jsdom).

## Estado

- [x] 1 — `utils/blueprintSinaisDePronto.ts` + testes
- [x] 2 — `onPrimeiroDesenho` no canvas
- [x] 3 — atributos na raiz do editor + testes de componente
- [x] 4 — sinal do 3D no viewer
- [ ] Conferência num navegador real com os roteiros (fica com quem cuida de `c:/tmp/pwtest`)

## Como o roteiro espera

```js
// editor aberto, rascunho carregado e planta desenhada
await p.waitForSelector('[data-planta-estado="pronta"]');
// depois de editar: autosave gravado (1,5 s de debounce + gravação)
await p.waitForSelector('[data-rascunho="salvo"]');
// a ferramenta ativa (ex.: não começar com a Parede lembrada)
await p.waitForSelector('[data-ferramenta="selecionar"]');
// 3D (aba 3D ou prévia): a cena atual desenhada, com os .glb já chegados
await p.waitForSelector('[data-3d-pronto="sim"]');
// 3D depois de uma edição: espere a cena SEGUINTE
const cena = Number(await p.getAttribute('[data-3d-cena]', 'data-3d-cena'));
// …edita…
// (cena MAIOR, não "+1": um gesto pode trocar o modelo mais de uma vez)
await p.waitForFunction((n) => {
  const el = document.querySelector('[data-3d-cena]');
  return !!el && Number(el.getAttribute('data-3d-cena')) > n && el.getAttribute('data-3d-pronto') === 'sim';
}, cena);
```

⚠️ A raiz do editor fica `hidden` quando uma tela (Quantitativos, Ambientes…) está aberta — use
`waitForSelector(..., { state: 'attached' })` nesse caso. Com mais de um 3D na página (lado a lado + prévia),
escope o seletor pelo contêiner.

## Verificação

- `npx vitest run __tests__/components/BlueprintSinaisDePronto.test.tsx`
- `npx vitest run __tests__/components/BlueprintEditor.test.tsx`
- `NODE_OPTIONS=--max-old-space-size=8192 npm run typecheck`
