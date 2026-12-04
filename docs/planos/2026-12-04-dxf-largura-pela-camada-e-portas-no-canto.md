# DXF: largura da porta pelo nome da camada, e as portas no canto (04/12/2026)

## Pedido original

> "a porta de correr do lado da porta PT1 nao foi gerada. verifique o motivo"
>
> Sessão: 474ee34d-3a6b-4e16-992f-27603cb35d44 · 04/12/2026 (hora não registrada)

Pedidos posteriores que mudaram o rumo (mesma sessão, 04/12/2026):

> "1. Em varias outras portas os toquinhos sao de 5cm tambem verifique.
> Seria importante em preferencias informarmos qual o tamanho mínimo do colunete?"

> "por que a porta tem 86 cm?"

> "Hierarquia e checagem:
> Primeiro o app verifica a dimensão da aberta e confere com a camada.
> Vou nomear as camadas da seguinte forma. Porta de abrir 90 cm, Porta de abrir 80cm. Ao importar fazer o pareamento.
> Se não houver camada nomeada. Seguir a dimensão do vão.
> avalie"

> "de acordo com sua sugestão"

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 04/12/2026 | Preferência com o tamanho mínimo do colunete? | Recomendação aceita implicitamente: NÃO criar — o importador já aceita colunete de 2 a 20 cm e a falha não era de tamanho; se um dia precisar, vai nas hipóteses do painel de importar, não em Preferências |
| 04/12/2026 | Nome com largura × vão medido divergem | "de acordo com sua sugestão": até **5 cm** de diferença vale a largura do NOME; acima disso vale o VÃO e a porta entra no resumo da importação ("camada diz 90, vão mede 70") |

## Diagnóstico (medido nas plantas reais, só nesta máquina)

- **Porta de correr ao lado da PT1** (tipo v2, a 70 cm da camada `PORTA DE CORRER`): vão na PONTA da parede de 15 cm,
  contra a de 20 cm, com toquinho de 5 cm (curto demais para virar parede). Cai em `vaosNoCanto` (modo símbolo), que
  exige 2 traços do símbolo dentro de `espessura/2 + 50 mm` do eixo. A folha foi desenhada FORA da parede, encostada
  na face: a linha de fora fica exatamente em 125 mm = o limite, e o arredondamento a tira. Sobra 1 traço → sem porta.
  Experimento: faixa +10 mm → a porta nasce (75 cm, deslizar) e nada mais muda na planta.
- **Toquinhos de 5 cm em geral:** tipo 35/37 e tipo v2 51/56 com a abertura encostada. Exceções no v2: a de cima; a
  porta de 86 cm (abaixo); e a quina com **10 cm de parede passando do canto** (duas cópias), ao lado de uma porta de
  1,00 m — a porta está certa, mas o pedaço de parede de −4,9 a +12,6 cm (eixo) não é gerado: a parede começa no canto.
- **Porta de 86 cm** (tipo v2): vão entre os colunetes = 90 cm, folha = 90 cm, mas o ARCO tem raio 85,8 cm com o
  centro 4 cm fora da quina. É porta no canto (`portasNoCanto`), que tira a largura do raio. Além disso, a porta está
  numa linha de **15 cm** (a dos dois colunetes, x −7,1…7,9 cm) e o importador a pôs no prolongamento da parede de
  **20 cm** de cima — ~17,5 cm fora do lugar.

## Plano

Arquivo único de produção: `utils/dxfParaKernel.ts` (mais a tela do resumo). Testes sintéticos em
`__tests__/dxfLarguraPeloNome.test.ts` (novo) e `__tests__/dxfPortaNoCanto.test.ts` (conferir nome livre antes);
a régua real em `__tests__/dxfPlantasReais.test.ts`.

1. **Largura escrita no nome** — `larguraDoNome(nome): number | null` (mm). Vale número COM unidade (`90 cm`,
   `90cm`, `900 mm`, `0,90 m`) ou a forma `LxA` (`90x210` em cm, `900x2100` em mm). Número solto (`P90`,
   `PORTA - P1`) não é largura. Bloco antes de camada, como a hierarquia do tipo.
   *Terminou quando:* teste de tabela com cada forma + os nomes reais das plantas (`PORTA - P1`, `P12 - Porta`,
   `PORTAS`) devolvendo `null`.
2. **O nome manda dentro de 5 cm** — toda porta criada (arco no buraco, porta no canto, correr no buraco, correr em
   `vaosNoCanto`) procura a largura no nome dos traços/arco que a declararam (`ArcoDePorta` passa a guardar
   `camada`). |nome − vão| ≤ 50 mm → largura do nome (porta de abrir ancorada na dobradiça; correr centrada; sem
   invadir a abertura vizinha). Acima → fica o vão e `resumo.larguraDivergente` ganha `{ nome, declaradaMm,
   medidaMm }`. *Terminou quando:* testes — 897 mm em "Porta de abrir 90 cm" sai 900; 700 mm na mesma camada sai
   700 com a divergência; sem nome sai o vão.
