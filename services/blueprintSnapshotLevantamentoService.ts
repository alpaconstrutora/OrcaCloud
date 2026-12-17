// services/blueprintSnapshotLevantamentoService.ts
//
// O levantamento da planta por nível (Global, Torre, Pavimento, Unidade, Ambiente) congelado em cada versão
// publicada — F1.2 do plano docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md. A conta mora em
// `utils/blueprintLevantamento.ts`; aqui se lê o que ela precisa (a versão, os extras do envio ao orçamento e as
// ligações com o Empreendimento) e se grava em `blueprint_snapshot_quantitativo` (imutável; molde:
// `blueprintSnapshotNbr12721Service`).
//
// `garantir` é o único caminho: a publicação chama logo depois de publicar; a tela do levantamento (F2) chama ao abrir
// — a versão antiga, publicada antes desta tabela, é calculada e gravada na 1ª abertura. A linha é por versão da REGRA
// (`VERSAO_DO_LEVANTAMENTO`): regra nova, linha nova ao lado.

import { supabase } from '../lib/supabase';
import { POLITICA_PADRAO, computeQuantities, modelFromCanonicalPayload, parseCanonicalPayload } from '../utils/blueprintKernel';
import {
  VERSAO_DO_LEVANTAMENTO,
  compactarLevantamento,
  expandirLevantamento,
  levantamentoDaVersao,
  type Levantamento,
  type LevantamentoGravado,
  type VinculosDoLevantamento,
} from '../utils/blueprintLevantamento';
import { torresDosVinculos } from '../utils/blueprintAndaresNaPlanta';
import { torresDasUnidadesDoEmpreendimento } from '../utils/blueprintTorresDosAmbientes';
import { estruturasDoEmpreendimento } from '../utils/blueprintEstruturaDaTorre';
import type { EmpreendimentoFloor, EmpreendimentoWithChildren } from '../types/empreendimento';
import { empreendimentoService } from './empreendimentoService';
import { andaresNaPlantaService } from './andaresNaPlantaService';
import { getSnapshot } from './blueprintService';
import { extrasDaVersao } from './blueprintBudgetService';

function fail(context: string, error: { message: string } | null): never {
  throw new Error(`blueprintSnapshotLevantamento/${context}: ${error?.message ?? 'erro desconhecido'}`);
}

const SEM_VINCULOS: VinculosDoLevantamento = { torres: [], torreDaUnidade: new Map() };

/**
 * As ligações do estudo com o Empreendimento VINCULADO (`empreendimentos.blueprint_study_id`) — as mesmas que o editor
 * lê (`useUnidadesDoEmpreendimento` + `useAndaresNaPlanta`): torres, andares ligados aos pavimentos, ambientes
 * escolhidos e a torre de cada unidade ligada. Sem Empreendimento: nenhuma torre (o nível Torre diz por quê).
 */
export async function vinculosDoEstudo(studyId: string): Promise<VinculosDoLevantamento> {
  const { data, error } = await supabase.from('empreendimentos').select('id').eq('blueprint_study_id', studyId).limit(1);
  if (error) fail('vinculosDoEstudo', error);
  const empreendimentoId = (data as { id: string }[] | null)?.[0]?.id;
  if (!empreendimentoId) return SEM_VINCULOS;
  const e = (await empreendimentoService.getById(empreendimentoId, { includeChildren: true })) as EmpreendimentoWithChildren | null;
  const torres = e?.towers ?? [];
  if (torres.length === 0) return SEM_VINCULOS;
  const pavimentosPorTorre = new Map<string, EmpreendimentoFloor[]>();
  for (const f of await empreendimentoService.listFloorsDasTorres(torres.map((t) => t.id))) pavimentosPorTorre.set(f.tower_id, [...(pavimentosPorTorre.get(f.tower_id) ?? []), f]);
  const estruturas = estruturasDoEmpreendimento(torres, pavimentosPorTorre);
  const gravados = await andaresNaPlantaService.listar(estruturas.map((t) => t.torreId));
  return { torres: torresDosVinculos(estruturas, gravados, studyId), torreDaUnidade: torresDasUnidadesDoEmpreendimento(torres) };
}

export const blueprintSnapshotLevantamentoService = {
  /** O levantamento gravado na versão pela regra vigente; null = ainda não calculado. */
  async lido(snapshotId: string): Promise<Levantamento | null> {
    const { data, error } = await supabase
      .from('blueprint_snapshot_quantitativo')
      .select('levantamento')
      .eq('snapshot_id', snapshotId)
      .eq('versao', VERSAO_DO_LEVANTAMENTO)
      .maybeSingle();
    if (error) fail('lido', error);
    const gravado = (data as { levantamento?: LevantamentoGravado } | null)?.levantamento;
    return gravado ? expandirLevantamento(gravado) : null;
  },

  /**
   * O levantamento da versão: o gravado ou, sem ele, calculado agora e gravado. Idempotente — duas abas que calculam
   * ao mesmo tempo gravam a mesma coisa, e a segunda não muda nada (a tabela é imutável). Erro sobe para quem chamou:
   * a publicação o põe no aviso "faltou".
   */
  async garantir(snapshotId: string): Promise<Levantamento> {
    const lido = await this.lido(snapshotId);
    if (lido) return lido;

    const snapshot = await getSnapshot(snapshotId);
    if (!snapshot) throw new Error(`blueprintSnapshotLevantamento: versão ${snapshotId} não encontrada`);
    // O payload publicado, nunca a tela: o levantamento é conferível contra a versão que ele cita.
    const model = modelFromCanonicalPayload(parseCanonicalPayload(JSON.stringify(snapshot.payload)));
    const quant = computeQuantities(model, POLITICA_PADRAO, snapshot.kernel_version);
    const [extras, vinculos] = await Promise.all([extrasDaVersao(snapshotId, snapshot.study_id, model, quant), vinculosDoEstudo(snapshot.study_id)]);
    const levantamento = levantamentoDaVersao(model, quant, vinculos, extras);

    const { data: user } = await supabase.auth.getUser();
    const { error } = await supabase.from('blueprint_snapshot_quantitativo').upsert(
      {
        snapshot_id: snapshotId,
        organization_id: snapshot.organization_id,
        versao: VERSAO_DO_LEVANTAMENTO,
        levantamento: compactarLevantamento(levantamento),
        created_by: user?.user?.id ?? null,
      },
      { onConflict: 'snapshot_id,versao', ignoreDuplicates: true },
    );
    if (error) fail('garantir', error);
    return levantamento;
  },
};
