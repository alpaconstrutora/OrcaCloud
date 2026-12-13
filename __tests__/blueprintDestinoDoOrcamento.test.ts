import { describe, it, expect, vi } from 'vitest';

vi.mock('../lib/supabase', () => ({ supabase: {} }));

import { decidirDestino, type ProjetoDoDestino } from '../services/blueprintDestinoDoOrcamento';

const p = (id: string, name: string, classification: string | null, linkedProjectId: string | null = null): ProjetoDoDestino => ({
  id,
  name,
  settings: { classification, linkedProjectId },
});
const OBRA = p('obra-1', 'Garden Cambuhy', 'OBRA');
const EMP = { id: 'emp-1', name: '011 - Garden Cambuhy', project_id: 'obra-1' };
const ORC = (id: string, name: string) => p(id, name, 'ORCAMENTO', 'obra-1');

describe('decidirDestino — planta → empreendimento → obra → orçamento', () => {
  it('planta do Garden (ligada só ao Empreendimento), obra com UM orçamento: sugere e pede confirmação', () => {
    const d = decidirDestino({ vinculado: null, empreendimento: EMP, obra: OBRA, orcamentosDaObra: [ORC('orc-1', 'Garden')] });
    expect(d).toEqual({
      situacao: 'CONFIRMAR',
      empreendimento: { id: 'emp-1', name: '011 - Garden Cambuhy' },
      obra: { id: 'obra-1', name: 'Garden Cambuhy' },
      orcamentos: [{ id: 'orc-1', name: 'Garden' }],
      orcamento: { id: 'orc-1', name: 'Garden' },
      legadoObra: false,
    });
  });

  it('vários orçamentos na obra: o usuário escolhe (nenhum sugerido), em ordem alfabética', () => {
    const d = decidirDestino({ vinculado: null, empreendimento: EMP, obra: OBRA, orcamentosDaObra: [ORC('b', 'Torre B'), ORC('a', 'Executivo')] });
    expect(d.situacao).toBe('ESCOLHER');
    expect(d.orcamento).toBeNull();
    expect(d.orcamentos.map((o) => o.name)).toEqual(['Executivo', 'Torre B']);
  });

  it('obra sem orçamento: oferecer criar', () => {
    expect(decidirDestino({ vinculado: null, empreendimento: EMP, obra: OBRA, orcamentosDaObra: [] }).situacao).toBe('CRIAR_ORCAMENTO');
  });

  it('já vinculado a um ORCAMENTO: pronto, com a obra pai para mostrar o caminho', () => {
    const vinc = ORC('orc-1', 'Garden');
    const d = decidirDestino({ vinculado: vinc, empreendimento: EMP, obra: OBRA, orcamentosDaObra: [vinc] });
    expect(d.situacao).toBe('VINCULADO');
    expect(d.orcamento).toEqual({ id: 'orc-1', name: 'Garden' });
    expect(d.obra).toEqual({ id: 'obra-1', name: 'Garden Cambuhy' });
  });

  it('vínculo LEGADO com a OBRA: trata como obra e resolve os orçamentos dela, marcando o legado', () => {
    const d = decidirDestino({ vinculado: OBRA, empreendimento: null, obra: OBRA, orcamentosDaObra: [ORC('orc-1', 'Garden')] });
    expect(d.situacao).toBe('CONFIRMAR');
    expect(d.legadoObra).toBe(true);
    expect(d.orcamento?.id).toBe('orc-1');
  });

  it('Empreendimento sem obra: SEM_OBRA (a obra se cria no Empreendimento)', () => {
    const d = decidirDestino({ vinculado: null, empreendimento: { ...EMP, project_id: null }, obra: null, orcamentosDaObra: [] });
    expect(d.situacao).toBe('SEM_OBRA');
    expect(d.empreendimento?.id).toBe('emp-1');
  });

  it('planta solta (sem empreendimento, sem vínculo): seletor manual', () => {
    expect(decidirDestino({ vinculado: null, empreendimento: null, obra: null, orcamentosDaObra: [] }).situacao).toBe('SEM_EMPREENDIMENTO');
  });

  it('vínculo com PLANEJAMENTO/DIÁRIO não é destino: cai no caminho do Empreendimento', () => {
    const planej = p('pl-1', 'Plan', 'PLANEJAMENTO', 'orc-1');
    const d = decidirDestino({ vinculado: planej, empreendimento: EMP, obra: OBRA, orcamentosDaObra: [] });
    expect(d.situacao).toBe('CRIAR_ORCAMENTO');
    expect(d.legadoObra).toBe(false);
  });

  it('"obra" que não é OBRA não conta; filho que não é ORCAMENTO não é candidato', () => {
    const d = decidirDestino({ vinculado: null, empreendimento: EMP, obra: p('x', 'X', 'DIARIO'), orcamentosDaObra: [] });
    expect(d.situacao).toBe('SEM_OBRA');
    const e = decidirDestino({ vinculado: null, empreendimento: EMP, obra: OBRA, orcamentosDaObra: [p('pl', 'Plan', 'PLANEJAMENTO', 'obra-1')] });
    expect(e.situacao).toBe('CRIAR_ORCAMENTO');
  });
});