3. **Resumo na tela** (`PainelImportarDxf`): linha de aviso "N porta(s) com largura do nome diferente do vão —
   camada 'Porta de abrir 90 cm': vão de 70 cm", agrupada por nome. *Terminou quando:* teste do painel com uma
   divergência mostra o texto.
4. **Porta no canto mede o vão** — quando o vão fecha (tampa de colunete ou face da perpendicular dos dois lados),
   a largura é o vão; o raio do arco só quando não fecha. *Terminou quando:* teste sintético (arco 858 num vão
   fechado de 900 → 900) e a régua real.
5. **Porta entre dois colunetes fora da linha da parede** — o caso da porta de 86 cm: duas tampas de colunete
   alinhadas, uma em cada parede perpendicular, a distância ≈ raio do arco (±15%), sem parede própria na linha
   delas → nasce a parede de espessura = tampa, de eixo a eixo das perpendiculares, com a porta entre as tampas;
   a parede de 20 cm de cima NÃO é esticada. Causa exata a confirmar com depuração antes do código.
   *Terminou quando:* teste sintético + a porta do tipo v2 a 90 cm, na linha de 15 cm.
6. **Correr com a folha encostada fora da face** (`vaosNoCanto`, modo símbolo): a faixa vai a
   `espessura/2 + 50 + NA_FACE_MM (25)`. *Terminou quando:* teste sintético (folha 50 mm fora da face, na ponta da
   parede) RED→GREEN e a régua v2 com 27 de correr.
7. **Pedaço de parede passando do canto** — confirmar a causa (qual etapa corta os 10 cm: pareamento do toco,
   `colunetesNasPontas` ou o fechamento do canto) antes de mexer. *Terminou quando:* teste sintético do T com
   10 cm além da face + as duas quinas do tipo v2 com a parede começando em −4,9 cm.
8. **Régua das plantas reais** — atualizar os números que subirem por melhoria medida, dizendo o porquê, no mesmo PR.

## Estado

- [x] 6 — correr com a folha fora da face: `23cb0198a`
- [x] 1–3 — largura pelo nome, regra dos 5 cm, aviso no resumo: `ab38fc51a`
- [x] 4–5 — porta no canto pela folha desenhada; porta entre dois colunetes na linha deles: `f6e709c4c`.
  Efeito medido: as portas de corredor do tipo v2 passaram para a linha do colunete (11,7 cm) com 90 cm.
- [x] 7 — causa: `fecharCantos` recuava até o eixo a ponta que segue além da face da outra (T com rabicho).
  Regra: se a outra ponta já encostou no meio da peça e o pedaço além da face tem ≥ 8 cm, a ponta fica.
  Medido nas 4 plantas: o rabicho do tipo/v2 (2 quinas) e da prefeitura volta; na empresa, rabichos de 15 cm
  com tampa desenhada; a janela J8 do tipo sai com 1501 mm (desenho: 1500) em vez de 1696. `f6aefd404`
- [x] 8 — régua real: J8 1,50 m e correr ≥ 18 (tipo); correr ao lado da PT1, ≥ 27 correr, porta de 90 cm
  entre colunetes, nenhuma porta de 857/858, rabicho na ponta desenhada (tipo v2).

- [x] Revisão final (revisor novo): corrigidos — nome não empurra a porta para o corpo da parede do canto
  nem para a porta vizinha (fica o vão, com aviso); folha desenhada só a desta porta. `f2b85f357`
  Ficaram para depois: `larguraDoNome` não lê "0,80 x 2,10 m" e lê "h=2,10m" como largura; bloco vence camada
  mesmo quando a camada bate; aviso de largura não respeita a região marcada; correr de `vaosNoCanto` só leva
  os nomes de "correr".

Contador `resumo.pontasSoltas`: é acumulado por várias etapas e já não batia com a geometria antes
(tipo 6 vs 15 pontas reais). Pela geometria, nenhuma ponta solta nova além dos rabichos (que são pontas
reais).

## Verificação

- `npx vitest run dxf Dxf PainelImportarDxf` (inclui `dxfPlantasReais`, só nesta máquina).
- Na tela: importar o tipo v2 e conferir a porta de correr ao lado da PT1, a porta de 90 cm (antes 86) e a quina.
- Depois: o usuário renomeia as camadas no CAD ("Porta de abrir 90 cm"…) e reimporta — larguras exatas e o
  resumo apontando só as divergências reais.
