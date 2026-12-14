import { supabase } from '../lib/supabase';
import {
    ImovibStudy, ImovibStudyInsert, ImovibStudyUpdate,
    ImovibBlock, ImovibBlockInsert, ImovibBlockUpdate,
    ImovibUnit, ImovibUnitInsert, ImovibUnitUpdate,
    ImovibCapexItem, ImovibCapexItemInsert, ImovibUnitInstance, ImovibScenario, ImovibRisk, ImovibFundingSource,
    ImovibLandChecklistItem, ImovibLeituraDoMercado,
} from '../types';
import { fetchAllPages } from '../lib/supabasePaginate';
import {
    derivarEstruturaDoEmpreendimento, blocoSemLinha, TorreDaEstrutura, UnidadeDaEstrutura, type AreaComumDaEstrutura,
    marcarEspelhoDoEmpreendimento,
} from '../utils/imovibEstrutura';
import { CAMPOS_DO_MOTOR } from '../utils/imovibMotor';
import type { ImovibComparable } from '../utils/imovibMercado';
import { areaEquivalenteDaVersao, type AreaEquivalenteDaPlanta, type LinhaDoQuadroI, type VersaoDoQuadro } from '../utils/imovibAreaEquivalente';
import { versaoDoMemorial } from '../utils/nbr12721/documento';
import { planoDeImportacao, type ImovibPartner, type SocioDaEmpresa } from '../utils/imovibSocios';
import { diaDeBrasilia } from '../utils/dataDeBrasilia';
import { atualizacoesDaMatricula, type AchadoDaMatricula } from '../utils/imovibDueDiligenceMatricula';
import type { ModeloDeAquisicao } from '../utils/imovibModelosDeAquisicao';
import type { DecisaoDoGate } from '../utils/imovibComite';
import type { EntradaDoParecer, ParecerDaIa } from '../utils/imovibParecerIa';
import { motivoParaNaoLevar, riscoParaOModulo } from '../utils/imovibRiscoParaModuloRiscos';
import { riskService } from './riskService';
import { resultadosDoEstudo, versaoPublicadaDoSnapshot, type ImovibStudyVersion, type ResultadosDaVersao, type SnapshotDaVersao, type VersaoPublicada } from '../utils/imovibVersoes';

// `base` existe desde aplicar_20271012100000_imovib_capex_base.sql — a migration
// tem de estar no banco ANTES de publicar código que lê esta lista (42703).
// timing e timing_months: aplicar_20271112110000 (item 5.5).
const CAPEX_COLS = 'id, study_id, category, subcategory, name, value_type, value, base, timing, timing_months, created_at, updated_at';

// Listagem com métricas: metadados da tabela + tudo o que o motor lê
// (CAMPOS_DO_MOTOR). Campo novo do motor entra lá, não aqui.
const METADADOS_DA_LISTAGEM = 'id, organization_id, name, cnpj, developer, developer_name, manager, version, segment, sub_classification, phase, development_modality, zoning, created_at, updated_at';
export const COLUNAS_DA_LISTAGEM = [METADADOS_DA_LISTAGEM, ...CAMPOS_DO_MOTOR].join(', ');

// Só o que o motor lê do espelho para o VGV (computeImovibMath).
const INSTANCIA_VGV_COLS = 'id, study_id, block_id, unit_id, name, floor, private_area, position_type, sun_orientation, price, status, created_at, updated_at';

// Outras fontes de capital (aplicar_20271111980000) — o motor lê todas as colunas.
/** Erro de permissão do banco (RLS/privilégio): a tela diz em português, não o texto do Postgres. */
const semPermissao = (e: { code?: string; message?: string }) => e.code === '42501' || /row-level security|permission denied/i.test(e.message ?? '');

const VERSAO_COLS = 'id, study_id, label, notes, results, created_at, created_by, updated_at, updated_by';
const SOCIO_COLS = 'id, study_id, name, share_percent, capital_percent, notes, company_partner_id, sort_order, created_at';
const FONTE_COLS = 'id, study_id, name, kind, amount, entry_month, remuneration, rate_annual, profit_share_percent, amortization, term_months, grace_months, sort_order, created_at';

// Comparáveis de mercado (aplicar_20271112300000).
const LEITURA_COLS = 'id, study_id, leitura, titulo, recorte, tabela, nota, n_anuncios, lida_em, criado_por, ordem, created_at, no_portal_investidor';
const COMPARAVEL_COLS = 'id, study_id, name, developer, address, distance_km, launch_date, total_units, sold_units, typical_area, price_sqm, ticket, appreciation_pct, source, collected_at, notes, sort_order, created_at, market_listing_id';

// Riscos do estudo (aplicar_20271111910000 + aplicar_20271121950000: causa, consequência, tendência, contingência, prazo).
const COLUNAS_DO_RISCO = 'id, study_id, category, description, causa, consequencia, probability, impact, tendencia, mitigation, contingencia, owner, prazo, status, so_interno, sort_order, created_at, project_risk_id';

// Comitê & Gates (aplicar_20271121954000).
const COLUNAS_DO_COMITE = 'id, study_id, version_id, gate, decision, condicionantes, parecer, decided_by, decided_by_nome, decided_at, created_at, updated_at';

// Modelos de aquisição do terreno (aplicar_20271121953000).
const COLUNAS_DO_MODELO = 'id, study_id, name, deal_type, premises_json, notes, sort_order, created_at';
export type ModeloDeAquisicaoGravado = ModeloDeAquisicao & { study_id: string; notes?: string | null; sort_order: number; created_at?: string };

// Due diligence do terreno (aplicar_20271112120000).
// + aplicar_20271121951000: criticidade, responsável, prazo e a origem da leitura por IA.
const CHECKLIST_COLS = 'id, study_id, item_key, label, status, notes, sort_order, checked_at, checked_by, criticidade, responsavel, prazo, ai_extracted, ai_confidence, ai_source_excerpt, ai_extracted_at';

type CamposDoItemDaDueDiligence = Partial<Pick<ImovibLandChecklistItem, 'status' | 'notes' | 'criticidade' | 'responsavel' | 'prazo' | 'ai_extracted' | 'ai_confidence' | 'ai_source_excerpt' | 'ai_extracted_at'>>;

// ── Estrutura lida do Empreendimento (plano 2026-10-19-imovib-premissas-planta-inteligente.md)

interface EmpreendimentoDaEstrutura {
    id: string;
    name: string;
    organization_id: string;
    imovib_study_id: string;
    blueprint_study_id: string | null;
    terreno_area: number | null;
}

export interface VinculoDaEstrutura {
    empreendimento: EmpreendimentoDaEstrutura;
    torres: TorreDaEstrutura[];
    unidades: UnidadeDaEstrutura[];
    /** Aba Áreas comuns do Empreendimento (plano 2026-11-29-imovib-areas-comuns-do-empreendimento). */
    areasComuns?: AreaComumDaEstrutura[];
}

/**
 * Empreendimento vinculado de cada estudo (`empreendimentos.imovib_study_id`), com
 * as torres e unidades — o que a Planta Inteligente envia ao empreendimento.
 * Custo fixo de 4 consultas, qualquer que seja o número de estudos. Falha PROPAGA:
 * cair para a estrutura antiga em silêncio mostraria outro VGV sem aviso.
 *
 * Empreendimento de OUTRA organização não vale como vínculo — a mesma blindagem do
 * imovibAdapter e do writeBackImovib.
 */
async function carregarVinculos(studies: { id: string; organization_id?: string | null }[]): Promise<Map<string, VinculoDaEstrutura>> {
    const out = new Map<string, VinculoDaEstrutura>();
    if (studies.length === 0) return out;
    const orgDoEstudo = new Map(studies.map(s => [s.id, s.organization_id ?? null]));

    const { data: emps, error: empError } = await supabase
        .from('empreendimentos')
        .select('id, name, organization_id, imovib_study_id, blueprint_study_id, terreno_area')
        .in('imovib_study_id', studies.map(s => s.id))
        .order('created_at', { ascending: true });
    if (empError) throw new Error(`Failed to fetch linked empreendimentos: ${empError.message}`);

    // Sem UNIQUE na coluna: com dois apontando para o mesmo estudo, vale o mais antigo.
    const empPorEstudo = new Map<string, EmpreendimentoDaEstrutura>();
    for (const e of (emps || []) as EmpreendimentoDaEstrutura[]) {
        if (empPorEstudo.has(e.imovib_study_id)) continue;
        if (e.organization_id !== orgDoEstudo.get(e.imovib_study_id)) continue;
        empPorEstudo.set(e.imovib_study_id, e);
    }
    if (empPorEstudo.size === 0) return out;

    const empIds = [...empPorEstudo.values()].map(e => e.id);
    const { data: torres, error: torreError } = await fetchAllPages<TorreDaEstrutura & { empreendimento_id: string }>(() =>
        supabase
            .from('empreendimento_towers')
            .select('id, empreendimento_id, name, imovib_block_id, construction_cost_sqm, sales_price_sqm, sort_order')
            .in('empreendimento_id', empIds)
            .order('id', { ascending: true }) as any);
    if (torreError) throw new Error(`Failed to fetch empreendimento towers: ${(torreError as Error).message}`);

    const torreIds = torres.map(t => t.id);
    let unidades: UnidadeDaEstrutura[] = [];
    if (torreIds.length > 0) {
        const r = await fetchAllPages<UnidadeDaEstrutura>(() =>
            supabase
                .from('empreendimento_units')
                .select('id, tower_id, typology, private_area, common_area, price, is_vendavel, imovib_instance_id')
                .in('tower_id', torreIds)
                .order('id', { ascending: true }) as any);
        if (r.error) throw new Error(`Failed to fetch empreendimento units: ${(r.error as Error).message}`);
        unidades = r.data;
    }

    // Aba Áreas comuns (plano 2026-11-29-imovib-areas-comuns-do-empreendimento): a 4ª consulta.
    const { data: comuns, error: comunsError } = await supabase
        .from('empreendimento_common_areas')
        .select('empreendimento_id, area, is_vendavel')
        .in('empreendimento_id', empIds);
    if (comunsError) throw new Error(`Failed to fetch empreendimento common areas: ${comunsError.message}`);
    const comunsDe = (empId: string) => ((comuns ?? []) as (AreaComumDaEstrutura & { empreendimento_id: string })[])
        .filter(c => c.empreendimento_id === empId);

    for (const [studyId, empreendimento] of empPorEstudo) {
        const daObra = torres.filter(t => t.empreendimento_id === empreendimento.id);
        const ids = new Set(daObra.map(t => t.id));
        out.set(studyId, { empreendimento, torres: daObra, unidades: unidades.filter(u => ids.has(u.tower_id)), areasComuns: comunsDe(empreendimento.id) });
    }
    return out;
}

