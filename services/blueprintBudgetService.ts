// services/blueprintBudgetService.ts
//
// RF-122 — leva o quantitativo da planta para o orçamento da obra.
//
// A regra de ouro deste arquivo: ele NÃO decide número nenhum. O cálculo vive em
// `utils/blueprintBudget.ts`, que é puro e testável; aqui só há ida e volta ao
// banco. Foi assim que o erro que interessa (unidade incompatível) ficou coberto
// por teste sem precisar de rede.

import { listarComposicoes } from './blueprintComposicaoService';
import { coberturaDoOrcamento, type Cobertura } from '../utils/blueprintCoberturaOrcamento';
import { medirSubRegioes } from '../utils/blueprintSubRegioes';
import { lajesDescobertas } from '../utils/blueprintPluvial';
import { blueprintTerraplenagemService } from './blueprintTerraplenagemService';
import { blueprintTopografiaService } from './blueprintTopografiaService';
import { blueprintSnapshotTopografiaService } from './blueprintSnapshotTopografiaService';
import { anelDaColuna, inclinacaoDaLinha, parametrosDaLinha } from '../hooks/useBlueprintTerraplenagem';
import { cotaDeEquilibrio, terraplenagemComTalude } from '../utils/blueprintTopografiaAnalises';
import { medirTerreno } from '../utils/blueprintTerreno';
import type { BlueprintModel } from '../utils/blueprintKernel';
import type { TerraplenagemDoOrcamento } from '../utils/blueprintBudget';
import { espelharNaVersaoAtiva } from '../utils/orcamentoVersaoAtiva';
import { supabase } from '../lib/supabase';
import { equivalenciaUnidadesService } from './equivalenciaUnidadesService';
import type { EquivalenciasPorItem } from '../utils/equivalenciaUnidades';
import { sinapiService, resolveReferenceDate } from './sinapiService';
import { getSnapshot, getStudy, recordAudit } from './blueprintService';
import { blueprintArmaduraService } from './blueprintArmaduraService';
import { HIPOTESES_ARMADURA_PADRAO, armaduraDoModelo, hipotesesDeArmaduraDaColuna } from '../utils/blueprintArmadura';
import {
  gerarLancamentos,
  gerarLancamentosDeCamadas,
  gerarLancamentosDeAcabamentos,
  gerarLancamentosDeGuardaCorpos,
  gerarLancamentosDeEstruturas,
  gerarLancamentosDeInstalacoes,
  gerarLancamentosDeEsquadrias,
  gerarLancamentosDasPartesDeEsquadria,
  gerarLancamentosDasPartesDaEscada,
  codigosDasPartesDaEscada,
  gerarLancamentosDasPecasDeGuardaCorpo,
  codigosDasPecasDeGuardaCorpo,
  gerarLancamentosDeComponentes,
  codigosDosComponentes,
  prefixoDoEstudo,
  aplicarNoOrcamento,
  linhasQueSaem,
  type EscopoDaPlanta,
  codigosDoQuantitativo,
  type ComposicaoDePeca,
  type ContextoGeracao,
  type MapeamentoOrcamento,
  type MapeamentoResolvido,
  type ResultadoGeracao,
  type ExtrasDaGeracao,
  resumoDasMedidas,
  medir,
  MEDIDA_POR_ID,
  procedenciaDaGeracao,
  resolverUnidadeDaMedida,
} from '../utils/blueprintBudget';
import type { MapeamentoDoEnvio } from '../utils/blueprintEnvioPorNivel';
import { MEDIDAS_COBERTAS_PELAS_CAMADAS, camadasCobertas, camadasNoEnvio } from '../utils/blueprintCamadasNoEnvio';
import { composicoesDoModelo, camadasDoModelo, ladoExterno } from '../utils/blueprintModelosDeComposicao';
import { listElementTypes } from './blueprintElementTypeService';
import type { TipoDoCatalogo } from '../utils/blueprintCatalogoDeTipos';
import {
  POLITICA_PADRAO,
  computeQuantities,
  modelFromCanonicalPayload,
  parseCanonicalPayload,
  type QuantityPolicy,
  type Quantitativos,
} from '../utils/blueprintKernel';
import { garantirCaminhosNaWbs } from '../utils/wbsFromBudget';
import { SinapiType, type BudgetEntry, type SinapiItem } from '../types/budget';
import { blueprintMaterialService } from './blueprintMaterialService';
import { itemDoMaterial } from '../utils/blueprintMateriais';
import type { ProjectSchedule, ProjectSettings, WBSGroup } from '../types';
import { medidasCobertasPorCodigo, sugerirItensDasMedidas, type CandidatoDoCatalogo, type ResultadoDaSugestao } from '../utils/blueprintSugestaoDeItem';
import { termoDeBuscaDaMedida } from '../utils/blueprintCoberturaOrcamento';
import { dimensaoDaUnidade } from '../utils/blueprintBudget';
import { outlineBudgetItemIds } from '../utils/scheduleOutline';
import { isPlanejamento } from '../utils/projectClassification';
import { SYSTEM_PROJECT_NAMES_SQL } from '../utils/systemProjects';

const MAP_COLS =
  'id, organization_id, medida, item_code, phase, budget_group, agrupamento, filtro_ambiente, active, created_at, updated_at';

function fail(context: string, error: { message: string } | null): never {
  throw new Error(`blueprintBudget/${context}: ${error?.message ?? 'erro desconhecido'}`);
}

// ─────────────────────────────────────────────────────────────────────────────
// De-para (configuração da organização)
// ─────────────────────────────────────────────────────────────────────────────

