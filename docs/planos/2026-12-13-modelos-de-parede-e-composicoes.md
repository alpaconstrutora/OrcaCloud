# Modelos de parede e de toda composição em camadas (13/12/2026)

## Pedido original

> "da meneira que esta hoje fica pouco usável. Se eu entendi direito eu tenho que criar um tipo de parede para cada
> ambiente. e a ideia não é essa. essa tela serve a outro proposito.
> me refiro a modelo de parede como a familia do revit da mesma forma que voce criou modelos de portas e janelas.
> Preciso criar modelos de paredes, por exemplo, primeira cada blocos ceramico de 14x29x39, segunda camada, chapisco
> espesssura x, terceira camada e assim por diante.
> Achei que estava claro que todo o material que se aplica na planta inteligente tem que ser totalmente editável,
> assim como revit. Pesquisa pelo revit se for necessario e faça um plano completo desta vez.
> não podemos perder tempo e tokens e ficar fazendo por partes. Faça completo de uma vez"

Pedidos anteriores que este plano completa: *"um editor de componentes do mesmo jeito que o revit tem editor de …
família e materiais"* (frente 3, 09/12) e *"estamos criando um editor de componentes … por que regra fixa?"*.

## Respostas do usuário (13/12/2026)

| Pergunta | Resposta |
|---|---|
| Onde fica o acabamento final da parede (pintura, cerâmica, azulejo só na parede da pia)? | **Por ambiente.** O modelo de parede vai do bloco ao reboco; o ambiente declara o revestimento, gerado em trechos editáveis (`TrechoDeRevestimento`). |
| Aprova o plano, a migration (famílias novas + remover `blueprint_wall_types` vazia) e a subida do kernel? | **Aprovar e executar**, tudo numa frente, sem parar entre tarefas. |

## Como é hoje (levantamento em `origin/main` 362727e e no banco, 13/12)

**Parede.**
- A parede já tem composição: `Wall.camadas` (`utils/blueprintKernel/model.ts:338`). Cada camada tem espessura,
  código do material, descrição, função (estrutural, vedação, revestimento, isolamento, acabamento, câmara de ar) e
  hachura. A soma das camadas é a espessura da parede (invariante do kernel).
- O "tipo de parede" (`blueprint_wall_types`, `services/blueprintWallTypeService.ts`) só aparece DENTRO do painel da
  parede selecionada (`PainelCamadasParede.tsx:111`). Ele copia as camadas e acaba aí:
  - a parede não guarda de que tipo veio;
  - editar o tipo não muda nenhuma parede;
  - não há tela que liste, edite ou exclua os tipos.
- No banco: **0 tipos de parede** em toda a base.
- **Correção do entendimento:** não é preciso um tipo por ambiente. O tipo salvo serve a qualquer parede. Mas, do jeito
  que está, ele não funciona como família do Revit, e o pedido procede.

**Outras composições em camadas** (todas com o mesmo `CamadaParede` e o mesmo `EditorDeCamadas.tsx`):

| Elemento | Onde a composição se edita hoje | Modelo salvo? |
|---|---|---|
| Piso do ambiente (+ rodapé) | Acabamentos › Piso e forro, por ambiente | Família `PISO` na tela Tipos (0 no banco) |
| Forro (+ rebaixo) | Acabamentos › Piso e forro | Família `FORRO` na tela Tipos (0 no banco) |
| Laje (`Structural` LAJE) | Painel da peça (`CamadasDaPeca`) | Não |
| Cobertura (`Agua`) | Painel da água | `TELHADO` na tela Tipos, sem camadas |
| Pilar, viga, fundação | — (sem material na peça) | `ESTRUTURA` na tela Tipos, sem material |

**Material e desenho.**
- A biblioteca de materiais (`blueprint_materials`, 48 materiais em 4 orgs) tem código, unidade, custo, fabricante,
  densidade, condutividade, cor, função, espessura padrão, hachura e opacidade.