/** Põe no estudo a estrutura que o motor lê: a do empreendimento vinculado, ou a antiga do estudo. */
export function aplicarEstrutura(study: ImovibStudy, blocosDoEstudo: ImovibBlock[], vinculo: VinculoDaEstrutura | undefined): void {
    if (!vinculo) {
        study.blocks = blocosDoEstudo;
        study.estrutura = { origem: 'estudo', torres: 0, unidades: 0, blocos_fora_do_calculo: [] };
        return;
    }
    const d = derivarEstruturaDoEmpreendimento(study.id, vinculo.torres, vinculo.unidades, blocosDoEstudo, vinculo.areasComuns ?? []);
    study.blocks = d.blocos;
    study.estrutura = {
        origem: 'empreendimento',
        empreendimento_id: vinculo.empreendimento.id,
        empreendimento_nome: vinculo.empreendimento.name,
        blueprint_study_id: vinculo.empreendimento.blueprint_study_id,
        terreno_area: vinculo.empreendimento.terreno_area,
        torres: vinculo.torres.length,
        unidades: d.unidades,
        blocos_fora_do_calculo: d.blocosForaDoCalculo.map(b => b.name),
        area_comum: d.areaComum,
    };
}

export const imovibService = {
    async getStudies(organizationId?: string): Promise<ImovibStudy[]> {
        // Campos numéricos de cenário omitidos na lista (carregados em getStudyById)
        let query = supabase
            .from('imovib_studies')
            .select('id, organization_id, name, cnpj, developer, developer_name, manager, version, segment, sub_classification, phase, development_modality, zoning, created_at, updated_at')
            .order('created_at', { ascending: false });

        if (organizationId) {
            query = query.eq('organization_id', organizationId);
        }

        const { data, error } = await query;

        if (error) {
            console.error('Error fetching IMOVIB studies:', error);
            throw new Error(`Failed to fetch IMOVIB studies: ${error.message}`);
        }

        return data || [];
    },

    /**
     * Lista os estudos JÁ com blocos+unidades e todos os campos escalares que o
     * motor financeiro (computeImovibMath) consome — para a listagem calcular
     * VGV/VPL/TIR/margem por linha sem abrir estudo por estudo.
     *
     * Custo fixo de 5 consultas (3 níveis) independentemente do número de
     * estudos: estudos → [blocos, rubricas do CAPEX, espelho de vendas] em
     * paralelo (in study_id) → unidades (in block_id). O nesting é remontado em
     * memória, mesmo padrão de getStudyById. As rubricas entram no cálculo desde
     * 2026-10-12 (modo Completo) — sem elas a listagem mostraria VPL/TIR
     * diferentes do Resumo do mesmo estudo.
     */
    async getStudiesWithMetrics(organizationId?: string | null): Promise<ImovibStudy[]> {
        let query = supabase
            .from('imovib_studies')
            .select<string, ImovibStudy>(COLUNAS_DA_LISTAGEM)
            .order('created_at', { ascending: false });

        if (organizationId) {
            query = query.eq('organization_id', organizationId);
        }

        const { data: studies, error } = await query;

        if (error) {
            console.error('Error fetching IMOVIB studies with metrics:', error);
            throw new Error(`Failed to fetch IMOVIB studies: ${error.message}`);
        }

        if (!studies || studies.length === 0) return [];

        const studyIds = studies.map(s => s.id);

        const [{ data: blocks, error: blocksError }, { data: capex, error: capexError }, { data: instancias, error: instError }, { data: fontes, error: fontesError }] = await Promise.all([
            supabase
                .from('imovib_blocks')
                .select('id, study_id, name, construction_cost_sqm, sales_price_sqm, created_at, updated_at')
                .in('study_id', studyIds)
                .order('created_at', { ascending: true }),
            supabase
                .from('imovib_capex_items')
                .select(CAPEX_COLS)
                .in('study_id', studyIds)
                .order('created_at', { ascending: true }),
            // Espelho de vendas: o VGV do bloco sai dele quando existe.
            supabase
                .from('imovib_unit_instances')
                .select(INSTANCIA_VGV_COLS)
                .in('study_id', studyIds),
            // Outras fontes de capital: sem elas a listagem mostraria outro VPL.
            supabase
                .from('imovib_funding_sources')
                .select(FONTE_COLS)
                .in('study_id', studyIds)
                .order('sort_order', { ascending: true })
                .order('created_at', { ascending: true }),
        ]);

        if (fontesError) throw new Error(`Falha ao ler as outras fontes de capital: ${fontesError.message}`);

        if (instError) {
            console.error('Error fetching IMOVIB unit instances in batch:', instError);
            throw new Error(`Failed to fetch IMOVIB unit instances: ${instError.message}`);
        }

        if (capexError) {
            console.error('Error fetching IMOVIB CAPEX items in batch:', capexError);
            throw new Error(`Failed to fetch IMOVIB CAPEX items: ${capexError.message}`);
        }

        if (blocksError) {
            console.error('Error fetching IMOVIB blocks in batch:', blocksError);
            throw new Error(`Failed to fetch IMOVIB blocks: ${blocksError.message}`);
        }

        let units: ImovibUnit[] = [];
        const blockIds = (blocks || []).map(b => b.id);
        if (blockIds.length > 0) {
            const { data: unitsData, error: unitsError } = await supabase
                .from('imovib_units')
                .select('id, block_id, name, quantity, private_area, common_area, pavimentos, is_vendavel, created_at, updated_at')
                .in('block_id', blockIds)
                .order('created_at', { ascending: true });

            if (unitsError) {
                console.error('Error fetching IMOVIB units in batch:', unitsError);
                throw new Error(`Failed to fetch IMOVIB units: ${unitsError.message}`);
            }
            units = unitsData || [];
        }

        const blocksByStudy = new Map<string, ImovibBlock[]>();
        (blocks || []).forEach(b => {
            const withUnits = { ...b, units: units.filter(u => u.block_id === b.id) };
            const arr = blocksByStudy.get(b.study_id) || [];
            arr.push(withUnits);
            blocksByStudy.set(b.study_id, arr);
        });

        const capexByStudy = new Map<string, ImovibCapexItem[]>();
        ((capex || []) as ImovibCapexItem[]).forEach(c => {
            const arr = capexByStudy.get(c.study_id) || [];
            arr.push(c);
            capexByStudy.set(c.study_id, arr);
        });

        const instByStudy = new Map<string, ImovibUnitInstance[]>();
        ((instancias || []) as ImovibUnitInstance[]).forEach(i => {
            const arr = instByStudy.get(i.study_id) || [];
            arr.push(i);
            instByStudy.set(i.study_id, arr);
        });

        const fontesByStudy = new Map<string, ImovibFundingSource[]>();
        ((fontes || []) as ImovibFundingSource[]).forEach(f => {
            const arr = fontesByStudy.get(f.study_id) || [];
            arr.push(f);
            fontesByStudy.set(f.study_id, arr);
        });

        const vinculos = await carregarVinculos(studies);

        return studies.map(s => {
            const study = {
                ...s,
                capex_items: capexByStudy.get(s.id) || [],
                unit_instances: instByStudy.get(s.id) || [],
                funding_sources: fontesByStudy.get(s.id) || [],
            } as ImovibStudy;
            aplicarEstrutura(study, blocksByStudy.get(s.id) || [], vinculos.get(s.id));
            // Plano 2026-11-19-espelho-vendavel-vgv: mesma marca da tela do estudo (senão a lista mostra outro VGV).
            const v = vinculos.get(s.id);
            if (v) study.unit_instances = marcarEspelhoDoEmpreendimento(study.unit_instances || [], v.unidades);
            return study;
        });
    },

    async getStudyById(id: string, includeDetails: boolean = false): Promise<ImovibStudy | null> {
        const { data: study, error } = await supabase
            .from('imovib_studies')
            .select('*')
            .eq('id', id)
            .single();

        if (error) {
            console.error(`Error fetching IMOVIB study ${id}:`, error);
            throw new Error(`Failed to fetch IMOVIB study: ${error.message}`);
        }

        if (study && includeDetails) {
            // Blocos/tipologias e CAPEX: falha aqui PROPAGA, como no espelho logo
            // abaixo. Antes cada leitura tinha um try/catch que devolvia [] — sem
            // blocos o VGV e o custo de obra caíam a zero, sem rubricas o CAPEX
            // sumia do cálculo, e a tela mostrava esses números como se fossem
            // reais, sem nenhum aviso. Quem chama (ImovibDetailView) mostra o erro.
            const { data: blocks, error: blocksError } = await supabase
                .from('imovib_blocks')
                .select('id, study_id, name, construction_cost_sqm, sales_price_sqm, created_at, updated_at')
                .eq('study_id', id)
                .order('created_at', { ascending: true });

            if (blocksError) {
                console.error('Error loading study blocks:', blocksError);
                throw new Error(`Failed to fetch study blocks: ${blocksError.message}`);
            }

            if (blocks && blocks.length > 0) {
                const blockIds = blocks.map(b => b.id);
                const { data: units, error: unitsError } = await supabase
                    .from('imovib_units')
                    .select('id, block_id, name, quantity, private_area, common_area, pavimentos, is_vendavel, created_at, updated_at')
                    .in('block_id', blockIds)
                    .order('created_at', { ascending: true });

                if (unitsError) {
                    console.error('Error loading study units:', unitsError);
                    throw new Error(`Failed to fetch study units: ${unitsError.message}`);
                }

                study.blocks = blocks.map(b => ({
                    ...b,
                    units: units ? units.filter(u => u.block_id === b.id) : []
                }));
            } else {
                study.blocks = [];
            }

            // A estrutura do empreendimento vinculado substitui a do estudo (Planta Inteligente).
            const vinculos = await carregarVinculos([study]);
            aplicarEstrutura(study, study.blocks || [], vinculos.get(study.id));

            // Fetch CAPEX Items
            const { data: capex, error: capexError } = await supabase
                .from('imovib_capex_items')
                .select(CAPEX_COLS)
                .eq('study_id', id)
                .order('category', { ascending: true })
                .order('created_at', { ascending: true });

            if (capexError) {
                console.error('Error loading study CAPEX items:', capexError);
                throw new Error(`Failed to fetch CAPEX items: ${capexError.message}`);
            }
            study.capex_items = capex || [];

            // Espelho de vendas: o VGV do bloco sai dele quando existe. Falha aqui
            // PROPAGA — engolir faria o VGV cair em silêncio para preço/m².
            const { data: instancias, error: instError } = await supabase
                .from('imovib_unit_instances')
                .select(INSTANCIA_VGV_COLS)
                .eq('study_id', id);
            if (instError) throw new Error(`Failed to fetch unit instances: ${instError.message}`);
            study.unit_instances = (instancias || []) as ImovibUnitInstance[];
            // Vinculado: só conta no VGV o que é vendável no empreendimento (plano 2026-11-19-espelho-vendavel-vgv).
            const vinculoDoEstudo = vinculos.get(study.id);
            if (vinculoDoEstudo) study.unit_instances = marcarEspelhoDoEmpreendimento(study.unit_instances, vinculoDoEstudo.unidades);

            study.funding_sources = await this.listarFontes(id);
        }

        return study;
    },

    async createStudy(study: ImovibStudyInsert): Promise<ImovibStudy> {
        const { data, error } = await supabase
            .from('imovib_studies')
            .insert(study)
            .select()
            .single();

        if (error) {
            console.error('Error creating IMOVIB study:', error);
            throw new Error(`Failed to create IMOVIB study: ${error.message}`);
        }

        return data;
    },

    async updateStudy(id: string, updates: ImovibStudyUpdate): Promise<ImovibStudy> {
        // Montados em memória pelo getStudyById, não são colunas: quem grava o
        // estudo inteiro (Premissas) não pode levá-los ao banco (PGRST204).
        // `edicao_versao` também: só as RPCs imovib_versao_* gravam (plano 2026-11-19) — uma aba antiga
        // salvando Premissas apagaria a cópia de segurança da edição.
        const { blocks, capex_items, unit_instances, estrutura, funding_sources, edicao_versao: _edicao, ...colunas } =
            updates as ImovibStudyUpdate & Pick<ImovibStudy, 'blocks' | 'estrutura' | 'funding_sources' | 'edicao_versao'>;
        const { data, error } = await supabase
            .from('imovib_studies')
            .update(colunas)
            .eq('id', id)
            .select()
            .single();

        if (error) {
            console.error(`Error updating IMOVIB study ${id}:`, error);
            throw new Error(`Failed to update IMOVIB study: ${error.message}`);
        }

        return data;
    },

    async deleteStudy(id: string): Promise<void> {
        const { error } = await supabase
            .from('imovib_studies')
            .delete()
            .eq('id', id);

        if (error) {
            // Estudo com versão congelada não se apaga (FK RESTRICT; plano 2026-11-12-imovib-governanca-pendencias, item 3).
            if (error.code === '23503' && /imovib_study_versions/.test(error.message)) {
                throw new Error('Este estudo tem versões congeladas e não pode ser apagado.');
            }
            console.error(`Error deleting IMOVIB study ${id}:`, error);
            throw new Error(`Falha ao excluir o estudo: ${error.message}`);
        }
    },

    // Blocks
    async getBlocksByStudyId(studyId: string): Promise<ImovibBlock[]> {
        const { data, error } = await supabase.from('imovib_blocks').select('id, study_id, name, construction_cost_sqm, sales_price_sqm, created_at, updated_at').eq('study_id', studyId).order('created_at', { ascending: true });
        if (error) throw new Error(`Failed to fetch IMOVIB blocks: ${error.message}`);
        return data || [];
    },

    async createBlock(block: ImovibBlockInsert): Promise<ImovibBlock> {
        const { data, error } = await supabase.from('imovib_blocks').insert(block).select().single();
        if (error) throw new Error(`Failed to create IMOVIB block: ${error.message}`);
        return data;
    },

    async updateBlock(id: string, updates: ImovibBlockUpdate): Promise<ImovibBlock> {
        const { data, error } = await supabase.from('imovib_blocks').update(updates).eq('id', id).select().single();
        if (error) throw new Error(`Failed to update IMOVIB block: ${error.message}`);
        return data;
    },

    /**
     * Custo/m² e preço/m² de um bloco — o que o estudo guarda por torre.
     *
     * Bloco lido de uma torre ainda sem linha em `imovib_blocks` (id `torre:…`): a
     * linha nasce AQUI, no salvar — nunca na leitura —, levando os valores que a tela
     * mostrava, e a torre ganha `imovib_block_id` (a mesma ligação do espelho).
     */
    async salvarEconomiaDoBloco(
        block: ImovibBlock,
        patch: Pick<ImovibBlockUpdate, 'construction_cost_sqm' | 'sales_price_sqm'>,
    ): Promise<ImovibBlock> {
        if (!blocoSemLinha(block)) return this.updateBlock(block.id, patch);
        if (!block.tower_id) throw new Error('Bloco sem torre de origem: recarregue o estudo.');

        // Outro salvar (ou o espelho) pode ter ligado a torre depois da leitura.
        const { data: torre, error: torreError } = await supabase
            .from('empreendimento_towers').select('id, imovib_block_id').eq('id', block.tower_id).single();
        if (torreError) throw new Error(`Failed to read tower: ${torreError.message}`);
        if (torre.imovib_block_id) return this.updateBlock(torre.imovib_block_id, patch);

        const novo = await this.createBlock({
            study_id: block.study_id,
            name: block.name,
            construction_cost_sqm: block.construction_cost_sqm,
            sales_price_sqm: block.sales_price_sqm,
            ...patch,
        });
        // .select() confere que a escrita passou: RLS que recusa UPDATE devolve 0 linhas, sem erro.
        const { data: ligada, error: linkError } = await supabase
            .from('empreendimento_towers').update({ imovib_block_id: novo.id }).eq('id', block.tower_id).select('id');
        if (linkError || !ligada?.length) {
            await this.deleteBlock(novo.id).catch(() => undefined);
            throw new Error(`Não consegui ligar a torre "${block.name}" ao estudo${linkError ? `: ${linkError.message}` : ' (sem permissão para editar o empreendimento)'}.`);
        }
        return novo;
    },

    /** Empreendimentos da organização do estudo, para o campo "Empreendimento vinculado". */
    async listarEmpreendimentosParaVincular(organizationId: string): Promise<{ id: string; name: string; imovib_study_id: string | null }[]> {
        const { data, error } = await supabase
            .from('empreendimentos')
            .select('id, name, imovib_study_id')
            .eq('organization_id', organizationId)
            .order('name', { ascending: true });
        if (error) throw new Error(`Failed to list empreendimentos: ${error.message}`);
        return data || [];
    },

    /**
     * Liga o estudo a um empreendimento (`empreendimentos.imovib_study_id`), ou
     * desliga com `null`. Um estudo, um empreendimento: o vínculo anterior sai na
     * mesma operação (a coluna não tem UNIQUE e todo leitor usa `.maybeSingle()`).
     * Empreendimento já ligado a OUTRO estudo é recusado — tirar o vínculo de lá é
     * decisão de quem cuida daquele estudo.
     */
    async vincularEmpreendimento(studyId: string, empreendimentoId: string | null): Promise<void> {
        if (empreendimentoId) {
            const { data: alvo, error } = await supabase
                .from('empreendimentos').select('id, name, imovib_study_id').eq('id', empreendimentoId).single();
            if (error) throw new Error(`Failed to read empreendimento: ${error.message}`);
            if (alvo.imovib_study_id && alvo.imovib_study_id !== studyId) {
                throw new Error(`"${alvo.name}" já está vinculado a outro estudo de viabilidade.`);
            }
        }
        let desfaz = supabase.from('empreendimentos').update({ imovib_study_id: null }).eq('imovib_study_id', studyId);
        if (empreendimentoId) desfaz = desfaz.neq('id', empreendimentoId);
        const { error: desfazError } = await desfaz;
        if (desfazError) throw new Error(`Failed to unlink empreendimento: ${desfazError.message}`);
        if (!empreendimentoId) return;

        const { data: ligado, error: ligaError } = await supabase
            .from('empreendimentos').update({ imovib_study_id: studyId }).eq('id', empreendimentoId).select('id');
        if (ligaError) throw new Error(`Failed to link empreendimento: ${ligaError.message}`);
        if (!ligado?.length) throw new Error('Sem permissão para editar este empreendimento.');
    },

    async deleteBlock(id: string): Promise<void> {
        const { error } = await supabase.from('imovib_blocks').delete().eq('id', id);
        if (error) throw new Error(`Failed to delete IMOVIB block: ${error.message}`);
    },

    // Units
    async getUnitsByBlockId(blockId: string): Promise<ImovibUnit[]> {
        const { data, error } = await supabase.from('imovib_units').select('id, block_id, name, quantity, private_area, common_area, pavimentos, is_vendavel, created_at, updated_at').eq('block_id', blockId).order('created_at', { ascending: true });
        if (error) throw new Error(`Failed to fetch IMOVIB units: ${error.message}`);
        return data || [];
    },

    async createUnit(unit: ImovibUnitInsert): Promise<ImovibUnit> {
        const { data, error } = await supabase.from('imovib_units').insert(unit).select().single();
        if (error) throw new Error(`Failed to create IMOVIB unit: ${error.message}`);
        return data;
    },

    async updateUnit(id: string, updates: ImovibUnitUpdate): Promise<ImovibUnit> {
        const { data, error } = await supabase.from('imovib_units').update(updates).eq('id', id).select().single();
        if (error) throw new Error(`Failed to update IMOVIB unit: ${error.message}`);
        return data;
    },

    async deleteUnit(id: string): Promise<void> {
        const { error } = await supabase.from('imovib_units').delete().eq('id', id);
        if (error) throw new Error(`Failed to delete IMOVIB unit: ${error.message}`);
    },

    // --- CAPEX Items (Sprint 7) ---

    async upsertCapexItems(items: import('../types').ImovibCapexItemInsert[]): Promise<import('../types').ImovibCapexItem[]> {
        if (!items || items.length === 0) return [];

        const { data, error } = await supabase
            .from('imovib_capex_items')
            .upsert(items, { onConflict: 'id' })
            .select();

        if (error) {
            console.error('Error upserting IMOVIB CAPEX items:', error);
            throw new Error(`Failed to upsert CAPEX items: ${error.message}`);
        }

        return data || [];
    },

    /**
     * Aplica o template de rubricas ao estudo UMA vez. Idempotente: a trava
     * UNIQUE (study_id, category, name) ignora rubrica que já existe (o efeito
     * do ImovibCapexForm rodava 2× no StrictMode e duplicava o template inteiro),
     * e `capex_seeded_at` impede que apagar todas as rubricas faça o template
     * voltar. Devolve as rubricas do estudo depois do seed.
     */
    async seedCapexTemplate(studyId: string, template: ImovibCapexItemInsert[]): Promise<ImovibCapexItem[]> {
        const { data: study, error: studyError } = await supabase
            .from('imovib_studies')
            .select('capex_seeded_at')
            .eq('id', studyId)
            .single();
        if (studyError) throw new Error(`Failed to read CAPEX seed state: ${studyError.message}`);

        if (!study?.capex_seeded_at && template.length > 0) {
            const { error: insertError } = await supabase
                .from('imovib_capex_items')
                .upsert(template, { onConflict: 'study_id,category,name', ignoreDuplicates: true });
            if (insertError) throw new Error(`Failed to seed CAPEX template: ${insertError.message}`);

            const { error: markError } = await supabase
                .from('imovib_studies')
                .update({ capex_seeded_at: new Date().toISOString() })
                .eq('id', studyId)
                .is('capex_seeded_at', null);
            if (markError) throw new Error(`Failed to mark CAPEX seed: ${markError.message}`);
        }

        const { data, error } = await supabase
            .from('imovib_capex_items')
            .select(CAPEX_COLS)
            .eq('study_id', studyId)
            .order('created_at', { ascending: true });
        if (error) throw new Error(`Failed to load CAPEX items: ${error.message}`);
        return (data || []) as ImovibCapexItem[];
    },

    async updateCapexItem(id: string, updates: Partial<import('../types').ImovibCapexItem>): Promise<void> {
        const { error } = await supabase
            .from('imovib_capex_items')
            .update(updates)
            .eq('id', id);

        if (error) {
            console.error(`Error updating CAPEX item ${id}:`, error);
            throw new Error(`Failed to update CAPEX item: ${error.message}`);
        }
    },

    async deleteCapexItem(id: string): Promise<void> {
        const { error } = await supabase
            .from('imovib_capex_items')
            .delete()
            .eq('id', id);

        if (error) {
            console.error(`Error deleting CAPEX item ${id}:`, error);
            throw new Error(`Failed to delete CAPEX item: ${error.message}`);
        }
    },

    // Mapa Regulatório mudou de casa: mora no empreendimento (empreendimento_regulatory_zones,
    // via empreendimentoService), não mais em imovib_regulatory_zones. Os CRUDs regulatórios do
    // Imovib foram removidos (migration 20270218000002). A tabela antiga persiste inerte.

    // ── Unit Instances (Vendas de Ativos da Viabilidade) ─────────────────────

    /**
     * Quais destas instâncias do espelho do estudo estão ligadas, AGORA, a uma unidade de empreendimento
     * (`empreendimento_units.imovib_instance_id`). Antes de remover as "sem unidade" (plano
     * 2026-11-19-espelho-vendavel-vgv, revisão I1): a marca da tela pode estar velha.
     */
    async instanciasLigadasAoEmpreendimento(ids: string[]): Promise<Set<string>> {
        if (ids.length === 0) return new Set();
        const { data, error } = await supabase.from('empreendimento_units').select('imovib_instance_id').in('imovib_instance_id', ids);
        if (error) throw new Error(error.message);
        return new Set(((data || []) as { imovib_instance_id: string | null }[]).map(r => r.imovib_instance_id).filter((x): x is string => !!x));
    },

    async getUnitInstances(studyId: string): Promise<import('../types').ImovibUnitInstance[]> {
        const { data, error } = await supabase
            .from('imovib_unit_instances')
            .select('id, study_id, block_id, unit_id, name, floor, private_area, position_type, sun_orientation, price, status, created_at, updated_at')
            .eq('study_id', studyId)
            .order('floor', { ascending: true })
            .order('name', { ascending: true });
        if (error) throw new Error(`Failed to fetch unit instances: ${error.message}`);
        return data || [];
    },

    async createUnitInstances(instances: import('../types').ImovibUnitInstanceInsert[]): Promise<import('../types').ImovibUnitInstance[]> {
        if (!instances || instances.length === 0) return [];
        const { data, error } = await supabase
            .from('imovib_unit_instances')
            .insert(instances)
            .select();
        if (error) throw new Error(`Failed to create unit instances: ${error.message}`);
        return data || [];
    },

    async updateUnitInstance(id: string, updates: Partial<import('../types').ImovibUnitInstanceInsert>): Promise<void> {
        const { error } = await supabase
            .from('imovib_unit_instances')
            .update(updates)
            .eq('id', id);
        if (error) throw new Error(`Failed to update unit instance: ${error.message}`);
    },

    /**
     * "Atualizar o estudo pelo Comercial" (Acompanhamento, 30/11/2026): grava status e/ou preço nas unidades escolhidas do
     * espelho. Confere as linhas que voltaram — gravação barrada pela RLS não dá erro, só não grava.
     */
    async atualizarEspelhoPeloComercial(atualizacoes: { id: string; status?: string; price?: number }[]): Promise<void> {
        const falhas: string[] = [];
        for (const a of atualizacoes) {
            const { id, ...campos } = a;
            const { data, error } = await supabase.from('imovib_unit_instances').update(campos).eq('id', id).select('id');
            if (error) throw new Error(`Falha ao atualizar o espelho: ${error.message}`);
            if (!data?.length) falhas.push(id);
        }
        if (falhas.length) throw new Error(`${falhas.length} unidade(s) do espelho não foram gravadas (sem permissão neste estudo).`);
    },

    async deleteUnitInstancesByStudy(studyId: string): Promise<void> {
        const { error } = await supabase
            .from('imovib_unit_instances')
            .delete()
            .eq('study_id', studyId);
        if (error) throw new Error(`Failed to delete unit instances: ${error.message}`);
    },

    async deleteUnitInstancesByIds(ids: string[]): Promise<void> {
        if (!ids.length) return;
        const { error } = await supabase
            .from('imovib_unit_instances')
            .delete()
            .in('id', ids);
        if (error) throw new Error(`Failed to delete unit instances: ${error.message}`);
    },

    async deleteUnitInstancesByUnit(unitId: string): Promise<void> {
        const { error } = await supabase
            .from('imovib_unit_instances')
            .delete()
            .eq('unit_id', unitId);
        if (error) throw new Error(`Failed to delete unit instances by unit: ${error.message}`);
    },

    // ── Cenários e riscos (Fase 3 do plano 2026-11-11) ───────────────────────

    async listarCenarios(studyId: string): Promise<ImovibScenario[]> {
        const { data, error } = await supabase
            .from('imovib_scenarios')
            .select('id, study_id, name, kind, choques, sort_order, created_at')
            .eq('study_id', studyId)
            .order('sort_order', { ascending: true })
            .order('created_at', { ascending: true });
        if (error) throw new Error(`Falha ao ler os cenários: ${error.message}`);
        return (data || []) as ImovibScenario[];
    },

    /**
     * Cria os cenários padrão (Pessimista, Otimista) que ainda não existem. A trava
     * UNIQUE (study_id, name) faz o segundo clique não duplicar nada.
     */
    async criarCenariosPadrao(studyId: string, padroes: readonly Pick<ImovibScenario, 'name' | 'kind' | 'choques'>[]): Promise<void> {
        const linhas = padroes.map((p, i) => ({ study_id: studyId, name: p.name, kind: p.kind, choques: p.choques, sort_order: i }));
        const { error } = await supabase
            .from('imovib_scenarios')
            .upsert(linhas, { onConflict: 'study_id,name', ignoreDuplicates: true });
        if (error) throw new Error(semPermissao(error) ? 'Sem permissão para criar cenários deste estudo.' : `Falha ao criar os cenários padrão: ${error.message}`);
    },

    /** Grava o cenário (cria sem `id`, atualiza com). `.select()` confere que a escrita passou na RLS. */
    async salvarCenario(c: Omit<ImovibScenario, 'id' | 'created_at'> & { id?: string }): Promise<ImovibScenario> {
        const { id, ...campos } = c;
        const q = id
            ? supabase.from('imovib_scenarios').update(campos).eq('id', id).select('id, study_id, name, kind, choques, sort_order, created_at')
            : supabase.from('imovib_scenarios').insert(campos).select('id, study_id, name, kind, choques, sort_order, created_at');
        const { data, error } = await q;
        if (error) throw new Error(error.code === '23505' ? `Já existe um cenário com o nome "${c.name}".` : semPermissao(error) ? 'Sem permissão para salvar cenários deste estudo.' : `Falha ao salvar o cenário: ${error.message}`);
        if (!data?.length) throw new Error('Sem permissão para salvar cenários deste estudo.');
        return data[0] as ImovibScenario;
    },

    async excluirCenario(id: string): Promise<void> {
        // `.select()` confere que a RLS deixou apagar (0 linhas = sem permissão).
        const { data, error } = await supabase.from('imovib_scenarios').delete().eq('id', id).select('id');
        if (error) throw new Error(semPermissao(error) ? 'Sem permissão para excluir cenários deste estudo.' : `Falha ao excluir o cenário: ${error.message}`);
        if (!data?.length) throw new Error('O cenário não foi excluído: sem permissão neste estudo, ou ele já tinha sido excluído. Recarregue a aba.');
    },

    async listarRiscos(studyId: string): Promise<ImovibRisk[]> {
        const { data, error } = await supabase
            .from('imovib_risks')
            .select(COLUNAS_DO_RISCO)
            .eq('study_id', studyId)
            .order('sort_order', { ascending: true })
            .order('created_at', { ascending: true });
        if (error) throw new Error(`Falha ao ler os riscos: ${error.message}`);
        return (data || []) as ImovibRisk[];
    },

    async salvarRisco(r: Omit<ImovibRisk, 'id' | 'created_at'> & { id?: string }): Promise<ImovibRisk> {
        const { id, ...campos } = r;
        const cols = COLUNAS_DO_RISCO;
        const q = id
            ? supabase.from('imovib_risks').update(campos).eq('id', id).select(cols)
            : supabase.from('imovib_risks').insert(campos).select(cols);
        const { data, error } = await q;
        if (error) throw new Error(semPermissao(error) ? 'Sem permissão para salvar riscos deste estudo.' : `Falha ao salvar o risco: ${error.message}`);
        if (!data?.length) throw new Error('Sem permissão para salvar riscos deste estudo.');
        return data[0] as ImovibRisk;
    },

    /**
     * "Levar ao Módulo Riscos" (Fase 7.6 do plano 2026-11-21-imovib-oportunidades-consolidacao): cria o risco
     * no módulo (escopo obra se o empreendimento tem obra, senão empreendimento), grava a avaliação inerente
     * com a mesma probabilidade × impacto e liga o risco do estudo a ele (`project_risk_id`: não vai duas vezes).
     */
    async levarRiscoAoModulo(r: ImovibRisk, study: Pick<ImovibStudy, 'organization_id' | 'name'> & { estrutura?: { empreendimento_id?: string } | null }): Promise<{ codigo: string; projectRiskId: string }> {
        const empreendimentoId = study.estrutura?.empreendimento_id ?? null;
        const motivo = motivoParaNaoLevar(r, empreendimentoId);
        if (motivo) throw new Error(motivo);
        const [{ data: emp, error: erroEmp }, { data: auth }, categorias] = await Promise.all([
            supabase.from('empreendimentos').select('project_id').eq('id', empreendimentoId!).maybeSingle(),
            supabase.auth.getUser(),
            riskService.listarCategorias(),
        ]);
        if (erroEmp) throw new Error(`Falha ao ler o empreendimento: ${erroEmp.message}`);
        const user = auth?.user;
        if (!user) throw new Error('Sessão expirada: entre de novo para levar o risco.');
        const meta = (user.user_metadata ?? {}) as { full_name?: string; name?: string };
        const { ficha, avaliacao } = riscoParaOModulo(r, {
            organizationId: study.organization_id,
            empreendimentoId,
            obraId: (emp as { project_id?: string | null } | null)?.project_id ?? null,
            ownerUserId: user.id,
            ownerNome: meta.full_name ?? meta.name ?? user.email ?? null,
            categoriaPorCodigo: Object.fromEntries(categorias.map(c => [c.codigo, c.id])),
            nomeDoEstudo: study.name,
        });
        const criado = await riskService.criarRisco(study.organization_id, ficha);
        await riskService.avaliar(criado, avaliacao);
        const { data, error } = await supabase.from('imovib_risks').update({ project_risk_id: criado.id }).eq('id', r.id).select('id');
        if (error || !data?.length) {
            throw new Error(`O risco ${criado.codigo} foi criado no Módulo Riscos, mas o estudo não guardou o vínculo${error ? `: ${error.message}` : ' (sem permissão)'}.`);
        }
        return { codigo: criado.codigo, projectRiskId: criado.id };
    },

    // ── Comitê & Gates (item 1.5 do plano 2026-11-21-imovib-oportunidades-consolidacao) ──
    // Quem decidiu e quando: o gatilho fn_imovib_comite_preparar grava; a tela não manda.

    async listarDecisoesDoComite(studyId: string): Promise<DecisaoDoGate[]> {
        const { data, error } = await supabase
            .from('imovib_committee_decisions')
            .select(COLUNAS_DO_COMITE)
            .eq('study_id', studyId)
            .order('gate', { ascending: true });
        if (error) throw new Error(`Falha ao ler as decisões do comitê: ${error.message}`);
        return (data || []) as DecisaoDoGate[];
    },

    async salvarDecisaoDoComite(d: Pick<DecisaoDoGate, 'study_id' | 'gate' | 'decision' | 'version_id' | 'condicionantes' | 'parecer'>): Promise<DecisaoDoGate> {
        const { data, error } = await supabase
            .from('imovib_committee_decisions')
            .upsert(d, { onConflict: 'study_id,gate' })
            .select(COLUNAS_DO_COMITE);
        if (error) throw new Error(semPermissao(error) ? 'Só owner ou admin da organização decide gates do comitê.' : `Falha ao registrar a decisão: ${error.message}`);
        if (!data?.length) throw new Error('Só owner ou admin da organização decide gates do comitê.');
        return data[0] as DecisaoDoGate;
    },

    // ── Modelos de aquisição do terreno (item 1.4 do plano 2026-11-21-imovib-oportunidades-consolidacao)
    // Só as premissas ficam no banco; VPL/TIR saem do motor na tela (utils/imovibModelosDeAquisicao.ts).

    async listarModelosDeAquisicao(studyId: string): Promise<ModeloDeAquisicaoGravado[]> {
        const { data, error } = await supabase
            .from('imovib_land_deals')
            .select(COLUNAS_DO_MODELO)
            .eq('study_id', studyId)
            .order('sort_order', { ascending: true })
            .order('created_at', { ascending: true });
        if (error) throw new Error(`Falha ao ler os modelos de aquisição: ${error.message}`);
        return (data || []) as ModeloDeAquisicaoGravado[];
    },

    async salvarModeloDeAquisicao(m: Omit<ModeloDeAquisicaoGravado, 'id' | 'created_at'> & { id?: string }): Promise<ModeloDeAquisicaoGravado> {
        const { id, ...campos } = m;
        const q = id
            ? supabase.from('imovib_land_deals').update(campos).eq('id', id).select(COLUNAS_DO_MODELO)
            : supabase.from('imovib_land_deals').insert(campos).select(COLUNAS_DO_MODELO);
        const { data, error } = await q;
        if (error) throw new Error(semPermissao(error) ? 'Sem permissão para salvar modelos deste estudo.' : `Falha ao salvar o modelo: ${error.message}`);
        if (!data?.length) throw new Error('Sem permissão para salvar modelos deste estudo.');
        return data[0] as ModeloDeAquisicaoGravado;
    },

    async excluirModeloDeAquisicao(id: string): Promise<void> {
        const { data, error } = await supabase.from('imovib_land_deals').delete().eq('id', id).select('id');
        if (error) throw new Error(semPermissao(error) ? 'Sem permissão para excluir modelos deste estudo.' : `Falha ao excluir o modelo: ${error.message}`);
        if (!data?.length) throw new Error('O modelo não foi excluído: sem permissão neste estudo, ou ele já tinha sido excluído. Recarregue a aba.');
    },

    async excluirRisco(id: string): Promise<void> {
        const { data, error } = await supabase.from('imovib_risks').delete().eq('id', id).select('id');
        if (error) throw new Error(semPermissao(error) ? 'Sem permissão para excluir riscos deste estudo.' : `Falha ao excluir o risco: ${error.message}`);
        if (!data?.length) throw new Error('O risco não foi excluído: sem permissão neste estudo, ou ele já tinha sido excluído. Recarregue a aba.');
    },

    // ── Outras fontes de capital (item 4.4 do plano 2026-11-11) ──────────────

    /** Falha PROPAGA: sem as fontes o motor calcularia outro VPL sem aviso. */
    async listarFontes(studyId: string): Promise<ImovibFundingSource[]> {
        const { data, error } = await supabase
            .from('imovib_funding_sources')
            .select(FONTE_COLS)
            .eq('study_id', studyId)
            .order('sort_order', { ascending: true })
            .order('created_at', { ascending: true });
        if (error) throw new Error(`Falha ao ler as outras fontes de capital: ${error.message}`);
        return (data || []) as ImovibFundingSource[];
    },

    /** Grava a fonte (cria sem `id`, atualiza com). `.select()` confere que a escrita passou na RLS. */
    async salvarFonte(f: Omit<ImovibFundingSource, 'id' | 'created_at'> & { id?: string }): Promise<ImovibFundingSource> {
        const { id, ...campos } = f;
        const q = id
            ? supabase.from('imovib_funding_sources').update(campos).eq('id', id).select(FONTE_COLS)
            : supabase.from('imovib_funding_sources').insert(campos).select(FONTE_COLS);
        const { data, error } = await q;
        if (error) throw new Error(`Falha ao salvar a fonte de capital: ${error.message}`);
        if (!data?.length) throw new Error('Sem permissão para salvar fontes de capital deste estudo.');
        return data[0] as ImovibFundingSource;
    },

    async excluirFonte(id: string): Promise<void> {
        const { data, error } = await supabase.from('imovib_funding_sources').delete().eq('id', id).select('id');
        if (error) throw new Error(`Falha ao excluir a fonte de capital: ${error.message}`);
        if (!data?.length) throw new Error('Sem permissão para excluir fontes de capital deste estudo.');
    },

    /**
     * "10. Pós-obra" (item 5.6 do plano 2026-11-11): cria as rubricas que ainda não
     * existem — a UNIQUE (study_id, category, name) faz o segundo clique não
     * duplicar — e devolve todas as rubricas do estudo.
     */
    async adicionarRubricasPosObra(studyId: string): Promise<ImovibCapexItem[]> {
        const linhas: ImovibCapexItemInsert[] = [
            { study_id: studyId, category: '10. Pós-obra', name: 'Assistência técnica', value_type: 'percent', value: 0, base: 'obra', timing: 'pos_obra' },
            { study_id: studyId, category: '10. Pós-obra', name: 'Manutenção e garantia', value_type: 'currency', value: 0, base: 'obra', timing: 'pos_obra' },
        ];
        const { error } = await supabase
            .from('imovib_capex_items')
            .upsert(linhas, { onConflict: 'study_id,category,name', ignoreDuplicates: true });
        if (error) throw new Error(`Falha ao criar as rubricas de pós-obra: ${error.message}`);
        const { data, error: erroLeitura } = await supabase
            .from('imovib_capex_items')
            .select(CAPEX_COLS)
            .eq('study_id', studyId)
            .order('category', { ascending: true })
            .order('created_at', { ascending: true });
        if (erroLeitura) throw new Error(`Falha ao ler as rubricas: ${erroLeitura.message}`);
        return (data || []) as ImovibCapexItem[];
    },

    // ── Comparáveis de mercado (item 7.1 do plano 2026-11-11) ───────────────

    async listarComparaveis(studyId: string): Promise<ImovibComparable[]> {
        const { data, error } = await supabase
            .from('imovib_market_comparables')
            .select(COMPARAVEL_COLS)
            .eq('study_id', studyId)
            .order('sort_order', { ascending: true })
            .order('created_at', { ascending: true });
        if (error) throw new Error(`Falha ao ler os comparáveis: ${error.message}`);
        return (data || []) as ImovibComparable[];
    },

    /** Grava o comparável (cria sem `id`, atualiza com). `.select()` confere que a escrita passou na RLS. */
    async salvarComparavel(c: Omit<ImovibComparable, 'id' | 'created_at'> & { id?: string }): Promise<ImovibComparable> {
        const { id, ...campos } = c;
        const q = id
            ? supabase.from('imovib_market_comparables').update(campos).eq('id', id).select(COMPARAVEL_COLS)
            : supabase.from('imovib_market_comparables').insert(campos).select(COMPARAVEL_COLS);
        const { data, error } = await q;
        if (error) throw new Error(error.message.includes('vendidas_total_check') ? 'Vendidas não pode passar do total.' : `Falha ao salvar o comparável: ${error.message}`);
        if (!data?.length) throw new Error('Sem permissão para salvar comparáveis deste estudo.');
        return data[0] as ImovibComparable;
    },

    /**
     * Grava vários comparáveis de uma vez (anúncios do Market, F3 do plano
     * 2026-12-14-imovib-mercado-do-painel). O índice único (estudo, anúncio)
     * recusa o anúncio que já estava: quem chama filtra antes com `listarComparaveis`.
     */
    async salvarComparaveis(lista: Omit<ImovibComparable, 'id' | 'created_at'>[]): Promise<ImovibComparable[]> {
        if (!lista.length) return [];
        const { data, error } = await supabase.from('imovib_market_comparables').insert(lista).select(COMPARAVEL_COLS);
        if (error) {
            throw new Error(error.code === '23505'
                ? 'Algum destes anúncios já está nos comparáveis do estudo (outra pessoa pode ter enviado agora). Abra de novo e envie os que faltam.'
                : `Falha ao salvar os comparáveis: ${error.message}`);
        }
        if ((data?.length ?? 0) < lista.length) throw new Error('Sem permissão para salvar comparáveis deste estudo.');
        return data as ImovibComparable[];
    },

    async excluirComparavel(id: string): Promise<void> {
        const { data, error } = await supabase.from('imovib_market_comparables').delete().eq('id', id).select('id');
        if (error) throw new Error(`Falha ao excluir o comparável: ${error.message}`);
        if (!data?.length) throw new Error('Sem permissão para excluir comparáveis deste estudo.');
    },

    // ── Leituras do Painel do mercado (plano 2026-12-14-imovib-mercado-do-painel) ──

    async listarLeituras(studyId: string): Promise<ImovibLeituraDoMercado[]> {
        const { data, error } = await supabase
            .from('imovib_market_readings')
            .select(LEITURA_COLS)
            .eq('study_id', studyId)
            .order('ordem', { ascending: true })
            .order('lida_em', { ascending: true });
        if (error) throw new Error(`Falha ao ler as leituras do mercado: ${error.message}`);
        return (data || []) as ImovibLeituraDoMercado[];
    },

    /** Grava leituras novas no fim da lista. `.select()` confere que a escrita passou na RLS. */
    async salvarLeituras(
        studyId: string,
        leituras: readonly Pick<ImovibLeituraDoMercado, 'leitura' | 'titulo' | 'recorte' | 'tabela' | 'nota' | 'n_anuncios'>[],
        criadoPor: string | null,
    ): Promise<ImovibLeituraDoMercado[]> {
        if (leituras.length === 0) return [];
        const { data: ultima } = await supabase
            .from('imovib_market_readings').select('ordem').eq('study_id', studyId)
            .order('ordem', { ascending: false }).limit(1);
        const base = ((ultima?.[0] as { ordem?: number } | undefined)?.ordem ?? -1) + 1;
        const { data, error } = await supabase
            .from('imovib_market_readings')
            .insert(leituras.map((l, i) => ({ ...l, study_id: studyId, criado_por: criadoPor, ordem: base + i })))
            .select(LEITURA_COLS);
        if (error) throw new Error(`Falha ao gravar as leituras do mercado: ${error.message}`);
        if (!data?.length) throw new Error('Sem permissão para gravar leituras neste estudo.');
        return data as ImovibLeituraDoMercado[];
    },

    /**
     * "Atualizar leituras" (F4): substitui a leitura pela refeita hoje, no mesmo lugar da lista
     * (mesmo id e ordem; sem acumular versões). `lida_em` anda; `created_at` guarda quando foi gravada.
     */
    async atualizarLeitura(
        id: string,
        leitura: Pick<ImovibLeituraDoMercado, 'leitura' | 'titulo' | 'recorte' | 'tabela' | 'nota' | 'n_anuncios'>,
    ): Promise<ImovibLeituraDoMercado> {
        const { data, error } = await supabase
            .from('imovib_market_readings')
            .update({ titulo: leitura.titulo, recorte: leitura.recorte, tabela: leitura.tabela, nota: leitura.nota, n_anuncios: leitura.n_anuncios, lida_em: new Date().toISOString() })
            .eq('id', id)
            .select(LEITURA_COLS);
        if (error) throw new Error(`Falha ao atualizar a leitura: ${error.message}`);
        if (!data?.length) throw new Error('Sem permissão para atualizar leituras deste estudo.');
        return data[0] as ImovibLeituraDoMercado;
    },

    /** "Mostrar ao investidor" (F5): a leitura entra na edição do investidor da próxima versão publicada. */
    async marcarLeituraParaInvestidor(id: string, mostrar: boolean): Promise<void> {
        const { data, error } = await supabase.from('imovib_market_readings').update({ no_portal_investidor: mostrar }).eq('id', id).select('id');
        if (error) throw new Error(`Falha ao gravar a escolha do investidor: ${error.message}`);
        if (!data?.length) throw new Error('Sem permissão para alterar leituras deste estudo.');
    },

    async removerLeitura(id: string): Promise<void> {
        const { data, error } = await supabase.from('imovib_market_readings').delete().eq('id', id).select('id');
        if (error) throw new Error(`Falha ao remover a leitura: ${error.message}`);
        if (!data?.length) throw new Error('Sem permissão para remover leituras deste estudo.');
    },

    // ── Sócios do estudo (item 9.2 do plano 2026-11-11) ─────────────────────

    async listarSocios(studyId: string): Promise<ImovibPartner[]> {
        const { data, error } = await supabase
            .from('imovib_partners')
            .select(SOCIO_COLS)
            .eq('study_id', studyId)
            .order('sort_order', { ascending: true })
            .order('created_at', { ascending: true });
        if (error) throw new Error(`Falha ao ler os sócios: ${error.message}`);
        return (data || []) as ImovibPartner[];
    },

    /** Grava o sócio (cria sem `id`, atualiza com). `.select()` confere que a escrita passou na RLS. */
    async salvarSocio(s: Omit<ImovibPartner, 'id' | 'created_at'> & { id?: string }): Promise<ImovibPartner> {
        const { id, ...campos } = s;
        const q = id
            ? supabase.from('imovib_partners').update(campos).eq('id', id).select(SOCIO_COLS)
            : supabase.from('imovib_partners').insert(campos).select(SOCIO_COLS);
        const { data, error } = await q;
        if (error) throw new Error(`Falha ao salvar o sócio: ${error.message}`);
        if (!data?.length) throw new Error('Sem permissão para salvar sócios deste estudo.');
        return data[0] as ImovibPartner;
    },

    async excluirSocio(id: string): Promise<void> {
        const { data, error } = await supabase.from('imovib_partners').delete().eq('id', id).select('id');
        if (error) throw new Error(`Falha ao excluir o sócio: ${error.message}`);
        if (!data?.length) throw new Error('Sem permissão para excluir sócios deste estudo.');
    },

    /**
     * Copia os sócios da empresa (participação no resultado e nos aportes = a do
     * quadro societário). Sócio digitado à mão com o mesmo nome é ligado, não
     * duplicado (`planoDeImportacao`). A trava UNIQUE (study_id, company_partner_id)
     * faz o segundo clique não duplicar; devolve a lista do banco e o que fez.
     */
    async importarSociosDaEmpresa(studyId: string, socios: SocioDaEmpresa[], atuais: ImovibPartner[]): Promise<{ lista: ImovibPartner[]; vinculados: number; criados: number }> {
        const plano = planoDeImportacao(atuais, socios);
        for (const v of plano.vincular) {
            const { data, error } = await supabase.from('imovib_partners').update({ company_partner_id: v.company_partner_id }).eq('id', v.id).select('id');
            if (error) throw new Error(`Falha ao ligar o sócio ao da empresa: ${error.message}`);
            if (!data?.length) throw new Error('Sem permissão para alterar sócios deste estudo.');
        }
        const ordemInicial = atuais.reduce((m, s) => Math.max(m, (s.sort_order ?? 0) + 1), 0);
        const linhas = plano.criar.map((p, i) => ({
            study_id: studyId, name: p.nome, share_percent: Number(p.participacao_pct) || 0, capital_percent: Number(p.participacao_pct) || 0,
            company_partner_id: p.id, sort_order: ordemInicial + i,
        }));
        const { error } = await supabase
            .from('imovib_partners')
            .upsert(linhas, { onConflict: 'study_id,company_partner_id', ignoreDuplicates: true });
        if (error) throw new Error(`Falha ao importar os sócios: ${error.message}`);
        return { lista: await this.listarSocios(studyId), vinculados: plano.vincular.length, criados: linhas.length };
    },

    // ── Versões congeladas (item 10.2 do plano 2026-11-11, D5: imutáveis) ────

    /**
     * Grava o estudo como está carregado (premissas, rubricas, estrutura, espelho,
     * fontes) mais os cenários, e os indicadores do momento. A tabela não tem
     * UPDATE nem DELETE: a versão não muda depois de gravada.
     * Desde 15/11/2026 (plano docs/planos/2026-11-15-imovib-investidor-relatorio-e-dashboard.md,
     * Fase 1) guarda também o que o relatório completo lê — comparáveis, riscos, due
     * diligence e sócios —, para o PDF da versão sair igual no app e no Portal do Investidor.
     */
    async congelarVersao(study: ImovibStudy, label: string, notes: string | null): Promise<ImovibStudyVersion> {
        const { snapshot, results } = await this.montarCopiaDoEstudo(study, label);
        const { data, error } = await supabase
            .from('imovib_study_versions')
            .insert({ study_id: study.id, label, notes, snapshot, results })
            .select(VERSAO_COLS);
        if (error) throw new Error(`Falha ao congelar a versão: ${error.message}`);
        if (!data?.length) throw new Error('Sem permissão para congelar versões deste estudo.');
        return data[0] as unknown as ImovibStudyVersion;
    },

    /**
     * A cópia completa do estudo como está carregado — o que o congelar grava e o que a edição de
     * versão usa (cópia de segurança e regravação). `label` presente = inclui o cálculo congelado
     * (Fase 6 do plano 2026-11-15: os números da versão não mudam com correção futura do motor);
     * ausente = só os dados (a cópia de segurança não precisa do cálculo).
     * A edição em aberto (`edicao_versao`) nunca entra na cópia.
     */
    async montarCopiaDoEstudo(study: ImovibStudy, label?: string): Promise<{ snapshot: Record<string, unknown>; results: ResultadosDaVersao }> {
        const [cenarios, comparaveis, riscos, dueDiligence, socios, leituras] = await Promise.all([
            this.listarCenarios(study.id),
            this.listarComparaveis(study.id),
            this.listarRiscos(study.id),
            this.listarDueDiligence(study.id),
            this.listarSocios(study.id),
            this.listarLeituras(study.id),
        ]);
        let calculo: unknown;
        if (label !== undefined) {
            const agora = new Date().toISOString();
            // import(): o cálculo traz o gerador do relatório, que o resto do app não precisa carregar.
            const { calculoDaVersao } = await import('../utils/imovibCalculoDaVersao');
            calculo = calculoDaVersao(
                { study, comparaveis, riscos, cenarios, dueDiligence, socios, leituras, hoje: diaDeBrasilia(agora) },
                { label, created_at: agora },
            );
        }
        // Comitê ligado/desligado é configuração do estudo, não número: fora da cópia, restaurar uma versão não o muda.
        const { edicao_versao: _semEdicao, comite_ativo: _semComite, ...semEdicao } = study as ImovibStudy & { edicao_versao?: unknown };
        const snapshot = JSON.parse(JSON.stringify({
            ...semEdicao, cenarios, relatorio: { comparaveis, riscos, dueDiligence, socios, leituras }, ...(calculo !== undefined ? { calculo } : {}),
        }));
        return { snapshot, results: resultadosDoEstudo(study) };
    },

    /** Edição de versão pelo estudo (plano 2026-11-19): guarda o estudo e carrega a versão nele. */
    async iniciarEdicaoDaVersao(study: ImovibStudy, versionId: string): Promise<void> {
        const { snapshot: backup } = await this.montarCopiaDoEstudo(study);
        const { error } = await supabase.rpc('imovib_versao_iniciar_edicao', { p_version_id: versionId, p_backup: backup });
        if (error) throw new Error(error.message);
    },

    /** Regrava a versão em edição com o estudo de agora e devolve o estudo ao que era antes. */
    async salvarEdicaoDaVersao(study: ImovibStudy): Promise<void> {
        const label = (study as ImovibStudy & { edicao_versao?: { version_label?: string } | null }).edicao_versao?.version_label ?? '';
        const { snapshot, results } = await this.montarCopiaDoEstudo(study, label);
        const { error } = await supabase.rpc('imovib_versao_salvar_edicao', { p_study_id: study.id, p_snapshot: snapshot, p_results: results });
        if (error) throw new Error(error.message);
    },

    /**
     * Só quem e qual versão (sem a cópia de segurança, que é pesada) — para as telas que leem o estudo
     * de fora (Central de Sincronização do empreendimento). Falha de leitura = sem aviso.
     */
    async edicaoDeVersaoAberta(studyId: string): Promise<{ version_label: string; started_by_name: string | null } | null> {
        const { data, error } = await supabase
            .from('imovib_studies')
            .select('version_label:edicao_versao->>version_label, started_by_name:edicao_versao->>started_by_name')
            .eq('id', studyId)
            .maybeSingle();
        if (error || !data) return null;
        const d = data as { version_label: string | null; started_by_name: string | null };
        return d.version_label ? { version_label: d.version_label, started_by_name: d.started_by_name } : null;
    },

    /** Devolve o estudo ao que era antes da edição; a versão não muda. */
    async descartarEdicaoDaVersao(studyId: string): Promise<void> {
        const { error } = await supabase.rpc('imovib_versao_descartar_edicao', { p_study_id: studyId });
        if (error) throw new Error(error.message);
    },

    async renomearVersao(id: string, label: string, notes: string | null): Promise<void> {
        const { error } = await supabase.from('imovib_study_versions').update({ label, notes }).eq('id', id);
        if (error) throw new Error(error.message);
    },

    async excluirVersao(id: string): Promise<void> {
        const { error } = await supabase.from('imovib_study_versions').delete().eq('id', id);
        if (error) throw new Error(error.message);
    },

    async listarVersoes(studyId: string): Promise<ImovibStudyVersion[]> {
        const { data, error } = await supabase
            .from('imovib_study_versions')
            .select(VERSAO_COLS)
            .eq('study_id', studyId)
            .order('created_at', { ascending: false });
        if (error) throw new Error(`Falha ao ler as versões: ${error.message}`);
        return (data || []) as unknown as ImovibStudyVersion[];
    },

    /**
     * A versão publicada numa oportunidade, como o investidor a vê (plano 2026-11-15, Fase 2): o
     * gestor abre a prévia com os mesmos dados que fn_investor_portal_get_versao entrega ao portal.
     */
    async versaoPublicada(versionId: string): Promise<VersaoPublicada> {
        const { data, error } = await supabase
            .from('imovib_study_versions')
            .select('id, label, created_at, snapshot')
            .eq('id', versionId)
            .single();
        if (error) throw new Error(`Falha ao ler a versão publicada: ${error.message}`);
        const v = data as { id: string; label: string; created_at: string; snapshot: SnapshotDaVersao };
        const organizacao = await this.organizacaoDoEstudo(v.snapshot.organization_id);
        return versaoPublicadaDoSnapshot(v.snapshot, { id: v.id, label: v.label, created_at: v.created_at }, organizacao);
    },

    /** Nome e logo da organização do estudo, para a capa do relatório. Sem leitura → capa sem os dois. */
    async organizacaoDoEstudo(orgId: string | null | undefined): Promise<VersaoPublicada['organizacao']> {
        if (!orgId) return { name: null, logo_url: null };
        const { data } = await supabase.from('organizations').select('name, logo_url').eq('id', orgId).maybeSingle();
        return (data as VersaoPublicada['organizacao'] | null) ?? { name: null, logo_url: null };
    },

    async snapshotDaVersao(id: string): Promise<ImovibStudy> {
        const { data, error } = await supabase.from('imovib_study_versions').select('snapshot').eq('id', id).single();
        if (error) throw new Error(`Falha ao ler a versão: ${error.message}`);
        return (data as { snapshot: ImovibStudy }).snapshot;
    },

    // ── Área equivalente NBR 12721 (item 8.2 do plano 2026-11-11) ───────────

    /**
     * A área equivalente do quadro congelado nas versões publicadas da Planta do
     * empreendimento (`blueprint_snapshot_nbr12721`), na versão que o memorial
     * citaria. Escolhe a versão pelos ids, revisões e aprovações e só então baixa o
     * Quadro I dela. null = não medido; 'sem_acesso' = quem lê não enxerga o estudo
     * da Planta (é de outra organização, ou foi apagado) — as policies das quatro
     * tabelas são as mesmas (membro da organização da linha).
     */
    async areaEquivalenteDaPlanta(blueprintStudyId: string): Promise<AreaEquivalenteDaPlanta | 'sem_acesso' | null> {
        const planta = await supabase.from('blueprint_studies').select('id').eq('id', blueprintStudyId).maybeSingle();
        if (planta.error) throw new Error(`Falha ao ler a Planta: ${planta.error.message}`);
        if (!planta.data) return 'sem_acesso';
        const { data, error } = await supabase
            .from('blueprint_snapshot_nbr12721')
            .select('snapshot_id, status:saida->>status')
            .eq('study_id', blueprintStudyId);
        if (error) throw new Error(`Falha ao ler o quadro NBR 12721: ${error.message}`);
        const quadros = (data ?? []) as unknown as { snapshot_id: string; status: string | null }[];
        if (!quadros.length) return null;
        const ids = quadros.map(q => q.snapshot_id);
        const [snaps, aprov] = await Promise.all([
            supabase.from('blueprint_snapshots').select('id, revision').in('id', ids),
            supabase.from('blueprint_snapshot_nbr12721_aprovacoes').select('snapshot_id, tipo').in('snapshot_id', ids),
        ]);
        if (snaps.error) throw new Error(`Falha ao ler as versões da Planta: ${snaps.error.message}`);
        if (aprov.error) throw new Error(`Falha ao ler as aprovações do quadro: ${aprov.error.message}`);
        const revisao = new Map(((snaps.data ?? []) as { id: string; revision: number }[]).map(v => [v.id, v.revision]));
        const aprovacoes = (aprov.data ?? []) as { snapshot_id: string; tipo: 'TECNICA' | 'JURIDICA' }[];
        const versoes: VersaoDoQuadro[] = quadros
            .filter(q => revisao.has(q.snapshot_id))
            .map(q => ({
                snapshotId: q.snapshot_id,
                revisao: revisao.get(q.snapshot_id)!,
                aprovacoes: aprovacoes.filter(a => a.snapshot_id === q.snapshot_id),
                status: q.status === 'failed' ? 'failed' : 'success',
            }));
        const escolhida = versaoDoMemorial(versoes);
        if (!escolhida) return null;
        const quadro = await supabase
            .from('blueprint_snapshot_nbr12721')
            .select('quadroI:saida->quadroI')
            .eq('snapshot_id', escolhida.snapshotId)
            .maybeSingle();
        if (quadro.error) throw new Error(`Falha ao ler o quadro NBR 12721: ${quadro.error.message}`);
        const v = versoes.find(x => x.snapshotId === escolhida.snapshotId)!;
        return areaEquivalenteDaVersao(v, (quadro.data as { quadroI?: LinhaDoQuadroI[] | null } | null)?.quadroI ?? null);
    },

    // ── Due diligence do terreno (item 5.9 do plano 2026-11-11) ─────────────

    async listarDueDiligence(studyId: string): Promise<ImovibLandChecklistItem[]> {
        const { data, error } = await supabase
            .from('imovib_land_checklist')
            .select(CHECKLIST_COLS)
            .eq('study_id', studyId)
            .order('sort_order', { ascending: true });
        if (error) throw new Error(`Falha ao ler a due diligence: ${error.message}`);
        return (data || []) as ImovibLandChecklistItem[];
    },

    /**
     * Cria os itens que ainda não existem. A trava UNIQUE (study_id, item_key) faz o
     * segundo clique não duplicar; devolve a lista do banco.
     */
    async criarDueDiligence(studyId: string, itens: readonly { key: string; label: string }[]): Promise<ImovibLandChecklistItem[]> {
        const linhas = itens.map((it, i) => ({ study_id: studyId, item_key: it.key, label: it.label, sort_order: i }));
        const { error } = await supabase
            .from('imovib_land_checklist')
            .upsert(linhas, { onConflict: 'study_id,item_key', ignoreDuplicates: true });
        if (error) throw new Error(`Falha ao criar a due diligence: ${error.message}`);
        return this.listarDueDiligence(studyId);
    },

    /** `.select()` confere que a escrita passou na RLS. */
    /**
     * Grava a situação OU a observação de um item. Quem conferiu e quando (`checked_by`,
     * `checked_at`) mudam só com a situação — antes, mudar a observação trocava a data
     * da conferência e ninguém era registrado (pendência da Fase 5 do plano 2026-11-11).
     * Voltar a "pendente" limpa os dois.
     */
    async salvarItemDaDueDiligence(id: string, campos: CamposDoItemDaDueDiligence): Promise<ImovibLandChecklistItem> {
        const update: Record<string, unknown> = { ...campos };
        if (campos.status !== undefined) {
            const conferido = campos.status !== 'pendente';
            const { data: sessao } = await supabase.auth.getSession();
            update.checked_at = conferido ? new Date().toISOString() : null;
            update.checked_by = conferido ? sessao.session?.user.id ?? null : null;
        }
        const { data, error } = await supabase
            .from('imovib_land_checklist')
            .update(update)
            .eq('id', id)
            .select(CHECKLIST_COLS);
        if (error) throw new Error(`Falha ao salvar o item da due diligence: ${error.message}`);
        if (!data?.length) throw new Error('Sem permissão para editar a due diligence deste estudo.');
        return data[0] as ImovibLandChecklistItem;
    },

    /**
     * Lê a matrícula (PDF ou imagem) pela Edge Function read-matricula e PRÉ-PREENCHE os itens
     * do checklist pela chave (utils/imovibDueDiligenceMatricula.ts). A IA nunca marca "ok".
     * Item 1.2 do plano docs/planos/2026-11-21-imovib-oportunidades-consolidacao.md.
     */
    async lerMatricula(study: Pick<ImovibStudy, 'id' | 'organization_id'>, arquivo: File, itens: ImovibLandChecklistItem[]): Promise<{ itens: ImovibLandChecklistItem[]; achados: number; atualizados: number }> {
        const fileBase64 = await new Promise<string>((resolve, reject) => {
            const leitor = new FileReader();
            leitor.onload = () => resolve(String(leitor.result).split(',')[1] ?? '');
            leitor.onerror = () => reject(new Error('Falha ao ler o arquivo da matrícula.'));
            leitor.readAsDataURL(arquivo);
        });
        const { data, error } = await supabase.functions.invoke('read-matricula', {
            body: { fileBase64, mediaType: arquivo.type, organization_id: study.organization_id },
        });
        if (error) throw new Error(error.message ?? 'Falha ao ler a matrícula.');
        if (data?.error) throw new Error(String(data.error));
        const achados = ((data?.result?.findings ?? []) as AchadoDaMatricula[]);
        const atualizacoes = atualizacoesDaMatricula(achados, itens, new Date().toISOString());
        const salvos = new Map<string, ImovibLandChecklistItem>();
        for (const a of atualizacoes) salvos.set(a.id, await this.salvarItemDaDueDiligence(a.id, a.campos));
        return { itens: itens.map(i => salvos.get(i.id) ?? i), achados: achados.length, atualizados: atualizacoes.length };
    },

    /**
     * Parecer da IA sobre a Auditoria (plano 2026-12-01-imovib-auditoria-e-alvo, Entrega 2): a Edge lê a entrada,
     * gasta uma do limite diário e grava em imovib_studies.auditoria_ia. `gravado: false` = a IA respondeu mas o
     * estudo não aceitou a gravação (o parecer volta assim mesmo). `naoConfigurada` = falta a chave da IA no servidor.
     */
    async gerarParecerDaAuditoria(study: Pick<ImovibStudy, 'id' | 'organization_id'>, entrada: EntradaDoParecer): Promise<{ parecer: ParecerDaIa; gravado: boolean; aviso: string | null }> {
        const { data, error } = await supabase.functions.invoke('imovib-auditoria-ia', {
            body: { organization_id: study.organization_id, study_id: study.id, entrada },
        });
        if (error) {
            let corpo: { error?: string; codigo?: string } | null = null;
            const ctx = (error as { context?: Response }).context;
            if (ctx && typeof ctx.json === 'function') corpo = await ctx.json().catch(() => null);
            throw new ErroDoParecerDaIa(corpo?.error || error.message || 'Falha ao falar com a IA.', corpo?.codigo === 'IA_NAO_CONFIGURADA');
        }
        if (data?.error) throw new ErroDoParecerDaIa(String(data.error));
        return { parecer: data.parecer as ParecerDaIa, gravado: !!data.gravado, aviso: data.aviso ?? null };
    },

};

/** Erro do parecer da IA com o motivo para a tela — `naoConfigurada` vira aviso, não falha. */
export class ErroDoParecerDaIa extends Error {
    constructor(message: string, public naoConfigurada = false) { super(message); }
}
