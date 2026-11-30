import { supabase } from '../lib/supabase';
import type { UnidadeDoEmpreendimento } from '../utils/tipologiasDaVersao';
import type { MesDaCurva } from '../utils/calendarioDeAportes';
import type { IndicadoresDoPainel } from '../utils/imovibCalculoDaVersao';
import type { ResultadosDaVersao } from '../utils/imovibVersoes';
import type { CaptacaoBruta } from '../utils/oportunidadeCaptacao';
import { fotosDosEmpreendimentos, type FotoDaVitrine } from './empreendimentoMidiaService';
import { storageService } from './storageService';
import { validateImageFile } from '../lib/mimeValidation';
import { sanitizeFileName } from '../utils/storageUtils';
import type { MidiaDaCapa, TipoDaMidia } from '../utils/capaDaOportunidade';

export type ReportCategory =
    | 'relatorio' | 'contrato' | 'spe' | 'matricula' | 'licenca'
    | 'art' | 'nota' | 'prestacao_contas' | 'balancete' | 'dre' | 'ata' | 'outro';

export const REPORT_CATEGORY_LABELS: Record<ReportCategory, string> = {
    relatorio: 'Relatório',
    contrato: 'Contrato',
    spe: 'SPE',
    matricula: 'Matrícula',
    licenca: 'Licença',
    art: 'ART/RRT',
    nota: 'Nota Fiscal',
    prestacao_contas: 'Prestação de Contas',
    balancete: 'Balancete',
    dre: 'DRE',
    ata: 'Ata',
    outro: 'Outro',
};

export interface InvestorReport {
    id?: string;
    organization_id: string;
    investor_id?: string | null;
    project_id?: string | null;
    name: string;
    type?: string;
    category?: ReportCategory;
    url?: string;
    report_date?: string;
    created_at?: string;
}

export type OpportunityStatus = 'estudo' | 'viabilidade' | 'lancamento' | 'captacao' | 'encerrada';
export type OpportunityType = 'incorporacao' | 'loteamento' | 'obra_privada' | 'obra_publica';

export const OPPORTUNITY_STATUS_LABELS: Record<OpportunityStatus, string> = {
    estudo: 'Estudo',
    viabilidade: 'Viabilidade',
    lancamento: 'Lançamento',
    captacao: 'Captação',
    encerrada: 'Encerrada',
};

export const OPPORTUNITY_TYPE_LABELS: Record<OpportunityType, string> = {
    incorporacao: 'Incorporação',
    loteamento: 'Loteamento',
    obra_privada: 'Obra Privada',
    obra_publica: 'Obra Pública',
};

/** Cor do TEXTO do status (§8 do guia: sem pílula, sem caixa alta) — fundo claro. */
export const OPPORTUNITY_STATUS_TEXT: Record<OpportunityStatus, string> = {
    estudo: 'text-gray-600',
    viabilidade: 'text-amber-700',
    lancamento: 'text-blue-700',
    captacao: 'text-emerald-700',
    encerrada: 'text-red-600',
};

export const OPPORTUNITY_STATUS_COLORS: Record<OpportunityStatus, string> = {
    estudo: 'bg-gray-100 text-gray-600',
    viabilidade: 'bg-amber-100 text-amber-700',
    lancamento: 'bg-blue-100 text-blue-700',
    captacao: 'bg-emerald-100 text-emerald-700',
    encerrada: 'bg-red-100 text-red-600',
};

/**
 * Oportunidade = VITRINE + CAPTAÇÃO (plano docs/planos/2026-11-21-imovib-oportunidades-consolidacao.md, Fase 2).
 * Os números (VGV, TIR, ROI, prazo, custo, lucro, exposição) vêm SÓ da versão congelada do Imovib e o local
 * e a obra, do empreendimento do estudo — nenhum é digitado aqui. Exibir pela vitrine
 * (utils/oportunidadeNumerosDaVersao.ts, `naVitrine`).
 */
