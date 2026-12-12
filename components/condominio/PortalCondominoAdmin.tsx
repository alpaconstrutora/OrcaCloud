// components/condominio/PortalCondominoAdmin.tsx
// Portais › Portal do Condomínio — o síndico e os moradores de cada prédio.
// Planos: docs/planos/2026-08-31-portal-condomino-visao-interna.md e
// docs/planos/2026-10-20-portal-do-sindico.md (card Síndico, 20/10/2026).
//
// POR QUE ESTA TELA EXISTE: para ver o que o morador vê era preciso gerar um
// link e abrir noutro navegador. Ela nasceu para o portal legado (rota por
// CAMINHO, resolvida em App.tsx antes do <Layout>) e sobreviveu à
// aposentadoria dele — a pergunta "o que essa pessoa enxerga do condomínio?"
// continua de pé, só mudou a superfície que responde.
//
// LISTA → DETALHE, não seletor. É o padrão dos outros portais — `InvestorModule`
// faz `InvestorList` → `InvestorDashboard` com barra de voltar — e o da própria
// lista de Condomínios em Comercial. O dropdown que existia aqui obrigava a
// escolher antes de ver qualquer coisa, e a primeira tela não dizia nada.
//
// ⚠️ A prévia é SOMENTE LEITURA, e isso não é limitação a contornar depois: o
// portal tem duas ações de escrita, e a aba Comunicação conta `leituras` por
// aviso. Sem o modo, só de abrir a prévia os avisos daquele morador seriam
// marcados como lidos — e o número que diz ao síndico se a comunicação chegou
// viraria ficção.
//
// MORADORES: não administra nada aqui — publicar aviso e documento segue na
// aba Comunicação, conceder e revogar acesso segue em Ocupações (onde a
// ocupação mora). Duas portas para o mesmo gesto é como nasce divergência.
//
// SÍNDICO (20/10/2026): o acesso dele ao Portal do Síndico nasce AQUI, e só
// aqui (`SindicoAcessoCard`): gerar/copiar link, convidar por e-mail, revogar e
// "Abrir o portal do síndico" (a administradora OPERA por ali desde 25/10/2026).
// Quem é o síndico continua sendo escolhido na Ficha.
//
// ⚠️ O NOME É HERANÇA. Havia um "Portal do Condômino" de verdade — link por
// ocupação, rota pública `/portal-condomino?token=` — aposentado em 23/09/2026
// (2 acessos na base, 0 ativos). O que sobrou, e é o que esta tela faz hoje, é
// a visão interna de QUEM VÊ o condomínio e a prévia da aba Condomínio do
// Portal do Cliente. A view continua se chamando `condomino-portal` para não
// quebrar deep-link nem preferência salva.
import { useApagarAviso } from '../../hooks/useApagarAviso';
import React from 'react';
import {
    Building2, Search, RefreshCw, Eye, Link as LinkIcon, AlertCircle, ArrowLeft, HelpCircle, PlayCircle,
} from 'lucide-react';
import { PortalHelp } from '../portal/PortalHelp';
import {
    ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader, usePersistedState,
} from '../ui/TableUtils';
import { KpiCard } from '../ui/KpiCard';
import ActionIconButton from '../ui/ActionIconButton';
import SindicoAcessoCard from './SindicoAcessoCard';
import SindicoPortal from '../sindico/SindicoPortal';
import MobilePreviewFrame from '../MobilePreviewFrame';
import CondominioTab, { type AbaCondominio } from '../client/CondominioTab';
import { CONDOMINIO_SECOES, secaoDoCondominio, destinoDaSecao } from '../../utils/clientPortalTabs';
import { clientPortalService, CONDOMINIO_VAZIO, type PortalCondominio, type PortalAssembleia } from '../../services/clientPortalService';
import { empreendimentoService } from '../../services/empreendimentoService';
import { unitOccupancyService } from '../../services/unitOccupancyService';
import { useOrgContext } from '../../hooks/useOrgContext';
import { estadoDeAcesso, resumirAcessos, agruparPapeisPorPessoa, type AcessoClienteLite, type ViaDeAcesso } from '../../utils/acessoAoCondominio';
import { condominioAcessoService } from '../../services/condominioAcessoService';
import { useStore } from '../../store/useStore';
import { useScrollAoTopo } from '../../hooks/useScrollAoTopo';
import type { Empreendimento } from '../../types/empreendimento';
import { orgDoCondominio } from '../../utils/orgDoCondominio';

