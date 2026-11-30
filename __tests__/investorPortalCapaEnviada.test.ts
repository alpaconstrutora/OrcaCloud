/**
 * Capa enviada em Editar Oportunidade (30/11/2026): o arquivo vai para o bucket público `empreendimento-midia` com a
 * organização na 1ª pasta — é o que as policies `empreendimento_midia_membro_*` conferem.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest';

const st = vi.hoisted(() => ({ uploadFile: vi.fn(), getPublicUrl: vi.fn(), remove: vi.fn() }));
vi.mock('../services/storageService', () => ({ storageService: st }));
vi.mock('../lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));

import { investorPortalService } from '../services/investorPortalService';

beforeEach(() => {
    Object.values(st).forEach(f => f.mockReset());
    st.uploadFile.mockResolvedValue({});
    st.getPublicUrl.mockImplementation((b: string, p: string) => `https://pub/${b}/${p}`);
});

describe('enviarCapa', () => {
    it('sobe na pasta da organização, com o nome sem acento, e devolve a URL pública', async () => {
        const r = await investorPortalService.enviarCapa('org-1', new File(['x'], 'Fachada São Paulo.jpg', { type: 'image/jpeg' }));
        const [bucket, path] = st.uploadFile.mock.calls[0];
        expect(bucket).toBe('empreendimento-midia');
        expect(path).toMatch(/^org-1\/oportunidades\/capas\/[0-9a-f-]{36}-Fachada_Sao_Paulo\.jpg$/);
        expect(r).toEqual({ url: `https://pub/empreendimento-midia/${path}`, path });
    });

    it('recusa o que não é imagem, sem subir', async () => {
        await expect(investorPortalService.enviarCapa('org-1', new File(['x'], 'passeio.mp4', { type: 'video/mp4' }))).rejects.toThrow(/não é permitida/);
        expect(st.uploadFile).not.toHaveBeenCalled();
    });
});