export interface InvestorOpportunity {
    id?: string;
    organization_id: string;
    title: string;
    subtitle?: string;
    open_date?: string;
    link?: string;
    status?: OpportunityStatus;
    opportunity_type?: OpportunityType;
    /** A 1ª IMAGEM da capa (listas e miniaturas mostram num <img>). Ver `capa_midias`. */
    thumbnail_url?: string;
    /** Mídias da capa da Apresentação, em ordem, com o tempo de cada uma (utils/capaDaOportunidade.ts, 30/11/2026).
     *  Vazio/null = a capa de antes (thumbnail_url ou a 1ª foto do empreendimento). */
    capa_midias?: MidiaDaCapa[] | null;
    /** Ticket mínimo: regra comercial da captação, não existe no estudo. */
    ticket_min?: number | null;
    /** WhatsApp do contato da captação (item 21 do plano 2026-11-28); vazio = sem botão de contato no portal. */
    contato_whatsapp?: string | null;
    /** Data-limite da captação, 'AAAA-MM-DD' (item 28 do plano 2026-11-28). */
    captacao_ate?: string | null;
    is_published?: boolean;
    imovib_study_id?: string | null;
    /** Versão congelada do estudo que o investidor vê (obrigatória para publicar — Fase 2). */
    imovib_version_id?: string | null;
    /** SPE que recebe o dinheiro da captação (Fase 4): chamado e integralizado vêm dos sócios dela. */
    spe_entity_id?: string | null;
    created_at?: string;
    // ── Só leitura (nunca vão num insert/update) ──
    /** `snapshot.calculo.investidor.indicadores` da versão escolhida (null sem versão). */
    indicadores_da_versao?: Partial<IndicadoresDoPainel> | null;
    /** `results` da versão escolhida: prazo e custos do momento do congelamento. */
    resultados_da_versao?: Partial<Pick<ResultadosDaVersao, 'duracao' | 'custoObra' | 'terreno'>> | null;
    /** Do empreendimento ligado ao estudo (o mais antigo da mesma organização). */
    local?: LocalDaOportunidade | null;
    /** Imagens do empreendimento (decorado, plantas, vistas) — Fase 3: a galeria própria saiu. */
    fotos?: FotoDaVitrine[] | null;
    /** Meta (da versão) e dinheiro real da SPE — Fase 4 (utils/oportunidadeCaptacao.ts). */
    captacao?: CaptacaoBruta | null;
    /** Caixa acumulado mês a mês da versão (`calculo.investidor.graficos.curvaS`) — calendário de aportes do simulador
     *  (plano docs/planos/2026-11-29-portal-investidor-calendario-de-aportes.md). Só leitura. */
    curva_de_exposicao?: MesDaCurva[] | null;
    /** Unidades do Empreendimento contadas por tipologia e área (`fn_oportunidade_na_vitrine`, só pelo link) — o
     *  quadro de Tipologias da Apresentação (utils/tipologiasDaVersao.ts, tipologiasDasUnidades). Só leitura. */
    unidades_do_empreendimento?: UnidadeDoEmpreendimento[] | null;
}

// Mora em empreendimentoMidiaService (o Credit Room usa as mesmas fotos); re-exportado para os importadores antigos.
export type { FotoDaVitrine };

export interface LocalDaOportunidade {
    cidade: string | null;
    uf: string | null;
    /** Obra principal do empreendimento (aba "Obra ao vivo"). */
    obra_id: string | null;
    /** Só no app (gestor): de onde o Data Room compartilha documentos. */
    empreendimento_id?: string | null;
    /** Nome e código do empreendimento — o investidor lê o nome (utils/nomeParaOInvestidor.ts, item 25). */
    empreendimento_nome?: string | null;
    empreendimento_codigo?: string | null;
    /** Endereço, coordenada e quem constrói, do Empreendimento (plano 2026-11-29-portal-investidor-produto-e-quem-constroi). */
    endereco?: string | null;
    bairro?: string | null;
    cep?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    construtora?: string | null;
    incorporadora?: string | null;
}

