/**
 * Orçamento por etapa congelado na versão — plano docs/planos/2026-11-29-portal-investidor-premissas-orcamento-fluxo.md
 * (item 33 do plano da captação). A aba CAPEX soma por categoria o valor de cada rubrica NO CÁLCULO
 * (`capexValorPorRubrica` do motor); aqui é a mesma soma, mais o terreno e o custo direto da obra, para o investidor
 * ver de onde vem o custo total. Puro: o congelamento passa os números do motor.
 */

export interface EtapaDoOrcamento {
    etapa: string;
    valor: number;
}

interface RubricaDoOrcamento {
    id: string;
    category?: string | null;
}

/** "3. Construção (Adicional)" → "Construção (Adicional)". */
const semNumero = (c: string) => c.replace(/^\s*\d+\s*[.)-]\s*/, '').trim() || c;

export function orcamentoPorEtapa(
    rubricas: RubricaDoOrcamento[],
    valorPorRubrica: Record<string, number>,
    custoDoTerreno: number,
    custoDaObra: number,
): EtapaDoOrcamento[] {
    const porCategoria = new Map<string, number>();
    for (const r of rubricas) {
        const v = Number(valorPorRubrica[r.id]) || 0;
        if (!v) continue;
        const cat = (r.category || 'Outros').trim();
        porCategoria.set(cat, (porCategoria.get(cat) ?? 0) + v);
    }
    // "10. Pós-obra" depois de "9. Contingência" (a mesma ordem da aba CAPEX).
    const categorias = [...porCategoria.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
    const ehTerreno = (c: string) => /^\s*1\s*[.)-]/.test(c) || /^terreno$/i.test(semNumero(c));
    const terreno = (Number(custoDoTerreno) || 0) + categorias.filter(ehTerreno).reduce((a, c) => a + porCategoria.get(c)!, 0);
    const etapas: EtapaDoOrcamento[] = [
        { etapa: 'Terreno', valor: terreno },
        { etapa: 'Obra (custo direto)', valor: Number(custoDaObra) || 0 },
        ...categorias.filter(c => !ehTerreno(c)).map(c => ({ etapa: semNumero(c), valor: porCategoria.get(c)! })),
    ];
    return etapas.filter(e => e.valor > 0);
}
