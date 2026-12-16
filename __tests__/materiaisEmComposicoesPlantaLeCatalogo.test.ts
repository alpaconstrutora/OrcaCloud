/**
 * Materiais em Composições — C5 (16/12/2026): a Planta lê a biblioteca no CATÁLOGO (insumos da base própria que a
 * organização vê), "Criar padrões" cria só os insumos que faltam e código de outra organização vira erro com o código
 * (nunca o `<código>-XXXX` calado). Dados sintéticos; o Supabase é um falso que registra a cadeia de chamadas.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { insumoDaSemente, materialDoItem, MATERIAIS_SEMENTE } from '../utils/blueprintMateriais';

type Op = [string, unknown[]];
const chamadas: { tabela: string; ops: Op[] }[] = [];
let responder: (tabela: string, ops: Op[]) => { data: unknown; error: { code?: string; message: string } | null };

function construtor(tabela: string) {
  const ops: Op[] = [];
  chamadas.push({ tabela, ops });
  const b: Record<string, unknown> = new Proxy(
    {},
    {
      get(_, k: string) {
        if (k === 'then') return (ok: (v: unknown) => unknown, erro: (e: unknown) => unknown) => Promise.resolve(responder(tabela, ops)).then(ok, erro);
        return (...a: unknown[]) => {
          ops.push([k, a]);
          return b;
        };
      },
    },
  );
  return b;
}
vi.mock('../lib/supabase', () => ({ supabase: { from: (t: string) => construtor(t) } }));

const { blueprintMaterialService } = await import('../services/blueprintMaterialService');

const item = (over: Record<string, unknown> = {}) => ({
  id: 'ci1',
  code: 'INT-X',
  description: 'Insumo X',
  unit: 'M2',
  price: 12.5,
  organization_id: 'org-a',
  propriedades_desenho: { cor: '#112233', funcao: 'ACABAMENTO', espessuraPadraoMm: 10, condutividadeWmK: 1.05, hachura: { padrao: 'NADA-VALIDO' } },
  created_at: '2026-12-16T00:00:00Z',
  ...over,
});
const op = (ops: Op[], nome: string) => ops.find(([k]) => k === nome)?.[1];

beforeEach(() => {
  chamadas.length = 0;
});

describe('C5 — o material é o insumo do catálogo', () => {
  it('materialDoItem: nome/unidade/preço do item, desenho de `propriedades_desenho` (inválido cai), sempre ativo', () => {
    const m = materialDoItem(item());
    expect(m).toMatchObject({ id: 'ci1', codigo: 'INT-X', nome: 'Insumo X', unidade: 'M2', custo: 12.5, fonte: 'INTERNA', cor: '#112233', funcao: 'ACABAMENTO', espessuraPadraoMm: 10, condutividadeWmK: 1.05, active: true });
    expect(m.propriedades).toEqual({});
    expect(materialDoItem(item({ price: null, propriedades_desenho: null })).custo).toBe(0);
    expect(materialDoItem(item({ price: '7.25' })).custo).toBe(7.25);
  });

  it('as sementes são INSUMOS (unidade do que se compra), e viram linha de custom_items sem preço', () => {
    expect(MATERIAIS_SEMENTE.find((s) => s.codigo === 'INT-BLOCO-CER-14')).toMatchObject({ unidade: 'UN' });
    expect(MATERIAIS_SEMENTE.find((s) => s.codigo === 'INT-REBOCO')).toMatchObject({ unidade: 'M3', nome: 'Argamassa de reboco/emboço' });
    expect(MATERIAIS_SEMENTE.every((s) => ['UN', 'M2', 'M3', 'M', 'KG', 'L'].includes(s.unidade))).toBe(true);
    const s = MATERIAIS_SEMENTE.find((x) => x.codigo === 'INT-EPS')!;
    expect(insumoDaSemente(s, 'base-1')).toEqual({
      code: 'INT-EPS', description: 'EPS (isopor)', unit: 'M2', price: 0, type: 'INPUT', category: 'Planta Inteligente', composition: null, database_id: 'base-1',
      propriedades_desenho: { densidadeKgM3: 20, condutividadeWmK: 0.04, funcao: 'ISOLAMENTO', espessuraPadraoMm: 50, cor: '#fef3c7' },
    });
  });
});

describe('C5 — blueprintMaterialService no catálogo', () => {
  it('list: só INSUMO; com org, recorta pelas bases dela, as compartilhadas com ela e os avulsos dela', async () => {
    responder = (t) =>
      t === 'custom_databases' ? { data: [{ id: 'b-propria' }], error: null }
        : t === 'custom_database_org_shares' ? { data: [{ database_id: 'b-alpa' }, { database_id: 'b-propria' }], error: null }
          : { data: [item()], error: null };
    const lista = await blueprintMaterialService.list('org-a');
    expect(lista.map((m) => m.codigo)).toEqual(['INT-X']);
    const itens = chamadas.find((c) => c.tabela === 'custom_items')!.ops;
    expect(op(itens, 'eq')).toEqual(['type', 'INPUT']);
    expect(op(itens, 'or')).toEqual(['organization_id.eq.org-a,database_id.in.(b-propria,b-alpa)']);
  });

  it('list em "Todas" (org nula): sem recorte — a RLS decide', async () => {
    responder = () => ({ data: [], error: null });
    await blueprintMaterialService.list(null);
    expect(chamadas.map((c) => c.tabela)).toEqual(['custom_items']);
    expect(op(chamadas[0].ops, 'or')).toBeUndefined();
  });

  it('criarInsumosQueFaltam: pula o que a org já vê; sem base visível, cria "Base própria" e grava nela', async () => {
    const sementes = MATERIAIS_SEMENTE.filter((s) => ['INT-EPS', 'INT-GESSO'].includes(s.codigo));
    responder = (t, ops) => {
      if (t === 'custom_databases' && op(ops, 'insert')) return { data: { id: 'b-nova' }, error: null };
      if (t === 'custom_databases' || t === 'custom_database_org_shares') return { data: [], error: null };
      if (op(ops, 'in')) return { data: [item({ code: 'INT-GESSO' })], error: null };
      return { data: null, error: null };
    };
    expect(await blueprintMaterialService.criarInsumosQueFaltam('org-z', sementes)).toBe(1);
    expect(op(chamadas.find((c) => c.tabela === 'custom_databases' && op(c.ops, 'insert'))!.ops, 'insert')).toEqual([{ name: 'Base própria', organization_id: 'org-z' }]);
    const inserts = chamadas.filter((c) => c.tabela === 'custom_items' && op(c.ops, 'insert')).map((c) => (op(c.ops, 'insert') as [{ code: string; database_id: string }])[0]);
    expect(inserts.map((r) => [r.code, r.database_id])).toEqual([['INT-EPS', 'b-nova']]);
  });

  it('criarInsumosQueFaltam: código que já existe noutra organização (23505) vira erro com o código, sem renomear', async () => {
    const sementes = MATERIAIS_SEMENTE.filter((s) => ['INT-EPS', 'INT-GESSO'].includes(s.codigo));
    responder = (t, ops) => {
      if (t === 'custom_databases') return { data: [{ id: 'b-propria' }], error: null };
      if (t === 'custom_database_org_shares') return { data: [], error: null };
      if (op(ops, 'in')) return { data: [], error: null };
      const linha = (op(ops, 'insert') as [{ code: string }])[0];
      return linha.code === 'INT-GESSO' ? { data: null, error: { code: '23505', message: 'duplicate key' } } : { data: null, error: null };
    };
    await expect(blueprintMaterialService.criarInsumosQueFaltam('org-a', sementes)).rejects.toThrow(/^INT-GESSO: o código já existe numa base própria de outra organização/);
    const codigos = chamadas.filter((c) => c.tabela === 'custom_items' && op(c.ops, 'insert')).map((c) => (op(c.ops, 'insert') as [{ code: string }])[0].code);
    expect(codigos.sort()).toEqual(['INT-EPS', 'INT-GESSO']);
  });
});
