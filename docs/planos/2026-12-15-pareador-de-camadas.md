# Pareador de camadas e blocos na importação DXF — desenho

Status: desenho para aprovação (15/12/2026). Plano de implementação vem depois.

## Pedido original

> "Sobre o item 5, AVALIE MINHA SUGESTÃO DE MELHORARMOS O pareador de camadas na hora da importação? De um lado
> listar todas as camadas da planta importada, do outro lado, todos os componentes com campo de busca. Assim nada
> falha, e se usuário não fizer isso continuaria pela lógica atual" (15/12/2026, caso real Garden — as 8 portas de
> deslizar não reconhecidas).

Depois: viu o esboço (gaveta com duas colunas) e disse "sim"; escolheu **lembrar** os pareamentos por organização
("lembrar.") e guardar em **tabela própria no banco** ("opcao A").

## Por quê

Hoje o que cada camada vira sai, em grande parte, do NOME dela (`camadaTemNomeDeJanela`, `nomeDeCorrer`,
`camadasDeParedePeloNome`…). Quando o escritório usa outro nome, o reconhecimento erra calado — "Porta de Deslizar"
não é lida como porta de correr. O usuário quer dizer UMA vez o que cada camada e cada bloco é, e que a próxima
importação do mesmo escritório já venha certa. Quem não parear nada continua exatamente como hoje.

## Objetivos

1. Uma tela única para dizer o que cada **camada** e cada **bloco** do arquivo vira.
2. O que o usuário pareou **manda** sobre o palpite pelo nome.
3. Os pareamentos ficam **lembrados por organização** e voltam preenchidos na próxima importação.
4. O que não for pareado segue o reconhecimento automático atual, sem mudança.

## Não-objetivos

- Destacar no desenho os traços da camada ao passar o mouse na lista (fica para depois).
- Mudar o caminho do **Padrão ÒPURA** (`pelaOpura`): ele tem os seletores próprios por camada `OPURA-PAREDE-*` e
  continua como está.
