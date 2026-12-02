/**
 * Auditoria do estudo (plano docs/planos/2026-12-01-imovib-auditoria-e-alvo.md, Entrega 1). Puro.
 *
 * Junta, numa lista só, o que hoje está espalhado pelas abas: avisos do motor, premissas no padrão ou
 * sem fonte, comparáveis, due diligence, riscos, sócios, CUB, Estudo × Comercial, versão publicada
 * desatualizada e critérios do parecer. NÃO inventa regra nova sobre o que outra peça já confere — a
 * dona continua sendo a peça (motor, memorial, imovibMercado, imovibSocios, imovibParecer…); aqui só
 * se classifica e se aponta o lugar que corrige.
 *
 * Leitura que falhou vira achado ("não deu para conferir") — a lista nunca fica vazia em silêncio.
 * Testes: __tests__/imovibAuditoria.test.ts.
 */
import type { ImovibStudy, ImovibRisk, ImovibLandChecklistItem } from '../types';
import type { ImovibAba, ImovibAviso, ImovibMathResult, ImovibSubAba } from './imovibMotor';
import { IMOVIB_DEFAULTS } from '../constants/imovibDefaults';
import { LIMITES_DA_AUDITORIA as L } from '../constants/imovibAuditoria';
import { riscoQueTrava, riscoEmAberto, nivelDoRiscoDoEstudo, rotuloDaSituacao } from '../constants/imovibRiscos';
import { calcularIndicadores } from './imovibIndicadores';
import { criteriosDoParecer } from './imovibParecer';
import { memorialDePremissas, premissasSemFonte } from './imovibMemorial';
import { resumoDosComparaveis, posicaoDoPreco, type ImovibComparable } from './imovibMercado';
import { avisosDasParticipacoes, type ImovibPartner } from './imovibSocios';
import { itemDaDueDiligenceQueTrava } from './imovibDueDiligenceMatricula';
import type { LinhaEstudoXComercial } from './imovibEstudoXComercial';
import { diferencasDaVersaoPublicada, numerosParaComparar, textoDasDiferencas, type NumerosComparados } from './imovibVersaoDesatualizada';
import type { IndicadorAlvo } from './imovibAlvo';

/** O que falta preencher · valor que o cálculo não consegue usar · valor fora do que se espera · resultado abaixo dos mínimos. */
export type TipoDoAchado = 'falta' | 'erro' | 'discrepancia' | 'resultado';
/** "Impede a decisão" (o número não vale, ou o comitê trava) · conferir · para saber. */
export type GravidadeDoAchado = 'trava' | 'atencao' | 'info';

export interface AchadoDaAuditoria {
    /** Único na lista (chave do React). */
    id: string;
    /** Qual regra achou (filtro, teste). */
    codigo: string;
    tipo: TipoDoAchado;
    gravidade: GravidadeDoAchado;
    titulo: string;
    detalhe?: string;
    /** Valor do estudo e o que se esperava, já em texto. */
    valor?: string;
    referencia?: string;
    onde: { aba: ImovibAba; subAba?: ImovibSubAba };
    /** Critério que o "Calcular pelo alvo" sabe perseguir: o indicador e o mínimo exigido (abre o painel já preenchido). */
    alvo?: AlvoDoAchado;
}

export type AlvoDoAchado = { indicador: IndicadorAlvo; valor: number };

/** Critério do parecer → indicador do "Calcular pelo alvo". Exposição máxima não é indicador do alvo. */
const INDICADOR_DO_CRITERIO: Partial<Record<string, IndicadorAlvo>> = { tir_acima_da_tma: 'tir', margem_minima: 'margem', vpl_positivo: 'vpl' };

/** Lista lida do banco: os dados, ou o erro da leitura. */
export type Leitura<T> = { ok: true; dados: T } | { ok: false; erro: string };

export interface VersaoPublicadaDoEstudo {
    /** Título da oportunidade publicada. */
    titulo: string;
    label: string;
    results: NumerosComparados;
}

