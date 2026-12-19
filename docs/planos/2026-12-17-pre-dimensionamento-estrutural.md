# Pré-dimensionamento estrutural na Planta Inteligente (NBR 6118)

> Documento de DESENHO. O passo a passo de execução entra neste mesmo arquivo depois da aprovação (REGRA #6).

## Pedido original

> Sessão 87c16518 · 17/12/2026: *"Como integrsr esses motores a planta inteligente. Pois temos geracao de vigas e pilares e lajes, estacas etc. Como integralos de forma a fazer pre dimensionamento ? Baseado na nbr"*

"Esses motores" = os do DetailCraft (comparados com Engenharia › Estrutural · Ferragem Armada na mesma sessão).

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 17/12/2026 | O pré-dimensionamento muda as peças no desenho ou só informa? | "Mudar o desenho" |
| 18/12/2026 | Qual caminho para as cargas e a seção por andar? | "caminho 3": descida completa laje → viga → pilar, com seção por trecho de andares |
| 18/12/2026 | Aprova o desenho e o início pela correção do cálculo? Tem a NBR 6118:2023 e a 6120:2019? | *"inicie sem essas duas normas atualizada. Vou procurar e depois atualizamos o app. anote como pendencia"* |
| 18/12/2026 | Publicar a F1 com o gabarito parcial (total +11,6 %, 59 % dos pilares), parede contada com reboco, e seguir para a F2? | "Sim" |

## Para quê

Concreto, fôrma e aço realistas no orçamento e na viabilidade, principalmente no prédio. (Leitura minha do objetivo, apresentada em 17/12 e não corrigida.)

**Dá errado se:** virar um cálculo com cara de projeto executivo; empurrar parede e ambiente sem ninguém pedir; ou devolver número sem dizer de onde veio.

## Como é hoje

- Pilar nasce 19×19 em qualquer andar; viga com h = maior vão ÷ 10 (mín. 30 cm); laje de 10 cm; bloco com 1 ou 2 estacas. Não há carga em lugar nenhum da Planta.
- O cálculo NBR 6118 existe (`utils/structuralMath.ts`), mas pede momento, cortante e normal já prontos. Só o módulo Ferragem Armada o usa.
- Andar-tipo é cópia viva (`Level.tipoDeId`): `sincronizarPavimentosVinculados` copia todos os campos da peça do tipo quando o comando mexe na arquitetura de um tipo ou em pavimento (`tocouArquiteturaDeTipo`), e editar a cópia é recusado (`LEVEL_LINKED`). Térreo, garagem e cobertura são pavimentos próprios.
- `SetStructuralProps` muda a seção mantendo id, uid e rótulo. Não muda a posição: isso é `MoveStructuralVertex`.
- As vigas e lajes de um pavimento são o TETO dele, ou seja, o piso do pavimento de cima.

## O que dois projetos reais mostram

Medido em 18/12/2026 em dois projetos feitos por calculista no Eberick.

**Projeto A (Garden, preliminar, 10 níveis), 608 trechos de pilar:**
- 576 trechos (95 %) têm 19 cm de largura. O calculista cresce o COMPRIMENTO (19×40, 19×60, 19×80), e o pilar continua embutido na parede. Engrossar (25 ou 40 cm) é exceção, quase toda na garagem.
- A seção muda entre garagem, térreo e tipo. Entre os andares-tipo, só 2 de 71 pilares mudam.
- Vigas: 19×40 na maioria, depois 19×50 e 19×70. Lajes de 12 cm.

**Projeto B (executivo, 4 níveis):** tem a carga de cada pilar na fundação, a sobrecarga de cada laje, o aço por prancha, a arquitetura e a sondagem. É o gabarito numérico. Ressalva: a carga publicada é o MÁXIMO da envoltória de todas as combinações, não só a carga vertical.

## Defeitos do cálculo atual (`structuralMath.ts`), auditados em 18/12/2026

Conferidos no texto da NBR 6118:2014 e nos exemplos resolvidos das apostilas da UNESP-Bauru (P. S. Bastos: Pilares, Vigas, Cortante, Lajes, Sapatas).

| # | Onde | Defeito | Item | Lado |
|---|---|---|---|---|
| 1 | Pilar | Soma aço de compressão com aço de momento, sem interação N–M. Nos exemplos 2 e 3 da apostila dá 22,4 e 17,6 cm² contra 31,0 e 29,6 | 17.2.2 | contra a segurança |
| 2 | Pilar | Aceita lado menor que 19 cm sem γn, e área menor que 360 cm² | 13.2.3 | contra |
| 3 | Pilar | Aceita até 8 % de aço, sem contar a emenda por traspasse (na prática, 4 %) | 17.3.5.3.2 | contra |
| 4 | Pilar | Curvatura dividida por `d`, não por `h`; momento mínimo com a regra antiga de 2 cm; só uma direção | 15.8.3.3.2, 11.3.3.4.3 | misto |
| 5 | Vigas | Estribo sem o 0,9·d | 17.4.2.2 | contra (10 %) |
| 6 | Viga contínua | Redistribuição sem o limite de x/d; momento positivo sem o piso do engastamento perfeito | 14.6.4.3, 14.6.6.1 a | contra |
| 7 | Vigas e treliçada | Inércia fissurada chutada em 0,3·Ic; fissuração com 1,2 em seção retangular (é 1,5); flecha × 3 (é × 2,32) | 17.3.1, 17.3.2.1 | quase sempre a favor |
| 8 | Laje maciça | Momentos por uma reta, abaixo da teoria das placas; vão maior informado primeiro dá momento errado; flecha trocada por L/30 | 14.7, 13.3 | contra |
| 9 | Laje maciça | kg de aço conta uma direção, e a malha é nas duas | — | quantidade |
| 10 | Laje treliçada | Cortante com a expressão do Eurocode (k até 2,0), não `1,6 − d` | 19.4.1 | contra |
| 11 | Laje treliçada | Banzo do TR16745 com 2 Ø 6,0 (a designação da NBR 14862 diz 5,0); reforço multiplicado duas vezes no kg | — | contra / quantidade |
| 12 | Sapata | Altura rígida por (a − ap)/4, não /3; momento na face do pilar; compressão diagonal não verificada; kgf/cm² dez vezes menor na tela | 22.6.1, 22.6.2.2 | contra |
| 13 | Todas | Armadura mínima acima de C30 por uma reta, não a Tabela 17.3 | 17.3.5.2.1 | a favor |

O módulo se declara "NBR 6118:2023", mas o texto que existe na biblioteca da empresa é o de 2014. A auditoria é feita contra 2014 e a tela passa a dizer 2014, até o texto de 2023 chegar.

## Abordagens

| | Cargas | Seção por andar | Troca |
|---|---|---|---|
| 1 | Área de influência | Por trecho | Robusto; erra em viga apoiada em viga e em transição |
| 2 | Área de influência | Uma só, a maior | Não mexe no núcleo; superestima os andares de cima |
| **3 (escolhida)** | **Laje → viga → pilar** | **Por trecho** | Mais trabalho; resolve viga em viga e transição |

Fora: pórtico espacial copiado do DetailCraft (norma estrangeira, análise completa, linha da ART) e vários pavimentos-tipo (duplica a edição de arquitetura).

## O desenho

### 1. Cargas (hipóteses do estudo, todas editáveis)

Ficam junto das hipóteses da armadura, na linha que já existe por estudo (`blueprint_study_armadura.hipoteses`, chave nova `cargas`), para fck e agressividade terem um lugar só. Não há tabela nova. `hipotesesDeArmaduraDaColuna` descarta chave desconhecida, então precisa aprender `cargas`.

| Hipótese | Padrão | Fonte |
|---|---|---|
| Concreto armado | 25 kN/m³ | NBR 6118 8.2.2 |
| Contrapiso e revestimento | 1,0 kN/m² | hipótese |
| Sobrecarga por uso do ambiente | 1,5 sala, dormitório, suíte, cozinha, banheiro, lavabo; 2,0 área de serviço e varanda; 3,0 circulação e garagem; 2,0 escritório; cobertura 0,5 | NBR 6120:1980, Tabela 2 |
| Parede | peso por material (bloco cerâmico 13 kN/m³) × espessura × altura, descontados os vãos | hipótese |
| Redução da sobrecarga nos pilares | ligada, pelo número de pisos | NBR 6120:1980, 2.2.1.8, Tabela 4 |
| Garagem: vigas e lajes | sobrecarga multiplicada pelo φ do vão curto | NBR 6120:1980, 2.2.1.6 |
| Reservatório | volume desenhado × 10 kN/m³, distribuído na laje sob ele | geometria |

Depósito e "outro" não têm valor de norma: usam 2,0 e geram aviso. A edição 2019 da NBR 6120 não está na biblioteca da empresa; os valores levam o ano da fonte na tela e são conferidos quando ela chegar.

### 2. Descida das cargas

Função pura, em kN e m, de cima para baixo. Em cada pavimento:

1. **Quem carrega.** A laje de teto do pavimento recebe o revestimento e a sobrecarga dos ambientes do pavimento de CIMA, mais as paredes de cima. No último, recebe a cobertura.
2. **Laje → viga.** Cada pedaço da laje vai para o apoio mais próximo: é a charneira a 45° que a 14.7.6.1 admite entre apoios do mesmo tipo. Os 60° da borda engastada são ignorados, e a laje em L é extensão nossa da mesma ideia, não regra da norma. Borda sem viga nem pilar é livre e não recebe nada.
3. **Parede → viga.** Parede sobre viga carrega a viga. Parede no meio da laje carrega a laje naquele ponto.
4. **Viga → pilar.** Viga contínua simplesmente apoiada nos pilares (14.6.6.1, com as correções a, b e c nos momentos). Vigas que se cruzam sem pilar compartilham o deslocamento vertical no cruzamento. Assim a viga apoiada em viga sai de um sistema só por pavimento, sem precisar de ordem nem quebrar em ciclo.
5. **Pilar → pilar de baixo.** A ligação é por posição em planta, não por rótulo. Sem pilar embaixo, a carga cai na viga daquele ponto (transição, com aviso). Sem viga também, é pendência "pilar sem apoio".
6. **Pavimento mais baixo.** Parede sobre baldrame carrega o baldrame, que é viga contínua apoiada nos blocos. Piso apoiado no chão descarrega no solo e não entra nos pilares. Parede sem baldrame embaixo é pendência.
7. **Torres.** Cada torre desce separada; no pavimento comum, somam.

Regra que nunca pode falhar: **fundação + solo = soma aplicada**, com tolerância de 0,1 %. A conta é conferida sem a redução da sobrecarga, que só entra depois, ao dimensionar pilar e fundação.

### 3. Escolha das seções

Parte da seção desenhada e só cresce, repetindo até o peso próprio estabilizar. **Nunca diminui o que alguém desenhou ou importou.** Diminui só a peça que o próprio pré-dimensionamento aumentou antes e que ninguém editou depois. A hipótese "permitir reduzir peças" (desligada) libera as outras. Rodar duas vezes dá o mesmo resultado.

- **Pilar:** largura 19 cm e comprimento de 5 em 5 cm ao longo da parede, até 80 cm ou até encostar em porta ou janela. Só depois engrossa (25, 30, 40). A face externa fica parada: canto cresce para dentro. Passa quando a armadura necessária, por diagrama normal × momento nas duas direções, fica até 2 % da seção. Largura entre 14 e 19 cm, que o app já oferece, leva o coeficiente γn e a área mínima de 360 cm² (13.2.3). Momentos: o mínimo (11.3.3.4.3), o de 2ª ordem e o de extremidade (14.6.6.1 c).
- **Viga:** largura da parede (mín. 12 cm, 13.2.2); altura de 5 em 5 cm, de 30 a 70 cm, com o topo no mesmo lugar. Passa em flexão (x/d ≤ 0,45), cortante e flecha (L/250).
- **Laje maciça:** 8, 10, 12 ou 15 cm, nunca abaixo da 13.2.4.1.
- **Não coube:** fica na maior seção permitida, marcada "reprovada", com o motivo e a saída (pilar intermediário, fck maior).
- **Viga que desce sobre porta ou janela** aparece como pendência. Nenhuma abertura é movida.

Os limites (19, 80, 70, 2 %, passos) são hipóteses editáveis. Os padrões 19, 80 e 70 vêm do Projeto A.

**Peça travada:** na tabela dá para desmarcar uma peça. Ela mantém a seção do desenho, é verificada e carrega as outras. A escolha fica gravada no estudo pelo uid.

### 4. Seção por trecho de andares

Campo novo e opcional no pilar do pavimento TIPO: uma lista de `{ pavimento da cópia, largura, profundidade, deslocamento do centro em relação ao do tipo }` (`Structural.porAndar`). A sincronização aplica a seção daquele andar à cópia. A lista fica só no tipo e não é copiada para a cópia; mudar a lista dispara a sincronização. Sem o campo, tudo fica como hoje e o hash dos estudos antigos não muda.

- Na tela lê-se como na prancha: "P1 · 19×60 do 1º ao 4º · 19×40 do 5º ao 8º".
- A seção só diminui subindo.
- Vigas e lajes do tipo são iguais em todas as cópias, pelo andar mais carregado.
- Excluir o pavimento apaga o trecho dele. Desvincular mantém a seção que a cópia mostrava.
- Mudar a medida do pilar do tipo à mão vale para todos os andares: a lista é apagada.
- 3D, IFC, quantitativo, orçamento e prancha leem a peça da cópia, então já saem certos.

### 5. Fundação

Número de estacas por bloco = carga do pilar ÷ capacidade da estaca, usando o arranjo e o bloco que já existem (1 a 12 estacas). **A capacidade não tem valor padrão**: depende da sondagem. Sem ela, a tabela mostra a carga de cada pilar e a fundação fica como pendência. Com ela, a pendência atual do prédio passa a mostrar o cálculo, ainda pedindo confirmação com a sondagem (NBR 6122).

**Prédio automático:** lançar o prédio NÃO aplica seções. Ele monta a estrutura antes das plantas dos apartamentos, quando ainda não há ambientes nem paredes para carregar, e aplicar ali mudaria a área das unidades sem prévia. No fim, o relatório informa a carga total e quantas peças precisam crescer, com o botão que abre a gaveta.

### 6. Na tela

- Botão **Pré-dimensionar** no grupo Estrutural, depois de Fundações. Sem peças, fica desligado dizendo "Lance os pilares e as vigas antes".
- Gaveta no mesmo molde de "Vigas automáticas": hipóteses, resumo em texto, prévia tracejada no desenho e Aplicar. Vale para o prédio todo, não só para o pavimento aberto. Aplicar é um lote só: Ctrl+Z desfaz tudo.
- Tabela: peça, pavimento, carga, seção atual → proposta, situação (passa, atenção, reprovada) e o motivo. Texto de ajuda vai para o "?".
- A prévia avisa quantos ambientes mudam de área e quanto.
- Toda saída leva: "Pré-dimensionamento. Não substitui o projeto estrutural com responsável técnico."
- Depois de aplicar, mexer na planta não recalcula sozinho. A tabela mostra "desatualizado" até rodar de novo.

```
Pré-dimensionar                                        [?]  [x]
fck 25 · CAA II · revestimento 1,0 kN/m² · capacidade da estaca —
152 peças · 41 mudam · 2 reprovadas · 6.480 kN na fundação
┌──────┬─────────┬─────────┬───────────────┬───────────┐
│ ☑ P7 │ Térreo  │ 820 kN  │ 19×19 → 19×60 │ passa     │
│ ☑ V3 │ Tipo    │ 18 kN/m │ 14×30 → 14×50 │ atenção   │
│ ☐ P9 │ Térreo  │ 410 kN  │ 19×40 travado │ passa     │
└──────┴─────────┴─────────┴───────────────┴───────────┘
[Ver prévia no desenho]                 [Cancelar] [Aplicar]
```

### 7. Armadura

Ao aplicar, o estudo guarda, junto das hipóteses, a seção aplicada em cada peça (pelo uid) e uma assinatura do desenho e das hipóteses. Isso serve para três coisas: mostrar "desatualizado", saber o que pode diminuir e saber quais peças têm aço calculado.

- Peça com a seção igual à aplicada: o aço vem do cálculo, com origem "Cálculo" na tela Armadura, e vai ao orçamento pelo caminho que já existe. A taxa por m³ deixa de ser piso nela.
- Peça editada depois, ou estudo em que ninguém aplicou: continua como hoje. **Nenhum orçamento existente muda sozinho.**
- A armadura manual continua mandando sobre tudo.

O cálculo em si não é gravado: é refeito do desenho e das hipóteses.

## Limites (ditos na tela)

- **Só carga vertical.** Sem vento nem estabilidade global. Com 5 pavimentos ou mais, aviso fixo: o núcleo de escada e elevador pode exigir pilar-parede (no Projeto A eles têm 19×205 e 19×220).
- Fora desta versão: sapata (a Planta não tem essa peça), laje treliçada, nervurada e lisa, protensão, escada como estrutura (entra como carga nas bordas), muro de arrimo, balanço com mais de 2 m.
- Nada disto emite ART nem grava no módulo Ferragem Armada (decisão de 31/08/2026).

## Entregas, na ordem

| # | O que muda | Como sei que terminou |
|---|---|---|
| F0 | Auditoria de `structuralMath.ts` contra o texto da NBR 6118:2014, com os 13 defeitos corrigidos. Vale para o módulo Ferragem Armada também | Cada fórmula com o item da norma; exemplos resolvidos de livro a ±3 %; o usuário sabe quais números do módulo mudam |
| F1 | Descida das cargas, sem tela | Soma fecha em 0,1 %; casos de mão (biapoiada, contínua, viga em viga, transição, laje em L); Projeto B: total da fundação a ±10 % e 80 % dos pilares a ±25 %, com a ressalva da envoltória |
| F2 | Escolha das seções, botão, prévia e aplicar. Pilar do tipo com uma seção só, a do andar mais carregado | Projeto A: 80 % dos pilares a até um passo (20 cm de comprimento) do calculista. Conferido no app por mim |
| F3 | Seção por trecho de andares | Prédio de 12 andares: seção diminui subindo, o IFC e o quantitativo batem com a tabela, estudo antigo com o mesmo hash |
| F4 | Fundação pela carga e ligação com o Prédio automático | Relatório com a carga e o botão; lançar o prédio fica no máximo 2 s mais lento |
| F5 | Aço do cálculo na tela Armadura e no orçamento | Projeto B: kg de pilares e vigas a ±20 % das pranchas |
| F6 | Motores do DetailCraft: barra com dobra real no 3D e no IFC, emenda, tela soldada | Plano próprio, depois da F5 |

F3 vem depois da F2 porque, no prédio real medido, só 2 de 71 pilares mudam entre os andares-tipo: a F2 sozinha já resolve prédio baixo. O trecho faz diferença no prédio alto.

As tolerâncias são proposta minha. Se um gabarito não fechar, a diferença é explicada e levada ao usuário antes de seguir; não se afrouxa a tolerância.

## Pendências

- [ ] **Normas atualizadas: NBR 6118:2023 e NBR 6120:2019.** O usuário vai procurar (18/12/2026). Quando chegarem: conferir o cálculo contra o texto novo, rever as sobrecargas e trocar a edição citada na tela, que mora num lugar só (`EDICAO_NBR_6118` em `utils/concretoArmado.ts`). Já se sabe, pela apostila da UNESP que segue a edição de 2023, que concreto acima de C40 passa a ter a resistência reduzida por (40/fck)^(1/3). No app isso atinge só o C50 (7 % menos).
- [x] `rhoMinDeFlexao` em `utils/blueprintArmadura.ts` usa a mesma reta do defeito 13. Decidido na F5: fica como está, porque mudaria o aço de orçamentos existentes em C35 e C40 (para menos). Ela só vale para o esquema mínimo; o aço do cálculo usa a Tabela 17.3.

## Plano da F0

**Objetivo:** o cálculo do módulo Ferragem Armada passa a bater com a NBR 6118:2014 e com os exemplos da UNESP.

**Como:** as fórmulas que hoje estão copiadas em quatro funções vão para `utils/concretoArmado.ts` (funções puras, kN e cm). `structuralMath.ts` mantém as mesmas funções, parâmetros e formato de resposta, e passa a usar as novas. A F2 reutiliza o mesmo arquivo.

**Restrições:** nenhum número da Planta nem de orçamento muda (`blueprintArmadura.ts` só importa o cobrimento, que não muda). Texto de tela em português. Nada de banco.

- [x] **1. `utils/concretoArmado.ts`** com testes em `__tests__/concretoArmado.test.ts`. Pronto quando, contra a apostila: pilar 10,84 / 31,03 / 29,56 cm²; cortante 5,73 cm²/m; inércia fissurada 383.483 cm⁴ e flecha final 3,64 cm; coeficientes de laje da tabela de Bares (4,23 / 7,72 / 9,91).
- [x] **2. `structuralMath.ts`** usando o arquivo novo, com os 13 defeitos corrigidos e um teste por defeito.
- [x] **3. Telas e PDF:** kgf/cm² certo, "Curto" do memorial pelo λ real, edição 2014 em todos os textos.
- [x] **4. Antes × depois** medido e relatado ao usuário; travas (`vitest run Guard guard`), tipos, publicação.

**Foco de revisão (entradas que os testes cobrem):** lado maior informado como `b`; laje com vão maior primeiro; pilar sem seção possível; momento zero na viga; C50.

## Plano da F1

**Objetivo:** dado o desenho, saber quantos kN chegam em cada viga, pilar e bloco, com a soma fechando. Sem tela.

**Arquivos:** `utils/grelhaDeVigas.ts` (só números: vigas contínuas que se cruzam, em kN e m) e `utils/descidaDeCargas.ts` (lê o desenho, monta e encadeia). Testes em `__tests__/grelhaDeVigas.test.ts` e `__tests__/descidaDeCargas.test.ts`, só com modelos sintéticos.

**Interface:** `descerCargas(model, hipoteses = HIPOTESES_DE_CARGAS_PADRAO)` devolve `aplicada`, `fundacao`, `solo`, `semApoio` (cada um com permanente `g` e sobrecarga `q`), `pilares`, `fundacoes`, `vigas` e `pendencias`.

**Escolhas desta fase:**

- Tudo por cota absoluta e posição em planta, nunca por "o pavimento de cima". Torre, meio-nível e IFC importado caem na mesma regra.
- Balde `semApoio`: carga que fica no ar (piso sem laje, viga sem pilar, pilar sem nada embaixo). A regra passa a ser fundação + solo + sem apoio = soma aplicada, e todo valor em `semApoio` tem uma pendência que diz onde.
- Parede no chão sem baldrame: o solo recebe, com pendência.
- A viga é prolongada até o centro do pilar (o desenho para na face). Vigas alinhadas que se encontram num apoio são contínuas.
- Redução da sobrecarga nos pilares (Tabela 4) piso a piso, do alto para baixo: os três primeiros inteiros, o 4º com 20 % a menos, o 5º com 40 %, do 6º em diante 60 %. A tabela admite também a leitura "reduz tudo de uma vez"; fica a mais segura.
- Escada: 6,0 kN/m² de peso (placa de 12 cm e degraus) + revestimento, e 3,0 de sobrecarga, metade em cada ponta. Telhado: 0,5 kN/m² de peso e 0,5 de sobrecarga, sobre a laje ou a viga embaixo.
- Vão para a F2, porque só mudam o dimensionamento da peça e não a carga do pilar: o φ da garagem, as correções a, b e c dos momentos (14.6.6.1) e a gravação das hipóteses (ainda não há tela).
- Não entram, e a tela dirá: peso dos blocos e estacas, máquinas do elevador, guarda-corpo.

**Tarefas:**

- [x] **1. Grelha.** Biapoiada (R = qL/2, M = qL²/8), dois vãos (1,25 qL no meio; −qL²/8), viga em viga, balanço com contrapeso, duas vigas iguais cruzadas (metade para cada).
- [x] **2. Descida.** Laje sobre quatro vigas (trapézio e triângulo); laje em L; parede com porta; parede no meio da laje; pilar sobre pilar; transição; reservatório; escada; tipo com cópias.
- [x] **3. Soma** fecha em 0,1 % em todos os casos e no prédio do gerador.
- [x] **4. Projeto B** (roteiro fora do repositório), com a lista do que foi completado à mão.

**Foco de revisão:** laje sem viga em um lado; ambiente sem uso declarado; pilar de cima deslocado em relação ao de baixo; viga presa num ponto só; desenho sem nenhuma peça estrutural.

### Resultado no Projeto B (18/12/2026)

**A meta não foi atingida por inteiro.** O cálculo foi comparado com a média entre a carga máxima e a mínima publicadas em cada pilar, que cancela o vento e equivale a permanente mais meia sobrecarga.

| | Parede de 20 cm a 13 kN/m³ (padrão do app) | Parede de 15 cm (sem reboco) | Meta |
|---|---|---|---|
| Total na fundação | 342 tf contra 307 (+11,6 %) | 304 tf (−0,8 %) | ±10 % |
| Pilares dentro de ±25 %, todos (49) | 27 | 27 | 80 % |
| Pilares dentro de ±25 %, os de 5 tf ou mais (28, com 86 % da carga) | 23 (82 %) | 22 (79 %) | 80 % |

Números refeitos na F2, depois da correção da continuidade (abaixo). Antes dela: 29 e 30 no total, 25 e 25 nos de 5 tf ou mais.

De onde vem a diferença:

- **Peso da parede.** O projeto publica a carga das lajes, mas não a das paredes; o total do cálculo passa de +11,6 % para −0,8 % só com isso. O padrão fica em 13 kN/m³ sobre a espessura desenhada: bloco de 14 cm mais 5 cm de reboco dá 2,8 kN/m², contra 2,6 do app. O lado é o seguro.
- **Pilaretes de muro e estacas isoladas (21 peças de até 5 tf).** Pesam pouco, e a parede do muro que cada um leva não está no projeto.
- **Um pilar fora sem explicação fechada.** Ele segura no meio uma viga inclinada com rampa em balanço: 16,9 tf contra 5,3. Os cinco pilares daquela linha, somados com a parede de 15 cm, dão 51 contra 45 tf, então a carga existe e o que difere é a divisão entre o pilar do meio e os das pontas. O motor não tem viga inclinada: ela foi posta na horizontal.

Completado à mão, por não vir no IFC: 3 vigas inclinadas, 7 lajes, blocos, paredes (673 m²), 24 vãos e telhado (0,75 kN/m² com metade da sobrecarga). Ficaram fora a escada e a água do reservatório. O roteiro e os arquivos não entram no repositório.

## Plano da F2

**Objetivo:** escolher a seção de cada pilar, viga e laje pelas cargas da F1, mostrar a proposta no desenho e aplicar num lote só.

**Arquivos:** `utils/grelhaDeVigas.ts` e `utils/descidaDeCargas.ts` (passam a devolver o diagrama da viga, os apoios e a carga da laje); `utils/preDimensionamento.ts` (novo, puro); `utils/blueprintArmadura.ts` (aprende a chave `preDimensionamento` das hipóteses); `components/blueprint/PainelPreDimensionamento.tsx` (novo) e o encaixe dele em `BlueprintEditor.tsx`.

**Interface:** `preDimensionar(model, { fckMpa, caa, guardado })` devolve `pecas` (atual, proposta, situação, motivo), `comandos`, `descida` e `pendencias`. `guardado` é o que fica no estudo: hipóteses de carga, limites, peças travadas e as seções já aplicadas.

**Escolhas desta fase:**

- **Pavimento tipo:** a peça do tipo leva o maior esforço entre ela e as cópias; só a do tipo recebe comando.
- **De cima para baixo:** o pilar de baixo nunca sai menor que o de cima.
- **Viga:** vão é a distância entre pilares, e a flecha é medida em relação à linha que os une. Flecha total com g + 0,3 q (11.8.3.1), estádio II e efeito do tempo, contra L/250 (13.3). Altura governada pelo maior momento em módulo; as correções a e b de 14.6.6.1 mudam o aço, não a altura, e ficam para a F5.
- **Pilar:** momento mínimo, de 2ª ordem e de extremidade (14.6.6.1 c, só onde a viga termina no pilar). Cada direção é verificada separada.
- **Pilar no lugar:** cresce até porta, janela ou fim da parede; no canto, só para dentro. A ponta da viga que encostava nele é recuada para a face nova.
- **Laje:** painel entre vigas achado no desenho, apoiado nas bordas, pela solução de placa; borda sem viga é livre e o painel vira uma direção só.
- **Garagem suspensa:** φ da 6120:1980, 2.2.1.6, na sobrecarga de laje e viga.
- **Área de ambiente não muda:** quem a define é a parede. O aviso passa a ser "pilar mais largo que a parede".

**Tarefas:**

- [x] **1. Saídas da descida.** Diagrama (biapoiada com carga uniforme: pL²/8 no meio), apoios e carga por laje; somas da F1 sem mudança.
- [x] **2. Viga.** 3 m residencial fica como está; 7 m carregada cresce de 5 em 5 com o topo parado; vão impossível sai reprovado a 70 cm; viga sobre porta avisa.
- [x] **3. Pilar.** Térreo de 8 andares cresce ao longo da parede; canto cresce para dentro; porta ao lado limita; sem espaço, engrossa; não cabe, reprova.
- [x] **4. Laje.** Mínimos de 13.2.4.1; painel 4 × 5 passa com 10 cm; 6 × 6 cresce.
- [x] **5. Regras gerais.** Rodar duas vezes dá o mesmo; peça travada não muda; peça aplicada e não editada pode diminuir, e a desenhada à mão não; tipo com cópias recebe um comando só.
- [x] **6. Projeto A** (roteiro fora do repositório): 80 % dos pilares a até 20 cm de comprimento do calculista.
- [x] **7. Hipóteses gravadas** na linha do estudo, sem perder o que já existe nela.
- [x] **8. Tela** (REGRA #1): botão, gaveta, tabela, prévia, aplicar, "desatualizado".
- [x] **9. Conferência no app** com um prédio do gerador.

### Conferência no app (18/12/2026)

Prédio do gerador com 8 andares, térreo e subsolo (763 peças; 225 na tabela, sem contar as cópias do tipo): 143 mudam e 16 saem reprovadas. Travar, ver a prévia, aplicar, desfazer com um Ctrl+Z, "Desatualizado" e reabrir a planta com as mesmas hipóteses: tudo conferido também no rascunho gravado. O resultado sai em 3,5 s, calculado em segundo plano.

Corrigido na conferência: a coluna Motivo saía cortada; a prévia sumia embaixo das instalações (agora é a última coisa pintada, e vale também para pilares, vigas, lajes e fundações automáticos); o nome do pilar caía sobre o da viga.

Visto e não mexido: num prédio com todas as instalações, qualquer mudança no desenho trava a tela por uns 6 s no servidor de desenvolvimento (aplicar 6,7 s, Ctrl+Z 6,4 s), porque o editor refaz as verificações de elétrica, água e climatização. Já era assim antes da F2.

**Para a F4:** o gerador lança vãos grandes sem viga ou pilar no meio. Por isso parte das reprovadas é legítima ("falta pilar no vão", "laje sem vigas"): mudar a seção não resolve.

### Resultado no Projeto A (18/12/2026)

**Defeito da F1 achado e corrigido.** Duas vigas alinhadas, desenhadas até as faces de um pilar com mais de 20 cm naquela direção, eram calculadas como duas vigas soltas. O P27 saía puxado para cima em 145 tf; passou a receber 248 (o projeto tem 313). Os avisos de arrancamento caíram de 10 para 4.

**Cargas: o projeto não serve de gabarito.** A planta de cargas publica o N máximo da envoltória, com vento, e é de uma versão posterior à do IFC. Na conferência independente por área de influência (cada ponto de laje no pilar mais próximo, carga média de 1,09 tf/m²), 52 pilares somam 4.486 tf; a descida dá 4.261 (−5 %, correlação 0,90); a planta, 7.550.

**Seção: meta atingida com a carga do projeto.** Dando ao verificador o N de cada pilar da planta, com o fck do projeto (35) e o padrão de 2 % de aço, 43 de 49 pilares (88 %, meta 80 %) saem a até 20 cm do comprimento do calculista. A soma dos comprimentos é 10 % menor. Com fck 30 seriam 40 de 49.

**Da descida à seção, sem essa troca, a meta não é atingida:** 16 % dos trechos. Duas causas: a carga da planta é maior, e o calculista repete a seção do pé até a cobertura, enquanto a conta dá 19×19 nos andares altos. Só 12 dos 362 trechos saem maiores que os dele. Pesa pouco no uso: o pré-dimensionamento não diminui peça desenhada, salvo com a hipótese ligada.

**Vigas e lajes do projeto no verificador (fck 35):** 89 % das 2.072 vigas e 89 % das 342 lajes passam. As reprovações maiores são da cinta da contenção, cujas estacas ficaram fora do modelo.

**Foco de revisão:** pilar sem parede (garagem); pilar redondo; viga T importada; laje sem viga em um lado; estudo sem ambientes desenhados.

## Plano da F3

Um trecho tem 4 andares, editável em "Pilar, andares por seção". A sobra menor que meio trecho fica com o último. Cada trecho é dimensionado pelo andar mais carregado dele, e o de baixo cobre o de cima.

- [x] **1. Kernel 0.138.0.** Campo opcional no pilar do tipo; a cópia nasce com a seção do andar dela e a ponta da viga acompanha a face; espelho, giro e grupos levam o deslocamento. Sem o campo, o canônico é o de antes (goldens e marcos idênticos com a string 0.137.0).
- [x] **2. Cálculo.** 12 andares: três trechos, seção só diminui subindo; rodar duas vezes dá o mesmo; travar um trecho segura a seção dele.
- [x] **3. Tela.** Uma linha por trecho ("Torre · 2º pav a 5º pav"), prévia com a seção do andar aberto, linha "Por andar (cm)" nas propriedades do pilar.
- [x] **4. Conferência no app** com prédios do gerador de 8 e de 12 andares.

### Conferência no app (18/12/2026)

| Prédio | Linhas | Mudam | Reprovadas | Pilares que mudam de seção subindo | Conta |
|---|---|---|---|---|---|
| 8 andares e 1 subsolo (763 peças) | 265 | 164 | 16 | 39 | 4 s |
| 12 andares e 2 subsolos (1.424 peças) | 520 | 385 | 25 | 54 | 12 s |

Exemplo do segundo, com revestimento de 1,5 kN/m²: o P2 sai 80 × 30 no 2º subsolo, 65 × 25 do 2º ao 5º, 65 × 19 do 6º ao 9º e 30 × 19 do 10º ao 12º. Aplicar, desfazer com um Ctrl+Z e reabrir: conferidos.

**Corrigido na conferência (vinha da F2):** o pilar que cobre o de cima até uma porta parava no milímetro da porta ("25 × 62,6"). Agora fica em múltiplo de 5 cm.

**Visto e não mexido:** no prédio de 12 andares com todas as instalações, qualquer mudança no desenho trava a tela por uns 40 s no servidor de desenvolvimento. Desenhar uma parede leva 38 s e aplicar o pré-dimensionamento, 40 s; o comando em si leva 0,7 s. O resto é o editor refazendo as verificações de elétrica, climatização e ventilação do prédio inteiro.

**Foco de revisão:** andar repetido excluído ou desvinculado; pilar do tipo girado, espelhado ou em grupo; medida mudada à mão depois de aplicar; porta só num andar; tipo com menos andares que um trecho.

## Plano da F4

A capacidade da estaca vem da sondagem, sem valor padrão, uma por tipo de estaca do desenho (Ø e comprimento), em Hipóteses › Fundação.

- [x] **1. Bloco e estacas.** Com a capacidade: a menor quantidade, de 1 a 12, em que (permanente + uso reduzido + peso do bloco) ÷ estacas cabe nela. Onze não, porque o arranjo sai em linha. Altura de bloco rígido: h ≥ (lado do bloco − lado do pilar) ÷ 3; o topo fica e a base desce. Sem a capacidade: situação "Pendente", a quantidade não muda e o bloco acompanha o pilar que cresceu ou andou.
- [x] **2. Na conta do prédio.** Uma linha por bloco, na mesma tabela, com a mesma caixa que trava. A estaca do desenho mantém a identidade; só o que falta é criado e só o que ele mesmo criou é apagado. Tudo num comando (`EditMany`, sem mudar a versão do kernel).
- [x] **3. Tela.** Campo da capacidade, aviso do que falta, prévia com blocos e estacas, pilares sem bloco avisados.
- [x] **4. Prédio automático.** O relatório diz quantas peças não passam com a seção lançada, a carga na fundação e a do pilar mais carregado. Depois de Lançar, o botão "Pré-dimensionar" abre a gaveta. Lançar não muda seção.
- [x] **5. Conferência no app** com prédios do gerador de 4, 8 e 12 andares.

**O que fica para quem projeta, dito na linha da peça:** dois blocos que cresceriam um sobre o outro (os dois mantêm a quantidade de estacas, "una os dois à mão"); bloco com dois pilares que pede mais estacas; mais de 12 estacas; carga para cima; estacas de medidas diferentes no mesmo bloco. O concreto e o aço do bloco não são verificados.

### Conferência no app (18/12/2026)

| Prédio | Capacidade usada no teste | Estacas | Blocos reprovados | Carga na fundação |
|---|---|---|---|---|
| 8 andares e 1 subsolo (98 blocos) | 400 kN | 98 → 192 | 4 | 64.014 kN |
| 12 andares e 2 subsolos (117 blocos) | 600 kN | 117 → 285 | 4 | 155.795 kN |

As duas capacidades são só para o teste. Aplicar, desfazer com um Ctrl+Z e reabrir: conferidos. No prédio automático de 4 andares: "62 de 124 peças não passam na NBR 6118 com a seção lançada", 19.737 kN na fundação; na gaveta, com as peças já crescidas, 22.011 kN. A diferença é o peso das peças maiores.

A conferência do relatório custa 0,1 s no prédio de 4 andares, 0,3 s no de 8 e 0,9 s no de 12 (limite combinado: 2 s).

**Corrigido na conferência:** dois blocos que cresciam um sobre o outro ficavam com estacas trocadas, e a segunda conta saía diferente da primeira.

**Foco de revisão:** bloco girado; estaca movida à mão depois de aplicar; capacidade trocada depois de aplicar; fundação no próprio pavimento tipo; duas torres no mesmo desenho.

## Plano da F5

O aço de pilares, vigas e lajes passa a sair da carga, na tela Armadura, no orçamento, na planilha e no 3D. Nenhum orçamento muda sozinho: só passa a usar o cálculo o estudo em que alguém clicar em Aplicar (ou em "Usar o aço do cálculo", quando as seções já atendem).

- [x] **1. Área de aço** (`utils/acoDoCalculo.ts`). Viga: envoltória de momento e cortante ao longo da peça, com as correções a, b e c de 14.6.6.1. Pilar: pior combinação do trecho, com os mínimos de 17.3.5.3.1. Laje: painéis e faixas sobre os apoios.
- [x] **2. Barras** (`utils/blueprintArmadura.ts`). Viga com duas barras corridas e reforço só no trecho que precisa, mais a ancoragem; estribo apertado junto ao apoio; armadura de pele acima de 60 cm. Pilar com emenda, ganchos de 18.2.4 e, no pé do prédio, a barra que desce na fundação.
- [x] **3. Qual aço vale em cada peça.** Manual manda sempre. Depois vem o cálculo, se a seção ainda é a aplicada e a peça passa. Peça editada depois, reprovada, bloco e estaca seguem no esquema mínimo com o piso da taxa. A reprovada diz o motivo.
- [x] **4. Tela, orçamento, planilha e 3D.** Origem "cálculo" na linha, caixa para ligar e desligar em Hipóteses, conta fora da tela (0,06 s em 4 andares, 1,2 s em 12).
- [x] **5. Gabarito do Projeto B e conferência no app.**

**Decisões:**
- O aço do cálculo leva a perda do estudo e não leva o piso da taxa.
- A bitola da hipótese é a menor usada. No pilar ela sobe quando passaria de 8 barras: fica a de menos barras entre as que gastam até 5 % a mais que a mais econômica.
- Depois de um Ctrl+Z, a peça cuja seção voltou sai do cálculo. A que não tinha mudado de seção continua nele, porque o aço dela é o do desenho atual.

### Resultado no Projeto B (18/12/2026)

Pranchas com 10 % de perda, bitola de pilar 10 mm, C25.

| | Cálculo | Pranchas | Diferença | Antes da F5 |
|---|---|---|---|---|
| Pilares | 1.931 kg | 2.190 kg | −11,8 % | +1,9 % |
| Vigas | 1.656 kg | 1.770 kg | −6,5 % | +33,1 % |

Dentro da meta de ±20 %. Por pavimento a diferença é maior: pilares do térreo −26 %, do superior +9 %. No térreo, cerca de uma dúzia de pilares tem 8 Ø 12,5 na prancha e 6 Ø 10 no cálculo. A hipótese mais provável é o vento, que esta conta não tem; não foi confirmada. As lajes não foram comparadas, porque a prancha traz só parte delas.

### Efeito nos prédios do gerador

| Prédio | Pilares, kg/m³ (antes → cálculo) | Vigas | Lajes | Aço total |
|---|---|---|---|---|
| 4 andares | 128 → 197 | 106 → 97 | 70 → 68 | 15,7 → 15,9 t |
| 8 andares | 110 → 190 | 97 → 93 | 70 → 69 | 90,4 → 97,6 t |
| 12 andares | 105 → 197 | 94 → 95 | 70 → 69 | 208,8 → 234,5 t |

As duas colunas usam a mesma seção já aplicada. O pilar quase dobra porque a seção é escolhida com até 2 % de aço (hipótese editável): menos concreto, mais aço. Baixar esse limite dá pilares maiores e com menos aço. As lajes mudam pouco porque muitas do gerador estão reprovadas (vãos de 7 a 11 m sem viga) e seguem pela taxa.

### Conferência no app (18/12/2026)

Prédio de 4 andares: 12.803 kg antes; 15.874 kg depois de aplicar, com 143 das 201 peças pelo cálculo. Desligar e religar a caixa, Ctrl+Z e refazer, estudo aplicado antes da F5 e o botão "Usar o aço do cálculo": conferidos, sem erro no console. As barras em 3D foram vistas numa estrutura de dois andares.

**Corrigido no caminho (defeitos já publicados):**
- Bloco de fundação sem pilar em cima derrubava a conta do prédio inteiro (#1229, vinha da F4).
- Fundação desenhada no pavimento tipo: as cópias dos blocos seguravam os pilares de cima, e o do térreo recebia só a carga de um andar (105 kN em vez de 562, num exemplo de 6 andares). Agora a carga segue pelo pilar, e a linha do bloco avisa que o quantitativo conta as cópias (#1230, vinha da F1).

**Visto e não mexido:** no prédio automático, as paredes do térreo da torre não cedem lugar às vigas, e o concreto dessas vigas sai zerado no quantitativo. O aço delas está certo.

**Foco de revisão:** peça girada ou em grupo; laje em L; viga com mais de um vão e balanço; trecho de pilar com a hipótese de andares mudada depois de aplicar.

## Estado

- 18/12/2026: desenho aprovado pelo usuário. F0 em execução.
- 18/12/2026: F0 escrita. Contra a apostila da UNESP (valores de antes → depois): pilar 2 22,4 → 31,1 cm² (gabarito 31,0); pilar 3 17,6 → 28,3 (gabarito 29,6, lido em ábaco; um modelo de fibras independente dá 28,3); sapata 1 h 55 → 65 cm (mínimo 61,7); laje 4 × 5,6 m h 12 1,82 → 2,34 cm²/m e 32 → 82 kg; treliçada TR16745 em 4,5 m 1 → 2 barras de reforço; viga 19×50 em 6 m: flecha 7,6 → 3,9 cm.
- 18/12/2026: F0 no `main` (#1217). F1 em execução.
- Não coberto pela F0 (dito aqui para ninguém supor que está): abertura de fissuras, cortante em laje maciça, pilar com momento aplicado e flexão oblíqua (entra na F2), efeitos localizados em pilar-parede, ancoragens.
- 18/12/2026: F1 escrita e testada. Gabarito do Projeto B comparado (acima); levado ao usuário antes da F2. A comparação mostrou que o importador de IFC punha as peças fora do lugar: corrigido à parte (#1220).
- 18/12/2026: F1 no `main` (#1221). F2 escrita e conferida no app.
- 18/12/2026: F2 no `main` (#1224). F3 escrita, conferida no app e enviada para publicação. Próxima: F4.
- 18/12/2026: F3 no `main` (#1226). F4 escrita, conferida no app e enviada para publicação. Próxima: F5, aço na Armadura e no orçamento.
- 18/12/2026: F4 no `main` (#1228), com duas correções em seguida (#1229 e #1230). F5 escrita, conferida no app e enviada para publicação. A F6 só começa com pedido.

## Para quem constrói

- Teste no repositório só com modelo sintético. Os projetos reais ficam nesta máquina, com roteiro fora do repositório (é público).
- Projeto B precisa da arquitetura (paredes, vãos, ambientes) além da estrutura. Existe o IFC dos dois; se a importação da arquitetura não trouxer tudo, completar o modelo faz parte da F1. O que for completado à mão é listado no resultado.
- Campo novo em `Structural`: seguir quem trata `secaoT` (model, commands, canonical, quantities, IFC, 3D) e o roteiro de bump do kernel. O pacote da `planta-api` precisa ser regerado.
- Decisão livre: tamanho da malha da laje, método de solução do sistema, nomes de arquivo e divisão em PRs.
