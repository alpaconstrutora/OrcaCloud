# Pareador de camadas e blocos — plano de implementação

> **Para quem executa:** superpowers:executing-plans (inline). Passos com `- [ ]`.

**Goal:** uma gaveta que pareia cada camada e cada bloco do DXF a um destino (papel + modelo), com o pareamento
mandando sobre o palpite pelo nome e lembrado por organização.

**Architecture:** tabela `blueprint_pareamentos_dxf` (org dona do estudo) + serviço; módulo puro
`utils/dxfPareamento.ts` que junta lembrado → palpite e calcula o que gravar; o kernel ganha `abrir`/`correr` em
`PapeisDeEsquadria`; gaveta `PareadorDeCamadas.tsx` substitui a lista de camadas e a de blocos do
`PainelImportarDxf`.

**Tech Stack:** React + TS, Supabase (Postgres/RLS), Vitest + Testing Library.

**Spec:** `docs/planos/2026-12-15-pareador-de-camadas.md`

## Pedido original

> "AVALIE MINHA SUGESTÃO DE MELHORARMOS O pareador de camadas na hora da importação? De um lado listar todas as
> camadas da planta importada, do outro lado, todos os componentes com campo de busca. Assim nada falha, e se
> usuário não fizer isso continuaria pela lógica atual" — depois "sim" ao esboço, "lembrar." e "opcao A" (tabela).

## Global Constraints

- Repositório público: testes com nomes NEUTROS ("ESQ-PC", "ESQ-PA", "PAR-15"), nada do Garden.
- Migration por `npx supabase db query --linked -f`, nunca `db push`; prefixo `aplicar_20271215100000` (livre:
  nenhum `20271215*` em `supabase/migrations`).