export async function listMappings(organizationId: string): Promise<MapeamentoOrcamento[]> {
  const { data, error } = await supabase
    .from('blueprint_budget_mappings')
    .select(MAP_COLS)
    .eq('organization_id', organizationId)
    .order('medida', { ascending: true });

  if (error) fail('listMappings', error);
  return (data ?? []) as MapeamentoOrcamento[];
}

export async function saveMapping(
  m: Omit<MapeamentoOrcamento, 'id'> & { id?: string },
): Promise<MapeamentoOrcamento> {
  const linha = {
    organization_id: m.organization_id,
    medida: m.medida,
    item_code: m.item_code.trim(),
    phase: m.phase ?? '',
    budget_group: m.budget_group ?? '',
    agrupamento: m.agrupamento,
    filtro_ambiente: m.filtro_ambiente ?? [],
    active: m.active,
    updated_at: new Date().toISOString(),
  };

  const query = m.id
    ? supabase.from('blueprint_budget_mappings').update(linha).eq('id', m.id)
    : supabase.from('blueprint_budget_mappings').insert(linha);

  const { data, error } = await query.select(MAP_COLS).single();
  if (error) fail('saveMapping', error);
  return data as MapeamentoOrcamento;
}

export async function deleteMapping(id: string): Promise<void> {
  const { error } = await supabase.from('blueprint_budget_mappings').delete().eq('id', id);
  if (error) fail('deleteMapping', error);
}

// ─────────────────────────────────────────────────────────────────────────────
// Resolução dos itens no catálogo
// ─────────────────────────────────────────────────────────────────────────────

/**
 * De onde sai o preço oficial: UF, encargos (desonerado ou não) e competência.
 *
 * Vazio = o padrão do `sinapiService` (competência mais recente, preço padrão).
 * Quando há orçamento de destino, use `referenciaDoOrcamento`: até 13/12/2026 a
 * Planta orçava sempre com o padrão, e a linha chegava ao orçamento com um preço
 * diferente do que o BudgetEditor mostra para a UF e a competência dele.
 */
export interface ReferenciaDePreco {
  state?: string;
  chargeType?: string;
  referenceDate?: string;
}

/** A referência de preço que o orçamento usa — a mesma que o BudgetEditor passa ao catálogo. */
export async function referenciaDoOrcamento(projectId: string): Promise<ReferenciaDePreco> {
  const { data, error } = await supabase
    .from('projects')
    .select('settings')
    .eq('id', projectId)
    .single();
  if (error) fail('referenciaDoOrcamento', error);
  const settings = (data?.settings ?? {}) as Partial<ProjectSettings>;
  // `referenceMonth` guarda o reference_date ou o rótulo legado 'MM/AAAA'; o
  // catálogo filtra pelo reference_date canônico (mesma conversão do editor).
  const referencias = await sinapiService.getReferences();
  return {
    state: settings.location || undefined,
    chargeType: settings.socialChargesMode || undefined,
    referenceDate: resolveReferenceDate(settings.referenceMonth, referencias),
  };
}

/**
 * Resolve os códigos no catálogo — SINAPI e base própria, nessa ordem de busca
 * mas com a base própria VENCENDO.
 *
 * Não há decisão de "qual catálogo usar": é um espaço de códigos só, e
 * `custom_items` sobrepõe `sinapi_items` pelo mesmo código. É a mesma precedência
 * que a busca do orçamento já aplica; divergir dela faria o de-para orçar com um
 * preço que a tela do orçamento não mostra.
 *
 * Código que não existe em lugar nenhum volta ausente do mapa — e vira
 * divergência explícita na geração, nunca linha silenciosa.
 */
export async function resolverItens(
  codes: string[],
  organizationId: string | null = null,
  ref: ReferenciaDePreco = {},
): Promise<Map<string, SinapiItem>> {
  const unicos = [...new Set(codes.map((c) => c.trim()).filter(Boolean))];
  if (unicos.length === 0) return new Map();

  const mapa = new Map<string, SinapiItem>();

  const oficiais = await sinapiService.getItemsByCodes(unicos, ref.state, ref.chargeType, ref.referenceDate);
  for (const it of oficiais) mapa.set(it.code, it);

  // Base própria por último: sobrepõe o oficial, e cobre o código que só existe
  // nela (composição da casa, que o SINAPI não tem).
  const { data: proprios, error } = await supabase
    .from('custom_items')
    .select('code, description, unit, price, type, category, composition, database_id')
    .in('code', unicos);

  if (error) {
    // Falhar aqui não pode derrubar a geração: o resultado fica com o item
    // oficial, que é pior mas não é errado. Silêncio é que não serve.
    console.error('blueprintBudget/resolverItens: base própria indisponível', error.message);
  }

  for (const it of proprios ?? []) {
    mapa.set(it.code, {
      ...(it as unknown as SinapiItem),
      composition:
        typeof it.composition === 'string' ? JSON.parse(it.composition) : it.composition,
      source: 'Própria',
      isOverride: true,
    });
  }

  // BIBLIOTECA DE MATERIAIS (E7.4): o código interno ("INT-PORC-60") só existe
  // nela, e o SINAPI importado com custo preenchido é o preço que a ORGANIZAÇÃO
  // paga. Regra: material com custo > 0 SOBREPÕE o oficial/próprio; com custo
  // zero só preenche o que ninguém resolveu (importado sem preço não pode zerar
  // um item que o SINAPI cota). Indisponível (migration ausente) = segue sem.
  try {
    const materiais = await blueprintMaterialService.byCodigos(organizationId, unicos);
    for (const m of materiais) {
      if (m.custo > 0 || !mapa.has(m.codigo)) mapa.set(m.codigo, itemDoMaterial(m, SinapiType.INPUT));
    }
  } catch (e) {
    console.warn('blueprintBudget/resolverItens: biblioteca de materiais indisponível', e);
  }

  return mapa;
}

