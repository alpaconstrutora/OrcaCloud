# Portal do Investidor pronto para captação

## Pedido original

Sessão `cf294e8d-b2de-4d61-aa0a-4a9dbadfa845`, 28/11/2026.

1ª mensagem:

> avalie o portal do investidor: https://orcacloud.vercel.app/portal-investidor?token=…#/investor-portal
>
> 1. quais informações técnicas / comerciais faltam para uma apresentação para captação de investidores para um investimento imobiliaria
> 2. Analise do ponto de vista de design das telas
> 3. Analise do ponto de vista de UX
> 4. Faça outras avaliações que acha ser necessario

(o token do link foi omitido aqui de propósito: é credencial de acesso do investidor.)

A avaliação terminou com esta "Ordem sugerida":

> 1. Republicar a versão do Garden com nome comercial e números revisados: unidades, área comum, custo/m², due diligence.
> 2. Corrigir o simulador para usar a curva real de aportes, ou tirar a comparação com a TMA.
> 3. Celular: colocar os botões da linha em coluna e destacar "Tenho interesse".
> 4. Quem ainda não investiu cai direto na oportunidade, com capa, e as abas vazias somem.
> 5. Completar termos da oferta, ticket mínimo, riscos, comparáveis e cenários, e revisar a CVM com o jurídico.

2ª mensagem:

> inicie pela ordem sugerida

## O que a avaliação encontrou (base dos itens)

Conferido no navegador em produção (link do investidor Tiago, oportunidade Garden 01) e no banco (leitura):

- `investor_opportunities` 8eef782f… "Garden 01": `imovib_version_id` = fa58dcfb… — a ÚNICA versão do estudo
  d20c71b0…, com o rótulo **"Conferência do portal"** (16/11/2026, a versão de teste da conferência do Imovib).
  `ticket_min` NULL, `spe_entity_id` NULL.
- Simulador, R$ 100 mil: lucro R$ 39.233 × "o mesmo valor à TMA (36 meses)" R$ 40.493 — o projeto de TIR 19% a.a.
  e VPL +R$ 706.968 a 12% a.a. parecia perder para a TMA.
- Celular (390 px): "Tenho interesse" em x=364–519 e "Ver apresentação" em x=527–695 numa tela de 378; valores
  da linha aberta em x=746. A tabela tem `min-w-[820px]` e a linha aberta herdava essa largura.
- Prospect (sem carteira) abria no Resumo: "Patrimônio R$ 0,00", "Nenhuma participação registrada"; Carteira,
  Financeiro e Espelho vazios. Galeria de cards depois da tabela de Oportunidades repetindo nome e cidade (§6.14).

## Itens

### 1. Versão do Garden com nome comercial e números revisados — ⏳ depende do usuário

**O que muda:** dado, não código. A versão publicada é congelada (decisão de 15/11: números nunca mudam); corrigir
é ajustar o estudo no Imovib e **publicar uma versão nova**, depois apontar a oportunidade para ela.

Pontos a decidir/corrigir no estudo (cada um visto na tela do investidor):
- rótulo da versão: hoje "Conferência do portal";
- unidades: 41 na ficha técnica × 38 no Acompanhamento (empreendimento) — qual é o certo;
- área comum 50 m² / eficiência 98,79% (4.072 privativos ÷ 4.122 construídos);
- custo de obra R$ 1.110/m² privativo;
- due diligence: "Uso do solo", "Restrição ambiental", "Concessionárias" como "Não se aplica";
- galeria: "Vista — Torre B" repetida; uma imagem com texto "NG ARCHITECTS / BATHROOMS / 3 FLOORS" (conferir
  direito de uso);
- Acompanhamento: avanço físico 5,4% (Fundação e Subsolo) × custo realizado R$ 1.562 e status "Viabilidade";
- Comunicados: "Relatório Mensal — 05/2026" duplicado (duas orgs) e texto apontando para uma seção que não está no
  menu.

**Como sei que terminou:** o link do investidor mostra a versão nova (nome comercial) e unidades/área/custo
coerentes entre Apresentação, Acompanhamento e Viabilidade.

### 2. Simulador não compara com a TMA pelo prazo inteiro — ✅ feito nesta frente

**O que muda:** `components/investor/InvestmentSimulator.tsx` — a régua deixa de ser "aporte × ((1+TMA)^(prazo/12)
− 1)" (supõe o capital parado 36 meses; a exposição só chega ao máximo no mês 28) e passa a ser
**aporte × VPL ÷ exposição** = quanto o aporte rende acima (ou abaixo, em vermelho) da TMA, a valor presente, com a
TIR do projeto ao lado. `vpl` entrou em `NumerosDaVitrine` (`utils/oportunidadeNumerosDaVersao.ts`), lido de
`snapshot.calculo.investidor.indicadores.vpl`, que a versão já guarda.

**Como sei que terminou:** `__tests__/components/InvestmentSimulator.test.tsx` — com os números da versão do Garden,
R$ 100 mil → lucro ≈ R$ 39.233 e "Acima da taxa mínima de 12% a.a." ≈ R$ 11.667; sem o texto "O mesmo valor à
TMA"; VPL negativo → "Abaixo da taxa mínima" em vermelho.

### 3. Linha aberta da oportunidade cabe no celular — ✅ feito nesta frente

**O que muda:** o conteúdo da linha aberta de `PortalOpportunities.tsx` vai num bloco `sticky` à esquerda com largura
medida do contêiner que rola (§6.13 do guia). A peça já existia, presa em `RotinasAutomaticasSettings.tsx`; virou
`components/ui/DetalheVisivel.tsx` e as duas telas usam a mesma.

**Como sei que terminou:** `__tests__/components/PortalOportunidadeTelaPropria.test.tsx` (região "Detalhes de …"
`sticky left-5` com "Tenho interesse" e "Ver apresentação"); no navegador a 390 px, os botões dentro da tela —
conferir em produção depois da publicação.

### 4. Quem ainda não investiu abre em Oportunidades — ✅ feito nesta frente

**O que muda:** `components/InvestorDashboard.tsx` — investidor (não o gestor) sem participação, aporte nem sócio de
SPE, com a leitura concluída SEM erro, com oportunidade publicada e a aba Oportunidades liberada: Resumo, Carteira,
Financeiro, Fiscal, SPE e Espelho saem da barra (`ABAS_DA_CARTEIRA`) e o portal abre em Oportunidades. A galeria
depois da tabela saiu; a capa vai numa miniatura na célula do empreendimento (§6.14).

**Como sei que terminou:** `__tests__/components/InvestorDashboardSemCarteira.test.tsx` (4 casos: prospect; com
aporte; sem oportunidade; leitura com falha) — o 1º cai com a mudança desligada.

### 5. Termos da oferta, riscos, comparáveis, cenários e CVM — ⏳ depende do usuário

**O que muda:** conteúdo do estudo e da oportunidade (ticket mínimo, riscos, comparáveis, cenários) + revisão
jurídica do enquadramento da oferta (valor mobiliário / CVM). Campos que o portal ainda não tem (estrutura da oferta,
cronograma de chamadas de capital, garantias, taxas, tributação) viram plano próprio depois da decisão.

**Como sei que terminou:** decisão do usuário registrada aqui; as seções "O estudo não registrou…" deixam de aparecer
para o Garden.
