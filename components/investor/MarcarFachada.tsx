import React from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { VistaDaLanding } from '../../utils/landingDaOportunidade';
import {
    celulasDaFachada, celulasPelaOrdem, MAX_ANDARES, motivoDaFachada, NOMES_DOS_CANTOS, rotuloDoAndar, trocarCelulas,
    type FachadaDaVista, type UnidadeDoEditor,
} from '../../utils/landingFachada';

type UnidadeDaTorre = UnidadeDoEditor & { tower_id: string };

const campo = 'w-full px-4 h-9 border border-gray-300 rounded-[6px] text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 disabled:bg-slate-50 enabled:hover:border-gray-400';
const botaoTexto = 'inline-flex items-center gap-1.5 h-9 px-3 rounded-[6px] border border-gray-300 bg-white text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed';
const rotulo = 'block text-xs font-semibold text-slate-500 mb-1.5';

/** Posição do clique em fração (0–1) do retângulo da imagem. */
function fracaoDoClique(e: React.MouseEvent<HTMLElement>): { x: number; y: number } | null {
    const r = e.currentTarget.getBoundingClientRect();
    if (!(r.width > 0) || !(r.height > 0)) return null;
    const preso = (v: number) => Math.min(1, Math.max(0, Math.round(v * 10000) / 10000));
    return { x: preso((e.clientX - r.left) / r.width), y: preso((e.clientY - r.top) / r.height) };
}

/** A faixa e as colunas que a torre sugere: do menor ao maior andar com unidade; o andar mais cheio. */
function padraoDaTorre(unidades: readonly UnidadeDaTorre[]): { andar_de: number; andar_ate: number; colunas: number } {
    const andares = unidades.map(u => u.floor).filter((f): f is number => f != null);
    if (andares.length === 0) return { andar_de: 0, andar_ate: 0, colunas: 1 };
    const porAndar = new Map<number, number>();
    andares.forEach(a => porAndar.set(a, (porAndar.get(a) ?? 0) + 1));
    return { andar_de: Math.min(...andares), andar_ate: Math.max(...andares), colunas: Math.min(20, Math.max(1, ...porAndar.values())) };
}

const mesmaGrade = (a: (string | null)[][], b: (string | null)[][]) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Editar Oportunidade › Vistas da apresentação › Marcar fachada (Landing E3,
 * docs/planos/2026-12-05-oportunidade-landing-e3-plano.md, Task 4). O gestor escolhe a torre, os andares e as unidades
 * por andar e clica os 4 cantos da fachada no render; o app divide em perspectiva e põe cada unidade pela ordem do
 * cadastro (D9). O que a ordem errar se corrige escolhendo uma célula e clicando onde ela deve ficar (troca as duas) —
 * o "arrastar" do desenho, com o mesmo gesto dos pontos de lazer. Unidade, status e preço se editam no Empreendimento
 * e no Comercial (§18.1): aqui só se liga célula a unidade.
 */
