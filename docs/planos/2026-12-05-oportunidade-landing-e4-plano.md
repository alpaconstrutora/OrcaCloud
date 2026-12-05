# Landing da oportunidade E4 — aberturas no Sheet de links — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Na janela "Links da apresentação", o gestor vê para cada link quantas vezes ele foi aberto e quando foi a última vez; aberturas de quem é da organização da oportunidade deixam de ser gravadas.

**Architecture:** As aberturas já são gravadas por `fn_landing_get` em `oportunidade_landing_acessos` desde a E1. Uma migration recria `fn_landing_get` para não gravar quando quem abre é membro da organização do link ou superadmin. O front lê contagem e última abertura junto com os links (embed do PostgREST, sob a RLS que já existe: só owner/admin) e mostra numa coluna nova.

**Tech Stack:** React + TS (Vite), Supabase (PostgREST embed, plpgsql), Vitest + Testing Library.

**Spec:** `docs/planos/2026-12-04-oportunidade-landing-design.md` §Aberturas e D12 ("aberturas contam por link").

## Global Constraints

- Decisões do usuário (05/12): **rolagem fica fora**; **aberturas de membro da organização da oportunidade (e de superadmin) não são gravadas**; **apagar as 36 aberturas de teste** já gravadas.
- Banco: migration aplicada com `npx supabase db query --linked -f`, com autorização do usuário, antes do merge; nunca `supabase db push`.
- Ao recriar `fn_landing_get`: manter `SECURITY DEFINER`, `SET search_path = public`, `REVOKE ALL … FROM PUBLIC` e `GRANT EXECUTE … TO anon, authenticated, service_role`.
- Botão/ícone desligado sempre diz o motivo; guia de UI do app no Sheet (`check-ui-standard.sh`).
- Localhost primeiro (`http://127.0.0.1:5199`), aprovação do usuário, depois PR/CI todo verde/merge/conferir produção.

## Review Focus

1. Link criado na hora (sem recarregar) — deve aparecer "Ainda não abriu", não "undefined vezes" nem erro.
2. Link com 1 abertura — "1 vez", singular.
3. Ordenar pela coluna Aberturas — numérico (36 depois de 4), não alfabético.
4. O embed devolve `[{ count: 0 }]` e `[]` para "sem abertura" — os dois viram 0 / "Ainda não abriu".
5. Superadmin que **não** é membro da organização abrindo o link — também não grava.

---

### Task 1: `fn_landing_get` não grava abertura da própria equipe

**Files:**
- Create: `supabase/migrations/aplicar_20271205110000_landing_aberturas_sem_a_equipe.sql`
- Test: `__tests__/landingAberturasMigration.test.ts`

**Interfaces:**
- Consumes: `public.is_org_member(org_id uuid)` e `public.is_superadmin()` (existentes, SECURITY DEFINER, falsos para anônimo).
- Produces: `fn_landing_get(p_token text)` com a mesma assinatura e a mesma resposta; só a gravação muda.

- [ ] **Step 1: Teste de texto da migration** (mesmo estilo de `__tests__/landingDaOportunidadeMigration.test.ts`, helper `corpo()` copiado):

```ts
it('não grava abertura de membro da organização nem de superadmin', () => {
    const f = corpo('fn_landing_get');
    expect(f).toMatch(/IF\s+NOT\s*\(\s*public\.is_org_member\(v_link\.organization_id\)\s+OR\s+public\.is_superadmin\(\)\s*\)\s+THEN\s+INSERT\s+INTO\s+public\.oportunidade_landing_acessos/i);
});
it('mantém DEFINER, search_path, REVOKE e GRANT', () => {
    const f = corpo('fn_landing_get');
    expect(f).toMatch(/SECURITY\s+DEFINER/i);
    expect(f).toMatch(/SET\s+search_path\s*=\s*public/i);
    expect(sql()).toMatch(/REVOKE ALL ON FUNCTION public\.fn_landing_get\(text\) FROM PUBLIC/);
    expect(sql()).toMatch(/GRANT EXECUTE ON FUNCTION public\.fn_landing_get\(text\) TO anon, authenticated, service_role/);
});
it('a resposta continua vindo do miolo', () => {
    expect(corpo('fn_landing_get')).toMatch(/RETURN\s+public\.fn_landing_resposta\(v_opp,\s*v_link\.nome,\s*v_link\.telefone\)/);
});
```

