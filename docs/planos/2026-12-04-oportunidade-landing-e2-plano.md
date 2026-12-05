# Landing da oportunidade — Plano de implementação (Entrega 2: vistas e lazer)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A landing ganha a seção "Escolha a vista": renders (ou vídeo) grandes, que trocam com fusão e aproximam devagar,
com pontos de lazer marcados à mão que abrem um cartão com nome, descrição e área, lidos de Empreendimento › Áreas
comuns. O gestor monta as vistas e marca os pontos em Editar Oportunidade.

**Architecture:** As vistas moram em `investor_opportunities.landing.vistas` (jsonb que já existe e já chega à landing
inteiro via `fn_landing_resposta`), sem tabela nova. O ponto guarda só a posição (fração 0–1 da imagem) e o `area_id`.
O cartão vem do servidor: `fn_landing_resposta` passa a devolver `areas_de_lazer` (só as áreas LAZER do empreendimento
da oportunidade que algum ponto usa). Front: regras puras em `utils/landingDaOportunidade.ts`, seção
`components/landing/LandingVistas.tsx`, editor `components/investor/CampoDasVistas.tsx`.

**Tech Stack:** React + TypeScript (Vite), Supabase/Postgres (plpgsql), Vitest + Testing Library.

**Spec:** `docs/planos/2026-12-04-oportunidade-landing-design.md` (D6–D9, "Vistas, fachadas e pontos"). Plano da E1:
`docs/planos/2026-12-04-oportunidade-landing-plano.md` (E1 já implementada nesta frente; E1 e E2 publicam juntas).

**Decisões do usuário (04/12):** lazer = **opção 1**: cada espaço (Piscina, Salão de festas, Bazar…) é cadastrado em
Empreendimento › Áreas comuns (categoria Lazer), e o cartão lê de lá; teste com foto do Pexels apontada pelo endereço
(sem download, sem Storage).

## Global Constraints

- Migration nova: `supabase/migrations/aplicar_20271204220000_landing_vistas_e_lazer.sql`; aplicar com
  `npx supabase db query --linked -f <arquivo>` **só com autorização do usuário**, ANTES do merge; nunca `supabase db push`.
- `fn_landing_resposta` continua sem EXECUTE para ninguém (miolo); anon só chega por `fn_landing_get` /
  `fn_investor_portal_get_landing`.
- O cartão do lazer mostra só `name`, `description`, `area` da área comum — nunca `empreendimento_id`, torre, pavimento.
- Um lugar só (§18.1): vistas e pontos se editam só em Editar Oportunidade; nome/descrição da área só em Empreendimento ›
  Áreas comuns (o editor das vistas não edita a área, só escolhe).
- Imagem e vídeo da vista: mesmo bucket e limites da capa (`investorPortalService.enviarCapa` /
  `apagarCapaEnviada`: JPG/PNG/WEBP até 5 MB, MP4 até 50 MB).
- **O ponto acompanha a imagem em qualquer largura:** a imagem da vista é desenhada inteira (`w-full h-auto`, sem
  `object-cover`/recorte) dentro de um contêiner `relative`; o ponto fica em `left: x*100%`, `top: y*100%` desse
  contêiner; a aproximação (`scale`) é aplicada ao contêiner, com os pontos dentro.
- Movimento só sem `prefers-reduced-motion` (`useMovimentoReduzido`): sem ele, troca seca, sem aproximação e vídeo não
  toca (fica a imagem).
- Botão desligado sempre diz o motivo; tela do gestor passa em `bash scripts/check-ui-standard.sh <arquivo>`.
- Rótulos (cópia fixa): seção "Escolha a vista"; editor "Vistas da apresentação", "Adicionar vista", "Nome da vista",
  "Vídeo (opcional)", "Marcar lazer", "Área de lazer", "Tirar ponto".

## Review Focus

1. **Área apagada, renomeada ou tirada da categoria Lazer depois de marcada** → o ponto some da landing (sem cartão vazio
   nem "undefined"); renomeada mostra o nome novo. (Task 1 conferência + Task 3 teste.)
2. **Largura da tela diferente da do gestor (celular × monitor)** → o ponto fica sobre o mesmo lugar do render. (Global
   Constraint; Task 3 teste do estilo `left/top` em %.)
3. **Vista sem imagem, ou endereço que não carrega** → o editor não salva vista sem imagem (motivo no botão); na landing,
   a imagem que falha (`onError`) tira a vista da escolha; sem vistas válidas, a seção não existe. (Tasks 2, 3, 4.)
4. **Teclado e toque:** ponto é `<button>` com `aria-label` = nome da área e área de toque ≥ 44 px; Esc fecha o cartão
   e o foco volta ao ponto. (Task 3.)
