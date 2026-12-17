import React from 'react';
import { Images, LayoutGrid, ListChecks } from 'lucide-react';
import SecaoTitulo from '../ui/SecaoTitulo';
import ImageDropzone from '../ui/ImageDropzone';
import MarcarFachada from '../investor/MarcarFachada';
import { rotuloDoAndar, type FachadaDaVista } from '../../utils/landingFachada';
import {
    idsDasCelulas, paradasPadrao, unidadesDeBaixoParaCima, type PaginaFachadaQueAcende,
} from '../../utils/paginaDeVenda/fachadaQueAcende';
import { botaoTexto, secao, rotulo, unidadesParaMarcar, type EditorDaPaginaProps } from './paginaDeVendaEditor';

type Chave = 'noite' | 'acesa' | 'dia';

const CAMPOS_DE_IMAGEM: { chave: Chave; rotulo: string; dica: string }[] = [
    { chave: 'noite', rotulo: 'Noite, apartamentos apagados', dica: 'A base da cena: a noite antes de acender.' },
    { chave: 'acesa', rotulo: 'Noite, apartamentos acesos', dica: 'A luz de cada apartamento sai daqui.' },
    { chave: 'dia', rotulo: 'Dia (opcional)', dica: 'Sem ela, a página abre já à noite.' },
];

const ROTULO_DO_CADASTRO: Record<string, string> = { DISPONIVEL: 'Disponível', RESERVADO: 'Reservada', VENDIDO: 'Vendida', PERMUTADO: 'Permutada' };

/**
 * Empreendimento › Página de venda › formato "Fachada que acende" (docs/planos/2026-12-15-pagina-de-venda.md, F1): as
 * três imagens da mesma câmera, a grade da fachada e as paradas.
 */
export const EditorFachadaQueAcende: React.FC<EditorDaPaginaProps<PaginaFachadaQueAcende>> = ({
    pagina, mudar, torres, unidades, porId, enviando, enviarArquivo, soltarImagem, avisar,
}) => {
    const disponivel = React.useCallback((id: string) => porId.get(id)?.status === 'DISPONIVEL', [porId]);
    const naGrade = unidadesDeBaixoParaCima(pagina.fachadas);

    const enviarImagem = async (chave: Chave, arquivo: File) => {
        const r = await enviarArquivo(chave, arquivo);
        if (!r) return;
        const outras = CAMPOS_DE_IMAGEM.filter(c => c.chave !== chave && pagina.imagens[c.chave]);
        if (outras.length > 0 && pagina.largura && pagina.altura && (r.largura !== pagina.largura || r.altura !== pagina.altura)) {
            soltarImagem(r.imagem);
            avisar(`Esta imagem ficou com ${r.largura} × ${r.altura} px e as outras têm ${pagina.largura} × ${pagina.altura} px. Use a mesma câmera e o mesmo tamanho nas três.`, 'error');
            return;
        }
        soltarImagem(pagina.imagens[chave]);
        mudar(p => ({ ...p, largura: r.largura, altura: r.altura, imagens: { ...p.imagens, [chave]: r.imagem } }));
    };

    const tirarImagem = (chave: Chave) => {
        soltarImagem(pagina.imagens[chave]);
        mudar(p => {
            const imagens = { ...p.imagens, [chave]: null };
            const resta = imagens.noite || imagens.acesa || imagens.dia;
            return { ...p, imagens, largura: resta ? p.largura : null, altura: resta ? p.altura : null };
        });
    };

    const mudarFachadas = (fachadas: FachadaDaVista[]) => mudar(p => {
        const naNova = idsDasCelulas(fachadas);
        const paradas = p.paradas.length > 0 || p.fachadas.length > 0
            ? unidadesDeBaixoParaCima(fachadas).filter(id => p.paradas.includes(id) && naNova.has(id))
            : paradasPadrao(fachadas, disponivel);
        return { ...p, fachadas, paradas };
    });

    const alternarParada = (id: string) => mudar(p => {
        const marcadas = new Set(p.paradas);
        if (marcadas.has(id)) marcadas.delete(id); else marcadas.add(id);
        return { ...p, paradas: unidadesDeBaixoParaCima(p.fachadas).filter(x => marcadas.has(x)) };
    });

    return (
        <>
            <section className={secao} aria-label="Imagens">
                <SecaoTitulo icon={Images} titulo="Imagens"
                    resumo={pagina.largura && pagina.altura ? `${pagina.largura} × ${pagina.altura} px` : 'mesma câmera nas três'} />
                <p className="text-sm text-gray-600">
                    As três imagens precisam ser da mesma câmera, no mesmo tamanho. Confira de perto letreiros e placas: imagem gerada por IA costuma trocar as letras.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-x-6 gap-y-4">
                    {CAMPOS_DE_IMAGEM.map(c => (
                        <div key={c.chave} className="space-y-1.5">
                            <span className={rotulo}>{c.rotulo}</span>
                            <ImageDropzone value={pagina.imagens[c.chave]?.url_celular ?? pagina.imagens[c.chave]?.url ?? null}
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
                    resumo={pagina.fachadas.length > 0 ? `${naGrade.length} ${naGrade.length === 1 ? 'unidade' : 'unidades'} na grade` : 'torre, andares e apartamentos por andar'} />
                {!pagina.imagens.acesa ? (
                    <p className="text-sm text-gray-600">Envie a imagem da noite com os apartamentos acesos para marcar a fachada sobre ela.</p>
                ) : torres.length === 0 ? (
                    <p className="text-sm text-gray-600">Este empreendimento ainda não tem torre. Cadastre em Torres &amp; Unidades.</p>
                ) : (
                    <>
                        <p className="text-sm text-gray-600">
                            Adicione a fachada, escolha a torre, os andares que aparecem na imagem e quantos apartamentos há por andar. Depois clique os 4 cantos: do forro do andar de cima até a laje do andar de baixo. Cada célula é o pedaço da imagem que acende.
                        </p>
                        <MarcarFachada
                            vista={{ id: 'pagina-de-venda', nome: 'Página de venda', imagem_url: pagina.imagens.acesa.url_celular ?? pagina.imagens.acesa.url, pontos: [], fachadas: pagina.fachadas }}
                            torres={torres}
                            unidades={unidadesParaMarcar(unidades)}
                            onFachadas={mudarFachadas} />
                    </>
                )}
            </section>

            <section className={secao} aria-label="Paradas">
                <SecaoTitulo icon={ListChecks} titulo="Paradas"
                    resumo={`${pagina.paradas.length} de ${naGrade.length} param a rolagem`}
                    acoes={naGrade.length > 0 ? (
                        <>
                            <button type="button" className={botaoTexto} onClick={() => mudar(p => ({ ...p, paradas: paradasPadrao(p.fachadas, disponivel) }))}>
                                Marcar as disponíveis
                            </button>
                            <button type="button" className={botaoTexto} onClick={() => mudar(p => ({ ...p, paradas: [] }))}
                                disabled={pagina.paradas.length === 0} title={pagina.paradas.length === 0 ? 'Nenhuma marcada' : undefined}>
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
                                        <input type="checkbox" className="h-4 w-4" checked={pagina.paradas.includes(id)} onChange={() => alternarParada(id)} />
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
    );
};

export default EditorFachadaQueAcende;
