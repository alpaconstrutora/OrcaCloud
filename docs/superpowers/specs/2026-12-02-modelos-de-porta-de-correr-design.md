# Três modelos de porta de correr — desenho (02/12/2026)

## Pedido

Do usuário, com a imagem de um catálogo ("PORTA DE CORRER", "PORTA DE DESLIZAR", "PORTA DE CORRER INTERNA"):
"criar novos modelo de portas: 1. Porta de Correr de duas folhas 2. Porta de Deslizar 3. Porta de Correr
embutida". Sobre a importação: a camada/bloco "PORTA DE CORRER" vira **duas folhas se o vão é largo e
deslizar se é estreito** — "mas deve obedecer a hierarquia, ou seja, quando vier com esse nome da
importação deve fazer" (o nome escrito manda; a largura só decide quando o nome não diz o modelo).

Por quê: a planta e o quadro de esquadrias precisam distinguir as três, cada uma com o símbolo da
imagem — é o que vai para o desenho e para a compra.

## Os três modelos (vocabulário do usuário)

| Modelo | O que é | Símbolo em planta |
|---|---|---|
| **Porta de correr** (de duas folhas) | folhas em trilhos paralelos DENTRO do vão, sobrepostas no meio | dois traços em trilhos alternados, cada um passando um pouco da divisão |
| **Porta de deslizar** | uma folha correndo POR FORA, encostada numa face da parede | a folha recolhida, fora da face |
| **Porta de correr embutida** | a folha entra num bolso dentro da parede | a folha recolhida, tracejada, no eixo |

## O que já existe (e decide o desenho)

- `Opening.kind = 'sliding'` com `embutida: boolean` (kernel 0.7.0). `embutida=false` ("corre por fora")
  é EXATAMENTE a de deslizar da imagem; `embutida=true` é a embutida. Símbolo nas três saídas da planta
  (canvas `BlueprintCanvas`, PDF/DXF `blueprintExport`), IFC (`.SLIDING_TO_LEFT/RIGHT.`), quadro (sigla PC).
- ESQUADRIA CONFIGURÁVEL (kernel 0.98.0, `utils/blueprintFolhas.ts`): `Opening.configuracao` com folhas de
  mecanismo `CORRER` já desenha os dois trilhos sobrepostos — canvas, PDF/DXF, fachada (`blueprintElevation`),
  3D (`pecas3dDasFolhas`) e o quadro ("2 folhas: de correr · de correr"). Hoje só `door` e `window` aceitam
  configuração (`normalizarConfiguracao`, `semConfiguracaoSeNaoCabe`, catálogo `blueprintOpeningTypeService`).

## Abordagens consideradas

1. **Escolhida pelo usuário — três modelos fixos no menu, sobre o que existe.** Deslizar e embutida são as
   duas formas atuais da `sliding` (só muda o nome); a de duas folhas é `sliding` + `configuracao` com folhas
   de correr — liberar configuração na `sliding`. Reaproveita a geometria das folhas em todas as saídas; as
   três ficam juntas como PC no quadro.
2. Itens no catálogo "Tipos de esquadria" de cada empresa: a de duas folhas teria de ser `door` (sigla P,
   fora da contagem de correr) e a importação precisaria de código do mesmo jeito.
3. Trocar `embutida` por um campo `modelo` de três valores: o mais explícito, mas exige converter payloads
   salvos e reescrever todo ponto que desenha `sliding`, sem ganho para o usuário.

## Desenho

### Modelo (kernel)

- `sliding` passa a aceitar `configuracao`, com estas regras:
  - mecanismos permitidos na `sliding`: só `CORRER` e `FIXA` (folha fixa + folha de correr é comum); pelo
    menos uma `CORRER`; bandeira permitida como na porta (fica acima do plano de corte);
  - `configuracao` e `embutida=true` não convivem: com configuração, `embutida` é `false`. Pôr configuração
    numa embutida a torna "de correr" (o comando zera `embutida`); marcar embutida tira a configuração.
- O MODELO é derivado, não guardado: `modeloDeCorrer(o)` = `'embutida'` se `embutida`; `'correr'` se tem
  `configuracao`; senão `'deslizar'`. Função única em `model.ts`, ao lado de `nomeDoTipoDeAbertura`.
- Nomes (fonte única `nomeDoTipoDeAbertura`, que passa a receber a abertura ou o modelo):
  `'Porta de deslizar'`, `'Porta de correr embutida'`, `'Porta de correr'` (+ "de N folhas" quando N ≠ 2
  fica a cargo do builder; o quadro já mostra a descrição das folhas).
- `semConfiguracaoSeNaoCabe`: ao mudar o tipo, mantém a configuração se ela couber no tipo novo (porta →
  correr só se as folhas forem `CORRER`/`FIXA`; correr → porta/janela mantém; vão livre descarta).
- Bump `KERNEL_VERSION` 0.109.0 → 0.110.0 com a entrada no histórico de `units.ts` (vocabulário novo,
  forma igual; desenho antigo só muda pela string), provado com a string antiga antes do bump, como as
  entradas anteriores.

