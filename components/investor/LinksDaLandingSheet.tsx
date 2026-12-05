import React from 'react';
import { AlertCircle, Ban, Copy, Loader2, MessageCircle, RefreshCw } from 'lucide-react';
import { Sheet, SheetDescription, SheetHeader, SheetPanel, SheetTitle } from '../ui/sheet';
import { StandardTable, type StandardTableColumn } from '../ui/StandardTable';
import ActionIconButton from '../ui/ActionIconButton';
import { useConfirm } from '../ui/confirm';
import { landingService, type LinkDaLanding } from '../../services/landingDaOportunidadeService';
import { partesDasAberturas, urlDaLanding } from '../../utils/landingDaOportunidade';
import { linkWhatsApp, numeroDoWhatsApp } from '../../utils/linkWhatsApp';

const CAMPO = 'w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 enabled:hover:border-gray-400';
const DIAS_90 = 90 * 864e5;

type Situacao = 'Ativo' | 'Desligado' | 'Vencido';
const situacaoDe = (l: LinkDaLanding): Situacao => (!l.ativo ? 'Desligado' : new Date(l.expira_em).getTime() <= Date.now() ? 'Vencido' : 'Ativo');
const COR_DA_SITUACAO: Record<Situacao, string> = { Ativo: 'text-emerald-700', Desligado: 'text-slate-600', Vencido: 'text-amber-700' };
const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');

// Cabem sem rolar para o lado no Sheet 2xl (624 px úteis): 170+124+156 = 450 + 170 das ações. Telefone fica sob o
// nome e a validade sob a situação (decisão do usuário 05/12: juntar colunas em vez de janela 4xl).
const COLUNAS: StandardTableColumn[] = [
    { key: 'nome', label: 'Para quem', width: 170 },
    { key: 'situacao', label: 'Situação', width: 124 },
    { key: 'aberturas', label: 'Aberturas', width: 156 },
];

/** Botão-ícone desligado não mostra o `title`: o motivo vai também no invólucro (guia §9.2). */
const Acao: React.FC<React.ComponentProps<typeof ActionIconButton> & { motivo?: string | null }> = ({ motivo, title, ...p }) => (
    <span className="inline-flex" title={motivo ?? undefined}>
        <ActionIconButton {...p} aria-label={title} title={motivo ?? title} disabled={!!motivo || p.disabled} />
    </span>
);

/**
 * LINKS DA APRESENTAÇÃO (landing da oportunidade, E1 — docs/planos/2026-12-04-oportunidade-landing-design.md, D12):
 * um link por pessoa, válido 90 dias. O gestor copia ou manda pelo WhatsApp; renovar dá mais 90 dias; desligar faz o
 * endereço mostrar "link indisponível". A organização do link é a da oportunidade (o banco decide). E4: cada link mostra
 * quantas vezes abriu e quando (aberturas de quem é da organização não são gravadas — fn_landing_get).
 */
