/**
 * LANDING DA OPORTUNIDADE (E1, docs/planos/2026-12-04-oportunidade-landing-plano.md, Task 1): trava de texto da
 * migration — o que o anônimo pode receber e quem pode ler as tabelas novas. O link é público por natureza (D12: pode
 * ser encaminhado), então a segurança mora toda no banco.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { CAMPOS_PARA_O_INVESTIDOR } from '../utils/imovibVersoes';

const ARQUIVO = path.resolve(__dirname, '../supabase/migrations/aplicar_20271204200000_landing_da_oportunidade.sql');
const sql = () => readFileSync(ARQUIVO, 'utf-8').replace(/--.*$/gm, '');
/** Corpo de uma função (do CREATE até o fim do bloco $…$). */
const corpo = (funcao: string, s = sql()) => {
    const i = s.search(new RegExp(String.raw`CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.${funcao}\(`, 'i'));
    expect(i, funcao).toBeGreaterThanOrEqual(0);
    const resto = s.slice(i);
    const tag = /AS\s+(\$[A-Za-z_]*\$)/.exec(resto)![1];
    const ini = resto.indexOf(tag) + tag.length;
    return resto.slice(0, resto.indexOf(tag, ini) + tag.length);
};

describe('migration da landing da oportunidade', () => {
    it('tabelas com RLS e sem leitura anônima', () => {
        const s = sql();
        for (const t of ['oportunidade_landing_links', 'oportunidade_landing_acessos']) {
            expect(s, t).toMatch(new RegExp(String.raw`ALTER TABLE public\.${t} ENABLE ROW LEVEL SECURITY`));
            expect(s, t).toMatch(new RegExp(String.raw`REVOKE ALL ON TABLE public\.${t} FROM PUBLIC, anon, authenticated`));
        }
    });

    it('RPCs anônimas com REVOKE de PUBLIC e GRANT a anon', () => {
        const s = sql();
        for (const assinatura of ['fn_landing_get(text)', 'fn_landing_interesse(text, text, text, numeric)', 'fn_investor_portal_get_landing(text, uuid)']) {
            const nome = assinatura.replace(/[()]/g, '\\$&');
            expect(s, assinatura).toMatch(new RegExp(String.raw`REVOKE ALL ON FUNCTION public\.${nome} FROM PUBLIC`));
            expect(s, assinatura).toMatch(new RegExp(String.raw`GRANT EXECUTE ON FUNCTION public\.${nome} TO anon, authenticated, service_role`));
        }
    });

    it('miolo sem EXECUTE para ninguém', () => {
        const s = sql();
        expect(s).toMatch(/REVOKE ALL ON FUNCTION public\.fn_oportunidade_versao_do_investidor\(public\.investor_opportunities\) FROM PUBLIC, anon, authenticated/);
        expect(s).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.fn_oportunidade_versao_do_investidor/);
    });

    it('o miolo filtra risco só de uso interno e recorta como o front', () => {
        // A definição que vale é a da migration mais recente que recria o miolo (F5 de 14/12 acrescentou as leituras).
        const pasta = path.dirname(ARQUIVO);
        const cria = /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.fn_oportunidade_versao_do_investidor\(/i;
        const ultima = readdirSync(pasta).filter(f => f.endsWith('.sql') && cria.test(readFileSync(path.join(pasta, f), 'utf-8')))
            .sort((a, b) => (a.match(/\d{14}/)?.[0] ?? '').localeCompare(b.match(/\d{14}/)?.[0] ?? '')).pop()!;
        const m = corpo('fn_oportunidade_versao_do_investidor', readFileSync(path.join(pasta, ultima), 'utf-8').replace(/--.*$/gm, ''));
        expect(m).toMatch(/so_interno/);
        for (const [lista, campos] of Object.entries(CAMPOS_PARA_O_INVESTIDOR)) {
            expect(m, lista).toContain(`ARRAY[${campos.map(c => `'${c}'`).join(', ')}]`);
        }
        // O portal passa a usar o miolo: o recorte existe em UM lugar.
        expect(corpo('fn_investor_portal_get_versao')).toMatch(/public\.fn_oportunidade_versao_do_investidor\(v_opp\)/);
    });

    it('nada de comprador ou negociação na leitura pública', () => {
        for (const f of ['fn_landing_get', 'fn_investor_portal_get_landing', 'fn_landing_interesse']) {
            expect(corpo(f), f).not.toMatch(/commercial_deals|buyer|comprador|client_name/i);
        }
    });

    it('encerrada por despublicação ou prazo, nas duas entradas', () => {
        const r = corpo('fn_landing_resposta');
        expect(r).toMatch(/captacao_ate < current_date/);
        expect(r).toMatch(/is_published/);
        expect(r).toMatch(/'encerrada'/);
        // O ciclo de vida mora num lugar só: o link público e o portal passam por ele.
        for (const f of ['fn_landing_get', 'fn_investor_portal_get_landing']) {
            expect(corpo(f), f).toMatch(/public\.fn_landing_resposta\(v_opp,/);
        }
        expect(sql()).toMatch(/REVOKE ALL ON FUNCTION public\.fn_landing_resposta\(public\.investor_opportunities, text, text\) FROM PUBLIC, anon, authenticated/);
    });

    it('link vencido ou desligado não vale', () => {
        for (const f of ['fn_landing_get', 'fn_landing_interesse']) {
            expect(corpo(f), f).toMatch(/ativo/);
            expect(corpo(f), f).toMatch(/expira_em > now\(\)/);
        }
    });

    it('organização do link vem da oportunidade', () => {
        expect(sql()).toMatch(/NEW\.organization_id := \(SELECT o\.organization_id FROM public\.investor_opportunities o WHERE o\.id = NEW\.opportunity_id\)/);
    });

    it('interesse sem cadastro: um por telefone na oportunidade', () => {
        const s = sql();
        expect(s).toMatch(/telefone_digitos text GENERATED ALWAYS AS/);
        expect(s).toMatch(/ON public\.opportunity_interests \(opportunity_id, telefone_digitos\)\s+WHERE investor_id IS NULL AND landing_link_id IS NOT NULL/);
    });
});
