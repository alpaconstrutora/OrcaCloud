/**
 * LANDING DA OPORTUNIDADE — regras puras (E1, docs/planos/2026-12-04-oportunidade-landing-plano.md).
 *
 * A apresentação persuasiva de uma oportunidade, aberta só por link pessoal: `/apresentacao/<token>` para quem ainda
 * não é investidor, ou de dentro do Portal do Investidor (o token do portal nunca vai na URL). O banco decide o que sai
 * (supabase/migrations/aplicar_20271204200000_landing_da_oportunidade.sql); aqui só endereço, textos e travas.
 */
import { linkWhatsApp, numeroDoWhatsApp } from './linkWhatsApp';
import { fachadaDaLanding, motivoDaFachada, type FachadaDaVista } from './landingFachada';

/** Textos da landing que o gestor escreve na oportunidade (`investor_opportunities.landing`). */
export interface LandingDaOportunidadeConfig {
    /** As frases de impacto, uma por tela, na ordem. */
    frases?: string[];
    /** E2: as vistas da seção "Escolha a vista", na ordem. */
    vistas?: VistaDaLanding[];
}

/** E2: ponto de lazer marcado à mão sobre a vista — posição em fração (0–1) da imagem inteira, e a área comum. */
export interface PontoDeLazer {
    area_id: string;
    x: number;
    y: number;
}

/** E2: uma vista (render, vídeo opcional com o mesmo enquadramento) e os seus pontos de lazer. */
export interface VistaDaLanding {
    id: string;
    nome: string;
    imagem_url: string;
    video_url?: string | null;
    pontos: PontoDeLazer[];
    /** E3: as fachadas marcadas sobre esta vista (unidades acesas). */
    fachadas: FachadaDaVista[];
}

/**
 * E2: o cartão do ponto — a área LAZER de Empreendimento › Áreas comuns (fn_landing_resposta → areas_de_lazer).
 * Nome e descrição se editam só lá (decisão do usuário, 04/12: "opção 1").
 */
export interface AreaDeLazer {
    id: string;
    nome: string;
    descricao: string | null;
    area: number | null;
}

const objeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const fracao = (v: unknown): number | null => {
    const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : null;
};

function pontoDaLanding(bruto: unknown): PontoDeLazer | null {
    if (!objeto(bruto)) return null;
    const area_id = texto(bruto.area_id);
    const x = fracao(bruto.x);
    const y = fracao(bruto.y);
    return area_id && x != null && y != null ? { area_id, x, y } : null;
}

/**
 * As vistas gravadas em `landing.vistas`, lidas com tolerância (o jsonb é escrito pelo app, mas pode ser antigo ou
 * mexido à mão): sem imagem, a vista não existe; nome vazio vira "Vista N"; ponto inválido sai, fora de 0–1 é preso.
 */
export function vistasDaLanding(op: { landing?: unknown }): VistaDaLanding[] {
    const lista = objeto(op.landing) ? op.landing.vistas : null;
    if (!Array.isArray(lista)) return [];
    const vistas: VistaDaLanding[] = [];
    for (const bruto of lista) {
        if (!objeto(bruto)) continue;
        const imagem_url = texto(bruto.imagem_url);
        if (!imagem_url) continue;
        vistas.push({
            id: texto(bruto.id) || `vista-${vistas.length + 1}`,
            nome: texto(bruto.nome) || `Vista ${vistas.length + 1}`,
            imagem_url,
            video_url: texto(bruto.video_url) || null,
            pontos: (Array.isArray(bruto.pontos) ? bruto.pontos : []).map(pontoDaLanding).filter((p): p is PontoDeLazer => p != null),
            fachadas: (Array.isArray(bruto.fachadas) ? bruto.fachadas : []).map(fachadaDaLanding).filter((f): f is FachadaDaVista => f != null),
        });
    }
    return vistas;
}

/** Os pontos que têm cartão: a área chegou do servidor (apagada ou tirada do Lazer → o ponto some). */
export function pontosComArea(vista: VistaDaLanding, areas: readonly AreaDeLazer[]): { ponto: PontoDeLazer; area: AreaDeLazer }[] {
    return vista.pontos.flatMap(ponto => {
        const area = areas.find(a => a.id === ponto.area_id);
        return area ? [{ ponto, area }] : [];
    });
}

/** Por que as vistas do editor ainda não podem ser salvas. null = podem. */
export function motivoDasVistas(vistas: readonly VistaDaLanding[]): string | null {
    for (const [i, v] of vistas.entries()) {
        if (!texto(v.imagem_url)) return `Escolha a imagem da vista ${i + 1}.`;
        const nome = texto(v.nome) || `Vista ${i + 1}`;
        if (v.pontos.some(p => !texto(p.area_id))) return `Escolha a área de lazer de cada ponto da vista "${nome}".`;
        for (const [k, f] of (v.fachadas ?? []).entries()) {
            const motivo = motivoDaFachada(f, k + 1, nome);
            if (motivo) return motivo;
        }
    }
    return null;
}

