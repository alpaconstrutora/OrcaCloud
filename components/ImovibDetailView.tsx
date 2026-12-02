import React, { useState, useEffect, useRef } from 'react';
import { ImovibStudy } from '../types';
import { imovibService } from '../services/imovibService';
import { ArrowLeft, Building2, Calculator, Loader2, AlertCircle, LineChart, Landmark, Pencil, FileBarChart, TrendingUp, History, Lock, Activity, SlidersHorizontal, LayoutGrid, Gavel, ClipboardCheck, Sigma } from 'lucide-react';
import ImovibPremisesForm from './ImovibPremisesForm';
import ImovibStaticViability from './ImovibStaticViability';
import ImovibDynamicForm from './ImovibDynamicForm';
import ImovibCashFlow from './ImovibCashFlow';
import ImovibExecutiveSummary from './ImovibExecutiveSummary';
import ImovibCapexForm from './ImovibCapexForm';
import ImovibReceitasForm from './ImovibReceitasForm';
import ImovibCapitalForm from './ImovibCapitalForm';
import ImovibSensitivityForm from './ImovibSensitivityForm';
import ImovibForm from './ImovibForm';
import ImovibVersoesTab from './ImovibVersoesTab';
import ImovibAcompanhamentoTab from './ImovibAcompanhamentoTab';
import ImovibComiteTab from './ImovibComiteTab';
import ImovibAuditoriaTab from './ImovibAuditoriaTab';
import ImovibFormulasTab from './ImovibFormulasTab';
import ImovibCalcularPeloAlvoSheet from './ImovibCalcularPeloAlvoSheet';
import ImovibParecerDaIaCard from './ImovibParecerDaIaCard';
import { useAuditoriaDoImovib } from '../hooks/useAuditoriaDoImovib';
import { contagemDaAuditoria, type AlvoDoAchado } from '../utils/imovibAuditoria';
import ImovibCongelarVersao from './ImovibCongelarVersao';
import ImovibFaixaEdicaoDeVersao from './ImovibFaixaEdicaoDeVersao';
import ImovibPreferenciasSheet from './ImovibPreferenciasSheet';
import { useConfirm } from './ui/confirm';
import { useStore } from '../store/useStore';
import { ErrorBoundary } from './ErrorBoundary';
import { useToast } from '../hooks/useToast';
import { useImovibPodeEditar, ImovibEdicaoProvider, travaDaEdicaoDeVersao, useImovibEhAdminDaOrg } from '../hooks/useImovibEdicao';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import type { ImovibSubAba, ImovibSubAbaDePremissas, ImovibSubAbaDeOrcamento, ImovibSubAbaDeCapital, ImovibSubAbaDeReceitas } from '../hooks/useImovibMath';
import { TabsBar, TabsBarItem } from './ui/TabsBar';

interface ImovibDetailViewProps {
    studyId: string;
    onBack: () => void;
}

type AbaDoEstudo = 'executive_summary' | 'auditoria' | 'formulas' | 'premises' | 'capex' | 'receitas' | 'capital' | 'risk_scenarios' | 'viability_static' | 'viability_dynamic' | 'versoes' | 'comite' | 'acompanhamento';