- [ ] **Step 2:** `npx vitest run __tests__/landingAberturasMigration.test.ts` → FAIL (arquivo não existe).
- [ ] **Step 3: Migration.** Corpo de `fn_landing_get` copiado de `aplicar_20271204200000` (idêntico ao do banco, conferido 05/12), com o `INSERT` dentro do `IF NOT (…) THEN … END IF;`. No fim, bloco `DO` de conferência: `RAISE EXCEPTION` se `anon` perder EXECUTE em `fn_landing_get(text)` ou se `pg_get_functiondef` não contiver `is_org_member`.
- [ ] **Step 4:** teste → PASS.
- [ ] **Step 5: Aplicar** (autorizado na aprovação deste plano): `npx supabase db query --linked -f supabase/migrations/aplicar_20271205110000_landing_aberturas_sem_a_equipe.sql`. Depois, apagar as aberturas de teste: conferir `SELECT count(*) FROM oportunidade_landing_acessos` = 36 (se não for, parar e avisar), então `DELETE FROM oportunidade_landing_acessos WHERE aberto_em < '2026-12-06'`. Conferir: anônimo abrindo o link do Garden (Playwright sem login) grava 1; apagar essa linha de prova em seguida.
- [ ] **Step 6:** commit "Landing E4: aberturas da própria equipe não contam (migration aplicada 05/12)".

### Task 2: os links vêm com aberturas e última abertura

**Files:**
- Modify: `services/landingDaOportunidadeService.ts` (`LinkDaLanding`, `listarLinks`, `criarLink`)
- Modify: `utils/landingDaOportunidade.ts` (helpers puros)
- Test: `__tests__/landingDaOportunidade.test.ts` (bloco "E4")

**Interfaces:**
- Produces:
  - `LinkDaLanding` ganha `aberturas: number` e `ultima_abertura: string | null`.
  - `aberturasDaLinha(row: { aberturas?: unknown; ultimas?: unknown }): { aberturas: number; ultima_abertura: string | null }` em `utils/landingDaOportunidade.ts`.
  - `textoDasAberturas(aberturas: number, ultima: string | null): string` em `utils/landingDaOportunidade.ts`.

- [ ] **Step 1: Testes puros**

```ts
describe('aberturas (E4)', () => {
    it('lê o embed do PostgREST; vazio ou sem count vira 0', () => {
        expect(aberturasDaLinha({ aberturas: [{ count: 36 }], ultimas: [{ aberto_em: '2026-12-05T14:46:00Z' }] }))
            .toEqual({ aberturas: 36, ultima_abertura: '2026-12-05T14:46:00Z' });
        expect(aberturasDaLinha({ aberturas: [{ count: 0 }], ultimas: [] })).toEqual({ aberturas: 0, ultima_abertura: null });
        expect(aberturasDaLinha({})).toEqual({ aberturas: 0, ultima_abertura: null });
    });
    it('texto: nunca, singular e plural com data e hora', () => {
        expect(textoDasAberturas(0, null)).toBe('Ainda não abriu');
        const iso = new Date(2026, 11, 5, 11, 46).toISOString();
        expect(textoDasAberturas(1, iso)).toBe('1 vez · última em 05/12/2026 às 11:46');
        expect(textoDasAberturas(36, iso)).toBe('36 vezes · última em 05/12/2026 às 11:46');
    });
});
```

