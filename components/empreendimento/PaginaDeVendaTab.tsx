import React from 'react';
import { AlertCircle, Clapperboard, Eye, Images, LayoutGrid, ListChecks, Loader2, Save, Trash2, X } from 'lucide-react';
import type { Empreendimento, EmpreendimentoUnit } from '../../types';
import SecaoTitulo from '../ui/SecaoTitulo';
import ImageDropzone from '../ui/ImageDropzone';
import { useConfirm } from '../ui/confirm';
import { useApagarAviso } from '../../hooks/useApagarAviso';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import MarcarFachada from '../investor/MarcarFachada';
import FachadaQueAcende from '../paginaDeVenda/FachadaQueAcende';
import { empreendimentoService } from '../../services/empreendimentoService';
import { empreendimentoTipologiaPlantasService } from '../../services/empreendimentoTipologiaPlantasService';
import { caminhosDaPagina, paginaDeVendaService } from '../../services/paginaDeVendaService';
import { FORMATOS } from '../../utils/paginaDeVenda/formatos';
import { rotuloDoAndar, type FachadaDaVista, type SituacaoDaUnidade } from '../../utils/landingFachada';
import {
    idsDasCelulas, motivoDaPagina, paginaVazia, paradasPadrao, unidadesDeBaixoParaCima,
    type ImagemDaPagina, type PaginaFachadaQueAcende, type PlantaDaPagina, type UnidadeDaPagina,
} from '../../utils/paginaDeVenda/fachadaQueAcende';

type Unidade = EmpreendimentoUnit & { _tower_name?: string };
type Chave = 'noite' | 'acesa' | 'dia';

const CAMPOS_DE_IMAGEM: { chave: Chave; rotulo: string; dica: string }[] = [
    { chave: 'noite', rotulo: 'Noite, apartamentos apagados', dica: 'A base da cena: a noite antes de acender.' },
    { chave: 'acesa', rotulo: 'Noite, apartamentos acesos', dica: 'A luz de cada apartamento sai daqui.' },
    { chave: 'dia', rotulo: 'Dia (opcional)', dica: 'Sem ela, a página abre já à noite.' },
];

const botaoPrimario = 'inline-flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100';
const botaoTexto = 'inline-flex items-center gap-1.5 h-9 px-3 rounded-[6px] border border-gray-300 bg-white text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed';
const campo = 'w-full px-4 h-9 border border-gray-300 rounded-[6px] text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 enabled:hover:border-gray-400 placeholder:text-gray-400';
const rotulo = 'block text-xs font-semibold text-slate-500';
const secao = 'rounded-[10px] border border-gray-200 bg-white p-5 space-y-4';

/** A situação de venda do cadastro, nas quatro da landing (a prévia não consulta negócios do Comercial). */
const SITUACAO: Record<string, SituacaoDaUnidade> = { DISPONIVEL: 'disponivel', RESERVADO: 'reservada', VENDIDO: 'vendida', PERMUTADO: 'vendida' };
const ROTULO_DO_CADASTRO: Record<string, string> = { DISPONIVEL: 'Disponível', RESERVADO: 'Reservada', VENDIDO: 'Vendida', PERMUTADO: 'Permutada' };

const mesmaPagina = (a: PaginaFachadaQueAcende | null, b: PaginaFachadaQueAcende | null) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Empreendimento › Página de venda (docs/planos/2026-12-15-pagina-de-venda.md, F1). Único lugar onde a página de venda
 * se configura (§18.1): o formato, as imagens, a grade da fachada (torre, andares, apartamentos por andar e os 4
 * cantos — o mesmo editor da landing E3), as paradas e a publicação. Os links do comprador e do investidor só leem.
 * Salvar grava e continua na aba (§25); sair com alteração pergunta.
 */
