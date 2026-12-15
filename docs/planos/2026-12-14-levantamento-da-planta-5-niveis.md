# Levantamento da Planta no Orçamento: 5 níveis (Global, Torre, Pavimento, Unidade, Ambiente)

## Pedido original

> pelo print observei que é enviado somatorio global. sem divisao por torre, pavimentos etc. verifique e apenas responda

Sessão 76fae81c, 14/12/2026. Mandado com um print do drawer "Planta → Orçamento",
destino "Garden — cópia F5 (descartável)", com todas as medidas "· total".

> Faça um plano para que o usuário possa escolher importar por 5 níveis. Global (incluso todas as torres) que é o global que esta funcionado atualmente; torres; pavimento; unidade; e por ultimo por ambiente.
> Talvez inves de drawer, uma tela com os itens importado e salvos para que o usuário possa consultar a qualquer momento e adicionar no orçamento o que ele desejar, essa tela teria uma tabela com tudo importado com até os 5 niveis citados acima e com as funcionalidade padrão do app (filtro agrupamento, classificador, ajuste automatico de largura de colunas, colunas visiveis. barra de pesquisa, verifique se esqueci de algo)
> Verique o que mais precisa ser incluido e faça sugestões para aprimoramentos

Sessão 76fae81c, 14/12/2026.

Pedidos posteriores que mudaram o rumo, ambos de 14/12, na mesma sessão:

> Para voce entender melhor, inves de usar o modelo analise a planta vinculada ao empreendimento garden cambuhy. Voce vai entender que existem torres, no caso duas, pavimentos, unidades e ambientes.
> Avalie e retorne o que voce viu das divisoes e se existem essas divisoes

> na planta no painel lateral na sessao pavimentos, as torres são importadas do empreendimento, verifique como a planta enxerga as torres e se ela faz a esses 5 nives de divisão.
> obs: Esse é um caso bem especifico, pois são torres com separação 0 m um da outra, por isso parece ser um pavimento único, mas mesmo junto deve ser tratados separadamente pela planta inteligente.
> As torres foram geradas pelo empreendimento, então vale analisá-lo também para certificar como essa importação acontece.
> analise e me traga o resulto do que voce encontrou.

O segundo pedido veio com um print do painel Pavimentos: "Torre A/B · Pavimento 1…3",
"Pavimento 1", "Térreo", e o botão "Importar do Empreendimento".

Depois do merge da F0 (#1092), o pedido que trocou a F0.4 (14/12, mesma sessão, com prints da tela de Ambientes e do
"Trazer unidades do Empreendimento"):

> Outra maneira de também criar as torres é na tela de ambientes, veja que ja temos uma linha pontilhada separando as unidades. Ao importar do empreendimento ja vem a informacao da torre.
> E podemos também ao informar a unidade de cada ambiente, também informar a torre de cada unidade
> Avalie

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 14/12 | Onde fica a tela com tudo o que veio da Planta? | **Dentro do orçamento.** Tela cheia "Levantamento da Planta", aberta pelo botão Planta do ribbon. Na Planta, "Enviar ao orçamento" vira atalho para ela. |
| 14/12 | Como as linhas por torre, pavimento, unidade ou ambiente aparecem na EAP? | **Na mesma etapa, com o local preenchido.** O orçamento ganha filtro e agrupamento por local. |
| 14/12 | Como a Planta sabe a torre de cada peça (torres coladas, 0 m)? | **"Os dois".** No pavimento de uma torre só, o pavimento grava a torre. No pavimento compartilhado, a torre sai da unidade e, para paredes e áreas comuns, da divisão entre as torres desenhada pelo usuário. |
| 14/12 | Plano aprovado? | Sim. |
| 14/12 | (Avaliação do pedido da tela de Ambientes) | **A F0.4 deixa de desenhar contorno.** A torre da unidade vem da ligação com o Comercial (o "Trazer unidades" já a faz — sem campo digitado, que seria uma 2ª fonte); a do ambiente comum, das vizinhas, ou escolhida em Ambientes › Editar em lote › Torre; a da parede, dos ambientes dos dois lados (divisa meio a meio). O contorno sai da conta: o do Garden não bate com o desenho. |

## O que a análise encontrou (14/12, origin/main + banco)

### Código

- **Envio de hoje.** O envio é sempre TOTAL: uma linha por medida, com a planta inteira.
  - O `POR_ELEMENTO` existe (`utils/blueprintBudget.ts:683`), mas a tela não oferece.
  - O `agrupamento` mora no de-para da ORG (`blueprint_budget_mappings`), não no orçamento.
- **Local da linha.**
  - `BudgetEntry.location = {block, tower, floor, room}`, e a Planta só preenche `room`.
  - O BudgetEditor não filtra nem agrupa por local.