export type InterestRole = 'investidor' | 'arquiteto' | 'engenheiro' | 'projetista' | 'consultor' | 'outro';
export type InterestStage = 'lead' | 'interesse' | 'reuniao' | 'proposta' | 'negociacao' | 'fechado';

export const INTEREST_ROLE_LABELS: Record<InterestRole, string> = {
    investidor: 'Investidor',
    arquiteto: 'Arquiteto',
    engenheiro: 'Engenheiro',
    projetista: 'Projetista',
    consultor: 'Consultor',
    outro: 'Outro',
};

export const INTEREST_STAGE_LABELS: Record<InterestStage, string> = {
    lead: 'Lead',
    interesse: 'Interesse',
    reuniao: 'Reunião',
    proposta: 'Proposta',
    negociacao: 'Negociação',
    fechado: 'Fechado',
};

export const INTEREST_STAGE_COLORS: Record<InterestStage, { bg: string; text: string; border: string }> = {
    lead:       { bg: 'bg-gray-50',     text: 'text-gray-600',    border: 'border-gray-200' },
    interesse:  { bg: 'bg-blue-50',     text: 'text-blue-700',    border: 'border-blue-200' },
    reuniao:    { bg: 'bg-indigo-50',   text: 'text-indigo-700',  border: 'border-indigo-200' },
    proposta:   { bg: 'bg-amber-50',    text: 'text-amber-700',   border: 'border-amber-200' },
    negociacao: { bg: 'bg-purple-50',   text: 'text-purple-700',  border: 'border-purple-200' },
    fechado:    { bg: 'bg-emerald-50',  text: 'text-emerald-700', border: 'border-emerald-200' },
};

export interface OpportunityInterest {
    id?: string;
    organization_id: string;
    opportunity_id: string;
    contact_name: string;
    contact_email?: string;
    contact_phone?: string;
    role: InterestRole;
    message?: string;
    stage?: InterestStage;
    /** Investidor do link (portal) ou o escolhido ao tornar sócio — Fase 4. */
    investor_id?: string | null;
    valor_pretendido?: number | null;
    created_at?: string;
}

const REPORT_COLS = 'id, organization_id, investor_id, project_id, name, type, category, url, report_date, created_at';

const OPP_COLS = [
    'id', 'organization_id', 'title', 'subtitle', 'open_date', 'link',
    'status', 'opportunity_type', 'thumbnail_url', 'capa_midias', 'ticket_min', 'contato_whatsapp', 'captacao_ate', 'is_published',
    'imovib_study_id', 'imovib_version_id', 'spe_entity_id',
    'created_at',
    // Só leitura: números da versão escolhida (indicadores congelados + resultados do momento).
    'versao_publicada:imovib_study_versions!imovib_version_id(indicadores:snapshot->calculo->investidor->indicadores, results, fontes:snapshot->funding_sources, curva:snapshot->calculo->investidor->graficos->curvaS)',
].join(', ');

