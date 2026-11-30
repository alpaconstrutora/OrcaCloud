// components/empreendimento/AreasComunsSecao.tsx
//
// Sub-aba "Áreas comuns" de Torres & Unidades (28/11/2026, docs/planos/2026-11-28-areas-comuns-circulacao.md):
// circulação vertical e horizontal, lazer, técnica, garagem… do empreendimento ou de uma torre, ligadas ao
// pavimento-modelo (a área é a de UM andar e multiplica pelas repetições). "Ratear nas unidades" distribui o total
// no `common_area` das unidades pela área privativa, com prévia antes → depois; a área comum de cada unidade
// continua editável à mão na aba Unidades (decisão do usuário: "as duas opções manualmente e rateio automatico").
// Substitui o CommonAreaEditor, que nunca foi montado em tela nenhuma.
//
// Elevação (29/11/2026, docs/planos/2026-11-29-unidades-barra-e-elevacao.md): a do pavimento escolhido (1º andar do
// pavimento-modelo) vem sozinha; digitar outra grava como manual (`utils/empreendimentoElevacao.ts`). A lista também
// sobe para o pai (`onAreasChange`): os totais da aba Unidades e do card da torre usam a área comum daqui.
import React from 'react';
import { Plus, Loader2, Trees, Split, AlertCircle, Download, Upload } from 'lucide-react';
import { saveAs } from 'file-saver';
import StandardTable, { type StandardTableColumn } from '../ui/StandardTable';
import ActionIconButton from '../ui/ActionIconButton';
import Button from '../ui/Button';
import { ResumoDoEscopo } from '../ui/ResumoDoEscopo';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel, SheetFooter } from '../ui/sheet';
import { useConfirm } from '../ui/confirm';
import { useToast } from '../../hooks/useToast';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import { empreendimentoService } from '../../services/empreendimentoService';
import { CABECALHO_TABELA } from '../ui/cabecalhoDeTabela';
import ImportarPlanilhaSheet from './ImportarPlanilhaSheet';
import { SeletorDeTorre } from './SeletorDeTorre';
import { gerarPlanilha, lerPlanilha } from '../../utils/planilhaXlsx';
import {
  ABA_AREAS_COMUNS, COLUNAS_AREAS_COMUNS, INSTRUCOES_AREAS_COMUNS, linhasDaExportacaoDeAreasComuns, planejarAreasComuns,
  type GravacaoDeAreaComum,
} from '../../utils/empreendimentoAreasComunsPlanilha';
import {
  ATALHOS_DE_AREA_COMUM, CATEGORIAS_DE_AREA_COMUM, areaTotalDaAreaComum, ratearAreasComuns, repeticoesDaAreaComum, rotuloDaCategoria,
  type Rateio,
} from '../../utils/empreendimentoAreasComuns';
import {
  elevacaoDigitavel, elevacaoDoAndar, elevacaoEfetiva, elevacaoParaGravar, pisosDaTorre, textoDaElevacao,
  MSG_ELEVACAO_DIGITADA, TITULO_DA_ORIGEM,
} from '../../utils/empreendimentoElevacao';
import type { PisoDaTorre } from '../../utils/blueprintEstruturaDaTorre';
import type {
  CommonAreaCategory, EmpreendimentoCommonArea, EmpreendimentoFloor, EmpreendimentoTower, EmpreendimentoUnit,
} from '../../types';

interface Props {
  empreendimentoId: string;
  towers: EmpreendimentoTower[];
  floorsByTower: Record<string, EmpreendimentoFloor[]>;
  unitsByTower: Record<string, EmpreendimentoUnit[]>;
  /** Unidades gravadas pelo rateio — o pai atualiza a lista (total geral da aba Unidades). */
  onUnidadesAtualizadas: (unidades: EmpreendimentoUnit[]) => void;
  /** A lista mudou (carregou, criou, editou, excluiu, importou) — o pai soma a área comum nos totais. */
  onAreasChange?: (areas: EmpreendimentoCommonArea[]) => void;
  somenteLeitura?: string;
  /** Nome do arquivo exportado (o nome do empreendimento). */
  nomeDoEmpreendimento?: string;
}

const COLUNAS: StandardTableColumn[] = [
  { key: 'name', label: 'Nome', sortable: true, width: 200 },
  { key: 'category', label: 'Categoria', sortable: true, width: 170 },
  { key: 'torre', label: 'Torre', sortable: true, width: 140 },
  { key: 'pavimento', label: 'Pavimento', sortable: true, width: 170 },
  { key: 'elevacao', label: 'Elevação', sortable: true, width: 170 },
  { key: 'area', label: 'Área por andar (m²)', sortable: true, width: 150, align: 'right' },
  { key: 'andares', label: 'Andares', sortable: true, width: 90, align: 'right' },
  { key: 'total', label: 'Área total (m²)', sortable: true, width: 140, align: 'right' },
  { key: 'vendavel', label: 'Vendável', sortable: true, width: 100 },
];

const SEM_TORRE = '';
/** A opção do seletor para as áreas sem torre (do empreendimento) — e as de torre já removida. */
const DO_EMPREENDIMENTO = 'empreendimento';
const fmt = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inputCls = 'w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all disabled:bg-gray-50 disabled:cursor-not-allowed enabled:hover:border-gray-400';
const rotuloCls = 'block text-xs font-semibold text-slate-500';

