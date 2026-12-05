import React from 'react';
import { ArrowRightLeft } from 'lucide-react';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel, SheetFooter } from './ui/sheet';
import StandardTable, { type StandardTableColumn } from './ui/StandardTable';
import { useConfirm } from './ui/confirm';
import { useToast } from '../hooks/useToast';
import { useImovibEdicao } from '../hooks/useImovibEdicao';
import { imovibService } from '../services/imovibService';
import { atualizacoesDoEstudo, type LinhaEstudoXComercial } from '../utils/imovibEstudoXComercial';
import { moneyBRL } from './analysis/chartKit';

/**
 * Acompanhamento › Unidades: estudo × Comercial (30/11/2026, decisão do usuário: a sincronia Comercial × Imovib mora
 * no Acompanhamento). O espelho do estudo é o PLANO; o Comercial › Venda de Ativos, o que ACONTECEU. O cartão diz quantas
 * unidades divergem; a gaveta mostra cada uma e grava no espelho do estudo só as escolhidas — o que ficar de fora segue
 * como plano (uma permuta prevista, por exemplo). Fica acima da tabela "Mês a mês" (nada abaixo de tabela, §6.14).
 */
const COR: Record<string, string> = {
    'DISPONÍVEL': 'text-emerald-700', RESERVADO: 'text-amber-700', VENDIDO: 'text-blue-700', PERMUTADO: 'text-purple-700',
};

const COLUNAS: StandardTableColumn[] = [
    { key: 'unidade', label: 'Unidade', width: 90 },
    { key: 'torre', label: 'Torre', width: 110 },
    { key: 'statusEstudo', label: 'Status no estudo', width: 140 },
    { key: 'statusComercial', label: 'Status no Comercial', width: 150 },
    { key: 'precoEstudo', label: 'Preço no estudo', width: 140, align: 'right' },
    { key: 'precoComercial', label: 'Preço no Comercial', width: 160, align: 'right' },
];

