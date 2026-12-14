import React from 'react';
import { Loader2 } from 'lucide-react';
import type { OpuraMarketNeighborhood } from '../types';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel, SheetFooter } from './ui/sheet';
import Button from './ui/Button';
import TabelaDaLeitura from './market/TabelaDaLeitura';
import { PADROES_CONSTRUTIVOS } from './market/MarketTabelaOcorrencias';
import { calcularPainel, tipoDoPainel, SEM_PADRAO, TODOS, type DadosDoPainel } from '../utils/opuraMarketPainel';
import { DIMENSOES, MEDIDAS, type Dimensao, type Medida } from '../utils/opuraMarketCruzamento';
import { CATALOGO_DE_LEITURAS, montarLeitura, descreverRecorte, type LeituraMontada, type RecorteDaLeitura } from '../utils/opuraMarketLeituras';

/**
 * "Importar do Painel do mercado" no estudo de viabilidade (plano
 * docs/planos/2026-12-14-imovib-mercado-do-painel.md, F1): o usuário escolhe o
 * recorte e os cards do Painel; cada um vira uma leitura congelada com a data.
 * As contas são as do Painel (utils/opuraMarketLeituras.ts).
 */
interface Props {
    dados: DadosDoPainel;
    praca: { id: string; nome: string };
    /** Bairro do estudo (do Empreendimento ou escolhido); null = sem bairro. */
    bairroDoEstudo: { id: string; nome: string } | null;
    bairros: readonly OpuraMarketNeighborhood[];
    tipoInicial: string;
    onClose: () => void;
    /** Grava as leituras escolhidas; quem chama avisa o resultado. */
    onImportar: (leituras: LeituraMontada[]) => Promise<void>;
}

const CAMPO = 'h-9 px-3 bg-white border border-gray-300 enabled:hover:border-gray-400 rounded-[6px] text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500';
const SEM_COLUNA = 'nenhuma';

