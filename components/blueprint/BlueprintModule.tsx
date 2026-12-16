import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, PencilRuler, Loader2, AlertCircle, Search, MoveHorizontal } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { useOrgContext, useOrgWriteTarget } from '../../hooks/useOrgContext';
import { archiveStudy, createStudy, duplicateStudy, listBranches, listStudies, ramoPrincipal } from '../../services/blueprintService';
import { empreendimentoService } from '../../services/empreendimentoService';
import type { BlueprintStudy } from '../../types/blueprint';
import type { Empreendimento } from '../../types/empreendimento';
import BlueprintEditor from './BlueprintEditor';
import BlueprintEditarSheet from './BlueprintEditarSheet';
import { TELAS_DO_LINK_DIRETO, type TelaDoLinkDireto } from './telasDoLinkDireto';
import ActionIconButton from '../ui/ActionIconButton';
import { InlineDisclosureMenu } from '../ui/inline-disclosure-menu';
import { TabsBar } from '../ui/TabsBar';
import RegulatoryMapModule, { type SubAbaDoMapaRegulatorio } from '../regulatoryMap/RegulatoryMapModule';
import {
  ColumnConfig,
  useTableColumns,
  useResizableColumns,
  ColumnConfigButton,
  SortableHeader,
  usePersistedState,
} from '../ui/TableUtils';

const COLUMNS: ColumnConfig[] = [
  { key: 'name', label: 'Nome', sortable: true },
  { key: 'empreendimento', label: 'Empreendimento', sortable: true },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'updated_at', label: 'Atualizada em', sortable: true },
  { key: 'actions', label: 'Ações', sortable: false },
];

// Soma alvo ~1030px; o espaçador (§6.1.1) fica com o resto. "Ações" leva o "Abrir" (§9) + 3 ícones.
const DEFAULT_COL_WIDTHS: Record<string, number> = { name: 320, empreendimento: 240, status: 140, updated_at: 160, actions: 170 };

type Aba = 'plantas' | 'mapa-regulatorio';

const StatusBadge = ({ status }: { status: BlueprintStudy['status'] }) => (
  <span className={`text-sm font-normal ${status === 'PUBLICADO' ? 'text-emerald-700' : 'text-gray-600'}`}>
    {status === 'PUBLICADO' ? 'Publicada' : 'Rascunho'}
  </span>
);

/**
 * Planta Inteligente — lista de estudos e entrada no editor (épico E3).
 *
 * Organização: o seletor do topo é a autoridade (ver hooks/useOrgContext.tsx).
 * Na LEITURA, `orgId === null` significa "Todas" e vai direto ao service sem
 * filtro, deixando a RLS recortar — nunca bloquear a tela por causa de null.
 * Na ESCRITA, `resolveWriteOrg` decide: com uma organização no topo usa ela sem
 * perguntar; em "Todas" abre o modal.
 *
 * Aba Mapa Regulatório: o cadastro do zoneamento por cidade, que o editor lê
 * (painel de zona, recuos e limites). Morava num item de menu próprio até
 * 10/10/2026 — ver docs/planos/2026-10-10-mapa-regulatorio-dentro-da-planta.md.
 * `podeVerMapaRegulatorio` vem do AppRouter, com a mesma trava que a rota tinha.
 *
 * `onAbrirOrcamento` (F3b dos 5 níveis): o "Abrir no orçamento" do painel Orçamento — o AppRouter carrega o orçamento
 * de destino e troca a vista para ele.
 */
