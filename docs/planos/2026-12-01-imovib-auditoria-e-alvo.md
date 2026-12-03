# Imovib — Auditoria do estudo + Calcular pelo alvo

## Pedido original

> No funcionalidade no imovib chamada auditoria.
> O auditor avalia todo o imovib e retorna uma tela com o que falta preencher, o que está com valor errado ou discrepante
>
> No painel resumo temos alguns indicadores
> Vgv, vpl, tir, margem líquida, lucro líquido, payback.
>
> Analise como eles se correlacionam de forma que o usuário possa definir uma deles para o sistema calcular.
>
> Por exemplo, o usuário define o valor do tir e o sistema sugere o que pode ser alterado para chegar a esse valor. Da mesma maneira paga os demais indicadores
>
> Faça um plano

Sessão 3bc02eac · 01/12/2026. Plano aprovado no plan mode no mesmo dia.

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 01/12 | Como o auditor avalia? | **Regras do app + parecer por IA** por cima (IA recebe os achados e os números-resumo, não o estudo cru) |
| 01/12 | "Calcular pelo alvo" faz o quê com a sugestão? | **Sugere e leva à tela** que edita o valor — nada é gravado pela gaveta (§18.1, uma operação um lugar) |
| 01/12 | Onde fica a Auditoria e em que ordem? | **Aba nova** logo depois do Resumo Executivo; **Auditoria primeiro** (Entrega 1), depois o parecer da IA (Entrega 2) e o alvo (Entrega 3) |

## Decisões de implementação (registradas ao fazer)

- **A tela segue o guia §36 (fila de exceções), não `StandardTable`.** Os achados são de naturezas diferentes
  (campo vazio, soma errada, preço fora do mercado, risco sem tratamento), cada um com frase própria e o atalho
  para o lugar que corrige — numa tabela, "Valor" ficaria vazio na metade das linhas. Desenho copiado da fila da
  Diretoria (`components/diretoria/VisaoFila.tsx`): separador por gravidade, bolinha com o nome em `sr-only`.
- **Curva de vendas personalizada que não soma 100% NÃO é achado.** A tela diz que "o sistema normaliza para 100%"
  — peso relativo é o desenho, não erro (o levantamento tinha apontado como lacuna).
- **VSO × referência só com curva VSO.** Nas outras curvas a velocidade sobre o estoque não é constante (a linear
  vende 100% do resto no último mês), então não há número honesto para comparar.
- **Risco alto em aberto é "Resultado", não "Falta preencher".** Não é campo vazio: é decisão pendente (mitigar,
  aceitar, encerrar). O botão dos achados de resultado diz "Ver em", não "Corrigir em".
- **CNPJ da SPE ficou fora:** `spe_cnpj` do estudo não é editado em tela nenhuma (a SPE mora na organização do
  empreendimento, plano 2026-11-30-spe-e-a-organizacao-do-empreendimento) — não há lugar para mandar corrigir.

## Como os indicadores se relacionam (base da Entrega 3)

| Indicador | Como sai do motor | Depende de prazo? | Alavancas que mexem |
|---|---|---|---|
| VGV | Σ área vendável × preço/m² das torres (ou preço das unidades do espelho) | não | só o preço |
| Lucro líquido | Σ caixa do acionista | pouco (índices, juros) | preço, custo, terreno, distrato, juros |
| Margem líquida | lucro ÷ VGV | pouco | preço mexe nas duas partes; custo e terreno só no lucro |
| VPL | Σ caixa descontado à TMA | sim | todas, inclusive prazos e % na entrega das chaves |
| TIR | taxa com VPL = 0 — "TIR ≥ x" ⇔ "VPL à taxa x ≥ 0" | sim | as do VPL |
| Payback | 1º mês com acumulado ≥ 0 (inteiro, degraus) | sim | % na entrega, sinal/obra, prazos |
| Exposição máxima | o fundo do caixa acumulado (teto: quanto menor, melhor) | sim | % na entrega, financiamento à produção, prazos, custo |
| Retorno sobre o capital | lucro ÷ exposição máxima | sim | todas — preço e custo no lucro; recebimento e financiamento na exposição |
| Múltiplo do capital | entradas ÷ saídas de caixa | sim | todas |