const ABAS_DO_ESTUDO: TabsBarItem<AbaDoEstudo>[] = [
    { id: 'executive_summary', label: 'Resumo Executivo', icon: <FileBarChart className="w-4 h-4" /> },
    // Plano 2026-12-01-imovib-auditoria-e-alvo: o que falta, o que está errado e o que destoa, num lugar só.
    { id: 'auditoria', label: 'Auditoria', icon: <ClipboardCheck className="w-4 h-4" /> },
    // Pedido de 02/12/2026: a conta de cada indicador, com as variáveis editáveis e o atalho para a tela de origem.
    { id: 'formulas', label: 'Fórmulas', icon: <Sigma className="w-4 h-4" /> },
    { id: 'premises', label: 'Premissas', icon: <Building2 className="w-4 h-4" /> },
    { id: 'capex', label: 'Orçamento (CAPEX)', icon: <Calculator className="w-4 h-4" /> },
    // "Receitas e Capital" virou duas abas (decisão D7 do plano 2026-11-11).
    // Espelho de vendas ganhou aba própria (plano 2026-11-20-imovib-espelho-aba-tabela-padrao): com 38+ unidades
    // a tabela empurrava Curva de vendas, Perfil de recebimento e Distrato para fora da vista.
    { id: 'receitas', label: 'Receitas', icon: <TrendingUp className="w-4 h-4" /> },
    { id: 'capital', label: 'Capital', icon: <Landmark className="w-4 h-4" /> },
    { id: 'risk_scenarios', label: 'Sensibilidade e Risco', icon: <AlertCircle className="w-4 h-4" /> },
    { id: 'viability_static', label: 'Estática', icon: <Calculator className="w-4 h-4" /> },
    { id: 'viability_dynamic', label: 'Dinâmica', icon: <LineChart className="w-4 h-4" /> },
    // Item 10.2 do plano 2026-11-11; desde 19/11 (plano 2026-11-19) a versão não publicada se edita e se exclui.
    { id: 'versoes', label: 'Versões', icon: <History className="w-4 h-4" /> },
    // Plano 2026-11-21-imovib-oportunidades-consolidacao, item 1.5: o comitê saiu da Oportunidade.
    { id: 'comite', label: 'Comitê', icon: <Gavel className="w-4 h-4" /> },
    // Item 10.4: só para estudo vinculado a empreendimento (o realizado vem dele).
    { id: 'acompanhamento', label: 'Acompanhamento', icon: <Activity className="w-4 h-4" /> },
];


