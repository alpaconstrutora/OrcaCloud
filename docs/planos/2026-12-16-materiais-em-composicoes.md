# Materiais num lugar só: Engenharia › Composições (16/12/2026)

## Pedido (literal)

> Faça um plano para concentrarmos os materiais em apenas um lugar. Em engenharia > composições e o local adequado
> pois é de lá que todo material ( insumo ) é gerenciado. Temos lá a base sinapi e a base própria. Base própria e base
> que podemos usar. Neste sentido do material usado na incorporação > planta inteligente usuária os materiais da base
> própria, ou outra base caso avalie mais adequado. Assim não teríamos duplicações.

> Para engenharia > composições: existe uma clara separação do que é serviço / composição e insumos. […] bloco é um
> insumo de natureza material já reboco e uma composição […] para gerar 1 m2 de reboco preciso de unir insumo + mão de
> obra […] E onde a planta inteligente entra, ela informa quantos m2 de parede ou m3 de reboco (global, torre,
> pavimento, unidade, ambiente) […] no orçamento é feito a composição com os dados da planta inteligente e a mão de obra
> […] Na planta inteligente o usuário escolhe que unidade de medida ele quer usar. Avalie como é feito no revit.

## Decisões do usuário (16/12/2026)

1. **Composições é o único cadastro** de insumos e composições (SINAPI + base própria). A Planta não cadastra material.
2. **Base:** a base própria que a organização já tem; organização sem base própria ganha uma.
3. **A camada aponta para um INSUMO** (o que ela é: bloco, argamassa, gesso, tinta), que leva as propriedades de
   desenho e **não leva preço**. **A composição (serviço) de cada camada é escolhida no MODELO** (parede, piso, forro,
   revestimento, telhado, estrutura), como o código de classificação do tipo no Revit. O de-para por medida continua
   como padrão para o que não tem modelo.
4. **Unidade:** a Planta oferece m², m³, m ou un em cada medida e o usuário escolhe. Quando a unidade escolhida não bate
   com a da composição, a tela **pergunta ao usuário**: enviar ou usar a equivalência.

## Como o Revit faz (referência)

| Revit | OrçaCloud depois deste plano |
|---|---|
| Gerenciar › Materiais (identidade, cor/hachura, aparência, densidade, condutividade) | **Insumo** em Composições + "Propriedades de desenho" |
| Tipo da parede › camadas (função, material, espessura) + código de classificação | **Modelo** › camadas (insumo, espessura) + **composição por camada** |
| Tabelas de quantidade / de material, por nível, com a unidade escolhida por campo | **Levantamento por 5 níveis**, unidade escolhida |
| Orçamento fora do Revit, ligado pelo código | **Orçamento**: composição × quantidade da Planta |

## Como está hoje (levantado em 16/12/2026, só leitura)

- `blueprint_materials`: 66 materiais em 4 organizações, **todos "INT-…", nenhum com custo**, nenhum código existe na
  base própria ou no SINAPI. Guarda nome, unidade, custo, fabricante, cor, função, espessura, densidade, condutividade.
- Base própria: 1 base ("Base: ALPA", org Alpa Construtora e Incorporadora), 25 itens; **17 sem `database_id`**, todos
  dessa mesma organização.