type LinhaDaOportunidade = Omit<InvestorOpportunity, 'indicadores_da_versao' | 'resultados_da_versao' | 'local' | 'captacao'> & {
    versao_publicada?: {
        indicadores?: Partial<IndicadoresDoPainel> | null;
        results?: Partial<ResultadosDaVersao> | null;
        fontes?: { kind?: string; amount?: number }[] | null;
        curva?: { name?: string; acc?: number }[] | null;
    } | null;
};
/** Linha do select → oportunidade, com o embed da versão achatado. */
const daLinha = (row: LinhaDaOportunidade): InvestorOpportunity => {
    const { versao_publicada, ...o } = row;
    const r = versao_publicada?.results;
    // Meta da captação: a mesma regra de fn_oportunidade_na_vitrine (fontes 'investidor'/'scp' da versão).
    const fontes = (versao_publicada?.fontes ?? []).filter(f => f?.kind === 'investidor' || f?.kind === 'scp');
    return {
        ...o,
        indicadores_da_versao: versao_publicada?.indicadores ?? null,
        resultados_da_versao: r ? { duracao: r.duracao, custoObra: r.custoObra, terreno: r.terreno } : null,
        captacao: {
            fontes_de_investidor: fontes.length ? fontes.reduce((a, f) => a + (Number(f.amount) || 0), 0) : null,
            exposicao_maxima: versao_publicada?.indicadores?.exposicaoMaxima ?? null,
            com_spe: !!o.spe_entity_id,
        },
        // A mesma forma que a vitrine do link entrega (só nome e acumulado de cada mês).
        curva_de_exposicao: versao_publicada?.curva?.length
            ? versao_publicada.curva.map((c, i) => ({ name: c?.name ?? `Mês ${i + 1}`, acc: Number(c?.acc) || 0 }))
            : null,
    };
};
/** Campos só de leitura nunca vão num insert/update (não são colunas). */
const semCamposDeLeitura = <T extends Partial<InvestorOpportunity>>(o: T): Omit<T, 'indicadores_da_versao' | 'resultados_da_versao' | 'local' | 'fotos' | 'captacao' | 'curva_de_exposicao' | 'unidades_do_empreendimento'> => {
    const { indicadores_da_versao: _i, resultados_da_versao: _r, local: _l, fotos: _f, captacao: _c, curva_de_exposicao: _cv, unidades_do_empreendimento: _u, ...resto } = o;
    return resto;
};

/**
 * Local e obra de cada oportunidade, do empreendimento ligado ao estudo (`empreendimentos.imovib_study_id`).
 * Sem UNIQUE na coluna: vale o mais antigo; empreendimento de OUTRA organização não vale (a mesma regra de
 * imovibService.carregarVinculos). A RPC do portal faz a mesma escolha em SQL.
 */
/** Chamado e integralizado de cada SPE (Σ dos sócios) — Fase 4; o banco faz o mesmo na vitrine. */
async function comDinheiroDaSpe(ops: InvestorOpportunity[]): Promise<InvestorOpportunity[]> {
    const spes = [...new Set(ops.map(o => o.spe_entity_id).filter((x): x is string => !!x))];
    if (spes.length === 0) return ops;
    const { data, error } = await supabase.from('spe_partners').select('spe_entity_id, capital_calls_total, capital_paid').in('spe_entity_id', spes);
    if (error) throw error;
    const soma = new Map<string, { chamado: number; integralizado: number }>();
    for (const p of (data ?? []) as { spe_entity_id: string; capital_calls_total: number; capital_paid: number }[]) {
        const t = soma.get(p.spe_entity_id) ?? { chamado: 0, integralizado: 0 };
        t.chamado += Number(p.capital_calls_total) || 0;
        t.integralizado += Number(p.capital_paid) || 0;
        soma.set(p.spe_entity_id, t);
    }
    return ops.map(o => (o.spe_entity_id ? { ...o, captacao: { ...(o.captacao ?? {}), ...(soma.get(o.spe_entity_id) ?? { chamado: 0, integralizado: 0 }), com_spe: true } } : o));
}

/** Colunas de endereço e de quem constrói do Empreendimento — a mesma forma que a vitrine do link põe em `local`. */
interface LinhaDoEnderecoDoEmpreendimento {
    endereco_street?: string | null; endereco_number?: string | null; endereco_neighborhood?: string | null; endereco_zip_code?: string | null;
    terreno_latitude?: number | null; terreno_longitude?: number | null; construtora?: string | null; developer_name?: string | null;
}
const enderecoDoEmpreendimento = (e: LinhaDoEnderecoDoEmpreendimento): Partial<LocalDaOportunidade> => ({
    endereco: [e.endereco_street, e.endereco_number].map(x => (x ?? '').trim()).filter(Boolean).join(', ') || null,
    bairro: e.endereco_neighborhood ?? null,
    cep: e.endereco_zip_code ?? null,
    latitude: e.terreno_latitude ?? null,
    longitude: e.terreno_longitude ?? null,
    construtora: e.construtora ?? null,
    incorporadora: e.developer_name ?? null,
});