- A camada de parede NÃO usa a cor nem a hachura do material: a planta pinta por função
  (`BlueprintCanvas.tsx:282`), o 3D também (`Blueprint3DViewer.tsx:813`), e a hachura é a da própria camada. Só a
  esquadria lê a aparência do material (frente 3a).

**Orçamento.**
- Cada camada com código vira linha, medida em m² (face) ou m³. Material em `un` (bloco) entra pela Equivalência de
  unidades do item (`resolverUnidadeDaMedida`, `utils/blueprintBudget.ts:753`). Sem equivalência, vira divergência.

## Como o Revit faz (referência)

- **Família de sistema → tipos.** "Parede básica" é a família. "Alvenaria 14 — externa" é um tipo, e cada parede
  desenhada é uma instância desse tipo.
  - **Editar o tipo muda todas as paredes** que o usam.
  - **A instância guarda só o que é dela:** linha de localização, base, topo e altura.
- **Estrutura do tipo ("Editar montagem").** É uma lista de camadas da face EXTERNA para a INTERNA. Cada camada tem:
  - função: Estrutura [1], Substrato [2], Térmica/Ar [3], Acabamento 1 [4], Acabamento 2 [5] ou Membrana;
  - material;
  - espessura.

  A largura do tipo é a soma das camadas, só leitura. O tipo também tem uma "Função" (externa, interna, fundação,
  arrimo, shaft) e uma prévia em corte.
- **O material carrega a aparência:** cor de sombreamento, transparência, padrão de corte e padrão de superfície,
  além de dados físicos e térmicos. Mudar o material muda todos os desenhos que o usam.
- **Piso, forro e telhado** são tipos compostos da mesma forma (camadas de cima para baixo).
- **Acabamento por ambiente** (cerâmica do banheiro, pintura da sala) vem da ferramenta Pintar ou de uma parede de
  acabamento, e aparece no quadro de acabamentos por ambiente.

O app já tem as peças disso. Falta: o vínculo instância → modelo, a tela única, o editor com prévia, a aparência
vinda do material e a atualização das peças.

## Decisões

**Já tomadas pelo usuário em frentes anteriores, valem aqui:**
- O editor é paramétrico, com variações (família → tipos), prévia e "Gravar" desligado dizendo o motivo (3b).
- **Editar um modelo usado no desenho pergunta ao gravar:** "N paredes deste desenho usam X — atualizar?".
  - A peça que foi ajustada à mão fica como está e é contada.
  - Outros desenhos não mudam.
  - Um Ctrl+Z desfaz.
- A aparência mora no MATERIAL DA BIBLIOTECA e é lida na hora de desenhar. O hash do desenho não muda (3a).
- Uma operação, um lugar: o modelo se cria e se edita na tela Modelos de componentes. A peça recebe o modelo ao
  aplicar ou ao atualizar.

**Minhas (custo se estiverem erradas):**
- **Modelos moram em `blueprint_element_types`** (família `PAREDE`), como guarda-corpo, muro e móveis. Isso reaproveita
  serviço, editor comum, variações, contagem de usos e "atualizar peças".
  - A tabela `blueprint_wall_types` (0 linhas) é removida.
  - Custo: nenhum dado se perde. Se alguém gravar um tipo nela antes da migration, ele é copiado antes de remover.
- **A parede guarda o NOME do modelo** (`modelo`), como guarda-corpo, muro, escada e componente.
  - Sem modelo, o desenho fica igual (hash igual).
  - Custo: renomear um modelo exige "atualizar peças" para o nome novo chegar às paredes, que é o mesmo caminho da
    esquadria.
- **Camadas do modelo vão da face EXTERNA para a INTERNA** (Revit). A parede continua guardando da esquerda para a
  direita.
  - Aplicar põe a face externa do lado SEM ambiente (fora do prédio), por uma função pura.
  - Parede interna ou caso ambíguo: a 1ª camada fica à esquerda.
  - "Virar faces" inverte as camadas sem mover a face traçada.
