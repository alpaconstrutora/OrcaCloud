/**
 * Aba Fórmulas do estudo (pedido do usuário, 02/12/2026): a conta de cada indicador com os números do estudo, as
 * parcelas que a fecham e as variáveis que a pessoa pode mudar ali mesmo (decisão do usuário: editável na própria
 * aba, exceção ao §18.1 — o valor segue editável também na tela de origem, que o "Editar em …" abre). Puro.
 *
 * Cada variável aparece numa fórmula só: a base comum de VPL, TIR, payback, exposição e múltiplo é o bloco "Fluxo do
 * acionista", logo acima deles na sub-aba Caixa. A abertura do fluxo por grupo e linha mora SÓ no Lucro líquido. Rótulo e unidade vêm do memorial (utils/imovibMemorial.ts); o
 * lugar, do mapa único ONDE_SE_EDITA (constants/imovibNavegacao.ts). Os números são do motor — o teste prova que as
 * parcelas fecham com o valor do indicador (__tests__/imovibFormulas.test.ts).
 */
import type { ImovibBlock, ImovibStudy } from '../types';
import { computeImovibMath, motivoSemTir, vgvSimplificadoAtivo, type ImovibAba, type ImovibMathResult, type ImovibSubAba, type LinhasDoMes } from './imovibMotor';
import { motivoSemPayback, type IndicadoresDoEstudo } from './imovibIndicadores';
import { memorialDePremissas } from './imovibMemorial';
import { GRUPOS_DO_FLUXO } from './imovibVisaoDoFluxo';
import { IMOVIB_DEFAULTS } from '../constants/imovibDefaults';
import { ONDE_SE_EDITA } from '../constants/imovibNavegacao';

export type IdDaFormula =
    | 'vgv' | 'receitas' | 'custo_obra' | 'terreno' | 'custo_m2' | 'lucro' | 'margem' | 'roi' | 'retorno'
    | 'fluxo' | 'vpl' | 'tir' | 'tirm' | 'il' | 'payback' | 'exposicao' | 'multiplo' | 'vpl_projeto' | 'tir_projeto';
export type LugarDoEstudo = { aba: ImovibAba; subAba?: ImovibSubAba };

/**
 * Sub-abas da aba Fórmulas (pedidos de 02/12/2026: "a tela ficou longa"; depois "todos os indicadores num só local").
 * As três primeiras são as BASES (de onde vêm os números); a última, TODOS os indicadores, em cartões por tema
 * (`TEMAS_DOS_INDICADORES`), uma linha por indicador com a conta e o "Ver a conta" para a base. A ordem dos blocos
 * de `formulasDoEstudo` segue esta (o teste exige).
 */
export type GrupoDaFormula = 'receita' | 'custos' | 'lucro_caixa' | 'indicadores';
export const TEMAS_DOS_INDICADORES: { id: string; rotulo: string; descricao: string; base?: IdDaFormula; blocos: IdDaFormula[] }[] = [
    { id: 'rentabilidade', rotulo: 'Rentabilidade', descricao: 'Quanto o projeto rende sobre o VGV, sobre o custo e sobre o capital.', blocos: ['margem', 'roi', 'retorno', 'multiplo'] },
    { id: 'valor_no_tempo', rotulo: 'Valor no tempo', descricao: 'O caixa do acionista mês a mês, descontado à TMA.', base: 'fluxo', blocos: ['vpl', 'tir', 'tirm', 'il', 'vpl_projeto', 'tir_projeto'] },
    { id: 'prazo_e_caixa', rotulo: 'Prazo e caixa', descricao: 'Quando o dinheiro volta e quanto o projeto chega a pedir.', base: 'fluxo', blocos: ['payback', 'exposicao'] },
    { id: 'produto', rotulo: 'Produto', descricao: 'O custo por m² ao lado do preço por m².', blocos: ['custo_m2'] },
];
export const GRUPOS_DAS_FORMULAS: { id: GrupoDaFormula; rotulo: string; blocos: IdDaFormula[] }[] = [
    { id: 'receita', rotulo: 'Receita', blocos: ['vgv', 'receitas'] },
    { id: 'custos', rotulo: 'Custos', blocos: ['custo_obra', 'terreno'] },
    { id: 'lucro_caixa', rotulo: 'Lucro e caixa', blocos: ['lucro', 'fluxo'] },
    { id: 'indicadores', rotulo: 'Indicadores', blocos: TEMAS_DOS_INDICADORES.flatMap(t => t.blocos) },
];
export const grupoDoBloco = (id: IdDaFormula): GrupoDaFormula => GRUPOS_DAS_FORMULAS.find(g => g.blocos.includes(id))!.id;

