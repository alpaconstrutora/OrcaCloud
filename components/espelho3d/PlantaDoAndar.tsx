import React from 'react';
import { X } from 'lucide-react';
import { Modal } from '../ui/modal';
import type { SaleUnitStatus } from '../../lib/salesAnalysis';
import type { PrismaDoEspelho } from '../../utils/espelhoDeVendas3d';
import type { PaletaDoEspelho } from '../../utils/espelhoDeVendas3dMalha';
import { ESTILOS_DA_PLANTA, ROTULO_DO_ESTILO, type EstiloDaPlanta } from '../../utils/espelhoPlantaDaTipologia';
import { SELO_DA_PLANTA_DO_ANDAR, estilosDoPavimento, type PavimentoDaPlanta, type UnidadeNaPlantaDoAndar } from '../../utils/espelhoPlantaDoAndar';

/**
 * A PLANTA DO ANDAR nos portais (P2 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md): a imagem do pavimento
 * enviada pela Planta, com as unidades DESTE andar pintadas pela situação — a paleta do 3D, só Disponível, Reservada
 * (o rótulo da paleta) e Vendida (a permutada conta como vendida: não está à venda). Tocar na unidade, no desenho ou
 * na lista, abre a ficha. O seletor de estilo é o da planta da unidade (só os estilos que vieram). Os polígonos estão
 * em fração da imagem: o SVG por cima tem `viewBox 0 0 1 1` e estica com ela. O caminho do teclado é a lista (o
 * desenho fica `aria-hidden`, como o 3D tem a lista por andar).
 */

/** As três situações da planta do andar; a "outro status" fica sem cor (aparece só o contorno). */
type Situacao = 'available' | 'reserved' | 'sold';
const SITUACOES: readonly Situacao[] = ['available', 'reserved', 'sold'];
const situacaoDe = (s: SaleUnitStatus | null): Situacao | null => (s === 'available' || s === 'reserved' ? s : s === 'sold' || s === 'exchanged' ? 'sold' : null);
const COR_SEM_SITUACAO = '#9ca3af';