// ─────────────────────────────────────────────────────────────────────────────
// Geração
// ─────────────────────────────────────────────────────────────────────────────

export interface PreviaOrcamento extends ResultadoGeracao {
  contexto: ContextoGeracao;
  /** Quanto o conjunto gerado soma, com o preço vigente do catálogo. */
  totalEstimado: number;
  /**
   * O que a planta MEDE e não vira linha (P2.55).
   *
   * ⚠️ Sai daqui, e não de uma segunda chamada, porque aqui já estão o
   * quantitativo, o de-para e o catálogo resolvidos — calcular fora seria pagar
   * duas idas ao banco e arriscar que a cobertura e o orçamento discordem sobre
   * a mesma quantidade, um ao lado do outro na tela.
   */
  cobertura: Cobertura;
  /** Os mapeamentos do de-para que a prévia usou — a tela do levantamento casa por eles as linhas `bp:` com a medida. */
  mapeamentos: MapeamentoOrcamento[];
  /**
   * F3 dos 5 níveis: os mapeamentos ATIVOS que geram linha nesta versão (item achado, unidade conferida pela MESMA trava
   * de `gerarLancamentos`, e os elementos que o filtro de ambientes deixa entrar). É com eles que a tela do levantamento
   * monta as linhas por nível — sem refazer a trava nem o filtro numa segunda regra.
   */
  envio: MapeamentoDoEnvio[];
  /**
   * C4 (materiais-em-composicoes): os mapeamentos das camadas com composição dos modelos de parede (`cmp~…`), com item
   * achado ou não — a tela casa por eles as linhas do orçamento com a medida do modelo. Os que geram linha estão em `envio`.
   */
  mapeamentosDasCamadas: { id: string; medida: string }[];
  /** O texto de procedência das linhas desta versão. */
  procedencia: string;
}

/**
 * Calcula a prévia SEM gravar nada.
 *
 * Existe separada de propósito: mandar linha para o orçamento de uma obra é o
 * tipo de ação que não se desfaz com um clique, e ninguém deveria descobrir uma
 * divergência de unidade depois que ela já entrou.
 */
/**
 * F25: os volumes da terraplenagem do estudo para o orçamento — a premissa do estudo (base, cota, taludes, muros, o
 * anel gravado) contra a topografia publicada junto do snapshot. Sem anel gravado, a base LOTE usa o lote do modelo; a
 * ENVELOPE sem anel gravado (premissa de antes da F25) fica de fora até a próxima mudança da premissa.
 */
async function terraplenagemDoSnapshot(snapshotId: string, studyId: string, model: BlueprintModel): Promise<TerraplenagemDoOrcamento | null> {
  try {
    const row = await blueprintTerraplenagemService.get(studyId);
    if (!row) return null;
    const vinculo = (await blueprintSnapshotTopografiaService.porEstudo(studyId))[snapshotId];
    if (!vinculo) return null;
    const topografia = (await blueprintTopografiaService.listar(studyId)).find((t) => t.id === vinculo.topografia_id);
    if (!topografia) return null;
    const anel = anelDaColuna(row.anel_plato) ?? (row.base === 'LOTE' ? medirTerreno(model.boundaries)?.anel ?? null : null);
    if (!anel || anel.length < 3) {
      console.warn('[terraplenagem] orçamento sem terraplenagem: a premissa não tem o anel do platô gravado (mude a premissa na aba para gravá-lo).');
      return null;
    }
    const cota = row.cota_plato_m ?? cotaDeEquilibrio(topografia.grade, anel);
    if (cota == null) return null;
    const t = terraplenagemComTalude(topografia.grade, anel, cota, parametrosDaLinha(row), inclinacaoDaLinha(row));
    return {
      base: row.base,
      cotaPlatoM: Math.round(cota * 1000) / 1000,
      versaoDaTopografia: topografia.versao,
      corteM3: Math.round(t.corteTotalM3 * 100) / 100,
      aterroM3: Math.round(t.aterroTotalM3 * 100) / 100,
      muros: t.muros.map((m) => ({ aresta: m.aresta, comprimentoM: Math.round(m.comprimentoM * 100) / 100, alturaMaxM: Math.round(Math.max(m.alturaMaxCorteM, m.alturaMaxAterroM) * 100) / 100, areaDeFaceM2: Math.round(m.areaDeFaceM2 * 100) / 100 })),
    };
  } catch (e) {
    console.warn('[terraplenagem] orçamento sem terraplenagem (persistência indisponível):', e);
    return null;
  }
}

/**
 * O que acompanha o quantitativo da versão sem estar nele — a armadura (hipóteses do estudo), as sub-regiões do
 * terreno, a terraplenagem e as lajes descobertas. Um lugar só: o envio ao orçamento e o levantamento por nível
 * (`blueprintSnapshotLevantamentoService`) medem com os mesmos extras.
 */
