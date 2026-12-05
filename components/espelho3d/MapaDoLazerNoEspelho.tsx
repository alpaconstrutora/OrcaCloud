import React from 'react';
import { ExternalLink, X } from 'lucide-react';
import { Modal } from '../ui/modal';
import ImagemComPinos from '../ui/ImagemComPinos';
import { textoDaArea, type MapaDoLazer } from '../../utils/espelhoMapaDoLazer';

/**
 * O LAZER NO ESPELHO (E5 de docs/planos/2026-12-02-espelho-publico-do-comprador.md, 05/12/2026): a implantação com os
 * pinos numerados; o toque no pino mostra o cartão do espaço (nome, área, descrição e foto). A lista dos espaços faz o
 * mesmo que o toque (teclado, leitor de tela). A foto fica no próprio cartão: um segundo diálogo por cima deste
 * fecharia os dois no mesmo Esc.
 */
export const MapaDoLazerNoEspelho: React.FC<{ mapa: MapaDoLazer; onFechar: () => void }> = ({ mapa, onFechar }) => {
    const [escolhido, setEscolhido] = React.useState<number | null>(null);
    const pino = escolhido === null ? null : mapa.pinos[escolhido] ?? null;
    const area = pino ? textoDaArea(pino.area) : null;

    return (
        <Modal open onClose={onFechar} size="2xl" className="!max-w-[min(1100px,95vw)] !rounded-[10px]">
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-gray-100">
                <p className="min-w-0 text-sm font-semibold text-gray-900 truncate">
                    Lazer
                    {mapa.pinos.length > 0 && <span className="font-normal text-gray-500 tabular-nums"> · {mapa.pinos.length} espaço(s)</span>}
                </p>
                <button
                    type="button"
                    onClick={onFechar}
                    aria-label="Fechar o mapa do lazer"
                    title="Fechar (Esc)"
                    className="w-8 h-8 inline-flex items-center justify-center rounded-[6px] text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                >
                    <X className="w-4 h-4" />
                </button>
            </div>
            <div className="p-4 overflow-auto bg-white" data-testid="mapa-do-lazer-no-espelho">
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
                    <ImagemComPinos
                        imagemUrl={mapa.imagem_url}
                        alt="Implantação do empreendimento com os espaços de lazer numerados"
                        pinos={mapa.pinos.map((p, i) => ({ id: String(i), x: p.x, y: p.y, rotulo: p.nome }))}
                        selecionado={escolhido === null ? null : String(escolhido)}
                        onSelecionar={(id) => setEscolhido(Number(id))}
                        className="min-w-0"
                    />
                    <div className="space-y-3">
                        {pino ? (
                            <section aria-label={`Espaço ${escolhido! + 1}: ${pino.nome}`} aria-live="polite" data-testid="cartao-do-espaco" className="rounded-[10px] border border-gray-200 p-3 space-y-2">
                                <p className="flex items-center gap-2 text-sm font-semibold text-gray-900">
                                    <span className="w-6 h-6 shrink-0 inline-flex items-center justify-center rounded-full bg-blue-600 text-[11px] text-white tabular-nums">{escolhido! + 1}</span>
                                    <span className="min-w-0">{pino.nome}</span>
                                    {area && <span className="ml-auto shrink-0 font-normal text-gray-600 tabular-nums">{area}</span>}
                                </p>
                                {pino.descricao && <p className="text-[13px] text-gray-700 whitespace-pre-line">{pino.descricao}</p>}
                                {pino.foto_url ? (
                                    <>
                                        <img src={pino.foto_url} alt={`Foto: ${pino.nome}`} className="w-full max-h-[50vh] object-contain rounded-[6px] bg-gray-50" />
                                        <a href={pino.foto_url} target="_blank" rel="noopener noreferrer" title="Abrir a foto em tamanho real (aba nova)"
                                            className="inline-flex items-center gap-1.5 text-[13px] text-blue-600 hover:text-blue-800">
                                            <ExternalLink className="w-4 h-4" /> Foto em tamanho real
                                        </a>
                                    </>
                                ) : (
                                    <p className="text-[13px] text-gray-500">Este espaço ainda não tem foto.</p>
                                )}
                            </section>
                        ) : (
                            <p className="rounded-[10px] border border-dashed border-gray-200 p-3 text-sm text-gray-500">
                                {mapa.pinos.length > 0 ? 'Toque num número da implantação, ou escolha na lista, para ver o espaço.' : 'Os espaços de lazer ainda não foram marcados nesta implantação.'}
                            </p>
                        )}
                        {mapa.pinos.length > 0 && (
                            <ol aria-label="Espaços de lazer" className="space-y-1">
                                {mapa.pinos.map((p, i) => (
                                    <li key={i}>
                                        <button
                                            type="button"
                                            aria-pressed={escolhido === i}
                                            onClick={() => setEscolhido(i)}
                                            className={`w-full flex items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
                                                escolhido === i ? 'bg-blue-50 text-gray-900' : 'text-gray-700 hover:bg-gray-50'
                                            }`}
                                        >
                                            <span className={`w-5 h-5 shrink-0 inline-flex items-center justify-center rounded-full text-[10px] font-semibold text-white tabular-nums ${escolhido === i ? 'bg-blue-600' : 'bg-amber-600'}`}>{i + 1}</span>
                                            <span className="min-w-0 truncate">{p.nome}</span>
                                        </button>
                                    </li>
                                ))}
                            </ol>
                        )}
                    </div>
                </div>
            </div>
        </Modal>
    );
};

export default MapaDoLazerNoEspelho;
