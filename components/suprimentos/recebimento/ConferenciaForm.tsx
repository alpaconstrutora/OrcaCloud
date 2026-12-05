import React from 'react';
import { createPortal } from 'react-dom';
import { Camera, Loader2, X } from 'lucide-react';
import { useConfirm } from '../../ui/confirm';
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetPanel, SheetTitle } from '../../ui/sheet';
import {
    montarLinhas, statusDoRecebimento, rotuloDoConfirmar, ErroDeRecebimento, motivosDaFvm, fichaMaterialCompleta, rotuloDoItem,
    MOTIVO_SO_APP_LOGADO, MOTIVO_SEM_NOTA_FISCAL, MOTIVO_SEM_NOTA_SEM_JUSTIFICATIVA, MOTIVO_FICHA_NAO_VEIO,
    motivoMaterialForaDoSgq, divergenciasDe, haRetidoPendente,
    type ContextoDoRecebimento, type EntradaDoItem, type LinhaDoRecebimento, type ItemDaFicha, type NotaDoRecibo, type OrigemDoRecebimento, type Problema,
    type QualidadeDoLote, type StatusDoRecebimento,
} from '../../../lib/recebimento';
import { anterioresDoPedido, type FonteRecebimento, type ItemDaFichaDoMaterial, type MaterialDoSgq, type PedidoAberto, type ResultadoDaConferencia } from '../../../services/recebimentoFonte';
import { qualidadeSiacService } from '../../../services/qualidadeSiacService';
import type { MarcaAnterior } from '../../../types/qualidadeSiac';
import { sugerirMaterial } from '../../../utils/qualidadeSiac';
import { MaterialControladoCampo } from '../MaterialControladoCampo';
import { Cabecalho } from './RecebimentoDetalhe';
import FichaMaterial, { loteParaEnvio, loteSemFicha, loteVazio, numeroDoCampo, type LoteEmEdicao } from './FichaMaterial';

/**
 * Conferência de um pedido no celular. A regra (saldo, parcial, divergência) é a de
 * lib/recebimento.ts — a mesma que a Edge aplica antes de gravar; aqui ela só faz a
 * prévia. O id da conferência nasce quando o formulário abre: reenviar depois de uma
 * queda de rede não duplica (a Edge devolve "já existia").
 *
 * Qualidade SiAC fase 3a (FVM — docs/planos/2026-11-26-qualidade-siac-fase3a-implementacao.md):
 *   • Item marcado pelo comprador (`controlledItemId` string) mostra o selo "Material controlado" e
 *     NÃO se desmarca daqui. Item sem marca (`controlledItemId` nulo ou ausente — o `recebimento_abrir`
 *     devolve a chave sempre, nula sem marca) traz a sugestão "marcar?" (`sugerirMaterial`), e o
 *     recebedor pode marcar qualquer item sem marca.
 *     A marca viaja nos lotes (`qualidade[].controlledItemId`) — o núcleo grava por eles.
 *   • Material com ficha: "Conferir" abre a ficha de cada lote (painel lateral no computador, tela
 *     cheia no celular); "+ outro lote" divide a quantidade. Material sem ficha: um lote
 *     'sem_ficha', nada pedido. Com material com ficha, o recibo pede "Nota fiscal" ou "Sem nota
 *     fiscal" com justificativa.
 *   • O botão de confirmar desliga com os motivos de `motivosDaFvm` — a mesma regra da Edge.
 *     Pelo link, item com ficha não se confere (MOTIVO_SO_APP_LOGADO); quem não é membro do SGQ
 *     vê "Conferir" desligado com o motivo (`ficha_bloqueada`).
 *   • Sem nenhum material controlado, o corpo enviado é exatamente o de antes da fase 3a.
 *   • Retido sem decisão (nesta conferência ou numa anterior do pedido) ⇒ recebimento parcial, e o que
 *     faltou, chegou quebrado ou foi devolvido fica como saldo do pedido: as opções de divergência
 *     ("Faltou", "Chegou quebrado", "Sem reposição") somem e uma linha explica (senão ficaria aberto em
 *     dobro — saldo + divergência). Mesma regra da Edge (lib/recebimento.ts).
 */

type Falta = 'faltando' | 'quebrado' | 'depois';

interface Linha { recebida: string; falta: Falta; obs: string }

interface Props {
    fonte: FonteRecebimento;
    pedido: PedidoAberto;
    saldo: number[];
    onCancelar: () => void;
    onGravado: (r: ResultadoDaConferencia) => void;
    /**
     * No computador o modal (`OrderReceiptModal`) já tem o título; aqui some o cabeçalho de celular.
     * E a ficha do material abre num painel lateral IRMÃO do modal (portal em `document.body`), em
     * vez de trocar a tela como no celular.
     */
    semCabecalho?: boolean;
    /** Avisa quem abriu que a ficha está aberta (o modal do computador não fecha no Esc dela). */
    onFichaAberta?: (aberta: boolean) => void;
}