### Menu, barra e painel

- Menu Esquadrias: o item único "Porta de correr" vira três — **Porta de correr** (duas folhas), **Porta de
  deslizar**, **Porta de correr embutida** — cada um com ícone e ajuda próprios. A escolha carrega o modelo
  (`{ tool: 'abertura', abertura: 'sliding', modeloCorrer }`); a de duas folhas nasce com
  `folhasIguais(2, 'CORRER')`.
- Barra da ferramenta e painel da abertura (`PainelParedeSelecionada`, `BlueprintEditor`): o seletor
  "Corre por fora / Embutida na parede" vira "Modelo: De correr (folhas) / De deslizar / Embutida". "Lado"
  (sobre qual face) só aparece na de deslizar, como hoje só aparece na não embutida.
- "Configurar folhas" (`PainelFolhas`) aparece também na de correr; `configuracaoPadrao('sliding')` = 2 de
  correr.
- Catálogo de tipos (`blueprintOpeningTypeService`): deixa salvar `configuracao` em tipo `sliding`
  (a coluna já existe; sem migration).

### Saídas

- Canvas, PDF/DXF e fachada: o ramo "com configuração" passa a valer também para `sliding`; o ramo antigo
  da `sliding` fica para deslizar e embutida, sem mudança de desenho.
- 3D: `pecas3dDasFolhas` já não filtra por tipo; a `sliding` usa folha opaca (como a porta).
- IFC: de correr com 2+ folhas de correr → `.DOUBLE_DOOR_SLIDING.`; as outras como hoje.
- Quadro de esquadrias: sigla PC para as três; o nome do modelo na coluna de tipo; a configuração na
  descrição (já existe). ⚠️ Hoje embutida e por fora da mesma medida caem na MESMA linha (`assinaturaDaEsquadria`
  não leva `embutida`). *Decisão (minha):* a assinatura ganha o sufixo `|emb` na embutida. Ela é também o
  id da linha do orçamento (`bp:<estudo>:esquadria:<assinatura>`); conferido no plano: `aplicarNoOrcamento`
  substitui todas as linhas do estudo de uma vez, então a chave nova não desliga nada e não precisa de reserva. A deslizar mantém a assinatura de hoje;
  a de correr já se separa pelo `|cfg:`.

### Importação do DXF (a hierarquia)

O motor já marca a porta de correr (`correr: true`) pelo nome/camada (#926/#929). Passa a marcar também o
modelo, nesta ordem — **o nome escrito manda**:

1. o nome do BLOCO decide antes do nome da CAMADA (a mesma ordem da hierarquia de #926); em cada nome:
   - `embut|bolso|pocket|correr interna` → embutida (*decisão minha:* "interna" sozinho NÃO conta — em CAD
     "portas internas" é só porta de dentro de casa);
   - `desliz|aparente|celeiro|barn` → deslizar;
   - `2 folhas|duas folhas|dupla` → correr de duas folhas;
2. nenhum nome diz o modelo (só "correr", ou correr pelo papel da camada): vão **> 1,20 m → duas folhas**;
   até 1,20 m → deslizar.

`PainelImportarDxf` cria a `sliding` com `embutida` ou `configuracao` conforme o modelo. Padrão ÒPURA
(`dxfPadraoOpura`, bloco fixo `OPURA-CORRER`): *decisão minha* — segue só a regra da largura; blocos novos no
gabarito (`OPURA-DESLIZAR`, `OPURA-EMBUTIDA`) ficam fora deste trabalho, porque mudam o gabarito publicado. ⚠️ `NOME_DE_CORRER` hoje inclui `desliz` (é
"correr" para a hierarquia porta/correr/janela) — continua; o modelo é um passo depois.

## Fora do escopo

- Converter projetos já salvos: as portas de correr existentes (por fora) passam a se chamar "Porta de
  deslizar" e continuam iguais; quem quiser a de duas folhas troca o modelo no painel ou reimporta.
- Porta de duas folhas embutida (uma para cada bolso) e de deslizar com duas folhas: não pedidas.

## Pronto quando

- Os três itens no menu nascem com o símbolo da imagem; trocar o modelo no painel funciona e desfaz com Ctrl+Z.
- Quadro, PDF, DXF, fachada, 3D e IFC mostram cada modelo certo.
- Testes: kernel (configuração na `sliding`: aceita CORRER/FIXA, recusa ABRIR, exclusão com embutida, troca
  de tipo), nome do modelo, hierarquia da importação (nome × largura), símbolo das três; a régua das plantas
  reais (local) trava a contagem de cada modelo no tipo v2 que o código produzir — *quem confirma se está
  certa é o usuário, olhando a importação* (o desenho não diz o modelo de cada porta).
- Uma página de ajuda/guia do editor citando os três modelos, se o editor tiver uma.

## Deixado ao builder

- Ícones de cada item do menu; texto de ajuda.
- Onde exatamente a escolha do modelo carrega a configuração (estado da barra × escolha do menu).
- Nome com N folhas ≠ 2.
