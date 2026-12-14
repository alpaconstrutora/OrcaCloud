/**
 * Riscos, comparáveis de mercado e due diligence da VERSÃO publicada, para o investidor
 * (plano docs/planos/2026-11-21-imovib-oportunidades-consolidacao.md, item 2.3).
 *
 * Antes o investidor via a "matriz de riscos" digitada no formulário da oportunidade (risks_json)
 * e um gráfico de concorrentes com 5% e 12% fixos; as listas da versão só iam ao PDF. Agora as três
 * listas saem da versão (`vp.relatorio`, já recortada no banco — fn_investor_portal_get_versao).
 *
 * 30/11/2026 (avaliação da Viabilidade do ponto de vista do investidor): os riscos vêm primeiro, do mais severo ao
 * menos, cada um com "como é tratado" em destaque (a tabela de cinco colunas escondia a mitigação); os marcados
 * "Só uso interno" já chegam fora. Comparáveis, due diligence e os números detalhados do estudo são evidência —
 * ficam recolhidos em "Evidências do estudo", com o resumo à vista ("14 de 14 itens conferidos").
 *
 * 14/12/2026 (F5 do plano docs/planos/2026-12-14-imovib-mercado-do-painel.md): as leituras do Painel do mercado
 * que o usuário marcou "Mostrar ao investidor" no estudo entram nas evidências — tabela congelada, recorte e data.
 */
import React from 'react';
import type { VersaoPublicada } from '../../../utils/imovibVersoes';
import { rotuloDaCategoria, rotuloDaSituacao, severidade, corDaSeveridade, nivelDoRiscoDoEstudo } from '../../../constants/imovibRiscos';
import { RISK_ROTULO } from '../../../types/risk';
import { vsoDoComparavel, type ImovibComparable } from '../../../utils/imovibMercado';
import { ROTULO_DA_SITUACAO_DD, resumoDaDueDiligence } from '../../ImovibDueDiligenceCard';
import { Th, Td, fmtBRL } from '../../portal/PortalKit';
import type { ImovibRisk, ImovibLandChecklistItem, ImovibLeituraDoMercado } from '../../../types';
import { descreverRecorte, type RecorteDaLeitura } from '../../../utils/opuraMarketLeituras';

const pct = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/**
 * Lista vazia: o gestor vê o aviso (para saber o que falta no estudo); o investidor não vê a seção —
 * "O estudo não registrou riscos" diante de quem vai aportar é pior que a seção ausente (item 19 do plano
 * docs/planos/2026-11-28-portal-investidor-captacao.md).
 */
const Bloco: React.FC<{ titulo: string; vazio: string; temLinhas: boolean; vazioVisivel: boolean; children: React.ReactNode }> = ({ titulo, vazio, temLinhas, vazioVisivel, children }) => {
    if (!temLinhas && !vazioVisivel) return null;
    return (
        <section className="space-y-2" aria-label={titulo}>
            <h4 className="text-[15px] font-semibold text-[#1F2430]">{titulo}</h4>
            {temLinhas
                ? <div className="overflow-x-auto border border-[#ECECEF] rounded-[10px]">{children}</div>
                : <p className="text-sm text-[#5F6573]">{vazio} O investidor não vê esta seção enquanto ela estiver vazia.</p>}
        </section>
    );
};

type ColunaDoComparavel = { rotulo: string; tem: (c: ImovibComparable, dia: string) => boolean; valor: (c: ImovibComparable, dia: string) => string };

/** Colunas dos comparáveis: só as que algum comparável preencheu (no Garden, 4 das 6 vinham vazias). */
const COLUNAS_DO_COMPARAVEL: ColunaDoComparavel[] = [
    { rotulo: 'Preço/m²', tem: c => !!c.price_sqm, valor: c => (c.price_sqm ? fmtBRL(Number(c.price_sqm)) : '—') },
    { rotulo: 'Vendidas / total', tem: c => c.sold_units != null || c.total_units != null, valor: c => `${c.sold_units ?? '—'} / ${c.total_units ?? '—'}` },
    {
        rotulo: 'VSO ao mês',
        tem: (c, dia) => vsoDoComparavel(c, dia) != null,
        valor: (c, dia) => {
            const v = vsoDoComparavel(c, dia);
            return typeof v === 'number' ? pct(v) : v === 'esgotado' ? 'esgotado' : v === 'futuro' ? 'a lançar' : '—';
        },
    },
    { rotulo: 'Valorização ao ano', tem: c => c.appreciation_pct != null, valor: c => (c.appreciation_pct != null ? pct(Number(c.appreciation_pct)) : '—') },
    { rotulo: 'Distância', tem: c => c.distance_km != null, valor: c => (c.distance_km != null ? `${Number(c.distance_km).toLocaleString('pt-BR')} km` : '—') },
];