export async function extrasDaVersao(snapshotId: string, studyId: string, model: BlueprintModel, quant: Quantitativos): Promise<ExtrasDaGeracao> {
  // A ARMADURA vem das hipóteses do ESTUDO (fck, bitolas, taxas): não está no
  // snapshot nem no cache do quantitativo. Sem a tabela (migration ausente)
  // vale o padrão — dito no console, e o kg continua saindo.
  let hipotesesDeArmadura = HIPOTESES_ARMADURA_PADRAO;
  try {
    const row = await blueprintArmaduraService.get(studyId);
    if (row) hipotesesDeArmadura = hipotesesDeArmaduraDaColuna(row.hipoteses);
  } catch (e) {
    console.warn('[armadura] orçamento com as hipóteses padrão (persistência indisponível):', e);
  }
  const armadura = armaduraDoModelo(model, quant, hipotesesDeArmadura);
  // F25: a terraplenagem do estudo contra a topografia PUBLICADA no snapshot (o vínculo do snapshot); sem a premissa,
  // a topografia ou o anel, o orçamento segue sem ela — dito no console.
  const terraplenagem = await terraplenagemDoSnapshot(snapshotId, studyId, model);
  return { armadura, subRegioes: medirSubRegioes(model), terraplenagem, lajesDescobertas: lajesDescobertas(model) };
}