TIR = TMA é o mesmo que VPL = 0 (já existe em Pontos de equilíbrio). Alvo de TIR sai barato: VPL = 0 com a taxa de
desconto = alvo, sem calcular TIR a cada tentativa. A TMA não é alavanca (baixar a régua não melhora o projeto).

## Plano

### Entrega 1 — Aba Auditoria (regras) — 9 de 9

1. ✅ **`utils/imovibAuditoria.ts` (novo)** — `auditarEstudo(dados)`: avisos do motor (classificados, o motor segue
   dono da mensagem), premissas-chave no padrão, premissas sem fonte, comparáveis (existência, preço ±15%, VSO),
   custo × CUB + 25% (±25%), terreno/obra sobre o VGV, due diligence, riscos, sócios, Estudo × Comercial, versão
   publicada desatualizada, critérios do parecer. Leitura que falha vira achado.
   *Pronto quando:* `__tests__/imovibAuditoria.test.ts` (15 testes, cada regra dispara e não dispara) verde. ✅
2. ✅ **`constants/imovibAuditoria.ts` (novo)** — todos os limites num lugar, com a origem.
3. ✅ **`hooks/useAuditoriaDoImovib.ts` (novo)** — lê as listas com os mesmos serviços das abas; relê ao voltar
   para a Auditoria ou o Resumo. *Pronto quando:* erro síncrono de uma leitura não deixa outra rejeitar sem
   tratamento (pego no teste do detalhe: 4 "Unhandled Rejection" → 0). ✅
4. ✅ **`utils/imovibSocios.ts`** — `avisosDasParticipacoes` extraído de `resultadoPorSocio` (mesma conta nos dois).
5. ✅ **`components/ImovibCubReferencia.tsx`** — `referenciaDeCubDoEstudo(study)`: as hipóteses padrão da tela
   (UF do terreno, padrão pela subclassificação, +25%) fora dela.
6. ✅ **Navegação até a sub-aba** — `ImovibSubAba`/`IrParaImovib` em `utils/imovibMotor.ts`; Orçamento e Capital
   aceitam o pedido de sub-aba (`{sub, n}`, o padrão de Premissas); `irPara` do detalhe roteia todas; os avisos do
   motor de Orçamento/Receitas/Capital passam a apontar a sub-aba certa; rótulos em `constants/imovibNavegacao.ts`
   (saíram do banner). *Pronto quando:* tsc verde e o "Corrigir em …" mostra "Aba › Sub-aba". ✅
7. ✅ **`components/ImovibAuditoriaTab.tsx` (novo)** — fila §36, filtro de Tipo (§5.4, persistido), reler,
   carregando, vazio. *Pronto quando:* `check-ui-standard.sh` exit 0 e conferido no navegador com o Garden real. ✅
8. ✅ **`components/ImovibDetailView.tsx`** — aba "Auditoria" depois do Resumo, contador (vermelho com trava).
9. ✅ **`components/ImovibExecutiveSummary.tsx`** — linha-atalho só leitura "Auditoria: N impedem a decisão, M para
   conferir" (abre a aba).

**Conferência no caso real (Garden, versão 8 + listas do banco, 01/12):** 12 achados — 5 riscos altos em aberto
(os mesmos que travam o Comitê), distrato parcial, 15,78% do VGV em estoque no fim da curva, 30 premissas no
padrão, 56 sem fonte, TIR 1,43% × 12%, margem 1,06% × 15%, VPL −R$ 1,57 mi. Preço dentro de ±15% dos 9
comparáveis. CUB e Estudo × Comercial não entraram nessa conferência (precisam de sessão logada).

### Entrega 2 — Parecer da IA sobre a auditoria — 4 de 5 (no ar pelo #904; falta a chave da IA no Supabase — decisão do usuário: ligar mais para frente)

