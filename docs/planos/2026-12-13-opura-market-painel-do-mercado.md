# ÒPURA Market — aba "📈 Painel do mercado"

## Pedido original

Sessão de 13/12/2026 (Claude Code, VSCode):

> crie uma tela com dashcard com analises das mais variadas com os dados que temos coletados.
> Sugira

Respostas às perguntas da sugestão (mesma sessão):

- Análises: "Preço e tipologia", "Oportunidades", "Tempo no ar e fontes", "Qualidade dos dados", e:
  > Pesquise na interna todas as metricas utilizadas com foco em viabilidade de empreendimentos imobiliairios.
  > pesquise também as feitos pelo FIP/Zap
- Local: "Aba nova (Recomendado)".

O plano foi aprovado no plan mode em 13/12/2026.

## O que a pesquisa trouxe e como entra

| Métrica de mercado | Fonte | Com os nossos dados |
|---|---|---|
| R$/m² **mediano por estrato** (bairro × tipo × dormitórios); a média ponderada é feita só depois | FipeZap (descrição do BCB, 2011) | ✅ base de todos os cards de preço |
| Variação do preço no tempo | FipeZap | ⏳ Fase 2: precisa de foto mensal |
| Rentabilidade = aluguel ÷ venda | FipeZap | ❌ não coletamos aluguel |
| Tempo de oferta: anúncio com mais de 90 dias tende a ter desconto maior | Pesquisa FipeZap, 3º tri/2025 | ✅ faixas de dias no ar (só a Sul Minas publica a data) |
| Desconto ou redução do preço anunciado | FipeZap / DataZap | ⏳ Fase 2: não guardamos o preço anterior |
| Velocidade de vendas (VSO = vendas ÷ oferta) e meses de estoque | Viabilidade (FGV, Sienge) | ✅ aproximada: o anúncio que sai do ar ganha `removed_at`; é dita como estimativa |
| Preço de venda × custo (CUB) e valor do terreno (método involutivo) | Viabilidade / IBAPE | ✅ venda ÷ CUB via `cubDoPadrao`; R$/m² do terreno ao lado do de casa e apartamento |
| Produto típico: dormitórios, área e ticket | Estudos de mercado | ✅ |

Fontes:
- https://downloads.fipe.org.br/indices/fipezap/fipezap-202512-residencial-venda-pub.pdf
- https://www.bcb.gov.br/htms/relinf/port/2011/03/ri201103b3p.pdf
- https://www.infomoney.com.br/?p=3103082
- https://www.suno.com.br/artigos/vso/?noamp=mobile
- https://sienge.com.br/wp-content/uploads/2025/01/guia-estudo-de-viabilidade.pdf

## Dados (banco, 13/12/2026)

- Uma cidade e 810 anúncios ativos: Terreno 412, Casa 226, Apartamento 144, Outro 17, Comercial 11.
- Cobertura dos campos:
  - R$/m²: ~98 %;
  - bairro: ~62 % (é o que falta nos 279 da Sul Minas, que estão sendo preenchidos à mão);
  - padrão construtivo: ~44 %;
  - condomínio: só 2 anúncios (fica fora).
- Os 28 anúncios com "preço oculto na fonte" **têm preço real**, lido dos dados da página.
  Por isso entram nas contas; o card de qualidade só informa quantos são.
  O plano aprovado dizia para excluí-los: corrigido depois de conferir o banco.
- Nenhum anúncio saiu do ar até agora, então o card de velocidade nasce vazio e explica o porquê.

**Regras de cálculo:**
- Nunca misturar tipos de imóvel no R$/m².
- Usar sempre a mediana.
- Grupo com menos de 5 anúncios aparece como "amostra pequena".

## Fase 1: o painel (sem migration, sem deploy de função)

Cada item traz o que muda e, na linha "Pronto", como sei que terminou.