5. **Salvar a oportunidade** preserva `landing.frases` e qualquer outra chave de `landing`, e a ordem das vistas.
   (Task 4.)

---

### Task 1: Banco — cartões do lazer na resposta da landing

**Files:**
- Create: `supabase/migrations/aplicar_20271204220000_landing_vistas_e_lazer.sql`
- Test: `__tests__/landingDaOportunidadeLazer.test.ts` (trava de texto, no estilo de `landingDaOportunidadeRecorte.test.ts`)

**Interfaces:**
- Produces: `fn_landing_resposta(...)` → `oportunidade.areas_de_lazer: {id, nome, descricao, area}[]` (sempre array).

- [ ] **Step 1: Teste de trava** — o arquivo existe; recria `fn_landing_resposta` com a mesma assinatura; contém
  `'areas_de_lazer'`, `category = 'LAZER'`, `jsonb_typeof(` (guarda de array antes de `jsonb_array_elements`);
  repete `REVOKE ALL ON FUNCTION public.fn_landing_resposta(public.investor_opportunities, text, text) FROM PUBLIC, anon, authenticated`;
  não contém `GRANT EXECUTE ON FUNCTION public.fn_landing_resposta`; tem bloco `DO $V$` de conferência.
- [ ] **Step 2:** `npx vitest run __tests__/landingDaOportunidadeLazer.test.ts` → FAIL (arquivo não existe).
- [ ] **Step 3: Migration.** `CREATE OR REPLACE` de `fn_landing_resposta` a partir da versão de
  `aplicar_20271204210000_landing_recorte_e_teto.sql`, mudando só o objeto `oportunidade`:
  - empreendimento da oportunidade = a mesma regra da vitrine (`empreendimentos` com `imovib_study_id` e
    `organization_id` da oportunidade, `ORDER BY created_at LIMIT 1`; comentário apontando a vitrine);
  - `areas_de_lazer` = `jsonb_agg({id, nome: name, descricao: description, area})` das áreas desse empreendimento com
    `category = 'LAZER'` cujo `id::text` aparece em algum `landing.vistas[].pontos[].area_id`, ordenado por
    `sort_order, name`; `'[]'` quando nada (inclusive `landing` nulo, `vistas` que não é array, ponto sem `area_id`).
  - Conferência `DO $V$`: miolo segue sem EXECUTE para anon; para cada oportunidade publicada,
    `jsonb_typeof(r->'oportunidade'->'areas_de_lazer') = 'array'` e nenhum item tem chave fora de `{id,nome,descricao,area}`.
- [ ] **Step 4:** teste do Step 1 → PASS.
- [ ] **Step 5: Aplicar** — pedir autorização ao usuário; `npx supabase db query --linked -f supabase/migrations/aplicar_20271204220000_landing_vistas_e_lazer.sql`
  → sem erro (a conferência passa). A leitura real com pontos marcados é conferida no localhost (Task 5).
- [ ] **Step 6: Commit** — `"Landing da oportunidade E2: cartões do lazer na resposta da landing"`.

### Task 2: Regras puras e tipos

**Files:**
- Modify: `utils/landingDaOportunidade.ts`, `services/landingDaOportunidadeService.ts`
- Test: `__tests__/landingDaOportunidade.test.ts` (acrescentar)

**Interfaces:**
- Produces (em `utils/landingDaOportunidade.ts`):
  - `interface PontoDeLazer { area_id: string; x: number; y: number }` (x, y em fração 0–1 da imagem)
  - `interface VistaDaLanding { id: string; nome: string; imagem_url: string; video_url?: string | null; pontos: PontoDeLazer[] }`
  - `LandingDaOportunidadeConfig` ganha `vistas?: VistaDaLanding[]`
  - `vistasDaLanding(op: { landing?: unknown }): VistaDaLanding[]` — lê o jsonb com tolerância
  - `pontosComArea(vista: VistaDaLanding, areas: readonly AreaDeLazer[]): { ponto: PontoDeLazer; area: AreaDeLazer }[]`
  - `motivoDasVistas(vistas: readonly VistaDaLanding[]): string | null` — motivo de não poder salvar
- Produces (em `services/landingDaOportunidadeService.ts`): `interface AreaDeLazer { id: string; nome: string; descricao: string | null; area: number | null }`;
  `OportunidadeDaLanding` ganha `areas_de_lazer?: AreaDeLazer[]`.

- [ ] **Step 1: Testes que falham:**
  - `vistasDaLanding` descarta vista sem `imagem_url` (ou só espaços), item que não é objeto, `vistas` que não é
    array; nome vazio vira `"Vista N"` (N = posição entre as válidas); ponto com x/y fora de 0–1 é preso a 0–1; ponto
    sem `area_id` ou com x/y não numérico é descartado; mantém a ordem.
  - `pontosComArea` devolve só os pontos cuja área está em `areas`, com a área junto.
  - `motivoDasVistas([{…imagem_url: ''}])` → `'Escolha a imagem da vista 1.'`; vista com ponto sem área →
    `'Escolha a área de lazer de cada ponto da vista "<nome>".'`; tudo certo → `null`.
