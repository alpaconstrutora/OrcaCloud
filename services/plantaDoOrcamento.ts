import { supabase } from '../lib/supabase';
import type { BudgetEntry } from '../types';
import type { BlueprintStudy } from '../types/blueprint';
import { estudosNoOrcamento } from '../utils/linhaDaPlanta';
import { STUDY_COLS } from './blueprintService';

/**
 * O caminho inverso do destino (F4, 13/12/2026): do orçamento para a planta que manda linha a ele. O de ida mora em
 * `blueprintDestinoDoOrcamento.ts` (planta → Empreendimento → obra → orçamento).
 *
 * Ordem — do vínculo mais explícito para o mais deduzido:
 *  1. a planta vinculada a ESTE orçamento (`blueprint_studies.project_id`, que desde a F1 guarda o ORCAMENTO);
 *  2. a planta que já mandou linha a ele (id `bp:{estudo}:…`) — vínculo antigo, ou planta solta;
 *  3. a planta do Empreendimento da obra-pai (`settings.linkedProjectId`) — ainda não vinculada: o drawer
 *     mostra a situação e pede para vincular, nada é gravado aqui.
 *
 * Planta arquivada não conta. A regra é UMA para o botão do orçamento aberto e para a coluna "Planta" da lista de
 * Orçamentos (16/12/2026): os dois chamam `carregarPlantasDosOrcamentos` — a lista com todos os orçamentos de uma
 * vez, o botão com um só. `ligacao` diz por qual dos três caminhos a planta veio: só a 1ª é o vínculo de fato; dois
 * orçamentos da mesma obra podem achar a mesma planta pelo Empreendimento, e a tela diz que não é vínculo.
 */
export type LigacaoDaPlanta = 'VINCULADA' | 'PELAS_LINHAS' | 'PELO_EMPREENDIMENTO';

export interface PlantaDoOrcamento {
  study: BlueprintStudy;
  /** Por qual caminho a planta foi achada; só `VINCULADA` é o vínculo gravado. */
  ligacao: LigacaoDaPlanta;
  /** A última versão publicada (`null` = a planta nunca publicou). */
  ultimoSnapshotId: string | null;
  ultimaRevisao: number;
  /** Quando a última versão foi publicada (ISO); `null` = nunca publicou. */
  ultimaPublicacaoEm: string | null;
}

export interface OrcamentoDaBusca {
  id: string;
  /** A obra-pai (`settings.linkedProjectId`). */
  linkedProjectId?: string | null;
  /** Os itens do orçamento; ausente = o caminho 2 (pelas linhas) não é tentado. */
  budget?: readonly BudgetEntry[] | null;
}

function falhar(error: { message: string }): never {
  throw new Error(`planta do orçamento: ${error.message}`);
}

/** `.in()` vai na URL: listas longas em lotes, para a URL não estourar. */
const LOTE = 100;

async function emLotes<T>(ids: readonly string[], buscar: (lote: string[]) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += LOTE) {
    const { data, error } = await buscar(ids.slice(i, i + LOTE));
    if (error) falhar(error);
    out.push(...((data ?? []) as T[]));
  }
  return out;
}

const unicos = (xs: Iterable<string | null | undefined>): string[] => [...new Set([...xs].filter((x): x is string => !!x))];

const ativa = (s: BlueprintStudy | undefined): s is BlueprintStudy => !!s && s.status !== 'ARQUIVADO';