const ListasDaVersao: React.FC<{
    versaoPublicada: Pick<VersaoPublicada, 'relatorio'>;
    /** Gestor no app: mostra a seção vazia com o aviso. Investidor (link): seção vazia não aparece. */
    vazioVisivel?: boolean;
    /** Orçamento, fluxo anual e premissas da versão (DetalhamentoDoEstudo): entram nas evidências, recolhidos. */
    detalhamento?: React.ReactNode;
}> = ({ versaoPublicada, vazioVisivel = false, detalhamento }) => {
    const riscos = [...((versaoPublicada.relatorio?.riscos ?? []) as ImovibRisk[])].sort((a, b) => severidade(b) - severidade(a));
    const comparaveis = (versaoPublicada.relatorio?.comparaveis ?? []) as ImovibComparable[];
    const dd = (versaoPublicada.relatorio?.dueDiligence ?? []) as ImovibLandChecklistItem[];
    const leituras = (versaoPublicada.relatorio?.leituras ?? []) as ImovibLeituraDoMercado[];
    const dia = hoje();
    const colunas = COLUNAS_DO_COMPARAVEL.filter(col => comparaveis.some(c => col.tem(c, dia)));
    const rdd = resumoDaDueDiligence(dd);
    const conferidos = `${rdd.ok} de ${rdd.total} itens conferidos${rdd.problema ? `, ${rdd.problema} com problema` : ''}`;
    const temEvidencias = comparaveis.length > 0 || leituras.length > 0 || dd.length > 0 || !!detalhamento;
    if (!vazioVisivel && !riscos.length && !temEvidencias) return null;
    const partes = [
        comparaveis.length > 0 && `${comparaveis.length} ${comparaveis.length === 1 ? 'comparável' : 'comparáveis'} de mercado`,
        leituras.length > 0 && `${leituras.length} ${leituras.length === 1 ? 'leitura' : 'leituras'} do mercado`,
        dd.length > 0 && `due diligence: ${conferidos}`,
        !!detalhamento && 'orçamento, fluxo anual e premissas',
    ].filter(Boolean) as string[];
    return (
        <div className="space-y-6">
            {(riscos.length > 0 || vazioVisivel) && (
                <section className="space-y-2" aria-label="Riscos">
                    <div>
                        <h4 className="text-[15px] font-semibold text-[#1F2430]">Riscos</h4>
                        {riscos.length > 0 && <p className="text-[13px] text-[#5F6573] mt-0.5">Do mais severo ao menos severo, com o que está sendo feito em cada um.</p>}
                    </div>
                    {riscos.length > 0 ? (
                        <ul className="divide-y divide-[#F1F1F3] border border-[#ECECEF] rounded-[10px] bg-white/60">
                            {riscos.map(r => {
                                const s = severidade(r);
                                return (
                                    <li key={r.id} className="px-4 py-3 flex items-start gap-3">
                                        <span
                                            className={`shrink-0 mt-0.5 w-16 text-center text-xs font-semibold rounded-[6px] px-2 py-0.5 ${corDaSeveridade(s)}`}
                                            title={`Probabilidade ${r.probability} × impacto ${r.impact} = ${s} de 25`}
                                        >
                                            {RISK_ROTULO.nivel[nivelDoRiscoDoEstudo(r)]}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                                                <span className="font-medium text-[#1F2430]">{r.description}</span>
                                                <span className="text-[12px] text-[#5F6573]">{rotuloDaCategoria(r.category)} · {rotuloDaSituacao(r.status)}</span>
                                            </p>
                                            <p className="mt-1 text-[13px] text-[#4A505C]">
                                                <span className="font-medium text-[#1F2430]">Como é tratado: </span>{r.mitigation || 'sem tratamento registrado.'}
                                            </p>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : (
                        <p className="text-sm text-[#5F6573]">O estudo não registrou riscos nesta versão. O investidor não vê esta seção enquanto ela estiver vazia.</p>
                    )}
                </section>
            )}
            {(temEvidencias || vazioVisivel) && (
                <details className="group border border-[#ECECEF] rounded-[10px] bg-white/60">
                    <summary className="cursor-pointer list-none px-4 py-3 flex items-start justify-between gap-3 [&::-webkit-details-marker]:hidden">
                        <span className="min-w-0">
                            <span className="block text-[15px] font-semibold text-[#1F2430]">Evidências do estudo</span>
                            <span className="block text-[13px] text-[#5F6573] mt-0.5">
                                {partes.length ? partes.join(' · ') : 'Sem comparáveis, due diligence ou detalhamento nesta versão.'}
                            </span>
                        </span>
                        <span className="shrink-0 text-[13px] font-medium text-[#1F2430] group-open:hidden">Ver</span>
                        <span className="shrink-0 text-[13px] font-medium text-[#1F2430] hidden group-open:inline">Recolher</span>
                    </summary>
                    <div className="px-4 pb-4 space-y-6">
                        <Bloco titulo="Mercado: empreendimentos comparáveis" vazio="O estudo não registrou comparáveis nesta versão." temLinhas={comparaveis.length > 0} vazioVisivel={vazioVisivel}>
                            <table className="w-full">
                                <thead><tr><Th>Empreendimento</Th>{colunas.map(col => <Th key={col.rotulo} className="text-right">{col.rotulo}</Th>)}</tr></thead>
                                <tbody className="divide-y divide-[#F1F1F3]">
                                    {comparaveis.map(c => (
                                        <tr key={c.id}>
                                            <Td>{c.name}</Td>
                                            {colunas.map(col => <Td key={col.rotulo} className="text-right tabular-nums">{col.valor(c, dia)}</Td>)}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </Bloco>
                        <Bloco titulo="Mercado: leituras dos anúncios da região" temLinhas={leituras.length > 0} vazioVisivel={vazioVisivel}
                            vazio='Nenhuma leitura do Painel do mercado marcada "Mostrar ao investidor" nesta versão (Premissas › Mercado do estudo).'>
                            <ul className="divide-y divide-[#F1F1F3]">
                                {leituras.map(l => (
                                    <li key={l.id} className="py-3 space-y-2">
                                        <div className="px-5">
                                            <p className="text-sm font-medium text-[#1F2430]">{l.titulo}</p>
                                            <p className="text-[12px] text-[#5F6573]">
                                                {descreverRecorte(l.recorte as unknown as RecorteDaLeitura)} · Ópura Market, lido em {new Date(l.lida_em).toLocaleDateString('pt-BR')} · {l.n_anuncios === 1 ? '1 anúncio' : `${l.n_anuncios} anúncios`}
                                            </p>
                                        </div>
                                        <table className="w-full" aria-label={l.titulo}>
                                            <thead><tr>{l.tabela.colunas.map((c, i) => <Th key={c} className={i > 0 ? 'text-right' : undefined}>{c}</Th>)}</tr></thead>
                                            <tbody className="divide-y divide-[#F1F1F3]">
                                                {l.tabela.linhas.map((linha, n) => (
                                                    <tr key={n}>{linha.map((v, i) => <Td key={i} className={i > 0 ? 'text-right tabular-nums' : undefined}>{v}</Td>)}</tr>
                                                ))}
                                            </tbody>
                                        </table>
                                        {l.nota && <p className="px-5 text-[12px] text-[#5F6573]">{l.nota}</p>}
                                    </li>
                                ))}
                            </ul>
                        </Bloco>
                        <Bloco titulo="Due diligence do terreno" vazio="O estudo não registrou a due diligence nesta versão." temLinhas={dd.length > 0} vazioVisivel={vazioVisivel}>
                            <details>
                                <summary className="cursor-pointer px-5 py-3 text-sm text-[#1F2430]">
                                    {conferidos}. <span className="font-medium underline underline-offset-2">Ver os itens</span>
                                </summary>
                                <table className="w-full">
                                    <thead><tr><Th>Item</Th><Th>Situação</Th><Th>Observação</Th></tr></thead>
                                    <tbody className="divide-y divide-[#F1F1F3]">
                                        {dd.map(i => (
                                            <tr key={i.id}>
                                                <Td>{i.label}</Td>
                                                <Td>{ROTULO_DA_SITUACAO_DD[i.status] ?? i.status}</Td>
                                                <Td>{i.notes || '—'}</Td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </details>
                        </Bloco>
                        {detalhamento}
                    </div>
                </details>
            )}
        </div>
    );
};

export default ListasDaVersao;