const COLUNAS_LISTA: ColumnConfig[] = [
    { key: 'code', label: 'Código', sortable: true },
    { key: 'name', label: 'Condomínio', sortable: true },
    { key: 'cidade', label: 'Cidade', sortable: true },
    { key: 'actions', label: 'Ações', sortable: false },
];

const COLUNAS_ACESSOS: ColumnConfig[] = [
    { key: 'unidade', label: 'Unidade', sortable: true },
    { key: 'pessoa', label: 'Pessoa', sortable: true },
    { key: 'papel', label: 'Papel', sortable: true },
    { key: 'estado', label: 'Acesso', sortable: true },
    { key: 'actions', label: 'Ações', sortable: false },
];

const ROLE_LABEL: Record<string, string> = {
    PROPRIETARIO: 'Proprietário', INQUILINO: 'Inquilino',
    MORADOR: 'Morador', RESPONSAVEL_FINANCEIRO: 'Responsável financeiro',
};

// A cópia local de `estadoDoPortal` saiu daqui — era literalmente igual à de
// `OcupacoesTab.tsx` e conhecia só o link de condômino. Ver
// `utils/acessoAoCondominio.ts`.

interface Linha {
    key: string;
    unidade: string;
    pessoa: string;
    papel: string;
    /** O link do Portal do Cliente é da PESSOA, não da ocupação — é por aqui
     *  que a linha alcança o outro caminho de acesso. */
    clientId: string;
    /** Preenchido só ao abrir a prévia: por qual caminho ESTA pessoa vê o
     *  condomínio, que é o que decide qual superfície pré-visualizar. */
    via?: ViaDeAcesso;
}