/** A planta de cada orçamento (só os que têm uma entram no mapa), com o caminho por que veio e a última versão. */
export async function carregarPlantasDosOrcamentos(orcamentos: readonly OrcamentoDaBusca[]): Promise<Map<string, PlantaDoOrcamento>> {
  const resultado = new Map<string, PlantaDoOrcamento>();
  const ids = unicos(orcamentos.map((o) => o.id));
  if (ids.length === 0) return resultado;

  // 1. Vinculada: a mais recentemente atualizada, se houver mais de uma.
  const vinculadas = await emLotes<BlueprintStudy>(ids, (lote) =>
    supabase.from('blueprint_studies').select(STUDY_COLS).in('project_id', lote).neq('status', 'ARQUIVADO').order('updated_at', { ascending: false }),
  );
  const vinculadaDo = new Map<string, BlueprintStudy>();
  for (const s of vinculadas) if (s.project_id && !vinculadaDo.has(s.project_id)) vinculadaDo.set(s.project_id, s);

  // 3. A planta do Empreendimento de cada obra-pai.
  const obras = unicos(orcamentos.map((o) => o.linkedProjectId));
  const empreendimentos = await emLotes<{ project_id: string; blueprint_study_id: string }>(obras, (lote) =>
    supabase.from('empreendimentos').select('project_id, blueprint_study_id').in('project_id', lote).not('blueprint_study_id', 'is', null),
  );
  const plantasDaObra = new Map<string, string[]>();
  for (const e of empreendimentos) plantasDaObra.set(e.project_id, [...(plantasDaObra.get(e.project_id) ?? []), e.blueprint_study_id]);

  // Os estudos citados pelas linhas (2) e pelos Empreendimentos (3) que a busca 1 não trouxe.
  const estudo = new Map(vinculadas.map((s) => [s.id, s]));
  const citados = unicos([
    ...orcamentos.flatMap((o) => (o.budget ? estudosNoOrcamento(o.budget) : [])),
    ...empreendimentos.map((e) => e.blueprint_study_id),
  ]).filter((id) => !estudo.has(id));
  for (const s of await emLotes<BlueprintStudy>(citados, (lote) => supabase.from('blueprint_studies').select(STUDY_COLS).in('id', lote))) estudo.set(s.id, s);

  const escolha = new Map<string, { study: BlueprintStudy; ligacao: LigacaoDaPlanta }>();
  for (const o of orcamentos) {
    const vinculada = vinculadaDo.get(o.id);
    const dasLinhas = (o.budget ? estudosNoOrcamento(o.budget) : []).map((id) => estudo.get(id)).find(ativa);
    const doEmpreendimento = (o.linkedProjectId ? plantasDaObra.get(o.linkedProjectId) ?? [] : []).map((id) => estudo.get(id)).find(ativa);
    const achada = vinculada
      ? { study: vinculada, ligacao: 'VINCULADA' as const }
      : dasLinhas
        ? { study: dasLinhas, ligacao: 'PELAS_LINHAS' as const }
        : doEmpreendimento
          ? { study: doEmpreendimento, ligacao: 'PELO_EMPREENDIMENTO' as const }
          : null;
    if (achada) escolha.set(o.id, achada);
  }

  // A última versão de cada planta escolhida (a mais recente publicada, como `listSnapshots`).
  const estudosEscolhidos = unicos([...escolha.values()].map((e) => e.study.id));
  const versoes = await emLotes<{ id: string; study_id: string; revision: number; published_at: string | null }>(estudosEscolhidos, (lote) =>
    supabase.from('blueprint_snapshots').select('id, study_id, revision, published_at').in('study_id', lote).order('published_at', { ascending: false }),
  );
  const ultimaDe = new Map<string, (typeof versoes)[number]>();
  for (const v of versoes) if (!ultimaDe.has(v.study_id)) ultimaDe.set(v.study_id, v);

  for (const [orcamentoId, { study, ligacao }] of escolha) {
    const v = ultimaDe.get(study.id);
    resultado.set(orcamentoId, {
      study,
      ligacao,
      ultimoSnapshotId: v?.id ?? null,
      ultimaRevisao: v?.revision ?? 0,
      ultimaPublicacaoEm: v?.published_at ?? null,
    });
  }
  return resultado;
}

/** A planta do orçamento aberto: a mesma regra da lista, para um orçamento só. */
export async function carregarPlantaDoOrcamento(orcamento: {
  id: string;
  linkedProjectId?: string | null;
  budget: readonly BudgetEntry[];
}): Promise<PlantaDoOrcamento | null> {
  return (await carregarPlantasDosOrcamentos([orcamento])).get(orcamento.id) ?? null;
}

/** O texto curto de como a planta chegou ao orçamento quando NÃO é o vínculo; `null` quando é. */
export const ROTULO_DA_LIGACAO_SEM_VINCULO: Record<LigacaoDaPlanta, string | null> = {
  VINCULADA: null,
  PELAS_LINHAS: 'pelas linhas, não vinculada',
  PELO_EMPREENDIMENTO: 'pelo empreendimento, não vinculada',
};

/** Por que a planta aparece no orçamento sem estar vinculada a ele (a dica da coluna e do botão). */
export function ajudaDaLigacao(p: Pick<PlantaDoOrcamento, 'ligacao'> & { study: { name: string } }): string {
  const vincular = 'Para vincular: na planta, Analisar › Quantidades › Orçamento.';
  if (p.ligacao === 'PELAS_LINHAS') return `A planta "${p.study.name}" já mandou linhas a este orçamento, mas não está vinculada a ele. ${vincular}`;
  if (p.ligacao === 'PELO_EMPREENDIMENTO')
    return `A planta "${p.study.name}" é a do Empreendimento da obra deste orçamento, mas não está vinculada a ele: outros orçamentos da mesma obra também a mostram. ${vincular}`;
  return `Planta "${p.study.name}", vinculada a este orçamento.`;
}
