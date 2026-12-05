// components/empreendimento/TowerEditor.tsx
//
// Torres & Unidades do Empreendimento. Usa o primitivo compartilhado <TorreCard> — a mesma
// casca visual da Viabilidade e (futuramente) do Planta IA. O miolo aqui é FloorEditor +
// UnitEditor (unidade individual real); nos outros módulos o miolo difere, a casca não.
//
// Estrutura em SUB-ABAS desde 25/11/2026 ("tela longa com tabela em cima de tabela" —
// docs/planos/2026-11-25-torres-unidades-sub-abas.md; antes, docs/planos/2026-10-14-torres-unidades-reorganizacao.md):
//   Terreno         — <TerrenoSecao> (a mesma da aba de unidade única; saiu da Visão Geral em 29/11/2026)
//   Torres          — seletor + resumo da torre (pavimentos, áreas) + ações + "Nova torre" · Pavimentos · distância entre torres
//   Unidades        — seletor de torre + <UnitEditor> de UMA torre
//   Áreas comuns    — <AreasComunsSecao>: circulação vertical/horizontal e demais, rateio nas unidades (28/11/2026);
//                     logo depois de Unidades desde 29/11/2026
//   Mapa do lazer   — <MapaDoLazerSecao>: implantação com um pino por área de lazer, para o Espelho 3D (E5, 05/12/2026)
//   Vista da janela — seletor de torre + <VistasDaTorreSecao>
//   Tipologias      — seletor de torre + Plantas por tipologia
//   Decorado        — seletor de torre + Decorado por tipologia (sub-aba própria desde 29/11/2026)
// A área comum dos totais (Total geral, card da torre) é a da aba Áreas comuns, não a soma de `common_area` das
// unidades (29/11/2026, "a totalização deve considerar os dados desta aba").
// Sem o empreendimento em mãos (estudos), só Torres e Unidades. Pavimentos e unidades de todas as torres são
// carregados aqui (antes, só ao abrir a torre): cada aba precisa deles sem passar pelas outras.
import React from 'react';
import { Plus, Loader2, Building, HardHat, Check, X, MoveHorizontal, MapPin, MapPinned, Home, Mountain, LayoutGrid, Sofa, Trees, Download, Upload } from 'lucide-react';
import { TabsBar, type TabsBarItem } from '../ui/TabsBar';
import { ResumoDoEscopo, type ItemDoResumo } from '../ui/ResumoDoEscopo';
import { pavimentosDaTorre, ORIGEM_DOS_PAVIMENTOS } from '../../utils/empreendimentoPavimentosDaTorre';
import { usePersistedState } from '../ui/TableUtils';
import { haPendenciaDeSaida, CONFIRMAR_SAIDA } from '../../lib/guardaDeSaida';
import { empreendimentoService } from '../../services/empreendimentoService';
import ActionIconButton from '../ui/ActionIconButton';
import Button from '../ui/Button';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel, SheetFooter } from '../ui/sheet';
import { useConfirm } from '../ui/confirm';
import { useToast } from '../../hooks/useToast';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import { useStore } from '../../store/useStore';
import {
  Empreendimento, EmpreendimentoTower, EmpreendimentoTowerInsert, EmpreendimentoUnit, EmpreendimentoFloor, EmpreendimentoCommonArea,
} from '../../types';
import { areaTotalDaAreaComum } from '../../utils/empreendimentoAreasComuns';
import UnitEditor from './UnitEditor';
import TerrenoSecao from './TerrenoSecao';
import PlantasPorTipologiaSecao from './PlantasPorTipologiaSecao';
import DecoradoPorTipologiaSecao from './DecoradoPorTipologiaSecao';
import VistasDaTorreSecao from './VistasDaTorreSecao';
import AreasComunsSecao from './AreasComunsSecao';
import MapaDoLazerSecao from './MapaDoLazerSecao';
import { SeletorDeTorre } from './SeletorDeTorre';
import ImportarPlanilhaSheet from './ImportarPlanilhaSheet';
import { saveAs } from 'file-saver';
import { gerarPlanilha, lerPlanilha } from '../../utils/planilhaXlsx';
import {
  ABA_UNIDADES, COLUNAS_UNIDADES, INSTRUCOES_UNIDADES, linhasDaExportacaoDeUnidades, planejarUnidades, type GravacaoDeUnidade,
} from '../../utils/empreendimentoUnidadesPlanilha';
// Os testes e quem mais validava a localização importavam daqui.
export { problemaDaLocalizacao } from './TerrenoSecao';
import FloorEditor, { fmtElevacao, lerElevacao, lerPeDireito } from './FloorEditor';
import { TorreEmpty } from '../torres/TorreCard';
import { isObra } from '../../utils/projectClassification';
import { comDistancia, distanciaDoPar, lerDistanciaDigitada, lerDistancias, paresDeTorres, DISTANCIA_MAX_ENTRE_TORRES_M, type DistanciaEntreTorres } from '../../utils/empreendimentoDistanciasEntreTorres';

interface Props {
  empreendimentoId: string;
  organizationId: string;
  /**
   * Dados atuais do empreendimento. Sem ele a seção Terreno NÃO aparece: as telas de
   * estudo (Viabilidade, Planta IA) montam este editor sem o empreendimento, e antes a
   * seção aparecia em branco lá, como se o terreno não estivesse cadastrado.
   */
  empreendimento?: Empreendimento;
  /** Chamado depois de salvar o Terreno, para o pai recarregar o empreendimento (Visão Geral usa os mesmos campos). */
  onTerrenoSaved?: () => void;
  /**
   * Motivo do modo só leitura. Usado pela Viabilidade (EstudoTorresUnidades): sem
   * canEditImovib as torres aparecem e expandem, mas não editam (decisão de
   * 2026-10-12). Ausente: editável, como no módulo Empreendimentos.
   */
  somenteLeitura?: string;
}

