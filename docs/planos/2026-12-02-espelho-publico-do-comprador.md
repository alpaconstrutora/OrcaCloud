# Espelho de Vendas 3D para o comprador (link público do corretor)

## Pedido original

01/12/2026: o usuário mandou um reel patrocinado (@adlancamentos, "Tabela de vendas interativa em 3D para
construtoras", o Atenas da Baumac no celular) e pediu "assista esse video". Assisti pelo Chrome dele, quadro a quadro,
sem áudio. O vídeo mostra:

1. um link mandado pelo WhatsApp, que o comprador abre no celular sem login;
2. o prédio em 3D colorido pela situação das unidades ("37,5% vendido · 19 livres"), com os botões Noite, Lazer,
   Vizinhos, Livres, Girar e Tour;
3. os vizinhos em massa cinza e o sol pela hora e pela estação, com uma frase do tipo "neste horário a fachada
   principal está na sombra; o sol bate nos fundos e na lateral";
4. o lazer como implantação vista de cima, com pinos numerados; o pino abre a foto do espaço;
5. a ficha da unidade, com área, vagas, andar, valor de tabela e a **condição de pagamento** (sinal 13%, 7 mensais de
   12%, 2 trimestrais de 10%, 65% nas chaves; INCC até as chaves, depois IGP-M + 1%). A ficha tem os botões Ver planta 3D,
   Ver a vista, Tour virtual 360° e **Chamar corretor**;
6. a planta humanizada com um pino por cômodo, que abre o render do ambiente;
7. a vista da janela gerada pelo Google 3D com textura por IA;
8. um tour 360° por cômodo que gira ao mover o celular.

Comparei com o Espelho de Vendas 3D que já está no ar (`docs/planos/2026-11-09-espelho-de-vendas-3d.md`) e propus
levar o que falta. O usuário respondeu **"todos"** (02/12/2026). A vista do Google 3D ficou de fora por recomendação
minha: as imagens do Google têm licença própria, e a nossa foto real da vista é mais honesta com o comprador.

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 01/12/2026 | Quais itens do vídeo entram? | **Todos** os propostos: link público com "Chamar corretor", sol e entorno, condições de pagamento, mapa do lazer, planta com pinos por cômodo, 360° com giroscópio. |
| 02/12/2026 | Quem gera o link público e para onde vai o "Chamar corretor"? | **Link do corretor.** Cada corretor gera o próprio link no Portal do Corretor. "Chamar corretor" abre o WhatsApp **dele** e grava o comprador como lead **dele**, com proteção. Corretor sem telefone: o botão fica desligado e diz o motivo. |
| 02/12/2026 | O comprador anônimo vê preço e condições? | **Sim, preço e condições.** Vêm da tabela de preços ATIVA e do Plano de vendas ATIVO. Unidade sem preço mostra "consulte o corretor". |
| 02/12/2026 | Onde se cadastra a condição de pagamento? | **No Plano de vendas** (Comercial). Primeiro respondeu "na tabela de preços", porque eu tinha dito que não existia cadastro de pagamento. Corrigi: o Plano de vendas existe, com os limites da política. O usuário refez a escolha: o plano ganha a "condição de tabela", conferida contra os limites dele. |
| 02/12/2026 | De onde vêm o mapa do lazer, os pinos da planta e o 360°? | **Imagem enviada + pinos à mão.** No Empreendimento: sobe a imagem e clica para pôr os pinos, cada um com uma foto. O mesmo componente serve ao lazer e à planta por cômodo. O 360° é um panorama **enviado** (render do arquiteto), com giroscópio no celular. Vale para qualquer empreendimento, com ou sem Planta. |
| 04/12/2026 | A1: prazo de proteção do lead que chega pelo link? | **30 dias.** O mesmo celular de novo renova para 30 dias a partir do novo pedido. |
| 04/12/2026 | A2: o "Chamar corretor" pede dados antes de abrir o WhatsApp? | **Pede o número do celular** (obrigatório). Nome opcional; autorização de contato marcada, com o texto gravado junto do pedido. |

**Assumido, para o usuário corrigir se discordar:**
- O comprador vê só três situações: **Disponível**, **Reservada** e **Vendida**. Permutada aparece como vendida. Os
  outros estados ficam neutros, como "indisponível". Nunca aparece o nome de comprador nem negociação em andamento.
- O link só mostra os imóveis que o corretor já vê no portal dele (`broker_property_access`), como o 3D do corretor.
- O selo "Imagem ilustrativa" continua sempre ligado (regra da F8, CDC 30/37).

## Decisões em aberto (perguntar antes da fase que depende delas)

| # | Pergunta | Fase |
|---|---|---|
| A1 | ~~Prazo de proteção do lead~~ — respondida em 04/12/2026: 30 dias. | E3 |
| A2 | ~~Formulário antes do WhatsApp~~ — respondida em 04/12/2026: pede o celular. O texto da autorização (LGPD) foi proposto por mim na E3; o usuário pode trocar. | E3 |
| A3 | Prévia do link no WhatsApp (imagem e título do empreendimento). O app é SPA no Vercel, sem meta por rota. A prévia hoje é a genérica do domínio, e ter uma por empreendimento pede uma função no servidor. Fica fora até o usuário pedir. | — |

## O que já existe (conferido em 02/12/2026 no `origin/main` eae6f3f06 e no banco)

- **3D, ficha, planta, vista, decorado e tour:** `components/espelho3d/` (`Espelho3D`, `Espelho3DCena`, `FichaDaUnidade`,
  `DecoradoDaUnidade`). A ficha já tem planta (F5), vista (F6), decorado (F8) e passeio do tour (T5), este filtrado por
  `publicado` (T7). Luz do dia F7: `utils/espelhoDeVendas3dLuz.ts`, só como predefinições de iluminação, sem a posição
  real do sol.
- **Link com token, precedentes:** o Portal do Corretor (`/portal-corretor?token=`, `broker_portal_tokens`,
  `fn_broker_portal_get_espelho(p_token)` DEFINER para anon) e as páginas públicas por UUID na URL em `App.tsx`
  (`/pedido/…`, `/proposta/…`, `/publico/validar-…`).
- **Corretor:** `broker_profiles.phone`. **Só 8 dos 41 corretores ativos têm telefone.** Leads em `broker_portal_leads`
  (`broker_email`, `phone`, `origin`, `protection_until`), hoje com 0 linhas.
- **Preço:** `commercial_price_tables` + `_items`, preço por imóvel, uma tabela `active` por prédio. O Garden tem a v8
  ativa, com 38 itens.
- **Plano de vendas:** `sales_plans` (`price_table_id`, `min_down_payment_pct`, `max_installments`,
  `max_intermediary_count`, `keys_pct`, `index_name`, `interest_rate_monthly`, `status`). Tela `components/SalesPlanManager.tsx`.
  Motor `salesPlanService.simulatePayment`, usado por `components/broker/BrokerProposalSimulator.tsx`. **Só 1 plano ativo**
  (022 - Lote Vale do Sol). **O Garden não tem plano de vendas.**
- **Sol e entorno:** a Planta já calcula, em `utils/blueprintInsolacao.ts` (`posicaoSolar(lat, dia, horaSolar)`,
  `orientacaoDoSol`, `VizinhoDoEntorno` por divisa do lote) e na gaveta `components/blueprint/PainelInsolacao.tsx`. Os vizinhos
  ficam em `blueprint_study_entorno.vizinhos` (**0 linhas no banco**). A torre já guarda `contorno_norte_deg` (F1b), mas
  **está NULL nas Torres A e B do Garden**. O Empreendimento tem `terreno_latitude/longitude`, **vazios no Garden**.
- **Andar de lazer no 3D:** sai como contorno neutro, sem status (`utils/espelhoDeVendas3d.ts`).
- **Cadastro por tipologia no Empreendimento:** `components/empreendimento/TowerEditor.tsx`, com as seções `PlantasPorTipologiaSecao`,
  `VistasDaTorreSecao`, `DecoradoPorTipologiaSecao` e o bucket público `empreendimento-midia`.

## Regras que valem para todas as fases

- Uma fase por PR. Cada migration tem autorização própria e é aplicada com `db query -f` antes do merge, **nunca**
  `db push`. O prefixo é conferido na hora contra `main` **e contra os PRs abertos**.
- **Leitura anônima só por RPC** `SECURITY DEFINER`, com o token validado dentro dela. O `REVOKE` de PUBLIC e o `GRANT` explícito
  ficam no mesmo arquivo. Nada de tabela lida direto pelo anon (memória: portal lendo tabela devolve `[]` calado).
- Toda função nova que lê `empreendimento_tipologia_decorado` entra em `__tests__/leitoresDoDecorado.test.ts` e filtra
  `publicado`.
- Valor novo em enum (ex.: papel `PANORAMA`): antes de mesclar, procurar quem **estreita** o valor (`=== 'X' ?`), não só quem grava.
- Uma operação, um lugar: tudo o que se cadastra fica em UMA tela (Empreendimento ou Comercial). O portal e a página
  pública só leem.
- Botão desligado sempre diz o motivo. Nada abaixo de tabela. Campo editável `bg-white` + `border-gray-300`, h-9.
- Pronto = o **caso real** (Garden, pelo link do corretor "geraldo", aberto num celular), não o harness.

## Plano

### E1 — Condição de tabela no Plano de vendas

| Arquivo | O que muda | Como sei que terminou |
|---|---|---|
| `supabase/migrations/aplicar_20271204143726_plano_de_vendas_condicao.sql` (novo) | `sales_plans.condicao_tabela jsonb` = `{etapas: [{rotulo, percentual, parcelas, periodicidade: ATO\|MENSAL\|TRIMESTRAL\|SEMESTRAL\|ANUAL\|CHAVES}], observacao}`; NULL = não publica. CHECK por `fn_condicao_de_tabela_valida(jsonb)` (pura, INVOKER, REVOKE de PUBLIC/anon): forma, 1–12 etapas, ATO/CHAVES com 1 parcela e no máximo uma de cada, soma = 100. Conferência embutida com o exemplo do vídeo e 9 casos recusados. O índice e os juros continuam nas colunas que o plano já tem; o "depois das chaves" vai na observação. | Aplicada; `segurancaMigrations` e `migrationsPrefixo` verdes. |
| `utils/condicaoDeTabela.ts` (novo, puro) | `problemasDaCondicao(condicao, limites)` (forma + soma + entrada ≥ mínima, mensais ≤ prazo, intermediárias ≤ máximo; `keys_pct` NÃO entra: é parâmetro do simulador, não limite), `valoresDaCondicao(condicao, preco)` (em centavos; a última etapa fecha no preço), `textoDaEtapa`, `resumoDaCondicao`, `etapaNova`. | `__tests__/condicaoDeTabela.test.ts` 11/11, com os valores do vídeo ao centavo (182.436,75 · 7 × 24.057,59 · 2 × 70.167,98 · 912.183,77). |
| `services/salesPlanService.ts` | `SalesPlan.condicao_tabela` e a coluna em `PLAN_COLS`. | `tsc` exit 0. |
| `components/SalesPlanManager.tsx` | Na lista: "Condição: 13% no ato · 7 mensais · …" ou "Sem condição de tabela". No formulário: seção "Condição de tabela" (`SecaoTitulo`): Publicar/Não publicar, uma linha por etapa (nome, quando, parcelas, %), Incluir/Excluir etapa, soma ao vivo, lista do que falta, observação. Salvar fica desligado com o motivo escrito enquanto houver problema. | `__tests__/components/SalesPlanCondicao.test.tsx` 4/4; `check-ui-standard.sh` sem violação; travas de campo (altura, fundo, rótulo, cinza) verdes. |

Mostrar a condição na ficha passou para a **E2** (02/12/2026, ao implementar): quem a exibe é a página do comprador, pela
RPC pública; levar ao Portal do Investidor não foi pedido e reescreveria `fn_espelho_de_vendas_das_obras` à toa.

### E2 — Link público do corretor e página `/espelho/<token>` (só leitura)

| Arquivo | O que muda | Como sei que terminou |
|---|---|---|
| `components/espelho3d/FichaDaUnidade.tsx` | Com preço e condição no dado da unidade, mostra as etapas em R$ (`valoresDaCondicao` + `textoDaEtapa`) e a observação. | Teste da ficha. |
| `supabase/migrations/aplicar_<prefixo>_espelho_publico.sql` (novo) | Tabela `espelho_links_publicos` (`token` aleatório de 32 bytes, `broker_id`, `empreendimento_id`, `organization_id`, `ativo`, `criado_em`, `revogado_em`), sem policy para anon. RPCs do corretor (pelo token do portal): `fn_broker_espelho_link_gerar`, `_listar` e `_revogar`. `fn_espelho_publico_get(p_token)` DEFINER para anon devolve: torres, pavimentos e unidades **dos imóveis que o corretor vê**, situação pública (3 valores), preço da tabela ativa, condição do plano ativo, planta, vista, decorado e passeio **publicados**, e o corretor (nome, CRECI, se tem telefone). | Aplicada; token inexistente ou revogado devolve `valid=false`; a nova função entra em `leitoresDoDecorado`; trava de texto: nenhuma chave de comprador nem de negociação. |
| `App.tsx` | Rota `/espelho/<token>` antes do login, como `/proposta/…`. | Abre sem sessão. |
| `components/espelhoPublico/EspelhoPublico.tsx` (novo) | Casca do celular: cabeçalho (empreendimento, incorporadora), `Espelho3D` com rodapé "% vendido · N livres", filtro "Só disponíveis" e ficha. Sem WebGL, mostra a lista por andar. | Teste de componente; passeio no harness em 390×844. |
| `components/broker/EstoqueEm3D.tsx` | "Meu link para o cliente": gerar, copiar, abrir no WhatsApp, QR e revogar. | Teste de componente; link do geraldo gerado e aberto num celular. |

### E3 — "Chamar corretor" (lead do corretor + WhatsApp)

Depende de A1 e A2.

| Arquivo | O que muda | Como sei que terminou |
|---|---|---|
| `supabase/migrations/aplicar_<prefixo>_espelho_publico_contato.sql` (novo) | `fn_espelho_publico_contato(p_token, nome, telefone, unidade, consentimento)` DEFINER para anon: valida o token, o consentimento e o telefone, e limita por token e telefone por hora. Insere ou atualiza em `broker_portal_leads` (`origin = 'ESPELHO_PUBLICO'`, `broker_email` do dono do link, `protection_until` conforme A1, interesse = unidade). Devolve só o `wa.me` do corretor. | Aplicada; teste de abuso (limite estourado) e de token revogado. |
| `components/espelhoPublico/ChamarCorretor.tsx` (novo) | Formulário curto (nome, telefone, consentimento) que grava e depois abre o WhatsApp com a mensagem "Olá, vi a unidade 801 do …". Corretor sem telefone: desligado, com o motivo. | Teste; lead aparece em Leads do geraldo com a proteção. |

### E4 — Sol e entorno no 3D

| Arquivo | O que muda | Como sei que terminou |
|---|---|---|
| `supabase/migrations/aplicar_<prefixo>_espelho_entorno.sql` (novo) | `empreendimentos.espelho_entorno jsonb` (vizinhos já resolvidos em prismas, no referencial do desenho, mais o norte e a latitude usados) e `espelho_entorno_em`. As funções do espelho (corretor, investidor e pública) passam a devolver esses dados. | Aplicada; trava de texto das chaves. |
| `utils/espelhoEntorno.ts` (novo, puro) | Da Planta para o banco: vizinhos por divisa transformados em prismas. Do banco para a cena: luz direcional por `posicaoSolar`. Frase por face ("fachada X na sombra; o sol bate em …"). | Teste com latitude de Campinas e as 3 datas de referência. |
| `components/blueprint/PainelInsolacao.tsx` | "Enviar entorno ao Espelho 3D", com situação (nunca enviado / em dia / desenho mudou), como o contorno da F1b. Desligado, com o motivo, sem norte ou sem latitude. | Teste; envio do Garden conferido no banco. |
| `components/espelho3d/Espelho3D.tsx`, `Espelho3DCena.tsx` | Botão "Vizinhos" (massa cinza), estação (21/06, 21/03, 21/12) + régua de hora, e a frase. Sem entorno gravado, o botão fica desligado com o motivo e a luz F7 continua. | Passeio no harness; Garden no celular. |

**Pré-requisito do caso real:** o usuário define o norte e a latitude no estudo do Garden e cadastra os vizinhos na
gaveta de Insolação. Hoje os dois estão vazios.

### E5 — Imagem com pinos e mapa do lazer

| Arquivo | O que muda | Como sei que terminou |
|---|---|---|
| `supabase/migrations/aplicar_<prefixo>_empreendimento_mapas.sql` (novo) | `empreendimento_mapas` (`tipo` LAZER\|TIPOLOGIA, `tipologia_chave`, `imagem_path`) e `empreendimento_mapa_pinos` (`x`, `y` em fração 0–1, `numero`, `rotulo`, `imagem_path`, `ordem`), com RLS por organização. As funções do espelho devolvem os mapas. | Aplicada; trava de texto. |
| `components/ui/ImagemComPinos.tsx` (novo) | Só leitura: pinos numerados sobre a imagem, toque abre a foto (`VisualizadorDeImagens`). Edição: clique põe o pino, arrastar move, lista ao lado com nome, foto, ordem e excluir. | Teste de componente (pôr, mover, renomear, excluir). |
| `components/empreendimento/MapaDoLazerSecao.tsx` (novo, no `TowerEditor`) | Sobe a implantação e põe os pinos do lazer. | Garden cadastrado pelo usuário e conferido no banco. |
| `components/espelho3d/Espelho3D.tsx` | Botão "Lazer" abre o mapa. Sem mapa: desligado, com o motivo. | Teste; celular. |

### E6 — Planta com pinos por cômodo

| Arquivo | O que muda | Como sei que terminou |
|---|---|---|
| `components/empreendimento/PlantasPorTipologiaSecao.tsx` | Na planta da tipologia (F5): pôr pinos (mapa `TIPOLOGIA`), cada um ligado a um **ambiente do decorado publicado** (pela legenda) ou a uma foto própria. | Teste; Tipo 3 do Garden com pinos. |
| `components/espelho3d/FichaDaUnidade.tsx` | "Ver planta" mostra os pinos; o pino abre o ambiente. | Teste; celular. |

### E7 — 360° com giroscópio

| Arquivo | O que muda | Como sei que terminou |
|---|---|---|
| `supabase/migrations/aplicar_<prefixo>_decorado_panorama.sql` (novo) | Papel `PANORAMA` no decorado (origem ENVIADA), um por ambiente por tipologia, `publicado` como os outros. As funções que estreitam o papel são revistas (inventário por `pg_proc.prosrc` + grep). | Aplicada; `leitoresDoDecorado` verde; inventário anexado ao PR. |
| `components/ui/Visualizador360.tsx` (novo, lazy) | Esfera do three por dentro. Arrastar no computador; no celular, `DeviceOrientationEvent` (o iPhone pede permissão num toque: botão "Mover o celular"). Abas por ambiente. | Teste do fallback; conferido em Android e iPhone reais. |
| `components/empreendimento/DecoradoPorTipologiaSecao.tsx` | Enviar panorama por ambiente (equirretangular 2:1, limite do bucket). | Teste; Garden. |

### E8 — Caso real completo

Link do geraldo para o Garden, aberto num celular real, passando por todos os botões: Vizinhos, Lazer, ficha com
condição, planta com pinos, decorado, passeio, 360° e Chamar corretor (lead conferido no banco e apagado depois, com
autorização). Plano marcado [x] e frente fechada.

## Estado

- 02/12/2026: plano escrito e decisões registradas; nenhuma fase iniciada. A1 e A2 abertas, a perguntar antes da E3.
- 04/12/2026: E1 com o código pronto no PR #910 (usuário: "pode iniciar"). Migration **não aplicada** — pede
  autorização própria. Falta: aplicar, mesclar e o usuário criar o Plano de vendas do Garden com a condição.
- 04/12/2026: **E1 no ar** — migration aplicada (autorizada), #910 mesclado (e89f435), `conferir-producao.sh
  "Publicar uma condição"` ✅. Falta o usuário criar e ativar o Plano de vendas do Garden com a condição.
- 04/12/2026: E2 com o código pronto na branch `feat/espelho-publico-e2` (tsc 0 erro; 160 testes do espelho + 40 das
  travas verdes). PR #942.
- 04/12/2026: migration `aplicar_20271204154449_espelho_publico.sql` **APLICADA** (usuário: "Ensaiar e aplicar"):
  ensaio em BEGIN…ROLLBACK limpo, depois aplicada; 4 funções DEFINER, tabela com RLS e sem GRANT a anon/authenticated.
  Conferida com os dados do Garden numa transação desfeita (nada ficou: 0 links, token do geraldo intacto): link de
  64 hex; 38 imóveis (26 disponíveis, 4 reservados, 8 vendidos), 2 torres, 8 plantas; preço só nos 26 disponíveis; só as
  chaves escolhidas; nenhum imóvel de outro prédio; gerar 2× devolve o mesmo link; revogado e portal vencido = `valid=false`.
  **Para o caso real faltam dados do usuário:** o portal do geraldo VENCEU em 26/10/2026 (nenhum corretor com acesso ao
  Garden tem portal ativo hoje: renovar em Comercial › Corretores); o Garden não tem Plano de vendas com condição
  (`condicao=null`); decorado 0 (o tour do Tipo 3 ainda não publicado); o geraldo não tem telefone nem CRECI.
- 04/12/2026: **E2 no ar** (#942 mesclado pelo usuário, 6f71c02, `conferir-producao.sh` ✅).
- 04/12/2026: E3 com o código pronto na branch `feat/espelho-publico-e3` (A1 = 30 dias, A2 = pede o celular). Migration
  `aplicar_20271204181711_espelho_publico_contato.sql` **não aplicada** — pede autorização própria. PR #944.
- 04/12/2026: migration da E3 **APLICADA** (usuário: "Ensaiar e aplicar"); ensaio em BEGIN…ROLLBACK limpo. Conferida
  com o Garden numa transação desfeita (portal do geraldo renovado e WhatsApp de teste só ali; nada ficou): sem
  autorização e celular fixo recusados com o motivo; o válido devolve só o `wa.me`; o mesmo celular 3× = 1 lead
  (origem Espelho 3D, "Garden · Unidade x", 30 dias, 3 interações) que aparece em `fn_broker_portal_leads` do corretor;
  o 4º pedido em 1 h é barrado; link inexistente recusado.
- 04/12/2026: **E3 no ar** (#944 mesclado pelo usuário, 410d740).
- 04/12/2026: E4 com o código pronto na branch `feat/espelho-publico-e4` (usuário: "comece o código da E4", mesmo com
  norte, latitude e vizinhos do Garden vazios). Migration `aplicar_20271204230500_espelho_entorno.sql` **não aplicada** —
  pede autorização própria. Ensaio em BEGIN…ROLLBACK limpo: as 2 torres do Garden recebem `espelho_entorno` em
  `fn_espelho_de_vendas_das_obras`, o CHECK recusa formato errado, a ACL de `fn_broker_portal_get_espelho` é a de hoje;
  nada ficou (coluna ausente depois). Passeio do harness 3D com o sol: todos ✅, 0 erro de console.
- 04/12/2026: migration da E4 **APLICADA** (usuário: "Ensaiar e aplicar"); antes, as duas funções no banco conferidas
  iguais às usadas para gerar o arquivo e o ensaio repetido. Conferido: as 2 colunas e o CHECK existem; as duas funções
  têm a chave e seguem filtrando `dc.publicado`; ACL igual à de antes; o Garden pelo helper do investidor = 2 torres com
  a chave, 38 unidades. PR #948 com o CI todo verde. **Para o caso real:** o usuário define o norte e a latitude no
  estudo do Garden, cadastra os vizinhos e toca em "Enviar entorno ao Espelho 3D".
- 05/12/2026: **E4 no ar** (#948 mesclado, bd1daf3, `conferir-producao.sh` ✅).
- 05/12/2026: E5 com o código pronto na branch `feat/espelho-publico-e5` (usuário: "inicie E5"). Migration
  `aplicar_20271205200000_espelho_mapa_do_lazer.sql` **não aplicada** — pede autorização própria. Ensaio em
  BEGIN…ROLLBACK limpo com o Garden: pinos na ordem; pino de área técnica e pino sem área somem; recusados x > 1, foto
  sem caminho, 2º mapa de lazer e TIPOLOGIA sem chave; as 2 torres trazem o mesmo mapa; ACL de get_espelho e das_obras
  iguais às de antes; a auxiliar sem EXECUTE fora; nada ficou. Passeio do harness com o Lazer (computador e celular):
  todos ✅, 0 erro de console. **Para o caso real:** o usuário sobe a implantação do Garden em Torres & Unidades › Mapa
  do lazer e põe os pinos (o Garden já tem 10 áreas de lazer em Áreas comuns).
- 05/12/2026: migration da E5 **APLICADA** (usuário: "Ensaiar e aplicar"); antes, as duas funções no banco conferidas
  iguais às usadas para gerar o arquivo e o ensaio repetido. Conferido: as 2 tabelas com RLS e as 2 policies; anon sem
  SELECT nelas; `fn_espelho_mapa_do_lazer` sem EXECUTE para anon/authenticated; as duas funções do espelho com a chave,
  seguindo com `dc.publicado` e `espelho_entorno` e com a ACL de antes; o Garden pelo helper do investidor = 2 torres com
  `mapa_do_lazer` null (nada cadastrado ainda); `check-rls-postura.sh` limpo. PR #955.

### Decisões tomadas ao implementar a E5 (05/12/2026, para o usuário corrigir se discordar)

- **O pino aponta para uma área LAZER de Empreendimento › Áreas comuns** (nome, descrição e área vêm de lá) e leva a
  foto do espaço. É a mesma escolha da landing da oportunidade (decisão do usuário em 04/12, "opção 1"): o nome do
  espaço se edita num lugar só. O plano falava em `rotulo` livre no pino; ficou de fora. Área apagada: o pino fica no
  cadastro, em cinza, com o aviso "não aparece no espelho", e some do espelho até ganhar outra área.
- **O mapa chega em cada torre (`mapa_do_lazer`)**, como o `espelho_entorno` da E4: `fn_broker_portal_get_espelho`
  (corretor e, por ela, o link do comprador) e `fn_espelho_de_vendas_das_obras` (investidor) chamam a auxiliar
  `fn_espelho_mapa_do_lazer`, sem EXECUTE para anon/authenticated. `fn_espelho_publico_get` não precisou ser reescrita.
- **Cada ação grava na hora** (subir, pôr, mover, trocar área, ordem, foto, excluir): não há "Salvar" a esquecer.
  Pino com foto e o mapa inteiro pedem confirmação para excluir.
- **Sub-aba "Mapa do lazer"** em Torres & Unidades, logo depois de Áreas comuns (de onde vêm os pinos). É do
  empreendimento inteiro, sem seletor de torre.
- **O número do pino é a posição na ordem**; ↑/↓ na lista reordenam. Arrastar move; as setas também (teclado).
- **A foto abre no cartão do próprio mapa**, não no `VisualizadorDeImagens`: um segundo diálogo por cima fecharia os
  dois no mesmo Esc. O cartão tem "Foto em tamanho real" (aba nova).
- **O botão Lazer funciona sem WebGL** (fica na linha de controles, fora do bloco do sol).
- A tabela `empreendimento_mapas` já aceita `TIPOLOGIA` (com `tipologia_chave`) para a E6; ainda sem tela.

### Decisões tomadas ao implementar a E4 (04/12/2026, para o usuário corrigir se discordar)

- **O que se grava** (`empreendimentos.espelho_entorno`): latitude, norte do desenho e os vizinhos JÁ em prismas (os
  mesmos do sol da massa: vizinho por divisa → polígono + altura, em mm). Os portais não abrem o estudo, como no
  contorno da torre (F1b). Destino = o Empreendimento ligado ao estudo (vinculado → o da zona → o da obra, o mesmo do
  decorado).
- **Sem norte OU sem latitude de verdade, não envia** (botão desligado com o motivo): a latitude suposta e o "norte =
  +Y" servem à Planta, não a quem compra. Sem vizinhos envia (só o sol).
- **No espelho:** "Sol do lugar" troca a luz do dia (F7) pelo sol de 21/06, 21/03 ou 21/12 numa hora solar (6h–18h, de
  meia em meia hora), com sombra. Começa em 21/06 às 9h, como a gaveta de Insolação. "Vizinhos" (cinza) começa
  desligado e liga junto com o sol (a sombra é deles). Antes do nascer/depois do pôr, o desenho vai para a luz da noite.
- **A frase** fala da fachada pela frente do lote da torre ("Bate sol nos fundos e na lateral direita; frente e lateral
  esquerda na sombra" — direita e esquerda de quem olha da rua); sem a frente, por ponto cardeal. Sol a menos de ~10°
  da parede não conta (rasante); sol quase a pino diz isso.
- **Só com torre da Planta:** o entorno está no referencial do desenho; torre esquemática não tem norte nem posição de
  verdade. Aí o botão fica desligado com o motivo ("precisa da forma real do prédio").
- A conta do sol saiu de `blueprintInsolacao.ts` para `utils/posicaoSolar.ts` (reexportada, sem mudar nada): o espelho
  entra no pacote dos portais e não pode puxar o grafo espacial da Planta.

### Decisões tomadas ao implementar a E3 (04/12/2026, para o usuário corrigir se discordar)

- **O lead nasce na organização do TOKEN DO PORTAL do corretor**, com o e-mail dele: é assim que a tela de Leads do
  portal lê (`fn_broker_portal_leads`). Na organização do prédio o corretor não o veria.
- **Mesmo celular, mesmo lead:** o lead que o corretor já tem com aquele celular (nesta organização) ganha uma interação
  "Pediu contato pelo espelho 3D — <empreendimento> · Unidade <x>" e a proteção vai a 30 dias do novo pedido; não se cria
  outro. Lead novo: nome digitado, ou "Comprador (11) 9…" quando o comprador não informa.
- **Limite:** 30 pedidos por link por hora e 3 por celular no mesmo link por hora. Os pedidos ficam em
  `espelho_publico_contatos` (sem leitura direta), com o texto de autorização aceito: é a prova do consentimento.
- **Texto da autorização** (proposto por mim): "Autorizo o corretor <nome> a me contatar por WhatsApp e telefone sobre o
  <empreendimento>, usando o celular que informei só para este atendimento."
- O WhatsApp abre por um botão que o comprador toca depois do "Pronto!" (abrir sozinho depois de esperar o servidor é
  bloqueado no celular), com a mensagem "Olá! Vi a unidade 302 do <empreendimento> no espelho 3D e quero saber mais."
- Origem nova `ESPELHO_PUBLICO` ("Espelho 3D (link)") no CHECK; no formulário do corretor ela só aparece no lead que já é dela.

### Decisões tomadas ao implementar a E2 (04/12/2026, para o usuário corrigir se discordar)

- **O link é por PRÉDIO do estoque** (`building_id` = `commercial_properties` BUILDING), não por `empreendimento_id`
  como a tabela da E2 dizia: preço, Plano de vendas e o seletor do 3D do corretor são todos pelo prédio.
- **Visibilidade sem cópia:** `fn_espelho_publico_get` chama `fn_broker_portal_get_units` e
  `fn_broker_portal_get_espelho` com o token do portal do corretor dono do link e recorta o prédio. Corretor inativo,
  portal vencido/desligado ou sem unidade do prédio = link morto (`valid=false`), sem passo a mais.
- **Colunas escolhidas uma a uma** (a `get_units` devolve a linha inteira); de `specs` só floor/typology/bedrooms/
  bathrooms/parkingSpaces. Situação: AVAILABLE, RESERVED, SOLD (permutada = vendida), o resto UNAVAILABLE (neutro).
  É a do CADASTRO: proposta em andamento não aparece ao comprador.
- **Preço só da unidade disponível** e com "Exibir preço" ligado (o mesmo `current_price ?? price` do 3D do corretor);
  sem preço, a ficha diz "Consulte o corretor". A condição vem do plano `active`, vigente na data, com condição.
- **O telefone do corretor NÃO sai na E2** (só `tem_telefone`): o contato fica para o "Chamar corretor" (E3).
- **Só pelo portal por token:** dentro do app (equipe abrindo o portal) o "Gerar link" fica desligado e diz por quê —
  não há corretor dono do link ali.
- Um link ativo por corretor e prédio ("gerar" devolve o que existe); "Desativar" pede confirmação na própria linha.

## Riscos conhecidos

- **Dados do Garden faltando:** Plano de vendas (E1), norte, latitude e vizinhos (E4), implantação do lazer (E5),
  panoramas (E7) e telefone do corretor (E3: só 8 de 41 têm). Cada fase depende do usuário cadastrar.
- **Escrita anônima (E3)** é o primeiro ponto em que o público grava no banco. Por isso tem limite de frequência,
  validação no SQL e devolve só o `wa.me`.
- **Funções do espelho reescritas de novo** (E2, E4, E5) e frentes paralelas mexendo nelas. Gerar a partir da última
  definição no `origin/main` na hora, nunca da cópia da frente.
- **Telefone do corretor fica público no link dele** (`wa.me`). É inerente ao "Chamar corretor".
