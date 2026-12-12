import React from 'react';
import {
    AlertTriangle, Building, CalendarClock, CheckCircle2, ChevronDown, ClipboardList, FileText, Home,
    Loader2, LogOut, Megaphone, MoreHorizontal, Package, ShieldCheck, Vote, Wallet, Wrench,
} from 'lucide-react';
import {
    KpiStrip, PortalCard, CardHeader, DetailField, TextLinkButton, fmtBRLCents, fmtDate, type KpiItem,
} from '../portal/PortalKit';
import {
    competencia,
} from '../client/CondominioTab';
import { usePersistedState } from '../ui/TableUtils';
import { supabase } from '../../lib/supabase';
import { AbaUnidadesDoSindico } from './PainelMoradoresDoSindico';
import PainelAvisosDoSindico from './PainelAvisosDoSindico';
import PainelChamadosDoSindico from './PainelChamadosDoSindico';
import PainelFinanceiroDoSindico from './PainelFinanceiroDoSindico';
import FichaDoCondominioSheet from './FichaDoCondominioSheet';
import PainelManutencaoDoSindico from './PainelManutencaoDoSindico';
import PainelEquipamentosDoSindico from './PainelEquipamentosDoSindico';
import PainelDocumentosDoSindico from './PainelDocumentosDoSindico';
import PainelAssembleiasDoSindico from './PainelAssembleiasDoSindico';
import { useSindicoPortal } from './useSindicoPortal';
import { sindicoPortalService, type IdentidadeDoSindico, type PortalSindico } from '../../services/sindicoPortalService';
import {
    SINDICO_PORTAL_TAB_IDS, SINDICO_PORTAL_TAB_LABELS, resolverAbaDoSindico, abasDoCelularSindico, type SindicoPortalTabId,
} from '../../utils/sindicoPortalTabs';
import { inadimplenciaDoPredio } from '../../utils/situacaoDaCota';
import { hojeEmBrasilia } from '../../utils/mandatoSindico';

/**
 * Portal do Síndico — /portal-sindico (link com token ou login por e-mail, que
 * entrega o mesmo token) e, em Portais › Portal do Condomínio, a administradora
 * abrindo o mesmo portal por clientId. Pedido de 25/10/2026: "nao faz o menor
 * sentido bloquear o portal do condominio na visão do app. Deve ter a mesma
 * funcionalidade da visão do sindico." — ela grava tudo o que o síndico grava
 * (o banco registra quem foi); só aprovar/devolver rateio fica com ele.
 *
 * Pedido de 20/10/2026: "Vamos implementar portal do sindico em [portais >
 * portal do condominio". Plano: docs/planos/2026-10-20-portal-do-sindico.md
 *
 * Casca própria, FORA do <Layout> (molde: components/training/TrainingPortal.tsx):
 * o síndico não é membro da organização. Tudo vem da RPC `sindico_portal_dados`,
 * que recorta pelos prédios onde ele é síndico com mandato vigente — trocar o
 * síndico na Ficha derruba este acesso sozinho, sem ninguém revogar.
 *
 * Os painéis de Avisos, Documentos, Prestação de contas, Manutenção e
 * Equipamentos são os MESMOS da aba Condomínio do Portal do Cliente (o payload
 * tem o mesmo formato); o que só o síndico vê entra por prop opcional.
 *
 * Financeiro (24/10/2026, docs/planos/2026-10-24-portal-sindico-financeiro.md):
 * o caixa do condomínio — resumo do mês, contas a pagar (lançar, pagar, editar,
 * cancelar, com login), contas a receber e a prestação de contas de antes.
 * Identidade: sky (o cartão do LoginGateway); conteúdo no PortalKit (§24).
 *
 * Assembleias (26/11/2026, docs/planos/2026-11-25-condominio-assembleias-votacoes.md,
 * fase B): o síndico cria, convoca e conduz a assembleia na MESMA tela do gestor, pela
 * porta dele (operacoesDoSindico), com o login dele — pelo link sozinho a aba só diz
 * por quê. A administradora no app conduz pela porta do gestor (operacoesDoGestor).
 */