async function comLocal(ops: InvestorOpportunity[]): Promise<InvestorOpportunity[]> {
    const estudos = [...new Set(ops.map(o => o.imovib_study_id).filter((x): x is string => !!x))];
    if (estudos.length === 0) return ops.map(o => ({ ...o, local: null, fotos: [] }));
    const { data, error } = await supabase
        .from('empreendimentos')
        .select('id, organization_id, imovib_study_id, name, code, endereco_street, endereco_number, endereco_neighborhood, endereco_zip_code, endereco_city, endereco_state, terreno_latitude, terreno_longitude, construtora, developer_name, project_id, created_at')
        .in('imovib_study_id', estudos)
        .order('created_at', { ascending: true });
    if (error) throw error;
    const linhas = (data ?? []) as ({ id: string; organization_id: string; imovib_study_id: string; name: string | null; code: string | null; endereco_city: string | null; endereco_state: string | null; project_id: string | null } & LinhaDoEnderecoDoEmpreendimento)[];
    const escolhido = (o: InvestorOpportunity) => linhas.find(x => x.imovib_study_id === o.imovib_study_id && x.organization_id === o.organization_id);
    const fotos = await fotosDosEmpreendimentos([...new Set(ops.map(escolhido).filter(Boolean).map(e => e!.id))]);
    return ops.map(o => {
        const e = escolhido(o);
        return {
            ...o,
            local: e ? { cidade: e.endereco_city ?? null, uf: e.endereco_state ?? null, obra_id: e.project_id ?? null, empreendimento_id: e.id, empreendimento_nome: e.name ?? null, empreendimento_codigo: e.code ?? null, ...enderecoDoEmpreendimento(e) } : null,
            fotos: e ? fotos.get(e.id) ?? [] : [],
        };
    });
}

/**
 * Capa enviada em Editar Oportunidade (30/11/2026, pedido do usuário: "campo opcional para upload de imagem para
 * capa"). Mesmo bucket PÚBLICO das imagens do empreendimento — o investidor abre a capa pelo link, sem sessão — e a
 * mesma regra de pasta (1º nível = organização, policies `empreendimento_midia_membro_*`).
 */
const BUCKET_DA_CAPA = 'empreendimento-midia';
/** Vídeo da capa (30/11/2026): só MP4 (o que o bucket aceita), até 50 MB (o limite do bucket subiu na migration
 *  20271130920000; imagem segue em 5 MB). */
export const TAMANHO_MAXIMO_DO_VIDEO_DA_CAPA = 50 * 1024 * 1024;
export function validarVideoDaCapa(arquivo: File): string | null {
    if (!/\.mp4$/i.test(arquivo.name) || (arquivo.type && arquivo.type !== 'video/mp4')) return 'O vídeo precisa ser MP4.';
    if (arquivo.size === 0) return 'O arquivo está vazio.';
    if (arquivo.size > TAMANHO_MAXIMO_DO_VIDEO_DA_CAPA) return 'O vídeo passa de 50 MB.';
    return null;
}
const caminhoDaCapa = (organizationId: string, nome: string) =>
    `${organizationId}/oportunidades/capas/${crypto.randomUUID()}-${sanitizeFileName(nome).slice(0, 60)}`;

const INTEREST_COLS = 'id, organization_id, opportunity_id, investor_id, valor_pretendido, contact_name, contact_email, contact_phone, role, message, stage, created_at';