- Reconhecer geometria nova. A folha estacionada (#1117) e as demais regras do `dxfParaKernel` continuam; o
  pareador só decide o PAPEL e o MODELO de cada camada/bloco.
- Editar o cadastro de modelos a partir daqui (criar/alterar modelo é na aba Gerenciar da Planta).

## Anti-objetivos (seria falha mesmo funcionando)

- Dois lugares para a mesma coisa: o seletor de papel/modelo por camada e a lista de blocos que estão hoje no painel
  de importação **saem**; o pareador os substitui (regra "uma operação, um lugar").
- O lembrar gravar na organização do SELETOR do topo em vez da organização **dona do estudo** (REGRA #5).
- Importação de quem não pareou nada mudar de resultado.
- Um pareamento lembrado apontando para um modelo apagado quebrar a importação.

## Restrições

- Repositório público: nada de nome de camada/arquivo real do Garden em teste ou fixture commitado.
- Migration aplicada por `npx supabase db query --linked -f`, **nunca** `db push`; prefixo conferido contra TODOS
  os nomes de `supabase/migrations`.
- Policies de uma perna pela forma de conjunto `minhas_orgs_membro()` (REGRA #7), como
  `aplicar_20271214400000_blueprint_snapshot_quantitativo.sql`.
- Padrão de UI do app: gaveta (Sheet) padrão, campos `h-9 bg-white border-gray-300`, rótulos sem caixa alta, botão
  desligado diz o motivo; `check-ui-standard.sh` no `.tsx` novo.

## Abordagens consideradas

| | Onde o "lembrar" mora | Prós | Contras |
|---|---|---|---|
| **A (escolhida)** | Tabela própria `blueprint_pareamentos_dxf`, por organização | Vale para todos da organização; RLS por membro; sem disputa | Migration nova |
| B | JSON de configurações da organização | Sem migration | Quem importa em geral não pode alterar a configuração da org; dois usuários se sobrescrevem |
| C | `localStorage` de quem importa | Mais simples | Não é da organização; outro computador começa do zero |

O usuário escolheu **A**. (Nota: a decisão de 09/12/2026 em `utils/dxfModeloDaCamada.ts` era "sem memória entre
importações"; o usuário a mudou agora.)

## Como fica — decidido com o usuário

### A gaveta (ver esboço enviado em 15/12)

- Abre pelo painel de importação, num botão que mostra a contagem: **"Parear camadas e blocos · 13 de 35 pareados"**.
  No painel, esse botão ocupa o lugar da lista de camadas e da lista de blocos de hoje.
- Gaveta larga (Sheet padrão), título **"Parear camadas e blocos"**, subtítulo com o arquivo e o pavimento.
- **Coluna da esquerda** — o que veio do arquivo:
  - busca ("Buscar camada ou bloco…") e filtro Situação (Todas / Pareadas / No automático);
  - seção **Camadas** (todas as do arquivo) e, abaixo, seção **Blocos** (os blocos do desenho, com quantas vezes
    aparecem);
  - cada linha: caixa de marcar, cor da camada, nome, quantos traços (e arcos), e o destino:
    - pareada → etiqueta azul com o nome do destino e ✕ para desfazer;
    - não pareada → etiqueta tracejada **"Automático: …"** com o que o reconhecimento faria hoje (o palpite pelo
      nome), para a pessoa ver o que vai acontecer.
- **Coluna da direita** — os componentes:
  - busca e filtro de categoria;
  - agrupados por categoria: Paredes, Portas de abrir, Portas de correr, Janelas, Guarda-corpos, Muros,
    Lote/terreno, Móveis e louças, e **Outros**;
  - no topo de cada categoria de camada, a opção **sem modelo** ("Qualquer porta de correr — a largura é a do vão"),
    para organização sem cadastro;
  - em Outros: **"Só fundo (não vira nada)"** e **"Automático"** (volta ao palpite).
- **Parear**: marcar uma ou várias linhas à esquerda e clicar no componente à direita ("Parear N"). Sem arrastar —
  funciona no tablet.
- **Rodapé**: "13 pareados · 22 no automático", a caixa **"Lembrar estes pareamentos nos próximos arquivos desta
  organização"** (ligada por padrão), Cancelar e **Aplicar e reconhecer**.

### O que cada destino faz na importação

| Destino | Camada | Bloco |
|---|---|---|
| Parede (com ou sem modelo) | entra nas camadas de parede; com modelo, a parede ganha as camadas do modelo (como hoje) | — |
| **Porta de abrir** (com ou sem modelo) | a porta sai **só pelo arco**; os traços sem arco da camada **não** viram porta de correr (hoje, papel PORTA lê traço como correr — `camadaDePorta → 'correr'`; pareada como abrir, isso desliga) | — |
| **Porta de correr** (sem modelo, ou modelo de porta com `kind = 'sliding'`) | os traços da camada são de CORRER, **acima do nome** (vale como o nome escrito na hierarquia de `esquadriaDoTraco`); arco nessa camada não vira porta de abrir | — |
| Janela, Guarda-corpo, Muro, Lote/terreno | o papel correspondente, como hoje | — |
| Móvel/louça (modelo) | — | cada inserção vira peça com o modelo (como hoje em `dxfMovelDoBloco`) |
| **Só fundo** | os traços da camada **não entram** no reconhecimento (nem pelo nome) e ficam só no desenho de fundo | idem: os traços do bloco saem do reconhecimento (nem o nome do bloco vale) e ficam só no fundo |
| Automático | o palpite de hoje | o palpite de hoje |

Prioridade ao abrir a gaveta para cada camada/bloco: **pareamento lembrado** → **palpite pelo nome** (o de hoje)
→ nada.

### O lembrar

- Tabela `blueprint_pareamentos_dxf`: uma linha por (organização, tipo `CAMADA`|`BLOCO`, nome comparável) com o
  destino (papel + id do modelo, quando houver), quem e quando gravou.
- Organização = a **dona do estudo** que está sendo importado.
- Nome comparável = `nomeParaComparar` (sem caixa, acento e pontuação): "PAREDE 15 CM" e "Parede 15cm" casam.
- "Aplicar e reconhecer" com a caixa ligada grava (insere ou atualiza) **só o que a pessoa mexeu nesta abertura da
  gaveta**; escolher **Automático** apaga a linha lembrada daquele nome. O que veio lembrado e não foi tocado não é
  regravado. Caixa desligada: não grava nem apaga nada.
- Modelo lembrado que não está na lista de modelos (apagado, desativado): a linha cai para o destino **sem modelo**
  da mesma categoria, e a gaveta avisa ("o modelo X lembrado para esta camada não está no cadastro"). Essa queda
  **não** é gravada por cima — se o modelo voltar, o lembrado volta a valer.
- Falha ao gravar o lembrar **não** impede a importação: importa e mostra o erro.

### Decisões tiradas na revisão (minhas, para o usuário conferir)

1. **Os modelos oferecidos são os da organização dona do estudo** (REGRA #5), não os do seletor do topo — senão um
   lembrado da org A apontaria para modelo da org B. Hoje `modelosDaImportacao` vem da org do topo; passa a vir da
   org do estudo.
2. **Porta de abrir pareada desliga a leitura de correr** na camada, e porta de correr pareada ignora os arcos dela
   (tabela acima): "o que pareou manda". Só muda para camada PAREADA; o automático segue igual, e as réguas das
   plantas de referência têm de seguir passando.
3. **Só fundo vale igual para camada e bloco**: tira os traços do reconhecimento.
4. **"Gerar de novo pela prancha guardada" usa os pareamentos** (lembrados + os da prancha), e o aviso de "camadas
   que faltam" passa a respeitar o pareamento (camada pareada a Só fundo não falta; camada pareada a parede com
   outro nome conta).
5. **Só se grava o que foi mexido** (acima).
6. **Prova no caso real**: as 8 portas do Garden já saem certas desde o #1117, então a conferência no Garden prova
   o FLUXO (parear, importar, reabrir a importação seguinte já pareada); a prova de "pareado vence o nome" é por
   teste com nomes neutros (camada "ESQ-PC" com folha sobre o vão: sem par não é correr; pareada, é).

## O que fica para quem implementar

- Nome exato das colunas, índice único e a forma de upsert/delete (RPC ou tabela direta com policies de
  INSERT/UPDATE/DELETE para membros) — desde que siga a REGRA #7 e a organização dona do estudo.
- Como o painel passa o pareamento ao `aberturasDoDxf` (sugestão: lista `correr` nos `papeis`, ao lado de `janela`
  e `porta`, e o conjunto de camadas "só fundo" fora de `tracos`).
- Onde mora o componente (arquivo novo, ex. `components/blueprint/PareadorDeCamadas.tsx`) e como reaproveita
  `palpiteDeModelo` / `palpiteDeModeloDoBloco`.
- Testes: os da gaveta (parear várias, desfazer, filtro, busca), o do reconhecimento (camada pareada a correr vence
  o nome; só fundo some do reconhecimento) e o do lembrar (lembrado vence o palpite; Automático apaga; modelo apagado
  cai para sem modelo).
- Conferência no caso real (Garden) antes de dar por pronto — ver a decisão 6 acima.