export interface DadosDaAuditoria {
    study: ImovibStudy;
    math: ImovibMathResult;
    /** 'AAAA-MM-DD' (VSO dos comparáveis). */
    hoje: string;
    comparaveis: Leitura<ImovibComparable[]>;
    riscos: Leitura<ImovibRisk[]>;
    dueDiligence: Leitura<ImovibLandChecklistItem[]>;
    socios: Leitura<ImovibPartner[]>;
    /** CUB do padrão + acréscimo (R$/m²); null = sem UF ou sem tabela para o padrão. */
    cub: Leitura<{ sugerido: number; rotulo: string } | null>;
    /** Só com empreendimento vinculado (undefined = não se aplica). */
    estudoXComercial?: Leitura<LinhaEstudoXComercial[]>;
    versoesPublicadas: Leitura<VersaoPublicadaDoEstudo[]>;
}

export const ROTULO_DO_TIPO: Record<TipoDoAchado, string> = {
    falta: 'Falta preencher',
    erro: 'Valor errado',
    discrepancia: 'Discrepância',
    resultado: 'Resultado',
};

export const ROTULO_DA_GRAVIDADE: Record<GravidadeDoAchado, string> = {
    trava: 'Impede a decisão',
    atencao: 'Conferir',
    info: 'Para saber',
};

const ORDEM_DA_GRAVIDADE: Record<GravidadeDoAchado, number> = { trava: 0, atencao: 1, info: 2 };
const ORDEM_DO_TIPO: Record<TipoDoAchado, number> = { erro: 0, falta: 1, discrepancia: 2, resultado: 3 };

/**
 * Aviso do motor → tipo e gravidade. O motor continua dono da regra e da mensagem; aqui só a classificação.
 * "trava": o número do estudo não vale como está (VGV zero, cronograma impossível, receita negativa…).
 */
const CLASSE_DO_AVISO: Record<ImovibAviso['codigo'], { tipo: TipoDoAchado; gravidade: GravidadeDoAchado }> = {
    sem_area: { tipo: 'falta', gravidade: 'trava' },
    sem_preco: { tipo: 'falta', gravidade: 'trava' },
    bloco_sem_preco: { tipo: 'falta', gravidade: 'atencao' },
    estrutura_do_estudo: { tipo: 'falta', gravidade: 'atencao' },
    cronograma_invalido: { tipo: 'erro', gravidade: 'trava' },
    recebimento_nao_soma_100: { tipo: 'erro', gravidade: 'trava' },
    receita_liquida_negativa: { tipo: 'erro', gravidade: 'trava' },
    custo_de_obra_negativo: { tipo: 'erro', gravidade: 'trava' },
    terreno_nao_soma_100: { tipo: 'erro', gravidade: 'atencao' },
    curva_de_desembolso_nao_soma_100: { tipo: 'erro', gravidade: 'atencao' },
    pos_chaves_sem_prazo: { tipo: 'erro', gravidade: 'atencao' },
    premissa_ajustada: { tipo: 'erro', gravidade: 'atencao' },
    premissa_ajustada_capital: { tipo: 'erro', gravidade: 'atencao' },
    pre_obra_sem_meses: { tipo: 'erro', gravidade: 'atencao' },
    distrato_sem_revenda: { tipo: 'erro', gravidade: 'atencao' },
    distrato_parcial: { tipo: 'erro', gravidade: 'atencao' },
    financiamento_nao_liberado: { tipo: 'erro', gravidade: 'atencao' },
    divida_quitada_no_fim: { tipo: 'erro', gravidade: 'atencao' },
    fontes_de_capital: { tipo: 'erro', gravidade: 'atencao' },
    estoque_nao_vendido: { tipo: 'discrepancia', gravidade: 'atencao' },
    permuta_em_dobro: { tipo: 'discrepancia', gravidade: 'atencao' },
    lancamento_antes_do_registro: { tipo: 'discrepancia', gravidade: 'atencao' },
    obra_antes_da_aprovacao: { tipo: 'discrepancia', gravidade: 'atencao' },
    blocos_fora_do_calculo: { tipo: 'discrepancia', gravidade: 'atencao' },
    espelho_sem_vinculo: { tipo: 'discrepancia', gravidade: 'atencao' },
    ret_sem_afetacao: { tipo: 'discrepancia', gravidade: 'atencao' },
    tir_multipla: { tipo: 'discrepancia', gravidade: 'info' },
    impostos_pelo_regime: { tipo: 'discrepancia', gravidade: 'info' },
};

