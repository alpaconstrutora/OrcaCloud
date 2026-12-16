// services/blueprintMaterialService.ts
//
// BIBLIOTECA DE MATERIAIS da Planta — ida e volta ao Supabase, e só. O que é material, como se lê e como se resolve
// um código mora em `utils/blueprintMateriais.ts`.
//
// Desde a C5 (16/12/2026, docs/planos/2026-12-16-materiais-em-composicoes.md) a biblioteca É o catálogo de
// Engenharia › Composições: os INSUMOS (`custom_items`, tipo INPUT) das bases próprias que a organização vê — as dela
// e as compartilhadas com ela (`custom_database_org_shares`) — e os avulsos dela. Criar, editar e dar aparência ao
// insumo é em Composições; a Planta só lê, e "semear" cria o que falta.
//
// ─── REGRA OBRIGATÓRIA #5 ──────────────────────────────────────────────────────
// `organizationId` nulo na leitura = "Todas as organizações": o recorte por base só entra quando há org; a RLS
// recorta o resto. Gravar exige org — quem resolve "qual" quando o topo está em Todas é `useOrgWriteTarget`, na tela.

import { supabase } from '../lib/supabase';
import { insumoDaSemente, materialDoItem, type ItemDoCatalogoDaPlanta, type Material } from '../utils/blueprintMateriais';

const COLS = 'id, code, description, unit, price, organization_id, propriedades_desenho, created_at';

function fail(context: string, error: { message: string } | null): never {
  throw new Error(`blueprintMaterial/${context}: ${error?.message ?? 'erro desconhecido'}`);
}

/** O que uma semente leva para virar insumo (o formato de `MATERIAIS_SEMENTE`). */
export type NovoMaterial = Omit<Material, 'id' | 'organizationId' | 'active' | 'createdAt' | 'updatedAt'>;

/** As bases próprias que a organização vê: as dela primeiro (onde se grava), depois as compartilhadas com ela. */
async function basesDaOrg(organizationId: string): Promise<{ proprias: string[]; compartilhadas: string[] }> {
  const [proprias, compartilhadas] = await Promise.all([
    supabase.from('custom_databases').select('id').eq('organization_id', organizationId).order('created_at'),
    supabase.from('custom_database_org_shares').select('database_id').eq('target_org_id', organizationId),
  ]);
  if (proprias.error) fail('bases', proprias.error);
  if (compartilhadas.error) fail('bases', compartilhadas.error);
  const ids = (proprias.data ?? []).map((d) => d.id as string);
  return { proprias: ids, compartilhadas: (compartilhadas.data ?? []).map((s) => s.database_id as string).filter((id) => !ids.includes(id)) };
}

/** Filtro PostgREST: itens das bases visíveis + os avulsos (e os das bases) da própria organização. */
async function filtroDaOrg(organizationId: string): Promise<string> {
  const { proprias, compartilhadas } = await basesDaOrg(organizationId);
  const bases = [...proprias, ...compartilhadas];
  return [`organization_id.eq.${organizationId}`, ...(bases.length ? [`database_id.in.(${bases.join(',')})`] : [])].join(',');
}

export const blueprintMaterialService = {
  /** Os insumos que a organização vê; `organizationId` nulo = "Todas": o que a RLS deixar ver. */
  async list(organizationId: string | null): Promise<Material[]> {
    let q = supabase.from('custom_items').select(COLS).eq('type', 'INPUT').order('description');
    if (organizationId) q = q.or(await filtroDaOrg(organizationId));
    const { data, error } = await q;
    if (error) fail('list', error);
    return ((data ?? []) as ItemDoCatalogoDaPlanta[]).map(materialDoItem);
  },

  /** Os itens destes códigos que a organização vê (qualquer tipo: o código é único no catálogo). */
  async byCodigos(organizationId: string | null, codigos: string[]): Promise<Material[]> {
    const unicos = [...new Set(codigos.map((c) => c.trim()).filter(Boolean))];
    if (unicos.length === 0) return [];
    let q = supabase.from('custom_items').select(COLS).in('code', unicos);
    if (organizationId) q = q.or(await filtroDaOrg(organizationId));
    const { data, error } = await q;
    if (error) fail('byCodigos', error);
    return ((data ?? []) as ItemDoCatalogoDaPlanta[]).map(materialDoItem);
  },

  /**
   * Cria, na base própria da organização, os insumos destas sementes que ela ainda não vê. A base é a primeira dela;
   * sem nenhuma, a primeira compartilhada com ela; sem nenhuma visível, nasce "Base própria".
   *
   * ⚠️ `custom_items.code` é único no sistema inteiro: um código que já existe numa base de OUTRA organização, não
   * compartilhada com esta, recusa o insert. Aqui isso vira erro dizendo o código — nunca o `<código>-XXXX` calado do
   * `customDatabaseService.saveItem`, que deixaria o desenho citando um código que não existe.
   */
  async criarInsumosQueFaltam(organizationId: string, sementes: readonly NovoMaterial[]): Promise<number> {
    const existentes = new Set((await this.byCodigos(organizationId, sementes.map((s) => s.codigo))).map((m) => m.codigo));
    const faltam = sementes.filter((s) => !existentes.has(s.codigo));
    if (faltam.length === 0) return 0;
    const { proprias, compartilhadas } = await basesDaOrg(organizationId);
    let base = proprias[0] ?? compartilhadas[0];
    if (!base) {
      const { data, error } = await supabase.from('custom_databases').insert({ name: 'Base própria', organization_id: organizationId }).select('id').single();
      if (error) fail('criarBase', error);
      base = (data as { id: string }).id;
    }
    const recusados: string[] = [];
    for (const s of faltam) {
      const { error } = await supabase.from('custom_items').insert(insumoDaSemente(s, base));
      if (error?.code === '23505') recusados.push(s.codigo);
      else if (error) fail('criarInsumo', error);
    }
    if (recusados.length) {
      throw new Error(`${recusados.join(', ')}: o código já existe numa base própria de outra organização, que esta não vê. Compartilhe essa base com esta organização em Engenharia › Composições.`);
    }
    return faltam.length;
  },
};