- **A aparência da camada vem do material.** A ordem é:
  1. a hachura própria gravada na camada, se houver (desenhos antigos e ajustes);
  2. a cor e a hachura do material;
  3. a cor por função de hoje.

  O material ganha **padrão de superfície** (fachada/elevação), separado do padrão de corte (planta e corte), como no
  Revit.
- **Consumo de bloco por m²** não ganha campo novo. Usa a Equivalência de unidades que o orçamento já tem. O editor
  avisa quando o material está em `un`/`kg` sem equivalência ("não entra no orçamento").
- **Fora deste plano** (cada um fica escrito, não esquecido):
  - núcleo da parede e prioridade de junção por função do Revit (as junções seguem como hoje);
  - perfis varridos e frisos;
  - parede empilhada;
  - TRRF e desempenho acústico como campos do modelo;
  - textura fotográfica no 3D.

## O que será construído

### 1. Dados e kernel

- **Migration** (prefixo conferido contra TODOS os nomes do `origin/main` na hora de criar; aplicada com
  `db query -f`, nunca `db push`):
  - amplia o CHECK de `blueprint_element_types.familia` com `PAREDE` e `REVESTIMENTO`;
  - copia linhas de `blueprint_wall_types`, se houver, e faz `DROP TABLE blueprint_wall_types`. A contagem é conferida
    de novo antes de aplicar.
- **`utils/blueprintTipos.ts`:**
  - `PropriedadesDeParede`: `{ familia: 'PAREDE'; funcaoDaParede: 'EXTERNA' | 'INTERNA' | 'FUNDACAO' | 'ARRIMO' | 'SHAFT'; camadas; marca?; grupo? }`;
  - `PropriedadesDeRevestimento`: `{ familia: 'REVESTIMENTO'; camadas; alturaMm: number | null; grupo? }`. `null` = até
    o forro/teto;
  - `PISO`, `FORRO`, `TELHADO` e `ESTRUTURA` ganham `grupo?` (variações);
  - `TELHADO` ganha `camadas?`;
  - `ESTRUTURA` ganha `camadas?` (só laje) e `itemCode?`/`descricao?` (o material da peça: "Concreto fck 30");
  - assinatura, usos e validação de cada família.