/** Parcela que fecha a conta; `para` leva a outro bloco desta aba, `onde` a outra tela. */
export interface TermoDaFormula {
    rotulo: string; valor: string; para?: IdDaFormula; onde?: LugarDoEstudo;
    /** A conta da própria parcela (grupo do fluxo: a soma das linhas) e as linhas dela, com o valor de cada uma. */
    formula?: string;
    partes?: { rotulo: string; valor: string }[];
}

export type VariavelDaFormula =
    | {
        tipo: 'campo'; campo: keyof ImovibStudy; rotulo: string; unidade: string; valor: number;
        /** Padrão do motor: apagar o campo volta a ele (grava vazio). */
        padrao?: number; dinheiro: boolean; onde: LugarDoEstudo;
        /** Motivo de o campo não entrar no cálculo agora (fica desligado, com o motivo no title). */
        indisponivel?: string;
    }
    | {
        tipo: 'torre'; blockId: string; chave: 'sales_price_sqm' | 'construction_cost_sqm'; rotulo: string; valor: number;
        onde: LugarDoEstudo; observacao?: string; indisponivel?: string;
    }
    /** Só leitura: escolha ou lista (modo do VGV, rubricas) — muda-se na tela de origem. */
    | { tipo: 'leitura'; rotulo: string; valor: string; onde: LugarDoEstudo };

export interface BlocoDaFormula {
    id: IdDaFormula;
    nome: string;
    valor: string;
    /** A conta, com os números do estudo. */
    formula: string;
    termos: TermoDaFormula[];
    variaveis: VariavelDaFormula[];
}

const D = IMOVIB_DEFAULTS;
const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const brl = (x: number) => x.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const brl2 = (x: number) => x.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n = (x: number, casas = 2) => x.toLocaleString('pt-BR', { maximumFractionDigits: casas });
const pct = (x: number | null, suf = '%', casas = 2) => (x == null || !Number.isFinite(x) ? '—' : `${n(x, casas)}${suf}`);
const mes = (x: number | null) => (x == null ? '—' : `mês ${x}`);

/** Área construída da torre (privativa + comum), a mesma do Orçamento › Custo de obra. */
export const areaDaTorre = (b: ImovibBlock): number =>
    (b.units || []).reduce((s, u) => s + (u.quantity || 0) * (u.pavimentos || 1) * ((u.private_area || 0) + (u.common_area || 0)), 0);

/** Quando o preço/m² da torre entra no VGV — a frase de Receitas › Preço e VGV e da aba Fórmulas. */
export function situacaoDoPrecoDaTorre(study: ImovibStudy, math: ImovibMathResult, blockId: string): { texto: string; conta: boolean } {
    const fonte = math.vgvPorBloco[blockId]?.fonte;
    if (fonte === 'preco_m2') return { texto: 'Entra no VGV: área privativa vendável × preço/m²', conta: true };
    if (fonte === 'preco_medio') return { texto: 'Fora do cálculo: no Simplificado o VGV é unidades × preço médio', conta: false };
    // Unidades do espelho à venda sem preço: o motor as avalia por área × preço/m² da torre.
    const semPreco = (study.unit_instances ?? [])
        .filter(i => i.block_id === blockId && !i.fora_do_vgv && i.status !== 'PERMUTADO' && !((i.price ?? 0) > 0)).length;
    return semPreco > 0
        ? { texto: `VGV pelo espelho; o preço/m² vale para ${semPreco === 1 ? 'a unidade' : `as ${semPreco} unidades`} sem preço`, conta: true }
        : { texto: 'VGV pelo espelho: todas as unidades têm preço, o preço/m² fica fora do cálculo', conta: false };
}

