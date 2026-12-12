# Guarda-corpo, muro e vaga no editor comum de modelos (12/12/2026)

## Pedido original

Oferta feita ao usuário (12/12/2026), item 2 de uma lista de três:

> "2. **Guarda-corpo, muro e vaga no editor comum.** Hoje eles têm cadastro próprio, sem a prévia e as variações que os
> móveis e as escadas ganharam."

Resposta do usuário (12/12/2026):

> "implementar 1, 2 e 3"

Esta frente (`editor-comum-gc-muro-vaga`) faz o item 2. Os itens 1 e 3 são de outras frentes.

Contexto: a frente 3c (`docs/planos/2026-12-11-componentes-com-modelo.md`) deixou isto em "Fora desta entrega":
*"Guarda-corpo, muro e vaga migrarem para o editor comum"*. Caminho 1 (decisão do usuário, 11/12): um editor só,
comum a todas as famílias.

## Como é hoje (levantado em origin/main 493fd1f3e, 12/12/2026)

- **Tela** `components/blueprint/TelaModelosDeComponentes.tsx`. As abas Guarda-corpos, Muros e portões e Vagas são a
  `TelaCatalogoDeTipos` filtrada pela família:
  - **Novo modelo** abre o drawer "Novo": parte de um padrão ou de um modelo da organização, recebe um nome e as
    medidas numéricas. Tipo, vedação, item de orçamento e mureta não se escolhem, só se herdam da origem.
  - **Editar propriedades** abre o drawer de propriedades, só com os campos numéricos. No guarda-corpo vem também a
    seção "Peças" (`PecasDoGuardaCorpo`, por `secaoExtra`). Tipo, vedação, código e descrição do item não se editam.
  - **Renomear** é o lápis da linha. Renomear não toca nas peças do desenho.
  - **No desenho** conta pela ASSINATURA das propriedades, não pelo nome do modelo que a peça leva.
  - Sem variações e sem prévia.
- **Móveis e louças e Escadas** (frente 3c) usam a casca `EditorDeModeloComVariacoes`:
  - o estado vem de `useVariacoesDoCatalogo`, e as regras puras ficam em `utils/blueprintVariacoesDoCatalogo.ts`
    (grupo em `propriedades.grupo`, nome automático "Modelo · 45", validação) e em
    `utils/blueprintGravarModeloDoCatalogo.ts`;
  - a gravação exclui, depois atualiza, depois cria. Em seguida pergunta "N peças deste desenho usam … — atualizar?",
    e o "Atualizar" roda pela regra do override, num lote que um Ctrl+Z desfaz;
  - a prévia mostra a planta e o 3D pequeno, carregado só quando aparece;
  - "No desenho" conta pelo `modelo` da peça.
- **Aplicar** (`utils/blueprintAplicarModelo.ts`, `comandoDoModelo`): já cobre `GUARDA_CORPO`, `MURO` e `VAGA`. Copia
  `camposDo…` e grava `modelo`. Modelo SEM lista de peças não apaga a lista da peça.
- **Dados:** linhas de `blueprint_element_types` com `propriedades jsonb`
  (`PropriedadesDeGuardaCorpo/DeMuro/DeVaga`, `utils/blueprintTipos.ts`). As peças já têm `modelo` desde o kernel 0.117.0.

## Decisões

### Do usuário

- (11/12/2026, frente 3c) Caminho 1: um editor só para todas as famílias.
- (12/12/2026) "implementar 1, 2 e 3", e este é o item 2.

### Decisões minhas (12/12/2026)

1. **O que é comum e o que é de cada variação:**

   | Família | Comum a todas as variações | Próprio de cada variação |
   |---|---|---|
   | Guarda-corpo | tipo (guarda-corpo ou corrimão), vedação (`material`), item de orçamento (código e descrição), peças com o material de cada peça | altura e espessura |
   | Muro | tipo e altura da mureta (só na mureta com grade) | altura e espessura |
   | Vaga | tipo | largura e comprimento |

   Motivos:
   - o que distingue "GC vidro 1,10" de "GC vidro 1,20" é a altura;
   - no muro são a altura e o bloco, e no muro o bloco é a espessura;
   - na vaga são as medidas.

   As peças do guarda-corpo são uma lista só, para todas as variações. A peça que tem altura de topo (`ref: 'TOPO'`)
   acompanha a altura de cada variação. A peça que não cabe numa variação não desenha nela, que é a regra que já vale
   no desenho, e a prévia mostra isso.
2. **Nome automático da variação:**
   - guarda-corpo e muro levam a altura em cm ("GC vidro · 110");
   - vaga leva largura × comprimento ("Vaga comum · 250 × 500").

   A variação nova cresce 100 mm na medida principal: altura no guarda-corpo e no muro, largura na vaga.