export const PaginaDeVendaTab: React.FC<{ empreendimento: Empreendimento }> = ({ empreendimento: e }) => {
    const confirmar = useConfirm();
    const { dirty, markDirty, markSaved } = useUnsavedChanges({ guardarNavegacao: true });
    const [carregando, setCarregando] = React.useState(true);
    const [erroAoCarregar, setErroAoCarregar] = React.useState<string | null>(null);
    const [gravada, setGravada] = React.useState<PaginaFachadaQueAcende | null>(null);
    const [rascunho, setRascunho] = React.useState<PaginaFachadaQueAcende | null>(null);
    const [torres, setTorres] = React.useState<{ id: string; nome: string }[]>([]);
    const [unidades, setUnidades] = React.useState<Unidade[]>([]);
    const [plantas, setPlantas] = React.useState<PlantaDaPagina[]>([]);
    const [enviando, setEnviando] = React.useState<Chave | null>(null);
    const [salvando, setSalvando] = React.useState(false);
    const [previa, setPrevia] = React.useState(false);
    const [aviso, setAviso] = React.useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const apagarAvisoEm = useApagarAviso(setAviso);
    const avisar = (message: string, type: 'success' | 'error' = 'success') => { setAviso({ message, type }); apagarAvisoEm(4500); };
    // Arquivos que subiram nesta edição e ainda não estão numa página gravada: saem do bucket se não forem salvos.
    const enviadas = React.useRef(new Set<string>());
    const gravadaRef = React.useRef<PaginaFachadaQueAcende | null>(null);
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

    const mudar = (f: (p: PaginaFachadaQueAcende) => PaginaFachadaQueAcende) => {
        setRascunho(p => (p ? f(p) : p));
        markDirty();
    };

    const porId = React.useMemo(() => new Map(unidades.map(u => [u.id, u])), [unidades]);
    const disponivel = React.useCallback((id: string) => porId.get(id)?.status === 'DISPONIVEL', [porId]);

    const enviarImagem = async (chave: Chave, arquivo: File) => {
        if (!rascunho) return;
        setEnviando(chave);
        try {
            const r = await paginaDeVendaService.enviarImagem(e.organization_id, e.id, arquivo);
            const novos = [r.imagem.path, r.imagem.path_celular].filter((c): c is string => !!c);
            novos.forEach(c => enviadas.current.add(c));
            const outras = CAMPOS_DE_IMAGEM.filter(c => c.chave !== chave && rascunho.imagens[c.chave]);
            if (outras.length > 0 && rascunho.largura && rascunho.altura && (r.largura !== rascunho.largura || r.altura !== rascunho.altura)) {
                novos.forEach(c => enviadas.current.delete(c));
                await paginaDeVendaService.apagarArquivos(novos);
                avisar(`Esta imagem ficou com ${r.largura} × ${r.altura} px e as outras têm ${rascunho.largura} × ${rascunho.altura} px. Use a mesma câmera e o mesmo tamanho nas três.`, 'error');
                return;
            }
            soltarImagem(rascunho.imagens[chave]);
            mudar(p => ({ ...p, largura: r.largura, altura: r.altura, imagens: { ...p.imagens, [chave]: r.imagem } }));
        } catch (err) {
            console.error('[PaginaDeVendaTab] envio', err);
            avisar(err instanceof Error ? err.message : 'Não foi possível enviar a imagem.', 'error');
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

    const tirarImagem = (chave: Chave) => {
        if (!rascunho) return;
        soltarImagem(rascunho.imagens[chave]);
        mudar(p => {
            const imagens = { ...p.imagens, [chave]: null };
            const resta = imagens.noite || imagens.acesa || imagens.dia;
            return { ...p, imagens, largura: resta ? p.largura : null, altura: resta ? p.altura : null };
        });
    };

    const mudarFachadas = (fachadas: FachadaDaVista[]) => mudar(p => {
        const naGrade = idsDasCelulas(fachadas);
        const paradas = p.paradas.length > 0 || p.fachadas.length > 0
            ? unidadesDeBaixoParaCima(fachadas).filter(id => p.paradas.includes(id) && naGrade.has(id))
            : paradasPadrao(fachadas, disponivel);
        return { ...p, fachadas, paradas };
    });

    const alternarParada = (id: string) => mudar(p => {
        const marcadas = new Set(p.paradas);
        if (marcadas.has(id)) marcadas.delete(id); else marcadas.add(id);
        return { ...p, paradas: unidadesDeBaixoParaCima(p.fachadas).filter(x => marcadas.has(x)) };
    });

    const salvar = async () => {
        if (!rascunho) return;
        setSalvando(true);
        try {
            const motivo = motivoDaPagina(rascunho);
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

    const motivo = rascunho ? motivoDaPagina(rascunho) : null;
    const naGrade = rascunho ? unidadesDeBaixoParaCima(rascunho.fachadas) : [];
    const unidadesDaPrevia: UnidadeDaPagina[] = naGrade.flatMap(id => {
        const u = porId.get(id);
        return u ? [{
            id: u.id, nome: u.name, tipologia: u.typology ?? null, area_privativa: u.private_area ?? null, andar: u.floor ?? null,
            quartos: u.bedrooms ?? null, suites: u.suites ?? null, vagas: u.parking_spaces ?? null,
            situacao: SITUACAO[u.status] ?? 'indisponivel', preco: null,
        }] : [];
    });
    const motivoDaPrevia = !rascunho ? null
        : !rascunho.imagens.noite || !rascunho.imagens.acesa ? 'Envie as duas imagens da noite para ver a prévia.'
            : unidadesDaPrevia.length === 0 ? 'Marque a fachada com as unidades para ver a prévia.' : null;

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
                                <button type="button" className={botaoPrimario} onClick={() => { setRascunho(paginaVazia()); markDirty(); }}>
                                    Usar este formato
                                </button>
                            </article>
                        ))}
                    </div>
                </section>
            ) : (
                <>
                    <section className={secao} aria-label="Fachada que acende">
                        <SecaoTitulo icon={Clapperboard} titulo="Fachada que acende"
                            resumo={gravada?.publicada ? 'Publicada nos links' : 'Não publicada'}
                            acoes={
                                <>
                                    <button type="button" className={botaoTexto} onClick={() => setPrevia(true)} disabled={!!motivoDaPrevia}
                                        title={motivoDaPrevia ?? 'Ver a página como o comprador vê'}>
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
                                <label htmlFor="pagina-titulo" className={rotulo}>Título da abertura</label>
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

                    <section className={secao} aria-label="Imagens">
                        <SecaoTitulo icon={Images} titulo="Imagens"
                            resumo={rascunho.largura && rascunho.altura ? `${rascunho.largura} × ${rascunho.altura} px` : 'mesma câmera nas três'} />
                        <p className="text-sm text-gray-600">
                            As três imagens precisam ser da mesma câmera, no mesmo tamanho. Confira de perto letreiros e placas: imagem gerada por IA costuma trocar as letras.
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-x-6 gap-y-4">
                            {CAMPOS_DE_IMAGEM.map(c => (
                                <div key={c.chave} className="space-y-1.5">
                                    <span className={rotulo}>{c.rotulo}</span>
                                    <ImageDropzone value={rascunho.imagens[c.chave]?.url_celular ?? rascunho.imagens[c.chave]?.url ?? null}
                                        uploading={enviando === c.chave} disabled={!!enviando && enviando !== c.chave}
                                        onSelect={arq => enviarImagem(c.chave, arq)} onRemove={() => tirarImagem(c.chave)}
                                        formatos="JPG, PNG ou WEBP · até 40 MB (o app reduz)" />
                                    <p className="text-xs text-gray-500">{c.dica}</p>
                                </div>
                            ))}
                        </div>
                    </section>

                    <section className={secao} aria-label="Fachada">
                        <SecaoTitulo icon={LayoutGrid} titulo="Fachada"
                            resumo={rascunho.fachadas.length > 0 ? `${naGrade.length} ${naGrade.length === 1 ? 'unidade' : 'unidades'} na grade` : 'torre, andares e apartamentos por andar'} />
                        {!rascunho.imagens.acesa ? (
                            <p className="text-sm text-gray-600">Envie a imagem da noite com os apartamentos acesos para marcar a fachada sobre ela.</p>
                        ) : torres.length === 0 ? (
                            <p className="text-sm text-gray-600">Este empreendimento ainda não tem torre. Cadastre em Torres &amp; Unidades.</p>
                        ) : (
                            <>
                                <p className="text-sm text-gray-600">
                                    Adicione a fachada, escolha a torre, os andares que aparecem na imagem e quantos apartamentos há por andar. Depois clique os 4 cantos: do forro do andar de cima até a laje do andar de baixo. Cada célula é o pedaço da imagem que acende.
                                </p>
                                <MarcarFachada
                                    vista={{ id: 'pagina-de-venda', nome: 'Página de venda', imagem_url: rascunho.imagens.acesa.url_celular ?? rascunho.imagens.acesa.url, pontos: [], fachadas: rascunho.fachadas }}
                                    torres={torres}
                                    unidades={unidades.map(u => ({ id: u.id, name: u.name, floor: u.floor ?? null, sort_order: u.sort_order ?? null, tower_id: u.tower_id }))}
                                    onFachadas={mudarFachadas} />
                            </>
                        )}
                    </section>

                    <section className={secao} aria-label="Paradas">
                        <SecaoTitulo icon={ListChecks} titulo="Paradas"
                            resumo={`${rascunho.paradas.length} de ${naGrade.length} param a rolagem`}
                            acoes={naGrade.length > 0 ? (
                                <>
                                    <button type="button" className={botaoTexto} onClick={() => mudar(p => ({ ...p, paradas: paradasPadrao(p.fachadas, disponivel) }))}>
                                        Marcar as disponíveis
                                    </button>
                                    <button type="button" className={botaoTexto} onClick={() => mudar(p => ({ ...p, paradas: [] }))}
                                        disabled={rascunho.paradas.length === 0} title={rascunho.paradas.length === 0 ? 'Nenhuma marcada' : undefined}>
                                        Desmarcar todas
                                    </button>
                                </>
                            ) : undefined} />
                        <p className="text-sm text-gray-600">
                            Cada apartamento marcado acende sozinho e mostra o seu cartão, de baixo para cima. Os outros acendem juntos no fim, e qualquer um abre o cartão ao tocar.
                        </p>
                        {naGrade.length === 0 ? (
                            <p className="text-sm text-gray-500">Marque a fachada para escolher as paradas.</p>
                        ) : (
                            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1" aria-label="Unidades da fachada">
                                {naGrade.map(id => {
                                    const u = porId.get(id);
                                    const detalhe = [u?.floor != null ? rotuloDoAndar(u.floor) : null, u?.typology, u ? ROTULO_DO_CADASTRO[u.status] : null].filter(Boolean).join(' · ');
                                    return (
                                        <li key={id}>
                                            <label className="flex items-center gap-2 min-h-9 text-sm text-gray-900">
                                                <input type="checkbox" className="h-4 w-4" checked={rascunho.paradas.includes(id)} onChange={() => alternarParada(id)} />
                                                <span className="font-medium">{u?.name ?? 'unidade removida'}</span>
                                                <span className="text-gray-500">{detalhe}</span>
                                            </label>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </section>
                </>
            )}

            {previa && rascunho && !motivoDaPrevia && (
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
                    <FachadaQueAcende pagina={rascunho} unidades={unidadesDaPrevia} plantas={plantas} nomeDoEmpreendimento={e.name} />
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
