import React from 'react';
import { ArrowDown, ArrowUp, Building2, MapPin, Plus, Trash2, X } from 'lucide-react';
import ImageDropzone from '../ui/ImageDropzone';
import { investorPortalService } from '../../services/investorPortalService';
import { empreendimentoService } from '../../services/empreendimentoService';
import type { PontoDeLazer, VistaDaLanding } from '../../utils/landingDaOportunidade';
import type { UnidadeDoEditor } from '../../utils/landingFachada';
import MarcarFachada from './MarcarFachada';

type Area = { id: string; nome: string };

const campo = 'w-full px-4 h-9 border border-gray-300 rounded-[6px] text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 disabled:bg-slate-50 enabled:hover:border-gray-400';
const botaoIcone = 'w-8 h-8 inline-flex items-center justify-center rounded-[6px] text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40 disabled:cursor-not-allowed';
const botaoTexto = 'inline-flex items-center gap-1.5 h-9 px-3 rounded-[6px] border border-gray-300 bg-white text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed';
const rotulo = 'block text-xs font-semibold text-slate-500 mb-1.5';

/** Posição do clique em fração (0–1) do retângulo da imagem. */
function fracaoDoClique(e: React.MouseEvent<HTMLElement>): { x: number; y: number } | null {
    const r = e.currentTarget.getBoundingClientRect();
    if (!(r.width > 0) || !(r.height > 0)) return null;
    const preso = (v: number) => Math.min(1, Math.max(0, Math.round(v * 10000) / 10000));
    return { x: preso((e.clientX - r.left) / r.width), y: preso((e.clientY - r.top) / r.height) };
}