3. **Tipo do guarda-corpo, do muro e da vaga não trava ao editar.** No móvel e na escada o tipo trava porque o seletor
   da peça só oferece modelos do mesmo tipo. Aqui o modelo aplicado já troca o tipo da peça desde 09/12/2026
   (`camposDo…` copia o `tipo`), e travar seria regra nova.
4. **"No desenho" passa a contar pelo `modelo` da peça**, como nas famílias da 3c. Peça desenhada sem modelo não conta.
   Era isso que a assinatura deixava passar: o guarda-corpo ajustado à mão deixava de contar.
5. **Atualizar as peças segue a regra do override da 3b/3c:**
   - campo da peça igual ao do modelo antigo passa ao novo; campo diferente fica;
   - a lista de peças do guarda-corpo segue a mesma regra, inteira. A peça com a lista do modelo antigo recebe a nova,
     inclusive "sem lista". A peça com lista própria fica;
   - a espessura ausente na peça vale a nominal (50 mm) na comparação;
   - no muro, a mureta segue a regra só quando o tipo continua mureta com grade. O kernel já tira a mureta de quem deixa
     de ser misto e põe a padrão em quem passa a ser.
6. **Peças do guarda-corpo no editor:**
   - ficam numa seção recolhível ("Peças do guarda-corpo · N peças", guia §6.14), acima da tabela de variações;
   - a lista tem no máximo 12 linhas (`MAX_PECAS_DO_GUARDA_CORPO`), e a tabela de variações continua à vista;
   - a altura de referência do drawer da peça é a da variação escolhida.
7. **Prévias:**
   - guarda-corpo: vista de frente (as peças, pela conta única `solidosDoGuardaCorpo`, ou a placa simples quando não há
     lista) e 3D;
   - muro: vista de frente (alvenaria, grade, mureta) e 3D;
   - vaga: planta, a demarcação com as medidas. A vaga não tem 3D, porque o `Blueprint3DViewer` não a desenha (é
     demarcação de piso). A prévia diz isso em vez de mostrar um 3D vazio.
8. **Limites do editor**, só para o botão Gravar; o kernel só pede inteiros positivos:
   - guarda-corpo: altura de 10 a 300 cm, espessura de 1 a 60 cm;
   - muro: altura de 30 a 600 cm, espessura de 5 a 60 cm, mureta maior que 0 e menor que a altura de toda variação;
   - vaga: largura de 80 a 600 cm, comprimento de 150 a 1000 cm.
9. **O caminho antigo sai** (uma operação, um lugar):
   - nas três abas, o drawer "Novo" por padrão, o drawer de propriedades e o lápis de renomear não aparecem mais;
   - `secaoExtra`, a seção Peças no drawer de propriedades, sai da `TelaCatalogoDeTipos` e da tela de Modelos. Era usada
     só pelo guarda-corpo;
   - "Salvar modelo" a partir da peça, no `SeletorDeTipo`, continua como na 3c. Desligar, excluir e "Semear padrões"
     continuam na linha e na barra da tabela.
10. **Sem migration e sem escrita fora do app.** O grupo mora em `propriedades.grupo`, como na 3c. O modelo antigo sem
    `grupo` abre como a 1ª variação de um grupo com o próprio nome, e ao gravar ganha o `grupo`. Os outros campos
    gravados seguem os mesmos tipos (`PropriedadesDe…`), então o modelo antigo abre e salva sem perder campo. Campo que
    o editor não conhece fica fora das propriedades e não volta na gravação. Não há nenhum hoje: o tipo TS é a lista
    completa.

## Plano

Cada item diz o que muda e como sei que terminou.

### 1. Variações puras das três famílias: `utils/blueprintVariacoesDoCatalogo.ts`

- **O que muda:**
  - `FamiliaComVariacoes` ganha `GUARDA_CORPO`, `MURO` e `VAGA`;
  - entram `ComumDoGuardaCorpo`, `ComumDoMuro` e `ComumDaVaga`;
  - `VariacaoDoCatalogo` ganha `espessuraMm` e `comprimentoMm`, e `larguraMm` passa a opcional;
  - a ordem das variações e o nome automático saem da medida principal da família;
  - `propriedadesDasVariacoes` e `validarGrupoDoCatalogo` cobrem as três famílias.
- **Como sei que terminou:** em `__tests__/blueprintVariacoesDeLinhaEVaga.test.ts`, testes novos verdes que conferem:
  - as propriedades gravadas, com `pecas`, `itemCode`, `alturaDaMuretaMm` e `grupo`;
  - os motivos (altura fora da faixa, mureta maior que a altura de uma variação, nome repetido);
  - o nome automático;
  - a ordem.

  Os testes antigos de componente e escada (`__tests__/blueprintVariacoesDoCatalogo.test.ts`) continuam verdes.

