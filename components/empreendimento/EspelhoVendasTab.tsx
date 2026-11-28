// components/empreendimento/EspelhoVendasTab.tsx
// F3: Espelho de Vendas — ponte entre empreendimento_units e commercial_properties.
// Permite publicar unidades no módulo Comercial, desvincular, e sincronizar status
// em ambas as direções. Roll-up de VGV e status por empreendimento.
import React from 'react';
import TableSwitch from '../ui/TableSwitch';
import {
  Loader2, Unlink, RefreshCw, Upload, TrendingUp,
  AlertCircle, ArrowRightLeft, Building2, MoveHorizontal, ArrowUp, ArrowDown, ArrowUpDown,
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
  publicar: 120, vendavel: 130, name: 150, torre: 110, floor: 80, quadra: 100, lote: 110, area: 110,
  bedrooms: 120, parking: 85, bathrooms: 110, status: 130, statusComercial: 180, actions: 110,
};
const COLUNAS_TORRES = ['publicar', 'vendavel', 'name', 'torre', 'floor', 'area', 'bedrooms', 'parking', 'bathrooms', 'status', 'statusComercial'];
const COLUNAS_LOTE = ['publicar', 'vendavel', 'name', 'quadra', 'lote', 'area', 'status', 'statusComercial'];

const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

