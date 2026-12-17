/**
 * PÁGINA DE VENDA — formato "Fachada que acende" (docs/planos/2026-12-15-pagina-de-venda.md, F0). Puro.
 *
 * Três imagens da MESMA câmera: a noite com os apartamentos apagados, a noite com eles acesos e, opcional, o dia. A
 * cena cruza dia → noite e, a cada parada, põe por cima o pedaço da unidade no render aceso. O pedaço é a célula da
 * grade da fachada — a mesma grade da landing E3 (`utils/landingFachada.ts`): 4 cantos, andares, unidades por andar.
 * Tudo que é posição fica em fração (0–1) da imagem inteira; a cena converte para pixels da imagem (a "régua").
 */

import { chaveDaTipologia } from '../espelhoPlantaDaTipologia';
import {
    celulasDaFachada, fachadaDaLanding, homografia, NOMES_DOS_CANTOS, ROTULO_DA_SITUACAO, rotuloDoAndar,
    type FachadaDaVista, type PontoXY, type SituacaoDaUnidade,
} from '../landingFachada';

export interface ImagemDaPagina {
    url: string;
    path: string | null;
    /** A mesma imagem em até 1920 px, para o celular (três imagens 4K decodificadas passam de 100 MB). */
    url_celular: string | null;
    path_celular: string | null;
}

export interface PaginaFachadaQueAcende {
    formato: 'FACHADA_QUE_ACENDE';
    versao: 1;
    publicada: boolean;
    /** O título da abertura; vazio = o nome do empreendimento. */
    titulo: string | null;
    imagens: { noite: ImagemDaPagina | null; acesa: ImagemDaPagina | null; dia: ImagemDaPagina | null };
    /** Tamanho, em pixels, das imagens grandes (as três são iguais). */
    largura: number | null;
    altura: number | null;
    fachadas: FachadaDaVista[];
    /** As unidades que param a rolagem com o cartão, na ordem em que acendem. */
    paradas: string[];
}

/** A unidade que a cena recebe do servidor: nunca comprador nem negociação. */
export interface UnidadeDaPagina {
    id: string;
    nome: string;
    tipologia: string | null;
    area_privativa: number | null;
    andar: number | null;
    quartos: number | null;
    suites: number | null;
    vagas: number | null;
    situacao: SituacaoDaUnidade;
    /** Preço de tabela — só de disponível com "Exibir preço" ligado (o servidor decide). */
    preco: number | null;
}

export interface PlantaDaPagina { tipologia_chave: string; imagem_url: string }

export const MAX_PARADAS_PADRAO = 8;

export function paginaVazia(): PaginaFachadaQueAcende {
    return {
        formato: 'FACHADA_QUE_ACENDE', versao: 1, publicada: false, titulo: null,
        imagens: { noite: null, acesa: null, dia: null }, largura: null, altura: null, fachadas: [], paradas: [],
    };
}

const objeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const positivo = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : null);

function imagemDaPagina(bruto: unknown): ImagemDaPagina | null {
    if (!objeto(bruto)) return null;
    const url = texto(bruto.url);
    if (!url) return null;
    return { url, path: texto(bruto.path) || null, url_celular: texto(bruto.url_celular) || null, path_celular: texto(bruto.path_celular) || null };
}

/** Os ids de unidade usados em alguma célula. */
export function idsDasCelulas(fachadas: readonly FachadaDaVista[]): Set<string> {
    const ids = new Set<string>();
    for (const f of fachadas) for (const linha of f.celulas) for (const id of linha) if (id) ids.add(id);
    return ids;
}

/**
 * A página gravada em `empreendimentos.pagina_de_venda`, lida com tolerância (jsonb antigo ou mexido à mão): formato
 * desconhecido = null; fachada sem torre some; parada repetida ou fora da grade some.
 */