### 2. Gravar e atualizar as peças: `utils/blueprintGravarModeloDoCatalogo.ts`

- **O que muda:**
  - `pecasComModelo` e `comandosParaAtualizarPecasDoCatalogo` alcançam `guardaCorpos`, `muros` e `vagas`;
  - entram os comandos `SetGuardaCorpoProps`, `SetMuroProps` e `SetVagaProps` pela regra do override (decisão 5).
- **Como sei que terminou:** em `__tests__/blueprintGravarModeloDeLinhaEVaga.test.ts`, testes verdes que conferem:
  - a peça que segue o modelo antigo recebe altura, peças e item novos;
  - a peça com altura própria fica com a dela;
  - o muro que vira mureta com grade recebe a mureta;
  - a vaga recebe as medidas;
  - a peça de outro modelo não é tocada.

### 3. Estado do editor: `components/blueprint/useVariacoesDoCatalogo.ts`

- **O que muda:** o hook deixa de supor largura. A medida principal (nome automático, "Adicionar variação") vem da
  família.
- **Como sei que terminou:**
  - typecheck verde;
  - os testes dos editores de componente e escada continuam verdes;
  - os editores novos (item 5) nomeiam pela medida da família.

### 4. Prévias: `PreviaDoGuardaCorpo.tsx`, `PreviaDoMuro.tsx`, `PreviaDaVaga.tsx`

- **O que muda:**
  - um desenho sintético, feito pelo kernel (`AddGuardaCorpo`, `AddMuro`, `AddVaga` num pavimento);
  - a vista de frente ou a planta em SVG;
  - o 3D carregado só quando aparece, no guarda-corpo e no muro.
- **Como sei que terminou:** em `__tests__/components/PreviaDosModelosDeLinha.test.tsx`, testes verdes que conferem:
  - uma peça desenhada por sólido do guarda-corpo, ou a placa simples sem lista;
  - o muro com mureta mostra a mureta e a grade;
  - a vaga mostra as medidas e o aviso de que não tem 3D;
  - medida inválida mostra "Complete … para ver a prévia".

### 5. Editores: `EditorDeModeloDeGuardaCorpo.tsx`, `EditorDeModeloDeMuro.tsx`, `EditorDeModeloDeVaga.tsx`

- **O que muda:** os três sobre a casca comum. Os campos de cada família seguem a decisão 1. O guarda-corpo tem a
  seção Peças (decisão 6).
- **Como sei que terminou:** em `__tests__/components/EditorDeModeloDeLinhaEVaga.test.tsx`, testes verdes que conferem:
  - abrir um modelo antigo sem grupo: o nome do modelo é o dele e a variação é ele;
  - Gravar entrega `atualizar` com as propriedades completas: guarda-corpo com peças, item e grupo; muro com mureta;
  - "Adicionar variação" cria uma variação +10 cm com o nome automático;
  - Gravar desligado diz o motivo;
  - "Detalhar peças" põe a lista padrão na gravação.

### 6. Tela de modelos: `TelaModelosDeComponentes.tsx`, `TelaCatalogoDeTipos.tsx`

- **O que muda:**
  - as abas Guarda-corpos, Muros e portões e Vagas abrem o editor ("Editar", "Novo modelo");
  - "No desenho" conta pelo nome do modelo;
  - sai `secaoExtra` (decisão 9).
- **Como sei que terminou:** em `__tests__/components/TelaModelosDeComponentesEditor.test.tsx`, testes verdes que
  conferem, nas três abas:
  - "Editar" abre o editor da família;
  - não há "Editar propriedades de …" nem "Renomear …";
  - "Novo modelo" abre o editor vazio;
  - "No desenho" vem de `usos(familia, nome)`.

  O teste antigo do drawer com peças, em `TelaModelosDeComponentes.test.tsx`, é trocado pelo do editor.

### 7. UI e verificação

- **Como sei que terminou:**
  - `bash scripts/check-ui-standard.sh` com exit 0 em cada .tsx tocado;
  - `NODE_OPTIONS=--max-old-space-size=8192 npm run typecheck` verde;
  - `npx vitest run blueprint Blueprint Modelos` sem falha nova (falha local por CRLF ou carga, isolada, conta como
    passou).

### 8. Roteiro de conferência: `c:/tmp/pwtest/conferencia-editor-comum.cjs`

