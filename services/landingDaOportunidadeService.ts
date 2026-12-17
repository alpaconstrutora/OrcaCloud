import { supabase } from '../lib/supabase';
import type { InvestorOpportunity, LocalDaOportunidade } from './investorPortalService';
import type { IndicadoresDaRegua } from '../utils/imovibCalculoDaVersao';
import type { MarcoDoEstudo } from '../utils/imovibCronograma';
import type { ImovibRisk } from '../types/imovib';
import { aberturasDaLinha, type AreaDeLazer, type LandingDaOportunidadeConfig } from '../utils/landingDaOportunidade';
import type { UnidadeDaFachada } from '../utils/landingFachada';

export type { AreaDeLazer };

/**
 * LANDING DA OPORTUNIDADE (E1, docs/planos/2026-12-04-oportunidade-landing-plano.md).
 *
 * Leitura e "Tenho interesse" por RPC SECURITY DEFINER (o anônimo nunca lê tabela). Os links são do GESTOR
 * (owner/admin da organização da oportunidade): ele gera um por pessoa e manda. A RLS de
 * `oportunidade_landing_links` decide quem lê e grava; a organização do link vem da oportunidade (gatilho no banco).
 * Migration: supabase/migrations/aplicar_20271204200000_landing_da_oportunidade.sql.
 */

/**
 * O que a landing recebe da oportunidade — lista explícita de chaves no banco (fn_landing_resposta,
 * aplicar_20271204210000): o link circula, então nada de ids internos, custos ou captação.
 */
export type OportunidadeDaLanding = Pick<InvestorOpportunity,
    'id' | 'title' | 'subtitle' | 'opportunity_type' | 'capa_midias' | 'thumbnail_url' | 'ticket_min' | 'contato_whatsapp' | 'captacao_ate'> & {
    local?: Pick<LocalDaOportunidade, 'cidade' | 'uf' | 'endereco' | 'bairro' | 'latitude' | 'longitude' | 'empreendimento_nome' | 'empreendimento_codigo'> | null;
    landing?: LandingDaOportunidadeConfig | null;
    /** E2: os cartões dos pontos de lazer (só as áreas que algum ponto usa). */
    areas_de_lazer?: AreaDeLazer[];
    /** E3: as unidades que alguma célula de fachada usa, na situação de hoje (nunca comprador). */
    unidades_da_fachada?: UnidadeDaFachada[];
    /** Página de venda (F2): a cena do empreendimento, se publicada — ler com `paginaDeVendaPublica`. */
    pagina_de_venda?: unknown;
};

/** O recorte da versão publicada que a página mostra (régua, marcos, quantos meses, riscos, rótulo). */
export interface VersaoDaLanding {
    versao: { label: string };
    calculo: { indicadores: IndicadoresDaRegua & { vgv: number; lucroLiquido: number }; graficos: { marcos: MarcoDoEstudo[]; curvaS: { name: string }[] } } | null;
    relatorio: { riscos: ImovibRisk[] };
}

export type DadosDaLanding =
    | {
        estado: 'ativa';
        oportunidade: OportunidadeDaLanding;
        versao: VersaoDaLanding | null;
        /** Para quem o link foi gerado: preenche o formulário (editável — o link pode ser encaminhado). */
        destinatario: { nome: string; telefone: string | null } | null;
    }
    | { estado: 'encerrada'; oportunidade: { title: string; contato_whatsapp: string | null } };

export interface LinkDaLanding {
    id: string;
    token: string;
    opportunity_id: string;
    organization_id: string;
    investor_id: string | null;
    nome: string;
    telefone: string | null;
    ativo: boolean;
    expira_em: string;
    criado_em: string;
    /** E4: quantas vezes abriu (sem contar a equipe da organização) e quando foi a última. */
    aberturas: number;
    ultima_abertura: string | null;
}

type Resposta<T> = ({ valid: true } & T) | { valid: false; motivo?: string } | null;
type RespostaDaLanding = Resposta<
    | { estado: 'ativa'; oportunidade: OportunidadeDaLanding; versao?: VersaoDaLanding | null; destinatario?: { nome: string; telefone: string | null } | null }
    | { estado: 'encerrada'; oportunidade: { title: string; contato_whatsapp: string | null } }
>;