export default function BlueprintModule({
  podeVerMapaRegulatorio = true,
  onAbrirOrcamento,
}: {
  podeVerMapaRegulatorio?: boolean;
  onAbrirOrcamento?: (orcamentoId: string) => void;
}) {
  const { orgId } = useOrgContext();
  const [aba, setAba] = usePersistedState<Aba>('blueprintModule:aba', 'plantas');
  // Aba persistida que o usuário deixou de poder ver cai na primeira (§19.5).
  const abaEfetiva: Aba = podeVerMapaRegulatorio ? aba : 'plantas';

  // Deep-link: a rota antiga `regulatory-maps` chega aqui pelo store (AppRouter).
  const viewFocus = useStore((s) => s.viewFocus);
  const setViewFocus = useStore((s) => s.setViewFocus);
  useEffect(() => {
    if (viewFocus?.source !== 'PLANTA_ABA') return;
    if (viewFocus.ref === 'mapa-regulatorio' || viewFocus.ref === 'plantas') setAba(viewFocus.ref);
    setViewFocus(null);
  }, [viewFocus, setAba, setViewFocus]);
  const { resolveWriteOrg, orgTargetModal } = useOrgWriteTarget();

  const [studies, setStudies] = useState<BlueprintStudy[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);
  const [aberto, setAberto] = useState<{ study: BlueprintStudy; branchId: string } | null>(null);
  // Atalho "Abrir Mapa Regulatório" do editor (11/10/2026): a planta de onde se
  // saiu, para o "Voltar" do mapa devolver a ela, e o mapa a abrir (uma vez).
  const [voltarParaPlanta, setVoltarParaPlanta] = useState<{ study: BlueprintStudy; branchId: string } | null>(null);
  const [mapaParaAbrir, setMapaParaAbrir] = useState<string | null>(null);
  const consumirMapaParaAbrir = useCallback(() => setMapaParaAbrir(null), []);
  // F5b: a sub-aba a abrir (Mapas ou Legislação), uma vez — "Editar no Mapa Regulatório" da Legislação do editor.
  const [subAbaParaAbrir, setSubAbaParaAbrir] = useState<SubAbaDoMapaRegulatorio | null>(null);
  const consumirSubAbaParaAbrir = useCallback(() => setSubAbaParaAbrir(null), []);
  const [searchTerm, setSearchTerm] = usePersistedState<string>('blueprintModule:search', '');
  // Lista › Editar (21/10/2026): o lápis abre o drawer de nome + empreendimento; abrir a
  // planta ficou no clique da linha e no "Abrir". Guarda o id: o drawer lê o estudo da
  // lista, então um nome gravado aparece nele sem reabrir.
  const [editandoId, setEditandoId] = useState<string | null>(null);
  // Empreendimentos para a coluna e para o drawer. `null` = carregando; a coluna não
  // segura a lista (§22, corolário) — a tabela aparece e ela preenche depois.
  const [empreendimentos, setEmpreendimentos] = useState<Empreendimento[] | null>(null);
  const [erroEmpreendimentos, setErroEmpreendimentos] = useState<string | null>(null);

  const tableColumns = useTableColumns(COLUMNS, 'blueprintModuleColumns');
  // Chave nova em 21/10/2026: a anterior podia guardar "Ações" com 100px de um autoajuste, e o "Abrir" não cabe.
  const cols = useResizableColumns(DEFAULT_COL_WIDTHS, 'blueprintModuleColWidths:v2');

  const carregar = useCallback(async () => {
    setLoading(true);
    setErro(null);
    try {
      setStudies(await listStudies(orgId));
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // Mesmo recorte da lista: org do topo, ou "Todas" sem filtro (a RLS recorta).
  // `vivo`: a resposta que chega depois de sair da tela (ou de trocar a org) não grava estado —
  // na CI de 21/10/2026 ela chegava com o teste já desmontado e derrubava a suíte.
  useEffect(() => {
    let vivo = true;
    setErroEmpreendimentos(null);
    empreendimentoService
      .list(orgId ?? undefined)
      .then((lista) => {
        if (vivo) setEmpreendimentos(lista);
      })
      .catch((e) => {
        if (!vivo) return;
        console.warn('[planta] empreendimentos indisponíveis para a coluna e o vínculo:', e);
        setEmpreendimentos([]);
        setErroEmpreendimentos(`Não foi possível listar os empreendimentos: ${e instanceof Error ? e.message : String(e)}`);
      });
    return () => {
      vivo = false;
    };
  }, [orgId]);

  // Planta → nome(s) do empreendimento que aponta para ela (`empreendimentos.blueprint_study_id`).
  // Sem UNIQUE no banco, mais de um pode apontar: a célula mostra todos.
  const empreendimentoDaPlanta = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const e of empreendimentos ?? []) {
      if (!e.blueprint_study_id) continue;
      const atual = mapa.get(e.blueprint_study_id);
      mapa.set(e.blueprint_study_id, atual ? `${atual}, ${e.name}` : e.name);
    }
    return mapa;
  }, [empreendimentos]);

  const nomeDaPlanta = useCallback((id: string) => studies.find((s) => s.id === id)?.name, [studies]);
  const editando = editandoId ? (studies.find((s) => s.id === editandoId) ?? null) : null;

  // §22: o que o drawer gravou entra nos arrays locais, sem recarregar a tabela.
  const aoSalvarEdicao = useCallback((salvo: BlueprintStudy, empreendimentoId: string | null | undefined) => {
    setStudies((atual) => atual.map((s) => (s.id === salvo.id ? salvo : s)));
    if (empreendimentoId === undefined) return;
    setEmpreendimentos((atual) =>
      atual
        ? atual.map((e) =>
            e.id === empreendimentoId
              ? { ...e, blueprint_study_id: salvo.id }
              : e.blueprint_study_id === salvo.id
                ? { ...e, blueprint_study_id: null }
                : e,
          )
        : atual,
    );
  }, []);

  // LINK DIRETO (02/10/2026): `#/blueprint?studyId=…` abre o estudo — é como o
  // Empreendimento (Vinculações, Central de Sincronização) leva à planta dele.
  // O parâmetro sai do hash depois de usado: voltar à lista não reabre o estudo.
  const [estudoPedido, setEstudoPedido] = useState<string | null>(() => {
    const h = typeof window !== 'undefined' ? window.location.hash : '';
    return h.includes('?') ? new URLSearchParams(h.split('?')[1]).get('studyId') : null;
  });
  // `&tela=areas-nbr12721` (14/10/2026): o Empreendimento abre o estudo já na tela de
  // Áreas NBR 12721. Só valores conhecidos — o resto é ignorado (abre o editor).
  const telaDoHash = (h: string): TelaDoLinkDireto | null => {
    const t = h.includes('?') ? new URLSearchParams(h.split('?')[1]).get('tela') : null;
    return (TELAS_DO_LINK_DIRETO as readonly string[]).includes(t ?? '') ? (t as TelaDoLinkDireto) : null;
  };
  const [telaPedida, setTelaPedida] = useState<TelaDoLinkDireto | null>(() => (typeof window !== 'undefined' ? telaDoHash(window.location.hash) : null));
  // `&origem=empreendimento` (15/11/2026): o link veio da ficha do Empreendimento — a tela
  // mostra a trilha com o nome dele e a seta volta para lá. O editor regrava o endereço com
  // tela + origem enquanto a tela está aberta, então F5 volta ao mesmo lugar.
  const origemDoHash = (h: string): 'empreendimento' | null =>
    h.includes('?') && new URLSearchParams(h.split('?')[1]).get('origem') === 'empreendimento' ? 'empreendimento' : null;
  const [origemPedida, setOrigemPedida] = useState<'empreendimento' | null>(() => (typeof window !== 'undefined' ? origemDoHash(window.location.hash) : null));
  // D4 (10/10/2026): o link que chega com o módulo JÁ montado (a lista de plantas na
  // tela). A vista continua "blueprint" — o roteador não remonta nada —, então o
  // pedido só era lido na montagem e ficava sem efeito. Agora a troca de endereço
  // também vale.
  useEffect(() => {
    const aoMudar = () => {
      const h = window.location.hash;
      if (!h.startsWith('#/blueprint?')) return;
      const id = new URLSearchParams(h.split('?')[1]).get('studyId');
      if (id) {
        setTelaPedida(telaDoHash(h));
        setOrigemPedida(origemDoHash(h));
        setEstudoPedido(id);
      }
    };
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, []);
  useEffect(() => {
    if (!estudoPedido || loading) return;
    const alvo = studies.find((s) => s.id === estudoPedido);
    setEstudoPedido(null);
    if (typeof window !== 'undefined' && window.location.hash.startsWith('#/blueprint?')) window.history.replaceState(null, '', '#/blueprint');
    if (alvo) void abrir(alvo);
    else setErro('O estudo vinculado não está na lista desta organização — troque a organização no topo (ou "Todas") e tente de novo.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estudoPedido, loading, studies]);

  async function criar() {
    // Modo 'single': uma planta pertence a uma organização por natureza. Não faz
    // sentido replicar o mesmo desenho em várias, então o modal nem oferece
    // "Todas" — é o caso 4 da regra em hooks/useOrgContext.tsx.
    const alvo = await resolveWriteOrg('single');
    if (!alvo) return; // usuário cancelou o modal

    // 'single' só devolve `{ kind: 'org' }`; o ramo 'all' existe para satisfazer
    // o tipo da união. Sem checagem de falsidade depois disto — o guard do CI
    // proíbe a forma `if (!organizationId) return`, e com razão: é exatamente ela
    // que deixa a tela em branco quando o topo está em "Todas".
    const organizationId = alvo.kind === 'org' ? alvo.orgId : alvo.orgIds[0];

    setCriando(true);
    setErro(null);
    try {
      const { study, branch } = await createStudy({
        organizationId,
        name: `Planta ${new Date().toLocaleDateString('pt-BR')}`,
      });
      // §22 do guia: atualiza o array local, sem recarregar a lista inteira.
      setStudies((atual) => [study, ...atual]);
      setAberto({ study, branchId: branch.id });
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setCriando(false);
    }
  }

  async function abrir(study: BlueprintStudy) {
    setErro(null);
    try {
      const branches = await listBranches(study.id);
      const principal = ramoPrincipal(branches);
      if (!principal) {
        setErro('Este estudo não tem ramo de trabalho. Crie um novo estudo.');
        return;
      }
      setAberto({ study, branchId: principal.id });
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }

  async function duplicar(study: BlueprintStudy) {
    setErro(null);
    try {
      const copia = await duplicateStudy(study.id);
      // §22 do guia: atualiza o array local, sem recarregar a lista inteira.
      setStudies((atual) => [copia, ...atual]);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }

  async function excluir(study: BlueprintStudy) {
    setErro(null);
    try {
      await archiveStudy(study.id);
      setStudies((atual) => atual.filter((s) => s.id !== study.id));
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }

  const filteredStudies = useMemo(() => {
    const termo = searchTerm.trim().toLowerCase();
    const base = termo
      ? studies.filter(
          (s) => s.name.toLowerCase().includes(termo) || (empreendimentoDaPlanta.get(s.id) ?? '').toLowerCase().includes(termo),
        )
      : studies;

    if (!tableColumns.sortColumn) return base;
    const dir = tableColumns.sortDirection === 'asc' ? 1 : -1;
    return [...base].sort((a, b) => {
      switch (tableColumns.sortColumn) {
        case 'name':
          return a.name.localeCompare(b.name) * dir;
        case 'empreendimento':
          return (empreendimentoDaPlanta.get(a.id) ?? '').localeCompare(empreendimentoDaPlanta.get(b.id) ?? '') * dir;
        case 'status':
          return a.status.localeCompare(b.status) * dir;
        case 'updated_at':
          return (new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime()) * dir;
        default:
          return 0;
      }
    });
  }, [studies, searchTerm, empreendimentoDaPlanta, tableColumns.sortColumn, tableColumns.sortDirection]);

  const tableTotalWidth = COLUMNS.reduce(
    (sum, c) => sum + (tableColumns.visibleColumns.includes(c.key) ? cols.getWidth(c.key) : 0),
    0,
  );

  // Sem permissão para a outra aba, não há o que alternar: a barra não aparece.
  const barraDeAbas = podeVerMapaRegulatorio ? (
    <TabsBar<Aba>
      tabs={[
        { id: 'plantas', label: 'Plantas' },
        { id: 'mapa-regulatorio', label: 'Mapa Regulatório' },
      ]}
      value={abaEfetiva}
      onChange={(id) => {
        // Trocar de aba à mão encerra o "ida e volta" com a planta.
        setVoltarParaPlanta(null);
        setAba(id);
      }}
    />
  ) : null;

  if (aberto) {
    return (
      <BlueprintEditor
        // A chave é o ramo: trocar de alternativa (E6.1) remonta o editor com o
        // modelo daquele ramo — histórico, seleção e zoom são do ramo anterior.
        key={aberto.branchId}
        study={aberto.study}
        branchId={aberto.branchId}
        telaInicial={telaPedida}
        origemDaTela={origemPedida}
        onTrocarRamo={(branchId) => setAberto((a) => (a ? { ...a, branchId } : a))}
        onAbrirOrcamento={onAbrirOrcamento}
        onAbrirMapaRegulatorio={
          podeVerMapaRegulatorio
            ? (mapaId, subAba = 'mapas') => {
                setVoltarParaPlanta(aberto);
                setMapaParaAbrir(mapaId);
                setSubAbaParaAbrir(subAba);
                setAberto(null);
                setAba('mapa-regulatorio');
              }
            : undefined
        }
        onBack={() => {
          setAberto(null);
          // A tela pedida pelo link vale só para aquele estudo: o próximo abre no editor.
          setTelaPedida(null);
          setOrigemPedida(null);
          carregar();
        }}
      />
    );
  }

  if (abaEfetiva === 'mapa-regulatorio') {
    // A tela do mapa é dona do próprio título; a barra entra entre ele e os KPIs (§19.3).
    return (
      <div className="pb-20">
        <RegulatoryMapModule
          activeOrganizationId={orgId}
          tabsSlot={barraDeAbas}
          abrirMapaId={mapaParaAbrir}
          onMapaAberto={consumirMapaParaAbrir}
          abrirSubAba={subAbaParaAbrir}
          onSubAbaAberta={consumirSubAbaParaAbrir}
          onVoltarParaPlanta={
            voltarParaPlanta
              ? () => {
                  // Volta para a aba Plantas: sair do editor depois cai na lista, não no mapa.
                  setAba('plantas');
                  setAberto(voltarParaPlanta);
                  setVoltarParaPlanta(null);
                }
              : null
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20">
      {/* Mesmo alinhamento do cabeçalho da aba Mapa Regulatório: com outro, o botão
          primário pulava de altura ao trocar de aba. */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-gray-900 tracking-tight">Planta Inteligente</h1>
          <p className="mt-1.5 text-sm text-gray-400 font-medium">
            Desenhe paredes e o sistema deriva os ambientes, as áreas e os perímetros.
            Publicar cria uma versão imutável, endereçável por hash.
          </p>
        </div>
        <button
          type="button"
          onClick={criar}
          disabled={criando}
          className="flex shrink-0 items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 disabled:bg-gray-300"
        >
          {criando ? <Loader2 className="h-[15px] w-[15px] animate-spin" /> : <Plus className="h-[15px] w-[15px]" />}
          Nova planta
        </button>
      </div>

      {barraDeAbas}

      {erro && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[10px] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{erro}</span>
        </div>
      )}

      {loading ? (
        <div className="text-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-2 text-gray-500">Carregando estudos…</p>
        </div>
      ) : studies.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-[10px] shadow-sm border border-gray-100">
          <PencilRuler className="mx-auto h-8 w-8 text-gray-300" />
          <h3 className="mt-3 text-lg font-bold text-gray-900">Nenhuma planta ainda</h3>
          <p className="mt-1 text-sm text-gray-500">Crie a primeira para começar a desenhar.</p>
        </div>
      ) : (
        <div>
          {/* Toolbar desaninhada (§5.1) — só busca + configuração de colunas: a tela não tem grid/lista nem filtros de escopo. */}
          <div className="flex flex-wrap gap-2.5 items-center mb-3">
            <div className="relative flex-[1_1_16rem] min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                placeholder="Buscar por planta ou empreendimento..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
              />
            </div>

            <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
              <ColumnConfigButton
                columns={COLUMNS.filter((c) => c.key !== 'actions')}
                visibleColumns={tableColumns.visibleColumns}
                showColumnConfig={tableColumns.showColumnConfig}
                onToggleShow={() => tableColumns.setShowColumnConfig(!tableColumns.showColumnConfig)}
                onToggleColumn={tableColumns.toggleColumn}
                onReset={tableColumns.resetColumns}
              />
              {/* Ajustar largura ao conteúdo — §6.1.2 do guia. Ícone MoveHorizontal, neutro. */}
              <button
                onClick={() => cols.autoFit()}
                className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                title="Ajustar largura das colunas ao conteúdo"
              >
                <MoveHorizontal className="w-4 h-4" />
              </button>
            </div>
          </div>

          {filteredStudies.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-[10px] shadow-sm border border-gray-100">
              <Search className="mx-auto h-8 w-8 text-gray-300" />
              <h3 className="mt-3 text-lg font-bold text-gray-900">Nenhuma planta encontrada</h3>
              <p className="mt-1 text-sm text-gray-500">Tente ajustar sua busca.</p>
            </div>
          ) : (
            <div className="bg-white rounded-[10px] shadow-sm border border-gray-100 overflow-hidden">
              <div className="overflow-x-auto">
                <table
                  ref={cols.tableRef}
                  data-fixas={1}
                  className={`text-left ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`}
                  style={{ tableLayout: 'fixed', width: tableTotalWidth, minWidth: '100%' }}
                >
                  <colgroup>
                    {COLUMNS.filter((c) => c.key !== 'actions').map(
                      (c) =>
                        tableColumns.visibleColumns.includes(c.key) && (
                          <col key={c.key} data-col-key={c.key} style={{ width: `${cols.getWidth(c.key)}px` }} />
                        ),
                    )}
                    {/* espaçador — absorve a folga ANTES de Ações (§6.1.1) */}
                    <col />
                    {tableColumns.visibleColumns.includes('actions') && (
                      <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />
                    )}
                  </colgroup>
                  <thead>
                    <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                      {tableColumns.visibleColumns.includes('name') && (
                        <SortableHeader
                          colKey="name"
                          label="Nome"
                          uppercase={false}
                          sortColumn={tableColumns.sortColumn}
                          sortDirection={tableColumns.sortDirection}
                          onSort={tableColumns.handleColumnSort}
                          className="px-6 py-2 border-r border-gray-100 overflow-hidden"
                        >
                          <cols.ResizeHandle colKey="name" />
                        </SortableHeader>
                      )}
                      {tableColumns.visibleColumns.includes('empreendimento') && (
                        <SortableHeader
                          colKey="empreendimento"
                          label="Empreendimento"
                          uppercase={false}
                          sortColumn={tableColumns.sortColumn}
                          sortDirection={tableColumns.sortDirection}
                          onSort={tableColumns.handleColumnSort}
                          className="px-6 py-2 border-r border-gray-100 overflow-hidden"
                        >
                          <cols.ResizeHandle colKey="empreendimento" />
                        </SortableHeader>
                      )}
                      {tableColumns.visibleColumns.includes('status') && (
                        <SortableHeader
                          colKey="status"
                          label="Status"
                          uppercase={false}
                          sortColumn={tableColumns.sortColumn}
                          sortDirection={tableColumns.sortDirection}
                          onSort={tableColumns.handleColumnSort}
                          className="px-6 py-2 border-r border-gray-100 overflow-hidden"
                        >
                          <cols.ResizeHandle colKey="status" />
                        </SortableHeader>
                      )}
                      {tableColumns.visibleColumns.includes('updated_at') && (
                        <SortableHeader
                          colKey="updated_at"
                          label="Atualizada em"
                          uppercase={false}
                          sortColumn={tableColumns.sortColumn}
                          sortDirection={tableColumns.sortDirection}
                          onSort={tableColumns.handleColumnSort}
                          className="px-6 py-2 border-r border-gray-100 overflow-hidden"
                        >
                          <cols.ResizeHandle colKey="updated_at" />
                        </SortableHeader>
                      )}
                      <th aria-hidden="true" className="border-r border-gray-100"></th>
                      {tableColumns.visibleColumns.includes('actions') && (
                        <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500">Ações</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {filteredStudies.map((s) => (
                      <tr
                        key={s.id}
                        className="hover:bg-blue-50/50 transition-colors cursor-pointer group"
                        onClick={() => abrir(s)}
                      >
                        {tableColumns.visibleColumns.includes('name') && (
                          <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-700">
                            <div className="flex items-center gap-2 min-w-0">
                              <PencilRuler className="h-4 w-4 text-gray-400 shrink-0" />
                              <span className="block truncate" title={s.name}>{s.name}</span>
                            </div>
                          </td>
                        )}
                        {tableColumns.visibleColumns.includes('empreendimento') && (
                          <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-700">
                            {empreendimentoDaPlanta.has(s.id) ? (
                              <span className="block truncate" title={empreendimentoDaPlanta.get(s.id)}>
                                {empreendimentoDaPlanta.get(s.id)}
                              </span>
                            ) : (
                              <span
                                className="text-gray-400"
                                title={empreendimentos === null ? 'Carregando os empreendimentos…' : 'Sem empreendimento vinculado'}
                              >
                                —
                              </span>
                            )}
                          </td>
                        )}
                        {tableColumns.visibleColumns.includes('status') && (
                          <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                            <StatusBadge status={s.status} />
                          </td>
                        )}
                        {tableColumns.visibleColumns.includes('updated_at') && (
                          <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-600">
                            {new Date(s.updated_at).toLocaleDateString('pt-BR')}
                          </td>
                        )}
                        <td aria-hidden="true"></td>
                        {tableColumns.visibleColumns.includes('actions') && (
                          <td className="px-6 py-2.5 text-right">
                            <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => abrir(s)}
                                className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-[6px] transition-all"
                              >
                                Abrir
                              </button>
                              <ActionIconButton kind="edit" title="Editar nome e empreendimento" onClick={() => setEditandoId(s.id)} />
                              <ActionIconButton kind="duplicate" onClick={() => duplicar(s)} />
                              <InlineDisclosureMenu showDelete onDelete={() => excluir(s)} />
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      <BlueprintEditarSheet
        study={editando}
        empreendimentos={empreendimentos}
        erroEmpreendimentos={erroEmpreendimentos}
        nomeDaPlanta={nomeDaPlanta}
        onClose={() => setEditandoId(null)}
        onSalvo={aoSalvarEdicao}
      />

      {orgTargetModal}
    </div>
  );
}