- **O que muda:** o roteiro abre Planta › Modelos de componentes no vite da porta 3179. Em cada aba (Guarda-corpos,
  Muros e portões, Vagas) ele:
  1. clica em "Novo modelo";
  2. dá o nome "ZZ TESTE …";
  3. adiciona uma variação;
  4. confere a prévia;
  5. clica em **Cancelar**. Nada é gravado.
- **Como sei que terminou:** o arquivo existe e passa `node --check`. Quem roda é o usuário, com `PW_SENHA`.

## Estado

- [x] 1. Variações puras: `__tests__/blueprintVariacoesDeLinhaEVaga.test.ts`, 9 verdes.
- [x] 2. Gravar e atualizar: `__tests__/blueprintGravarModeloDeLinhaEVaga.test.ts`, 7 verdes.
- [x] 3. Hook do editor: typecheck verde. Os testes de componente e escada seguem verdes.
- [x] 4. Prévias: `__tests__/components/PreviaDosModelosDeLinha.test.tsx`, 8 verdes.
- [x] 5. Editores: `__tests__/components/EditorDeModeloDeLinhaEVaga.test.tsx`, 9 verdes.
- [x] 6. Tela de modelos: `TelaModelosDeComponentesEditor.test.tsx` e `TelaModelosDeComponentes.test.tsx`, verdes. O teste do
  drawer com peças virou nota: as peças moram no editor. O caso "erro acima da seção extra" de
  `TelaCatalogoDeTiposEditar.test.tsx` saiu junto com `secaoExtra`.
- [x] 7. UI e verificação:
  - `check-ui-standard.sh` com exit 0 nos 9 .tsx tocados;
  - os guardas de UI (`campoAlturaGuard`, `campoFundoBrancoGuard`, `cabecalhoSemCinzaGuard`, `rotuloPadraoGuard`,
    `rotuloSemCaixaAltaGuard`, `valorDeCampoSemCinzaGuard`, `orgContextGuard`) verdes;
  - typecheck verde;
  - `npx vitest run blueprint Blueprint Modelos`: 31 arquivos falharam só por "Supabase URL and Anon Key are required"
    (a frente não tem `.env`). Rodados de novo com URL e chave sintéticas, os 31 passaram (547 testes).
- [x] 8. Roteiro de conferência: `c:/tmp/pwtest/conferencia-editor-comum.cjs`, `node --check` ok. Ainda não foi rodado: é o
  usuário quem roda.

## Correções da conferência (12/12/2026, 2ª rodada)

A conferência passou nos portões, mas os prints mostraram dois defeitos.

- [x] 9. **3D da prévia vazio** (guarda-corpo e muro: só o chão). Duas causas, provadas num harness no navegador que
  conta pixels de peça no canvas (0 antes; milhares depois):
  - o `Blueprint3DViewer` documenta `levelIds` "omitido = todos", mas componentes, guarda-corpos, muros e aberturas
    faziam `if (!levelIds || …) continue` e, sem `levelIds`, não desenhavam nada. As prévias não passam `levelIds`.
    Isso valia também para as prévias do móvel e da esquadria. Agora usam `idsVisiveis`, como as paredes.
    Guarda: `__tests__/blueprint3dNiveisOmitidos.test.ts`;
  - `enquadramentoDoModelo` ignorava componente, guarda-corpo e muro: o desenho só com um deles caía na cena vazia
    (20 m na origem). Entraram os três. Testes em `__tests__/blueprint3dEnquadramento.test.ts`.
- [x] 10. **Nome da variação cortado** ("ZZ TESTE GC vid"). Decisão minha: medidas em 72 px, ações em 56 px, prévia em
  280 px (era 320). O nome ganhou cerca de 100 px e o campo leva `title` com o nome inteiro. Medido no harness:
  "ZZ TESTE Vaga PCD · 380 × 500" cabe sem rolar.
- [x] 11. **Tabela de peças do guarda-corpo rolava na horizontal**. Decisão minha: colunas mais estreitas (Peça 120,
  Arranjo 84, Medidas 140), 510 px com as ações. Cabe na coluna do editor e a coluna Ações aparece.
- [x] 12. O roteiro de conferência ganhou três portões: pixels de peça no canvas 3D, nome inteiro no campo e tabela de
  peças sem rolagem horizontal.

## Fora desta entrega

- O "Salvar modelo" a partir da peça (`SeletorDeTipo`) continua como hoje. O modelo nasce sem `grupo`.
- Aplicar em lote ("aplicar às N peças deste tipo sem modelo") para guarda-corpo, muro e vaga. Hoje o lote é só do
  móvel e da escada (`pecasSemModelo`), e estendê-lo é decisão de produto.
- Os portões do muro são da peça e continuam fora do modelo.
