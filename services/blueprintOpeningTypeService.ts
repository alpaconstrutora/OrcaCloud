// services/blueprintOpeningTypeService.ts
//
// Tipos de esquadria — o catálogo de portas e janelas por organização.
//
// "P1 — porta de madeira semi-oca 80×210 — item 90843" é o que se repete em
// toda porta interna de toda planta. Sem um lugar para guardar, o usuário
// redigita largura, altura e item porta a porta, e uma sai 80×200 sem que nada
// acuse.
//
// ─── É CONFIGURAÇÃO, NÃO VERDADE ───────────────────────────────────────────────
//
// O tipo de uma abertura desenhada vive COPIADO dentro do payload canônico dela
// (`Opening.esquadria`), não aqui. Esta tabela é só o molde: apagar um tipo não
// mexe em nenhuma planta que já o usou, e editar um tipo não reescreve desenho
// nenhum. Nasceu espelho do antigo tipo de parede (hoje família PAREDE de
// `blueprintElementTypeService`), decisão por decisão.
//
// ─── REGRA OBRIGATÓRIA #5 ──────────────────────────────────────────────────────
//
// `organizationId` é `string | null`, e `null` significa "Todas as organizações"
// — não "nenhuma". O `.eq()` só entra quando há org, e a RLS recorta o resto.

import { supabase } from '../lib/supabase';
import { MECANISMOS_DE_FOLHA, MECANISMOS_DA_BANDEIRA, PANOS_DA_FOLHA, PARTES_DA_ESQUADRIA, type ConfiguracaoDaEsquadria, type MateriaisDaEsquadria, type Opening, type PanoDaFolha, type VidroDaAbertura } from '../utils/blueprintKernel';

export interface TipoDeEsquadria {
  id: string;
  organizationId: string;
  /** "P1", "J3" — como o projeto chama. */
  nome: string;
  /** Vão livre não entra: não há caixilho a catalogar. */
  kind: Exclude<Opening['kind'], 'passage'>;
  widthMm: number;
  heightMm: number;
  sillMm: number;
  /** Só faz sentido em `sliding`. */
  embutida: boolean;
  /** Item de catálogo. `''` = tipo nomeado antes de escolher o item. */
  itemCode: string;
  descricao: string;
  /** VIDRO (E1.1 da climatização, 04/10/2026): o mesmo `Opening.vidro` do kernel; `null` = não declarado. */
  vidro: VidroDaAbertura | null;
  /** FOLHAS E BANDEIRA (F8, kernel 0.98.0): o mesmo `Opening.configuracao`; `null` = desenho padrão. */
  configuracao: ConfiguracaoDaEsquadria | null;
  /** MATERIAL POR PARTE (frente 3a, 09/12/2026): o código de catálogo de marco, folha, vidro e travessa — o mesmo
   *  `esquadria.materiais` do kernel, copiado para a peça. `{}` = nenhuma parte orçada à parte. */
  materiais: MateriaisDaEsquadria;
  /** VARIAÇÕES (editor de modelos, 09/12/2026): as linhas com o mesmo grupo são "P1 · 70", "P1 · 80"…; null = sem variações. */
  grupo: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/** O que se grava — sem id, sem carimbos. */
export type DadosDoTipoDeEsquadria = Pick<
  TipoDeEsquadria,
  'nome' | 'kind' | 'widthMm' | 'heightMm' | 'sillMm' | 'embutida' | 'itemCode' | 'descricao' | 'vidro' | 'configuracao'
> & {
  /**
   * O grupo das variações. AUSENTE = a coluna não vai (o "Salvar como tipo" do painel da peça não sabe de grupo e não
   * pode tirar a variação do grupo ao sobrescrever pelo nome); `''`/null = sai do grupo.
   */
  grupo?: string | null;
  /** Material por parte. AUSENTE = a coluna não vai (como o grupo); `{}` = limpa. */
  materiais?: MateriaisDaEsquadria;
};

/** A coluna `grupo` só quando quem grava a diz. */
function colunaDoGrupo(dados: DadosDoTipoDeEsquadria): { grupo?: string | null } {
  if (dados.grupo === undefined) return {};
  return { grupo: dados.grupo?.trim() || null };
}

/**
 * Os materiais só com a forma que o kernel aceita — partes conhecidas, na ordem delas, código aparado, sem espaço no
 * meio; o resto some (como `vidroDaColuna`: coisa estranha no banco não pode travar o desenho que a recebe).
 */
export function materiaisDaColuna(raw: unknown): MateriaisDaEsquadria {
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  const saida: MateriaisDaEsquadria = {};
  for (const p of PARTES_DA_ESQUADRIA) {
    const c = typeof r[p] === 'string' ? (r[p] as string).trim() : '';
    if (c && !/\s/.test(c)) saida[p] = c;
  }
  return saida;
}

/** A coluna `materiais` só quando quem grava a diz. */
function colunaDosMateriais(dados: DadosDoTipoDeEsquadria): { materiais?: MateriaisDaEsquadria } {
  if (dados.materiais === undefined) return {};
  return { materiais: materiaisDaColuna(dados.materiais) };
}

/** Colunas nomeadas, nunca `select('*')`. */
const COLS =
  'id, organization_id, nome, kind, width_mm, height_mm, sill_mm, embutida, item_code, descricao, vidro, configuracao, materiais, grupo, active, created_at, updated_at';

/** O JSONB do catálogo, só com a forma que o kernel aceita; qualquer coisa estranha vira "sem vidro". */
function vidroDaColuna(raw: unknown): VidroDaAbertura | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  if (typeof r.protecao !== 'string') return null;
  return { fatorSolar: num(r.fatorSolar), uWm2K: num(r.uWm2K), protecao: r.protecao as VidroDaAbertura['protecao'], fatorSombreamento: num(r.fatorSombreamento) };
}