/** Soma, no horizonte, das linhas de um grupo do fluxo (Receitas e deduções, Custos, Financiamento). */
const totalDasLinhas = (math: ImovibMathResult, chaves: (keyof LinhasDoMes)[]) =>
    soma(math.monthlyFlows.map(f => soma(chaves.map(k => f.linhas[k]))));

/**
 * Um grupo do fluxo (Receitas e deduções, Custos, Financiamento) aberto nas linhas — as mesmas da tabela do Fluxo de
 * caixa. Deduções e custos entram negativos; linha zerada no horizonte fica de fora.
 */
function termoDoGrupo(math: ImovibMathResult, g: (typeof GRUPOS_DO_FLUXO)[number]): TermoDaFormula {
    const linhas = g.linhas.map(l => ({ rotulo: l.rotulo, total: totalDasLinhas(math, [l.chave]) })).filter(l => Math.abs(l.total) >= 0.5);
    const total = totalDasLinhas(math, g.linhas.map(l => l.chave));
    return {
        rotulo: g.rotulo, valor: brl(total), ...(g.id === 'receitas' ? { para: 'receitas' as IdDaFormula } : {}),
        formula: linhas.length
            ? `${g.rotulo} = ${linhas.map((l, i) => `${i === 0 ? (l.total < 0 ? '− ' : '') : l.total < 0 ? ' − ' : ' + '}${l.rotulo.toLowerCase()}`).join('')}`
            : `${g.rotulo}: nenhuma linha com valor neste estudo`,
        partes: linhas.map(l => ({ rotulo: l.rotulo, valor: brl(l.total) })),
    };
}

const RECEBIMENTOS: (keyof LinhasDoMes)[] = ['receitaSinal', 'receitaParcelasObra', 'receitaIntermediarias', 'receitaRepasse', 'receitaPosChaves'];

/**
 * Do VGV ao que entra no caixa (pedido de 02/12/2026: "as receitas ficam abaixo do VGV — verifique"). Cada passo é
 * medido rodando o motor de novo SEM aquele fator (sem índice; sem distrato; sem inadimplência), em sequência — a
 * soma dos passos fecha exatamente com as receitas do motor, por construção. O que sobra entre o vendido e o
 * recebido sem índice, inadimplência nem distrato aparece como "recebido fora do prazo / outros" (só se houver).
 */
export function ponteDoVgvAReceita(study: ImovibStudy, math: ImovibMathResult): { rotulo: string; valor: number }[] {
    const recebido = (r: ImovibMathResult) => totalDasLinhas(r, RECEBIMENTOS);
    const sem = (campos: Partial<ImovibStudy>) => computeImovibMath({ ...study, ...campos }, { semTir: true });
    const semIndice = { inflation_rate: 0, sales_index_rate_monthly: 0 };
    const r1 = sem({ ...semIndice, cancellation_rate_percent: 0, default_rate_percent: 0 });
    const r2 = sem({ ...semIndice, cancellation_rate_percent: 0 });
    const r3 = sem(semIndice);
    const vendido = soma(math.vendasPorMes);
    const estoquePct = math.estoqueNaoVendidoPct;
    const vgvVendavel = estoquePct < 1 ? vendido / (1 - estoquePct) : math.vgvTotal;
    const passos = [
        { rotulo: 'VGV', valor: math.vgvTotal },
        { rotulo: '− Permutas física e financeira', valor: vgvVendavel - math.vgvTotal },
        { rotulo: `− Estoque não vendido no prazo (${n(estoquePct * 100, estoquePct < 0.01 ? 2 : 1)}% do VGV vendável)`, valor: -(vgvVendavel - vendido) },
        { rotulo: '= Vendido no prazo', valor: vendido, subtotal: true },
        { rotulo: '± Recebido fora do prazo / outros', valor: recebido(r1) - vendido },
        { rotulo: '− Inadimplência', valor: recebido(r2) - recebido(r1) },
        { rotulo: '− Distrato (parcelas que deixam de entrar)', valor: recebido(r3) - recebido(r2) },
        { rotulo: '+ Correção das parcelas pelo índice', valor: recebido(math) - recebido(r3) },
        { rotulo: '= Recebido', valor: recebido(math), subtotal: true },
        { rotulo: '− Devolução de distrato', valor: totalDasLinhas(math, ['devolucaoDistrato']) },
        { rotulo: '− Impostos', valor: totalDasLinhas(math, ['impostos']) },
        { rotulo: '− Comercial (corretagem)', valor: totalDasLinhas(math, ['comercial']) },
        { rotulo: '− Outras deduções', valor: totalDasLinhas(math, ['outrasDeducoes']) },
    ];
    // Passo zerado some (o VGV e os subtotais ficam sempre).
    return passos.filter(p => p.subtotal || p.rotulo === 'VGV' || Math.abs(p.valor) >= 0.5).map(({ rotulo, valor }) => ({ rotulo, valor }));
}

