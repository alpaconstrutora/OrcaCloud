/**
 * Calendário de aportes do investidor — plano docs/planos/2026-11-29-portal-investidor-calendario-de-aportes.md
 * (item 32 do plano da captação). Decisão do usuário em 29/11/2026: "Seguir a curva (Recomendado)" — em cada mês o
 * investidor aporta a parte dele do capital novo que a obra exige, na proporção aporte ÷ exposição máxima.
 *
 *   necessidade(m) = max(0, pior acumulado negativo até m)
 *   capitalNovo(m) = necessidade(m) − necessidade(m−1)
 *   parcela(m)     = capitalNovo(m) × aporte ÷ exposicaoMaxima
 *
 * Mês em que a curva sobe (o projeto devolve caixa) não tem parcela. Centavos: cada parcela arredondada e o resíduo
 * na última, para a soma fechar no aporte. Puro.
 */

export interface MesDaCurva {
    /** "Mês 1" sem data-base, "jan/27" com ela (o nome que a versão congelou). */
    name: string;
    /** Caixa acumulado no fim do mês. */
    acc: number;
}

export interface ParcelaDoAporte {
    /** Mês do estudo (1 = primeiro). */
    mes: number;
    rotulo: string;
    valor: number;
}

const centavos = (v: number) => Math.round(v * 100) / 100;

export function calendarioDeAportes(curva: MesDaCurva[] | null | undefined, exposicaoMaxima: number | null | undefined, aporte: number): ParcelaDoAporte[] {
    const expo = Number(exposicaoMaxima);
    if (!curva?.length || !Number.isFinite(expo) || expo <= 0 || !Number.isFinite(aporte) || aporte <= 0) return [];
    const fracao = aporte / expo;
    const parcelas: ParcelaDoAporte[] = [];
    let necessidade = 0;
    curva.forEach((m, i) => {
        const agora = Math.max(necessidade, -(Number(m.acc) || 0));
        const novo = agora - necessidade;
        necessidade = agora;
        if (novo > 0) parcelas.push({ mes: i + 1, rotulo: m.name || `Mês ${i + 1}`, valor: centavos(novo * fracao) });
    });
    const semResiduo = parcelas.filter(p => p.valor > 0);
    if (!semResiduo.length) return [];
    // A necessidade final é a exposição máxima (a da versão); com a mesma curva, a soma é o aporte.
    const alvo = centavos(aporte * Math.min(1, necessidade / expo));
    const soma = centavos(semResiduo.reduce((a, p) => a + p.valor, 0));
    semResiduo[semResiduo.length - 1].valor = centavos(semResiduo[semResiduo.length - 1].valor + (alvo - soma));
    return semResiduo;
}
