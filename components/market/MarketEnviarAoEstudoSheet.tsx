import React from 'react';
import { Loader2 } from 'lucide-react';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel, SheetFooter } from '../ui/sheet';
import Button from '../ui/Button';
import ListaDeLeituras from './ListaDeLeituras';
import { useEstudoDeDestino } from './EstudoDeDestino';
import { useToast } from '../../hooks/useToast';
import { useStore } from '../../store/useStore';
import { imovibService } from '../../services/imovibService';
import type { DadosDoPainel, CalculoDoPainel } from '../../utils/opuraMarketPainel';
import {
    CATALOGO_DE_LEITURAS, montarLeitura, descreverRecorte, linhaDaLeitura,
    type IdDaLeitura, type LeituraMontada, type RecorteDaLeitura,
} from '../../utils/opuraMarketLeituras';

/**
 * "Enviar ao estudo de viabilidade" no Painel do mercado (plano
 * docs/planos/2026-12-14-imovib-mercado-do-painel.md, F2): a outra ponta do
 * "Importar do Painel do mercado" do estudo. O recorte é o do Painel (filtros
 * do topo e o cruzamento como está na tela); cada leitura marcada vai congelada,
 * com a data, para Premissas › Mercado do estudo escolhido.
 *
 * O estudo de destino: ./EstudoDeDestino (org do topo; em "Todas", todas as do usuário).
 */
interface Props {
    dados: DadosDoPainel;
    recorte: RecorteDaLeitura;
    calc: CalculoDoPainel;
    /** Leitura já marcada ao abrir (o card de onde se clicou); null = botão do topo. */
    inicial: Exclude<IdDaLeitura, 'posicao_do_estudo'> | null;
    onClose: () => void;
}

export default function MarketEnviarAoEstudoSheet({ dados, recorte, calc, inicial, onClose }: Props) {
    const email = useStore(s => s.session?.user?.email ?? null);
    const { showToast } = useToast();
    const { estudo, campo } = useEstudoDeDestino();
    const [gravando, setGravando] = React.useState(false);

    const itens = React.useMemo(
        () => CATALOGO_DE_LEITURAS.map(c => ({ c, r: montarLeitura(c.id, dados, recorte, calc) })),
        [dados, recorte, calc],
    );
    const [escolhidos, setEscolhidos] = React.useState<ReadonlySet<string>>(() => new Set(inicial ? [inicial] : []));
    const alternar = (id: string) => setEscolhidos(prev => {
        const novo = new Set(prev);
        if (novo.has(id)) novo.delete(id); else novo.add(id);
        return novo;
    });
    const prontas = itens.filter(x => x.r.ok && escolhidos.has(x.c.id)).map(x => (x.r as { ok: true; leitura: LeituraMontada }).leitura);

    const motivo = gravando ? 'Enviando as leituras…'
        : !estudo ? 'Escolha o estudo de destino.'
        : prontas.length === 0 ? 'Marque ao menos uma leitura disponível neste recorte.'
        : undefined;

    const enviar = async () => {
        if (!estudo) return;
        setGravando(true);
        try {
            const salvas = await imovibService.salvarLeituras(estudo.id, prontas.map(linhaDaLeitura), email);
            showToast(`${salvas.length === 1 ? '1 leitura enviada' : `${salvas.length} leituras enviadas`} ao estudo «${estudo.name}» (Premissas › Mercado).`, 'success');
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
                <SheetTitle>Enviar ao estudo de viabilidade</SheetTitle>
                <SheetDescription>
                    As leituras marcadas vão para Premissas › Mercado do estudo, com o recorte deste Painel e a data de hoje. Lá elas não mudam quando o Market atualizar.
                </SheetDescription>
            </SheetHeader>
            <SheetPanel className="p-6 space-y-4">
                {campo}

                <p className="text-xs text-gray-500">Recorte: {descreverRecorte(recorte)} · {calc.r.total} anúncios</p>

                <ListaDeLeituras itens={itens} escolhidos={escolhidos} onAlternar={alternar} verbo="Enviar" />
            </SheetPanel>
            <SheetFooter>
                <Button variant="secondary" onClick={onClose}>Cancelar</Button>
                <span className="inline-flex" title={motivo}>
                    <Button onClick={() => void enviar()} disabled={!!motivo}>
                        {gravando && <Loader2 className="w-4 h-4 animate-spin" />} Enviar {prontas.length === 0 ? 'leituras' : prontas.length === 1 ? '1 leitura' : `${prontas.length} leituras`}
                    </Button>
                </span>
            </SheetFooter>
        </Sheet>
    );
}
