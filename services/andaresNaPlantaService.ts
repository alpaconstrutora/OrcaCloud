import { supabase } from '../lib/supabase';
import type { AndaresNaPlantaGravado } from '../utils/blueprintAndaresNaPlanta';

/**
 * Lê e grava `empreendimento_towers.andares_na_planta` — qual pavimento da Planta é cada andar da torre (14/12/2026,
 * F0 de docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md). O formato e as contas estão em
 * `utils/blueprintAndaresNaPlanta.ts`.
 *
 * Leitura à parte do `TOWER_COLS` do `empreendimentoService` de propósito: antes da migration a coluna não existe, e
 * uma coluna a mais no select de todas as telas de torre derrubaria todas elas. Aqui, coluna ausente = nada ligado.
 */
const colunaAusente = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === '42703' || e.code === 'PGRST204' || /andares_na_planta/.test(e.message ?? ''));

export const andaresNaPlantaService = {
  /** Torre → o que está gravado (cru). Antes da migration, ou torre sem nada, não entra. */
  async listar(torreIds: readonly string[]): Promise<Map<string, unknown>> {
    const out = new Map<string, unknown>();
    if (torreIds.length === 0) return out;
    const { data, error } = await supabase.from('empreendimento_towers').select('id, andares_na_planta').in('id', [...torreIds]);
    if (error) {
      if (colunaAusente(error)) return out;
      throw error;
    }
    for (const linha of (data ?? []) as unknown as { id: string; andares_na_planta: unknown }[]) {
      if (linha.andares_na_planta) out.set(linha.id, linha.andares_na_planta);
    }
    return out;
  },

  /**
   * Grava os andares de UMA torre. ⚠️ Confere a linha que voltou: UPDATE barrado pela RLS não dá erro, só não muda
   * nada — e "ligado" sem ter gravado é o pior resultado (o mesmo cuidado de `gravarContornos`).
   */
  async gravar(torreId: string, nomeDaTorre: string, valor: AndaresNaPlantaGravado): Promise<void> {
    const { data, error } = await supabase.from('empreendimento_towers').update({ andares_na_planta: valor }).eq('id', torreId).select('id');
    if (error) {
      if (colunaAusente(error)) {
        throw new Error('O banco ainda não tem a coluna dos andares na planta — falta aplicar a migration aplicar_20271214200000.');
      }
      throw new Error(`Não foi possível ligar os pavimentos da ${nomeDaTorre}: ${error.message}`);
    }
    if (!data || data.length === 0) throw new Error(`Os pavimentos da ${nomeDaTorre} não foram ligados — você não tem permissão para alterar esta torre.`);
  },
};
