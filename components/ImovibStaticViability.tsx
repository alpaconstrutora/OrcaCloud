import React from 'react';
import { ImovibStudy } from '../types';
import { Calculator, TrendingUp, DollarSign, Activity, Percent, Home, Tag, Building2, HardHat } from 'lucide-react';
import { useImovibMath, type IrParaImovib } from '../hooks/useImovibMath';
import type { LinhasDoMes } from '../utils/imovibMotor';
import ImovibAvisosBanner from './ImovibAvisosBanner';
import { KpiCard } from './ui/KpiCard';
import ImovibAreaEquivalenteCard from './ImovibAreaEquivalenteCard';

interface ImovibStaticViabilityProps {
    study: ImovibStudy;
    /** Abre a aba que corrige a premissa de um aviso do motor. */
    onIrPara?: IrParaImovib;
}

const formatCurrency = (value: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(value);

const formatArea = (value: number) =>
    new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(value) + ' m²';

const formatM2 = (value: number | null) => (value == null ? '—' : formatCurrency(value) + '/m²');

const pctDoVgv = (valor: number, vgv: number) =>
    vgv > 0 ? `${((valor / vgv) * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%` : '—';

/**
 * Viabilidade estática: VGV − custos, sem tempo nem desconto.
 *
 * Todos os números vêm do motor (computeImovibMath) — os MESMOS do Resumo, da
 * listagem e do Espelho. Antes esta aba tinha fórmulas próprias: o custo de obra
 * era T.O. × área do terreno × pavimentos (zerava sem Mapa Regulatório, e o lucro
 * ficava igual ao VGV) e o VGV vinha do espelho por outra conta.
 *
 * Custo total e deduções são as linhas do fluxo somadas (auditoria de 03/12/2026): o
 * custo total é o MESMO do ROI, da lista de estudos e do custo/m² — com o índice da
 * obra, sem as deduções sobre a receita. Antes a Estática somava a obra sem índice e
 * as rubricas sobre o VGV como custo, e deixava de fora o imposto e a corretagem da
 * Dinâmica (a margem saía ~9% do VGV acima).
 */
const ImovibStaticViability: React.FC<ImovibStaticViabilityProps> = ({ study, onIrPara }) => {
    const math = useImovibMath(study);
    const produto = math.produto;

    // O mesmo VGV do Resumo, do Espelho e da listagem.
    const vgv = math.vgvTotal;
    const constructionCost = math.constCostTotal;
    const total = (...chaves: (keyof LinhasDoMes)[]) => -math.monthlyFlows.reduce((a, f) => a + chaves.reduce((b, k) => b + f.linhas[k], 0), 0);
    const impostos = total('impostos');
    const comercial = total('comercial');
    const outrasDeducoes = total('outrasDeducoes');
    const deducoes = impostos + comercial + outrasDeducoes;
    // O custo total do ROI (ind.custoTotal = Σ custo do fluxo).
    const totalCost = math.monthlyFlows.reduce((a, f) => a + f.cost, 0);
    const grossProfit = vgv - deducoes - totalCost;
    const margin = vgv > 0 ? (grossProfit / vgv) * 100 : 0;
    const regime = (study.tax_regime ?? 'manual') !== 'manual';

    const blocos = Object.values(math.vgvPorBloco);
    const blocosPeloEspelho = blocos.filter(b => b.fonte === 'espelho').length;
    const origemVgv = blocos.length === 0
        ? 'Sem blocos cadastrados'
        : blocos.every(b => b.fonte === 'preco_medio')
            ? 'Simplificado: unidades à venda × preço médio'
            : blocosPeloEspelho === blocos.length
            ? 'Pelo espelho de vendas'
            : blocosPeloEspelho === 0
                ? 'Área privativa vendável × preço/m²'
                : `Espelho em ${blocosPeloEspelho} de ${blocos.length} blocos; demais por área × preço/m²`;

    type Linha = { rotulo: string; valor: number; detalhe?: string };
    const soSeHouver = (l: Linha[]) => l.filter(x => Math.abs(x.valor) >= 0.5);
    const linhasDeducoes: Linha[] = soSeHouver([
        { rotulo: '(−) Impostos', valor: -impostos, detalhe: regime ? 'Pelo regime tributário escolhido em Orçamento' : math.capexRubricasAtivas ? 'Rubricas de impostos sobre o VGV' : 'Alíquota da Dinâmica' },
        { rotulo: '(−) Comercial (corretagem)', valor: -comercial, detalhe: math.capexRubricasAtivas ? 'Rubricas comerciais sobre o VGV' : 'Corretagem da Dinâmica' },
        { rotulo: '(−) Outras deduções sobre a receita', valor: -outrasDeducoes },
    ]);
    const linhasCustos: Linha[] = soSeHouver([
        { rotulo: '(−) Terreno', valor: -total('terreno', 'rubricasTerreno'), detalhe: math.capexRubricasAtivas ? 'Aquisição e rubricas do terreno' : undefined },
        { rotulo: '(−) Obra', valor: -total('obra', 'rubricasObra'), detalhe: `${study.capex_mode === 'simplified' ? 'Área × custo/m²' : 'Área construída × custo/m² de cada bloco'}${math.capexRubricasAtivas ? ' e rubricas da obra' : ''}, com o índice de custo do mês` },
        { rotulo: '(−) Rubricas de vendas', valor: -total('rubricasVendas'), detalhe: 'Rubricas em R$ sobre o VGV' },
        { rotulo: '(−) Estoque (condomínio, IPTU)', valor: -total('carregamentoDoEstoque') },
    ]);

    return (
        <div className="space-y-6 pb-10">
            <ImovibAvisosBanner avisos={math.avisos} onIrPara={onIrPara} />

            {/* KPIs — componente canônico (guia §4) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <KpiCard
                    label="VGV Potencial (Receita)"
                    value={formatCurrency(vgv)}
                    sub={origemVgv}
                    title={origemVgv}
                    icon={<TrendingUp className="w-4 h-4" />}
                    color="blue"
                />
                <KpiCard
                    label="Custo total"
                    value={formatCurrency(totalCost)}
                    sub="Terreno, obra e rubricas — o mesmo do ROI"
                    icon={<DollarSign className="w-4 h-4" />}
                    color="red"
                />
                <KpiCard
                    label="Lucro Bruto (Margem)"
                    value={formatCurrency(grossProfit)}
                    sub={vgv > 0 ? `${margin.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}% do VGV, depois das deduções e do custo total` : 'Sem VGV para calcular a margem'}
                    icon={<Activity className="w-4 h-4" />}
                    color="emerald"
                />
            </div>

            {/* DRE simplificada — células no padrão do guia §7/§7.2 */}
            <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-100 flex items-center gap-3">
                    <div className="p-2 bg-blue-50 text-blue-600 rounded-[6px]">
                        <Calculator className="w-4 h-4" />
                    </div>
                    <h3 className="text-lg font-semibold text-gray-900">Viabilidade Estática (Simplificada)</h3>
                </div>
                <table className="w-full text-left border-collapse">
                    <tbody className="divide-y divide-gray-200">
                        <tr>
                            <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-700">
                                Valor Geral de Vendas (VGV)
                                <span className="block text-xs text-gray-500">{origemVgv}</span>
                            </td>
                            <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-right text-sm font-medium text-gray-800">{formatCurrency(vgv)}</td>
                            <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-right text-sm font-normal text-gray-600 w-32">{vgv > 0 ? '100,00%' : '—'}</td>
                        </tr>
                        {[...linhasDeducoes, ...linhasCustos].map(l => (
                            <React.Fragment key={l.rotulo}>
                                <tr>
                                    <td className="px-6 py-2.5 pl-12 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-700">
                                        {l.rotulo}
                                        {l.detalhe && <span className="block text-xs text-gray-500">{l.detalhe}</span>}
                                    </td>
                                    <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-right text-sm font-medium text-red-600">{formatCurrency(l.valor)}</td>
                                    <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-right text-sm font-normal text-gray-600">{pctDoVgv(l.valor, vgv)}</td>
                                </tr>
                                {l === linhasDeducoes[linhasDeducoes.length - 1] && (
                                    <tr className="bg-gray-50">
                                        <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-700">Total de deduções</td>
                                        <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-right text-sm font-medium text-gray-800">{formatCurrency(-deducoes)}</td>
                                        <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-right text-sm font-normal text-gray-600">{pctDoVgv(-deducoes, vgv)}</td>
                                    </tr>
                                )}
                            </React.Fragment>
                        ))}
                        <tr className="bg-gray-50">
                            <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-700">Custo total</td>
                            <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-right text-sm font-medium text-gray-800">{formatCurrency(-totalCost)}</td>
                            <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-right text-sm font-normal text-gray-600">{pctDoVgv(-totalCost, vgv)}</td>
                        </tr>
                        <tr className="bg-emerald-50/30">
                            <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-emerald-900">Lucro Bruto</td>
                            <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-right text-sm font-medium text-emerald-700">{formatCurrency(grossProfit)}</td>
                            <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-right text-sm font-normal text-emerald-700">{vgv > 0 ? pctDoVgv(grossProfit, vgv) : '—'}</td>
                        </tr>
                    </tbody>
                </table>
            </div>

            {/* Áreas — as mesmas que o motor usa */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                <div className="bg-white rounded-[10px] p-5 border border-gray-100 shadow-sm">
                    <span className="text-xs font-semibold text-gray-500">Área privativa</span>
                    <div className="text-xl font-semibold text-gray-900 mt-1">{formatArea(math.totalPrivateArea)}</div>
                </div>
                <div className="bg-white rounded-[10px] p-5 border border-gray-100 shadow-sm">
                    <span className="text-xs font-semibold text-gray-500">Área comum</span>
                    <div className="text-xl font-semibold text-gray-900 mt-1">{formatArea(math.totalCommonArea)}</div>
                </div>
                <div className="bg-white rounded-[10px] p-5 border border-green-100 shadow-sm">
                    <span className="text-xs font-semibold text-green-700">Área construída (base do custo de obra)</span>
                    <div className="text-xl font-semibold text-green-900 mt-1">{formatArea(math.totalBlockArea)}</div>
                </div>
            </div>

            {/* Indicadores de produto (item 8.1) — calculados pelo motor */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <KpiCard
                    label="Eficiência"
                    value={produto.eficiencia == null ? '—' : `${(produto.eficiencia * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`}
                    sub={produto.eficiencia == null ? (produto.custoSemAreaComum ? 'Sem área comum cadastrada' : 'Sem área construída') : 'Privativa vendável ÷ construída'}
                    title="Área privativa das tipologias vendáveis (com as permutadas) ÷ área construída do custo de obra"
                    icon={<Percent className="w-4 h-4" />}
                    color="indigo"
                />
                <KpiCard
                    label="Unidades à venda"
                    value={produto.unidadesVendaveis.toLocaleString('pt-BR')}
                    sub="Sem as permutadas do espelho"
                    title="Unidades das tipologias vendáveis, sem as permutadas do espelho; a permuta física em % não tira unidades"
                    icon={<Home className="w-4 h-4" />}
                    color="blue"
                />
                <KpiCard
                    label="Tíquete médio"
                    value={produto.ticketMedio == null ? '—' : formatCurrency(produto.ticketMedio)}
                    sub={produto.ticketMedio == null ? 'Sem unidades à venda' : 'VGV ÷ unidades à venda'}
                    icon={<Tag className="w-4 h-4" />}
                    color="emerald"
                />
                <KpiCard
                    label="VGV por m² privativo"
                    value={formatM2(produto.vgvPorM2Privativo)}
                    sub={produto.vgvPorM2Privativo == null ? 'Sem área à venda' : produto.unidadesSemArea ? `${produto.unidadesSemArea} unid. sem área fora da conta` : 'Sobre a área à venda'}
                    title="VGV ÷ área privativa à venda (sem permutadas nem não vendáveis)"
                    icon={<Building2 className="w-4 h-4" />}
                    color="teal"
                />
                {/* Pedido de 02/12/2026: o custo TOTAL por m² ao lado do VGV por m²; o da obra segue no sub. */}
                <KpiCard
                    label="Custo total por m² privativo"
                    value={formatM2(produto.custoTotalPorM2Privativo)}
                    sub={produto.custoTotalPorM2Privativo == null ? 'Sem área privativa ou sem custo' : `Só a obra: ${formatM2(produto.custoObraPorM2Privativo)}`}
                    title="Custo total (terreno, obra, rubricas) ÷ área privativa das tipologias vendáveis (com as permutadas)"
                    icon={<HardHat className="w-4 h-4" />}
                    color="orange"
                />
            </div>

            <ImovibAreaEquivalenteCard study={study} custoObra={constructionCost} custoSemAreaComum={produto.custoSemAreaComum} />
        </div>
    );
};

export default ImovibStaticViability;
