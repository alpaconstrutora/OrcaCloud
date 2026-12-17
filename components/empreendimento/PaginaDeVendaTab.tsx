import React from 'react';
import { AlertCircle, Clapperboard, Eye, Loader2, Save, Trash2, X } from 'lucide-react';
import type { Empreendimento } from '../../types';
import SecaoTitulo from '../ui/SecaoTitulo';
import { useConfirm } from '../ui/confirm';
import { useApagarAviso } from '../../hooks/useApagarAviso';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import CenaDaPaginaDeVenda from '../paginaDeVenda/CenaDaPaginaDeVenda';
import EditorFachadaQueAcende from './PaginaDeVendaFachada';
import EditorGiroVistas from './PaginaDeVendaGiroVistas';
import { empreendimentoService } from '../../services/empreendimentoService';
import { empreendimentoTipologiaPlantasService } from '../../services/empreendimentoTipologiaPlantasService';
import { caminhosDaPagina, paginaDeVendaService, type ImagemEnviada } from '../../services/paginaDeVendaService';
import { FORMATOS, formatoDoCatalogo } from '../../utils/paginaDeVenda/formatos';
import type { SituacaoDaUnidade } from '../../utils/landingFachada';
import {
    unidadesDeBaixoParaCima, type ImagemDaPagina, type PlantaDaPagina, type UnidadeDaPagina,
} from '../../utils/paginaDeVenda/fachadaQueAcende';
import {
    idsDaPaginaDeVenda, motivoDaPaginaDeVenda, paginaVaziaDoFormato, type PaginaDeVenda,
} from '../../utils/paginaDeVenda/pagina';
import { campo, rotulo, secao, botaoTexto, type UnidadeDoEditor } from './paginaDeVendaEditor';

const botaoPrimario = 'inline-flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100';

/** A situação de venda do cadastro, nas quatro da landing (a prévia não consulta negócios do Comercial). */
const SITUACAO: Record<string, SituacaoDaUnidade> = { DISPONIVEL: 'disponivel', RESERVADO: 'reservada', VENDIDO: 'vendida', PERMUTADO: 'vendida' };

/** Por que a prévia ainda não abre. null = abre. */
function motivoDaPrevia(p: PaginaDeVenda, comUnidade: boolean): string | null {
    if (p.formato === 'GIRO_VISTAS') {
        if (p.vistas.length === 0) return 'Envie as imagens do prédio para ver a prévia.';
    } else if (!p.imagens.noite || !p.imagens.acesa) {
        return 'Envie as duas imagens da noite para ver a prévia.';
    }
    return comUnidade ? null : 'Marque a fachada com as unidades para ver a prévia.';
}

/**
 * Empreendimento › Página de venda (docs/planos/2026-12-15-pagina-de-venda.md, F1; 2026-12-17-predio-que-gira.md,
 * P1). Único lugar onde a página de venda se configura (§18.1): o formato, a publicação e o editor do formato (as
 * imagens e a grade da fachada — o mesmo editor da landing E3). Os links do comprador e do investidor só leem.
 * Salvar grava e continua na aba (§25); sair com alteração pergunta.
 */
