# Água quente na banheira e no bidê, por escolha do usuário · mobiliário automático com os tipos novos (12/12/2026)

## Pedido original

Perguntas feitas ao fechar o PR #1045 (sessão 474ee34d, 12/12/2026), com as respostas do usuário, literais:

> Pergunta feita: "Água quente: a banheira e o bidê hoje pedem só água fria e esgoto. Devem pedir também água quente?" — resposta: "Sim, o usuario decide".
> Pergunta feita: "Mobiliário automático: ele ainda não propõe nenhum dos quatro tipos novos. Deve propor?" — resposta: "Sim".

Contexto: PR #1045 (`docs/planos/2026-12-12-tipos-novos-de-componente.md`) criou BANHEIRA, BIDE, CUBA_APOIO e
CHURRASQUEIRA (kernel 0.122.0) e deixou o mobiliário automático fora ("não sugere os tipos novos nesta frente").

## Desenho

### 1. Água quente da peça

Hoje a água quente de uma louça vem da hipótese de projeto `HipotesesDePontos.aguaQuenteEm`
(`utils/blueprintPontosHidraulicos.ts`, padrão: chuveiro, lavatório, pia). A louça lança os pontos por
`pontosDaLouca` — o MESMO caminho do aviso "sem ponto (…)" (`blueprintVerificacaoRede`), do "Lançar os pontos" do
painel da peça, do aceitar do mobiliário e da casa automática. Os pontos BANHEIRA e BIDE já admitem AF/AQ/esgoto no
kernel e têm ficha com cota e DN de água quente (E0.4). Daí a água quente entra assim, sem caminho paralelo:

- **Kernel 0.123.0:** `Componente.aguaQuente?: boolean` — a escolha do usuário, só na banheira e no bidê
  (`TIPOS_COM_ESCOLHA_DE_AGUA_QUENTE`). Ausente = o padrão. `AddComponente`/`SetComponenteProps` aceitam
  `aguaQuente` (`null` tira); noutro tipo o kernel recusa (`BAD_COMPONENT`); trocar o tipo sem trazê-la a tira (como os
  materiais). Canônico: só quando há — o hash de todo desenho existente fica o mesmo.
- **O padrão:** `HIPOTESES_PONTOS_PADRAO.aguaQuenteEm` ganha `BANHEIRA` e `BIDE` (ligado). A peça sem a escolha segue
  a hipótese, então a casa sem água quente (`semAguaQuente`) e o prédio (que zeram `aguaQuenteEm`) continuam sem.
- **`pontosDaLouca`** lê a peça: `aguaQuente` da peça, se houver; senão a hipótese. A ligação (par fria/quente lado a
  lado, deslize no pilar, cota fora da janela), o aviso, o "Lançar os pontos" e o quantitativo/orçamento (que contam
  terminais) seguem iguais — o ponto de água quente é um terminal `AGUA_QUENTE` do tipo BANHEIRA/BIDE como o do
  chuveiro.
- **Painel da peça:** campo "Pede água quente" (Sim/Não) na banheira e no bidê. Ligar sem o ponto mostra o aviso e o
  "Lançar o ponto (água quente)" que já existem.
- **Modelo do componente:** o mesmo campo no editor de modelos (banheira e bidê); `camposDoComponente` copia do modelo
  para a peça; regravar o modelo atualiza as peças que seguiam o anterior (`blueprintGravarModeloDoCatalogo`).

### 2. Mobiliário automático propõe os tipos novos

`utils/blueprintMobiliario.ts` monta o kit por uso (`KIT_POR_USO`) e coloca peça a peça, por prioridade, encostada,
sem sobrepor peça, faixa de uso nem giro de porta; peça que não cabe é declarada. As peças novas entram como
**peças opcionais** (`HipotesesDeMobiliario.pecasOpcionais`, ausente = sim), com uma opção na gaveta "Mobiliário e
circulação" para desligar:

- **Banheira** — banheiro (uso BANHEIRO) com retângulo interno ≥ 6 m² e menor lado ≥ 2,00 m; prioridade depois de box,
  vaso e lavatório (nunca toma o lugar deles); soma ao box. Faixa de uso de 0,60 m na frente. Não cabendo, some calada
  (não é "não coube": é bônus, e não dispara a redução das peças do kit mínimo).