- **Quem lê os ids `bp:`.**
  - 4D, por `refDoElemento`, que exige 4 partes.
  - `custoPorElemento`.
  - Cronograma: o id da tarefa é o id da linha.
  - `contract_items.budget_item_id`.
  - Compras: `bp:{e}:compras:`.
  - Trocar de nível troca os ids e deixa esses vínculos órfãos. `linhasQueSaemComVinculo` já existe para mostrar isso.
- **Importar do Empreendimento** (`utils/blueprintPavimentosDoEmpreendimento.ts:54,118`).
  - Cria um `AddLevel` por andar de cada torre, com nome "Torre X · andar" e a cota do cadastro.
  - **Não grava vínculo com a torre.** O `Level` não tem campo para isso, e o torreId fica só em memória.
  - Repetir e vincular a tipo ignoram a torre.
- **Como a torre é descoberta hoje:**
  - pelo prefixo do nome (`torreSugerida`, `utils/blueprintTrazerUnidades.ts:86`);
  - pelo `Bloco` de massa, casado pelo nome;
  - pelo Espelho, via unidade → `blueprint_unidade_chave` → `tower_id`, com recorte por torre (`utils/espelhoPlantaDaPlanta.ts:644,777`). É o único caminho que separa torres coladas.
- **Não existe quantidade por torre.** `blueprintEstudoDoEmpreendimento.ts:86` diz que "o rateio por torre ainda não é separado".
- **Rastreio das medidas.**
  - Rastreáveis até a peça: medidas por ambiente, parede, abertura, estrutura, guarda-corpo e escada.
  - Agregadas sem rastro: camadas, esquadria por tipo, tubos e pontos.
- **Contorno da torre.** `empreendimento_towers.contorno_na_planta` guarda o contorno de cada torre nas coordenadas do desenho. Hoje ele vem do Bloco de massa (`utils/espelhoContornoDaTorre.ts`).

### Garden (empreendimento 011, planta "Planta 06/12/2026", rascunho de 14/12 às 15:25)

- **Comercial.** São 2 torres:
  - Torre A: 18 unidades, de −6,30 a 8,70 m;
  - Torre B: 20 unidades, de −12,30 a 8,70 m.
  - Os contornos gravados estão colados (0 m), mas não coincidem com o desenho atual, que mede 63 × 17 m.
- **Planta.** São 16 pavimentos:
  - os 14 "Torre A/B · …" estão vazios, exceto "Torre B · Pavimento 1", com 177 paredes e 63 ambientes em 63 m de largura, sem etiquetas nem unidades;
  - "Térreo" (185 paredes, 91 ambientes, 8 guarda-corpos) e "Pavimento 1" (185 paredes, 85 ambientes, sem unidades) têm o desenho das duas torres juntas.
- **Unidades.** São 8, só no Térreo, ligadas ao Comercial:
  - 101–104 → Torre A, andar 1;
  - 305–308 → Torre B, andar 1.
- **Ambientes.** São 176 ambientes, todos com uso e nomes "Ambiente N".

## Plano

Restrições de convivência com a outra sessão que trabalha na Planta:

- **`BlueprintEditor.tsx`:** tocar o mínimo possível. Lógica nova vai em arquivos novos.
- **Kernel:** **não muda**. O vínculo pavimento↔torre fica do lado do Empreendimento, como já se faz com `blueprint_unidade_chave` e `blueprint_bloco_uid`.
- **Migrations:**
  - conferir o prefixo contra todos os nomes do `main`;
  - não usar o nome `blueprint_study_levantamento`, que já existe e é outra coisa;
  - aplicar com `db query -f`, só depois de avisar o usuário.
- **Fluxo de trabalho:**
  - sem `git stash`;
  - não editar `conferencias.json`;
  - vite numa porta própria.

### F0 — A Planta passa a saber a torre de cada peça

- **F0.1 — Migration `empreendimento_floors.blueprint_level_uid text`.**
  - **O que muda:**
    - O andar do Empreendimento aponta para o pavimento da Planta.
    - Se o pavimento é citado por andares de uma torre só, ele é dessa torre. Se é citado por andares de duas ou mais torres, é compartilhado.
  - **Como sei que terminou:**
    - a coluna existe no banco;
    - `segurancaMigrations.test` passa;
    - o serviço grava e confere a linha devolvida, porque o UPDATE barrado pela RLS é mudo.
- **F0.2 — Importar grava o vínculo** (`ImportarPavimentosDoEmpreendimento.tsx` e `blueprintPavimentosDoEmpreendimento.ts`).
  - **O que muda:** o pavimento criado, ou o existente casado por nome, fica ligado ao andar.
  - **Como sei que terminou:** um teste com uma importação sintética de 2 torres grava 2 vínculos por cota.
- **F0.3 — Painel Pavimentos mostra e edita o vínculo.**
  - **O que muda:**
    - cada pavimento mostra "Torre A · andar 1", "Compartilhado: Torre A e Torre B" ou "Sem torre";
    - ⋮ › "Ligar aos andares do Empreendimento…" abre um Sheet;
    - "Vincular a tipo" avisa quando o tipo é de outra torre.
  - **Como sei que terminou:** teste do componente e `check-ui-standard` = 0.