/** Marcar o lazer: clique na imagem cria o ponto; com um ponto escolhido, o clique o move. */
const MarcarLazer: React.FC<{ vista: VistaDaLanding; areas: Area[]; onPontos: (p: PontoDeLazer[]) => void }> = ({ vista, areas, onPontos }) => {
    const [escolhido, setEscolhido] = React.useState<number | null>(null);
    const nomeDa = (id: string) => areas.find(a => a.id === id)?.nome ?? 'sem área';

    const clicar = (e: React.MouseEvent<HTMLDivElement>) => {
        const pos = fracaoDoClique(e);
        if (!pos) return;
        if (escolhido != null) {
            onPontos(vista.pontos.map((p, i) => (i === escolhido ? { ...p, ...pos } : p)));
            setEscolhido(null);
            return;
        }
        const livre = areas.find(a => !vista.pontos.some(p => p.area_id === a.id)) ?? areas[0];
        onPontos([...vista.pontos, { area_id: livre?.id ?? '', ...pos }]);
    };

    return (
        <div className="mt-3 rounded-[10px] border border-slate-200 p-3">
            <p className="text-xs text-slate-500 mb-2">
                {escolhido != null
                    ? `Clique na imagem para mover o ponto ${escolhido + 1}.`
                    : 'Clique na imagem para marcar um ponto; clique num ponto para movê-lo.'}
            </p>
            <div data-testid="imagem-de-marcar" onClick={clicar} className="relative cursor-crosshair select-none">
                <img src={vista.imagem_url} alt={`Imagem da vista ${vista.nome || ''}`.trim()} className="block h-auto w-full rounded-[6px]" draggable={false} />
                {vista.pontos.map((p, i) => (
                    <button
                        key={i}
                        type="button"
                        aria-label={`Ponto ${i + 1}: ${nomeDa(p.area_id)}`}
                        aria-pressed={escolhido === i}
                        title={`Ponto ${i + 1}: ${nomeDa(p.area_id)}`}
                        onClick={e => { e.stopPropagation(); setEscolhido(escolhido === i ? null : i); }}
                        style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full border-2 border-white text-[11px] font-semibold text-white shadow ${escolhido === i ? 'bg-blue-600 ring-4 ring-blue-300' : 'bg-amber-600'}`}
                    >
                        {i + 1}
                    </button>
                ))}
            </div>
            {vista.pontos.length > 0 && (
                <ul aria-label={`Pontos de lazer da vista ${vista.nome || ''}`.trim()} className="mt-3 space-y-2">
                    {vista.pontos.map((p, i) => (
                        <li key={i} className="flex items-center gap-2">
                            <span className="w-6 text-xs font-semibold text-slate-500 tabular-nums">{i + 1}</span>
                            <select
                                aria-label={`Área de lazer do ponto ${i + 1}`}
                                value={p.area_id}
                                onChange={e => onPontos(vista.pontos.map((q, j) => (j === i ? { ...q, area_id: e.target.value } : q)))}
                                className={campo}
                            >
                                {!areas.some(a => a.id === p.area_id) && <option value="">Escolha a área...</option>}
                                {areas.map(a => <option key={a.id} value={a.id}>{a.nome}</option>)}
                            </select>
                            <button type="button" aria-label={`Tirar ponto ${i + 1}`} title="Tirar ponto"
                                onClick={() => { setEscolhido(null); onPontos(vista.pontos.filter((_, j) => j !== i)); }}
                                className={`${botaoIcone} hover:!text-rose-600 hover:!bg-rose-50`}>
                                <Trash2 className="w-4 h-4" />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

/**
 * Editar Oportunidade › Vistas da apresentação (Landing E2, docs/planos/2026-12-04-oportunidade-landing-e2-plano.md).
 * Único lugar onde as vistas e os pontos se editam (§18.1). O ponto só guarda a posição e a área; nome e descrição da
 * área se editam em Empreendimento › Áreas comuns (decisão do usuário, 04/12: "opção 1"). Imagem e vídeo vão para o
 * mesmo bucket da capa; arquivo enviado nesta edição e trocado/tirado antes de salvar é apagado do bucket.
 */
const CampoDasVistas: React.FC<{
    organizationId: string;
    /** O empreendimento do estudo da oportunidade (dono das áreas de lazer). */
    empreendimentoId: string | null;
    vistas: VistaDaLanding[];
    onChange: (vistas: VistaDaLanding[]) => void;
    /** Imagens que já existem: as do empreendimento e as da capa. */
    imagens: { url: string; legenda: string | null }[];
}> = ({ organizationId, empreendimentoId, vistas, onChange, imagens }) => {
    const [areas, setAreas] = React.useState<Area[] | null>(null);
    const [erroDasAreas, setErroDasAreas] = React.useState<string | null>(null);
    const [marcando, setMarcando] = React.useState<string | null>(null);
    // E3: torres e unidades do empreendimento, para a fachada.
    const [torres, setTorres] = React.useState<{ id: string; nome: string }[] | null>(null);
    const [unidades, setUnidades] = React.useState<(UnidadeDoEditor & { tower_id: string })[]>([]);
    const [erroDasTorres, setErroDasTorres] = React.useState<string | null>(null);
    const [marcandoFachada, setMarcandoFachada] = React.useState<string | null>(null);
    const [enviando, setEnviando] = React.useState<ReadonlySet<string>>(() => new Set());
    const [erro, setErro] = React.useState<string | null>(null);
    const enviadas = React.useRef(new Map<string, string>());

    React.useEffect(() => {
        setAreas(null);
        setErroDasAreas(null);
        if (!empreendimentoId) return;
        let vivo = true;
        empreendimentoService.listCommonAreas(empreendimentoId)
            .then(lista => { if (vivo) setAreas(lista.filter(a => a.category === 'LAZER').map(a => ({ id: a.id, nome: a.name }))); })
            .catch(err => { if (vivo) { console.error('Erro ao ler as áreas de lazer', err); setErroDasAreas('Não foi possível ler as áreas de lazer do empreendimento.'); } });
        return () => { vivo = false; };
    }, [empreendimentoId]);

    React.useEffect(() => {
        setTorres(null);
        setUnidades([]);
        setErroDasTorres(null);
        if (!empreendimentoId) return;
        let vivo = true;
        Promise.all([empreendimentoService.listTowers(empreendimentoId), empreendimentoService.listAllUnitsForEmpreendimento(empreendimentoId)])
            .then(([ts, us]) => {
                if (!vivo) return;
                setTorres(ts.map(t => ({ id: t.id, nome: t.name })));
                setUnidades(us.map(u => ({ id: u.id, name: u.name, floor: u.floor ?? null, sort_order: u.sort_order ?? null, tower_id: u.tower_id })));
            })
            .catch(err => { if (vivo) { console.error('Erro ao ler as torres', err); setErroDasTorres('Não foi possível ler as torres do empreendimento.'); } });
        return () => { vivo = false; };
    }, [empreendimentoId]);

    /** Solta um arquivo enviado nesta edição que deixou de ser usado. */
    const soltar = (url: string | null | undefined) => {
        const path = url ? enviadas.current.get(url) : undefined;
        if (!path || !url) return;
        enviadas.current.delete(url);
        investorPortalService.apagarCapaEnviada(path).catch(err => console.warn('Arquivo da vista não apagado', err));
    };
    // A lista de agora, não a do render em que o envio começou: um envio demorado termina depois de outras edições
    // (nome digitado, vista tirada) e não pode gravar por cima delas (revisão final da E2).
    const atual = React.useRef(vistas);
    atual.current = vistas;
    const gravar = (nova: VistaDaLanding[]) => { atual.current = nova; onChange(nova); };
    const mudar = (id: string, parte: Partial<VistaDaLanding>) => gravar(atual.current.map(v => (v.id === id ? { ...v, ...parte } : v)));
    const trocarImagem = (id: string, url: string) => {
        const v = atual.current.find(x => x.id === id);
        if (!v || url === v.imagem_url) return;
        soltar(v.imagem_url);
        mudar(id, { imagem_url: url });
    };
    const trocarVideo = (id: string, url: string | null) => {
        const v = atual.current.find(x => x.id === id);
        if (!v) return;
        soltar(v.video_url);
        mudar(id, { video_url: url });
    };
    const tirar = (v: VistaDaLanding) => {
        soltar(v.imagem_url);
        soltar(v.video_url);
        if (marcando === v.id) setMarcando(null);
        if (marcandoFachada === v.id) setMarcandoFachada(null);
        gravar(atual.current.filter(x => x.id !== v.id));
    };
    const mover = (k: number, passo: -1 | 1) => {
        const j = k + passo;
        if (j < 0 || j >= atual.current.length) return;
        const nova = [...atual.current];
        [nova[k], nova[j]] = [nova[j], nova[k]];
        gravar(nova);
    };
    const enviar = async (id: string, arquivo: File, tipo: 'imagem' | 'video') => {
        const chave = `${id}-${tipo}`;
        setErro(null);
        setEnviando(s => new Set(s).add(chave));
        try {
            const r = await investorPortalService.enviarCapa(organizationId, arquivo);
            enviadas.current.set(r.url, r.path);
            // A vista foi tirada enquanto o arquivo subia: o arquivo não serve a ninguém.
            if (!atual.current.some(x => x.id === id)) { soltar(r.url); return; }
            if (tipo === 'imagem') trocarImagem(id, r.url); else trocarVideo(id, r.url);
        } catch (err) {
            setErro((err as Error).message || 'Não foi possível enviar o arquivo.');
        } finally {
            setEnviando(s => { const n = new Set(s); n.delete(chave); return n; });
        }
    };
    const adicionar = () => gravar([...atual.current, { id: crypto.randomUUID(), nome: '', imagem_url: '', video_url: null, pontos: [], fachadas: [] }]);

    /** Por que ainda não dá para marcar o lazer nesta vista. null = dá. */
    const motivoDeMarcar = (v: VistaDaLanding): string | null => {
        if (!v.imagem_url) return 'Escolha a imagem da vista primeiro.';
        if (!empreendimentoId) return 'Ligue um empreendimento ao estudo para marcar o lazer.';
        if (erroDasAreas) return erroDasAreas;
        if (areas == null) return 'Carregando as áreas de lazer…';
        if (areas.length === 0) return 'Cadastre as áreas de lazer em Empreendimento › Áreas comuns.';
        return null;
    };

    /** Por que ainda não dá para marcar a fachada nesta vista. null = dá. */
    const motivoDaFachada = (v: VistaDaLanding): string | null => {
        if (!v.imagem_url) return 'Escolha a imagem da vista primeiro.';
        if (!empreendimentoId) return 'Ligue um empreendimento ao estudo para marcar a fachada.';
        if (erroDasTorres) return erroDasTorres;
        if (torres == null) return 'Carregando as torres…';
        if (torres.length === 0) return 'Cadastre as torres em Empreendimento › Torres e Unidades.';
        return null;
    };

    return (
        <div>
            <p className="block text-xs font-semibold text-slate-500 mb-1">Vistas da apresentação</p>
            <p className="text-xs text-slate-500 mb-2">
                Aparecem em "Escolha a vista" na apresentação, na ordem abaixo. Os pontos de lazer abrem o cartão da área
                cadastrada em Empreendimento › Áreas comuns.
            </p>
            {vistas.length > 0 && (
                <ol aria-label="Vistas da apresentação" className="mb-3 space-y-3">
                    {vistas.map((v, k) => {
                        const n = k + 1;
                        const motivo = motivoDeMarcar(v);
                        const motivoFachada = motivoDaFachada(v);
                        const nFachadas = (v.fachadas ?? []).length;
                        const naLista = imagens.some(i => i.url === v.imagem_url);
                        return (
                            <li key={v.id} className="rounded-[10px] border border-slate-200 p-3">
                                <div className="flex items-center gap-2 mb-3">
                                    <span className="w-16 h-11 shrink-0 rounded-[6px] overflow-hidden bg-slate-100">
                                        {v.imagem_url && <img src={v.imagem_url} alt="" className="w-full h-full object-cover" />}
                                    </span>
                                    <p className="flex-1 min-w-0 text-sm font-semibold text-slate-800 truncate">{v.nome.trim() || `Vista ${n}`}</p>
                                    <button type="button" onClick={() => mover(k, -1)} disabled={k === 0} aria-label={`Subir vista ${n}`}
                                        title={k === 0 ? 'Já é a primeira' : 'Subir na ordem'} className={botaoIcone}>
                                        <ArrowUp className="w-4 h-4" />
                                    </button>
                                    <button type="button" onClick={() => mover(k, 1)} disabled={k === vistas.length - 1} aria-label={`Descer vista ${n}`}
                                        title={k === vistas.length - 1 ? 'Já é a última' : 'Descer na ordem'} className={botaoIcone}>
                                        <ArrowDown className="w-4 h-4" />
                                    </button>
                                    <button type="button" onClick={() => tirar(v)} aria-label={`Tirar vista ${n}`} title="Tirar vista"
                                        className={`${botaoIcone} hover:!text-rose-600 hover:!bg-rose-50`}>
                                        <Trash2 className="w-4 h-4" />
                                    </button>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label htmlFor={`vista-nome-${v.id}`} className={rotulo}>Nome da vista</label>
                                        <input id={`vista-nome-${v.id}`} value={v.nome} placeholder="Ex: Vista aérea"
                                            onChange={e => mudar(v.id, { nome: e.target.value })} className={campo} />
                                    </div>
                                    <div>
                                        <label htmlFor={`vista-imagem-${v.id}`} className={rotulo}>Imagem da vista {n}</label>
                                        <select id={`vista-imagem-${v.id}`} value={naLista ? v.imagem_url : ''}
                                            onChange={e => { if (e.target.value) trocarImagem(v.id, e.target.value); }} className={campo}
                                            disabled={imagens.length === 0}
                                            title={imagens.length === 0 ? 'Sem imagens do empreendimento nem da capa: envie abaixo.' : undefined}>
                                            <option value="">{v.imagem_url && !naLista ? 'Imagem enviada' : 'Escolha uma imagem...'}</option>
                                            {imagens.map((im, i) => <option key={`${im.url}-${i}`} value={im.url}>{im.legenda ?? `Imagem ${i + 1}`}</option>)}
                                        </select>
                                    </div>
                                    <div>
                                        <p className={rotulo}>Enviar imagem</p>
                                        <ImageDropzone value={null} onSelect={f => enviar(v.id, f, 'imagem')} uploading={enviando.has(`${v.id}-imagem`)}
                                            accept=".jpg,.jpeg,.png,.webp" formatos="JPG, PNG ou WEBP até 5 MB" hint="Arraste aqui ou clique para selecionar" />
                                    </div>
                                    <div>
                                        <p className={rotulo}>Vídeo (opcional)</p>
                                        {v.video_url ? (
                                            <div className="flex items-center gap-2 h-9 px-3 rounded-[6px] border border-gray-300 bg-white text-sm text-slate-800">
                                                <span className="flex-1 truncate">Vídeo enviado</span>
                                                <button type="button" onClick={() => trocarVideo(v.id, null)} aria-label={`Tirar vídeo da vista ${n}`} title="Tirar vídeo"
                                                    className={botaoIcone}>
                                                    <X className="w-4 h-4" />
                                                </button>
                                            </div>
                                        ) : (
                                            <ImageDropzone value={null} onSelect={f => enviar(v.id, f, 'video')} uploading={enviando.has(`${v.id}-video`)}
                                                accept=".mp4" formatos="MP4 até 50 MB · mesmo enquadramento da imagem" hint="Arraste aqui ou clique para selecionar" />
                                        )}
                                    </div>
                                </div>
                                <div className="mt-3 flex flex-wrap items-center gap-3">
                                    <button type="button" onClick={() => setMarcando(marcando === v.id ? null : v.id)} disabled={!!motivo}
                                        aria-pressed={marcando === v.id} title={motivo ?? undefined} className={botaoTexto}>
                                        <MapPin className="w-4 h-4" aria-hidden="true" />
                                        Marcar lazer
                                    </button>
                                    {v.pontos.length > 0 && <span className="text-xs text-slate-500">{v.pontos.length === 1 ? '1 ponto marcado' : `${v.pontos.length} pontos marcados`}</span>}
                                    {motivo && <span className="text-xs text-amber-700">{motivo}</span>}
                                    <button type="button" onClick={() => setMarcandoFachada(marcandoFachada === v.id ? null : v.id)} disabled={!!motivoFachada}
                                        aria-pressed={marcandoFachada === v.id} title={motivoFachada ?? undefined} className={botaoTexto}>
                                        <Building2 className="w-4 h-4" aria-hidden="true" />
                                        Marcar fachada
                                    </button>
                                    {nFachadas > 0 && <span className="text-xs text-slate-500">{nFachadas === 1 ? '1 fachada' : `${nFachadas} fachadas`}</span>}
                                    {motivoFachada && motivoFachada !== motivo && <span className="text-xs text-amber-700">{motivoFachada}</span>}
                                </div>
                                {marcando === v.id && !motivo && areas && (
                                    <MarcarLazer vista={v} areas={areas} onPontos={pontos => mudar(v.id, { pontos })} />
                                )}
                                {marcandoFachada === v.id && !motivoFachada && torres && (
                                    <MarcarFachada vista={v} torres={torres} unidades={unidades} onFachadas={fachadas => mudar(v.id, { fachadas })} />
                                )}
                            </li>
                        );
                    })}
                </ol>
            )}
            <button type="button" onClick={adicionar} className={botaoTexto}>
                <Plus className="w-4 h-4" aria-hidden="true" />
                Adicionar vista
            </button>
            {erro && <p role="alert" className="mt-1.5 text-xs text-rose-600">{erro}</p>}
        </div>
    );
};

export default CampoDasVistas;