- **Bidê** — banheiro com retângulo interno ≥ 5 m², AO LADO do vaso (mesmo lado da parede, 0,25 m de folga entre
  as peças), só se couber com a frente de 0,60 m; senão some calado.
- **Cuba de apoio** — no lavabo, a "bancada com cuba de apoio" (bancada seca 0,80 × 0,45 m com a cuba em cima) no
  lugar do lavatório, quando cabe; não cabendo, o lavatório de antes (as versões menores do F20). Vira DOIS
  componentes: `BANCADA_SECA` e `CUBA_APOIO` no centro dela (a cuba nasce a 0,90 m, o tampo). Banheiro fica com o
  lavatório.
- **Churrasqueira** — varanda (uso VARANDA) cujo nome diz gourmet/churrasqueira/lazer, ou com retângulo interno
  ≥ 10 m² e menor lado ≥ 2,00 m; contra parede (lado cego de preferência), frente de 1,00 m.
- Casa automática e prédio automático **não** recebem as opcionais (`pecasOpcionais: false` nas hipóteses deles): os
  marcos e o encadeamento das instalações deles ficam como estão.

## Decisões

| Data | Pergunta | Resposta |
|---|---|---|
| 12/12 | Água quente: quem decide | Usuário (pedido), por peça; o modelo carrega a escolha. |
| 12/12 | Padrão da banheira e do bidê | Decisão do pedido: LIGADO (normalmente têm misturador); o usuário desliga. |
| 12/12 | Peça desenhada antes (sem o campo) | Decisão minha: ausência = o padrão (a hipótese `aguaQuenteEm`, que agora liga banheira e bidê). Sem migração; hash das fixtures antigas igual. Uma banheira desenhada no #1045 passa a pedir água quente (aviso + "Lançar o ponto"). |
| 12/12 | Onde mora o padrão | Decisão minha: na hipótese de projeto `HIPOTESES_PONTOS_PADRAO.aguaQuenteEm` (onde já mora o do chuveiro), não no kernel — assim a casa sem água quente e o prédio seguem sem. |
| 12/12 | Desligar com o ponto de água quente já lançado | Decisão minha: o ponto fica (é um terminal como outro, pode estar ligado à rede); o usuário o apaga. Ligar sem ponto = aviso + "Lançar". |
| 12/12 | Campo em outros tipos (lavatório, chuveiro…) | Decisão minha: não — só banheira e bidê (o pedido); os demais seguem a hipótese de projeto da gaveta de pontos. O kernel recusa noutro tipo. |
| 12/12 | Bump do kernel | Decisão minha: 0.123.0 (campo novo opcional na peça). Receita do #1045: goldens, marcos e plantaApi com a string em 0.122.0 antes; depois só hash/versão. |
| 12/12 | Banheira × box | Decisão minha: SOMA (o box fica; a banheira entra se sobrar espaço) — não tira o que o kit já dava. |
| 12/12 | Limiares | Decisão minha: banheira ≥ 6 m² e menor lado ≥ 2,00 m; bidê ≥ 5 m²; churrasqueira na varanda ≥ 10 m² e menor lado ≥ 2,00 m, ou pelo nome. Medidos no retângulo interno (face das paredes). |
| 12/12 | Cuba de apoio | Decisão minha: entra no LAVABO, sobre uma bancada seca, no lugar do lavatório quando cabe (o lavabo é onde a cuba de apoio é usual); no banheiro, não. |
| 12/12 | Opção na gaveta | Decisão minha: uma caixa "Propor banheira, bidê, cuba de apoio e churrasqueira" (ligada), como as outras hipóteses da gaveta. |
| 12/12 | Casa/prédio automáticos | Decisão minha: ficam sem as opcionais nesta frente (marcos iguais). |
| 12/12 | Espaço gourmet | Decisão minha: a cozinha cujo nome diz gourmet/churrasqueira/lazer/quiosque ("Espaço gourmet" é COZINHA pelo `usoDoNome`) também recebe a churrasqueira — é o cômodo onde ela é mais usual. |
| 12/12 | Bidê × lavatório | Decisão minha: o bidê é colocado logo depois do vaso (prioridade 2,5) para ocupar o lado dele; uma peça opcional só fica se o kit mínimo continuar inteiro, as opcionais já aceitas continuarem e a circulação não piorar. |
| 12/12 | "Área de lazer" sem uso | Decisão minha: só uso VARANDA (pela etiqueta ou pelo nome). "Área de lazer" sem uso não tem kit; classificar como varanda faz a churrasqueira entrar. |

