import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import ImovibInputRow from './ImovibInputRow';
import MoneyCentsInput from './ui/MoneyCentsInput';
import { TabsBar, type TabsBarItem } from './ui/TabsBar';
import { imovibService } from '../services/imovibService';
import { useToast } from '../hooks/useToast';
import { useImovibEdicao } from '../hooks/useImovibEdicao';
import { useImovibMath, type IrParaImovib } from '../hooks/useImovibMath';
import { calcularIndicadores } from '../utils/imovibIndicadores';
import {
    formulasDoEstudo, grupoDoBloco, GRUPOS_DAS_FORMULAS, TEMAS_DOS_INDICADORES,
    type BlocoDaFormula, type GrupoDaFormula, type IdDaFormula, type LugarDoEstudo, type VariavelDaFormula,
} from '../utils/imovibFormulas';
import { rotuloDoLugar } from '../constants/imovibNavegacao';
import { IMOVIB_DEFAULTS } from '../constants/imovibDefaults';
import type { ImovibStudy, ImovibStudyUpdate } from '../types';

/**
 * Aba Fórmulas do estudo (pedido do usuário, 02/12/2026): a conta de cada indicador, com os números, as parcelas e
 * as variáveis. DECISÃO DO USUÁRIO: as variáveis se editam AQUI (grava no estudo e tudo recalcula) — exceção
 * consciente ao §18.1 (uma operação, um lugar): o mesmo valor segue editável na tela de origem, que o "Editar em …"
 * abre. Catálogo puro em utils/imovibFormulas.ts.
 *
 * Sub-abas Receita · Custos · Lucro e caixa (as bases) · Indicadores (todos, por tema) — pedidos de 02/12/2026. A
 * linha do topo é o índice: clicar abre a sub-aba do bloco e rola até ele — os "Ver a conta" também.
 */

const SUB_ABAS: TabsBarItem<GrupoDaFormula>[] = GRUPOS_DAS_FORMULAS.map(g => ({ id: g.id, label: g.rotulo }));

