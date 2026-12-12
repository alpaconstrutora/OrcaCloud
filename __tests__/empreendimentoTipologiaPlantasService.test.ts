/**
 * empreendimentoTipologiaPlantasService — P1 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md: a planta
 * gerada pela Planta grava os três estilos e os pinos e apaga os arquivos da anterior; enviar à mão volta a ENVIADA e
 * leva embora os estilos extras (CHECK `_planta_so_com_origem`); nada fica solto quando o banco recusa.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const m = vi.hoisted(() => ({
    upsert: vi.fn(),
    select: vi.fn(),
    remove: vi.fn(async () => undefined),
    upload: vi.fn(async () => ({})),
}));
vi.mock('../lib/supabase', () => ({
    supabase: {
        from: vi.fn(() => ({
            upsert: (linha: unknown, opcoes: unknown) => {
                m.upsert(linha, opcoes);
                return { select: m.select };
            },
        })),
    },
}));
vi.mock('../services/storageService', () => ({
    storageService: { uploadFile: m.upload, remove: m.remove, getPublicUrl: (_b: string, p: string) => `https://pub/${p}` },
}));

import { empreendimentoTipologiaPlantasService as servico } from '../services/empreendimentoTipologiaPlantasService';
import type { PlantaDaTipologia } from '../utils/espelhoPlantaDaTipologia';

const png = () => new Blob(['x'], { type: 'image/png' });
const IMAGENS = { TECNICA: png(), COM_MEDIDAS: png() };
const PINOS = [{ x: 0.2, y: 0.4, nome: 'Sala', area_m2: 18.4 }];
const ANTERIOR: PlantaDaTipologia = {
    id: 'p1',
    tipologia: 'Tipo 3',
    tipologia_chave: 'tipo 3',
    imagem_url: 'https://pub/velha-h.png',
    imagem_path: 'o1/e1/plantas/velha-h.png',
    tecnica_path: 'o1/e1/plantas/velha-t.png',
    com_medidas_path: 'o1/e1/plantas/velha-m.png',
};
const gravar = (extra: Partial<Parameters<typeof servico.gravarPlantaDaPlanta>[0]> = {}) =>
    servico.gravarPlantaDaPlanta({ organizationId: 'o1', empreendimentoId: 'e1', tipologia: ' Tipo  3 ', humanizada: { tipo: 'GERADA', imagem: png() }, imagens: IMAGENS, pinos: PINOS, assinatura: 'ass-1', estudoId: 'est-1', ...extra });

beforeEach(() => vi.clearAllMocks());

describe('gravarPlantaDaPlanta', () => {
    it('sobe os três PNGs, grava origem PLANTA com pinos, assinatura e estudo, e apaga os três arquivos da anterior', async () => {
        m.select.mockResolvedValueOnce({ data: [{ id: 'p1' }], error: null });
        await gravar({ anterior: ANTERIOR });
        const caminhos = m.upload.mock.calls.map((c) => (c as unknown[])[1] as string);
        expect(caminhos).toHaveLength(3);
        expect(caminhos.every((p) => p.startsWith('o1/e1/plantas/') && /-tipo-3-(humanizada|tecnica|com_medidas)\.png$/.test(p))).toBe(true);
        const [linha, opcoes] = m.upsert.mock.calls[0] as [Record<string, unknown>, unknown];
        expect(opcoes).toEqual({ onConflict: 'empreendimento_id,tipologia_chave' });
        expect(linha).toMatchObject({
            empreendimento_id: 'e1',
            tipologia: 'Tipo 3',
            tipologia_chave: 'tipo 3',
            origem: 'PLANTA',
            pinos: PINOS,
            planta_assinatura: 'ass-1',
            planta_estudo_id: 'est-1',
            imagem_path: caminhos[0],
            imagem_url: `https://pub/${caminhos[0]}`,
            tecnica_path: caminhos[1],
            com_medidas_path: caminhos[2],
            humanizada_externa: false,
            pinos_humanizada: [],
            humanizada_alinhamento: null,
            area_desenho_m2: null,
        });
        expect(m.remove).toHaveBeenCalledWith('empreendimento-midia', ['o1/e1/plantas/velha-h.png', 'o1/e1/plantas/velha-t.png', 'o1/e1/plantas/velha-m.png']);
    });

    it('grava a área do desenho em m², com 2 casas (o Empreendimento compara com o cadastro)', async () => {
        m.select.mockResolvedValueOnce({ data: [{ id: 'p1' }], error: null });
        await gravar({ areaDoDesenhoM2: 107.6543 });
        expect((m.upsert.mock.calls[0] as [Record<string, unknown>])[0]).toMatchObject({ area_desenho_m2: 107.65 });
    });

    it('banco não devolveu a linha (RLS): apaga os três novos e diz que falta permissão; os antigos ficam', async () => {
        m.select.mockResolvedValueOnce({ data: [], error: null });
        await expect(gravar({ anterior: ANTERIOR })).rejects.toThrow(/não foi gravada — você não tem permissão/);
        expect(m.remove).toHaveBeenCalledTimes(1);
        expect((m.remove.mock.calls[0] as unknown[])[1]).toHaveLength(3);
        expect(((m.remove.mock.calls[0] as unknown[])[1] as string[]).some((p) => p.includes('velha'))).toBe(false);
    });

    it('falhou a subida do segundo PNG: apaga o primeiro e não grava nada', async () => {
        m.upload.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('rede caiu'));
        await expect(gravar()).rejects.toThrow('rede caiu');
        expect(m.upsert).not.toHaveBeenCalled();
        expect((m.remove.mock.calls[0] as unknown[])[1]).toHaveLength(1);
    });

    it('mais pinos que o banco aceita: recusa antes de subir', async () => {
        const muitos = Array.from({ length: 61 }, (_, i) => ({ x: 0.5, y: 0.5, nome: `C${i}`, area_m2: 1 }));
        await expect(gravar({ pinos: muitos })).rejects.toThrow(/no máximo 60/);
        expect(m.upload).not.toHaveBeenCalled();
    });
});

describe('gravarPlantaDaPlanta — humanizada externa (P1b)', () => {
    const NA_EXTERNA = [{ x: 0.6, y: 0.3, nome: 'Sala', area_m2: 18.4 }];

    it('mantém a externa de hoje: sobe só a técnica e a "com medidas", grava os pinos dela e NUNCA apaga a externa', async () => {
        m.select.mockResolvedValueOnce({ data: [{ id: 'p1' }], error: null });
        await gravar({ humanizada: { tipo: 'EXTERNA_ATUAL' }, pinosDaHumanizada: NA_EXTERNA, anterior: ANTERIOR });
        const caminhos = m.upload.mock.calls.map((c) => (c as unknown[])[1] as string);
        expect(caminhos.map((p) => p.replace(/^.*-tipo-3-/, ''))).toEqual(['tecnica.png', 'com_medidas.png']);
        const [linha] = m.upsert.mock.calls[0] as [Record<string, unknown>];
        expect(linha).toMatchObject({
            origem: 'PLANTA',
            imagem_url: 'https://pub/velha-h.png',
            imagem_path: 'o1/e1/plantas/velha-h.png',
            tecnica_path: caminhos[0],
            com_medidas_path: caminhos[1],
            pinos: PINOS,
            humanizada_externa: true,
            pinos_humanizada: NA_EXTERNA,
            humanizada_alinhamento: null,
        });
        expect(m.remove).toHaveBeenCalledWith('empreendimento-midia', ['o1/e1/plantas/velha-t.png', 'o1/e1/plantas/velha-m.png']);
    });

    it('externa sem pinos: a lista dela vai vazia (os pinos da gerada continuam)', async () => {
        m.select.mockResolvedValueOnce({ data: [{ id: 'p1' }], error: null });
        await gravar({ humanizada: { tipo: 'EXTERNA_ATUAL' }, pinosDaHumanizada: [], anterior: ANTERIOR });
        const [linha] = m.upsert.mock.calls[0] as [Record<string, unknown>];
        expect(linha).toMatchObject({ humanizada_externa: true, pinos_humanizada: [], humanizada_alinhamento: null, pinos: PINOS });
    });

    it('banco recusou com a externa mantida: apaga só os dois novos; a externa fica', async () => {
        m.select.mockResolvedValueOnce({ data: [], error: null });
        await expect(gravar({ humanizada: { tipo: 'EXTERNA_ATUAL' }, anterior: ANTERIOR })).rejects.toThrow(/não tem permissão/);
        const apagados = (m.remove.mock.calls[0] as unknown[])[1] as string[];
        expect(apagados).toHaveLength(2);
        expect(apagados.some((p) => p.includes('velha'))).toBe(false);
    });

    it('manter a externa quando a humanizada de hoje é a GERADA: recusa antes de subir', async () => {
        await expect(gravar({ humanizada: { tipo: 'EXTERNA_ATUAL' }, anterior: { ...ANTERIOR, origem: 'PLANTA', humanizada_externa: false } })).rejects.toThrow(/não tem imagem externa para manter/);
        expect(m.upload).not.toHaveBeenCalled();
    });

    it('externa nova: sobe com o tipo dela e a externa antiga sai', async () => {
        m.select.mockResolvedValueOnce({ data: [{ id: 'p1' }], error: null });
        const arquivo = new File(['x'], 'Render final.jpg', { type: 'image/jpeg' });
        await gravar({ humanizada: { tipo: 'EXTERNA_NOVA', arquivo }, pinosDaHumanizada: NA_EXTERNA, anterior: ANTERIOR });
        const caminhos = m.upload.mock.calls.map((c) => (c as unknown[])[1] as string);
        expect(caminhos).toHaveLength(3);
        expect(caminhos[2]).toMatch(/-tipo-3-humanizada-externa\.jpg$/);
        expect(((m.upload.mock.calls[2] as unknown[])[2] as File).type).toBe('image/jpeg');
        const [linha] = m.upsert.mock.calls[0] as [Record<string, unknown>];
        expect(linha).toMatchObject({ imagem_path: caminhos[2], humanizada_externa: true, pinos_humanizada: NA_EXTERNA, humanizada_alinhamento: null });
        expect(m.remove).toHaveBeenCalledWith('empreendimento-midia', ['o1/e1/plantas/velha-h.png', 'o1/e1/plantas/velha-t.png', 'o1/e1/plantas/velha-m.png']);
    });

    it('externa nova que não é imagem: recusa antes de subir', async () => {
        const arquivo = new File(['x'], 'planta.pdf', { type: 'application/pdf' });
        await expect(gravar({ humanizada: { tipo: 'EXTERNA_NOVA', arquivo } })).rejects.toThrow(/JPG, PNG ou WebP/);
        expect(m.upload).not.toHaveBeenCalled();
    });
});

describe('salvar (enviada à mão)', () => {
    it('volta a ENVIADA, zera estilos, pinos e assinatura, e apaga todos os arquivos da gerada', async () => {
        m.select.mockResolvedValueOnce({ data: [{ id: 'p1' }], error: null });
        const arquivo = new File(['x'], 'planta.png', { type: 'image/png' });
        await servico.salvar({ organizationId: 'o1', empreendimentoId: 'e1', tipologia: 'Tipo 3', arquivo, anterior: ANTERIOR });
        const [linha] = m.upsert.mock.calls[0] as [Record<string, unknown>];
        expect(linha).toMatchObject({
            origem: 'ENVIADA',
            pinos: [],
            planta_assinatura: null,
            planta_estudo_id: null,
            tecnica_url: null,
            tecnica_path: null,
            com_medidas_url: null,
            com_medidas_path: null,
            humanizada_externa: false,
            pinos_humanizada: [],
            humanizada_alinhamento: null,
            area_desenho_m2: null,
        });
        expect((m.remove.mock.calls[0] as unknown[])[1]).toEqual(['o1/e1/plantas/velha-h.png', 'o1/e1/plantas/velha-t.png', 'o1/e1/plantas/velha-m.png']);
    });
});
