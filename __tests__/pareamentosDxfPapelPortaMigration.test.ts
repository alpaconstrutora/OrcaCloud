/**
 * TRAVA DE TEXTO (15/12/2026): o pareador ganha o destino "Porta (abrir e correr, pelo desenho)" — papel PORTA. A
 * migration só AMPLIA o CHECK de `papel` (troca a regra pela mesma lista + PORTA); nada mais muda na tabela.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const sql = readFileSync(path.join(process.cwd(), 'supabase/migrations/aplicar_20271215200000_blueprint_pareamentos_dxf_papel_porta.sql'), 'utf8');
const codigo = sql.replace(/--.*$/gm, '');

describe('migration do papel PORTA no pareador (trava de texto)', () => {
  it('troca o CHECK de papel pelo mesmo nome, com as 9 de antes e PORTA', () => {
    expect(codigo).toMatch(/SET lock_timeout = '5s'/);
    expect(codigo).toMatch(/DROP CONSTRAINT IF EXISTS blueprint_pareamentos_dxf_papel_check/);
    const add = codigo.match(/ADD CONSTRAINT blueprint_pareamentos_dxf_papel_check\s+CHECK \(papel IN \(([^)]*)\)\)/);
    expect(add).not.toBeNull();
    const papeis = add![1].split(',').map((s) => s.trim().replace(/'/g, '')).sort();
    expect(papeis).toEqual(['ABRIR', 'COMPONENTE', 'CORRER', 'FUNDO', 'GUARDA_CORPO', 'JANELA', 'MURO', 'PAREDE', 'PORTA', 'TERRENO']);
  });

  it('não mexe em mais nada (sem função, sem policy, sem dado)', () => {
    expect(codigo).not.toMatch(/CREATE (OR REPLACE )?FUNCTION|POLICY|UPDATE |DELETE FROM|INSERT INTO|DROP TABLE/i);
  });
});