export async function preverLancamentos(
  snapshotId: string,
  policy: QuantityPolicy = POLITICA_PADRAO,
  /** A do orçamento de destino (`referenciaDoOrcamento`); sem destino, o padrão do catálogo. */
  ref: ReferenciaDePreco = {},
): Promise<PreviaOrcamento> {
  const snapshot = await getSnapshot(snapshotId);
  if (!snapshot) throw new Error(`blueprintBudget: snapshot ${snapshotId} não encontrado`);

  const study = await getStudy(snapshot.study_id);
  if (!study) throw new Error(`blueprintBudget: estudo ${snapshot.study_id} não encontrado`);

  // Mesmo caminho de `computeAndStoreQuantities`: o número vem do payload
  // publicado, não do que está na tela. Se viesse da tela, a linha de orçamento
  // não seria conferível contra a versão que ela cita.
  const model = modelFromCanonicalPayload(parseCanonicalPayload(JSON.stringify(snapshot.payload)));
  const quant = computeQuantities(model, policy, snapshot.kernel_version);

  const mapeamentos = await listMappings(snapshot.organization_id);
  // C4 (materiais-em-composicoes): os modelos de parede da organização, com a composição de cada camada. Sem eles o
  // orçamento segue sem as camadas por composição — dito no console.
  let tiposDeParede: TipoDoCatalogo[] = [];
  try {
    tiposDeParede = await listElementTypes(snapshot.organization_id, 'PAREDE');
  } catch (e) {
    console.warn('[camadas do modelo] orçamento sem as composições das camadas (modelos indisponíveis):', e);
  }
  const codigosDasCamadas = tiposDeParede.flatMap((t) => composicoesDoModelo(t.propriedades, camadasDoModelo(t.propriedades).length).flatMap((c) => (c ? [c.codigo] : [])));
  // E9.2: as composições por peça da organização do estudo. Sem a tabela (migration
  // ausente) o orçamento segue sem elas — dito no console, nunca em silêncio.
  let composicoes: ComposicaoDePeca[] = [];
  try {
    composicoes = await listarComposicoes(snapshot.organization_id);
  } catch (e) {
    console.warn('[composição por peça] orçamento sem composições (persistência indisponível):', e);
  }

  // Todos os códigos do quantitativo (camadas, acabamentos, guarda-corpos, esquadrias, peças e
  // tubos) e das composições entram na mesma resolução dos do de-para: é o mesmo espaço de
  // códigos (SINAPI + base própria). ⚠️ E9.2: peça, tubo e esquadria ficavam de fora e caíam
  // todos em "não encontrado no catálogo".
  const itens = await resolverItens([
    ...mapeamentos.map((m) => m.item_code),
    ...codigosDasCamadas,
    ...codigosDoQuantitativo(quant, composicoes),
    // Guarda-corpo por peças (10/12/2026): o código do material de cada peça.
    ...codigosDasPecasDeGuardaCorpo(model),
    // Frente 3c: o item de cada móvel, louça e equipamento.
    ...codigosDosComponentes(model),
    // Frente 3c, entrega 2: o material do degrau e do espelho de cada escada.
    ...codigosDasPartesDaEscada(model),
  ], snapshot.organization_id, ref);

  // Equivalência de unidades (21/11/2026): medida numa grandeza, item cotado noutra, converte pelo
  // cadastro global. Falha de leitura = sem conversão (a trava recusa como sempre).
  let equivalencias: EquivalenciasPorItem = new Map();
  try {
    equivalencias = await equivalenciaUnidadesService.listarPorCodigos([...itens.keys()]);
  } catch (e) {
    console.warn('[blueprintBudget] equivalências de unidade indisponíveis — sem conversão', e);
  }

  const resolvidos: MapeamentoResolvido[] = mapeamentos.map((m) => ({
    mapeamento: m,
    item: itens.get(m.item_code.trim()) ?? null,
  }));

  const contexto: ContextoGeracao = {
    studyId: study.id,
    studyName: study.name,
    snapshotId: snapshot.id,
    snapshotHash: snapshot.hash,
    revision: snapshot.revision,
  };

  const extras = await extrasDaVersao(snapshotId, study.id, model, quant);

  const doDePara = gerarLancamentos(quant, resolvidos, contexto, { ...extras, equivalencias });
  // C4: a camada que vai pela composição do modelo sai das linhas de insumo por camada (o bloco dentro da composição).
  const paredePorUid = new Map(model.walls.map((w) => [w.uid, w]));
  const externaADireita = (uid: string) => {
    const w = paredePorUid.get(uid);
    return !!w && ladoExterno(model, w) === 'DIREITA';
  };
  const dasCamadas = gerarLancamentosDeCamadas(quant, itens, contexto, equivalencias, camadasCobertas(quant.paredes, tiposDeParede, externaADireita));
  const camadasDosModelos = camadasNoEnvio(tiposDeParede, itens, equivalencias);
  const dosAcabamentos = gerarLancamentosDeAcabamentos(quant, itens, contexto, equivalencias);
  const dosGuardaCorpos = gerarLancamentosDeGuardaCorpos(quant, itens, contexto, equivalencias);
  // Modelos de parede (13/12/2026): a peça estrutural com material vira linha pelo código (m³); o de-para a deixa de fora.
  const dasEstruturas = gerarLancamentosDeEstruturas(quant, itens, contexto, equivalencias);
  const dasEsquadrias = gerarLancamentosDeEsquadrias(quant, itens, contexto, equivalencias);
  // Frente 3a: cada parte do modelo com código (marco, folha, vidro, travessa) SOMA uma linha à do modelo.
  const dasPartesDasEsquadrias = gerarLancamentosDasPartesDeEsquadria(model, itens, contexto, equivalencias);
  // Guarda-corpo por peças: cada peça com material SOMA uma linha à do item do guarda-corpo.
  const dasPecasDosGuardaCorpos = gerarLancamentosDasPecasDeGuardaCorpo(model, itens, contexto, equivalencias);
  // Frente 3c: os móveis, louças e equipamentos com item — uma linha por código, em UN.
  const dosComponentes = gerarLancamentosDeComponentes(model, itens, contexto, equivalencias);
  // Frente 3c, entrega 2: o degrau e o espelho com material SOMAM uma linha às medidas genéricas da escada.
  const dasPartesDasEscadas = gerarLancamentosDasPartesDaEscada(model, quant, itens, contexto, equivalencias);
  // E8.2: as peças hidrossanitárias com código viram linha direto (sem de-para).
  const dasInstalacoes = gerarLancamentosDeInstalacoes(quant, itens, contexto, composicoes, equivalencias);

  // Os dois conjuntos são somados, e não escolhidos: eles medem coisas
  // diferentes. O de-para cobre o que a composição não descreve (área de piso,
  // rodapé, esquadrias); as camadas cobrem o material da parede.
  //
  // ⚠️ Cabe ao usuário não mapear `VOLUME_ALVENARIA` no de-para em uma planta
  // cujas paredes já têm camadas — seria o mesmo volume duas vezes, uma como
  // alvenaria genérica e outra por material. A prévia mostra os dois blocos
  // separados justamente para que isso fique visível ANTES de aplicar.
  const resultado: ResultadoGeracao = {
    entries: [...doDePara.entries, ...dasCamadas.entries, ...dosAcabamentos.entries, ...dosGuardaCorpos.entries, ...dasEstruturas.entries, ...dasEsquadrias.entries, ...dasPartesDasEsquadrias.entries, ...dasPecasDosGuardaCorpos.entries, ...dosComponentes.entries, ...dasPartesDasEscadas.entries, ...dasInstalacoes.entries],
    divergencias: [
      ...doDePara.divergencias,
      ...dasCamadas.divergencias,
      ...dosAcabamentos.divergencias,
      ...dosGuardaCorpos.divergencias,
      ...dasEstruturas.divergencias,
      ...dasEsquadrias.divergencias,
      ...dasPartesDasEsquadrias.divergencias,
      ...dasPecasDosGuardaCorpos.divergencias,
      ...dosComponentes.divergencias,
      ...dasPartesDasEscadas.divergencias,
      ...dasInstalacoes.divergencias,
      ...camadasDosModelos.divergencias,
    ],
  };

  const totalEstimado = resultado.entries.reduce(
    (s, e) => s + e.quantity * (e.sinapiItem?.price ?? 0),
    0,
  );

  // COBERTURA (P2.55): o que a planta mede, cruzado com o de-para e o catálogo.
  const cobertura = coberturaDoOrcamento(
    resumoDasMedidas(quant, extras),
    mapeamentos,
    itens,
    equivalencias,
  );

  // C4: a parede de um modelo com composição nas camadas sai do de-para de área e volume de parede — a composição da
  // camada já a orça, e somar os dois contaria a mesma parede duas vezes. O de-para segue para as paredes sem modelo.
  const paredesPelaComposicao = new Set(quant.paredes.filter((p) => p.modelo && camadasDosModelos.modelosComComposicao.has(p.modelo)).map((p) => p.uid));

  const envio: MapeamentoDoEnvio[] = [];
  for (const { mapeamento: m, item } of resolvidos) {
    const def = MEDIDA_POR_ID.get(m.medida);
    if (!m.active || !def || !item) continue;
    const conversao = resolverUnidadeDaMedida(item, [def.dimensao], equivalencias);
    if (!conversao) continue;
    const filtro = m.filtro_ambiente ?? [];
    let refs = filtro.length > 0 ? medir(quant, m.medida, filtro, { ...extras, equivalencias }).map((v) => v.ref) : null;
    if (paredesPelaComposicao.size > 0 && MEDIDAS_COBERTAS_PELAS_CAMADAS.has(m.medida)) {
      refs = (refs ?? medir(quant, m.medida, [], { ...extras, equivalencias }).map((v) => v.ref)).filter((r) => !paredesPelaComposicao.has(r));
    }
    envio.push({ mapeamento: m, item, conversao, refs });
  }
  envio.push(...camadasDosModelos.envio);

  return {
    ...resultado,
    contexto,
    totalEstimado,
    cobertura,
    mapeamentos,
    envio,
    mapeamentosDasCamadas: camadasDosModelos.mapeamentos,
    procedencia: procedenciaDaGeracao(quant, contexto),
  };
}

