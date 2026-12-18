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

## Defeitos já vistos no cálculo atual (`structuralMath.ts`)

1. Estribo da viga: usa `Vsw / (fyd·d)`. A NBR 6118 17.4.2.2 traz `Vsw = (Asw/s)·0,9·d·fywd`. Sai cerca de 10 % menos estribo, contra a segurança.
2. Sapata: a tensão mostrada em kgf/cm² é 10 vezes menor que a real.
3. Laje: os coeficientes de momento são uma reta, não a tabela. A espessura mínima L/30 é atribuída à norma, e a norma (13.2.4.1) traz 7/8/10/12 cm conforme o uso.
4. Curvatura de 2ª ordem do pilar: divide por `d`; a norma (15.8.3.3.2) divide por `h`.
5. Sapata rígida: usa (a − ap)/4; a 22.6.1 pede h ≥ (a − ap)/3. A altura sai menor que a exigida.
6. Pilar: soma o aço da compressão com o do momento sem diagrama de interação, e só verifica uma direção. Escolher seção por ele daria pilar maior que o necessário.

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

Campo novo e opcional no pilar do pavimento TIPO: uma lista de `{ pavimento (uid da cópia), largura, profundidade, posição do centro }`. A sincronização aplica a seção daquele andar à cópia. A lista fica só no tipo e não é copiada para a cópia; mudar a lista dispara a sincronização. Sem o campo, tudo fica como hoje e o hash dos estudos antigos não muda.

- Na tela lê-se como na prancha: "P1 · 19×60 do 1º ao 4º · 19×40 do 5º ao 8º".
- A seção só diminui subindo.
- Vigas e lajes do tipo são iguais em todas as cópias, pelo andar mais carregado.
- Excluir o pavimento apaga o trecho dele. Desvincular mantém a seção que a cópia mostrava.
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
| F0 | Auditoria de `structuralMath.ts` contra o texto da NBR 6118:2014, com os 6 defeitos corrigidos. Vale para o módulo Ferragem Armada também | Cada fórmula com o item da norma; exemplos resolvidos de livro a ±3 %; o usuário sabe quais números do módulo mudam |
| F1 | Descida das cargas, sem tela | Soma fecha em 0,1 %; casos de mão (biapoiada, contínua, viga em viga, transição, laje em L); Projeto B: total da fundação a ±10 % e 80 % dos pilares a ±25 %, com a ressalva da envoltória |
| F2 | Escolha das seções, botão, prévia e aplicar. Pilar do tipo com uma seção só, a do andar mais carregado | Projeto A: 80 % dos pilares a até um passo (20 cm de comprimento) do calculista. Conferido no app por mim |
| F3 | Seção por trecho de andares | Prédio de 12 andares: seção diminui subindo, o IFC e o quantitativo batem com a tabela, estudo antigo com o mesmo hash |
| F4 | Fundação pela carga e ligação com o Prédio automático | Relatório com a carga e o botão; lançar o prédio fica no máximo 2 s mais lento |
| F5 | Aço do cálculo na tela Armadura e no orçamento | Projeto B: kg de pilares e vigas a ±20 % das pranchas |
| F6 | Motores do DetailCraft: barra com dobra real no 3D e no IFC, emenda, tela soldada | Plano próprio, depois da F5 |

F3 vem depois da F2 porque, no prédio real medido, só 2 de 71 pilares mudam entre os andares-tipo: a F2 sozinha já resolve prédio baixo. O trecho faz diferença no prédio alto.

As tolerâncias são proposta minha. Se um gabarito não fechar, a diferença é explicada e levada ao usuário antes de seguir; não se afrouxa a tolerância.

## Estado

Desenho escrito e revisado em 18/12/2026. Aguarda aprovação do usuário. Nenhum código escrito.

## Para quem constrói

- Teste no repositório só com modelo sintético. Os projetos reais ficam nesta máquina, com roteiro fora do repositório (é público).
- Projeto B precisa da arquitetura (paredes, vãos, ambientes) além da estrutura. Existe o IFC dos dois; se a importação da arquitetura não trouxer tudo, completar o modelo faz parte da F1. O que for completado à mão é listado no resultado.
- Campo novo em `Structural`: seguir quem trata `secaoT` (model, commands, canonical, quantities, IFC, 3D) e o roteiro de bump do kernel. O pacote da `planta-api` precisa ser regerado.
- Decisão livre: tamanho da malha da laje, método de solução do sistema, nomes de arquivo e divisão em PRs.
