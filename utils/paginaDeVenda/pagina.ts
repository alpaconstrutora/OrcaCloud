/**
 * PÁGINA DE VENDA — o que vale para qualquer formato (docs/planos/2026-12-15-pagina-de-venda.md e
 * 2026-12-17-predio-que-gira.md): a leitura da coluna `empreendimentos.pagina_de_venda`, o motivo de não publicar, as
 * imagens que a página usa e a leitura da chave `pagina_de_venda` dos dois links. Puro.
 */

import type { SituacaoDaUnidade } from '../landingFachada';
import {
    idsDasCelulas, motivoDaPagina, paginaDeVendaDoEmpreendimento, paginaVazia,
    type ImagemDaPagina, type PaginaFachadaQueAcende, type PlantaDaPagina, type UnidadeDaPagina,
} from './fachadaQueAcende';
import type { FormatoDaPagina } from './formatos';
import {
    idsDasVistas, motivoDaPaginaGiroVistas, paginaGiroVistasDoBruto, paginaGiroVistasVazia, type PaginaGiroVistas,
} from './giroVistas';

export type PaginaDeVenda = PaginaFachadaQueAcende | PaginaGiroVistas;

/** A página gravada, no formato dela; null = sem página ou formato desconhecido. */
export function lerPaginaDeVenda(bruto: unknown): PaginaDeVenda | null {
    return paginaDeVendaDoEmpreendimento(bruto) ?? paginaGiroVistasDoBruto(bruto);
}

export function paginaVaziaDoFormato(formato: FormatoDaPagina): PaginaDeVenda {
    return formato === 'GIRO_VISTAS' ? paginaGiroVistasVazia() : paginaVazia();
}

/** Por que a página ainda não pode ser publicada. null = pode. */
export function motivoDaPaginaDeVenda(p: PaginaDeVenda): string | null {
    return p.formato === 'GIRO_VISTAS' ? motivoDaPaginaGiroVistas(p) : motivoDaPagina(p);
}

/** As imagens que a página usa (para apagar do bucket o que saiu dela). */
export function imagensDaPaginaDeVenda(p: PaginaDeVenda | null): ImagemDaPagina[] {
    if (!p) return [];
    if (p.formato === 'GIRO_VISTAS') return p.vistas.map(v => v.imagem);
    return [p.imagens.noite, p.imagens.acesa, p.imagens.dia].filter((i): i is ImagemDaPagina => i !== null);
}

/** As unidades que aparecem na página (as células de todas as fachadas). */
export function idsDaPaginaDeVenda(p: PaginaDeVenda): Set<string> {
    return p.formato === 'GIRO_VISTAS' ? idsDasVistas(p.vistas) : idsDasCelulas(p.fachadas);
}

const objeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const SITUACOES: readonly SituacaoDaUnidade[] = ['disponivel', 'reservada', 'vendida', 'indisponivel'];

/** O que os links públicos recebem (fn_pagina_de_venda_resposta): a página publicada, as unidades e as plantas. */
export interface PaginaDeVendaPublica { pagina: PaginaDeVenda; unidades: UnidadeDaPagina[]; plantas: PlantaDaPagina[] }

/** A página tem o mínimo para se desenhar no link (as imagens de que a cena depende). */
function desenhavel(p: PaginaDeVenda): boolean {
    return p.formato === 'GIRO_VISTAS' ? p.vistas.length > 0 : !!p.imagens.noite && !!p.imagens.acesa;
}

/**
 * Leitura tolerante da chave `pagina_de_venda` dos dois links: null (não publicada, sem as imagens de que a cena
 * depende ou formato desconhecido) = a página segue sem a cena. Nunca derruba a página do link.
 */
export function paginaDeVendaPublica(bruto: unknown): PaginaDeVendaPublica | null {
    const pagina = lerPaginaDeVenda(bruto);
    if (!pagina || !pagina.publicada || !desenhavel(pagina) || !objeto(bruto)) return null;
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