- **F0.4 — A torre pelos ambientes (revisada em 14/12, pedido da tela de Ambientes; substitui o desenho do contorno).**
  - **O que muda:**
    - `utils/blueprintTorresDosAmbientes.ts` (puro), sobre o grafo espacial do pavimento:
      - ambiente de unidade ligada ao Comercial → a torre da unidade;
      - ambiente comum escolhido pelo usuário → a escolha;
      - senão, pelas vizinhas (parede ou porta), em rodadas: todas de uma torre → essa; de torres diferentes → dividido em partes iguais;
      - a unidade não ligada é um nó só (os ambientes dela ficam na mesma torre);
      - parede → o comprimento de cada face vai para a torre do ambiente daquele lado: entre torres = DIVISA meio a meio, fachada pelas duas = na proporção.
    - a escolha mora em `andares_na_planta.ambientes` (etiquetas, por torre): sem migration nova, kernel intocado;
    - tela de Ambientes (só com 2+ torres): a linha da unidade diz a torre ("101 · Torre A"); agrupar por Torre; os detalhes dizem a torre do ambiente; Editar em lote ganha Torre (Não alterar / Automática / cada torre), desligada com motivo para ambiente de unidade, pavimento de uma torre só, sem etiqueta e leitor.
  - **Como sei que terminou:** testes da regra (vizinhas, dividido, escolha, unidade não ligada, divisa, fachada, sobre o grafo de verdade) e da tela; `check-ui-standard` = 0.
- **F0.5 — `utils/blueprintTorreDaPeca.ts` (puro).**
  - **O que muda:** a torre de cada peça é decidida nesta ordem:
    1. pavimento de uma torre só;
    2. unidade ligada ao Comercial;
    3. o ambiente da peça (F0.4: escolhido, pelas vizinhas ou dividido);
    4. a parede da peça (F0.4: a dos ambientes dos lados; entre torres, a divisa);
    5. "Sem torre".
  - **Como sei que terminou:** testes das 5 regras.

### F1 — Levantamento com as 4 chaves, congelado por versão

- **F1.1 — `utils/blueprintLevantamento.ts`, `levantamentoDaVersao(model, quant, vinculos)`.**
  - **O que muda:**
    - cada linha é uma medida × elemento, com torre, pavimento, andar do Comercial, unidade, ambiente e fórmula;
    - cada medida declara o nível mais fino a que chega;
    - os agregados são recalculados por pavimento.
  - **Como sei que terminou:**
    - testes: a soma de cada nível bate com o global, e os andares copiados entram;
    - os níveis indisponíveis vêm com o motivo.
- **F1.2 — Tabela `blueprint_snapshot_quantitativo`.**
  - **O que muda:**
    - é imutável, com RLS por `minhas_orgs_membro()` e anon revogado;
    - é gravada em `publicarComTopografia`;
    - se falhar, entra no aviso "faltou".
    - Versão antiga: o levantamento é calculado e gravado na 1ª abertura.
  - **Como sei que terminou:**
    - publicar a planta de teste grava a linha;
    - o aviso de publicação cita a falha.

### F2 — Tela "Levantamento da Planta" no orçamento (consulta)

- **O que muda:**
  - **Onde abre:** tela cheia no BudgetEditor, aberta pelo botão "Planta" do ribbon.
  - **Cabeçalho:** versão publicada, Exportar Excel e "De-para" num Sheet.
  - **Acima da tabela:**
    - "Detalhar por: Global · Torre · Pavimento · Unidade · Ambiente";
    - a faixa recolhida "Pendências do levantamento".
  - **Tabela:** `StandardTable` completo, com:
    - busca persistida, filtros, Agrupar asc/desc e ordenação;
    - autofit, colunas visíveis/arrastar e larguras persistidas;
    - totais, seleção, paginação, memória de cálculo expandida e vazio que orienta.
  - **Coluna Situação no orçamento:** No orçamento / Fora / Quantidade mudou / Sem item / Unidade incompatível / Nível indisponível.
- **Como sei que terminou:**
  - testes da tela;
  - `check-ui-standard` = 0;
  - checklist do guia listado no relatório.

### F3 — Adicionar, retirar e atualizar no orçamento

- **O que muda:**
  - **Barra de lote azul:** Adicionar, Retirar, Trocar item, Trocar etapa e Atualizar para esta versão.
  - **Ids novos:** `…:torre~{id|comum}`, `…:pav~{levelUid}` e `…:un~{chave}`. `total` e `{uid}` não mudam.
    - `refDoElemento` devolve null para os ids com `~`.
  - **Um nível por medida em cada orçamento**, com prévia dos vínculos que saem.
  - **`aplicarNoOrcamento`** passa a operar por id.
  - **Local da linha:** `location.{tower, floor, unit, room}`. `unit` é campo novo.
  - **Saem:** o drawer e o `PainelOrcamento`. O "Enviar ao orçamento" da Planta abre a tela.
