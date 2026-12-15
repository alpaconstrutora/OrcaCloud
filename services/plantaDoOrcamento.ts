import { supabase } from '../lib/supabase';
import type { BudgetEntry } from '../types';
import type { BlueprintStudy } from '../types/blueprint';
import { estudosNoOrcamento } from '../utils/linhaDaPlanta';
import { getStudy, listSnapshots } from './blueprintService';

/**
 * O caminho inverso do destino (F4, 13/12/2026): do orçamento aberto na Engenharia para a planta que manda
 * linha a ele. O de ida mora em `blueprintDestinoDoOrcamento.ts` (planta → Empreendimento → obra → orçamento).
 *
 * Ordem — do vínculo mais explícito para o mais deduzido:
 *  1. a planta vinculada a ESTE orçamento (`blueprint_studies.project_id`, que desde a F1 guarda o ORCAMENTO);
 *  2. a planta que já mandou linha a ele (id `bp:{estudo}:…`) — vínculo antigo, ou planta solta;
 *  3. a planta do Empreendimento da obra-pai (`settings.linkedProjectId`) — ainda não vinculada: o drawer
 *     mostra a situação e pede para vincular, nada é gravado aqui.
 *
 * Planta arquivada não conta.
 */
export interface PlantaDoOrcamento {
  study: BlueprintStudy;
  /** A última versão publicada (`null` = a planta nunca publicou). */
  ultimoSnapshotId: string | null;
  ultimaRevisao: number;
  /** Quando a última versão foi publicada (ISO); `null` = nunca publicou. */
  ultimaPublicacaoEm: string | null;
}

const ativa = (s: BlueprintStudy | null): s is BlueprintStudy => !!s && s.status !== 'ARQUIVADO';

async function estudoVinculado(orcamentoId: string): Promise<BlueprintStudy | null> {
  const { data, error } = await supabase
    .from('blueprint_studies')
    .select('id')
    .eq('project_id', orcamentoId)
    .neq('status', 'ARQUIVADO')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`planta do orçamento: ${error.message}`);
  return data ? getStudy((data as { id: string }).id) : null;
}

async function estudoDoEmpreendimento(obraId: string): Promise<BlueprintStudy | null> {
  const { data, error } = await supabase
    .from('empreendimentos')
    .select('blueprint_study_id')
    .eq('project_id', obraId)
    .not('blueprint_study_id', 'is', null)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`planta do orçamento: ${error.message}`);
  const id = (data as { blueprint_study_id: string | null } | null)?.blueprint_study_id;
  return id ? getStudy(id) : null;
}

export async function carregarPlantaDoOrcamento(orcamento: {
  id: string;
  linkedProjectId?: string | null;
  budget: readonly BudgetEntry[];
}): Promise<PlantaDoOrcamento | null> {
  let study = await estudoVinculado(orcamento.id);
  if (!ativa(study)) {
    study = null;
    for (const id of estudosNoOrcamento(orcamento.budget)) {
      const s = await getStudy(id);
      if (ativa(s)) {
        study = s;
        break;
      }
    }
  }
  if (!study && orcamento.linkedProjectId) {
    const s = await estudoDoEmpreendimento(orcamento.linkedProjectId);
    if (ativa(s)) study = s;
  }
  if (!study) return null;

  const snaps = await listSnapshots(study.id);
  return {
    study,
    ultimoSnapshotId: snaps[0]?.id ?? null,
    ultimaRevisao: snaps[0]?.revision ?? 0,
    ultimaPublicacaoEm: snaps[0]?.published_at ?? null,
  };
}