interface Props {
    token?: string;
    clientId?: string;
    /** A administradora pelo app (por clientId): opera, com uma faixa dizendo isso. */
    comoAdministradora?: boolean;
    /** Só no login por e-mail ("Sair" no menu de conta). Pelo link não há sessão. */
    onLogout?: () => void;
    /** Dentro de outra tela (app): altura do contêiner, não da janela. */
    embutido?: boolean;
    /** Dentro da moldura "Ver no celular" (MobilePreviewFrame): a moldura desenha o
     *  entalhe por cima do topo, então o cabeçalho reserva a faixa da barra de status,
     *  como o aparelho faz pela área segura. */
    previa?: boolean;
}

const TAB_ICONS: Record<SindicoPortalTabId, React.ComponentType<{ className?: string }>> = {
    visao: Home,
    unidades: Building,
    chamados: ClipboardList,
    financeiro: Wallet,
    avisos: Megaphone,
    assembleias: Vote,
    documentos: FileText,
    manutencao: Wrench,
    equipamentos: Package,
};

type AvisoDoPortal = 'success' | 'error' | 'warning';

/**
 * Há sessão do Supabase neste navegador? O link do convite (/portal-sindico?token=…) monta
 * o portal SEM `onLogout` — a rota do link vem antes da sessão no App —, então o síndico já
 * logado que abre o link não seria "logado" só por `onLogout`. Quem decide se a sessão é
 * DO síndico é o banco (`sindico_sem_sessao`, traduzido na tela). Fix 1 da revisão da B2.
 */
function useSessaoAtiva(): boolean {
    const [ativa, setAtiva] = React.useState(false);
    React.useEffect(() => {
        let vivo = true;
        const auth = supabase.auth;
        auth.getSession()
            .then(({ data }) => { if (vivo) setAtiva(!!data.session); })
            .catch(() => { if (vivo) setAtiva(false); });
        const { data } = auth.onAuthStateChange((_evento, sessao) => { if (vivo) setAtiva(!!sessao); });
        return () => { vivo = false; data.subscription.unsubscribe(); };
    }, []);
    return ativa;
}

const iniciaisDe = (nome: string | undefined) =>
    (nome || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase()).join('') || '?';

/** Barra e folha "Mais" do celular — a régua é comum aos portais (utils/barraDoCelular). */
const ABAS_DO_CELULAR = abasDoCelularSindico();