- **Como sei que terminou:**
  - testes de que o envio parcial não apaga o resto e de que o MEDIDO fica intocado;
  - teste de troca de nível com vínculo;
  - orçamento Fechado desligado com o motivo.

### F4 — O orçamento entende o local

- **O que muda:**
  - **BudgetEditor:** filtro e coluna Local, e "agrupar por Torre/Pavimento dentro da etapa".
  - **Modal de detalhes:** campo Unidade.
  - **`preverCompras`:** parte das linhas do orçamento.
  - **Cronograma:** tarefas por pavimento.
- **Como sei que terminou:**
  - testes de BudgetEditor, compras e `scheduleIdDaLinha`;
  - `check-ui-standard` = 0.

### F5 — Caso real Garden (critério de pronto)

- **O que muda:**
  - arrumar a planta com o usuário: ligar os pavimentos, ligar as unidades ao Comercial, escolher a torre dos ambientes comuns ambíguos e publicar;
  - na cópia descartável, detalhar em cada nível.
- **Como sei que terminou:**
  - a soma de cada nível bate com o Global;
  - A + B + sem torre = total;
  - a parede da divisa sai meio a meio;
  - 101–104 caem na A e 305–308 na B;
  - reenviar não duplica;
  - as Medições sobrevivem.
  - O "Garden" real só depois do OK do usuário.

## Sugestões além do pedido

- **Encaixadas nas fases:**
  - "Quantidade mudou" desde o envio;
  - Exportar Excel;
  - memória de cálculo por linha;
  - pendências do levantamento;
  - compras e cronograma por pavimento.
- **Para depois:**
  - custo por unidade e por torre no Imovib/Viabilidade;
  - rateio da área comum pela fração ideal;
  - 4D pintando o pavimento inteiro;
  - nível padrão por medida como preferência da org.

## Estado

- [x] F0.1 — migration `aplicar_20271214200000_torre_andares_na_planta.sql` (coluna `andares_na_planta` por ANDAR, não por linha de `empreendimento_floors`: "repetir N vezes" vira N andares). Serviço tolerante à coluna ausente. Aplicada no banco em 14/12 com o OK do usuário.
- [x] F0.2 — o "Importar do Empreendimento" liga (o pavimento criado nasce com o uid do vínculo; planta já igual → botão "Ligar às torres"); "Criar estudo de áreas" também grava.
- [x] F0.3 — painel Pavimentos: linha "Torre A · Térreo" / "Compartilhado: Torre A e Torre B" / "Sem torre"; ⋮ › "Ligar aos andares do Empreendimento…" (Sheet `LigarPavimentoAosAndares`); "Vincular a um tipo" marca o tipo de outra torre.
- F0.1–F0.3 e F0.5 (1ª versão) no ar: #1092 (14/12). Verificação: 57/57 + 38/38 + 359/359 (reporter JSON), `tsc` 0, `check-ui-standard` 0 nos 4 `.tsx`.
- [x] F0.4 — a torre pelos ambientes (`utils/blueprintTorresDosAmbientes.ts`, `hooks/useTorresNaTelaAmbientes.ts`, Editar em lote › Torre); `andares_na_planta.ambientes`.
- [x] F0.5 — revisada: pavimento → unidade → ambiente → parede → sem torre (o contorno saiu).
- Verificação geral (14/12), pedida pelo usuário depois da 2ª surpresa — *"Ao tentar Trazer unidades do Empreendimento para trazer a torre o app diz que a unidade já existe e o botão de importar fica desabilitado. Por favor faça uma verificação geral, pois essa ja é a segunda surpresa desagradavel. Tente trazer o sistema funcionando de ponta a ponta"*. Rodei a regra sobre o desenho REAL do Garden (lido do banco) e achei:
  - Térreo: 89/91 ambientes com torre (81 pela unidade); 4 paredes de divisa. O "Térreo" da Planta é o **andar 1** do Comercial (101–104 da A, 305–308 da B).
  - "Pavimento 1": 0/85 — repete o Térreo e não tem unidade. **Regra nova PRUMADA** (a torre é vertical: o ambiente sobre/sob um ambiente de torre certa de outro pavimento é dessa torre) → 82/85 (74 prumada, 8 vizinhas, 1 dividido, 2 sem torre); 7 paredes de divisa.
  - "Torre A · Pavimento 1": 0/66 — desenho DESLOCADO (~32 m em y, ~4 m em x; cota 2,70 m): não está sobre nenhum andar. Arrumar com o usuário (F5).
  - Nenhum pavimento ligado aos andares (`andares_na_planta` vazio): o painel dizia "Sem torre" até no Térreo. Agora diz "Não ligado aos andares", e "Ligar aos andares" abre já marcando os andares das unidades ligadas do pavimento (Térreo → A andar 1 + B andar 1).
  - "Trazer unidades": a unidade já ligada dizia "já existe" e o motivo do botão desligado ficava só no título → agora "já no estudo e ligada (101)" e um aviso à vista: não há o que trazer, a torre já vem da ligação.
  - Tela de Ambientes: resumo "N sem torre · N divididos entre torres" acima da tabela; aviso do Sheet de compartilhado não fala mais em contorno.
  - Tela de verdade: a conta de conferência não tinha sessão válida em nenhuma porta (não digito senha) — conferência visual pendente de o usuário entrar uma vez na janela de conferência.