- [x] **`utils/opuraMarketPainel.ts`** (novo, funções puras): mediana e percentil, filtros,
  resumo, por bairro, faixas de preço, produto típico, faixas de área do terreno, padrão,
  viabilidade por bairro, oportunidades, tempo no ar, velocidade, fontes, comodidades e
  qualidade dos dados.
  - Pronto: `__tests__/opuraMarketPainel.test.ts` verde, cobrindo mediana; tipos que não se
    misturam; amostra pequena; oportunidade só no mesmo bairro e tipo; faixas; limite de 90
    dias; venda ÷ CUB; velocidade sem saídas do ar.
- [x] **`components/market/MarketPainelMercado.tsx`** (novo):
  - filtros de tipo (o padrão é Apartamento), padrão construtivo e bairro, todos persistidos,
    mais a fonte, que é a mesma da Tabela;
  - indicadores do topo com `KpiCard destaque` (§4.5);
  - cards de gráfico do §28 com o `chartKit`.
  - Pronto: `__tests__/components/MarketPainelMercado.test.tsx` verde,
    `check-ui-standard.sh` limpo e conferência visual com dados reais.
- [x] **`components/OpuraMarketModule.tsx`**: aba "📈 Painel do mercado" entre Tabela e
  Fontes, que abre o Detalhes e a Tabela já filtrada.
  - Pronto: a aba aparece, o clique numa oportunidade abre o Detalhes, e "Ver na tabela"
    leva à Tabela com o filtro certo.
- [x] **`services/opuraMarketService.ts`**: `listarSaidasDoAr(cityId)`, que lê os anúncios
  inativos com `removed_at`, e o mapeamento de `preco_oculto_na_fonte`.
  - Pronto: tsc limpo, e o card de velocidade mostra o estado vazio com a frase.
- [x] **Medianas conferidas**: comparar com `percentile_cont` no banco.
  - Pronto: o R$/m² mediano de um bairro, na tela, bate com o SQL.

### Registro da execução (13/12/2026)

- Testes: `__tests__/opuraMarketPainel.test.ts` (19) e
  `__tests__/components/MarketPainelMercado.test.tsx` (5), ambos verdes.
- Conferência visual: harness `docs/spikes/market-painel/`, com os 810 anúncios reais
  num arquivo fora do repositório e a largura útil do app (1600 − 260). Portões:
  - nenhum card estoura na horizontal;
  - sem erro no console;
  - CUB lido da tabela (12/2025);
  - no celular (390 px), a página não rola na horizontal.
- O que os prints mostraram e foi corrigido:
  - **Nome longo da fonte cortado no eixo:** passou a ser encurtado no eixo, com o nome inteiro no tooltip.
  - **Oportunidades de terreno eram glebas comparadas a lotes urbanos** (18.000 m² a
    R$ 22/m² contra a mediana de lotes). Agora o terreno só se compara com terrenos do
    mesmo bairro e da mesma faixa de lote. As faixas são até 360, 360–1.000,
    1.000–10.000 e acima de 10.000 m², com medianas de R$ 717, 317, 122 e 22/m².
- Medianas da tela × `percentile_cont` no banco: iguais.
  - Apartamento: 5.696, P25 4.839, P75 6.732, n = 142.
  - Casa: 3.227, n = 224.
  - Terreno: 320, n = 403.
  - Centro: apartamento 6.143 (74), casa 4.248 (25), terreno 1.485 (12).
- Padrão novo documentado no guia: §28.9, quadro de leitura dentro de card analítico.

## Fase 2: medir o que ainda não guardamos (PR separado, com migration e deploy da função)

- [ ] **Preço anterior:** `previous_price` e `price_changed_at` gravados na importação. Daí
  sai o card "Reduções de preço".
- [ ] **Foto mensal:** o R$/m² mediano por bairro × tipo gravado em
  `opura_market_neighborhood_history`. Daí sai o card "Variação em 12 meses".
