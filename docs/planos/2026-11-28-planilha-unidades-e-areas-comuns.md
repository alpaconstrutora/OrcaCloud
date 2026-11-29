# Importar e exportar planilha Excel — Unidades e Áreas comuns

## Pedido original

> implemente importar e exportar atraves de planilha excel para as tabelas de área comum e unidades

> Sessão: VS Code · 28/11/2026 ~21h (logo depois do #820/#822 — sub-aba Áreas comuns)

## Decisões

Sem pergunta ao usuário (padrões do app, corrigir se discordar):

| Decisão | Por quê |
|---|---|
| Molde de Marcas e Modelos (`catalogoPlanilha` + `BrandModelImportSheet`): regras puras num arquivo, `.xlsx` noutro, painel com arquivo → prévia por linha → resultado | já é o padrão validado do app; prévia antes de gravar |
| Um painel de importação GENÉRICO para as duas tabelas | evitar a 2ª cópia do mesmo painel |
| Colunas achadas pelo CABEÇALHO (sem caixa/acento/asterisco), não pela posição | reordenar/apagar coluna não quebra |
| Célula em branco NÃO apaga | regra do catálogo; planilha parcial não destrói dado |
| Importar cria e atualiza; **nunca exclui** | excluir unidade por ausência na planilha é destrutivo demais |
| Unidade reconhecida por (Torre, Unidade) sem caixa/acento; torre precisa existir | não criar torre por planilha (torre tem pavimentos, pé-direito…) |
| Andar → pavimento do cadastro (`andaresDoCadastro`), como o campo Pavimento do formulário | `floor_id`/`floor_tipo` coerentes com a tela |
| Status de venda/locação exportados, mas **só informativos** (não importam) | estado comercial é das telas comerciais |
| Área comum reconhecida por (Torre, Pavimento, Nome); Torre vazia = empreendimento | mesma chave que a tabela mostra |
| Exportação de Unidades = todas as torres numa planilha (coluna Torre) | a aba mostra uma torre por vez, mas a planilha serve o empreendimento |

## Plano

### 1. `utils/planilhaXlsx.ts` (novo) — ExcelJS sob demanda, texto da célula, gerar (cabeçalho, listas de escolha, aba de instruções) e ler a matriz de células
- **Pronto quando:** teste de ida e volta (gerar → ler) em `__tests__/planilhaXlsx.test.ts`.

### 2. `utils/empreendimentoUnidadesPlanilha.ts` (novo, puro) + teste
- Colunas, apelidos, `mapearCabecalho`, `lerLinha`, `planejarUnidades` (nova / atualiza / sem mudança / erro, com o payload), `linhasDaExportacao`.
- **Pronto quando:** teste cobre cabeçalho fora de ordem, número pt-BR, enum por rótulo/código, torre inexistente, unidade repetida na planilha, andar → pavimento, célula vazia não apaga, total_area recalculado.

### 3. `utils/empreendimentoAreasComunsPlanilha.ts` (novo, puro) + teste
- Mesmo formato; pavimento pelo nome do pavimento-modelo da torre.
- **Pronto quando:** teste cobre nova, atualiza, sem mudança, torre/pavimento/categoria inválidos, repetida.

### 4. `components/empreendimento/ImportarPlanilhaSheet.tsx` (novo, genérico)
- Baixar modelo, escolher/arrastar `.xlsx`, prévia em `StandardTable dense` com filtro, gravar, resultado com erros por linha.
- **Pronto quando:** `check-ui-standard.sh` rc 0; teste do componente.

### 5. Botões nas duas telas
- Aba Unidades (`TowerEditor`): Exportar planilha / Importar planilha, para o empreendimento inteiro; depois de importar, recarrega torres e unidades.
- Aba Áreas comuns (`AreasComunsSecao`): os mesmos dois, na barra da tabela.
- Somente leitura: exportar continua; importar desligado com o motivo.
- **Pronto quando:** testes das duas telas; conferência no app real (exportar e abrir a prévia de importação, sem gravar).

## Estado
- [x] 1 `utils/planilhaXlsx.ts` (+ `utils/planilhaImportacao.ts`: cabeçalho por apelido, enum, tipo da linha planejada)
- [x] 2 Unidades — regras + testes (`__tests__/empreendimentoPlanilhas.test.ts`, inclusive ida e volta pelo .xlsx)
- [x] 3 Áreas comuns — regras + testes (mesmo arquivo de teste)
- [x] 4 `ImportarPlanilhaSheet` genérico + `__tests__/components/ImportarPlanilhaSheet.test.tsx`
- [x] 5 botões nas duas abas + testes em `AreasComunsSecao.test.tsx` e `TowerEditorSubAbas.test.tsx`
- [x] conferência no app real (Garden Cambuhy, sem gravar): exportar as 43 unidades → reimportar = 43 sem mudança;
  com 1 área privativa alterada na planilha = 1 atualização · 42 sem mudança. Nenhuma escrita na rede.

⚠️ Achado na conferência (não aparecia nos testes): unidades antigas têm andar mas não têm vínculo com o pavimento
(ou têm outro tipo) — a 1ª versão "religava" o pavimento sempre que Andar vinha preenchido e propunha 20
atualizações na reimportação da própria exportação. Agora o vínculo só é recalculado quando o andar MUDA ou a
unidade é nova (teste de regressão no arquivo de regras).

Fora: Áreas comuns não conferidas no app real (o Garden não tem nenhuma cadastrada); cobertas pelos testes de regras e de tela.

## Verificação
Exportar Unidades do Garden → abrir no Excel → mudar uma área → importar → prévia mostra "atualiza" só nessa linha.