type Form = { name: string; category: CommonAreaCategory; tower_id: string; floor_id: string; elevacao_m: string; area: string; is_vendavel: boolean; description: string };
const formVazio = (torreId = SEM_TORRE): Form => ({ name: '', category: 'CIRCULACAO_HORIZONTAL', tower_id: torreId, floor_id: '', elevacao_m: '', area: '', is_vendavel: false, description: '' });
const SEM_PISOS: ReadonlyMap<number, PisoDaTorre> = new Map();
const lerArea = (s: string): number | null | false => {
  const t = s.trim().replace(/\./g, '').replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : false;
};

export const AreasComunsSecao: React.FC<Props> = ({ empreendimentoId, towers, floorsByTower, unitsByTower, onUnidadesAtualizadas, onAreasChange, somenteLeitura, nomeDoEmpreendimento }) => {
  const travado = !!somenteLeitura;
  const confirm = useConfirm();
  const { showToast } = useToast();
  const [areas, setAreas] = React.useState<EmpreendimentoCommonArea[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [erroAoCarregar, setErroAoCarregar] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setErroAoCarregar(false);
    try {
      setAreas(await empreendimentoService.listCommonAreas(empreendimentoId));
    } catch (err) {
      console.error('[AreasComunsSecao] erro ao carregar:', err);
      setErroAoCarregar(true);
    } finally {
      setLoading(false);
    }
  }, [empreendimentoId]);
  React.useEffect(() => { load(); }, [load]);
  // Só depois de carregar sem erro: a lista vazia do 1º render (ou da falha) zeraria os totais do pai.
  React.useEffect(() => { if (!loading && !erroAoCarregar) onAreasChange?.(areas); }, [areas, loading, erroAoCarregar, onAreasChange]);

  const pavimentos = React.useMemo(
    () => new Map(Object.values(floorsByTower).flat().map(f => [f.id, f] as const)),
    [floorsByTower],
  );
  // A elevação de cada andar de cada torre — a mesma conta da tabela de Pavimentos (aba Torres).
  const pisosPorTorre = React.useMemo(
    () => new Map(towers.map(t => [t.id, pisosDaTorre({ ...t, units: unitsByTower[t.id] ?? t.units }, floorsByTower[t.id] ?? [])] as const)),
    [towers, unitsByTower, floorsByTower],
  );
  /** A elevação do pavimento escolhido (o 1º andar dele), em metros. */
  const elevacaoDoPavimento = React.useCallback((torreId: string | null | undefined, floorId: string | null | undefined) => {
    const f = floorId ? pavimentos.get(floorId) : undefined;
    return f && torreId ? elevacaoDoAndar(pisosPorTorre.get(torreId) ?? SEM_PISOS, f.floor_number) : undefined;
  }, [pavimentos, pisosPorTorre]);
  const elevacaoDaArea = React.useCallback((a: EmpreendimentoCommonArea) => {
    const f = a.floor_id ? pavimentos.get(a.floor_id) : undefined;
    const pisos = a.tower_id ? pisosPorTorre.get(a.tower_id) ?? SEM_PISOS : SEM_PISOS;
    const de = f ? f.floor_number : a.floor;
    const ate = f ? f.floor_number + Math.max(1, f.repeat_count || 1) - 1 : undefined;
    return elevacaoEfetiva(a.elevacao_m, pisos, de, ate);
  }, [pavimentos, pisosPorTorre]);
  const nomeDaTorre = React.useCallback((id?: string | null) => (id ? towers.find(t => t.id === id)?.name ?? 'Torre removida' : 'Empreendimento'), [towers]);
  const rotuloDoPavimento = React.useCallback((id?: string | null) => {
    const f = id ? pavimentos.get(id) : undefined;
    if (!f) return '—';
    const reps = Math.max(1, f.repeat_count || 1);
    return reps > 1 ? `${f.name} (${f.floor_number}º ao ${f.floor_number + reps - 1}º)` : f.name;
  }, [pavimentos]);

  // ── Uma torre por vez (29/11/2026, "faça o mesmo na aba Áreas comuns") ─────
  // O seletor da aba Unidades, mais "Sem torre" para as áreas do empreendimento — só quando há alguma (29/11/2026:
  // "Empreendimento · 0" parecia uma torre). A tabela e os cards são da escolhida (a 1ª até o usuário escolher);
  // a planilha e o rateio continuam do empreendimento inteiro.
  const [torreEscolhida, setTorreEscolhida] = React.useState<string | null>(null);
  const opcoesDeTorre = React.useMemo(() => {
    const idsDasTorres = new Set(towers.map(t => t.id));
    const contar = (f: (a: EmpreendimentoCommonArea) => boolean) => (loading ? undefined : areas.filter(f).length);
    const semTorre = contar(a => !a.tower_id || !idsDasTorres.has(a.tower_id));
    return [
      ...towers.map(t => ({ id: t.id, rotulo: t.name, n: contar(a => a.tower_id === t.id) })),
      ...(semTorre ? [{ id: DO_EMPREENDIMENTO, rotulo: 'Sem torre', n: semTorre }] : []),
    ];
  }, [towers, areas, loading]);
  // Sem torre cadastrada, o seletor não aparece e tudo é do empreendimento.
  const escopo = opcoesDeTorre.some(o => o.id === torreEscolhida) ? torreEscolhida! : opcoesDeTorre[0]?.id ?? DO_EMPREENDIMENTO;
  const doEscopo = React.useCallback((a: EmpreendimentoCommonArea) => (escopo === DO_EMPREENDIMENTO
    ? !a.tower_id || !towers.some(t => t.id === a.tower_id)
    : a.tower_id === escopo), [escopo, towers]);
  const areasDoEscopo = React.useMemo(() => areas.filter(doEscopo), [areas, doEscopo]);

  // ── Totais (acima da tabela, guia §6.14) — da escolha do seletor (29/11/2026) ──
  const total = (lista: EmpreendimentoCommonArea[], filtro: (a: EmpreendimentoCommonArea) => boolean = () => true) =>
    lista.filter(a => !a.is_vendavel && filtro(a)).reduce((s, a) => s + areaTotalDaAreaComum(a, pavimentos), 0);
  const m2 = (v: number) => (v > 0 ? `${fmt(v)} m²` : '—');
  const totalHorizontal = total(areasDoEscopo, a => a.category === 'CIRCULACAO_HORIZONTAL');
  const totalVertical = total(areasDoEscopo, a => a.category === 'CIRCULACAO_VERTICAL');
  const totalOutras = total(areasDoEscopo, a => a.category !== 'CIRCULACAO_HORIZONTAL' && a.category !== 'CIRCULACAO_VERTICAL');
  // Do empreendimento inteiro: o rateio é de todas as torres.
  const totalCadastrado = total(areas);
  // "Área comum nas unidades": as unidades da torre escolhida (Sem torre: todas, porque recebem as do empreendimento),
  // comparadas com o que o rateio daria a elas — a torre recebe as dela e a sua parte das do empreendimento.
  const unidadesDoEscopo = escopo === DO_EMPREENDIMENTO ? Object.values(unitsByTower).flat() : unitsByTower[escopo] ?? [];
  const totalNasUnidades = unidadesDoEscopo.reduce((s, u) => s + (u.common_area ?? 0), 0);
  const previstoNasUnidades = React.useMemo(
    () => ratearAreasComuns({ areas, torres: towers, unidadesPorTorre: unitsByTower, pavimentos })
      .linhas.filter(l => escopo === DO_EMPREENDIMENTO || l.torreId === escopo).reduce((s, l) => s + l.depois, 0),
    [areas, towers, unitsByTower, pavimentos, escopo],
  );
  const diferenca = Math.round((previstoNasUnidades - totalNasUnidades) * 100) / 100;

  // ── Criar / editar (Sheet) ────────────────────────────────────────────────
  const [editando, setEditando] = React.useState<EmpreendimentoCommonArea | 'nova' | null>(null);
  const [form, setForm] = React.useState<Form>(formVazio());
  const [erroNome, setErroNome] = React.useState<string>();
  const [erroArea, setErroArea] = React.useState<string>();
  const [erroElevacao, setErroElevacao] = React.useState<string>();
  const [saving, setSaving] = React.useState(false);
  const pendencia = useUnsavedChanges();
  const abrirNova = () => {
    // A área nova nasce na torre escolhida no seletor.
    setForm(formVazio(escopo === DO_EMPREENDIMENTO ? SEM_TORRE : escopo));
    setErroNome(undefined); setErroArea(undefined); setErroElevacao(undefined); pendencia.markSaved(); setEditando('nova');
  };
  const abrirEdicao = (a: EmpreendimentoCommonArea) => {
    setForm({
      name: a.name, category: a.category, tower_id: a.tower_id ?? SEM_TORRE, floor_id: a.floor_id ?? '',
      // A digitada; sem ela, a do pavimento (o campo mostra o valor que vale).
      elevacao_m: elevacaoDigitavel(a.elevacao_m ?? elevacaoDoPavimento(a.tower_id, a.floor_id)),
      area: a.area != null ? String(a.area).replace('.', ',') : '', is_vendavel: !!a.is_vendavel, description: a.description ?? '',
    });
    setErroNome(undefined); setErroArea(undefined); setErroElevacao(undefined); pendencia.markSaved(); setEditando(a);
  };
  const fechar = () => { setEditando(null); pendencia.markSaved(); };
  const pedirFechar = async () => { if (await pendencia.confirmDiscard()) fechar(); };
  const patch = (p: Partial<Form>) => {
    setForm(prev => {
      const next = { ...prev, ...p, ...('tower_id' in p && p.tower_id !== prev.tower_id ? { floor_id: '' } : {}) };
      // Trocar o pavimento (ou a torre) puxa a elevação do pavimento novo.
      if (next.floor_id !== prev.floor_id && !('elevacao_m' in p)) next.elevacao_m = elevacaoDigitavel(elevacaoDoPavimento(next.tower_id, next.floor_id));
      return next;
    });
    if ('name' in p) setErroNome(undefined);
    if ('area' in p) setErroArea(undefined);
    if ('elevacao_m' in p || 'floor_id' in p || 'tower_id' in p) setErroElevacao(undefined);
    pendencia.markDirty();
  };
  const pavimentosDaTorreDoForm = form.tower_id ? floorsByTower[form.tower_id] ?? [] : [];
  const areaDoForm = lerArea(form.area);
  const repsDoForm = form.floor_id ? Math.max(1, pavimentos.get(form.floor_id)?.repeat_count || 1) : 1;
  const elevacaoDoPavimentoDoForm = elevacaoDoPavimento(form.tower_id, form.floor_id);
  const elevacaoDoFormSegue = elevacaoParaGravar(form.elevacao_m, elevacaoDoPavimentoDoForm) === null;

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) { setErroNome('Informe o nome da área comum.'); return; }
    if (areaDoForm === false) { setErroArea('Área em m², ex.: 12,50 (ou vazio).'); return; }
    const elevacao = elevacaoParaGravar(form.elevacao_m, elevacaoDoPavimentoDoForm);
    if (elevacao === false) { setErroElevacao(MSG_ELEVACAO_DIGITADA); return; }
    const modelo = form.floor_id ? pavimentos.get(form.floor_id) : undefined;
    const dados = {
      name: form.name.trim(),
      category: form.category,
      tower_id: form.tower_id || null,
      floor_id: modelo?.id ?? null,
      // `floor` (inteiro) segue para quem ainda lê por número de andar: o 1º andar do modelo.
      floor: modelo ? modelo.floor_number : undefined,
      // null = segue o pavimento (igual à dele, ou vazio).
      elevacao_m: elevacao,
      area: areaDoForm ?? undefined,
      is_vendavel: form.is_vendavel,
      description: form.description.trim() || undefined,
    };
    setSaving(true);
    try {
      if (editando === 'nova') {
        const criada = await empreendimentoService.createCommonArea({ empreendimento_id: empreendimentoId, sort_order: areas.length, ...dados });
        setAreas(prev => [...prev, criada]);
        // A tabela vai para onde a área foi parar (outra torre ou Sem torre).
        setTorreEscolhida(criada.tower_id && towers.some(t => t.id === criada.tower_id) ? criada.tower_id : DO_EMPREENDIMENTO);
        showToast('Área comum cadastrada.', 'success');
      } else if (editando) {
        const salva = await empreendimentoService.updateCommonArea(editando.id, { ...dados, floor: modelo ? modelo.floor_number : (editando.floor_id ? undefined : editando.floor) });
        setAreas(prev => prev.map(a => (a.id === salva.id ? salva : a)));
        setTorreEscolhida(salva.tower_id && towers.some(t => t.id === salva.tower_id) ? salva.tower_id : DO_EMPREENDIMENTO);
        showToast('Área comum salva.', 'success');
      }
      fechar();
    } catch (err: any) {
      showToast(`Não foi possível salvar a área comum: ${err?.message ?? err}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const excluir = async (a: EmpreendimentoCommonArea) => {
    const ok = await confirm({
      title: 'Excluir área comum?',
      message: `"${a.name}" sai do empreendimento. A área comum já rateada nas unidades não muda até um novo rateio.`,
      variant: 'danger',
      confirmLabel: 'Excluir área comum',
    });
    if (!ok) return;
    try {
      await empreendimentoService.deleteCommonArea(a.id);
      setAreas(prev => prev.filter(x => x.id !== a.id));
      showToast('Área comum excluída.', 'success');
    } catch (err: any) {
      showToast(`Não foi possível excluir: ${err?.message ?? err}`, 'error');
    }
  };

  // ── Rateio nas unidades ──────────────────────────────────────────────────
  const [rateio, setRateio] = React.useState<Rateio | null>(null);
  const [aplicando, setAplicando] = React.useState(false);
  const abrirRateio = () => setRateio(ratearAreasComuns({ areas, torres: towers, unidadesPorTorre: unitsByTower, pavimentos }));
  const mudam = rateio ? rateio.linhas.filter(l => Math.round((l.antes ?? 0) * 100) !== Math.round(l.depois * 100)) : [];
  const aplicarRateio = async () => {
    if (!rateio) return;
    setAplicando(true);
    try {
      const resultados = await Promise.allSettled(mudam.map(l =>
        empreendimentoService.updateUnit(l.unitId, { common_area: l.depois, total_area: Math.round((l.privativa + l.depois) * 100) / 100 })));
      const gravadas = resultados.flatMap(r => (r.status === 'fulfilled' ? [r.value] : []));
      const falhas = resultados.length - gravadas.length;
      if (gravadas.length) onUnidadesAtualizadas(gravadas);
      if (falhas) {
        console.error('[AreasComunsSecao] rateio:', resultados.filter(r => r.status === 'rejected'));
        showToast(`${gravadas.length} unidade(s) atualizada(s); ${falhas} não foram gravadas. Tente ratear de novo.`, 'error');
      } else {
        showToast(`Área comum rateada em ${gravadas.length} unidade(s).`, 'success');
        setRateio(null);
      }
    } finally {
      setAplicando(false);
    }
  };
  const motivoSemRateio = travado ? somenteLeitura
    : totalCadastrado <= 0 ? 'Cadastre áreas comuns com metragem antes de ratear.'
    : Object.values(unitsByTower).flat().length === 0 ? 'O empreendimento ainda não tem unidades.'
    : undefined;

  // ── Tabela ───────────────────────────────────────────────────────────────
  const sortValue = (key: string, a: EmpreendimentoCommonArea) => {
    switch (key) {
      case 'category': return rotuloDaCategoria(a.category);
      case 'torre': return nomeDaTorre(a.tower_id);
      case 'pavimento': return a.floor_id ? pavimentos.get(a.floor_id)?.floor_number ?? null : null;
      case 'elevacao': return elevacaoDaArea(a)?.m ?? null;
      case 'area': return a.area ?? null;
      case 'andares': return repeticoesDaAreaComum(a, pavimentos);
      case 'total': return areaTotalDaAreaComum(a, pavimentos);
      case 'vendavel': return !!a.is_vendavel;
      default: return a.name;
    }
  };
  const cor = (c: CommonAreaCategory) => CATEGORIAS_DE_AREA_COMUM.find(x => x.id === c)?.cor ?? 'text-gray-600';
  const renderCell = (key: string, a: EmpreendimentoCommonArea) => {
    switch (key) {
      case 'name': return <span className="block truncate text-sm font-normal text-gray-700" title={a.description ? `${a.name} — ${a.description}` : a.name}>{a.name}</span>;
      case 'category': return <span className={`text-sm font-normal ${cor(a.category)}`}>{rotuloDaCategoria(a.category)}</span>;
      case 'torre': return <span className="block truncate text-sm font-normal text-gray-700">{nomeDaTorre(a.tower_id)}</span>;
      case 'pavimento': return <span className="block truncate text-sm font-normal text-gray-600" title={rotuloDoPavimento(a.floor_id)}>{rotuloDoPavimento(a.floor_id)}</span>;
      case 'elevacao': {
        const e = elevacaoDaArea(a);
        return <span className="block truncate text-sm font-normal text-gray-600" data-testid="elevacao-da-area" title={e ? TITULO_DA_ORIGEM[e.origem] : undefined}>{textoDaElevacao(e)}</span>;
      }
      case 'area': return <span className="text-sm font-normal text-gray-600">{a.area != null ? fmt(Number(a.area)) : '—'}</span>;
      case 'andares': return <span className="text-sm font-normal text-gray-600">{repeticoesDaAreaComum(a, pavimentos)}</span>;
      case 'total': { const t = areaTotalDaAreaComum(a, pavimentos); return <span className="text-sm font-normal text-gray-700">{t > 0 ? fmt(t) : '—'}</span>; }
      case 'vendavel': return <span className={`text-sm font-normal ${a.is_vendavel ? 'text-amber-700' : 'text-gray-600'}`}>{a.is_vendavel ? 'Sim' : 'Não'}</span>;
      default: return null;
    }
  };

  // ── Planilha Excel (28/11/2026, docs/planos/2026-11-28-planilha-unidades-e-areas-comuns.md) ─────────
  const [importando, setImportando] = React.useState(false);
  const exportar = async () => {
    try {
      const blob = await gerarPlanilha({
        aba: ABA_AREAS_COMUNS, colunas: COLUNAS_AREAS_COMUNS, instrucoes: INSTRUCOES_AREAS_COMUNS,
        linhas: linhasDaExportacaoDeAreasComuns(areas, towers, pavimentos, pisosPorTorre),
      });
      saveAs(blob, `areas-comuns${nomeDoEmpreendimento ? `-${nomeDoEmpreendimento}` : ''}.xlsx`);
    } catch (err: any) {
      showToast(`Não foi possível exportar: ${err?.message ?? err}`, 'error');
    }
  };
  const gravarDaPlanilha = (g: GravacaoDeAreaComum) => (g.tipo === 'criar'
    ? empreendimentoService.createCommonArea(g.dados)
    : empreendimentoService.updateCommonArea(g.areaId, g.dados));

  const toolbarRight = (
    <div className="flex items-center gap-2">
      <Button type="button" variant="secondary" size="sm" onClick={() => void exportar()} title="Baixar as áreas comuns numa planilha Excel">
        <Download className="w-3.5 h-3.5" />
        Exportar
      </Button>
      <span className="inline-flex" title={somenteLeitura ?? 'Cadastrar ou atualizar áreas comuns por planilha Excel'}>
        <Button type="button" variant="secondary" size="sm" disabled={travado} onClick={() => setImportando(true)}>
          <Upload className="w-3.5 h-3.5" />
          Importar
        </Button>
      </span>
      <span className="inline-flex" title={motivoSemRateio}>
        <Button type="button" variant="secondary" size="sm" disabled={!!motivoSemRateio} onClick={abrirRateio}>
          <Split className="w-3.5 h-3.5" />
          Ratear nas unidades
        </Button>
      </span>
      <span className="inline-flex" title={somenteLeitura}>
        <Button type="button" size="sm" disabled={travado} onClick={abrirNova}>
          <Plus className="w-3.5 h-3.5" />
          Nova área comum
        </Button>
      </span>
    </div>
  );

  return (
    // Hierarquia das barras (29/11/2026, guia §19.1.1): sem caixa própria (o card é o da aba Torres & Unidades);
    // seletor de torre PRIMEIRO e o resumo dele na mesma linha, em texto — antes eram 4 cards acima do seletor
    // (o número antes do controle que o define).
    <section className="space-y-3" aria-label="Áreas comuns" data-testid="secao-areas-comuns">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2" data-testid="escopo-de-areas-comuns">
        {/* Como em Unidades: só com mais de uma opção. */}
        {opcoesDeTorre.length > 1 && <SeletorDeTorre opcoes={opcoesDeTorre} valor={escopo} onTrocar={setTorreEscolhida} />}
        {/* Enxuto (29/11/2026, "não ficou poluído e confuso?"): um número — a área comum da escolha —, à direita;
            o detalhe por categoria e o que está gravado nas unidades ficam no title. */}
        <ResumoDoEscopo
          data-testid="resumo-de-areas-comuns"
          partes={[{
            valor: `${fmt(totalHorizontal + totalVertical + totalOutras)} m²`, rotulo: 'de áreas comuns',
            titulo: `Circulação horizontal ${m2(totalHorizontal)} · circulação vertical ${m2(totalVertical)} · demais ${m2(totalOutras)} (sem as vendáveis). `
              + `Gravado nas unidades ${escopo === DO_EMPREENDIMENTO ? '(todas)' : 'da torre'}: ${m2(totalNasUnidades)}.`,
          }]}
          aviso={previstoNasUnidades > 0 && diferenca !== 0
            ? `${diferenca > 0 ? 'Faltam' : 'Sobram'} ${fmt(Math.abs(diferenca))} m² do rateio` : undefined}
        />
      </div>
      <p className="text-xs text-gray-500">
        A área informada é a de um andar do pavimento escolhido e multiplica pelas repetições dele. Área vendável não entra
        nos totais nem no rateio. O rateio é proporcional à área privativa; o oficial de cartório continua sendo o da NBR 12721.
      </p>

      {erroAoCarregar ? (
        <div role="alert" className="flex items-center gap-2 text-sm text-red-700">
          <AlertCircle className="w-4 h-4" />
          Não foi possível carregar as áreas comuns.
          <button type="button" onClick={() => void load()} className="font-medium text-blue-600 hover:text-blue-800">Tentar de novo</button>
        </div>
      ) : (
        <StandardTable<EmpreendimentoCommonArea>
          storageKey="empreendimento:areasComuns"
          columns={COLUNAS}
          rows={areasDoEscopo}
          rowKey={a => a.id}
          loading={loading}
          searchText={a => `${a.name} ${rotuloDaCategoria(a.category)} ${nomeDaTorre(a.tower_id)} ${rotuloDoPavimento(a.floor_id)} ${textoDaElevacao(elevacaoDaArea(a))}`}
          searchPlaceholder="Buscar área comum..."
          sortValue={sortValue}
          renderCell={renderCell}
          onRowClick={travado ? undefined : abrirEdicao}
          rowLabel={a => a.name}
          toolbarRight={toolbarRight}
          bare
          agrupamento={{
            // Sem "Torre": a tabela já é de uma torre só (seletor acima).
            opcoes: [{ value: 'pavimento', label: 'Pavimento' }, { value: 'category', label: 'Categoria' }],
            chave: (campo, a) => campo === 'pavimento' ? (a.floor_id ? { key: a.floor_id, label: rotuloDoPavimento(a.floor_id) } : null)
              : { key: a.category, label: rotuloDaCategoria(a.category) },
            semRotulo: campo => (campo === 'pavimento' ? 'Sem pavimento' : 'Sem grupo'),
            ordem: campo => (campo === 'category' ? CATEGORIAS_DE_AREA_COMUM.map(c => c.id) : 'rotulo'),
            valor: a => (a.is_vendavel ? 0 : areaTotalDaAreaComum(a, pavimentos)),
            tituloTotal: 'Área total do grupo (m², sem as vendáveis)',
            title: 'Agrupar as áreas comuns',
            padrao: 'pavimento',
          }}
          actions={{
            width: 90,
            render: a => (
              <div className="flex items-center justify-end gap-1.5" onClick={e => e.stopPropagation()}>
                <span className="inline-flex" title={somenteLeitura}>
                  <ActionIconButton kind="edit" disabled={travado} onClick={() => abrirEdicao(a)} />
                </span>
                <span className="inline-flex" title={somenteLeitura}>
                  <ActionIconButton kind="delete" disabled={travado} onClick={() => void excluir(a)} />
                </span>
              </div>
            ),
          }}
          empty={{
            icon: <Trees className="w-12 h-12 text-gray-300 mx-auto mb-4" />,
            title: 'Nenhuma área comum cadastrada',
            subtitle: 'Cadastre a circulação (hall, corredor, escada, elevador) e as demais áreas comuns.',
            acao: { rotulo: 'Nova área comum', onClick: abrirNova, desligadoPor: somenteLeitura },
          }}
        />
      )}

      <ImportarPlanilhaSheet<GravacaoDeAreaComum>
        open={importando}
        onClose={() => setImportando(false)}
        titulo="Importar áreas comuns"
        descricao="Uma linha por área comum: Torre em branco = empreendimento; Pavimento = nome do pavimento da torre."
        arquivoModelo="modelo-areas-comuns.xlsx"
        gerarModelo={() => gerarPlanilha({ aba: ABA_AREAS_COMUNS, colunas: COLUNAS_AREAS_COMUNS, linhas: [], instrucoes: INSTRUCOES_AREAS_COMUNS })}
        planejar={async dados => {
          const { linhas, erro } = await lerPlanilha(dados, ABA_AREAS_COMUNS);
          if (erro) return { plano: [], erro };
          return planejarAreasComuns({ linhas, empreendimentoId, areas, torres: towers, pavimentosPorTorre: floorsByTower, pisosPorTorre });
        }}
        identificacao={[{ rotulo: 'Torre', largura: 110 }, { rotulo: 'Pavimento', largura: 100 }, { rotulo: 'Nome', largura: 130 }]}
        gravar={gravarDaPlanilha}
        onImportado={() => void load()}
        storageKey="empreendimento:areasComuns:importacao"
      />

      {/* Criar / editar */}
      <Sheet open={!!editando} onClose={fechar} size="md" dirty={pendencia.dirty}>
        {editando && <>
          <SheetHeader onClose={pedirFechar}>
            <SheetTitle>{editando === 'nova' ? 'Nova área comum' : 'Editar área comum'}</SheetTitle>
            <SheetDescription>{editando === 'nova' ? 'Circulação, lazer, técnica, garagem…' : editando.name}</SheetDescription>
          </SheetHeader>
          <form onSubmit={salvar} className="flex-1 flex flex-col min-h-0">
            <SheetPanel className="p-6">
              <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                {editando === 'nova' && (
                  <div className="col-span-2 space-y-1.5">
                    <span className={rotuloCls}>Atalhos</span>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Atalhos de área comum">
                      {ATALHOS_DE_AREA_COMUM.map(at => (
                        <button key={at.nome} type="button" onClick={() => patch({ name: at.nome, category: at.categoria })}
                          aria-pressed={form.name === at.nome && form.category === at.categoria}
                          className={`h-8 px-3 rounded-[6px] border text-sm font-medium transition-colors ${
                            form.name === at.nome && form.category === at.categoria
                              ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-blue-200 hover:text-blue-600'}`}>
                          {at.nome}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="col-span-2 space-y-1.5">
                  <label htmlFor="area-comum-nome" className={rotuloCls}>Nome *</label>
                  <input id="area-comum-nome" className={`${inputCls} ${erroNome ? 'border-red-300' : ''}`} value={form.name}
                    placeholder="ex: Hall do pavimento tipo" onChange={e => patch({ name: e.target.value })} aria-invalid={!!erroNome} />
                  {erroNome && <p className="text-xs text-red-600">{erroNome}</p>}
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="area-comum-categoria" className={rotuloCls}>Categoria</label>
                  <select id="area-comum-categoria" className={inputCls} value={form.category} onChange={e => patch({ category: e.target.value as CommonAreaCategory })}>
                    {CATEGORIAS_DE_AREA_COMUM.map(c => <option key={c.id} value={c.id}>{c.rotulo}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="area-comum-torre" className={rotuloCls}>Torre</label>
                  <select id="area-comum-torre" className={inputCls} value={form.tower_id} onChange={e => patch({ tower_id: e.target.value })}>
                    <option value={SEM_TORRE}>Empreendimento (sem torre)</option>
                    {towers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="area-comum-pavimento" className={rotuloCls}>Pavimento</label>
                  <span className="block" title={!form.tower_id ? 'Escolha a torre para ligar a um pavimento.' : pavimentosDaTorreDoForm.length === 0 ? 'A torre não tem pavimentos cadastrados (card da torre, aba Torres).' : undefined}>
                    <select id="area-comum-pavimento" className={inputCls} value={form.floor_id}
                      disabled={!form.tower_id || pavimentosDaTorreDoForm.length === 0} onChange={e => patch({ floor_id: e.target.value })}>
                      <option value="">Sem pavimento</option>
                      {pavimentosDaTorreDoForm.map(f => <option key={f.id} value={f.id}>{rotuloDoPavimento(f.id)}</option>)}
                    </select>
                  </span>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="area-comum-elevacao" className={rotuloCls}>Elevação (m)</label>
                  <input id="area-comum-elevacao" className={`${inputCls} ${erroElevacao ? 'border-red-300' : ''}`} inputMode="decimal" placeholder="ex: +3,00"
                    value={form.elevacao_m} onChange={e => patch({ elevacao_m: e.target.value })}
                    aria-invalid={!!erroElevacao} aria-describedby="area-comum-elevacao-dica" />
                  {erroElevacao ? <p id="area-comum-elevacao-dica" className="text-xs text-red-600">{erroElevacao}</p> : (
                    <p id="area-comum-elevacao-dica" className="text-xs text-gray-500" data-testid="dica-da-elevacao">
                      {elevacaoDoFormSegue
                        ? (elevacaoDoPavimentoDoForm !== undefined ? 'A do pavimento' : 'Sem pavimento: vazio ou digitada')
                        : <>Digitada{elevacaoDoPavimentoDoForm !== undefined && <> · <button type="button" className="font-medium text-blue-600 hover:text-blue-800"
                            onClick={() => patch({ elevacao_m: elevacaoDigitavel(elevacaoDoPavimentoDoForm) })}>Usar a do pavimento</button></>}</>}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="area-comum-area" className={rotuloCls}>{form.floor_id ? 'Área por andar (m²)' : 'Área (m²)'}</label>
                  <input id="area-comum-area" className={`${inputCls} ${erroArea ? 'border-red-300' : ''}`} inputMode="decimal" placeholder="ex: 12,50"
                    value={form.area} onChange={e => patch({ area: e.target.value })} aria-invalid={!!erroArea} />
                  {erroArea && <p className="text-xs text-red-600">{erroArea}</p>}
                </div>
                {repsDoForm > 1 && typeof areaDoForm === 'number' && (
                  <p className="col-span-2 text-sm text-gray-700" data-testid="total-do-form">
                    Total: <span className="font-medium text-gray-900">{fmt(areaDoForm * repsDoForm)} m²</span>
                    <span className="text-gray-500"> ({fmt(areaDoForm)} m² × {repsDoForm} andares)</span>
                  </p>
                )}
                <label className="col-span-2 flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                  <input type="checkbox" className="w-4 h-4 rounded border-gray-300 text-blue-600" checked={form.is_vendavel}
                    onChange={e => patch({ is_vendavel: e.target.checked })} />
                  Vendável (não entra no rateio nem nos totais)
                </label>
                <div className="col-span-2 space-y-1.5">
                  <label htmlFor="area-comum-descricao" className={rotuloCls}>Descrição</label>
                  <textarea id="area-comum-descricao" rows={3} className="w-full px-3 py-2 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 enabled:hover:border-gray-400"
                    value={form.description} onChange={e => patch({ description: e.target.value })} />
                </div>
              </div>
            </SheetPanel>
            <SheetFooter>
              <Button type="button" variant="ghost" onClick={pedirFechar}>{editando === 'nova' ? 'Cancelar' : 'Voltar'}</Button>
              <Button type="submit" disabled={saving || (editando !== 'nova' && !pendencia.dirty)}>
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                Salvar área comum
              </Button>
            </SheetFooter>
          </form>
        </>}
      </Sheet>

      {/* Prévia do rateio */}
      <Sheet open={!!rateio} onClose={() => { if (!aplicando) setRateio(null); }} size="2xl">
        {rateio && <>
          <SheetHeader onClose={() => { if (!aplicando) setRateio(null); }}>
            <SheetTitle>Ratear nas unidades</SheetTitle>
            <SheetDescription>{fmt(rateio.totalARatear)} m² proporcionais à área privativa · {mudam.length} de {rateio.linhas.length} unidade(s) mudam</SheetDescription>
          </SheetHeader>
          <SheetPanel className="px-6 py-5 space-y-4">
            {rateio.avisos.length > 0 && (
              <ul className="space-y-1 text-sm text-amber-800" data-testid="avisos-do-rateio">
                {rateio.avisos.map(a => <li key={a} className="flex gap-2"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />{a}</li>)}
              </ul>
            )}
            <p className="text-sm text-gray-600">Aplicar substitui a área comum das unidades abaixo (e a área total = privativa + comum). Depois, cada uma continua editável na aba Unidades.</p>
            {rateio.linhas.length === 0 ? (
              <p className="text-sm text-gray-600">Nenhuma unidade recebe rateio.</p>
            ) : (
              <div className="overflow-x-auto rounded-[10px] border border-gray-100">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className={`${CABECALHO_TABELA.fundo} ${CABECALHO_TABELA.texto} font-semibold text-xs border-b ${CABECALHO_TABELA.linhaDeBaixo}`}>
                      {['Torre', 'Unidade', 'Privativa (m²)', 'Comum antes (m²)', 'Comum depois (m²)'].map((h, i) => (
                        <th key={h} className={`px-3 py-2 border-r border-gray-100 last:border-r-0 ${i >= 2 ? 'text-right' : ''}`}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {rateio.linhas.map(l => {
                      const muda = Math.round((l.antes ?? 0) * 100) !== Math.round(l.depois * 100);
                      return (
                        <tr key={l.unitId}>
                          <td className="px-3 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-700">{l.torre}</td>
                          <td className="px-3 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-700">{l.unidade}</td>
                          <td className="px-3 py-2.5 border-r border-gray-100 text-right text-sm font-normal text-gray-600">{fmt(l.privativa)}</td>
                          <td className="px-3 py-2.5 border-r border-gray-100 text-right text-sm font-normal text-gray-600">{l.antes != null ? fmt(l.antes) : '—'}</td>
                          <td className={`px-3 py-2.5 text-right text-sm font-normal ${muda ? 'text-blue-700' : 'text-gray-600'}`}>{fmt(l.depois)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </SheetPanel>
          <SheetFooter>
            <Button type="button" variant="ghost" disabled={aplicando} onClick={() => setRateio(null)}>Cancelar</Button>
            <span className="inline-flex" title={mudam.length === 0 ? 'Nenhuma unidade muda: a área comum já está rateada assim.' : undefined}>
              <Button type="button" disabled={aplicando || mudam.length === 0} onClick={() => void aplicarRateio()}>
                {aplicando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                Aplicar rateio em {mudam.length} unidade(s)
              </Button>
            </span>
          </SheetFooter>
        </>}
      </Sheet>
    </section>
  );
};

export default AreasComunsSecao;