const PortalCondominoAdmin: React.FC = () => {
    // REGRA #5 — a org vem do contexto, nunca de prop. `null` = "Todas", e não
    // pode esconder a tela: o service só aplica `.eq()` quando há org.
    const { orgId } = useOrgContext();

    const [aberto, setAberto] = React.useState<Empreendimento | null>(null);
    const [condominios, setCondominios] = React.useState<Empreendimento[]>([]);
    const [carregandoLista, setCarregandoLista] = React.useState(true);
    const [notification, setNotification] = React.useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const apagarAvisoEm = useApagarAviso(setNotification);
    const notify = (message: string, type: 'success' | 'error' = 'success') => {
        setNotification({ message, type });
        apagarAvisoEm(4500);
    };

    // Condomínio é o empreendimento EM_OPERACAO — sem entidade nova (decisão da
    // F0). A lista é a mesma de Comercial › Condomínios.
    React.useEffect(() => {
        setCarregandoLista(true);
        empreendimentoService.listParaCondominios(orgId ?? undefined)
            .then(es => setCondominios((es || []).filter(e => e.status === 'EM_OPERACAO')))
            .catch(() => setCondominios([]))
            .finally(() => setCarregandoLista(false));
    }, [orgId]);

    const toast = notification && (
        <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
            notification.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
        }`}>
            <AlertCircle className="w-4 h-4 shrink-0" />
            {notification.message}
        </div>
    );

    if (aberto) {
        return (
            <>
                <AcessosDoCondominio condominio={aberto} onBack={() => setAberto(null)} notify={notify} />
                {toast}
            </>
        );
    }

    return (
        <>
            <ListaCondominios condominios={condominios} loading={carregandoLista} onAbrir={setAberto} />
            {toast}
        </>
    );
};

// ═══════════════════════════════════════════════════════════════════════════
// Primeira tela: os condomínios. Clicar abre os acessos daquele prédio.
// ═══════════════════════════════════════════════════════════════════════════
const ListaCondominios: React.FC<{
    condominios: Empreendimento[];
    loading: boolean;
    onAbrir: (e: Empreendimento) => void;
}> = ({ condominios, loading, onAbrir }) => {
    const [searchTerm, setSearchTerm] = usePersistedState<string>('portalCondomino:buscaLista', '');
    const tableColumns = useTableColumns(COLUNAS_LISTA, 'portalCondominoListaColumns');
    const v = tableColumns.visibleColumns;

    const filtrados = React.useMemo(() => {
        const t = searchTerm.trim().toLowerCase();
        const base = t
            ? condominios.filter(c => (c.name || '').toLowerCase().includes(t)
                || (c.code || '').toLowerCase().includes(t)
                || (c.endereco_city || '').toLowerCase().includes(t))
            : condominios;
        const col = tableColumns.sortColumn;
        if (!col) return base;
        const dir = tableColumns.sortDirection === 'asc' ? 1 : -1;
        // Mapa explícito em vez de indexar o tipo: `cidade` é rótulo de coluna,
        // a coluna do banco é `endereco_city` — e um cast genérico esconderia
        // justamente esse descasamento.
        const chave = (e: Empreendimento): string => {
            switch (col) {
                case 'code': return e.code || '';
                case 'name': return e.name || '';
                case 'cidade': return e.endereco_city || '';
                default: return '';
            }
        };
        return [...base].sort((a, b) => chave(a).localeCompare(chave(b), 'pt-BR') * dir);
    }, [condominios, searchTerm, tableColumns.sortColumn, tableColumns.sortDirection]);

    return (
        <div className="space-y-6 pb-20">
            <div>
                <h1 className="text-3xl font-black text-gray-900 tracking-tight">Portal do Condomínio</h1>
                <p className="text-gray-400 text-sm mt-1.5 font-medium">
                    O acesso do síndico e dos moradores de cada prédio — e o portal exatamente como cada um vê.
                </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-3">
                <KpiCard label="CONDOMÍNIOS EM OPERAÇÃO" value={condominios.length} icon={<Building2 className="w-5 h-5" />} color="teal" />
                <KpiCard
                    /* Deixou de ser verdade única em 01/09: o condômino entra
                       pelo Portal do Cliente, e o link deste portal é legado. */
                    label="COMO O CONDÔMINO ENTRA" value="Portal do Cliente"
                    sub="Um link por pessoa — mostra todas as unidades dela"
                    icon={<LinkIcon className="w-5 h-5" />} color="gray"
                />
            </div>

            <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-gray-100 bg-white">
                    <div className="flex flex-wrap gap-2.5 items-center">
                        <div className="relative flex-[1_1_16rem] min-w-0">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                                type="text"
                                placeholder="Buscar por condomínio, código ou cidade..."
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                                className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                            />
                        </div>
                        <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>
                        <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                            <ColumnConfigButton
                                columns={COLUNAS_LISTA.filter(c => c.key !== 'actions')}
                                visibleColumns={tableColumns.visibleColumns}
                                showColumnConfig={tableColumns.showColumnConfig}
                                onToggleShow={() => tableColumns.setShowColumnConfig(!tableColumns.showColumnConfig)}
                                onToggleColumn={tableColumns.toggleColumn}
                                onReset={tableColumns.resetColumns}
                            />
                        </div>
                    </div>
                </div>

                {loading ? (
                    <div className="text-center py-12">
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                        <p className="mt-2 text-gray-500">Carregando...</p>
                    </div>
                ) : filtrados.length === 0 ? (
                    <div className="text-center py-12">
                        <Building2 className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                        <h3 className="text-lg font-bold text-gray-900 mb-2">
                            {condominios.length === 0 ? 'Nenhum condomínio em operação' : 'Nenhum resultado'}
                        </h3>
                        <p className="text-sm text-gray-500 max-w-md mx-auto">
                            {condominios.length === 0
                                ? 'Um condomínio é o empreendimento em operação. Traga um em Comercial › Condomínios.'
                                : 'Tente ajustar a busca.'}
                        </p>
                    </div>
                ) : (
                    <div className="overflow-auto max-h-[70vh]">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                    {v.includes('code') && <SortableHeader colKey="code" label="Código" uppercase={false} sortColumn={tableColumns.sortColumn} sortDirection={tableColumns.sortDirection} onSort={tableColumns.handleColumnSort} className="px-6 py-2 border-r border-gray-100" />}
                                    {v.includes('name') && <SortableHeader colKey="name" label="Condomínio" uppercase={false} sortColumn={tableColumns.sortColumn} sortDirection={tableColumns.sortDirection} onSort={tableColumns.handleColumnSort} className="px-6 py-2 border-r border-gray-100" />}
                                    {v.includes('cidade') && <SortableHeader colKey="cidade" label="Cidade" uppercase={false} sortColumn={tableColumns.sortColumn} sortDirection={tableColumns.sortDirection} onSort={tableColumns.handleColumnSort} className="px-6 py-2 border-r border-gray-100" />}
                                    {v.includes('actions') && (
                                        <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500">Ações</th>
                                    )}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-200">
                                {filtrados.map(c => (
                                    <tr
                                        key={c.id}
                                        className="hover:bg-blue-50/50 transition-colors cursor-pointer group"
                                        onClick={() => onAbrir(c)}
                                    >
                                        {v.includes('code') && <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600">{c.code || '—'}</td>}
                                        {v.includes('name') && <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-700">{c.name}</td>}
                                        {v.includes('cidade') && <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600">{c.endereco_city || '—'}</td>}
                                        {v.includes('actions') && (
                                            <td className="px-6 py-2.5 text-right">
                                                <div className="flex items-center justify-end gap-1.5" onClick={e => e.stopPropagation()}>
                                                    <button
                                                        onClick={() => onAbrir(c)}
                                                        className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-lg transition-all whitespace-nowrap"
                                                    >
                                                        Ver acessos
                                                    </button>
                                                </div>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
};

// ═══════════════════════════════════════════════════════════════════════════
// Segunda tela: os acessos de UM condomínio, e a prévia.
// ═══════════════════════════════════════════════════════════════════════════
const AcessosDoCondominio: React.FC<{
    condominio: Empreendimento;
    onBack: () => void;
    notify: (m: string, t?: 'success' | 'error') => void;
}> = ({ condominio, onBack, notify }) => {
    const [searchTerm, setSearchTerm] = usePersistedState<string>('portalCondomino:search', '');
    const tableColumns = useTableColumns(COLUNAS_ACESSOS, 'portalCondominoColumns');
    const v = tableColumns.visibleColumns;

    const [linhas, setLinhas] = React.useState<Linha[]>([]);
    const [loading, setLoading] = React.useState(true);
    const [erro, setErro] = React.useState<string | null>(null);
    const [previa, setPrevia] = React.useState<Linha | null>(null);
    const [previaSindico, setPreviaSindico] = React.useState<string | null>(null);
    // "Ver no celular": o portal do síndico na moldura de celular (plano 2026-11-29-portal-sindico-celular).
    const [celularSindico, setCelularSindico] = React.useState<string | null>(null);
    const [acessoCliente, setAcessoCliente] = React.useState<Record<string, AcessoClienteLite>>({});
    const acessoDa = React.useCallback(
        (l: Linha) => estadoDeAcesso(acessoCliente[l.clientId]),
        [acessoCliente],
    );

    // Gerar acesso continua morando em Ocupações — esta tela não duplica o
    // gesto (ver cabeçalho). O que ela pode fazer é LEVAR até lá, já com o
    // condomínio aberto na aba certa, em vez de mandar o usuário procurar.
    // Usa o deep-link que o app já tem (`viewFocus`), não uma rota nova.
    const navigateToFocus = useStore(s => s.navigateToFocus);
    const irParaOcupacoes = () =>
        navigateToFocus('condominios', condominio.id, 'CONDOMINIO_OCUPACOES');
    const irParaFicha = () =>
        navigateToFocus('condominios', condominio.id, 'CONDOMINIO_FICHA');

    const carregar = React.useCallback(async () => {
        setLoading(true);
        setErro(null);
        try {
            const units = await empreendimentoService.listAllUnitsForEmpreendimento(condominio.id);
            const labels = Object.fromEntries(units.map(u => [u.id, {
                unitName: u.name, towerName: u._tower_name, fracao: u.fracao_ideal_decimal ?? null,
            }]));
            const ocupacoes = await unitOccupancyService.listByEmpreendimento(
                units.map(u => u.id), labels, { incluirEncerradas: false });
            // Uma linha por pessoa × unidade: proprietário que também é o
            // responsável financeiro aparecia duas vezes, idêntico, e contava
            // dobrado nos KPIs. Ver `agruparPapeisPorPessoa`.
            setLinhas(agruparPapeisPorPessoa(ocupacoes).map(({ key, ocupacao: o, papeis }) => ({
                key,
                unidade: `${o._tower_name} · ${o._unit_name}`,
                pessoa: o._client_name,
                papel: papeis.map(r => ROLE_LABEL[r] || r).join(' · '),
                clientId: o.client_id,
            })));
            // O outro caminho de acesso. Falhar aqui degrada a coluna para o
            // estado antigo (só o link de condômino) — menos informação, não
            // informação errada.
            try {
                setAcessoCliente(Object.fromEntries(
                    await condominioAcessoService.mapearPorCliente([...new Set(ocupacoes.map(o => o.client_id))])));
            } catch { setAcessoCliente({}); }
        } catch (e: any) {
            setErro(e?.message || 'Erro ao carregar os acessos.');
        } finally {
            setLoading(false);
        }
    }, [condominio.id]);

    React.useEffect(() => { carregar(); }, [carregar]);

    // `sem` era `total - ativos`: revogado, expirado e "já entra pelo Portal do
    // Cliente" caíam todos no mesmo balde de SEM ACESSO. Agora os três estados
    // são contados, e a soma fecha por construção.
    const kpis = React.useMemo(
        () => resumirAcessos(linhas.map(acessoDa)),
        [linhas, acessoDa],
    );

    const filtradas = React.useMemo(() => {
        const t = searchTerm.trim().toLowerCase();
        const base = t
            ? linhas.filter(l => l.unidade.toLowerCase().includes(t) || l.pessoa.toLowerCase().includes(t))
            : linhas;
        const col = tableColumns.sortColumn;
        if (!col) return base;
        const dir = tableColumns.sortDirection === 'asc' ? 1 : -1;
        const chave = (l: Linha): string => {
            switch (col) {
                case 'estado': return acessoDa(l).texto;
                case 'unidade': return l.unidade;
                case 'pessoa': return l.pessoa;
                case 'papel': return l.papel;
                default: return '';
            }
        };
        return [...base].sort((a, b) => String(chave(a)).localeCompare(String(chave(b)), 'pt-BR') * dir);
    }, [linhas, searchTerm, tableColumns.sortColumn, tableColumns.sortDirection]);

    // A prévia é TELA, não overlay: substitui o conteúdo desta no mesmo lugar,
    // com "Voltar" para a lista de acessos. Era um `Sheet size="full"` —
    // largura cheia lê como tela cheia, e tela cheia só com pedido expresso.
    //
    // A prévia reusa o COMPONENTE do portal, não uma cópia: o objetivo é mostrar
    // o que o morador vê, e uma segunda implementação divergiria no primeiro
    // ajuste. `somenteLeitura` é o único desvio.
    if (previa) {
        return <PreviaDoPortal previa={previa} condominio={condominio} onVoltar={() => setPrevia(null)} />;
    }
    // O COMPONENTE do portal do síndico, aberto pela administradora: ela grava o
    // mesmo que o síndico (a RPC aceita membro da organização do condomínio e
    // registra quem gravou); aprovar/devolver rateio continua só dele.
    if (previaSindico) {
        return (
            <div className="space-y-6 pb-20">
                <div>
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => setPreviaSindico(null)}
                            title="Voltar"
                            className="flex items-center justify-center h-9 w-9 -ml-2 rounded-[6px] text-gray-500 hover:bg-gray-100 hover:text-gray-900 transition-all shrink-0"
                        >
                            <ArrowLeft className="w-5 h-5" />
                        </button>
                        <h1 className="text-3xl font-black text-gray-900 tracking-tight">Portal do Síndico</h1>
                    </div>
                    <p className="text-gray-400 text-sm mt-1.5 font-medium ml-12">
                        {condominio.name} · o mesmo portal do síndico, operado pela administradora
                    </p>
                </div>
                <div className="h-[75vh] rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                    <SindicoPortal clientId={previaSindico} comoAdministradora embutido />
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-6 pb-20">
            {/* §23 — 1 salto de profundidade: "Voltar", não migalha de pão. A
                IDENTIDADE (qual condomínio) desce para o subtítulo, como em
                CondominioDetail: saber "acessos" sem saber "de qual prédio" é
                pior que o problema original. */}
            <div>
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={onBack}
                        title="Voltar"
                        className="flex items-center justify-center h-9 w-9 -ml-2 rounded-[6px] text-gray-500 hover:bg-gray-100 hover:text-gray-900 transition-all shrink-0"
                    >
                        <ArrowLeft className="w-5 h-5" />
                    </button>
                    <h1 className="text-3xl font-black text-gray-900 tracking-tight">Acessos ao portal</h1>
                </div>
                <p className="text-gray-400 text-sm mt-1.5 font-medium ml-12">
                    {condominio.name} · o síndico e os moradores, e como cada um vê o portal
                </p>
            </div>

            <SindicoAcessoCard
                condominio={{ id: condominio.id, name: condominio.name }}
                notify={notify}
                onVerComoSindico={setPreviaSindico}
                onVerNoCelular={setCelularSindico}
                onDefinirNaFicha={irParaFicha}
            />
            {/* O MESMO componente do link, no viewport estreito do iframe: o `md:` resolve como
                celular. Opera como a administradora — a faixa do portal diz isso. */}
            {celularSindico && (
                <MobilePreviewFrame onClose={() => setCelularSindico(null)} title="Prévia — Portal do Síndico no celular">
                    <SindicoPortal clientId={celularSindico} comoAdministradora previa />
                </MobilePreviewFrame>
            )}

            <h2 className="text-sm font-semibold text-gray-900 mb-3">Moradores</h2>

            {/* Quatro baldes, e a soma fecha por construção. Antes eram três,
                com `sem = total - ativos` — o que jogava revogado, expirado e
                "já entra pelo Portal do Cliente" no mesmo lugar. */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-3">
                {/* Conta pessoa × unidade, não ocupação: dois papéis da mesma
                    pessoa na mesma unidade são uma linha só (13/10/2026). */}
                <KpiCard label="PESSOAS VINCULADAS" value={kpis.total} icon={<Building2 className="w-5 h-5" />} color="blue" />
                <KpiCard
                    label="VÊ O CONDOMÍNIO" value={kpis.ve}
                    icon={<Eye className="w-5 h-5" />} color={kpis.ve > 0 ? 'emerald' : 'gray'}
                />
                <KpiCard
                    label="FALTA LIGAR A ABA" value={kpis.aguardaAba}
                    sub={kpis.aguardaAba > 0 ? 'Entram no portal, mas o prédio não aparece' : undefined}
                    icon={<Eye className="w-5 h-5" />} color={kpis.aguardaAba > 0 ? 'amber' : 'gray'}
                />
                <KpiCard
                    label="SEM ACESSO" value={kpis.sem}
                    sub={kpis.sem > 0 ? 'Conceda na aba Ocupações' : undefined}
                    icon={<LinkIcon className="w-5 h-5" />} color={kpis.sem > 0 ? 'amber' : 'gray'}
                />
            </div>

            {erro && (
                <div className="bg-red-50 border border-red-200 text-red-700 rounded-[10px] px-4 py-3 text-sm">{erro}</div>
            )}

            <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-gray-100 bg-white">
                    <div className="flex flex-wrap gap-2.5 items-center">
                        <div className="relative flex-[1_1_16rem] min-w-0">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                                type="text"
                                placeholder="Buscar por unidade ou pessoa..."
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                                className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                            />
                        </div>
                        <button
                            onClick={carregar}
                            className="h-9 w-9 flex items-center justify-center bg-blue-50 text-blue-600 rounded-[6px] hover:bg-blue-600 hover:text-white transition-all active:scale-95"
                            title="Recarregar"
                        >
                            <RefreshCw className="w-4 h-4" />
                        </button>
                        <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>
                        <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                            <ColumnConfigButton
                                columns={COLUNAS_ACESSOS.filter(c => c.key !== 'actions')}
                                visibleColumns={tableColumns.visibleColumns}
                                showColumnConfig={tableColumns.showColumnConfig}
                                onToggleShow={() => tableColumns.setShowColumnConfig(!tableColumns.showColumnConfig)}
                                onToggleColumn={tableColumns.toggleColumn}
                                onReset={tableColumns.resetColumns}
                            />
                        </div>
                    </div>
                </div>

                {loading ? (
                    <div className="text-center py-12">
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                        <p className="mt-2 text-gray-500">Carregando...</p>
                    </div>
                ) : filtradas.length === 0 ? (
                    <div className="text-center py-12">
                        <Eye className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                        <h3 className="text-lg font-bold text-gray-900 mb-2">
                            {linhas.length === 0 ? 'Nenhuma ocupação vigente' : 'Nenhum resultado'}
                        </h3>
                        <p className="text-sm text-gray-500 max-w-md mx-auto">
                            {linhas.length === 0
                                ? 'Sem ocupação não há a quem dar acesso. Cadastre em Comercial › Condomínios › Ocupações.'
                                : 'Tente ajustar a busca.'}
                        </p>
                    </div>
                ) : (
                    <div className="overflow-auto max-h-[70vh]">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                    {v.includes('unidade') && <SortableHeader colKey="unidade" label="Unidade" uppercase={false} sortColumn={tableColumns.sortColumn} sortDirection={tableColumns.sortDirection} onSort={tableColumns.handleColumnSort} className="px-6 py-2 border-r border-gray-100" />}
                                    {v.includes('pessoa') && <SortableHeader colKey="pessoa" label="Pessoa" uppercase={false} sortColumn={tableColumns.sortColumn} sortDirection={tableColumns.sortDirection} onSort={tableColumns.handleColumnSort} className="px-6 py-2 border-r border-gray-100" />}
                                    {v.includes('papel') && <SortableHeader colKey="papel" label="Papel" uppercase={false} sortColumn={tableColumns.sortColumn} sortDirection={tableColumns.sortDirection} onSort={tableColumns.handleColumnSort} className="px-6 py-2 border-r border-gray-100" />}
                                    {v.includes('estado') && <SortableHeader colKey="estado" label="Acesso" uppercase={false} sortColumn={tableColumns.sortColumn} sortDirection={tableColumns.sortDirection} onSort={tableColumns.handleColumnSort} className="px-6 py-2 border-r border-gray-100" />}
                                    {v.includes('actions') && (
                                        <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500">Ações</th>
                                    )}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-200">
                                {filtradas.map(l => {
                                    const e = acessoDa(l);
                                    return (
                                        <tr
                                            key={l.key}
                                            /* Clicável para quem VÊ o condomínio. Quem está em
                                               `AGUARDA_ABA` segue sem prévia, de propósito: não há o que
                                               pré-ver enquanto o condomínio não aparece para a pessoa. */
                                            className={`transition-colors group ${e.ve ? 'hover:bg-blue-50/50 cursor-pointer' : ''}`}
                                            onClick={e.ve ? () => setPrevia({ ...l, via: e.via }) : undefined}
                                        >
                                            {v.includes('unidade') && <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-700">{l.unidade}</td>}
                                            {v.includes('pessoa') && <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-700">{l.pessoa}</td>}
                                            {v.includes('papel') && <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600">{l.papel}</td>}
                                            {v.includes('estado') && (
                                                <td className={`px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal whitespace-nowrap ${e.cor}`}>
                                                    {e.texto}
                                                </td>
                                            )}
                                            {v.includes('actions') && (
                                                <td className="px-6 py-2.5 text-right">
                                                    <div className="flex items-center justify-end gap-1.5" onClick={ev => ev.stopPropagation()}>
                                                        {e.ve ? (
                                                            /* Quem VÊ o condomínio tem prévia: a tela
                                                               existe para mostrar o que o morador vê. */
                                                            <button
                                                                onClick={() => setPrevia(l)}
                                                                className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-lg transition-all whitespace-nowrap"
                                                            >
                                                                Ver como o morador
                                                            </button>
                                                        ) : (
                                                            /* Sem acesso, a linha FICA — sumir esconderia a lacuna,
                                                               que é justamente a informação útil aqui.
                                                               E o caminho é ANDADO, não só dito: como texto
                                                               cinza isto parecia um botão desabilitado, que é
                                                               a pior das duas coisas — nem informa nem leva. */
                                                            <button
                                                                onClick={() => irParaOcupacoes()}
                                                                className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-lg transition-all whitespace-nowrap"
                                                            >
                                                                {/* O rótulo diz o que FALTA, não um genérico
                                                                    "gerar link": ligar a aba de quem já entra no
                                                                    portal é um clique, conceder do zero é outro. */}
                                                                {e.via === 'PORTAL_CLIENTE' ? 'Ver em Ocupações'
                                                                    : e.via === 'AGUARDA_ABA' ? 'Ligar a aba em Ocupações'
                                                                    : 'Conceder acesso em Ocupações'}
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            )}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

        </div>
    );
};

// ═══════════════════════════════════════════════════════════════════════════
// Terceira tela: a prévia. TELA, não overlay — era um `Sheet size="full"`, e
// largura cheia lê como tela cheia (o usuário proibiu tela cheia sem pedido
// expresso, 05/09/2026).
// ═══════════════════════════════════════════════════════════════════════════
/** Seções da ajuda nesta prévia: o Condomínio e as subseções dele. */
const SECOES_DO_CONDOMINIO = ['condominio', ...CONDOMINIO_SECOES.map(secaoDoCondominio)];

const PreviaDoPortal: React.FC<{
    previa: Linha;
    condominio: Empreendimento;
    onVoltar: () => void;
}> = ({ previa, condominio, onVoltar }) => {
    const raiz = React.useRef<HTMLDivElement>(null);
    // A lista de acessos costuma estar rolada quando se clica em "Ver como o
    // morador"; sem isto a prévia abre no meio do portal, com o "Voltar" fora
    // de vista.
    useScrollAoTopo(raiz);
    // Ajuda e tour do Condomínio — os MESMOS do Portal do Cliente (a aba que
    // esta tela espelha), em modo prévia: nada é gravado em nome do morador.
    // `tourPedido` remonta o PortalHelp para o "Ver tour" poder repetir. A
    // subseção sobe para cá: é por ela que a ajuda abre no assunto certo e o
    // "Ver tour" mostra o "como usar" DAQUELA subseção.
    const [ajudaAberta, setAjudaAberta] = React.useState(false);
    const [tourPedido, setTourPedido] = React.useState(0);
    const [aba, setAba] = usePersistedState<AbaCondominio>('clientArea:condominioSubtab', 'dados');
    const secao = secaoDoCondominio(aba);

    return (
        <div ref={raiz} className="space-y-6 pb-20">
            <div>
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        {/* Mesmo "Voltar" da tela de acessos, um nível acima. 2xl: 3xl é o
                            topo de uma lista-raiz (§20); esta é o segundo salto (condomínio →
                            acessos → prévia). */}
                        <div className="flex items-center gap-3">
                            <button
                                type="button"
                                onClick={onVoltar}
                                title="Voltar"
                                className="flex items-center justify-center h-9 w-9 -ml-2 rounded-[6px] text-gray-500 hover:bg-gray-100 hover:text-gray-900 transition-all shrink-0"
                            >
                                <ArrowLeft className="w-5 h-5" />
                            </button>
                            <h1 className="text-2xl font-black text-gray-900 tracking-tight">
                                Como {previa.pessoa} vê o portal
                            </h1>
                        </div>
                        <p className="text-gray-400 text-sm mt-1.5 font-medium ml-12">
                            {condominio.name} · {previa.unidade}
                        </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={() => setTourPedido(n => n + 1)}
                            className="flex items-center gap-1.5 h-9 px-3.5 bg-white border border-gray-200 text-gray-700 rounded-[6px] hover:bg-gray-50 font-medium text-[13px] transition-all active:scale-95"
                        >
                            <PlayCircle className="w-[15px] h-[15px]" /> Ver tour
                        </button>
                        <button
                            type="button"
                            onClick={() => setAjudaAberta(true)}
                            title="Ajuda"
                            aria-label="Abrir a ajuda do portal"
                            data-tour="ajuda"
                            className="p-2.5 bg-white border border-gray-100 rounded-[10px] text-gray-400 hover:text-gray-900 hover:bg-gray-50 transition-all shadow-sm"
                        >
                            <HelpCircle className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            </div>
            <PortalHelp
                key={tourPedido}
                open={ajudaAberta}
                onClose={() => setAjudaAberta(false)}
                portal="cliente"
                orgId={orgDoCondominio(condominio)}
                visibleSections={SECOES_DO_CONDOMINIO}
                currentSection={secao}
                onNavigate={(s) => { const { sub } = destinoDaSecao(s); if (sub) setAba(sub); }}
                modoPrevia
                forcarTour={tourPedido > 0 ? secao : null}
                accent="coral"
            />

            {/* Reusa o COMPONENTE da aba real (`client/CondominioTab`), não uma
                cópia: uma segunda implementação divergiria no primeiro ajuste.
                SEM `onMarcarLido` — só de abrir a prévia, os avisos daquele
                morador seriam marcados como lidos, e o número que diz ao síndico
                se a comunicação chegou viraria ficção. */}
            <PreviaDoPortalDoCliente clientId={previa.clientId} aba={aba} onAbaChange={setAba} />
        </div>
    );
};

/**
 * A aba Condomínio do Portal do Cliente, como ELE a vê.
 *
 * Carrega por `getCondominioForClient`, a mesma RPC que o portal usa quando o
 * cliente está logado — e que autoriza membro da organização, que é quem está
 * olhando aqui. Nada de token: o link é da pessoa e não precisa ser tocado para
 * mostrar a tela.
 */
const PreviaDoPortalDoCliente: React.FC<{ clientId: string; aba: AbaCondominio; onAbaChange: (a: AbaCondominio) => void }> = ({ clientId, aba, onAbaChange }) => {
    const [dados, setDados] = React.useState<PortalCondominio>(CONDOMINIO_VAZIO);
    const [assembleias, setAssembleias] = React.useState<PortalAssembleia[]>([]);
    const [carregando, setCarregando] = React.useState(true);

    React.useEffect(() => {
        let vivo = true;
        setCarregando(true);
        // Assembleias pela mesma porta (membro da org lê; sessaoValida = false, então
        // a cédula aparece desligada com o motivo — e o banco recusa o voto de membro).
        Promise.all([
            clientPortalService.getCondominioForClient(clientId).then(d => { if (vivo) setDados(d); }),
            clientPortalService.getAssembleiasForClient(clientId).then(a => { if (vivo) setAssembleias(a); }),
        ]).finally(() => { if (vivo) setCarregando(false); });
        return () => { vivo = false; };
    }, [clientId]);

    return (
        <div className="rounded-[10px] border border-gray-100 overflow-hidden shadow-sm bg-white p-4 md:p-6">
            {/* Sem `onMarcarLido` e sem `onResolverDocumento`: a prévia não grava
                leitura nem emite URL assinada em nome de ninguém. */}
            {/* Sem `onVotar`: a prévia não vota em nome do condômino. */}
            <CondominioTab dados={dados} loading={carregando} aba={aba} onAbaChange={onAbaChange} assembleias={assembleias} />
        </div>
    );
};

export default PortalCondominoAdmin;