export function formulasDoEstudo(study: ImovibStudy, math: ImovibMathResult, ind: IndicadoresDoEstudo): BlocoDaFormula[] {
    const memorial = new Map(memorialDePremissas(study).map(l => [l.campo, l]));
    const campo = (c: keyof ImovibStudy, indisponivel?: string, ondeDoMotivo?: LugarDoEstudo): VariavelDaFormula => {
        const l = memorial.get(c);
        const padrao = (D as Record<string, unknown>)[c as string];
        const unidade = l?.unidade ?? '';
        return {
            tipo: 'campo', campo: c, rotulo: l?.premissa ?? String(c), unidade,
            valor: typeof l?.valor === 'number' ? l.valor : Number(study[c] ?? 0) || 0,
            padrao: typeof padrao === 'number' ? padrao : undefined,
            // Fora do cálculo, o atalho leva a quem manda no valor agora (regime, rubricas).
            dinheiro: unidade.startsWith('R$'), onde: (indisponivel && ondeDoMotivo) || ONDE_SE_EDITA[c] || { aba: 'premises', subAba: 'memorial' },
            ...(indisponivel ? { indisponivel } : {}),
        };
    };
    const leitura = (c: keyof ImovibStudy): VariavelDaFormula => {
        const l = memorial.get(c);
        return { tipo: 'leitura', rotulo: l?.premissa ?? String(c), valor: String(l?.valor ?? '—'), onde: ONDE_SE_EDITA[c] ?? { aba: 'premises' } };
    };
    const blocos = study.blocks ?? [];
    const lucro = ind.lucroLiquido;
    const exposicao = Math.max(0, -math.maxExposure);
    const tma = study.discount_rate ?? D.discount_rate;
    const tmaMensal = (Math.pow(1 + tma / 100, 1 / 12) - 1) * 100;
    const net = math.monthlyFlows.map(f => f.net);
    const entradas = soma(net.filter(v => v > 0));
    const saidas = -soma(net.filter(v => v < 0));
    const vgvSimples = vgvSimplificadoAtivo(study);
    const capexSimples = study.capex_mode === 'simplified' && !!study.capex_simplified_cost_sqm;
    const comFluxo: TermoDaFormula = { rotulo: 'Fluxo do acionista, mês a mês', valor: `${math.monthlyFlows.length} meses`, para: 'fluxo' };

    // ── VGV ──────────────────────────────────────────────────────────────────
    const vgv: BlocoDaFormula = {
        id: 'vgv', nome: 'VGV', valor: brl(math.vgvTotal),
        formula: vgvSimples
            ? `${math.produto.unidadesVendaveis} unidades à venda × ${brl2(study.revenue_simplified_unit_price!)} = ${brl(math.vgvTotal)}`
            : `Σ das torres (preço de cada unidade do espelho; torre sem espelho: área privativa vendável × preço/m²) = ${brl(math.vgvTotal)}`,
        termos: blocos.map(b => ({ rotulo: b.name, valor: brl(math.vgvPorBloco[b.id]?.vgv ?? 0), onde: { aba: 'receitas', subAba: math.vgvPorBloco[b.id]?.fonte === 'espelho' ? 'espelho' : 'preco' } })),
        variaveis: [
            leitura('revenue_mode'),
            ...(vgvSimples || study.revenue_mode === 'simplified' ? [campo('revenue_simplified_unit_price')] : []),
            ...blocos.map((b): VariavelDaFormula => ({
                tipo: 'torre', blockId: b.id, chave: 'sales_price_sqm', rotulo: `Preço de venda/m² — ${b.name}`, valor: b.sales_price_sqm ?? 0,
                onde: { aba: 'receitas', subAba: 'preco' }, observacao: situacaoDoPrecoDaTorre(study, math, b.id).texto,
            })),
        ],
    };

    // ── Do VGV à receita ─────────────────────────────────────────────────────
    const ponte = ponteDoVgvAReceita(study, math);
    const receitasEDeducoes = totalDasLinhas(math, GRUPOS_DO_FLUXO.find(g => g.id === 'receitas')!.linhas.map(l => l.chave));
    const ehVso = (study.sales_curve_type ?? D.sales_curve_type) === 'vso';
    const receitas: BlocoDaFormula = {
        id: 'receitas', nome: 'Do VGV à receita', valor: brl(receitasEDeducoes),
        formula: `VGV − permutas − estoque não vendido = vendido; − inadimplência − distrato + correção pelo índice = recebido; − devolução − impostos − corretagem = receitas e deduções (${brl(receitasEDeducoes)})`,
        termos: ponte.map(p => ({ rotulo: p.rotulo, valor: brl(p.valor) })),
        variaveis: [
            leitura('sales_curve_type'),
            ...(ehVso ? [campo('sales_vso_percent')] : []),
            campo('cancellation_rate_percent'),
            campo('default_rate_percent'),
            campo('swap_physical_percent'),
            campo('swap_financial_percent'),
        ],
    };

    // ── Custo de obra ────────────────────────────────────────────────────────
    const areaComum = study.estrutura?.origem === 'empreendimento' ? Math.max(0, study.estrutura.area_comum ?? 0) : 0;
    const custoComum = areaComum * Math.max(0, study.common_area_cost_sqm ?? 0);
    const custoObra: BlocoDaFormula = {
        id: 'custo_obra', nome: 'Custo de obra', valor: brl(math.constCostTotal),
        formula: capexSimples
            ? `Área × custo/m² do simplificado${areaComum > 0 ? ' + área comum do empreendimento × custo/m² dela' : ''} = ${brl(math.constCostTotal)}`
            : `Σ das torres (área construída × custo/m²)${areaComum > 0 ? ' + área comum do empreendimento × custo/m² dela' : ''} = ${brl(math.constCostTotal)}`,
        termos: [
            ...(capexSimples ? [] : blocos.map(b => {
                const area = areaDaTorre(b);
                return { rotulo: b.name, valor: `${n(area, 1)} m² × ${brl2(b.construction_cost_sqm ?? 0)} = ${brl(area * (b.construction_cost_sqm ?? 0))}` };
            })),
            ...(areaComum > 0 ? [{ rotulo: 'Área comum do empreendimento', valor: `${n(areaComum, 1)} m² = ${brl(custoComum)}` }] : []),
            ...(math.capexRubricasAtivas ? [{ rotulo: 'Rubricas da obra (à parte, no fluxo)', valor: brl(math.capexRubricas.obra), onde: { aba: 'capex', subAba: 'rubricas' } as LugarDoEstudo }] : []),
        ],
        variaveis: [
            leitura('capex_mode'),
            ...(capexSimples ? [campo('capex_simplified_cost_sqm'), campo('capex_simplified_area_sqm')]
                : blocos.map((b): VariavelDaFormula => ({
                    tipo: 'torre', blockId: b.id, chave: 'construction_cost_sqm', rotulo: `Custo de obra/m² — ${b.name}`, valor: b.construction_cost_sqm ?? 0,
                    onde: { aba: 'capex', subAba: 'obra' },
                }))),
            ...(areaComum > 0 ? [campo('common_area_cost_sqm')] : []),
        ],
    };

    // ── Terreno ──────────────────────────────────────────────────────────────
    const terreno: BlocoDaFormula = {
        id: 'terreno', nome: 'Custo do terreno', valor: brl(math.landCost),
        formula: `Valor do terreno = ${brl(math.landCost)}, pago a partir do mês da aquisição (ou nas parcelas do terreno)`,
        termos: [],
        variaveis: [campo('land_cost'), campo('acquisition_month')],
    };

    // ── Custo total por m² privativo (pedido de 02/12/2026) ──────────────────
    const produto = math.produto;
    const custoTotal = ind.custoTotal;
    const m2 = (x: number | null) => (x == null ? '—' : `${brl2(x)}/m²`);
    const custoM2: BlocoDaFormula = {
        id: 'custo_m2', nome: 'Custo total por m² privativo', valor: m2(produto.custoTotalPorM2Privativo),
        formula: `Custo total ÷ área privativa vendável (com as permutadas) = ${brl(custoTotal)} ÷ ${n(produto.areaPrivativaDoCusto, 1)} m²`,
        termos: [
            { rotulo: 'Custo total (terreno, obra, rubricas e demais custos)', valor: brl(custoTotal), para: 'lucro' },
            { rotulo: 'Só a obra, por m² privativo', valor: m2(produto.custoObraPorM2Privativo), para: 'custo_obra' },
            { rotulo: 'Preço de venda por m² privativo (VGV ÷ área à venda)', valor: m2(produto.vgvPorM2Privativo), para: 'vgv' },
        ],
        variaveis: [],
    };

    // ── Lucro ────────────────────────────────────────────────────────────────
    const impostoPeloRegime = (study.tax_regime ?? 'manual') !== 'manual';
    const deducoesPelasRubricas = math.capexRubricasAtivas
        ? 'No modo Completo do Orçamento (CAPEX), imposto e corretagem vêm das rubricas das categorias 5 e 7: este campo não entra no cálculo.'
        : undefined;
    const lucroBloco: BlocoDaFormula = {
        id: 'lucro', nome: 'Lucro líquido', valor: brl(lucro),
        formula: `Σ do fluxo do acionista = ${GRUPOS_DO_FLUXO.map(g => g.rotulo.toLowerCase()).join(' + ')} = ${brl(lucro)}`,
        termos: [
            ...GRUPOS_DO_FLUXO.map(g => termoDoGrupo(math, g)),
            comFluxo,
        ],
        variaveis: [
            campo('tax_rate', impostoPeloRegime ? 'O imposto vem do regime tributário escolhido em Orçamento (CAPEX): este campo não entra no cálculo.' : deducoesPelasRubricas,
                impostoPeloRegime ? { aba: 'capex', subAba: 'impostos' } : { aba: 'capex', subAba: 'rubricas' }),
            campo('brokerage_fee', deducoesPelasRubricas, { aba: 'capex', subAba: 'rubricas' }),
        ],
    };

    const margem: BlocoDaFormula = {
        id: 'margem', nome: 'Margem líquida', valor: pct(ind.margemLiquidaSobreVgv == null ? null : ind.margemLiquidaSobreVgv * 100),
        formula: `Lucro líquido ÷ VGV = ${brl(lucro)} ÷ ${brl(math.vgvTotal)}`,
        termos: [{ rotulo: 'Lucro líquido', valor: brl(lucro), para: 'lucro' }, { rotulo: 'VGV', valor: brl(math.vgvTotal), para: 'vgv' }],
        variaveis: [],
    };

    // ROI (pedido de 02/12/2026): o nome do mercado para o que a tela chamava de "margem sobre o custo".
    const roi: BlocoDaFormula = {
        id: 'roi', nome: 'ROI', valor: pct(ind.margemSobreCusto == null ? null : ind.margemSobreCusto * 100),
        formula: `Lucro líquido ÷ custo total = ${brl(lucro)} ÷ ${brl(custoTotal)}: o retorno sobre tudo o que o projeto custa (o retorno sobre o capital, abaixo, mede só o capital próprio)`,
        termos: [
            { rotulo: 'Lucro líquido', valor: brl(lucro), para: 'lucro' },
            { rotulo: 'Custo total: o grupo Custos do lucro líquido', valor: brl(custoTotal), para: 'lucro' },
        ],
        variaveis: [],
    };

    const fluxo: BlocoDaFormula = {
        id: 'fluxo', nome: 'Fluxo do acionista', valor: `${math.monthlyFlows.length} meses`,
        formula: 'Caixa do mês = receitas − deduções − custos + liberação da dívida − pagamento da dívida ± terceiros. Base do VPL, da TIR, do payback, da exposição e do múltiplo.',
        // A abertura por grupo e linha está no Lucro líquido (antes saía repetida aqui — pedido de 02/12/2026).
        termos: [
            { rotulo: 'Soma de todos os meses = lucro líquido', valor: brl(lucro), para: 'lucro' },
            { rotulo: 'Caixa mês a mês', valor: `${math.monthlyFlows.length} meses`, onde: { aba: 'viability_dynamic' } },
        ],
        variaveis: [
            campo('construction_start_month'), campo('construction_duration_months'),
            campo('sales_start_month'), campo('sales_duration_months'),
            // As cinco parcelas do perfil (somam 100%): sem intermediárias e pós-chaves, mexer só nas outras três
            // deixava a soma fora de 100% sem mostrar as parcelas que faltavam (auditoria de 03/12/2026).
            campo('revenue_downpayment_percent'), campo('revenue_construction_percent'), campo('revenue_intermediate_percent'),
            campo('revenue_handover_percent'), campo('revenue_post_handover_percent'),
            campo('funding_debt_percent'), campo('financing_rate_annual'),
            campo('inflation_rate'),
        ],
    };

    const vpl: BlocoDaFormula = {
        id: 'vpl', nome: 'VPL', valor: brl(math.vpl),
        formula: `Σ caixa do mês m ÷ (1 + ${n(tmaMensal, 4)}%)^(m − 1) = ${brl(math.vpl)} (TMA de ${n(tma)}% a.a. = ${n(tmaMensal, 4)}% a.m.; o mês 1 não é descontado)`,
        termos: [],
        variaveis: [campo('discount_rate')],
    };

    const tir: BlocoDaFormula = {
        id: 'tir', nome: 'TIR', valor: pct(Number.isFinite(math.annualIrr) ? math.annualIrr : null, '% a.a.'),
        formula: `A taxa mensal i que zera Σ caixa do mês m ÷ (1 + i)^(m − 1); ao ano: (1 + i)^12 − 1${Number.isFinite(math.annualIrr) ? '' : `. ${motivoSemTir(math.monthlyFlows.map(f => f.net))}`}`,
        termos: [{ rotulo: 'TMA (para comparar)', valor: `${n(tma)}% a.a.`, para: 'vpl' }],
        variaveis: [],
    };

    const { vpSaidas, vpEntradas, vfEntradas } = ind.valoresATma;
    const meses = math.monthlyFlows.length;
    const tirm: BlocoDaFormula = {
        id: 'tirm', nome: 'TIR modificada', valor: pct(ind.tirModificadaAnual, '% a.a.'),
        formula: `(VF das entradas ÷ VP das saídas)^(1/${Math.max(1, meses - 1)}) − 1 ao mês, levada ao ano. VF das entradas = ${brl(vfEntradas)} (reinvestidas à TMA até o último mês); VP das saídas = ${brl(vpSaidas)} (trazidas a hoje à TMA)`,
        termos: [{ rotulo: 'TMA', valor: `${n(tma)}% a.a.`, para: 'vpl' }],
        variaveis: [],
    };
    const il: BlocoDaFormula = {
        id: 'il', nome: 'Índice de lucratividade', valor: ind.indiceDeLucratividade == null ? '—' : n(ind.indiceDeLucratividade),
        formula: `VP das entradas ÷ VP das saídas, à TMA = ${brl(vpEntradas)} ÷ ${brl(vpSaidas)}. Acima de 1 o projeto cria valor; a diferença é o VPL`,
        termos: [{ rotulo: 'VPL (VP das entradas − VP das saídas)', valor: brl(math.vpl), para: 'vpl' }],
        variaveis: [],
    };
    const tirProjetoOk = Number.isFinite(math.annualIrrProjeto);
    const vplProjeto: BlocoDaFormula = {
        id: 'vpl_projeto', nome: 'VPL do projeto (sem financiamento)', valor: brl(math.vplProjeto),
        formula: `A mesma conta do VPL sobre o caixa do projeto, sem a dívida nem terceiros = ${brl(math.vplProjeto)}`,
        termos: [
            { rotulo: 'VPL do acionista', valor: brl(math.vpl), para: 'vpl' },
            { rotulo: 'Efeito do financiamento (acionista − projeto)', valor: brl(math.vpl - math.vplProjeto) },
        ],
        variaveis: [],
    };
    const tirProjeto: BlocoDaFormula = {
        id: 'tir_projeto', nome: 'TIR do projeto (sem financiamento)', valor: tirProjetoOk ? pct(math.annualIrrProjeto, '% a.a.') : 'sem TIR',
        formula: 'A taxa mensal i que zera o VPL do projeto; ao ano: (1 + i)^12 − 1',
        termos: [{ rotulo: 'TIR do acionista', valor: pct(Number.isFinite(math.annualIrr) ? math.annualIrr : null, '% a.a.'), para: 'tir' }],
        variaveis: [],
    };

    const payback: BlocoDaFormula = {
        // Os mesmos textos do Resumo (textoDoPayback / motivoSemPayback): estudo vazio é "—", não "não se paga".
        id: 'payback', nome: 'Payback', valor: !math.monthlyFlows.some(f => f.net !== 0) ? '—' : ind.semExposicao ? 'sem exposição' : ind.paybackSimplesMes == null ? 'não se paga' : mes(ind.paybackSimplesMes),
        formula: 'O primeiro mês em que o caixa acumulado fica ≥ 0 e não volta a ficar negativo',
        termos: [{ rotulo: 'Descontado à TMA', valor: ind.paybackDescontadoMes == null && math.monthlyFlows.some(f => f.net !== 0) ? motivoSemPayback(ind, true) : mes(ind.paybackDescontadoMes) }],
        variaveis: [],
    };

    const exposicaoBloco: BlocoDaFormula = {
        id: 'exposicao', nome: 'Exposição máxima de caixa', valor: brl(exposicao),
        formula: `O menor saldo do caixa acumulado = ${brl(-exposicao)}${ind.mesDaExposicaoMaxima ? `, no ${mes(ind.mesDaExposicaoMaxima)}` : ''}`,
        termos: [],
        variaveis: [],
    };

    const retorno: BlocoDaFormula = {
        id: 'retorno', nome: 'Retorno sobre o capital', valor: pct(ind.retornoSobreCapital == null ? null : ind.retornoSobreCapital * 100),
        formula: `Lucro líquido ÷ exposição máxima = ${brl(lucro)} ÷ ${brl(exposicao)}: o lucro sobre o capital próprio, o que o sócio chegou a pôr no pior mês (o ROI é sobre o custo total)`,
        termos: [{ rotulo: 'Lucro líquido', valor: brl(lucro), para: 'lucro' }, { rotulo: 'Exposição máxima', valor: brl(exposicao), para: 'exposicao' }],
        variaveis: [],
    };

    const multiplo: BlocoDaFormula = {
        id: 'multiplo', nome: 'Múltiplo do capital', valor: ind.multiploDoCapital == null ? '—' : `${n(ind.multiploDoCapital)}×`,
        formula: `Σ dos meses com caixa positivo ÷ Σ dos meses com caixa negativo = ${brl(entradas)} ÷ ${brl(saidas)}`,
        termos: [],
        variaveis: [],
    };

    // Na ordem das sub-abas e dos temas (GRUPOS_DAS_FORMULAS, TEMAS_DOS_INDICADORES).
    return [
        vgv, receitas, custoObra, terreno, lucroBloco, fluxo,
        margem, roi, retorno, multiplo, vpl, tir, tirm, il, vplProjeto, tirProjeto, payback, exposicaoBloco, custoM2,
    ];
}
