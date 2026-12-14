/**
 * F3 (13/12/2026) — sugerir o de-para com o preço e a EAP do orçamento de destino, e gravar só o que o engenheiro
 * confirmou. Dados sintéticos — o repositório é público.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const sinapi = vi.hoisted(() => ({
  search: vi.fn(async (_termo: string, _f?: unknown) => [] as unknown[]),
}));
vi.mock('../services/sinapiService', async (importOriginal) => {
  const real = await importOriginal<typeof import('../services/sinapiService')>();
  return {
    ...real,
    sinapiService: { search: sinapi.search, getItemsByCodes: vi.fn(async () => []), getReferences: vi.fn(async () => []) },
  };
});
vi.mock('../services/blueprintMaterialService', () => ({ blueprintMaterialService: { byCodigos: vi.fn(async () => []) } }));
vi.mock('../services/equivalenciaUnidadesService', () => ({ equivalenciaUnidadesService: { listarPorCodigos: vi.fn(async () => new Map()) } }));

const banco = vi.hoisted(() => {
  const estado = {
    projeto: { settings: { location: 'MG', socialChargesMode: 'Com Desoneração' }, s_wbs: [] as unknown[] },
    inseridos: [] as Record<string, unknown>[],
    falharNoInsert: -1,
  };
  const consulta = (tabela: string) => {
    const q: Record<string, unknown> = {};
    let inserindo: Record<string, unknown> | null = null;
    q.select = () => q;
    q.eq = () => q;
    q.insert = (linha: Record<string, unknown>) => {
      inserindo = linha;
      return q;
    };
    q.single = () => {
      if (tabela === 'projects') return Promise.resolve({ data: estado.projeto, error: null });
      if (inserindo) {
        if (estado.inseridos.length === estado.falharNoInsert) return Promise.resolve({ data: null, error: { message: 'recusado' } });
        estado.inseridos.push(inserindo);
        return Promise.resolve({ data: { id: `m${estado.inseridos.length}`, ...inserindo }, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    };
    return q;
  };
  return { estado, consulta };
});
vi.mock('../lib/supabase', () => ({ supabase: { from: (t: string) => banco.consulta(t), rpc: () => Promise.resolve({ data: [], error: null }) } }));

import { confirmarSugestoes, sugerirDePara, type PreviaOrcamento } from '../services/blueprintBudgetService';

const EAP = [{ id: 'g', name: 'EAP Padrão', phases: [{ id: 'f2', name: '2 Fundações', subPhases: [] }, { id: 'f9', name: '9 Revestimentos', subPhases: [] }] }];

const previa = (faltando: { medidaId: string; rotulo: string; dimensao: string; quantidade: number; estado: string }[], ids: string[] = []) =>
  ({
    entries: ids.map((id) => ({ id })),
    divergencias: [],
    contexto: { studyId: 'std-1' },
    totalEstimado: 0,
    cobertura: { linhas: [], medidasComQuantidade: faltando.length, comPreco: 0, totalEstimado: 0, faltando },
  }) as unknown as PreviaOrcamento;

beforeEach(() => {
  vi.clearAllMocks();
  banco.estado.projeto = { settings: { location: 'MG', socialChargesMode: 'Com Desoneração' }, s_wbs: EAP };
  banco.estado.inseridos = [];
  banco.estado.falharNoInsert = -1;
});

describe('sugerirDePara', () => {
  it('busca só as medidas SEM de-para e não cobertas por código, no preço do destino, e devolve item + etapa', async () => {
    sinapi.search.mockImplementation(async (termo: string) =>
      termo === 'CONTRAPISO' ? [{ code: '1002', description: 'CONTRAPISO E=4CM', unit: 'M2', price: 40 }] : [],
    );
    const r = await sugerirDePara(
      previa(
        [
          { medidaId: 'AREA_PISO', rotulo: 'Área de piso', dimensao: 'M2', quantidade: 100, estado: 'SEM_MAPEAMENTO' },
          { medidaId: 'VOLUME_ALVENARIA', rotulo: 'Volume de alvenaria', dimensao: 'M3', quantidade: 20, estado: 'SEM_MAPEAMENTO' },
          // Mapeada com unidade errada: não é desta sugestão (o engenheiro corrige o de-para que existe).
          { medidaId: 'AREA_RODAPE', rotulo: 'Rodapé', dimensao: 'M2', quantidade: 9, estado: 'UNIDADE_INCOMPATIVEL' },
        ],
        ['bp:std-1:camada:par-1:87503'],
      ),
      'orc-1',
    );
    expect(sinapi.search).toHaveBeenCalledTimes(1);
    expect(sinapi.search).toHaveBeenCalledWith('CONTRAPISO', expect.objectContaining({ state: 'MG', chargeType: 'Com Desoneração', searchMode: 'all-words' }));
    expect(r.sugestoes.map((s) => [s.medidaId, s.item?.code, s.etapa.phase])).toEqual([['AREA_PISO', '1002', '9 Revestimentos']]);
    expect(r.puladas.map((p) => p.medidaId)).toEqual(['VOLUME_ALVENARIA']);
    expect(r.wbs).toEqual(EAP);
  });

  it('busca em lotes de 3 (rajada derruba o banco) e olha no máximo 20 candidatos por medida', async () => {
    let simultaneas = 0;
    let pico = 0;
    sinapi.search.mockImplementation(async () => {
      pico = Math.max(pico, ++simultaneas);
      await new Promise((r) => setTimeout(r, 1));
      simultaneas--;
      return Array.from({ length: 30 }, (_, i) => ({ code: `c${i}`, description: 'x', unit: 'KG', price: 1 }));
    });
    const medidas = ['AREA_PISO', 'AREA_TELHADO', 'PERIMETRO', 'COMPRIMENTO_PAREDE', 'AREA_BRISE'].map((m) => ({
      medidaId: m, rotulo: m, dimensao: 'M2', quantidade: 1, estado: 'SEM_MAPEAMENTO',
    }));
    const r = await sugerirDePara(previa(medidas), 'orc-1');
    expect(sinapi.search).toHaveBeenCalledTimes(5);
    expect(pico).toBeLessThanOrEqual(3);
    expect(r.sugestoes.every((s) => s.item === null && /nenhum dos 20 item/.test(s.semItemPorque ?? ''))).toBe(true);
  });
});

describe('sugerirDePara · candidatos', () => {
  it('o item na unidade da medida entra mesmo depois do 20º resultado (a busca ordena por código)', async () => {
    sinapi.search.mockImplementation(async () => [
      ...Array.from({ length: 24 }, (_, i) => ({ code: `k${i}`, description: 'CONTRAPISO (KG)', unit: 'KG', price: 1, type: 'COMPOSITION' })),
      { code: 'm2-certo', description: 'CONTRAPISO E=4CM', unit: 'M2', price: 40, type: 'COMPOSITION' },
    ]);
    const r = await sugerirDePara(previa([{ medidaId: 'AREA_PISO', rotulo: 'Área de piso', dimensao: 'M2', quantidade: 10, estado: 'SEM_MAPEAMENTO' }]), 'orc-1');
    expect([r.sugestoes[0].item?.code, r.sugestoes[0].palpite]).toEqual(['m2-certo', 'FORTE']);
  });
});

describe('confirmarSugestoes', () => {
  it('grava um de-para por medida, TOTAL e ativo, com a etapa escolhida', async () => {
    const n = await confirmarSugestoes('org-1', [
      { medidaId: 'AREA_PISO', itemCode: ' 1002 ', budget_group: 'EAP Padrão', phase: '9 Revestimentos' },
      { medidaId: 'AREA_TELHADO', itemCode: '3001', budget_group: 'EAP Padrão', phase: 'Cobertura' },
    ]);
    expect(n).toBe(2);
    expect(banco.estado.inseridos.map((l) => [l.medida, l.item_code, l.budget_group, l.phase, l.agrupamento, l.active])).toEqual([
      ['AREA_PISO', '1002', 'EAP Padrão', '9 Revestimentos', 'TOTAL', true],
      ['AREA_TELHADO', '3001', 'EAP Padrão', 'Cobertura', 'TOTAL', true],
    ]);
  });

  it('para no primeiro erro dizendo quantas já gravou', async () => {
    banco.estado.falharNoInsert = 1;
    await expect(
      confirmarSugestoes('org-1', [
        { medidaId: 'AREA_PISO', itemCode: '1002', budget_group: 'G', phase: 'F' },
        { medidaId: 'AREA_TELHADO', itemCode: '3001', budget_group: 'G', phase: 'F' },
      ]),
    ).rejects.toThrow(/1 de 2 gravada\(s\); parou em AREA_TELHADO/);
  });
});
