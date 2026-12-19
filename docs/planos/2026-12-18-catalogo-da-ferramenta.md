# Catálogo da ferramenta: um cadastro só, para todas as organizações

## Pedido original

> aqui precisamos fazer uma mudanca no sistema, algumas coisas que estao sendo considerados como se fosse pertecentes a organizacoes e nao são. Componenets é um ótimo exemplo. componentes pertence a uma ferramenta do orçacloud que é planta inteligente e as suas "coisas" (componentes) neste caso para funcionar, e esses componentes pode ser usado por todas as organizações, e nao temos componentes para uma ou para outra organizacao. Assim passos a multiplicar componentes e coisas infinitas vezes sem necessidade nenhuma. Analise

## O que muda

- Os modelos de portas, janelas e demais componentes (e os tipos de ponto) ficam num cadastro só.
- Todas as organizações usam. Só o acesso total cria, edita e apaga; para os demais, o botão fica desligado e diz por quê. O banco também recusa.
- Saem da tela a pergunta "em qual organização?", o botão "Copiar para organização…" e a coluna Organização.

Não muda: plantas, preços, orçamentos e as peças já desenhadas (elas guardam os valores e o nome do modelo).

## Entregas

1. **Portas, janelas e demais componentes** (no ar, #1225).
2. **Tipos de ambiente, kits, parâmetros, tabelas, modelos de vista e regras de legislação** (esta).
   - Tipos de ambiente: 9 viram 6. Nome repetido com cor diferente: fica a linha em uso nos desenhos (a mais citada), com a cor dela.
   - O desenho guarda o id do tipo. O id que sai vai para `ids_unidos` da linha que fica: a planta que o usa não muda e continua mostrando o tipo.
   - Tabelas: 4, sem repetição. Os outros quatro cadastros estão vazios.
   - Quem não tem acesso total ainda monta uma tabela na tela e exporta; só não salva.

Continuam da organização: plantas e tudo delas, ligação com o orçamento, modelos de folha (carimbo e logo), chaves de API, webhooks e plugins.

## Publicação

1. Site novo no ar. Ele lê o cadastro com ou sem a coluna de organização.
2. Logo em seguida, `aplicar_20271218100000_catalogo_da_ferramenta.sql`: guarda as duas tabelas em `backup_interno`, deixa uma linha por modelo e tira a coluna `organization_id`. Aborta sem mudar nada se o mesmo modelo tiver conteúdo diferente em duas organizações.

A entrega 2 segue a mesma ordem, com `aplicar_20271218200000_catalogo_da_ferramenta_resto.sql`.

Quem estiver com a página antiga aberta precisa recarregar para ver os modelos.

## Onde

- `services/blueprintOpeningTypeService.ts`, `services/blueprintElementTypeService.ts`
- `hooks/useCatalogoDaFerramenta.ts` (motivo do botão desligado)
- Trava: `__tests__/catalogoDaFerramentaGuard.test.ts`. Regra: `CLAUDE.md`, REGRA #5.