const SindicoPortal: React.FC<Props> = ({ token, clientId, comoAdministradora = false, onLogout, embutido = false, previa = false }) => {
    const identidade = React.useMemo<IdentidadeDoSindico>(
        () => (token ? { token } : { clientId: clientId ?? '' }), [token, clientId]);
    const { dados, carregando, erro, recarregar } = useSindicoPortal(identidade);
    const sessaoAtiva = useSessaoAtiva();
    const [toast, setToast] = React.useState<{ message: string; type: AvisoDoPortal } | null>(null);
    const notify = React.useCallback((message: string, type: AvisoDoPortal = 'success') => {
        setToast({ message, type });
        setTimeout(() => setToast(null), 4500);
    }, []);
    const [abaSalva, setAba] = usePersistedState<string>('sindicoPortal:aba', 'visao');
    const aba = resolverAbaDoSindico(abaSalva);
    const [menuConta, setMenuConta] = React.useState(false);
    const menuRef = React.useRef<HTMLDivElement>(null);
    // Celular: a conta e as abas que não cabem na barra abrem em folha que sobe do pé.
    const [folhaConta, setFolhaConta] = React.useState(false);
    const [folhaMais, setFolhaMais] = React.useState(false);

    React.useEffect(() => {
        if (!menuConta) return;
        const fechar = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuConta(false);
        };
        document.addEventListener('mousedown', fechar);
        return () => document.removeEventListener('mousedown', fechar);
    }, [menuConta]);

    const multi = (dados?.condominios.length ?? 0) > 1;
    const titulo = !dados ? '' : multi ? `${dados.condominios.length} condomínios` : (dados.condominios[0]?.nome ?? '');

    const resolverComprovantes = React.useCallback(
        (rateioId: string) => sindicoPortalService.comprovantesDoRateio(identidade, rateioId), [identidade]);

    return (
        // `dvh`: no celular a barra do navegador entra e sai; com `h-screen` o pé da
        // barra inferior ficava atrás dela.
        <div className={`flex flex-col ${embutido ? 'h-full' : 'h-screen supports-[height:100dvh]:h-dvh'} bg-white overflow-hidden font-sans`}>
            {/* ══ Cabeçalho do CELULAR (plano 2026-11-29-portal-sindico-celular, F1) ══
                Molde do Portal do Cliente: o título é a seção aberta, o condomínio vai
                em cima, e o avatar abre a folha de conta. O do computador segue abaixo. */}
            <header className={`md:hidden shrink-0 bg-white border-b border-gray-100 ${previa ? 'pt-7' : 'pt-[env(safe-area-inset-top)]'}`}>
                <div className="h-14 px-4 flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                        {titulo && <p className="text-xs text-gray-500 truncate leading-tight">{titulo}</p>}
                        <h1 className="text-base font-semibold text-gray-900 truncate leading-tight">{SINDICO_PORTAL_TAB_LABELS[aba]}</h1>
                    </div>
                    {dados?.sindico && (
                        <button
                            type="button"
                            onClick={() => setFolhaConta(true)}
                            aria-label="Minha conta"
                            aria-haspopup="dialog"
                            className="w-11 h-11 flex items-center justify-center touch-manipulation"
                        >
                            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-600 text-sm font-semibold text-white">
                                {iniciaisDe(dados.sindico.nome)}
                            </span>
                        </button>
                    )}
                </div>
            </header>

            <header className="hidden md:flex h-16 border-b border-gray-100 bg-white items-center justify-between px-4 md:px-6 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="flex items-center gap-2 px-2.5 py-1 bg-sky-600 text-white rounded-lg text-xs font-semibold shrink-0">
                        <Building className="w-4 h-4" />
                        <span className="hidden sm:inline">Portal do Síndico</span>
                        <span className="sm:hidden">Síndico</span>
                    </div>
                    <h1 className="text-base font-bold text-gray-900 tracking-tight truncate">{titulo}</h1>
                </div>
                {dados?.sindico && (
                    <div className="relative" ref={menuRef}>
                        <button
                            type="button"
                            onClick={() => setMenuConta(o => !o)}
                            className="flex items-center gap-2 text-sm bg-gray-50 hover:bg-gray-100 px-2 md:px-3 py-1.5 rounded-full border border-gray-200 transition-colors"
                            aria-haspopup="menu"
                            aria-expanded={menuConta}
                        >
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-600 text-xs font-bold text-white">{iniciaisDe(dados.sindico.nome)}</span>
                            <span className="hidden md:inline font-semibold text-gray-600 max-w-[200px] truncate">{dados.sindico.nome}</span>
                            <ChevronDown className={`w-3.5 h-3.5 text-gray-400 transition-transform ${menuConta ? 'rotate-180' : ''}`} />
                        </button>
                        {menuConta && (
                            <div className="absolute right-0 top-full z-[1000] mt-2 w-[280px] overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-2xl" role="menu">
                                <div className="border-b border-gray-100 px-4 py-3">
                                    <div className="truncate text-sm font-bold text-gray-900">{dados.sindico.nome}</div>
                                    <div className="truncate text-xs text-gray-500">{dados.sindico.email || '—'}</div>
                                    <div className="text-xs text-gray-400 mt-1">Síndico</div>
                                </div>
                                {onLogout && (
                                    <div className="p-2">
                                        <button
                                            type="button"
                                            onClick={() => { setMenuConta(false); onLogout(); }}
                                            className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
                                            role="menuitem"
                                        >
                                            <LogOut className="h-4 w-4" />
                                            <span className="flex-1">Sair</span>
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </header>

            {comoAdministradora && (
                <div className="flex items-start gap-2 px-4 md:px-6 py-2 bg-sky-50 border-b border-sky-100 text-sm text-sky-800 shrink-0">
                    <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>Você está no portal do síndico como administradora: o que gravar aqui vale e fica registrado com o seu nome. Aprovar ou devolver rateio continua com o síndico.</span>
                </div>
            )}

            <div className="flex flex-1 overflow-hidden">
                <aside className="hidden md:flex w-64 border-r border-gray-100 bg-gray-50 p-4 flex-col gap-1.5 shrink-0">
                    {SINDICO_PORTAL_TAB_IDS.map(id => {
                        const Icon = TAB_ICONS[id];
                        const ativa = aba === id;
                        return (
                            <button
                                key={id}
                                type="button"
                                onClick={() => setAba(id)}
                                className={`flex items-center gap-3 w-full px-4 py-3 rounded-xl text-sm font-medium transition-all duration-150
                                    ${ativa ? 'bg-sky-50 border border-sky-100 text-sky-800 font-semibold' : 'text-gray-500 hover:text-gray-900 hover:bg-white'}`}
                            >
                                <Icon className="w-4 h-4" />
                                <span>{SINDICO_PORTAL_TAB_LABELS[id]}</span>
                            </button>
                        );
                    })}
                </aside>

                {/* Fora do <main> do <Layout>: gutter §20.2 reaplicado aqui. */}
                {/* `pb` fora do embutido: a barra do celular é `fixed` e cobre o fim da página. */}
                <main className={`flex-1 bg-[#F2F2F4] overflow-y-auto p-4 md:p-6 ${embutido ? '' : 'pb-[calc(6rem+env(safe-area-inset-bottom))]'} md:pb-6 relative`}>
                    {carregando ? (
                        <div className="min-h-[300px] flex items-center justify-center">
                            <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
                        </div>
                    ) : erro || !dados ? (
                        <div className="min-h-[400px] flex items-center justify-center">
                            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-8 max-w-md text-center">
                                <AlertTriangle className="w-9 h-9 text-amber-500 mx-auto mb-4" />
                                <h3 className="text-base font-semibold text-gray-900 mb-1.5">Acesso não disponível</h3>
                                <p className="text-sm text-gray-500 leading-relaxed">{erro || 'Não foi possível carregar o portal.'}</p>
                            </div>
                        </div>
                    ) : (
                        <div className="max-w-6xl mx-auto space-y-6">
                            {aba === 'visao' && (
                                <PainelVisaoGeral dados={dados} onIr={setAba} identidade={identidade}
                                    logado={!!onLogout || sessaoAtiva || comoAdministradora} notify={notify} onAlterado={recarregar} />
                            )}
                            {/* G6 (26/11/2026): sub-abas Unidades e cotas / Moradores (cadastrar, contato, encerrar, convidar). */}
                            {aba === 'unidades' && (
                                <AbaUnidadesDoSindico identidade={identidade} dados={dados}
                                    logado={!!onLogout || sessaoAtiva || comoAdministradora} notify={notify} onAlterado={recarregar} />
                            )}
                            {aba === 'chamados' && (
                                <PainelChamadosDoSindico identidade={identidade} chamados={dados.chamados ?? []} multi={multi}
                                    onAlterado={recarregar} notify={notify} />
                            )}
                            {aba === 'avisos' && (
                                <PainelAvisosDoSindico identidade={identidade} avisos={dados.avisos} condominios={dados.condominios}
                                    onAlterado={recarregar} notify={notify} />
                            )}
                            {aba === 'assembleias' && (
                                // O síndico conduz logado (modo 'sessao' no banco): entrada por e-mail e senha
                                // (`onLogout`) OU sessão ativa com o portal aberto pelo link. A administradora
                                // conduz aqui pela porta do gestor. `onAlterado`: o aviso da convocação e a ata
                                // aparecem em Avisos e Documentos sem recarregar a página.
                                <PainelAssembleiasDoSindico identidade={identidade} condominios={dados.condominios}
                                    logado={!!onLogout || sessaoAtiva} comoAdministradora={comoAdministradora}
                                    notify={notify} onAlterado={recarregar} />
                            )}
                            {aba === 'financeiro' && (
                                // Operar exige LOGIN — a mesma regra de Assembleias: entrada por e-mail e
                                // senha (`onLogout`) OU sessão ativa com o portal aberto pelo link do convite
                                // — ou a administradora pelo app; decidir rateio é só do síndico. Quem decide
                                // se a sessão é DO síndico é o banco (fn_sindico_operar).
                                <PainelFinanceiroDoSindico identidade={identidade} dados={dados} comoAdministradora={comoAdministradora}
                                    logado={!!onLogout || sessaoAtiva || comoAdministradora} notify={notify} onAlteradoPortal={recarregar}
                                    resolverComprovantes={resolverComprovantes} />
                            )}
                            {/* G5 (26/11/2026): o síndico envia, mostra/esconde e remove documentos. */}
                            {aba === 'documentos' && (
                                <PainelDocumentosDoSindico identidade={identidade} condominios={dados.condominios}
                                    logado={!!onLogout || sessaoAtiva || comoAdministradora} notify={notify} onAlterado={recarregar} />
                            )}
                            {/* G4 (26/11/2026): o síndico opera manutenção e equipamentos — mesma regra de login do Financeiro. */}
                            {aba === 'manutencao' && (
                                <PainelManutencaoDoSindico identidade={identidade} condominios={dados.condominios}
                                    logado={!!onLogout || sessaoAtiva || comoAdministradora} notify={notify} />
                            )}
                            {aba === 'equipamentos' && (
                                <PainelEquipamentosDoSindico identidade={identidade} condominios={dados.condominios}
                                    logado={!!onLogout || sessaoAtiva || comoAdministradora} notify={notify} />
                            )}
                        </div>
                    )}
                </main>
            </div>

            {/* Barra inferior no celular. `z-40`, ABAIXO dos painéis laterais
                (Sheet = z-50): no mesmo z-50 ela vinha depois no DOM e cobria o
                rodapé do painel — "Salvar" sumia no celular (print de 24/10).
                Embutida no app ela fica no pé do quadro, não da janela: sem ela
                a administradora no celular não saía da Visão geral (25/10). */}
            {/* Celular (F1, 11/12/2026): 4 abas + "Mais" pela régua comum aos portais. Antes eram
                as 9 numa faixa rolável, e a aba aberta podia ficar fora da vista. */}
            {(() => {
                const { barra, mais } = ABAS_DO_CELULAR;
                const maisAtivo = mais.includes(aba);
                const botao = 'relative flex flex-col items-center justify-center gap-1 flex-1 min-w-0 min-h-14 px-1 touch-manipulation [-webkit-tap-highlight-color:transparent] transition-colors';
                return (
                    <nav aria-label="Seções do portal"
                        className={`md:hidden ${embutido ? 'shrink-0' : 'fixed bottom-0 inset-x-0 z-40'} bg-white border-t border-gray-100 shadow-[0_-4px_24px_rgba(0,0,0,0.06)] pb-[env(safe-area-inset-bottom)]`}>
                        <div className="flex">
                            {barra.map(id => {
                                const Icon = TAB_ICONS[id];
                                const ativa = aba === id;
                                return (
                                    <button key={id} type="button" onClick={() => setAba(id)}
                                        aria-current={ativa ? 'page' : undefined}
                                        className={`${botao} ${ativa ? 'text-sky-700' : 'text-gray-500'}`}>
                                        {ativa && <span aria-hidden className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-sky-600 rounded-full" />}
                                        <Icon className="w-4 h-4" />
                                        <span className="text-[11px] font-medium leading-none whitespace-nowrap">{SINDICO_PORTAL_TAB_LABELS[id]}</span>
                                    </button>
                                );
                            })}
                            {/* Com uma aba do "Mais" aberta, o botão leva o nome dela: a barra
                                continua dizendo onde o síndico está. */}
                            <button type="button" onClick={() => setFolhaMais(true)}
                                aria-haspopup="dialog"
                                aria-current={maisAtivo ? 'page' : undefined}
                                className={`${botao} ${maisAtivo ? 'text-sky-700' : 'text-gray-500'}`}>
                                {maisAtivo && <span aria-hidden className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-sky-600 rounded-full" />}
                                {maisAtivo ? React.createElement(TAB_ICONS[aba], { className: 'w-4 h-4' }) : <MoreHorizontal className="w-4 h-4" />}
                                <span className="text-[11px] font-medium leading-none whitespace-nowrap max-w-full truncate">
                                    {maisAtivo ? SINDICO_PORTAL_TAB_LABELS[aba] : 'Mais'}
                                </span>
                            </button>
                        </div>
                    </nav>
                );
            })()}

            {/* Folha "Mais" — as abas que não couberam na barra (só celular). */}
            {folhaMais && (
                <div className="md:hidden fixed inset-0 z-[200]" onClick={() => setFolhaMais(false)}>
                    <div className="absolute inset-0 bg-black/40 animate-in fade-in duration-200" />
                    <div role="dialog" aria-label="Mais seções"
                        className="absolute bottom-0 inset-x-0 bg-white rounded-t-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] animate-in slide-in-from-bottom-4 duration-200"
                        onClick={e => e.stopPropagation()}>
                        <div className="w-10 h-1.5 bg-gray-200 rounded-full mx-auto mb-3" />
                        <p className="text-sm font-semibold text-gray-900 mb-3 px-1">Mais seções</p>
                        <div className="space-y-1">
                            {ABAS_DO_CELULAR.mais.map(id => {
                                const Icon = TAB_ICONS[id];
                                const ativa = aba === id;
                                return (
                                    <button key={id} type="button"
                                        aria-current={ativa ? 'page' : undefined}
                                        onClick={() => { setAba(id); setFolhaMais(false); }}
                                        className={`w-full flex items-center gap-3 min-h-12 px-3 rounded-[10px] text-sm font-medium touch-manipulation ${
                                            ativa ? 'bg-sky-50 text-sky-800' : 'text-gray-700 active:bg-gray-50'}`}>
                                        <Icon className={`w-4 h-4 ${ativa ? 'text-sky-700' : 'text-gray-400'}`} />
                                        <span className="flex-1 text-left">{SINDICO_PORTAL_TAB_LABELS[id]}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}

            {/* Folha de conta do celular — o que o menu do computador mostra, sem popover de 280px. */}
            {folhaConta && dados?.sindico && (
                <div className="md:hidden fixed inset-0 z-[200]" onClick={() => setFolhaConta(false)}>
                    <div className="absolute inset-0 bg-black/40 animate-in fade-in duration-200" />
                    <div role="dialog" aria-label="Minha conta"
                        className="absolute bottom-0 inset-x-0 bg-white rounded-t-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] animate-in slide-in-from-bottom-4 duration-200"
                        onClick={e => e.stopPropagation()}>
                        <div className="w-10 h-1.5 bg-gray-200 rounded-full mx-auto mb-4" />
                        <div className={`flex items-center gap-3 px-1 ${onLogout ? 'pb-4 border-b border-gray-100' : ''}`}>
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-600 text-sm font-semibold text-white">
                                {iniciaisDe(dados.sindico.nome)}
                            </span>
                            <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-gray-900">{dados.sindico.nome}</p>
                                <p className="truncate text-xs text-gray-500">{dados.sindico.email || '—'}</p>
                                <p className="text-xs text-gray-500">Síndico</p>
                            </div>
                        </div>
                        {onLogout && (
                            <div className="pt-2">
                                <button type="button" onClick={() => { setFolhaConta(false); onLogout(); }}
                                    className="w-full flex items-center gap-3 min-h-11 px-3 rounded-[10px] text-sm text-red-600 active:bg-red-50">
                                    <LogOut className="w-4 h-4" /> Sair
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {toast && (
                // No TOPO: embaixo ele cobria o botão principal do painel lateral
                // aberto em seguida (Financeiro, 24/10/2026). No celular, de borda a
                // borda com 16px de respiro (mensagem longa não passa da tela) e abaixo
                // do cabeçalho, contando a área segura.
                <div className={`fixed top-[calc(4.5rem+env(safe-area-inset-top))] left-4 right-4 md:top-20 md:left-auto md:right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium ${
                    toast.type === 'success' ? 'bg-emerald-600 text-white'
                        : toast.type === 'warning' ? 'bg-amber-600 text-white' : 'bg-red-600 text-white'
                }`}>
                    {toast.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                    {toast.message}
                </div>
            )}
        </div>
    );
};

// ── Visão geral ─────────────────────────────────────────────────────────────
const PainelVisaoGeral: React.FC<{
    dados: PortalSindico; onIr: (aba: SindicoPortalTabId) => void;
    /** G7 (26/11/2026): "Editar ficha" no cartão do condomínio. */
    identidade: IdentidadeDoSindico; logado: boolean;
    notify: (m: string, t?: 'success' | 'error') => void; onAlterado: () => void;
}> = ({ dados, onIr, identidade, logado, notify, onAlterado }) => {
    const [editandoFicha, setEditandoFicha] = React.useState<PortalSindico['condominios'][number] | null>(null);
    const hoje = hojeEmBrasilia();
    const ocupadas = dados.unidades.filter(u => u.ocupacoes.length > 0).length;
    const atraso = inadimplenciaDoPredio(dados.rateios, hoje);
    const avisosVigentes = dados.avisos.filter(a => a.vigente).length;
    const chamadosAbertos = (dados.chamados ?? []).filter(c => c.status !== 'Resolvido' && c.status !== 'Cancelado').length;
    const ultimo = [...dados.rateios].filter(r => r.status === 'FECHADO').sort((a, b) => b.competencia.localeCompare(a.competencia))[0];

    const kpis: KpiItem[] = [
        { label: 'Unidades', value: String(dados.unidades.length), hint: `${ocupadas} com ocupante`, onClick: () => onIr('unidades') },
        { label: 'Em atraso', value: fmtBRLCents(atraso.valor), hint: atraso.unidades === 0 ? 'Nenhuma unidade' : `${atraso.unidades} ${atraso.unidades === 1 ? 'unidade' : 'unidades'}`, onClick: () => onIr('unidades') },
        { label: 'Chamados em aberto', value: String(chamadosAbertos), onClick: () => onIr('chamados') },
        { label: 'Último rateio fechado', value: ultimo ? fmtBRLCents(Number(ultimo.totalRateado) || 0) : '—', hint: ultimo ? competencia(ultimo.competencia) : 'Nenhum fechado', onClick: () => onIr('financeiro') },
        { label: 'Avisos vigentes', value: String(avisosVigentes), onClick: () => onIr('avisos') },
    ];

    return (
        <>
            <KpiStrip items={kpis} />
            {dados.condominios.map(c => (
                <PortalCard key={c.id}>
                    <CardHeader title={c.nome} subtitle={c.codigo ? `Código ${c.codigo}` : undefined}
                        right={<TextLinkButton onClick={() => setEditandoFicha(c)}>Editar ficha</TextLinkButton>} />
                    {/* Colunas pela largura do CARTÃO: ao lado do menu, a 768, 2 colunas partiam "Condomínio Bella /
                        Vista" e o mandato em duas linhas (08/12/2026). */}
                    <div className="@container"><div className="px-5 pb-4 grid @xl:grid-cols-2 gap-x-10">
                        <div>
                            <DetailField label="Razão social">{c.razaoSocial || '—'}</DetailField>
                            <DetailField label="CNPJ">{c.cnpj || '—'}</DetailField>
                            <DetailField label="Cidade">{c.cidade || '—'}</DetailField>
                        </div>
                        <div>
                            <DetailField label="Seu mandato">
                                {c.mandatoInicio || c.mandatoFim
                                    ? `${c.mandatoInicio ? fmtDate(c.mandatoInicio) : 'sem início'} a ${c.mandatoFim ? fmtDate(c.mandatoFim) : 'sem prazo'}`
                                    : 'Sem prazo definido'}
                            </DetailField>
                            <DetailField label="Unidades">{dados.unidades.filter(u => u.condominioId === c.id).length}</DetailField>
                        </div>
                    </div></div>
                </PortalCard>
            ))}
            {/* Lado a lado só com 672px de área (a 768 cada um ficava com ~220px). */}
            <div className="@container"><div className="grid @2xl:grid-cols-2 gap-6">
                <PortalCard>
                    <CardHeader title="Avisos recentes" right={<Megaphone className="w-4 h-4 text-gray-300" />} />
                    <ul className="px-5 pb-4 space-y-2">
                        {dados.avisos.slice(0, 4).map(a => (
                            <li key={a.id} className="text-sm">
                                <span className="text-[#1F2430]">{a.titulo}</span>
                                <span className="block text-xs text-gray-400">
                                    {a.publicadoEm ? fmtDate(a.publicadoEm) : ''}{a.vigente ? '' : ' · encerrado'} · {a.leituras} {a.leituras === 1 ? 'leitura' : 'leituras'}
                                </span>
                            </li>
                        ))}
                        {dados.avisos.length === 0 && <li className="text-sm text-gray-400">Nenhum aviso publicado.</li>}
                    </ul>
                </PortalCard>
                <PortalCard>
                    <CardHeader title="Próximas manutenções" right={<CalendarClock className="w-4 h-4 text-gray-300" />} />
                    <ul className="px-5 pb-4 space-y-2">
                        {dados.manutencao.filter(m => m.proximoVencimento).slice(0, 4).map(m => (
                            <li key={m.id} className="text-sm flex items-start justify-between gap-3">
                                <span className="text-[#1F2430]">{m.descricao}</span>
                                <span className="text-xs text-gray-500 whitespace-nowrap">{fmtDate(m.proximoVencimento)}</span>
                            </li>
                        ))}
                        {!dados.manutencao.some(m => m.proximoVencimento) && <li className="text-sm text-gray-400">Nenhuma manutenção programada.</li>}
                    </ul>
                </PortalCard>
            </div></div>
            <FichaDoCondominioSheet condominio={editandoFicha} identidade={identidade} logado={logado}
                onClose={() => setEditandoFicha(null)}
                onSalvo={m => { setEditandoFicha(null); notify(m); onAlterado(); }} />
        </>
    );
};

export default SindicoPortal;
