/**
 * Quadro de tipologias da versão publicada — plano docs/planos/2026-11-29-portal-investidor-produto-e-quem-constroi.md
 * (item 34 do plano da captação), item 1. Lido dos blocos CONGELADOS na versão (`study.blocks[].units`): só as
 * vendáveis com área privativa; a mesma tipologia em torres diferentes soma as unidades. Puro.
 */

interface UnidadeDoBloco {
    name?: string | null;
    private_area?: number | null;
    quantity?: number | null;
    pavimentos?: number | null;
    is_vendavel?: boolean | null;
}

export interface TipologiaDaVersao {
    tipologia: string;
    areaPrivativa: number;
    unidades: number;
}

export function tipologiasDaVersao(blocos: { units?: UnidadeDoBloco[] | null }[] | null | undefined): TipologiaDaVersao[] {
    const porChave = new Map<string, TipologiaDaVersao>();
    for (const b of blocos ?? []) {
        for (const u of b.units ?? []) {
            const area = Number(u.private_area) || 0;
            const n = (Number(u.quantity) || 0) * (Number(u.pavimentos) || 1);
            if (u.is_vendavel === false || area <= 0 || n <= 0) continue;
            // "Sem tipologia" é o padrão do estudo para unidade sem tipologia escolhida: o investidor lê o que é.
            const bruto = (u.name ?? '').trim();
            const nome = !bruto || /^sem tipologia$/i.test(bruto) ? 'Tipologia não definida' : bruto;
            const chave = `${nome}|${area}`;
            const t = porChave.get(chave) ?? { tipologia: nome, areaPrivativa: area, unidades: 0 };
            t.unidades += n;
            porChave.set(chave, t);
        }
    }
    return [...porChave.values()].sort((a, b) => a.tipologia.localeCompare(b.tipologia, 'pt-BR', { numeric: true }));
}