- [ ] **Step 2:** `npx vitest run __tests__/landingDaOportunidade.test.ts` → FAIL nos novos.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS; `npm run -s typecheck` → exit 0.
- [ ] **Step 5: Commit** — `"Landing da oportunidade E2: regras das vistas e pontos"`.

### Task 3: A seção "Escolha a vista"

**Files:**
- Create: `components/landing/LandingVistas.tsx`
- Modify: `components/landing/LandingDaOportunidade.tsx` (entre as frases e "Onde fica", como no desenho),
  `components/landing/landing.css` (fusão e aproximação da vista)
- Test: `__tests__/components/LandingVistas.test.tsx` (`// @vitest-environment jsdom` na 1ª linha)

**Interfaces:**
- Consumes: `vistasDaLanding`, `pontosComArea`, `AreaDeLazer` (Task 2); `useMovimentoReduzido`.
- Produces: `LandingVistas: React.FC<{ vistas: VistaDaLanding[]; areas: AreaDeLazer[] }>` (retorna `null` sem vistas).

Desenho: palco à esquerda (≥ lg) com a vista ativa; à direita a lista "Escolha a vista" (botões com `aria-pressed`);
no celular a lista vira uma fileira rolável acima do palco; com uma vista só, não há lista. Fusão: a vista que sai fica
por cima, `absolute inset-0`, e some em ~900 ms; a que entra aproxima devagar (como `landing-aproxima`). Vídeo, se houver
e sem movimento reduzido: `<video autoPlay muted loop playsInline poster={imagem_url}>` no lugar da imagem. Ponto:
`<button>` 44 × 44 px transparente com um disco dourado de ~14 px e anel pulsando (parado com movimento reduzido).
Cartão: nome (serifa), descrição, "N m²" quando `area`; no celular abaixo do palco, a partir de `sm` sobre o canto
inferior esquerdo do palco; um cartão por vez; trocar de vista fecha.

- [ ] **Step 1: Testes que falham:**
  - sem vistas → nada renderiza (`container.firstChild` nulo);
  - duas vistas → heading "Escolha a vista"; clicar na 2ª deixa `aria-pressed="true"` nela e o `<img>` ativo com o
    `src` dela; uma vista só → sem o heading;
  - ponto com área → `button` com nome "Piscina", estilo `left: 25%` e `top: 40%` (x 0.25, y 0.4); ponto de área
    ausente em `areas` → não renderiza;
  - clicar no ponto mostra o cartão com nome, descrição e "120 m²"; Esc fecha e o foco volta ao ponto;
  - `matchMedia` reduzido → nenhum elemento com a classe de aproximação e nenhum `<video>` mesmo com `video_url`;
  - `fireEvent.error` no `<img>` da 2ª vista → ela sai da lista; se era a única, a seção some;
  - em `LandingDaOportunidade.test.tsx`: oportunidade com `landing.vistas` e `areas_de_lazer` mostra "Escolha a vista"
    antes de "Onde fica" (ordem no DOM).
- [ ] **Step 2:** `npx vitest run __tests__/components/LandingVistas.test.tsx __tests__/components/LandingDaOportunidade.test.tsx` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS; `npm run -s typecheck` → exit 0.
- [ ] **Step 5: Commit** — `"Landing da oportunidade E2: seção Escolha a vista com pontos de lazer"`.

### Task 4: O editor das vistas em Editar Oportunidade

**Files:**
- Create: `components/investor/CampoDasVistas.tsx`
- Modify: `components/investor/OpportunityForm.tsx` (seção logo abaixo da Capa; `landingParaSalvar` inclui `vistas`;
  botão Salvar desligado com `motivoDasVistas` no `title`)
- Test: `__tests__/components/CampoDasVistas.test.tsx` (`// @vitest-environment jsdom`); os casos do formulário em
  `__tests__/components/OportunidadeCapaEnviada.test.tsx` (já monta o `OpportunityForm` com os mocks certos)

**Interfaces:**
- Consumes: `VistaDaLanding`, `motivoDasVistas` (Task 2); `investorPortalService.enviarCapa/apagarCapaEnviada`;
  `empreendimentoService.listCommonAreas(empreendimentoId)` filtrado por `category === 'LAZER'`;
  `lido.local.empreendimento_id` e `lido.fotos` que o formulário já lê.
