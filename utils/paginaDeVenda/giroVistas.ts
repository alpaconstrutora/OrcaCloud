/**
 * PÁGINA DE VENDA — "Prédio que gira", variante VISTAS FIXAS (docs/planos/2026-12-17-predio-que-gira.md, P1). Puro.
 *
 * De 2 a 8 imagens do prédio, de ângulos diferentes; em cada uma o gestor marca as fachadas que aparecem (o mesmo
 * editor da landing E3: torre, andares, apartamentos por andar e os 4 cantos). A página troca de vista como quem dá a
 * volta no prédio, com as unidades pintadas pela situação sobre a imagem. Posições em fração (0–1) da imagem.
 */

import { celulasDaFachada, fachadaDaLanding, motivoDaFachada, type FachadaDaVista } from '../landingFachada';
import { idsDasCelulas, imagemDaPagina, type ImagemDaPagina } from './fachadaQueAcende';

export const MIN_VISTAS = 2;
export const MAX_VISTAS = 8;

export interface VistaDoGiro {
    id: string;
    /** "Frente", "Esquina da praça"… vazio = "Vista N". */
    nome: string | null;
    imagem: ImagemDaPagina;
    /** Tamanho, em pixels, da imagem grande (cada vista tem o seu). */
    largura: number | null;
    altura: number | null;
    fachadas: FachadaDaVista[];
}

export interface PaginaGiroVistas {
    formato: 'GIRO_VISTAS';
    versao: 1;
    publicada: boolean;
    titulo: string | null;
    vistas: VistaDoGiro[];
}

export function paginaGiroVistasVazia(): PaginaGiroVistas {
    return { formato: 'GIRO_VISTAS', versao: 1, publicada: false, titulo: null, vistas: [] };
}

const objeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const positivo = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : null);

/** "Frente" ou, sem nome, "Vista 2". */
export const nomeDaVista = (v: Pick<VistaDoGiro, 'nome'>, i: number) => v.nome || `Vista ${i + 1}`;

/**
 * A página gravada (ou a resposta dos links), lida com tolerância: formato desconhecido = null; vista sem imagem some;
 * fachada sem torre some; no máximo 8 vistas.
 */
export function paginaGiroVistasDoBruto(bruto: unknown): PaginaGiroVistas | null {
    if (!objeto(bruto) || bruto.formato !== 'GIRO_VISTAS') return null;
    const vistas: VistaDoGiro[] = [];
    for (const v of Array.isArray(bruto.vistas) ? bruto.vistas : []) {
        if (vistas.length === MAX_VISTAS) break;
        if (!objeto(v)) continue;
        const imagem = imagemDaPagina(v.imagem);
        if (!imagem) continue;
        vistas.push({
            id: texto(v.id) || crypto.randomUUID(),
            nome: texto(v.nome) || null,
            imagem,
            largura: positivo(v.largura),
            altura: positivo(v.altura),
            fachadas: (Array.isArray(v.fachadas) ? v.fachadas : []).map(fachadaDaLanding).filter((f): f is FachadaDaVista => f !== null),
        });
    }
    return { formato: 'GIRO_VISTAS', versao: 1, publicada: bruto.publicada === true, titulo: texto(bruto.titulo) || null, vistas };
}

/** As unidades que aparecem em alguma vista. */
export function idsDasVistas(vistas: readonly VistaDoGiro[]): Set<string> {
    return idsDasCelulas(vistas.flatMap(v => v.fachadas));
}

/** Por que a página ainda não pode ser publicada. null = pode. */
export function motivoDaPaginaGiroVistas(p: PaginaGiroVistas): string | null {
    if (p.vistas.length < MIN_VISTAS) {
        return `Envie ao menos ${MIN_VISTAS} imagens do prédio, de ângulos diferentes (${p.vistas.length === 1 ? 'falta 1' : `faltam ${MIN_VISTAS - p.vistas.length}`}).`;
    }
    for (const [i, v] of p.vistas.entries()) {
        const nome = nomeDaVista(v, i);
        if (!v.largura || !v.altura) return `Envie de novo a imagem da vista "${nome}": o tamanho dela não ficou gravado.`;
        if (v.fachadas.length === 0) return `Marque a fachada da vista "${nome}": a torre, os andares e os apartamentos por andar.`;
        for (const [k, f] of v.fachadas.entries()) {
            const motivo = motivoDaFachada(f, k + 1, nome);
            if (motivo) return motivo;
        }
    }
    if (idsDasVistas(p.vistas).size === 0) return 'Nenhuma célula das fachadas tem unidade.';
    return null;
}

/** Área (em pixels da imagem, ou em fração sem o tamanho) do maior pedaço da unidade numa vista; 0 = não aparece. */
function areaNaVista(v: VistaDoGiro, id: string): number {
    const lx = v.largura ?? 1, ly = v.altura ?? 1;
    let maior = 0;
    for (const f of v.fachadas) {
        for (const c of celulasDaFachada(f)) {
            if (c.unit_id !== id) continue;
            let a = 0;
            for (let k = 0; k < c.pontos.length; k++) {
                const p = c.pontos[k], q = c.pontos[(k + 1) % c.pontos.length];
                a += p.x * lx * q.y * ly - q.x * lx * p.y * ly;
            }
            maior = Math.max(maior, Math.abs(a) / 2);
        }
    }
    return maior;
}

/**
 * A vista para onde girar ao escolher a unidade na lista: a de agora, se ela aparece nela; senão a vista em que ela
 * aparece maior. null = não aparece em nenhuma (continua onde está).
 */
export function vistaQueMostra(vistas: readonly VistaDoGiro[], id: string, atual: number): number | null {
    if (vistas[atual] && areaNaVista(vistas[atual], id) > 0) return atual;
    let melhor: number | null = null, maior = 0;
    vistas.forEach((v, i) => {
        const a = areaNaVista(v, id);
        if (a > maior) { maior = a; melhor = i; }
    });
    return melhor;
}
