/**
 * A VITRINE da oportunidade: todos os números vêm da versão congelada do Imovib, e o local e a obra, do
 * empreendimento do estudo. Nada é digitado na oportunidade (decisões D1/D2 do plano
 * docs/planos/2026-11-21-imovib-oportunidades-consolidacao.md, Fase 2; antes, desde 16/11/2026, só
 * VGV/retorno/TIR vinham da versão e o resto do formulário).
 *
 * Fontes (as mesmas na lista do gestor e na do portal):
 *  - `indicadores_da_versao` = `snapshot.calculo.investidor.indicadores` (utils/imovibCalculoDaVersao.ts);
 *  - `resultados_da_versao`  = `results` da versão (prazo e custos do congelamento, utils/imovibVersoes.ts);
 *  - `local`                 = empreendimento ligado ao estudo.
 *
 * Retorno sobre o capital = o do Imovib: lucro líquido ÷ exposição máxima (a conta de `retornoSobreCapital` em
 * utils/imovibIndicadores.ts). Sem exposição, não há retorno. Até 02/12/2026 se chamava "ROI" aqui; no Imovib, ROI
 * é lucro ÷ custo total (#927) — o mesmo nome com dois números confundia o investidor.
 * Sem versão: todos os números são null ("—"); rascunho sem versão não mostra número nenhum.
 * Testes: __tests__/oportunidadeNumerosDaVersao.test.ts.
 */
import type { InvestorOpportunity } from '../services/investorPortalService';
import { midiasDaCapa, type MidiaDaCapa } from './capaDaOportunidade';
import { captacaoDaVitrine, type Captacao } from './oportunidadeCaptacao';

export interface NumerosDaVitrine {
    vgv: number | null;
    /** % a.a.; null = sem TIR. */
    tir_pct: number | null;
    /** Retorno sobre o capital: % do lucro sobre a exposição máxima (não é o ROI, que é sobre o custo total). */
    retorno_capital_pct: number | null;
    lucro_liquido: number | null;
    exposicao_maxima: number | null;
    /** Meses do primeiro ao último fluxo do estudo. */
    prazo_meses: number | null;
    /**
     * Custo total da versão (terreno, obra, rubricas — o mesmo do ROI). Versão congelada antes de 02/12/2026 não o
     * guardava: aí é obra + terreno, e `custo_so_obra_e_terreno` avisa o rótulo (auditoria de 03/12/2026).
     */
    custo_total: number | null;
    custo_so_obra_e_terreno: boolean;
    /** TMA do estudo, % a.a. — a régua do simulador. */
    tma: number | null;
    /** VPL da versão à TMA: quanto o projeto rende ACIMA da TMA, a valor presente. */
    vpl: number | null;
    multiplo: number | null;
    cidade: string | null;
    uf: string | null;
    obra_id: string | null;
    /** Tem versão com números congelados. */
    comVersao: boolean;
    /** Capa: a escolhida (thumbnail_url) ou a primeira foto do empreendimento — sempre IMAGEM (listas, miniaturas). */
    capa: string | null;
    /** As mídias da capa da Apresentação (imagens e vídeos que se alternam) — utils/capaDaOportunidade.ts. */
    capas: MidiaDaCapa[];
    /** Meta da versão e dinheiro real da SPE (Fase 4). */
    captacaoReal: Captacao;
}

export type OportunidadeNaVitrine = InvestorOpportunity & NumerosDaVitrine;

const finito = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function numerosDaVitrine(o: Pick<InvestorOpportunity, 'indicadores_da_versao' | 'resultados_da_versao' | 'local'> & Partial<Pick<InvestorOpportunity, 'thumbnail_url' | 'capa_midias' | 'fotos' | 'captacao'>>): NumerosDaVitrine {
    const ind = o.indicadores_da_versao ?? null;
    const res = o.resultados_da_versao ?? null;
    const lucro = finito(ind?.lucroLiquido);
    const exposicao = finito(ind?.exposicaoMaxima);
    const retorno = lucro != null && exposicao != null && exposicao > 0 && !ind?.semExposicao ? (lucro / exposicao) * 100 : null;
    const obra = finito(res?.custoObra);
    const terreno = finito(res?.terreno);
    const custoTotal = finito(res?.custoTotal);
    const prazo = finito(res?.duracao);
    return {
        vgv: finito(ind?.vgv),
        tir_pct: finito(ind?.tirAnual),
        retorno_capital_pct: retorno,
        lucro_liquido: lucro,
        exposicao_maxima: exposicao,
        prazo_meses: prazo != null && prazo > 0 ? prazo : null,
        custo_total: custoTotal ?? (obra != null || terreno != null ? (obra ?? 0) + (terreno ?? 0) : null),
        custo_so_obra_e_terreno: custoTotal == null,
        tma: finito(ind?.tma),
        vpl: finito(ind?.vpl),
        multiplo: finito(ind?.multiplo),
        cidade: o.local?.cidade || null,
        uf: o.local?.uf || null,
        obra_id: o.local?.obra_id || null,
        comVersao: !!ind,
        capa: o.thumbnail_url?.trim() || o.fotos?.[0]?.url || null,
        capas: midiasDaCapa(o),
        captacaoReal: captacaoDaVitrine(o.captacao ?? (ind ? { exposicao_maxima: finito(ind.exposicaoMaxima) } : null)),
    };
}

export function naVitrine<T extends InvestorOpportunity>(o: T): T & NumerosDaVitrine {
    return { ...o, ...numerosDaVitrine(o) };
}

/**
 * Publicar versão com VPL negativo (TIR abaixo da taxa mínima): o app avisa e deixa publicar (decisão do usuário,
 * 30/11/2026). Devolve o texto do aviso, ou null quando não há o que avisar.
 */
export function avisoDeRetornoAbaixoDaTaxa(r: { vpl?: number | null; tirAnual?: number | null } | null | undefined): string | null {
    if (r?.vpl == null || !Number.isFinite(r.vpl) || r.vpl >= 0) return null;
    const vpl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(r.vpl);
    const tir = r.tirAnual != null && Number.isFinite(r.tirAnual) ? ` e a TIR é ${r.tirAnual.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% a.a.` : '';
    return `Nesta versão o VPL é ${vpl}${tir}: o investidor verá um retorno abaixo da taxa mínima. Publicar mesmo assim?`;
}
