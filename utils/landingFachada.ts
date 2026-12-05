/**
 * LANDING DA OPORTUNIDADE E3 — fachadas (docs/planos/2026-12-05-oportunidade-landing-e3-plano.md, Task 2).
 *
 * Sobre o render de uma fachada, o gestor clica os 4 cantos e informa a torre, a faixa de andares e as unidades por
 * andar; o app divide a fachada em perspectiva (homografia do quadrado unitário para o quadrilátero) e liga cada
 * célula a uma unidade do Empreendimento. A grade de unit_id é gravada explícita em `landing.vistas[].fachadas[]`: o
 * que o editor mostra é o que a landing mostra. Tudo em fração (0–1) da imagem inteira, como os pontos de lazer.
 */

export interface PontoXY { x: number; y: number }

export interface FachadaDaVista {
    id: string;
    tower_id: string;
    /** 0–4 cantos, na ordem superior esquerdo, superior direito, inferior direito, inferior esquerdo. */
    cantos: PontoXY[];
    andar_de: number;
    andar_ate: number;
    colunas: number;
    /** Linha 0 = `andar_ate` (o de cima); cada linha com `colunas` posições (unit_id ou null = vazia). */
    celulas: (string | null)[][];
}

export type SituacaoDaUnidade = 'disponivel' | 'reservada' | 'vendida' | 'indisponivel';

/** A unidade que a landing recebe (fn_landing_resposta → unidades_da_fachada): nunca comprador nem negociação. */
export interface UnidadeDaFachada {
    id: string;
    nome: string;
    tipologia: string | null;
    area_privativa: number | null;
    andar: number | null;
    situacao: SituacaoDaUnidade;
    /** Preço de tabela — só de disponível com "Exibir preço" ligado (o servidor decide). */
    preco: number | null;
}

/** O que o editor precisa de cada unidade para montar a grade pela ordem. */
export interface UnidadeDoEditor { id: string; name: string; floor: number | null; sort_order: number | null }

export interface CelulaDaFachada { linha: number; coluna: number; andar: number; unit_id: string | null; pontos: PontoXY[] }

export const ROTULO_DA_SITUACAO: Record<SituacaoDaUnidade, string> = {
    disponivel: 'Disponível',
    reservada: 'Reservada',
    vendida: 'Vendida',
    indisponivel: 'Indisponível',
};

export const NOMES_DOS_CANTOS = ['superior esquerdo', 'superior direito', 'inferior direito', 'inferior esquerdo'] as const;

const MAX_COLUNAS = 20;
export const MAX_ANDARES = 200;
const EPS = 1e-9;

/**
 * Homografia do quadrado unitário (u, v) para o quadrilátero dos 4 cantos (forma fechada de Heckbert). null quando
 * faltam cantos ou o quadrilátero se cruza/degenera (w ≤ 0 em algum canto do quadrado ⇒ a reta do infinito passa
 * dentro dele; w é linear, então positivo nos 4 cantos é positivo no quadrado todo).
 */
export function homografia(cantos: readonly PontoXY[]): ((u: number, v: number) => PontoXY) | null {
    if (cantos.length !== 4 || cantos.some(c => !Number.isFinite(c?.x) || !Number.isFinite(c?.y))) return null;
    const [{ x: x0, y: y0 }, { x: x1, y: y1 }, { x: x2, y: y2 }, { x: x3, y: y3 }] = cantos;
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    let a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number;
    if (Math.abs(dx3) < EPS && Math.abs(dy3) < EPS) {
        g = 0; h = 0;
        a = x1 - x0; b = x2 - x1; c = x0;
        d = y1 - y0; e = y2 - y1; f = y0;
    } else {
        const den = dx1 * dy2 - dx2 * dy1;
        if (Math.abs(den) < EPS) return null;
        g = (dx3 * dy2 - dx2 * dy3) / den;
        h = (dx1 * dy3 - dx3 * dy1) / den;
        a = x1 - x0 + g * x1; b = x3 - x0 + h * x3; c = x0;
        d = y1 - y0 + g * y1; e = y3 - y0 + h * y3; f = y0;
    }
    if ([1, 1 + g, 1 + h, 1 + g + h].some(w => w <= EPS)) return null;
    // Área nula (três cantos alinhados no caso afim) também degenera.
    if (Math.abs(a * e - b * d) < EPS) return null;
    return (u, v) => {
        const w = g * u + h * v + 1;
        return { x: (a * u + b * v + c) / w, y: (d * u + e * v + f) / w };
    };
}

/** As células da fachada, de cima para baixo e da esquerda para a direita. [] sem 4 cantos válidos. */
export function celulasDaFachada(f: FachadaDaVista): CelulaDaFachada[] {
    const map = homografia(f.cantos);
    if (!map) return [];
    const linhas = f.celulas.length;
    const colunas = f.colunas;
    if (!(linhas > 0) || !(colunas > 0)) return [];
    const out: CelulaDaFachada[] = [];
    for (let l = 0; l < linhas; l++) {
        for (let k = 0; k < colunas; k++) {
            const u0 = k / colunas, u1 = (k + 1) / colunas, v0 = l / linhas, v1 = (l + 1) / linhas;
            out.push({
                linha: l, coluna: k, andar: f.andar_ate - l, unit_id: f.celulas[l]?.[k] ?? null,
                pontos: [map(u0, v0), map(u1, v0), map(u1, v1), map(u0, v1)],
            });
        }
    }
    return out;
}

