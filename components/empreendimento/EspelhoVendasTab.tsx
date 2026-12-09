// components/empreendimento/EspelhoVendasTab.tsx
// F3: Espelho de Vendas — ponte entre empreendimento_units e commercial_properties.
// Permite publicar unidades no módulo Comercial, desvincular, e sincronizar status
// em ambas as direções. Roll-up de VGV e status por empreendimento.
import { useApagarAviso } from '../../hooks/useApagarAviso';
import React from 'react';
import { createPortal } from 'react-dom';
import TableSwitch from '../ui/TableSwitch';
import {
  Loader2, Unlink, Upload, TrendingUp,
  AlertCircle, ArrowRightLeft, MoveHorizontal, Search, ArrowUp, ArrowDown, ArrowUpDown,
} from 'lucide-react';
import { AgruparControles, LinhaDeGrupo } from '../ui/Agrupamento';
import { useAgrupamento } from '../../hooks/useAgrupamento';
import { usePersistedState, useResizableColumns } from '../ui/TableUtils';
import {
  agruparEspelho, opcoesDeAgruparEspelho, ordenarEspelho,
  type CampoAgruparEspelho, type ColunaDoEspelho, type LeitorDoEspelho,
} from '../../utils/espelhoVendasGrupos';
import { supabase } from '../../lib/supabase';
import { empreendimentoService, buildCommercialAddressFields } from '../../services/empreendimentoService';
import { commercialService } from '../../services/commercialService';
import { vgvDoEspelho, type SaleDeal, type SaleProperty } from '../../lib/salesAnalysis';
import { Empreendimento, EmpreendimentoUnit, UnitStatus } from '../../types';
import type { EstruturaDoTipo } from '../../utils/empreendimentoTipos';
import ActionIconButton from '../ui/ActionIconButton';
import { ResumoDoEscopo, type ItemDoResumo } from '../ui/ResumoDoEscopo';
import { SeletorDeTorre } from './SeletorDeTorre';
import { useConfirm } from '../ui/confirm';
import {
  UNMAPPABLE_COMMERCIAL_STATUSES, mapCommercialToEmpr, mapEmprToCommercial,
  UNIT_STATUS_LABEL, UNIT_STATUS_STYLE, COMM_STATUS_LABEL, COMM_STATUS_STYLE,
  mapPositionToCommercial, mapViewToCommercial, mapSunToCommercial,
} from '../../utils/empreendimentoComercial';

// §8: as paletas de status são pares `bg-* text-*`; aqui só o token de cor de
// texto interessa — badge é texto colorido simples, sem pílula nem fundo.
const textColor = (style?: string) => style?.split(' ').find(c => c.startsWith('text-')) ?? 'text-gray-600';

interface Props {
  empreendimento: Empreendimento;
  /** No LOTE a unidade é o terreno: a tabela troca Torre/Pav./Dormitórios/Vagas/Banheiros
   *  por Quadra/Nº do lote (mesma regra da Tabela de Preços, #298/#305). */
  estrutura?: EstruturaDoTipo;
  /** Onde pôr "Sync do Comercial" e "Publicar": o espaço do cabeçalho do empreendimento, ao lado de "Ver Estudo"
   *  (28/11/2026). Sem ele, os botões ficam no alto da própria aba. */
  acoesNoTopo?: HTMLElement | null;
}

type UnitWithTower = EmpreendimentoUnit & { _tower_name: string; _tower_project_id?: string | null };

/** `is_vendavel` vazio vale como vendável (padrão do banco). */
const ehVendavel = (u: Pick<EmpreendimentoUnit, 'is_vendavel'>) => u.is_vendavel !== false;

interface CommercialSnap {
  id: string;
  status: string;
  price: number;
  name: string;
  specs?: Record<string, unknown>;
  /** false = publicada mas oculta nas telas de oferta (switch "Publicar" desligado). */
  visible_in_sales?: boolean | null;
}

// Mapeamentos de status e rótulos vivem em utils/empreendimentoComercial.ts (fonte única).

// Larguras padrão (§6.1); a soma fica perto de 1.400 px — o ajuste ao conteúdo (MoveHorizontal) refaz pelo dado real.
const COL_WIDTHS: Record<string, number> = {
  publicar: 120, vendavel: 130, name: 150, floor: 80, quadra: 100, lote: 110, area: 110,
  bedrooms: 120, parking: 85, bathrooms: 110, status: 130, statusComercial: 180, actions: 110,
};
// Sem coluna Torre: a tabela mostra uma torre por vez, escolhida no SeletorDeTorre (30/11/2026).
const COLUNAS_TORRES = ['publicar', 'vendavel', 'name', 'floor', 'area', 'bedrooms', 'parking', 'bathrooms', 'status', 'statusComercial'];
const COLUNAS_LOTE = ['publicar', 'vendavel', 'name', 'quadra', 'lote', 'area', 'status', 'statusComercial'];

const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

