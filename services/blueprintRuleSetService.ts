// services/blueprintRuleSetService.ts
//
// Conjuntos de regras de legislação cadastrados (E3.2). Espelha `blueprintElementTypeService`:
// configuração mutável, JSONB validado pelo motor (`problemasDaRegra`) na tela, nunca pelo banco.
//
// ─── CATÁLOGO DA FERRAMENTA (REGRA #5, 18/12/2026) ─────────────────────────────
// Um cadastro só, para todas as organizações. Todos leem; o banco só deixa o acesso
// total gravar (`useMotivoSemEditarCatalogo` na tela).

import { supabase } from '../lib/supabase';
import type { Regra } from '../utils/blueprintRegras';

export interface ConjuntoDeRegras {
  id: string;
  nome: string;
  municipio: string | null;
  leiReferencia: string | null;
  regras: Regra[];
  active: boolean;
  updatedAt: string;
}

const COLS = 'id, nome, municipio, lei_referencia, regras, active, updated_at';

function mapear(row: Record<string, unknown>): ConjuntoDeRegras {
  return {
    id: row.id as string,
    nome: row.nome as string,
    municipio: (row.municipio as string | null) ?? null,
    leiReferencia: (row.lei_referencia as string | null) ?? null,
    regras: Array.isArray(row.regras) ? (row.regras as Regra[]) : [],
    active: row.active as boolean,
    updatedAt: row.updated_at as string,
  };
}

function fail(contexto: string, error: { message: string } | null): never {
  throw new Error(`blueprintRuleSet/${contexto}: ${error?.message ?? 'erro desconhecido'}`);
}

export const blueprintRuleSetService = {
  async list(): Promise<ConjuntoDeRegras[]> {
    const { data, error } = await supabase.from('blueprint_rule_sets').select(COLS).eq('active', true).order('nome');
    if (error) fail('list', error);
    return (data ?? []).map((r) => mapear(r as Record<string, unknown>));
  },

  /** Cria ou substitui (mesmo nome) um conjunto com as regras dadas. */
  async save(nome: string, regras: Regra[], extras: { municipio?: string | null; leiReferencia?: string | null } = {}): Promise<ConjuntoDeRegras> {
    const { data, error } = await supabase
      .from('blueprint_rule_sets')
      .upsert(
        {
          nome: nome.trim(),
          regras,
          municipio: extras.municipio ?? null,
          lei_referencia: extras.leiReferencia ?? null,
          active: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'nome' },
      )
      .select(COLS)
      .single();
    if (error) fail('save', error);
    return mapear(data as Record<string, unknown>);
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from('blueprint_rule_sets').delete().eq('id', id);
    if (error) fail('remove', error);
  },
};
