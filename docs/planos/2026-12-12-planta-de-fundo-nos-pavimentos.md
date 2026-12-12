# Planta de fundo gerenciada no painel Pavimentos

## Pedido original

> avalie se o gerenciamento da planta de fundo importado poderia ser gerenciada no painel lateral sessão pavimentos. assim cada pavimento teria sua planta de fundo, podendo ser ocultado / exbido assim como é feito com a sessao camadas. avalie e traga a sua opiniao

Depois da avaliação (desenho abaixo), o usuário respondeu:

> de acordo

Sessão: 12/12/2026 (frente `planta-de-fundo-nos-pavimentos`, base `origin/main` 02e86eaac).

## O que existia (verificado no código)

- `hooks/useBlueprintUnderlay.ts`: as pranchas (`blueprint_underlays`) já têm `level_id`; o hook
  listava só as do pavimento ativo (`listarUnderlays(studyId, levelId)` — uma consulta a cada troca de
  pavimento), várias por pavimento, uma ativa (`ativaId`), `opacidade` em estado local (0,55),
  `remover()` apagava na hora.
- `components/blueprint/ControlesDeFundo.tsx`, no ribbon Inserir › Referência: importar (PNG/JPG/PDF),
  seletor de prancha, escala declarada (PDF), Aferir escala, Opacidade, lixeira **sem confirmação**,
  ortofoto.
- Importar DWG/DXF (`PainelImportarDxf`, `onFundo`) grava uma prancha com o desenho guardado ao lado
  (P2.38, `<caminho>.desenho.json`). `removerUnderlay` apagava a imagem e o vetor, mas **não** o
  `.desenho.json` — ficava órfão no bucket.
- Não havia ocultar/mostrar o fundo; só opacidade.
- Seção lateral "Pavimentos" = `SecaoAccordion` + `PainelPavimentos.tsx`; seção "Camadas" =
  `PainelCamadas.tsx`, com as sublinhas do mapa de fundo (olho + meio-tom) e estado salvo por usuário
  (`usePersistedState('blueprint:mapaDeFundo:v1')`).
- Banco (leitura, 12/12/2026): 72 pranchas em 66 estudos, **0 com `level_id` nulo**.

## Desenho aprovado

1. Cada linha de pavimento ganha uma seta que abre as pranchas daquele pavimento (sublinhas no estilo
   das do mapa em Camadas). Sem prancha: sem seta. Com prancha: ícone discreto de "tem fundo".
2. Cada prancha (sublinha): olho e meio-tom iguais aos de Camadas; opacidade; Aferir escala; tornar
   ativa; remover **com confirmação** (`useConfirm`), dizendo que o desenho DWG/DXF guardado sai junto
   quando houver.
3. O ribbon Inserir › Referência fica só com IMPORTAR (planta de fundo, página do PDF, ortofoto). O
   resto passa a viver SÓ no painel (guia §18.1, "uma operação, um lugar").
4. Ocultar/mostrar e meio-tom não vão para o banco: por usuário (`usePersistedState`, mapa
   id → estado, saneado). Ocultar só esconde o desenho do fundo; medições continuam.
5. "Ocultar todas" de Camadas também esconde a planta de fundo.
6. Uma consulta só para as pranchas do estudo inteiro (metadados); a IMAGEM continua só a da prancha
   ativa do pavimento ativo.
7. Pranchas sem pavimento → linha "Sem pavimento" no fim da lista, se existirem.
8. Pavimento tipo / cópias: mostram a prancha do pavimento de origem sem duplicar.
9. Modo vista: decidir.

## Decisões tomadas por mim (implementação)

| # | Pergunta | Decisão | Por quê |
|---|---|---|---|
| D1 | Escala declarada (1:N, PDF) vai junto com Aferir para a sublinha? | **Sim.** As duas são "estabelecer a escala da prancha"; ficam juntas na sublinha da prancha que está na tela. | §18.1: a mesma operação não pode ficar metade no ribbon, metade no painel. |
| D2 | O aviso "escala ainda NÃO aferida" vai para a sublinha? | **Não sai de onde está.** A faixa `ResumoDaAfericao` acima do canvas continua (avisa sobre o que está NA TELA, e é onde o olho está ao traçar). A sublinha ganha só um marcador curto "sem escala" (âmbar) para a lista mostrar quais pranchas faltam. A correção de mm/px do fundo vindo de DXF continua na faixa verde — ela é a explicação daquele número e não existe em outro lugar. | Aviso ≠ operação; o aviso precisa aparecer mesmo com o painel fechado. |
| D3 | Aferir / escala numa prancha que não está na tela | Botão **desligado com o motivo** ("Abra o pavimento X…", "Torne esta prancha a ativa…", "Mostre a prancha…"). | A aferição é por clique no desenho; sem a prancha na tela não há onde clicar. |
| D4 | "Mostrar todas" de Camadas devolve a planta de fundo? | **Sim** (todas voltam a visível, inclusive as em meio-tom, como as camadas). | Diferente do mapa, a planta de fundo não baixa nada da internet: não há custo escondido em religar. |
| D5 | Qual prancha é a ativa de cada pavimento — salvo onde? | Estado de **sessão** no hook (como era): ao abrir, a primeira por ordem. Trocar a ativa de outro pavimento pelo painel vale ao abrir aquele pavimento. | Comportamento de hoje preservado; não precisa de migration. |
| D6 | Opacidade | Por prancha, em estado de sessão (valor inicial = coluna `opacidade` da linha, como antes). Continua indo para o banco junto quando a prancha é regravada (aferir/declarar escala), como antes. | Sem gravação nova no banco (fora do escopo; só ocultar/meio-tom foram definidos). |
| D7 | Meio-tom da planta de fundo | Opacidade na tela × 0,4 (`FATOR_DO_MEIO_TOM`). | Mesmo efeito do mapa (claro, por baixo do desenho) sem perder a opacidade escolhida. |
| D8 | Pranchas sem pavimento | Linha "Sem pavimento" no fim, só quando houver: `level_id` nulo **ou** apontando para pavimento que não existe mais (pavimento removido). Só oferece **remover** (não aparecem em pavimento nenhum, então olho/aferir não têm efeito). Banco hoje: 0 nulas. | Sem isto a prancha de um pavimento removido ficaria inalcançável. |
| D9 | Cópia de pavimento tipo | Cópia **sem prancha própria** usa as pranchas do tipo (canvas e importação: importar estando numa cópia grava no tipo). No painel, a cópia não repete as sublinhas: mostra "fundo do tipo X" e a seta fica só no tipo. Cópia com prancha própria (legado) usa as dela, com seta. | "Edite lá, propaga aqui" — o fundo segue a mesma regra da geometria da cópia. |
| D10 | Modo vista (elevação/corte/3D) | Sublinhas **não aparecem** (nem a seta nem o ícone). | O fundo só é desenhado na planta; nas vistas não há o que mostrar ou ocultar. |
| D11 | Remover: o `.desenho.json` do DXF | `removerUnderlay` passa a apagar também `<caminho>.desenho.json` (antes ficava órfão no bucket). A confirmação diz "o desenho DWG/DXF guardado com ela sai junto" quando o nome do arquivo é `.dxf`/`.dwg`. | O texto da confirmação tem de ser verdade. |
| D12 | Ícone "tem fundo" | `ImageIcon` cinza ao lado do nome, com `title` da contagem. | Discreto; o mesmo ícone do botão de importar. |