export default function ImovibImportarDoPainelSheet({ dados, praca, bairroDoEstudo, bairros, tipoInicial, onClose, onImportar }: Props) {
    const [bairroId, setBairroId] = React.useState<string>(bairroDoEstudo?.id ?? TODOS);
    const [tipo, setTipo] = React.useState(tipoInicial);
    const [padrao, setPadrao] = React.useState(TODOS);
    // Com o bairro do estudo, o cruzamento útil é dormitórios × padrão; na cidade toda, bairro × padrão.
    const [linha, setLinha] = React.useState<Dimensao>(bairroDoEstudo ? 'dormitorios' : 'bairro');
    const [coluna, setColuna] = React.useState<Dimensao | typeof SEM_COLUNA>('padrao');
    const [medida, setMedida] = React.useState<Medida>('m2');
    const [escolhidos, setEscolhidos] = React.useState<ReadonlySet<string>>(new Set());
    const [aberta, setAberta] = React.useState<string | null>(null);
    const [gravando, setGravando] = React.useState(false);

    const tipos = React.useMemo(
        () => [...new Set([...dados.listings.map(tipoDoPainel), tipo])].filter(t => t !== TODOS && t !== 'Sem tipo').sort((a, b) => a.localeCompare(b, 'pt-BR')),
        [dados.listings, tipo],
    );
    const bairrosComAnuncio = React.useMemo(() => {
        const ids = new Set(dados.listings.map(l => l.neighborhoodId).filter(Boolean) as string[]);
        if (bairroDoEstudo) ids.add(bairroDoEstudo.id);
        return bairros.filter(b => ids.has(b.id)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }, [dados.listings, bairros, bairroDoEstudo]);

    const bairro = bairroId === TODOS ? null : { id: bairroId, nome: dados.nomes.get(bairroId) ?? bairroDoEstudo?.nome ?? 'Bairro sem nome' };
    const recorte: RecorteDaLeitura = {
        praca, bairro, tipo, padrao,
        cruzamento: { linha, coluna: coluna === SEM_COLUNA || coluna === linha ? null : coluna, medida },
    };
    const calc = React.useMemo(() => calcularPainel(dados, { tipo, padrao, bairroId }), [dados, tipo, padrao, bairroId]);
    const resultados = React.useMemo(
        () => CATALOGO_DE_LEITURAS.map(c => ({ c, r: montarLeitura(c.id, dados, recorte, calc) })),
        [dados, calc, linha, coluna, medida], // eslint-disable-line react-hooks/exhaustive-deps
    );
    const prontas = resultados.filter(x => x.r.ok && escolhidos.has(x.c.id)).map(x => (x.r as { ok: true; leitura: LeituraMontada }).leitura);

    const alternar = (id: string) => setEscolhidos(prev => {
        const novo = new Set(prev);
        if (novo.has(id)) novo.delete(id); else novo.add(id);
        return novo;
    });

    const importar = async () => {
        setGravando(true);
        try { await onImportar(prontas); } finally { setGravando(false); }
    };
    const motivo = gravando ? 'Gravando as leituras…' : prontas.length === 0 ? 'Marque ao menos uma leitura disponível neste recorte.' : undefined;

    return (
        <Sheet open onClose={onClose} size="xl">
            <SheetHeader onClose={onClose}>
                <SheetTitle>Importar do Painel do mercado</SheetTitle>
                <SheetDescription>
                    Escolha o recorte e as leituras. Cada uma é gravada como está hoje, com a data e o número de anúncios, e não muda quando o Market atualizar.
                </SheetDescription>
            </SheetHeader>
            <SheetPanel className="p-6 space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                    <select aria-label="Bairro da leitura" value={bairroId} onChange={e => setBairroId(e.target.value)} className={CAMPO}>
                        <option value={TODOS}>{praca.nome} (cidade toda)</option>
                        {bairrosComAnuncio.map(b => <option key={b.id} value={b.id}>{b.name}{b.id === bairroDoEstudo?.id ? ' (bairro do estudo)' : ''}</option>)}
                    </select>
                    <select aria-label="Tipo de imóvel da leitura" value={tipo} onChange={e => setTipo(e.target.value)} className={CAMPO}>
                        <option value={TODOS}>Todos os tipos</option>
                        {tipos.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <select aria-label="Padrão construtivo da leitura" title="Em casa e apartamento, o padrão pela régua da praça (faixa de R$/m²); nos outros tipos, o informado pela fonte." value={padrao} onChange={e => setPadrao(e.target.value)} className={CAMPO}>
                        <option value={TODOS}>Todos os padrões</option>
                        {PADROES_CONSTRUTIVOS.map(p => <option key={p} value={p}>{p}</option>)}
                        <option value={SEM_PADRAO}>Sem padrão</option>
                    </select>
                    <p className="text-xs text-gray-500">{descreverRecorte(recorte)} · {calc.r.total} anúncios</p>
                </div>

                <ul className="divide-y divide-gray-100 border border-gray-100 rounded-[10px]">
                    {resultados.map(({ c, r }) => (
                        <li key={c.id} className="px-3 py-2.5 space-y-2">
                            <div className="flex items-start gap-3">
                                <input
                                    type="checkbox"
                                    className="mt-1"
                                    aria-label={`Importar ${c.titulo}`}
                                    disabled={!r.ok}
                                    title={r.ok ? undefined : r.motivo}
                                    checked={r.ok && escolhidos.has(c.id)}
                                    onChange={() => alternar(c.id)}
                                />
                                <span className="flex-1 min-w-0">
                                    <span className="block text-sm text-gray-800">{r.ok ? r.leitura.titulo : c.titulo}</span>
                                    <span className={`block text-xs ${r.ok ? 'text-gray-500' : 'text-amber-700'}`}>{r.ok ? c.descricao : r.motivo}</span>
                                </span>
                                {r.ok && (
                                    <button type="button" onClick={() => setAberta(a => (a === c.id ? null : c.id))}
                                        aria-expanded={aberta === c.id}
                                        className="shrink-0 text-xs font-medium text-blue-600 hover:text-blue-800">
                                        {aberta === c.id ? 'Esconder' : 'Ver prévia'}
                                    </button>
                                )}
                            </div>
                            {c.id === 'cruzamento' && (
                                <div className="flex flex-wrap items-center gap-2 pl-7">
                                    <select aria-label="Linhas do cruzamento" value={linha} onChange={e => setLinha(e.target.value as Dimensao)} className={CAMPO}>
                                        {DIMENSOES.map(d => <option key={d.valor} value={d.valor}>{d.rotulo}</option>)}
                                    </select>
                                    <span className="text-xs text-gray-500">×</span>
                                    <select aria-label="Colunas do cruzamento" value={coluna} onChange={e => setColuna(e.target.value as Dimensao | typeof SEM_COLUNA)} className={CAMPO}>
                                        <option value={SEM_COLUNA}>Nenhuma (só o total)</option>
                                        {DIMENSOES.filter(d => d.valor !== linha).map(d => <option key={d.valor} value={d.valor}>{d.rotulo}</option>)}
                                    </select>
                                    <select aria-label="Medida do cruzamento" value={medida} onChange={e => setMedida(e.target.value as Medida)} className={CAMPO}>
                                        {MEDIDAS.map(m => <option key={m.valor} value={m.valor}>{m.rotulo}</option>)}
                                    </select>
                                </div>
                            )}
                            {r.ok && aberta === c.id && (
                                <div className="pl-7 space-y-1">
                                    <TabelaDaLeitura tabela={r.leitura.tabela} rotulo={`Prévia: ${r.leitura.titulo}`} />
                                    {r.leitura.nota && <p className="text-xs text-gray-500">{r.leitura.nota}</p>}
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            </SheetPanel>
            <SheetFooter>
                <Button variant="secondary" onClick={onClose}>Cancelar</Button>
                <span className="inline-flex" title={motivo}>
                    <Button onClick={() => void importar()} disabled={!!motivo}>
                        {gravando && <Loader2 className="w-4 h-4 animate-spin" />} Importar {prontas.length ? plural(prontas.length) : 'leituras'}
                    </Button>
                </span>
            </SheetFooter>
        </Sheet>
    );
}

const plural = (n: number) => (n === 1 ? '1 leitura' : `${n} leituras`);