const MarcarFachada: React.FC<{
    vista: VistaDaLanding;
    torres: { id: string; nome: string }[];
    unidades: UnidadeDaTorre[];
    onFachadas: (f: FachadaDaVista[]) => void;
}> = ({ vista, torres, unidades, onFachadas }) => {
    const fachadas = vista.fachadas ?? [];
    const [ativaId, setAtivaId] = React.useState<string | null>(fachadas[0]?.id ?? null);
    const ativa = fachadas.find(f => f.id === ativaId) ?? fachadas[0] ?? null;
    const [canto, setCanto] = React.useState<number | null>(null);
    const [celula, setCelula] = React.useState<{ linha: number; coluna: number } | null>(null);
    const [refeitas, setRefeitas] = React.useState<string | null>(null);
    const [limitada, setLimitada] = React.useState<string | null>(null);

    const daTorre = (towerId: string) => unidades.filter(u => u.tower_id === towerId);
    // Só as unidades da torre da fachada: a que mudou de torre (ou foi apagada) aparece como tal (revisão final).
    const nomeDa = (id: string | null) => {
        if (!id) return 'vazia';
        const daMesma = ativa ? daTorre(ativa.tower_id).find(u => u.id === id) : undefined;
        if (daMesma) return daMesma.name;
        return unidades.some(u => u.id === id) ? 'unidade de outra torre' : 'unidade removida';
    };
    const mudar = (f: FachadaDaVista) => onFachadas(fachadas.map(x => (x.id === f.id ? f : x)));

    const adicionar = () => {
        const torre = torres[0];
        if (!torre) return;
        const p = padraoDaTorre(daTorre(torre.id));
        const nova: FachadaDaVista = {
            id: crypto.randomUUID(), tower_id: torre.id, cantos: [], ...p,
            celulas: celulasPelaOrdem(daTorre(torre.id), p.andar_de, p.andar_ate, p.colunas),
        };
        onFachadas([...fachadas, nova]);
        setAtivaId(nova.id);
        setCanto(null); setCelula(null); setRefeitas(null);
    };

    /** Torre, andares ou colunas mudaram: a grade se refaz pela ordem (e avisa se havia trocas). */
    const refazer = (f: FachadaDaVista, parte: Partial<Pick<FachadaDaVista, 'tower_id' | 'andar_de' | 'andar_ate' | 'colunas'>>) => {
        const havia = !mesmaGrade(f.celulas, celulasPelaOrdem(daTorre(f.tower_id), f.andar_de, f.andar_ate, f.colunas));
        const n = { ...f, ...parte };
        // Não inverte a faixa a cada tecla (digitar "20" virava 2/50): faixa invertida fica com o motivo. E no máximo
        // 200 andares — o mesmo teto da leitura na landing; um zero a mais não trava a aba (revisão final).
        const limitou = n.andar_ate - n.andar_de + 1 > MAX_ANDARES;
        if (limitou) {
            if ('andar_de' in parte) n.andar_ate = n.andar_de + MAX_ANDARES - 1;
            else n.andar_de = n.andar_ate - MAX_ANDARES + 1;
        }
        mudar({ ...n, celulas: celulasPelaOrdem(daTorre(n.tower_id), n.andar_de, n.andar_ate, n.colunas) });
        setCelula(null);
        setRefeitas(havia ? f.id : null);
        setLimitada(limitou ? f.id : null);
    };
    const trocarTorre = (f: FachadaDaVista, towerId: string) => refazer(f, { tower_id: towerId, ...padraoDaTorre(daTorre(towerId)) });
    const numero = (v: string): number | null => {
        if (v.trim() === '') return null;
        const n = Math.round(Number(v));
        return Number.isFinite(n) ? n : null;
    };

    const clicarImagem = (e: React.MouseEvent<HTMLDivElement>) => {
        if (!ativa) return;
        const pos = fracaoDoClique(e);
        if (!pos) return;
        if (canto != null) {
            mudar({ ...ativa, cantos: ativa.cantos.map((c, i) => (i === canto ? pos : c)) });
            setCanto(null);
            return;
        }
        if (ativa.cantos.length < 4) mudar({ ...ativa, cantos: [...ativa.cantos, pos] });
    };
    const clicarCelula = (linha: number, coluna: number) => {
        if (!ativa) return;
        if (!celula) { setCelula({ linha, coluna }); return; }
        if (celula.linha !== linha || celula.coluna !== coluna) {
            mudar({ ...ativa, celulas: trocarCelulas(ativa.celulas, celula, { linha, coluna }) });
            setRefeitas(null);
        }
        setCelula(null);
    };

    const motivo = ativa ? motivoDaFachada(ativa, fachadas.indexOf(ativa) + 1, vista.nome.trim() || 'sem nome') : null;
    const celulas = ativa ? celulasDaFachada(ativa) : [];
    const guia = !ativa ? null
        : canto != null ? `Clique na imagem para mover o canto ${NOMES_DOS_CANTOS[canto]}.`
            : ativa.cantos.length < 4 ? `Clique o canto ${NOMES_DOS_CANTOS[ativa.cantos.length]} da fachada (${ativa.cantos.length + 1} de 4).`
                : celula ? `Clique onde a unidade ${nomeDa(ativa.celulas[celula.linha]?.[celula.coluna] ?? null)} deve ficar.`
                    : 'Clique numa célula e depois noutra para trocá-las; clique num canto para movê-lo.';

    return (
        <div className="mt-3 rounded-[10px] border border-slate-200 p-3">
            <div className="flex flex-wrap items-center gap-2 mb-3">
                {fachadas.map((f, i) => (
                    <button key={f.id} type="button" aria-pressed={ativa?.id === f.id}
                        onClick={() => { setAtivaId(f.id); setCanto(null); setCelula(null); setRefeitas(null); }}
                        className={`h-9 px-3 rounded-[6px] border text-sm ${ativa?.id === f.id ? 'border-blue-400 bg-blue-50 text-blue-800' : 'border-gray-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
                        Fachada {i + 1}
                    </button>
                ))}
                <button type="button" onClick={adicionar} className={botaoTexto}>
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Adicionar fachada
                </button>
            </div>

            {ativa && (
                <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
                        <div>
                            <label htmlFor={`fachada-torre-${ativa.id}`} className={rotulo}>Torre</label>
                            <select id={`fachada-torre-${ativa.id}`} value={ativa.tower_id} onChange={e => trocarTorre(ativa, e.target.value)} className={campo}>
                                {!torres.some(t => t.id === ativa.tower_id) && <option value="">Escolha a torre...</option>}
                                {torres.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}
                            </select>
                        </div>
                        <div>
                            <label htmlFor={`fachada-de-${ativa.id}`} className={rotulo}>Do andar</label>
                            <input id={`fachada-de-${ativa.id}`} type="number" value={ativa.andar_de} className={campo}
                                onChange={e => { const n = numero(e.target.value); if (n != null) refazer(ativa, { andar_de: n }); }} />
                        </div>
                        <div>
                            <label htmlFor={`fachada-ate-${ativa.id}`} className={rotulo}>Até o andar</label>
                            <input id={`fachada-ate-${ativa.id}`} type="number" value={ativa.andar_ate} className={campo}
                                onChange={e => { const n = numero(e.target.value); if (n != null) refazer(ativa, { andar_ate: n }); }} />
                        </div>
                        <div>
                            <label htmlFor={`fachada-colunas-${ativa.id}`} className={rotulo}>Unidades por andar</label>
                            <input id={`fachada-colunas-${ativa.id}`} type="number" min={1} max={20} value={ativa.colunas} className={campo}
                                onChange={e => { const n = numero(e.target.value); if (n != null) refazer(ativa, { colunas: Math.min(20, Math.max(1, n)) }); }} />
                        </div>
                    </div>

                    {guia && <p className="text-xs text-slate-500 mb-2">{guia}</p>}
                    {refeitas === ativa.id && <p className="text-xs text-amber-700 mb-2">As trocas desta fachada foram refeitas pela ordem.</p>}
                    {limitada === ativa.id && <p className="text-xs text-amber-700 mb-2">No máximo {MAX_ANDARES} andares por fachada.</p>}
                    {motivo && (ativa.cantos.length === 4 || !motivo.startsWith('Clique os 4 cantos')) && <p className="text-xs text-amber-700 mb-2">{motivo}</p>}

                    <div data-testid="imagem-da-fachada" onClick={clicarImagem}
                        className={`relative select-none ${canto != null || ativa.cantos.length < 4 ? 'cursor-crosshair' : ''}`}>
                        <img src={vista.imagem_url} alt={`Imagem da vista ${vista.nome || ''}`.trim()} className="block h-auto w-full rounded-[6px]" draggable={false} />
                        {celulas.length > 0 && (
                            <svg viewBox="0 0 1 1" preserveAspectRatio="none"
                                className={`absolute inset-0 h-full w-full ${canto != null ? 'pointer-events-none' : ''}`}>
                                {celulas.map(c => {
                                    const escolhida = celula?.linha === c.linha && celula?.coluna === c.coluna;
                                    return (
                                        <polygon key={`${c.linha}-${c.coluna}`} role="button" tabIndex={0}
                                            aria-label={`${rotuloDoAndar(c.andar)}, posição ${c.coluna + 1}: ${nomeDa(c.unit_id)}`}
                                            aria-pressed={escolhida}
                                            points={c.pontos.map(p => `${p.x},${p.y}`).join(' ')} vectorEffect="non-scaling-stroke"
                                            className={`cursor-pointer stroke-white ${escolhida ? 'fill-blue-500/50' : c.unit_id ? 'fill-amber-500/25 hover:fill-amber-500/40' : 'fill-slate-900/10 hover:fill-slate-900/20'}`}
                                            strokeWidth={escolhida ? 2.5 : 1}
                                            onClick={e => { e.stopPropagation(); clicarCelula(c.linha, c.coluna); }}
                                            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clicarCelula(c.linha, c.coluna); } }} />
                                    );
                                })}
                            </svg>
                        )}
                        {celulas.map(c => {
                            const centro = c.pontos.reduce((s, p) => ({ x: s.x + p.x / 4, y: s.y + p.y / 4 }), { x: 0, y: 0 });
                            return c.unit_id ? (
                                <span key={`n-${c.linha}-${c.coluna}`} aria-hidden="true"
                                    style={{ left: `${centro.x * 100}%`, top: `${centro.y * 100}%` }}
                                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded bg-white/85 px-1 text-[10px] font-semibold text-slate-800 tabular-nums">
                                    {nomeDa(c.unit_id)}
                                </span>
                            ) : null;
                        })}
                        {ativa.cantos.map((p, i) => (
                            <button key={i} type="button" aria-label={`Canto ${NOMES_DOS_CANTOS[i]}`} aria-pressed={canto === i}
                                title={`Canto ${NOMES_DOS_CANTOS[i]}`}
                                onClick={e => { e.stopPropagation(); setCelula(null); setCanto(canto === i ? null : i); }}
                                style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
                                className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full border-2 border-white text-[11px] font-semibold text-white shadow ${canto === i ? 'bg-blue-600 ring-4 ring-blue-300' : 'bg-amber-600'}`}>
                                {i + 1}
                            </button>
                        ))}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-3">
                        {ativa.cantos.length > 0 && (
                            <button type="button" onClick={() => { setCanto(null); setCelula(null); mudar({ ...ativa, cantos: [] }); }} className={botaoTexto}>
                                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                                Refazer cantos
                            </button>
                        )}
                        <button type="button" onClick={() => { onFachadas(fachadas.filter(x => x.id !== ativa.id)); setAtivaId(null); setCanto(null); setCelula(null); }}
                            className={`${botaoTexto} hover:!text-rose-600 hover:!bg-rose-50`}>
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                            Tirar fachada
                        </button>
                    </div>
                </>
            )}
        </div>
    );
};

export default MarcarFachada;
