/**
 * Condição de tabela do Plano de vendas (E1 de docs/planos/2026-12-02-espelho-publico-do-comprador.md).
 *
 * É a condição de pagamento que o comprador vê na ficha da unidade — "sinal 13%, 7 mensais de 12%, 2 trimestrais de
 * 10%, 65% nas chaves" (o exemplo do vídeo de 01/12/2026). Mora em `sales_plans.condicao_tabela` (decisão do usuário,
 * 02/12/2026): o plano já guarda os LIMITES da política, e a condição publicada tem de caber neles.
 *
 * O banco trava a FORMA e a soma de 100% (`fn_condicao_de_tabela_valida`); os limites do plano são conferidos aqui,
 * porque a tela edita os limites e a condição no mesmo formulário. Puro: sem banco, sem React.
 */

export type PeriodicidadeDaEtapa = 'ATO' | 'MENSAL' | 'TRIMESTRAL' | 'SEMESTRAL' | 'ANUAL' | 'CHAVES';

export interface EtapaDaCondicao {
  rotulo: string;
  /** % do preço de tabela da unidade. */
  percentual: number;
  /** Quantas parcelas dividem a etapa (ATO e CHAVES = 1). */
  parcelas: number;
  periodicidade: PeriodicidadeDaEtapa;
}

export interface CondicaoDeTabela {
  etapas: EtapaDaCondicao[];
  /** Texto livre: índices, juros depois das chaves, quem financia. */
  observacao?: string | null;
}

/** Os limites do plano que a condição publicada tem de respeitar (as colunas de `sales_plans`). */
export interface LimitesDaCondicao {
  min_down_payment_pct: number;
  max_installments: number;
  max_intermediary_count: number;
}

export const PERIODICIDADES: { valor: PeriodicidadeDaEtapa; rotulo: string; plural: string }[] = [
  { valor: 'ATO', rotulo: 'No ato', plural: 'no ato' },
  { valor: 'MENSAL', rotulo: 'Mensal', plural: 'mensais' },
  { valor: 'TRIMESTRAL', rotulo: 'Trimestral', plural: 'trimestrais' },
  { valor: 'SEMESTRAL', rotulo: 'Semestral', plural: 'semestrais' },
  { valor: 'ANUAL', rotulo: 'Anual', plural: 'anuais' },
  { valor: 'CHAVES', rotulo: 'Nas chaves', plural: 'nas chaves' },
];

const PARCELA_UNICA: ReadonlySet<PeriodicidadeDaEtapa> = new Set(['ATO', 'CHAVES']);
const INTERMEDIARIAS: ReadonlySet<PeriodicidadeDaEtapa> = new Set(['TRIMESTRAL', 'SEMESTRAL', 'ANUAL']);

/** Etapa nova com o que a periodicidade obriga (ATO e CHAVES têm uma parcela só). */
export function etapaNova(periodicidade: PeriodicidadeDaEtapa = 'MENSAL'): EtapaDaCondicao {
  const rotulo = periodicidade === 'ATO' ? 'Sinal'
    : periodicidade === 'CHAVES' ? 'Chaves / financiamento'
    : PERIODICIDADES.find((p) => p.valor === periodicidade)!.rotulo;
  return { rotulo, percentual: 0, parcelas: 1, periodicidade };
}

/** Soma dos percentuais em centésimos de ponto (evita 99,99999 de ponto flutuante). */
function somaEmCentesimos(etapas: readonly EtapaDaCondicao[]): number {
  return etapas.reduce((s, e) => s + Math.round((Number(e.percentual) || 0) * 100), 0);
}

export function somaDosPercentuais(etapas: readonly EtapaDaCondicao[]): number {
  return somaEmCentesimos(etapas) / 100;
}

/**
 * O que impede salvar, em frases para a tela. Vazio = pode salvar. As regras de forma repetem as do CHECK do banco
 * (a mensagem aqui é a que o usuário lê; a do banco é a trava).
 */
