/**
 * PÁGINA DE VENDA, F1 (docs/planos/2026-12-15-pagina-de-venda.md): a migration da coluna só cria a coluna — nenhuma
 * policy, função ou GRANT (quem expõe aos links públicos é a F2) — e é idempotente.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const sql = readFileSync(path.join(__dirname, '../supabase/migrations/aplicar_20271215700000_pagina_de_venda.sql'), 'utf8');
const codigo = sql.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');

describe('migration da página de venda (F1)', () => {
  it('cria a coluna jsonb de forma idempotente, com CHECK recriado', () => {
    expect(codigo).toMatch(/ADD COLUMN IF NOT EXISTS pagina_de_venda jsonb/);
    expect(codigo).toMatch(/DROP CONSTRAINT IF EXISTS empreendimentos_pagina_de_venda_check/);
    expect(codigo).toMatch(/pagina_de_venda -> 'formato'\) = 'string'/);
  });

  it('não cria policy, função nem GRANT (REGRA #7: nada novo exposto)', () => {
    expect(codigo).not.toMatch(/CREATE\s+(OR REPLACE\s+)?(POLICY|FUNCTION|VIEW)/i);
    expect(codigo).not.toMatch(/\bGRANT\b/i);
  });
});
