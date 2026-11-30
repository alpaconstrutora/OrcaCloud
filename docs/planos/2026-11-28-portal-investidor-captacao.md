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

28/11/2026, depois da publicação dos itens 2, 3 e 4 (PR #815). O usuário colou a avaliação inteira e perguntou:

> voce ja implementou tudo isso e so ficou o que depende de mim?

Resposta: não. Este plano só cobria a "Ordem sugerida"; o item 4 saiu sem a capa, e uma dúzia de achados de código da
avaliação não estavam em item nenhum. Pedido seguinte:

> melhor fazer um plano para não ficar nada de fora

→ o plano ganhou o **Inventário da avaliação** (cada achado aponta para um item) e os itens 6 a 30.

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 28/11 | Aprovação do tour virtual antes de publicar (vídeo/imagens do tour) entra aqui? | Não: fica com a sessão do tour, para não misturar assuntos. |
| 28/11 | "melhor fazer um plano para não ficar nada de fora" → "Posso começar pelo 1º lote?" | "sim" |
| 28/11 | "Posso fazer o lote 2 (itens 6 e 11)?" e "Posso mexer no banco para os itens 7 e 16? Escrevo o SQL, te mostro e só aplico com o seu ok" | "1. sim 2. sim" |
| 28/11 | SQL: trechos A (marca), B (movimento_ate) e C (tirar o avanço 5,4% padrão) — aplico os três ou só A e B? | "A, B e c, porém arrume o código do c para considerar medição" |
| 29/11 | "Sugiro seguir pelas investigações (15, 22, 24, 18 e 20) … depois o item 30. Posso seguir?" | "sim" |
| 29/11 | Configurar abas: painel lateral + aviso "Aparece quando ele tiver participação" (#833/#835) | "De acordo" (as duas) |
| 29/11 | — (o usuário, depois do #835) | "continua não funcionando… Marquei todos e só aparecem (simulador, oportunidades, documentos, comunicados e relatórios)" → aba marcada aparece; sem carteira só ABRE em Oportunidades |
| 29/11 | 17: "Eu escrevo uma versão provisória; o jurídico aprova." | "De acordo" |
| 29/11 | 21: contato humano — cadastrar na Oportunidade (gestor dela) ou na Organização? | "Em cada oportunidade (Recomendado)" |
| 29/11 | 25: "Garden 01" ou "Garden Cambuhy"? | "título em Oportunidades ›é nome interno; título do empreendimento vemde do Empreendimento ("Garden Cambuhy"). Deve mostrar automaticamente." |
| 29/11 | 26: link gerado em Organização › Investidores; validade visível no Portal; registro de acessos com migration (com autorização) | "de acordo." · prazo padrão: "90 dias (Recomendado)" |
| 29/11 | 27: seções novas no Portal; onde se cadastram decide-se em cada seção | "de acordo." · quais e em que ordem: "Termos da oferta, Calendário de aportes, Premissas e cronograma, Produto e quem constrói" → itens 31–34 |
| 29/11 | 28: SPE em Oportunidades › Editar › "SPE da captação"; prazo = campo novo na Oportunidade; barra no Portal | "de acordo." — falta qual SPE é a do Garden |
| 29/11 | Caixa alta em selos e cabeçalhos de tabela (todos os portais) | "corrigir" |
| 29/11 | Migration do item 25 (vitrine com o nome do empreendimento): posso aplicar? | "Sim, aplicar" — aplicada em 29/11 depois do merge do #846 |
| 29/11 | 5.2 / item 32: como o investidor do Garden aporta? (a versão só tem a curva de caixa; nenhuma fonte de investidor) | "Seguir a curva (Recomendado)" — em cada mês, a parte dele do capital novo, na proporção aporte ÷ exposição máxima. Plano: `2026-11-29-portal-investidor-calendario-de-aportes.md` (implementar + migration: "sim") |
| 29/11 | Apagar o comunicado 05/2026 que sobrou (f18e9ebb)? | "sim" — apagado em 29/11 (cópia guardada antes; sem confirmações de leitura) |
| 29/11 | Item 34: dados do Garden — Construtora/Incorporadora; coordenada; distâncias e equipe | "Feito" · "Não precisa neste momento" · "Excluir isto. Sem necessidade" → "Tirar do app" |
| 29/11 | Achados do estudo: Torre B com custo e preço 0; preço R$ 8.000/m² acima dos usados de Cambuí-MG | "Custo preenchido" (Torre B R$ 3.000 / R$ 8.000 no estudo, conferido) · "Manter 8000" |
| 29/11 | Etapa 2: tipologias da Torre B, área comum, due diligence, comparáveis, regime, data-base | tipologias "tem sim" (38 unidades com tipologia no Empreendimento; a versão de 16/11 é que congelou sem) · área comum: o estudo não lia a aba Áreas comuns (880 m²) → "Somar, com custo próprio" (plano `2026-11-29-imovib-areas-comuns-do-empreendimento.md`) · regime "Lucro presumido selecionado" · data-base já preenchida (01/11/2026, em Premissas › 0. Identificação) |
| 29/11 | Os dois PDFs dos relatórios apagados, que ficaram só no storage | "excluir" — apagados em 29/11 (`documents/reports/926cf626…/1780836939917_…` e `…/1780837152790_…`) |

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

Não testado na avaliação (vira o item 30): "Baixar relatório (PDF)" (baixa arquivo), envio do "Tenho interesse"
(grava no banco), login por e-mail, console desde o carregamento.

## Inventário da avaliação → item

Cada achado da avaliação tem item. Nada fica só na conversa.

| Achado da avaliação | Item |
|---|---|
| **Bloqueadores** | |
| Versão com nome de teste ("Conferência do portal") | 1 |
| Simulador "rende menos que a TMA" | 2 ✅ |
| Unidades 41 (Apresentação) × 38 (Acompanhamento) | 1 + 24 |
| Status "Viabilidade" × obra 5,4% × custo realizado R$ 1.562 × terreno no mês 1 | 1 + 23 |
| Dois nomes: "Garden 01" e "Garden Cambuhy" | 25 |
| Área comum 50 m² / eficiência 98,79%; custo R$ 1.110/m² | 1 |
| Due diligence "Não se aplica" sem observação nem documento | 1 |
| Galeria: 8 de 11 são plantas, plantas repetidas, "Vista — Torre B" ×2, imagem "NG ARCHITECTS", sem fachada | 1 (+ sessão do tour) |
| Celular: botão de conversão fora da tela | 3 ✅ + 11 |
| **1. Faltas para captação — oferta** | |
| Veículo/instrumento, % do lucro por real | 5 + 27 |
| Ticket mínimo "—", prazo da captação, quanto já foi captado | 1 (ticket) + 28 |
| Cronograma de chamadas de capital ("o seu calendário") | 5 + 27 |
| Distribuição do resultado, taxas | 5 + 27 |
| Co-investimento | 5 + 27 |
| Garantias | 5 + 27 |
| Saída e liquidez | 5 + 27 |
| Tributação (RET, IR) | 5 + 27 |
| Governança (voto, prestação de contas, auditoria) | 27 |
| Minuta/term sheet no Data Room | 1 (documento) + 27 |
| Enquadramento CVM | 5 |
| **1. Faltas para captação — técnico e mercado** | |
| Alvará, projeto aprovado, registro da incorporação, matrícula | 1 (Data Room) |
| Torres, pavimentos, quadro de tipologias, memorial descritivo | 27 |
| Localização: mapa, entorno, distâncias, fotos do terreno | 27 |
| Comparáveis e riscos vazios ("O estudo não registrou…") | 5 (conteúdo) + 19 (seção vazia não aparece) |
| Cenários vazios | 5 (conteúdo) + 19 |
| Premissas explícitas (velocidade, comissão, impostos, marketing, distrato, financiamento) | 27 |
| Curva de vendas linear, vendendo depois do repasse | 22 |
| Ponto de equilíbrio / margem de segurança | 18 |
| Orçamento resumido por etapa, cronograma físico-financeiro | 27 |
| Quem constrói: histórico, equipe, contato | 27 |
| **2. Design** | |
| Primeira impressão: abria no Resumo zerado | 4 ✅ |
| Sem capa (imagem, frase de valor, 3–4 números); texto "gerado por máquina" | 6 |
| Card duplicado abaixo da tabela (§6.14) | 4 ✅ |
| Marca da incorporadora ausente; aba do navegador "Opura - Orçamento de Obras Inteligente" | 7 |
| Faixa vermelha "ACESSO VIA LINK PÚBLICO" | 8 |
| Contraste baixo: rótulos cinza-claro, rodapé "GESTÃO DE ATIVOS PREMIUM • OPURA PLATINUM" | 9 |
| Caixa alta ("VIABILIDADE", "Tiago (INVESTIDOR)") | 10 |
| **3. UX** | |
| Menu igual para quem investiu e quem só olha | 4 ✅ |
| Oportunidade pouco descobrível (setinha; "Ver apresentação" escondido) | 11 |
| "Tenho interesse" desligado sem dizer por quê | 12 |
| Sem contato humano (WhatsApp, conversa, visita) | 21 |
| Jargão: GED, motor, versão congelada, TMA, p.p.a.m., exposição máxima, "cadastradas no empreendimento" | 13 |
| Comunicado "05/2026" duplicado, por duas empresas | 15 (+ 1.9) |
| Comunicado mais recente de 01/07/2026 | 1.9 |
| Comunicado aponta para "seção Documentos do seu portal", que não existe | 14 |
| Data Room com 1 documento, datado depois da versão | 1 (Data Room) + 20 |
| Acompanhamento sem data dos dados | 16 |
| **4. Outras avaliações** | |
| Token na URL, sem validade visível; sem registro de quem abriu | 26 |
| Aviso legal só no rodapé do simulador | 17 |
| Console capturado só depois do carregamento | 30 |

## Itens

Status em 29/11/2026 (fim da noite): **27 de 34 fechados** — 2, 3, 4, 6–16, 18–27, 32–34 (o 27 virou os itens 31–34; até a revisão de 29/11 a contagem dizia 21 com 20 itens na lista).
- Decisões de 29/11 no ar: PR #846 (13c458e) — 17, 25 e a caixa alta; PR #848 (5c12f1d) — 21, 26, 28. As duas
  migrations (`aplicar_20271129990000`, `aplicar_20271129991000`) aplicadas com o "sim" do usuário e conferidas no
  banco (colunas, tabela `investor_portal_acessos` com RLS, permissões das funções iguais).
- Conferido pelo usuário no link do Tiago (print de 29/11): "Garden Cambuhy" na lista, "válido até 08/02/2027" no
  topo, selos e cabeçalhos sem caixa alta, e só as três abas marcadas (Resumo, Oportunidades, Comunicados).
- Dados do Garden preenchidos pelo usuário em 29/11 (conferido no banco): ticket mínimo R$ 500.000, WhatsApp do
  contato e "Captação até 30/12/2026".
- PR #815: 2, 3, 4 · lote 1 (PR #825): 8, 9, 10, 12, 13, 14, 19 · lote 2 (PR #828): 6, 11 · SQL de 28/11 (PR #830):
  7, 16 e o avanço medido do 23 · investigações (PR #831, bf478e7): 15, 18, 20, 22, 23, 24 — o 15 fechado com a
  Edge publicada e o dado duplicado apagado.
- Achado no item 30 e corrigido: "Configurar abas visíveis do investidor" (PRs #833, #835, #838 — ver item 30).
- **Abertos (7):** 1 e 5 (dados do usuário; o 1.6 investigado em 29/11 — ver o item); 17 (texto final do
  jurídico); 28 (barra "R$ X de R$ Y" depende de cadastrar a SPE do Garden — `spe_entities` vazia); 29 (sessão do
  tour); 30 (pontos 2 e 3 com o usuário); 31 (plano próprio; depende do item 5).
- **Decisões soltas, fechadas em 29/11:** (a) caixa alta do `StatusPill`/`Th` tirada no kit — todos os portais (item
  10); (b) comunicado 05/2026 f18e9ebb apagado; (c) os dois PDFs no storage apagados.
- **Fora do plano, registrado:** o padrão `obraProgress: 5.4`/`obraPhase` de `constants.ts` continua sendo gravado em
  obra nova e lido pelo Portal do Cliente.

Legenda: ✅ feito · 🔧 código, sem depender do usuário · 🔍 investigar antes · ⏳ depende do usuário.

### 1. Versão do Garden com nome comercial e números revisados — ⏳ depende do usuário

**O que muda:** dado, não código. A versão publicada é congelada (decisão de 15/11: números nunca mudam); corrigir
é ajustar o estudo no Imovib e **publicar uma versão nova**, depois apontar a oportunidade para ela.

Pontos a decidir/corrigir (cada um visto na tela do investidor):
- 1.1 rótulo da versão: hoje "Conferência do portal";
- 1.2 unidades: 41 na ficha técnica × 38 no Acompanhamento (empreendimento) — qual é o certo;
- 1.3 área comum 50 m² / eficiência 98,79% (4.072 privativos ÷ 4.122 construídos);
- 1.4 custo de obra R$ 1.110/m² privativo (conferir contra o CUB-MG do mês);
- 1.5 due diligence: "Uso do solo", "Restrição ambiental", "Concessionárias" como "Não se aplica"; cada item com
  observação e, havendo, documento no Data Room;
- 1.6 fase do Garden × obra ligada (avanço 5,4% "Fundação e Subsolo", custo realizado R$ 1.562, status
  "Viabilidade") — a obra ligada é a certa?
  **Investigado (29/11, conferido no banco):** a obra ligada é a certa — a vitrine usa a "Obra vinculada" do
  Empreendimento (Empreendimentos › 011 - Garden Cambuhy › Editar › Obra vinculada), que é a OBRA "Garden Cambuhy"
  (ddcdbec3), a única obra com esse nome (as outras três "Garden" são PLANEJAMENTO, DIARIO e ORCAMENTO). O 5,4% e a
  fase já saíram (item 23): o avanço mostrado é o medido, 23,8%. **Sobram dois dados do usuário:** (a) o status
  "Viabilidade" é o campo Status em Oportunidades › Editar — com a obra a 23,8%, trocar se for o caso; (b) o custo
  realizado (R$ 1.562) é só o conciliado na obra — se o terreno já foi pago, o lançamento não está nessa obra
  (conferir com o financeiro).
- 1.7 ticket mínimo — ✅ R$ 500.000, cadastrado pelo usuário em 29/11 (Oportunidades › Editar);
- 1.8 galeria: "Vista — Torre B" repetida; imagem "NG ARCHITECTS / BATHROOMS / 3 FLOORS" (direito de uso); plantas
  repetidas (Tipo 1/3/4, Tipo 7/8); falta fachada/perspectiva real do Garden;
- 1.9 comunicados: "Relatório Mensal — 05/2026" duplicado; o mais novo é de 01/07/2026 — quais relatórios faltam;
- 1.10 Data Room: alvará, projeto aprovado, registro da incorporação, matrícula atualizada, minuta/term sheet (hoje
  só "Individualização das matrículas").

**Como sei que terminou:** o link do investidor mostra a versão nova (nome comercial) e unidades/área/custo
coerentes entre Apresentação, Acompanhamento e Viabilidade; ticket mínimo preenchido; galeria sem repetida nem
imagem de terceiros; Data Room com os documentos de 1.10.

### 2. Simulador não compara com a TMA pelo prazo inteiro — ✅ feito (PR #815, db58a61)

**O que muda:** `components/investor/InvestmentSimulator.tsx` — a régua deixa de ser "aporte × ((1+TMA)^(prazo/12)
− 1)" (supõe o capital parado 36 meses; a exposição só chega ao máximo no mês 28) e passa a ser
**aporte × VPL ÷ exposição** = quanto o aporte rende acima (ou abaixo, em vermelho) da TMA, a valor presente, com a
TIR do projeto ao lado. `vpl` entrou em `NumerosDaVitrine` (`utils/oportunidadeNumerosDaVersao.ts`), lido de
`snapshot.calculo.investidor.indicadores.vpl`, que a versão já guarda.

**Como sei que terminou:** `__tests__/components/InvestmentSimulator.test.tsx` — com os números da versão do Garden,
R$ 100 mil → lucro ≈ R$ 39.233 e "Acima da taxa mínima de 12% a.a." ≈ R$ 11.667; sem o texto "O mesmo valor à
TMA"; VPL negativo → "Abaixo da taxa mínima" em vermelho. ✅ conferido em produção.

### 3. Linha aberta da oportunidade cabe no celular — ✅ feito (PR #815, db58a61)

**O que muda:** o conteúdo da linha aberta de `PortalOpportunities.tsx` vai num bloco `sticky` à esquerda com largura
medida do contêiner que rola (§6.13 do guia). A peça já existia, presa em `RotinasAutomaticasSettings.tsx`; virou
`components/ui/DetalheVisivel.tsx` e as duas telas usam a mesma.

**Como sei que terminou:** `__tests__/components/PortalOportunidadeTelaPropria.test.tsx` (região "Detalhes de …"
`sticky left-5` com "Tenho interesse" e "Ver apresentação"); ✅ conferido em produção a 390 px: botões dentro da tela.

**Sobra:** a avaliação pedia também botões em coluna no celular e "Tenho interesse" em destaque — não foi feito;
foi para o item 11.

### 4. Quem ainda não investiu abre em Oportunidades — ✅ feito (PR #815, db58a61), sem a capa

**O que muda:** `components/InvestorDashboard.tsx` — investidor (não o gestor) sem participação, aporte nem sócio de
SPE, com a leitura concluída SEM erro, com oportunidade publicada e a aba Oportunidades liberada: Resumo, Carteira,
Financeiro, Fiscal, SPE e Espelho saem da barra (`ABAS_DA_CARTEIRA`) e o portal abre em Oportunidades. A galeria
depois da tabela saiu; a capa vai numa miniatura na célula do empreendimento (§6.14).

**Como sei que terminou:** `__tests__/components/InvestorDashboardSemCarteira.test.tsx` (4 casos: prospect; com
aporte; sem oportunidade; leitura com falha) — o 1º cai com a mudança desligada. ✅ conferido em produção.

**Sobra:** a "capa" do pedido (imagem de destaque, frase de valor, 3–4 números no topo) não foi feita — só a
miniatura. Foi para o item 6.

**Revisto em 29/11 (pedido do usuário):** a regra também ESCONDIA as abas da carteira (Resumo, Carteira,
Financeiro, Fiscal, SPE, Espelho) de quem não investiu, por cima do "Configurar abas" — o usuário marcou todas e o
Tiago via só 5. Agora aba marcada aparece; quem não investiu só abre em Oportunidades (uma vez, ao carregar). O
aviso "Aparece quando ele tiver participação" do #833 saiu junto. Testes: `InvestorDashboardSemCarteira.test.tsx`
e `InvestorDashboardConfigurarAbas.test.tsx`.

### 5. Termos da oferta, riscos, comparáveis, cenários e CVM — ⏳ depende do usuário

**O que muda:** decisões de negócio e jurídicas, mais conteúdo do estudo:
1. instrumento (cota da SPE, SCP…) e % do lucro por real aportado;
2. chamadas de capital: de uma vez ou em parcelas ao longo da obra; — **decidido em 29/11: seguir a curva** (item 32);
3. distribuição do resultado: retorno preferencial, ordem de pagamento, taxas de administração/performance;
4. co-investimento da incorporadora;
5. garantias (patrimônio de afetação, alienação de cotas, seguro de obra);
6. saída: quando e como o dinheiro volta; o que acontece em atraso;
7. tributação (RET, IR do investidor) — com o contador;
8. parecer do jurídico sobre CVM antes de mandar o link a quem não é sócio;
9. riscos, comparáveis e cenários pessimista/base/otimista preenchidos no estudo (entram na mesma versão nova do
   item 1).

1–7 não têm lugar no portal hoje: viram o item 27.

**Onde cada ponto se preenche (conferido no código e no banco, 29/11):** 1 instrumento → Imovib › Premissas ›
Estrutura jurídica (Garden: SPE com patrimônio de afetação); % do lucro e 4 co-investimento → Imovib › Capital ›
Sócios / Fontes de capital (Garden: 0 sócios, 0 fontes); 2 → decidido (seguir a curva, item 32); 3 distribuição, 5
alienação de cotas/seguro, 6 saída e o IR do investidor (7) → sem lugar no app (item 31); 5 patrimônio de afetação →
Premissas › Estrutura jurídica; 7 regime da obra → Imovib › Premissas; 8 → fora do app (jurídico); 9 riscos e
cenários → Imovib › Sensibilidade e Risco, comparáveis → Imovib › Premissas (Garden: 0, 0 e 0). O que se preenche
no Imovib só chega ao investidor com versão nova publicada e escolhida na oportunidade.

**Como sei que terminou:** cada decisão 1–8 registrada na tabela "Decisões tomadas com o usuário"; as seções de
riscos, comparáveis e cenários do Garden com conteúdo.

### 6. Capa da oportunidade — ✅ feito (lote 2), sem a frase de valor

**O que muda:** `components/investor/ApresentacaoDaOportunidade.tsx` e a entrada da oportunidade em
`components/investor/portal/PortalOpportunities.tsx`: no topo, imagem de destaque (a capa já calculada para a
vitrine), uma frase de valor e 3–4 números principais da versão (VGV, TIR, lucro/ROI, prazo). O parágrafo montado em
`textoDaApresentacao` ("Garden 01 está em fase de viabilidade no formato incorporação. Localização: …") deixa de ser
o texto da apresentação — os números já estão nos cartões. A frase de valor precisa de fonte: a oportunidade hoje não
tem campo de texto livre na vitrine → decidir com o usuário se ganha um campo (migration, com autorização) ou se a
capa sai sem frase.

**Como sei que terminou:** teste da Apresentação: com versão e capa, região "Capa" com a imagem e os 4 números; sem
o texto "está em fase de"; sem imagem, a capa não mostra moldura vazia. No navegador (computador e 390 px), a capa é
a primeira coisa da oportunidade.

**Feito:** `CapaDaOportunidade` em `ApresentacaoDaOportunidade.tsx`: imagem de destaque (a `capa` da vitrine) com
a linha "Cambuí, MG · Incorporação · Viabilidade · Ticket mínimo …" e os números VGV, TIR, Retorno sobre o capital
(com o lucro) e Prazo — só os que a versão tem. Imagem que não carrega some (o vídeo do passeio que virou capa do
Garden, item 29). O parágrafo `textoDaApresentacao` saiu. Frase de valor: a oportunidade não tem campo de texto
livre; a capa saiu sem ela (campo novo só se o usuário quiser). Teste: `__tests__/components/ApresentacaoCapa.test.tsx`.

### 7. Marca da incorporadora e título da aba — ✅ feito (PR #828 + SQL aplicado em 28/11)

**O que muda:** `App.tsx` (rota `/portal-investidor`) e o cabeçalho de `components/InvestorDashboard.tsx`: a aba do
navegador passa a dizer "Portal do Investidor — <organização>" (hoje é o `<title>` do `index.html`, "Opura -
Orçamento de Obras Inteligente"); o cabeçalho mostra nome e logo da organização (o portal já recebe
`organizacao { name, logo_url }` na leitura da versão, `services/investorPortalTokenService.ts`), no lugar de só
"Portal do Investidor / Área do Investidor".

**Como sei que terminou:** teste: com o link, `document.title` contém o nome da organização; com logo, o `<img>` da
marca no cabeçalho; sem logo, só o nome. No navegador em produção, a aba mostra o nome da incorporadora.

**28/11, ao começar:** o portal NÃO recebe o nome nem o logo da organização do link — `fn_investor_portal_get_summary`
devolve só participações, aportes e projetos; o `organizacao { name, logo_url }` vem por oportunidade, na leitura da
versão (e um investidor pode ser de várias orgs). Precisa de função no banco (nova RPC, ou o resumo devolver a org do
token) → migration, com autorização. A peça de tela já existe: `CabecalhoDoPortal`/`EmpresaDoPortal` em
`components/portalColaborador/PortalMarca.tsx`. Fica para depois da autorização.

**Lote 2:** função nova `fn_investor_portal_get_marca(p_token)` (org do token: nome e logo) no arquivo
`supabase/migrations/aplicar_20271128998000_portal_investidor_marca_e_datas.sql`, trecho A. Na tela:
`investorPortalTokenService.getMarcaByToken` (sem a função ou com erro, `null` — o portal abre igual), cabeçalho com
logo + nome da organização e "Portal do Investidor" embaixo; aba do navegador "Portal do Investidor — <org>". Teste:
`InvestorDashboardSair.test.tsx` (item 7). Conferido no banco: o token do Tiago é da "Alpa Construtora e
Incorporadora", com logo.

**SQL aplicado (28/11):** `aplicar_20271128998000_portal_investidor_marca_e_datas.sql`. Conferido: o link do Tiago
devolve "Alpa Construtora e Incorporadora" com logo; token inexistente → `valid: false`; EXECUTE só para anon,
authenticated e service_role.

### 8. Faixa "Acesso via link público" — ✅ feito (lote 1)

**O que muda:** `components/InvestorDashboard.tsx:489` — a faixa vermelha em caixa alta vira uma indicação discreta,
sem cor de alerta e sem caixa alta (o investidor de verdade não deve ler "público" como "exposto"). O texto passa a
dizer o que é: acesso pelo link pessoal.

**Como sei que terminou:** teste: com token, sem classe `uppercase` nem `text-[#C24428]` na indicação de acesso; o
texto não contém "público". `check-ui-standard.sh` limpo no arquivo.

**Feito:** a faixa saiu; no cabeçalho, ao lado da conta, "Acesso pelo seu link pessoal" em cinza de texto
(`#5F6573`). Teste: `__tests__/components/InvestorDashboardSair.test.tsx`.

### 9. Contraste e rodapé — ✅ feito (lote 1)

**O que muda:** `components/InvestorDashboard.tsx:981` — o rodapé "Gestão de Ativos Premium • Opura Platinum"
(`text-gray-400`, caixa alta, `tracking-[0.3em]`) sai ou vira o nome da incorporadora, em cor legível. Rótulos
cinza-claro do portal (`text-gray-400`/`text-[#9AA0AE]` em texto que o investidor precisa ler) passam ao cinza de
rótulo do guia (§24).

**Como sei que terminou:** grep sem "Opura Platinum" no portal; nenhum rótulo/valor do lado do investidor com
`text-gray-300`/`text-gray-400`; contraste ≥ 4,5:1 nos rótulos (conferido no navegador).

**Feito:** o rodapé "Gestão de Ativos Premium • Opura Platinum" saiu (era decorativo, `opacity-30`). Texto em
`#8A8F9A` (3,3:1), `#A0A4AD` e `text-gray-400` (~2,5:1) passou a `#5F6573` (`P.mutedText`, 5,9:1 — o que a §24.1 do
guia já mandava para texto) no `PortalKit` (vale para TODOS os portais: cabeçalho de tabela `Th`, rótulo de KPI,
subtítulos, abas inativas) e nos arquivos de `components/investor/portal/`. Ícones (chevron, ⓘ) ficaram claros.
Teste: `InvestorDashboardSair.test.tsx` (sem "Opura Platinum"). Contraste no navegador: conferir no item 30.

### 10. Caixa alta no portal — ✅ feito (lote 1), com uma exceção do guia

**O que muda:** tirar `uppercase` de rótulos e títulos do portal (memória do projeto: rótulo sem caixa alta no app):
`InvestorDashboard.tsx` 509, 523 ("Tiago (INVESTIDOR)"), 622–649, a faixa do item 8, e o status da oportunidade
("VIABILIDADE") onde aparecer. Iniciais do avatar (`charAt(0).toUpperCase()`) ficam.

**Como sei que terminou:** grep de `uppercase` nos arquivos do portal do investidor (`InvestorDashboard.tsx`,
`components/investor/portal/**`, `ApresentacaoDaOportunidade.tsx`, `InvestmentSimulator.tsx`) sem ocorrência em
texto; teste: "Tiago (investidor)" ou equivalente sem caixa alta.

**Feito:** `InvestorDashboard.tsx` sem nenhum `uppercase` (selo "Portal do Investidor", nome da conta — agora só
"Tiago", sem "(INVESTIDOR)" —, barra do celular, "Mais opções", janela de abas do gestor). Teste:
`InvestorDashboardSair.test.tsx`.

**Exceção, NÃO mudada:** o status em pílula ("VIABILIDADE", `StatusPill`) e o cabeçalho de tabela (`Th`) seguem em
caixa alta porque a §24 do guia registra isso como decisão do vocabulário dos portais ("é a âncora visual do desenho de
referência"). Mudar é decisão do usuário (vale para todos os portais).
**Decidido em 29/11 ("corrigir"):** `StatusPill` e `Th` sem caixa alta no kit (`components/portal/PortalKit.tsx`,
`text-xs`), o que vale para todos os portais; o selo "Portal do Síndico" (`SindicoPortal.tsx`) também. Guia §24
atualizado. grep de `uppercase` nos arquivos dos portais da §24: 0.

### 11. Oportunidade descobrível e ação principal em destaque — ✅ feito (lote 2)

**O que muda:** `components/investor/portal/PortalOpportunities.tsx` — "Ver apresentação" acessível sem abrir a
linha (clique na linha / nome leva à apresentação; a setinha continua para o detalhe); dentro da linha aberta,
"Tenho interesse" em destaque e, no celular, as ações em coluna, largura cheia (sobra do item 3).

**Como sei que terminou:** teste: clicar no nome da oportunidade abre a apresentação sem expandir a linha; na linha
aberta, a 390 px, ações empilhadas (`flex-col`) e "Tenho interesse" primeiro. No navegador a 390 px em produção.

**Feito:** "Ver apresentação →" na célula do empreendimento, sem abrir a linha (clicar no resto da linha continua
abrindo o detalhe); na linha aberta, ações em coluna e largura cheia no celular, lado a lado do `sm` em diante;
"Tenho interesse" é o primeiro. Teste: `PortalOportunidadeTelaPropria.test.tsx` (item 11). Navegador a 390 px: item 30.

### 12. Motivo do "Tenho interesse" desligado visível — ✅ feito (lote 1)

**O que muda:** `PortalOpportunities.tsx:69` (`motivoDoValor`) — hoje o motivo só vai no `title` (passar o mouse;
no celular não existe). Passa a aparecer em texto ao lado/abaixo do campo de valor enquanto o botão estiver desligado
(regra do projeto: botão desligado sempre diz o motivo).

**Como sei que terminou:** teste: sem valor digitado, o texto do motivo está na tela (`getByText`), não só em
`title`; com valor válido, some e o botão liga.

**Feito:** o motivo vai em texto logo abaixo do campo e do botão. Teste:
`__tests__/components/PortalInvestidorPrimeiraImpressao.test.tsx` (item 12).

### 13. Jargão interno no lado do investidor — ✅ feito (lote 1)

**O que muda:** trocar por palavra comum, só no que o investidor vê: "motor" (`ImovibPainelDoInvestidor.tsx:247`,
"Composição do capital calculada pelo motor"), "versão congelada", "TMA" sem explicação, "p.p.a.m." (localizar —
provavelmente nos rótulos de sensibilidade), "Exposição máxima" → "Capital máximo necessário" (com explicação),
"cadastradas no empreendimento" no vazio do Espelho, "GED" se aparecer no portal. Telas do gestor
(`DataRoomPanel.tsx`, `OpportunityForm.tsx`, `OpportunitiesTab.tsx`) não mudam.

**Como sei que terminou:** teste/grep sobre `components/investor/portal/**`, `ApresentacaoDaOportunidade.tsx`,
`InvestmentSimulator.tsx` e o PDF do investidor sem "motor", "congelad", "p.p.a.m", "GED", "cadastradas no
empreendimento"; "TMA" só com a forma por extenso ao lado.

**Feito** (só na edição do investidor — `accent="portal"` / `edicao: 'investidor'`; o gestor e o PDF interno seguem
no vocabulário do Imovib):
- "Versão … · congelada em 16/11" → "· números fechados em 16/11" (`linhaDaVersao(versao, edicao)`); no PDF de
  versão já publicada, a capa congelada é corrigida na leitura (`subtituloDaCapaCongelada`);
- "Exposição máxima" → "Capital máximo aplicado" ("o máximo que o projeto exige, no mês 28");
- VPL: "quanto rende acima da taxa mínima de 12% a.a., em valor de hoje";
- "Composição do capital calculada pelo motor" → "Quanto vem de cada fonte de capital";
- sensibilidade: "p.p. a.a./a.m." → "ponto % ao ano/ao mês" (`UNIDADE_DA_VARIAVEL_POR_EXTENSO`);
- Espelho vazio: sem "cadastradas no empreendimento".
"GED" não aparece para o investidor (só no `DataRoomPanel` do gestor). Testes:
`PortalInvestidorPrimeiraImpressao.test.tsx` (item 13), `ImovibPainelDoInvestidor.test.tsx`,
`imovibRelatorioDoInvestidor.test.ts`, `ImovibNumerosCongelados.test.tsx`.

### 14. Comunicado mensal aponta para seção que não existe — ✅ feito (lote 1, PR #825; Edge publicada em 28/11)

**O que muda:** `components/investor/MonthlyReportTrigger.tsx:98` ("…está disponível na seção Documentos do seu
portal") e o texto equivalente da rotina `supabase/functions/investor-monthly-reports/index.ts` — apontar para onde o
relatório realmente está (ou levar um link/botão para ele no próprio comunicado).

**Como sei que terminou:** grep sem "seção Documentos do seu portal"; no portal, o comunicado leva ao relatório em
um clique (teste do comunicado com anexo).

**Feito:** conferido no banco (28/11) que o Tiago tem as abas `financeiro holdings opportunities comunicados
dashboard espelho fiscal` — nem "Documentos" nem "Relatórios": pelo texto antigo ele não tinha como chegar ao
relatório. Agora o título e o texto saem de `comunicadoDoRelatorioMensal` (`utils/relatorioMensalDoInvestidor.ts`,
o mesmo arquivo que a Edge já importa) e o comunicado ganha o botão "Abrir relatório" quando o investidor tem o
relatório daquele mês e organização (`relatorioDoComunicado`); os comunicados antigos têm o texto corrigido na
leitura (`corpoDoComunicado`). Teste: `PortalInvestidorPrimeiraImpressao.test.tsx` (item 14).
**Pendente:** a rotina do dia 1º (Edge `investor-monthly-reports`) só passa a gravar o texto novo depois do deploy da
função (`supabase functions deploy investor-monthly-reports`, que o usuário roda — memória do projeto).
**Publicada:** 28/11/2026, o usuário rodou o deploy da pasta da frente em origin/main (3acaa7b): "Deployed Functions
… investor-monthly-reports" (subiram `index.ts`, `utils/relatorioMensalDoInvestidor.ts`, `_shared/auth.ts`).

### 15. Comunicado mensal duplicado — ✅ feito (PR #831 + Edge publicada + dado apagado, 29/11)

**O que muda:** descobrir por que "Relatório Mensal — 05/2026" chegou ao Tiago duas vezes, de duas organizações
(`PortalAnnouncements.tsx:107` mostra a organização quando há várias). Hipóteses a conferir (não conferidas): o
investidor existe nas duas orgs e cada uma gerou o seu; o gatilho manual (`MonthlyReportTrigger`) e a rotina do dia 1º
gerando o mesmo mês. Se for código, corrigir na origem (um relatório por investidor e mês); se for dado, vai para 1.9.

**Achado no código (28/11, item 14):** o comunicado é gravado POR ORGANIZAÇÃO (`investor_announcements` sem
investidor), não por investidor — tanto no "Gerar Agora" quanto na rotina. Quem é investidor de duas orgs recebe um de
cada; e qualquer investidor da org lê "o seu relatório está disponível" mesmo sem relatório naquele mês. Desde o item
14, o botão só aparece para quem tem o relatório. Falta conferir no banco o caso do 05/2026.

**Como sei que terminou:** causa registrada aqui com a evidência (consulta ao banco); se código, teste que gerar o
mesmo mês duas vezes não cria dois comunicados.

**Causa (banco, 29/11):** NÃO foram duas empresas. Os dois "Relatório Mensal — 05/2026 disponível" são da MESMA
org (Alpa), criados em 07/06/2026 às 12:55:38 e 12:59:11 — o "Gerar Agora" rodou duas vezes; há também dois
`investor_reports` "Relatório Mensal — 05/2026" da Alpa, os dois com `investor_id` NULL (anteriores à Fase A2: o
portal já não os mostra a ninguém). O 06/2026 é da SPE do Garden. O botão não conferia nada; a rotina do dia 1º
pulava quem já tinha o relatório mas repetia o comunicado.
**Correção:** `oQueJaSaiuNoMes` em `utils/relatorioMensalDoInvestidor.ts` (quem já tem o relatório do mês e se o
comunicado já saiu), usada pelo botão e pela Edge: gerar de novo pula esses investidores e não repete o comunicado;
o botão diz quantos já tinham. Teste: `__tests__/relatorioMensalDoInvestidor.test.ts` (item 15).
**Pendente:** (a) deploy da Edge `investor-monthly-reports` (usuário); (b) dado antigo — um dos dois comunicados
05/2026 da Alpa (e os dois relatórios sem destinatário) só sai com autorização (escrita no banco).
**Fecho (29/11):** (a) Edge publicada pelo usuário com o código do PR #831 (merge bf478e7, produção conferida);
(b) com o "sim" do usuário, apagados o comunicado duplicado a4a8d0f6 e os relatórios sem destinatário f272e6b8 e
647a510e (cópia guardada antes de apagar). Sobra o comunicado 05/2026 f18e9ebb — sem relatório, não mostra botão;
apagar ou não é decisão do usuário. Os dois PDFs no storage não foram apagados.
**29/11, à noite:** com o "sim" e o "excluir" do usuário, apagados também o f18e9ebb (cópia guardada; sem confirmações
de leitura) e os dois PDFs do storage. Conferido no banco: 0 comunicado 05/2026 e 0 objeto dos dois arquivos.

### 16. Acompanhamento diz de quando são os dados — ✅ feito (PR #828 + SQL aplicado em 28/11)

**O que muda:** `components/investor/portal/PortalAcompanhamento.tsx` (+ `utils/acompanhamentoDoInvestidor.ts`) —
mostrar a data de referência do avanço físico e do custo realizado (última medição/lançamento), "dados de dd/mm/aaaa".

**Como sei que terminou:** teste: com realizado lido, o texto "dados de" + data aparece; sem data conhecida, não
inventa ("data não informada").

**28/11, ao começar:** `fn_investor_portal_get_acompanhamento` devolve obra, avanço, custo, entradas e vendas, sem
data nenhuma (`RealizadoDoInvestidor`). A data da última medição/lançamento precisa sair da função → migration, com
autorização. Fica junto com o item 7.

**Lote 2:** trecho B do mesmo SQL — `fn_oportunidade_acompanhamento` (a função interna que o link e a vista do
gestor chamam) devolve `movimento_ate` = último mês com entrada/saída conciliada (`fn_opura_obra_mensal`, a mesma
fonte do custo realizado). Na tela: "custo e entradas conciliados até 11/2026" (`mesDoMovimento`); sem o campo, a
frase sai sem data. A data do AVANÇO não existe: ver item 23. Teste: `PortalInvestidorPrimeiraImpressao.test.tsx`
(item 16). Conferido no banco: o Garden tem movimento em 10/2026 (R$ 61,65) e 11/2026 (R$ 1.500,00) = o R$ 1.562
da tela.

**SQL aplicado (28/11):** mesmo arquivo do item 7. Conferido: o Garden devolve `movimento_ate = 2026-11` → na tela,
"custo e entradas conciliados até 11/2026". O avanço físico não tem data de medição em lugar nenhum
(`manualRealPct` é gravado sem data pela tela do planejamento, pelo Diário e pela importação) — fica sem data.

### 17. Aviso de risco completo — 🔧 código (+ ⏳ texto aprovado pelo usuário/jurídico)

**O que muda:** aviso de risco no topo da apresentação da oportunidade e no PDF do investidor ("Baixar relatório"),
não só "Simulação, não promessa de rentabilidade" no rodapé do simulador. Texto provisório escrito no item; o final
depende do jurídico (item 5.8).

**Como sei que terminou:** teste: região "Aviso de risco" na Apresentação; o PDF do investidor contém o aviso
(teste do gerador). Texto final aprovado registrado em "Decisões".

**Feito (29/11, "De acordo"):** texto provisório em `constants/avisoDeRisco.ts` (quatro parágrafos: risco de perda,
números são estimativa fechada na data da versão, baixa liquidez, não é oferta pública nem recomendação). Na
Apresentação, logo depois da capa: a 1ª frase à vista e o resto em "Ler o aviso completo". No PDF do investidor, numa
caixa na capa (o PDF interno não leva). Teste: `__tests__/components/PortalInvestidorNomeEAviso.test.tsx`.
**Falta:** o jurídico aprovar o texto (item 5.8); trocar é só no arquivo.

### 18. Margem de segurança / ponto de equilíbrio — ✅ feito (29/11)

**O que muda:** a sensibilidade (`ImovibPainelDoInvestidor.tsx:256`) já mostra que, com preço de venda 10% menor, o
VPL vira –R$ 193 mil, sem explicar. Mostrar em uma frase quanto o preço pode cair (e o custo subir) antes do VPL
zerar. Investigar se dá para derivar dos números que a versão já congela (interpolação da sensibilidade) ou se o
cálculo tem de entrar no motor e numa versão nova.

**Como sei que terminou:** teste com os números do Garden: frase "o preço de venda pode cair até X% antes de o
projeto render menos que a taxa mínima", com X coerente com a sensibilidade (entre 0 e 10%).

**Feito (29/11):** não precisa de motor nem de versão nova. As barras do tornado congeladas na versão bastam: entre a
base e o lado que piora, o VPL é reta (Garden: preço +10% → +R$ 844.003; −10% → −R$ 844.002). `margemDeSeguranca`
(`utils/imovibSensibilidade.ts`) interpola SÓ dentro do choque; fora dele diz que aguenta. No cartão "Sensibilidade
do VPL": "O preço de venda pode cair cerca de 8,4% antes de o projeto render menos que a taxa mínima." e "Mesmo com o
custo da obra 10% maior, o projeto ainda rende acima da taxa mínima." (Garden). Teste:
`PortalInvestidorPrimeiraImpressao.test.tsx` (item 18). A avaliação citou −R$ 193 mil a −10%; a versão congelada diz
−R$ 137.034 (de onde veio o −193 mil não foi conferido).

### 19. Seção vazia não aparece para o investidor — ✅ feito (lote 1)

**O que muda:** `components/investor/portal/ListasDaVersao.tsx` (Riscos, Comparáveis, Due diligence: "O estudo não
registrou…") e o cartão Cenários de `ImovibPainelDoInvestidor.tsx:253` ("Nenhum cenário salvo nesta versão") — no
portal do investidor, seção sem conteúdo some (seção vazia diante do investidor é pior que ausente). A pré-visualização
do gestor continua mostrando o vazio, para ele saber o que falta.

**Como sei que terminou:** teste: versão sem riscos/comparáveis/cenários → no portal, nenhum "O estudo não
registrou" nem "Nenhum cenário salvo"; na pré-visualização do gestor, aparecem.

**Feito:** `ListasDaVersao` e `ImovibPainelDoInvestidor` ganharam `vazioVisivel`; o detalhe da oportunidade passa
`vazioVisivel={ehGestor}`. O gestor lê "O estudo não registrou riscos nesta versão. O investidor não vê esta seção
enquanto ela estiver vazia." Teste: `PortalInvestidorPrimeiraImpressao.test.tsx` (item 19).

### 20. Data Room com documento mais novo que a versão — ✅ feito (29/11)

**O que muda:** o único documento ("Individualização das matrículas", 24/11) é posterior à versão (16/11). Conferir se
isso confunde o investidor ou é o esperado (Data Room vive fora da versão congelada). Se for o esperado, mostrar a data
do documento sem sugerir que faz parte da versão; senão, decidir com o usuário.

**Como sei que terminou:** conclusão registrada aqui; se houver mudança de tela, teste correspondente.

**Conclusão (29/11):** é o esperado — o Data Room são documentos do GED compartilhados com a oportunidade, fora da
versão congelada do estudo. O que confundia era o rótulo: o documento dizia "Versão 1" ao lado da "Versão de
16/11/2026" do estudo, e o rodapé dizia "versão ativa do GED" (jargão, item 13). Para o investidor: "Revisão N",
"enviado em dd/mm/aaaa" e "a revisão mais recente liberada"; o gestor segue vendo "Versão N" e "GED". Teste:
`DataRoomPanelPortal.test.tsx` (itens 13 e 20).

### 21. Contato humano — ✅ feito (PR #848 + migration, 29/11)

**O que muda:** botão de contato na oportunidade (WhatsApp, agendar conversa/visita). Decidir: qual contato (do
gestor da oportunidade? da organização?), qual canal, e onde fica cadastrado. Depois, o botão na apresentação e na
linha aberta.

**Como sei que terminou:** decisão registrada; teste: com contato cadastrado, botão com link `https://wa.me/…` (ou o
canal decidido); sem contato, o botão não aparece.

**Decidido (29/11):** "Em cada oportunidade". **Feito:** coluna `investor_opportunities.contato_whatsapp` (migration
`aplicar_20271129991000_portal_investidor_contato_prazo_acessos.sql`), campo "WhatsApp do contato" em Oportunidades ›
Editar, e o botão "Falar no WhatsApp" na Apresentação e na linha aberta (`utils/contatoEPrazoDaOportunidade.ts`:
número brasileiro ganha o 55; vazio ou curto, sem botão). Teste:
`__tests__/components/PortalInvestidorContatoPrazoValidade.test.tsx`. **Fecho (29/11):** migration aplicada, PR #848
no ar (5c12f1d, produção conferida), WhatsApp do Garden cadastrado pelo usuário. O botão no link não foi visto em print
— coberto pelo teste.

### 22. Curva de vendas linear e vendendo depois do repasse — ✅ investigado (29/11): premissa do estudo → item 1

**O que muda:** a versão do Garden vende 1/36 do VGV por mês, sem pico de lançamento, e continua vendendo depois do
repasse no mês 29. O motor tem curva `lancamento` e `vso` (`utils/imovibCurvas.ts`, `utils/imovibMotor.ts:769`):
conferir se é só a escolha do estudo (dado → item 1) ou se o motor permite venda depois do repasse (código).

**Como sei que terminou:** causa registrada; se for motor, teste em `__tests__` do motor: nenhuma venda depois do
mês de repasse (ou a regra decidida).

**Causa (versão fa58dcfb, 29/11):** `sales_curve_type` vazio → o padrão `linear` (`constants/imovibDefaults.ts`);
vendas do mês 1 ao 36 (`sales_start_month` 1, `sales_duration_months` 36); obra do mês 6 ao 29
(`construction_start_month` 6, 24 meses) → chaves no 29 (`handoverMonth = início + duração − 1`). Vender estoque
pronto depois das chaves é premissa válida, não defeito do motor. Ajuste no estudo (item 1): escolher a curva
`lancamento` (ex.: 30% nos primeiros meses) ou `vso`, e o prazo de vendas que o usuário considera real.

### 23. Fase e custo realizado incoerentes — ✅ investigado (28–29/11): avanço corrigido; status → item 1.6

**O que muda:** status "Viabilidade", obra com 5,4% de avanço, custo realizado R$ 1.562 de R$ 7.518.000, e o estudo
põe a compra do terreno no mês 1. Conferir de onde vem cada número (`utils/acompanhamentoDoInvestidor.ts`): se o
custo realizado deixa de fora o terreno ou lançamentos de outra fonte, é código; se a obra ligada é errada, é dado
(1.6).

**Como sei que terminou:** origem de cada número registrada aqui; se código, teste do acompanhamento com o caso.

**28/11, achado (ao fazer o item 16):** o avanço "5,4%" e a fase "Fundação e Subsolo" NÃO são medição. São o
padrão fixo de `constants.ts` ("Portal Defaults": `obraProgress: 5.4`, `obraPhase: 'Fundação e Subsolo'`), gravado
em toda obra nova; nenhum código atualiza `obraProgress` (só o Portal do Cliente deixa editar a fase, por `prompt`).
No banco: as 25 obras com o campo têm 5.4 e "Fundação e Subsolo". O custo realizado (R$ 1.562) é real (lançamentos
conciliados de 10 e 11/2026). Proposta (trecho C do SQL, depende do ok do usuário): o portal do investidor deixa de
mostrar avanço e fase (vira "Avanço não informado") até existir avanço medido. O mesmo número falso aparece no
Portal do Cliente (RPCs de planejamento leem `obraProgress`) — fora deste plano, a registrar.

**Decisão do usuário (28/11):** "arrume o código do c para considerar medição". **Feito e aplicado** —
`aplicar_20271128999000_portal_investidor_avanco_medido.sql`:
- `fn_avanco_medido_da_obra(obra, org)` (interna, sem EXECUTE para anon/authenticated): acha o PLANEJAMENTO da obra
  (direto, ou o do ORCAMENTO filho — o caminho de `resolverPlanejamentoDoDiario`/`findChildProject`) e faz a MESMA
  conta de `indicadoresDePrazo().avancoFisicoPct`: `manualRealPct` de cada folha do orçamento ponderado por
  quantity × sinapiItem.price, órfãos fora. Calculada no banco para o investidor receber UM número (com o peso de cada
  item ele reconstruiria o custo de cada item a partir do custo total que já vê).
- `fn_oportunidade_acompanhamento` e `fn_oportunidade_obra_ao_vivo` usam esse avanço; a fase (padrão fixo) sai.
- **Prova de paridade:** o mesmo orçamento e cronograma, pelo `indicadoresDePrazo` em TypeScript e pela função do
  banco: Garden 23,8% = 23,8%; Igreja Divino Espírito Santo 9,0% = 9%. Só essas duas obras têm planejamento com
  medição; as demais ficam "Avanço não informado".
- O Garden passou de "5,4% · Fundação e Subsolo" (falso) a **23,8%** (medido no planejamento "Garden Cambuhy").
**Fica para depois:** o padrão `obraProgress: 5.4`/`obraPhase` de `constants.ts` continua sendo gravado em obra nova e
lido pelo Portal do Cliente — fora deste plano.

**Fecho (29/11):** custo realizado = real (conciliado); avanço = medido (23,8%); o status "Viabilidade" é o campo
`status` da oportunidade, digitado pelo gestor — com a obra em andamento, é dado a corrigir (item 1.6). O "terreno no
mês 1" do estudo × custo realizado baixo: o realizado é só o que foi conciliado na obra (R$ 1.561,65 em 10–11/2026);
se o terreno já foi pago, o lançamento não está conciliado nessa obra — conferir com o financeiro (item 1.6).

### 24. Unidades: versão × empreendimento — ✅ investigado (29/11): versão desatualizada → item 1.2

**O que muda:** a Apresentação lê unidades da versão (41) e o Acompanhamento lê do empreendimento (38). Mesmo após o
item 1, as duas fontes podem divergir de novo. Decidir a regra: o portal mostra uma fonte só, ou avisa a diferença.

**Como sei que terminou:** regra registrada; teste: versão e empreendimento com contagens diferentes → o portal segue
a regra.

**Causa (29/11):** a versão (16/11) congelou 41 unidades (`unit_instances`); o espelho do empreendimento tem HOJE 43
unidades, 38 vendáveis e 5 fora da venda. A Apresentação mostra a versão (congelada, de propósito) e o Acompanhamento
o espelho de hoje (realizado, de propósito). Regra proposta: manter — cada aba diz de onde vem; a diferença some com a
versão nova (item 1.2). Sem mudança de código.

### 25. Dois nomes: "Garden 01" e "Garden Cambuhy" — ✅ feito (PR #846 + migration, 29/11)

**O que muda:** o título da oportunidade e o nome do empreendimento aparecem misturados. Usuário decide o nome
comercial; se a regra for "o portal mostra sempre o título da oportunidade", trocar onde o nome do empreendimento
aparece.

**Como sei que terminou:** no link do investidor, um nome só em todas as abas.

**Decidido (29/11):** o título da oportunidade é nome interno; o investidor lê o nome do Empreendimento, sozinho.
**Feito:** `utils/nomeParaOInvestidor.ts` — nome do empreendimento ligado ao estudo, sem o código na frente
("011 - Garden Cambuhy" → "Garden Cambuhy"); sem empreendimento, o título. Usado na lista e no detalhe das
oportunidades, na capa e no simulador do portal (e no "Ver" do gestor, a mesma tela). A gestão (Oportunidades) segue o
título, agora rotulado "Título (nome interno)", e o formulário mostra "Nome no portal". O link lê o nome pela vitrine:
migration `aplicar_20271129990000_portal_investidor_nome_do_empreendimento.sql` (a `fn_oportunidade_na_vitrine`
devolve `empreendimento_nome`/`empreendimento_codigo` em `local`). Sem a migration aplicada, o link segue mostrando o
título (não quebra). O PDF já usava o nome do estudo ("Garden Cambuhy").
**Fecho (29/11):** migration aplicada com o "Sim, aplicar" do usuário; no print do link do Tiago a lista mostra
"Garden Cambuhy". Detalhe, capa e simulador usam a mesma função (teste `PortalInvestidorNomeEAviso.test.tsx`).

### 26. Link do investidor: validade e registro de acesso — ✅ feito (PR #848 + teste da entrada, 29/11)

**O que muda:** `investor_portal_tokens` já tem `expires_at` e `last_used_at` (`services/investorPortalTokenService.ts`).
Decidir: prazo padrão do link de captação, se o investidor vê a validade, e se cada abertura fica registrada (hoje só
o último uso). Depois: validade visível no portal e registro de acessos (migration com autorização).

**Como sei que terminou:** decisão registrada; teste: link vencido é recusado com mensagem clara; abrir o link grava
um registro de acesso (conferido no banco).

**29/11:** "de acordo" — validade visível no portal e registro de cada abertura (migration, com autorização). Prazo
padrão: "90 dias" — é o que o banco já faz (`expires_at` default e `investor_portal_generate_token`), sem mudança.
**Feito:** `investor_portal_get_data` devolve `expires_at` ("Acesso pelo seu link pessoal · válido até dd/mm/aaaa";
no login por e-mail não aparece); vencido devolve `reason: 'expired'` e a tela diz "Este link venceu em dd/mm/aaaa —
peça um novo link a quem enviou este"; cada abertura válida grava uma linha em `investor_portal_acessos` (RLS: lê só
quem gerencia os links da org, a mesma regra de `investor_portal_tokens`; ninguém escreve pelo cliente). Em
Organização › Investidores › link do portal: "Aberturas do link" (as últimas 20).
**29/11:** migration aplicada e PR #848 no ar. Conferido no banco: duas aberturas do link do Tiago registradas (16:18 e
16:35); no print do usuário, "válido até 08/02/2027". **Falta:** o critério "link vencido é recusado com mensagem
clara" — a RPC devolve `reason: 'expired'` e a tela tem a mensagem, mas não há teste da tela nem conferência com um
link vencido.
**Fecho (29/11):** a entrada do link saiu do `App.tsx` para `components/investor/portal/InvestorPortalTokenGate.tsx`
(sem mudar comportamento) e ganhou teste (`__tests__/components/InvestorPortalTokenGate.test.tsx`): vencido → "Este
link venceu em 20/11/2026"; revogado → "Link inválido ou expirado", sem data; válido → a casca recebe a validade;
login por e-mail → sem validade, com "Sair". Prova contrária: sem o ramo do vencido, o teste falha (1 de 4).

### 27. Seções novas de captação — ✅ decidido (29/11): viraram os itens 31–34

**O que muda:** o que a avaliação apontou e o portal não tem lugar: termos da oferta (item 5, 1–7), calendário de
aportes do investidor a partir da curva de exposição, governança, quadro de tipologias e memorial, mapa e entorno,
premissas explícitas, orçamento por etapa e cronograma físico-financeiro, "quem constrói". Usuário escolhe quais e a
ordem; cada uma vira item (ou plano próprio, se grande).

**Como sei que terminou:** lista escolhida registrada em "Decisões"; cada seção escolhida tem item com critério.

**29/11:** "de acordo" com o caminho (lugar novo no Portal; onde se cadastra, por seção). Escolhidas, nesta ordem:
Termos da oferta, Calendário de aportes, Premissas e cronograma, Produto e quem constrói → itens 31 a 34, cada um com
plano próprio. Este item fecha quando os quatro existirem com critério (existem desde 29/11).

### 28. Prazo da captação e quanto já foi captado — 🔧 prazo no ar (PR #848); ⏳ SPE do Garden

**O que muda:** a barra de captação só aparece quando há SPE ligada (`o.captacaoReal.comSpe`); o Garden tem
`spe_entity_id` NULL. Decidir: ligar a SPE do Garden (dado) e se a oportunidade ganha data-limite de captação
(campo novo).

**Como sei que terminou:** no link do investidor, "Captação: R$ X de R$ Y" e o prazo, quando decididos.

**29/11:** "de acordo" — a SPE entra em Oportunidades › Editar › "SPE da captação" (o campo já existe); o prazo vira
campo novo na oportunidade (migration). **Feito:** coluna `investor_opportunities.captacao_ate`, campo "Captação até"
em Oportunidades › Editar, e "Captação até dd/mm/aaaa" na seção Captação da Apresentação (a seção aparece com meta ou
com prazo). **Achado:** não existe nenhuma SPE cadastrada (`spe_entities` vazia, conferido em 29/11) — a barra "R$ X
de R$ Y" depende de cadastrar a SPE do Garden (Investidor › SPEs) e escolhê-la na oportunidade. **Falta:** aplicar a
migration, merge, cadastrar a SPE e o prazo do Garden.
**29/11:** migration aplicada, PR #848 no ar, "Captação até 30/12/2026" cadastrado pelo usuário. **Falta:** cadastrar a
SPE do Garden (Investidor › SPEs) e escolhê-la em Oportunidades › Editar › "SPE da captação" — sem isso não há barra
"R$ X de R$ Y".

### 29. Tour e galeria pelo papel da mídia — fora deste plano (sessão do tour)

**O que muda:** a vitrine pega o vídeo do passeio (PASSEIO, mp4) como capa e mostra AMBIENTE + MAQUETE repetidos (34
imagens no Garden). Combinado em 28/11: a sessão do tour faz a aprovação antes de publicar e o filtro por papel.

**Como sei que terminou:** conferido no link do investidor: capa é imagem, galeria sem repetidas. Se a sessão do tour
não cobrir, volta para cá como item de código.

### 30. Conferir o que a avaliação não testou — 🔧 verificação

**O que muda:** nada de código de saída. Conferir em produção: "Baixar relatório (PDF)" (abre e mostra os números da
versão), envio do "Tenho interesse" (com investidor de teste — grava no banco, combinar antes), login por e-mail,
console sem erro desde o carregamento.

**Como sei que terminou:** cada uma das quatro com resultado registrado aqui; o que falhar vira item.

**Andamento (29/11):**
- ✅ Link do Tiago (telas + "Baixar relatório (PDF)") — conferido pelo usuário ("1. feito").
- ⏳ "Tenho interesse" com investidor de teste e login por e-mail — o usuário faz ("2 e 3 eu vou fazer").
- ⏳ Console desde o carregamento no link — não conferido por mim (o token do investidor não fica comigo).
- **Achado: "Configurar abas visíveis do investidor" não funcionava** (usuário, 29/11). Gravar sempre gravou — o
  banco batia com o painel. Duas causas: (1) o modal central tinha 1.073 px numa tela de 911 e não rolava → painel
  lateral com rolagem, igual ao do Portal do Cliente (PR #833; nome da aba inteiro, PR #835); (2) a regra do item 4
  ESCONDIA as abas da carteira de quem não investiu, por cima da marcação ("Marquei todos e só aparecem simulador,
  oportunidades, documentos, comunicados e relatórios") → aba marcada aparece; sem carteira só abre em
  Oportunidades (PR #838, 95f7227, no ar desde 7382b6b). ✅ Confirmado no print de 29/11: o link mostra exatamente
  as abas marcadas hoje (Resumo, Oportunidades, Comunicados — conferido no banco).

### 31. Seção "Termos da oferta" no portal — ⏳ plano próprio (1ª das seções do item 27)

**O que muda:** seção nova na apresentação da oportunidade com os termos do item 5 (1–7): instrumento, % do lucro por
real aportado, chamadas de capital, distribuição do resultado, co-investimento, garantias, saída e tributação. Antes
do código, o plano próprio decide onde cada termo é cadastrado (oportunidade ou estudo) — e depende das respostas do
item 5.

**Como sei que terminou:** plano próprio em `docs/planos/` com o pedido; no link do investidor, a seção com os termos
do Garden preenchidos; sem termo cadastrado, a seção não aparece (item 19).

### 32. Seção "Calendário de aportes" — ✅ feito (29/11, plano `2026-11-29-portal-investidor-calendario-de-aportes.md`)

**O que muda:** quando e quanto o investidor aporta, a partir da curva de exposição da versão do estudo (já congelada
no snapshot), proporcional ao aporte pretendido.

**Como sei que terminou:** plano próprio; teste: aporte de R$ X numa versão com exposição conhecida → parcelas por mês
que somam X; no link, a seção do Garden.

**Feito (29/11):** regra "Seguir a curva" (decisão do usuário). "Ver o calendário de aportes" dentro do simulador
(apresentação e aba Simulador, no link e no "Ver" do gestor): uma linha por mês com parcela e o total. Garden, R$
500.000: Mês 1 R$ 272.521,54 … último no mês 28, soma exata. A vitrine leva a curva (migration
`aplicar_20271129992000_portal_investidor_curva_na_vitrine.sql`, aplicada com o "sim"; 36 meses conferidos no banco).
Testes: `calendarioDeAportes.test.ts`, `SimuladorCalendarioDeAportes.test.tsx`, `oportunidadeCurvaDoGestor.test.ts`.
O calendário no link do Tiago ainda não foi visto em tela.

### 33. Seção "Premissas e cronograma" — ✅ feito (29/11, plano `2026-11-29-portal-investidor-premissas-orcamento-fluxo.md`)

**O que muda:** premissas explícitas do estudo, orçamento por etapa e cronograma físico-financeiro, lidos da versão
publicada (nada digitado de novo).

**Como sei que terminou:** plano próprio; no link, as premissas, o orçamento por etapa e o cronograma do Garden iguais
aos da versão publicada.

**Feito (29/11):** o cronograma já aparecia (curva de caixa e "Cronograma e vendas"). Novo cartão "Premissas,
orçamento e fluxo" no fim da aba Viabilidade, só com números congelados: premissas (a seção da edição do investidor,
55 linhas no Garden, recolhida), fluxo de caixa anual e orçamento por etapa. O orçamento passou a ser congelado nas
versões novas (`graficos.orcamento`): a versão atual do Garden (16/11) não tem; aparece na versão nova (item 1).
Decisão minha, registrada no plano próprio: não rodar o motor no portal (regra dos números congelados, Fase 6 do
plano 2026-11-15). Falta o usuário ver no link.

### 34. Seção "Produto e quem constrói" — ✅ feito (29/11, plano `2026-11-29-portal-investidor-produto-e-quem-constroi.md`)

**O que muda:** quadro de tipologias e memorial, mapa e entorno, governança e "quem constrói" (a incorporadora e a
construtora), lidos do Empreendimento e da Organização.

**Como sei que terminou:** plano próprio; no link, a seção do Garden com tipologias, mapa e quem constrói; sem dado,
a parte some.

**29/11:** "Tipologias" (da versão congelada) e "Localização e quem constrói" (endereço + "Ver no mapa",
incorporadora e construtora do Empreendimento) na Apresentação. **Fecho (29/11):** PR #862 no ar; migration `aplicar_20271129993000` aplicada com o "Autorizado" do usuário (vitrine
do Garden com o endereço, conferido no banco). Respostas do usuário: Construtora e Incorporadora "Feito" (no banco: a
incorporadora "Alpa Construtora e Incorporadora"; a **construtora segue vazia** — só a linha da incorporadora aparece);
coordenada "Não precisa neste momento" (o mapa vai pelo endereço); distâncias e equipe "Excluir isto. Sem
necessidade" → "Tirar do app": saíram do formulário de Oportunidades, da Apresentação e da leitura (as colunas do banco
ficam, vazias — nenhuma oportunidade usava). **Fica com o usuário:** memorial e governança (sem campo) e as 26
unidades da Torre B "Sem tipologia" na versão de 16/11 (item 1.2).

## Ordem proposta

1. **Primeira impressão (código, sem depender de você):** lote 1 = 8, 9, 10, 12, 13, 14, 19 ✅; lote 2 = 6 (sem a
   frase, se ela ainda não tiver fonte) e 11; com migration autorizada: 7 e 16.
2. **Investigar e registrar a causa:** 15, 23, 22, 24, 18, 20.
3. **Com as suas respostas:** 1, 5, 25 ✅, 21 ✅, 26, 28, 17 (texto final), 27 ✅ → 31, 32, 33, 34 (nessa ordem).
4. **Por último:** 30, já com a versão nova publicada. (Em 29/11: 1 de 4 conferido; ver o item.)

## Verificação

Ponta a ponta no link do investidor (computador e 390 px), depois de cada lote publicado: abrir como prospect,
conferir capa, marca, ausência de caixa alta/jargão/seção vazia, abrir a apresentação sem expandir a linha, ver o
motivo do botão desligado; rodar `bash scripts/check-ui-standard.sh` nos arquivos tocados e a suíte dos testes
citados nos itens.
