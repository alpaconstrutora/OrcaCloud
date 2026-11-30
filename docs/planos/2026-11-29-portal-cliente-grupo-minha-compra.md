# Portal do Cliente: grupo "Minha compra" no menu (cliente com condomínio)

## Pedido original
> 1. vamos deixaar para sessão do Portal do Investidor. Mas anote para verificqrmos mais tarde.
> 2. No portal do cliente temos manutencao e financeiro duplicados porem um conjunto diz respeito a condominio e o outro a compra de imovel , isto para os caso cujo cliente é do tipo venda e condomínio.
> Para não confundir. Vamos agrupar no sidebar tudo que diz respeito a venda de unidades da mesma maneira que condominio esta agrupado no sidebar> no exemplo do print ( contratos, financeiro e manutencao) referrence a venda de unidades.
> preparare um plano
>
> Sessão 708dea0d · 29/11/2026 (plano aprovado no plan mode), com o print do menu lateral de José Roberto Gomes ("Venda e Condomínio"): Dados da Unidade, Documentos, Contratos, Financeiro, Manutenção e o grupo Condomínio aberto.

## Decisões tomadas com o usuário (29/11)
| Pergunta | Resposta |
|---|---|
| Abas do grupo | **Contratos, Financeiro, Manutenção.** Dados da Unidade e Documentos ficam soltos. |
| Nome | **Minha compra** (e "Minha locação" para Locação e Condomínio) |
| Quando aparece | **Só quem tem condomínio:** Venda e Condomínio, e também Locação e Condomínio. Quem é só Vendas ou só Locação continua com a lista simples. |
| Celular | **Sim, na folha "Mais" e no título do cabeçalho.** A barra de baixo fica como está. |
| Teste instável do Portal do Investidor | Fica com a sessão daquela frente; **anotar para conferir depois** (passo 0). |

## Contexto
Para o cliente "Venda e Condomínio", o menu lateral do link mostra Financeiro e Manutenção soltos (os da compra) e, dentro do grupo Condomínio, outro Financeiro (rateio) e outra Manutenção (do prédio). Os dois pares têm o mesmo nome e não se sabe qual é qual.

O grupo Condomínio já resolve isso para o lado do prédio. Em `components/ClientArea.tsx` (o `<aside>` do link, perto da linha 4337 em `origin/main`), ele é:
- um nó que só abre e fecha (`condominioAberto`, `aria-expanded`, chevron), nunca navega sozinho e mostra só o texto destacado quando um filho está ativo;
- subitens recuados (`ml-6 pl-3 border-l`) com `aria-current`;
- aberto automaticamente quando a aba ativa é dele (efeito perto da linha 255).

O resultado esperado: a compra ganha um grupo igual, "Minha compra", com Contratos, Financeiro e Manutenção dentro. No menu, cada Financeiro e cada Manutenção passam a morar sob o seu grupo.

## Plano

