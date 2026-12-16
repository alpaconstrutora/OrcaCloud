/**
 * F4 (13/12/2026) — do orçamento para a planta que manda linha a ele (o caminho inverso do destino). Desde 16/12/2026
 * a busca é em lote (a coluna "Planta" da lista de Orçamentos) e diz por qual caminho a planta veio (`ligacao`).
 * Dados sintéticos — o repositório é público.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { BudgetEntry } from '../types';

type Linha = Record<string, unknown>;

/** Um banco de mentira que entende o que a busca usa: select/in/neq/not/order, e o `await` da consulta. */
const banco = vi.hoisted(() => {
  const tabelas: Record<string, Linha[]> = { blueprint_studies: [], empreendimentos: [], blueprint_snapshots: [] };
  const consultas: string[] = [];
  const from = (tabela: string) => {
    const filtros: ((r: Linha) => boolean)[] = [];
    let ordem: { col: string; asc: boolean } | null = null;
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.in = (col: string, vs: unknown[]) => (filtros.push((r) => vs.includes(r[col])), q);
    q.neq = (col: string, v: unknown) => (filtros.push((r) => r[col] !== v), q);
    q.not = (col: string) => (filtros.push((r) => r[col] !== null && r[col] !== undefined), q);
    q.order = (col: string, o?: { ascending?: boolean }) => ((ordem = { col, asc: o?.ascending !== false }), q);
    q.then = (ok: (v: unknown) => unknown, erro: (e: unknown) => unknown) => {
      consultas.push(tabela);
      let out = (tabelas[tabela] ?? []).filter((r) => filtros.every((f) => f(r)));
      if (ordem) {
        const { col, asc } = ordem;
        out = [...out].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (asc ? 1 : -1));
      }
      return Promise.resolve({ data: out, error: null }).then(ok, erro);
    };
    return q;
  };
  return { tabelas, consultas, from };
});
vi.mock('../lib/supabase', () => ({ supabase: { from: (t: string) => banco.from(t) } }));

import { ajudaDaLigacao, carregarPlantaDoOrcamento, carregarPlantasDosOrcamentos, ROTULO_DA_LIGACAO_SEM_VINCULO } from '../services/plantaDoOrcamento';

const linhas = (...ids: string[]) => ids.map((id) => ({ id })) as unknown as BudgetEntry[];

function estudo(id: string, status: string, extra: Linha = {}) {
  banco.tabelas.blueprint_studies.push({ id, name: `Planta ${id}`, status, project_id: null, updated_at: '2026-12-01', organization_id: 'org', ...extra });
}
function versoes(studyId: string, ...revisoes: number[]) {
  for (const r of revisoes) banco.tabelas.blueprint_snapshots.push({ id: `${studyId}-v${r}`, study_id: studyId, revision: r, published_at: `2026-12-${String(r).padStart(2, '0')}` });
}

beforeEach(() => {
  for (const t of Object.keys(banco.tabelas)) banco.tabelas[t] = [];
  banco.consultas.length = 0;
});

describe('carregarPlantaDoOrcamento', () => {
  it('1º a planta vinculada a ESTE orçamento, com a última versão publicada', async () => {
    estudo('vinc', 'PUBLICADO', { project_id: 'orc' });
    estudo('linha', 'PUBLICADO');
    versoes('vinc', 2, 3);
    const p = await carregarPlantaDoOrcamento({ id: 'orc', budget: linhas('bp:linha:1') });
    expect(p).toMatchObject({ study: { id: 'vinc' }, ligacao: 'VINCULADA', ultimoSnapshotId: 'vinc-v3', ultimaRevisao: 3, ultimaPublicacaoEm: '2026-12-03' });
  });

  it('duas vinculadas ao mesmo orçamento: vale a atualizada por último; arquivada não conta', async () => {
    estudo('antiga', 'PUBLICADO', { project_id: 'orc', updated_at: '2026-11-01' });
    estudo('nova', 'PUBLICADO', { project_id: 'orc', updated_at: '2026-12-10' });
    estudo('arquivada', 'ARQUIVADO', { project_id: 'orc', updated_at: '2026-12-15' });
    expect((await carregarPlantaDoOrcamento({ id: 'orc', budget: [] }))?.study.id).toBe('nova');
  });

  it('2º a planta que já mandou linha (vínculo antigo); arquivada não conta', async () => {
    estudo('velha', 'ARQUIVADO');
    estudo('viva', 'EM_EDICAO');
    const p = await carregarPlantaDoOrcamento({ id: 'orc', budget: linhas('manual', 'bp:velha:1', 'bp:viva:med:2') });
    expect(p).toMatchObject({ study: { id: 'viva' }, ligacao: 'PELAS_LINHAS' });
  });

  it('3º a planta do Empreendimento da obra-pai', async () => {
    estudo('emp', 'RASCUNHO');
    banco.tabelas.empreendimentos.push({ project_id: 'obra', blueprint_study_id: 'emp' });
    const p = await carregarPlantaDoOrcamento({ id: 'orc', linkedProjectId: 'obra', budget: [] });
    expect(p).toMatchObject({ study: { id: 'emp' }, ligacao: 'PELO_EMPREENDIMENTO' });
  });

  it('planta que nunca publicou: sem snapshot, revisão 0', async () => {
    estudo('sem-versao', 'RASCUNHO', { project_id: 'orc' });
    expect(await carregarPlantaDoOrcamento({ id: 'orc', budget: [] })).toMatchObject({ ultimoSnapshotId: null, ultimaRevisao: 0, ultimaPublicacaoEm: null });
  });

  it('nenhum caminho dá planta: null (o botão desliga dizendo por quê)', async () => {
    estudo('arq', 'ARQUIVADO');
    banco.tabelas.empreendimentos.push({ project_id: 'obra', blueprint_study_id: 'arq' });
    expect(await carregarPlantaDoOrcamento({ id: 'orc', linkedProjectId: 'obra', budget: linhas('manual') })).toBeNull();
    expect(await carregarPlantaDoOrcamento({ id: 'orc', budget: [] })).toBeNull();
  });
});