/**
 * Aplica as linhas no orçamento da obra.
 *
 * SUBSTITUI o que a mesma planta já tinha gerado, em vez de empilhar. Regerar
 * depois de publicar uma versão nova é a operação normal — se duplicasse, o
 * orçamento dobraria em silêncio a cada revisão.
 *
 * Lê e regrava `projects.budget` inteiro, que é como o resto do sistema trata
 * esse campo (ele é JSONB, não tabela). O risco de sobrescrever edição
 * concorrente existe e é o mesmo de qualquer tela de orçamento aberta em duas
 * abas; por isso a leitura acontece aqui dentro, o mais perto possível da
 * escrita, e não na montagem da prévia.
 */
/**
 * O orçamento da obra está FECHADO?
 *
 * `settings.budgetStatus` assume `'Em Andamento'` ou `'Fechado'`. Quem escreveu
 * a trava foi a tela do orçamento (`BudgetEditor`, `isLocked`); esta função
 * existe para que a Planta enxergue a mesma coisa ANTES de oferecer o botão.
 *
 * Ausente = em andamento. É como o resto do sistema já trata o campo, e uma
 * obra antiga sem o campo preenchido não pode ficar bloqueada por omissão.
 */
export async function orcamentoFechado(projectId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('projects')
    .select('settings')
    .eq('id', projectId)
    .single();
  if (error) fail('orcamentoFechado/leitura', error);
  return ((data?.settings ?? {}) as ProjectSettings).budgetStatus === 'Fechado';
}

/** Lançada quando o destino está fechado. Tipada para a tela distinguir. */
export class OrcamentoFechadoError extends Error {
  readonly projectId: string;
  constructor(projectId: string) {
    super(
      'O orçamento desta obra está FECHADO. Reabra-o na tela de Orçamento ' +
        '("Em Andamento") antes de aplicar as linhas da planta.',
    );
    this.name = 'OrcamentoFechadoError';
    this.projectId = projectId;
  }
}

export async function aplicarNoProjeto(
  projectId: string,
  novas: BudgetEntry[],
  ctx: ContextoGeracao,
  escopo: EscopoDaPlanta,
): Promise<{ removidas: number; adicionadas: number; total: number }> {
  const { data, error } = await supabase
    .from('projects')
    .select('id, organization_id, budget, settings')
    .eq('id', projectId)
    .single();

  if (error) fail('aplicarNoProjeto/leitura', error);

  // ⚠️ A TRAVA VIVE AQUI, e não só na tela.
  //
  // Até 06/09/2026 esta função lia o orçamento, substituía as linhas do prefixo
  // `bp:` e gravava — sem olhar para `budgetStatus`. A tela de Orçamento trava a
  // edição quando o status é 'Fechado' (`BudgetEditor`, `isLocked`), então a
  // pessoa fechava o orçamento, o editor travava, e republicar a planta
  // reescrevia por baixo. Dinheiro mudando sem ninguém ser avisado.
  //
  // No serviço, e não no painel, porque quem chama pode ser outra tela amanhã —
  // e porque a leitura acontece aqui dentro, o mais perto possível da escrita.
  //
  // NÃO existe "aplicar mesmo assim". A saída é reabrir o orçamento na tela
  // dele: explícito, auditável, e sem recriar o silêncio com um clique a mais.
  const settingsDoDestino = (data?.settings ?? {}) as ProjectSettings;
  if (settingsDoDestino.budgetStatus === 'Fechado') throw new OrcamentoFechadoError(projectId);

  const atual = (data?.budget ?? []) as BudgetEntry[];
  const { budget: aplicado, removidas, adicionadas } = aplicarNoOrcamento(atual, novas, ctx.studyId, escopo);

  // As linhas geradas aqui trazem `group`/`phase` do mapeamento e nenhuma subetapa —
  // caminhos que não existem na EAP do projeto. Sem registrá-los, o Orçamento Analítico
  // (que só renderiza o que está em `settings.wbs`) não mostra nenhuma delas e ainda as
  // denuncia como "itens fantasmas". Ver utils/wbsFromBudget.ts.
  const { wbs, budget } = garantirCaminhosNaWbs(settingsDoDestino.wbs, aplicado);

  const { error: erroGravar } = await supabase
    .from('projects')
    // A versão ativa acompanha o orçamento vivo, como no salvamento do editor —
    // senão "Carregar versão" desfaria estas linhas em silêncio.
    .update({ budget, settings: espelharNaVersaoAtiva({ ...settingsDoDestino, wbs }, budget) })
    .eq('id', projectId);

  if (erroGravar) fail('aplicarNoProjeto/gravacao', erroGravar);

  await recordAudit({
    organizationId: data!.organization_id,
    studyId: ctx.studyId,
    action: 'ORCAMENTO_ATUALIZADO',
    targetType: 'PROJECT',
    targetId: projectId,
    metadata: {
      snapshot_id: ctx.snapshotId,
      revision: ctx.revision,
      removidas,
      adicionadas,
      escopo,
    },
  });

  return { removidas, adicionadas, total: budget.length };
}

// ─────────────────────────────────────────────────────────────────────────────
// O que o envio tira do orçamento e já tinha coisa pendurada (F2, 13/12/2026)
// ─────────────────────────────────────────────────────────────────────────────

export type VinculoDaLinha = 'contrato' | 'compras' | 'cronograma';

export interface LinhaQueSaiComVinculo {
  id: string;
  descricao: string;
  vinculos: VinculoDaLinha[];
}

/** `.in()` vai na URL: lote pequeno, para os ids longos (`bp:<uuid>:…`) não estourarem o limite. */
const LOTE_DE_IDS = 100;