- Policies de uma perna: `COALESCE((organization_id) IN (SELECT public.minhas_orgs_membro()), false)` (REGRA #7).
- Organização do lembrar e dos modelos oferecidos = `study.organization_id` (REGRA #5), nunca o seletor do topo.
- UI: `Sheet` padrão, campos `h-9 bg-white border-gray-300`, sem caixa alta, botão desligado com o motivo no
  `title`; `bash scripts/check-ui-standard.sh` em todo `.tsx` novo/alterado.
- Sem pareamento nenhum, o resultado da importação é idêntico ao de hoje (as réguas de `dxfPlantasReais` seguem).
- Rodar só os testes afetados na máquina (`--changed origin/main`, REGRA #10); tsc com
  `node --max-old-space-size=12288 node_modules/typescript/bin/tsc --noEmit -p .`.

## Review Focus

1. Topo do app noutra organização que não a do estudo → a gaveta oferece só os modelos da org do estudo (lista
   vazia = só "sem modelo"), e o lembrado da org do estudo continua valendo. Teste na Task 5.
2. Camada com nome de correr ("Porta de Deslizar") pareada a **Porta de abrir** → nenhuma porta de correr sai dela
   (o pareado vence o nome também para DESLIGAR). Teste na Task 3.
3. Duas camadas cujos nomes comparáveis coincidem ("PAR 15" e "Par-15") → um lembrado só, aplicado às duas, sem
   erro de chave duplicada ao gravar. Teste na Task 2.
4. Falha ao gravar o lembrar (RLS, rede) → a importação acontece e o erro aparece no painel. Teste na Task 5.
5. "Gerar as que faltam" pela prancha guardada com camada pareada a Só fundo de nome de parede → ela não aparece
   como faltando. Teste na Task 5.

---

### Task 1: Tabela `blueprint_pareamentos_dxf`

**Files:**
- Create: `supabase/migrations/aplicar_20271215100000_blueprint_pareamentos_dxf.sql`
- Test: `__tests__/pareamentosDxfMigration.test.ts` (trava de texto, molde `plantaAreaDoDesenhoMigration.test.ts`)

**Interfaces:**
- Produces: tabela `public.blueprint_pareamentos_dxf (organization_id uuid NOT NULL REFERENCES organizations(id) ON
  DELETE CASCADE, tipo text CHECK IN ('CAMADA','BLOCO'), nome text NOT NULL CHECK (nome <> ''), nome_original text
  NOT NULL, papel text CHECK IN ('PAREDE','ABRIR','CORRER','JANELA','GUARDA_CORPO','MURO','TERRENO','COMPONENTE',
  'FUNDO'), modelo_id uuid NULL, updated_by uuid, updated_at timestamptz DEFAULT now(), PRIMARY KEY
  (organization_id, tipo, nome))`. `modelo_id` sem FK (vem de duas tabelas de modelo).

- [ ] **Step 1: teste (vermelho)** — `it`s: cria a tabela com a PK `(organization_id, tipo, nome)`; `ENABLE ROW LEVEL
  SECURITY`; quatro policies (SELECT, INSERT, UPDATE, DELETE) e todas com `minhas_orgs_membro()`; `REVOKE ALL ...
  FROM PUBLIC, anon, authenticated` + `GRANT SELECT, INSERT, UPDATE, DELETE ... TO authenticated`; nenhuma `CREATE
  OR REPLACE FUNCTION`; `SET lock_timeout`.
- [ ] **Step 2:** `node --max-old-space-size=8192 node_modules/vitest/vitest.mjs run __tests__/pareamentosDxfMigration.test.ts` → FAIL (arquivo não existe).
- [ ] **Step 3:** escrever a migration (cabeçalho como o de `aplicar_20271214400000`: pedido, REGRA #7, "aplicar à
  mão, nunca db push"). UPDATE com `USING` e `WITH CHECK` iguais.
- [ ] **Step 4:** teste → PASS.
- [ ] **Step 5:** commit `feat(planta): tabela blueprint_pareamentos_dxf (pareador de camadas)`.

### Task 2: Módulo puro + serviço do lembrar

**Files:**
- Create: `utils/dxfPareamento.ts`, `services/blueprintPareamentosDxfService.ts`
- Test: `__tests__/dxfPareamento.test.ts`

**Interfaces:**
- Produces (em `utils/dxfPareamento.ts`):
  - `type PapelDoPareamento = 'PAREDE'|'ABRIR'|'CORRER'|'JANELA'|'GUARDA_CORPO'|'MURO'|'TERRENO'|'COMPONENTE'|'FUNDO'`
  - `interface Destino { papel: PapelDoPareamento; modeloId: string | null }`
  - `interface Lembrado { tipo: 'CAMADA'|'BLOCO'; nome: string /* nomeParaComparar */; nomeOriginal: string; destino: Destino }`
  - `chaveDoPareamento(tipo, nomeNoArquivo): string` = `${tipo}:${nomeParaComparar(nome)}`
  - `destinosIniciais(entradas: { tipo: 'CAMADA'|'BLOCO'; nome: string }[], lembrados: Lembrado[], modelosIds: ReadonlySet<string>): { destinos: Map<string /*nome no arquivo, prefixado pelo tipo*/, Destino>; avisos: string[] }` —
    só os nomes com lembrado entram em `destinos`; lembrado com `modeloId` fora de `modelosIds` entra com `modeloId:
    null` e gera aviso `o modelo lembrado para "<nome>" não está no cadastro`.
  - `oQueGravar(mexidos: Map<string, Destino | 'AUTOMATICO'>, entradas): { gravar: Lembrado[]; apagar: { tipo; nome }[] }` —
    deduplica por chave (último vence).
- Produces (serviço): `listarPareamentos(organizationId: string): Promise<Lembrado[]>`,
  `gravarPareamentos(organizationId: string, gravar: Lembrado[], apagar: { tipo; nome }[]): Promise<void>`
  (upsert `onConflict: 'organization_id,tipo,nome'`, delete por `in`; erro do Supabase vira `throw new Error(msg)`).
- Consumes: `nomeParaComparar` de `utils/dxfModeloDaCamada.ts`.

- [ ] **Step 1: testes (vermelho)** — `destinosIniciais`: lembrado casa "Par-15" com "PAR 15"; sem lembrado o nome
  não aparece (fica para o palpite); modelo fora do conjunto → `modeloId: null` + 1 aviso; `oQueGravar`: Automático
  vira `apagar`; duas camadas com a mesma chave geram UM `gravar` (Review Focus 3); camada e bloco de mesmo nome são
  chaves diferentes.
- [ ] **Step 2:** rodar `__tests__/dxfPareamento.test.ts` → FAIL.
- [ ] **Step 3:** implementar os dois arquivos (serviço no molde de `services/blueprintOpeningTypeService.ts`).
- [ ] **Step 4:** → PASS. **Step 5:** commit.

### Task 3: O reconhecimento obedece `abrir` e `correr`

**Files:**
- Modify: `utils/dxfParaKernel.ts` (`PapeisDeEsquadria`, `aberturasDoDxf`: `camadaDePorta`, `esquadriaDoTraco`, o
  filtro de `deCorrer`, os arcos)
- Test: `__tests__/dxfPareamentoNoReconhecimento.test.ts`

**Interfaces:**
- Produces: `PapeisDeEsquadria { janela?; porta?; abrir?: readonly string[]; correr?: readonly string[] }`.
  Regras: camada em `correr` → traço é `'correr'` como se o nome dissesse correr (depois só do `BLOCO_DE_JANELA` e
  do `NOME_QUE_NAO_E_ESQUADRIA` do bloco), e os arcos dela não viram porta de abrir; camada em `abrir` → traço sem
  bloco de porta/janela não é esquadria (`null`), mesmo com nome de correr; ambas contam como camada de porta onde
  hoje `camadaDePorta` vale. Sem `abrir`/`correr`, nada muda.

- [ ] **Step 1: testes (vermelho)** — parede com buraco de 700 + folha estacionada na camada "ESQ-PC"
  (geometria do teste de `dxfVaoLivreNaFace` "entre duas paredes alinhadas"): sem papéis de porta para ela → nenhuma
  correr; com `correr: ['ESQ-PC']` → `[700]`. Camada "Porta de Deslizar" com folha cobrindo o vão: hoje correr; com
  `abrir: ['Porta de Deslizar']` → nenhuma correr (Review Focus 2). Arco de porta na camada "ESQ-PC" com `correr`
  → nenhuma porta de abrir.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** o arquivo novo + `dxfVaoLivreNaFace` +
  `dxfPlantasReais` (local) → PASS. **Step 5:** commit.

### Task 4: A gaveta `PareadorDeCamadas`

**Files:**
- Create: `components/blueprint/PareadorDeCamadas.tsx`
- Test: `__tests__/components/PareadorDeCamadas.test.tsx`

**Interfaces:**
- Props: `{ aberto: boolean; onFechar(): void; nomeDoArquivo: string; nomeDoPavimento: string | null;
  camadas: { nome: string; segmentos: number; arcos: number }[]; blocos: { nome: string; quantas: number }[];
  destinos: Map<string, Destino> /* chave = chaveDoPareamento */; automatico: (tipo, nome) => string /* texto
  "Automático: …" */; modelos: ModeloDaImportacao[]; avisos: string[];
  onAplicar(r: { destinos: Map<string, Destino>; mexidos: Map<string, Destino | 'AUTOMATICO'>; lembrar: boolean }): void }`.
- Textos fixos (do esboço aprovado): título "Parear camadas e blocos"; busca "Buscar camada ou bloco…"; filtro
  "Situação" (Todas / Pareadas / No automático); seções "Camadas · N" e "Blocos · N"; à direita, grupos "Paredes",
  "Portas de abrir", "Portas de correr", "Janelas", "Guarda-corpos", "Muros", "Lote/terreno", "Móveis e louças",
  "Outros" ("Só fundo (não vira nada)", "Automático"); sem modelo: "Qualquer <categoria>"; botão no item: "Parear N";
  rodapé "Lembrar estes pareamentos nos próximos arquivos desta organização" (ligado), "Cancelar", "Aplicar e
  reconhecer". Camada só recebe destinos de camada; bloco só "Móveis e louças" e Outros (os outros itens desligados
  com o motivo no `title`). Porta com `esquadria.kind === 'sliding'` mora em "Portas de correr" (papel CORRER).

- [ ] **Step 1: testes (vermelho)** — marcar 2 camadas + clicar num modelo de correr → as duas mostram o modelo e
  `onAplicar` recebe as duas em `mexidos` com papel CORRER; ✕ desfaz para "Automático: …"; busca à direita filtra por
  nome; filtro "Pareadas"; item de parede desligado com bloco marcado (title com o motivo); caixa "Lembrar"
  desligada vai em `lembrar: false`; aviso de modelo ausente aparece.
- [ ] **Step 2:** → FAIL. **Step 3:** implementar. **Step 4:** → PASS; `check-ui-standard.sh` limpo.
  **Step 5:** commit.

### Task 5: O painel usa a gaveta e o lembrar

**Files:**
- Modify: `components/blueprint/PainelImportarDxf.tsx`, `components/blueprint/BlueprintEditor.tsx` (passar
  `organizacaoDoEstudo={study.organization_id}` e filtrar `modelosDaImportacao` por `organizationId ===
  study.organization_id`)
- Modify (migrar para o fluxo da gaveta, mesmas asserções de resultado): `__tests__/components/PainelImportarDxfModelo.test.tsx`,
  `__tests__/components/PainelImportarDxfMovel.test.tsx`, e o que mais em `PainelImportarDxf*.test.tsx` usar o
  seletor "Camada X" / "Modelo da camada X"
- Test novo: `__tests__/components/PainelImportarDxfPareador.test.tsx` (serviço mockado)

**Interfaces:**
- Consumes: Tasks 2–4. O painel: `PapelDaCamada` ganha `'ABRIR' | 'CORRER' | 'FUNDO'`; o botão "Parear camadas e
  blocos · X de Y pareados" ocupa o lugar da lista de camadas (linhas ~1029–1083) e da lista de blocos; "As que
  dizem parede" e "Apontar a linha do lote no desenho" ficam. Ao `preparar` e em `usarODaPrancha`:
  `listarPareamentos(organizacaoDoEstudo)` → `destinosIniciais` por cima do palpite de hoje. FUNDO: segmentos/arcos
  da camada ou do bloco saem de `lido` (junto dos blocos pareados a móvel). `aberturasDoDxf` recebe `abrir` e
  `correr`. `camadasQueFaltam`: parede = pareada PAREDE ∪ (nome de parede e não pareada a outra coisa).
  Aplicar com `lembrar` → `gravarPareamentos(oQueGravar(...))`; erro → `setErro("Os pareamentos não foram
  lembrados: …")` sem desfazer nada. `listarPareamentos` que falha → importa pelo palpite e avisa ("Os pareamentos
  lembrados não foram lidos: …").

- [ ] **Step 1: testes (vermelho)** — lembrado CORRER para "ESQ-PC" abre pareado e a prévia conta a porta de
  correr; Aplicar grava só o mexido; gravação rejeitada → mensagem e importação feita (Review Focus 4); org do topo
  ≠ do estudo → `listarPareamentos` chamado com a do estudo e só modelos dela na gaveta (Review Focus 1); prancha
  guardada com "PAR-15" pareada a FUNDO → fora de "camadas que faltam" (Review Focus 5).
- [ ] **Step 2:** → FAIL. **Step 3:** implementar + migrar os testes antigos. **Step 4:** `--changed origin/main`
  verde, tsc limpo, `check-ui-standard.sh` nos dois `.tsx`. **Step 5:** commit.

### Task 6: Publicar e conferir

- [x] Revisor do ramo inteiro (modelo mais capaz) com este plano, a spec e o Review Focus; correções com teste.
  (15/12: 3 importantes corrigidos com teste em 661969c29; 8 menores adiados, listados no PR.)
- [x] Aplicar a migration ANTES do merge (tabela nova, só soma; o app publicado não a usa ainda):
  `npx supabase db query --linked -f supabase/migrations/aplicar_20271215100000_blueprint_pareamentos_dxf.sql`;
  conferir por SELECT em `pg_policies` as 4 policies e `relrowsecurity = true`. (15/12: aplicada; RLS true, 4 policies, anon sem SELECT.)
- [ ] PR (skill `pr`), CI todo verde, main parado, merge com `--match-head-commit`, `conferir-producao.sh`.
- [ ] Caso real (Garden), pelo usuário: abrir a importação da prancha do tipo, parear e aplicar; reabrir a
  importação e ver tudo pareado. Eu confiro por SELECT em `blueprint_pareamentos_dxf` da org do Garden.