const LINK = 'inline-flex items-center gap-1 h-8 px-2 rounded-[6px] text-sm font-medium text-blue-600 hover:text-blue-800 hover:bg-blue-50 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500';
const CAMPO_R$ = 'w-40 h-9 px-3 bg-white border border-gray-300 rounded-[6px] focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none text-sm font-medium text-slate-800 text-right enabled:hover:border-gray-400';
const ehMes = (unidade: string) => unidade === 'mês' || unidade === 'meses';
/** O campo tem lugar para "%", "% a.a.", "meses"; o resto da unidade ("de cada safra") vai para baixo do rótulo. */
const partesDaUnidade = (u: string): { curta: string; resto?: string } => {
    const m = /^(% a\.[am]\.|%|meses|mês)\s*(.*)$/.exec(u);
    return m ? { curta: m[1], resto: m[2] || undefined } : { curta: u };
};
const fmtValor = (v: number, unidade: string) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} ${unidade}`.trim();

/** Campo em R$ (fora do render: declarado dentro, cada tecla remontava o <input> e o foco caía). */
const CampoEmReais: React.FC<{ id: string; rotulo: string; detalhe?: string; valor: number; onCommit: (v: number) => Promise<boolean> }> = ({ id, rotulo, detalhe, valor, onCommit }) => {
    const [rascunho, setRascunho] = useState<number | null>(null);
    return (
        <div className="flex items-center justify-between gap-4 p-4 bg-slate-50 rounded-[10px] border border-slate-100">
            <div className="flex-1 min-w-0">
                <span className="text-sm font-semibold text-slate-800 block mb-0.5">{rotulo}</span>
                {detalhe && <span className="text-xs text-slate-600 block">{detalhe}</span>}
            </div>
            <MoneyCentsInput id={id} aria-label={rotulo} value={rascunho ?? valor} className={CAMPO_R$}
                onChange={v => setRascunho(v === '' ? 0 : Number(v))}
                onBlur={async () => {
                    if (rascunho == null || rascunho === valor) { setRascunho(null); return; }
                    await onCommit(rascunho);
                    setRascunho(null);
                }} />
        </div>
    );
};

const LinhaDaVariavel: React.FC<{
    v: VariavelDaFormula;
    salvarCampo: (campo: keyof ImovibStudy, valor: number | null) => Promise<boolean>;
    salvarTorre: (blockId: string, chave: 'sales_price_sqm' | 'construction_cost_sqm', valor: number) => Promise<boolean>;
    irPara: (onde: LugarDoEstudo) => void;
    /** Sem permissão (ou versão em edição por outra pessoa): campos desligados, atalhos seguem valendo. */
    bloqueio?: string;
}> = ({ v, salvarCampo, salvarTorre, irPara, bloqueio }) => {
    const editar = (
        <button type="button" onClick={() => irPara(v.onde)} className={LINK} title={`Abre ${rotuloDoLugar(v.onde.aba, v.onde.subAba)}`}>
            Editar em {rotuloDoLugar(v.onde.aba, v.onde.subAba)} <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
    );
    if (v.tipo === 'leitura') {
        return (
            <li className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                <span className="text-sm text-slate-700">{v.rotulo}: <span className="font-medium text-slate-900">{v.valor}</span></span>
                {editar}
            </li>
        );
    }
    // Fora do cálculo agora (imposto vindo das rubricas…): valor e motivo À VISTA, sem campo apagado em cinza.
    if (v.tipo === 'campo' && v.indisponivel) {
        return (
            <li className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                <span className="text-sm text-slate-700">
                    {v.rotulo}: <span className="font-medium text-slate-900">{v.dinheiro ? v.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : fmtValor(v.valor, v.unidade)}</span>
                    <span className="block text-xs text-slate-600">{v.indisponivel}</span>
                </span>
                {editar}
            </li>
        );
    }
    const unidade = v.tipo === 'campo' ? partesDaUnidade(v.unidade) : null;
    const campo = v.tipo === 'campo'
        ? v.dinheiro
            ? <CampoEmReais id={`imovib-formula-${v.campo}`} rotulo={v.rotulo} valor={v.valor} onCommit={x => salvarCampo(v.campo, x || null)} />
            : <ImovibInputRow label={v.rotulo} desc={unidade!.resto} value={v.valor} unidade={unidade!.curta} padrao={v.padrao} step={ehMes(v.unidade) ? '1' : '0.01'}
                onCommit={x => salvarCampo(v.campo, x == null ? null : ehMes(v.unidade) ? Math.max(1, Math.round(x)) : x)} />
        : <CampoEmReais id={`imovib-formula-${v.blockId}-${v.chave}`} rotulo={v.rotulo} detalhe={v.observacao} valor={v.valor} onCommit={x => salvarTorre(v.blockId, v.chave, x)} />;
    return (
        <li className="flex flex-wrap items-center gap-2">
            {/* Sem permissão: desligado, com o motivo no title (o padrão das abas do estudo). */}
            <fieldset disabled={!!bloqueio} title={bloqueio} className="imovib-ro flex-1 min-w-[18rem] border-0 p-0 m-0">{campo}</fieldset>
            {editar}
        </li>
    );
};

const CartaoDaFormula: React.FC<{
    b: BlocoDaFormula;
    irParaBloco: (id: IdDaFormula) => void;
} & Omit<React.ComponentProps<typeof LinhaDaVariavel>, 'v'>> = ({ b, irParaBloco, irPara, ...salvar }) => {
    const idTitulo = `imovib-formula-titulo-${b.id}`;
    return (
        <section id={`imovib-formula-${b.id}`} aria-labelledby={idTitulo} className="scroll-mt-4 bg-white rounded-[10px] border border-gray-200 p-5 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id={idTitulo} className="text-lg font-semibold text-gray-900">{b.nome}</h2>
                <span className="text-lg font-semibold text-gray-900 tabular-nums">{b.valor}</span>
            </div>
            <p className="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-[6px] px-3 py-2 tabular-nums">{b.formula}</p>
            {b.termos.length > 0 && (
                <ul className="divide-y divide-gray-100 border-y border-gray-100" aria-label={`Parcelas de ${b.nome}`}>
                    {b.termos.map(t => (
                        <li key={t.rotulo} className="px-1 py-1.5 text-sm">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-slate-700">{t.rotulo}</span>
                                <span className="flex items-center gap-1">
                                    <span className="font-medium text-slate-900 tabular-nums">{t.valor}</span>
                                    {t.para && <button type="button" onClick={() => irParaBloco(t.para!)} className={LINK}>Ver a conta <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" /></button>}
                                    {t.onde && <button type="button" onClick={() => irPara(t.onde!)} className={LINK}>{rotuloDoLugar(t.onde.aba, t.onde.subAba)} <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" /></button>}
                                </span>
                            </div>
                            {/* Pedido de 02/12/2026: a conta do grupo do fluxo, linha a linha. */}
                            {t.formula && <p className="mt-1 ml-4 text-xs text-slate-600">{t.formula}</p>}
                            {t.partes && t.partes.length > 0 && (
                                <ul className="mt-1 ml-4 border-l border-slate-200 pl-3" aria-label={`Linhas de ${t.rotulo}`}>
                                    {t.partes.map(p => (
                                        <li key={p.rotulo} className="flex justify-between gap-2 py-0.5 text-xs">
                                            <span className="text-slate-600">{p.rotulo}</span>
                                            <span className="text-slate-800 tabular-nums">{p.valor}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            {b.variaveis.length > 0 && (
                <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-gray-900">Variáveis</h3>
                    <ul className="space-y-2">
                        {b.variaveis.map(v => (
                            <LinhaDaVariavel key={v.tipo === 'torre' ? `${v.blockId}-${v.chave}` : v.tipo === 'campo' ? String(v.campo) : v.rotulo} v={v} irPara={irPara} {...salvar} />
                        ))}
                    </ul>
                </div>
            )}
        </section>
    );
};

type PropsDoCartao = { irParaBloco: (id: IdDaFormula) => void } & Omit<React.ComponentProps<typeof LinhaDaVariavel>, 'v'>;

/**
 * Um tema da sub-aba Indicadores: uma linha por indicador, com a conta, as parcelas e o "Ver a conta" para a base.
 * `base` (o fluxo do acionista) vira um atalho no cabeçalho, em vez de repetir em cada linha.
 */
const CartaoDeIndicadores: React.FC<{ id: string; titulo: string; descricao: string; base?: BlocoDaFormula; blocos: BlocoDaFormula[] } & PropsDoCartao> = ({ id, titulo, descricao, base, blocos, irParaBloco, irPara, ...salvar }) => (
    <section aria-labelledby={`imovib-formula-tema-${id}`} className="bg-white rounded-[10px] border border-gray-200 p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
                <h2 id={`imovib-formula-tema-${id}`} className="text-lg font-semibold text-gray-900">{titulo}</h2>
                <p className="text-sm text-slate-600">{descricao}</p>
            </div>
            {base && (
                <button type="button" onClick={() => irParaBloco(base.id)} className={LINK}>
                    Ver o {base.nome.toLowerCase()} <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
            )}
        </div>
        <ul className="divide-y divide-gray-100 border-y border-gray-100">
            {blocos.map(b => (
                <li key={b.id}>
                    <section id={`imovib-formula-${b.id}`} aria-labelledby={`imovib-formula-titulo-${b.id}`} className="scroll-mt-4 py-3 space-y-1.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h3 id={`imovib-formula-titulo-${b.id}`} className="text-sm font-semibold text-gray-900">{b.nome}</h3>
                            <span className="text-sm font-semibold text-gray-900 tabular-nums">{b.valor}</span>
                        </div>
                        <p className="text-sm text-slate-700 tabular-nums">{b.formula}</p>
                        {/* As parcelas numa linha só (a sub-aba Indicadores junta 13 indicadores). */}
                        {b.termos.length > 0 && (
                            <p className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-sm text-slate-600">
                                {b.termos.map(t => (
                                    <span key={t.rotulo} className="inline-flex flex-wrap items-center gap-x-1">
                                        {t.rotulo}: <span className="font-medium text-slate-900 tabular-nums">{t.valor}</span>
                                        {t.para && <button type="button" onClick={() => irParaBloco(t.para!)} className={LINK}>Ver a conta <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" /></button>}
                                    </span>
                                ))}
                            </p>
                        )}
                        {b.variaveis.length > 0 && (
                            <ul className="space-y-2 pt-1">
                                {b.variaveis.map(v => (
                                    <LinhaDaVariavel key={v.tipo === 'campo' ? String(v.campo) : v.rotulo} v={v} irPara={irPara} {...salvar} />
                                ))}
                            </ul>
                        )}
                    </section>
                </li>
            ))}
        </ul>
    </section>
);

interface Props {
    study: ImovibStudy;
    onDataChanged: () => void;
    onIrPara: IrParaImovib;
}

const ImovibFormulasTab: React.FC<Props> = ({ study, onDataChanged, onIrPara }) => {
    const math = useImovibMath(study);
    const { showToast } = useToast();
    const { pode, motivo } = useImovibEdicao();
    const blocos = useMemo(
        () => formulasDoEstudo(study, math, calcularIndicadores(math, study.discount_rate ?? IMOVIB_DEFAULTS.discount_rate)),
        [study, math],
    );

    const salvarCampo = async (campo: keyof ImovibStudy, valor: number | null): Promise<boolean> => {
        try {
            await imovibService.updateStudy(study.id, { [campo]: valor } as ImovibStudyUpdate);
            onDataChanged();
            return true;
        } catch (e) {
            console.error('Falha ao salvar a variável da fórmula', campo, e);
            showToast(`Erro ao salvar: ${(e as Error).message}`, 'error');
            return false;
        }
    };
    const salvarTorre = async (blockId: string, chave: 'sales_price_sqm' | 'construction_cost_sqm', valor: number): Promise<boolean> => {
        const bloco = study.blocks?.find(b => b.id === blockId);
        if (!bloco || valor === (bloco[chave] || 0)) return true;
        try {
            await imovibService.salvarEconomiaDoBloco(bloco, { [chave]: valor });
            onDataChanged();
            return true;
        } catch (e) {
            console.error('Falha ao salvar o valor da torre', chave, e);
            showToast(`Erro ao salvar ${bloco.name}: ${(e as Error).message}`, 'error');
            return false;
        }
    };
    const [grupo, setGrupo] = useState<GrupoDaFormula>('receita');
    // Bloco pedido (resumo do topo, "Ver a conta"): troca a sub-aba e rola até ele DEPOIS de ela aparecer.
    const [alvo, setAlvo] = useState<IdDaFormula | null>(null);
    useEffect(() => {
        if (!alvo) return;
        document.getElementById(`imovib-formula-${alvo}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
        setAlvo(null);
    }, [alvo, grupo]);
    const irParaBloco = (id: IdDaFormula) => { setGrupo(grupoDoBloco(id)); setAlvo(id); };
    const irPara = (onde: LugarDoEstudo) => onIrPara(onde.aba, onde.subAba);
    const props: PropsDoCartao = {
        irParaBloco, irPara, salvarCampo, salvarTorre,
        bloqueio: pode ? undefined : motivo ?? 'Sem permissão para editar este estudo.',
    };
    const daSubAba = blocos.filter(b => grupoDoBloco(b.id) === grupo);
    const doId = (id: IdDaFormula) => blocos.find(b => b.id === id)!;

    return (
        <div className="space-y-4">
            <nav aria-label="Resumo das contas" className="bg-white rounded-[10px] border border-gray-200 p-3 flex flex-wrap gap-1.5">
                {blocos.map(b => (
                    <button key={b.id} type="button" onClick={() => irParaBloco(b.id)} title={`Abre ${GRUPOS_DAS_FORMULAS.find(g => g.id === grupoDoBloco(b.id))!.rotulo}`}
                        className="h-8 px-2.5 rounded-[6px] border border-gray-200 bg-white text-[13px] font-medium text-slate-700 hover:bg-gray-50">
                        {b.nome} <span className="text-slate-500 tabular-nums">{b.valor}</span>
                    </button>
                ))}
            </nav>
            <TabsBar<GrupoDaFormula> nivel={2} tabs={SUB_ABAS} value={grupo} onChange={setGrupo} />
            {grupo === 'indicadores'
                ? TEMAS_DOS_INDICADORES.map(t => (
                    <CartaoDeIndicadores key={t.id} id={t.id} titulo={t.rotulo} descricao={t.descricao} base={t.base && doId(t.base)} blocos={t.blocos.map(doId)} {...props} />
                ))
                : daSubAba.map(b => <CartaoDaFormula key={b.id} b={b} {...props} />)}
        </div>
    );
};

export default ImovibFormulasTab;