- `custom_items` tem **`UNIQUE (code)` global** — duas organizações não podem ter o mesmo código.
- **A base própria é COMPARTILHADA, não copiada** (`custom_database_org_shares`; `DatabaseManagerModal`: "vive em
  shares, não em cópias"). "Base: ALPA" (dona: Alpa Construtora e Incorporadora) já está compartilhada com as **4
  organizações que têm materiais na Planta** (Alpa Construtora, ALPA Empreendimentos, Altair, Garden SPE).
- Os 66 materiais são **30 códigos distintos**, cada um com valores IGUAIS em todas as organizações que o têm.
- `resolverItens` (`services/blueprintBudgetService.ts`) busca o preço em três lugares: SINAPI → base própria (**sem
  filtro de organização**) → `blueprint_materials` com custo > 0 sobrepondo os dois.
- A camada leva o próprio `itemCode` ao orçamento como linha da família DIRETA (`bp:{estudo}:camada:{item}:{função}`),
  tratado como insumo cotado em m² (`itemDoMaterial`). É o caminho que este plano substitui.
- Nenhum orçamento cita código "INT-…" (30 orçamentos conferidos, busca em qualquer nível do `budget`).
- Códigos citados nos rascunhos: INT-BLOCO-CER-14, INT-CONCRETO, INT-GESSO, INT-REBOCO, ZZ-LOU. Modelos que citam
  "INT-": PAREDE 12, PISO 3, FORRO 3, REVESTIMENTO 3, TELHADO 3, ESTRUTURA 2.
- De-para (`blueprint_budget_mappings`): 7 regras, todas para COMPOSIÇÕES do SINAPI (massa única, chapisco, contrapiso…).
- `blueprint_composicoes_de_peca`: 0 linhas.

## Princípio que segura o plano

**O código não muda.** Os desenhos, as versões publicadas (hash) e os modelos citam o código ("INT-REBOCO"); o que muda
é ONDE esse código é cadastrado e o que ele significa (passa a ser insumo). Assim nenhuma planta precisa ser regravada e
o kernel não muda nesta parte.

## Fases (um PR por fase)

### C0 — Banco: propriedades de desenho no item (aplicar só com OK do usuário)
- **Revisto em 16/12** (achado da base compartilhada): NÃO mexer na unicidade do código. Com a base compartilhada,
  cada código existe uma vez e as 4 organizações o veem — trocar para `UNIQUE (organization_id, code)` obrigaria a
  reescrever a precedência de TODOS os leitores do orçamento (`sinapiService.search`, `resolverItens`…), que hoje
  casam por código sem organização. Fica fora deste plano (ver Riscos).
- `custom_items` ganha `propriedades_desenho JSONB` (nulo = sem): cor, hachura, função, espessura padrão, densidade,
  condutividade. Aditiva, idempotente; RLS da tabela vale como está (viaja com o compartilhamento da base).
- Migration `aplicar_…`, aplicada por `db query -f`, nunca `db push`.

### C1 — Composições: "Propriedades de desenho" do insumo
- Seção nova no item de Engenharia › Composições (só para insumo da base própria).
- Insumo do SINAPI ganha propriedades pelo caminho que já existe: "Copiar para a base própria" (a cópia sobrepõe o
  oficial pelo mesmo código) — um lugar só para personalizar, como já é para o preço.
- Os campos de desenho são UM componente (`CamposDeDesenhoDoMaterial`), usado aqui e em Planta › Materiais até a C5.
- A Planta continua lendo `blueprint_materials` até a C5 (que troca a leitura para o catálogo): depois da C2 os valores
  são os mesmos nos dois lugares, então não há janela com desenho diferente.

### C2 — Migração dos 30 códigos para "Base: ALPA"
- Cada código vira UM insumo de "Base: ALPA" (compartilhada com as 4 organizações), **com o mesmo código**, sem preço
  (lista mostra "sem preço", nunca R$ 0), com as propriedades de desenho copiadas. Nenhum dos 30 existe hoje em
  `custom_items` (conferido), então não há colisão com a unicidade global.
- Nome e unidade passam a ser de INSUMO (o que se compra). Proposta, a confirmar com o usuário antes de gravar:

| Código | Hoje | Como insumo |
|---|---|---|
| INT-BLOCO-CER-9/14/19, INT-BLOCO-CONC-14/19 | Bloco … (m²) | Bloco … (un) |
| INT-REBOCO | Reboco / emboço (m²) | Argamassa de reboco/emboço (m³) |
| INT-CHAPISCO | Chapisco (m²) | Argamassa de chapisco (m³) |
| INT-CONTRAPISO | Contrapiso (m²) | Argamassa de contrapiso (m³) |
| INT-ARGAMASSA-COLANTE | Argamassa colante (m²) | Argamassa colante (kg) |
| INT-PINTURA-ACRILICA | Pintura acrílica (m²) | Tinta acrílica (L) |
| INT-CONCRETO, -C25, -C30 | Concreto (m³) | Concreto usinado … (m³) |
| INT-MADEIRAMENTO | Madeiramento (m²) | Madeira para telhado (m³) |
| demais (gesso, placas, EPS, lã, mantas, porcelanato, cerâmica, laminado, telhas, montante, vidro, inox, rodapé) | m² / m | mesma unidade (m² / m / un) |

### C3 — Modelo: composição por camada
- No editor de modelo (`EditorDeModeloDeComposicao`), cada camada ganha **Composição** (busca em Composições, só
  composição/serviço) e **Medir em** (área da face em m², volume em m³ = área × espessura, comprimento em m).
- Guardado nas propriedades do modelo (`blueprint_element_types`, configuração da organização) — sem mudança de kernel.
- O de-para por medida continua para parede/piso sem modelo.

### C4 — Levantamento: camadas por nível
- Nova medida por (modelo, camada) nos 5 níveis (global, torre, pavimento, unidade, ambiente) → linha = composição do
  modelo × quantidade. Substitui a linha DIRETA da camada (que mandava o código do insumo).
- Mudança de regra = subir `VERSAO_DO_LEVANTAMENTO` (tabela imutável, nunca UPDATE).
- **Unidade diferente da composição:** a tela pergunta, linha a linha ou em lote:
  - **Usar a equivalência** (mostra o fator; só aparece se existir em `item_unit_equivalences`);
  - **Enviar na unidade da Planta** — a linha entra com a quantidade e a unidade da Planta, marcada em âmbar
    "unidade diferente da composição" e **sem preço**, até alguém conferir (evita total errado calado).
  - Cancelar não envia.

### C4b — Piso, forro e revestimento: composição do modelo no orçamento (sem kernel)
- Pedido em 16/12/2026 ("criar fase nova para cobertura?" → sim, separada). O modelo dessas famílias está no RÓTULO do
  ambiente (`acabamentos.piso/forro/parede.modelo`), não no quantitativo: a medida por modelo sai da área do ambiente
  (piso/forro) e dos trechos de revestimento, no mesmo envio por nível da C4 (`cmp~…`), com a mesma pergunta de unidade.

### C4c — Laje e cobertura: composição por camada (sem kernel, ao contrário do previsto)
- Previsto com bump de kernel (o kernel não mede camada de laje/telhado). Na implementação (16/12/2026) não precisou:
  a laje e a água GUARDAM `camadas` e `modelo` no desenho, e cada camada tem a área da peça — a do quantitativo (laje:
  em planta menos os furos de escada e shaft; água: a real, inclinada). Então a quantidade da camada sai do desenho +
  quantitativo, como no piso, e não houve conflito com a sessão das escadas no kernel.

### C5 — A Planta usa só o catálogo
- Todo seletor de material da Planta (camadas, acabamentos, guarda-corpo, partes de componente) busca INSUMOS em
  Composições (SINAPI + base própria); escolher mostra as propriedades de desenho e permite completá-las ali.
- Planta › Gerenciar › Materiais vira atalho para Engenharia › Composições (insumos com propriedades de desenho).
- "Criar padrões" cria os insumos na base própria.
- `resolverItens` deixa de ler preço de `blueprint_materials`: **um preço só, o de Composições**.

### C6 — Limpeza (só com C5 no ar)
- `blueprint_materials` deixa de ter leitor: a tabela sai (com OK do usuário, depois de conferir 0 leitores).

## Riscos fora do escopo (registrados)
- `custom_items.code` é único no sistema inteiro e `customDatabaseService.saveItem`, ao colidir, troca o código por
  `<código>-XXXX` em silêncio: uma organização que copie para a base própria um item do SINAPI já copiado por OUTRA
  organização (base não compartilhada) fica com o código trocado e a cópia deixa de sobrepor o oficial. Corrigir exige
  unicidade por organização + precedência em todos os leitores — plano próprio.
- 17 itens da Alpa estão sem base (`database_id` nulo, aparecem como avulsos); não afetam a Planta.

## Fora deste plano
- Peças (louças, esquadrias, pontos de instalação, componentes): já apontam para item do catálogo; composição por peça
  já existe (`blueprint_composicoes_de_peca`).
- Garden: só para teste; nenhuma gravação nele sem OK do usuário.

## Verificação
- Vitest com dados sintéticos em cada fase; `tsc`; travas `Guard guard`; `check-ui-standard.sh` em cada `.tsx` tocado.
- C0/C2: SELECT antes e depois (contagens por organização), ida e volta sem perda.
- C4: orçamento sintético — camada de reboco 30 mm, 100 m² → composição em m² (100) e em m³ (3,0) com a pergunta.

## Estado
- 16/12/2026: plano aprovado pelo usuário (tabela de C2 e "Enviar na unidade da Planta" incluídos). Revisto no mesmo
  dia: C0 deixa de mexer na unicidade do código (base compartilhada) e passa a só acrescentar `propriedades_desenho`.
- 16/12/2026: **C0 aplicada no banco** com OK do usuário (`aplicar_20271216100000_custom_items_propriedades_desenho.sql`):
  coluna JSONB + CHECK objeto; 0 de 25 itens preenchidos (PR #1137).
- 16/12/2026: C1 — seção "Propriedades de desenho" no insumo de Composições (grava sozinha; SINAPI sem cópia fica
  desligado com o motivo); JSON plano lido/validado em `utils/blueprintMateriais.ts` (dados de desenho) (PR #1138).
- 16/12/2026: **C2 aplicada no banco** com OK do usuário (`aplicar_20271216200000_materiais_da_planta_na_base_propria.sql`):
  30 insumos em "Base: ALPA", categoria "Planta Inteligente", preço 0, 29 com propriedades de desenho (INT-GC-INOX
  sem); unidades KG, L, M, M2, M3, UN. Na lista de Composições, preço 0 aparece como "sem preço" (PR #1140).
- 16/12/2026: C3 — no editor de modelo, cada camada escolhe a **Composição** (catálogo travado em "Serviços":
  composição ou serviço, buscando pela descrição da camada) e **Medir em** (m² área da face, m³ área × espessura,
  m comprimento; começa na grandeza da unidade da composição; unidade diferente fica com borda âmbar e o motivo).
  Gravado em `composicoesDasCamadas` nas propriedades do modelo, alinhado às camadas (anda junto ao subir/descer/
  excluir), só quando alguma camada tem composição e fora da assinatura do tipo. Sem kernel. Atenção para a C4: a
  parede pode ter as camadas INVERTIDAS em relação ao modelo (`camadasOrientadas`) — casar pelo modelo, não pelo
  índice cru (PR #1143).
- 16/12/2026: C4 — `levantamento-2`: medida por modelo de parede (`PAREDE~<nome>`), uma linha por parede NOVA com a
  área da face, o comprimento e as camadas da parede; cada camada com composição vira mapeamento `cmp~<tipo>~<camada>`
  do envio por nível (`utils/blueprintCamadasNoEnvio.ts`) — m² = área da face, m³ = área × espessura DA camada na
  parede (casada pela sequência da parede; simétrica/mexida = lado de fora), m = comprimento. A tela só mostra a
  medida do modelo com composição. Unidade diferente: pergunta antes de enviar ("Usar a equivalência" — desligada com
  o motivo quando não há; "Enviar na unidade da Planta" — sem preço, marca `unidadeDiferenteDaComposicao` em âmbar no
  orçamento; "Enviar as N…"; Cancelar não envia); a resposta fica no orçamento e "Atualizar" a segue, mantendo o
  preço conferido. Sem contagem dupla: a parede de modelo com composição sai do de-para de área/volume de parede, e a
  camada com composição sai das linhas de insumo por camada ("Itens do desenho"). **Fora da C4:** piso, forro e
  revestimento (o modelo está no ambiente, não no quantitativo) e laje/cobertura (sem quantidade por camada no kernel)
  — a composição escolhida no modelo dessas famílias ainda não vai ao orçamento (viraram as fases C4b e C4c, pedidas
  pelo usuário em 16/12). Próximo: C5.
- 16/12/2026: C5 — a biblioteca da Planta É o catálogo: `blueprintMaterialService` lê os INSUMOS de `custom_items`
  das bases que a org vê (dela, compartilhadas com ela, avulsos dela; "Todas" = RLS), com nome/unidade/preço do item e
  o desenho de `propriedades_desenho` (`materialDoItem`). Conferido antes: os 66 materiais da Planta estão todos no
  catálogo, nenhum com custo, nenhum novo desde 14/12. Gerenciar › Materiais ficou SÓ LEITURA (uso no desenho +
  "Abrir Composições" numa aba nova + "Recarregar" + "Criar padrões") — uma operação, um lugar: criar/editar/aparência
  é em Composições (C1); por isso o "completar as propriedades no seletor" do plano NÃO foi feito. "Criar padrões" (e
  semear modelos de parede) cria na base própria só os insumos que a org não vê, com nome/unidade de insumo (os da C2);
  sem base visível nasce "Base própria"; código de outra org (UNIQUE global) vira erro com o código, nunca
  `<código>-XXXX`. `resolverItens` perdeu a terceira fonte de preço (e o parâmetro de organização, que só ela usava).
  `blueprint_materials` ficou sem leitor nem escritor no app (só `materialDaLinha`/tipo, que saem na C6). Próximo: C6
  (com OK) ou C4b.
- 16/12/2026: C4b — `levantamento-3`: as medidas por modelo valem também para PISO (`PISO~<nome>`) e FORRO
  (`FORRO~<nome>`) — uma linha por ambiente cuja etiqueta declara o modelo, com a área de piso líquida e o perímetro —
  e REVESTIMENTO (`REVESTIMENTO~<nome>`) — a faixa declarada no ambiente (área e perímetro) e cada trecho desenhado
  (área e comprimento; o trecho de um ambiente chega ao AMBIENTE). `pecasComModelo` é a lista única de peças com
  modelo, usada pelo levantamento e pelo orçamento. A camada é a do modelo (só a parede inverte). Mesma pergunta de
  unidade e mesmos grupos por família ("Camadas de piso/forro/revestimento"). Sem contagem dupla: a camada com
  composição sai do acabamento por material ("Itens do desenho", `porAcabamentoSem`), e o ambiente com modelo de piso
  com composição sai do de-para de `AREA_PISO`/`AREA_PISO_COM_PERDA` (de-para = o que não tem modelo, decisão de 16/12).
  "Medir em" comprimento: piso e forro = perímetro do ambiente; revestimento do ambiente = perímetro; trecho = o
  comprimento dele. Próximo: C4c (kernel) ou C6 (com OK).
- 16/12/2026: C4c — `levantamento-4`: medidas `ESTRUTURA~<nome>` (a laje NOVA com modelo e camadas: área em planta −
  furos, perímetro do contorno) e `TELHADO~<nome>` (a água com modelo e camadas: área real inclinada, beiral), uma linha
  por peça, no nível PAVIMENTO (não é peça de um ambiente). Camada na ordem do modelo (de cima para baixo). Grupos
  "Camadas de laje" e "Camadas de cobertura"; fórmula "uma laje · camada 2 (área × espessura)", "uma água · camada 1
  (área inclinada)". Sem contagem dupla: a laje de modelo com composição sai de `VOLUME_CONCRETO_LAJE` (fôrma e aço
  seguem pelo de-para: não são camada); a água, de `AREA_TELHADO` e `AREA_TELHADO_PROJETADA`. Camada de laje e de
  cobertura nunca foi insumo nos "Itens do desenho" — nada a tirar ali. Sem kernel. Próximo: C6 (com OK).
