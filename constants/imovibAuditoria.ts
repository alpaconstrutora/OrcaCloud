/**
 * Limites da Auditoria do estudo (plano docs/planos/2026-12-01-imovib-auditoria-e-alvo.md, Entrega 1).
 * Um lugar só: a regra (utils/imovibAuditoria.ts) nunca escreve número solto.
 *
 * São faixas de ALERTA, não de reprovação: fora delas o auditor pede para conferir; quem decide é a pessoa.
 */
export const LIMITES_DA_AUDITORIA = {
    /** Preço/m² do estudo × média dos comparáveis (`posicaoDoPreco`): acima ou abaixo disto, conferir. */
    precoVersusComparaveisPct: 15,
    /**
     * Custo/m² de obra × CUB do padrão com o acréscimo de 25% (o "Usar CUB + 25%" do Orçamento): fora de
     * ±25% em volta dessa referência, conferir. Abaixo do CUB puro é o caso que mais engana o VPL.
     */
    custoVersusCubPct: 25,
    /** Velocidade de vendas da curva × VSO de referência (comparáveis, senão a regional): acima de N vezes, conferir. */
    vsoVersusReferenciaVezes: 1.5,
    /** Terreno ÷ VGV — faixa usual da incorporação residencial vertical. */
    terrenoSobreVgvPct: { min: 5, max: 25 },
    /** Obra ÷ VGV — faixa usual da incorporação residencial vertical. */
    obraSobreVgvPct: { min: 30, max: 60 },
} as const;
