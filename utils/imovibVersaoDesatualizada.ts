/**
 * Versão publicada desatualizada (item 5.1 do plano
 * docs/planos/2026-11-21-imovib-oportunidades-consolidacao.md): o investidor vê os números CONGELADOS;
 * quando o estudo muda depois, o gestor precisa saber que a vitrine ficou para trás.
 * Compara os números que a vitrine mostra. Puro; testes em __tests__/imovibVersaoDesatualizada.test.ts.
 *
 * 30/11/2026 (divergência do Garden: Oportunidade 41 unidades × Imovib 38): entram também custo de obra, margem
 * líquida e unidades à venda — a versão de 16/11 estava com a Torre B sem preço nem custo, e o aviso só olhava 4
 * números. Os opcionais só comparam quando os dois lados têm.
 */
import type { ImovibStudy } from '../types';
import { computeImovibMath } from './imovibMotor';
import { resultadosDoEstudo } from './imovibVersoes';

export interface NumerosComparados {
    vgv: number;
    vpl: number;
    /** % a.a.; null = sem TIR. */
    tirAnual: number | null;
    exposicaoMaxima: number;
    custoObra?: number | null;
    /** % sobre o VGV. */
    margemLiquidaPct?: number | null;
    unidades?: number | null;
}

export interface DiferencaDaVersao {
    rotulo: string;
    antes: string;
    agora: string;
}

const brl = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(v);
const pct = (v: number | null) => (v == null ? 'sem TIR' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% a.a.`);

/** Diferenças acima do arredondamento: R$ 1 nos valores, 0,01 p.p. na TIR. */
export function diferencasDaVersaoPublicada(versao: NumerosComparados, atual: NumerosComparados): DiferencaDaVersao[] {
    const out: DiferencaDaVersao[] = [];
    const reais: [string, keyof NumerosComparados][] = [['VGV', 'vgv'], ['VPL', 'vpl'], ['Capital máximo exigido', 'exposicaoMaxima']];
    for (const [rotulo, k] of reais) {
        const a = Number(versao[k]) || 0;
        const b = Number(atual[k]) || 0;
        if (Math.abs(a - b) >= 1) out.push({ rotulo, antes: brl(a), agora: brl(b) });
    }
    if (versao.custoObra != null && atual.custoObra != null && Math.abs(versao.custoObra - atual.custoObra) >= 1) {
        out.push({ rotulo: 'Custo de obra', antes: brl(versao.custoObra), agora: brl(atual.custoObra) });
    }
    const ta = versao.tirAnual;
    const tb = atual.tirAnual;
    if ((ta == null) !== (tb == null) || (ta != null && tb != null && Math.abs(ta - tb) >= 0.01)) {
        out.push({ rotulo: 'TIR', antes: pct(ta), agora: pct(tb) });
    }
    const ma = versao.margemLiquidaPct;
    const mb = atual.margemLiquidaPct;
    if (ma != null && mb != null && Math.abs(ma - mb) >= 0.01) {
        out.push({ rotulo: 'Margem líquida', antes: `${ma.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`, agora: `${mb.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%` });
    }
    if (versao.unidades != null && atual.unidades != null && versao.unidades !== atual.unidades) {
        out.push({ rotulo: 'Unidades à venda', antes: String(versao.unidades), agora: String(atual.unidades) });
    }
    return out;
}

/** Os números do estudo que o aviso compara, pelo motor (o mesmo que congela a versão). */
export function numerosParaComparar(study: ImovibStudy): NumerosComparados {
    const r = resultadosDoEstudo(study);
    return {
        vgv: r.vgv, vpl: r.vpl, tirAnual: r.tirAnual, exposicaoMaxima: r.exposicaoMaxima,
        custoObra: r.custoObra, margemLiquidaPct: r.margemLiquidaPct,
        unidades: computeImovibMath(study).produto.unidadesVendaveis,
    };
}

export const textoDasDiferencas = (d: DiferencaDaVersao[]) => d.map(x => `${x.rotulo} ${x.antes} → ${x.agora}`).join('; ');