- **Kernel** (próxima versão livre na hora; hoje 0.124.0, e a outra sessão pode tomar a 0.125.0):
  - `modelo?: string` em `Wall`, `Structural` e `Agua`;
  - `modeloDoPiso?` e `modeloDoForro?` em `AcabamentosDoAmbiente`;
  - `itemCode?`/`descricao?` em `Structural` que não é laje;
  - todos omitidos no canônico quando ausentes, para os desenhos antigos manterem o hash;
  - comandos:
    - `SetWallLayers` aceita `modelo` (aplicar = um comando, um Ctrl+Z);
    - `FlipWallLayers` inverte a ordem sem mover a face traçada;
    - `SetStructuralModelo` e `SetAguaModelo`, ou o campo nos `Set…` existentes, o que já existir;
  - **cópia do pavimento-tipo, `DuplicateLevel`, Igualar, `MergeWalls`, diff e IFC levam `modelo` junto.** O
    guarda-corpo esquecido na cópia (#1061) é o lembrete.
  - **`TrechoDeRevestimento`** (decidido: por ambiente): elemento novo no molde do `TrechoDeRodape` (P2.21).
    - Tem polilinha ao longo da face, `baseMm`, `topoMm`, camadas, `modelo` e `spaceUid`.
    - Nasce pelo gerador a partir do modelo de revestimento do ambiente. Pode ser editado e excluído trecho a trecho
      (azulejo só na parede da pia).
    - Quantidade = comprimento × altura − vãos dentro da faixa.

### 2. Tela "Modelos" (o lugar único)

- **Duas faixas de abas:**
  - **Construção:** Paredes · Pisos · Forros · Revestimentos · Estrutura · Coberturas;
  - **Componentes:** as 7 abas de hoje.
- **Pisos, Forros, Estrutura e Coberturas saem da tela Tipos.** A tela Tipos fica só com os pontos de instalação, e um
  aviso aponta para Modelos.
- **Cada aba é uma tabela:** nome, variações, espessura total, U, custo/m² e usos no desenho. As ações são: Novo
  (padrão ou cópia de outro), Editar, Desativar, Excluir (com a contagem de usos) e Semear padrões.

### 3. Editor de modelo de composição (paredes e as demais famílias em camadas)

Este editor é `EditorDeModeloDeComposicao.tsx`, sobre `EditorDeModeloComVariacoes`, no mesmo drawer largo das outras
famílias.

- **Comum ao grupo:**
  - nome da família (ex.: "Alvenaria cerâmica");
  - função da parede;
  - marca;
  - a tabela de **camadas**, na ordem da família (parede: externa → interna; piso: baixo → cima; forro e cobertura:
    cima → baixo; revestimento: da parede para fora). Cada linha tem:
    - função;
    - **material** (busca na biblioteca, `SeletorDeMaterial`);
    - espessura, que já vem preenchida com a espessura padrão do material;
    - hachura: "do material" (padrão) ou própria.

    As linhas podem subir, descer e ser excluídas, e mostram a soma.
- **Por variação:** o nome. Para variar a espessura, cada variação pode trocar a espessura da camada marcada como
  "varia" (ex.: o bloco 9 / 14 / 19 na mesma família).
- **Campos próprios da família:**
  - piso: rodapé;
  - forro: rebaixo;
  - revestimento: altura (até o forro ou barrado de N cm);
  - estrutura: tipo de peça, seção e material;
  - cobertura: inclinação, base e espessura.
- **Prévia:**
  - corte da composição em SVG, com a hachura e a cor do MATERIAL e a cota de cada camada (a mesma função que desenha
    a planta e o PDF);
  - 3D pequeno e preguiçoso de um trecho de parede ou de laje.
- **Resumo:**
  - espessura total;
  - U (W/m²K), por `desempenhoTermico`;
  - massa (kg/m²);
  - custo (R$/m²), por `custoDe`;
  - avisos: camada sem material; material sem unidade de área/volume e sem equivalência ("não entra no orçamento").
- **Gravar** fica desligado com o motivo: nome vazio ou repetido, nenhuma camada, espessura fora da faixa do kernel.
  Ao gravar, a tela pergunta se deve **atualizar as peças** (decisão já tomada).

### 4. Aplicar no desenho

- **Painel da parede:**
  - **Modelo** é um seletor que aplica a TODAS as paredes selecionadas, num lote e com um Ctrl+Z, já com a orientação
    automática;
  - **Virar faces**;
  - quando a parede difere do modelo, a tela mostra "ajustada na peça" e "Voltar ao modelo";
  - **"Criar modelo a partir desta parede"** abre o editor preenchido;
  - o bloco "tipos de parede salvos" de hoje sai do painel.
- **Ferramenta Parede:** o modelo ativo é escolhido antes de desenhar (como o Revit), e a parede já nasce com camadas
  e modelo. Sem escolha, a parede é homogênea, como hoje.
- **Laje e cobertura:** o mesmo seletor no painel da peça.
- **Acabamentos (Piso e forro, que passa a se chamar "Piso, forro e paredes"):**
  - seletor de modelo para piso, forro e revestimento, com "aplicar a todos do mesmo tipo de ambiente" e "aplicar nos
    selecionados";
  - o revestimento gera os trechos.
- **Atualizar peças** usa a regra da 3b para todas as famílias (`utils/blueprintAtualizarPecasDoModelo.ts`
  generalizado):
  - igual ao modelo antigo, em qualquer orientação: segue o novo, mantendo a orientação;
  - diferente: fica e é contada;
  - a espessura nova recalcula a parede mantendo a face traçada e as junções (a regra de `SetWallLayers` de hoje).

### 5. Aparência pelo material (planta, corte, fachada, PDF e 3D)

- **Uma função pura**, `aparenciaDaCamada(camada, materiais)` em `utils/blueprintAparenciaDaParte.ts`, decide cor,
  padrão de corte e padrão de superfície na ordem das Decisões. Tela, PDF e 3D chamam a mesma.
- **Planta e corte:** cada faixa de camada com a cor e o padrão de corte do material.
- **Fachada/elevação:** a face da parede com o padrão de superfície do material da camada externa daquela face.
- **3D:** a cor e a opacidade do material em cada camada.
- **Tela Materiais:** ganha "Padrão de superfície" (padrão, escala e giro). A hachura de hoje passa a se chamar "Padrão
  de corte".
- **Sem material, sem biblioteca ou com código desconhecido:** o desenho fica exatamente como hoje.

### 6. Importar e exportar

- **DXF/DWG:** cada camada marcada como parede ganha o seletor **Modelo**, como já existe para esquadrias, muros e
  guarda-corpos.
  - O palpite vem do nome e da espessura (`OPURA-PAREDE-<mm>` = modelo com a mesma soma).
  - A parede importada recebe camadas e modelo. Se a largura medida diferir mais de 5 mm, o resumo aponta.
- **IFC:**
  - na importação, o nome do `IfcMaterialLayerSet` dá o palpite de modelo;
  - na exportação, `IfcWallType`/`IfcSlabType` levam o nome do modelo e o `LayerSetName`.

### 7. Quantitativos e orçamento

- **Quantitativos › Paredes:** ganha a coluna **Modelo** e o total por modelo (m² de parede, por face). As camadas
  seguem por material, como hoje.
- **Revestimentos:** viram um bloco próprio (m² por material e por ambiente).
- **Estrutura com material:** a peça gera a linha pelo código dela (m³). Sem código, segue o de-para de hoje.
- **Nenhuma regra de orçamento muda.** Aqui toca o mesmo arquivo da outra sessão (`TelaQuantitativos.tsx`,
  `utils/blueprintBudget.ts`), então a mudança fica mínima e o rebase é feito antes do PR.

### 8. Sementes ("Semear padrões")

As sementes criam os modelos e, se faltarem, os materiais da biblioteca com código interno e unidade de área ou
volume.

- **Paredes:**
  - alvenaria cerâmica 9, 14 e 19, interna e externa (bloco + chapisco 5 + emboço/reboco 20 + pintura);
  - bloco de concreto 14 e 19;
  - drywall 95 e 120 (placa ST e RU);
  - concreto 10 e 12.
- **Pisos:** cerâmico, porcelanato, laminado sobre contrapiso.
- **Forros:** gesso liso, drywall rebaixado, pintura na laje.
- **Revestimentos:** pintura acrílica, cerâmica até o teto, barrado cerâmico 1,50 m.
- **Estrutura:** concreto C25 e C30.
- **Coberturas:** telha cerâmica, fibrocimento, laje impermeabilizada.

## Anti-objetivos (falharia mesmo "funcionando")

- Desenho existente mudar de hash, de forma ou de quantidade sem o usuário aplicar ou atualizar um modelo.
- Editar um modelo mudar outro desenho, ou uma versão publicada.
- Parede ajustada à mão ser sobrescrita em silêncio pelo "atualizar peças".
- Tela, PDF e 3D pintarem a mesma camada de jeitos diferentes.
- Cópia do pavimento-tipo perder `modelo` ou revestimento.
- Camada sem material ou com unidade incompatível sumir do orçamento calada. Sempre vira divergência.
- Dois lugares para editar o mesmo modelo.

## Convivência com a outra sessão (planta → orçamento, PR #1076 aberto)

- **Frente própria:** `C:/D/frentes/modelos-de-parede`, com vite em porta própria. `conferencias.json` não é editado,
  e `git stash` não é usado.
- **Arquivos de choque:**
  - `BlueprintEditor.tsx`: só a ligação, a lógica fica em arquivos novos;
  - `TelaQuantitativos.tsx` e `utils/blueprintBudget.ts`: mudança mínima.
  - Antes do PR: `git fetch` + rebase em `origin/main`, testes de novo, CI inteiro verde.
- **Kernel:** a versão é escolhida na hora (a outra sessão pode tomar a 0.125.0). A receita é: suíte,
  `build-planta-api-kernel.mjs`, goldens e marcos, e `plantaApi.test.ts` por último.
- **Migration:** o prefixo é conferido contra todos os nomes do `origin/main`, e a sessão não redefine função do banco
  que a outra possa redefinir.

## Tarefas (cada uma com o teste que falha antes)

1. **Migration e serviço.** Teste: o serviço lê e grava as famílias `PAREDE` e `REVESTIMENTO`. A migration é aplicada
   depois da contagem conferida.
2. **Famílias** (`blueprintTipos.ts`, `blueprintCatalogoDeTipos.ts`). Testes:
   - assinatura e usos por família;
   - a validação recusa uma composição inválida com o motivo em português.
3. **Kernel.** Testes:
   - desenho sem modelo = hash igual (goldens intactos);
   - `SetWallLayers` com modelo grava os dois num comando, e um Ctrl+Z volta;
   - `FlipWallLayers` inverte e mantém a face;
   - cópia do tipo, Duplicar, Igualar e Unir levam `modelo`;
   - `TrechoDeRevestimento`: quantidade com vão descontado.
4. **Orientação e aplicação (puras).** Testes:
   - parede de fachada com a face externa para fora;
   - parede entre dois ambientes = ordem do modelo;
   - várias paredes num lote.
5. **Atualizar peças generalizado.** Testes:
   - a parede igual ao modelo segue o novo, também a invertida;
   - a ajustada fica e é contada;
   - a espessura nova mantém a face traçada;
   - piso, forro, laje, cobertura e revestimento pelo mesmo caminho.
6. **Aparência.** Testes:
   - `aparenciaDaCamada` na ordem própria → material → função;
   - sem material = o desenho de hoje;
   - superfície na fachada.
7. **Tela Modelos e editor.** Testes:
   - as abas Construção e Componentes;
   - a tela Tipos só com pontos;
   - o editor: material preenche a espessura, a soma, o resumo (U, kg/m², R$/m²), Gravar diz o motivo, as variações
     com espessura que varia, a pergunta de atualizar.
8. **Aplicar no desenho.** Testes:
   - seletor no painel da parede (multi-seleção);
   - "Voltar ao modelo";
   - ferramenta Parede com modelo ativo;
   - laje e cobertura;
   - Acabamentos com revestimento e trechos.
9. **Importar e exportar.** Testes:
   - palpite DXF pela espessura e pelo nome;
   - divergência de 5 mm;
   - IFC lê o `LayerSetName` e escreve `IfcWallType`.
10. **Quantitativos.** Testes:
    - coluna Modelo e total por modelo;
    - bloco Revestimentos;
    - estrutura com material gera linha, e sem material segue o de-para.
11. **Sementes.** Teste: semear cria os modelos e só os materiais que faltam (idempotente).
12. **Verificação:**
    - tsc;
    - suíte completa;
    - `check-ui-standard.sh` em toda tela tocada;
    - harness `passeio.mjs`;
    - PR, CI inteiro verde, merge com `--match-head-commit`, `conferir-producao.sh`.
    - **Caso real com o usuário:** criar "Alvenaria cerâmica 14 — externa" (bloco 14 × 19 × 39, chapisco, reboco,
      pintura) na org do Garden, aplicar em paredes do Térreo, editar o reboco e atualizar. Eu confiro por SELECT e
      na tela.

Execução: tudo numa frente só, sem parar entre tarefas. Um PR no fim; se o CI pedir, dois PRs na sequência (dados e
kernel, depois telas), sem pausa para perguntar.
