/**
 * EDITOR DE MODELOS DE ESQUADRIA — 3b (09/12/2026). As VARIAÇÕES de um modelo ("P1 · 70", "P1 · 80") são linhas de
 * `blueprint_opening_types` com o mesmo `grupo`. O serviço lê o grupo e só o grava quando quem chama o diz — o "Salvar
 * como tipo" do painel da peça não sabe de grupo e não pode apagá-lo ao sobrescrever pelo nome.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const chamadas: { metodo: string; payload: unknown }[] = [];
let linha: Record<string, unknown> = {};
function construtor() {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'order', 'eq']) q[m] = vi.fn(() => q);
  q.upsert = vi.fn((payload: unknown) => (chamadas.push({ metodo: 'upsert', payload }), q));
  q.update = vi.fn((payload: unknown) => (chamadas.push({ metodo: 'update', payload }), q));
  q.single = vi.fn(async () => ({ data: linha, error: null }));
  q.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: [linha], error: null }).then(ok);
  return q;
}
vi.mock('../lib/supabase', () => ({ supabase: { from: vi.fn(() => construtor()) } }));

import { listOpeningTypes, saveOpeningType, updateOpeningType, type DadosDoTipoDeEsquadria } from '../services/blueprintOpeningTypeService';

const LINHA = { id: 't1', organization_id: 'o1', nome: 'P1 · 80', kind: 'door', width_mm: 800, height_mm: 2100, sill_mm: 0, embutida: false, item_code: '', descricao: '', vidro: null, configuracao: null, active: true, created_at: '', updated_at: '' };
const DADOS: DadosDoTipoDeEsquadria = { nome: 'P1 · 80', kind: 'door', widthMm: 800, heightMm: 2100, sillMm: 0, embutida: false, itemCode: '', descricao: '', vidro: null, configuracao: null };

beforeEach(() => {
  chamadas.length = 0;
  linha = { ...LINHA, grupo: 'P1' };
});

describe('o grupo das variações no serviço de esquadrias', () => {
  it('lê o grupo; sem a coluna (linha antiga) é null', async () => {
    expect((await listOpeningTypes('o1'))[0].grupo).toBe('P1');
    linha = { ...LINHA };
    expect((await listOpeningTypes('o1'))[0].grupo).toBeNull();
  });

  it('grava o grupo quando vem, aparado; "" vira null (sai do grupo)', async () => {
    await saveOpeningType('o1', { ...DADOS, grupo: '  P1 ' });
    await updateOpeningType('t1', { ...DADOS, grupo: '' });
    expect(chamadas[0].payload).toMatchObject({ grupo: 'P1' });
    expect(chamadas[1].payload).toMatchObject({ grupo: null });
  });

  it('sem `grupo` nos dados, a coluna não vai — sobrescrever pelo nome não tira a variação do grupo', async () => {
    await saveOpeningType('o1', DADOS);
    await updateOpeningType('t1', DADOS);
    expect('grupo' in (chamadas[0].payload as object)).toBe(false);
    expect('grupo' in (chamadas[1].payload as object)).toBe(false);
  });
});

describe('material por parte no serviço (frente 3a)', () => {
  it('lê os materiais (aparados, na ordem das partes, sem parte desconhecida); sem a coluna é {}', async () => {
    linha = { ...LINHA, materiais: { VIDRO: ' VID-6 ', CAIXILHO: 'PERF-AL', PUXADOR: 'X', FOLHA: '' } };
    expect((await listOpeningTypes('o1'))[0].materiais).toEqual({ CAIXILHO: 'PERF-AL', VIDRO: 'VID-6' });
    linha = { ...LINHA };
    expect((await listOpeningTypes('o1'))[0].materiais).toEqual({});
  });

  it('as folhas lidas guardam o pano declarado (o da bandeira também)', async () => {
    linha = { ...LINHA, configuracao: { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100, pano: 'VIDRO' }], bandeira: { alturaMm: 400, mecanismo: 'FIXA', pano: 'CEGO' } } };
    expect((await listOpeningTypes('o1'))[0].configuracao).toEqual({ folhas: [{ mecanismo: 'ABRIR', larguraPct: 100, pano: 'VIDRO' }], bandeira: { alturaMm: 400, mecanismo: 'FIXA', pano: 'CEGO' } });
  });

  it('grava os materiais no upsert e no update quando vêm; sem eles a coluna não vai', async () => {
    await saveOpeningType('o1', { ...DADOS, materiais: { VIDRO: 'VID-6' } });
    await updateOpeningType('t1', { ...DADOS, materiais: {} });
    await saveOpeningType('o1', DADOS);
    expect(chamadas[0].payload).toMatchObject({ materiais: { VIDRO: 'VID-6' } });
    expect(chamadas[1].payload).toMatchObject({ materiais: {} });
    expect('materiais' in (chamadas[2].payload as object)).toBe(false);
  });
});
