import React from 'react';
import { ArrowDown, ArrowUp, Film, Trash2 } from 'lucide-react';
import ImageDropzone from '../ui/ImageDropzone';
import { investorPortalService, type FotoDaVitrine } from '../../services/investorPortalService';
import {
    SEGUNDOS_MAXIMOS, SEGUNDOS_MINIMOS, SEGUNDOS_PADRAO_DA_IMAGEM, segundosValidos, tipoPelaUrl, type MidiaDaCapa,
} from '../../utils/capaDaOportunidade';

/**
 * Editar Oportunidade › Capa (30/11/2026, pedidos do usuário: "permita upload de vídeo" e "permita mais de uma imagem
 * ou vídeo com transição automática com ajuste de tempo de cada transição"). Uma lista em ordem: cada mídia (imagem
 * do empreendimento, imagem enviada ou vídeo MP4) com o tempo na tela. Lista vazia = a capa de antes (a 1ª imagem do
 * empreendimento).
 *
 * Arquivo enviado nesta edição e tirado da lista antes de salvar é apagado do bucket; o que já estava salvo, nunca —
 * cancelar o formulário mantém a capa de antes.
 */
const CampoDaCapa: React.FC<{
    organizationId: string;
    midias: MidiaDaCapa[];
    onChange: (midias: MidiaDaCapa[]) => void;
    /** Imagens do empreendimento do estudo (decorado, plantas, vistas). */
    fotos: FotoDaVitrine[];
    /** Arquivo ainda usado em outro campo do formulário (vistas da apresentação, E2): sai da capa, mas fica no bucket. */
    emUso?: (url: string) => boolean;
}> = ({ organizationId, midias, onChange, fotos, emUso }) => {
    const [enviando, setEnviando] = React.useState(false);
    const [erro, setErro] = React.useState<string | null>(null);
    const enviadasNestaEdicao = React.useRef(new Map<string, string>());
    const legendaDe = (url: string) => fotos.find(f => f.url === url)?.legenda ?? null;
    const disponiveis = fotos.filter(f => !midias.some(m => m.url === f.url));

    const tirar = (k: number) => {
        const url = midias[k].url;
        const path = enviadasNestaEdicao.current.get(url);
        if (path) {
            enviadasNestaEdicao.current.delete(url);
            if (!emUso?.(url)) investorPortalService.apagarCapaEnviada(path).catch(err => console.warn('Mídia da capa não apagada', err));
        }
        onChange(midias.filter((_, i) => i !== k));
    };
    const mover = (k: number, passo: -1 | 1) => {
        const j = k + passo;
        if (j < 0 || j >= midias.length) return;
        const nova = [...midias];
        [nova[k], nova[j]] = [nova[j], nova[k]];
        onChange(nova);
    };
    // Digitando, só o máximo trava (travar o mínimo a cada tecla faria "15" virar "25"); ao sair do campo, o mínimo.
    const digitarTempo = (k: number, valor: string) => {
        const n = valor.trim() === '' ? NaN : Math.round(Number(valor));
        const segundos = Number.isFinite(n) && n > 0 ? Math.min(SEGUNDOS_MAXIMOS, n) : null;
        onChange(midias.map((m, i) => (i === k ? { ...m, segundos } : m)));
    };
    const fecharTempo = (k: number) => {
        const m = midias[k];
        if (m.segundos != null && m.segundos !== segundosValidos(m.segundos)) onChange(midias.map((x, i) => (i === k ? { ...x, segundos: segundosValidos(x.segundos) } : x)));
    };
    const enviar = async (arquivo: File) => {
        setErro(null);
        setEnviando(true);
        try {
            const r = await investorPortalService.enviarCapa(organizationId, arquivo);
            enviadasNestaEdicao.current.set(r.url, r.path);
            onChange([...midias, { url: r.url, tipo: r.tipo, segundos: null }]);
        } catch (err) {
            setErro((err as Error).message || 'Não foi possível enviar o arquivo.');
        } finally {
            setEnviando(false);
        }
    };

    const botao = 'w-8 h-8 inline-flex items-center justify-center rounded-[6px] text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40 disabled:cursor-not-allowed';
    return (
        <div>
            <p className="block text-xs font-semibold text-slate-500 mb-1">Capa</p>
            <p className="text-xs text-slate-500 mb-2">
                {midias.length > 1
                    ? 'A capa troca sozinha, na ordem abaixo, pelo tempo de cada mídia.'
                    : midias.length === 1
                        ? 'Com mais de uma mídia, a capa troca sozinha pelo tempo de cada uma.'
                        : 'Sem mídia escolhida, a capa é a primeira imagem do empreendimento.'}
            </p>
            {midias.length > 0 && (
                <ul aria-label="Mídias da capa" className="mb-3 divide-y divide-slate-100 rounded-[10px] border border-slate-200">
                    {midias.map((m, k) => {
                        const nome = legendaDe(m.url) ?? (m.tipo === 'VIDEO' ? `Vídeo ${k + 1}` : `Imagem enviada ${k + 1}`);
                        return (
                            <li key={`${m.url}-${k}`} className="flex items-center gap-3 px-3 py-2">
                                <span className="w-16 h-11 shrink-0 rounded-[6px] overflow-hidden bg-slate-100 inline-flex items-center justify-center">
                                    {m.tipo === 'VIDEO'
                                        ? <Film className="w-5 h-5 text-slate-500" aria-hidden="true" />
                                        : <img src={m.url} alt="" className="w-full h-full object-cover" />}
                                </span>
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm text-slate-800 truncate">{nome}</p>
                                    <p className="text-[11px] text-slate-500">{m.tipo === 'VIDEO' ? 'Vídeo (mudo)' : 'Imagem'}</p>
                                </div>
                                <span className="flex items-center gap-1.5 text-xs text-slate-500 shrink-0">
                                    <input
                                        aria-label={`Tempo na tela de ${nome}, em segundos`}
                                        type="number"
                                        inputMode="numeric"
                                        min={SEGUNDOS_MINIMOS}
                                        max={SEGUNDOS_MAXIMOS}
                                        value={m.segundos ?? ''}
                                        placeholder={m.tipo === 'VIDEO' ? 'até o fim' : String(SEGUNDOS_PADRAO_DA_IMAGEM)}
                                        onChange={e => digitarTempo(k, e.target.value)}
                                        onBlur={() => fecharTempo(k)}
                                        title={m.tipo === 'VIDEO'
                                            ? `Segundos na tela (${SEGUNDOS_MINIMOS} a ${SEGUNDOS_MAXIMOS}); vazio = até o fim do vídeo`
                                            : `Segundos na tela (${SEGUNDOS_MINIMOS} a ${SEGUNDOS_MAXIMOS}); vazio = ${SEGUNDOS_PADRAO_DA_IMAGEM} s`}
                                        className="w-20 h-9 px-2 border border-gray-300 rounded-[6px] text-sm text-right tabular-nums bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 enabled:hover:border-gray-400"
                                    />
                                    <span aria-hidden="true">s</span>
                                </span>
                                <div className="flex items-center shrink-0">
                                    <button type="button" onClick={() => mover(k, -1)} disabled={k === 0}
                                        aria-label={`Subir ${nome}`} title={k === 0 ? 'Já é a primeira' : 'Subir na ordem'} className={botao}>
                                        <ArrowUp className="w-4 h-4" />
                                    </button>
                                    <button type="button" onClick={() => mover(k, 1)} disabled={k === midias.length - 1}
                                        aria-label={`Descer ${nome}`} title={k === midias.length - 1 ? 'Já é a última' : 'Descer na ordem'} className={botao}>
                                        <ArrowDown className="w-4 h-4" />
                                    </button>
                                    <button type="button" onClick={() => tirar(k)} aria-label={`Tirar ${nome} da capa`} title="Tirar da capa"
                                        className={`${botao} hover:!text-rose-600 hover:!bg-rose-50`}>
                                        <Trash2 className="w-4 h-4" />
                                    </button>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                    <label htmlFor="oportunidade-capa" className="block text-xs font-semibold text-slate-500 mb-1.5">Adicionar imagem do empreendimento</label>
                    <select
                        id="oportunidade-capa"
                        value=""
                        onChange={e => { if (e.target.value) onChange([...midias, { url: e.target.value, tipo: tipoPelaUrl(e.target.value), segundos: null }]); }}
                        disabled={disponiveis.length === 0}
                        title={fotos.length === 0
                            ? 'As imagens vêm do empreendimento do estudo (decorado, plantas, vistas). Sem nenhuma, envie ao lado.'
                            : disponiveis.length === 0 ? 'Todas as imagens do empreendimento já estão na capa.' : undefined}
                        className="w-full px-4 h-9 border border-gray-300 rounded-[6px] text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 disabled:bg-slate-50 enabled:hover:border-gray-400"
                    >
                        <option value="">{disponiveis.length ? 'Escolha uma imagem...' : 'Nenhuma imagem a adicionar'}</option>
                        {disponiveis.map((f, i) => <option key={`${f.url}-${i}`} value={f.url}>{f.legenda ?? `Imagem ${i + 1}`}</option>)}
                    </select>
                </div>
                <div>
                    <p className="text-xs font-semibold text-slate-500 mb-1.5">Enviar imagem ou vídeo (opcional)</p>
                    <ImageDropzone
                        value={null}
                        onSelect={enviar}
                        uploading={enviando}
                        accept=".jpg,.jpeg,.png,.webp,.mp4"
                        formatos="JPG, PNG ou WEBP até 5 MB · MP4 até 50 MB"
                        hint="Arraste aqui ou clique para selecionar"
                    />
                </div>
            </div>
            {erro && <p role="alert" className="mt-1.5 text-xs text-rose-600">{erro}</p>}
        </div>
    );
};

export default CampoDaCapa;
