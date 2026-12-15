# Painel Pavimentos agrupado por torre, uma linha por pavimento, ambientes dentro do pavimento

## Pedido original

> Veja o painel lateral sessao pavimentos, tudo bagunçado, misturando torre A com torre B etc.
> Sugestão: Hieraquia - Agrupar por torres e dentro de cada torre os pavimentos
> Outro ponto: não gosto de empilhamento: Veja exemplo. "Torre A · Pavimento 3 / cota 8.70 m · pé-direito 3.00 m · 0 parede(s) / Não ligado aos andares"
> Fazer tudo em uma linha apenas, Se o usuário quiser mais detalhes em clica e expande para baixo como é feito com pavimentos. Assim o painel lateral fica menos extenso e mais compacto. Não podemos ter painel enormes.
> Verifique se é conveniente colocar a sessao ambientes dentro de cada pavimento, ficando (torre > pavimento > ambientes)

A proposta foi aprovada em 14/12/2026 ("Aprovado"): torre › pavimento em uma linha › resumo dos ambientes, sem a
lista.

## Decisões

- **A torre vem da ligação com os andares do Empreendimento**, a mesma de
  `utils/blueprintAndaresNaPlanta.ts`. Não vem do nome, que seria uma segunda fonte.
- **Grupos, nesta ordem:**
  - cada torre (por nome);
  - "Compartilhados" (pavimento de 2+ torres);
  - "Não ligados aos andares".
- **Quando não há grupo:** sem Empreendimento, enquanto as torres são lidas, ou com nenhum pavimento ligado, a lista
  fica plana, sem cabeçalho de grupo. Um grupo único "Não ligados" só ocuparia linha.
- **Nome dentro do grupo da torre:** sem o prefixo "Torre A · ". É só na tela; o nome inteiro aparece no `title` e
  continua no `aria-label` do rádio.
- **Linha do pavimento:**
  - seta, rádio (ou caixa nas vistas), nome, ícone da planta de fundo, ⚠ com o número de avisos (só no ativo),
    cota e ⋮;
  - a seta abre os detalhes: cota, pé-direito e paredes, a torre, cópia ou tipo, ambientes e plantas de fundo;
  - o pavimento ativo nasce aberto; depois, só o clique na seta abre ou fecha.
- **Ambientes dentro do pavimento:**
  - Todo pavimento mostra "N ambientes", contados em `model.spaces`.
  - O ativo mostra também:
    - a área útil e a construída;
    - o botão "Abrir tela Ambientes";
    - os avisos que impedem ambiente de fechar (pontas soltas, vãos, guarda-corpo sem encostar), com os mesmos
      botões de antes.
  - A lista de ambientes NÃO volta ao painel. Pedido de 05/12: "mais de 100 ambientes em um painel lateral
    estreito… confuso".
  - A seção "Ambientes" do painel sai. O botão Ambientes do ribbon fica.
- **Cabeçalho da torre:**
  - abre e fecha o grupo; o estado fica guardado no navegador
    (`usePersistedState('blueprint:pavimentos:gruposFechados')`);
  - o grupo do pavimento ativo não fecha sozinho;
  - nas vistas, uma caixa mostra ou esconde a torre inteira, e nunca esconde todos os pavimentos.

## Passos

- [x] `utils/blueprintPavimentosPorTorre.ts` (puro): `gruposDosPavimentos(niveis, situacaoDe)` e
  `nomeNaTorre(nome, torre)`, com teste.
- [x] `PainelPavimentos`:
  - grupos e linha única com detalhes na seta;
  - prop `ambientes` (contagem, bloco do ativo, avisos, abrir);
  - teste novo + ajuste de `PainelPavimentosFundo` e `PavimentosDasTorres`.
- [x] `BlueprintEditor`: o bloco da seção Ambientes vira o `doAtivo` do painel, e a seção sai de
  `SECOES_DO_PAINEL`. Ajuste dos testes do editor que abriam a seção.
- [ ] Verificação:
  - `vitest --changed origin/main`, mais os `BlueprintEditor*` e `BlueprintCanvas*`;
  - `tsc` e `check-ui-standard`;
  - PR, CI verde, merge, produção.
- [ ] Garden: "Importar do Empreendimento › Ligar às torres" casa pelo nome ("Torre A · Pavimento N"). Depois de
  ligado, o painel agrupa. A ligação é com o usuário.

## Estado

- Verificação local (14/12):
  - `vitest --changed origin/main`: 10 arquivos. 393/397 na primeira rodada; o teste "monta com… o painel de ambientes" ainda
    procurava a seção. Corrigido, `BlueprintEditor.test.tsx` + `blueprintSobreposicaoUI.test.tsx` deram 319/319, rodando
    sozinhos (os tempos esgotados da sobreposição eram carga da máquina).
  - Painel: 74/74.
  - `tsc` 0.
  - `check-ui-standard` 0 em `PainelPavimentos` e `BlueprintEditor`.
- Print: harness `docs/spikes/pavimentos-por-torre/` (o `PainelPavimentos` real, dados sintéticos, 307 px).