async function idsCitadosEm(
  tabela: 'contract_items' | 'procurement_plan_items',
  coluna: 'budget_item_id' | 'source_budget_item_id',
  ids: string[],
): Promise<Set<string>> {
  const citados = new Set<string>();
  for (let i = 0; i < ids.length; i += LOTE_DE_IDS) {
    const { data, error } = await supabase.from(tabela).select(coluna).in(coluna, ids.slice(i, i + LOTE_DE_IDS));
    if (error) fail(`vinculos/${tabela}`, error);
    for (const r of (data ?? []) as unknown as Record<string, string | null>[]) {
      const id = r[coluna];
      if (id) citados.add(id);
    }
  }
  return citados;
}

/**
 * Os ids de linha do orçamento que o cronograma TRABALHOU: estão na estrutura (outline), têm data ou
 * têm distribuição com percentual. A lista de `itemSchedules` sozinha não conta — o editor a completa
 * com uma entrada por linha, e aí toda linha "teria cronograma".
 */
export function idsTrabalhadosNoCronograma(schedule: ProjectSchedule | null | undefined): Set<string> {
  const ids = new Set<string>();
  if (!schedule) return ids;
  for (const id of outlineBudgetItemIds(schedule.outline ?? [])) ids.add(id);
  for (const s of schedule.itemSchedules ?? []) if (s.startDate || s.endDate) ids.add(s.id);
  for (const d of schedule.distributions ?? []) if (d.percentage > 0) ids.add(d.itemId);
  return ids;
}

/**
 * As linhas que este envio tira do orçamento e que já têm algo pendurado: item de contrato
 * (`contract_items.budget_item_id`), plano de compras (`procurement_plan_items.source_budget_item_id`)
 * ou o cronograma (do próprio orçamento e dos planejamentos pendurados nele).
 *
 * Só leitura. Serve para a tela mostrar ANTES de aplicar — a linha sai do orçamento e o vínculo fica
 * apontando para nada. Falhar a consulta é erro (não lista vazia): "nada pendurado" dito por uma
 * leitura que caiu seria justamente o silêncio que isto existe para quebrar.
 */
export async function linhasQueSaemComVinculo(
  projectId: string,
  novas: BudgetEntry[],
  studyId: string,
  escopo: EscopoDaPlanta,
): Promise<LinhaQueSaiComVinculo[]> {
  const { data, error } = await supabase
    .from('projects')
    .select('budget, s_schedule:settings->schedule')
    .eq('id', projectId)
    .single();
  if (error) fail('vinculos/orcamento', error);

  const saem = linhasQueSaem((data?.budget ?? []) as BudgetEntry[], novas, studyId, escopo);
  return vinculosDe(projectId, saem, (data as { s_schedule?: ProjectSchedule | null } | null)?.s_schedule);
}

/**
 * Das linhas dadas, as que já têm algo pendurado: item de contrato, plano de compras ou o cronograma (do orçamento e
 * dos planejamentos pendurados nele). Só leitura; falhar é erro, nunca "nada pendurado" (ver `linhasQueSaemComVinculo`).
 * A tela do levantamento (F3 dos 5 níveis) chama com as linhas exatas que a ação vai tirar.
 */
export async function vinculosDasLinhas(
  projectId: string,
  saem: readonly Pick<BudgetEntry, 'id' | 'sinapiItem'>[],
): Promise<LinhaQueSaiComVinculo[]> {
  if (saem.length === 0) return [];
  const { data, error } = await supabase.from('projects').select('s_schedule:settings->schedule').eq('id', projectId).single();
  if (error) fail('vinculos/cronograma', error);
  return vinculosDe(projectId, saem, (data as { s_schedule?: ProjectSchedule | null } | null)?.s_schedule);
}

async function vinculosDe(
  projectId: string,
  saem: readonly Pick<BudgetEntry, 'id' | 'sinapiItem'>[],
  cronograma: ProjectSchedule | null | undefined,
): Promise<LinhaQueSaiComVinculo[]> {
  if (saem.length === 0) return [];
  const ids = saem.map((e) => String(e.id));

  const { data: filhos, error: erroFilhos } = await supabase
    .from('projects')
    .select('id, s_classification:settings->>classification, s_schedule:settings->schedule')
    .eq('settings->>linkedProjectId', projectId)
    .not('name', 'in', SYSTEM_PROJECT_NAMES_SQL);
  if (erroFilhos) fail('vinculos/planejamentos', erroFilhos);

  const noCronograma = idsTrabalhadosNoCronograma(cronograma);
  for (const f of (filhos ?? []) as { s_classification: string | null; s_schedule: ProjectSchedule | null }[]) {
    if (!isPlanejamento({ settings: { classification: f.s_classification } })) continue;
    for (const id of idsTrabalhadosNoCronograma(f.s_schedule)) noCronograma.add(id);
  }

  const [noContrato, nasCompras] = await Promise.all([
    idsCitadosEm('contract_items', 'budget_item_id', ids),
    idsCitadosEm('procurement_plan_items', 'source_budget_item_id', ids),
  ]);

  return saem
    .map((e) => {
      const id = String(e.id);
      const vinculos: VinculoDaLinha[] = [];
      if (noContrato.has(id)) vinculos.push('contrato');
      if (nasCompras.has(id)) vinculos.push('compras');
      if (noCronograma.has(id)) vinculos.push('cronograma');
      return { id, descricao: e.sinapiItem?.description || e.sinapiItem?.code || id, vinculos };
    })
    .filter((l) => l.vinculos.length > 0);
}

/** Quantas linhas do orçamento vieram desta planta. Para a UI avisar antes. */
export async function contarLinhasDaPlanta(
  projectId: string,
  studyId: string,
): Promise<number> {
  const { data, error } = await supabase
    .from('projects')
    .select('budget')
    .eq('id', projectId)
    .single();

  if (error) fail('contarLinhasDaPlanta', error);

  const prefixo = prefixoDoEstudo(studyId);
  return ((data?.budget ?? []) as BudgetEntry[]).filter((e) =>
    String(e.id).startsWith(prefixo),
  ).length;
}

