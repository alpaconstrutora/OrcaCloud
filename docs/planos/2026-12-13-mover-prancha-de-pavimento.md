# Mover a planta de fundo de pavimento

## Pedido original

Sessão de 13/12/2026. O usuário mandou o print do painel Pavimentos do Garden: *"o painel lateral ainda nao tem as
plantas de fundo nos pavimentos"*, e depois *"encontrei"*. A resposta foi:

> Ela foi parar no estacionamento porque a importação de 06/12 é anterior ao painel por pavimento (#1054, de 12/12).
> […] hoje o painel não tem como trocar a prancha de pavimento. O caminho seria remover e importar de novo com o
> pavimento certo ativo. Posso acrescentar um "mover para o pavimento…" na linha da prancha, quer?

Resposta do usuário (13/12/2026): **"Implementar as duas coiasa que Ficaram abertas"**. A outra coisa é o aumento de
geometrias do Espelho 3D, que tem plano próprio.

## Causa (verificada)

- O Garden tem 1 prancha ("fundo · tipo limpa.dwg", 06/12), com `level_id = 'lvl_0001'`. Esse é o 1º pavimento do
  payload, "Torre B · Estacionamento 2".
- A prancha só ganha pavimento ao ser importada (o ativo na hora). `salvarUnderlay` regrava o `level_id` que já tinha,
  e não há outro caminho que o mude.
- A prancha órfã (`level_id` nulo ou de pavimento removido) só pode ser removida (`soRemover`).

## Itens

- [x] **1. Serviço `moverUnderlay(id, levelId, ordem)`.** Muda o `level_id` da prancha e o das medições traçadas nela
  (`blueprint_measurements.underlay_id = id`). Sem isso, as medições ficariam no pavimento antigo, presas a uma
  prancha que não está lá, e sumiriam das duas telas.
  - Ordem: primeiro as medições, depois a prancha. Se a 2ª escrita falhar, a prancha continua no pavimento antigo e
    o seletor continua mostrando esse pavimento. Escolher de novo refaz as duas, porque as duas escritas podem ser
    repetidas sem efeito extra.
  - **Pronto quando:** `__tests__/blueprintUnderlayMover.test.ts` (supabase simulado, como em
    `blueprintUnderlayRemocao.test.ts`) mostra que:
    - a prancha e as SUAS medições trocam de pavimento;
    - as medições de outra prancha não mudam;
    - um erro na prancha é lançado.
  - **Decisão no caminho:** a prancha entra por ÚLTIMO no pavimento novo (`ordem` = maior + 1). Sem isso ela passava à
    frente da que já estava lá e trocava o que esse pavimento mostrava, também depois de recarregar (a lista vem por
    `ordem`).
  - **Feito:** 4 testes, que falharam antes ("moverUnderlay is not a function").
- [x] **2. Hook `moverParaPavimento(id, levelId)`** em `useBlueprintUnderlay`. Troca a linha em `todas` sem recarregar
  a lista, esquece a escolha de "ativa" que apontava para ela, usa `ocupado`/`erro` como as outras operações e devolve
  se moveu.
  - **Pronto quando:** em `useBlueprintUnderlayPavimentos.test.tsx`:
    - mover a ativa do Térreo para o Superior chama o serviço;
    - a prancha passa a aparecer no Superior;
    - a ativa do Térreo cai para a próxima.
  - **Feito:** 3 testes, que falharam antes. No pavimento novo, a que já estava continua aparecendo. Na falha, a lista
    não muda e o erro aparece.
- [x] **3. Painel: seletor "Pavimento" na linha da prancha**, inclusive na órfã de "Sem pavimento". Fica na sublinha,
  ao lado de Opacidade, e lista os pavimentos de cima para baixo. Na órfã vem "Sem pavimento" selecionado (desativado
  como opção). Mudar o seletor chama `fundo.onMover(id, levelId)`. Não pede confirmação: mover de volta desfaz.
  Desligado enquanto `ocupado`, com o motivo.
  - **Pronto quando:** em `PainelPavimentosFundo.test.tsx`:
    - o seletor mostra o pavimento atual;
    - escolher outro chama `onMover`;
    - a órfã ganha o seletor e pode ir para um pavimento;
    - com `ocupado`, o seletor fica desligado e diz por quê.
  - **Decisão no caminho:** as CÓPIAS do pavimento tipo ficam fora da lista. Elas usam a prancha do tipo, e até
    importar numa cópia grava a prancha no tipo (`nivelDoFundo`).
  - **Feito:** 4 testes, que falharam antes.
- [x] **4. Editor:** `BlueprintEditor` liga `onMover` ao hook. `check-ui-standard.sh`, tsc e a suíte da planta de
  fundo passam.
  - **Feito:** depois de mover, o editor relê as medições do pavimento ativo (`useBlueprintMedicoes` passou a
    devolver `recarregar`).
  - Verificações: `check-ui-standard.sh` sem violação; tsc limpo; Underlay/Pavimentos/Medições/BlueprintEditor com
    20 arquivos e 492 testes.
  - Suíte completa: 8 falhas, nenhuma destas mudanças:
    - 7 passam sozinhas (instáveis na suíte cheia: blueprintSobreposicaoUI, ContasPagar, PainelVersoes);
    - `sindicoPortalDocumentosEdital` falha também na outra frente, que não toca o edital: já vinha da base.
- [x] **5. PR, CI todo verde, merge, `conferir-producao.sh`.** Feito: PR #1068, CI verde, squash a9a23d9 em 13/12/2026;
  o domínio serve `main` cdb6dc6, que o inclui.
- [ ] **6. Caso real:** é o usuário quem move a prancha do Garden, porque é escrita no estudo real. Eu confiro por
  SELECT que o `level_id` mudou.
