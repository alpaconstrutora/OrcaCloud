// services/blueprintKitService.ts
//
// KITS DE INSERÇÃO (F2 do backlog de incêndio pós-roadmap, 01/10/2026) — a tabela
// `blueprint_kits_de_insercao`: peça principal (disciplina + tipo)
// → N peças com deslocamento. Quem expande é o editor, ao inserir a principal
// (`kitDaPeca`); aqui é só o cadastro. Espelha `blueprintComposicaoService`.
//
// ─── CATÁLOGO DA FERRAMENTA (REGRA #5, 18/12/2026) ─────────────────────────────
// Um cadastro só, para todas as organizações. Todos leem; o banco só deixa o acesso
// total gravar (`useMotivoSemEditarCatalogo` na tela).

import { supabase } from '../lib/supabase';
import { itensDoKit, type KitDeInsercao } from '../utils/blueprintKitsDeInsercao';

export interface KitSalvo extends KitDeInsercao {
  id: string;
  active: boolean;
}

/** Colunas nomeadas, nunca `select('*')`. */
const COLS = 'id, nome, disciplina, tipo, itens, active';

function mapear(row: Record<string, unknown>): KitSalvo {
  return {
    id: row.id as string,
    nome: row.nome as string,
    disciplina: row.disciplina as string,
    tipo: row.tipo as string,
    // O JSONB não é confiável para o kernel: o item que não vira `AddTerminal` fica de fora.
    itens: itensDoKit(row.itens),
    active: row.active as boolean,
  };
}

function fail(contexto: string, error: { message: string } | null): never {
  throw new Error(`blueprintKit/${contexto}: ${error?.message ?? 'erro desconhecido'}`);
}

/** Os kits ATIVOS. */
export async function listarKits(): Promise<KitSalvo[]> {
  const { data, error } = await supabase
    .from('blueprint_kits_de_insercao')
    .select(COLS)
    .eq('active', true)
    .order('disciplina')
    .order('tipo')
    .order('nome');
  if (error) fail('listar', error);
  return (data ?? []).map((r) => mapear(r as Record<string, unknown>));
}

/** Cria o kit (a chave é disciplina + tipo + nome: o mesmo nome repetido é recusado pelo banco). */
export async function salvarKit(k: KitDeInsercao): Promise<KitSalvo> {
  const linha = {
    nome: k.nome.trim(),
    disciplina: k.disciplina,
    tipo: k.tipo,
    itens: k.itens,
    active: true,
  };
  const consulta = k.id
    ? supabase.from('blueprint_kits_de_insercao').update(linha).eq('id', k.id)
    : supabase.from('blueprint_kits_de_insercao').insert(linha);
  const { data, error } = await consulta.select(COLS).single();
  if (error) fail('salvar', error);
  return mapear(data as Record<string, unknown>);
}

export async function apagarKit(id: string): Promise<void> {
  const { error } = await supabase.from('blueprint_kits_de_insercao').delete().eq('id', id);
  if (error) fail('apagar', error);
}
