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
    /** null = unidade do empreendimento ainda sem área privativa (a tipologia aparece, sem o m²). */
    areaPrivativa: number | null;
    unidades: number;
}

/** "Sem tipologia" é o padrão do estudo para unidade sem tipologia escolhida: o investidor lê o que é. */
function nomeDaTipologia(bruto: string | null | undefined): string {
    const nome = (bruto ?? '').trim();
    return !nome || /^sem tipologia$/i.test(nome) ? 'Tipologia não definida' : nome;
}

function ordenadas(m: Map<string, TipologiaDaVersao>): TipologiaDaVersao[] {
    return [...m.values()].sort((a, b) => a.tipologia.localeCompare(b.tipologia, 'pt-BR', { numeric: true }) || (a.areaPrivativa ?? 0) - (b.areaPrivativa ?? 0));
}

export function tipologiasDaVersao(blocos: { units?: UnidadeDoBloco[] | null }[] | null | undefined): TipologiaDaVersao[] {
    const porChave = new Map<string, TipologiaDaVersao>();
    for (const b of blocos ?? []) {
        for (const u of b.units ?? []) {
            const area = Number(u.private_area) || 0;
            const n = (Number(u.quantity) || 0) * (Number(u.pavimentos) || 1);
            if (u.is_vendavel === false || area <= 0 || n <= 0) continue;
            const nome = nomeDaTipologia(u.name);
            const chave = `${nome}|${area}`;
            const t = porChave.get(chave) ?? { tipologia: nome, areaPrivativa: area, unidades: 0 };
            t.unidades += n;
            porChave.set(chave, t);
        }
    }
    return ordenadas(porChave);
}
