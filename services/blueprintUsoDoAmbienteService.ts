// services/blueprintUsoDoAmbienteService.ts
//
// USOS DE AMBIENTE DA ORGANIZAÇÃO (06/12/2026) — `blueprint_usos_de_ambiente`
// (aplicar_20271206300000). Rótulo e cor por cima de um dos 13 usos do kernel;
// ver `utils/blueprintUsosDaOrganizacao.ts`.
//
// ─── QUAL ORGANIZAÇÃO ──────────────────────────────────────────────────────────
// A do ESTUDO (`study.organization_id`), como kits e programa: a etiqueta guarda o
// id do uso criado, e ele tem de ser lido no mesmo catálogo em que foi criado —
// o seletor do topo em "Todas" não pode trocar o catálogo de um desenho.
//
// ─── A BASE NÃO MUDA ───────────────────────────────────────────────────────────
// Editar muda rótulo, cor e escondido. A base ("se comporta como") fica a da
// criação: trocá-la reescreveria o uso de base dos ambientes em todos os estudos.

import { supabase } from '../lib/supabase';
import type { UsoDoAmbiente } from '../utils/blueprintKernel';
import type { UsoDaOrganizacao } from '../utils/blueprintUsosDaOrganizacao';

const TABELA = 'blueprint_usos_de_ambiente';
/** Colunas nomeadas, nunca `select('*')`. */
const COLS = 'id, organization_id, base, rotulo, cor, padrao, oculto, ordem';

export interface UsoParaSalvar {
  /** Ausente = criar. */
  id?: string;
  base: UsoDoAmbiente;
  rotulo: string;
  cor: string;
  padrao: boolean;
  oculto: boolean;
}

function mapear(r: Record<string, unknown>): UsoDaOrganizacao {
  return {
    id: r.id as string,
    base: r.base as UsoDoAmbiente,
    rotulo: r.rotulo as string,
    cor: r.cor as string,
    padrao: r.padrao as boolean,
    oculto: r.oculto as boolean,
    ordem: (r.ordem as number) ?? 0,
  };
}

function falhar(contexto: string, error: { message: string; code?: string } | null, rotulo?: string): never {
  if (error?.code === '23505' && rotulo) throw new Error(`Já existe um uso com o nome "${rotulo}" nesta organização`);
  throw new Error(`blueprintUsoDoAmbiente/${contexto}: ${error?.message ?? 'erro desconhecido'}`);
}

export const blueprintUsoDoAmbienteService = {
  async listar(organizationId: string): Promise<UsoDaOrganizacao[]> {
    const { data, error } = await supabase.from(TABELA).select(COLS).eq('organization_id', organizationId).order('ordem');
    if (error) falhar('listar', error);
    return ((data ?? []) as Record<string, unknown>[]).map(mapear);
  },

  async salvar(organizationId: string, u: UsoParaSalvar): Promise<UsoDaOrganizacao> {
    const rotulo = u.rotulo.trim();
    const { data, error } = u.id
      ? await supabase.from(TABELA).update({ rotulo, cor: u.cor, oculto: u.oculto, updated_at: new Date().toISOString() }).eq('id', u.id).select(COLS).single()
      : await supabase.from(TABELA).insert({ organization_id: organizationId, base: u.base, rotulo, cor: u.cor, padrao: u.padrao, oculto: u.oculto }).select(COLS).single();
    if (error) falhar('salvar', error, rotulo);
    return mapear(data as Record<string, unknown>);
  },

  async excluir(id: string): Promise<void> {
    const { error } = await supabase.from(TABELA).delete().eq('id', id);
    if (error) falhar('excluir', error);
  },
};
