# Modelos de componentes (09/12/2026)

## Pedido original

> "Criar Modelos de componentes … termos cadastrados os modelos de todos os componentes e também estar disponíveis na
> importação e podermos parear camadas e modelos"

Decisões do usuário:

- No DXF/DWG, cada camada ganha um seletor **"Modelo"**. Ele vem com um palpite pelo nome e não guarda memória entre
  importações.
- O cadastro começa pelo botão **"Semear padrões"**.

O editor paramétrico de família e material fica para a frente 3, com plano próprio.

## O que foi feito

### Dados

- **Portas e janelas** continuam em `blueprint_opening_types`. O serviço ganhou `updateOpeningType` e
  `setOpeningTypeActive`.
- **Guarda-corpo, muro e vaga** são famílias novas (`GUARDA_CORPO`, `MURO`, `VAGA`) de `blueprint_element_types`. A
  migration `aplicar_20271209100000_blueprint_element_types_modelos.sql` amplia o CHECK de `familia`. Foi aplicada
  com `db query -f`, nunca com `db push`.
- **Kernel 0.117.0:**
  - Guarda-corpo, muro e vaga ganham `modelo?: string`, com o nome copiado para a peça e o máximo de 80 caracteres.
    `Add…` e `Set…Props` aceitam o campo; `null` ou `''` limpa.
  - `AddOpening` aceita `vidro`.
  - Sem esses campos, o hash não muda.
- **Quantitativos › Componentes:** o Tipo da linha é o modelo, quando há modelo.

### Tela "Modelos de componentes"

Fica no ribbon Arquitetura, ao lado de "Tipos".

- **Abas:** Portas · Janelas · Guarda-corpos · Muros e portões · Vagas · Móveis e louças · Escadas.
  - As esquadrias têm tabela e drawer próprios (`TabelaDeModelosDeEsquadria`).
  - As demais abas reusam `TelaCatalogoDeTipos` filtrada pela família, com "Novo modelo" a partir de um padrão ou de
    outro modelo.
- **Ações:** semear padrões, editar, desativar e excluir. Excluir confirma e avisa quantas peças do desenho usam o
  modelo.
- **Tela "Tipos":** deixou de listar essas famílias (uma operação, um lugar) e aponta para a tela nova.

### Aplicar na peça

O painel do guarda-corpo, do muro e da vaga ganhou o seletor de modelo (`SeletorDeTipo` com `nomeDoItem="modelo"`).
Aplicar copia as propriedades e grava `modelo` num comando só, que se desfaz com um Ctrl+Z (`comandoDoModelo`).

### Parear camada × modelo na importação DXF/DWG

- **Abertura.** `aberturasDoDxf` passa a dizer de que camadas veio cada abertura (`camadas`): a do arco da porta e a
  dos traços da janela.
- **Palpite** (`palpiteDeModelo`), na ordem:
  1. nome igual (sem caixa nem acento);
  2. um nome contido no outro, palavra a palavra;
  3. a largura escrita na camada igual à de um modelo do mesmo tipo.
  - Sem nada disso, fica "—".
- **O que entra na importação:**
  - **Esquadria:** o modelo entra inteiro (`camposDaAberturaPeloModelo`): tipo, embutida, nome e item, altura,
    peitoril, folhas e vidro. A **largura é a do vão medido**.
  - **Divergência:** se o modelo difere do vão em mais de 5 cm, o resumo aponta (`resumo-modelo-divergente`).
  - **Guarda-corpo e muro:** recebem as propriedades e o nome do modelo, mas a espessura medida no desenho continua
    valendo.
- **De onde vêm os modelos.** O editor passa os modelos ativos ao painel (`modelos`) e carrega o catálogo quando o
  painel de importar abre. O desenho guardado da prancha (P2.38) passa pelo mesmo painel.

## Fora desta frente

- SketchUp e IFC. O pareamento pedido é por camada, e camada é do DXF.
- O editor paramétrico (frente 3).
