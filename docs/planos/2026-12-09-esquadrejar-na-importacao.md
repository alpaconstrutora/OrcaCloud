# Esquadrejar as paredes na importação (09/12/2026)

## Pedido original

> "Ao inserir > importar uma planta, o app importa as linhas exatamente como esta no arquivo importado, no sentido de
> algumas delas não estar totalmente em 90 graus?"

Resposta: sim, nenhum passo da importação põe a parede no esquadro. A proposta foi uma opção "Esquadrejar", e a
decisão do usuário foi:

> "Na tela de importação, incluir essa pergunta e o usuário decide"

## O que foi feito

- **A pergunta.** `PerguntaDoEsquadro` aparece nos painéis de DXF/DWG, PDF (gerar paredes do vetor) e SketchUp, com
  as opções "Ângulos das paredes: Manter como no arquivo / Esquadrejar".
  - Nenhuma das duas vem marcada. O Importar/Gerar fica desligado e diz o motivo: "Escolha como tratar os ângulos das
    paredes".
  - Com Esquadrejar, aparecem o limite (3° por padrão, editável de 0,5° a 15°), a contagem do que mudou e o aviso de que
    a planta de fundo continua no ângulo original.
  - A escolha volta a ficar em branco a cada arquivo novo.
  - Ficam de fora o IFC e o Padrão ÒPURA, porque já vêm com os eixos exatos.
- **A conta** fica em `utils/blueprintEsquadrejar.ts`, na função `esquadrejarParedes(paredes, limiteGraus)`:
  - A direção da planta é a MODA, ponderada pelo comprimento das paredes, módulo 90°. Se ela está a menos de 0,01° de
    0°/90°, vale exatamente 0°/90°.
  - Os pedaços na mesma linha (até 0,5° e 5 mm) giram juntos.
  - Uma parede que já está no esquadro nunca se move, e é a linha dela que vale para os pedaços do grupo.
  - Cada pedaço mantém o comprimento e o lugar ao longo da linha.
  - As pontas que se tocavam são religadas no novo cruzamento, andando até 300 mm.
  - Uma parede mais torta que o limite fica como está e entra na contagem.
- **Onde cada importador chama a conta.**
  - **DXF:** dentro de `aberturasDoDxf`, depois que as aberturas foram presas e a parede emendada, e antes de
    `acabarJuncoes`. As aberturas descontam o `deslocamentoDeA`.
  - **PDF:** em `gerarParedes`/`gerarParedesComEsquadro`, antes da mitragem.
  - **SketchUp:** antes de `encostarNasFaces`.
- **A prévia.** Cada painel entrega ao editor as paredes que o Importar traria (`usePreviaDasParedes`), e o canvas as
  desenha tracejadas (`paredesPropostas`). Trocar a opção atualiza o desenho na hora.

## Medido nas plantas reais (locais, fora do repositório)

Com 20 mm de folga para "mesma linha", a prancha da prefeitura perdia um vão livre de 75 cm: uma parede certa era
puxada 9 mm para a linha de outras tortas. Com a folga de 5 mm e a regra de que parede certa não se move, as aberturas
e as pontas soltas ficam iguais nos dois modos nas 4 plantas, e as paredes desalinhadas caem assim:

| Planta | Desalinhadas, manter → esquadrejar |
| --- | --- |
| prefeitura | 11 → 2 |
| tipo | 5 → 2 |
| tipo-v3 | 8 → 4 |
| empresa | 0 → 0 |

As que sobram são as paredes a 45°, de propósito.