## Plano (um item por arquivo)

| Arquivo | O que muda | Como sei que terminou |
|---|---|---|
| `utils/blueprintPranchasDeFundo.ts` (novo) | Regras puras: estados (sanear, olho, meio-tom, ocultar/mostrar todas, podar), opacidade na tela, agrupar por pavimento + sem pavimento, nível do fundo da cópia, prancha com desenho. | `__tests__/blueprintPranchasDeFundo.test.ts` verde. |
| `services/blueprintUnderlayService.ts` | `listarUnderlaysDoEstudo(studyId)` (uma consulta); `removerUnderlay` apaga também o `.desenho.json`. | `__tests__/blueprintUnderlayRemocao.test.ts` verde com a expectativa nova. |
| `hooks/useBlueprintUnderlay.ts` | Carrega o estudo inteiro uma vez; `linhas` = do pavimento do fundo; ativa por pavimento; `selecionar(id)` de qualquer pavimento; `remover(id?)`; opacidade por prancha; `tipoDeId` para a cópia. API antiga preservada. | `__tests__/useBlueprintUnderlayPavimentos.test.tsx` verde (uma consulta, imagem só da ativa). |
| `components/blueprint/PainelPavimentos.tsx` | Seta + ícone + sublinhas das pranchas; "Sem pavimento"; nada no modo vista. | `__tests__/components/PainelPavimentosFundo.test.tsx` verde. |
| `components/blueprint/ControlesDeFundo.tsx` | Ribbon só importa (planta de fundo, página do PDF, ortofoto). `ResumoDaAfericao` fica. | `__tests__/components/ControlesDeFundo.test.tsx` verde (sem lixeira/opacidade/aferir/seletor/escala). |
| `components/blueprint/PainelCamadas.tsx` | "Ocultar todas"/"Mostrar todas" levam a planta de fundo junto (prop `pranchas`). | `__tests__/components/PainelCamadasFundo.test.tsx` verde. |
| `components/blueprint/BlueprintEditor.tsx` | Estado salvo das pranchas; fundo oculto não vai ao canvas nem ao PNG; meio-tom; liga painel e Camadas. | typecheck + suíte do editor. |

## Estado

- [x] utils, service, hook, painéis, editor — os 7 itens da tabela acima, com os testes de cada um verdes (PR em rascunho)
- [ ] Conferência no navegador (roteiro `c:/tmp/pwtest/conferencia-fundo-pavimentos.cjs`) — com o usuário; sem ela, a
  mudança está provada só em teste de componente, não na tela

Observações da implementação:

- O ícone "tem fundo" fica DENTRO do `<p>` do nome do pavimento, depois do texto: o teste do pavimento tipo do
  `BlueprintEditor.test.tsx` acha o pavimento pelo texto do `<p>` e lê o bloco de informações pelo pai dele.
- A imagem da prancha ativa passou a ser aplicada só se ela ainda for a ativa quando termina de baixar — trocar de
  pavimento durante o download deixaria a planta do anterior por baixo (com a lista do estudo já em memória, a troca
  ficou instantânea e a corrida, mais provável).
- A imagem deixou de ser rebaixada ao aferir/declarar escala (o efeito segue o id + caminho da prancha, não o objeto
  da linha, que é regravado).

## Verificação

```bash
npx vitest run __tests__/blueprintPranchasDeFundo.test.ts __tests__/useBlueprintUnderlayPavimentos.test.tsx \
  __tests__/components/PainelPavimentosFundo.test.tsx __tests__/components/PainelCamadasFundo.test.tsx \
  __tests__/components/ControlesDeFundo.test.tsx __tests__/blueprintUnderlayRemocao.test.ts
PW_SENHA=... node c:/tmp/pwtest/conferencia-fundo-pavimentos.cjs
```
