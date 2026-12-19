// services/blueprintViewTemplateService.ts
//
// TEMPLATES DE VISTA (19/09/2026, E8.2) — ida e volta ao Supabase, e só. O que é a
// configuração, como se sanitiza e o diff estão em `utils/blueprintTemplatesDeVista.ts`.
//
// ─── CATÁLOGO DA FERRAMENTA (REGRA #5, 18/12/2026) ─────────────────────────────
// Um cadastro só, para todas as organizações. Todos leem; o banco só deixa o acesso
// total gravar (`useMotivoSemEditarCatalogo` na tela).

import { supabase } from '../lib/supabase';
import { configuracaoDaColuna, type ConfiguracaoDeVista, type TemplateDeVista } from '../utils/blueprintTemplatesDeVista';

const COLS = 'id, nome, config, active, created_at, updated_at';

function fail(context: string, error: { message: string } | null): never {
  throw new Error(`blueprintViewTemplate/${context}: ${error?.message ?? 'erro desconhecido'}`);
}

function mapear(r: Record<string, unknown>): TemplateDeVista {
  return { id: r.id as string, nome: r.nome as string, config: configuracaoDaColuna(r.config), active: r.active as boolean };
}

export const blueprintViewTemplateService = {
  async list(): Promise<TemplateDeVista[]> {
    const { data, error } = await supabase.from('blueprint_view_templates').select(COLS).eq('active', true).order('nome');
    if (error) fail('list', error);
    return (data ?? []).map((r) => mapear(r as Record<string, unknown>));
  },
  async create(nome: string, config: ConfiguracaoDeVista): Promise<TemplateDeVista> {
    const { data, error } = await supabase.from('blueprint_view_templates').insert({ nome: nome.trim(), config }).select(COLS).single();
    if (error) fail('create', error);
    return mapear(data as Record<string, unknown>);
  },
  async update(id: string, patch: { nome?: string; config?: ConfiguracaoDeVista }): Promise<TemplateDeVista> {
    const { data, error } = await supabase.from('blueprint_view_templates').update({ ...(patch.nome !== undefined ? { nome: patch.nome.trim() } : {}), ...(patch.config !== undefined ? { config: patch.config } : {}) }).eq('id', id).select(COLS).single();
    if (error) fail('update', error);
    return mapear(data as Record<string, unknown>);
  },
  async remove(id: string): Promise<void> {
    const { error } = await supabase.from('blueprint_view_templates').update({ active: false }).eq('id', id);
    if (error) fail('remove', error);
  },
};