export function paginaDeVendaDoEmpreendimento(bruto: unknown): PaginaFachadaQueAcende | null {
    if (!objeto(bruto) || bruto.formato !== 'FACHADA_QUE_ACENDE') return null;
    const imgs = objeto(bruto.imagens) ? bruto.imagens : {};
    const fachadas = (Array.isArray(bruto.fachadas) ? bruto.fachadas : [])
        .map(fachadaDaLanding)
        .filter((f): f is FachadaDaVista => f !== null);
    const naGrade = idsDasCelulas(fachadas);
    const paradas: string[] = [];
    for (const p of Array.isArray(bruto.paradas) ? bruto.paradas : []) {
        const id = texto(p);
        if (id && naGrade.has(id) && !paradas.includes(id)) paradas.push(id);
    }
    return {
        formato: 'FACHADA_QUE_ACENDE',
        versao: 1,
        publicada: bruto.publicada === true,
        titulo: texto(bruto.titulo) || null,
        imagens: { noite: imagemDaPagina(imgs.noite), acesa: imagemDaPagina(imgs.acesa), dia: imagemDaPagina(imgs.dia) },
        largura: positivo(bruto.largura),
        altura: positivo(bruto.altura),
        fachadas,
        paradas,
    };
}

const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const SITUACOES: readonly SituacaoDaUnidade[] = ['disponivel', 'reservada', 'vendida', 'indisponivel'];

/** O que os links públicos recebem (fn_pagina_de_venda_resposta, F2): a página publicada, as unidades e as plantas. */
export interface PaginaDeVendaPublica { pagina: PaginaFachadaQueAcende; unidades: UnidadeDaPagina[]; plantas: PlantaDaPagina[] }

/**
 * Leitura tolerante da chave `pagina_de_venda` dos dois links: null (não publicada, sem as duas imagens da noite ou
 * formato desconhecido) = a página segue sem a cena. Nunca derruba a página do link.
 */
export function paginaDeVendaPublica(bruto: unknown): PaginaDeVendaPublica | null {
    const pagina = paginaDeVendaDoEmpreendimento(bruto);
    if (!pagina || !pagina.publicada || !pagina.imagens.noite || !pagina.imagens.acesa || !objeto(bruto)) return null;
    const unidades: UnidadeDaPagina[] = [];
    for (const u of Array.isArray(bruto.unidades) ? bruto.unidades : []) {
        if (!objeto(u) || !texto(u.id)) continue;
        const situacao = SITUACOES.includes(u.situacao as SituacaoDaUnidade) ? (u.situacao as SituacaoDaUnidade) : 'indisponivel';
        unidades.push({
            id: texto(u.id), nome: texto(u.nome), tipologia: texto(u.tipologia) || null, area_privativa: numero(u.area_privativa),
            andar: numero(u.andar), quartos: numero(u.quartos), suites: numero(u.suites), vagas: numero(u.vagas),
            situacao, preco: situacao === 'disponivel' ? numero(u.preco) : null,
        });
    }
    const plantas: PlantaDaPagina[] = [];
    for (const pl of Array.isArray(bruto.plantas) ? bruto.plantas : []) {
        if (objeto(pl) && texto(pl.tipologia_chave) && texto(pl.imagem_url)) plantas.push({ tipologia_chave: texto(pl.tipologia_chave), imagem_url: texto(pl.imagem_url) });
    }
    return { pagina, unidades, plantas };
}

/** "1º andar · Tipo 3": o que vem acima do título da unidade no cartão e na ficha. */
export function sobreDaUnidade(u: Pick<UnidadeDaPagina, 'andar' | 'tipologia'>): string {
    return [u.andar != null ? rotuloDoAndar(u.andar) : null, u.tipologia].filter(Boolean).join(' · ');
}

/** "quartos, 1 suíte" — o texto ao lado do número de quartos (null = sem quartos no cadastro). */
export function textoDosQuartos(u: Pick<UnidadeDaPagina, 'quartos' | 'suites'>): string | null {
    if (u.quartos == null) return null;
    return `${u.quartos === 1 ? 'quarto' : 'quartos'}${u.suites ? `, ${u.suites} ${u.suites === 1 ? 'suíte' : 'suítes'}` : ''}`;
}