// Pé-direito padrão (27/10/2026): metros, opcional — vale para os pavimentos sem pé-direito próprio e para a torre
// sem cadastro de pavimentos (a massa da Planta lê os dois).
// Elevação do térreo (27/10/2026): a referência das elevações dos pavimentos (+0,00 ou a cota altimétrica); vazio = 0.
type SubAba = 'terreno' | 'torres' | 'unidades' | 'vista' | 'tipologias' | 'decorado' | 'areas-comuns' | 'lazer';

const emptyTorreForm = () => ({ name: '', floors_count: '', units_per_floor: '', pe_direito_padrao_m: '', elevacao_terreo_m: '' });
const MSG_PE_DIREITO_TORRE = 'Pé-direito padrão entre 2,00 e 15,00 m (ou vazio).';
const MSG_ELEVACAO_TORRE = 'Elevação do térreo em metros, ex.: +0,00 ou 745,30 (ou vazio, para 0).';

export const TowerEditor: React.FC<Props> = ({ empreendimentoId, organizationId, empreendimento, onTerrenoSaved, somenteLeitura }) => {
  const travado = !!somenteLeitura;
  const { projects } = useStore();
  const confirm = useConfirm();
  const [towers, setTowers] = React.useState<EmpreendimentoTower[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editForm, setEditForm] = React.useState(emptyTorreForm());
  const [unitsByTower, setUnitsByTower] = React.useState<Record<string, EmpreendimentoUnit[]>>({});
  const [floorsByTower, setFloorsByTower] = React.useState<Record<string, EmpreendimentoFloor[]>>({});
  // Áreas comuns do empreendimento (29/11/2026): a área comum dos totais. A aba Áreas comuns avisa o que muda.
  const [areasComuns, setAreasComuns] = React.useState<EmpreendimentoCommonArea[]>([]);
  const { showToast } = useToast();
  const notify = (msg: string, type: 'success' | 'error' = 'success') => showToast(msg, type);

  // ── Nova torre (painel lateral) ─────────────────────────────────────────────
  const [novaTorreAberta, setNovaTorreAberta] = React.useState(false);
  const [form, setForm] = React.useState(emptyTorreForm());
  const [erroNomeTorre, setErroNomeTorre] = React.useState<string | undefined>();
  const novaTorre = useUnsavedChanges();
  const abrirNovaTorre = () => { setForm(emptyTorreForm()); setErroNomeTorre(undefined); novaTorre.markSaved(); setNovaTorreAberta(true); };
  const fecharNovaTorre = () => { setNovaTorreAberta(false); setErroNomeTorre(undefined); novaTorre.markSaved(); };
  const pedirFecharNovaTorre = async () => { if (await novaTorre.confirmDiscard()) fecharNovaTorre(); };
  const patchTorre = (patch: Partial<ReturnType<typeof emptyTorreForm>>) => {
    setForm(p => ({ ...p, ...patch }));
    if ('name' in patch) setErroNomeTorre(undefined);
    novaTorre.markDirty();
  };

  // ── Distância entre torres (28/10/2026) ────────────────────────────────────
  // "quando um empreendimento tem mais de uma torre a distância entre torres deve ser informada": uma por PAR
  // (decisão do usuário). Mora no empreendimento (`distancias_entre_torres`); a Planta confere e o Gerar massa usa.
  const distanciasSalvas = React.useMemo(() => lerDistancias(empreendimento?.distancias_entre_torres), [empreendimento?.distancias_entre_torres]);
  const pares = React.useMemo(() => paresDeTorres(towers), [towers]);
  const chaveDoPar = (a: string, b: string) => [a, b].sort().join('|');
  const textoSalvo = React.useCallback(
    (a: string, b: string) => {
      const m = distanciaDoPar(distanciasSalvas, a, b);
      return m == null ? '' : m.toFixed(2).replace('.', ',');
    },
    [distanciasSalvas],
  );
  const [distanciaForm, setDistanciaForm] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    setDistanciaForm(Object.fromEntries(pares.map(([a, b]) => [chaveDoPar(a.id, b.id), textoSalvo(a.id, b.id)])));
  }, [pares, textoSalvo]);
  const distanciasDirty = pares.some(([a, b]) => (distanciaForm[chaveDoPar(a.id, b.id)] ?? textoSalvo(a.id, b.id)) !== textoSalvo(a.id, b.id));
  const [savingDistancias, setSavingDistancias] = React.useState(false);
  const handleSaveDistancias = async (e: React.FormEvent) => {
    e.preventDefault();
    let lista: DistanciaEntreTorres[] = [];
    for (const [a, b] of pares) {
      const v = lerDistanciaDigitada(distanciaForm[chaveDoPar(a.id, b.id)] ?? textoSalvo(a.id, b.id));
      if (v === false) {
        notify(`${a.name} ↔ ${b.name}: use metros entre 0 (encostadas) e ${DISTANCIA_MAX_ENTRE_TORRES_M}, ou deixe vazio.`, 'error');
        return;
      }
      lista = comDistancia(lista, a.id, b.id, v);
    }
    setSavingDistancias(true);
    try {
      // Só os pares das torres de agora: o de torre apagada sai ao salvar.
      await empreendimentoService.update(empreendimentoId, { distancias_entre_torres: lista });
      notify('Distâncias entre torres salvas.');
      onTerrenoSaved?.();
    } catch (err: any) {
      notify(`Erro ao salvar as distâncias: ${err.message}`, 'error');
    } finally {
      setSavingDistancias(false);
    }
  };

  const handleUnitsChange = React.useCallback((towerId: string, units: EmpreendimentoUnit[]) => {
    setUnitsByTower(prev => ({ ...prev, [towerId]: units }));
  }, []);

  // Rateio das áreas comuns (28/11/2026): troca só as unidades gravadas, na torre de cada uma.
  const handleUnidadesRateadas = React.useCallback((gravadas: EmpreendimentoUnit[]) => {
    const porId = new Map(gravadas.map(u => [u.id, u] as const));
    setUnitsByTower(prev => Object.fromEntries(Object.entries(prev).map(([t, us]) => [t, us.map(u => porId.get(u.id) ?? u)])));
  }, []);

  const handleTowerChange = React.useCallback((towerId: string, campos: Partial<EmpreendimentoTower>) => {
    setTowers(prev => prev.map(t => (t.id === towerId ? { ...t, ...campos } : t)));
  }, []);

  const handleFloorsChange = React.useCallback((towerId: string, floors: EmpreendimentoFloor[]) => {
    setFloorsByTower(prev => ({ ...prev, [towerId]: floors }));
  }, []);

  // organization_id (coluna nativa) tem precedência sobre settings.organizationId — ver
  // mesma nota em EmpreendimentoForm.tsx.
  const orgProjects = React.useMemo(() => projects.filter(p => {
    const s: any = p.settings || {};
    const projOrgId = p.organization_id ?? s.organizationId;
    return isObra({ settings: s }) && (!organizationId || projOrgId === organizationId);
  }), [projects, organizationId]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const lista = await empreendimentoService.listTowers(empreendimentoId);
      setTowers(lista);
      // Pavimentos e unidades de todas as torres já na entrada (25/11/2026): a aba Unidades precisa dos pavimentos
      // (Gerar a partir dos pavimentos, elevação), a Vista das unidades, e o card fechado mostra as contagens.
      // Falha aqui não derruba as torres: cada editor carrega o seu ao montar e avisa por callback.
      const ids = lista.map(t => t.id);
      // `Promise.resolve().then`: erro síncrono também cai no catch, não no das torres.
      const [pavimentos, unidades, areas] = await Promise.all([
        Promise.resolve().then(() => empreendimentoService.listFloorsDasTorres(ids))
          .catch(err => { console.error('[TowerEditor] pavimentos:', err); return null; }),
        Promise.resolve().then(() => Promise.all(ids.map(id => empreendimentoService.listUnits(id))))
          .catch(err => { console.error('[TowerEditor] unidades:', err); return null; }),
        // Só com o empreendimento em mãos (nos estudos não há aba Áreas comuns).
        empreendimento
          ? Promise.resolve().then(() => empreendimentoService.listCommonAreas(empreendimentoId))
            .catch(err => { console.error('[TowerEditor] áreas comuns:', err); return null; })
          : Promise.resolve(null),
      ]);
      if (pavimentos) {
        setFloorsByTower(Object.fromEntries(ids.map(id => [id, pavimentos.filter(f => f.tower_id === id)])));
      }
      if (unidades) setUnitsByTower(Object.fromEntries(ids.map((id, i) => [id, unidades[i]])));
      if (areas) setAreasComuns(areas);
    } catch (err) {
      console.error('[TowerEditor] erro ao carregar torres:', err);
    } finally {
      setLoading(false);
    }
    // `empreendimento` só decide SE carrega as áreas: recarregar a cada objeto novo do pai refaria tudo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empreendimentoId, !!empreendimento]);

  React.useEffect(() => { load(); }, [load]);

  // A área comum que conta nos totais: a da aba Áreas comuns, sem as vendáveis (área × repetições do pavimento).
  const pavimentosPorId = React.useMemo(
    () => new Map(Object.values(floorsByTower).flat().map(f => [f.id, f] as const)),
    [floorsByTower],
  );
  const areaComumDe = React.useCallback(
    (filtro: (a: EmpreendimentoCommonArea) => boolean) => areasComuns
      .filter(a => !a.is_vendavel && filtro(a))
      .reduce((s, a) => s + areaTotalDaAreaComum(a, pavimentosPorId), 0),
    [areasComuns, pavimentosPorId],
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) { setErroNomeTorre('Informe o nome da torre ou bloco.'); return; }
    const peDireito = lerPeDireito(form.pe_direito_padrao_m);
    if (peDireito === false) { notify(MSG_PE_DIREITO_TORRE, 'error'); return; }
    const elevacao = lerElevacao(form.elevacao_terreo_m);
    if (elevacao === false) { notify(MSG_ELEVACAO_TORRE, 'error'); return; }
    setSaving(true);
    try {
      const payload: EmpreendimentoTowerInsert = {
        empreendimento_id: empreendimentoId,
        name: form.name.trim(),
        floors_count: form.floors_count ? Number(form.floors_count) : undefined,
        units_per_floor: form.units_per_floor ? Number(form.units_per_floor) : undefined,
        pe_direito_padrao_m: peDireito,
        elevacao_terreo_m: elevacao,
        sort_order: towers.length,
      };
      const created = await empreendimentoService.createTower(payload);
      setTowers(prev => [...prev, created]);   // §22 — sem recarregar a lista
      // Próximo passo natural é cadastrar os pavimentos: a torre nova já fica escolhida.
      setTorreId(created.id);
      notify(`Torre cadastrada: ${created.name}.`);
      fecharNovaTorre();
    } catch (err: any) {
      notify(`Erro ao adicionar torre: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (tower: EmpreendimentoTower) => {
    setEditingId(tower.id);
    setEditForm({
      name: tower.name,
      floors_count: tower.floors_count?.toString() ?? '',
      units_per_floor: tower.units_per_floor?.toString() ?? '',
      pe_direito_padrao_m: tower.pe_direito_padrao_m != null ? Number(tower.pe_direito_padrao_m).toFixed(2).replace('.', ',') : '',
      elevacao_terreo_m: tower.elevacao_terreo_m != null ? fmtElevacao(Number(tower.elevacao_terreo_m)) : '',
    });
  };

  const handleSaveEdit = async (tower: EmpreendimentoTower) => {
    if (!editForm.name.trim()) { notify('Informe o nome da torre.', 'error'); return; }
    const peDireito = lerPeDireito(editForm.pe_direito_padrao_m);
    if (peDireito === false) { notify(MSG_PE_DIREITO_TORRE, 'error'); return; }
    const elevacao = lerElevacao(editForm.elevacao_terreo_m);
    if (elevacao === false) { notify(MSG_ELEVACAO_TORRE, 'error'); return; }
    try {
      await empreendimentoService.updateTower(tower.id, {
        name: editForm.name.trim(),
        floors_count: editForm.floors_count ? Number(editForm.floors_count) : undefined,
        units_per_floor: editForm.units_per_floor ? Number(editForm.units_per_floor) : undefined,
        pe_direito_padrao_m: peDireito,
        elevacao_terreo_m: elevacao,
      });
      setTowers(prev => prev.map(t => t.id === tower.id ? {
        ...t,
        name: editForm.name.trim(),
        floors_count: editForm.floors_count ? Number(editForm.floors_count) : undefined,
        units_per_floor: editForm.units_per_floor ? Number(editForm.units_per_floor) : undefined,
        pe_direito_padrao_m: peDireito,
        elevacao_terreo_m: elevacao,
      } : t));
      setEditingId(null);
    } catch (err: any) {
      notify(`Erro ao salvar torre: ${err.message}`, 'error');
    }
  };

  const handleDelete = async (tower: EmpreendimentoTower) => {
    const ok = await confirm({
      title: 'Excluir torre?',
      message: `A torre "${tower.name}" e todas as suas unidades serão excluídas. Esta ação não pode ser desfeita.`,
      confirmLabel: 'Excluir',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await empreendimentoService.deleteTower(tower.id);
      setTowers(prev => prev.filter(t => t.id !== tower.id));
      // As unidades e os pavimentos dela saem das contagens (total geral, seletor de torre).
      setUnitsByTower(({ [tower.id]: _u, ...resto }) => resto);
      setFloorsByTower(({ [tower.id]: _f, ...resto }) => resto);
    } catch (err: any) {
      notify(`Erro ao excluir torre: ${err.message}`, 'error');
    }
  };

  const inputCls = 'w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all enabled:hover:border-gray-400';
  const rotuloCls = 'text-xs font-semibold text-slate-500';
  const editInputCls = 'h-9 px-2.5 border border-gray-300 rounded-[6px] text-sm font-medium outline-none focus:border-blue-500 bg-white enabled:hover:border-gray-400';
  const fmt = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

  // Terreno e Torres em blocos separados (28/10/2026, "separe as sessões Terreno e torres") — o mesmo padrão de
  // Pavimentos e Unidades dentro de cada torre.
  // Compacto (29/11/2026, "compactar espaços verticais"): o mesmo ritmo da barra de abas do empreendimento.
  // Sem borda própria desde 29/11/2026 (guia §19.1.1): o card é o da aba de cima; caixa dentro de caixa dizia
  // "começa outra coisa" onde nada começava.
  const blocoCls = 'space-y-3';

  // ── Planilha de unidades (28/11/2026, docs/planos/2026-11-28-planilha-unidades-e-areas-comuns.md) ──
  const [importandoUnidades, setImportandoUnidades] = React.useState(false);
  const exportarUnidades = async () => {
    try {
      const blob = await gerarPlanilha({
        aba: ABA_UNIDADES, colunas: COLUNAS_UNIDADES, instrucoes: INSTRUCOES_UNIDADES,
        linhas: linhasDaExportacaoDeUnidades(towers, unitsByTower, floorsByTower),
      });
      saveAs(blob, `unidades${empreendimento?.name ? `-${empreendimento.name}` : ''}.xlsx`);
    } catch (err: any) {
      notify(`Não foi possível exportar: ${err?.message ?? err}`, 'error');
    }
  };
  const gravarUnidadeDaPlanilha = (g: GravacaoDeUnidade) => (g.tipo === 'criar'
    ? empreendimentoService.createUnit(g.dados)
    : empreendimentoService.updateUnit(g.unitId, g.dados));
  // Na barra da tabela de Unidades (29/11/2026): o empreendimento inteiro, todas as torres numa planilha só.
  // Exportar continua ligado no só leitura (ler não é editar); Importar desliga com o motivo.
  const acoesDaPlanilhaDeUnidades = (
    <>
      {/* Só ícone (29/11/2026, "caber em uma linha"): o nome fica no title e no aria-label. */}
      <Button type="button" variant="secondary" size="icon" className="shrink-0" onClick={() => void exportarUnidades()}
        title="Exportar planilha — as unidades de todas as torres em Excel" aria-label="Exportar planilha">
        <Download className="w-[15px] h-[15px]" />
      </Button>
      <span className="inline-flex shrink-0" title={somenteLeitura ?? 'Importar planilha — cadastrar ou atualizar unidades de todas as torres por Excel'}>
        <Button type="button" variant="secondary" size="icon" disabled={travado} onClick={() => setImportandoUnidades(true)} aria-label="Importar planilha">
          <Upload className="w-[15px] h-[15px]" />
        </Button>
      </span>
    </>
  );

  // ── Sub-abas (25/11/2026) ──────────────────────────────────────────────────
  // Terreno, Vista e Tipologias só com o empreendimento em mãos (nos estudos ele não vem — a mesma condição de
  // antes); Unidades, Vista e Tipologias só com torre. Enquanto as torres carregam, conta como "tem torre": a
  // aba gravada não pisca para outra e volta.
  const temTorre = loading || towers.length > 0;
  const abas: TabsBarItem<SubAba>[] = [
    ...(empreendimento ? [{ id: 'terreno' as const, label: 'Terreno', icon: <MapPin className="w-3.5 h-3.5" /> }] : []),
    { id: 'torres', label: 'Torres', icon: <Building className="w-3.5 h-3.5" />, badge: towers.length || undefined, badgeTitulo: 'Torres cadastradas' },
    ...(temTorre ? [{
      id: 'unidades' as const, label: 'Unidades', icon: <Home className="w-3.5 h-3.5" />,
      badge: Object.values(unitsByTower).reduce((s, us) => s + us.length, 0) || undefined, badgeTitulo: 'Unidades de todas as torres',
    }] : []),
    // Áreas comuns (28/11/2026): do empreendimento ou de uma torre — sem o empreendimento (estudos) não aparece.
    // Logo depois de Unidades (29/11/2026).
    ...(empreendimento ? [{ id: 'areas-comuns' as const, label: 'Áreas comuns', icon: <Trees className="w-3.5 h-3.5" /> }] : []),
    // Mapa do lazer (E5 do espelho para o comprador, 05/12/2026): logo depois de Áreas comuns, de onde vêm os pinos.
    ...(empreendimento ? [{ id: 'lazer' as const, label: 'Mapa do lazer', icon: <MapPinned className="w-3.5 h-3.5" /> }] : []),
    ...(empreendimento && temTorre ? [
      { id: 'vista' as const, label: 'Vista da janela', icon: <Mountain className="w-3.5 h-3.5" /> },
      { id: 'tipologias' as const, label: 'Tipologias', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
      // Decorado por tipologia saiu de Tipologias para a sua sub-aba (29/11/2026).
      { id: 'decorado' as const, label: 'Decorado', icon: <Sofa className="w-3.5 h-3.5" /> },
    ] : []),
  ];
  // A escolha fica no navegador; a 1ª visita abre na 1ª aba (Terreno — o que ficava no topo até 25/11/2026).
  // Aba gravada que não existe aqui (ex.: Vista num estudo) cai na 1ª disponível.
  const [abaGravada, setAbaGravada] = usePersistedState<SubAba>('empreendimentoTorres:aba', 'terreno');
  const aba: SubAba = abas.some(a => a.id === abaGravada) ? abaGravada : abas[0].id;
  // A mesma guarda da troca de aba do empreendimento: o que está aberto desmonta ao trocar.
  const podeTrocar = async () => !haPendenciaDeSaida() || confirm(CONFIRMAR_SAIDA);
  const trocarAba = async (nova: SubAba) => { if (nova !== aba && await podeTrocar()) setAbaGravada(nova); };

  // Torre exibida em Unidades e Vista da janela (a 1ª até o usuário escolher).
  const [torreId, setTorreId] = React.useState<string | null>(null);
  const torreAtual = towers.find(t => t.id === torreId) ?? towers[0];
  const trocarTorre = async (id: string) => { if (id !== torreAtual?.id && await podeTrocar()) setTorreId(id); };
  const seletorDeTorre = towers.length > 1 && torreAtual && (
    <SeletorDeTorre opcoes={towers.map(t => ({ id: t.id, rotulo: t.name, n: unitsByTower[t.id]?.length }))} valor={torreAtual.id} onTrocar={id => void trocarTorre(id)} />
  );
  // A linha do escopo (Unidades e Torres): seletor à esquerda, resumo à direita; `acao` (o botão primário da aba) fecha a linha.
  // `antes` (aba Torres, 29/11/2026): o que descreve a torre — pavimentos, un/pav… — no começo do resumo. `inicio`: o
  // que fica à esquerda quando não há seletor (uma torre só: o nome dela).
  const linhaDoEscopo = (testId: string, acao?: React.ReactNode, antes?: ItemDoResumo[], inicio?: React.ReactNode) => {
    const resumo = resumoDaTorre(antes);
    return (seletorDeTorre || inicio || resumo || acao) && (
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2" data-testid={testId}>
        {seletorDeTorre || inicio}
        {resumo}
        {acao && <div className={resumo ? 'shrink-0 flex items-center gap-2' : 'ml-auto shrink-0 flex items-center gap-2'}>{acao}</div>}
      </div>
    );
  };
  const carregando = <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div>;

  // Resumo da torre escolhida — abas Unidades e Torres (Torres desde 29/11/2026, "aplique o mesmo design da aba unidades
  // na aba torres") —, ACIMA da tabela (guia §6.14), na linha do seletor de torre e À DIREITA dele (guia §19.1.1):
  // a área da torre escolhida como soma — "1.456 m² privativa + 880 m² comum = 2.336 m²" — e o total do empreendimento
  // em cinza no fim. Enxuto desde 29/11/2026 ("não ficou poluído e confuso?"): a contagem de unidades saiu (está no
  // botão da torre e na sub-aba), e as quatro cores viraram uma. Parte zerada não entra; uma parte só, sem "=".
  // Com uma torre só não há seletor nem complemento, e o resumo é o do empreendimento (inclui as comuns sem torre).
  const todasAsUnidades = Object.values(unitsByTower).flat();
  const areasDe = (us: EmpreendimentoUnit[], comum: number) => {
    const priv = us.reduce((s, u) => s + (u.private_area ?? 0), 0);
    return { n: us.length, priv, comum, total: priv + comum };
  };
  const m2 = (v: number) => `${fmt(v)} m²`;
  const resumoDaTorre = (antes: ItemDoResumo[] = []) => {
    if (!torreAtual || (todasAsUnidades.length === 0 && antes.length === 0)) return null;
    const geral = areasDe(todasAsUnidades, areaComumDe(() => true));
    const variasTorres = towers.length > 1;
    const daTorre = variasTorres
      ? areasDe(unitsByTower[torreAtual.id] ?? [], areaComumDe(a => a.tower_id === torreAtual.id))
      : geral;
    const partes = [
      daTorre.priv > 0 && { valor: m2(daTorre.priv), rotulo: 'privativa', titulo: 'Soma da área privativa das unidades' },
      daTorre.comum > 0 && { valor: m2(daTorre.comum), rotulo: 'comum',
        titulo: variasTorres ? 'Das áreas comuns desta torre (aba Áreas comuns), sem as vendáveis' : 'Das áreas comuns cadastradas (aba Áreas comuns), sem as vendáveis' },
    ].filter(Boolean) as { valor: string; rotulo: string; titulo: string }[];
    return (
      <ResumoDoEscopo
        data-testid="resumo-da-torre"
        antes={antes}
        partes={partes}
        total={partes.length > 1 ? { valor: m2(daTorre.total), titulo: 'Área privativa das unidades + área comum da aba Áreas comuns' } : undefined}
        complementoTitulo={`Todas as torres (${geral.n} unidades); inclui as áreas comuns do empreendimento (sem torre)`}
        complemento={variasTorres && geral.total > 0 && <span data-testid="total-geral">empreendimento {m2(geral.total)}</span>}
      />
    );
  };

  return (
    <div className="space-y-3">
      {/* Nível 2 (sublinhado, sem ícone — guia §19.1.1): a aba Torres & Unidades, de cima, já usa o trilho. */}
      {/* A faixa cinza a 8 px das bordas do card, como o trilho da barra de abas de cima (30/11/2026, "a cor cinza ficou
          longe dos cantos… seguir o espaçamento da barra de abas"): o card tem px-4 pt-1, daí -mx-2 e mt-1. */}
      <TabsBar nivel={2} className="-mx-2 mt-1" tabs={abas} value={aba} onChange={id => void trocarAba(id)} />

      {/* Terreno — dado do empreendimento (não de uma torre), 1 por empreendimento. Mora em TerrenoSecao desde
          09/11/2026 (a Visão Geral e a aba de unidade única usam a mesma). */}
      {aba === 'terreno' && empreendimento && (
        <TerrenoSecao naSubAba empreendimentoId={empreendimentoId} empreendimento={empreendimento} onTerrenoSaved={onTerrenoSaved} somenteLeitura={somenteLeitura} />
      )}

      {/* Unidades — uma torre por vez: com 200 unidades por torre, as tabelas empilhadas viravam uma página sem fim. */}
      {aba === 'unidades' && (loading ? carregando : torreAtual && (
        <section className={blocoCls} aria-label="Unidades" data-testid="secao-unidades">
          {/* Escopo e o resumo dele numa linha só: seletor de torre → números da torre → total geral. */}
          {linhaDoEscopo('escopo-de-unidades')}
          {/* Só leitura: a UnitEditor desliga o que edita e deixa buscar, agrupar e exportar (29/11/2026). */}
          <UnitEditor key={torreAtual.id} tower={torreAtual} floors={floorsByTower[torreAtual.id]} onUnitsChange={handleUnitsChange} onTowerChange={handleTowerChange}
            acoesDaBarra={acoesDaPlanilhaDeUnidades} somenteLeitura={somenteLeitura} />
        </section>
      ))}

      {/* Áreas comuns — do empreendimento inteiro (uma tabela só, agrupada por torre): são dezenas de linhas, não centenas. */}
      {aba === 'areas-comuns' && empreendimento && (loading ? carregando : (
        <AreasComunsSecao
          empreendimentoId={empreendimentoId}
          towers={towers}
          floorsByTower={floorsByTower}
          unitsByTower={unitsByTower}
          onUnidadesAtualizadas={handleUnidadesRateadas}
          onAreasChange={setAreasComuns}
          somenteLeitura={somenteLeitura}
          nomeDoEmpreendimento={empreendimento.name}
        />
      ))}

      {/* Mapa do lazer (E5, 05/12/2026): do empreendimento inteiro, sem seletor de torre. */}
      {aba === 'lazer' && empreendimento && (
        <section className={blocoCls} aria-label="Mapa do lazer" data-testid="secao-mapa-do-lazer">
          <fieldset disabled={travado} title={somenteLeitura} className="imovib-ro min-w-0 border-0 m-0 p-0">
            <MapaDoLazerSecao empreendimentoId={empreendimentoId} organizationId={organizationId} somenteLeitura={somenteLeitura} />
          </fieldset>
        </section>
      )}

      {/* Vista da janela (Espelho de Vendas 3D, F6 — 10/11/2026), por torre. */}
      {aba === 'vista' && empreendimento && (loading ? carregando : torreAtual && (
        <section className={blocoCls} aria-label="Vista da janela" data-testid="secao-vistas">
          {seletorDeTorre}
          <fieldset disabled={travado} title={somenteLeitura} className="imovib-ro min-w-0 border-0 m-0 p-0">
            <VistasDaTorreSecao key={torreAtual.id} towerId={torreAtual.id} towerName={torreAtual.name} empreendimentoId={empreendimentoId} organizationId={organizationId} somenteLeitura={somenteLeitura} unidadesDaTorre={unitsByTower[torreAtual.id]} />
          </fieldset>
        </section>
      ))}

      {aba === 'torres' && (
      <section className={blocoCls} aria-label="Torres" data-testid="secao-torres">
        {/* O mesmo desenho da aba Unidades (29/11/2026): seletor à esquerda, resumo da torre à direita e "Nova torre"
            fechando a linha. Saiu o título "Torres · 2 torres" — a sub-aba ativa já diz isso. Desde 29/11/2026 ("remova
            esta linha e mova a quantidade de pavimentos junto com resumo a direita") o cabeçalho do card da torre saiu:
            pavimentos, un/pav, pé-direito e térreo abrem o resumo; obra vinculada, editar e excluir vão antes de "Nova
            torre"; editar abre os campos acima dos Pavimentos. Com uma torre só (sem seletor), o nome dela abre a linha. */}
        {(() => {
          const tower = !loading ? torreAtual : undefined;
          const novaTorre = (
            <span title={somenteLeitura}>
              <Button onClick={abrirNovaTorre} disabled={travado}>
                <Plus className="w-[15px] h-[15px]" /> Nova torre
              </Button>
            </span>
          );
          if (!tower) return linhaDoEscopo('escopo-de-torres', novaTorre);
          const linkedObra = orgProjects.find(p => p.id === tower.project_id);
          // Nº de pavimentos da torre vazio → o do cadastro de pavimentos (ou o das unidades), com a origem na dica.
          const pav = pavimentosDaTorre(tower.floors_count, floorsByTower[tower.id], unitsByTower[tower.id] ?? []);
          const daTorre: ItemDoResumo[] = [
            pav
              ? { valor: String(pav.n), rotulo: 'pav.', titulo: ORIGEM_DOS_PAVIMENTOS[pav.fonte], 'data-testid': 'pavimentos-da-torre' }
              : { valor: 'sem pavimentos' },
            ...(tower.units_per_floor ? [{ valor: String(tower.units_per_floor), rotulo: 'un/pav' }] : []),
            ...(tower.pe_direito_padrao_m != null ? [{ valor: `${Number(tower.pe_direito_padrao_m).toFixed(2).replace('.', ',')} m`, rotulo: 'pé-direito' }] : []),
            ...(tower.elevacao_terreo_m != null ? [{ valor: `${fmtElevacao(Number(tower.elevacao_terreo_m))} m`, rotulo: 'térreo' }] : []),
          ];
          const acoes = (
            <>
              {linkedObra ? (
                <span className="text-xs font-semibold px-2.5 h-9 inline-flex items-center rounded-[6px] bg-emerald-50 text-emerald-600 gap-1.5">
                  <HardHat className="w-3.5 h-3.5" /> {linkedObra.name}
                </span>
              ) : (
                <span className="text-xs font-medium px-2.5 h-9 inline-flex items-center text-gray-600">
                  Sem obra — vincule em Editar Empreendimento
                </span>
              )}
              <fieldset disabled={travado} title={somenteLeitura} className="imovib-ro min-w-0 border-0 p-0 m-0 inline-flex items-center gap-1">
                <ActionIconButton kind="edit" title="Editar torre" onClick={() => startEdit(tower)} />
                <ActionIconButton kind="delete" onClick={() => handleDelete(tower)} />
              </fieldset>
              {novaTorre}
            </>
          );
          const nome = <span className="text-sm font-semibold text-gray-900" data-testid="nome-da-torre">{tower.name}</span>;
          return linhaDoEscopo('escopo-de-torres', acoes, daTorre, nome);
        })()}

      {loading ? (
        <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div>
      ) : towers.length === 0 ? (
        <TorreEmpty icon={Building} text="Nenhuma torre ou bloco cadastrado. Comece por &quot;Nova torre&quot;." />
      ) : (
        // Uma torre por vez (29/11/2026, "inves das torres estarem empilhadas … cada torre em uma subaba própria"):
        // o mesmo seletor de Unidades; abaixo da linha, os Pavimentos da torre escolhida.
        <div className="space-y-3">
          {torreAtual && [torreAtual].map(tower => {
            const isEditing = editingId === tower.id;

            const editHeader = (
              <div className="flex items-center gap-2 flex-1 flex-wrap">
                <input className={editInputCls} placeholder="Nome da torre" value={editForm.name}
                  onChange={e => setEditForm(p => ({ ...p, name: e.target.value }))} autoFocus />
                <input className={`${editInputCls} w-28`} placeholder="Nº pav." type="number" value={editForm.floors_count}
                  onChange={e => setEditForm(p => ({ ...p, floors_count: e.target.value }))} />
                <input className={`${editInputCls} w-32`} placeholder="Un./pav." type="number" value={editForm.units_per_floor}
                  onChange={e => setEditForm(p => ({ ...p, units_per_floor: e.target.value }))} />
                <input className={`${editInputCls} w-36`} placeholder="Pé-direito (m)" inputMode="decimal" aria-label="Pé-direito padrão (m)"
                  value={editForm.pe_direito_padrao_m} onChange={e => setEditForm(p => ({ ...p, pe_direito_padrao_m: e.target.value }))} />
                <input className={`${editInputCls} w-40`} placeholder="Elevação térreo (m)" inputMode="decimal" aria-label="Elevação do térreo (m)"
                  value={editForm.elevacao_terreo_m} onChange={e => setEditForm(p => ({ ...p, elevacao_terreo_m: e.target.value }))} />
                <button onClick={() => handleSaveEdit(tower)} className="h-9 w-9 flex items-center justify-center bg-emerald-50 hover:bg-emerald-100 text-emerald-600 rounded-[6px]">
                  <Check className="w-4 h-4" />
                </button>
                <button onClick={() => setEditingId(null)} className="h-9 w-9 flex items-center justify-center bg-gray-50 hover:bg-gray-100 text-gray-500 rounded-[6px]">
                  <X className="w-4 h-4" />
                </button>
              </div>
            );

            return (
              <div key={tower.id} className="space-y-3">
                {isEditing && <div data-testid="editar-torre">{editHeader}</div>}
                {/* Só os Pavimentos: Unidades e Vista da janela têm sub-aba própria (25/11/2026). */}
                <fieldset disabled={travado} title={somenteLeitura} className="imovib-ro min-w-0 border-0 m-0 p-0">
                  <section className="rounded-[10px] border border-gray-200 bg-white p-4" aria-label="Pavimentos" data-testid="secao-pavimentos">
                    <FloorEditor tower={tower} onFloorsChange={handleFloorsChange} unidades={unitsByTower[tower.id]} />
                  </section>
                </fieldset>
              </div>
            );
          })}
        </div>
      )}

      {/* Distância entre torres (28/10/2026): com 2 torres ou mais, uma por par. Só com o empreendimento em mãos. */}
      {empreendimento && pares.length > 0 && (
        <fieldset disabled={travado} title={somenteLeitura} className="imovib-ro min-w-0 border-0 p-0 m-0">
          <form onSubmit={handleSaveDistancias} className="space-y-3 rounded-[10px] border border-gray-100 bg-gray-50/40 p-4" data-testid="distancias-entre-torres">
            <div className="flex items-center gap-2">
              <MoveHorizontal className="w-4 h-4 text-gray-400" />
              <p className="text-sm font-semibold text-gray-700">Distância entre torres</p>
            </div>
            <p className="text-xs text-gray-500">
              A menor distância entre as faces de cada par, em metros (0 = torres encostadas). A Planta Inteligente confere os blocos, o Gerar massa usa e o "Ajustar ao Empreendimento" afasta as torres.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-x-6 gap-y-3">
              {pares.map(([a, b]) => {
                const k = chaveDoPar(a.id, b.id);
                return (
                  <div key={k} className="space-y-1.5">
                    <label htmlFor={`distancia-${k}`} className={rotuloCls}>{a.name} ↔ {b.name} (m)</label>
                    <input id={`distancia-${k}`} className={inputCls} inputMode="decimal" placeholder="ex: 6,00"
                      value={distanciaForm[k] ?? textoSalvo(a.id, b.id)} onChange={e => setDistanciaForm(p => ({ ...p, [k]: e.target.value }))} />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end">
              <span title={!distanciasDirty ? 'Nada mudou nas distâncias.' : undefined}>
                <Button type="submit" disabled={savingDistancias || !distanciasDirty}>
                  {savingDistancias ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-[15px] h-[15px]" />}
                  Salvar distâncias
                </Button>
              </span>
            </div>
          </form>
        </fieldset>
      )}

      </section>
      )}

      {/* Tipologias: Plantas por tipologia (Espelho de Vendas 3D, F5 — 10/11/2026). Desde 29/11/2026 com o seletor de
          torre, como as demais sub-abas: a lista mostra as tipologias das unidades da torre escolhida. A planta continua
          sendo da tipologia no empreendimento (a mesma imagem em toda torre que a usa). */}
      {aba === 'tipologias' && empreendimento && towers.length > 0 && torreAtual && (
        <section className="space-y-3" aria-label="Tipologias" data-testid="secao-tipologias">
          {seletorDeTorre}
          <PlantasPorTipologiaSecao
            empreendimentoId={empreendimentoId}
            organizationId={organizationId}
            buildingId={empreendimento.commercial_building_id}
            somenteLeitura={somenteLeitura}
            recarga={unitsByTower}
            torreId={seletorDeTorre ? torreAtual.id : null}
          />
        </section>
      )}

      {/* Decorado por tipologia (F8): o corte 3D mobiliado e os ambientes. Sub-aba própria desde 29/11/2026 ("crie uma
          nova aba para o painel Decorado por tipologia"), com o mesmo seletor de torre da aba Tipologias. */}
      {aba === 'decorado' && empreendimento && towers.length > 0 && torreAtual && (
        <section className="space-y-3" aria-label="Decorado" data-testid="secao-decorado">
          {seletorDeTorre}
          <DecoradoPorTipologiaSecao
            empreendimentoId={empreendimentoId}
            organizationId={organizationId}
            buildingId={empreendimento.commercial_building_id}
            somenteLeitura={somenteLeitura}
            recarga={unitsByTower}
            torreId={seletorDeTorre ? torreAtual.id : null}
          />
        </section>
      )}

      {/* Painel: Nova torre. O conteúdo só existe aberto — o Sheet fechado mantém os
          filhos no DOM, e campos invisíveis ainda recebem Tab e leitor de tela. */}
      <ImportarPlanilhaSheet<GravacaoDeUnidade>
        open={importandoUnidades}
        onClose={() => setImportandoUnidades(false)}
        titulo="Importar unidades"
        descricao="Uma linha por unidade, de todas as torres. A torre precisa existir; a unidade é reconhecida pelo número dentro da torre."
        arquivoModelo="modelo-unidades.xlsx"
        gerarModelo={() => gerarPlanilha({ aba: ABA_UNIDADES, colunas: COLUNAS_UNIDADES, linhas: [], instrucoes: INSTRUCOES_UNIDADES })}
        planejar={async dados => {
          const { linhas, erro } = await lerPlanilha(dados, ABA_UNIDADES);
          if (erro) return { plano: [], erro };
          return planejarUnidades({ linhas, torres: towers, unidadesPorTorre: unitsByTower, pavimentosPorTorre: floorsByTower });
        }}
        identificacao={[{ rotulo: 'Torre', largura: 110 }, { rotulo: 'Unidade', largura: 90 }]}
        gravar={gravarUnidadeDaPlanilha}
        onImportado={() => void load()}
        storageKey="empreendimento:unidades:importacao"
      />

      <Sheet open={novaTorreAberta} onClose={fecharNovaTorre} size="md" dirty={novaTorre.dirty}>
        {novaTorreAberta && <>
        <SheetHeader onClose={pedirFecharNovaTorre}>
          <SheetTitle>Nova torre</SheetTitle>
          {empreendimento && <SheetDescription>{empreendimento.name}</SheetDescription>}
        </SheetHeader>
        <form onSubmit={handleAdd} className="flex-1 flex flex-col min-h-0">
          <SheetPanel className="p-6">
            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
              <div className="space-y-1.5 col-span-2">
                <label htmlFor="nova-torre-nome" className={rotuloCls}>Nome *</label>
                <input id="nova-torre-nome" className={`${inputCls} ${erroNomeTorre ? 'border-red-300' : ''}`}
                  placeholder="ex: Torre A, Bloco 1" value={form.name}
                  onChange={e => patchTorre({ name: e.target.value })}
                  aria-invalid={!!erroNomeTorre} />
                {erroNomeTorre && <p className="text-xs text-red-600">{erroNomeTorre}</p>}
              </div>
              <div className="space-y-1.5">
                <label htmlFor="nova-torre-pav" className={rotuloCls}>Nº de pavimentos</label>
                <input id="nova-torre-pav" className={inputCls} type="number" min="0" value={form.floors_count}
                  onChange={e => patchTorre({ floors_count: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="nova-torre-upf" className={rotuloCls}>Unidades por pavimento</label>
                <input id="nova-torre-upf" className={inputCls} type="number" min="0" value={form.units_per_floor}
                  onChange={e => patchTorre({ units_per_floor: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="nova-torre-pd" className={rotuloCls}>Pé-direito padrão (m)</label>
                <input id="nova-torre-pd" className={inputCls} inputMode="decimal" placeholder="ex: 3,00" value={form.pe_direito_padrao_m}
                  onChange={e => patchTorre({ pe_direito_padrao_m: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="nova-torre-elev" className={rotuloCls}>Elevação do térreo (m)</label>
                <input id="nova-torre-elev" className={inputCls} inputMode="decimal" placeholder="+0,00" value={form.elevacao_terreo_m}
                  onChange={e => patchTorre({ elevacao_terreo_m: e.target.value })} />
              </div>
              <p className="col-span-2 text-xs text-gray-500">
                Depois de criar, cadastre os pavimentos no card da torre e as unidades na aba Unidades.
              </p>
            </div>
          </SheetPanel>
          <SheetFooter>
            <Button type="button" variant="ghost" onClick={pedirFecharNovaTorre}>Cancelar</Button>
            <Button type="submit" disabled={saving}>
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              Salvar torre
            </Button>
          </SheetFooter>
        </form>
        </>}
      </Sheet>
    </div>
  );
};

export default TowerEditor;