const LinksDaLandingSheet: React.FC<{ open: boolean; onClose: () => void; opportunityId: string; tituloDaOportunidade: string }> = ({ open, onClose, opportunityId, tituloDaOportunidade }) => {
    const confirm = useConfirm();
    const [links, setLinks] = React.useState<LinkDaLanding[]>([]);
    const [carregando, setCarregando] = React.useState(false);
    const [nome, setNome] = React.useState('');
    const [telefone, setTelefone] = React.useState('');
    const [criando, setCriando] = React.useState(false);
    const [ocupado, setOcupado] = React.useState<string | null>(null);
    const [erro, setErro] = React.useState<string | null>(null);
    const [aviso, setAviso] = React.useState<string | null>(null);

    React.useEffect(() => {
        if (!open) return;
        let vivo = true;
        setErro(null); setAviso(null); setCarregando(true);
        landingService.listarLinks(opportunityId)
            .then(l => { if (vivo) setLinks(l); })
            .catch(e => { if (vivo) setErro(`Não foi possível ler os links: ${(e as Error).message}`); })
            .finally(() => { if (vivo) setCarregando(false); });
        return () => { vivo = false; };
    }, [open, opportunityId]);

    const motivoDeCriar = !nome.trim() ? 'Informe para quem é o link.' : criando ? 'Criando o link…' : null;
    const trocar = (l: LinkDaLanding) => setLinks(ls => ls.map(x => (x.id === l.id ? l : x)));

    const criar = async (e: React.FormEvent) => {
        e.preventDefault();
        if (motivoDeCriar) return;
        setCriando(true); setErro(null); setAviso(null);
        try {
            const novo = await landingService.criarLink(opportunityId, { nome: nome.trim(), telefone: telefone.trim() || null });
            setLinks(ls => [novo, ...ls]);
            setNome(''); setTelefone('');
            setAviso(`Link criado para ${novo.nome}. Copie ou mande pelo WhatsApp na lista abaixo.`);
        } catch (err) {
            setErro(`Não foi possível criar o link: ${(err as Error).message}`);
        } finally {
            setCriando(false);
        }
    };

    const copiar = async (l: LinkDaLanding) => {
        try {
            await navigator.clipboard.writeText(urlDaLanding(l.token));
            setAviso(`Link de ${l.nome} copiado.`);
        } catch {
            setErro('O navegador não deixou copiar. Abra a apresentação e copie o endereço da barra.');
        }
    };

    const executar = async (l: LinkDaLanding, acao: () => Promise<void>, depois: LinkDaLanding, texto: string) => {
        setOcupado(l.id); setErro(null); setAviso(null);
        try {
            await acao();
            trocar(depois);
            setAviso(texto);
        } catch (err) {
            setErro((err as Error).message);
        } finally {
            setOcupado(null);
        }
    };

    const desligar = async (l: LinkDaLanding) => {
        const ok = await confirm({
            title: 'Desligar o link?',
            message: `${l.nome} deixa de abrir a apresentação; quem tiver o endereço vê "link indisponível". Os interesses já registrados ficam.`,
            confirmLabel: 'Desligar link',
            variant: 'danger',
        });
        if (!ok) return;
        await executar(l, () => landingService.desligarLink(l.id), { ...l, ativo: false }, `Link de ${l.nome} desligado.`);
    };

    const renovar = (l: LinkDaLanding) =>
        executar(l, () => landingService.renovarLink(l.id), { ...l, expira_em: new Date(Date.now() + DIAS_90).toISOString() }, `Link de ${l.nome} vale por mais 90 dias.`);

    return (
        <Sheet open={open} onClose={onClose} size="2xl">
            <SheetHeader onClose={onClose}>
                <SheetTitle>Links da apresentação</SheetTitle>
                <SheetDescription>Um link por pessoa para a apresentação de "{tituloDaOportunidade}". Vale 90 dias e pode ser desligado. Aberturas de quem é da sua organização não contam.</SheetDescription>
            </SheetHeader>
            <SheetPanel className="px-6 py-5 space-y-5">
                <form onSubmit={criar} className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end">
                    <div className="space-y-1.5">
                        <label htmlFor="landing-link-nome" className="text-xs font-semibold text-slate-500">Nome</label>
                        <input id="landing-link-nome" className={CAMPO} value={nome} onChange={e => setNome(e.target.value)} maxLength={200} placeholder="Para quem é o link" />
                    </div>
                    <div className="space-y-1.5">
                        <label htmlFor="landing-link-telefone" className="text-xs font-semibold text-slate-500">Telefone (opcional)</label>
                        <input id="landing-link-telefone" className={CAMPO} value={telefone} onChange={e => setTelefone(e.target.value)} type="tel" maxLength={40} placeholder="(00) 00000-0000" />
                    </div>
                    <span className="inline-flex" title={motivoDeCriar ?? undefined}>
                        <button type="submit" disabled={!!motivoDeCriar} title={motivoDeCriar ?? undefined}
                            className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] disabled:opacity-50 disabled:cursor-not-allowed">
                            {criando && <Loader2 className="w-[15px] h-[15px] animate-spin" />}
                            Criar link
                        </button>
                    </span>
                </form>

                {erro && (
                    <div role="alert" className="flex items-start gap-2 rounded-[10px] bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
                        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> {erro}
                    </div>
                )}
                {aviso && <p role="status" className="text-sm text-emerald-700">{aviso}</p>}

                <StandardTable<LinkDaLanding>
                    columns={COLUNAS}
                    storageKey="oportunidade-landing-links"
                    rows={links}
                    rowKey={l => l.id}
                    dense
                    loading={carregando}
                    searchText={l => `${l.nome} ${l.telefone ?? ''}`}
                    searchPlaceholder="Buscar por nome ou telefone"
                    sortValue={(k, l) => (k === 'situacao' ? situacaoDe(l) : k === 'aberturas' ? l.aberturas : l.nome)}
                    renderCell={(k, l) => {
                        if (k === 'nome') return (
                            <div className="leading-tight">
                                <p className="text-slate-900">{l.nome}</p>
                                <p className="text-xs text-slate-600">{l.telefone || 'Sem telefone'}</p>
                            </div>
                        );
                        if (k === 'situacao') {
                            const s = situacaoDe(l);
                            return (
                                <div className="leading-tight">
                                    <p className={COR_DA_SITUACAO[s]}>{s}</p>
                                    <p className="text-xs text-slate-600">até {data(l.expira_em)}</p>
                                </div>
                            );
                        }
                        if (k === 'aberturas') {
                            const a = partesDasAberturas(l.aberturas, l.ultima_abertura);
                            return (
                                <div className="leading-tight">
                                    <p className={l.aberturas > 0 ? 'text-slate-900' : 'text-slate-600'}>{a.vezes}</p>
                                    {a.ultima && <p className="text-xs text-slate-600">{a.ultima}</p>}
                                </div>
                            );
                        }
                        return null;
                    }}
                    empty={{ title: 'Nenhum link ainda', subtitle: 'Crie o primeiro acima, com o nome de quem vai receber.' }}
                    actions={{
                        width: 170,
                        render: l => {
                            const s = situacaoDe(l);
                            const fora = s === 'Desligado' ? 'Link desligado.' : s === 'Vencido' ? 'Link vencido: renove para mandar de novo.' : null;
                            const semTelefone = numeroDoWhatsApp(l.telefone) ? null : 'Sem telefone neste link: copie e mande por onde preferir.';
                            const busy = ocupado === l.id;
                            return (
                                <div className="flex items-center gap-1.5">
                                    <Acao kind="duplicate" title="Copiar link" icon={<Copy className="w-4 h-4" />} motivo={fora} onClick={() => void copiar(l)} />
                                    <Acao kind="share" title="Enviar pelo WhatsApp" icon={<MessageCircle className="w-4 h-4" />} motivo={fora ?? semTelefone}
                                        onClick={() => window.open(linkWhatsApp(l.telefone, `${tituloDaOportunidade}: ${urlDaLanding(l.token)}`), '_blank', 'noopener')} />
                                    <Acao kind="reschedule" title="Renovar 90 dias" icon={<RefreshCw className="w-4 h-4" />}
                                        motivo={s === 'Desligado' ? 'Link desligado não volta: crie um novo.' : busy ? 'Aguarde…' : null} onClick={() => void renovar(l)} />
                                    <Acao kind="delete" title="Desligar" icon={<Ban className="w-4 h-4" />}
                                        motivo={s === 'Desligado' ? 'Já desligado.' : busy ? 'Aguarde…' : null} onClick={() => void desligar(l)} />
                                </div>
                            );
                        },
                    }}
                />
            </SheetPanel>
        </Sheet>
    );
};

export default LinksDaLandingSheet;
