/**
 * LANDING DA OPORTUNIDADE E2 (docs/planos/2026-12-04-oportunidade-landing-e2-plano.md, Task 1): os cartões dos pontos de
 * lazer vêm do servidor — fn_landing_resposta devolve `areas_de_lazer` (só as áreas LAZER do empreendimento da
 * oportunidade que algum ponto usa), sem nada além de id, nome, descrição e área.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const ARQUIVO = path.resolve(__dirname, '../supabase/migrations/aplicar_20271204220000_landing_vistas_e_lazer.sql');
const sql = () => readFileSync(ARQUIVO, 'utf-8').replace(/--.*$/gm, '');
const corpo = (funcao: string) => {
    const s = sql();
    const i = s.search(new RegExp(String.raw`CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.${funcao}\(`, 'i'));
    expect(i, funcao).toBeGreaterThanOrEqual(0);
    const resto = s.slice(i);
    const tag = /AS\s+(\$[A-Za-z_]*\$)/.exec(resto)![1];
    const ini = resto.indexOf(tag) + tag.length;
    return resto.slice(0, resto.indexOf(tag, ini) + tag.length);
};

describe('cartões do lazer na landing', () => {
    it('a migration existe', () => {
        expect(existsSync(ARQUIVO)).toBe(true);
    });

    it('recria fn_landing_resposta com a mesma assinatura e devolve areas_de_lazer', () => {
        expect(sql()).toMatch(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.fn_landing_resposta\(v_opp public\.investor_opportunities, p_nome text, p_telefone text\)/);
        const r = corpo('fn_landing_resposta');
        expect(r).toContain("'areas_de_lazer'");
        expect(r).toMatch(/category\s*=\s*'LAZER'/);
        // Só desmonta lista que é lista: landing antigo ou malformado não derruba a página.
        expect(r).toContain('jsonb_typeof(');
    });

    it('o cartão leva só id, nome, descrição e área', () => {
        const r = corpo('fn_landing_resposta');
        for (const k of ["'nome'", "'descricao'", "'area'"]) expect(r, k).toContain(k);
        for (const k of ["'empreendimento_id'", "'tower_id'", "'floor_id'", "'is_vendavel'"]) expect(r, k).not.toContain(k);
    });

    it('o miolo continua sem EXECUTE para ninguém, e a migration se confere', () => {
        const s = sql();
        expect(s).toContain('REVOKE ALL ON FUNCTION public.fn_landing_resposta(public.investor_opportunities, text, text) FROM PUBLIC, anon, authenticated');
        expect(s).not.toMatch(/GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.fn_landing_resposta/i);
        expect(s).toMatch(/DO\s+\$V\$/);
    });
});
