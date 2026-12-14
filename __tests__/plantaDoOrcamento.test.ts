/**
 * F4 (13/12/2026) — do orçamento aberto para a planta que manda linha a ele (o caminho inverso do destino).
 * Dados sintéticos — o repositório é público.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { BudgetEntry } from '../types';

const banco = vi.hoisted(() => {
  const estado = {
    /** blueprint_studies com `project_id` = orçamento (já sem os arquivados, como o filtro pede). */
    vinculadoAo: {} as Record<string, string>,
    /** empreendimentos: obra → estudo. */
    plantaDaObra: {} as Record<string, string>,
  };
  const consulta = (tabela: string) => {
    const filtros: Record<string, unknown> = {};
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'neq', 'order', 'limit', 'not']) q[m] = () => q;
    q.eq = (col: string, v: unknown) => {
      filtros[col] = v;
      return q;
    };
    q.maybeSingle = () => {
      if (tabela === 'blueprint_studies') {
        const id = estado.vinculadoAo[String(filtros.project_id)];
        return Promise.resolve({ data: id ? { id } : null, error: null });
      }
      const id = estado.plantaDaObra[String(filtros.project_id)];
      return Promise.resolve({ data: id ? { blueprint_study_id: id } : null, error: null });
    };
    return q;
  };
  return { estado, consulta };
});
vi.mock('../lib/supabase', () => ({ supabase: { from: (t: string) => banco.consulta(t) } }));

const estudos: Record<string, { status: string }> = {};
vi.mock('../services/blueprintService', () => ({
  getStudy: vi.fn(async (id: string) => (estudos[id] ? { id, name: `Planta ${id}`, ...estudos[id] } : null)),
  listSnapshots: vi.fn(async (id: string) => (id === 'sem-versao' ? [] : [{ id: `${id}-v3`, revision: 3 }, { id: `${id}-v2`, revision: 2 }])),
}));

import { carregarPlantaDoOrcamento } from '../services/plantaDoOrcamento';

const linhas = (...ids: string[]) => ids.map((id) => ({ id })) as unknown as BudgetEntry[];

beforeEach(() => {
  banco.estado.vinculadoAo = {};
  banco.estado.plantaDaObra = {};
  for (const k of Object.keys(estudos)) delete estudos[k];
});

describe('carregarPlantaDoOrcamento', () => {
  it('1º a planta vinculada a ESTE orçamento, com a última versão publicada', async () => {
    estudos.vinc = { status: 'PUBLICADO' };
    estudos.linha = { status: 'PUBLICADO' };
    banco.estado.vinculadoAo.orc = 'vinc';
    const p = await carregarPlantaDoOrcamento({ id: 'orc', budget: linhas('bp:linha:1') });
    expect(p).toMatchObject({ study: { id: 'vinc' }, ultimoSnapshotId: 'vinc-v3', ultimaRevisao: 3 });
  });

  it('2º a planta que já mandou linha (vínculo antigo); arquivada não conta', async () => {
    estudos.velha = { status: 'ARQUIVADO' };
    estudos.viva = { status: 'EM_EDICAO' };
    const p = await carregarPlantaDoOrcamento({ id: 'orc', budget: linhas('manual', 'bp:velha:1', 'bp:viva:med:2') });
    expect(p?.study.id).toBe('viva');
  });

  it('3º a planta do Empreendimento da obra-pai', async () => {
    estudos.emp = { status: 'RASCUNHO' };
    banco.estado.plantaDaObra.obra = 'emp';
    const p = await carregarPlantaDoOrcamento({ id: 'orc', linkedProjectId: 'obra', budget: [] });
    expect(p?.study.id).toBe('emp');
  });

  it('planta que nunca publicou: sem snapshot, revisão 0', async () => {
    estudos['sem-versao'] = { status: 'RASCUNHO' };
    banco.estado.vinculadoAo.orc = 'sem-versao';
    expect(await carregarPlantaDoOrcamento({ id: 'orc', budget: [] })).toMatchObject({ ultimoSnapshotId: null, ultimaRevisao: 0 });
  });

  it('nenhum caminho dá planta: null (o botão desliga dizendo por quê)', async () => {
    estudos.arq = { status: 'ARQUIVADO' };
    banco.estado.plantaDaObra.obra = 'arq';
    expect(await carregarPlantaDoOrcamento({ id: 'orc', linkedProjectId: 'obra', budget: linhas('manual') })).toBeNull();
    expect(await carregarPlantaDoOrcamento({ id: 'orc', budget: [] })).toBeNull();
  });
});
