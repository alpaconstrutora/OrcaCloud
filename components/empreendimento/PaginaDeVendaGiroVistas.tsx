import React from 'react';
import { ArrowLeft, ArrowRight, Images, LayoutGrid, Trash2 } from 'lucide-react';
import SecaoTitulo from '../ui/SecaoTitulo';
import ImageDropzone from '../ui/ImageDropzone';
import { useConfirm } from '../ui/confirm';
import MarcarFachada from '../investor/MarcarFachada';
import type { FachadaDaVista } from '../../utils/landingFachada';
import { idsDasCelulas } from '../../utils/paginaDeVenda/fachadaQueAcende';
import {
    idsDasVistas, MAX_VISTAS, MIN_VISTAS, nomeDaVista, type PaginaGiroVistas, type VistaDoGiro,
} from '../../utils/paginaDeVenda/giroVistas';
import { botaoTexto, campo, rotulo, secao, unidadesParaMarcar, type EditorDaPaginaProps } from './paginaDeVendaEditor';

const botaoIcone = 'inline-flex items-center justify-center h-9 w-9 rounded-[6px] border border-gray-300 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed';

/**
 * Empreendimento › Página de venda › formato "Prédio que gira — vistas" (docs/planos/2026-12-17-predio-que-gira.md,
 * P1): de 2 a 8 renders do prédio, na ordem em que se dá a volta nele; em cada um, as fachadas que aparecem (o mesmo
 * editor da landing E3).
 */
