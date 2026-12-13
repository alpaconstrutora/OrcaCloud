# Guarda-corpo na cópia do pavimento tipo

## Pedido original

Sessão de 13/12/2026, depois do teste "prédio como o Garden" (P3 do Espelho). O relatório dizia:

> 1. **Varanda some nos andares copiados (o mais sério).** Nas cópias do pavimento-tipo vão as paredes e os limites,
>    mas não os guarda-corpos. Sem o guarda-corpo, a varanda não fecha e não vira ambiente: no Garden somem de 5,7 a
>    15,3 m² por unidade em cada andar copiado. Isso muda a área da unidade nas cópias, não só o Espelho.
> 2. **Pedacinho solto derruba a forma exata.** […]
>
> Ataco o 1 primeiro, depois o 2?

Resposta do usuário (13/12/2026): **"sim"**

O item 2 (pedaço < 1 m² na união do contorno da unidade) é outro PR, depois deste; fica registrado em
`docs/planos/2026-12-11-planta-inteligente-no-espelho.md` (P3).

## Causa (verificada)

- Desde o kernel 0.111.0 (#958), o guarda-corpo preso nas duas pontas FECHA ambiente (`trechosDoGuardaCorpo`, em
  `utils/blueprintKernel/arrangement.ts`): a varanda em U só vira cômodo com ele.
- `sincronizarPavimentosVinculados` (em `utils/blueprintKernel/commands.ts`) copia paredes, aberturas, estrutura,
  telhado, etiquetas e o separador. **Guarda-corpo não está na lista.**
- No Garden (estudo real, só leitura), com o andar das unidades como tipo: o tipo tem 8 guarda-corpos, 185 paredes e
  12 limites. A cópia tem 0 guarda-corpos, 185 paredes e 12 limites. Em cada cópia somem as 8 varandas (`uso`
  VARANDA, de 5,7 a 15,3 m²), e a área de cada unidade cai do mesmo tanto.

## Itens

- [x] **1. A cópia leva os guarda-corpos do tipo.** Feito: 4 testes novos em
  `__tests__/blueprintPavimentoTipo.test.ts`. Os 3 de comportamento falharam antes, e o canônico é proteção. As três peças de "o que é do tipo" (como o separador, #976):
  - a lista de `sincronizarPavimentosVinculados`: todos os guarda-corpos do tipo, com uid `uidDaCopia`, pontos e
    peças copiados;
  - o gatilho `tocouArquiteturaDeTipo`: criar, mudar, mover ou apagar guarda-corpo no tipo re-deriva as cópias;
  - a recusa (`alvosDoComando` + `recusarEdicaoEmPavimentoVinculado`): na cópia, `AddGuardaCorpo`,
    `SetGuardaCorpoProps`, `MoveGuardaCorpo` e `DeleteGuardaCorpo` dão `LEVEL_LINKED`.

  **Pronto quando:** em `__tests__/blueprintPavimentoTipo.test.ts`, com uma varanda em U fechada por guarda-corpo no
  tipo:
  - a cópia tem a varanda com a mesma área;
  - o guarda-corpo traçado depois do vínculo nasce na cópia;
  - mudar, mover e apagar no tipo acompanham na cópia;
  - os quatro comandos na cópia são recusados;
  - o canônico faz ida e volta byte a byte.

  Os quatro testes falham antes do conserto.

- [x] **2. Bump do kernel 0.123.0 → 0.124.0.** Feito:
  - com a string em 0.123.0, passaram goldens, marcos e plantaApi (7 arquivos, 23 testes) e os 599 arquivos da
    Planta (6.512 testes);
  - depois do bump, mudaram só os 6 hashes dos goldens e as chaves `modelo`/`resultado` dos marcos (nenhuma
    contagem);
  - no bundle da planta-api, mudou só a linha da versão.

  Texto original do item:, pela receita conhecida:
  1. goldens, marcos e testes de kernel passam com a string antiga;
  2. nota em `units.ts`;
  3. `sed` nas asserções;
  4. hashes;
  5. marcos (`GRAVAR_MARCO=1 GRAVAR_MARCO_PREDIO=1`; só `modelo`/`resultado` mudam);
  6. bundle da planta-api por último.

  **Pronto quando:** a suíte de kernel passa e o diff dos marcos é explicado. Se um marco mudar de área, é a varanda
  que voltou nas cópias, e isso fica dito.

- [x] **3. Quantos estudos reais mudam.** **Resultado (13/12/2026, SELECT no banco):**
  - Rascunhos: 3 estudos têm guarda-corpo num pavimento tipo com cópias, e são as 3 plantas descartáveis ARQUIVADAS
    do teste ("ZZ TESTE Prédio como o Garden").
  - Versões publicadas: 0.
  - Nenhum estudo real muda hoje. O Garden ainda não tem pavimento tipo.

  Texto original do item: Contagem só por SELECT: estudos com pavimento tipo que tem guarda-corpo e
  cópias.

  **Pronto quando:** o número está aqui e no PR. Ao abrir um desses estudos, as cópias ganham os guarda-corpos e as
  varandas. Isso muda a área das unidades nas cópias e os metros de guarda-corpo no quantitativo, e é o certo.

- [x] **4. PR, CI todo verde, merge, `conferir-producao.sh`.** Feito:
  - PR #1061: 18 jobs verdes, squash 50eabc5 em 13/12/2026;
  - o domínio serve `main` (aefdd5e, que inclui o #1062);
  - no teste do Garden as cópias saem iguais ao tipo, com as varandas (128/128 unidades com a forma, mesma área nos
    16 andares).