// ─── F3 (13/12/2026): SUGERIR O DE-PARA ─────────────────────────────────────

/** A EAP do orçamento de destino (`settings.wbs`) — onde a sugestão procura a etapa de cada medida. */
export async function eapDoOrcamento(projectId: string): Promise<WBSGroup[]> {
  const { data, error } = await supabase.from('projects').select('s_wbs:settings->wbs').eq('id', projectId).single();
  if (error) fail('eapDoOrcamento', error);
  const wbs = (data as { s_wbs?: unknown } | null)?.s_wbs;
  return Array.isArray(wbs) ? (wbs as WBSGroup[]) : [];
}

/** Quantos candidatos da busca a sugestão olha por medida. */
const CANDIDATOS_POR_MEDIDA = 20;
/** Buscas simultâneas no catálogo: uma rajada de 40 derrubava o login (ver a memória das RPCs do login). */
const BUSCAS_SIMULTANEAS = 3;

/**
 * Sugere item e etapa para cada medida que a prévia apontou SEM de-para (F3). Só PROPÕE: gravar é
 * `confirmarSugestoes`, depois da conferência do engenheiro.
 *
 * O catálogo é buscado com a UF, os encargos e a competência do orçamento de destino — o mesmo preço que a prévia e
 * o BudgetEditor mostram —, e o termo é o mesmo do "Vincular item" (`termoDeBuscaDaMedida`).
 */
export async function sugerirDePara(
  previa: PreviaOrcamento,
  orcamentoId: string,
): Promise<ResultadoDaSugestao & { wbs: WBSGroup[] }> {
  const semMapeamento = previa.cobertura.faltando
    .filter((l) => l.estado === 'SEM_MAPEAMENTO')
    .map((l) => ({ medidaId: l.medidaId, rotulo: l.rotulo, dimensao: l.dimensao, quantidade: l.quantidade }));
  const cobertas = medidasCobertasPorCodigo(previa.entries.map((e) => ({ id: String(e.id) })), previa.contexto.studyId);
  const [ref, wbs] = await Promise.all([referenciaDoOrcamento(orcamentoId), eapDoOrcamento(orcamentoId)]);

  const aBuscar = semMapeamento.filter((m) => !cobertas.has(m.medidaId));
  const candidatos = new Map<string, CandidatoDoCatalogo[]>();
  for (let i = 0; i < aBuscar.length; i += BUSCAS_SIMULTANEAS) {
    const lote = aBuscar.slice(i, i + BUSCAS_SIMULTANEAS);
    const achados = await Promise.all(
      lote.map((m) =>
        sinapiService.search(termoDeBuscaDaMedida(m.medidaId, m.rotulo), {
          state: ref.state,
          chargeType: ref.chargeType,
          referenceDate: ref.referenceDate,
          searchMode: 'all-words',
        }),
      ),
    );
    lote.forEach((m, k) => {
      // Os que já estão na unidade da medida, de TODO o resultado (a busca ordena por código, e o serviço certo pode
      // estar depois do 20º); e os 20 primeiros, para a equivalência de unidade ter onde agir.
      const naUnidade = achados[k].filter((it) => dimensaoDaUnidade(it.unit) === m.dimensao).slice(0, CANDIDATOS_POR_MEDIDA);
      const vistos = new Set<string>();
      candidatos.set(
        m.medidaId,
        [...naUnidade, ...achados[k].slice(0, CANDIDATOS_POR_MEDIDA)]
          .filter((it) => !vistos.has(it.code) && vistos.add(it.code))
          .map((it) => ({ code: it.code, description: it.description, unit: it.unit, price: it.price, type: it.type })),
      );
    });
  }

  let equivalencias: EquivalenciasPorItem = new Map();
  const codigos = [...new Set([...candidatos.values()].flat().map((c) => c.code))];
  if (codigos.length > 0) {
    try {
      equivalencias = await equivalenciaUnidadesService.listarPorCodigos(codigos);
    } catch (e) {
      console.warn('[blueprintBudget] equivalências indisponíveis na sugestão — sem conversão', e);
    }
  }
  return { ...sugerirItensDasMedidas(semMapeamento, candidatos, wbs, cobertas, equivalencias), wbs };
}

/** Uma sugestão conferida pelo engenheiro: o item e a etapa que ele deixou. */
export interface SugestaoConfirmada {
  medidaId: string;
  itemCode: string;
  budget_group: string;
  phase: string;
}

/**
 * Grava as sugestões confirmadas como de-para da organização (`blueprint_budget_mappings`), com a etapa. Uma linha
 * por medida, TOTAL, ativa. Para no primeiro erro e diz quantas já gravou — as anteriores ficam (cada uma vale sozinha).
 */
export async function confirmarSugestoes(organizationId: string, confirmadas: readonly SugestaoConfirmada[]): Promise<number> {
  let gravadas = 0;
  for (const c of confirmadas) {
    try {
      await saveMapping({
        organization_id: organizationId,
        medida: c.medidaId,
        item_code: c.itemCode,
        phase: c.phase,
        budget_group: c.budget_group,
        agrupamento: 'TOTAL',
        filtro_ambiente: [],
        active: true,
      });
      gravadas++;
    } catch (e) {
      const motivo = e instanceof Error ? e.message : String(e);
      throw new Error(`${gravadas} de ${confirmadas.length} gravada(s); parou em ${c.medidaId}: ${motivo}`);
    }
  }
  return gravadas;
}
