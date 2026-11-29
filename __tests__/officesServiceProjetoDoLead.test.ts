import { describe, it, expect, vi, beforeEach } from 'vitest';

// 28/11/2026: as policies "Users can … their own projects" saíram de projects. O projeto criado do
// lead (Escritórios › Funil) nascia sem organização e só existia por elas; agora nasce na
// organização escolhida no topo (REGRA #5).
const inserts: { tabela: string; linha: Record<string, unknown> }[] = [];

vi.mock('../lib/supabase', () => {
    const consulta = (tabela: string) => {
        const q: Record<string, unknown> = {};
        q.insert = (linha: Record<string, unknown>) => { inserts.push({ tabela, linha }); return q; };
        q.update = () => q;
        q.select = () => q;
        q.eq = () => q;
        q.single = async () => ({ data: { id: 'proj-1' }, error: null });
        q.then = (ok: (r: { data: null; error: null }) => unknown) => Promise.resolve(ok({ data: null, error: null }));
        return q;
    };
    return { supabase: { from: (t: string) => consulta(t) } };
});

import { officesService } from '../services/officesService';

describe('officesService.createProjectFromLead — o projeto nasce na organização', () => {
    beforeEach(() => { inserts.length = 0; });

    it('grava organization_id e settings.organizationId com a organização recebida', async () => {
        await officesService.createProjectFromLead('lead-1', 'Casa Silva', 30000, 'user-1', 'org-escritorio');
        const projeto = inserts.find(i => i.tabela === 'projects');
        expect(projeto).toBeDefined();
        expect(projeto!.linha.organization_id).toBe('org-escritorio');
        expect((projeto!.linha.settings as Record<string, unknown>).organizationId).toBe('org-escritorio');
        expect(projeto!.linha.name).toBe('Casa Silva');
    });
});