/** Como o material do item pode ser conferido. */
type Situacao =
    | { tipo: 'sem' }
    | { tipo: 'desconhecido'; id: string }
    | { tipo: 'sem_ficha'; material: MaterialDoSgq }
    | { tipo: 'ficha'; material: MaterialDoSgq; itens: ItemDaFichaDoMaterial[] }
    | { tipo: 'bloqueada'; material: MaterialDoSgq; motivo: string };

const COR_DA_PREVIA: Record<StatusDoRecebimento, string> = {
    Recebido: 'text-green-800', Parcial: 'text-amber-800', 'Divergência': 'text-red-600',
};
const MOTIVOS_DA_NOTA = [MOTIVO_SEM_NOTA_FISCAL, MOTIVO_SEM_NOTA_SEM_JUSTIFICATIVA];
const qtd = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const numero = numeroDoCampo;
const CAMPO_BASE = 'h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-900 placeholder:text-gray-400 enabled:hover:border-gray-400';
const CAMPO = `w-full ${CAMPO_BASE}`;
const BOTAO_SECUNDARIO = 'inline-flex items-center justify-center gap-1.5 h-9 px-3 bg-white border border-gray-200 text-gray-700 rounded-[6px] hover:bg-gray-50 font-medium text-[13px] disabled:opacity-50 disabled:pointer-events-none';
const LINK = 'inline-flex items-center gap-1 min-h-9 text-[13px] font-medium text-blue-600 hover:text-blue-700';

const reprovadaCom = (l: LinhaDoRecebimento, destino: 'devolvido' | 'retido') =>
    l.qualidade.some(q => q.destino === destino && (Number(q.quantidadeReprovada) || 0) > 0);

/** Linha que explica por que, com retido pendente, falta/quebra/devolvido não têm opção de divergência. */
export const TEXTO_SALDO_COM_RETIDO = 'Com material retido aguardando decisão, o que faltou, chegou quebrado ou foi devolvido fica como saldo do pedido.';

/**
 * Texto do "registrar parcial/divergência?" pelo que a conferência tem. Sem material controlado sai
 * o texto de sempre; devolvido e retido (desta conferência ou de uma anterior) acrescentam o que
 * acontece com eles.
 */
export function textoDaConfirmacao(st: StatusDoRecebimento, linhas: LinhaDoRecebimento[], ctx: ContextoDoRecebimento = {}): string {
    if (st === 'Parcial') {
        const retidoAqui = linhas.some(l => reprovadaCom(l, 'retido'));
        const retido = retidoAqui || !!ctx.retidoAnterior;
        // Com retido pendente o devolvido volta SEMPRE ao saldo (lib: divergenciasDe não abre 'reprovado').
        const devolvidoVolta = linhas.some(l => reprovadaCom(l, 'devolvido') && (l.restoDepois || retido));
        const faltaVolta = linhas.some(l => (l.restoDepois || retido) && l.recebida < l.pedida - 1e-9);
        const saldo = devolvidoVolta
            ? `o que ${faltaVolta ? 'falta ou ' : ''}foi devolvido fica como saldo para a próxima conferência`
            : faltaVolta || !retido ? 'o que falta fica como saldo para a próxima conferência' : null;
        if (!retido) return `O pedido continua a receber: ${saldo}.`;
        const doRetido = retidoAqui
            ? 'o material retido fica aguardando a decisão da qualidade (fora do saldo)'
            : 'há material retido numa conferência anterior aguardando a decisão da qualidade';
        return saldo ? `O pedido continua a receber: ${saldo}; ${doRetido}.` : `O pedido continua aberto: ${doRetido}.`;
    }
    return divergenciasDe(linhas, ctx).some(d => d.issue === 'reprovado')
        ? 'O que faltou, chegou quebrado ou foi devolvido vira divergência para o comprador resolver com o fornecedor.'
        : 'O que faltou ou chegou quebrado vira divergência para o comprador resolver com o fornecedor.';
}

