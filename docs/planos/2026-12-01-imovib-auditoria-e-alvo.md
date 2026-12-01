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

### Entrega 3 — Calcular pelo alvo — 0 de 5

1. ⏳ `utils/imovibAlvo.ts`: `sugestoesParaAlvo(study, indicador, alvo)` — uma linha por alavanca (δ, valor atual →
   novo, os 6 indicadores depois, plausibilidade pelas regras de discrepância da Entrega 1, onde edita), ordenada
   por esforço relativo; sem solução diz o melhor alcançável.
2. ⏳ Solver comum `resolverNaFaixa` (varredura + bissecção); `utils/imovibEquilibrio.ts` passa a usá-lo (testes
   atuais verdes).
3. ⏳ Alavanca nova "% na entrega das chaves" em `aplicarVariacao` (rebalanceia mensais/obra para somar 100);
   `FAIXA` do `ImovibEstresseCard` vai para `constants/imovibDefaults.ts`.
4. ⏳ Sheet "Calcular pelo alvo" no Resumo Executivo; não grava; "Ir para …" por linha.
5. ⏳ Testes: aplicar a solução e recalcular devolve o alvo; atalho da TIR = TIR direta; < 1 s no Garden.