- F0.4 no ar: #1093 (14/12). Retorno do usuário, com print da tela de Ambientes do Garden: *"a tela ambientes ainda nao mostra torre"* — a torre estava só na linha do grupo, nos detalhes e no lote. Correção: coluna **Torre** na tabela (chave de preferência própria `blueprint:tela-ambientes:torres`, senão a coluna nova nascia escondida) e a torre nos botões/opções de Unidade ("Un. 101 · Tipo 3 · Torre A").
- Verificação F0.4: 535/535 (TelaAmbientes, TorresNaTelaAmbientes, Pavimentos, Importar, estudo, grafo espacial, regras, orgContextGuard, BlueprintEditor — reporter JSON), `tsc` 0, `check-ui-standard` 0 em TelaAmbientes e BlueprintEditor.
- [x] F1.1 — `utils/blueprintLevantamento.ts` (`levantamentoDaVersao`, `somarPorNivel`). Os valores saem de `medir` (exportada de `blueprintBudget.ts`: a MESMA conta do envio, nunca uma segunda). Medida POR ELEMENTO (todo valor tem o uid de uma peça do modelo): pavimento pela peça, torre por `torreDaPeca` — a peça sem ambiente nem parede (pilar, componente, ponto) acha o ambiente pelo ponto dela —, unidade e ambiente só no ambiente → nível AMBIENTE; as outras peças → PAVIMENTO. Medida AGREGADA (tubo por bitola, ponto por tipo, disjuntor, área construída): recalculada por pavimento em `modeloDoPavimento`; soma dos pavimentos = total → PAVIMENTO (torre só no pavimento de uma torre); senão (terraplenagem) → GLOBAL com o motivo. Andar copiado entra pelas peças da cópia viva.
- [x] F1.2 — migration `aplicar_20271214400000_blueprint_snapshot_quantitativo.sql`, aplicada no banco em 14/12 com o OK do usuário (RLS ligada, 2 policies pela forma de conjunto, sem `anon`, sem UPDATE, gatilho de imutabilidade). Chave (versão publicada, versão da REGRA `VERSAO_DO_LEVANTAMENTO`): regra nova grava linha nova ao lado. `services/blueprintSnapshotLevantamentoService.garantir` é o único caminho — a publicação chama (falha → aviso "faltou o levantamento por torre, pavimento, unidade e ambiente"), a tela da F2 chamará ao abrir (versão antiga é calculada e gravada na 1ª abertura). Os vínculos são lidos do banco como o editor lê (`vinculosDoEstudo`; `torresDosVinculos` passou a ser a montagem única, usada também por `useAndaresNaPlanta`); os extras do envio (`extrasDaVersao`) saíram de `preverLancamentos` para os dois usarem.
  - Gravado COMPACTO (`compactarLevantamento`/`expandirLevantamento`, linha = tupla com índices nos dicionários do cabeçalho): medido num prédio sintético de 16 pavimentos e 960 ambientes — 8.913 linhas, 163 ms, 3,6 MB → 1,47 MB.
  - Verificação: 10 + 1 testes do levantamento (cada nível soma o Global em todas as medidas com valor), 5 do serviço, 2 de aviso da publicação no editor; `tsc` 0; `check-ui-standard` 0 no BlueprintEditor; `segurancaMigrations` 12/12; `--changed origin/main` 2477/0 (reporter JSON).
