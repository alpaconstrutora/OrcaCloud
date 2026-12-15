/**
 * TRAVA DE TEXTO da migration do pareador de camadas (15/12/2026): a tabela do "lembrar" por organização, com RLS de
 * uma perna (REGRA #7) e nenhuma função.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const sql = readFileSync(
  path.join(process.cwd(), 'supabase/migrations/aplicar_20271215100000_blueprint_pareamentos_dxf.sql'),
  'utf8',
);
const codigo = sql.replace(/--.*$/gm, '');

describe('migration do pareador de camadas (trava de texto)', () => {
  it('cria a tabela com uma linha por (organização, tipo, nome comparável)', () => {
    expect(codigo).toContain('CREATE TABLE IF NOT EXISTS public.blueprint_pareamentos_dxf');
    expect(codigo).toMatch(/PRIMARY KEY \(organization_id, tipo, nome\)/);
    expect(codigo).toMatch(/REFERENCES public\.organizations\(id\) ON DELETE CASCADE/);
    expect(codigo).toMatch(/CHECK \(tipo IN \('CAMADA', 'BLOCO'\)\)/);
    expect(codigo).toMatch(
      /CHECK \(papel IN \('PAREDE', 'ABRIR', 'CORRER', 'JANELA', 'GUARDA_CORPO', 'MURO', 'TERRENO', 'COMPONENTE', 'FUNDO'\)\)/,
    );
  });

  it('liga a RLS', () => {
    expect(codigo).toContain('ALTER TABLE public.blueprint_pareamentos_dxf ENABLE ROW LEVEL SECURITY;');
  });

  it('as quatro policies são de uma perna, pela forma de conjunto minhas_orgs_membro', () => {
    const policies = codigo.match(/CREATE POLICY[\s\S]*?;/g) ?? [];
    expect(policies).toHaveLength(4);
    for (const cmd of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
      expect(policies.some((p) => p.includes(`FOR ${cmd} TO authenticated`))).toBe(true);
    }
    const perna = 'COALESCE((organization_id) IN (SELECT public.minhas_orgs_membro()), false)';
    for (const p of policies) expect(p).toContain(perna);
    const update = policies.find((p) => p.includes('FOR UPDATE'))!;
    expect(update.split(perna)).toHaveLength(3); // USING e WITH CHECK iguais
  });

  it('tira tudo de anon e devolve só o CRUD a authenticated', () => {
    expect(codigo).toContain('REVOKE ALL ON public.blueprint_pareamentos_dxf FROM PUBLIC, anon, authenticated;');
    expect(codigo).toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON public.blueprint_pareamentos_dxf TO authenticated;');
  });

  it('não cria função e espera pouco pelo lock', () => {
    expect(codigo).not.toMatch(/CREATE OR REPLACE FUNCTION/i);
    expect(codigo).toMatch(/SET lock_timeout/);
  });
});
