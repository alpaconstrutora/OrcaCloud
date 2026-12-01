# Negociação › aba Financeiro — sub-abas, blocos por assunto e total calculado

## Pedido original

> comercial > locacoes > Gerenciar Negociação > aba financeiro:
> Veja a  tela, tem dados e formalarios espalhados pela tela, parece ser ordem e confusa. Como organizar melhor?
> Retorne sua sugestão
>
> (print da aba Financeiro da locação "Salão · Rua Coronel Lambert, 316")

Sessão ab310f6f-b80b-42ae-8718-0bf38f93d12e · 30/11/2026, ~20:22

### Pedido posterior (mesma sessão)

> Antes avalie tambem a possibilidade de usarmos as subabas.
> 1. O "Valor Total do Contrato" deve ser calculado ou digitado? calculado, com opcao de digitar
> 2. Avalie entre as 3 opcoes (gaveta, bloco recolhivel ou subaba)
> 3. Deixo a Classificação financeira recolhida por padrão? Aonde esta a classificacao?

### Confirmação (mesma sessão)

> confirmado

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 30/11/2026 | Sub-abas na aba Financeiro? | **Sim** — `TabsBar nivel={2}`: Condições · Plano de pagamento · Análise de crédito |
| 30/11/2026 | Valor Total do Contrato calculado ou digitado? | **Calculado, com opção de digitar** |
| 30/11/2026 | Análise de crédito: gaveta, bloco recolhível ou sub-aba? | **Sub-aba** (é formulário com decisão e anexo, não consulta) |
| 30/11/2026 | Classificação financeira recolhida? | **Não** — com sub-abas há espaço; Centro de Custo e Plano de Contas ficam abertos, lado a lado |
| 30/11/2026 | Vale para venda também? | **Sim** — mesma estrutura para locação e venda |

## Diagnóstico (print de 30/11)

- A grade 2×3 da direita misturava valor, data, contabilidade e pessoa (Locador).
- Três números do mesmo assunto sem dizer qual manda (mensal 4.556, parcela 4.560, total 136.680) → "Excede o total em R$ 120,00".
- Tributos retidos e Análise de crédito ficavam **abaixo** da tabela do plano (§6.14); o Locador, que decide o IRRF, longe dos tributos.

## Plano

Arquivos: `components/DealModal.tsx`, `components/CreditAnalysisPanel.tsx`,
`utils/jurosParcelamento.ts` (função pura do total calculado), testes.

### 1. Sub-abas `nivel={2}` na aba Financeiro

- Condições · Plano de pagamento (só venda/locação) · Análise de crédito (só negociação salva).
- Os três painéis ficam montados (`hidden` nos inativos), como `role="tabpanel"`: o plano e a
  análise não perdem estado ao trocar, e o status da análise chega ao rótulo da sub-aba.
- À direita da faixa, o resumo em texto (`ResumoDoEscopo`): total do contrato · no plano · aviso
  âmbar "excede/faltam" — visível nas três sub-abas.
- Sub-aba volta para Condições ao abrir a negociação (como a sub-aba do Contrato).

**Pronto quando:** a aba mostra a faixa com as sub-abas; trocar de sub-aba não perde o plano;
o resumo aparece nas três.

### 2. Condições em três seções (`SecaoTitulo`, §30)

- **Valor:** composição das unidades | Valor Total do Contrato, Condição de pagamento, Data
  Efetiva (e Data do 1º Pagamento quando não há série).
- **Locador e tributos** (só locação): Locador ao lado dos tributos retidos; aviso âmbar de
  confirmação do IRRF mantido; com locador pessoa física, PIS/COFINS/INSS saem e uma linha diz
  por quê; os dois parágrafos viram uma explicação curta.
- **Classificação financeira:** Centro de Custo | Plano de Contas, abertos.

**Pronto quando:** nenhum campo de pessoa/contabilidade na seção Valor; Locador e tributos
juntos; nada abaixo da tabela do plano.

### 3. Valor Total do Contrato calculado, com opção de digitar

- Cálculo (`totalCalculadoDoContrato`, puro e testado):
  - **Locação** com série: valor mensal (soma das unidades) × nº de parcelas da série principal
    + demais linhas do plano. Sem série: não há cálculo (campo digitado como antes).
  - **Venda:** soma das unidades (+ juros do plano quando o total gravado é o preço sem juros +
    juros). Sem unidades: não há cálculo.
- Sem coluna nova: **automático** = gravado igual ao calculado; diferente = digitado.
- Automático: campo só leitura com a conta embaixo ("R$ 4.556,00 × 30 meses") e o botão
  "Digitar outro valor". Mudou a conta (unidade, nº de meses) → o total acompanha.
- Digitado: campo editável + "Calculado: R$ X · Usar o calculado". O digitado não é sobrescrito.
- Abrir uma negociação não muda o total (sem "Alterações não salvas" ao abrir).

**Pronto quando:** teste puro do cálculo; na tela, mudar o valor da unidade numa locação com
série atualiza o total; total digitado continua ao mudar a unidade; "Usar o calculado" volta.

### 4. Plano de pagamento sem nada abaixo da tabela (§6.14)

- Explicação da série, conferência com o Plano de vendas e "Contas a Receber tem N cobranças
  / Ver na aba Parcelas" sobem para antes da tabela. Rodapé da tabela (total/saldo) fica.

**Pronto quando:** o último elemento da sub-aba Plano é a tabela (ou o vazio).

### 5. Análise de crédito na sub-aba

- `CreditAnalysisPanel` sem o cabeçalho recolhível (sempre aberto na sub-aba) e com
  `onResultado` para o rótulo da sub-aba mostrar Pendente/Em análise/Aprovado/Reprovado.

**Pronto quando:** a sub-aba abre o formulário direto e o rótulo mostra o status.

### 6. Verificação

- `bash scripts/check-ui-standard.sh components/DealModal.tsx components/CreditAnalysisPanel.tsx`
- `tsc --noEmit`, testes do DealModal (`dealModalJuros`, `dealModalAvisoReceitaFinanceira`,
  `DealModalParcelasLote`, `abasPeloTeclado`) + teste novo do cálculo.
- Tela aberta no navegador (locação e venda).

## Andamento

- [x] 1 · [x] 2 · [x] 3 · [x] 4 · [x] 5 · [x] 6 (30/11/2026)

Verificação (30/11/2026, frente `negociacao-financeiro-subabas`):
- `tsc --noEmit` rc=0; `check-ui-standard.sh` nos dois componentes: sem violação.
- Vitest: 15 arquivos / 188 testes (DealModal, plano, juros, travas de UI e de organização),
  com `__tests__/totalCalculadoDoContrato.test.ts` (novo) e `dealModalJuros.test.tsx` adaptado
  às sub-abas — os dois testes do aviso âmbar/linha "Inclui juros" viraram os do total calculado
  (automático só leitura; digitado com "Usar o calculado"; locação acompanha o valor da unidade;
  digitado não acompanha).
- Navegador (harness `docs/spikes/negociacao-financeiro-subabas`, rede stubada, escrita bloqueada,
  1600 px): locação do print → total 136.680,00 só leitura com "R$ 4.556,00 × 30 parcelas";
  resumo "excede em R$ 120,00" nas três sub-abas; último elemento do Plano = a tabela; crédito
  "Pendente" no rótulo; abrir não acusa "Alterações não salvas". Venda → "Soma das unidades".
- Não conferido: a tela logada em produção (depende do deploy).