/** Por que a página ainda não pode ser publicada. null = pode. */
export function motivoDaPagina(p: PaginaFachadaQueAcende): string | null {
    if (!p.imagens.noite) return 'Envie a imagem da noite com os apartamentos apagados.';
    if (!p.imagens.acesa) return 'Envie a imagem da noite com os apartamentos acesos.';
    if (!p.largura || !p.altura) return 'Envie as imagens de novo: o tamanho delas não ficou gravado.';
    if (p.fachadas.length === 0) return 'Marque a fachada: a torre, os andares e os apartamentos por andar.';
    for (const [k, f] of p.fachadas.entries()) {
        const n = p.fachadas.length > 1 ? ` ${k + 1}` : '';
        if (!f.tower_id) return `Escolha a torre da fachada${n}.`;
        if (f.cantos.length < 4) return `Clique os 4 cantos da fachada${n}.`;
        if (!homografia(f.cantos)) return `Os cantos da fachada${n} se cruzam: clique na ordem ${NOMES_DOS_CANTOS.join(', ')}.`;
    }
    if (idsDasCelulas(p.fachadas).size === 0) return 'Nenhuma célula da fachada tem unidade.';
    if (p.paradas.length === 0) return 'Marque ao menos um apartamento para parar a rolagem.';
    return null;
}

/** As unidades da grade na ordem em que se lê um prédio: do andar de baixo para o de cima, da esquerda para a direita. */
export function unidadesDeBaixoParaCima(fachadas: readonly FachadaDaVista[]): string[] {
    const ids: string[] = [];
    for (const f of fachadas) {
        for (let l = f.celulas.length - 1; l >= 0; l--) {
            for (const id of f.celulas[l]) if (id && !ids.includes(id)) ids.push(id);
        }
    }
    return ids;
}

/** As paradas que já vêm marcadas: as disponíveis, de baixo para cima, até 8. */
export function paradasPadrao(fachadas: readonly FachadaDaVista[], disponivel: (id: string) => boolean, max = MAX_PARADAS_PADRAO): string[] {
    return unidadesDeBaixoParaCima(fachadas).filter(disponivel).slice(0, max);
}

// ── Roteiro da rolagem ───────────────────────────────────────────────────────────────────────────────────────────

/** Medidas em "telas" de rolagem (1 = a altura da janela). Calibrado na prova de 15/12 (6 paradas, 8,5 telas). */
export interface Roteiro {
    paradas: number;
    temDia: boolean;
    /** Quanto se rola do começo ao fim da cena. A seção tem `telas + 1` alturas de janela. */
    telas: number;
    aberturaAte: number;
    noiteDe: number;
    noiteAte: number;
    primeira: number;
    passo: number;
    fechoDe: number;
}

export function roteiro(paradas: number, temDia: boolean): Roteiro {
    const n = Math.max(0, Math.floor(paradas));
    const noiteDe = temDia ? 0.6 : 0;
    const noiteAte = temDia ? 1.6 : 0;
    const primeira = noiteAte + 0.25;
    const passo = 1;
    const fechoDe = primeira + n * passo;
    return { paradas: n, temDia, telas: fechoDe + 0.8, aberturaAte: 0.45, noiteDe, noiteAte, primeira, passo, fechoDe };
}

export interface EstadoDaCena {
    /** 0 = dia, 1 = noite. */
    noite: number;
    /** Quantas paradas já acenderam. */
    acesas: number;
    /** A parada com o cartão aberto; -1 = nenhuma. */
    ativa: number;
    abertura: boolean;
    /** O fim: todas as unidades da grade acesas, sem cartão de parada. */
    fecho: boolean;
    /** O mini-indicador das paradas (some na abertura e no fecho). */
    indicador: boolean;
}

const limitar = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const suave = (t: number) => { const x = limitar(t, 0, 1); return x * x * (3 - 2 * x); };

/** O estado da cena com a rolagem na fração `p` (0–1) da seção. */
export function estadoNaRolagem(r: Roteiro, p: number): EstadoDaCena {
    const t = limitar(Number.isFinite(p) ? p : 0, 0, 1) * r.telas;
    const noite = r.temDia ? suave((t - r.noiteDe) / (r.noiteAte - r.noiteDe)) : 1;
    let acesas = 0;
    for (let i = 0; i < r.paradas; i++) if (t >= r.primeira + i * r.passo) acesas = i + 1;
    const fecho = t >= r.fechoDe;
    return {
        noite,
        acesas,
        ativa: fecho ? -1 : acesas - 1,
        abertura: t <= r.aberturaAte,
        fecho,
        indicador: t >= r.noiteAte && !fecho && r.paradas > 0,
    };
}

// ── Câmera ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Que trecho da imagem cabe na tela: centro e largura, em pixels da imagem. */
export interface Camera { cx: number; cy: number; w: number }

