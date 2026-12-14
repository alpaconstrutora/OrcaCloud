# CI: testes leves em 4 partes + fim do vermelho intermitente

## Pedido original

> "enquanto isso, verifique se ainda esta demorando muito cada ciclo de edicao e publicacao na planta inteligente"
> → medido e proposto; "sim, abra frente separada" (14/12/2026)

## Medição (14/12/2026, registros do GitHub Actions)

- CI do PR até o merge: 15–18 min. Do merge ao site no ar (CI do main): 18–20 min. Medianas dos dias 12–14
  parecidas (PR 15–17, main 16–19).
- O gargalo é o job "testes (leves)": um só, 2.062 arquivos, 13–17 min. Os outros jobs acabam antes:
  - tsc e build: 5–6 min;
  - pesado do editor: 4–8 min.
  No main, o `publicar` espera esses mesmos testes; a publicação em si leva 30 s.
- Uma falha intermitente refez o job em 15 min duas vezes no dia (#1094, #1098). A causa:
  - a seção NBR 12721 do PainelVersoes gravava estado depois de o arquivo terminar;
  - a leitura voltava já sem `window`;
  - o resultado era "window is not defined" como rejeição solta, com todos os testes verdes.

## Mudanças

1. `SecaoNbr12721DaVersao`: depois de desmontada, a seção não grava mais estado (`montada` em `carregar` e no
   `getUser`). O teste reproduz a falha da CI: desmonta, tira o `window` e só então solta a leitura. O resultado era
   o mesmo `ReferenceError` da CI e passou a ser nenhuma rejeição.
2. `ci.yml`: o job `testes` virou uma matriz de 4 partes (`--shard=N/4`, `fail-fast: false`). O nome passa a ser
   "testes (leves N/4)".
   - O teto de tempo por arquivo continua valendo, em cada parte.
   - O `publicar` espera as 4 partes (`needs: testes`).
   - Não há proteção de branch exigindo o nome antigo (conferido pela API: "Branch not protected").

## Risco

- **Fila de runners.** São 3 runners a mais por CI. Num push em main com os 15 pesados, ficam 21 jobs. As partes
  leves e o tsc saem primeiro (os pesados esperam o "quais rodam"), então quem pode esperar na fila é um pesado, que
  não segura a publicação.
- **Desfazer:** basta voltar o `ci.yml`.

## Verificação

- [x] Teste da seção: vermelho (o "window is not defined" da CI) → verde; seção e PainelVersoes com 49/49.
- [ ] O CI deste PR: 4 partes verdes, tempo de cada uma e soma dos arquivos = total.
- [ ] Merge; CI do main publica; medir de novo o merge → no ar.
