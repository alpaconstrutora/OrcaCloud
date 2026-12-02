import React, { useMemo } from 'react';
import { ArrowRight, CheckCircle2, Inbox, Loader2, RefreshCw, Target } from 'lucide-react';
import ActionIconButton from './ui/ActionIconButton';
import { FilterPopover, type FilterPopoverOption } from './ui/FilterPopover';
import { usePersistedState } from './ui/TableUtils';
import type { IrParaImovib } from '../hooks/useImovibMath';
import { rotuloDoLugar } from '../constants/imovibNavegacao';
import {
    ROTULO_DA_GRAVIDADE, ROTULO_DO_TIPO, contagemDaAuditoria,
    type AchadoDaAuditoria, type AlvoDoAchado, type GravidadeDoAchado, type TipoDoAchado,
} from '../utils/imovibAuditoria';

/**
 * Aba Auditoria do estudo (plano docs/planos/2026-12-01-imovib-auditoria-e-alvo.md, Entrega 1).
 *
 * É fila de coisas a resolver de naturezas diferentes (campo vazio, soma errada, preço fora do mercado,
 * risco sem tratamento) — guia §36, não tabela: cada achado tem frase própria e o atalho para o lugar
 * que corrige. Separador por gravidade (Impede a decisão → Conferir → Para saber), filtro de Tipo (§5.4).
 * Só leitura: corrigir é na aba de origem (§18.1, uma operação um lugar).
 */

const COR_DA_GRAVIDADE: Record<GravidadeDoAchado, string> = {
    trava: 'bg-red-500',
    atencao: 'bg-amber-400',
    info: 'bg-gray-400',
};
const ORDEM: GravidadeDoAchado[] = ['trava', 'atencao', 'info'];
const LINK_ACAO = 'inline-flex items-center gap-1 h-8 px-2 rounded-[6px] text-sm font-medium text-blue-600 hover:text-blue-800 hover:bg-blue-50 transition-all whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500';

type FiltroTipo = '' | TipoDoAchado;
const OPCOES_TIPO: FilterPopoverOption<FiltroTipo>[] = [
    { value: '', label: 'Todos' },
    ...(Object.entries(ROTULO_DO_TIPO) as [TipoDoAchado, string][]).map(([value, label]) => ({ value, label })),
];

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

const Bolinha: React.FC<{ g: GravidadeDoAchado; className?: string }> = ({ g, className = '' }) => (
    <>
        <span aria-hidden="true" title={ROTULO_DA_GRAVIDADE[g]} className={`w-2 h-2 rounded-full shrink-0 ${COR_DA_GRAVIDADE[g]} ${className}`} />
        <span className="sr-only">{ROTULO_DA_GRAVIDADE[g]}</span>
    </>
);

const LinhaDoAchado: React.FC<{ a: AchadoDaAuditoria; onIrPara: IrParaImovib; onCalcularPeloAlvo?: (alvo?: AlvoDoAchado) => void }> = ({ a, onIrPara, onCalcularPeloAlvo }) => {
    const idTitulo = React.useId();
    return (
        <li aria-labelledby={idTitulo} className="px-4 py-3">
            <div className="flex items-start gap-2">
                <Bolinha g={a.gravidade} className="mt-[7px]" />
                <div className="flex-1 min-w-0 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                    <div className="min-w-0 flex-1 basis-64">
                        <p id={idTitulo} className="text-sm font-medium text-gray-900 [overflow-wrap:anywhere]">{a.titulo}</p>
                        {a.detalhe && <p className="text-sm text-gray-600 mt-0.5 [overflow-wrap:anywhere]">{a.detalhe}</p>}
                        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                            <span>{ROTULO_DO_TIPO[a.tipo]}</span>
                            {a.valor && (
                                <span>
                                    No estudo: <span className="font-medium text-gray-800 tabular-nums">{a.valor}</span>
                                    {a.referencia && <> · referência: <span className="font-medium text-gray-800 tabular-nums">{a.referencia}</span></>}
                                </span>
                            )}
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                        {/* Critério de TIR, margem ou VPL: o painel já abre com o mínimo exigido. */}
                        {a.alvo && onCalcularPeloAlvo && (
                            <button type="button" onClick={() => onCalcularPeloAlvo(a.alvo)} className={LINK_ACAO}
                                title="Mostra quanto mudar cada alavanca (preço, custo, terreno, prazos) para atender este critério">
                                <Target className="w-3.5 h-3.5" aria-hidden="true" /> Calcular o que mudar
                            </button>
                        )}
                        {/* Resultado não se corrige no lugar: se vê (e se muda nas premissas que o produzem). */}
                        <button type="button" onClick={() => onIrPara(a.onde.aba, a.onde.subAba)} className={LINK_ACAO}
                            title={`Abre ${rotuloDoLugar(a.onde.aba, a.onde.subAba)}`}>
                            {a.tipo === 'resultado' ? 'Ver em' : 'Corrigir em'} {rotuloDoLugar(a.onde.aba, a.onde.subAba)} <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                    </div>
                </div>
            </div>
        </li>
    );
};

interface ImovibAuditoriaTabProps {
    achados: AchadoDaAuditoria[] | null;
    carregando: boolean;
    onRecarregar: () => void;
    onIrPara: IrParaImovib;
    /** Abre o "Calcular pelo alvo" (o mesmo do Resumo Executivo); com `alvo`, já preenchido. */
    onCalcularPeloAlvo?: (alvo?: AlvoDoAchado) => void;
}

