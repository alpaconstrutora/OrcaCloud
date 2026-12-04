import React from 'react';
import { AlertTriangle, Loader2, PackageX } from 'lucide-react';
import type { ItemControlado, NcDaQualidade } from '../../types/qualidadeSiac';
import type { NCEficacia } from '../../types/operational-control';
import { qualidadeSiacService } from '../../services/qualidadeSiacService';
import { orderService } from '../../services/orderService';
import { workOrderService } from '../../services/workOrderService';
import { errorMessage } from '../../hooks/useOrgContext';
import { useToast } from '../../hooks/useToast';
import { useStore } from '../../store/useStore';
import { temAcessoTotal } from '../../lib/acessoTotal';
import { vinculosDoUsuario } from '../../utils/modulosPermitidos';
import { motivoSemDecidirRetido, podeLiberarQualidade } from '../../utils/permissaoQualidadeSiac';
import Button from '../ui/Button';
import { useConfirm } from '../ui/confirm';
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetPanel, SheetTitle } from '../ui/sheet';
import StandardTable, { type StandardTableColumn } from '../ui/StandardTable';
import {
    CAMPO_TEXTO, DetalheDaNC, EFICACIA_LABELS, ROTULO, SEVERITY_CONFIG, STATUS_CONFIG,
    useTratamentoDaNC, type NcTratavel,
} from '../NaoConformidadeTratamento';

/**
 * Aba "Não conformidades" da Qualidade (SiAC, fase 3a — docs/planos/2026-11-25-qualidade-siac-pbqph.md,
 * "Fase 3a — desenho", e o plano da 3a, Task 7).
 *
 * Lista as NC das OEs e dos recebimentos das organizações cujo sistema da qualidade (SGQ) é um dos
 * `sgqs` (RPC `quality_ncs_do_sgq`, por SGQ: falha num não derruba os outros — a faixa diz qual não leu).
 *
 *  - **Retido aguardando decisão** fica ACIMA da tabela (guia §6.14), com "Decidir": Sheet com
 *    "Devolver" / "Aceitar com restrição" (restrição obrigatória). Desligado, com o motivo no `title`,
 *    sem `canReleaseQualitySystem` na organização DONA do material (a régua de `_qualidade_pode` na
 *    RPC `quality_decidir_retido`) ou sem ser membro da organização do pedido. A RPC é void e pode
 *    fechar o pedido 'Entregue' como 'Recebido': a tela relê o pedido antes e depois e, se fechou,
 *    aplica os efeitos de sempre (`orderService.aplicarEfeitosDoStatus` → services/pedidoStatusEfeitos.ts).
 *  - **NC de recebimento** é tratada aqui, num Sheet com o tratamento da fase 2
 *    (`NaoConformidadeTratamento`: causa, ação corretiva, eficácia, histórico — sem foto nesta fase).
 *  - **NC de OE** só leva à OE (Controle Operacional, aba "NCs"): continua sendo tratada só lá
 *    ("uma operação, um lugar").
 *
 * Organização (REGRA #5): nada aqui lê o topo — os SGQs vêm do módulo; a permissão de decidir é a da
 * organização dona do material e a do pedido (as do REGISTRO), nunca a do seletor.
 */

type NcLinha = NcDaQualidade & { /** SGQ cuja leitura trouxe a linha. */ sgq: string };

interface Props {
    /** Sistemas da qualidade cujas NCs a aba lista (o da organização do topo, ou cada um em "Todas"). */
    sgqs: string[];
    /** Lista controlada carregada — a organização DONA do material (onde a permissão de decidir vale). */
    itens: ItemControlado[];
    nomesDasOrgs: Record<string, string>;
}

const ROTULO_ORIGEM_NC: Record<NcDaQualidade['origem'], string> = { OE: 'OE', RECEBIMENTO: 'Recebimento' };

const ROTULO_DESTINO: Record<NonNullable<NcDaQualidade['destino']>, string> = {
    devolvido: 'Devolvido',
    retido: 'Retido aguardando decisão',
    aceito_restricao: 'Aceito com restrição',
};

