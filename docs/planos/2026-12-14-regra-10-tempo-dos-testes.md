# REGRA OBRIGATÓRIA #10 — o tempo dos testes tem dono

## Pedido original

> "A pergumta e s e outra sessao que vai trabalhar na planta inteligente vai usar essa boa pratica de dividir os testex
> em 4 partes . Se nao voltaremos aos testes demorados novamente" → proposto: trava do total por parte, trava do
> ci.yml e regra no CLAUDE.md → "Abra frente com essas 3 coisas" (14/12/2026)

## O problema

A divisão em 4 (#1100) está no `ci.yml` e vale para todo PR, de qualquer sessão. Ainda havia três caminhos pelos
quais a demora podia voltar:

1. O total de cada parte crescer arquivo a arquivo. A trava antiga só olhava arquivo acima de 60 s, e foi assim que o
   job único chegou a 17 min.
2. Alguém juntar as partes de novo no `ci.yml`.
3. Sessões rodarem a suíte inteira na máquina, onde as partes não ajudam (é uma máquina só). Isso não estava escrito
   em lugar que toda sessão leia.

## Mudanças

1. `scripts/tempoDosTestes.mjs` (novo): `avaliarTempos`, com teto de 60 s por arquivo e de 8 min por parte. A duração
   da parte vai do início do relatório ao fim do último arquivo. `check-tempo-dos-testes.mjs` passa a usá-lo e
   reprova a parte acima do teto, mandando aumentar o número de partes.
2. `__tests__/ciTempoDosTestes.test.ts` (novo, roda nos leves):
   - os tetos;
   - a trava do `ci.yml`: matriz `parte` com ao menos 4 partes, `--shard` com o MESMO número, `fail-fast: false`,
     conferência dos tetos e `publicar` esperando os testes.
3. `CLAUDE.md`, REGRA OBRIGATÓRIA #10:
   - partes no CI, nunca juntá-las; mais partes se passar de 8 min; pesados em `TESTES_PESADOS`;
   - na máquina, `vitest run --changed origin/main`, só os afetados.

   A pasta raiz (`c:\D\ORÇACLOUD\CLAUDE.md`, fora do repositório) ganhou os dois comandos na lista.

## Verificação

- [x] Teste novo: vermelho (módulo inexistente) → verde, 7/7. A trava do `ci.yml` foi conferida contra a versão
      anterior ao #1100: reprova com "o job `testes` perdeu a matriz `parte`"; com a atual, passa.
- [x] `check-tempo-dos-testes.mjs` com um relatório real pequeno: imprime a duração da parte e os mais lentos; saída 0.
- [x] `vitest run --changed origin/main` nesta frente: 1 arquivo, 18 s.
- [x] tsc 0.
- [ ] PR, CI (as 4 partes imprimem a duração delas), merge, produção.