export const PaginaDeVendaTab: React.FC<{ empreendimento: Empreendimento }> = ({ empreendimento: e }) => {
    const confirmar = useConfirm();
    const { dirty, markDirty, markSaved } = useUnsavedChanges({ guardarNavegacao: true });
    const [carregando, setCarregando] = React.useState(true);
    const [erroAoCarregar, setErroAoCarregar] = React.useState<string | null>(null);
    const [gravada, setGravada] = React.useState<PaginaDeVenda | null>(null);
    const [rascunho, setRascunho] = React.useState<PaginaDeVenda | null>(null);
    const [torres, setTorres] = React.useState<{ id: string; nome: string }[]>([]);
    const [unidades, setUnidades] = React.useState<UnidadeDoEditor[]>([]);
    const [plantas, setPlantas] = React.useState<PlantaDaPagina[]>([]);
    const [enviando, setEnviando] = React.useState<string | null>(null);
    const [salvando, setSalvando] = React.useState(false);
    const [previa, setPrevia] = React.useState(false);
    const [aviso, setAviso] = React.useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const apagarAvisoEm = useApagarAviso(setAviso);
    const avisar = (message: string, type: 'success' | 'error' = 'success') => { setAviso({ message, type }); apagarAvisoEm(4500); };
    // Arquivos que subiram nesta edição e ainda não estão numa página gravada: saem do bucket se não forem salvos.
    const enviadas = React.useRef(new Set<string>());
    const gravadaRef = React.useRef<PaginaDeVenda | null>(null);
    gravadaRef.current = gravada;

    React.useEffect(() => {
        let vivo = true;
        setCarregando(true);
        Promise.all([
            paginaDeVendaService.ler(e.id),
            empreendimentoService.listTowers(e.id),
            empreendimentoService.listAllUnitsForEmpreendimento(e.id),
            empreendimentoTipologiaPlantasService.listar(e.id).catch(() => []),
        ]).then(([pagina, ts, us, ps]) => {
            if (!vivo) return;
            setGravada(pagina);
            setRascunho(pagina);
            setTorres(ts.map(t => ({ id: t.id, nome: t.name })));
            setUnidades(us);
            setPlantas(ps.map(p => ({ tipologia_chave: p.tipologia_chave, imagem_url: p.imagem_url })));
            setErroAoCarregar(null);
        }).catch(err => {
            console.error('[PaginaDeVendaTab]', err);
            if (vivo) setErroAoCarregar('Não foi possível carregar a página de venda. Tente de novo.');
        }).finally(() => { if (vivo) setCarregando(false); });
        return () => { vivo = false; };
    }, [e.id]);

    // Ao sair da aba, o que subiu e não foi salvo sai do bucket.
    React.useEffect(() => () => {
        const emUso = new Set(caminhosDaPagina(gravadaRef.current));
        void paginaDeVendaService.apagarArquivos([...enviadas.current].filter(c => !emUso.has(c)));
    }, []);

    const mudar = (f: (p: PaginaDeVenda) => PaginaDeVenda) => {
        setRascunho(p => (p ? f(p) : p));
        markDirty();
    };

    const porId = React.useMemo(() => new Map(unidades.map(u => [u.id, u])), [unidades]);

    const enviarArquivo = async (campo: string, arquivo: File): Promise<ImagemEnviada | null> => {
        setEnviando(campo);
        try {
            const r = await paginaDeVendaService.enviarImagem(e.organization_id, e.id, arquivo);
            [r.imagem.path, r.imagem.path_celular].forEach(c => { if (c) enviadas.current.add(c); });
            return r;
        } catch (err) {
            console.error('[PaginaDeVendaTab] envio', err);
            avisar(err instanceof Error ? err.message : 'Não foi possível enviar a imagem.', 'error');
            return null;
        } finally {
            setEnviando(null);
        }
    };

    /** A imagem que sai do rascunho: se subiu nesta edição (não está gravada), apaga já. */
    const soltarImagem = (img: ImagemDaPagina | null) => {
        if (!img) return;
        const emUso = new Set(caminhosDaPagina(gravada));
        const soltos = [img.path, img.path_celular].filter((c): c is string => !!c && enviadas.current.has(c) && !emUso.has(c));
        soltos.forEach(c => enviadas.current.delete(c));
        void paginaDeVendaService.apagarArquivos(soltos);
    };

    const salvar = async () => {
        if (!rascunho) return;
        setSalvando(true);
        try {
            const motivo = motivoDaPaginaDeVenda(rascunho);
            const pagina = { ...rascunho, publicada: rascunho.publicada && !motivo };
            const nova = await paginaDeVendaService.gravar(e.id, pagina);
            const emUso = new Set(caminhosDaPagina(nova));
            const antigos = caminhosDaPagina(gravada).filter(c => !emUso.has(c));
            emUso.forEach(c => enviadas.current.delete(c));
            await paginaDeVendaService.apagarArquivos(antigos);
            setGravada(nova);
            setRascunho(nova);
            markSaved();
            avisar(nova?.publicada ? 'Página salva e publicada.' : 'Página salva.');
        } catch (err) {
            console.error('[PaginaDeVendaTab] salvar', err);
            avisar(err instanceof Error ? err.message : 'Não foi possível salvar a página.', 'error');
        } finally {
            setSalvando(false);
        }
    };

    const tirarPagina = async () => {
        const ok = await confirmar({
            title: 'Tirar a página de venda?',
            message: 'A configuração e as imagens desta página serão apagadas, e os links deixam de mostrá-la. Não dá para desfazer.',
            confirmLabel: 'Tirar a página',
            variant: 'danger',
        });
        if (!ok) return;
        setSalvando(true);
        try {
            await paginaDeVendaService.gravar(e.id, null);
            await paginaDeVendaService.apagarArquivos([...new Set([...caminhosDaPagina(gravada), ...caminhosDaPagina(rascunho), ...enviadas.current])]);
            enviadas.current.clear();
            setGravada(null);
            setRascunho(null);
            markSaved();
            avisar('Página de venda tirada.');
        } catch (err) {
            console.error('[PaginaDeVendaTab] tirar', err);
            avisar(err instanceof Error ? err.message : 'Não foi possível tirar a página.', 'error');
        } finally {
            setSalvando(false);
        }
    };

    if (carregando) {
        return (
            <div className="text-center py-12">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto" />
                <p className="mt-2 text-gray-500">Carregando...</p>
            </div>
        );
    }
    if (erroAoCarregar) {
        return <p role="alert" className="rounded-[10px] border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{erroAoCarregar}</p>;
    }

    const motivo = rascunho ? motivoDaPaginaDeVenda(rascunho) : null;
    const idsDaPagina = !rascunho ? [] : rascunho.formato === 'FACHADA_QUE_ACENDE' ? unidadesDeBaixoParaCima(rascunho.fachadas) : [...idsDaPaginaDeVenda(rascunho)];
    const unidadesDaPrevia: UnidadeDaPagina[] = idsDaPagina.flatMap(id => {
        const u = porId.get(id);
        return u ? [{
            id: u.id, nome: u.name, tipologia: u.typology ?? null, area_privativa: u.private_area ?? null, andar: u.floor ?? null,
            quartos: u.bedrooms ?? null, suites: u.suites ?? null, vagas: u.parking_spaces ?? null,
            situacao: SITUACAO[u.status] ?? 'indisponivel', preco: null,
        }] : [];
    });
    const semPrevia = rascunho ? motivoDaPrevia(rascunho, unidadesDaPrevia.length > 0) : null;
    const nomeDoFormato = rascunho ? formatoDoCatalogo(rascunho.formato)?.nome ?? 'Página de venda' : '';
    const contexto = { torres, unidades, porId, enviando, enviarArquivo, soltarImagem, avisar };

    return (
        <div className="space-y-6">
            {!rascunho ? (
                <section className={secao} aria-label="Formato da página">
                    <SecaoTitulo icon={Clapperboard} titulo="Página de venda" resumo="Escolha o formato" />
                    <p className="text-sm text-gray-600">
                        A página aparece no link que o corretor manda ao comprador e na apresentação ao investidor. Escolha um formato para configurar.
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {FORMATOS.map(f => (
                            <article key={f.id} className="rounded-[10px] border border-gray-200 p-4 space-y-3">
                                <h3 className="text-base font-semibold text-gray-900">{f.nome}</h3>
                                <p className="text-sm text-gray-600">{f.descricao}</p>
                                <ul className="list-disc pl-5 text-sm text-gray-600 space-y-0.5">
                                    {f.precisa.map(p => <li key={p}>{p}</li>)}
                                </ul>
                                <button type="button" className={botaoPrimario} aria-label={`Usar este formato: ${f.nome}`}
                                    onClick={() => { setRascunho(paginaVaziaDoFormato(f.id)); markDirty(); }}>
                                    Usar este formato
                                </button>
                            </article>
                        ))}
                    </div>
                </section>
            ) : (
                <>
                    <section className={secao} aria-label={nomeDoFormato}>
                        <SecaoTitulo icon={Clapperboard} titulo={nomeDoFormato}
                            resumo={gravada?.publicada ? 'Publicada nos links' : 'Não publicada'}
                            acoes={
                                <>
                                    <button type="button" className={botaoTexto} onClick={() => setPrevia(true)} disabled={!!semPrevia}
                                        title={semPrevia ?? 'Ver a página como o comprador vê'}>
                                        <Eye className="w-4 h-4" aria-hidden="true" />
                                        Ver prévia
                                    </button>
                                    <button type="button" className={`${botaoTexto} hover:!text-rose-600 hover:!bg-rose-50`} onClick={tirarPagina}
                                        disabled={salvando} title={salvando ? 'Aguarde a gravação terminar' : 'Apagar a página e as imagens'}>
                                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                                        Tirar a página
                                    </button>
                                    <button type="button" className={botaoPrimario} onClick={salvar} disabled={!dirty || salvando || !!enviando}
                                        title={!dirty ? 'Nada mudou desde a última gravação' : enviando ? 'Aguarde a imagem terminar de subir' : undefined}>
                                        {salvando ? <Loader2 className="w-[15px] h-[15px] animate-spin" aria-hidden="true" /> : <Save className="w-[15px] h-[15px]" aria-hidden="true" />}
                                        Salvar
                                    </button>
                                </>
                            } />
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                            <div className="space-y-1.5">
                                <label htmlFor="pagina-titulo" className={rotulo}>{rascunho.formato === 'GIRO_VISTAS' ? 'Título' : 'Título da abertura'}</label>
                                <input id="pagina-titulo" className={campo} value={rascunho.titulo ?? ''} placeholder={e.name}
                                    onChange={ev => mudar(p => ({ ...p, titulo: ev.target.value || null }))} />
                            </div>
                            <div className="space-y-1.5">
                                <span className={rotulo}>Publicação</span>
                                <label className={`flex items-center gap-2 h-9 text-sm ${motivo ? 'text-gray-500' : 'text-gray-900'}`}
                                    title={motivo ?? undefined}>
                                    <input type="checkbox" className="h-4 w-4" checked={rascunho.publicada && !motivo} disabled={!!motivo}
                                        onChange={ev => mudar(p => ({ ...p, publicada: ev.target.checked }))} />
                                    Publicar no link do comprador e na apresentação ao investidor
                                </label>
                                {motivo && <p className="text-xs text-amber-700">{motivo}</p>}
                            </div>
                        </div>
                    </section>

                    {rascunho.formato === 'GIRO_VISTAS' ? (
                        <EditorGiroVistas pagina={rascunho} {...contexto}
                            mudar={f => mudar(p => (p.formato === 'GIRO_VISTAS' ? f(p) : p))} />
                    ) : (
                        <EditorFachadaQueAcende pagina={rascunho} {...contexto}
                            mudar={f => mudar(p => (p.formato === 'FACHADA_QUE_ACENDE' ? f(p) : p))} />
                    )}
                </>
            )}

            {previa && rascunho && !semPrevia && (
                <div role="dialog" aria-modal="true" aria-label="Prévia da página de venda" className="fixed inset-0 z-[200] overflow-y-auto bg-[#070b16]"
                    onKeyDown={ev => { if (ev.key === 'Escape') setPrevia(false); }}>
                    <div className="fixed top-3 right-3 z-10 flex items-center gap-2">
                        <span className="hidden sm:inline text-xs text-white/70">Prévia · o valor aparece nos links conforme "Exibir preço" no Comercial</span>
                        <button type="button" autoFocus onClick={() => setPrevia(false)}
                            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-[6px] bg-white text-sm text-slate-800 hover:bg-slate-100">
                            <X className="w-4 h-4" aria-hidden="true" />
                            Fechar prévia
                        </button>
                    </div>
                    <CenaDaPaginaDeVenda pagina={rascunho} unidades={unidadesDaPrevia} plantas={plantas} nomeDoEmpreendimento={e.name} />
                    <div className="h-[40vh]" />
                </div>
            )}

            {aviso && (
                <div role="status" className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${aviso.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}`}>
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    {aviso.message}
                </div>
            )}
        </div>
    );
};

export default PaginaDeVendaTab;