export const EspelhoVendasTab: React.FC<Props> = ({ empreendimento: e, estrutura = 'TORRES' }) => {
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
  const [syncingAddress, setSyncingAddress] = React.useState(false);
  const [publishingAll, setPublishingAll] = React.useState(false);
  const [regrouping, setRegrouping] = React.useState(false);
  const [orphanIds, setOrphanIds] = React.useState<Set<string>>(new Set());
  // Coluna "Publicar": o switch é o estado DESEJADO de publicação, não uma seleção.
  // Ligado = deve estar no Comercial. A cada carga ele parte do estado real do banco;
  // o botão aplica só a diferença (ligar = publicar, desligar = desvincular).
  const [desiredIds, setDesiredIds] = React.useState<Set<string>>(new Set());
  // Agrupar (abre sem grupo, como a tabela era), ordem das linhas e larguras — guardados no navegador.
  const agrupamento = useAgrupamento<CampoAgruparEspelho>('espelhoVendas:agrupar');
  const [ordem, setOrdem] = usePersistedState<{ coluna: ColunaDoEspelho | null; direcao: 'asc' | 'desc' }>('espelhoVendas:ordem', { coluna: null, direcao: 'asc' });
  const cols = useResizableColumns(COL_WIDTHS, 'espelhoVendasColWidths');
  // §13: toast no lugar de alert() nativo
  const [notification, setNotification] = React.useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const notify = (message: string, type: 'success' | 'error' = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4500);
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
  const handleRegroup = async () => {
    if (!await confirm({
      title: 'Agrupar unidades no Comercial?',
      message: 'Todas as unidades publicadas serão reagrupadas sob o edifício do empreendimento no Comercial.',
      confirmLabel: 'Agrupar',
    })) return;
    setRegrouping(true);
    try {
      const buildingId = await empreendimentoService.ensureCommercialBuilding(e, organizationId);
      const n = await empreendimentoService.regroupCommercialUnits(e.id, organizationId, buildingId);
      await load();
      notify(n > 0 ? `${n} unidade(s) reagrupada(s) sob o edifício.` : 'Todas as unidades já estavam agrupadas no edifício.');
    } catch (err: any) {
      notify(`Erro ao reagrupar: ${err.message}`, 'error');
    } finally { setRegrouping(false); }
  };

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
  const handleSyncAddress = async () => {
    const linked = units.filter(u => u.commercial_property_id && commSnaps[u.commercial_property_id!]);
    const addressFields = buildCommercialAddressFields(e);
    if (!linked.length && !e.commercial_building_id) { notify('Nenhuma unidade publicada no Comercial.', 'error'); return; }
    if (!await confirm({
      title: 'Atualizar endereço no Comercial?',
      message: `${linked.length} imóvel(eis) + o edifício-pai passarão a usar:\n"${addressFields.address}"`,
      confirmLabel: 'Atualizar',
      variant: 'warning',
    })) return;
    setSyncingAddress(true);
    try {
      const ids = [
        ...(e.commercial_building_id ? [e.commercial_building_id] : []),
        ...linked.map(u => u.commercial_property_id!),
      ];
      await supabase.from('commercial_properties').update(addressFields).in('id', ids);
      notify(`Endereço atualizado em ${ids.length} imóvel(eis).`);
    } catch (err: any) {
      notify(`Erro ao atualizar endereço: ${err.message}`, 'error');
    } finally { setSyncingAddress(false); }
  };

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
  const vgv = vgvDoEspelho(units, vendas, Object.values(commSnaps) as unknown as SaleProperty[]);
  const byStatus = {
    DISPONIVEL: vgv.disponivel.count,
    RESERVADO:  vgv.reservado.count,
    VENDIDO:    vgv.vendido.count + vgv.vendidasSemNegociacao,
    PERMUTADO:  vgv.permutado.count,
  };
  const totalUnits = units.length - vgv.naoVendaveis;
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
  const allDesired = units.some(u => ehVendavel(u)) && units.every(u => desiredIds.has(u.id) || !ehVendavel(u));
  const toggleDesired = (id: string) => setDesiredIds(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  // Não vendável não se publica (plano 2026-11-19-espelho-vendavel-vgv): "todas" liga só as vendáveis.
  const toggleAllDesired = () => setDesiredIds(allDesired ? new Set() : new Set(units.filter(ehVendavel).map(u => u.id)));

  // ── Coluna "Vendável" (plano 2026-11-19-espelho-vendavel-vgv) ──────────────
  // Grava empreendimento_units.is_vendavel na hora. Desligado = garagem, área comum, estacionamento…:
  // fica fora do VGV do estudo de viabilidade e não se publica. Vazio no banco vale como vendável.
  const allVendavel = units.length > 0 && units.every(ehVendavel);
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
      title: `Desligar "Vendável" de todas as ${units.length} unidades?`,
      message: 'Todas saem do VGV do estudo de viabilidade e deixam de poder ser publicadas.',
      confirmLabel: 'Desligar', variant: 'danger',
    }))) return;
    await gravarVendavel(units, !allVendavel);
  };

  // ── Agrupar, ordenar e larguras (28/11/2026, docs/planos/2026-11-28-espelho-vendas-agrupar.md) ──────────
  const statusComercialDe = (u: UnitWithTower) => {
    const snap = u.commercial_property_id ? commSnaps[u.commercial_property_id] : null;
    if (snap) return COMM_STATUS_LABEL[snap.status] || snap.status;
    return u.commercial_property_id && orphanIds.has(u.commercial_property_id) ? 'Vínculo quebrado' : 'Não publicado';
  };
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
  const linhasOrdenadas = ordenarEspelho(units, ordem.coluna, ordem.direcao, leitor);
  const grupos = agrupamento.agrupando
    ? agruparEspelho(linhasOrdenadas, agrupamento.campo as CampoAgruparEspelho, agrupamento.direcao, leitor)
    : [{ key: '__todas__', label: '', itens: linhasOrdenadas, total: 0 }];
  const colunasDaTabela = ehLote ? COLUNAS_LOTE : COLUNAS_TORRES;
  const larguraDaTabela = colunasDaTabela.reduce((s, k) => s + cols.getWidth(k), 0) + cols.getWidth('actions');
  const ordenarPor = (c: ColunaDoEspelho) => setOrdem(o => (o.coluna === c
    ? (o.direcao === 'asc' ? { coluna: c, direcao: 'desc' } : { coluna: null, direcao: 'asc' })   // 3º clique volta à ordem original
    : { coluna: c, direcao: 'asc' }));
  const cabecalho = (c: ColunaDoEspelho, rotulo: string) => {
    const ativa = ordem.coluna === c;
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
                    <td className="border-r border-gray-100 last:border-r-0 overflow-hidden py-2.5 px-4 text-sm font-normal text-gray-600">{u._tower_name}</td>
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
                        className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 hover:bg-blue-50 rounded-lg transition-all"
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

      {/* Barras de status */}
      <div className="bg-white p-5 rounded-[10px] border border-gray-100 shadow-sm">
        <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
          <h3 className="font-black text-gray-800 text-sm">Status das unidades</h3>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            <button
              onClick={handleSyncAddress}
              disabled={syncingAddress || linkedCount === 0}
              className="flex items-center gap-1.5 h-9 px-3.5 rounded-[6px] bg-gray-50 hover:bg-gray-100 text-gray-600 border border-gray-200 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-40"
              title="Propaga o endereço atual do empreendimento para todos os imóveis publicados no Comercial"
            >
              {syncingAddress ? <Loader2 className="w-[15px] h-[15px] animate-spin" /> : <RefreshCw className="w-[15px] h-[15px]" />}
              Sync endereço
            </button>
            <button
              onClick={handleRegroup}
              disabled={regrouping || linkedCount === 0}
              className="flex items-center gap-1.5 h-9 px-3.5 rounded-[6px] bg-gray-50 hover:bg-gray-100 text-gray-600 border border-gray-200 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-40"
              title="Agrupa as unidades publicadas sob o edifício do empreendimento no Comercial"
            >
              {regrouping ? <Loader2 className="w-[15px] h-[15px] animate-spin" /> : <Building2 className="w-[15px] h-[15px]" />}
              Reagrupar
            </button>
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
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatusPill label="Disponíveis" count={byStatus.DISPONIVEL} total={totalUnits} color="bg-emerald-500" />
          <StatusPill label="Reservadas"  count={byStatus.RESERVADO}  total={totalUnits} color="bg-amber-400" />
          <StatusPill label="Vendidas"    count={byStatus.VENDIDO}    total={totalUnits} color="bg-blue-500" />
          <StatusPill label="Permutadas"  count={byStatus.PERMUTADO}  total={totalUnits} color="bg-violet-500" />
        </div>
        {totalUnits > 0 && (
          <div className="mt-4 flex h-3 rounded-full overflow-hidden gap-0.5">
            {byStatus.DISPONIVEL > 0 && <div style={{ width: `${(byStatus.DISPONIVEL / totalUnits) * 100}%` }} className="bg-emerald-400" />}
            {byStatus.RESERVADO > 0  && <div style={{ width: `${(byStatus.RESERVADO  / totalUnits) * 100}%` }} className="bg-amber-400" />}
            {byStatus.VENDIDO > 0    && <div style={{ width: `${(byStatus.VENDIDO    / totalUnits) * 100}%` }} className="bg-blue-500" />}
            {byStatus.PERMUTADO > 0  && <div style={{ width: `${(byStatus.PERMUTADO  / totalUnits) * 100}%` }} className="bg-violet-500" />}
          </div>
        )}
        <div className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-gray-500">
          <span>VGV: <span className="font-semibold text-gray-700">{vgv.vgvTotal > 0 ? fmt(vgv.vgvTotal) : '—'}</span></span>
          <span>Vendido (negociado): {vgv.vendido.value > 0 ? fmt(vgv.vendido.value) : '—'}</span>
          <span>A vender (tabela): {vgv.reservado.value + vgv.disponivel.value > 0 ? fmt(vgv.reservado.value + vgv.disponivel.value) : '—'}</span>
          <span title="Fora do VGV: permutadas, unidades não vendáveis (garagem, área comum) e vendidas sem negociação registrada.">
            Fora do VGV: {vgv.permutado.count} permutada{vgv.permutado.count === 1 ? '' : 's'}
            {vgv.naoVendaveis > 0 && ` · ${vgv.naoVendaveis} não vendáve${vgv.naoVendaveis === 1 ? 'l' : 'is'}`}
            {vgv.vendidasSemNegociacao > 0 && ` · ${vgv.vendidasSemNegociacao} vendida${vgv.vendidasSemNegociacao === 1 ? '' : 's'} sem negociação`}
          </span>
        </div>
      </div>

      {/* Tabela de unidades */}
      {units.length > 0 && (
        <>
        {/* Agrupar (§6.12) + ordem dos grupos + recolher/expandir todos + ajustar largura (§6.1.2) — 28/11/2026. */}
        <div className="flex flex-wrap items-center gap-2" data-testid="agrupar-espelho">
          <AgruparControles
            opcoes={opcoesDeAgruparEspelho(ehLote)}
            campo={agrupamento.campo}
            onCampo={agrupamento.setCampo}
            direcao={agrupamento.direcao}
            onDirecao={agrupamento.setDirecao}
            chavesDosGrupos={grupos.map(g => g.key)}
            algumRecolhido={agrupamento.recolhidos.size > 0}
            onAlternarTodos={agrupamento.alternarTodos}
            title="Agrupar as unidades do espelho"
          />
          <button
            type="button"
            onClick={() => cols.autoFit()}
            title="Ajustar largura das colunas ao conteúdo"
            aria-label="Ajustar largura das colunas ao conteúdo"
            className="h-9 w-9 flex items-center justify-center bg-white border border-gray-200 text-gray-600 rounded-[6px] hover:bg-gray-50 transition-all active:scale-95"
          >
            <MoveHorizontal className="w-4 h-4" />
          </button>
        </div>
        <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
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
                    {cabecalho('torre', 'Torre')}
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
                  {agrupamento.agrupando && (
                    <LinhaDeGrupo grupo={g} recolhido={agrupamento.recolhidos.has(g.key)} colSpan={colunasDaTabela.length + 2}
                      onAlternar={agrupamento.alternar} tituloTotal="Soma do preço de tabela das unidades do grupo (o do Comercial, quando publicada)" />
                  )}
                  {!agrupamento.recolhidos.has(g.key) && g.itens.map(renderLinha)}
                </React.Fragment>
              ))}
            </tbody>
          </table>
          </div>
        </div>
        </>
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
const StatusPill: React.FC<{ label: string; count: number; total: number; color: string }> = ({ label, count, total, color }) => (
  <div className="flex items-center gap-2">
    <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${color}`} />
    <div>
      <span className="font-bold text-gray-700 text-sm">{count}</span>
      <span className="text-xs text-gray-400 font-semibold ml-1">{label}</span>
      {total > 0 && <span className="text-[9px] text-gray-300 ml-1">({Math.round((count / total) * 100)}%)</span>}
    </div>
  </div>
);

export default EspelhoVendasTab;
