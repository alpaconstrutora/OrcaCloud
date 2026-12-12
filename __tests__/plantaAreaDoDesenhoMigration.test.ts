/**
 * TRAVA DE TEXTO da migration da área do desenho (12/12/2026, caso Garden 305/306): a coluna nova, presa à planta
 * gerada pela Planta, e nenhuma função do Espelho reescrita (os portais não recebem a área do desenho).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const sql = readFileSync(path.join(process.cwd(), 'supabase/migrations/aplicar_20271212500000_planta_area_do_desenho.sql'), 'utf8');
const codigo = sql.replace(/--.*$/gm, '');

describe('migration da área do desenho (trava de texto)', () => {
  it('a coluna nova é opcional (as plantas de antes ficam sem área)', () => {
    expect(codigo).toContain('ADD COLUMN IF NOT EXISTS area_desenho_m2 numeric(10,2);');
  });

  it('só a planta gerada pela Planta tem área do desenho, sempre positiva', () => {
    expect(codigo).toContain("CHECK (area_desenho_m2 IS NULL OR (area_desenho_m2 > 0 AND origem = 'PLANTA'))");
  });

  it('não reescreve função nem mexe em permissão (os portais não recebem a coluna)', () => {
    expect(codigo).not.toMatch(/CREATE OR REPLACE FUNCTION|GRANT|REVOKE|POLICY/i);
  });
});
