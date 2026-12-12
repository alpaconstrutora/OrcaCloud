/**
 * espelhoDeVendasService — a planta do prédio (P2 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md): sobe as
 * imagens de cada pavimento, grava a torre com o JSON da versão 1 (URLs, polígonos, assinatura, arquivos), confere a
 * linha que voltou (UPDATE barrado pela RLS não dá erro) e não deixa arquivo solto quando o banco recusa. Sintético.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const m = vi.hoisted(() => ({
    update: vi.fn(),
    eq: vi.fn(),
    select: vi.fn(),
    leitura: vi.fn(),
    remove: vi.fn(async () => undefined),
    upload: vi.fn(async () => ({})),
}));
vi.mock('../lib/supabase', () => ({
    supabase: {
        from: vi.fn(() => ({
            update: (linha: unknown) => {
                m.update(linha);
                return { eq: (c: string, v: string) => { m.eq(c, v); return { select: m.select }; } };
            },
            select: (cols: string) => ({ in: (_c: string, ids: string[]) => m.leitura(cols, ids) }),
        })),
    },
}));
vi.mock('../services/storageService', () => ({
    storageService: { uploadFile: m.upload, remove: m.remove, getPublicUrl: (_b: string, p: string) => `https://pub/${p}` },
}));

import { espelhoDeVendasService as servico } from '../services/espelhoDeVendasService';

const png = () => new Blob(['x'], { type: 'image/png' });
const PAVIMENTO = {
    andares: [1, 2],
    nome: '1º',
    elevacaoMm: 3000,
    alturaMm: 2900,
    imagens: { HUMANIZADA: png(), TECNICA: png(), COM_MEDIDAS: png() },
    unidades: [{ unit_id: 'u1', andar: 1, poligonos: [[[0.1, 0.1], [0.3, 0.1], [0.3, 0.4]] as [number, number][]] }],
    comuns: [{ nome: 'Hall', poligono: [[0, 0.9], [1, 0.9], [1, 1]] as [number, number][] }],
};
const gravar = (extra: Partial<Parameters<typeof servico.gravarPlantaDoPredio>[0]> = {}) =>
    servico.gravarPlantaDoPredio({ organizationId: 'o1', empreendimentoId: 'e1', torreId: 't1', torre: 'Torre A', estudoId: 'est-1', assinatura: 'ass-1', pavimentos: [PAVIMENTO], anteriores: ['o1/e1/predio/t1/velha.png'], ...extra });

beforeEach(() => vi.clearAllMocks());

describe('gravarPlantaDoPredio', () => {
    it('sobe os 3 estilos de cada pavimento na pasta da organização, grava a versão 1 e apaga os arquivos do envio anterior', async () => {
        m.select.mockResolvedValueOnce({ data: [{ id: 't1' }], error: null });
        await gravar();
        const caminhos = m.upload.mock.calls.map((c) => (c as unknown[])[1] as string);
        expect(caminhos).toHaveLength(3);
        expect(caminhos.every((p) => p.startsWith('o1/e1/predio/t1/') && /-p1-(humanizada|tecnica|com_medidas)\.png$/.test(p))).toBe(true);
        expect(m.eq).toHaveBeenCalledWith('id', 't1');
        const linha = m.update.mock.calls[0][0] as { espelho_planta: Record<string, unknown>; espelho_planta_em: string };
        expect(typeof linha.espelho_planta_em).toBe('string');
        expect(linha.espelho_planta).toMatchObject({
            versao: 1,
            assinatura: 'ass-1',
            estudo_id: 'est-1',
            arquivos: caminhos,
            pavimentos: [
                {
                    andares: [1, 2],
                    nome: '1º',
                    elevacaoMm: 3000,
                    alturaMm: 2900,
                    imagens: { humanizada: `https://pub/${caminhos[0]}`, tecnica: `https://pub/${caminhos[1]}`, cotas: `https://pub/${caminhos[2]}` },
                    unidades: PAVIMENTO.unidades,
                    comuns: PAVIMENTO.comuns,
                },
            ],
        });
        expect(m.remove).toHaveBeenCalledWith('empreendimento-midia', ['o1/e1/predio/t1/velha.png']);
    });

    it('UPDATE barrado (nenhuma linha) = erro com o motivo, e os arquivos novos saem; os antigos ficam', async () => {
        m.select.mockResolvedValueOnce({ data: [], error: null });
        await expect(gravar()).rejects.toThrow(/não tem permissão/);
        const novos = m.upload.mock.calls.map((c) => (c as unknown[])[1] as string);
        expect(m.remove).toHaveBeenCalledTimes(1);
        expect(m.remove).toHaveBeenCalledWith('empreendimento-midia', novos);
    });

    it('banco sem a coluna = diz qual migration falta', async () => {
        m.select.mockResolvedValueOnce({ data: null, error: { code: '42703', message: 'column "espelho_planta" does not exist' } });
        await expect(gravar()).rejects.toThrow(/aplicar_20271212400000/);
    });

    it('nenhum pavimento = recusa antes de subir qualquer coisa', async () => {
        await expect(gravar({ pavimentos: [] })).rejects.toThrow(/nenhum pavimento/);
        expect(m.upload).not.toHaveBeenCalled();
    });
});

describe('plantasDoPredioGravadas', () => {
    it('a assinatura, os arquivos, a data e o tamanho do que cada torre tem; torre sem planta não entra', async () => {
        m.leitura.mockResolvedValueOnce({
            data: [
                { id: 't1', espelho_planta: { versao: 1, assinatura: 'ass-1', arquivos: ['a.png'], pavimentos: [{ andares: [1, 2] }, { andares: [3] }] }, espelho_planta_em: '2026-12-12T10:00:00Z' },
                { id: 't2', espelho_planta: null, espelho_planta_em: null },
            ],
            error: null,
        });
        const r = await servico.plantasDoPredioGravadas(['t1', 't2']);
        expect([...r.keys()]).toEqual(['t1']);
        expect(r.get('t1')).toEqual({ assinatura: 'ass-1', arquivos: ['a.png'], em: '2026-12-12T10:00:00Z', pavimentos: 2, andares: 3 });
    });

    it('antes da migration (coluna ausente) = vazio, sem erro', async () => {
        m.leitura.mockResolvedValueOnce({ data: null, error: { code: '42703', message: 'column empreendimento_towers.espelho_planta does not exist' } });
        expect((await servico.plantasDoPredioGravadas(['t1'])).size).toBe(0);
    });
});
