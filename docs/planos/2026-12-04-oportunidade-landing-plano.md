# Landing da oportunidade — Plano de implementação (Entrega 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Link pessoal que abre a landing de uma oportunidade (abertura com render, frases, local, números com a
régua, cronograma, riscos) e fecha com "Tenho interesse" → registra → WhatsApp; o gestor gera/desliga os links; o
investidor cadastrado abre a mesma landing de dentro do portal.

**Architecture:** Rota pública nova `/apresentacao/<64 hex>` no padrão do Espelho público (#942): tabela de links com
RLS só de gestor, leitura e interesse anônimos por RPC SECURITY DEFINER que valida o token. O recorte da versão
publicada para o investidor vira um miolo SQL único, usado pelo portal e pela landing. Front: um serviço, um módulo
puro e componentes em `components/landing/`, carregados sob demanda.

**Tech Stack:** React + TypeScript (Vite), Supabase/Postgres (plpgsql), Vitest + Testing Library, Leaflet (já no app).

**Spec:** `docs/planos/2026-12-04-oportunidade-landing-design.md` (decisões D1–D13). Entregas 2–4 estão em esboço no
fim deste plano e ganham plano próprio quando chegar a vez.

## Global Constraints

- Migration nova: `supabase/migrations/aplicar_20271204200000_landing_da_oportunidade.sql`; aplicar com
  `npx supabase db query --linked -f <arquivo>` **só com autorização do usuário**; nunca `supabase db push`.
  Aplicar ANTES do merge do código.
- Toda RPC nova: `REVOKE ALL … FROM PUBLIC` + `GRANT EXECUTE … TO anon, authenticated, service_role` (as anônimas) ou
  sem GRANT (miolo interno). Tabelas novas: RLS ligada; anon nunca lê tabela direto.
- Token do link: `encode(extensions.gen_random_bytes(32), 'hex')` (64 hex), como `fn_broker_espelho_link_gerar`.
- Validade do link: 90 dias (`now() + interval '90 days'`), renovável.
- **O token do portal do investidor nunca vai na URL da landing** (spec, "Links").
- Cartão/página **nunca** mostra comprador, negociação nem risco `so_interno`.
- Página com `<meta name="robots" content="noindex">` enquanto montada.
- Tela do gestor segue `docs/ui_ux_standard_guide.md` (`bash scripts/check-ui-standard.sh <arquivo>` exit 0);
  organização dos links = a da oportunidade, decidida no servidor (REGRA #5).
- Movimento respeita `prefers-reduced-motion` (sem aproximação/fusão: imagem parada).
- Botão desligado sempre diz o motivo (`title`/texto).

## Review Focus

1. **Link desligado, vencido, de oportunidade despublicada ou com `captacao_ate` no passado** → "link indisponível"
   ou "captação encerrada" sem nenhum dado da oportunidade além do título e do WhatsApp. (Task 1 e Task 4.)
2. **Telefone em formatos diferentes** ("(19) 99999-0000", "+55 19 99999 0000", "19999990000") na mesma oportunidade
   → o mesmo interesse é atualizado, não duplicado. (Task 1.)
3. **Valor vazio, zero ou abaixo do `ticket_min`** → botão desligado com o motivo; o servidor também recusa. (Tasks 1 e 4.)
4. **Oportunidade sem `contato_whatsapp`** → registra o interesse e mostra "A equipe vai falar com você", sem abrir
   `wa.me` vazio. (Task 4.)
5. **Versão sem indicadores/sem TIR/sem curva, empreendimento sem coordenada, sem riscos** → a seção some ou mostra o
   texto honesto (régua "sem TIR" já existe); nunca "NaN", mapa vazio ou título sem conteúdo. (Task 3.)

---

### Task 1: Banco — links, acessos, interesse por link e o miolo da versão

**Files:**
- Create: `supabase/migrations/aplicar_20271204200000_landing_da_oportunidade.sql`
- Test: `__tests__/landingDaOportunidadeMigration.test.ts`
- Must keep passing: `__tests__/investorPortalEstudo.test.ts` (lê a ÚLTIMA migration que recria
  `fn_investor_portal_get_versao` — esta passa a ser ela)

**Interfaces (SQL):**
- `investor_opportunities.landing jsonb` (nulo; Entrega 1 usa `{ "frases": string[] }`).
- Tabela `oportunidade_landing_links(id uuid pk, token text unique not null default encode(extensions.gen_random_bytes(32),'hex'), organization_id uuid not null → organizations, opportunity_id uuid not null → investor_opportunities on delete cascade, investor_id uuid null → investors, nome text not null (1..200), telefone text null (≤40), criado_por uuid null default auth.uid(), ativo bool not null default true, revogado_em timestamptz, expira_em timestamptz not null default now()+90d, criado_em timestamptz not null default now(), CHECK (ativo = (revogado_em IS NULL)))`.
  Trigger BEFORE INSERT/UPDATE copia `organization_id` da oportunidade (ignora o que o cliente mandou).
  RLS: policy de gestor igual à de `investor_opportunities` ("Admins can manage …": `organization_id IN (SELECT organization_id FROM organization_members WHERE email = auth.jwt()->>'email' AND role IN ('owner','admin'))`), para ALL. Sem policy para anon.
- Tabela `oportunidade_landing_acessos(id, link_id → links on delete cascade, organization_id, aberto_em default now())`; RLS com a mesma policy de gestor (só SELECT); escrita só pelas RPCs.
- `opportunity_interests`: colunas `landing_link_id uuid null → oportunidade_landing_links on delete set null` e `telefone_digitos text GENERATED ALWAYS AS (<dígitos de contact_phone; com 10 ou 11 dígitos ganha prefixo '55'>) STORED`; índice único parcial `(opportunity_id, telefone_digitos) WHERE investor_id IS NULL AND landing_link_id IS NOT NULL`.
- `fn_oportunidade_versao_do_investidor(p_opp investor_opportunities) RETURNS jsonb` — **miolo**: o corpo de hoje de
  `fn_investor_portal_get_versao` a partir de "O estudo é da organização da oportunidade" (checa estudo da org, `sem_versao`, `not_found`, e devolve `{valid, study, cenarios, relatorio, calculo, versao, organizacao}` com os mesmos recortes e o filtro de `so_interno`). `REVOKE ALL FROM PUBLIC, anon, authenticated`.
- `fn_investor_portal_get_versao(p_token, p_opportunity_id)` recriada: valida token/orgs/publicada como hoje e
  `RETURN public.fn_oportunidade_versao_do_investidor(v_opp)`. Mesmo REVOKE/GRANT de hoje.
- `fn_landing_get(p_token text) RETURNS jsonb` (VOLATILE, DEFINER, anon):
  - link inexistente/inativo/vencido → `{"valid":false,"motivo":"indisponivel"}`;
  - oportunidade despublicada ou `captacao_ate < current_date` → `{"valid":true,"estado":"encerrada","oportunidade":{"title","contato_whatsapp"}}`;
  - senão grava 1 linha em `oportunidade_landing_acessos` e devolve `{"valid":true,"estado":"ativa","oportunidade": fn_oportunidade_na_vitrine(o) || {"landing": o.landing}, "versao": <miolo ou null se não valid>, "destinatario": {"nome","telefone"}}`.
- `fn_investor_portal_get_landing(p_token text, p_opportunity_id uuid) RETURNS jsonb` (DEFINER, anon): token do
  portal como em `fn_investor_portal_get_versao`; mesma resposta de `fn_landing_get` com `destinatario` = nome/telefone do investidor; não grava acesso.
- `fn_landing_interesse(p_token text, p_nome text, p_telefone text, p_valor numeric) RETURNS jsonb` (DEFINER, anon):
  recusa (`{"valid":false,"motivo":…}`) link inválido, oportunidade encerrada, nome vazio/>200, telefone com <10
  dígitos ou >40 caracteres, valor ≤0 ou < `ticket_min`; senão upsert em `opportunity_interests`
  (`stage='lead'`, `role='investidor'`, `valor_pretendido`, `landing_link_id`, `investor_id = link.investor_id`,
  `message = 'Interesse pela apresentação (link de <nome do link>)'`) — conflito pelo índice parcial de telefone
  (sem `investor_id`) ou pelo `uq_opportunity_interests_investidor` (com) → atualiza nome, telefone, valor.
  Devolve `{"valid":true,"id":…}`.
- Bloco `DO $V$` de conferência no fim (como o #942): token inexistente não vale; anon sem SELECT nas duas tabelas;
  anon com EXECUTE nas três RPCs anônimas; anon SEM EXECUTE no miolo.

- [ ] **Step 1: Write the failing test** `__tests__/landingDaOportunidadeMigration.test.ts`, lendo o arquivo da
  migration (texto sem comentários `--`), com casos:
  - `it('tabelas com RLS e sem leitura anônima')` → contém `ENABLE ROW LEVEL SECURITY` para as duas tabelas e `REVOKE ALL ON TABLE public.oportunidade_landing_links FROM PUBLIC, anon, authenticated`.
  - `it('RPCs anônimas com REVOKE de PUBLIC e GRANT a anon')` → para `fn_landing_get(text)`, `fn_landing_interesse(text, text, text, numeric)`, `fn_investor_portal_get_landing(text, uuid)`.
  - `it('miolo sem EXECUTE para ninguém')` → `REVOKE ALL ON FUNCTION public.fn_oportunidade_versao_do_investidor` e nenhum `GRANT EXECUTE ON FUNCTION public.fn_oportunidade_versao_do_investidor`.
  - `it('o miolo filtra risco só de uso interno e recorta como o front')` → contém `so_interno` e, para cada `[lista, campos]` de `CAMPOS_PARA_O_INVESTIDOR` (`utils/imovibVersoes`), `ARRAY['c1', 'c2', …]`.
  - `it('nada de comprador ou negociação na leitura pública')` → o corpo de `fn_landing_get` não menciona `commercial_deals`, `buyer`, `comprador`, `client_name`.
  - `it('encerrada por despublicação ou prazo')` → contém `captacao_ate < current_date` e `is_published`.
  - `it('organização do link vem da oportunidade')` → trigger que faz `NEW.organization_id := (SELECT organization_id FROM public.investor_opportunities WHERE id = NEW.opportunity_id)`.
- [ ] **Step 2:** `npx vitest run __tests__/landingDaOportunidadeMigration.test.ts` → FAIL (arquivo não existe).
- [ ] **Step 3:** Escrever a migration com o cabeçalho de comentário no padrão do #942 (o quê, decisões D1–D13 que
  valem aqui, "⚠️ ORDEM: aplicar ANTES do merge"), `SET lock_timeout = '5s'`, tudo idempotente (`IF NOT EXISTS`,
  `CREATE OR REPLACE`, `DROP POLICY IF EXISTS` antes de `CREATE POLICY`).
- [ ] **Step 4:** `npx vitest run __tests__/landingDaOportunidadeMigration.test.ts __tests__/investorPortalEstudo.test.ts`
  → PASS (o segundo prova que o portal segue devolvendo as mesmas chaves e recortes).
- [ ] **Step 5:** Pedir ao usuário autorização para aplicar; com o "sim": `npx supabase db query --linked -f
  supabase/migrations/aplicar_20271204200000_landing_da_oportunidade.sql` → termina sem erro (o `DO $V$` passou).
  Conferir: `select (fn_landing_get('nao-existe')->>'valid')` → `false`.
- [ ] **Step 6: Commit** — `git add` a migration e o teste; `git commit -m "Landing da oportunidade E1: links, interesse por link e miolo da versão do investidor (migration)"`.

### Task 2: Serviço e regras puras

**Files:**
- Create: `services/landingDaOportunidadeService.ts`, `utils/landingDaOportunidade.ts`
- Modify: `services/investorPortalService.ts` (`OPP_COLS` ganha `'landing'`; tipo `InvestorOpportunity` ganha `landing?: LandingDaOportunidadeConfig | null`)
- Test: `__tests__/landingDaOportunidade.test.ts`

**Interfaces:**
- Consumes: RPCs da Task 1; `OportunidadeNaVitrine` (`utils/oportunidadeNumerosDaVersao`), `VersaoPublicada` (`utils/imovibVersoes`), `linkWhatsApp`/`numeroDoWhatsApp` (`utils/linkWhatsApp`).
- Produces:
  - `interface LandingDaOportunidadeConfig { frases?: string[] }`
  - `type DadosDaLanding = { estado: 'ativa'; oportunidade: OportunidadeNaVitrine & { landing?: LandingDaOportunidadeConfig | null }; versao: VersaoPublicada | null; destinatario: { nome: string; telefone: string | null } | null } | { estado: 'encerrada'; oportunidade: { title: string; contato_whatsapp: string | null } }`
  - `interface LinkDaLanding { id: string; token: string; opportunity_id: string; organization_id: string; investor_id: string | null; nome: string; telefone: string | null; ativo: boolean; expira_em: string; criado_em: string }`
  - `tokenDaLanding(pathname: string): string | null` — `/apresentacao/<64 hex>` (barra final opcional, minúsculas) → token; senão null.
  - `urlDaLanding(token: string, origem = window.location.origin): string` → `${origem}/apresentacao/${token}`.
  - `landingService.ler(token): Promise<DadosDaLanding | null>` (null = indisponível); `landingService.lerPeloPortal(portalToken, opportunityId): Promise<DadosDaLanding | null>`; `landingService.registrarInteresse(token, { nome, telefone, valor }): Promise<void>` (lança `Error` com a mensagem do motivo); gestor: `listarLinks(opportunityId): Promise<LinkDaLanding[]>` (ativos primeiro, mais novo primeiro), `criarLink(opportunityId, { nome, telefone, investorId? }): Promise<LinkDaLanding>`, `desligarLink(id)`, `renovarLink(id)` (expira_em = agora + 90 dias).
  - `frasesDaLanding(op): string[]` — `landing.frases` sem vazias (trim); vazio → `[subtitle]` se houver; senão `[]`.
  - `motivoDoValorDaLanding(valor: number | null, ticketMin: number | null): string | null` — mesmos textos de `motivoDoValor` em `PortalOpportunities.tsx` (extrair para cá e o portal passa a importar daqui).
  - `motivoDoTelefone(telefone: string): string | null` — "Informe um telefone com DDD." quando < 10 dígitos.
  - `mensagemDeInteresse({ nome, titulo, valor }): string` → `Olá! Sou ${nome} e tenho interesse em "${titulo}", com aporte de ${valor em R$}.`
  - `linkDoWhatsappDaLanding(contato: string | null, texto: string): string | null` — null quando `numeroDoWhatsApp(contato)` é vazio.

- [ ] **Step 1: Write the failing test** `__tests__/landingDaOportunidade.test.ts`:
  - `tokenDaLanding('/apresentacao/' + 'a'.repeat(64))` → `'a'.repeat(64)`; `'/apresentacao/abc'` → null; `'/espelho/' + 'a'.repeat(64)` → null.
  - `frasesDaLanding({ landing: { frases: [' A ', '', 'B'] }, subtitle: 'S' })` → `['A', 'B']`; `{ landing: null, subtitle: 'S' }` → `['S']`; sem nada → `[]`.
  - `motivoDoValorDaLanding(null, 100000)` e `(0, null)` → texto; `(50000, 100000)` → texto citando "R$ 100.000"; `(100000, 100000)` → null.
  - `motivoDoTelefone('(19) 9999')` → texto; `('(19) 99999-0000')` → null.
  - `linkDoWhatsappDaLanding(null, 'x')` → null; `('(19) 99999-0000', 'oi')` → `'https://wa.me/5519999990000?text=oi'`.
  - `landingService.ler` com `supabase.rpc` mockado (`vi.mock('../lib/supabase')`): `{valid:false}` → null; `{valid:true, estado:'encerrada', oportunidade:{…}}` → objeto `estado:'encerrada'`; chama `fn_landing_get` com `{ p_token }`.
  - `registrarInteresse` com resposta `{valid:false, motivo:'Valor abaixo do mínimo'}` → rejeita com essa mensagem.
- [ ] **Step 2:** `npx vitest run __tests__/landingDaOportunidade.test.ts` → FAIL.
- [ ] **Step 3:** Implementar o serviço (padrão de `services/espelhoPublicoService.ts`: `Resposta<T>`, `valid`) e as funções puras; mover `motivoDoValor` de `PortalOpportunities.tsx` para `motivoDoValorDaLanding` e importar lá; `OPP_COLS` + tipo.
- [ ] **Step 4:** `npx vitest run __tests__/landingDaOportunidade.test.ts __tests__/components/PortalOpportunities*.test.tsx` → PASS (se não houver teste do portal com esse nome, rodar `npx vitest run Opportunit`).
- [ ] **Step 5: Commit** — `"Landing da oportunidade E1: serviço e regras puras"`.

### Task 3: A página (seções)

**Files:**
- Create: `components/landing/LandingDaOportunidade.tsx` (monta as seções na ordem do spec), `components/landing/LandingAbertura.tsx`, `components/landing/LandingFrases.tsx`, `components/landing/LandingLocal.tsx` (Leaflet sob demanda), `components/landing/LandingNumeros.tsx`, `components/landing/LandingCronograma.tsx`, `components/landing/LandingRiscos.tsx`, `components/landing/landing.css` (se precisar de keyframes)
- Test: `__tests__/components/LandingDaOportunidade.test.tsx`

**Interfaces:**
- Consumes: `DadosDaLanding` (estado `'ativa'`), `frasesDaLanding` (Task 2); `reguaDosIndicadores`, `IndicadoresDoPainel` (`utils/imovibCalculoDaVersao`); `MarcoDoEstudo` (`utils/imovibCronograma`); `ImovibRisk`.
- Produces: `LandingDaOportunidade: React.FC<{ dados: Extract<DadosDaLanding, { estado: 'ativa' }>; rodape: React.ReactNode }>` — `rodape` é onde a Task 4 encaixa o interesse.

Decisões que o teste fixa:
- **Abertura:** mídia = 1º item de `capa_midias` (imagem ou vídeo; sem capa → `thumbnail_url`; sem nada → fundo escuro liso); título = `nomeParaOInvestidor(op)`; linha = tipo · cidade, UF. Aproximação lenta por CSS, desligada com `prefers-reduced-motion`.
- **Frases:** cada frase entra quando visível (IntersectionObserver); sem frases → seção some.
- **Local:** com `local.latitude/longitude` → mapa Leaflet (tiles `https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`, atribuição OSM) + endereço · bairro · cidade/UF; sem coordenada → só o texto; sem endereço nem cidade → seção some. Sem distâncias e sem "quem constrói".
- **Números:** só com `versao.calculo.indicadores`; VGV, lucro, TIR, VPL, margem, payback com o texto de `reguaDosIndicadores(ind, versao.calculo.graficos.curvaS.length)` (mesma régua do portal e do Resumo).
- **Cronograma:** `versao.calculo.graficos.marcos` com `mes != null`, em ordem de mês; rótulo + (`data` em "mmm/aaaa" ou "mês N").
- **Riscos:** `versao.relatorio.riscos` (já sem `so_interno`), do mais severo ao menos (mesma ordem de `ListasDaVersao` — extrair a função de severidade para reuso), com a mitigação; vazio → seção some.
- `<meta name="robots" content="noindex">` inserido no `head` enquanto a página está montada (removido ao desmontar).

- [ ] **Step 1: Write the failing test** `__tests__/components/LandingDaOportunidade.test.tsx` com uma fixture de `DadosDaLanding` (indicadores do Garden-like: tma 12, tirAnual 22, vpl 4883252, margemLiquidaPct 18, payback 'Mês 29', curvaS de 60 meses), `vi.mock('leaflet')`, `IntersectionObserver` e `matchMedia` falsos:
  - título e "Campinas, SP" na abertura;
  - as duas frases aparecem;
  - "acima da taxa mínima de 12% a.a." e "Mês 29 de 60" na seção de números;
  - marcos em ordem; risco `so_interno` nunca chega (a fixture não traz) e o mais severo vem primeiro;
  - sem `latitude` → nenhum `[data-testid="mapa-da-landing"]` e o endereço aparece; sem endereço e cidade → nenhuma região "Onde fica";
  - `versao: null` → nenhuma região "Os números" nem "Cronograma" nem "Riscos";
  - `document.head` tem `meta[name="robots"][content="noindex"]` montado e não tem depois do `unmount`;
  - `matchMedia('(prefers-reduced-motion: reduce)')` true → abertura sem a classe de aproximação.
- [ ] **Step 2:** `npx vitest run __tests__/components/LandingDaOportunidade.test.tsx` → FAIL.
- [ ] **Step 3:** Implementar as seções. Visual da peça de venda: fundo escuro, mídia em tela cheia, títulos grandes em serifa do sistema (`Georgia, 'Times New Roman', serif`), sem dependência nova de fonte; regiões com `aria-label` ("Abertura", "Onde fica", "Os números", "Cronograma", "Riscos").
- [ ] **Step 4:** `npx vitest run __tests__/components/LandingDaOportunidade.test.tsx __tests__/components/ViabilidadeDoInvestidor.test.tsx` → PASS (o segundo prova que a extração da severidade não mudou o portal).
- [ ] **Step 5: Commit** — `"Landing da oportunidade E1: página com abertura, frases, local, números, cronograma e riscos"`.

### Task 4: Interesse + WhatsApp, a porta pública e a rota

**Files:**
- Create: `components/landing/LandingInteresse.tsx`, `components/landing/LandingPublica.tsx`
- Modify: `App.tsx` (import lazy + `tokenDaLanding(window.location.pathname)` em `useMemo` + `if (landingToken) return <Suspense …><LandingPublica token={landingToken} /></Suspense>`, junto do Espelho público)
- Test: `__tests__/components/LandingPublica.test.tsx`

**Interfaces:**
- Consumes: `landingService.ler/registrarInteresse`, `motivoDoValorDaLanding`, `motivoDoTelefone`, `mensagemDeInteresse`, `linkDoWhatsappDaLanding` (Task 2); `LandingDaOportunidade` (Task 3).
- Produces: `LandingInteresse: React.FC<{ titulo: string; ticketMin: number | null; contatoWhatsapp: string | null; inicial: { nome: string; telefone: string | null } | null; enviar: (d: { nome: string; telefone: string; valor: number }) => Promise<void> }>` (a Task 6 reusa com outro `enviar`); `LandingPublica: React.FC<{ token: string }>`.

Comportamento:
- Formulário: nome e telefone vêm do `destinatario` (editáveis — D12), valor pretendido (campo de moeda do app); botão "Tenho interesse" desligado com o motivo (`motivoDoValorDaLanding` / `motivoDoTelefone` / "Informe seu nome.").
- Enviar → sucesso → com WhatsApp: `window.open(link, '_blank', 'noopener')` e texto "Interesse registrado. Abrimos o WhatsApp para você falar com a equipe."; sem WhatsApp: "Interesse registrado. A equipe vai falar com você." Erro → mensagem do servidor, campos mantidos.
- No celular o botão fica fixo no rodapé (abre o formulário); no computador o formulário é a última seção.
- `LandingPublica`: carregando; `null` → "Este link não está mais disponível." + nada da oportunidade; `estado:'encerrada'` → "A captação de <título> foi encerrada." + botão WhatsApp se houver contato; `ativa` → `LandingDaOportunidade` com `rodape = <LandingInteresse …/>`.

- [ ] **Step 1: Write the failing test** `__tests__/components/LandingPublica.test.tsx` (mock de `landingService`):
  - `ler` → null: "Este link não está mais disponível." e nenhum título;
  - `ler` → encerrada sem contato: texto de encerrada e nenhum link `wa.me`;
  - ativa: campos pré-preenchidos com o destinatário; valor 50.000 com `ticket_min` 100.000 → botão desligado com `title` citando o mínimo; valor 150.000 → envia `{ nome, telefone, valor: 150000 }`, chama `window.open` com `https://wa.me/55…?text=…` contendo o título;
  - ativa sem `contato_whatsapp`: depois de enviar, "A equipe vai falar com você." e `window.open` não chamado;
  - `registrarInteresse` rejeita "Valor abaixo do mínimo" → mensagem aparece e o valor continua no campo.
- [ ] **Step 2:** `npx vitest run __tests__/components/LandingPublica.test.tsx` → FAIL.
- [ ] **Step 3:** Implementar os dois componentes e a rota no `App.tsx` (mesmo molde do `espelhoPublicoToken`).
- [ ] **Step 4:** `npx vitest run __tests__/components/LandingPublica.test.tsx __tests__/espelhoPublico.test.ts` → PASS.
- [ ] **Step 5: Commit** — `"Landing da oportunidade E1: interesse com WhatsApp e rota /apresentacao/<token>"`.

### Task 5: Gestor — links, frases e origem do interesse

**Files:**
- Create: `components/investor/LinksDaLandingSheet.tsx`
- Modify: `components/investor/portal/PortalOportunidadeDetalhe.tsx` (`FaixaDoGestor`: botões "Links da apresentação" e "Ver apresentação" — este abre `urlDaLanding` de um link ativo ou cria um "Prévia do gestor" se não houver), `components/investor/OpportunityForm.tsx` (campo "Frases da apresentação", uma por linha → `landing.frases`), `components/investor/InterestsPanel.tsx` (quando `landing_link_id`: "via link de <nome>")
- Test: `__tests__/components/LinksDaLandingSheet.test.tsx`

**Interfaces:**
- Consumes: `landingService.listarLinks/criarLink/desligarLink/renovarLink`, `urlDaLanding` (Task 2); `linkWhatsApp`.
- Produces: `LinksDaLandingSheet: React.FC<{ open: boolean; onClose: () => void; opportunityId: string; tituloDaOportunidade: string }>`.

Comportamento do Sheet (guia §5/§6, `Sheet` do app): formulário "Para quem" (nome obrigatório, telefone opcional) → "Criar link"; lista dos links (nome, telefone, validade "até dd/mm/aaaa", situação Ativo/Desligado/Vencido) com ações por linha: Copiar link, Enviar pelo WhatsApp (`linkWhatsApp(telefone, "<título>: <url>")`, desligado com motivo sem telefone), Renovar 90 dias, Desligar (confirmação). Nada abaixo da tabela (§6.14): o formulário fica acima.

- [ ] **Step 1: Write the failing test** `__tests__/components/LinksDaLandingSheet.test.tsx` (mock do serviço):
  - criar com nome vazio → botão desligado com motivo; com "João Silva" → `criarLink(oppId, { nome: 'João Silva', telefone: null })` e a linha aparece;
  - "Enviar pelo WhatsApp" desligado sem telefone, com `title` dizendo o motivo;
  - "Desligar" pede confirmação e chama `desligarLink(id)`; a linha mostra "Desligado";
  - link com `expira_em` no passado aparece "Vencido" e "Renovar 90 dias" chama `renovarLink(id)`.
- [ ] **Step 2:** `npx vitest run __tests__/components/LinksDaLandingSheet.test.tsx` → FAIL.
- [ ] **Step 3:** Implementar o Sheet, os botões na `FaixaDoGestor`, o campo no formulário e a origem no painel.
- [ ] **Step 4:** `npx vitest run __tests__/components/LinksDaLandingSheet.test.tsx Oportunidade Interest OpportunityForm` → PASS; `bash scripts/check-ui-standard.sh components/investor/LinksDaLandingSheet.tsx` → exit 0 (e nos três arquivos modificados).
- [ ] **Step 5: Commit** — `"Landing da oportunidade E1: links do gestor, frases e origem do interesse"`.

### Task 6: Investidor cadastrado — "Ver apresentação" no portal

**Files:**
- Modify: `components/investor/portal/PortalOportunidadeDetalhe.tsx` (só com `portalToken` e sem `gestor`: botão "Ver apresentação" no cabeçalho, ao lado do PDF)
- Create: `components/landing/LandingNoPortal.tsx` (tela cheia sobre o portal, "Voltar ao portal")
- Test: `__tests__/components/LandingNoPortal.test.tsx`

**Interfaces:**
- Consumes: `landingService.lerPeloPortal`, `LandingDaOportunidade`, `LandingInteresse` (Tasks 2–4); `investorPortalTokenService.submitInterestByToken` (o interesse do investidor segue o caminho de hoje: `fn_investor_portal_submit_interest`, com `valor`).
- Produces: `LandingNoPortal: React.FC<{ portalToken: string; opportunityId: string; onVoltar: () => void }>`.

- [ ] **Step 1: Write the failing test** `__tests__/components/LandingNoPortal.test.tsx`: chama `lerPeloPortal('tok', 'opp1')`; o enviar do interesse chama `submitInterestByToken('tok', expect.objectContaining({ opportunityId: 'opp1', valor: 150000 }))`; nenhum `href`/texto da página contém `tok` (o token do portal não vaza); "Voltar ao portal" chama `onVoltar`.
- [ ] **Step 2:** `npx vitest run __tests__/components/LandingNoPortal.test.tsx` → FAIL.
- [ ] **Step 3:** Implementar e ligar o botão no detalhe.
- [ ] **Step 4:** `npx vitest run __tests__/components/LandingNoPortal.test.tsx PortalOportunidadeDetalhe Investor` → PASS.
- [ ] **Step 5: Commit** — `"Landing da oportunidade E1: Ver apresentação no Portal do Investidor"`.

### Task 7: Verificação, localhost e publicação

- [ ] **Step 1:** `npm run -s typecheck` → exit 0; `bash scripts/check-org-selector-guard.sh` → exit 0; `npx vitest run landing Landing Oportunidade Investidor investidor Interest` → tudo verde.
- [ ] **Step 2:** Vite na porta 5199 da frente; o usuário entra com a própria senha, cria um link para si no Garden, abre `/apresentacao/<token>` no computador e no celular, registra um interesse e confere o WhatsApp; abre "Ver apresentação" no portal de um investidor. Só segue com o "aprovado".
- [ ] **Step 3:** Commit do plano/desenho junto; PR; `gh pr checks --watch`; merge só com TODOS os jobs verdes (pesados pulados só com "0 arquivo(s)"); `DOMINIO=https://orcacloud.pages.dev bash scripts/conferir-producao.sh "Tenho interesse"` uma vez.
- [ ] **Step 4:** Memória do projeto: entrada nova da landing (rota, tabelas, decisões D1–D13, o que ficou para E2–E4).

---

## Entregas seguintes (esboço — plano próprio quando chegar a vez)

- **E2 — Vistas e lazer:** `landing.vistas[]` (nome, render, vídeo opcional, ordem) em Editar Oportunidade; seção
  "Escolha a vista" com fusão entre vistas e aproximação; pontos de lazer marcados à mão apontando para
  `empreendimento_common_areas` (categoria LAZER) — cartão com nome/descrição de lá.
- **E3 — Fachadas e unidades:** editor de fachada (torre, 4 cantos, faixa de andares, posições; homografia; ajuste
  por arrasto); RPC das unidades do empreendimento da oportunidade (situação de hoje; vendida destacada sem preço;
  preço só disponível com "Exibir preço"; nunca comprador); cartão da unidade; "situação de hoje".
- **E4 — Aberturas:** no Sheet de links, "abriu N vezes, última em …" (a tabela de acessos já grava desde a E1);
  avaliar profundidade de leitura.
