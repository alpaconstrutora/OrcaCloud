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

/**
 * Unidade do Empreendimento (Gestão de Unidades), já contada por tipologia e área: `fn_oportunidade_na_vitrine`
 * devolve assim para o investidor; o gestor lê as linhas (unidades = 1 cada).
 */
export interface UnidadeDoEmpreendimento {
    typology?: string | null;
    private_area?: number | string | null;
    is_vendavel?: boolean | null;
    unidades?: number | null;
}

/**
 * As tipologias do EMPREENDIMENTO (30/11/2026, "card Tipologias está faltando tipologias"): a versão congela os blocos
 * do estudo no dia em que foi publicada — a do Garden (16/11) não tinha as tipologias da Torre B, que o empreendimento
 * tem hoje (Tipo 1 a 11). O empreendimento é a fonte; a versão fica para quando ele ainda não tem unidade. Puro.
 */
export function tipologiasDasUnidades(unidades: readonly UnidadeDoEmpreendimento[] | null | undefined): TipologiaDaVersao[] {
    const porChave = new Map<string, TipologiaDaVersao>();
    for (const u of unidades ?? []) {
        if (u.is_vendavel === false) continue;
        const n = u.unidades == null ? 1 : Number(u.unidades) || 0;
        if (n <= 0) continue;
        const area = Number(u.private_area) > 0 ? Number(u.private_area) : null;
        const nome = nomeDaTipologia(u.typology);
        const chave = `${nome.toLowerCase()}|${area ?? ''}`;
        const t = porChave.get(chave) ?? { tipologia: nome, areaPrivativa: area, unidades: 0 };
        t.unidades += n;
        porChave.set(chave, t);
    }
    return ordenadas(porChave);
}