const ImovibEstudoXComercial: React.FC<{ linhas: LinhaEstudoXComercial[]; onAtualizado: () => void }> = ({ linhas, onAtualizado }) => {
    const { pode, motivo } = useImovibEdicao();
    const confirm = useConfirm();
    const { showToast } = useToast();
    const [aberto, setAberto] = React.useState(false);
    const [comPreco, setComPreco] = React.useState(false);
    const [gravando, setGravando] = React.useState(false);
    const divergentes = React.useMemo(() => linhas.filter(l => l.statusDifere || l.precoDifere), [linhas]);
    const nStatus = linhas.filter(l => l.statusDifere).length;
    const nPreco = linhas.filter(l => l.precoDifere).length;
    const atualizavel = React.useCallback((l: LinhaEstudoXComercial) => l.statusDifere || (comPreco && l.precoDifere), [comPreco]);
    const [escolhidas, setEscolhidas] = React.useState<Set<string>>(new Set());
    // 30/11/2026 (Garden: status igual em todas, só o preço diferente — o botão abria desligado com "escolha ao menos
    // uma unidade" e o usuário não achava o porquê): quando só o preço difere, a gaveta já abre trazendo o preço.
    const abrir = () => { setComPreco(nStatus === 0 && nPreco > 0); setAberto(true); };
    // Ao abrir (e ao ligar/desligar o preço), vêm marcadas todas as que mudariam.
    React.useEffect(() => {
        if (aberto) setEscolhidas(new Set(divergentes.filter(atualizavel).map(l => l.instanciaId)));
    }, [aberto, divergentes, atualizavel]);

    if (linhas.length === 0) return null;
    const atualizacoes = atualizacoesDoEstudo(divergentes, escolhidas, comPreco);
    const soPreco = !comPreco && nStatus === 0 && nPreco > 0;
    const motivoDoBotao = !pode ? motivo
        : atualizacoes.length === 0
            ? (soPreco ? 'As unidades só diferem no preço: marque "Trazer também o preço".' : 'Marque ao menos uma unidade da lista.')
            : undefined;

    const atualizar = async () => {
        const nS = atualizacoes.filter(a => a.status).length;
        const nP = atualizacoes.filter(a => a.price != null).length;
        const ok = await confirm({
            title: 'Atualizar o espelho do estudo pelo Comercial?',
            message: `${atualizacoes.length} unidade(s) do espelho do estudo: ${nS} com o status do Comercial${comPreco ? ` e ${nP} com o preço do Comercial` : ''}. As unidades fora da escolha ficam como estão (plano). As versões já congeladas não mudam.`,
            confirmLabel: 'Atualizar o estudo',
        });
        if (!ok) return;
        setGravando(true);
        try {
            await imovibService.atualizarEspelhoPeloComercial(atualizacoes);
            showToast(`Espelho do estudo atualizado: ${atualizacoes.length} unidade(s).`, 'success');
            setAberto(false);
            onAtualizado();
        } catch (err) {
            showToast((err as Error).message, 'error');
        } finally {
            setGravando(false);
        }
    };

    return (
        <section aria-label="Unidades: estudo × Comercial" className="bg-white rounded-[10px] p-4 border border-gray-200 flex flex-wrap items-center gap-3">
            <ArrowRightLeft className="w-5 h-5 text-indigo-500 shrink-0" aria-hidden="true" />
            <div className="mr-auto min-w-0">
                <h3 className="text-sm font-semibold text-gray-900">Unidades: estudo × Comercial</h3>
                <p className="text-sm text-slate-600">
                    {divergentes.length === 0
                        ? `O espelho do estudo está de acordo com o Comercial › Venda de Ativos (${linhas.length} unidades).`
                        : `${nStatus} com status e ${nPreco} com preço diferente do Comercial › Venda de Ativos, de ${linhas.length} unidades. O estudo é o plano; o Comercial, o que aconteceu.`}
                </p>
            </div>
            {divergentes.length > 0 && (
                <button type="button" onClick={abrir}
                    className="h-9 px-3.5 inline-flex items-center gap-1.5 pointer-coarse:p-2 rounded-[6px] text-[13px] font-medium text-white bg-blue-600 hover:bg-blue-700">
                    Comparar e atualizar ({divergentes.length})
                </button>
            )}
            <Sheet open={aberto} onClose={() => !gravando && setAberto(false)} size="4xl">
                <SheetHeader onClose={() => !gravando && setAberto(false)}>
                    <SheetTitle>Unidades: estudo × Comercial</SheetTitle>
                    <SheetDescription>
                        As unidades em que o espelho do estudo difere do Comercial › Venda de Ativos. Marque as que devem vir do Comercial; as outras seguem como plano.
                    </SheetDescription>
                </SheetHeader>
                <SheetPanel className="px-6 py-5 space-y-4">
                    <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                        <input type="checkbox" checked={comPreco} onChange={e => setComPreco(e.target.checked)} className="w-4 h-4 rounded border-gray-300" />
                        Trazer também o preço (vendida: o valor negociado; as outras: a tabela do Comercial)
                    </label>
                    <StandardTable<LinhaEstudoXComercial>
                        storageKey="imovib:estudo-x-comercial"
                        columns={COLUNAS}
                        rows={divergentes}
                        rowKey={l => l.instanciaId}
                        dense
                        searchText={l => `${l.unidade} ${l.torre} ${l.statusEstudo} ${l.statusComercial}`}
                        searchPlaceholder="Buscar unidade, torre ou status"
                        selection={{
                            selected: escolhidas,
                            onChange: setEscolhidas,
                            canSelect: atualizavel,
                            label: l => `Atualizar a unidade ${l.unidade} pelo Comercial`,
                        }}
                        sortValue={(k, l) => (k === 'precoEstudo' ? l.precoEstudo ?? 0 : k === 'precoComercial' ? l.precoComercial : String((l as unknown as Record<string, unknown>)[k] ?? ''))}
                        renderCell={(k, l) => {
                            switch (k) {
                                case 'unidade': return <span className="font-medium text-gray-900">{l.unidade}</span>;
                                case 'torre': return l.torre;
                                case 'statusEstudo': return <span className={`font-medium ${COR[l.statusEstudo] ?? 'text-gray-700'}`}>{l.statusEstudo}</span>;
                                case 'statusComercial': return <span className={`font-medium ${COR[l.statusComercial]}`}>{l.statusComercial}{!l.statusDifere && ' (igual)'}</span>;
                                case 'precoEstudo': return <span className="tabular-nums">{l.precoEstudo == null ? '—' : moneyBRL(l.precoEstudo)}</span>;
                                case 'precoComercial': return (
                                    <span className="tabular-nums">
                                        {moneyBRL(l.precoComercial)}
                                        <span className="block text-[11px] text-slate-500">{l.negociado ? 'negociado' : 'tabela'}{l.precoDifere ? '' : ' · igual'}</span>
                                    </span>
                                );
                                default: return null;
                            }
                        }}
                    />
                </SheetPanel>
                <SheetFooter>
                    <button type="button" onClick={() => setAberto(false)} disabled={gravando}
                        className="h-9 px-3.5 rounded-[6px] text-[13px] font-medium text-slate-700 border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-50">
                        Fechar
                    </button>
                    <span className="inline-flex" title={motivoDoBotao}>
                        <button type="button" onClick={atualizar} disabled={!!motivoDoBotao || gravando}
                            className="h-9 px-3.5 rounded-[6px] text-[13px] font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed">
                            {gravando ? 'Atualizando…' : `Atualizar o estudo (${atualizacoes.length})`}
                        </button>
                    </span>
                </SheetFooter>
            </Sheet>
        </section>
    );
};

export default ImovibEstudoXComercial;