Pedido de 01/12/2026 (mesma sessão), depois da Entrega 1 no ar (#900): "sim" (seguir para o parecer da IA).

1. ✅ **`supabase/functions/imovib-auditoria-ia/index.ts` (nova)** — molde da `doc-gen-ia` (SDK `npm:@anthropic-ai/sdk`,
   `claude-opus-5-5`, effort `medium`, saída estruturada, `fallbacks: 'default'`) + cota da `read-matricula`.
   Portão: `exigirMembro`; estudo da MESMA organização; recusa 409 se OUTRA pessoa edita uma versão (a gravação
   seria barrada depois da chamada paga); cota antes da chamada; grava em `imovib_studies.auditoria_ia` com o JWT
   do usuário (RLS + trava valem). Gravação recusada devolve o parecer com `gravado: false` (a chamada já foi paga).
2. ✅ **Migration `aplicar_20271201900000_imovib_auditoria_ia.sql` (aplicada 01/12)** — coluna `auditoria_ia`;
   `imovib_auditoria_ia_uso` (RLS sem policy, sem privilégio); `_imovib_auditoria_ia_cota` (40/usuário/dia,
   150/org/dia; só `service_role`); `fn_investor_portal_get_versao` recriada com `auditoria_ia` entre as chaves
   internas (corpo conferido igual ao do banco antes), REVOKE/GRANT repetidos.
   *Conferido no banco:* coluna jsonb; tabela com RLS e zero grants para anon/authenticated; ACL da cota
   `{postgres, service_role}`; ACL do portal inalterada; a função tira `auditoria_ia`. ✅
3. ✅ **O parecer é interno** — `CHAVES_INTERNAS_DO_ESTUDO` ganhou `auditoria_ia` (prévia do gestor e o teste que
   compara a lista com o SQL do portal).
4. ✅ **Tela** — `utils/imovibParecerIa.ts` (entrada que a IA lê + assinatura SHA-256, a mesma conta da Edge),
   `imovibService.gerarParecerDaAuditoria`, `components/ImovibParecerDaIaCard.tsx` ACIMA da fila (§6.14): botão com
   motivo quando desligado, aviso "o estudo mudou desde este parecer", pontos com prioridade em texto colorido (§8),
   "Observações da IA (fora das regras)". *Pronto quando:* `imovibParecerIa.test.ts` (6) e
   `ImovibParecerDaIa.test.tsx` (6) verdes, tsc e `check-ui-standard.sh` exit 0. ✅
5. ⏳ **Publicar a Edge e provar** — feito em parte em 01/12/2026:
   - ✅ Edge publicada pelo usuário (`npx supabase functions deploy imovib-auditoria-ia`; o deploy de função é
     barrado para o agente). Sonda sem Authorization → **401**; com a chave anon e sem usuário → **401 "Token inválido"**.
   - ✅ Front no ar (#904, `conferir-producao.sh "Parecer da IA"` = domínio serve origin/main bc6edee).
   - ⏳ **Parecer real no Garden.** O 1º clique em produção respondeu `IA_NAO_CONFIGURADA` — **o projeto Supabase não
     tem o segredo `ANTHROPIC_API_KEY`**. A Edge recusa ANTES da cota e da chamada paga: nada foi gasto. A tela mostra
     o aviso em âmbar ("IA não configurada: falta a chave…"), não erro. **Decisão do usuário (01/12): ligar a chave
     mais para frente.** Para ligar (o usuário roda, no PowerShell — a chave nunca passa pelo agente):
     ```powershell
     cd C:\D\ORÇACLOUD\orçacloud-saas
     npx supabase secrets set ANTHROPIC_API_KEY=<chave da Anthropic>
     ```
     Não precisa republicar a Edge (segredo vale na próxima chamada). Depois: Imovib › Garden Cambuhy › Auditoria ›
     "Gerar parecer" → o card mostra texto, pontos e observações; conferir no banco `imovib_studies.auditoria_ia`
     preenchido e uma linha em `imovib_auditoria_ia_uso`.
   - ⚠️ As Edges `read-matricula` (leitura de matrícula) e `doc-gen-ia` (assistente dos ofícios) leem o MESMO segredo:
     enquanto ele não existir, elas também respondem "IA não configurada" (não conferido nelas, só deduzido do código).

### Entrega 3 — Calcular pelo alvo — 5 de 5

Pedido de 01/12/2026 (mesma sessão): o usuário perguntou se esta parte "não foi feita ou não foi bem entendida" —
resposta: entendida e ainda não feita (era a Entrega 3, depois da Auditoria por escolha dele); "sim" para começar.

1. ✅ **`utils/imovibAlvo.ts` (novo)** — `sugestoesParaAlvo(study, indicador, alvo, referencias)`: uma linha por
   alavanca que mexe no indicador (VGV só preço; margem e lucro sem prazos nem % nas chaves), com a mudança, o valor
   hoje → com a mudança, os seis indicadores depois, alerta (preço fora da média dos comparáveis, custo longe do CUB —
   os limites da Auditoria — ou no limite da faixa) e onde editar; ordenadas pelo menor esforço (|δ| ÷ faixa).
   "Chegar ao alvo" = indicador ≥ alvo (payback ≤ alvo). Sem solução: "Não chega lá entre X e Y" + o ponto mais
   perto, marcado "(o mais perto)".
2. ✅ **Busca** — `resolverAlavanca`: varre a faixa (inteiros nos meses, 24 trechos nas contínuas) e refina por
   bissecção a fronteira mais perto de zero, devolvendo o ponto do lado bom (serve ao payback, que anda em degraus).
   TIR pelo VPL descontado ao alvo (a TMA só entra no desconto — `imovibMotor`); sem solução na TIR, o "mais perto"
   se mede pela TIR real (fluxo com mais de uma troca de sinal faz o VPL e a TIR discordarem — visto no Garden).
   **Decisão ao fazer:** `utils/imovibEquilibrio.ts` NÃO passou a usar esta busca — a dele procura sem limite de
   faixa (terreno máximo dobra o passo até achar) e devolve o ponto médio; forçar as duas numa só pioraria as duas.
   Os testes provam que dão o mesmo resultado (VPL zero pelo preço = `precoMinimo`; pelo custo = `custoMaximoDeObra`).
3. ✅ **Alavanca "% recebido na entrega das chaves"** — `aplicarEntregaDasChaves` (o que sai das chaves vai para as
   mensais, perfil segue em 100%). **Decisão ao fazer:** fica SÓ no cálculo pelo alvo, não em `VariavelDoEstudo` —
   aquela lista alimenta cenários gravados no banco, Monte Carlo, grade cruzada, tornado e o simulador do portal.
   `FAIXA` do estresse → `IMOVIB_FAIXA_DAS_VARIAVEIS` (`constants/imovibDefaults.ts`), uma faixa para os dois.
4. ✅ **Tela** — botão "Calcular pelo alvo" no cabeçalho do Painel de Viabilidade (fora da área do PDF) →
   `components/ImovibCalcularPeloAlvoSheet.tsx` (`Sheet` 4xl, tabela §6.9): indicador + valor (abre com o de hoje),
   "Calcular" com motivo quando desligado, "Ir para" fecha o painel e abre a aba/sub-aba que edita. Não grava nada.
   Referências (média dos comparáveis, CUB) vêm do `useAuditoriaDoImovib` (as mesmas leituras da Auditoria).
5. ✅ **Testes e prova** — `__tests__/imovibAlvo.test.ts` (23: cada indicador × alavanca aplicada e recalculada chega
   ao alvo e 3% menos de mudança não chega; = Pontos de equilíbrio; TIR = TMA ⇔ VPL zero; chaves somam 100; sem
   solução; ordem; alerta; tempo) e `__tests__/components/ImovibCalcularPeloAlvo.test.tsx` (5). **Garden real**
   (snapshot da versão 8, harness): TIR 12% → preço +10,2% ou custo de obra −11,6% ou prazo de vendas +18 meses
   (vende o estoque que a curva deixava); terreno, prazo da obra, % nas chaves e juros não chegam na faixa.
   Payback no mês 30 → preço +6% ou custo −6,8%. Tempo: 168–296 ms para as 7 alavancas da TIR.

### Depois da Entrega 3 — atalho na Auditoria (#908) e mais três indicadores (02/12)

- **#908:** botão "Calcular pelo alvo" no topo da aba Auditoria; critério não atendido abre o painel já no indicador e
  com o mínimo exigido.
- **Pedido do usuário (02/12): "implemente esse indicador" (exposição máxima) e avaliar os que faltam.** Entraram os
  três cartões do Resumo que o painel não perseguia: **exposição máxima de caixa** (teto — o critério do parecer
  agora tem atalho), **retorno sobre o capital** e **múltiplo do capital** (estes dois só como coluna quando são o
  alvo). Alavanca nova **financiamento à produção** (`funding_debt_percent`, teto 80% da obra) — a que mais mexe na
  exposição. **Alavanca inerte some** (juros sem financiamento, payback parado num degrau): a linha só diria
  "não chega lá".
- **Ficaram de fora, de propósito:** payback descontado e TIR modificada (variações do payback e da TIR, que já são
  alvo); margem sobre o custo (anda junto com a margem sobre o VGV); mês da exposição máxima (consequência, não meta);
  terreno/VGV e obra/VGV (são premissas, não resultado).

### Depois do alvo — o que entrou de 02 a 03/12 (todos no ar)

- **#912:** "Calcular pelo alvo" com a coluna do indicador-alvo primeiro e o "Ir para" dentro da célula.
- **#915 — Receitas › Preço e VGV:** modo do VGV Completo/Simplificado (unidades à venda × preço médio por unidade);
  o preço/m² da torre se edita só em Receitas.
- **#919 / #924 / #927 — aba Fórmulas:** a conta de cada indicador com as variáveis editáveis ali mesmo (exceção ao
  §18.1 pedida pelo usuário) e o atalho "Editar em …"; mapa único campo → tela `ONDE_SE_EDITA`, que a Auditoria
  também lê; sub-abas Receita · Custos · Lucro e caixa · Indicadores; ROI, custo total/m², índice de lucratividade,
  TIRM e VPL/TIR do projeto.
- **#931 — um nome, um número:** ROI = lucro ÷ custo total; lucro ÷ exposição = "Retorno sobre o capital" no Imovib,
  na oportunidade e no painel do investidor.
- **#932 / #933 — auditoria das fórmulas:** erros de conta e telas que divergiam (sem exposição = sem TIR, dívida não
  libera depois da quitação, juros abatem IRPJ/CSLL no lucro real, Estática = DRE do fluxo, exposição exibida
  positiva, oportunidade com o custo total da versão — migration `aplicar_20271203900000`); depois, adicional de IRPJ
  no presumido, unidades congeladas na versão, rubrica negativa sobre o VGV e painel do investidor sem TIR.

