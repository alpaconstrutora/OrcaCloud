/**
 * PÁGINA DE VENDA — formato "Prédio que gira" (docs/planos/2026-12-17-predio-que-gira.md, P0). Puro.
 *
 * A casca comum às três variantes (vistas fixas, vídeo 360°, 3D): o painel com a lista de unidades e os filtros, a
 * ficha e o resumo. O "palco" (o que gira) muda por variante; ele recebe daqui quem está fora do filtro.
 */

import type { SituacaoDaUnidade } from '../landingFachada';
import type { UnidadeDaPagina } from './fachadaQueAcende';

export const ORDEM_DAS_SITUACOES: readonly SituacaoDaUnidade[] = ['disponivel', 'reservada', 'vendida', 'indisponivel'];

/** No plural, concordando com "apartamentos" (o título da unidade é "Apartamento 101"). */
export const PLURAL_DA_SITUACAO: Record<SituacaoDaUnidade, string> = {
    disponivel: 'Disponíveis', reservada: 'Reservados', vendida: 'Vendidos', indisponivel: 'Indisponíveis',
};

export interface FiltroDoGiro {
    situacao: SituacaoDaUnidade | null;
    tipologia: string | null;
    quartos: number | null;
}

export const FILTRO_VAZIO: FiltroDoGiro = { situacao: null, tipologia: null, quartos: null };

export const filtroAtivo = (f: FiltroDoGiro) => f.situacao !== null || f.tipologia !== null || f.quartos !== null;

const porNome = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });

export interface OpcoesDoFiltro {
    contagem: Record<SituacaoDaUnidade, number>;
    tipologias: string[];
    quartos: number[];
}

/** O que oferecer nos filtros: só a situação que existe, e tipologia/quartos só quando há mais de um valor. */
export function opcoesDoFiltro(unidades: readonly UnidadeDaPagina[]): OpcoesDoFiltro {
    const contagem: Record<SituacaoDaUnidade, number> = { disponivel: 0, reservada: 0, vendida: 0, indisponivel: 0 };
    const tipologias = new Set<string>();
    const quartos = new Set<number>();
    for (const u of unidades) {
        contagem[u.situacao]++;
        if (u.tipologia) tipologias.add(u.tipologia);
        if (u.quartos != null) quartos.add(u.quartos);
    }
    return {
        contagem,
        tipologias: tipologias.size > 1 ? [...tipologias].sort(porNome) : [],
        quartos: quartos.size > 1 ? [...quartos].sort((a, b) => a - b) : [],
    };
}

export function passaNoFiltro(u: UnidadeDaPagina, f: FiltroDoGiro): boolean {
    return (f.situacao === null || u.situacao === f.situacao)
        && (f.tipologia === null || u.tipologia === f.tipologia)
        && (f.quartos === null || u.quartos === f.quartos);
}

/** A ordem da lista: como o prédio, do andar de cima para o de baixo; no andar, pelo número. */
export function unidadesNaOrdemDaLista(unidades: readonly UnidadeDaPagina[]): UnidadeDaPagina[] {
    return [...unidades].sort((a, b) => {
        if (a.andar !== b.andar) return a.andar == null ? 1 : b.andar == null ? -1 : b.andar - a.andar;
        return porNome(a.nome, b.nome);
    });
}

/** Os ids que o palco esmaece (fora do filtro). Vazio quando não há filtro. */
export function foraDoFiltro(unidades: readonly UnidadeDaPagina[], f: FiltroDoGiro): Set<string> {
    if (!filtroAtivo(f)) return new Set();
    return new Set(unidades.filter(u => !passaNoFiltro(u, f)).map(u => u.id));
}

/** "12 disponíveis de 64" — o que se lê no topo do painel. */
export function resumoDoGiro(unidades: readonly UnidadeDaPagina[]): string {
    const livres = unidades.filter(u => u.situacao === 'disponivel').length;
    const total = unidades.length;
    if (total === 0) return 'Nenhuma unidade';
    return `${livres} ${livres === 1 ? 'disponível' : 'disponíveis'} de ${total}`;
}