const ImovibAuditoriaTab: React.FC<ImovibAuditoriaTabProps> = ({ achados, carregando, onRecarregar, onIrPara, onCalcularPeloAlvo }) => {
    const [tipoSalvo, setTipo] = usePersistedState<FiltroTipo>('imovib:auditoria:tipo', '');
    const tipo: FiltroTipo = OPCOES_TIPO.some(o => o.value === tipoSalvo) ? tipoSalvo : '';
    const lista = useMemo(() => (achados ?? []).filter(a => !tipo || a.tipo === tipo), [achados, tipo]);
    const total = contagemDaAuditoria(achados ?? []);
    const porGravidade = useMemo(() => {
        const m = new Map<GravidadeDoAchado, AchadoDaAuditoria[]>();
        for (const a of lista) m.set(a.gravidade, [...(m.get(a.gravidade) ?? []), a]);
        return m;
    }, [lista]);

    return (
        <section aria-label="Auditoria do estudo" className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
            {/* §5.2 — controles e lista no mesmo card */}
            <div className="p-2 border-b border-gray-100 flex flex-wrap items-center gap-2.5">
                <p className="px-2 text-sm text-gray-700">
                    {achados == null ? 'Conferindo o estudo…' : (
                        <>
                            {/* §8 — cor só quando há o que contar: "0 impedem" em vermelho alarma à toa */}
                            <span className={total.trava ? 'text-red-700 font-medium' : undefined}>{plural(total.trava, 'impede a decisão', 'impedem a decisão')}</span>
                            {' · '}<span className={total.atencao ? 'text-amber-700 font-medium' : undefined}>{plural(total.atencao, 'para conferir', 'para conferir')}</span>
                            {' · '}{plural(total.info, 'para saber', 'para saber')}
                        </>
                    )}
                </p>
                <div className="ml-auto flex items-center gap-2">
                    {onCalcularPeloAlvo && (
                        <button type="button" onClick={() => onCalcularPeloAlvo()}
                            title="Escolha um indicador e o valor que quer: o sistema mostra quanto mudar cada alavanca para chegar lá"
                            className="flex items-center gap-1.5 h-9 px-3.5 bg-white text-gray-700 border border-gray-200 hover:bg-gray-50 rounded-[6px] font-medium text-[13px] transition-all active:scale-95">
                            <Target className="w-[15px] h-[15px]" aria-hidden="true" /> Calcular pelo alvo
                        </button>
                    )}
                    <FilterPopover<FiltroTipo> label="Tipo" value={tipo} onChange={setTipo} options={OPCOES_TIPO} />
                    <ActionIconButton kind="edit" icon={carregando ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                        title={carregando ? 'Conferindo…' : 'Conferir de novo (relê riscos, comparáveis, due diligence e o Comercial)'}
                        disabled={carregando} onClick={onRecarregar} />
                </div>
            </div>

            {achados == null ? (
                <div className="text-center py-12" role="status">
                    <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto" aria-hidden="true" />
                    <p className="mt-3 text-sm text-gray-600">Lendo comparáveis, riscos, due diligence e o Comercial…</p>
                </div>
            ) : lista.length === 0 ? (
                // §12 — dentro do card, sem moldura própria
                <div className="text-center py-12 px-4">
                    {tipo
                        ? <Inbox className="w-12 h-12 text-gray-300 mx-auto mb-4" aria-hidden="true" />
                        : <CheckCircle2 className="w-12 h-12 text-emerald-300 mx-auto mb-4" aria-hidden="true" />}
                    <h3 className="text-lg font-bold text-gray-900 mb-2">{tipo ? 'Nada deste tipo' : 'Nenhum achado'}</h3>
                    <p className="text-sm text-gray-500">
                        {tipo ? `Nenhum achado do tipo "${ROTULO_DO_TIPO[tipo]}".` : 'As regras da auditoria não acharam nada a corrigir neste estudo.'}
                    </p>
                    {tipo && <button type="button" onClick={() => setTipo('')} className={`${LINK_ACAO} mt-3`}>Ver todos</button>}
                </div>
            ) : (
                <div className="divide-y divide-slate-200">
                    {ORDEM.map(g => {
                        const grupo = porGravidade.get(g) ?? [];
                        if (!grupo.length) return null;
                        const idTitulo = `imovib-auditoria-${g}`;
                        return (
                            <section key={g} aria-labelledby={idTitulo}>
                                {/* separador no vocabulário do §6.12 (não é cabeçalho de tabela) */}
                                <h2 id={idTitulo} className="flex items-center gap-2 px-4 py-2 bg-slate-50 border-b border-slate-200 text-sm font-semibold text-slate-800">
                                    <span aria-hidden="true" className={`w-2 h-2 rounded-full ${COR_DA_GRAVIDADE[g]}`} />
                                    {ROTULO_DA_GRAVIDADE[g]}
                                    <span className="text-xs font-medium bg-slate-200 text-slate-700 rounded-[6px] px-1.5 tabular-nums">{grupo.length}</span>
                                </h2>
                                <ul className="divide-y divide-gray-100">
                                    {grupo.map(a => <LinhaDoAchado key={a.id} a={a} onIrPara={onIrPara} onCalcularPeloAlvo={onCalcularPeloAlvo} />)}
                                </ul>
                            </section>
                        );
                    })}
                </div>
            )}
        </section>
    );
};

export default ImovibAuditoriaTab;