### Pendências (conferidas em 03/12/2026)

1. ⏳ **Congelar uma versão nova do Garden e escolhê-la na oportunidade** — ação do usuário (combinado em 03/12).
   Hoje a oportunidade aponta para a versão de 02/12 (`99df0eb1…`): já tem o custo total, mas é anterior ao #932/#933
   (sem as unidades congeladas e com a conta antiga do imposto). A Auditoria já avisa a diferença.
2. ⏳ **Chave da IA** (`ANTHROPIC_API_KEY` no Supabase) para o parecer da Auditoria — decisão do usuário: ligar mais
   para frente (passo a passo no item 5 da Entrega 2).
3. ⏳ **Vendas e permutas do Garden no Comercial** — ação do usuário; depois, sincronizar o espelho em
   Acompanhamento › "Unidades: estudo × Comercial" (o espelho do estudo não recebe o Comercial sozinho).
4. 💬 **Oferta sem resposta:** frases da régua (margem 15–25%) também no Resumo do Imovib, como na Viabilidade da
   oportunidade. Não começar sem o "sim".
5. ⚠️ **Teste instável** `__tests__/components/InvestorDashboardSair.test.tsx:74` (título da aba do Portal do
   Investidor) segue sem correção desde 29/11; o dono é a frente do Portal do Investidor. Quando falhar no CI:
   rodar de novo só os jobs que falharam.
6. ✅ Riscos "Só uso interno" do Garden marcados (SPE da captação, registro da incorporação e mais três) — saem do
   portal a partir da versão que o item 1 publicar.