- [x] F2 — tela cheia "Levantamento da Planta" (`components/TelaLevantamentoDaPlanta.tsx`), aberta pelo botão "Planta" do ribbon do orçamento; o de-para e envio (drawer de antes) abre por cima dela, pelo botão "De-para e envio" e pelo "Atualizar" do aviso de versão nova. A regra da tela é pura em `utils/blueprintLevantamentoNaTela.ts`:
  - Linhas = medida × local do nível escolhido em "Detalhar por" (Global · Torre · Pavimento · Unidade · Ambiente, lembrado por usuário). Medida que não chega ao nível fica no nível mais fino que alcança, com "Nível indisponível" e o motivo da F1; sem torres no estudo, Torre cai no Global com `motivoSemTorre`.
  - "Situação no orçamento" sai da COBERTURA da prévia (`preverLancamentos`, que agora devolve também os `mapeamentos`), nunca do texto das divergências: Sem item / Unidade incompatível pelo estado da medida; com preço, compara as entradas `bp:{estudo}:{mapeamento}:` da prévia com as do orçamento → No orçamento / Fora / Quantidade mudou.
  - `StandardTable` com busca, filtro Situação, agrupar (medida padrão, situação, torre, pavimento, unidade; total do grupo com a unidade da medida), colunas Torre/Pavimento/Unidade escondidas por padrão, paginação 100, memória de cálculo por linha (elemento · fórmula · parte da torre), total só quando a lista tem uma medida, vazio que orienta. Resumo à direita do seletor (partes por situação = total) e "Pendências do levantamento" recolhida acima da tabela.
  - Exportar Excel (o que está na tela, no nível escolhido); botão desligado sempre com o motivo. Data da versão = `published_at` (`PlantaDoOrcamento.ultimaPublicacaoEm`).
  - Seleção de linhas fica para a F3 (é lá que nasce a ação em lote "Adicionar ao orçamento").
  - Verificação: 21 testes da regra + 9 da tela + 11 do `PlantaNoOrcamento` (dublê da tela); `--changed origin/main` 524/0 (25 pulados), reporter JSON; `tsc` 0; `check-ui-standard` 0 em TelaLevantamentoDaPlanta, PlantaNoOrcamento e BudgetRibbon (BudgetEditor dá 1 por §3 nas linhas 241–250, igual no main — não é desta mudança); `check-project-classification`, `check-system-projects`, `check-org-selector-guard` 0.
  - F2 no ar: #1119 (15/12). Tela de verdade conferida em 15/12 com a conta do usuário (OK dele para a rodada), só leitura, no orçamento "Garden — cópia F5 (descartável)" (roteiro avulso `c:/tmp/pwtest/conferencia-levantamento-f2.cjs`): os 5 níveis, memória, pendências, de-para por cima da tela, Voltar e 1024 px; 0 erro de console. Global = Torre = Pavimento (35 linhas) porque a versão 2 do Garden tem as 179 paredes num pavimento só ("Torre A · Pavimento 1", conferido no payload); 0 etiquetas → "Ambiente sem nome" e Unidade = nível indisponível — fiel aos dados. Achado: a fórmula longa da memória era cortada sem o texto inteiro no título → corrigido (título = fórmula + variáveis).
- [x] F3a — envio por nível pela tela (15/12). A F3 foi dividida em duas entregas: a F3a põe o de-para no orçamento por nível; a F3b (Trocar item/etapa e a saída do drawer) depende de uma decisão do usuário (abaixo).
  - Ids por nível (`utils/blueprintEnvioPorNivel.ts`): `…:total` (global), `…:torre~{id|comum}`, `…:pav~{levelUid|sem}`, `…:un~{chave|comum}` e `…:{uid do ambiente}` / `amb~fora` (ambiente). `refDoElemento` devolve null para id com `~`. Linha avulsa por peça do envio antigo (`…:{uid}` numa medida que não é por ambiente) aparece como nível "Por peça (envio antigo)".
  - `planoDoEnvio(ação, linhas, orçamento)` → `{por, tirar, trocas}`; `aplicarPorId` grava por id: troca no lugar (mantém o que a pessoa pôs: BDI, centro de custo…), acrescenta as novas, tira as do plano — e recusa id que não seja do de-para. Envio parcial não apaga o resto; MEDIDO, DIRETO, manual e outra planta ficam intocados (testes).
  - **Um nível por medida em cada orçamento:** Adicionar num nível tira as linhas da mesma medida em outro nível (de todos os de-para dela), com confirmação que lista as trocas ("Piso: de global para torre (1 linha sai)") e os vínculos das linhas que saem (`vinculosDasLinhas`: contrato, compras, medição, cronograma).
  - Tela: caixa de seleção nas linhas com item; barra azul (§10) **Adicionar ao orçamento · Atualizar para esta versão · Retirar do orçamento · Desmarcar**, cada uma desligada com o motivo; orçamento Fechado desliga as três com "reabra-o (Em Andamento)". Situação nova **Versão anterior** (mesma quantidade, snapshot antigo). Pendência nova: linhas de um de-para apagado → botão "Retirar as linhas do de-para apagado". Envio auditado (`ORCAMENTO_ATUALIZADO`, ação/nível/contagens).
  - O envio vai ao estado do editor (`aplicarLinhas` no `PlantaNoOrcamento`; o auto-save leva ao banco), com o caminho na EAP. `location.unit` (campo novo, opcional) + torre/pavimento/ambiente da linha; o Excel do orçamento mostra "Un. 101".
  - O drawer/`PainelOrcamento` passa a mandar **só a família DIRETA** (camadas, acabamentos, esquadrias e partes, guarda-corpos e peças, estrutura, instalações, partes da escada, componentes) e avisa quantas linhas do de-para vão pela tela. O "Atualizar" do aviso de versão nova abre a tela (não mais o drawer). `plantaComVersaoNova` olha QUALQUER linha da planta com versão antiga (antes, a primeira).
  - Verificação: 16 testes do envio por nível (ids, plano, troca de nível, envio parcial que não apaga o resto, MEDIDO/DIRETO intocados, recusa de id fora do de-para) + 27 da regra da tela + 13 da tela (barra, motivos, troca com vínculo, Fechado) + 13 do `PlantaNoOrcamento` (envio da tela por id, Fechado) + 46 do `PainelOrcamento` (prévia mista: só as diretas); `--changed origin/main` 5263/1 (26 pulados), reporter JSON — a 1 é `sindicoPortalDocumentosEdital` (procura `\n` no `edital.ts`, que nesta máquina está em CRLF; fora desta mudança, passa no CI); `tsc` 0; `check-ui-standard` 0 em TelaLevantamentoDaPlanta, PlantaNoOrcamento, PainelOrcamento e BudgetRibbon.
