# Pavimentos e elevações pelo Empreendimento (09/12/2026)

## Pedido original

> "No painel lateral > sessao pavimentos: ao importar de empreendimento gerar os pavimentos e elevações que de acordo
> com empreendimento"

Decisões do usuário:
- **Os dois caminhos.** A seção Pavimentos ganha o botão "Importar do Empreendimento", e o "Criar estudo de áreas" usa
  a mesma conta.
- **Pavimentos que a planta já tem:** "Perguntar ao usuário o que ele quer fazer e ofereca as 3 opcoes acima", com
  nenhuma das três marcada:
  - Acertar e completar;
  - Só criar os que faltam;
  - Substituir tudo.

## Antes

- O estudo criado pelo Empreendimento saía com pé-direito fixo de 3,00 m e cota = andar × 3 m.
- O cadastro (Torres e Unidades › Pavimentos) já tinha a elevação e o pé-direito de cada pavimento, e a planta não os
  lia.

## O que foi feito

### A conta

Fica em `utils/blueprintPavimentosDoEmpreendimento.ts`, na função `pavimentosDoEmpreendimento(estruturas)`. A fonte é a
`estruturaDaTorre`, a mesma da massa.
- **Cota:** a elevação do pavimento, digitada ou calculada pelos pés-direitos de baixo.
- **Altura:**
  - o pé-direito do pavimento ou da torre;
  - sem ele, a distância até o pavimento de cima, quando uma das duas elevações foi digitada;
  - o último andar repete a altura do de baixo;
  - se nada diz a altura, vale 3,00 m e aparece um aviso.
- **Nome:** com mais de uma torre, leva o nome da torre ("Torre A · Pavimento 1"). No caso real, as duas torres têm
  pavimentos com o mesmo nome.

### A pergunta

`planoDaImportacaoDePavimentos(model, propostos, modo)` devolve as linhas da tabela e os comandos.
- **Como os nomes casam:** sem caixa, sem acento e sem a palavra "Pavimento", então "Térreo" casa com "Pavimento
  Térreo".
- **Acertar e completar:** o pavimento de mesmo nome recebe a cota e o pé-direito do Empreendimento, e os que faltam são
  criados.
- **Só criar os que faltam:** o que já existe fica como está.
- **Substituir tudo:** faz o mesmo que Acertar e também remove os pavimentos que o Empreendimento não tem. A tela
  confirma antes e diz quais deles têm desenho.
- **Ordem dos comandos:** criar, depois acertar, depois remover, porque o kernel não remove o último pavimento. Tudo é
  um passo só de desfazer (`runBatch`).

### A tela

O drawer `ImportarPavimentosDoEmpreendimento` mostra:
- a pergunta;
- os avisos;
- a tabela (Pavimento · Cota · Pé-direito · O que acontece);
- o botão Aplicar com o número de mudanças.

Quando o Aplicar está desligado, ele diz o motivo:
- carregando;
- erro de leitura;
- Empreendimento sem pavimentos;
- nenhuma opção escolhida;
- nada muda.

O botão da seção Pavimentos fica desligado sem Empreendimento vinculado e para o leitor. Nos dois casos diz o motivo.

### O estudo de áreas

`montarEstudoDoEmpreendimento` passa a usar a mesma conta para a cota e a altura de cada pavimento.

## Conferido no caso real (Garden, só leitura)

Saem 14 pavimentos, com a torre no nome:
- **Torre A:** Estacionamento 2 a −6,30 m até Pavimento 3 a 8,70 m.
- **Torre B:** Estacionamento 2 a −12,30 m até Pavimento 3 a 8,70 m, com o térreo a −0,30 m.

Todos têm 3,00 m de altura, tirados das elevações digitadas, então nenhuma altura foi presumida.
