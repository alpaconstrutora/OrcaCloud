/**
 * Tipo de distribuição do resultado (plano docs/planos/2026-11-30-imovib-tipo-de-distribuicao.md). Puro.
 *
 * Só a distribuição SIMPLES é calculada: cada distribuição devolve primeiro o capital aportado e o que passa disso
 * é lucro, repartido pela participação (utils/imovibFontes.ts, partilhaDasDistribuicoes; utils/imovibSocios.ts; o
 * simulador do portal reparte na proporção do aporte). O retorno preferencial aparece na escolha, desligado com o
 * motivo — decisão do usuário de 30/11/2026: "Só simples agora", o cálculo dele vem quando um estudo for usar.
 */
export type TipoDeDistribuicao = 'simples' | 'preferencial';

export const ROTULO_DA_DISTRIBUICAO: Record<TipoDeDistribuicao, string> = {
    simples: 'Simples',
    preferencial: 'Retorno preferencial',
};

/** Opções que ainda não são calculadas, com o motivo (aparece na própria opção da lista). */
export const DISTRIBUICAO_INDISPONIVEL: Partial<Record<TipoDeDistribuicao, string>> = {
    preferencial: 'ainda não calculado',
};

export const REGRA_DA_DISTRIBUICAO: Record<TipoDeDistribuicao, string> = {
    simples: 'o capital aportado volta primeiro; o lucro é dividido na proporção da participação.',
    preferencial: 'o investidor recebe primeiro o capital e um retorno mínimo; o restante é dividido pela participação.',
};

/** O tipo gravado no estudo (ou na versão); ausente — estudo ou versão de antes do campo — é a simples. */
export const tipoDaDistribuicao = (s: { distribution_type?: string | null } | null | undefined): TipoDeDistribuicao =>
    s?.distribution_type === 'preferencial' ? 'preferencial' : 'simples';

/** A regra como frase solta ("O capital aportado volta primeiro; …") — descrição do campo na aba Capital. */
export const frasesDaRegra = (tipo: TipoDeDistribuicao): string =>
    REGRA_DA_DISTRIBUICAO[tipo].charAt(0).toUpperCase() + REGRA_DA_DISTRIBUICAO[tipo].slice(1);

/** "Distribuição simples: o capital aportado volta primeiro; …" — portal do investidor. */
export const textoDaDistribuicao = (tipo: TipoDeDistribuicao): string =>
    `Distribuição ${ROTULO_DA_DISTRIBUICAO[tipo].toLowerCase()}: ${REGRA_DA_DISTRIBUICAO[tipo]}`;