const MOTIVO_SEM_RESTRICAO = 'Escreva a restrição para aceitar o material.';
const MOTIVO_GRAVANDO = 'Gravando a decisão…';

const fmtQtd = (n: number | null) => (n === null ? '—' : n.toLocaleString('pt-BR', { maximumFractionDigits: 4 }));
/** Quantidade abaixo de 2 concorda no singular ("1 de cimento passa"); 2 ou mais, no plural. */
const noSingular = (n: number | null) => n !== null && Math.abs(n) < 2;
const fmtData = (d: string | null) => (d ? new Date(d).toLocaleDateString('pt-BR') : '—');

const statusDaNc = (s: string) => (s in STATUS_CONFIG ? STATUS_CONFIG[s as keyof typeof STATUS_CONFIG] : { label: s, cls: 'text-gray-700' });
const eficaciaDaNc = (nc: Pick<NcDaQualidade, 'status' | 'eficacia'>) =>
    nc.status === 'closed' && nc.eficacia ? EFICACIA_LABELS[nc.eficacia as NCEficacia] ?? nc.eficacia : '—';

const COLUNAS_BASE: StandardTableColumn[] = [
    { key: 'origem', label: 'Origem', sortable: true, width: 130 },
    { key: 'descricao', label: 'Não conformidade', sortable: true, width: 300 },
    { key: 'item', label: 'Material ou serviço', sortable: true, width: 220 },
    { key: 'fornecedor', label: 'Fornecedor', sortable: true, width: 180 },
    { key: 'obra', label: 'Obra', sortable: true, width: 180 },
    { key: 'status', label: 'Status', sortable: true, width: 140 },
    { key: 'eficacia', label: 'Eficácia', sortable: true, width: 120 },
    { key: 'aberta', label: 'Aberta em', sortable: true, width: 120 },
];

