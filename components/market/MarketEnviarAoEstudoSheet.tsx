import React from 'react';
import { Loader2 } from 'lucide-react';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel, SheetFooter } from '../ui/sheet';
import Button from '../ui/Button';
import ListaDeLeituras from './ListaDeLeituras';
import { useOrgContext } from '../../hooks/useOrgContext';
import { useImovibPermissaoPorOrg } from '../../hooks/useImovibEdicao';
import { useToast } from '../../hooks/useToast';
import { useStore } from '../../store/useStore';
import { imovibService } from '../../services/imovibService';
import type { ImovibStudy } from '../../types/imovib';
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
 * Os estudos vêm da organização do topo; em "Todas", de todas as do usuário
 * (REGRA #5: ler nunca bloqueia) — o estudo já tem dona, não há o que perguntar.
 * Estudo sem permissão de edição aparece desligado, com o motivo.
 */
interface Props {
    dados: DadosDoPainel;
    recorte: RecorteDaLeitura;
    calc: CalculoDoPainel;
    /** Leitura já marcada ao abrir (o card de onde se clicou); null = botão do topo. */
    inicial: Exclude<IdDaLeitura, 'posicao_do_estudo'> | null;
    onClose: () => void;
}

const CAMPO = 'h-9 w-full px-3 bg-white border border-gray-300 enabled:hover:border-gray-400 rounded-[6px] text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500';

export default function MarketEnviarAoEstudoSheet({ dados, recorte, calc, inicial, onClose }: Props) {
    const { orgId, isAllOrgs } = useOrgContext();
    const organizations = useStore(s => s.organizations);
    const email = useStore(s => s.session?.user?.email ?? null);
    const avaliar = useImovibPermissaoPorOrg();
    const { showToast } = useToast();

    const [estudos, setEstudos] = React.useState<ImovibStudy[] | null>(null);
    const [erro, setErro] = React.useState<string | null>(null);
    const [tentativa, setTentativa] = React.useState(0);
    const [estudoId, setEstudoId] = React.useState('');
    const [gravando, setGravando] = React.useState(false);

    React.useEffect(() => {
        let vivo = true;
        setEstudos(null);
        setErro(null);
        imovibService.getStudies(orgId ?? undefined)
            .then(ls => { if (vivo) setEstudos([...ls].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))); })
            .catch(e => { if (vivo) setErro((e as Error).message); });
        return () => { vivo = false; };
    }, [orgId, tentativa]);

    const nomeDaOrg = (id: string | undefined) => organizations.find(o => o.id === id)?.name ?? 'Organização não identificada';
    const comPermissao = React.useMemo(
        () => (estudos ?? []).map(e => ({ e, edicao: avaliar(e.organization_id) })),
        [estudos, avaliar],
    );
    const editaveis = comPermissao.filter(x => x.edicao.pode);
    const soLeitura = comPermissao.filter(x => !x.edicao.pode);
    // Um estudo editável só: já vem escolhido.
    React.useEffect(() => {
        if (!estudoId && editaveis.length === 1) setEstudoId(editaveis[0].e.id);
    }, [editaveis, estudoId]);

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
    const estudo = estudos?.find(e => e.id === estudoId) ?? null;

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
                <div className="space-y-1">
                    <label htmlFor="enviar-estudo" className="block text-xs font-semibold text-slate-500">Estudo de destino</label>
                    {erro ? (
                        <p className="text-sm text-red-700">
                            Não foi possível ler os estudos: {erro}{' '}
                            <button type="button" className="font-medium text-blue-600 hover:text-blue-800" onClick={() => setTentativa(t => t + 1)}>Tentar de novo</button>
                        </p>
                    ) : estudos == null ? (
                        <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Lendo os estudos de viabilidade…</p>
                    ) : estudos.length === 0 ? (
                        <p className="text-sm text-slate-600">
                            {isAllOrgs ? 'Nenhum estudo de viabilidade nas suas organizações.' : `Nenhum estudo de viabilidade em ${nomeDaOrg(orgId ?? undefined)}.`} Crie o estudo em Incorporação › Estudos de Viabilidade.
                        </p>
                    ) : (
                        <>
                            <select id="enviar-estudo" value={estudoId} onChange={e => setEstudoId(e.target.value)} className={CAMPO}>
                                <option value="">Escolha o estudo…</option>
                                {comPermissao.map(({ e, edicao }) => (
                                    <option key={e.id} value={e.id} disabled={!edicao.pode}>
                                        {e.name}{isAllOrgs ? ` · ${nomeDaOrg(e.organization_id)}` : ''}{edicao.pode ? '' : ' (só leitura)'}
                                    </option>
                                ))}
                            </select>
                            {soLeitura.length > 0 && (
                                <p className="text-xs text-amber-700">
                                    {soLeitura.length === 1 ? '1 estudo está' : `${soLeitura.length} estudos estão`} só para leitura: {soLeitura[0].edicao.motivo}
                                </p>
                            )}
                        </>
                    )}
                </div>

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