/** `/apresentacao/<64 hex>` → o token; qualquer outra coisa → null. */
export function tokenDaLanding(pathname: string): string | null {
    const m = pathname.match(/^\/apresentacao\/([0-9a-f]{64})\/?$/i);
    return m ? m[1].toLowerCase() : null;
}

/** O endereço que o gestor manda. */
export const urlDaLanding = (token: string, origem: string = window.location.origin) => `${origem}/apresentacao/${token}`;

/** As frases escritas, sem as vazias; sem nenhuma, o subtítulo da oportunidade; sem ele, nenhuma. */
export function frasesDaLanding(op: { landing?: LandingDaOportunidadeConfig | null; subtitle?: string | null }): string[] {
    const frases = (op.landing?.frases ?? []).map(f => (f ?? '').trim()).filter(Boolean);
    if (frases.length) return frases;
    const sub = (op.subtitle ?? '').trim();
    return sub ? [sub] : [];
}

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Por que o "Tenho interesse" ainda não pode ir: sem valor, ou abaixo do ticket mínimo. null = pode.
 * Fonte única (04/12/2026): o card do Portal do Investidor usa a mesma regra.
 */
export function motivoDoValorDaLanding(valor: number | null | undefined, ticketMin: number | null | undefined): string | null {
    if (valor == null || !(Number(valor) > 0)) return 'Informe quanto você pretende investir.';
    if (ticketMin && Number(valor) < Number(ticketMin)) return `O ticket mínimo é ${reais(Number(ticketMin))}.`;
    return null;
}

/** Telefone com DDD (10 dígitos ou mais). null = pode. */
export function motivoDoTelefone(telefone: string): string | null {
    return (telefone ?? '').replace(/\D/g, '').length < 10 ? 'Informe um telefone com DDD.' : null;
}

/** O texto que já vai escrito na conversa do WhatsApp. */
export const mensagemDeInteresse = ({ nome, titulo, valor }: { nome: string; titulo: string; valor: number }) =>
    `Olá! Sou ${nome} e tenho interesse em "${titulo}", com aporte de ${reais(valor)}.`;

/** De onde veio o interesse, para o painel do gestor: "via link de <nome>"; null = não veio pela apresentação. */
export function origemDoInteresse(i: { landing_link_id?: string | null; link_da_landing?: { nome: string } | null }): string | null {
    if (!i.landing_link_id) return null;
    const nome = i.link_da_landing?.nome?.trim();
    return nome ? `via link de ${nome}` : 'via link da apresentação';
}

/** A conversa com o contato da captação; sem número cadastrado, não há para onde mandar (null). */
export function linkDoWhatsappDaLanding(contato: string | null | undefined, texto: string): string | null {
    return numeroDoWhatsApp(contato) ? linkWhatsApp(contato, texto) : null;
}

// ── E4: aberturas do link (docs/planos/2026-12-05-oportunidade-landing-e4-plano.md) ─────────────────────────────

/** Contagem e última abertura a partir do embed do PostgREST (`aberturas:…(count)`, `ultimas:…(aberto_em)` limit 1). */
export function aberturasDaLinha(row: { aberturas?: unknown; ultimas?: unknown }): { aberturas: number; ultima_abertura: string | null } {
    const contagem = Array.isArray(row.aberturas) ? (row.aberturas[0] as { count?: unknown } | undefined)?.count : undefined;
    const ultima = Array.isArray(row.ultimas) ? (row.ultimas[0] as { aberto_em?: unknown } | undefined)?.aberto_em : undefined;
    return {
        aberturas: typeof contagem === 'number' && Number.isFinite(contagem) ? contagem : 0,
        ultima_abertura: typeof ultima === 'string' ? ultima : null,
    };
}

/**
 * As aberturas em duas linhas: "Ainda não abriu" | "1 vez" | "36 vezes" e, embaixo, "última 05/12 11:46" (hora local; o ano
 * só aparece quando não é o ano corrente — o link vive 90 dias e pode ser renovado).
 */
export function partesDasAberturas(aberturas: number, ultima: string | null, agora: Date = new Date()): { vezes: string; ultima: string | null } {
    if (!(aberturas > 0)) return { vezes: 'Ainda não abriu', ultima: null };
    const vezes = aberturas === 1 ? '1 vez' : `${aberturas} vezes`;
    if (!ultima) return { vezes, ultima: null };
    const d = new Date(ultima);
    const data = d.toLocaleDateString('pt-BR', d.getFullYear() === agora.getFullYear() ? { day: '2-digit', month: '2-digit' } : undefined);
    const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return { vezes, ultima: `última ${data} ${hora}` };
}
