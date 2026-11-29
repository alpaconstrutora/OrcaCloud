# Hierarquia das barras — levar o padrão de Torres & Unidades ao resto do app

## Pedido original

Sessão de 29/11/2026, VSCode (ORÇACLOUD), à noite, logo depois do #857:

> Aplique o mesmo design da aba unidades na aba torres (com resumo a direita)
> continue
> levar tambem para o restante do app

Contexto: o padrão nasceu do pedido *"Abaixo do título temos uma barra de abas. logo abaixo uma barra de subabas e
depois um dashboard, compacto e por fim mais duas subabas. Me parece confuso sem divisão clara e hierarquia."*
(#853, #857). Ele está no guia, §19.1.1:
- sub-aba (aba dentro de aba) = `TabsBar nivel={2}`, sublinhada;
- seletor de escopo neutro, nunca azul sólido;
- resumo do escopo em texto, à direita, enxuto (`ResumoDoEscopo`).

## Levantamento (29/11/2026)

O levantamento seguiu cada barra de abas do pai até o filho. Achou:
- 18 casos de aba dentro de aba, mais 3 limítrofes;
- 4 seletores de escopo em azul sólido, mais 7 limítrofes (filtros de status ou categoria).

## Itens

### A. Torres com o desenho de Unidades
- **O que muda:** `TowerEditor.tsx`, aba Torres: seletor à esquerda, resumo à direita e "Nova torre" no fim da linha. Sai o título "Torres · 2 torres". O card da torre fica só com os atributos físicos.
- **Pronto quando:** o teste "Torres com o desenho de Unidades" passa e o print do Garden mostra a linha.
- **Estado:** ✅ feito (commit local 2131dbbd5).

### B. Sub-abas → `TabsBar nivel={2}` (um item por tela)
Pronto, em cada item, quando a barra interna é `TabsBar nivel={2}` e os testes da tela passam.

| # | Caminho | Arquivo da barra interna | Estado |
|---|---|---|---|
| B1 | Suprimentos › Pedido › Recebimento › Rastreamento \| Conferência \| 3-way \| Documentos | `SupplyChainOrderDetails.tsx` | ✅ |
| B2 | Portal do Fornecedor (no app) › Cotações › cotação aberta | `QuotationResponseForm.tsx` | ✅ |
| B3 | Contrato › Itens do contrato › Itens \| Matrizes | `ContractDetailView.tsx` | ✅ |
| B4 | Contrato › Financeiro › Dados gerais \| Parcelas | `ContractDetailView.tsx` | ✅ |
| B5 | Contrato › Emissão › Contrato nº \| Aditivo nº | `contracts/ContractDocumentsTab.tsx` | ✅ |
| B6 | Condomínio › Financeiro › Rateios \| Despesas | `condominio/FinanceiroTab.tsx` | ✅ |
| B7 | Condomínio › Manutenção › Plano \| OS \| Chamados | `condominio/ManutencaoTab.tsx` | ✅ |
| B8 | Vendas › edifício › Planos de vendas › Planos \| Rentabilidade | `SalesPlanManager.tsx` | ✅ |
| B9 | Imovib › estudo › Receitas › Espelho \| Curva | `ImovibReceitasForm.tsx` | ✅ |
| B10 | Qualidade › Lista controlada › tipos | `qualidade/QualidadeModule.tsx` | ✅ |
| B11 | Dados mestres › Geografia › Países \| Estados \| Cidades | `MasterDataBrowser.tsx` | ✅ |
| B12 | Treinamentos › Painéis › Equipe \| RH/SESMT | `academy/AcademyPanels.tsx` | ✅ |
| B13 | Empreendimento › Documentos › transcrição › Texto \| Partes \| Objetos | `empreendimento/TelaDeTranscricao.tsx` | ✅ |
| B14 | Operacional › OE aberta › Geral \| Apontamentos \| … | `OperacionalDetail.tsx` | ✅ |
| B15 | Negociação (modal) › Contrato › Como assinar | `DealSignaturePanel.tsx` | ✅ |

### C. Seletor de escopo neutro (`SeletorDeEscopo`, generalizado do `SeletorDeTorre`)
Pronto, em cada item, quando o estado ativo é neutro (`aria-pressed`) e os testes da tela passam.

| # | Tela | Arquivo | Estado |
|---|---|---|---|
| C1 | Central › cartão Caixa › 30 \| 60 \| 90 dias | `central/CartaoCaixa.tsx` | ✅ |
| C2 | Calendário financeiro › horizonte | `FinancialCalendar.tsx` | ✅ |
| C3 | Índices de contrato › índice exibido | `ContractIndexManager.tsx` | ✅ |
| C4 | Gestão Comercial › Geral \| Vendas \| Locações | `ProjectFinancialManager.tsx` | ✅ |

## Fora deste plano, com o motivo
- **Três níveis** (Portal do Fornecedor no app › pedido › Recebimento): o pedido aberto dentro do portal já é o nível 2. O padrão cobre dois níveis; o terceiro pede decisão de produto.
- **Parceiro › workspace › contrato** (hierarquia invertida, barra laranja sublinhada por fora): a casca laranja do Portal do Parceiro tem regra própria (§19.1, `accent="orange"`), e pede desenho à parte.
- **Prévia da Casa/Prédio automático** (disciplina da prévia): estilo próprio, dentro de painel do editor.
- **Limítrofes**: Cronograma Contratual \| Vigente (camada de dados), Mapa do lote Modo \| Fundo (mesma linha), filtro das tarefas no celular. Filtros de status ou categoria em azul (Minha fila, Contratos, Investidor, Ponto, OEs) também ficam: filtro não é escopo, e o guia §5 trata filtro à parte.
- **"Agrupar" ativo em azul** (`AgruparControles`, cerca de 40 telas): não foi pedido.

## Andamento (29/11/2026)
- A ✅, B 15 de 15 ✅, C 4 de 4 ✅ — no mesmo PR.
- Componentes: `TabsBar nivel={2}` ganhou `children` à direita, na mesma linha de base (o filtro de competência do
  Condomínio › Financeiro), e `rotulo` (`aria-label` do tablist — o "Como assinar" tinha). `SeletorDeTorre` virou
  `SeletorDeEscopo` (components/ui) com rótulo; o de torre é o genérico com "Torre".
- B1 (Recebimento do pedido) também aparece no 3º nível do Portal do Fornecedor no app (fora deste plano, ver abaixo).
- C1 (cartão Caixa) troca só a cor ativa: o seletor compacto (h-7) cabe no cartão; o `SeletorDeEscopo` é h-9.
- Prova: tsc 0 erros; 12 arquivos de teste das telas tocadas (115 testes); `check-ui-standard.sh` limpo nos tocados;
  prints de Torres, Condomínio › Financeiro, Contrato › Itens e Calendário financeiro (só leitura, 0 escritas).