export function problemasDaCondicao(condicao: CondicaoDeTabela, limites: LimitesDaCondicao): string[] {
  const out: string[] = [];
  const { etapas } = condicao;
  if (etapas.length === 0) return ['Inclua ao menos uma etapa.'];
  if (etapas.length > 12) out.push('No máximo 12 etapas.');

  etapas.forEach((e, i) => {
    const qual = e.rotulo.trim() || `Etapa ${i + 1}`;
    if (!e.rotulo.trim()) out.push(`Etapa ${i + 1}: dê um nome (ex.: Sinal, Mensais).`);
    else if (e.rotulo.trim().length > 60) out.push(`${qual}: nome com mais de 60 caracteres.`);
    if (!(e.percentual > 0)) out.push(`${qual}: o percentual tem de ser maior que zero.`);
    if (!Number.isInteger(e.parcelas) || e.parcelas < 1 || e.parcelas > 600) out.push(`${qual}: parcelas tem de ser um número inteiro de 1 a 600.`);
    else if (PARCELA_UNICA.has(e.periodicidade) && e.parcelas !== 1) out.push(`${qual}: no ato e nas chaves é uma parcela só.`);
  });
  if (etapas.filter((e) => e.periodicidade === 'ATO').length > 1) out.push('Só uma etapa no ato (some os valores nela).');
  if (etapas.filter((e) => e.periodicidade === 'CHAVES').length > 1) out.push('Só uma etapa nas chaves.');
  if ((condicao.observacao ?? '').length > 500) out.push('Observação com mais de 500 caracteres.');

  const soma = somaEmCentesimos(etapas);
  if (soma !== 10000) out.push(`As etapas somam ${fmtPct(soma / 100)}; têm de somar 100%.`);

  const entrada = somaEmCentesimos(etapas.filter((e) => e.periodicidade === 'ATO')) / 100;
  if (entrada < (limites.min_down_payment_pct || 0)) {
    out.push(`Entrada no ato de ${fmtPct(entrada)}, abaixo da mínima do plano (${fmtPct(limites.min_down_payment_pct)}).`);
  }
  const mensais = etapas.filter((e) => e.periodicidade === 'MENSAL').reduce((s, e) => s + (e.parcelas || 0), 0);
  if (mensais > (limites.max_installments || 0)) {
    out.push(`${mensais} parcelas mensais, acima do prazo máximo do plano (${limites.max_installments}x).`);
  }
  const intermediarias = etapas.filter((e) => INTERMEDIARIAS.has(e.periodicidade)).reduce((s, e) => s + (e.parcelas || 0), 0);
  if (intermediarias > (limites.max_intermediary_count || 0)) {
    out.push(`${intermediarias} intermediárias, acima do máximo do plano (${limites.max_intermediary_count || 0}).`);
  }
  return out;
}

export interface ValorDaEtapa {
  etapa: EtapaDaCondicao;
  /** Total da etapa em R$. A soma das etapas fecha no preço, ao centavo (a última absorve o arredondamento). */
  total: number;
  /** Valor de cada parcela (total ÷ parcelas, ao centavo). */
  porParcela: number;
}

/** R$ de cada etapa para o preço de uma unidade. Preço inválido = lista vazia. */
export function valoresDaCondicao(condicao: CondicaoDeTabela, preco: number): ValorDaEtapa[] {
  if (!(preco > 0) || condicao.etapas.length === 0) return [];
  const precoC = Math.round(preco * 100);
  let usados = 0;
  return condicao.etapas.map((etapa, i) => {
    const ultima = i === condicao.etapas.length - 1;
    const totalC = ultima ? precoC - usados : Math.round((precoC * etapa.percentual) / 100);
    usados += totalC;
    const parcelas = Math.max(1, etapa.parcelas || 1);
    return { etapa, total: totalC / 100, porParcela: Math.round(totalC / parcelas) / 100 };
  });
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
function fmtPct(v: number): string {
  return `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
}

/** "Sinal · 13% · R$ 182.436,75", "Mensais · 12% · 7 × R$ 24.057,59". Sem preço: só o percentual e as parcelas. */
export function textoDaEtapa(etapa: EtapaDaCondicao, valor?: ValorDaEtapa): string {
  const partes = [etapa.rotulo.trim(), fmtPct(etapa.percentual)];
  const plural = PERIODICIDADES.find((p) => p.valor === etapa.periodicidade)?.plural ?? '';
  if (valor) partes.push(etapa.parcelas > 1 ? `${etapa.parcelas} × ${brl(valor.porParcela)}` : brl(valor.total));
  else if (etapa.parcelas > 1) partes.push(`${etapa.parcelas} ${plural}`);
  return partes.join(' · ');
}

/** Resumo de uma linha para a lista de planos: "13% no ato · 7 mensais · 2 trimestrais · 65% nas chaves". */
export function resumoDaCondicao(condicao: CondicaoDeTabela | null | undefined): string | null {
  if (!condicao || condicao.etapas.length === 0) return null;
  return condicao.etapas.map((e) => {
    const plural = PERIODICIDADES.find((p) => p.valor === e.periodicidade)?.plural ?? '';
    return PARCELA_UNICA.has(e.periodicidade) ? `${fmtPct(e.percentual)} ${plural}` : `${e.parcelas} ${plural}`;
  }).join(' · ');
}
