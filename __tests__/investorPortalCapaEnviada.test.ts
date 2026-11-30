/**
 * Mídia da capa enviada em Editar Oportunidade (30/11/2026): imagem ou vídeo MP4 vai para o bucket público
 * `empreendimento-midia` com a organização na 1ª pasta — é o que as policies `empreendimento_midia_membro_*` conferem.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest';

const st = vi.hoisted(() => ({ uploadFile: vi.fn(), getPublicUrl: vi.fn(), remove: vi.fn() }));
vi.mock('../services/storageService', () => ({ storageService: st }));
vi.mock('../lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));

import { investorPortalService, TAMANHO_MAXIMO_DO_VIDEO_DA_CAPA } from '../services/investorPortalService';

beforeEach(() => {
    Object.values(st).forEach(f => f.mockReset());
    st.uploadFile.mockResolvedValue({});
    st.getPublicUrl.mockImplementation((b: string, p: string) => `https://pub/${b}/${p}`);
});

const arquivo = (nome: string, type: string, tamanho = 1) => {
    const f = new File(['x'], nome, { type });
    if (tamanho !== 1) Object.defineProperty(f, 'size', { value: tamanho });
    return f;
};

describe('enviarCapa', () => {
    it('imagem: sobe na pasta da organização, com o nome sem acento, e devolve a URL pública', async () => {
        const r = await investorPortalService.enviarCapa('org-1', arquivo('Fachada São Paulo.jpg', 'image/jpeg'));
        const [bucket, path] = st.uploadFile.mock.calls[0];
        expect(bucket).toBe('empreendimento-midia');
        expect(path).toMatch(/^org-1\/oportunidades\/capas\/[0-9a-f-]{36}-Fachada_Sao_Paulo\.jpg$/);
        expect(r).toEqual({ url: `https://pub/empreendimento-midia/${path}`, path, tipo: 'IMAGEM' });
    });

    it('vídeo MP4 até 50 MB sobe como VIDEO', async () => {
        const r = await investorPortalService.enviarCapa('org-1', arquivo('drone.mp4', 'video/mp4', 30 * 1024 * 1024));
        expect(r.tipo).toBe('VIDEO');
        expect(st.uploadFile).toHaveBeenCalledTimes(1);
    });

    it('recusa vídeo grande demais, vídeo que não é MP4 e o que não é imagem, sem subir', async () => {
        await expect(investorPortalService.enviarCapa('org-1', arquivo('drone.mp4', 'video/mp4', TAMANHO_MAXIMO_DO_VIDEO_DA_CAPA + 1))).rejects.toThrow('O vídeo passa de 50 MB.');
        await expect(investorPortalService.enviarCapa('org-1', arquivo('drone.mov', 'video/quicktime'))).rejects.toThrow('O vídeo precisa ser MP4.');
        await expect(investorPortalService.enviarCapa('org-1', arquivo('planta.pdf', 'application/pdf'))).rejects.toThrow(/não é permitida/);
        expect(st.uploadFile).not.toHaveBeenCalled();
    });
});