export const investorPortalService = {
    // ─── Reports ─────────────────────────────────────────────────────────────

    /** `organizationId` null = "Todas as organizações" (REGRA #5): sem filtro, a RLS recorta às do usuário. */
    async listReports(organizationId: string | null | undefined, investorId?: string, category?: ReportCategory): Promise<InvestorReport[]> {
        let query = supabase
            .from('investor_reports')
            .select(REPORT_COLS)
            .order('created_at', { ascending: false });
        if (organizationId) query = query.eq('organization_id', organizationId);

        if (investorId) {
            query = query.or(`investor_id.eq.${investorId},investor_id.is.null`);
        }
        if (category) {
            query = query.eq('category', category);
        }

        const { data, error } = await query;
        if (error) throw error;
        return (data ?? []) as InvestorReport[];
    },

    async addReport(report: Omit<InvestorReport, 'id' | 'created_at'>): Promise<InvestorReport> {
        const { data, error } = await supabase
            .from('investor_reports')
            .insert({ ...report, category: report.category ?? 'relatorio' })
            .select(REPORT_COLS)
            .single();
        if (error) throw error;
        return data as InvestorReport;
    },

    async deleteReport(id: string): Promise<void> {
        const { error } = await supabase.from('investor_reports').delete().eq('id', id);
        if (error) throw error;
    },

    // ─── Opportunities ────────────────────────────────────────────────────────

    /** `organizationId` null = "Todas as organizações" (REGRA #5): sem filtro, a RLS recorta às do usuário. */
    async listOpportunities(organizationId: string | null | undefined, onlyPublished = false): Promise<InvestorOpportunity[]> {
        let query = supabase
            .from('investor_opportunities')
            .select(OPP_COLS)
            .order('created_at', { ascending: false });
        if (organizationId) query = query.eq('organization_id', organizationId);

        if (onlyPublished) query = query.eq('is_published', true);

        const { data, error } = await query;
        if (error) throw error;
        return comDinheiroDaSpe(await comLocal(((data ?? []) as unknown as LinhaDaOportunidade[]).map(daLinha)));
    },

    async addOpportunity(opp: Omit<InvestorOpportunity, 'id' | 'created_at'>): Promise<InvestorOpportunity> {
        const { data, error } = await supabase
            .from('investor_opportunities')
            .insert({ ...semCamposDeLeitura(opp), status: opp.status ?? 'estudo', is_published: opp.is_published ?? false })
            .select(OPP_COLS)
            .single();
        if (error) throw error;
        return (await comDinheiroDaSpe(await comLocal([daLinha(data as unknown as LinhaDaOportunidade)])))[0];
    },

    async updateOpportunity(id: string, patch: Partial<Omit<InvestorOpportunity, 'id' | 'organization_id' | 'created_at'>>): Promise<InvestorOpportunity> {
        const { data, error } = await supabase
            .from('investor_opportunities')
            .update(semCamposDeLeitura(patch))
            .eq('id', id)
            .select(OPP_COLS)
            .single();
        if (error) throw error;
        return (await comDinheiroDaSpe(await comLocal([daLinha(data as unknown as LinhaDaOportunidade)])))[0];
    },

    /**
     * O que a vitrine LÊ do estudo escolhido no formulário: local e obra do empreendimento e o parecer
     * (parecer "reprovar" trava a publicação — item 5.2 do plano 2026-11-21-imovib-oportunidades-consolidacao).
     */
    async lidoDoEstudo(studyId: string, organizationId: string): Promise<{ local: LocalDaOportunidade | null; parecer: string | null; empreendimento: string | null; fotos: FotoDaVitrine[] }> {
        const [{ data: est, error: e1 }, { data: emps, error: e2 }] = await Promise.all([
            supabase.from('imovib_studies').select('recommendation').eq('id', studyId).maybeSingle(),
            supabase.from('empreendimentos').select('id, name, code, organization_id, endereco_city, endereco_state, project_id, created_at')
                .eq('imovib_study_id', studyId).eq('organization_id', organizationId).order('created_at', { ascending: true }).limit(1),
        ]);
        if (e1) throw e1;
        if (e2) throw e2;
        const e = (emps ?? [])[0] as { id: string; name: string; code: string | null; endereco_city: string | null; endereco_state: string | null; project_id: string | null } | undefined;
        const fotos = e ? (await fotosDosEmpreendimentos([e.id])).get(e.id) ?? [] : [];
        return {
            fotos,
            parecer: (est as { recommendation?: string | null } | null)?.recommendation ?? null,
            empreendimento: e?.name ?? null,
            local: e ? { cidade: e.endereco_city ?? null, uf: e.endereco_state ?? null, obra_id: e.project_id ?? null, empreendimento_id: e.id, empreendimento_nome: e.name ?? null, empreendimento_codigo: e.code ?? null } : null,
        };
    },

    /** Oportunidades que escolheram uma versão deste estudo (aba Versões do Imovib — plano 2026-11-15, Fase 2). */
    /**
     * As SPEs de que o investidor é sócio, nas organizações de quem pergunta, com o resultado da versão publicada
     * (fn_investidor_socios → fn_socios_do_investidor — a mesma leitura da aba SPE do link). Fase B1.
     */
    async sociosDoInvestidor(investorId: string): Promise<Record<string, unknown>[]> {
        const { data, error } = await supabase.rpc('fn_investidor_socios', { p_investor_id: investorId });
        if (error) throw new Error(`Falha ao ler as SPEs do investidor: ${error.message}`);
        return (data ?? []) as Record<string, unknown>[];
    },

    async oportunidadesComVersaoDoEstudo(studyId: string): Promise<Pick<InvestorOpportunity, 'id' | 'title' | 'is_published' | 'imovib_version_id'>[]> {
        const { data, error } = await supabase
            .from('investor_opportunities')
            .select('id, title, is_published, imovib_version_id')
            .eq('imovib_study_id', studyId)
            .not('imovib_version_id', 'is', null);
        if (error) throw error;
        return (data ?? []) as Pick<InvestorOpportunity, 'id' | 'title' | 'is_published' | 'imovib_version_id'>[];
    },

    async deleteOpportunity(id: string): Promise<void> {
        const { error } = await supabase.from('investor_opportunities').delete().eq('id', id);
        if (error) throw error;
    },

    // ─── Interests ────────────────────────────────────────────────────────────

    async addInterest(interest: Omit<OpportunityInterest, 'id' | 'created_at'>): Promise<OpportunityInterest> {
        const { data, error } = await supabase
            .from('opportunity_interests')
            .insert({ ...interest, stage: interest.stage ?? 'lead' })
            .select(INTEREST_COLS)
            .single();
        if (error) throw error;
        const saved = data as OpportunityInterest;

        /* A notificação por e-mail NÃO é mais disparada daqui. Quem dispara é a
           trigger `trg_notify_opportunity_interest` no INSERT em
           `opportunity_interests` (migration aplicar_20270918000024).

           Motivo: a function exige credencial de serviço — sem isso ela era um
           amplificador de spam (achado C3-06), já que o `verify_jwt` da
           plataforma é satisfeito pela chave anon, que é pública. Do navegador
           não há como mandar essa credencial, e não deveria haver.

           Ganho de lado: o disparo passou a valer para os três caminhos de
           interesse (este e o portal por token) e para
           qualquer outro que venha a existir — antes cobria só os call sites
           que alguém lembrou de instrumentar. */

        return saved;
    },

    /**
     * O que o detalhe da oportunidade lê pela sessão do GESTOR (app), no lugar das RPCs do link: a obra ao vivo e o
     * acompanhamento — a MESMA conta das RPCs do link (fn_oportunidade_vista_do_gestor chama as mesmas funções
     * internas; plano 2026-11-25-oportunidades-e-portal-do-investidor-sem-marketplace, F4). Rascunho também.
     */
    /**
     * Só no app (gestor): as unidades do Empreendimento, para o quadro de Tipologias da Apresentação — pelo link, a
     * vitrine já as traz contadas (`unidades_do_empreendimento`). A RLS de membro recorta.
     */
    async unidadesDoEmpreendimento(empreendimentoId: string): Promise<UnidadeDoEmpreendimento[]> {
        const { data: tws, error: e1 } = await supabase.from('empreendimento_towers').select('id').eq('empreendimento_id', empreendimentoId);
        if (e1) throw e1;
        const torres = ((tws ?? []) as { id: string }[]).map(t => t.id);
        if (torres.length === 0) return [];
        const { data, error } = await supabase.from('empreendimento_units').select('typology, private_area, is_vendavel').in('tower_id', torres);
        if (error) throw error;
        return (data ?? []) as UnidadeDoEmpreendimento[];
    },

    /** Sobe uma imagem ou um vídeo (MP4) da capa e devolve a URL pública, o caminho no bucket e o tipo. */
    async enviarCapa(organizationId: string, arquivo: File): Promise<{ url: string; path: string; tipo: TipoDaMidia }> {
        const video = arquivo.type.startsWith('video/') || /\.mp4$/i.test(arquivo.name);
        if (video) {
            const erro = validarVideoDaCapa(arquivo);
            if (erro) throw new Error(erro);
        } else {
            const v = validateImageFile(arquivo);
            if (!v.valid) throw new Error(v.error);
        }
        const path = caminhoDaCapa(organizationId, arquivo.name);
        await storageService.uploadFile(BUCKET_DA_CAPA, path, arquivo);
        return { url: storageService.getPublicUrl(BUCKET_DA_CAPA, path), path, tipo: video ? 'VIDEO' : 'IMAGEM' };
    },

    /** Apaga uma capa enviada que não chegou a ser salva (trocada ou removida antes de salvar). */
    async apagarCapaEnviada(path: string): Promise<void> {
        await storageService.remove(BUCKET_DA_CAPA, [path]);
    },

    async vistaDoGestor(opportunityId: string): Promise<{
        obra: import('../components/investor/ApresentacaoDaOportunidade').ObraAoVivo | null;
        acompanhamento: import('../utils/acompanhamentoDoInvestidor').RealizadoDoInvestidor | null;
    }> {
        const { data, error } = await supabase.rpc('fn_oportunidade_vista_do_gestor', { p_opportunity_id: opportunityId });
        if (error) throw new Error(`Falha ao ler a oportunidade: ${error.message}`);
        const r = data as { valid?: boolean; obra?: unknown; acompanhamento?: unknown } | null;
        if (!r?.valid) throw new Error('Sem acesso a esta oportunidade.');
        return {
            obra: (r.obra ?? null) as import('../components/investor/ApresentacaoDaOportunidade').ObraAoVivo | null,
            acompanhamento: (r.acompanhamento ?? null) as import('../utils/acompanhamentoDoInvestidor').RealizadoDoInvestidor | null,
        };
    },

    // organizationId null/undefined ⇒ "todas as organizações": sem filtro de org,
    // a RLS do Supabase restringe às orgs que o usuário pode acessar.
    async listInterests(organizationId?: string | null, opportunityId?: string): Promise<OpportunityInterest[]> {
        let query = supabase
            .from('opportunity_interests')
            .select(INTEREST_COLS)
            .order('created_at', { ascending: false });

        if (organizationId) query = query.eq('organization_id', organizationId);
        if (opportunityId) query = query.eq('opportunity_id', opportunityId);

        const { data, error } = await query;
        if (error) throw error;
        return (data ?? []) as OpportunityInterest[];
    },

    /** "Tornar sócio" (Fase 4): o interesse passa a apontar para o investidor que virou sócio da SPE. */
    async vincularInvestorAoInteresse(id: string, investorId: string): Promise<void> {
        const { data, error } = await supabase.from('opportunity_interests').update({ investor_id: investorId }).eq('id', id).select('id');
        if (error) throw error;
        if (!data?.length) throw new Error('Sem permissão para atualizar este interesse.');
    },

    async updateInterestStage(id: string, stage: InterestStage): Promise<void> {
        const { error } = await supabase
            .from('opportunity_interests')
            .update({ stage })
            .eq('id', id);
        if (error) throw error;
    },
};