- Produces: `CampoDasVistas: React.FC<{ organizationId: string; empreendimentoId: string | null; vistas: VistaDaLanding[]; onChange: (v: VistaDaLanding[]) => void; imagens: { url: string; legenda: string | null }[] }>`
  (`imagens` = fotos do empreendimento + imagens da capa, sem repetir).

Comportamento: "Adicionar vista" cria `{ id: crypto.randomUUID(), nome: '', imagem_url: '', pontos: [] }`. Cada vista:
"Nome da vista"; imagem por envio (ImageDropzone, JPG/PNG/WEBP) ou escolhida entre `imagens`; "Vídeo (opcional)" por
envio (MP4) com o aviso "mesmo enquadramento da imagem"; subir/descer/tirar (arquivo enviado nesta edição e tirado é
apagado do bucket, como na capa). "Marcar lazer" abre a imagem grande: clique na imagem com nenhum ponto escolhido cria
ponto na posição clicada (fração do retângulo da imagem) com a 1ª área ainda não usada; clique num ponto o escolhe e o
próximo clique na imagem o move; abaixo da imagem, a lista dos pontos com o select "Área de lazer" e "Tirar ponto".
Desligado com motivo: "Marcar lazer" sem imagem → "Escolha a imagem da vista primeiro."; sem empreendimento → "Ligue um
empreendimento ao estudo para marcar o lazer."; sem áreas Lazer → "Cadastre as áreas de lazer em Empreendimento ›
Áreas comuns." (texto também visível, não só no `title`).

- [ ] **Step 1: Testes que falham:**
  - "Adicionar vista" chama `onChange` com uma vista nova vazia;
  - escolher uma das `imagens` grava `imagem_url`;
  - com áreas mockadas, "Marcar lazer" + clique na imagem (mock de `getBoundingClientRect` 200×100, clique em 50,25)
    cria `{ area_id: <1ª área>, x: 0.25, y: 0.25 }`; escolher o ponto e clicar em 100,50 move para 0.5/0.5;
    "Tirar ponto" remove;
  - sem `empreendimentoId` → "Marcar lazer" desligado com o motivo no `title` e na tela;
  - em `OpportunityForm`: salvar com `landing.frases` e vistas grava `landing` com as duas chaves e a ordem das vistas;
    vista sem imagem → Salvar desligado com "Escolha a imagem da vista 1." no `title`.
- [ ] **Step 2:** `npx vitest run __tests__/components/CampoDasVistas.test.tsx __tests__/components/OportunidadeCapaEnviada.test.tsx` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS; `npm run -s typecheck` → exit 0; `bash scripts/check-ui-standard.sh components/investor/CampoDasVistas.tsx`
  e `… components/investor/OpportunityForm.tsx` → exit 0.
- [ ] **Step 5: Commit** — `"Landing da oportunidade E2: editor das vistas e dos pontos de lazer"`.

### Task 5: Verificação, localhost e publicação (E1 + E2 juntas)

- [ ] **Step 1:** `npm run -s typecheck`; `bash scripts/check-org-selector-guard.sh`; `npx vitest run landing Landing Oportunidade Investidor investidor Interest CampoDas`
  → tudo verde (falhas antigas fora da frente, se houver, listadas pelo nome).
- [ ] **Step 2: Dados de teste** (cada um com autorização do usuário):
  - o usuário cadastra no Garden, em Empreendimento › Áreas comuns, categoria Lazer: Piscina, Salão de festas, Bazar
    (e o que mais houver nos renders), com descrição;
  - conferir a licença na página do Pexels da foto 1 (`pexels.com/photo/…-2986231/`) e o endereço direto da imagem;
    gravar no Garden, por SQL, `landing.vistas = [{ id, nome: 'Vista aérea', imagem_url: <endereço do Pexels>, pontos: [] }]`
    preservando `landing.frases` (`jsonb_set`), e as 4 imagens de lazer da capa como vistas, se o usuário quiser.
- [ ] **Step 3:** Vite 5199 da frente; o usuário entra com a própria senha, marca os pontos na vista aérea em Editar
  Oportunidade, abre o link da apresentação no computador e no celular (troca de vista, pontos, cartão, Esc), e a E1
  inteira (interesse + WhatsApp, "Ver apresentação" no portal). Só segue com o "aprovado".
- [ ] **Step 4:** antes da publicação, trocar a foto do Pexels pelos renders reais (ou o usuário decide manter só para
  teste e apagar a vista). PR único com E1 + E2 (plano/desenho junto); `gh pr checks --watch`; merge só com TODOS os
  jobs verdes; `DOMINIO=https://orcacloud.pages.dev bash scripts/conferir-producao.sh "Tenho interesse"` uma vez.
- [ ] **Step 5:** memória do projeto: entrada da landing (rota, tabelas, D1–D13, vistas em `landing.vistas`, cartão
  lido das Áreas comuns, o que ficou para E3–E4).