### Passo 0 — Anotar o teste instável do Portal do Investidor (memória, não código)
- Gravar a memória `project_teste_instavel_investidor_titulo.md` com uma linha no `MEMORY.md`. O conteúdo:
  - `__tests__/components/InvestorDashboardSair.test.tsx:74` ("item 7 … aba do navegador") falhou no CI do `main`, run #5597 de 29/11, commit `c2e1ffeb` do #857, que não toca no investidor.
  - O mesmo commit passa 5 de 5 rodando o teste sozinho.
  - Causa provável, ainda não reproduzida: o título da aba vem de um efeito separado (`components/InvestorDashboard.tsx:365-370`) e o teste confere logo depois do `findByRole`.
  - Correção sugerida: `await waitFor(() => expect(document.title).toBe(…))`, depois de reproduzir com a marca atrasada.
  - Dono: a sessão do Portal do Investidor (#825/#828).
- *Pronto quando* o arquivo existir e o índice apontar para ele.

### Passo 1 — Plano versionado (REGRA #6)
- Frente nova `git worktree add /c/D/frentes/portal-cliente-grupo-compra origin/main`, com `npm ci` próprio. O 1º commit copia este plano para `docs/planos/2026-11-29-portal-cliente-grupo-minha-compra.md`.
- *Pronto quando* o arquivo estiver no branch, com o pedido literal no topo.

### Passo 2 — A regra do grupo num lugar só (`utils/clientCategory.ts`)
- O arquivo já concentra "o que a categoria diz sobre o cliente" (`ehVendas`, `ehLocacao`, `ehCondominio`, `presetDeAbas`). A regra nova é:

  ```ts
  export const ABAS_DO_NEGOCIO = ['contratos', 'financeiro', 'manutencao'] as const;
  /** Grupo da compra/locação no menu: só quando o cliente também tem a aba Condomínio liberada. */
  export function grupoDoNegocio(category, liberadas): { rotulo: 'Minha compra' | 'Minha locação'; abas: string[] } | null
  ```

- Devolve `null` em três casos: sem `condominio` em `liberadas`; categoria que não é venda nem locação; ou nenhum dos três liberado.
- `abas` sai na ordem de `CLIENT_PORTAL_TAB_IDS` e só com as liberadas.
- *Pronto quando* `__tests__/clientCategory.test.ts` cobrir estes casos:

  | Categoria / abas liberadas | Resultado |
  |---|---|
  | "Venda e Condomínio" com as 6 abas do José Roberto | Minha compra: contratos, financeiro, manutencao |
  | "Locação e Condominio" | Minha locação |
  | "Vendas" sem condomínio | `null` |
  | "Condomínio" puro | `null` |
  | Venda e Condomínio sem a aba `condominio` liberada | `null` |

### Passo 3 — Menu lateral do link (`components/ClientArea.tsx`, `<aside>`)
- Estado `negocioAberto` e efeito irmão do `condominioAberto`, que abre o grupo quando `activeTab` é uma das abas dele. O tour depende disso: passos com âncora `aba-financeiro` navegam para a seção primeiro (`PortalTour`, `onNavigate`), e o grupo abre.
- No `desktopNavTabs.map`, a primeira aba do grupo vira o nó "Minha compra". O ícone é um da lucide, como `ShoppingBag`/`KeyRound`, escolhido no código. As outras abas do grupo não aparecem soltas.
- Os filhos usam as mesmas classes dos subitens do Condomínio e mantêm `data-tour={`aba-${id}`}`, para as âncoras do tour não mudarem (`__tests__/portalTourAnchors.test.ts`).
- O nó do grupo ganha `data-tour="grupo-negocio"`. Sem grupo (`null`), o menu fica idêntico ao de hoje.
- *Pronto quando*, a 1440 px pelo link do José Roberto:
  - o menu mostra Dados da Unidade, Documentos, "Minha compra" (com Contratos, Financeiro e Manutenção) e Condomínio;
  - abrir Financeiro abre o grupo;
  - o link de um cliente só de Vendas continua com a lista simples.
  - Print anexado ao plano.

### Passo 4 — Celular (`ClientArea.tsx`: folha "Mais" e cabeçalho)
- **Folha "Mais":** as abas que sobram aparecem em blocos com título (`text-xs font-medium text-gray-500`). Primeiro as soltas, depois "Minha compra" com as abas dela que estão no "Mais". Sem grupo, a lista fica como hoje.
- **Cabeçalho do celular:** com a aba ativa no grupo, o `<h1>` mostra "Minha compra › Financeiro" (truncado como hoje).
- A barra de baixo não muda (decisão do usuário).
- *Pronto quando*, a 390 px pelo link do José Roberto, o "Mais" mostra o bloco "Minha compra" com Manutenção e o cabeçalho de Financeiro diz "Minha compra › Financeiro". `casca.js` continua TUDO OK nos 5 links.

### Passo 5 — Testes de componente e checagens
- `__tests__/components/ClientPortalAjuda.test.tsx` (mesma montagem `montar`) ganha 3 casos:
  1. Cliente "Venda e Condomínio": o botão "Minha compra" tem `aria-expanded`, e os filhos Contratos, Financeiro e Manutenção ficam dentro dele.
  2. Cliente "Vendas": sem o nó do grupo.
  3. Celular: a folha "Mais" mostra o título "Minha compra".
- `npm run typecheck` sai com 0; `bash scripts/check-ui-standard.sh components/ClientArea.tsx` sai com 0; a suíte do portal (os 18 arquivos da F1) segue verde.
- *Pronto quando* tudo isso estiver verde e anotado no plano.

### Passo 6 — Publicação
- PR → todos os jobs verdes no SHA → `gh pr ready` + merge condicional → `conferir-producao.sh "Minha compra"` → os 5 links reais em produção (`casca.js`) e o print do menu do José Roberto a 1440 px.
- *Pronto quando* o domínio servir o commit com "Minha compra" no bundle e o print de produção estiver no plano.

## Fora de escopo
- Barra de abas de cima (`desktopTabsBar`) do cliente logado no app e do gestor: o pedido é o menu lateral do link.
- Renomear as abas ("Financeiro da compra"): o grupo já desambigua.
- O teste instável do investidor (passo 0 só anota).

## Verificação
- `npx vitest run __tests__/clientCategory.test.ts __tests__/components/ClientPortalAjuda.test.tsx __tests__/portalTourAnchors.test.ts` mais a suíte do portal.
- Playwright: `C:/tmp/pwtest/portal-cliente-celular/casca.js` (390 px, 5 links) e um script novo `menu-grupo.js` a 1440 px que abre o link do José Roberto e confere a ordem e o aninhamento do menu. Só leitura; os tokens ficam no scratchpad.

## Estado (29/11)
- [x] **Passo 0**: memória `project_teste_instavel_investidor_titulo.md`, com a linha "⏳ CONFERIR DEPOIS" no `MEMORY.md`.
- [x] **Passo 1**: frente `C:/D/frentes/portal-cliente-grupo-compra` a partir de `origin/main` `54ba2055`; este plano em `docs/planos/`.
- [x] **Passo 2**: `grupoDoNegocio` e `ABAS_DO_NEGOCIO` em `utils/clientCategory.ts`. `__tests__/clientCategory.test.ts`: 22/22, incluindo os 6 casos novos (Venda e Condomínio, Locação e Condominio, só liberadas, sem condomínio, condômino/síndico, nenhuma do negócio).
- [x] **Passo 3**: no `<aside>`, o nó "Minha compra"/"Minha locação" (ícone `KeyRound`), no lugar da 1ª aba do grupo, com `negocioAberto` aberto sozinho quando a aba ativa é dele. Os filhos mantêm `aba-<id>` (`portalTourAnchors` verde).
  - Prova `C:/tmp/pwtest/portal-cliente-celular/menu-grupo.js` a 1440 px, links reais: **TUDO OK**.

    | Cliente | Menu |
    |---|---|
    | José Roberto | Dados da Unidade, Documentos, **Minha compra** (Contratos, Financeiro, Manutenção), Condomínio |
    | Gabriela (preset) | … Documentos, **Minha compra** (Contratos, Financeiro), Suporte, Condomínio |
    | Aline, Tamara, Benedito | sem grupo |

  - Clicar no Financeiro da compra marca `aria-current` dentro do grupo (print `josé-menu-1440.png`).
- [x] **Passo 4**: no celular, a folha "Mais" mostra as soltas primeiro e depois o bloco "Minha compra" (`role="group"`); o cabeçalho de uma aba do grupo mostra "Minha compra › <aba>".
  - `mais-grupo.js` (José, 390 px): o bloco "Minha compra" contém Manutenção; o cabeçalho diz "Minha compra › Manutenção"; no Condomínio diz "Condomínio". **TUDO OK**.
  - `casca.js` nos 5 links: **TUDO OK**.
- [x] **Passo 5**: `ClientPortalAjuda.test.tsx` ganhou 3 casos (grupo no menu com a ordem e os filhos; só Vendas sem grupo; folha "Mais" com o bloco e o cabeçalho).
  - Suíte do portal: 19 arquivos, 269/269. `npm run typecheck` exit 0; `check-ui-standard.sh ClientArea.tsx` exit 0.
  - No teste, o portal abre em Documentos, porque o `UnidadeTab` precisa de uma RPC que o mock não tem.
- [x] **Passo 6**: no ar pelo PR #865, squash `c313a397`.
  - CI verde no SHA `944c7c51`. A matriz de pesados foi pulada porque a seleção saiu vazia.
  - `conferir-producao.sh "Minha compra" "grupo-negocio-secoes"`: o domínio serve `c313a39` e os dois textos estão no bundle.
  - Em PRODUÇÃO (`https://orcacloud.vercel.app`): `menu-grupo.js` TUDO OK (José e Gabriela com o grupo; Aline, Tamara e Benedito sem); `mais-grupo.js` TUDO OK; `casca.js` nos 5 links TUDO OK.
- Ressalva: "Minha locação" (Locação e Condomínio) foi coberto só pelo teste da regra, porque nenhum link ativo é dessa categoria.
