# Espelho 3D: geometrias que ficavam na GPU

## Pedido original

Sessão de 13/12/2026. No teste "prédio como o Garden" (P3 do Espelho), o relatório dizia:

> **Memória do Espelho 3D:** a cada troca de forma, de luz ou de seleção, ele guarda um pouco mais de geometria. Isso
> já acontecia antes destes PRs e ainda não investiguei.

Resposta do usuário (13/12/2026): **"Implementar as duas coiasa que Ficaram abertas"**. A outra é mover a planta de
fundo de pavimento (`docs/planos/2026-12-13-mover-prancha-de-pavimento.md`).

## Causa (verificada no navegador)

Sonda `c:/tmp/pwtest/sonda-vazamento-espelho.cjs`, fora do repositório porque o jsdom não tem WebGL. Ela monta o
`Espelho3D` de verdade com uma torre sintética, troca a luz e a seleção, e registra cada geometria que passa pela cena,
cada `dispose()` e cada registro do renderer (`addEventListener('dispose')`).

- **Antes:** a contagem na GPU (`renderer.info.memory.geometries`) ia de 5 a 24 em 4 trocas de luz e 4 seleções. A
  cena tinha só 5 a 8 geometrias.
- Toda geometria que saía da cena **recebia** `dispose()`, mas logo depois era **registrada de novo** pelo renderer
  ("REG … JÁ LIBERADA"). Ninguém mais a liberava.
- **Por quê:** `Espelho3DCena` criava e liberava as geometrias (`useMemo` + `useEffect`) no componente que desenha o
  `<Canvas>`, isto é, no React do DOM. As malhas vivem no reconciliador do próprio `<Canvas>`, que troca a geometria da
  malha depois. O efeito liberava a antiga, um quadro ainda a desenhava e o renderer a registrava outra vez.

## Itens

- [x] **1. As geometrias passam para dentro do `<Canvas>`.** `CorpoDaCena` recebe tudo o que vai dentro do
  `<Canvas>`: as luzes, o chão, as malhas, as arestas, a escolhida, os vizinhos, os rótulos e os controles. Assim o
  efeito que libera roda no mesmo reconciliador das malhas. `Espelho3DCena` fica só com o `<Canvas>` (câmera, sombra,
  toque fora). `medidasDaCena` dá aos dois as mesmas contas.
  - **Pronto quando:** a sonda mostra a GPU igual às geometrias presentes em cada passo, sem nenhum "JÁ LIBERADA".
  - **Feito (13/12):** inicio 5 · luz 5, 5, 8, 5 · seleção 7, 7, 7, 7. O harness
    `docs/spikes/espelho-vendas-3d/passeio.mjs`, com servidor novo, passou nos 40 itens, sem erro de console. tsc
    limpo; Espelho 35 arquivos / 462 testes.
- [x] **2. PR, CI todo verde, merge, `conferir-producao.sh`.** Feito: PR #1067, CI verde, squash cdb6dc6 em 13/12/2026;
  o domínio serve cdb6dc6.
