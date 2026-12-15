/**
 * O levantamento congelado na versão (14/12/2026, F1.2) — `services/blueprintSnapshotLevantamentoService.ts`. Plano:
 * docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md. O banco é simulado; o modelo é sintético.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyBatch, applyCommand, canonicalPayload, emptyModel, point, type Command } from '../utils/blueprintKernel';
import { VERSAO_DO_LEVANTAMENTO, compactarLevantamento, type LevantamentoGravado } from '../utils/blueprintLevantamento';

/** O que cada tabela devolve e o que foi gravado. */
const banco = {
  gravado: null as LevantamentoGravado | null,
  empreendimentos: [] as { id: string }[],
  upserts: [] as { linha: Record<string, unknown>; opcoes: unknown }[],
  erroNoUpsert: null as { message: string } | null,
};

/** Um construtor de consulta encadeável: cada `from(tabela)` resolve o que o `banco` diz para ela. */
function consulta(tabela: string) {
  const resultado = () => {
    if (tabela === 'blueprint_snapshot_quantitativo') return { data: banco.gravado ? { levantamento: banco.gravado } : null, error: null };
    if (tabela === 'empreendimentos') return { data: banco.empreendimentos, error: null };
    return { data: null, error: null };
  };
  const q: Record<string, unknown> = {};
  for (const k of ['select', 'eq', 'in', 'limit', 'order', 'not']) q[k] = () => q;
  q.maybeSingle = async () => resultado();
  q.then = (ok: (r: unknown) => unknown) => Promise.resolve(resultado()).then(ok);
  q.upsert = async (linha: Record<string, unknown>, opcoes: unknown) => {
    banco.upserts.push({ linha, opcoes });
    return { error: banco.erroNoUpsert };
  };
  return q;
}

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (t: string) => consulta(t),
    auth: { getUser: async () => ({ data: { user: { id: 'usuario-1' } } }) },
  },
}));

function modelo() {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const lv = m.levels[0].id;
  const paredes: Command[] = [
    [0, 0, 4000, 0],
    [4000, 0, 4000, 3000],
    [4000, 3000, 0, 3000],
    [0, 3000, 0, 0],
  ].map(([ax, ay, bx, by]) => ({ type: 'AddWall', levelId: lv, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 }));
  m = applyBatch(m, paredes).model;
  return applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala' }).model;
}

const getSnapshot = vi.fn();
vi.mock('../services/blueprintService', () => ({ getSnapshot: (...a: unknown[]) => getSnapshot(...a) }));
vi.mock('../services/blueprintBudgetService', () => ({ extrasDaVersao: async () => ({}) }));
const getById = vi.fn();
vi.mock('../services/empreendimentoService', () => ({
  empreendimentoService: { getById: (...a: unknown[]) => getById(...a), listFloorsDasTorres: async () => [] },
}));
vi.mock('../services/andaresNaPlantaService', () => ({ andaresNaPlantaService: { listar: async () => new Map() } }));

const { blueprintSnapshotLevantamentoService, vinculosDoEstudo } = await import('../services/blueprintSnapshotLevantamentoService');

beforeEach(() => {
  banco.gravado = null;
  banco.empreendimentos = [];
  banco.upserts = [];
  banco.erroNoUpsert = null;
  getSnapshot.mockReset();
  getById.mockReset();
  getSnapshot.mockResolvedValue({ id: 'snap-1', study_id: 'estudo-1', organization_id: 'org-1', kernel_version: 'k', payload: JSON.parse(canonicalPayload(modelo())) });
});

describe('blueprintSnapshotLevantamentoService.garantir', () => {
  it('versão sem levantamento: calcula do payload publicado e grava compacto, sem sobrescrever (imutável)', async () => {
    const lev = await blueprintSnapshotLevantamentoService.garantir('snap-1');
    expect(lev.medidas.find((m) => m.medida === 'AREA_PISO')!.total).toBeGreaterThan(0);
    expect(banco.upserts).toHaveLength(1);
    const { linha, opcoes } = banco.upserts[0];
    expect(linha).toMatchObject({ snapshot_id: 'snap-1', organization_id: 'org-1', versao: VERSAO_DO_LEVANTAMENTO, created_by: 'usuario-1' });
    expect(linha.levantamento).toEqual(compactarLevantamento(lev));
    expect(opcoes).toEqual({ onConflict: 'snapshot_id,versao', ignoreDuplicates: true });
  });

  it('versão já gravada: devolve o gravado, sem recalcular nem gravar', async () => {
    const lev = await blueprintSnapshotLevantamentoService.garantir('snap-1');
    banco.gravado = compactarLevantamento(lev);
    banco.upserts = [];
    getSnapshot.mockClear();
    expect(await blueprintSnapshotLevantamentoService.garantir('snap-1')).toEqual(lev);
    expect(getSnapshot).not.toHaveBeenCalled();
    expect(banco.upserts).toHaveLength(0);
  });

  it('erro ao gravar sobe para quem chamou (a publicação o põe no aviso)', async () => {
    banco.erroNoUpsert = { message: 'permissão negada' };
    await expect(blueprintSnapshotLevantamentoService.garantir('snap-1')).rejects.toThrow(/permissão negada/);
  });
});

describe('vinculosDoEstudo', () => {
  it('estudo sem Empreendimento vinculado: nenhuma torre, sem ler o Empreendimento', async () => {
    expect(await vinculosDoEstudo('estudo-1')).toEqual({ torres: [], torreDaUnidade: new Map() });
    expect(getById).not.toHaveBeenCalled();
  });

  it('com Empreendimento: as torres (na ordem do cadastro) e a torre de cada unidade ligada', async () => {
    banco.empreendimentos = [{ id: 'emp-1' }];
    getById.mockResolvedValue({
      towers: [
        { id: 'B', name: 'Torre B', sort_order: 2, units: [{ blueprint_unidade_chave: 'u-201' }] },
        { id: 'A', name: 'Torre A', sort_order: 1, units: [{ blueprint_unidade_chave: 'u-101' }, { blueprint_unidade_chave: null }] },
      ],
    });
    const v = await vinculosDoEstudo('estudo-1');
    expect(v.torres.map((t) => [t.torreId, t.nome])).toEqual([
      ['A', 'Torre A'],
      ['B', 'Torre B'],
    ]);
    expect([...v.torreDaUnidade]).toEqual([
      ['u-201', 'B'],
      ['u-101', 'A'],
    ]);
  });
});