const comparar = (a: UnidadeDoEditor, b: UnidadeDoEditor) =>
    (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name, 'pt-BR', { numeric: true });

/**
 * A grade pela ordem: cada andar (de cima para baixo) com as unidades na ordem do cadastro e, no empate, do nome; as
 * primeiras `colunas`. A mesma regra para todo modo de `ordem_das_unidades_na_planta` (decisão aprovada 05/12) — a
 * troca de células cobre o que a ordem errar.
 */
export function celulasPelaOrdem(unidades: readonly UnidadeDoEditor[], andar_de: number, andar_ate: number, colunas: number): (string | null)[][] {
    const grade: (string | null)[][] = [];
    for (let andar = andar_ate; andar >= andar_de; andar--) {
        const doAndar = unidades.filter(u => u.floor === andar).sort(comparar);
        grade.push(Array.from({ length: colunas }, (_, k) => doAndar[k]?.id ?? null));
    }
    return grade;
}

/** Troca duas células; devolve grade nova. */
export function trocarCelulas(celulas: (string | null)[][], a: { linha: number; coluna: number }, b: { linha: number; coluna: number }): (string | null)[][] {
    const nova = celulas.map(l => [...l]);
    const va = nova[a.linha]?.[a.coluna] ?? null;
    const vb = nova[b.linha]?.[b.coluna] ?? null;
    if (nova[a.linha] && a.coluna < nova[a.linha].length) nova[a.linha][a.coluna] = vb;
    if (nova[b.linha] && b.coluna < nova[b.linha].length) nova[b.linha][b.coluna] = va;
    return nova;
}

const objeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const inteiro = (v: unknown): number | null => {
    const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
    return Number.isFinite(n) ? Math.round(n) : null;
};
const fracao = (v: unknown): number | null => {
    const n = typeof v === 'number' ? v : NaN;
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : null;
};

/**
 * Uma fachada gravada, lida com tolerância (jsonb antigo ou mexido à mão): sem torre não existe; colunas 1–20; andares
 * trocados se invertem; no máximo 200 andares (a partir do de cima); a grade sai sempre do tamanho certo.
 */
export function fachadaDaLanding(bruto: unknown): FachadaDaVista | null {
    if (!objeto(bruto)) return null;
    const tower_id = texto(bruto.tower_id);
    if (!tower_id) return null;
    const cantos: PontoXY[] = [];
    for (const c of Array.isArray(bruto.cantos) ? bruto.cantos : []) {
        if (cantos.length === 4) break;
        if (!objeto(c)) continue;
        const x = fracao(c.x), y = fracao(c.y);
        if (x != null && y != null) cantos.push({ x, y });
    }
    let de = inteiro(bruto.andar_de) ?? 0;
    let ate = inteiro(bruto.andar_ate) ?? de;
    if (de > ate) [de, ate] = [ate, de];
    if (ate - de + 1 > MAX_ANDARES) de = ate - MAX_ANDARES + 1;
    const colunas = Math.min(MAX_COLUNAS, Math.max(1, inteiro(bruto.colunas) ?? 1));
    const brutas = Array.isArray(bruto.celulas) ? bruto.celulas : [];
    const celulas = Array.from({ length: ate - de + 1 }, (_, l) => {
        const linha = Array.isArray(brutas[l]) ? brutas[l] as unknown[] : [];
        return Array.from({ length: colunas }, (_, k) => texto(linha[k]) || null);
    });
    return { id: texto(bruto.id) || crypto.randomUUID(), tower_id, cantos, andar_de: de, andar_ate: ate, colunas, celulas };
}

/** Por que a fachada ainda não pode ser salva. null = pode. */
export function motivoDaFachada(f: FachadaDaVista, n: number, nomeDaVista: string): string | null {
    const onde = `da fachada ${n} da vista "${nomeDaVista}"`;
    if (!texto(f.tower_id)) return `Escolha a torre ${onde}.`;
    if (f.andar_de > f.andar_ate) return `"Do andar" está acima de "Até o andar" ${onde.replace(/^da /, 'na ')}.`;
    if (f.andar_ate - f.andar_de + 1 > MAX_ANDARES) return `No máximo ${MAX_ANDARES} andares por fachada.`;
    if (f.cantos.length < 4) return `Clique os 4 cantos ${onde}.`;
    if (!homografia(f.cantos)) return `Os cantos ${onde} se cruzam: clique na ordem ${NOMES_DOS_CANTOS.join(', ')}.`;
    return null;
}

/** 0 → Térreo; 3 → 3º andar; -1 → 1º subsolo. */
export function rotuloDoAndar(andar: number): string {
    if (andar === 0) return 'Térreo';
    return andar > 0 ? `${andar}º andar` : `${-andar}º subsolo`;
}
