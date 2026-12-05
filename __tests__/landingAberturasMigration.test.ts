/**
 * LANDING DA OPORTUNIDADE E4 (docs/planos/2026-12-05-oportunidade-landing-e4-plano.md, Task 1): a abertura do link só é
 * gravada para quem é de fora — membro da organização do link ou superadmin conferindo não conta (decisão 05/12).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ARQUIVO = path.resolve(__dirname, '../supabase/migrations/aplicar_20271205110000_landing_aberturas_sem_a_equipe.sql');
const sql = () => readFileSync(ARQUIVO, 'utf-8').replace(/--.*$/gm, '');
/** Corpo de uma função (do CREATE até o fim do bloco $…$). */
const corpo = (funcao: string) => {
    const s = sql();
    const i = s.search(new RegExp(String.raw`CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.${funcao}\(`, 'i'));
    expect(i, funcao).toBeGreaterThanOrEqual(0);
    const resto = s.slice(i);
    const tag = /AS\s+(\$[A-Za-z_]*\$)/.exec(resto)![1];
    const ini = resto.indexOf(tag) + tag.length;
    return resto.slice(0, resto.indexOf(tag, ini) + tag.length);
};

describe('migration das aberturas sem a equipe (E4)', () => {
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
});