export const NaoConformidades: React.FC<Props> = ({ sgqs, itens, nomesDasOrgs }) => {
    const confirm = useConfirm();
    const { showToast, localToast } = useToast();
    const organizations = useStore(s => s.organizations);
    const email = useStore(s => s.session?.user?.email ?? null);
    const navigateToFocus = useStore(s => s.navigateToFocus);

    const [ncs, setNcs] = React.useState<NcLinha[]>([]);
    const [erros, setErros] = React.useState<Record<string, string>>({});
    const [carregando, setCarregando] = React.useState(true);

    // ── Carga (por SGQ; a última pedida vence) ──
    const chave = sgqs.join(',');
    const seq = React.useRef(0);
    const carregar = React.useCallback(async (silencioso = false) => {
        const minha = ++seq.current;
        const lista = chave ? chave.split(',') : [];
        if (!silencioso) setCarregando(true);
        const resultados = await Promise.allSettled(lista.map(s => qualidadeSiacService.ncsDaQualidade(s)));
        if (minha !== seq.current) return;
        const vistas = new Set<string>();
        const linhas: NcLinha[] = [];
        const falhas: Record<string, string> = {};
        resultados.forEach((r, i) => {
            if (r.status === 'rejected') { falhas[lista[i]] = errorMessage(r.reason, 'erro desconhecido'); return; }
            for (const nc of r.value) {
                if (vistas.has(nc.id)) continue;
                vistas.add(nc.id);
                linhas.push({ ...nc, sgq: lista[i] });
            }
        });
        setNcs(linhas); setErros(falhas); setCarregando(false);
    }, [chave]);
    React.useEffect(() => { void carregar(); }, [carregar]);

    const retidos = React.useMemo(() => ncs.filter(n => n.origem === 'RECEBIMENTO' && n.destino === 'retido'), [ncs]);
    const variasOrgs = React.useMemo(() => new Set(ncs.map(n => n.organization_id)).size > 1, [ncs]);
    const nomeOrg = React.useCallback(
        (nc: Pick<NcDaQualidade, 'organization_id' | 'organizacao'>) =>
            (nc.organization_id ? nomesDasOrgs[nc.organization_id] : undefined) ?? nc.organizacao ?? 'Organização fora da lista',
        [nomesDasOrgs],
    );

    // ── Quem decide o retido: a régua de quality_decidir_retido ──
    const vinculos = React.useMemo(() => vinculosDoUsuario(organizations ?? [], email), [organizations, email]);
    const acessoTotal = temAcessoTotal(email);
    const motivoSemDecidir = React.useCallback((nc: NcLinha): string | null => {
        if (acessoTotal) return null;   // espelho de is_superadmin()
        if (!vinculos.some(v => v.org.id === nc.organization_id)) {
            return `Só quem é membro de ${nomeOrg(nc)} (a organização do pedido) decide este material.`;
        }
        // Organização DONA do material (a lista do SGQ); sem o item carregado, o SGQ que trouxe a linha.
        const orgDoMaterial = itens.find(i => i.id === nc.controlled_item_id)?.organization_id ?? nc.sgq;
        const membro = vinculos.find(v => v.org.id === orgDoMaterial)?.member;
        const pode = !!membro && podeLiberarQualidade({
            permissoes: membro.permissions as unknown as Record<string, unknown>, papel: membro.role ?? null, acessoTotal: false,
        });
        if (pode) return null;
        const nomeDoSgq = nomesDasOrgs[orgDoMaterial] ?? vinculos.find(v => v.org.id === orgDoMaterial)?.org.name ?? 'a organização do sistema da qualidade';
        return motivoSemDecidirRetido(nomeDoSgq);
    }, [acessoTotal, vinculos, itens, nomeOrg, nomesDasOrgs]);

    // ── Decidir o retido ──
    const [decidindo, setDecidindo] = React.useState<NcLinha | null>(null);
    const [restricao, setRestricao] = React.useState('');
    const [gravandoDecisao, setGravandoDecisao] = React.useState(false);

    const abrirDecisao = (nc: NcLinha) => { setDecidindo(nc); setRestricao(''); };
    const decisaoSuja = Boolean(decidindo) && restricao.trim() !== '';
    const fecharDecisao = async () => {
        if (decisaoSuja && !gravandoDecisao && !(await confirm({
            title: 'Sair sem decidir?', message: 'A restrição digitada será perdida.', variant: 'warning',
            confirmLabel: 'Sair e descartar', cancelLabel: 'Continuar decidindo',
        }))) return;
        setDecidindo(null);
    };

    const decidir = async (destino: 'devolvido' | 'aceito_restricao') => {
        const nc = decidindo;
        const qualityId = nc?.receipt_quality_id;
        if (!nc || !qualityId || gravandoDecisao) return;
        const texto = restricao.trim();
        if (destino === 'aceito_restricao' && !texto) return;
        const ok = await confirm(destino === 'devolvido'
            ? {
                title: 'Devolver o material?',
                message: `${fmtQtd(nc.quantidade_reprovada)} de ${nc.item_nome ?? 'material'} ${noSingular(nc.quantidade_reprovada) ? 'volta ao fornecedor e vira' : 'voltam ao fornecedor e viram'} saldo do pedido (se ele já fechou, nasce uma divergência pendente). A decisão não muda depois.`,
                variant: 'warning', confirmLabel: 'Devolver o material', cancelLabel: 'Voltar',
            }
            : {
                title: 'Aceitar com restrição?',
                message: `${fmtQtd(nc.quantidade_reprovada)} de ${nc.item_nome ?? 'material'} ${noSingular(nc.quantidade_reprovada) ? 'passa a contar como recebido' : 'passam a contar como recebidos'}, com a restrição registrada. A decisão não muda depois.`,
                variant: 'warning', confirmLabel: 'Aceitar o material', cancelLabel: 'Voltar',
            });
        if (!ok) return;
        setGravandoDecisao(true);
        try {
            // O status de ANTES: a RPC só fecha pedido 'Entregue'. Sem ele, nada de efeito (nunca em dobro).
            const antes = await qualidadeSiacService.pedidoDoLote(qualityId).catch(() => null);
            if (destino === 'devolvido') await qualidadeSiacService.decidirRetido(qualityId, 'devolvido');
            else await qualidadeSiacService.decidirRetido(qualityId, 'aceito_restricao', texto);
            setDecidindo(null);

            let aviso = destino === 'devolvido' ? 'Material devolvido.' : 'Material aceito com restrição.';
            // Falha depois da decisão gravada (não desfaz nada) — mas o aviso sai como erro, nunca verde.
            let tipo: 'success' | 'error' = 'success';
            const conferirEmCompras = 'confira em Compras os efeitos do pedido (aviso ao fornecedor, parcelas a pagar, processo).';
            try {
                const depois = await qualidadeSiacService.pedidoDoLote(qualityId);
                const doPedido = depois?.number ? ` ${depois.number}` : '';
                if (antes?.status === 'Entregue' && depois?.status === 'Recebido') {
                    const r = await orderService.aplicarEfeitosDoStatus(depois, 'Recebido');
                    aviso += ` O pedido${doPedido} passou a Recebido.`;
                    if (r.financeiro && 'falhou' in r.financeiro) {
                        aviso += ` Parcelas a pagar não geradas: ${r.financeiro.falhou}`;
                        tipo = 'error';
                    }
                } else if (!antes && depois?.status === 'Recebido') {
                    // Sem o status de antes não dá para saber se foi ESTA decisão que fechou o pedido: os
                    // efeitos não rodam (nunca em dobro) — e o usuário fica sabendo.
                    aviso += ` Não foi possível conferir o status do pedido${doPedido} antes da decisão: ${conferirEmCompras}`;
                    tipo = 'error';
                } else if (!depois) {
                    aviso += ` Não foi possível conferir o status do pedido: ${conferirEmCompras}`;
                    tipo = 'error';
                }
            } catch (e) {
                aviso += ` Não foi possível conferir o status do pedido (${errorMessage(e, 'erro desconhecido')}): ${conferirEmCompras}`;
                tipo = 'error';
            }
            showToast(aviso, tipo);
            await carregar(true);
        } catch (e) {
            showToast(`Não foi possível decidir: ${errorMessage(e, 'erro desconhecido')}`, 'error');
        } finally {
            setGravandoDecisao(false);
        }
    };

    // ── NC de recebimento: Sheet com o tratamento da fase 2 ──
    const [detalhe, setDetalhe] = React.useState<NcLinha | null>(null);
    const [ncCompleta, setNcCompleta] = React.useState<NcTratavel | null>(null);
    const [lendoNc, setLendoNc] = React.useState(false);
    const [erroNc, setErroNc] = React.useState<string | null>(null);

    const lerDetalhe = React.useCallback(async (nc: NcLinha, silencioso = false) => {
        if (!silencioso) { setLendoNc(true); setNcCompleta(null); }
        setErroNc(null);
        try {
            const lida = await workOrderService.lerNC(nc.id);
            if (!lida) setErroNc(`Só quem é membro de ${nomeOrg(nc)} (a organização do pedido) trata esta não conformidade.`);
            setNcCompleta(lida as unknown as NcTratavel | null);
        } catch (e) {
            setErroNc(errorMessage(e, 'erro desconhecido'));
        } finally {
            setLendoNc(false);
        }
    }, [nomeOrg]);

    const detalheRef = React.useRef<NcLinha | null>(null);
    detalheRef.current = detalhe;
    const tratamento = useTratamentoDaNC({
        workOrderId: null,
        onMudou: async () => {
            const aberto = detalheRef.current;
            await Promise.all([aberto ? lerDetalhe(aberto, true) : Promise.resolve(), carregar(true)]);
        },
        showToast,
        zIndex: 60,
    });

    const abrirLinha = (nc: NcLinha) => {
        if (nc.origem === 'OE') {
            if (nc.work_order_id) navigateToFocus('operacional', nc.work_order_id, 'QUALIDADE_NC');
            return;
        }
        setDetalhe(nc);
        void lerDetalhe(nc);
    };

    const colunas = React.useMemo<StandardTableColumn[]>(() => (variasOrgs
        ? [...COLUNAS_BASE.slice(0, 5), { key: 'org', label: 'Organização', sortable: true, width: 180 }, ...COLUNAS_BASE.slice(5)]
        : COLUNAS_BASE), [variasOrgs]);

    const sgqsComErro = Object.keys(erros);

    return (
        <div>
            {sgqsComErro.map(s => (
                <div key={s} className="flex flex-wrap items-center justify-between gap-3 bg-red-50 border border-red-100 rounded-[10px] px-4 py-3 mb-3 text-sm text-red-700">
                    <span>Não foi possível ler as não conformidades{sgqs.length > 1 ? ` de ${nomesDasOrgs[s] ?? 'Organização fora da lista'}` : ''}: {erros[s]}</span>
                    <button type="button" onClick={() => void carregar()} className="font-medium text-red-700 underline">Tentar de novo</button>
                </div>
            ))}

            {/* §6.14 — o que não é a lista fica ACIMA dela */}
            {retidos.length > 0 && (
                <section aria-label="Retido aguardando decisão" className="bg-white rounded-[10px] border border-gray-100 shadow-sm p-4 mb-3">
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
                        <PackageX className="w-4 h-4 text-amber-600" aria-hidden="true" /> Retido aguardando decisão
                    </h2>
                    <ul className="mt-3 divide-y divide-gray-100">
                        {retidos.map(nc => {
                            const motivo = motivoSemDecidir(nc);
                            return (
                                <li key={nc.id} className="flex flex-col md:flex-row md:items-center gap-3 py-3 first:pt-0 last:pb-0">
                                    <div className="min-w-0 flex-1 space-y-0.5 text-sm">
                                        <p className="font-medium text-gray-900">
                                            {nc.item_nome ?? 'Material'} · {fmtQtd(nc.quantidade_reprovada)} {nc.quantidade_reprovada === 1 ? 'reprovado' : 'reprovados'}
                                        </p>
                                        <p className="text-gray-700">
                                            {[nc.fornecedor, nc.obra, nc.pedido_numero ? `pedido ${nc.pedido_numero}` : null, variasOrgs ? nomeOrg(nc) : null]
                                                .filter(Boolean).join(' · ')}
                                        </p>
                                        <p className="text-gray-700 whitespace-pre-line">{nc.description}</p>
                                    </div>
                                    <span className="inline-flex shrink-0" title={motivo ?? 'Devolver ou aceitar com restrição'}>
                                        <Button size="sm" onClick={() => abrirDecisao(nc)} disabled={!!motivo}>Decidir</Button>
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            )}

            <StandardTable<NcLinha>
                storageKey="qualidade:ncs"
                columns={colunas}
                rows={ncs}
                rowKey={n => n.id}
                loading={carregando}
                searchText={n => `${ROTULO_ORIGEM_NC[n.origem]} ${n.description} ${n.item_nome ?? ''} ${n.fornecedor ?? ''} ${n.obra ?? ''} ${n.pedido_numero ?? ''} ${statusDaNc(n.status).label}`}
                searchPlaceholder="Buscar por não conformidade, material, serviço, fornecedor ou obra..."
                defaultSort={{ column: 'aberta', direction: 'desc' }}
                sortValue={(k, n) => {
                    switch (k) {
                        case 'origem': return ROTULO_ORIGEM_NC[n.origem];
                        case 'descricao': return n.description;
                        case 'item': return n.item_nome ?? '';
                        case 'fornecedor': return n.fornecedor ?? '';
                        case 'obra': return n.obra ?? '';
                        case 'org': return nomeOrg(n);
                        case 'status': return statusDaNc(n.status).label;
                        case 'eficacia': return eficaciaDaNc(n);
                        case 'aberta': return n.created_at;
                        default: return '';
                    }
                }}
                onRowClick={abrirLinha}
                rowLabel={n => `${n.description}. ${n.origem === 'OE' ? 'Abrir a OE no Controle Operacional' : 'Tratar a não conformidade'}`}
                renderCell={(k, n) => {
                    const texto = (t: string) => <span className="block truncate text-sm font-normal text-gray-700" title={t}>{t}</span>;
                    switch (k) {
                        case 'origem': return texto(ROTULO_ORIGEM_NC[n.origem]);
                        case 'descricao': return texto(n.description);
                        case 'item': return texto(n.item_nome ?? '—');
                        case 'fornecedor': return texto(n.fornecedor ?? '—');
                        case 'obra': return texto(n.obra ?? '—');
                        case 'org': return texto(nomeOrg(n));
                        case 'status': { const s = statusDaNc(n.status); return <span className={`text-sm font-normal ${s.cls}`}>{s.label}</span>; }
                        case 'eficacia': return texto(eficaciaDaNc(n));
                        case 'aberta': return texto(fmtData(n.created_at));
                        default: return null;
                    }
                }}
                empty={ncs.length > 0
                    ? { icon: <AlertTriangle className="w-12 h-12 text-gray-300 mx-auto mb-4" />, title: 'Nenhuma não conformidade com esta busca', subtitle: 'Mude a busca.' }
                    : {
                        icon: <AlertTriangle className="w-12 h-12 text-gray-300 mx-auto mb-4" />,
                        title: 'Nenhuma não conformidade',
                        subtitle: 'As não conformidades das OEs e dos recebimentos de material controlado aparecem aqui.',
                    }}
            />

            {/* Decidir o material retido */}
            <Sheet open={Boolean(decidindo)} onClose={() => setDecidindo(null)} size="lg" dirty={decisaoSuja && !gravandoDecisao}>
                {decidindo && (
                    <>
                        <SheetHeader onClose={fecharDecisao}>
                            <SheetTitle>Decidir o material retido</SheetTitle>
                            <SheetDescription>
                                {[decidindo.item_nome ?? 'Material', decidindo.pedido_numero ? `pedido ${decidindo.pedido_numero}` : null].filter(Boolean).join(' · ')}
                            </SheetDescription>
                        </SheetHeader>
                        <SheetPanel className="px-6 py-5 space-y-4">
                            <dl className="rounded-[10px] border border-slate-200 p-3 grid grid-cols-2 gap-x-6 gap-y-3">
                                <Dado rotulo="Quantidade retida" valor={fmtQtd(decidindo.quantidade_reprovada)} />
                                <Dado rotulo="Fornecedor" valor={decidindo.fornecedor ?? '—'} />
                                <Dado rotulo="Obra" valor={decidindo.obra ?? '—'} />
                                <Dado rotulo="Organização do pedido" valor={nomeOrg(decidindo)} />
                                <div className="col-span-2"><Dado rotulo="Problema" valor={decidindo.description} /></div>
                            </dl>
                            <p className="text-sm text-slate-600">
                                Devolver: a quantidade vira saldo do pedido (a reposição vem pelo mesmo pedido; se ele já fechou, nasce uma divergência pendente).
                                Aceitar com restrição: o material passa a contar como recebido, com a restrição registrada. A decisão é uma só e não muda depois.
                            </p>
                            <div className="space-y-1.5">
                                <label htmlFor="qualidade-restricao" className={ROTULO}>Restrição (obrigatória para aceitar)</label>
                                <textarea id="qualidade-restricao" value={restricao} onChange={e => setRestricao(e.target.value)} rows={3}
                                    placeholder="Ex.: usar só em contrapiso" className={CAMPO_TEXTO} />
                            </div>
                        </SheetPanel>
                        <SheetFooter>
                            <Button variant="secondary" onClick={fecharDecisao}>Cancelar</Button>
                            <span className="inline-flex" title={gravandoDecisao ? MOTIVO_GRAVANDO : undefined}>
                                <Button variant="danger" onClick={() => void decidir('devolvido')} disabled={gravandoDecisao}>Devolver</Button>
                            </span>
                            <span className="inline-flex" title={!restricao.trim() ? MOTIVO_SEM_RESTRICAO : (gravandoDecisao ? MOTIVO_GRAVANDO : undefined)}>
                                <Button onClick={() => void decidir('aceito_restricao')} disabled={!restricao.trim() || gravandoDecisao}>
                                    Aceitar com restrição
                                </Button>
                            </span>
                        </SheetFooter>
                    </>
                )}
            </Sheet>

            {/* NC de recebimento: o tratamento da fase 2 (os painéis dele são irmãos, por cima deste) */}
            <Sheet open={Boolean(detalhe)} onClose={() => setDetalhe(null)} size="lg">
                {detalhe && (
                    <>
                        <SheetHeader onClose={() => setDetalhe(null)}>
                            <SheetTitle>Não conformidade de recebimento</SheetTitle>
                            <SheetDescription>{detalhe.description}</SheetDescription>
                        </SheetHeader>
                        <SheetPanel className="px-6 py-5 space-y-4">
                            <dl className="rounded-[10px] border border-slate-200 p-3 grid grid-cols-2 gap-x-6 gap-y-3">
                                <Dado rotulo="Material" valor={detalhe.item_nome ?? '—'} />
                                <Dado rotulo="Fornecedor" valor={detalhe.fornecedor ?? '—'} />
                                <Dado rotulo="Obra" valor={detalhe.obra ?? '—'} />
                                <Dado rotulo="Pedido" valor={detalhe.pedido_numero ?? '—'} />
                                <Dado rotulo="Organização do pedido" valor={nomeOrg(detalhe)} />
                                <Dado rotulo="Quantidade reprovada" valor={fmtQtd(detalhe.quantidade_reprovada)} />
                                <Dado rotulo="Destino do lote" valor={detalhe.destino ? ROTULO_DESTINO[detalhe.destino] : '—'} />
                                {detalhe.restricao && <Dado rotulo="Restrição" valor={detalhe.restricao} />}
                            </dl>
                            {lendoNc ? (
                                <div className="text-center py-12"><Loader2 className="w-5 h-5 text-blue-600 animate-spin inline" /></div>
                            ) : erroNc ? (
                                <p className="text-sm text-red-700">{erroNc}</p>
                            ) : ncCompleta && (
                                <>
                                    <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-sm font-normal">
                                        {ncCompleta.severity in SEVERITY_CONFIG && (
                                            <span className={SEVERITY_CONFIG[ncCompleta.severity].cls}>{SEVERITY_CONFIG[ncCompleta.severity].label}</span>
                                        )}
                                        <span className={statusDaNc(ncCompleta.status).cls}>{statusDaNc(ncCompleta.status).label}</span>
                                        {ncCompleta.status === 'closed' && (
                                            <span className={ncCompleta.eficacia === 'eficaz' ? 'text-green-700' : 'text-amber-700'}>
                                                Eficácia {ncCompleta.eficacia === 'eficaz' ? 'verificada' : 'pendente'}
                                            </span>
                                        )}
                                    </div>
                                    <DetalheDaNC nc={ncCompleta} tratamento={tratamento} comFoto={false} />
                                </>
                            )}
                        </SheetPanel>
                    </>
                )}
            </Sheet>

            {tratamento.paineis}

            {/* §13 — sem ToastProvider (teste, render isolado) o aviso aparece aqui; nunca fica mudo. */}
            {localToast && (
                <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium ${localToast.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}`}>
                    {localToast.message}
                </div>
            )}
        </div>
    );
};

const Dado: React.FC<{ rotulo: string; valor: string }> = ({ rotulo, valor }) => (
    <div className="space-y-0.5 min-w-0">
        <dt className={ROTULO}>{rotulo}</dt>
        <dd className="text-sm text-slate-900 whitespace-pre-line break-words">{valor}</dd>
    </div>
);

export default NaoConformidades;
