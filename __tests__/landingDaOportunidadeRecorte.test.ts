/**
 * LANDING DA OPORTUNIDADE — correções da revisão final (04/12/2026), migration
 * aplicar_20271204210000_landing_recorte_e_teto.sql:
 *  1. o link é público e circula: o anônimo recebe só o que a página mostra (nada de estudo, sócios, due diligence,
 *     comparáveis, cenários, custo do terreno ou ids internos);
 *  2. teto de interesses por link por dia (cada interesse novo dispara e-mail aos administradores);
 *  3. o fim da captação é contado no dia de Brasília, não no UTC do servidor.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ARQUIVO = path.resolve(__dirname, '../supabase/migrations/aplicar_20271204210000_landing_recorte_e_teto.sql');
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

describe('recorte da landing', () => {
    it('a versão sai recortada: indicadores, marcos, meses, riscos e o rótulo', () => {
        const r = corpo('fn_landing_resposta');
        for (const k of ["'indicadores'", "'marcos'", "'curvaS'", "'riscos'", "'label'"]) expect(r, k).toContain(k);
        for (const k of ["'study'", "'socios'", "'dueDiligence'", "'comparaveis'", "'cenarios'", "'funding_sources'"]) expect(r, k).not.toContain(k);
    });

    it('a oportunidade sai por lista explícita de chaves, sem ids internos nem custos', () => {
        const r = corpo('fn_landing_resposta');
        expect(r).toMatch(/fn_landing_so_as_chaves\(/);
        for (const k of ['organization_id', 'spe_entity_id', 'imovib_study_id', 'resultados_da_versao', 'obra_id', 'captacao']) {
            expect(r, k).not.toMatch(new RegExp(String.raw`'${k}'`));
        }
        expect(r).not.toMatch(/- ARRAY\[/);
    });

    it('o miolo do investidor continua inteiro para o portal (não é tocado aqui)', () => {
        expect(sql()).not.toMatch(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.fn_oportunidade_versao_do_investidor/i);
        expect(sql()).not.toMatch(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.fn_investor_portal_get_versao/i);
    });
});

describe('teto de interesses por link', () => {
    it('conta os interesses do link nas últimas 24 h antes de gravar', () => {
        const f = corpo('fn_landing_interesse');
        expect(f).toMatch(/landing_link_id = v_link\.id/);
        expect(f).toMatch(/interval '1 day'/);
        expect(f.indexOf("interval '1 day'")).toBeLessThan(f.indexOf('INSERT INTO public.opportunity_interests'));
    });
});

describe('dia de Brasília', () => {
    it('captação vence pelo dia de America/Sao_Paulo nas duas funções', () => {
        for (const f of ['fn_landing_resposta', 'fn_landing_interesse']) {
            const c = corpo(f);
            expect(c, f).toMatch(/now\(\) AT TIME ZONE 'America\/Sao_Paulo'/);
            expect(c, f).not.toMatch(/current_date/);
        }
    });
});

describe('permissões das funções recriadas', () => {
    it('miolos sem EXECUTE; entradas anônimas com GRANT', () => {
        const s = sql();
        expect(s).toMatch(/REVOKE ALL ON FUNCTION public\.fn_landing_resposta\(public\.investor_opportunities, text, text\) FROM PUBLIC, anon, authenticated/);
        expect(s).toMatch(/REVOKE ALL ON FUNCTION public\.fn_landing_so_as_chaves\(jsonb, text\[\]\) FROM PUBLIC, anon, authenticated/);
        expect(s).toMatch(/GRANT EXECUTE ON FUNCTION public\.fn_landing_interesse\(text, text, text, numeric\) TO anon, authenticated, service_role/);
    });
});
