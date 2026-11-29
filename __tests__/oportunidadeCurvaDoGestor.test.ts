/**
 * Item 2 do plano docs/planos/2026-11-29-portal-investidor-calendario-de-aportes.md: o gestor (sessão) recebe a curva
 * na MESMA forma que a vitrine do link (`curva_de_exposicao` = nome + acumulado de cada mês), e a curva nunca vai num
 * insert/update (não é coluna).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest';

const banco = vi.hoisted(() => ({ linhas: [] as unknown[], gravado: null as null | Record<string, unknown> }));
vi.mock('../lib/supabase', () => {
    const q: Record<string, unknown> = {};
    for (const m of ['from', 'select', 'order', 'eq', 'in', 'limit']) q[m] = () => q;
    q.insert = (l: Record<string, unknown>) => { banco.gravado = l; return q; };
    q.update = (l: Record<string, unknown>) => { banco.gravado = l; return q; };
    q.single = () => Promise.resolve({ data: { id: 'op1', title: 'Garden 01' }, error: null });
    q.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: banco.linhas, error: null }).then(ok);
    return { supabase: q };
});

import { investorPortalService } from '../services/investorPortalService';

beforeEach(() => { banco.linhas = []; banco.gravado = null; });

describe('curva da versão no caminho do gestor', () => {
    it('a curva do embed da versão vira curva_de_exposicao (nome + acumulado)', async () => {
        banco.linhas = [{
            id: 'op1', organization_id: 'org', title: 'Garden 01', spe_entity_id: null,
            versao_publicada: { indicadores: { exposicaoMaxima: 100 }, results: null, fontes: [], curva: [{ name: 'Mês 1', acc: -60, net: -60 }, { name: 'Mês 2', acc: -100, net: -40 }] },
        }];
        const [op] = await investorPortalService.listOpportunities('org');
        expect(op.curva_de_exposicao).toEqual([{ name: 'Mês 1', acc: -60 }, { name: 'Mês 2', acc: -100 }]);
    });

    it('sem versão, sem curva', async () => {
        banco.linhas = [{ id: 'op1', organization_id: 'org', title: 'Garden 01', versao_publicada: null }];
        const [op] = await investorPortalService.listOpportunities('org');
        expect(op.curva_de_exposicao).toBeNull();
    });

    it('salvar não manda a curva para o banco', async () => {
        await investorPortalService.updateOpportunity('op1', { title: 'Garden 01', curva_de_exposicao: [{ name: 'Mês 1', acc: -1 }] } as never).catch(() => {});
        expect(banco.gravado).not.toBeNull();
        expect(banco.gravado).not.toHaveProperty('curva_de_exposicao');
    });
});
