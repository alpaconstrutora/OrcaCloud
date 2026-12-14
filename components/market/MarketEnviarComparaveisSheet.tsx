import React from 'react';
import { Loader2 } from 'lucide-react';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel, SheetFooter } from '../ui/sheet';
import Button from '../ui/Button';
import { useEstudoDeDestino } from './EstudoDeDestino';
import { useToast } from '../../hooks/useToast';
import { imovibService } from '../../services/imovibService';
import type { OpuraMarketListing } from '../../types';
import type { ImovibComparable } from '../../utils/imovibMercado';
import { areaDo, m2Do } from '../../utils/opuraMarketPainel';
import { comparavelDoAnuncio, anuncioJaEhComparavel, nomeDoAnuncio, nomeDaFonte } from '../../utils/marketConcorrentes';

/**
 * "Enviar como comparável" no Market (plano docs/planos/2026-12-14-imovib-mercado-do-painel.md,
 * F3): a outra ponta de "Importar do Market › Anúncios" do estudo. Os anúncios
 * marcados viram comparáveis do estudo escolhido, com o vínculo ao anúncio; o
 * que já está lá aparece marcado e não vai de novo.
 */
interface Props {
    anuncios: readonly OpuraMarketListing[];
    /** Nome do bairro por id (o comparável leva "Apartamento 3 dorm. · Centro"). */
    nomes: ReadonlyMap<string, string>;
    onClose: () => void;
    /** Depois de enviar (a tabela limpa a seleção). */
    onEnviados?: () => void;
}

const hojeLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const brl = (v: number | null) => (v == null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }));

export default function MarketEnviarComparaveisSheet({ anuncios, nomes, onClose, onEnviados }: Props) {
    const { showToast } = useToast();
    const { estudo, campo } = useEstudoDeDestino();
    const [gravando, setGravando] = React.useState(false);
    const [desmarcados, setDesmarcados] = React.useState<ReadonlySet<string>>(new Set());

    // Comparáveis que o estudo escolhido já tem: o que já está não vai de novo.
    const [existentes, setExistentes] = React.useState<ImovibComparable[] | null>(null);
    const [erro, setErro] = React.useState<string | null>(null);
    React.useEffect(() => {
        setExistentes(null);
        setErro(null);
        if (!estudo) return;
        let vivo = true;
        imovibService.listarComparaveis(estudo.id)
            .then(l => { if (vivo) setExistentes(l); })
            .catch(e => { if (vivo) setErro((e as Error).message); });
        return () => { vivo = false; };
    }, [estudo]);

    const bairroDe = (l: OpuraMarketListing) => (l.neighborhoodId ? nomes.get(l.neighborhoodId) ?? null : null);
    const linhas = anuncios.map(l => ({ l, ja: !!existentes && anuncioJaEhComparavel(l, bairroDe(l), existentes) }));
    const novos = linhas.filter(x => !x.ja && !desmarcados.has(x.l.id)).map(x => x.l);
    const jaLa = linhas.filter(x => x.ja).length;

    const motivo = gravando ? 'Enviando…'
        : !estudo ? 'Escolha o estudo de destino.'
        : erro ? 'Não foi possível ler os comparáveis do estudo.'
        : !existentes ? 'Lendo os comparáveis do estudo…'
        : novos.length === 0 ? (jaLa === anuncios.length ? 'Todos já estão nos comparáveis deste estudo.' : 'Marque ao menos um anúncio.')
        : undefined;

    const enviar = async () => {
        if (!estudo || !existentes) return;
        setGravando(true);
        try {
            const hoje = hojeLocal();
            const salvos = await imovibService.salvarComparaveis(novos.map((l, i) => comparavelDoAnuncio(l, estudo.id, bairroDe(l), hoje, existentes.length + i)));
            showToast(`${salvos.length === 1 ? '1 anúncio enviado' : `${salvos.length} anúncios enviados`} como comparável ao estudo «${estudo.name}» (Premissas › Mercado › Comparáveis).`, 'success');
            onEnviados?.();
            onClose();
        } catch (e) {
            showToast((e as Error).message, 'error');
        } finally {
            setGravando(false);
        }
    };

    return (
        <Sheet open onClose={onClose} size="xl">
            <SheetHeader onClose={onClose}>
                <SheetTitle>Enviar como comparável</SheetTitle>
                <SheetDescription>
                    Cada anúncio vira um comparável do estudo de viabilidade, com preço, R$/m², área, fonte e link. Anúncio é uma unidade à venda: entra no preço médio, não na VSO.
                </SheetDescription>
            </SheetHeader>
            <SheetPanel className="p-6 space-y-4">
                {campo}
                {erro && <p className="text-sm text-red-700">Não foi possível ler os comparáveis do estudo: {erro}</p>}
                {jaLa > 0 && <p className="text-xs text-slate-500">{jaLa === 1 ? '1 anúncio já está' : `${jaLa} anúncios já estão`} nos comparáveis deste estudo e não vai de novo.</p>}
                <ul className="divide-y divide-gray-100 border border-gray-100 rounded-[10px]">
                    {linhas.map(({ l, ja }) => {
                        const area = areaDo(l);
                        const m2 = m2Do(l);
                        const rotulo = nomeDoAnuncio(l, bairroDe(l));
                        const detalhe = [area ? `${area.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} m²` : null, nomeDaFonte(l.source), l.sourceCode ? `código ${l.sourceCode}` : null].filter(Boolean).join(' · ');
                        return (
                            <li key={l.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                                <input type="checkbox" aria-label={`Enviar ${rotulo} (${detalhe})`}
                                    checked={ja || !desmarcados.has(l.id)} disabled={ja}
                                    title={ja ? 'Já está nos comparáveis do estudo.' : undefined}
                                    onChange={e => setDesmarcados(prev => {
                                        const novo = new Set(prev);
                                        if (e.target.checked) novo.delete(l.id); else novo.add(l.id);
                                        return novo;
                                    })} />
                                <span className="flex-1 min-w-0 text-gray-800">
                                    <span className="block truncate">{rotulo}</span>
                                    <span className="block text-xs text-gray-500 truncate">{[detalhe, ja ? 'já está nos comparáveis' : null].filter(Boolean).join(' · ')}</span>
                                </span>
                                <span className="w-28 text-right text-gray-800 tabular-nums">{brl(l.price > 0 ? l.price : null)}</span>
                                <span className="w-28 text-right text-gray-800 tabular-nums">{m2 != null ? `${brl(m2)}/m²` : '—'}</span>
                            </li>
                        );
                    })}
                </ul>
            </SheetPanel>
            <SheetFooter>
                <Button variant="secondary" onClick={onClose}>Cancelar</Button>
                <span className="inline-flex" title={motivo}>
                    <Button onClick={() => void enviar()} disabled={!!motivo}>
                        {gravando && <Loader2 className="w-4 h-4 animate-spin" />} Enviar {novos.length === 1 ? '1 comparável' : `${novos.length} comparáveis`}
                    </Button>
                </span>
            </SheetFooter>
        </Sheet>
    );
}