describe('carregarPlantasDosOrcamentos (a lista de Orçamentos)', () => {
  it('dois orçamentos da mesma obra: um vinculado, o outro acha a MESMA planta pelo Empreendimento — e a ligação diz a diferença', async () => {
    estudo('garden', 'PUBLICADO', { project_id: 'orc-a' });
    versoes('garden', 1, 2);
    banco.tabelas.empreendimentos.push({ project_id: 'obra', blueprint_study_id: 'garden' });
    const mapa = await carregarPlantasDosOrcamentos([
      { id: 'orc-a', linkedProjectId: 'obra', budget: [] },
      { id: 'orc-b', linkedProjectId: 'obra', budget: [] },
      { id: 'orc-c', linkedProjectId: 'outra-obra', budget: [] },
    ]);
    expect(mapa.get('orc-a')).toMatchObject({ study: { id: 'garden' }, ligacao: 'VINCULADA', ultimaRevisao: 2 });
    expect(mapa.get('orc-b')).toMatchObject({ study: { id: 'garden' }, ligacao: 'PELO_EMPREENDIMENTO', ultimaRevisao: 2 });
    expect(mapa.has('orc-c')).toBe(false);
  });

  it('o número de consultas não cresce com o número de orçamentos', async () => {
    const orcamentos = Array.from({ length: 40 }, (_, i) => {
      estudo(`p${i}`, 'PUBLICADO', i % 2 ? { project_id: `orc${i}` } : {});
      versoes(`p${i}`, 1);
      return { id: `orc${i}`, budget: i % 2 ? [] : linhas(`bp:p${i}:1`) };
    });
    const mapa = await carregarPlantasDosOrcamentos(orcamentos);
    expect(mapa.size).toBe(40);
    expect(mapa.get('orc1')?.ligacao).toBe('VINCULADA');
    expect(mapa.get('orc2')?.ligacao).toBe('PELAS_LINHAS');
    // vinculadas, empreendimentos (lista vazia: nenhuma consulta), estudos citados, versões
    expect(banco.consultas).toEqual(['blueprint_studies', 'blueprint_studies', 'blueprint_snapshots']);
  });

  it('lista longa vai em lotes (o `.in()` vai na URL)', async () => {
    const orcamentos = Array.from({ length: 150 }, (_, i) => ({ id: `orc${i}`, budget: [] }));
    await carregarPlantasDosOrcamentos(orcamentos);
    expect(banco.consultas.filter((t) => t === 'blueprint_studies')).toHaveLength(2);
  });

  it('sem os itens (`budget` ausente), o caminho pelas linhas não é tentado', async () => {
    estudo('solta', 'PUBLICADO');
    const mapa = await carregarPlantasDosOrcamentos([{ id: 'orc', budget: null }]);
    expect(mapa.size).toBe(0);
  });

  it('lista vazia: nenhuma consulta', async () => {
    expect((await carregarPlantasDosOrcamentos([])).size).toBe(0);
    expect(banco.consultas).toEqual([]);
  });
});

describe('o texto da ligação', () => {
  it('só o que não é vínculo ganha marca, e a dica diz como vincular', () => {
    expect(ROTULO_DA_LIGACAO_SEM_VINCULO.VINCULADA).toBeNull();
    expect(ROTULO_DA_LIGACAO_SEM_VINCULO.PELO_EMPREENDIMENTO).toBe('pelo empreendimento, não vinculada');
    expect(ROTULO_DA_LIGACAO_SEM_VINCULO.PELAS_LINHAS).toBe('pelas linhas, não vinculada');
    const ajuda = ajudaDaLigacao({ ligacao: 'PELO_EMPREENDIMENTO', study: { name: 'Planta X' } });
    expect(ajuda).toContain('outros orçamentos da mesma obra');
    expect(ajuda).toContain('Analisar › Quantidades › Orçamento');
  });
});