export const PlantaDoAndar: React.FC<{
    pavimento: PavimentoDaPlanta;
    /** As unidades DESTE andar (no pavimento-tipo, a imagem é a mesma para vários andares). */
    unidades: readonly UnidadeNaPlantaDoAndar[];
    /** Os prismas do andar (rótulo e situação de cada unidade, como o 3D mostra). */
    prismas: readonly PrismaDoEspelho[];
    titulo: string;
    subtitulo: string;
    paleta: PaletaDoEspelho;
    onAbrirUnidade: (unitId: string) => void;
    onFechar: () => void;
}> = ({ pavimento, unidades, prismas, titulo, subtitulo, paleta, onAbrirUnidade, onFechar }) => {
    const imagens = estilosDoPavimento(pavimento);
    const estilos = ESTILOS_DA_PLANTA.filter((e): e is EstiloDaPlanta => Boolean(imagens[e]));
    const [estilo, setEstilo] = React.useState<EstiloDaPlanta>('HUMANIZADA');
    const url = imagens[estilo] ?? imagens.HUMANIZADA;
    const [sobre, setSobre] = React.useState<string | null>(null);

    // Só a unidade que o desenho mostra a quem olha (a oculta não tem prisma com id): sem prisma, sem cor nem toque.
    const prismaDe = React.useMemo(() => new Map(prismas.filter((p) => p.unitId).map((p) => [p.unitId!, p])), [prismas]);
    const naPlanta = unidades
        .map((u) => ({ u, p: prismaDe.get(u.unitId) }))
        .filter((x): x is { u: UnidadeNaPlantaDoAndar; p: PrismaDoEspelho } => !!x.p)
        .sort((a, b) => (a.p.rotulo ?? '').localeCompare(b.p.rotulo ?? '', 'pt-BR', { numeric: true }));
    const contagem = Object.fromEntries(SITUACOES.map((s) => [s, naPlanta.filter((x) => situacaoDe(x.p.status) === s).length])) as Record<Situacao, number>;
    const corDe = (p: PrismaDoEspelho) => {
        const s = situacaoDe(p.status);
        return s ? paleta[s].cor : COR_SEM_SITUACAO;
    };
    const rotuloDe = (p: PrismaDoEspelho) => {
        const s = situacaoDe(p.status);
        return s ? paleta[s].rotulo : p.status ? paleta[p.status].rotulo : 'Sem situação';
    };
    const alt = estilo === 'HUMANIZADA' ? titulo : `${titulo} · ${ROTULO_DO_ESTILO[estilo]}`;

    return (
        <Modal open onClose={onFechar} size="2xl" className="!max-w-[min(1100px,95vw)] !rounded-[10px]">
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-gray-100">
                <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900 truncate">{titulo}</p>
                    <p className="text-[13px] text-gray-500 truncate">{subtitulo}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    {estilos.length > 1 && (
                        <div className="inline-flex rounded-[6px] border border-gray-200 bg-white p-0.5" role="group" aria-label="Estilo da planta">
                            {estilos.map((e) => (
                                <button
                                    key={e}
                                    type="button"
                                    aria-pressed={estilo === e}
                                    onClick={() => setEstilo(e)}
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
                        aria-label="Fechar a planta do andar"
                        title="Fechar (Esc)"
                        className="w-8 h-8 inline-flex items-center justify-center rounded-[6px] text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            </div>
            <div className="p-4 overflow-auto bg-white" data-testid="planta-do-andar">
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
                    <div className="min-w-0 text-center">
                        <div className="relative inline-block max-w-full align-top">
                            <img src={url} alt={alt} className="block max-w-full max-h-[70vh] object-contain" />
                            <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 w-full h-full" aria-hidden="true">
                                {naPlanta.map(({ u, p }) => {
                                    const cor = corDe(p);
                                    const realce = sobre === u.unitId;
                                    return (
                                        <g
                                            key={u.unitId}
                                            data-testid="unidade-na-planta"
                                            data-unidade={u.unitId}
                                            className="cursor-pointer"
                                            onClick={() => onAbrirUnidade(u.unitId)}
                                            onMouseEnter={() => setSobre(u.unitId)}
                                            onMouseLeave={() => setSobre((s) => (s === u.unitId ? null : s))}
                                        >
                                            <title>{`Unidade ${p.rotulo ?? ''} · ${rotuloDe(p)}`}</title>
                                            {u.poligonos.map((anel, k) => (
                                                <polygon
                                                    key={k}
                                                    points={anel.map(([x, y]) => `${x},${y}`).join(' ')}
                                                    fill={cor}
                                                    fillOpacity={realce ? 0.55 : situacaoDe(p.status) ? 0.35 : 0.08}
                                                    stroke={cor}
                                                    strokeWidth={realce ? 2.5 : 1.5}
                                                    vectorEffect="non-scaling-stroke"
                                                />
                                            ))}
                                        </g>
                                    );
                                })}
                            </svg>
                            <span className="absolute left-2 bottom-2 rounded-[4px] bg-gray-900/75 px-2 py-1 text-[11px] font-medium text-white" data-testid="planta-selo">
                                {SELO_DA_PLANTA_DO_ANDAR}
                            </span>
                        </div>
                    </div>
                    <div className="space-y-3">
                        <p className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-gray-700" data-testid="legenda-da-planta-do-andar">
                            {SITUACOES.map((s) => (
                                <span key={s} className="inline-flex items-center gap-1.5">
                                    <span aria-hidden="true" className="w-2.5 h-2.5 rounded-[2px]" style={{ backgroundColor: paleta[s].cor }} />
                                    {paleta[s].rotulo} <span className="tabular-nums text-gray-500">{contagem[s]}</span>
                                </span>
                            ))}
                        </p>
                        {naPlanta.length === 0 ? (
                            <p className="rounded-[10px] border border-dashed border-gray-200 p-3 text-sm text-gray-500">Nenhuma unidade deste andar está marcada na planta.</p>
                        ) : (
                            <ol aria-label="Unidades do andar" className="space-y-1">
                                {naPlanta.map(({ u, p }) => (
                                    <li key={u.unitId}>
                                        <button
                                            type="button"
                                            aria-label={`Unidade ${p.rotulo ?? ''}, ${rotuloDe(p)} — abrir a ficha`}
                                            onClick={() => onAbrirUnidade(u.unitId)}
                                            onMouseEnter={() => setSobre(u.unitId)}
                                            onMouseLeave={() => setSobre((s) => (s === u.unitId ? null : s))}
                                            onFocus={() => setSobre(u.unitId)}
                                            onBlur={() => setSobre((s) => (s === u.unitId ? null : s))}
                                            className={`w-full flex items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${sobre === u.unitId ? 'bg-gray-50 text-gray-900' : 'text-gray-700 hover:bg-gray-50'}`}
                                        >
                                            <span aria-hidden="true" className="w-2.5 h-2.5 shrink-0 rounded-[2px]" style={{ backgroundColor: corDe(p) }} />
                                            <span className="min-w-0 truncate font-medium text-gray-900 tabular-nums">{p.rotulo}</span>
                                            <span className="ml-auto shrink-0 text-gray-500">{rotuloDe(p)}</span>
                                        </button>
                                    </li>
                                ))}
                            </ol>
                        )}
                        <p className="text-xs text-gray-500">Toque numa unidade para ver a ficha.</p>
                    </div>
                </div>
            </div>
        </Modal>
    );
};

export default PlantaDoAndar;
