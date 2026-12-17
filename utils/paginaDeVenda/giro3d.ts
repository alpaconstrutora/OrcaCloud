/**
 * PÁGINA DE VENDA "Prédio que gira", variante 3D (docs/planos/2026-12-17-predio-que-gira.md, P0). Puro.
 *
 * O prédio do Espelho de Vendas, pintado pela MESMA situação que a lista da página mostra (a regra dos links), e não
 * pelo status do estoque: lista e prédio nunca discordam.
 */

import type { SaleUnitStatus } from '../../lib/salesAnalysis';
import type { CenaDoEspelho, PrismaDoEspelho } from '../espelhoDeVendas3d';
import type { PaletaDoEspelho } from '../espelhoDeVendas3dMalha';
import type { SituacaoDaUnidade } from '../landingFachada';
import type { UnidadeDaPagina } from './fachadaQueAcende';

const STATUS_DA_SITUACAO: Record<SituacaoDaUnidade, SaleUnitStatus> = {
    disponivel: 'available', reservada: 'reserved', vendida: 'sold', indisponivel: 'other',
};

/** As cores da página (as mesmas dos selos da lista). */
export const PALETA_DA_PAGINA: PaletaDoEspelho = {
    available: { cor: '#10b981', rotulo: 'Disponível', plural: 'Disponíveis' },
    reserved: { cor: '#f59e0b', rotulo: 'Reservado', plural: 'Reservados' },
    sold: { cor: '#f43f5e', rotulo: 'Vendido', plural: 'Vendidos' },
    exchanged: { cor: '#f43f5e', rotulo: 'Vendido', plural: 'Vendidos' },
    other: { cor: '#94a3b8', rotulo: 'Indisponível', plural: 'Indisponíveis' },
};

/** A cena com o status de cada unidade trocado pela situação da página; unidade fora da lista vira piso neutro. */
export function cenaPelaSituacao(cena: CenaDoEspelho, unidades: readonly UnidadeDaPagina[]): CenaDoEspelho {
    const situacao = new Map(unidades.map(u => [u.id, u.situacao]));
    const pintar = (ps: PrismaDoEspelho[]) => ps.map(p => {
        if (!p.unitId) return p;
        const s = situacao.get(p.unitId);
        return s ? { ...p, status: STATUS_DA_SITUACAO[s] } : { ...p, unitId: null, rotulo: null, status: null };
    });
    const prismas = pintar(cena.prismas);
    return {
        ...cena,
        prismas,
        prismasSimplificados: cena.prismasSimplificados === cena.prismas ? prismas : pintar(cena.prismasSimplificados),
    };
}