const ConferenciaForm: React.FC<Props> = ({ fonte, pedido, saldo, onCancelar, onGravado, semCabecalho = false, onFichaAberta }) => {
    const confirm = useConfirm();
    const [receiptId] = React.useState(() => crypto.randomUUID());
    const indices = React.useMemo(() => pedido.itens.map((_, i) => i).filter(i => saldo[i] > 0), [pedido.itens, saldo]);
    const [linhas, setLinhas] = React.useState<Record<number, Linha>>(() =>
        Object.fromEntries(indices.map(i => [i, { recebida: String(saldo[i]), falta: 'faltando' as Falta, obs: '' }])));
    const [notas, setNotas] = React.useState('');
    const [foto, setFoto] = React.useState<File | null>(null);
    const [salvando, setSalvando] = React.useState(false);
    const [erro, setErro] = React.useState<string | null>(null);
    const fotoRef = React.useRef<HTMLInputElement>(null);
    // ▼ fase 3a
    const [marcas, setMarcas] = React.useState<Record<number, string | null>>({});
    const [campoDeMarca, setCampoDeMarca] = React.useState<Record<number, boolean>>({});
    const [lotes, setLotes] = React.useState<Record<number, LoteEmEdicao[]>>({});
    const [nf, setNf] = React.useState(() => ({ numero: pedido.nota_sugerida ?? '', sem: false, justificativa: '' }));
    const [fichaAberta, setFichaAberta] = React.useState<{ item: number; lote: number } | null>(null);
    const [anteriores, setAnteriores] = React.useState<MarcaAnterior[]>([]);

    const origem: OrigemDoRecebimento = fonte.modo === 'link' ? 'LINK' : 'APP';
    // Retido sem decisão numa conferência ANTERIOR: esta fica Parcial (o pedido não fecha antes da decisão).
    const retidoAnterior = React.useMemo(() => haRetidoPendente(anterioresDoPedido({ conferencias: pedido.conferencias ?? [] })), [pedido.conferencias]);
    const materiais = React.useMemo(() => pedido.materiais_do_sgq ?? [], [pedido.materiais_do_sgq]);
    const listaDeMateriais = React.useMemo(() => ({ materiais, carregando: false, erro: null }), [materiais]);

    // Sugestão pelos recebimentos anteriores (só logado: a leitura é pela RLS da sessão). Best-effort:
    // sem ela, a sugestão pelo código continua.
    const temItemSemMarca = pedido.itens.some(it => !(typeof it.controlledItemId === 'string' && it.controlledItemId));
    React.useEffect(() => {
        if (fonte.modo !== 'logado' || materiais.length === 0 || !temItemSemMarca) return;
        let vivo = true;
        qualidadeSiacService.sugestoesDeRecebimentos(pedido.org_id)
            .then(a => { if (vivo) setAnteriores(a); })
            .catch((e: unknown) => console.warn('[ConferenciaForm] marcas anteriores (só a sugestão por recebimentos fica de fora):', e));
        return () => { vivo = false; };
    }, [fonte.modo, materiais.length, temItemSemMarca, pedido.org_id]);

    const mudar = (i: number, patch: Partial<Linha>) => setLinhas(prev => ({ ...prev, [i]: { ...prev[i], ...patch } }));

    const marcaDoComprador = (i: number): string | null => {
        const c = pedido.itens[i].controlledItemId;
        return typeof c === 'string' && c ? c : null;
    };
    const materialIdDe = (i: number): string | null => marcaDoComprador(i) ?? marcas[i] ?? null;

    const situacao = (i: number): Situacao => {
        const id = materialIdDe(i);
        if (!id) return { tipo: 'sem' };
        const doPedido = marcaDoComprador(i) === id ? pedido.itens[i].material : undefined;
        const material = doPedido ?? materiais.find(m => m.id === id) ?? null;
        if (!material) return { tipo: 'desconhecido', id };
        if (!material.tem_ficha) return { tipo: 'sem_ficha', material };
        if (origem === 'LINK') return { tipo: 'bloqueada', material, motivo: MOTIVO_SO_APP_LOGADO };
        if (Array.isArray(material.ficha)) return { tipo: 'ficha', material, itens: material.ficha };
        const bloqueio = (marcaDoComprador(i) === id ? pedido.itens[i].ficha_bloqueada : null) ?? pedido.ficha_bloqueada;
        return { tipo: 'bloqueada', material, motivo: bloqueio || MOTIVO_FICHA_NAO_VEIO };
    };

    const lotesDe = (i: number): LoteEmEdicao[] => lotes[i] ?? [loteVazio()];
    const mudarLote = (i: number, k: number, patch: Partial<LoteEmEdicao>) =>
        setLotes(prev => ({ ...prev, [i]: (prev[i] ?? [loteVazio()]).map((l, n) => (n === k ? { ...l, ...patch } : l)) }));
    const quantidadeDoLote = (i: number, k: number, recebida: number) => {
        const ls = lotesDe(i);
        return ls.length === 1 ? recebida : numero(ls[k].quantidade);
    };
    const outroLote = (i: number, recebida: number) => setLotes(prev => {
        const atuais = prev[i] ?? [loteVazio()];
        // O 1º lote passa a ter quantidade própria (era a recebida inteira); o novo pega o que sobra.
        const base = atuais.length === 1 ? [{ ...atuais[0], quantidade: Number.isFinite(recebida) ? String(recebida) : '' }] : atuais;
        const usado = base.reduce((s, l) => s + (numero(l.quantidade) || 0), 0);
        const resto = Number.isFinite(recebida) ? Math.round((recebida - usado) * 1e6) / 1e6 : 0;
        return { ...prev, [i]: [...base, loteVazio(resto > 0 ? String(resto) : '')] };
    });
    const tirarLote = (i: number, k: number) => {
        setFichaAberta(null);
        setLotes(prev => ({ ...prev, [i]: (prev[i] ?? [loteVazio()]).filter((_, n) => n !== k) }));
    };
    const marcar = (i: number, id: string | null) => {
        setMarcas(prev => ({ ...prev, [i]: id }));
        // O campo, uma vez à vista, fica: digitar nele desvincula (id null) e ele não pode sumir no meio.
        setCampoDeMarca(prev => ({ ...prev, [i]: true }));
        // Ficha é de um material: trocar a marca recomeça os lotes.
        setLotes(prev => { const n = { ...prev }; delete n[i]; return n; });
        setFichaAberta(f => (f?.item === i ? null : f));
    };

    // ── O que vai para a Edge ────────────────────────────────────────────────────
    const fichas: Record<string, ItemDaFicha[] | null> = {};
    const motivosProprios: string[] = [];
    const devolvidaDe: Record<number, number> = {};
    /** Itens com ficha que não se preenche daqui (link/bloqueio): o motivo é o do bloqueio, só ele. */
    const bloqueados = new Set<number>();
    const entradasDigitadas: EntradaDoItem[] = indices.map(i => {
        const l = linhas[i];
        const recebida = numero(l.recebida);
        const falta = Number.isFinite(recebida) && recebida < saldo[i];
        const sit = situacao(i);
        const recebeu = Number.isFinite(recebida) && recebida > 0;
        let qualidade: QualidadeDoLote[] = [];
        if (sit.tipo === 'sem_ficha') {
            fichas[sit.material.id] = null;
            if (recebeu) qualidade = [loteSemFicha(sit.material.id, recebida)];
        } else if (sit.tipo === 'ficha') {
            fichas[sit.material.id] = sit.itens;
            if (recebeu) qualidade = lotesDe(i).map((lt, k) => loteParaEnvio(lt, sit.material.id, sit.itens, quantidadeDoLote(i, k, recebida)));
        } else if (sit.tipo === 'bloqueada') {
            // Tem ficha, só não dá para preencher daqui: nunca entra no mapa como "sem ficha".
            fichas[sit.material.id] = sit.material.ficha ?? [];
            if (recebeu) { motivosProprios.push(sit.motivo); bloqueados.add(i); }
        } else if (sit.tipo === 'desconhecido' && recebeu) {
            motivosProprios.push(motivoMaterialForaDoSgq(rotuloDoItem(i, pedido.itens[i].description)));
        }
        const devolvida = qualidade.reduce((s, q) => s + (q.destino === 'devolvido' ? (Number(q.quantidadeReprovada) || 0) : 0), 0);
        devolvidaDe[i] = devolvida;
        const entrada: EntradaDoItem = {
            indice: i,
            recebida,
            problema: falta && l.falta !== 'depois' ? (l.falta as Problema) : null,
            restoDepois: (falta || devolvida > 0) && l.falta === 'depois',
            obs: l.obs.trim() || null,
        };
        return qualidade.length > 0 ? { ...entrada, qualidade } : entrada;
    });
    // Retido pendente (desta conferência ou de uma anterior): falta, quebra e devolvido são "o resto vem
    // depois" — viram saldo, nunca divergência (as opções de divergência somem da tela).
    const retidoPendente = retidoAnterior
        || entradasDigitadas.some(e => (e.qualidade ?? []).some(q => q.destino === 'retido' && (Number(q.quantidadeReprovada) || 0) > 0));
    const entradas: EntradaDoItem[] = retidoPendente
        ? entradasDigitadas.map(e => {
            const faltou = Number.isFinite(e.recebida) && e.recebida < (saldo[e.indice] ?? 0);
            return faltou || (devolvidaDe[e.indice] ?? 0) > 0 ? { ...e, problema: null, restoDepois: true } : e;
        })
        : entradasDigitadas;
    const ctx: ContextoDoRecebimento = { retidoAnterior };

    // NF do recibo: só com material com ficha que RECEBEU algo — a mesma condição que gera os lotes
    // (sem lote com ficha, a Edge recusa a nota) — e nunca pelo link, que não confere ficha.
    const pedeNota = origem === 'APP' && indices.some(i => situacao(i).tipo === 'ficha' && numero(linhas[i].recebida) > 0);
    const nota: NotaDoRecibo | null = pedeNota
        ? { notaFiscal: nf.sem ? null : (nf.numero.trim() || null), semNota: nf.sem, semNotaJustificativa: nf.sem ? (nf.justificativa.trim() || null) : null }
        : null;

    // Prévia pela MESMA regra da Edge; entrada inválida e ficha incompleta viram o motivo do botão desligado.
    let previa: StatusDoRecebimento | null = null;
    let linhasDaPrevia: LinhaDoRecebimento[] = [];
    const motivos: string[] = [];
    try {
        const ls = montarLinhas(pedido.itens, saldo, entradas);
        previa = statusDoRecebimento(ls, ctx);
        linhasDaPrevia = ls;
        // Item bloqueado já tem o motivo do bloqueio; o "confira com a ficha" dele seria redundante.
        motivos.push(...motivosProprios, ...motivosDaFvm(ls.filter(l => !bloqueados.has(l.indice)), fichas, nota, origem));
    } catch (e) {
        motivos.push(e instanceof ErroDeRecebimento ? e.message : 'Confira as quantidades.');
    }
    const motivosUnicos = [...new Set(motivos)];

    /** O que falta numa ficha (sem os motivos da NF, que são do recibo). */
    const pendenciasDoLote = (q: QualidadeDoLote | undefined, itens: ItemDaFichaDoMaterial[], i: number) =>
        fichaMaterialCompleta(itens, q ?? null, null, 'APP', rotuloDoItem(i, pedido.itens[i].description)).filter(m => !MOTIVOS_DA_NOTA.includes(m));

    const confirmar = async () => {
        if (!previa || motivosUnicos.length > 0) return;
        if (previa !== 'Recebido') {
            const ok = await confirm({
                title: previa === 'Parcial' ? 'Registrar recebimento parcial?' : 'Registrar com divergência?',
                message: textoDaConfirmacao(previa, linhasDaPrevia, ctx),
                variant: 'warning',
                confirmLabel: previa === 'Parcial' ? 'Registrar parcial' : 'Registrar divergência',
            });
            if (!ok) return;
        }
        setSalvando(true);
        setErro(null);
        try {
            const r = await fonte.receber({
                orderId: pedido.id, receiptId, versao: pedido.versao, itens: entradas, notas: notas.trim() || null, foto,
                ...(nota ? { nota } : {}),
            });
            onGravado(r);
        } catch (e) {
            setErro(e instanceof Error && e.message ? e.message : 'Não foi possível registrar. Tente de novo.');
        } finally {
            setSalvando(false);
        }
    };

    // ── A ficha aberta (celular: tela cheia; computador: painel lateral) ────────────
    const fichaAtual = (() => {
        if (!fichaAberta) return null;
        const i = fichaAberta.item;
        const k = fichaAberta.lote;
        const sit = situacao(i);
        if (sit.tipo !== 'ficha' || !linhas[i]) return null;
        const ls = lotesDe(i);
        if (k >= ls.length) return null;
        const recebida = numero(linhas[i].recebida);
        const it = pedido.itens[i];
        const quantidade = quantidadeDoLote(i, k, recebida);
        const envio = entradas.find(e => e.indice === i)?.qualidade?.[k];
        return {
            titulo: 'Ficha de verificação',
            subtitulo: [sit.material.nome, it.description || it.code || `Item ${i + 1}`, ls.length > 1 ? `lote ${k + 1} de ${ls.length}` : null].filter(Boolean).join(' · '),
            corpo: (
                <FichaMaterial
                    idBase={`ficha-${i}-${k}`}
                    itens={sit.itens}
                    valor={ls[k]}
                    quantidadeDoLote={Number.isFinite(quantidade) ? quantidade : 0}
                    unidade={it.unit || ''}
                    onChange={patch => mudarLote(i, k, patch)}
                    pendencias={pendenciasDoLote(envio, sit.itens, i)}
                />
            ),
        };
    })();
    const fecharFicha = () => setFichaAberta(null);
    // Avisa pelo que está À VISTA (a ficha pedida pode não abrir: item sem ficha, lote tirado).
    const fichaVisivel = fichaAtual !== null;
    React.useEffect(() => { onFichaAberta?.(fichaVisivel); }, [fichaVisivel, onFichaAberta]);
    const botaoConcluir = (
        <button type="button" onClick={fecharFicha}
            className="w-full sm:w-auto flex items-center justify-center gap-2 h-11 sm:h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-sm active:scale-[0.99] transition-all">
            Concluir
        </button>
    );

    if (fichaAtual && !semCabecalho) {
        return (
            <div className="space-y-6 pb-6">
                <Cabecalho titulo={fichaAtual.titulo} subtitulo={fichaAtual.subtitulo} onVoltar={fecharFicha} />
                {fichaAtual.corpo}
                {botaoConcluir}
            </div>
        );
    }

    return (
        <div className="space-y-6 pb-6" data-conferencia-form="">
            {!semCabecalho && (
                <Cabecalho titulo="Conferir e receber" subtitulo={[pedido.numero, pedido.fornecedor].filter(Boolean).join(' · ')} onVoltar={onCancelar} />
            )}

            <ul className="space-y-3">
                {indices.map(i => {
                    const it = pedido.itens[i];
                    const l = linhas[i];
                    const recebida = numero(l.recebida);
                    const falta = Number.isFinite(recebida) && recebida < saldo[i];
                    const devolvida = devolvidaDe[i] ?? 0;
                    const idCampo = `receber-qtd-${i}`;
                    const sit = situacao(i);
                    const doComprador = marcaDoComprador(i) !== null;
                    // Sem marca do comprador (nula ou ausente) e o recebedor ainda não decidiu: sugere.
                    const sugestao = !doComprador && marcas[i] === undefined
                        ? sugerirMaterial({ code: it.code, description: it.description }, materiais, anteriores)
                        : null;
                    const podeMarcar = !doComprador && materiais.length > 0;
                    const recebeu = Number.isFinite(recebida) && recebida > 0;
                    return (
                        <li key={i} className="bg-white rounded-[10px] border border-gray-100 shadow-sm p-4 space-y-3">
                            <div>
                                <p className="text-sm font-medium text-gray-900">{it.description || it.code || `Item ${i + 1}`}</p>
                                <p className="text-xs text-gray-500">
                                    {saldo[i] < it.quantity ? `Saldo a receber: ${qtd(saldo[i])} de ${qtd(it.quantity)}` : `Pedido: ${qtd(it.quantity)}`} {it.unit || ''}
                                </p>
                                {sit.tipo !== 'sem' && (
                                    <p className="text-sm mt-0.5">
                                        <span className="font-normal text-emerald-700">Material controlado</span>
                                        {sit.tipo !== 'desconhecido' && <> · <span className="text-gray-900">{sit.material.nome}</span></>}
                                        {sit.tipo === 'sem_ficha' && <span className="text-gray-600"> · sem ficha de verificação</span>}
                                    </p>
                                )}
                            </div>
                            <div className="space-y-1.5">
                                <label htmlFor={idCampo} className="block text-xs font-semibold text-slate-500">Quantidade recebida</label>
                                <input id={idCampo} type="text" inputMode="decimal" value={l.recebida}
                                    onChange={e => mudar(i, { recebida: e.target.value })}
                                    className={`${CAMPO} tabular-nums`} />
                            </div>

                            {/* Marca do recebedor (a do comprador não se tira daqui). */}
                            {sugestao && (
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                    <p className="text-sm text-blue-700">Sugestão: “{sugestao.nome}” é material controlado — marcar?</p>
                                    <button type="button" onClick={() => marcar(i, sugestao.id)} className={BOTAO_SECUNDARIO}>Marcar</button>
                                </div>
                            )}
                            {podeMarcar && campoDeMarca[i] ? (
                                <MaterialControladoCampo
                                    lista={listaDeMateriais}
                                    valor={marcas[i] ?? null}
                                    sugerido={false}
                                    onChange={id => marcar(i, id)}
                                    id={`receber-marca-${i}`}
                                    className="space-y-1.5"
                                    rotuloClassName="block text-xs font-semibold text-slate-500"
                                />
                            ) : podeMarcar && !sugestao ? (
                                <button type="button" onClick={() => setCampoDeMarca(prev => ({ ...prev, [i]: true }))} className={LINK}>
                                    Marcar como material controlado
                                </button>
                            ) : null}

                            {/* Material com ficha: um lote por ficha ("+ outro lote" divide a quantidade). */}
                            {(sit.tipo === 'ficha' || sit.tipo === 'bloqueada') && recebeu && (
                                <div className="space-y-2">
                                    {sit.tipo === 'bloqueada' ? (
                                        <div className="flex items-center justify-between gap-3">
                                            <p className="text-xs text-gray-600 min-w-0">{sit.motivo}</p>
                                            <span className="shrink-0" title={sit.motivo}>
                                                <button type="button" disabled aria-label={`Conferir o item ${i + 1}`} className={BOTAO_SECUNDARIO}>Conferir</button>
                                            </span>
                                        </div>
                                    ) : (
                                        <>
                                            {lotesDe(i).map((lt, k, todos) => {
                                                const envio = entradas.find(e => e.indice === i)?.qualidade?.[k];
                                                const pend = pendenciasDoLote(envio, sit.itens, i);
                                                const resumo = pend.length > 0 ? 'ficha pendente'
                                                    : [envio?.fichaResultado === 'reprovado'
                                                        ? `reprovado ${qtd(Number(envio.quantidadeReprovada) || 0)} ${it.unit || ''} · ${envio.destino === 'devolvido' ? 'devolvido' : 'retido aguardando decisão'}`
                                                        : 'aprovado',
                                                    lt.semLote ? 'a granel' : `lote ${lt.lote.trim()}`].join(' · ');
                                                return (
                                                    <div key={k} className="flex flex-wrap items-end gap-x-3 gap-y-1.5">
                                                        {todos.length > 1 && (
                                                            <div className="space-y-1.5">
                                                                <label htmlFor={`receber-lote-${i}-${k}`} className="block text-xs font-semibold text-slate-500">
                                                                    Quantidade do lote {k + 1}<span className="sr-only"> do item {i + 1}</span>
                                                                </label>
                                                                <input id={`receber-lote-${i}-${k}`} type="text" inputMode="decimal" value={lt.quantidade}
                                                                    onChange={e => mudarLote(i, k, { quantidade: e.target.value })}
                                                                    className={`${CAMPO_BASE} w-28 tabular-nums`} />
                                                            </div>
                                                        )}
                                                        <p className={`min-w-0 flex-1 min-h-9 flex items-center text-sm ${pend.length > 0 ? 'text-amber-800' : envio?.fichaResultado === 'reprovado' ? 'text-red-600' : 'text-green-800'}`}>
                                                            {todos.length > 1 ? `Lote ${k + 1}: ` : ''}{resumo}
                                                        </p>
                                                        <button type="button" onClick={() => setFichaAberta({ item: i, lote: k })} className={BOTAO_SECUNDARIO}
                                                            aria-label={todos.length > 1 ? `Conferir o lote ${k + 1} do item ${i + 1}` : `Conferir o item ${i + 1}`}>
                                                            Conferir
                                                        </button>
                                                        {todos.length > 1 && (
                                                            <button type="button" onClick={() => tirarLote(i, k)} title={`Tirar o lote ${k + 1}`} aria-label={`Tirar o lote ${k + 1} do item ${i + 1}`}
                                                                className="flex items-center justify-center h-9 w-9 rounded-[6px] text-gray-500 hover:bg-gray-100">
                                                                <X className="w-4 h-4" />
                                                            </button>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                            <button type="button" onClick={() => outroLote(i, recebida)} className={LINK}>
                                                + outro lote
                                            </button>
                                        </>
                                    )}
                                </div>
                            )}

                            {(falta || devolvida > 0) && (
                                <fieldset className="space-y-1.5">
                                    <legend className="block text-xs font-semibold text-slate-500 mb-1.5">
                                        {[falta ? `Faltaram ${qtd(saldo[i] - recebida)} ${it.unit || ''}` : null,
                                          devolvida > 0 ? `${falta ? 'e vão' : 'Vão'} ser devolvidos ${qtd(devolvida)} ${it.unit || ''}` : null]
                                            .filter(Boolean).join(' ')}.{retidoPendente ? '' : ' O que aconteceu?'}
                                    </legend>
                                    {retidoPendente && (
                                        <p className="text-sm text-gray-700">{TEXTO_SALDO_COM_RETIDO}</p>
                                    )}
                                    {!retidoPendente && (falta
                                        ? ([
                                            ['depois', 'O resto vem depois'],
                                            ['faltando', 'Faltou (divergência)'],
                                            ['quebrado', 'Chegou quebrado (divergência)'],
                                        ] as [Falta, string][])
                                        : ([
                                            ['depois', 'O resto vem depois'],
                                            ['faltando', 'Sem reposição (divergência)'],
                                        ] as [Falta, string][])
                                    ).map(([v, rot]) => (
                                        <label key={v} className="flex items-center gap-2 min-h-9 text-sm text-gray-800">
                                            <input type="radio" name={`receber-falta-${i}`}
                                                checked={falta ? l.falta === v : (v === 'depois') === (l.falta === 'depois')}
                                                onChange={() => mudar(i, { falta: v })}
                                                className="w-4 h-4 text-blue-600" />
                                            {rot}
                                        </label>
                                    ))}
                                    {!retidoPendente && l.falta !== 'depois' && falta && (
                                        <input type="text" value={l.obs} onChange={e => mudar(i, { obs: e.target.value })} maxLength={500}
                                            aria-label={`Observação do item ${i + 1}`} placeholder="Observação (opcional)"
                                            className={CAMPO} />
                                    )}
                                </fieldset>
                            )}
                        </li>
                    );
                })}
            </ul>

            <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm p-4 space-y-4">
                {pedeNota && (
                    <div className="space-y-1.5">
                        {nf.sem ? (
                            <>
                                <label htmlFor="receber-nf-justificativa" className="block text-xs font-semibold text-slate-500">Justificativa da compra sem nota fiscal</label>
                                <input id="receber-nf-justificativa" type="text" value={nf.justificativa} maxLength={1000}
                                    onChange={e => setNf(p => ({ ...p, justificativa: e.target.value }))} className={CAMPO} />
                            </>
                        ) : (
                            <>
                                <label htmlFor="receber-nf" className="block text-xs font-semibold text-slate-500">Nota fiscal</label>
                                <input id="receber-nf" type="text" value={nf.numero} maxLength={60} placeholder="Número da nota fiscal"
                                    onChange={e => setNf(p => ({ ...p, numero: e.target.value }))} className={`${CAMPO} tabular-nums`} />
                                {pedido.nota_sugerida && nf.numero === pedido.nota_sugerida && (
                                    <p className="text-xs text-gray-600">Sugerida pela NF-e ligada ao pedido.</p>
                                )}
                            </>
                        )}
                        <label className="flex items-center gap-2 min-h-9 text-sm text-gray-800">
                            <input type="checkbox" checked={nf.sem} onChange={e => setNf(p => ({ ...p, sem: e.target.checked }))}
                                className="w-4 h-4 rounded text-blue-600" />
                            Sem nota fiscal
                        </label>
                    </div>
                )}
                <div className="space-y-1.5">
                    <span className="block text-xs font-semibold text-slate-500">Foto do comprovante de entrega (opcional)</span>
                    {foto ? (
                        <div className="flex items-center gap-3">
                            <span className="min-w-0 flex-1 text-sm text-gray-900 truncate">{foto.name}</span>
                            <button type="button" onClick={() => { setFoto(null); if (fotoRef.current) fotoRef.current.value = ''; }} title="Tirar a foto"
                                className="flex items-center justify-center h-9 w-9 rounded-[6px] text-gray-500 hover:bg-gray-100">
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                    ) : (
                        <button type="button" onClick={() => fotoRef.current?.click()}
                            className="w-full flex items-center justify-center gap-1.5 h-11 px-3 bg-white border border-dashed border-gray-300 text-gray-700 rounded-[6px] hover:bg-gray-50 font-medium text-[13px]">
                            <Camera className="w-4 h-4" /> Tirar foto
                        </button>
                    )}
                    <input ref={fotoRef} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Foto do comprovante"
                        onChange={e => setFoto(e.target.files?.[0] ?? null)} />
                </div>
                <div className="space-y-1.5">
                    <label htmlFor="receber-notas" className="block text-xs font-semibold text-slate-500">Observação (opcional)</label>
                    <textarea id="receber-notas" rows={2} value={notas} onChange={e => setNotas(e.target.value)} maxLength={2000}
                        className="w-full px-3 py-2 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-900 placeholder:text-gray-400 resize-none enabled:hover:border-gray-400" />
                </div>
            </div>

            {erro && <p role="alert" className="text-sm font-medium text-red-700 bg-red-50 rounded-[6px] px-3 py-2">{erro}</p>}

            <div className="space-y-2">
                {previa && (
                    <p className="text-sm text-gray-700">
                        Vai ficar como <span className={`font-normal ${COR_DA_PREVIA[previa]}`}>{previa === 'Parcial' ? 'recebimento parcial' : previa.toLowerCase()}</span>.
                    </p>
                )}
                <span className="block" title={motivosUnicos.length > 0 ? motivosUnicos.join('\n') : (salvando ? 'Registrando…' : undefined)}>
                    <button type="button" onClick={confirmar} disabled={!previa || salvando || motivosUnicos.length > 0}
                        className="w-full flex items-center justify-center gap-2 h-11 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-sm active:scale-[0.99] transition-all disabled:opacity-50 disabled:pointer-events-none">
                        {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
                        {previa ? rotuloDoConfirmar(previa) : 'Confirmar recebimento'}
                    </button>
                </span>
                {motivosUnicos.map(m => <p key={m} className="text-xs text-red-700">{m}</p>)}
            </div>

            {/* Computador: a ficha num painel lateral IRMÃO do modal (portal em body, acima do z-70 dele). */}
            {semCabecalho && typeof document !== 'undefined' && createPortal(
                <Sheet open={fichaAtual !== null} onClose={fecharFicha} size="lg" zIndex={80}>
                    {fichaAtual && (
                        <>
                            <SheetHeader onClose={fecharFicha}>
                                <SheetTitle>{fichaAtual.titulo}</SheetTitle>
                                <SheetDescription>{fichaAtual.subtitulo}</SheetDescription>
                            </SheetHeader>
                            <SheetPanel className="p-6 bg-gray-50/60">{fichaAtual.corpo}</SheetPanel>
                            <SheetFooter>{botaoConcluir}</SheetFooter>
                        </>
                    )}
                </Sheet>,
                document.body,
            )}
        </div>
    );
};

export default ConferenciaForm;