- F3a no ar: #1122 (15/12), produção conferida (9c1a57f).
- [x] F3b — o envio sai do drawer (15/12). Decisão do usuário (15/12): os itens do desenho ganham uma **aba** na tela (não um nível no "Detalhar por"), sem nível neste passo — *"O que você sugere ?"* → aba separada → *"Sim"*.
  - Tela com duas abas (`TabsBar`, contador por aba): **Medidas (de-para)** (o levantamento por nível) e **Itens do desenho** (`utils/blueprintItensDoDesenho.ts`): uma linha por item da família direta, com a família, a quantidade (memória no título), a situação no orçamento aberto (Fora / Quantidade mudou — inclusive item trocado à mão / Versão anterior / No orçamento) e a etapa; agrupa por família (as partes da esquadria, as peças do guarda-corpo e as partes da escada ficam em grupo próprio, como no bloco do drawer), situação ou etapa; Exportar Excel da aba. A mesma barra azul e a mesma gravação por id (`aplicarPorId` aceita DE_PARA e DIRETO; recusa medida à mão, outra planta e linha à mão). Pendências da aba: as linhas diretas que a versão não gera mais (botão "Retirar as que a versão não gera", confirmado) e o material recusado na prévia (sem item no catálogo, unidade que não casa).
  - O drawer do orçamento virou **"De-para da planta"**: cadastro, sugestão, composições, recusas e cobertura — sem prévia de envio, sem Aplicar. O botão da tela passou a "De-para".
  - Na Planta, o painel Orçamento perdeu o Aplicar e ganhou **"Abrir no orçamento"** (desligado com o motivo sem destino ou sem versão publicada): salva o pendente, pede a abertura (`utils/aberturaDoLevantamento.ts`, `sessionStorage`, consumido uma vez e só pelo orçamento pedido) e o AppRouter carrega o orçamento (`handleLoadProject(id, 'analytic')`); achada a planta, a tela abre sozinha. A prévia continua na Planta (custo da peça selecionada).
  - Fica para a F3c: **Trocar item / Trocar etapa** na barra — decidir com o usuário o que a troca muda (só a linha deste orçamento × o de-para da organização) e se "Atualizar para esta versão" a desfaz.
  - Verificação: 6 testes da regra dos itens do desenho + 16 do envio por nível + 18 da tela (5 da aba nova: lista por família, Adicionar só a marcada, motivos e desmarcar ao trocar de aba, pendências com retirada confirmada, Excel) + 13 do `PlantaNoOrcamento` (drawer só do de-para, primeiro envio sem desmontar a tela, "Abrir no orçamento" abre a tela uma vez e só no orçamento pedido) + 32 do `PainelOrcamento` (sem Aplicar; "Abrir no orçamento" desligado com o motivo / leva ao destino / ausente dentro do orçamento); `--changed origin/main` 530/0 (reporter JSON); `tsc` 0; `check-ui-standard` 0 em TelaLevantamentoDaPlanta, PlantaNoOrcamento, PainelOrcamento, BlueprintModule, TelaQuantitativos, AppRouter e BlueprintEditor (BudgetEditor: o 1 do §3 nas linhas 241–250, igual no main — aqui só um comentário mudou); `check-system-projects`, `check-project-classification`, `check-org-selector-guard` 0.