const LINK_COLS = 'id, token, opportunity_id, organization_id, investor_id, nome, telefone, ativo, expira_em, criado_em';
/** E4: contagem e última abertura no mesmo pedido (RLS das aberturas = a dos links: owner/admin). */
const ABERTURAS_COLS = 'aberturas:oportunidade_landing_acessos(count), ultimas:oportunidade_landing_acessos(aberto_em)';
type LinhaDoLink = Omit<LinkDaLanding, 'aberturas' | 'ultima_abertura'> & { aberturas?: unknown; ultimas?: unknown };
const linkDaLinha = ({ aberturas, ultimas, ...link }: LinhaDoLink): LinkDaLanding => ({ ...link, ...aberturasDaLinha({ aberturas, ultimas }) });
const VALIDADE_DO_LINK_MS = 90 * 24 * 60 * 60 * 1000;

function daResposta(data: unknown): DadosDaLanding | null {
    const res = data as RespostaDaLanding;
    if (!res?.valid) return null;
    if (res.estado === 'encerrada') return { estado: 'encerrada', oportunidade: res.oportunidade };
    return {
        estado: 'ativa',
        oportunidade: res.oportunidade,
        versao: res.versao ?? null,
        destinatario: res.destinatario ?? null,
    };
}

export const landingService = {
    /** O que a pessoa do link vê. Link inexistente, desligado ou vencido = null. */
    async ler(token: string): Promise<DadosDaLanding | null> {
        const { data, error } = await supabase.rpc('fn_landing_get', { p_token: token });
        if (error) throw error;
        return daResposta(data);
    },

    /** A mesma apresentação, aberta de dentro do Portal do Investidor (o token do portal fica na memória). */
    async lerPeloPortal(portalToken: string, opportunityId: string): Promise<DadosDaLanding | null> {
        const { data, error } = await supabase.rpc('fn_investor_portal_get_landing', { p_token: portalToken, p_opportunity_id: opportunityId });
        if (error) throw error;
        return daResposta(data);
    },

    /** "Tenho interesse" pelo link: um por telefone na oportunidade (o banco atualiza se a pessoa mandar de novo). */
    async registrarInteresse(token: string, { nome, telefone, valor }: { nome: string; telefone: string; valor: number }): Promise<void> {
        const { data, error } = await supabase.rpc('fn_landing_interesse', { p_token: token, p_nome: nome, p_telefone: telefone, p_valor: valor });
        if (error) throw error;
        const res = data as Resposta<{ id: string }>;
        if (!res?.valid) throw new Error((res && 'motivo' in res && res.motivo) || 'Não foi possível registrar seu interesse.');
    },

    // ── Gestor ──────────────────────────────────────────────────────────────

    /** Os links da oportunidade: ativos primeiro, o mais novo primeiro. */
    async listarLinks(opportunityId: string): Promise<LinkDaLanding[]> {
        const { data, error } = await supabase.from('oportunidade_landing_links').select(`${LINK_COLS}, ${ABERTURAS_COLS}`)
            .eq('opportunity_id', opportunityId)
            .order('ativo', { ascending: false })
            .order('criado_em', { ascending: false })
            .order('aberto_em', { referencedTable: 'ultimas', ascending: false })
            .limit(1, { referencedTable: 'ultimas' });
        if (error) throw error;
        return ((data ?? []) as unknown as LinhaDoLink[]).map(linkDaLinha);
    },

    /** Um link para uma pessoa. A organização sai da oportunidade (gatilho no banco), nunca daqui. */
    async criarLink(opportunityId: string, { nome, telefone, investorId }: { nome: string; telefone: string | null; investorId?: string | null }): Promise<LinkDaLanding> {
        const { data, error } = await supabase.from('oportunidade_landing_links')
            .insert({ opportunity_id: opportunityId, nome: nome.trim(), telefone: telefone?.trim() || null, investor_id: investorId ?? null })
            .select(LINK_COLS).single();
        if (error) throw error;
        return { ...(data as Omit<LinkDaLanding, 'aberturas' | 'ultima_abertura'>), aberturas: 0, ultima_abertura: null };
    },

    /** Desliga o link: quem tiver o endereço passa a ver "link indisponível". */
    async desligarLink(id: string): Promise<void> {
        const { error } = await supabase.from('oportunidade_landing_links')
            .update({ ativo: false, revogado_em: new Date().toISOString() }).eq('id', id);
        if (error) throw error;
    },

    /** Mais 90 dias a partir de agora (link vencido volta a abrir; link desligado continua desligado). */
    async renovarLink(id: string): Promise<void> {
        const { error } = await supabase.from('oportunidade_landing_links')
            .update({ expira_em: new Date(Date.now() + VALIDADE_DO_LINK_MS).toISOString() }).eq('id', id);
        if (error) throw error;
    },
};
