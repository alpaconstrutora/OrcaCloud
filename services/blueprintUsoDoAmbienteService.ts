// services/blueprintUsoDoAmbienteService.ts
//
// USOS DE AMBIENTE (06/12/2026) — `blueprint_usos_de_ambiente`
// (aplicar_20271206300000). Rótulo e cor por cima de um dos 13 usos do kernel;
// ver `utils/blueprintUsosDaOrganizacao.ts`.
//
// ─── CATÁLOGO DA FERRAMENTA (REGRA #5, 18/12/2026) ─────────────────────────────
// Um cadastro só, para todas as organizações. Todos leem; o banco só deixa o acesso
// total gravar (`useMotivoSemEditarCatalogo` na tela).
//
// ─── A BASE NÃO MUDA ───────────────────────────────────────────────────────────
// Editar muda rótulo, cor e escondido. A base ("se comporta como") fica a da
// criação: trocá-la reescreveria o uso de base dos ambientes em todos os estudos.

import { supabase } from '../lib/supabase';
import type { UsoDoAmbiente } from '../utils/blueprintKernel';
import type { UsoDaOrganizacao } from '../utils/blueprintUsosDaOrganizacao';

const TABELA = 'blueprint_usos_de_ambiente';
/** Colunas nomeadas, nunca `select('*')`. */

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
    idsUnidos: (r.ids_unidos as string[] | undefined) ?? [],
  };
}

type ErroDoBanco = { message: string; code?: string } | null;

/** 23505 no índice parcial de padrão = a sobrescrita daquele uso do app já existe (outra aba, outro usuário). */
const conflitoDePadrao = (e: ErroDoBanco) => e?.code === '23505' && /uq_blueprint_uso_padrao/.test(e.message);

function falhar(contexto: string, error: ErroDoBanco, rotulo?: string): never {
  if (error?.code === '23505' && rotulo && !conflitoDePadrao(error)) throw new Error(`Já existe um uso com o nome "${rotulo}"`);
  throw new Error(`blueprintUsoDoAmbiente/${contexto}: ${error?.message ?? 'erro desconhecido'}`);
}

export const blueprintUsoDoAmbienteService = {
  async listar(): Promise<UsoDaOrganizacao[]> {
    const { data, error } = await supabase.from(TABELA).select('*').order('ordem');
    if (error) falhar('listar', error);
    return ((data ?? []) as Record<string, unknown>[]).map(mapear);
  },

  async salvar(u: UsoParaSalvar): Promise<UsoDaOrganizacao> {
    const rotulo = u.rotulo.trim();
    const atualizar = (id: string) =>
      supabase.from(TABELA).update({ rotulo, cor: u.cor, oculto: u.oculto, updated_at: new Date().toISOString() }).eq('id', id).select('*').single();
    let { data, error } = u.id
      ? await atualizar(u.id)
      : await supabase.from(TABELA).insert({ base: u.base, rotulo, cor: u.cor, padrao: u.padrao, oculto: u.oculto }).select('*').single();
    // Revisão de 06/12/2026: a sobrescrita deste uso do app nasceu noutro lugar depois da leitura — relê e atualiza
    // a linha que existe (o PostgREST não faz upsert mirando índice parcial).
    if (!u.id && u.padrao && conflitoDePadrao(error)) {
      const lida = await supabase.from(TABELA).select('*').eq('base', u.base).eq('padrao', true).single();
      if (lida.error) falhar('salvar', lida.error);
      ({ data, error } = await atualizar((lida.data as { id: string }).id));
    }
    if (error) falhar('salvar', error, rotulo);
    return mapear(data as Record<string, unknown>);
  },

  async excluir(id: string): Promise<void> {
    const { error } = await supabase.from(TABELA).delete().eq('id', id);
    if (error) falhar('excluir', error);
  },

  /**
   * Recria um uso CRIADO excluído nesta sessão com o MESMO id (07/12/2026) — é o que o Ctrl+Z da exclusão precisa: os
   * ambientes que voltaram guardam esse id em `usoDoCatalogo`.
   */
  async restaurar(u: UsoDaOrganizacao): Promise<UsoDaOrganizacao> {
    const { data, error } = await supabase
      .from(TABELA)
      .insert({ id: u.id, base: u.base, rotulo: u.rotulo, cor: u.cor, padrao: false, oculto: u.oculto, ordem: u.ordem, ...(u.idsUnidos?.length ? { ids_unidos: u.idsUnidos } : {}) })
      .select('*')
      .single();
    if (error) falhar('restaurar', error, u.rotulo);
    return mapear(data as Record<string, unknown>);
  },
};