const mistura = (a: number, b: number, t: number) => a + (b - a) * t;

/** Põe a câmera dentro da imagem, na proporção da tela (`aspecto` = largura / altura da tela). */
export function enquadrar(c: Camera, W: number, H: number, aspecto: number): Camera {
    const maior = Math.min(W, H * aspecto);
    const w = Math.min(c.w, maior);
    const h = w / aspecto;
    return { w, cx: limitar(c.cx, w / 2, W - w / 2), cy: limitar(c.cy, h / 2, H - h / 2) };
}

/**
 * A vista: o prédio inteiro (sem parada) ou aproximada da parada. No celular em pé a fachada ocupa a metade de cima
 * da tela e aproxima mais; no computador, aproxima pouco e o cartão fica ao lado.
 */
export function vistaDaParada(centro: PontoXY | null, W: number, H: number, aspecto: number, emPe: boolean): Camera {
    const maior = Math.min(W, H * aspecto);
    const cyGeral = emPe ? H * 0.463 : H / 2;
    if (!centro) return enquadrar({ cx: W / 2, cy: cyGeral, w: maior }, W, H, aspecto);
    return enquadrar(emPe
        ? { cx: mistura(W / 2, centro.x, 0.7), cy: mistura(cyGeral, centro.y, 0.7), w: Math.max(W * 0.406, maior * 0.8) }
        : { cx: mistura(W / 2, centro.x, 0.5), cy: mistura(H / 2, centro.y, 0.6), w: maior / 1.14 }, W, H, aspecto);
}

// ── As células em pixels ─────────────────────────────────────────────────────────────────────────────────────────

export interface CelulaNaImagem {
    unit_id: string;
    andar: number;
    /** O polígono da célula em pixels da imagem (SE, SD, ID, IE). */
    pontos: PontoXY[];
    centro: PontoXY;
    caixa: { x: number; y: number; w: number; h: number };
}

/** As células com unidade, em pixels da imagem `W`×`H`. Unidade em duas células fica com a primeira. */
export function celulasNaImagem(fachadas: readonly FachadaDaVista[], W: number, H: number): Map<string, CelulaNaImagem> {
    const out = new Map<string, CelulaNaImagem>();
    for (const f of fachadas) {
        for (const c of celulasDaFachada(f)) {
            if (!c.unit_id || out.has(c.unit_id)) continue;
            const pontos = c.pontos.map(p => ({ x: p.x * W, y: p.y * H }));
            const xs = pontos.map(p => p.x), ys = pontos.map(p => p.y);
            const x = Math.min(...xs), y = Math.min(...ys);
            out.set(c.unit_id, {
                unit_id: c.unit_id,
                andar: c.andar,
                pontos,
                centro: { x: xs.reduce((a, b) => a + b, 0) / 4, y: ys.reduce((a, b) => a + b, 0) / 4 },
                caixa: { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y },
            });
        }
    }
    return out;
}

// ── O cartão ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** "101" → "Apartamento 101"; um nome com letras fica como está ("Cobertura 1", "Loja 2"). */
export function tituloDaUnidade(nome: string): string {
    return /^\d[\d\s.-]*$/.test(nome.trim()) ? `Apartamento ${nome.trim()}` : nome.trim();
}

const ROTULO_MASCULINO: Record<SituacaoDaUnidade, string> = {
    disponivel: 'Disponível', reservada: 'Reservado', vendida: 'Vendido', indisponivel: 'Indisponível',
};

/** A situação concordando com o título do cartão: "Apartamento 102 · Vendido", "Cobertura 1 · Vendida". */
export function rotuloDaSituacao(u: Pick<UnidadeDaPagina, 'nome' | 'situacao'>): string {
    return tituloDaUnidade(u.nome).startsWith('Apartamento ') ? ROTULO_MASCULINO[u.situacao] : ROTULO_DA_SITUACAO[u.situacao];
}

export function plantaDaUnidade(u: Pick<UnidadeDaPagina, 'tipologia'>, plantas: readonly PlantaDaPagina[]): string | null {
    if (!u.tipologia) return null;
    const chave = chaveDaTipologia(u.tipologia);
    return plantas.find(p => p.tipologia_chave === chave)?.imagem_url ?? null;
}
