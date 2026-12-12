import React from 'react';
import { X } from 'lucide-react';
import { Modal } from '../ui/modal';
import ImagemComPinos from '../ui/ImagemComPinos';
import { ESTILOS_DA_PLANTA, ROTULO_DO_ESTILO, pinosDoEstilo, seloDoEstilo, type EstiloDaPlanta, type PlantaNaFicha } from '../../utils/espelhoPlantaDaTipologia';
import { fotoDoComodo, type DecoradoDaFicha } from '../../utils/espelhoDecoradoDaTipologia';
import { textoDaArea } from '../../utils/espelhoMapaDoLazer';

/**
 * A PLANTA DA UNIDADE ampliada, nos portais (P1 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md): quem vê
 * escolhe o estilo (só os que existem — a enviada à mão só tem a humanizada) e, na gerada pela Planta, toca no número
 * do cômodo para ver o nome, a área e a foto do decorado de mesmo nome. Os três estilos têm o MESMO enquadramento, por
 * isso os pinos valem para todos — menos a humanizada EXTERNA (P1b, um render feito fora), que tem os pinos dela
 * (podem ser nenhum) e o selo de ilustração. A foto fica no próprio cartão: um segundo diálogo por cima fecharia os dois no mesmo
 * Esc (o Modal escuta no `document`).
 */
export const PlantaDaUnidadeNoEspelho: React.FC<{
    planta: PlantaNaFicha;
    titulo: string;
    subtitulo: string;
    decorado?: DecoradoDaFicha | null;
    onFechar: () => void;
}> = ({ planta, titulo, subtitulo, decorado, onFechar }) => {
    const estilos = ESTILOS_DA_PLANTA.filter((e): e is EstiloDaPlanta => Boolean(planta.estilos[e]));
    const [estilo, setEstilo] = React.useState<EstiloDaPlanta>('HUMANIZADA');
    const [escolhido, setEscolhido] = React.useState<number | null>(null);
    const url = planta.estilos[estilo] ?? planta.estilos.HUMANIZADA;
    const pinos = pinosDoEstilo(planta, estilo);
    // A humanizada externa pode ter outra lista de pinos: trocar de estilo desmarca o cômodo.
    const trocarEstilo = (e: EstiloDaPlanta) => {
        setEstilo(e);
        setEscolhido(null);
    };
    const pino = escolhido === null ? null : pinos[escolhido] ?? null;
    const foto = pino ? fotoDoComodo(decorado, pino.nome) : null;
    const area = pino && pino.area_m2 > 0 ? textoDaArea(pino.area_m2) : null;
    const comPinos = pinos.length > 0;
    // A largura do diálogo não pula ao trocar de estilo: larga se ALGUM estilo tem pinos.
    const algumPino = planta.pinos.length > 0 || (planta.pinosDaHumanizada?.length ?? 0) > 0;

    const imagem = (
        <div className="relative min-w-0">
            {comPinos ? (
                <ImagemComPinos
                    imagemUrl={url}
                    alt={estilo === 'HUMANIZADA' ? titulo : `${titulo} · ${ROTULO_DO_ESTILO[estilo]}`}
                    pinos={pinos.map((p, i) => ({ id: String(i), x: p.x, y: p.y, rotulo: p.nome }))}
                    selecionado={escolhido === null ? null : String(escolhido)}
                    onSelecionar={(id) => setEscolhido(Number(id))}
                />
            ) : (
                <img src={url} alt={estilo === 'HUMANIZADA' ? titulo : `${titulo} · ${ROTULO_DO_ESTILO[estilo]}`} className="mx-auto block max-w-full max-h-[70vh] object-contain" />
            )}
            <span className="absolute left-2 bottom-2 rounded-[4px] bg-gray-900/75 px-2 py-1 text-[11px] font-medium text-white" data-testid="planta-selo">
                {seloDoEstilo(planta, estilo)}
            </span>
        </div>
    );

    return (
        <Modal open onClose={onFechar} size="2xl" className={`${algumPino ? '!max-w-[min(1100px,95vw)] ' : ''}!rounded-[10px]`}>
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-gray-100">
                <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900 truncate">{titulo}</p>
                    <p className="text-[13px] text-gray-500 truncate">{subtitulo}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    {estilos.length > 1 && (
                        <div className="inline-flex rounded-[6px] border border-gray-200 bg-white p-0.5" role="group" aria-label="Estilo da planta" data-testid="planta-estilos">
                            {estilos.map((e) => (
                                <button
                                    key={e}
                                    type="button"
                                    aria-pressed={estilo === e}
                                    onClick={() => trocarEstilo(e)}
                                    className={`h-7 px-2.5 rounded-[4px] text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${estilo === e ? 'bg-gray-900 text-white' : 'text-gray-700 hover:bg-gray-100'}`}
                                >
                                    {ROTULO_DO_ESTILO[e]}
                                </button>
                            ))}
                        </div>
                    )}
                    <button
                        type="button"
                        onClick={onFechar}
                        aria-label="Fechar a planta"
                        title="Fechar (Esc)"
                        className="w-8 h-8 inline-flex items-center justify-center rounded-[6px] text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            </div>
            <div className="p-4 overflow-auto bg-white" data-testid="planta-da-unidade-no-espelho">
                {!comPinos ? (
                    imagem
                ) : (
                    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
                        {imagem}
                        <div className="space-y-3">
                            {pino ? (
                                <section aria-label={`Cômodo ${escolhido! + 1}: ${pino.nome}`} aria-live="polite" data-testid="cartao-do-comodo" className="rounded-[10px] border border-gray-200 p-3 space-y-2">
                                    <p className="flex items-center gap-2 text-sm font-semibold text-gray-900">
                                        <span className="w-6 h-6 shrink-0 inline-flex items-center justify-center rounded-full bg-blue-600 text-[11px] text-white tabular-nums">{escolhido! + 1}</span>
                                        <span className="min-w-0">{pino.nome}</span>
                                        {area && <span className="ml-auto shrink-0 font-normal text-gray-600 tabular-nums">{area}</span>}
                                    </p>
                                    {foto ? (
                                        <figure className="relative">
                                            <img src={foto.url} alt={`Decorado: ${foto.titulo}`} className="w-full max-h-[40vh] object-contain rounded-[6px] bg-gray-50" />
                                            <figcaption className="mt-1 text-xs text-gray-500">Decorado · imagem ilustrativa</figcaption>
                                        </figure>
                                    ) : (
                                        <p className="text-[13px] text-gray-500">Este cômodo não tem foto no decorado.</p>
                                    )}
                                </section>
                            ) : (
                                <p className="rounded-[10px] border border-dashed border-gray-200 p-3 text-sm text-gray-500">
                                    Toque num número da planta, ou escolha na lista, para ver o cômodo.
                                </p>
                            )}
                            <ol aria-label="Cômodos" className="space-y-1">
                                {pinos.map((p, i) => (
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
                                            {p.area_m2 > 0 && <span className="ml-auto shrink-0 text-gray-500 tabular-nums">{textoDaArea(p.area_m2)}</span>}
                                        </button>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    </div>
                )}
            </div>
        </Modal>
    );
};

export default PlantaDaUnidadeNoEspelho;