/**
 * O JSONB das folhas, só com a forma que o kernel aceita (mecanismos conhecidos, % inteiro); qualquer
 * coisa estranha vira "desenho padrão". A soma e a bandeira o kernel confere ao aplicar.
 */
export function configuracaoDaColuna(raw: unknown): ConfiguracaoDaEsquadria | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { folhas?: unknown; bandeira?: unknown };
  if (!Array.isArray(r.folhas) || r.folhas.length === 0) return null;
  const folhas: ConfiguracaoDaEsquadria['folhas'] = [];
  for (const f of r.folhas as Record<string, unknown>[]) {
    if (!f || !(MECANISMOS_DE_FOLHA as readonly unknown[]).includes(f.mecanismo) || !Number.isInteger(f.larguraPct)) return null;
    folhas.push({ mecanismo: f.mecanismo as ConfiguracaoDaEsquadria['folhas'][number]['mecanismo'], larguraPct: f.larguraPct as number, ...panoDaColuna(f.pano) });
  }
  const b = r.bandeira as Record<string, unknown> | null | undefined;
  if (b && (MECANISMOS_DA_BANDEIRA as readonly unknown[]).includes(b.mecanismo) && Number.isInteger(b.alturaMm)) {
    return { folhas, bandeira: { alturaMm: b.alturaMm as number, mecanismo: b.mecanismo as NonNullable<ConfiguracaoDaEsquadria['bandeira']>['mecanismo'], ...panoDaColuna(b.pano) } };
  }
  return { folhas };
}

/** O pano declarado (frente 3a), só se for um dos conhecidos; sem ele, a chave não aparece (o padrão do kernel vale). */
function panoDaColuna(raw: unknown): { pano?: PanoDaFolha } {
  return (PANOS_DA_FOLHA as readonly unknown[]).includes(raw) ? { pano: raw as PanoDaFolha } : {};
}