export const EspelhoVendasTab: React.FC<Props> = ({ empreendimento: e, estrutura = 'TORRES', acoesNoTopo }) => {
  const ehLote = estrutura === 'LOTE';
  // Sempre o org do próprio empreendimento — nunca o seletor global (que pode estar
  // em "Todas as Organizações" = string vazia, causando "invalid input syntax for type uuid").
  const organizationId = e.organization_id;
  const confirm = useConfirm();
  const [units, setUnits] = React.useState<UnitWithTower[]>([]);
  const [commSnaps, setCommSnaps] = React.useState<Record<string, CommercialSnap>>({});
  // Negociações de venda da org: o VGV do espelho segue a regra da Análise de Vendas (Fase 7.2, D6).
  const [vendas, setVendas] = React.useState<SaleDeal[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [syncingAll, setSyncingAll] = React.useState(false);
  const [publishingAll, setPublishingAll] = React.useState(false);
  const [orphanIds, setOrphanIds] = React.useState<Set<string>>(new Set());
  // Coluna "Publicar": o switch é o estado DESEJADO de publicação, não uma seleção.
  // Ligado = deve estar no Comercial. A cada carga ele parte do estado real do banco;
  // o botão aplica só a diferença (ligar = publicar, desligar = desvincular).
  const [desiredIds, setDesiredIds] = React.useState<Set<string>>(new Set());
  // Agrupar (abre sem grupo, como a tabela era), ordem das linhas e larguras — guardados no navegador.
  const agrupamento = useAgrupamento<CampoAgruparEspelho>('espelhoVendas:agrupar');
  const [ordem, setOrdem] = usePersistedState<{ coluna: ColunaDoEspelho | null; direcao: 'asc' | 'desc' }>('espelhoVendas:ordem', { coluna: null, direcao: 'asc' });
  const cols = useResizableColumns(COL_WIDTHS, 'espelhoVendasColWidths');
  // Busca da barra acoplada (§5.2, 30/11/2026), persistida (§3). Recorta as linhas da tabela, não o resumo da torre.
  const [busca, setBusca] = usePersistedState<string>('espelhoVendas:busca', '');
  // §13: toast no lugar de alert() nativo
  const [notification, setNotification] = React.useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const apagarAvisoEm = useApagarAviso(setNotification);
  const notify = (message: string, type: 'success' | 'error' = 'success') => {
    setNotification({ message, type });
    apagarAvisoEm(4500);
  };

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const all = await empreendimentoService.listAllUnitsForEmpreendimento(e.id);
      setUnits(all);

      const ids = all.map(u => u.commercial_property_id).filter(Boolean) as string[];
      const map: Record<string, CommercialSnap> = {};
      if (ids.length) {
        commercialService.listDeals(undefined, organizationId)
          .then(ds => setVendas((ds as unknown as SaleDeal[]).filter(d => d.type === 'SALE')))
          .catch(err => console.error('[EspelhoVendas] negociações não lidas: VGV vendido pela tabela do cadastro', err));
      } else {
        setVendas([]);
      }
      if (ids.length) {
        const { data } = await supabase
          .from('commercial_properties')
          .select('id, name, status, price, specs, visible_in_sales')
          .eq('organization_id', organizationId)
          .in('id', ids);
        (data || []).forEach(p => { map[p.id] = p; });
        setCommSnaps(map);
        // Vínculo aponta para property inexistente ou de outra org → órfão
        setOrphanIds(new Set(ids.filter(id => !map[id])));
      } else {
        setCommSnaps({});
        setOrphanIds(new Set());
      }

      // Reflete o estado real: switch ligado = publicada E visível nas telas de oferta.
      // Qualquer alteração pendente do usuário é descartada aqui de propósito — o load
      // só roda ao abrir a aba ou depois de aplicar, então não há mudança a perder.
      setDesiredIds(new Set(all.filter(u => {
        const snap = u.commercial_property_id ? map[u.commercial_property_id] : null;
        return !!snap && snap.visible_in_sales !== false;
      }).map(u => u.id)));
    } catch (err) {
      console.error('[EspelhoVendas] erro ao carregar:', err);
    } finally {
      setLoading(false);
    }
  }, [e.id, organizationId]);

  React.useEffect(() => { load(); }, [load]);

  const handlePublish = async (unit: UnitWithTower) => {
    setBusyId(unit.id);
    try {
      // Revalida no banco antes de criar — o estado local (units) pode estar obsoleto
      // (ex.: outra aba/usuário já publicou), o que criaria uma property duplicada.
      const { data: fresh, error: freshErr } = await supabase
        .from('empreendimento_units')
        .select('commercial_property_id')
        .eq('id', unit.id)
        .single();
      if (freshErr) throw freshErr;
      if (fresh?.commercial_property_id) {
        await load();
        notify(`"${unit.name}" já está publicada no Comercial — a lista foi atualizada.`);
        return;
      }

      const buildingId = await empreendimentoService.ensureCommercialBuilding(e, organizationId);
      const prop = await commercialService.saveProperty({
        organization_id: organizationId,
        name: unit.name,
        type: 'APARTMENT',
        purpose: 'SALE',
        parent_id: buildingId,
        ...buildCommercialAddressFields(e),
        price: unit.price ?? 0,
        private_area: unit.private_area,
        common_area: unit.common_area,
        total_area: unit.total_area,
        status: mapEmprToCommercial(unit.status),
        floor: unit.floor,
        typology: unit.typology || undefined,
        block: unit._tower_name,
        project_id: unit._tower_project_id || undefined,
        position_type: mapPositionToCommercial(unit.position_type),
        view_type: mapViewToCommercial(unit.view_type),
        sun_orientation: mapSunToCommercial(unit.sun_orientation),
        specs: {
          parkingSpaces: unit.parking_spaces,
          bedrooms: unit.bedrooms,
          bathrooms: unit.bathrooms,
          ...(unit.floor_tipo ? { floorTipo: unit.floor_tipo } : {}),
        },
      } as any);
      await empreendimentoService.updateUnit(unit.id, { commercial_property_id: prop.id });
      await load();
      notify(`"${unit.name}" publicada no Comercial com sucesso.`);
    } catch (err: any) {
      notify(`Erro ao publicar unidade: ${err.message}`, 'error');
    } finally { setBusyId(null); }
  };

  // Reagrupa unidades já publicadas que estão soltas (sem parent_id) sob o edifício-pai.
  const handleUnlink = async (unit: UnitWithTower) => {
    if (!await confirm({
      title: `Desvincular "${unit.name}"?`,
      message: 'O vínculo com o Comercial será removido. O imóvel no Comercial NÃO será excluído.',
      confirmLabel: 'Desvincular',
      variant: 'warning',
    })) return;
    setBusyId(unit.id);
    try {
      await empreendimentoService.updateUnit(unit.id, { commercial_property_id: null });
      await load();
    } catch (err: any) {
      notify(`Erro ao desvincular: ${err.message}`, 'error');
    } finally { setBusyId(null); }
  };

  // Limpa vínculos órfãos: commercial_property_id aponta para property inexistente
  // (excluída no Comercial) ou de outra organização.
  const handleClearOrphans = async () => {
    const orphanUnits = units.filter(u => u.commercial_property_id && orphanIds.has(u.commercial_property_id));
    if (!orphanUnits.length) return;
    if (!await confirm({
      title: 'Limpar vínculos órfãos?',
      message: `${orphanUnits.length} unidade(s) apontam para imóveis que não existem mais no Comercial. O vínculo será removido.`,
      confirmLabel: 'Desvincular',
      variant: 'warning',
    })) return;
    setBusyId('__orphans__');
    try {
      await Promise.all(orphanUnits.map(u => empreendimentoService.updateUnit(u.id, { commercial_property_id: null })));
      await load();
    } catch (err: any) {
      notify(`Erro ao limpar vínculos órfãos: ${err.message}`, 'error');
    } finally { setBusyId(null); }
  };

  // Sincroniza status: Comercial → Empreendimento. A operação vive no service
  // (empreendimentoService.pullStatusFromCommercial) porque o Centro de Sincronização
  // também a dispara; aqui fica só a confirmação e o aviso.
  const handleSyncFromCommercial = async () => {
    const linked = units.filter(u => u.commercial_property_id && commSnaps[u.commercial_property_id!]);
    if (!linked.length) { notify('Nenhuma unidade vinculada ao Comercial.', 'error'); return; }
    const skipped = linked.filter(u => UNMAPPABLE_COMMERCIAL_STATUSES.has(commSnaps[u.commercial_property_id!].status));
    const syncable = linked.length - skipped.length;
    if (!await confirm({
      title: 'Trazer status do Comercial?',
      message: `O status de venda de ${syncable} unidade(s) será atualizado a partir do Comercial.`
        + (skipped.length ? `\n\n⚠ ${skipped.length} unidade(s) com status Locado/Manutenção não serão alteradas (sem equivalente no Empreendimento).` : ''),
      confirmLabel: 'Trazer',
      variant: 'warning',
    })) return;
    setSyncingAll(true);
    try {
      const r = await empreendimentoService.pullStatusFromCommercial(e.id, organizationId);
      await load();
      if (r.skippedUnmappable) {
        notify(`${r.statusUpdated} unidade(s) sincronizadas. ${r.skippedUnmappable} pulada(s): status Locado ou Manutenção não existe no Empreendimento — ajuste manualmente.`);
      }
    } catch (err: any) {
      notify(`Erro ao sincronizar: ${err.message}`, 'error');
    } finally { setSyncingAll(false); }
  };

  // Propaga endereço atual do empreendimento (campos estruturados, não só a string
  // concatenada) para o edifício-pai + todas as properties vinculadas. Útil quando o
  // endereço do empreendimento muda depois da publicação inicial (normalmente isso já
  // acontece automático via empreendimentoService.update — este botão é o fallback manual).
  // Aplica a coluna "Publicar": publica/reexibe o que foi ligado e oculta o que foi
  // desligado. Ocultar NUNCA desvincula nem exclui — o vínculo fica, então ligar de
  // volta sobrescreve a MESMA property em vez de criar outra no Comercial.
  const handleApplyPublish = async () => {
    if (!pendingCount) { notify('Nenhuma alteração pendente na coluna Publicar.'); return; }
    const parts = [
      toPublish.length ? `${toPublish.length} unidade(s) serão publicadas/atualizadas no Comercial (Venda de Ativos) e passam a aparecer nas telas de oferta.` : '',
      toHide.length ? `${toHide.length} unidade(s) serão ocultadas da Venda de Ativos e do Portal do Corretor. O imóvel não é excluído nem desvinculado — basta religar o switch para exibir de novo.` : '',
    ].filter(Boolean);
    if (!await confirm({
      title: toHide.length ? 'Aplicar alterações de publicação?' : 'Publicar no Comercial?',
      message: parts.join('\n\n'),
      confirmLabel: 'Aplicar',
      variant: 'warning',
    })) return;
    setPublishingAll(true);
    try {
      let created = 0;
      let updated = 0;
      if (toPublish.length) {
        // A publicação em lote vive no service: revalida no banco e faz upsert — unidade
        // já vinculada tem a property sobrescrita (mesmo id), nunca duplicada.
        const r = await empreendimentoService.publishAllToCommercial(
          e.id, organizationId, toPublish.map(u => u.id),
        );
        created = r.published;
        updated = r.updated;
        // Republicar tem que desfazer um "ocultar" anterior.
        const reshowIds = toPublish.map(u => u.commercial_property_id).filter(Boolean) as string[];
        if (reshowIds.length) {
          await supabase.from('commercial_properties')
            .update({ visible_in_sales: true, visible_to_broker: true })
            .in('id', reshowIds);
        }
      }
      if (toHide.length) {
        // visible_to_broker junto: o corte do Portal do Corretor já roda por esse campo
        // nas RPCs públicas, então esconder nos dois lugares não exige mexer em RPC.
        const hideIds = toHide.map(u => u.commercial_property_id).filter(Boolean) as string[];
        if (hideIds.length) {
          const { error } = await supabase.from('commercial_properties')
            .update({ visible_in_sales: false, visible_to_broker: false })
            .in('id', hideIds);
          if (error) throw error;
        }
      }
      await load();
      const msg = [
        created ? `${created} publicada(s)` : '',
        updated ? `${updated} atualizada(s)` : '',
        toHide.length ? `${toHide.length} ocultada(s)` : '',
      ].filter(Boolean).join(' · ');
      notify(msg ? `Alterações aplicadas: ${msg}.` : 'Nada a fazer — a lista foi atualizada.');
    } catch (err: any) {
      notify(`Erro ao aplicar alterações: ${err.message}`, 'error');
    } finally { setPublishingAll(false); }
  };

  // ── Roll-up ───────────────────────────────────────────────────────────────
  // Regra única do VGV (Fase 7.2, decisão D6 — a da Análise de Vendas): vendido pelo valor negociado,
  // reservado e disponível pela tabela; permutadas e não vendáveis fora do VGV, à parte.
  // ── Uma torre por vez (30/11/2026: "adotar na tabela o padrão de botão para cada torre de Torres & Unidades ›
  // Unidades"). O mesmo SeletorDeTorre, com 2 torres ou mais e fora do loteamento; a 1ª até o usuário escolher.
  // A tabela e os cards seguem a torre escolhida (guia §19.1.1, "o número segue o escopo"); o VGV do empreendimento
  // fica no complemento da linha. "Sync do Comercial" e "Publicar" seguem agindo no empreendimento inteiro.
  const [torreEscolhida, setTorreEscolhida] = React.useState<string | null>(null);
  const torres = React.useMemo(() => {
    const porId = new Map<string, { id: string; rotulo: string; n: number }>();
    for (const u of units) {
      const t = porId.get(u.tower_id);
      if (t) t.n += 1; else porId.set(u.tower_id, { id: u.tower_id, rotulo: u._tower_name, n: 1 });
    }
    return [...porId.values()];
  }, [units]);
  const porTorre = !ehLote && torres.length > 1;
  const torreAtual = torres.find(t => t.id === torreEscolhida)?.id ?? torres[0]?.id;
  const unidadesDoEscopo = porTorre ? units.filter(u => u.tower_id === torreAtual) : units;
  const statusComercialDe = (u: UnitWithTower) => {
    const snap = u.commercial_property_id ? commSnaps[u.commercial_property_id] : null;
    if (snap) return COMM_STATUS_LABEL[snap.status] || snap.status;
    return u.commercial_property_id && orphanIds.has(u.commercial_property_id) ? 'Vínculo quebrado' : 'Não publicado';
  };
  // Linhas da tabela = a torre recortada pela busca (o resumo da linha da torre não segue a busca).
  const termo = busca.trim().toLowerCase();
  const textoDaLinha = (u: UnitWithTower) => [
    u.name, u.floor, u.quadra, u.lote, u.private_area, UNIT_STATUS_LABEL[u.status], statusComercialDe(u),
  ].filter(v => v != null && v !== '').join(' ').toLowerCase();
  const linhasDaBusca = termo ? unidadesDoEscopo.filter(u => textoDaLinha(u).includes(termo)) : unidadesDoEscopo;
  const snapsComerciais = Object.values(commSnaps) as unknown as SaleProperty[];
  const vgvDoEmpreendimento = porTorre ? vgvDoEspelho(units, vendas, snapsComerciais).vgvTotal : 0;

  const vgv = vgvDoEspelho(unidadesDoEscopo, vendas, snapsComerciais);
  const byStatus = {
    DISPONIVEL: vgv.disponivel.count,
    RESERVADO:  vgv.reservado.count,
    VENDIDO:    vgv.vendido.count + vgv.vendidasSemNegociacao,
    PERMUTADO:  vgv.permutado.count,
  };
  const totalUnits = unidadesDoEscopo.length - vgv.naoVendaveis;
  const linkedCount = units.filter(u => !!u.commercial_property_id).length;

  // ── Coluna "Publicar": diferença entre desejado (switch) e real (banco) ────
  // Ligado = publicada e visível nas telas de oferta. Ligar publica (criando ou
  // SOBRESCREVENDO a property existente) e reexibe; desligar apenas oculta, mantendo o
  // vínculo — é o que garante que republicar não gere imóvel duplicado no Comercial.
  const isVisible = (u: UnitWithTower) => {
    const snap = u.commercial_property_id ? commSnaps[u.commercial_property_id] : null;
    return !!snap && snap.visible_in_sales !== false;
  };
  const toPublish = units.filter(u => desiredIds.has(u.id) && !isVisible(u));
  const toHide = units.filter(u => !desiredIds.has(u.id) && isVisible(u));
  const pendingCount = toPublish.length + toHide.length;
  // Não vendável não conta para "todas" (revisão I3: com uma garagem, o cabeçalho nunca ligava).
  // As caixas "todas" do cabeçalho valem para as linhas da tabela (a torre escolhida, recortada pela busca), sem mexer
  // nas outras torres nem nas linhas que a busca escondeu.
  const allDesired = linhasDaBusca.some(u => ehVendavel(u)) && linhasDaBusca.every(u => desiredIds.has(u.id) || !ehVendavel(u));
  const toggleDesired = (id: string) => setDesiredIds(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  // Não vendável não se publica (plano 2026-11-19-espelho-vendavel-vgv): "todas" liga só as vendáveis.
  const toggleAllDesired = () => setDesiredIds(prev => {
    const next = new Set(prev);
    for (const u of linhasDaBusca) {
      if (allDesired) next.delete(u.id); else if (ehVendavel(u)) next.add(u.id);
    }
    return next;
  });

  // ── Coluna "Vendável" (plano 2026-11-19-espelho-vendavel-vgv) ──────────────
  // Grava empreendimento_units.is_vendavel na hora. Desligado = garagem, área comum, estacionamento…:
  // fica fora do VGV do estudo de viabilidade e não se publica. Vazio no banco vale como vendável.
  const allVendavel = linhasDaBusca.length > 0 && linhasDaBusca.every(ehVendavel);
  const gravarVendavel = async (alvo: UnitWithTower[], valor: boolean) => {
    const ids = new Set(alvo.map(u => u.id));
    const antes = new Map(alvo.map(u => [u.id, u.is_vendavel]));
    setUnits(prev => prev.map(u => (ids.has(u.id) ? { ...u, is_vendavel: valor } : u)));
    if (!valor) setDesiredIds(prev => { const n = new Set(prev); alvo.forEach(u => { if (!isVisible(u)) n.delete(u.id); }); return n; });
    try {
      // Unidade a unidade (updateUnit grava o histórico de auditoria), em lotes de 10.
      for (let k = 0; k < alvo.length; k += 10) {
        await Promise.all(alvo.slice(k, k + 10).map(u => empreendimentoService.updateUnit(u.id, { is_vendavel: valor })));
      }
    } catch (err) {
      notify(`Não foi possível gravar "Vendável": ${(err as Error).message}`, 'error');
      if (alvo.length === 1) {
        setUnits(prev => prev.map(u => (ids.has(u.id) ? { ...u, is_vendavel: antes.get(u.id) as UnitWithTower['is_vendavel'] } : u)));
      } else {
        // Revisão I2: em lote, parte pode ter gravado — a tela volta ao que está no banco.
        await load();
      }
    }
  };
  const alternarTodasVendavel = async () => {
    if (allVendavel && !(await confirm({
      title: `Desligar "Vendável" de todas as ${linhasDaBusca.length} unidades${termo ? ' da busca' : porTorre ? ` da ${torres.find(t => t.id === torreAtual)?.rotulo}` : ''}?`,
      message: 'Todas saem do VGV do estudo de viabilidade e deixam de poder ser publicadas.',
      confirmLabel: 'Desligar', variant: 'danger',
    }))) return;
    await gravarVendavel(linhasDaBusca, !allVendavel);
  };

  // ── Agrupar, ordenar e larguras (28/11/2026, docs/planos/2026-11-28-espelho-vendas-agrupar.md) ──────────
  const leitor: LeitorDoEspelho = {
    publicar: u => desiredIds.has(u.id),
    statusComercial: u => statusComercialDe(u as UnitWithTower),
    rotulosDeStatus: UNIT_STATUS_LABEL,
    // O mesmo preço de tabela do VGV do espelho: o do Comercial quando publicada, senão o da unidade.
    preco: u => {
      const id = (u as UnitWithTower).commercial_property_id;
      const snap = id ? commSnaps[id] : null;
      return snap ? snap.price : u.price;
    },
  };
  const colunasDaTabela = ehLote ? COLUNAS_LOTE : COLUNAS_TORRES;
  // Ordem/Agrupar gravados no navegador por uma coluna que saiu (Torre, 30/11/2026) valem como "sem".
  const colunaDeOrdem = ordem.coluna && colunasDaTabela.includes(ordem.coluna) ? ordem.coluna : null;
  const opcoesDeAgrupar = opcoesDeAgruparEspelho(ehLote);
  const agrupando = agrupamento.agrupando && opcoesDeAgrupar.some(o => o.value === agrupamento.campo);
  const linhasOrdenadas = ordenarEspelho(linhasDaBusca, colunaDeOrdem, ordem.direcao, leitor);
  const grupos = agrupando
    ? agruparEspelho(linhasOrdenadas, agrupamento.campo as CampoAgruparEspelho, agrupamento.direcao, leitor)
    : [{ key: '__todas__', label: '', itens: linhasOrdenadas, total: 0 }];
  const larguraDaTabela = colunasDaTabela.reduce((s, k) => s + cols.getWidth(k), 0) + cols.getWidth('actions');
  const ordenarPor = (c: ColunaDoEspelho) => setOrdem(o => (o.coluna === c
    ? (o.direcao === 'asc' ? { coluna: c, direcao: 'desc' } : { coluna: null, direcao: 'asc' })   // 3º clique volta à ordem original
    : { coluna: c, direcao: 'asc' }));
  const cabecalho = (c: ColunaDoEspelho, rotulo: string) => {
    const ativa = colunaDeOrdem === c;
    return (
      <th
        aria-sort={ativa ? (ordem.direcao === 'asc' ? 'ascending' : 'descending') : 'none'}
        className={`relative overflow-hidden py-2 px-4 border-r border-gray-100 cursor-pointer select-none transition-colors ${ativa ? 'text-blue-600' : 'text-gray-700 hover:text-gray-900'}`}
        onClick={() => ordenarPor(c)}
        title={ativa && ordem.direcao === 'desc' ? 'Clique para voltar à ordem original' : `Ordenar por ${rotulo}`}
      >
        <span className="flex items-center gap-1">
          {rotulo}
          {ativa
            ? (ordem.direcao === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)
            : <ArrowUpDown className="w-3 h-3 text-gray-500 opacity-60" />}
        </span>
        <cols.ResizeHandle colKey={c} />
      </th>
    );
  };

  // Uma linha da tabela (28/11/2026: virou função para o Agrupar desenhar os grupos entre as linhas).
  const renderLinha = (u: UnitWithTower) => {
            const snap = u.commercial_property_id ? commSnaps[u.commercial_property_id] : null;
            const busy = busyId === u.id;
            const isOrphan = !!u.commercial_property_id && !!orphanIds.has(u.commercial_property_id);
            const published = !!snap || isOrphan;
            const visible = isVisible(u);
            const mappedStatus = snap ? mapCommercialToEmpr(snap.status) : null;
            const isUnmappable = snap ? UNMAPPABLE_COMMERCIAL_STATUSES.has(snap.status) : false;
            const statusDiverge = snap && !isUnmappable && mappedStatus !== u.status;
            return (
              <tr key={u.id} className={`hover:bg-gray-50/30 ${isOrphan ? 'bg-rose-50/40' : ''}`}>
                <td className="border-r border-gray-100 last:border-r-0 overflow-hidden py-2.5 px-4">
                  {/* Switch sempre editável: é o estado desejado, não uma seleção.
                      Anel âmbar marca a linha com alteração ainda não aplicada. 36×20 (TableSwitch)
                      desde 21/11/2026 — o 44×24 feito à mão crescia mais que o texto da linha. */}
                  <TableSwitch
                    ariaLabel={`Publicar — ${u.name}`}
                    checked={desiredIds.has(u.id)}
                    disabled={!ehVendavel(u) && !desiredIds.has(u.id)}
                    onChange={() => toggleDesired(u.id)}
                    destaque={desiredIds.has(u.id) !== visible}
                    title={!ehVendavel(u) && !desiredIds.has(u.id)
                      ? `Não vendável: ligue "Vendável" para publicar "${u.name}"`
                      : desiredIds.has(u.id)
                      ? (visible
                          ? `"${u.name}" está publicada e visível na Venda de Ativos`
                          : `"${u.name}" será ${published ? 'reexibida (property sobrescrita, sem duplicar)' : 'publicada'} ao aplicar`)
                      : (visible
                          ? `"${u.name}" será ocultada da Venda de Ativos e do Portal ao aplicar — sem excluir nem desvincular`
                          : `"${u.name}" não aparece nas telas de oferta`)}
                  />
                </td>
                <td className="border-r border-gray-100 last:border-r-0 overflow-hidden py-2.5 px-4">
                  <TableSwitch
                    ariaLabel={`Vendável — ${u.name}`}
                    checked={ehVendavel(u)}
                    onChange={() => void gravarVendavel([u], !ehVendavel(u))}
                    onColor="peer-checked:bg-emerald-600"
                    title={ehVendavel(u) ? `"${u.name}" entra no VGV do estudo de viabilidade` : `"${u.name}" fica fora do VGV (garagem, área comum…) e não se publica`}
                  />
                </td>
                <td className="border-r border-gray-100 last:border-r-0 overflow-hidden py-2.5 px-4 text-sm font-normal text-gray-700">{u.name}</td>
                {ehLote ? (
                  <>
                    <td className="border-r border-gray-100 last:border-r-0 overflow-hidden py-2.5 px-4 text-sm font-normal text-gray-600">{u.quadra || '—'}</td>
                    <td className="border-r border-gray-100 last:border-r-0 overflow-hidden py-2.5 px-4 text-sm font-normal text-gray-600">{u.lote || '—'}</td>
                    <td className="border-r border-gray-100 last:border-r-0 overflow-hidden py-2.5 px-4 text-sm font-normal text-gray-600">{u.private_area != null ? `${u.private_area} m²` : '—'}</td>
                  </>
                ) : (
                  <>
                    <td className="border-r border-gray-100 last:border-r-0 overflow-hidden py-2.5 px-4 text-sm font-normal text-gray-600">{u.floor ?? '—'}</td>
                    <td className="border-r border-gray-100 last:border-r-0 overflow-hidden py-2.5 px-4 text-sm font-normal text-gray-600">{u.private_area != null ? `${u.private_area} m²` : '—'}</td>
                    <td className="border-r border-gray-100 last:border-r-0 overflow-hidden py-2.5 px-4 text-sm font-normal text-gray-600">{u.bedrooms ?? '—'}</td>
                    <td className="border-r border-gray-100 last:border-r-0 overflow-hidden py-2.5 px-4 text-sm font-normal text-gray-600">{u.parking_spaces ?? '—'}</td>
                    <td className="border-r border-gray-100 last:border-r-0 overflow-hidden py-2.5 px-4 text-sm font-normal text-gray-600">{u.bathrooms ?? '—'}</td>
                  </>
                )}
                <td className="border-r border-gray-100 last:border-r-0 overflow-hidden py-2.5 px-4">
                  <span className={`text-sm font-normal ${textColor(UNIT_STATUS_STYLE[u.status])}`}>
                    {UNIT_STATUS_LABEL[u.status]}
                  </span>
                </td>
                <td className="border-r border-gray-100 last:border-r-0 overflow-hidden py-2.5 px-4">
                  {snap ? (
                    <div className="flex items-center gap-1.5">
                      <span className={`text-sm font-normal ${textColor(COMM_STATUS_STYLE[snap.status])}`}>
                        {COMM_STATUS_LABEL[snap.status] || snap.status}
                      </span>
                      {isUnmappable && (
                        <span title={`"${COMM_STATUS_LABEL[snap.status] || snap.status}" não tem equivalente em Empreendimento — ajuste manualmente`}>
                          <AlertCircle className="w-3.5 h-3.5 text-orange-400" />
                        </span>
                      )}
                      {statusDiverge && (
                        <span title="Status diverge do Empreendimento — use 'Sync do Comercial' para atualizar">
                          <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                        </span>
                      )}
                      {!visible && (
                        <span className="text-xs font-normal text-gray-400" title="Publicada, mas oculta na Venda de Ativos e no Portal do Corretor">
                          · oculta
                        </span>
                      )}
                    </div>
                  ) : isOrphan ? (
                    <span className="flex items-center gap-1.5 text-sm font-normal text-rose-600">
                      <AlertCircle className="w-3.5 h-3.5" /> Vínculo quebrado
                    </span>
                  ) : (
                    <span className="text-sm font-normal text-gray-400">Não publicado</span>
                  )}
                </td>
                <td aria-hidden="true" className="border-r border-gray-100"></td>
                <td className="border-r border-gray-100 last:border-r-0 overflow-hidden py-2.5 px-4 text-right">
                  <div className="flex items-center justify-end gap-1.5">
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                    ) : snap || isOrphan ? (
                      <ActionIconButton
                        kind="delete"
                        icon={<Unlink className="w-4 h-4" />}
                        title={isOrphan ? 'Remover vínculo quebrado' : 'Desvincular do Comercial'}
                        onClick={() => handleUnlink(u)}
                      />
                    ) : (
                      /* §9: ação dominante da linha = botão de texto, não ícone */
                      <button
                        onClick={() => handlePublish(u)}
                        className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-lg transition-all"
                        title="Publicar no Comercial"
                      >
                        Publicar
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
  };

  // Os dois botões de ação da aba (vão para o cabeçalho quando a tela dá o espaço).
  const botoesDoTopo = (
    <>
    <button
      onClick={handleSyncFromCommercial}
      disabled={syncingAll || linkedCount === 0}
      className="flex items-center gap-1.5 h-9 px-3.5 rounded-[6px] bg-violet-50 hover:bg-violet-100 text-violet-700 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-40"
    >
      {syncingAll ? <Loader2 className="w-[15px] h-[15px] animate-spin" /> : <ArrowRightLeft className="w-[15px] h-[15px]" />}
      Sync do Comercial
    </button>
    <button
      onClick={handleApplyPublish}
      disabled={publishingAll || pendingCount === 0}
      className="flex items-center gap-1.5 h-9 px-3.5 rounded-[6px] bg-blue-600 hover:bg-blue-700 text-white font-medium text-[13px] transition-all active:scale-95 disabled:opacity-40"
      title={pendingCount === 0
        ? 'Altere um switch da coluna "Publicar" para habilitar'
        : `${toPublish.length} a publicar · ${toHide.length} a ocultar`}
    >
      {publishingAll ? <Loader2 className="w-[15px] h-[15px] animate-spin" /> : <Upload className="w-[15px] h-[15px]" />}
      {pendingCount === 0
        ? 'Publicar'
        : toHide.length === 0
          ? `Publicar (${toPublish.length})`
          : `Aplicar (${pendingCount})`}
    </button>
    </>
  );
  const aVender = vgv.reservado.value + vgv.disponivel.value;
  const percentual = (n: number) => (totalUnits > 0 ? `${Math.round((n / totalUnits) * 100)}% das vendáveis` : '');
  // Resumo do escopo em TEXTO na linha das torres, alinhado à direita (30/11/2026: "o padrão que definimos para
  // empreendimento é que os dash cards fossem movidos para a linha das torres em formato de texto … esses dashs são
  // tratados no módulo comercial; aqui em empreendimento são informações técnicas"). Era a grade de 5 KpiCards.
  // Parte zerada não entra; o detalhe (vendido × a vender, % das vendáveis) vai para o title (guia §19.1.1).
  const contagem = (n: number, um: string, varios: string, extra = '') => ({
    valor: String(n), rotulo: n === 1 ? um : varios, titulo: [percentual(n), extra].filter(Boolean).join(' · ') || undefined,
  });
  const partesDoResumo: ItemDoResumo[] = [
    ...(vgv.vgvTotal > 0 ? [{
      valor: fmt(vgv.vgvTotal), rotulo: 'de VGV', 'data-testid': 'resumo-vgv',
      titulo: 'VGV = vendido (valor negociado) + reservado e disponível (preço de tabela). Fora do VGV: permutadas, não vendáveis e vendidas sem negociação.'
        + (vgv.vendido.value > 0 ? ` Vendido ${fmt(vgv.vendido.value)} · a vender ${fmt(aVender)}.` : aVender > 0 ? ` A vender (tabela) ${fmt(aVender)}.` : ''),
    }] : []),
    ...(byStatus.DISPONIVEL ? [contagem(byStatus.DISPONIVEL, 'disponível', 'disponíveis')] : []),
    ...(byStatus.RESERVADO ? [contagem(byStatus.RESERVADO, 'reservada', 'reservadas')] : []),
    ...(byStatus.VENDIDO ? [contagem(byStatus.VENDIDO, 'vendida', 'vendidas',
      vgv.vendidasSemNegociacao > 0 ? `${vgv.vendidasSemNegociacao} sem negociação registrada` : '')] : []),
    ...(byStatus.PERMUTADO ? [contagem(byStatus.PERMUTADO, 'permutada', 'permutadas', 'fora do VGV')] : []),
    // Não vendável (garagem, área comum…) não é alerta: é dado técnico, sem o âmbar do `aviso`.
    ...(vgv.naoVendaveis > 0 ? [{ valor: String(vgv.naoVendaveis), rotulo: vgv.naoVendaveis === 1 ? 'não vendável' : 'não vendáveis', titulo: 'Fora do VGV e não se publicam' }] : []),
  ];

  if (loading) return (
    <div className="text-center py-12">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
      <p className="mt-2 text-gray-500">Carregando...</p>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Alerta de vínculos órfãos */}
      {orphanIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 bg-rose-50 border border-rose-200 rounded-[10px] px-4 py-3">
          <div className="flex items-center gap-2 text-rose-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="text-sm font-medium">
              {orphanIds.size} unidade{orphanIds.size > 1 ? 's' : ''} vinculada{orphanIds.size > 1 ? 's' : ''} a imóve{orphanIds.size > 1 ? 'is' : 'l'} que não existe{orphanIds.size > 1 ? 'm' : ''} mais no Comercial.
            </span>
          </div>
          <button
            onClick={handleClearOrphans}
            disabled={busyId === '__orphans__'}
            className="shrink-0 flex items-center gap-1.5 h-9 px-3.5 rounded-[6px] bg-rose-600 hover:bg-rose-700 text-white font-medium text-[13px] transition-all active:scale-95 disabled:opacity-40"
          >
            {busyId === '__orphans__' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Unlink className="w-3 h-3" />}
            Limpar vínculos
          </button>
        </div>
      )}

      {/* Sync do Comercial e Publicar: no cabeçalho do empreendimento, ao lado de "Ver Estudo" (28/11/2026); sem o
          espaço do cabeçalho (outra tela que monte esta aba), ficam no alto da aba. */}
      {acoesNoTopo ? createPortal(botoesDoTopo, acoesNoTopo) : <div className="flex flex-wrap justify-end gap-2">{botoesDoTopo}</div>}

      {/* Linha da torre + tabela num card só, como Torres & Unidades › Unidades (30/11/2026: "veja no print que os
          botões de torre acoplam na tabela. Na aba espelho de vendas isso não está acontecendo"). A linha ficava solta no
          fundo cinza, a 24 px da tabela; agora é o card da aba (guia §19.1.1, "uma caixa por nível") com 12 px entre a
          linha e o card da tabela, que é a única caixa interna. */}
      {units.length > 0 && (
        <div className="bg-white p-4 rounded-[10px] border border-gray-100 shadow-sm space-y-3" data-testid="card-do-espelho">
        {/* Linha do escopo (§19.1.1): seletor de torre à esquerda, resumo em texto à direita; com uma torre só (ou no
            loteamento) não há seletor e o resumo é o do empreendimento. */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2" data-testid="escopo-do-espelho">
          {porTorre && torreAtual && <SeletorDeTorre opcoes={torres} valor={torreAtual} onTrocar={setTorreEscolhida} />}
          <ResumoDoEscopo
            data-testid="resumo-do-espelho"
            partes={partesDoResumo}
            complemento={porTorre ? `empreendimento ${vgvDoEmpreendimento > 0 ? fmt(vgvDoEmpreendimento) : '—'}` : undefined}
            complementoTitulo="VGV do empreendimento (todas as torres)"
          />
        </div>

        {/* Tabela de unidades */}
        <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
          {/* Barra acoplada à tabela (§5.2, 30/11/2026: "aplique a barra de pesquisa acoplada à tabela e mova os filtros
              grupo + expandir/recolher + ajuste de coluna + classificação para a nova barra"): busca, Agrupar com
              Crescente/Decrescente e recolher/expandir (§6.12), e o autofit (§6.1.2) no grupo de ferramentas — o mesmo
              desenho da barra do StandardTable. A única linha entre barra e tabela é o border-b. */}
          <div className="p-2 border-b border-gray-100 bg-white" data-testid="barra-do-espelho">
            <div className="flex flex-wrap gap-2.5 items-center">
              <div className="relative flex-[1_1_16rem] min-w-0">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Buscar unidade, pavimento, status..."
                  aria-label="Buscar unidade, pavimento, status"
                  value={busca}
                  onChange={ev => setBusca(ev.target.value)}
                  className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <AgruparControles
                  opcoes={opcoesDeAgrupar}
                  campo={agrupamento.campo}
                  onCampo={agrupamento.setCampo}
                  direcao={agrupamento.direcao}
                  onDirecao={agrupamento.setDirecao}
                  chavesDosGrupos={grupos.map(g => g.key)}
                  algumRecolhido={agrupamento.recolhidos.size > 0}
                  onAlternarTodos={agrupamento.alternarTodos}
                  title="Agrupar as unidades do espelho"
                />
              </div>
              <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>
              <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => cols.autoFit()}
                  title="Ajustar largura das colunas ao conteúdo"
                  aria-label="Ajustar largura das colunas ao conteúdo"
                  className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                >
                  <MoveHorizontal className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
          {/* Nunca w-full com colunas redimensionáveis (§6.1): largura = soma exata; minWidth 100% dá a folga ao espaçador. */}
          <div className="overflow-x-auto">
          <table ref={cols.tableRef} className="text-left" style={{ tableLayout: 'fixed', width: larguraDaTabela, minWidth: '100%' }}>
            <colgroup>
              {colunasDaTabela.map(k => <col key={k} data-col-key={k} style={{ width: `${cols.getWidth(k)}px` }} />)}
              {/* espaçador ANTES de Ações (§6.1.1) */}
              <col />
              <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />
            </colgroup>
            <thead>
              <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                {/* Switch = estado desejado de publicação; o botão do topo aplica a diferença */}
                <th className="relative overflow-hidden py-2 px-4 border-r border-gray-100">
                  <cols.ResizeHandle colKey="publicar" />
                  <label className="flex items-center gap-2 cursor-pointer" title={allDesired ? 'Desligar todas' : 'Ligar todas'}>
                    <input
                      type="checkbox"
                      className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40"
                      checked={allDesired}
                      disabled={units.length === 0}
                      onChange={toggleAllDesired}
                    />
                    Publicar
                  </label>
                </th>
                <th className="relative overflow-hidden py-2 px-4 border-r border-gray-100">
                  <cols.ResizeHandle colKey="vendavel" />
                  <label className="flex items-center gap-2 cursor-pointer"
                    title="Desligue para garagem, área comum, estacionamento e o que mais não é vendido — fica fora do VGV do estudo de viabilidade e não se publica">
                    <input
                      type="checkbox"
                      aria-label="Vendável — todas"
                      className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40"
                      checked={allVendavel}
                      disabled={units.length === 0}
                      onChange={() => void alternarTodasVendavel()}
                    />
                    Vendável
                  </label>
                </th>
                {cabecalho('name', 'Unidade')}
                {ehLote ? (
                  <>
                    {cabecalho('quadra', 'Quadra')}
                    {cabecalho('lote', 'Nº do lote')}
                    {cabecalho('area', 'Área priv.')}
                  </>
                ) : (
                  <>
                    {cabecalho('floor', 'Pav.')}
                    {cabecalho('area', 'Área priv.')}
                    {cabecalho('bedrooms', 'Dormitórios')}
                    {cabecalho('parking', 'Vagas')}
                    {cabecalho('bathrooms', 'Banheiros')}
                  </>
                )}
                {cabecalho('status', 'Status (Empr.)')}
                {cabecalho('statusComercial', 'Status (Comercial)')}
                <th aria-hidden="true" className="border-r border-gray-100"></th>
                <th className="py-2 px-4 text-right text-table-header font-semibold text-gray-700">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {grupos.map(g => (
                <React.Fragment key={g.key}>
                  {agrupando && (
                    <LinhaDeGrupo grupo={g} recolhido={agrupamento.recolhidos.has(g.key)} colSpan={colunasDaTabela.length + 2}
                      onAlternar={agrupamento.alternar} tituloTotal="Soma do preço de tabela das unidades do grupo (o do Comercial, quando publicada)" />
                  )}
                  {!agrupamento.recolhidos.has(g.key) && g.itens.map(renderLinha)}
                </React.Fragment>
              ))}
              {termo && linhasDaBusca.length === 0 && (
                <tr>
                  <td colSpan={colunasDaTabela.length + 2} className="py-12 px-4 text-center text-sm text-gray-500">
                    Nenhuma unidade encontrada para “{busca.trim()}”.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
        </div>
        </div>
      )}

      {units.length === 0 && (
        <div className="text-center py-12 bg-white rounded-[10px] shadow-sm border border-gray-100">
          <TrendingUp className="w-12 h-12 text-gray-300 mx-auto mb-4" />
          <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhuma unidade cadastrada</h3>
          <p className="text-sm text-gray-500">Adicione torres e unidades primeiro.</p>
        </div>
      )}

      {/* §13 Toast */}
      {notification && (
        <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
          notification.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
        }`}>
          <AlertCircle className="w-4 h-4 shrink-0" />
          {notification.message}
        </div>
      )}
    </div>
  );
};

// ── Helpers visuais ──────────────────────────────────────────────────────────

export default EspelhoVendasTab;