export const EditorGiroVistas: React.FC<EditorDaPaginaProps<PaginaGiroVistas>> = ({
    pagina, mudar, torres, unidades, enviando, enviarArquivo, soltarImagem,
}) => {
    const confirmar = useConfirm();
    const [editando, setEditando] = React.useState<string | null>(() => (pagina.vistas.find(v => v.fachadas.length === 0) ?? pagina.vistas[0])?.id ?? null);
    const vista = pagina.vistas.find(v => v.id === editando) ?? null;
    const indice = vista ? pagina.vistas.indexOf(vista) : -1;
    const total = idsDasVistas(pagina.vistas).size;
    const cheia = pagina.vistas.length >= MAX_VISTAS;

    const mudarVista = (id: string, f: (v: VistaDoGiro) => VistaDoGiro) =>
        mudar(p => ({ ...p, vistas: p.vistas.map(v => (v.id === id ? f(v) : v)) }));

    const adicionar = async (arquivo: File) => {
        const r = await enviarArquivo('nova', arquivo);
        if (!r) return;
        const nova: VistaDoGiro = { id: crypto.randomUUID(), nome: null, imagem: r.imagem, largura: r.largura, altura: r.altura, fachadas: [] };
        mudar(p => ({ ...p, vistas: [...p.vistas, nova] }));
        setEditando(nova.id);
    };

    const mover = (i: number, passo: -1 | 1) => mudar(p => {
        const vistas = [...p.vistas];
        [vistas[i], vistas[i + passo]] = [vistas[i + passo], vistas[i]];
        return { ...p, vistas };
    });

    const tirar = async (v: VistaDoGiro, i: number) => {
        if (v.fachadas.length > 0) {
            const ok = await confirmar({
                title: `Tirar a vista "${nomeDaVista(v, i)}"?`,
                message: 'A imagem e as fachadas marcadas nela saem da página. Só vale depois de salvar.',
                confirmLabel: 'Tirar a vista',
                variant: 'danger',
            });
            if (!ok) return;
        }
        soltarImagem(v.imagem);
        mudar(p => ({ ...p, vistas: p.vistas.filter(x => x.id !== v.id) }));
        if (editando === v.id) setEditando(pagina.vistas.find(x => x.id !== v.id)?.id ?? null);
    };

    return (
        <>
            <section className={secao} aria-label="Vistas">
                <SecaoTitulo icon={Images} titulo="Vistas"
                    resumo={`${pagina.vistas.length} de ${MAX_VISTAS} · ${total} ${total === 1 ? 'unidade marcada' : 'unidades marcadas'}`} />
                <p className="text-sm text-gray-600">
                    Envie de {MIN_VISTAS} a {MAX_VISTAS} renders do prédio, de ângulos diferentes, na ordem em que se dá a volta nele. Em cada vista, marque as fachadas que aparecem. Confira de perto letreiros e placas: imagem gerada por IA costuma trocar as letras.
                </p>
                <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Vistas do prédio">
                    {pagina.vistas.map((v, i) => {
                        const unidadesDaVista = idsDasCelulas(v.fachadas).size;
                        return (
                            <li key={v.id} className={`rounded-[10px] border p-3 space-y-2 ${v.id === editando ? 'border-blue-400 ring-2 ring-blue-500/20' : 'border-gray-200'}`}>
                                <button type="button" className="block w-full overflow-hidden rounded-[6px] bg-slate-100" onClick={() => setEditando(v.id)}
                                    aria-label={`Marcar a fachada da vista ${nomeDaVista(v, i)}`}>
                                    <img src={v.imagem.url_celular ?? v.imagem.url} alt="" className="block w-full aspect-video object-cover" loading="lazy" />
                                </button>
                                <div className="space-y-1.5">
                                    <label htmlFor={`vista-nome-${v.id}`} className={rotulo}>Nome da vista {i + 1}</label>
                                    <input id={`vista-nome-${v.id}`} className={campo} value={v.nome ?? ''} placeholder={`Vista ${i + 1}`}
                                        onChange={ev => mudarVista(v.id, x => ({ ...x, nome: ev.target.value || null }))} />
                                </div>
                                <p className={`text-xs ${v.fachadas.length === 0 ? 'text-amber-700' : 'text-gray-500'}`}>
                                    {v.fachadas.length === 0 ? 'Fachada ainda não marcada' : `${unidadesDaVista} ${unidadesDaVista === 1 ? 'unidade' : 'unidades'} nesta vista`}
                                </p>
                                <div className="flex items-center gap-1.5">
                                    <button type="button" className={botaoIcone} onClick={() => mover(i, -1)} disabled={i === 0}
                                        aria-label={`Trazer a vista ${nomeDaVista(v, i)} para antes`} title={i === 0 ? 'Já é a primeira' : 'Trazer para antes'}>
                                        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                                    </button>
                                    <button type="button" className={botaoIcone} onClick={() => mover(i, 1)} disabled={i === pagina.vistas.length - 1}
                                        aria-label={`Levar a vista ${nomeDaVista(v, i)} para depois`} title={i === pagina.vistas.length - 1 ? 'Já é a última' : 'Levar para depois'}>
                                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                                    </button>
                                    <button type="button" className={`${botaoIcone} ml-auto hover:!text-rose-600 hover:!bg-rose-50`} onClick={() => tirar(v, i)}
                                        aria-label={`Tirar a vista ${nomeDaVista(v, i)}`} title="Tirar a vista">
                                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                                    </button>
                                </div>
                            </li>
                        );
                    })}
                    <li className="space-y-1.5">
                        <span className={rotulo}>Nova vista</span>
                        <ImageDropzone value={null} uploading={enviando === 'nova'} disabled={cheia || (!!enviando && enviando !== 'nova')}
                            onSelect={adicionar} formatos="JPG, PNG ou WEBP · até 40 MB (o app reduz)" />
                        {cheia && <p className="text-xs text-gray-500">No máximo {MAX_VISTAS} vistas: tire uma para pôr outra.</p>}
                    </li>
                </ul>
            </section>

            <section className={secao} aria-label="Fachada da vista">
                <SecaoTitulo icon={LayoutGrid} titulo={vista ? `Fachada · ${nomeDaVista(vista, indice)}` : 'Fachada'}
                    resumo="torre, andares e apartamentos por andar" />
                {!vista ? (
                    <p className="text-sm text-gray-600">Envie a primeira vista para marcar a fachada sobre ela.</p>
                ) : torres.length === 0 ? (
                    <p className="text-sm text-gray-600">Este empreendimento ainda não tem torre. Cadastre em Torres &amp; Unidades.</p>
                ) : (
                    <>
                        <p className="text-sm text-gray-600">
                            Adicione cada fachada que aparece nesta vista, escolha a torre, os andares e quantos apartamentos há por andar. Depois clique os 4 cantos: do forro do andar de cima até a laje do andar de baixo. Para marcar outra vista, clique na imagem dela acima.
                        </p>
                        <MarcarFachada key={vista.id}
                            vista={{ id: vista.id, nome: nomeDaVista(vista, indice), imagem_url: vista.imagem.url_celular ?? vista.imagem.url, pontos: [], fachadas: vista.fachadas }}
                            torres={torres}
                            unidades={unidadesParaMarcar(unidades)}
                            onFachadas={(fachadas: FachadaDaVista[]) => mudarVista(vista.id, v => ({ ...v, fachadas }))} />
                    </>
                )}
            </section>
        </>
    );
};

export default EditorGiroVistas;