- F3b no ar: #1123 (15/12), produção conferida (9948d72).
- [x] F3c — Trocar item / Trocar etapa (15/12). Decisão do usuário (15/12): a troca muda **só a linha deste orçamento** (o de-para da organização fica) e **"Atualizar para esta versão" mantém o trocado** — traz só a quantidade nova. *"Posso seguir a F3c assim…?"* → *"sim"*.
  - Regra pura em `utils/blueprintTrocaNoOrcamento.ts`: a linha ganha a marca `trocadoNoOrcamento` (`{ item?, etapa? }`, campo novo e opcional de `BudgetEntry`). O item novo tem de ser cotado na **mesma unidade** da linha (a quantidade é da planta; converter unidade é do de-para) — senão recusa dizendo por quê. Trocar para o mesmo item/etapa da planta tira a marca daquela parte. **Voltar ao da planta** devolve item e etapa desta versão e tira a marca.
  - `aplicarPorId` (Adicionar e Atualizar regravam pelo mesmo id) respeita a marca: mantém item e etapa trocados e regrava o resto. Única exceção: a versão passou a cotar a linha noutra unidade — o item trocado cai (a quantidade não serviria a ele), e o aviso da tela conta quantas.
  - Tela: na barra azul, depois de Adicionar/Atualizar/Retirar, **Trocar item · Trocar etapa · Voltar ao da planta**, desligados com o motivo (marcada fora do orçamento, EAP sem etapas, nada trocado, Fechado). Trocar item abre o catálogo (`DatabasePickerModal`) para o item da linha; marcada com mais de um item (medida com dois itens no de-para) pergunta antes qual sai (`useEscolha`); o escolhido entra com o preço da **referência do orçamento** (`resolverItens`, a mesma da prévia — sem achar, fica o do catálogo e o aviso diz). Trocar etapa: diálogo com as etapas da EAP do orçamento (vem marcada a atual). As linhas trocadas mostram "trocado" (na aba Itens do desenho, o item/etapa do orçamento com o da planta no título; o Excel ganha a coluna "Trocado no orçamento"); a situação não vira "Quantidade mudou" por causa da troca. Troca auditada (`TROCAR_ITEM`, `TROCAR_ETAPA`, `VOLTAR_AO_DA_PLANTA`).
  - O host (`PlantaNoOrcamento`) grava a troca pelo mesmo caminho do envio: estado do editor, recusa com orçamento Fechado, caminho novo na EAP.
- F3c no ar: #1124 (15/12), produção conferida (b4d69a7); ajustes da conferência de tela no #1128 (4c39a9c).
- [x] F4 — dividida em duas entregas, como a F3:
  - [x] **F4a — o local no orçamento** (15/12). `utils/localDaLinha.ts`: um texto do local para a tela e para o Excel (`textoDoLocal`, sem prefixo em dobro: "Torre A / Pavimento 1 / Un. 101"), opções e regra do filtro, blocos do agrupar. No BudgetEditor, quando alguma linha tem local: **coluna Local** (depois da Descrição, redimensionável, em todas as faixas), **filtro Local** (Torre · Pavimento da torre · Sem local; não persistido, como o de grupo; abre a árvore como a busca) e **Agrupar por torre / pavimento** dentro da subetapa (faixa com contagem e total; "Sem torre"/"Sem pavimento" no fim; persistido). Agrupado, o arraste e o Mover para cima/baixo saem — a alça diz por quê. O número do item passa a ser a posição na subetapa inteira (busca, filtro e agrupar não renumeram — o mesmo da exportação). Modal de detalhes: campo **Unidade**.
  - F4a no ar: #1129 (15/12, 6203624).
  - [x] **F4b — compras e cronograma por pavimento** (15/12).
    - **Compras:** `preverCompras` parte das **linhas desta planta no orçamento** (`projects.budget`, prefixo do estudo): o que foi orçado — nível, item trocado, quantidade aplicada. Planta ainda fora do orçamento: as linhas que a versão publicada geraria, e a tela diz (`origem: 'VERSAO'`).
    - **Insumo por local:** o mesmo insumo sai **separado por torre/pavimento** (`localDaCompra`; unidade e ambiente sobem para o pavimento), cada um datado pela tarefa da SUA linha. A chave no plano vira `<insumo>@<torre>|<pavimento>`, sem o caractere nulo que o Postgres recusa; linha sem local mantém a chave de sempre. O estoque de um código é um só: atende primeiro o local que precisa antes. A tela de compras ganha a coluna Local ("Obra toda" sem local).
    - **Cronograma:** cada linha já vira uma tarefa com o mesmo id (`ensureFullScheduleList`), então linha por pavimento = tarefa por pavimento. Agora a tarefa **herda o local da linha** na EAP física (Bloco/Torre › Pavimento › Ambiente), ao nascer e no backfill; local posto à mão na tarefa fica.
    - O 4D (`refDoElemento`) segue só para linhas por elemento: as de nível (`pav~`, `torre~`, `un~`) não apontam um elemento.
- [ ] F5

## Verificação

- **Vitest com dados sintéticos** (o repo é público). Contar só pelo reporter JSON.
- **`tsc`:** rodar com `node --max-old-space-size=12288 node_modules/typescript/bin/tsc --noEmit`.
- **Scripts:** `check-ui-standard.sh` nos `.tsx`, `check-project-classification.sh`, `check-system-projects.sh`, `check-org-selector-guard.sh` e `segurancaMigrations.test`.
- **Banco (leitura):** vínculos do Garden, linha congelada da versão e linhas `bp:` da cópia.
- **Tela:** roteiro Playwright avulso em `c:/tmp/pwtest/`, com `SO_SESSAO=1`, porta própria e fora de `conferencias.json`.