/** Título curto de cada aviso (a mensagem do motor vira o detalhe). */
const TITULO_DO_AVISO: Record<ImovibAviso['codigo'], string> = {
    sem_area: 'Nenhuma tipologia com área',
    sem_preco: 'Sem preço de venda: VGV zerado',
    bloco_sem_preco: 'Torre sem preço de venda',
    estrutura_do_estudo: 'Estudo sem empreendimento vinculado',
    cronograma_invalido: 'Cronograma com mês ou duração impossível',
    recebimento_nao_soma_100: 'Perfil de recebimento não soma 100%',
    receita_liquida_negativa: 'Receita líquida negativa',
    custo_de_obra_negativo: 'Custo de obra negativo',
    terreno_nao_soma_100: 'Pagamento do terreno não soma 100%',
    curva_de_desembolso_nao_soma_100: 'Curva de desembolso não soma 100%',
    pos_chaves_sem_prazo: 'Pós-chaves sem prazo',
    premissa_ajustada: 'Premissa de vendas fora da faixa',
    premissa_ajustada_capital: 'Premissa do financiamento fora da faixa',
    pre_obra_sem_meses: 'Rubrica pré-obra sem mês para acontecer',
    distrato_sem_revenda: 'Distrato sem revenda',
    distrato_parcial: 'Distrato parcial',
    financiamento_nao_liberado: 'Financiamento não liberado',
    divida_quitada_no_fim: 'Dívida quitada só no fim',
    fontes_de_capital: 'Fonte de capital fora do prazo',
    estoque_nao_vendido: 'A curva não vende tudo no prazo',
    permuta_em_dobro: 'Permuta contada duas vezes',
    lancamento_antes_do_registro: 'Lançamento antes do registro da incorporação',
    obra_antes_da_aprovacao: 'Obra antes da aprovação do projeto',
    blocos_fora_do_calculo: 'Torre fora do cálculo',
    espelho_sem_vinculo: 'Unidade do espelho sem vínculo',
    ret_sem_afetacao: 'RET sem patrimônio de afetação',
    tir_multipla: 'Mais de uma TIR',
    impostos_pelo_regime: 'Impostos pelo regime',
};

/**
 * Premissas que pesam no resultado e quase nunca são as do padrão: cada uma vira um achado próprio
 * quando ainda está no padrão. As demais entram numa linha só ("N premissas no padrão").
 */
const PREMISSAS_CHAVE: Partial<Record<keyof ImovibStudy, { aba: ImovibAba; subAba?: ImovibSubAba }>> = {
    land_cost: { aba: 'premises', subAba: 'terreno' },
    sales_start_month: { aba: 'premises', subAba: 'cronograma' },
    sales_duration_months: { aba: 'premises', subAba: 'cronograma' },
    construction_start_month: { aba: 'premises', subAba: 'cronograma' },
    construction_duration_months: { aba: 'premises', subAba: 'cronograma' },
    revenue_handover_percent: { aba: 'receitas', subAba: 'curva' },
    discount_rate: { aba: 'viability_dynamic' },
    inflation_rate: { aba: 'viability_dynamic' },
    tax_regime: { aba: 'capex', subAba: 'impostos' },
};

const pct = (x: number, casas = 1) => `${x.toLocaleString('pt-BR', { maximumFractionDigits: casas })}%`;
const brl = (x: number) => x.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const valorDoMemorial = (v: number | string | null, unidade: string) =>
    v == null ? '—' : typeof v === 'number' ? `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}${unidade ? ` ${unidade}` : ''}` : v;