- [ ] **Step 2:** `npx vitest run __tests__/landingDaOportunidade.test.ts` → FAIL (funções não existem).
- [ ] **Step 3:** helpers (data em `pt-BR` local, hora `HH:mm`); `listarLinks` seleciona `${LINK_COLS}, aberturas:oportunidade_landing_acessos(count), ultimas:oportunidade_landing_acessos(aberto_em)` com `.order('aberto_em', { referencedTable: 'ultimas', ascending: false }).limit(1, { referencedTable: 'ultimas' })` e devolve cada linha com `LINK_COLS` + `aberturasDaLinha(row)` (sem os campos crus do embed); `criarLink` devolve `{ ...linha, aberturas: 0, ultima_abertura: null }`.
- [ ] **Step 4:** testes → PASS; `npm run -s typecheck` verde (o mock de `LinkDaLanding` nos testes do Sheet e do portal ganha os dois campos onde o tipo exigir).
- [ ] **Step 5:** commit "Landing E4: links com aberturas e última abertura".

### Task 3: coluna "Aberturas" no Sheet

**Files:**
- Modify: `components/investor/LinksDaLandingSheet.tsx`
- Test: `__tests__/components/LinksDaLandingSheet.test.tsx`

**Interfaces:**
- Consumes: `LinkDaLanding.aberturas`, `LinkDaLanding.ultima_abertura`, `textoDasAberturas` (Task 2).

- [ ] **Step 1: Testes** (o `link()` do arquivo ganha `aberturas: 0, ultima_abertura: null`):

```ts
it('E4: mostra quantas vezes abriu e quando; sem abertura diz "Ainda não abriu"', async () => {
    const iso = new Date(2026, 11, 5, 11, 46).toISOString();
    listarLinks.mockResolvedValue([link(), link({ id: 'l2', nome: 'Ana Souza', aberturas: 3, ultima_abertura: iso })]);
    montar();
    await screen.findByText('Ana Souza');
    expect(within(linhaDe('Ana Souza')).getByText('3 vezes · última em 05/12/2026 às 11:46')).toBeTruthy();
    expect(within(linhaDe('Maria Lima')).getByText('Ainda não abriu')).toBeTruthy();
});
it('E4: link recém-criado aparece como "Ainda não abriu"', async () => {
    listarLinks.mockResolvedValue([]);
    criarLink.mockResolvedValue(link({ id: 'l3', nome: 'João Silva', telefone: null }));
    montar();
    fireEvent.change(await screen.findByLabelText('Nome'), { target: { value: 'João Silva' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar link' }));
    await screen.findByText('João Silva');
    expect(within(linhaDe('João Silva')).getByText('Ainda não abriu')).toBeTruthy();
});
it('E4: o texto da janela avisa que a equipe não conta', async () => {
    listarLinks.mockResolvedValue([]);
    montar();
    expect(await screen.findByText(/Aberturas de quem é da sua organização não contam\./)).toBeTruthy();
});
```

- [ ] **Step 2:** `npx vitest run __tests__/components/LinksDaLandingSheet.test.tsx` → os três novos FAIL.
- [ ] **Step 3:** coluna `{ key: 'aberturas', label: 'Aberturas', width: 240 }` depois de "Situação"; `renderCell` com `textoDasAberturas` (`text-slate-700`; "Ainda não abriu" em `text-slate-600`); `sortValue` de `aberturas` = número; `SheetDescription` termina com " Aberturas de quem é da sua organização não contam."
- [ ] **Step 4:** testes → PASS; `bash scripts/check-ui-standard.sh components/investor/LinksDaLandingSheet.tsx` limpo; conjunto landing/portal (`npx vitest run __tests__/components/Landing* __tests__/components/LinksDaLandingSheet.test.tsx __tests__/landing* __tests__/components/Portal*`) verde; `npm run -s typecheck` e `npm run -s verificar:build` verdes.
- [ ] **Step 5: Localhost** (`http://127.0.0.1:5199`, o usuário entra com a própria senha): Garden › Links da apresentação mostra a coluna com dado real do banco (prova de que o embed funciona); abrir o link logado não muda a contagem.
- [ ] **Step 6:** commit "Landing E4: coluna Aberturas nos links da apresentação".