const ImovibDetailView: React.FC<ImovibDetailViewProps> = ({ studyId, onBack }) => {
    const [study, setStudy] = useState<ImovibStudy | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const { showToast } = useToast();
    const [activeTab, setActiveTab] = useState<AbaDoEstudo>('executive_summary');
    // canEditImovib (plano 2026-10-12, item 4.6): sem a permissão na org DONA do
    // estudo, ele abre só para leitura. Antes dos returns antecipados (regra dos Hooks).
    const permissao = useImovibPodeEditar(study?.organization_id);
    // Versão em edição por OUTRA pessoa: estudo só leitura (plano 2026-11-19; o banco recusa igual).
    const meuUserId = useStore(s => s.session?.user?.id);
    const edicaoAberta = study?.edicao_versao ?? null;
    const edicao = travaDaEdicaoDeVersao(permissao, edicaoAberta, meuUserId);
    const souEuEditando = !!edicaoAberta && edicaoAberta.started_by === meuUserId;
    // Auditoria (plano 2026-12-01-imovib-auditoria-e-alvo): a conta segue o estudo em memória; as listas (riscos,
    // comparáveis, due diligence, Comercial) se editam em outras abas — relê ao voltar para a Auditoria ou o Resumo.
    const auditoria = useAuditoriaDoImovib(study);
    const contagemDaAuditoriaAtual = auditoria.achados ? contagemDaAuditoria(auditoria.achados) : null;
    // "Calcular pelo alvo" aberto pela Auditoria (botão do topo ou critério não atendido, que já vem preenchido).
    const [alvoDaAuditoria, setAlvoDaAuditoria] = useState<{ inicial?: AlvoDoAchado } | null>(null);
    const ehAdmin = useImovibEhAdminDaOrg(study?.organization_id);
    const [salvandoVersao, setSalvandoVersao] = useState(false);
    const confirm = useConfirm();
    // Editar nome/versão/classificação (item 5.1) — o mesmo drawer da criação.
    const [editando, setEditando] = useState(false);
    // Congelar versão (item 10.2): a aba Versões remonta depois para listar a nova.
    const [congelando, setCongelando] = useState(false);
    // Preferências do usuário (plano 2026-11-20-imovib-preferencias-estudo): não dependem de permissão no estudo.
    const [preferenciasAberto, setPreferenciasAberto] = useState(false);
    const [versoesKey, setVersoesKey] = useState(0);
    // Premissas › Identificação/Mercado guardam o formulário em estado local
    // (item 5.4, §25). O filho avisa aqui quando há edição pendente; toda saída
    // que desmontaria ou recarregaria aquele formulário passa por `podeSair`.
    const premissas = useUnsavedChanges();
    // Trocar a key remonta Premissas: é assim que "Sair e descartar" volta o
    // formulário ao que está gravado quando ele continua na tela (ex.: Editar).
    const [premissasKey, setPremissasKey] = useState(0);
    // Iniciar/salvar/descartar a edição de versão troca os números do estudo inteiro: os formulários das
    // abas guardam o valor do monte, então o conteúdo remonta DEPOIS da recarga (conferência de 19/11:
    // a Dinâmica seguiu mostrando a TMA da versão, e sair do campo a regravaria no estudo vivo).
    const [conteudoKey, setConteudoKey] = useState(0);
    const podeSair = async (): Promise<boolean> => {
        if (!premissas.dirty) return true;
        if (!(await premissas.confirmDiscard())) return false;
        premissas.markSaved();
        setPremissasKey(k => k + 1);
        return true;
    };
    // Sub-aba pedida por um aviso ou pela auditoria; `n` muda a cada pedido para reabrir
    // a mesma sub-aba depois de o usuário ter trocado (pendência da Fase 5).
    const [premissasSubAba, setPremissasSubAba] = useState<{ sub: ImovibSubAbaDePremissas; n: number } | null>(null);
    const [capexSubAba, setCapexSubAba] = useState<{ sub: ImovibSubAbaDeOrcamento; n: number } | null>(null);
    const [capitalSubAba, setCapitalSubAba] = useState<{ sub: ImovibSubAbaDeCapital; n: number } | null>(null);
    // Premissas: sem pedido (aba, recarga) volta ao normal (Identificação), sem reabrir um pedido antigo.
    // Orçamento e Capital guardam a última sub-aba no navegador: sem pedido, ficam nela.
    const pedirSubAba = (aba: AbaDoEstudo, subAba?: ImovibSubAba) => {
        const proximo = <T,>(sub: T) => (p: { sub: T; n: number } | null) => ({ sub, n: (p?.n ?? 0) + 1 });
        if (aba === 'premises') setPremissasSubAba(p => (subAba ? proximo(subAba as ImovibSubAbaDePremissas)(p) : null));
        else if (aba === 'capex' && subAba) setCapexSubAba(proximo(subAba as ImovibSubAbaDeOrcamento));
        else if (aba === 'capital' && subAba) setCapitalSubAba(proximo(subAba as ImovibSubAbaDeCapital));
        else if (aba === 'receitas' && subAba) setSubAbaReceitas(subAba as ImovibSubAbaDeReceitas);
    };
    // Sub-aba de Receitas: espelho de vendas ou curva/perfil/distrato. O aviso que aponta o "espelho" cai em Receitas.
    const [subAbaReceitas, setSubAbaReceitas] = useState<ImovibSubAbaDeReceitas>('preco');
    const irPara = async (destino: AbaDoEstudo | 'espelho', subAbaPedida?: ImovibSubAba) => {
        const aba: AbaDoEstudo = destino === 'espelho' ? 'receitas' : destino;
        const subAba: ImovibSubAba | undefined = destino === 'espelho' ? 'espelho' : subAbaPedida;
        if (aba === activeTab) {
            pedirSubAba(aba, subAba);
            return;
        }
        if (!(await podeSair())) return;
        pedirSubAba(aba, subAba);
        setActiveTab(aba);
    };
    const voltar = async () => {
        if (await podeSair()) onBack();
    };
    const abrirEdicao = async () => {
        if (await podeSair()) setEditando(true);
    };
    // Edição não salva em Premissas não entra na versão: pergunta antes, como as outras saídas.
    const abrirCongelar = async () => {
        if (await podeSair()) setCongelando(true);
    };
    // Edição de versão pelo estudo (plano 2026-11-19): salvar regrava a versão e devolve o estudo.
    const salvarNaVersao = async () => {
        if (!study || !(await podeSair())) return;
        setSalvandoVersao(true);
        try {
            await imovibService.salvarEdicaoDaVersao(study);
            showToast(`Versão «${study.edicao_versao?.version_label ?? ''}» atualizada. O estudo voltou ao que era antes da edição.`, 'success');
        } catch (err: any) {
            showToast(`Não foi possível salvar na versão: ${err?.message ?? err}`, 'error');
        } finally {
            setSalvandoVersao(false);
            setVersoesKey(k => k + 1);
            await loadStudyDetails(false);
            setConteudoKey(k => k + 1);
        }
    };
    const descartarEdicao = async () => {
        if (!study) return;
        const ok = await confirm({
            title: `Descartar a edição da versão «${study.edicao_versao?.version_label ?? ''}»?`,
            message: 'O estudo volta ao que era antes da edição; a versão não muda.',
            variant: 'danger', confirmLabel: 'Descartar',
        });
        if (!ok) return;
        try {
            await imovibService.descartarEdicaoDaVersao(study.id);
        } catch (err: any) {
            showToast(`Não foi possível descartar a edição: ${err?.message ?? err}`, 'error');
        } finally {
            premissas.markSaved();
            setPremissasKey(k => k + 1);
            setVersoesKey(k => k + 1);
            await loadStudyDetails(false);
            setConteudoKey(k => k + 1);
        }
    };

    useEffect(() => {
        loadStudyDetails(true);
    }, [studyId]);

    const loadStudyDetails = async (showGlobalLoader = false) => {
        try {
            if (showGlobalLoader) setLoading(true);
            const data = await imovibService.getStudyById(studyId, true);
            setStudy(data);
        } catch (err: any) {
            console.error('Error loading IMOVIB study:', err);
            // Carga inicial: sem estudo na tela, o erro ocupa o lugar dela.
            // Recarga depois de salvar: o estudo continua na tela e o erro vira
            // toast — trocar a tela inteira pelo erro descartaria o que está aberto.
            if (showGlobalLoader || !study) setError(`Erro ao carregar o estudo: ${err?.message ?? err}`);
            else showToast(`Erro ao atualizar os dados do estudo (os números na tela podem estar desatualizados): ${err?.message ?? err}`, 'error');
        } finally {
            if (showGlobalLoader) setLoading(false);
        }
    };

    // Voltar para a Auditoria ou o Resumo relê as listas (a primeira leitura é a do hook, ao abrir o estudo).
    const abaAnterior = useRef(activeTab);
    useEffect(() => {
        if (abaAnterior.current !== activeTab && (activeTab === 'auditoria' || activeTab === 'executive_summary')) auditoria.recarregar();
        abaAnterior.current = activeTab;
    }, [activeTab]); // eslint-disable-line react-hooks/exhaustive-deps
    const pedemAcao = contagemDaAuditoriaAtual ? contagemDaAuditoriaAtual.trava + contagemDaAuditoriaAtual.atencao : 0;
    const abasDoEstudo = ABAS_DO_ESTUDO
        .filter(a => a.id !== 'acompanhamento' || study?.estrutura?.origem === 'empreendimento')
        .map(a => (a.id === 'auditoria' && pedemAcao > 0
            ? {
                ...a, badge: pedemAcao, badgeTom: contagemDaAuditoriaAtual!.trava > 0 ? 'alerta' as const : undefined,
                badgeTitulo: `${contagemDaAuditoriaAtual!.trava} impedem a decisão, ${contagemDaAuditoriaAtual!.atencao} para conferir`,
            }
            : a));

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center p-12 bg-white rounded-[10px] border border-gray-100 shadow-sm">
                <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
                <p className="mt-4 text-gray-500 font-medium">Carregando dados do estudo...</p>
            </div>
        );
    }

    if (error || !study) {
        return (
            <div className="bg-red-50 text-red-600 p-6 rounded-[10px] flex items-center gap-3">
                <AlertCircle className="w-5 h-5 flex-shrink-0" />
                <p className="font-medium text-sm">{error || 'Estudo não encontrado.'}</p>
                <button onClick={onBack} className="ml-auto underline text-sm text-red-700">Voltar</button>
            </div>
        );
    }

    // Botão secundário compacto (§17): h-9, rounded-[6px], sentence case.
    const botaoSecundario = 'flex items-center gap-1.5 h-9 px-3.5 text-[13px] font-medium rounded-[6px] border transition-all disabled:opacity-50 disabled:cursor-not-allowed';

    return (
        <div className="space-y-6 pb-20 animate-in fade-in duration-300">
            {/* Cabeçalho (§20): título solto, fora de card; ações à direita. */}
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                    <button
                        onClick={voltar}
                        title="Voltar para a lista de estudos"
                        aria-label="Voltar para a lista de estudos"
                        className="p-2 hover:bg-gray-100 rounded-[6px] transition-colors text-gray-500 mt-0.5"
                    >
                        <ArrowLeft className="w-5 h-5" />
                    </button>
                    <div className="min-w-0">
                        <div className="flex items-baseline gap-2 flex-wrap">
                            <h1 className="text-3xl font-black text-gray-900 tracking-tight">{study.name}</h1>
                            <span className="text-sm text-gray-500">v{study.version}</span>
                        </div>
                        <p className="text-gray-400 text-sm mt-1.5 font-medium">
                            {[study.segment, study.sub_classification, study.phase].filter(Boolean).join(' • ') || 'Estudo de viabilidade'}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <button
                        type="button"
                        onClick={() => setPreferenciasAberto(true)}
                        title="Preferências do estudo de viabilidade (valem para você, em todos os estudos)"
                        className={`${botaoSecundario} text-slate-700 bg-white border-gray-200 hover:bg-gray-50`}
                    >
                        <SlidersHorizontal className="w-[15px] h-[15px]" />
                        Preferências
                    </button>
                    <button
                        type="button"
                        onClick={abrirEdicao}
                        disabled={!edicao.pode}
                        title={!edicao.pode ? edicao.motivo : 'Editar nome, versão e classificação do estudo'}
                        className={`${botaoSecundario} text-slate-700 bg-white border-gray-200 hover:bg-gray-50`}
                    >
                        <Pencil className="w-[15px] h-[15px]" />
                        Editar
                    </button>
                    <button
                        type="button"
                        onClick={abrirCongelar}
                        disabled={!edicao.pode || !!edicaoAberta}
                        title={!edicao.pode ? edicao.motivo
                            : edicaoAberta ? `Termine a edição da versão «${edicaoAberta.version_label}» antes de congelar outra.`
                            : 'Guardar o estudo como está, com os indicadores de agora (enquanto não for publicada, a versão pode ser editada e excluída na aba Versões)'}
                        className={`${botaoSecundario} text-slate-700 bg-white border-gray-200 hover:bg-gray-50`}
                    >
                        <Lock className="w-[15px] h-[15px]" />
                        Congelar versão
                    </button>
                </div>
            </div>

            {edicaoAberta && (souEuEditando || ehAdmin) && (
                <ImovibFaixaEdicaoDeVersao
                    edicao={edicaoAberta}
                    souEu={souEuEditando}
                    podeDescartar={souEuEditando || ehAdmin}
                    salvando={salvandoVersao}
                    onSalvar={() => void salvarNaVersao()}
                    onDescartar={() => void descartarEdicao()}
                />
            )}

            {!edicao.pode && (
                <div role="status" className="p-3 bg-amber-50 border border-amber-200 rounded-[10px] text-sm text-amber-800">
                    Somente leitura — {edicao.motivo}
                </div>
            )}

            {/* Abas (§19.1): TabsBar padrão — card branco, trilho cinza, quebra de linha
                em vez de rolagem lateral. O conteúdo rola com a página (antes ficava numa
                caixa h-[calc(100vh-14rem)] com rolagem própria dentro da página). */}
            <TabsBar<AbaDoEstudo> tabs={abasDoEstudo} value={activeTab} onChange={irPara} />

            <div key={conteudoKey}>
                  <ImovibEdicaoProvider value={edicao}>
                    {activeTab === 'executive_summary' && (
                        <ErrorBoundary>
                            <ImovibExecutiveSummary study={study} onIrPara={irPara} onDataChanged={() => loadStudyDetails(false)}
                                auditoria={{ contagem: contagemDaAuditoriaAtual, onAbrir: () => void irPara('auditoria') }}
                                referenciasDoAlvo={auditoria.referencias} />
                        </ErrorBoundary>
                    )}
                    {activeTab === 'auditoria' && (
                        <ErrorBoundary>
                            <div className="space-y-3">
                                {/* Entrega 2: parecer da IA ACIMA da fila (§6.14) */}
                                <ImovibParecerDaIaCard study={study} math={auditoria.math} achados={auditoria.achados} onGerado={() => void loadStudyDetails(false)} />
                                <ImovibAuditoriaTab achados={auditoria.achados} carregando={auditoria.carregando} onRecarregar={auditoria.recarregar} onIrPara={irPara}
                                    onCalcularPeloAlvo={alvo => setAlvoDaAuditoria({ inicial: alvo })} />
                                {alvoDaAuditoria && (
                                    <ImovibCalcularPeloAlvoSheet open onClose={() => setAlvoDaAuditoria(null)} study={study} inicial={alvoDaAuditoria.inicial}
                                        referencias={auditoria.referencias} onIrPara={irPara} />
                                )}
                            </div>
                        </ErrorBoundary>
                    )}
                    {activeTab === 'formulas' && (
                        <ErrorBoundary>
                            <ImovibFormulasTab study={study} onDataChanged={() => loadStudyDetails(false)} onIrPara={irPara} />
                        </ErrorBoundary>
                    )}
                    {activeTab === 'premises' && (
                        <ImovibPremisesForm
                            key={premissasKey}
                            study={study}
                            onDataChanged={loadStudyDetails}
                            subAba={premissasSubAba}
                            onDirtyChange={(d) => (d ? premissas.markDirty() : premissas.markSaved())}
                        />
                    )}
                    {activeTab === 'capex' && (
                        <ErrorBoundary>
                            <ImovibCapexForm study={study} onDataChanged={() => loadStudyDetails(false)} subAba={capexSubAba} onIrPara={irPara} />
                        </ErrorBoundary>
                    )}
                    {activeTab === 'receitas' && (
                        <ErrorBoundary>
                            <ImovibReceitasForm study={study} onDataChanged={() => loadStudyDetails(false)} subAba={subAbaReceitas} onSubAbaChange={setSubAbaReceitas} onAbrirPreferencias={() => setPreferenciasAberto(true)} />
                        </ErrorBoundary>
                    )}
                    {activeTab === 'capital' && (
                        <ErrorBoundary>
                            <ImovibCapitalForm study={study} onDataChanged={() => loadStudyDetails(false)} subAba={capitalSubAba} />
                        </ErrorBoundary>
                    )}
                    {activeTab === 'risk_scenarios' && (
                        <ErrorBoundary>
                            <ImovibSensitivityForm study={study} onDataChanged={loadStudyDetails} onIrPara={irPara} />
                        </ErrorBoundary>
                    )}
                    {activeTab === 'viability_static' && (
                        <ImovibStaticViability study={study} onIrPara={irPara} />
                    )}
                    {activeTab === 'versoes' && (
                        <ErrorBoundary>
                            <ImovibVersoesTab key={versoesKey} study={study} onEstudoMudou={() => { void loadStudyDetails(false).then(() => setConteudoKey(k => k + 1)); }} />
                        </ErrorBoundary>
                    )}
                    {activeTab === 'comite' && (
                        <ErrorBoundary>
                            <ImovibComiteTab study={study} onDataChanged={() => loadStudyDetails(false)} />
                        </ErrorBoundary>
                    )}
                    {activeTab === 'acompanhamento' && study.estrutura?.origem === 'empreendimento' && (
                        <ErrorBoundary>
                            <ImovibAcompanhamentoTab study={study} onDataChanged={() => loadStudyDetails(false)} />
                        </ErrorBoundary>
                    )}
                    {activeTab === 'viability_dynamic' && (
                        <ErrorBoundary>
                            <ImovibDynamicForm study={study} onDataChanged={() => loadStudyDetails(false)} onIrPara={irPara} />
                            <ImovibCashFlow study={study} onIrPara={irPara} />
                        </ErrorBoundary>
                    )}
                  </ImovibEdicaoProvider>
            </div>

            {preferenciasAberto && <ImovibPreferenciasSheet open onClose={() => setPreferenciasAberto(false)} />}

            <ImovibEdicaoProvider value={edicao}>
                <ImovibCongelarVersao
                    open={congelando}
                    study={study}
                    onClose={() => setCongelando(false)}
                    onCongelada={() => { setCongelando(false); setVersoesKey(k => k + 1); }}
                />
            </ImovibEdicaoProvider>

            {/* Salvo → recarrega o detalhe (cabeçalho e abas leem o estudo novo). */}
            <ImovibForm
                open={editando}
                study={study}
                onClose={() => setEditando(false)}
                onSaved={() => { setEditando(false); loadStudyDetails(false); }}
            />
        </div>
    );
};

export default ImovibDetailView;