## Plano

| # | Arquivo | O que muda | Como sei que terminou |
|---|---|---|---|
| 1 | `utils/blueprintKernel/model.ts`, `commands.ts`, `canonical.ts` | `Componente.aguaQuente`, `TIPOS_COM_ESCOLHA_DE_AGUA_QUENTE`, validação, comandos, canônico (ida e volta). | `blueprintAguaQuenteDaPeca.test.ts`: nasce/troca/limpa, recusa noutro tipo, troca de tipo tira, ida e volta do payload, hash de desenho sem o campo igual. |
| 2 | `utils/blueprintKernel/units.ts` (+ testes de versão, goldens, marcos, `kernel.bundle.mjs`) | Bump 0.122.0 → 0.123.0. | Goldens, marcos e plantaApi verdes com a string em 0.122.0 antes; depois só hash/versão. |
| 3 | `utils/blueprintPontosHidraulicos.ts` | Padrão com BANHEIRA/BIDE; `pontosDaLouca` lê a peça; `aguaQuenteDaPeca`. | Teste: banheira e bidê lançam AF+AQ+esgoto; com `aguaQuente: false`, AF+esgoto; o aviso diz "água fria, água quente, esgoto" / "água fria, esgoto". |
| 4 | `components/blueprint/PainelComponenteSelecionado.tsx` (+ `BlueprintEditor.tsx`) | Campo "Pede água quente". | Teste do painel; `check-ui-standard.sh`. |
| 5 | `utils/blueprintTipos.ts`, `blueprintVariacoesDoCatalogo.ts`, `blueprintGravarModeloDoCatalogo.ts`, `components/blueprint/EditorDeModeloDeComponente.tsx` | O modelo carrega a escolha. | Testes: `camposDoComponente` copia; gravar atualiza a peça que seguia; editor mostra o campo só na banheira/bidê. |
| 6 | `utils/blueprintMobiliario.ts` | Peças opcionais: banheira, bidê, bancada com cuba de apoio, churrasqueira; `pecasOpcionais`. | `blueprintMobiliarioTiposNovos.test.ts`: cada regra (entra / não entra / desligada) e os comandos (dois componentes na bancada com cuba). |
| 7 | `components/blueprint/PainelMobiliario.tsx` | A opção na gaveta + texto do kit. | Teste do painel; `check-ui-standard.sh`. |
| 8 | `utils/casaAutomatica/hipoteses.ts`, `orquestrador.ts`, `utils/predioAutomatico/agua.ts` | `pecasOpcionais: false`. | Marcos da casa e do prédio iguais. |
| 9 | `c:/tmp/pwtest/conferencia-agua-quente-mobiliario.cjs` | Roteiro de conferência (fora do repositório). | O arquivo existe e passa `node --check`; o usuário roda. |

## Estado

- [x] 1 kernel
- [x] 2 bump 0.123.0
- [x] 3 pontos da louça
- [x] 4 painel da peça
- [x] 5 modelo
- [x] 6 mobiliário
- [x] 7 gaveta do mobiliário
- [x] 8 geradores
- [x] 9 roteiro

## Verificação

- `NODE_OPTIONS=--max-old-space-size=8192 npm run typecheck`
- `npx vitest run blueprint Blueprint Modelos casaAutomatica predioAutomatico`
- `npx vitest run __tests__/orgContextGuard.test.ts`
- `bash scripts/check-ui-standard.sh` em todo `.tsx` tocado
- Conferência no app: `PW_SENHA=… node c:/tmp/pwtest/conferencia-agua-quente-mobiliario.cjs` (o usuário roda)

Resultado (12/12): typecheck verde; suíte relacionada (blueprint, Blueprint, Modelos, casaAutomatica, predioAutomatico,
espelhoDecorado, painéis, orgContextGuard) 6736 verdes e 5 por tempo (30 s) com a máquina cheia — `BlueprintEditor.test.tsx`
(2) e `blueprintSobreposicaoUI.test.tsx` (3) —, os dois arquivos verdes rodados sozinhos (310/310); `check-ui-standard.sh`
saída 0 nos três `.tsx`.
