# Planta — parede em milímetro inteiro (varandas sem ambiente e ambientes misturados, Garden)

## Pedido original

> 1. Verifique o motivo de nao geracao de ambientes nas 3 varandas. ver prints
> 2. o ultimo print traz um erro que varios ambientes separados por paredes e portas estão gerando um ambiente so, misturando ambientes que deveria ser separados.
> Investigue os motivos, para corrigir o app de forma que aprenda com os erros

(Com 4 prints do Garden, "Torre A · Pavimento 1": três varandas sem ambiente e o "Ambiente 46", de 66,17 m², juntando
sala, circulação e ambientes vizinhos.)

## Causa (uma só para os dois sintomas)

O pavimento foi gerado pelo DXF "pela prancha" (P2.38). O Importar somava às pontas da parede o deslocamento da prancha
de fundo, que é FRACIONADO porque vem da calibração em pixel (origem −145,6614… / 22745,4092… mm). O `AddWall` gravava o
ponto como chegava, e as 179 paredes do pavimento ficaram com pontas como 52542,0914… / 10695,9621….

- **Varandas:** o guarda-corpo passa pelo `AddGuardaCorpo`, que arredonda. Ele ficou em (43628, 3604) e a parede em
  (43628,09, 3603,96). O arranjo não amarra as duas pontas, o anel da varanda não fecha e não nasce ambiente.
- **Ambientes misturados:** com as pontas fracionadas, a parede de 200 mm entre os dois apartamentos espelhados
  (14,7 m) não se amarra nas paredes que cruza. O arranjo a trata como um "espinho" dentro do ambiente, e os dois
  apartamentos viram um só. O pavimento tinha 66 ambientes, quatro deles acima de 50 m².
- **Verificação:** com as pontas arredondadas, o mesmo pavimento dá 95 ambientes, nenhum acima de 50 m², e as três
  varandas fecham (11,6 m², 5,8 m² e 6,6 m²).

O limite (terreno) já recusava ponta fracionada pelo invariante. A parede era a única peça de ponto sem essa regra.

## O que muda (o app "aprende")

1. **Comando:** `AddWall`/`AddWalls` e `MoveVertex` arredondam o ponto para mm inteiro, como os demais comandos de
   ponto (`pontoDaParede`, em `utils/blueprintKernel/commands.ts`).
2. **Invariante:** `assertModelInvariants` recusa ponta de parede fracionada, como já recusava a do limite. Um caminho
   novo que vaze fração é pego no ato, com erro claro, e não pelo usuário olhando a planta.
3. **Leitura:** `modelFromCanonicalPayload` arredonda as pontas de parede. Os rascunhos já gravados com fração são
   consertados ao abrir; sem isso, o invariante novo os impediria de abrir. Hoje são três estudos: o Garden e dois
   "Planta 09/12/2026".
4. **Importar DXF:** o deslocamento da prancha é arredondado antes da prévia, para a prévia ser exatamente o que entra.
5. `KERNEL_VERSION` 0.125.0 → 0.126.0. Modelo com pontas inteiras gera o payload idêntico. O bundle da `planta-api` foi
   regerado.

## Verificação

- [x] `__tests__/blueprintCoordenadaInteira.test.ts`: 5 testes, todos vermelhos antes da mudança e verdes depois. A
  varanda usa a geometria do caso real em coordenadas relativas.
- [x] Rascunho real do Garden carregado com a mudança: sem erro de invariante, 95 ambientes em "Torre A · Pavimento 1",
  nenhum misturado.
- [ ] tsc, suíte completa, PR, CI verde, merge, `conferir-producao.sh`.
- [ ] O usuário reabre o Garden: os ambientes se refazem na leitura. Gravar o rascunho deixa o conserto persistido.