export function auditarEstudo(d: DadosDaAuditoria): AchadoDaAuditoria[] {
    const { study, math } = d;
    const achados: AchadoDaAuditoria[] = [];
    const add = (a: Omit<AchadoDaAuditoria, 'id'> & { chave?: string }) => {
        const { chave, ...resto } = a;
        achados.push({ ...resto, id: chave ? `${a.codigo}:${chave}` : a.codigo });
    };
    const naoConferido = (codigo: string, oQue: string, erro: string, onde: AchadoDaAuditoria['onde']) =>
        add({ codigo, tipo: 'erro', gravidade: 'atencao', titulo: `Não deu para conferir ${oQue}`, detalhe: erro, onde });

    // ── 1. Avisos do motor ──────────────────────────────────────────────────
    math.avisos.forEach((a, i) => {
        const c = CLASSE_DO_AVISO[a.codigo];
        add({ codigo: `motor:${a.codigo}`, chave: String(i), tipo: c.tipo, gravidade: c.gravidade, titulo: TITULO_DO_AVISO[a.codigo], detalhe: a.mensagem, onde: { aba: a.aba, subAba: a.subAba } });
    });

    // ── 2. Premissas no padrão e sem fonte (memorial) ───────────────────────
    const memorial = memorialDePremissas(study);
    const outrasNoPadrao: string[] = [];
    for (const l of memorial) {
        if (!l.ehPadrao) continue;
        const onde = PREMISSAS_CHAVE[l.campo];
        if (onde) {
            add({
                codigo: 'premissa_no_padrao', chave: String(l.campo), tipo: 'falta', gravidade: 'atencao',
                titulo: `${l.premissa} está no padrão`,
                detalhe: 'O cálculo usa o valor padrão do sistema. Informe o valor deste estudo (ou registre no Memorial que o padrão vale).',
                valor: valorDoMemorial(l.valor, l.unidade), onde,
            });
        } else outrasNoPadrao.push(l.premissa);
    }
    if (outrasNoPadrao.length) {
        add({
            codigo: 'premissas_no_padrao', tipo: 'falta', gravidade: 'info',
            titulo: `${outrasNoPadrao.length} outras premissas no padrão`,
            // Os 8 primeiros e quantos sobram: a lista inteira está no Memorial.
            detalhe: outrasNoPadrao.length > 8 ? `${outrasNoPadrao.slice(0, 8).join(', ')} e mais ${outrasNoPadrao.length - 8}.` : `${outrasNoPadrao.join(', ')}.`,
            onde: { aba: 'premises', subAba: 'memorial' },
        });
    }
    const semFonte = premissasSemFonte(memorial);
    if (semFonte > 0) {
        add({
            codigo: 'premissas_sem_fonte', tipo: 'falta', gravidade: 'info',
            titulo: `${semFonte} de ${memorial.length} premissas sem fonte`,
            detalhe: 'De onde veio cada número (pesquisa, cotação, contrato) fica registrado no Memorial e sai no relatório.',
            onde: { aba: 'premises', subAba: 'memorial' },
        });
    }

    // ── 3. Comparáveis: existência, preço e VSO ─────────────────────────────
    if (!d.comparaveis.ok) {
        naoConferido('leitura:comparaveis', 'os comparáveis de mercado', d.comparaveis.erro, { aba: 'premises', subAba: 'mercado' });
    } else {
        const resumo = resumoDosComparaveis(d.comparaveis.dados, d.hoje);
        if (resumo.n === 0) {
            add({ codigo: 'sem_comparaveis', tipo: 'falta', gravidade: 'atencao', titulo: 'Nenhum comparável de mercado', detalhe: 'Sem comparáveis, o preço e a velocidade de vendas do estudo não têm com o que ser conferidos.', onde: { aba: 'premises', subAba: 'mercado' } });
        } else if (resumo.precoM2Medio == null) {
            add({ codigo: 'comparaveis_sem_preco', tipo: 'falta', gravidade: 'atencao', titulo: 'Nenhum comparável com preço/m²', onde: { aba: 'premises', subAba: 'mercado' } });
        }
        const precoDoEstudo = math.produto.vgvPorM2Privativo ?? 0;
        const posicao = posicaoDoPreco(precoDoEstudo, resumo);
        if (posicao != null && Math.abs(posicao) > L.precoVersusComparaveisPct) {
            add({
                codigo: 'preco_fora_do_mercado', tipo: 'discrepancia', gravidade: 'atencao',
                titulo: `Preço ${pct(Math.abs(posicao), 0)} ${posicao > 0 ? 'acima' : 'abaixo'} da média dos comparáveis`,
                detalhe: `Fora da faixa de ±${L.precoVersusComparaveisPct}% em volta da média de ${resumo.n} comparável(is).`,
                valor: `${brl(precoDoEstudo)}/m²`, referencia: `${brl(resumo.precoM2Medio!)}/m²`,
                onde: { aba: 'capex', subAba: 'obra' },
            });
        }
        // VSO: só quando a curva é VSO (nas outras curvas a velocidade sobre o estoque não é constante).
        const tipoDaCurva = study.sales_curve_type ?? IMOVIB_DEFAULTS.sales_curve_type;
        const vsoDoEstudo = study.sales_vso_percent ?? IMOVIB_DEFAULTS.sales_vso_percent;
        const vsoReferencia = resumo.vsoMediaMensal ?? study.vso_regional_percent ?? null;
        if (tipoDaCurva === 'vso' && vsoReferencia != null && vsoReferencia > 0 && vsoDoEstudo > vsoReferencia * L.vsoVersusReferenciaVezes) {
            add({
                codigo: 'vso_acima_da_referencia', tipo: 'discrepancia', gravidade: 'atencao',
                titulo: `VSO da curva ${(vsoDoEstudo / vsoReferencia).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}× a de referência`,
                detalhe: `Referência: ${resumo.vsoMediaMensal != null ? 'média dos comparáveis' : 'VSO regional do estudo'}. Acima de ${L.vsoVersusReferenciaVezes}×, conferir.`,
                valor: `${pct(vsoDoEstudo)} ao mês`, referencia: `${pct(vsoReferencia)} ao mês`,
                onde: { aba: 'receitas', subAba: 'curva' },
            });
        }
    }

    // ── 4. Custo de obra × CUB ──────────────────────────────────────────────
    if (!d.cub.ok) {
        naoConferido('leitura:cub', 'o custo de obra com o CUB', d.cub.erro, { aba: 'capex', subAba: 'obra' });
    } else if (d.cub.dados) {
        const { sugerido, rotulo } = d.cub.dados;
        const custos: { chave: string; nome: string; custo: number }[] =
            study.capex_mode === 'simplified' && study.capex_simplified_cost_sqm
                ? [{ chave: 'simplificado', nome: 'CAPEX simplificado', custo: study.capex_simplified_cost_sqm }]
                : (study.blocks ?? []).filter(b => (b.construction_cost_sqm ?? 0) > 0).map(b => ({ chave: b.id, nome: b.name, custo: b.construction_cost_sqm! }));
        for (const c of custos) {
            const desvio = (c.custo / sugerido - 1) * 100;
            if (Math.abs(desvio) <= L.custoVersusCubPct) continue;
            add({
                codigo: 'custo_fora_do_cub', chave: c.chave, tipo: 'discrepancia', gravidade: 'atencao',
                titulo: `${c.nome}: custo de obra ${pct(Math.abs(desvio), 0)} ${desvio > 0 ? 'acima' : 'abaixo'} do CUB + acréscimo`,
                detalhe: `Referência ${rotulo}. Fora da faixa de ±${L.custoVersusCubPct}%, conferir.`,
                valor: `${brl(c.custo)}/m²`, referencia: `${brl(sugerido)}/m²`,
                onde: { aba: 'capex', subAba: 'obra' },
            });
        }
    }

    // ── 5. Terreno e obra sobre o VGV ───────────────────────────────────────
    const tma = study.discount_rate ?? IMOVIB_DEFAULTS.discount_rate;
    const ind = calcularIndicadores(math, tma);
    const faixa = (codigo: string, rotulo: string, x: number | null, f: { min: number; max: number }, onde: AchadoDaAuditoria['onde']) => {
        if (x == null) return;
        const v = x * 100;
        if (v >= f.min && v <= f.max) return;
        add({
            codigo, tipo: 'discrepancia', gravidade: 'info',
            titulo: `${rotulo} ${v < f.min ? 'abaixo' : 'acima'} da faixa usual`,
            valor: pct(v), referencia: `${f.min}% a ${f.max}% do VGV`, onde,
        });
    };
    faixa('terreno_sobre_vgv', 'Terreno sobre o VGV', ind.terrenoSobreVgv, L.terrenoSobreVgvPct, { aba: 'premises', subAba: 'terreno' });
    faixa('obra_sobre_vgv', 'Obra sobre o VGV', ind.obraSobreVgv, L.obraSobreVgvPct, { aba: 'capex', subAba: 'obra' });

    // ── 6. Due diligence do terreno ─────────────────────────────────────────
    if (!d.dueDiligence.ok) {
        naoConferido('leitura:due_diligence', 'a due diligence', d.dueDiligence.erro, { aba: 'premises', subAba: 'terreno' });
    } else if (d.dueDiligence.dados.length === 0) {
        add({ codigo: 'due_diligence_nao_comecou', tipo: 'falta', gravidade: 'atencao', titulo: 'Due diligence do terreno não começou', detalhe: 'Crie o checklist em Premissas › Terreno.', onde: { aba: 'premises', subAba: 'terreno' } });
    } else {
        const itens = d.dueDiligence.dados;
        for (const i of itens.filter(itemDaDueDiligenceQueTrava)) {
            add({
                codigo: 'due_diligence_trava', chave: i.id, tipo: 'falta', gravidade: 'trava',
                titulo: `Due diligence: ${i.label}`,
                detalhe: `${i.status === 'problema' ? 'Com problema' : 'Pendente'}, criticidade ${i.criticidade}: trava a aprovação no Comitê.`,
                onde: { aba: 'premises', subAba: 'terreno' },
            });
        }
        const resto = itens.filter(i => !itemDaDueDiligenceQueTrava(i));
        const pendentes = resto.filter(i => i.status === 'pendente');
        const problemas = resto.filter(i => i.status === 'problema');
        if (problemas.length) add({ codigo: 'due_diligence_problema', tipo: 'discrepancia', gravidade: 'atencao', titulo: `${problemas.length} item(ns) da due diligence com problema`, detalhe: problemas.map(i => i.label).join(', '), onde: { aba: 'premises', subAba: 'terreno' } });
        if (pendentes.length) add({ codigo: 'due_diligence_pendente', tipo: 'falta', gravidade: 'info', titulo: `${pendentes.length} item(ns) da due diligence pendente(s)`, detalhe: pendentes.map(i => i.label).join(', '), onde: { aba: 'premises', subAba: 'terreno' } });
    }

    // ── 7. Riscos ───────────────────────────────────────────────────────────
    if (!d.riscos.ok) {
        naoConferido('leitura:riscos', 'os riscos', d.riscos.erro, { aba: 'risk_scenarios' });
    } else if (d.riscos.dados.length === 0) {
        add({ codigo: 'sem_riscos', tipo: 'falta', gravidade: 'atencao', titulo: 'Nenhum risco cadastrado', detalhe: 'Todo estudo tem riscos; sem eles, o Comitê e o investidor não veem como cada um é tratado.', onde: { aba: 'risk_scenarios' } });
    } else {
        for (const r of d.riscos.dados) {
            if (riscoQueTrava(r)) {
                add({
                    codigo: 'risco_trava', chave: r.id, tipo: 'resultado', gravidade: 'trava', titulo: `Risco ${nivelDoRiscoDoEstudo(r) === 'critico' ? 'crítico' : 'alto'} em aberto: ${r.description}`,
                    detalhe: `Probabilidade ${r.probability} × impacto ${r.impact}, ${rotuloDaSituacao(r.status).toLowerCase()}. Trava a aprovação no Comitê até ficar mitigado, aceito ou encerrado.`,
                    onde: { aba: 'risk_scenarios' },
                });
            } else if (riscoEmAberto(r) && !r.mitigation?.trim()) {
                add({ codigo: 'risco_sem_tratamento', chave: r.id, tipo: 'falta', gravidade: 'atencao', titulo: `Risco sem "como é tratado": ${r.description}`, onde: { aba: 'risk_scenarios' } });
            }
        }
    }

    // ── 8. Sócios ───────────────────────────────────────────────────────────
    if (!d.socios.ok) {
        naoConferido('leitura:socios', 'os sócios', d.socios.erro, { aba: 'capital', subAba: 'socios' });
    } else {
        avisosDasParticipacoes(d.socios.dados).forEach((mensagem, i) =>
            add({ codigo: 'socios_nao_somam_100', chave: String(i), tipo: 'erro', gravidade: 'atencao', titulo: 'Participação dos sócios não soma 100%', detalhe: mensagem, onde: { aba: 'capital', subAba: 'socios' } }));
    }

    // ── 9. Estudo × Comercial ───────────────────────────────────────────────
    if (d.estudoXComercial && !d.estudoXComercial.ok) {
        naoConferido('leitura:estudo_x_comercial', 'o espelho do estudo com o Comercial', d.estudoXComercial.erro, { aba: 'acompanhamento' });
    } else if (d.estudoXComercial?.ok) {
        const linhas = d.estudoXComercial.dados;
        const status = linhas.filter(l => l.statusDifere).length;
        const preco = linhas.filter(l => l.precoDifere).length;
        if (status || preco) {
            add({
                codigo: 'estudo_x_comercial', tipo: 'discrepancia', gravidade: 'atencao',
                titulo: 'Espelho do estudo diferente do Comercial',
                detalhe: [status ? `${status} unidade(s) com status diferente` : '', preco ? `${preco} com preço diferente` : ''].filter(Boolean).join(' e ') + '. O Comercial é a fonte; atualize o estudo em Acompanhamento.',
                onde: { aba: 'acompanhamento' },
            });
        }
    }

    // ── 10. Versão publicada que o estudo já não bate ──────────────────────
    if (!d.versoesPublicadas.ok) {
        naoConferido('leitura:versoes', 'as versões publicadas', d.versoesPublicadas.erro, { aba: 'versoes' });
    } else {
        // A mesma conta da aba Versões (o motor de novo só quando há versão publicada).
        const atual = d.versoesPublicadas.dados.length ? numerosParaComparar(study) : null;
        for (const v of d.versoesPublicadas.dados) {
            const dif = diferencasDaVersaoPublicada(v.results, atual!);
            if (!dif.length) continue;
            add({
                codigo: 'versao_publicada_desatualizada', chave: v.label, tipo: 'discrepancia', gravidade: 'atencao',
                titulo: `"${v.titulo}" mostra números que o estudo já não tem`,
                detalhe: `${v.label}: ${textoDasDiferencas(dif)}. Congele uma versão nova e troque na oportunidade, se a mudança deve ir ao investidor.`,
                onde: { aba: 'versoes' },
            });
        }
    }

    // ── 11. Critérios do parecer ────────────────────────────────────────────
    for (const c of criteriosDoParecer(study, math, ind)) {
        if (c.atende !== false) continue;
        const fmt = (x: number | null) => (x == null ? '—' : c.unidade === 'R$' ? brl(x) : `${x.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}${c.unidade === '%' ? '%' : '% a.a.'}`);
        const indicador = INDICADOR_DO_CRITERIO[c.id];
        add({
            codigo: 'criterio_nao_atendido', chave: c.id, tipo: 'resultado', gravidade: 'info', titulo: `${c.rotulo}: não atende`, valor: fmt(c.valor), referencia: fmt(c.minimo), onde: { aba: 'executive_summary' },
            ...(indicador && c.minimo != null ? { alvo: { indicador, valor: c.minimo } } : {}),
        });
    }

    return achados.sort((a, b) =>
        ORDEM_DA_GRAVIDADE[a.gravidade] - ORDEM_DA_GRAVIDADE[b.gravidade] || ORDEM_DO_TIPO[a.tipo] - ORDEM_DO_TIPO[b.tipo]);
}

/** Contagem por gravidade (rótulo da aba, atalho do Resumo). */
export function contagemDaAuditoria(achados: readonly AchadoDaAuditoria[]): Record<GravidadeDoAchado, number> {
    const c: Record<GravidadeDoAchado, number> = { trava: 0, atencao: 0, info: 0 };
    for (const a of achados) c[a.gravidade]++;
    return c;
}