function mapear(row: Record<string, unknown>): TipoDeEsquadria {
  return {
    id: row.id as string,
    organizationId: row.organization_id as string,
    nome: row.nome as string,
    kind: row.kind as TipoDeEsquadria['kind'],
    widthMm: row.width_mm as number,
    heightMm: row.height_mm as number,
    sillMm: (row.sill_mm as number) ?? 0,
    embutida: Boolean(row.embutida),
    itemCode: (row.item_code as string) ?? '',
    descricao: (row.descricao as string) ?? '',
    vidro: vidroDaColuna(row.vidro),
    configuracao: configuracaoDaColuna(row.configuracao),
    materiais: materiaisDaColuna(row.materiais),
    grupo: typeof row.grupo === 'string' && row.grupo.trim() ? row.grupo : null,
    active: row.active as boolean,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

function fail(contexto: string, error: { message: string } | null): never {
  throw new Error(`blueprintOpeningType/${contexto}: ${error?.message ?? 'erro desconhecido'}`);
}

/** `organizationId` nulo = "Todas": lista o que a RLS deixar ver. */
export async function listOpeningTypes(
  organizationId: string | null,
  activeOnly = true,
): Promise<TipoDeEsquadria[]> {
  let query = supabase.from('blueprint_opening_types').select(COLS).order('nome');
  if (organizationId) query = query.eq('organization_id', organizationId);
  if (activeOnly) query = query.eq('active', true);

  const { data, error } = await query;
  if (error) fail('listOpeningTypes', error);
  return (data ?? []).map((r) => mapear(r as Record<string, unknown>));
}

/**
 * Cria ou sobrescreve um tipo NUMA organização.
 *
 * `organizationId` é obrigatório aqui, e não opcional como na leitura: gravar
 * exige saber onde. Quem resolve "qual organização" quando o topo está em
 * "Todas" é `useOrgWriteTarget`/`forEachTargetOrg`, na tela.
 *
 * Salvar de novo com o mesmo nome SOBRESCREVE em vez de falhar no UNIQUE —
 * "salvar como tipo" repetido é a operação normal de quem está afinando a P1,
 * e um erro de chave duplicada só ensinaria a inventar "P1 v2".
 */
export async function saveOpeningType(
  organizationId: string,
  dados: DadosDoTipoDeEsquadria,
): Promise<TipoDeEsquadria> {
  const { data, error } = await supabase
    .from('blueprint_opening_types')
    .upsert(
      {
        organization_id: organizationId,
        nome: dados.nome.trim(),
        kind: dados.kind,
        width_mm: Math.round(dados.widthMm),
        height_mm: Math.round(dados.heightMm),
        sill_mm: Math.round(dados.sillMm),
        embutida: dados.embutida,
        item_code: dados.itemCode.trim(),
        descricao: dados.descricao,
        vidro: dados.vidro ?? null,
        // Folhas em porta, janela e porta de correr de folhas (0.110.0); nunca com embutida — o kernel recusa.
        configuracao: dados.kind === 'door' || dados.kind === 'window' || (dados.kind === 'sliding' && !dados.embutida) ? (dados.configuracao ?? null) : null,
        ...colunaDoGrupo(dados),
        ...colunaDosMateriais(dados),
        active: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'organization_id,nome' },
    )
    .select(COLS)
    .single();

  if (error) fail('saveOpeningType', error);
  return mapear(data as Record<string, unknown>);
}

/** As colunas gravadas a partir dos dados — a mesma regra do `saveOpeningType` (folhas só onde o kernel aceita). */
function colunasDosDados(dados: DadosDoTipoDeEsquadria) {
  return {
    nome: dados.nome.trim(),
    kind: dados.kind,
    width_mm: Math.round(dados.widthMm),
    height_mm: Math.round(dados.heightMm),
    sill_mm: Math.round(dados.sillMm),
    embutida: dados.embutida,
    item_code: dados.itemCode.trim(),
    descricao: dados.descricao,
    vidro: dados.vidro ?? null,
    configuracao: dados.kind === 'door' || dados.kind === 'window' || (dados.kind === 'sliding' && !dados.embutida) ? (dados.configuracao ?? null) : null,
    ...colunaDoGrupo(dados),
    ...colunaDosMateriais(dados),
    updated_at: new Date().toISOString(),
  };
}

/**
 * MODELOS DE COMPONENTES (09/12/2026): grava um modelo EXISTENTE pelo id — editar medidas e renomear. O
 * `saveOpeningType` casa pelo nome (upsert), então renomear por ele criaria outro modelo.
 */
export async function updateOpeningType(id: string, dados: DadosDoTipoDeEsquadria): Promise<TipoDeEsquadria> {
  const { data, error } = await supabase.from('blueprint_opening_types').update(colunasDosDados(dados)).eq('id', id).select(COLS).single();
  if (error) fail('updateOpeningType', error);
  return mapear(data as Record<string, unknown>);
}

/** Desativado some do seletor da peça e fica no cadastro para reativar. */
export async function setOpeningTypeActive(id: string, active: boolean): Promise<TipoDeEsquadria> {
  const { data, error } = await supabase.from('blueprint_opening_types').update({ active, updated_at: new Date().toISOString() }).eq('id', id).select(COLS).single();
  if (error) fail('setOpeningTypeActive', error);
  return mapear(data as Record<string, unknown>);
}

export async function deleteOpeningType(id: string): Promise<void> {
  const { error } = await supabase.from('blueprint_opening_types').delete().eq('id', id);
  if (error) fail('deleteOpeningType', error);
}
