// components/OpuraAssetsModule.tsx

import React from 'react';
import ActionIconButton from './ui/ActionIconButton';
import { KpiCard } from './ui/KpiCard';
import { InlineDisclosureMenu } from './ui/inline-disclosure-menu';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel, SheetFooter } from './ui/sheet';
import { formatDate } from '../lib/payrollUIHelpers';
import {
  Package,
  Wrench,
  Truck,
  Building2,
  Calendar,
  AlertTriangle,
  Search,
  Plus,
  ArrowRight,
  TrendingUp,
  DollarSign,
  Loader2,
  QrCode,
  FileText,
  CheckCircle2,
  Edit,
  MapPin,
  X,
  FileSpreadsheet,
  Copy,
  Shield,
  TrendingDown,
  LayoutGrid,
  List,
  MoveHorizontal,
  Warehouse as WarehouseIcon,
  Archive,
  RotateCcw
} from 'lucide-react';
import { assetService } from '../services/assetService';
import { inventoryService } from '../services/inventoryService';
import { AssetQrLabelModal } from './AssetQrLabelModal';
import { ativoDoHash, HASH_SEM_PEDIDO } from '../utils/assetQrLink';
import type { Warehouse } from '../types/inventory';
import { laborService } from '../services/laborService';
import { financialRegistryService } from '../services/financialRegistryService';
import CostCenterSelect from './CostCenterSelect';
import type { CostCenter } from '../types/financial';
import { useStore } from '../store/useStore';
import { AssetImportModal } from './AssetImportModal';
import Button from './ui/Button';
import { useConfirm } from './ui/confirm';
import { ColumnConfig, useTableColumns, useResizableColumns, ColumnConfigButton, SortableHeader, usePersistedState } from './ui/TableUtils';
import ImageDropzone from './ui/ImageDropzone';
import { useUrlAssinada, useUrlsAssinadas } from '../hooks/useUrlAssinada';
import { BUCKET_ARQUIVOS_DA_ORGANIZACAO } from '../lib/storageAssinado';
import { validateImageFile } from '../lib/mimeValidation';
import {
  OpuraAsset,
  AssetCategory,
  AssetStatus,
  OpuraAssetMovement,
  OpuraAssetReservation,
  OpuraAssetMaintenance,
  MaintenanceType,
  MaintenanceStatus,
  AssetDocumentType,
  AssetDocumentStatus,
  OpuraAssetDocument,
  OpuraAssetDepreciationRateio
} from '../types';
import { BrandModelPicker } from './catalog/BrandModelPicker';
import { brandModelService } from '../services/brandModelService';
import { itemTypeDaCategoria, type BrandModelValue, type ProductItemType, type ProductModel } from '../types/brandModel';
import { aplicarPadroesDoModelo, origemInicial, type OrigemCampo } from '../utils/catalogoAutopreencher';
import { ASSET_CATEGORIES, ASSET_CATEGORY_LABELS } from '../utils/assetToStockItemRow';
import MoneyCentsInput from './ui/MoneyCentsInput';
import { ASSET_STATUS_LABELS, MAINTENANCE_STATUS_LABELS, RESERVATION_STATUS_LABELS, rotuloDoStatus } from '../utils/assetStatus';
import { agruparLinhas, chavePorMes, chavePorNome, chavePorRotulo, entradasDaPagina, type ChaveDeGrupo, type EntradaDaTela, type Grupo } from '../utils/agruparLinhas';
import { useAgrupamento } from '../hooks/useAgrupamento';
import { AgruparControles, LinhaDeGrupo } from './ui/Agrupamento';

interface OpuraAssetsModuleProps {
  activeOrganizationId: string | null;
  onChangeView: (view: string) => void;
}

// Abas do módulo. Lista de dados (e não um ternário dentro do JSX) porque cada
// aba agora carrega ícone além do rótulo — ver o bloco `{/* Tabs */}`.
const ASSET_TABS = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { key: 'bens', label: 'Ativos Patrimoniais', icon: Package },
  { key: 'reservas', label: 'Retirada', icon: Calendar },
  { key: 'manutencoes', label: 'Manutenções', icon: Wrench },
  { key: 'custos_rateio', label: 'Custos & Rateio', icon: TrendingDown },
] as const;

// Tabela "Ativos Patrimoniais" (aba Ativos) — guia §1/§2.
// De `brand_model` a `documents`: eram o painel de detalhe da direita, que deixou
// de existir em 2026-09-09 (ver docs/planos/2026-09-09-ativos-tabela-sem-painel.md).
const ASSET_COLUMNS: ColumnConfig[] = [
  // Ordena por "tem foto ou não" — miniatura não tem ordem alfabética.
  { key: 'image', label: 'Imagem', sortable: true },
  { key: 'code', label: 'Código', sortable: true },
  { key: 'name', label: 'Ativo', sortable: true },
  { key: 'category', label: 'Categoria', sortable: true },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'brand_model', label: 'Marca / Modelo', sortable: true },
  { key: 'allocation', label: 'Alocação atual', sortable: true },
  // Onde o bem mora quando não está numa obra (vínculo com o Almoxarifado,
  // 13/10/2026 — docs/planos/2026-10-13-ativos-almoxarifado-vinculo.md).
  { key: 'warehouse', label: 'Almoxarifado', sortable: true },
  { key: 'purchase_value', label: 'Valor aquisição', sortable: true },
  { key: 'useful_life', label: 'Vida útil', sortable: true },
  // Resumos do que era timeline/lista no painel: ordenam pela data e pela contagem.
  { key: 'last_movement', label: 'Última movimentação', sortable: true },
  { key: 'documents', label: 'Documentos', sortable: true },
  { key: 'value', label: 'Valor Atual', sortable: true },
  { key: 'actions', label: 'Ações', sortable: false },
];
// Somam ~1550px: com 12 colunas e o `px-6` obrigatório (§6.6), largura folgada em
// cada uma empurrava "Ações" para fora da área visível — botão que existe e não se
// alcança. Quem quiser mais respiro tem o autofit (↔) e o arraste da borda.
// `code` em 160 porque "OPR-PAT-740466" + o `px-6` do §6.6 precisa disso para caber
// em UMA linha — abaixo daí ele quebra em três e infla a altura de todas as linhas.
// `actions` em 250 porque a coluna passou a mostrar o CRUD inteiro: cinco
// botões-ícone (28px cada) + o kebab (32px) + os cinco vãos de 6px + o `px-6`
// do §6.6. As colunas de dado encolheram junto para a soma continuar cabendo
// em 1920 sem rolagem lateral — medido no navegador, não estimado.
const ASSET_COL_WIDTHS: Record<string, number> = {
  // 80 = miniatura de 40px + o `px-6` do §6.6 (24+24) e nada mais: a coluna não
  // tem texto para acomodar.
  image: 80,
  code: 160, name: 165, category: 100, status: 85, brand_model: 125, allocation: 135, warehouse: 135,
  purchase_value: 115, useful_life: 100, last_movement: 140, documents: 120, value: 110, actions: 250,
};

// "Agrupar" das três listas — guia de UI §6.12. Chave = o MESMO texto que a coluna mostra.
// Custos & Rateio fica fora: já é um relatório agregado por obra.
type CampoAgruparBens = 'categoria' | 'status' | 'alocacao' | 'almoxarifado' | 'marca';
const OPCOES_AGRUPAR_BENS: { value: CampoAgruparBens; label: string }[] = [
  { value: 'categoria', label: 'Categoria' },
  { value: 'status', label: 'Status' },
  { value: 'alocacao', label: 'Alocação atual' },
  { value: 'almoxarifado', label: 'Almoxarifado' },
  { value: 'marca', label: 'Marca' },
];
const SEM_GRUPO_BENS: Record<CampoAgruparBens, string> = { categoria: 'Sem categoria', status: 'Sem status', alocacao: 'Sede / Central', almoxarifado: 'Sem almoxarifado', marca: 'Sem marca' };
type CampoAgruparReservas = 'ativo' | 'obra' | 'responsavel' | 'solicitante' | 'status';
const OPCOES_AGRUPAR_RESERVAS: { value: CampoAgruparReservas; label: string }[] = [
  { value: 'ativo', label: 'Ativo' },
  { value: 'obra', label: 'Obra solicitante' },
  { value: 'responsavel', label: 'Responsável' },
  { value: 'solicitante', label: 'Solicitante' },
  { value: 'status', label: 'Status' },
];
const SEM_GRUPO_RESERVAS: Record<CampoAgruparReservas, string> = { ativo: 'Sem ativo', obra: 'Sem obra', responsavel: 'Central', solicitante: 'Sem solicitante', status: 'Sem status' };
type CampoAgruparManutencoes = 'ativo' | 'tipo' | 'centro_custo' | 'mes' | 'status';
const OPCOES_AGRUPAR_MANUTENCOES: { value: CampoAgruparManutencoes; label: string }[] = [
  { value: 'ativo', label: 'Ativo' },
  { value: 'tipo', label: 'Tipo' },
  { value: 'centro_custo', label: 'Centro de custo' },
  { value: 'mes', label: 'Data programada (mês)' },
  { value: 'status', label: 'Status' },
];
const SEM_GRUPO_MANUTENCOES: Record<CampoAgruparManutencoes, string> = { ativo: 'Sem ativo', tipo: 'Sem tipo', centro_custo: 'Sem centro de custo', mes: 'Sem data', status: 'Sem status' };
const MAINT_TYPE_LABELS: Record<string, string> = { preventiva: 'Preventiva', corretiva: 'Corretiva', preditiva: 'Preditiva' };

// Tabela da aba "Retirada" (antes "Reservas & Locação") — guia §1/§2
const RESERVATION_COLUMNS: ColumnConfig[] = [
  { key: 'asset', label: 'Ativo', sortable: true },
  { key: 'project', label: 'Obra Solicitante', sortable: true },
  { key: 'start_date', label: 'Início', sortable: true },
  { key: 'end_date', label: 'Término', sortable: true },
  { key: 'responsible', label: 'Responsável', sortable: true },
  { key: 'requester', label: 'Solicitante', sortable: true },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'actions', label: 'Ações', sortable: false },
];
const RESERVATION_COL_WIDTHS: Record<string, number> = { asset: 180, project: 170, start_date: 100, end_date: 100, responsible: 150, requester: 170, status: 110, actions: 190 };

// Tabela "Manutenções" — guia §1/§2
const MAINTENANCE_COLUMNS: ColumnConfig[] = [
  { key: 'asset', label: 'Ativo', sortable: true },
  { key: 'type', label: 'Tipo', sortable: true },
  { key: 'description', label: 'Serviço / Descrição', sortable: true },
  { key: 'scheduled_date', label: 'Data Programada', sortable: true },
  { key: 'cost', label: 'Custo', sortable: true },
  { key: 'cost_center', label: 'Centro de custo', sortable: true },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'actions', label: 'Ações', sortable: false },
];
// `actions` em 250 como em Ativos: texto da transição dominante (Iniciar/Concluir)
// + ver · editar · excluir (28px cada) + o ⋮ (32px) + vãos de 6px + `px-6` do §6.6.
const MAINTENANCE_COL_WIDTHS: Record<string, number> = { asset: 190, type: 110, description: 240, scheduled_date: 130, cost: 120, cost_center: 240, status: 120, actions: 250 };

// Tabela "Custos & Rateio" — sem coluna de ações (tela só de leitura/relatório)
const RATEIO_COLUMNS: ColumnConfig[] = [
  { key: 'project_name', label: 'Obra / Projeto', sortable: true },
  { key: 'assets_count', label: 'Nº Ativos Usados', sortable: true },
  { key: 'total_days', label: 'Dias Acumulados', sortable: true },
  { key: 'allocated_cost', label: 'Custo Alocado (Depreciação)', sortable: true },
  { key: 'percentage', label: 'Participação no Custo', sortable: true },
];
const RATEIO_COL_WIDTHS: Record<string, number> = { project_name: 220, assets_count: 150, total_days: 150, allocated_cost: 210, percentage: 200 };

// Header (label/sortable/className) da tabela "Ativos Patrimoniais" — mesmo
// className que cada <SortableHeader> original recebia.
const ASSET_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
  image: { label: 'Imagem', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  code: { label: 'Código', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  name: { label: 'Ativo', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  category: { label: 'Categoria', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  status: { label: 'Status', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  brand_model: { label: 'Marca / Modelo', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  allocation: { label: 'Alocação atual', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  warehouse: { label: 'Almoxarifado', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  purchase_value: { label: 'Valor aquisição', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  useful_life: { label: 'Vida útil', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  last_movement: { label: 'Última movimentação', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  documents: { label: 'Documentos', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  value: { label: 'Valor Atual', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
};

// 'YYYY-MM-DD' cru vira meia-noite UTC — no fuso do Brasil isso é o DIA ANTERIOR.
// Âncora de meio-dia mantém o dia certo em qualquer fuso.
function parseDataLocal(valor: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? new Date(`${valor}T12:00:00`) : new Date(valor);
}

// Resumo da coluna "Documentos" — o que a lista "Documentos & Seguros" do painel
// removido mostrava item a item: quantos são e se algum venceu / está para vencer.
function resumirDocumentos(docs: OpuraAssetDocument[] | undefined): { total: number; texto: string; cor: string } {
  const total = docs?.length ?? 0;
  if (!total) return { total: 0, texto: '—', cor: 'text-gray-400' };

  const hoje = Date.now();
  let vencidos = 0;
  let vencendoEm: number | null = null;   // dias até o vencimento mais próximo (≤ 30)

  for (const doc of docs!) {
    const dias = doc.expiration_date
      ? Math.ceil((parseDataLocal(doc.expiration_date).getTime() - hoje) / 86400000)
      : null;
    if (doc.status === 'vencido' || (dias !== null && dias < 0)) { vencidos++; continue; }
    if (dias !== null && dias <= 30 && (vencendoEm === null || dias < vencendoEm)) vencendoEm = dias;
  }

  if (vencidos) return { total, texto: `${total} · ${vencidos} vencido${vencidos > 1 ? 's' : ''}`, cor: 'text-rose-600' };
  if (vencendoEm !== null) return { total, texto: `${total} · vence em ${vencendoEm}d`, cor: 'text-amber-700' };
  return { total, texto: String(total), cor: 'text-gray-600' };
}

// Conteúdo de cada célula da tabela "Ativos Patrimoniais", extraído do <td> original.
// Header (label/sortable/className) da tabela da aba "Retirada".
const RESERVATION_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
  asset: { label: 'Ativo', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  project: { label: 'Obra Solicitante', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  start_date: { label: 'Início', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  end_date: { label: 'Término', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  responsible: { label: 'Responsável', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  requester: { label: 'Solicitante', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  status: { label: 'Status', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
};

// Conteúdo de cada célula da tabela da aba "Retirada", extraído do <td> original.
function renderReservationCell(
  key: string,
  res: OpuraAssetReservation,
  ctx: { asset?: OpuraAsset; proj?: { name?: string } | undefined; employees: any[]; statusColor: Record<string, string> },
): React.ReactNode {
  switch (key) {
    case 'asset':
      return <span className="text-sm font-normal text-gray-700">{ctx.asset?.name || 'Ativo'}</span>;
    case 'project':
      return <span className="text-sm font-normal text-gray-600">{ctx.proj?.name || 'Obra'}</span>;
    case 'start_date':
      return <span className="text-sm font-normal text-gray-600">{new Date(res.start_date).toLocaleDateString('pt-BR')}</span>;
    case 'end_date':
      return <span className="text-sm font-normal text-gray-600">{new Date(res.end_date).toLocaleDateString('pt-BR')}</span>;
    case 'responsible':
      return <span className="text-sm font-normal text-gray-700">{ctx.employees.find(e => e.id === res.responsible_employee_id)?.name || 'Central'}</span>;
    case 'requester':
      return <span className="text-sm font-normal text-gray-500">{res.requested_by_email}</span>;
    case 'status':
      return <span className={`text-sm font-normal ${ctx.statusColor[res.status] || 'text-gray-600'}`}>{rotuloDoStatus(RESERVATION_STATUS_LABELS, res.status)}</span>;
    default:
      return null;
  }
}

// Header (label/sortable/className) da tabela "Manutenções".
const MAINTENANCE_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
  asset: { label: 'Ativo', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  type: { label: 'Tipo', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  description: { label: 'Serviço / Descrição', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  scheduled_date: { label: 'Data Programada', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  cost: { label: 'Custo', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  cost_center: { label: 'Centro de custo', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  status: { label: 'Status', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
};

// Conteúdo de cada célula da tabela "Manutenções", extraído do <td> original.
function renderMaintenanceCell(
  key: string,
  m: OpuraAssetMaintenance,
  ctx: { asset?: OpuraAsset; typeLabels: Record<string, string>; statusColor: Record<string, string>; costCenterName: (id?: string | null) => string },
): React.ReactNode {
  switch (key) {
    case 'asset':
      return (
        <div>
          <p className="truncate text-sm font-normal text-gray-700">{ctx.asset?.name || 'Ativo Desconhecido'}</p>
          <p className="text-xs text-gray-400">{ctx.asset?.code || ''}</p>
        </div>
      );
    case 'type':
      return <span className="text-sm font-normal text-gray-600">{ctx.typeLabels[m.type] || m.type}</span>;
    case 'description':
      return <span className="block truncate max-w-[240px] text-sm font-normal text-gray-600" title={m.description}>{m.description}</span>;
    case 'scheduled_date':
      // `scheduled_date` é DATE puro ("2026-09-11"): `new Date()` nele cai em UTC
      // e mostrava o dia ANTERIOR em Brasília — a tabela dizia 10/09 e o modal 11/09.
      return <span className="text-sm font-normal text-gray-600">{formatDate(m.scheduled_date)}</span>;
    case 'cost':
      return <span className="text-sm font-medium text-gray-800">R$ {m.cost.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>;
    case 'cost_center': {
      const nome = ctx.costCenterName(m.cost_center_id);
      return nome
        ? <span className="block truncate text-sm font-normal text-gray-700" title={nome}>{nome}</span>
        : <span className="text-sm font-normal text-gray-400">—</span>;
    }
    case 'status':
      return <span className={`text-sm font-normal ${ctx.statusColor[m.status] || 'text-gray-600'}`}>{rotuloDoStatus(MAINTENANCE_STATUS_LABELS, m.status)}</span>;
    default:
      return null;
  }
}

// Header (label/sortable/className) da tabela "Custos & Rateio" — sem coluna de
// ações, então (diferente das outras 3 tabelas deste arquivo) o último header
// precisa do próprio `last:border-r-0` (não há spacer/actions à direita para
// esconder a borda).
const RATEIO_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
  project_name: { label: 'Obra / Projeto', className: 'px-6 py-2 overflow-hidden border-r border-gray-100 last:border-r-0' },
  assets_count: { label: 'Nº Ativos Usados', className: 'px-6 py-2 overflow-hidden border-r border-gray-100 last:border-r-0' },
  total_days: { label: 'Dias Acumulados', className: 'px-6 py-2 overflow-hidden border-r border-gray-100 last:border-r-0' },
  allocated_cost: { label: 'Custo Alocado (Depreciação)', className: 'px-6 py-2 overflow-hidden border-r border-gray-100 last:border-r-0' },
  percentage: { label: 'Participação no Custo', className: 'px-6 py-2 overflow-hidden border-r border-gray-100 last:border-r-0' },
};

// Conteúdo de cada célula da tabela "Custos & Rateio", extraído do <td> original.
function renderRateioCell(key: string, r: OpuraAssetDepreciationRateio): React.ReactNode {
  switch (key) {
    case 'project_name':
      return <span className="text-sm font-normal text-gray-700">{r.project_name}</span>;
    case 'assets_count':
      return <span className="text-sm font-normal text-gray-600">{r.assets_count}</span>;
    case 'total_days':
      return <span className="text-sm font-normal text-gray-600">{r.total_days} dias</span>;
    case 'allocated_cost':
      return <span className="text-sm font-medium text-gray-800">R$ {r.allocated_cost.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>;
    case 'percentage':
      return (
        <div className="flex items-center gap-3 text-sm">
          <div className="w-24 bg-gray-100 rounded-full h-2">
            <div className="bg-blue-600 h-2 rounded-full transition-all" style={{ width: `${r.percentage}%` }} />
          </div>
          <span className="font-medium text-gray-700">{r.percentage}%</span>
        </div>
      );
    default:
      return null;
  }
}

function renderAssetCell(
  key: string,
  asset: OpuraAsset,
  ctx: {
    categoryIcons: Record<AssetCategory, any>;
    calculateDepreciation: (a: OpuraAsset) => { current: number; depreciated: number };
    projects: { id?: string; name?: string }[];
    lastMovements: Record<string, OpuraAssetMovement>;
    docsByAsset: Record<string, OpuraAssetDocument[]>;
    warehouseName: (id?: string | null) => string | undefined;
    /** URL assinada da foto (bucket privado) — `useUrlsAssinadas` no módulo. */
    fotoUrl: (caminho?: string | null) => string | null;
  },
): React.ReactNode {
  switch (key) {
    case 'image': {
      const url = ctx.fotoUrl(asset.image_url);
      const Icon = ctx.categoryIcons[asset.category] || Package;
      // Sem foto a célula mostra o ícone da categoria em cinza — não um vazio,
      // que faria a coluna parecer quebrada em quem ainda não subiu imagem.
      return url
        ? <img src={url} alt={asset.name} loading="lazy" className="w-10 h-10 rounded-[6px] object-cover border border-gray-100 bg-gray-50" />
        : (
          <div className="w-10 h-10 rounded-[6px] flex items-center justify-center bg-gray-50 border border-gray-100 text-gray-300" title="Sem imagem">
            <Icon className="w-4 h-4" />
          </div>
        );
    }
    case 'code':
      return (
        <span className="text-sm font-normal text-gray-600" title={asset.codigo_anterior ? `Código anterior: ${asset.codigo_anterior}` : undefined}>
          {asset.code}
        </span>
      );
    case 'name': {
      const Icon = ctx.categoryIcons[asset.category] || Package;
      return (
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`w-7 h-7 rounded-[6px] flex items-center justify-center shrink-0
            ${asset.status === 'disponivel' ? 'bg-emerald-50 text-emerald-600' : asset.status === 'em_uso' ? 'bg-blue-50 text-blue-600' : 'bg-amber-50 text-amber-600'}`}>
            <Icon className="w-4 h-4" />
          </div>
          <span className="truncate text-sm font-normal text-gray-700">{asset.name}</span>
        </div>
      );
    }
    case 'category':
      return <span className="text-sm font-normal text-gray-600">{ASSET_CATEGORY_LABELS[asset.category] ?? asset.category}</span>;
    case 'status': {
      const statusColor = asset.status === 'disponivel' ? 'text-emerald-700' : asset.status === 'em_uso' ? 'text-blue-700' : asset.status === 'manutencao' ? 'text-amber-700' : asset.status === 'baixado' ? 'text-gray-400' : 'text-gray-600';
      return <span className={`text-sm font-normal ${statusColor}`}>{rotuloDoStatus(ASSET_STATUS_LABELS, asset.status)}</span>;
    }
    case 'brand_model': {
      const marcaModelo = [asset.brand, asset.model].filter(Boolean).join(' ');
      return marcaModelo
        ? <span className="block truncate text-sm font-normal text-gray-700" title={marcaModelo}>{marcaModelo}</span>
        : <span className="text-sm font-normal text-gray-400">—</span>;
    }
    case 'allocation': {
      const obra = ctx.projects.find(p => p.id === asset.current_project_id)?.name || 'Sede / Central';
      return <span className="block truncate text-sm font-normal text-gray-700" title={obra}>{obra}</span>;
    }
    case 'warehouse': {
      const nome = asset.warehouse_id ? (ctx.warehouseName(asset.warehouse_id) ?? 'Outro almoxarifado') : null;
      return nome
        ? <span className="block truncate text-sm font-normal text-gray-700" title={nome}>{nome}</span>
        : <span className="text-sm font-normal text-gray-400" title="Não guardado em almoxarifado">—</span>;
    }
    case 'purchase_value':
      return <span className="text-sm font-medium text-gray-800">R$ {asset.purchase_value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>;
    case 'useful_life':
      return <span className="text-sm font-normal text-gray-600">{asset.useful_life_months || 60} meses</span>;
    case 'last_movement': {
      const mov = ctx.lastMovements[asset.id];
      if (!mov) return <span className="text-sm font-normal text-gray-400">Nenhuma</span>;
      const destino = ctx.projects.find(p => p.id === mov.destination_project_id)?.name || 'Sede / Central';
      return (
        <div>
          <p className="text-sm font-normal text-gray-600">{parseDataLocal(mov.movement_date).toLocaleDateString('pt-BR')}</p>
          <p className="truncate text-xs text-gray-400" title={destino}>{destino}</p>
        </div>
      );
    }
    case 'documents': {
      const resumo = resumirDocumentos(ctx.docsByAsset[asset.id]);
      return <span className={`text-sm font-normal ${resumo.cor}`}>{resumo.texto}</span>;
    }
    case 'value':
      return <span className="text-sm font-medium text-gray-800">R$ {ctx.calculateDepreciation(asset).current.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}</span>;
    default:
      return null;
  }
}

// Formulário de ativo em branco. É função (e não constante) porque a data de
// aquisição default é "hoje" — congelada num módulo carregado ontem, ela erraria.
function formularioAtivoVazio() {
  return {
    organization_id: '',
    name: '',
    code: '',
    category: 'equipamento' as AssetCategory,
    subcategory: '',
    brand: '',
    model: '',
    // Vínculo com Configurações › Marcas e Modelos. O texto acima é o espelho
    // (o banco reescreve a partir do id); id null = digitado, cadastra ao salvar.
    brand_id: null as string | null,
    model_id: null as string | null,
    serial_number: '',
    purchase_date: new Date().toISOString().split('T')[0],
    purchase_value: 0,
    useful_life_months: 60,
    residual_value: 0,
    image_url: '',
    notes: '',
    responsible_worker_id: undefined as string | undefined,
  };
}

function sortRows<T>(rows: T[], sortColumn: string | null, sortDirection: 'asc' | 'desc', getValue: (row: T, key: string) => unknown): T[] {
  if (!sortColumn) return rows;
  const dir = sortDirection === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const av = getValue(a, sortColumn); const bv = getValue(b, sortColumn);
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
    return String(av ?? '').localeCompare(String(bv ?? '')) * dir;
  });
}

export const OpuraAssetsModule: React.FC<OpuraAssetsModuleProps> = ({
  activeOrganizationId,
  onChangeView
}) => {
  const { projects, organizations } = useStore();
  const isWriteDisabled = !activeOrganizationId || activeOrganizationId === 'all' || activeOrganizationId === 'TODAS';
  
  // Tabs e UI States
  const [activeTab, setActiveTab] = React.useState<'dashboard' | 'bens' | 'reservas' | 'manutencoes' | 'custos_rateio'>('dashboard');
  const [loading, setLoading] = React.useState(false);
  const [actionLoading, setActionLoading] = React.useState(false);
  
  // Dados do banco
  const [assets, setAssets] = React.useState<OpuraAsset[]>([]);
  const [reservations, setReservations] = React.useState<OpuraAssetReservation[]>([]);
  const [maintenances, setMaintenances] = React.useState<OpuraAssetMaintenance[]>([]);
  const [deprRateio, setDeprRateio] = React.useState<OpuraAssetDepreciationRateio[]>([]);
  
  // Estado de Visualização/Ação de Ativo Específico
  // `selectedAsset` é o ativo ALVO DA AÇÃO (movimentar/reservar/QR/documento) —
  // desde que o painel de detalhe saiu, ele não é mais "o ativo em exibição".
  const [selectedAsset, setSelectedAsset] = React.useState<OpuraAsset | null>(null);
  // Resumos por ativo que alimentam as colunas "Última movimentação" e "Documentos".
  const [lastMovements, setLastMovements] = React.useState<Record<string, OpuraAssetMovement>>({});
  const [docsByAsset, setDocsByAsset] = React.useState<Record<string, OpuraAssetDocument[]>>({});
  // Almoxarifados (Suprimentos) — onde o bem pode morar. O saldo de 1 UN é do
  // banco: acompanha o ativo (sai na entrega à obra, volta na devolução).
  const [warehouses, setWarehouses] = React.useState<Warehouse[]>([]);
  const [guardarAtivo, setGuardarAtivo] = React.useState<OpuraAsset | null>(null);
  const [guardarWarehouseId, setGuardarWarehouseId] = React.useState('');
  const [guardando, setGuardando] = React.useState(false);
  const [guardarErro, setGuardarErro] = React.useState('');
  const [isNewAssetModalOpen, setIsNewAssetModalOpen] = React.useState(false);
  const [isMoveAssetModalOpen, setIsMoveAssetModalOpen] = React.useState(false);
  const [isReserveModalOpen, setIsReserveModalOpen] = React.useState(false);
  const [isQrCodeOpen, setIsQrCodeOpen] = React.useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = React.useState(false);
  const [editingAssetId, setEditingAssetId] = React.useState<string | null>(null);
  const [isDuplicate, setIsDuplicate] = React.useState<boolean>(false);

  // Modais de Manutenção e Documentos
  const [isNewMaintModalOpen, setIsNewMaintModalOpen] = React.useState(false);
  // O mesmo modal serve para criar, editar e ver (somente leitura) — o modo decide
  // título, quais campos ficam travados e o que o submit faz.
  const [maintModalMode, setMaintModalMode] = React.useState<'create' | 'edit' | 'view'>('create');
  const [editingMaintenanceId, setEditingMaintenanceId] = React.useState<string | null>(null);
  // Snapshot do form ao abrir/salvar — base do `dirty` que liga a guarda de saída
  // do Sheet (§25). Mesmo mecanismo do cadastro de ativo.
  const [maintFormSnapshot, setMaintFormSnapshot] = React.useState('');
  const [costCenters, setCostCenters] = React.useState<CostCenter[]>([]);
  const [isFinishMaintModalOpen, setIsFinishMaintModalOpen] = React.useState(false);
  const [selectedMaintenance, setSelectedMaintenance] = React.useState<OpuraAssetMaintenance | null>(null);
  
  const [isNewDocModalOpen, setIsNewDocModalOpen] = React.useState(false);

  // Foto do bem: o arquivo escolhido fica no NAVEGADOR (prévia local) e só sobe
  // no Salvar, já na pasta do ativo (`asset-photos/<org>/<ativo>/…`). É pelo
  // ativo do caminho que a policy do bucket privado libera, e no cadastro novo
  // o id só existe depois do insert. Quem troca a imagem três vezes e sai sem
  // salvar não deixa arquivo nenhum no bucket.
  const [assetImageUploading, setAssetImageUploading] = React.useState(false);
  const [imagemPendente, setImagemPendente] = React.useState<{ arquivo: File; previa: string } | null>(null);
  const previaDaImagem = React.useRef<string | null>(null);
  const trocarImagemPendente = (arquivo: File | null) => {
    if (previaDaImagem.current) URL.revokeObjectURL(previaDaImagem.current);
    previaDaImagem.current = arquivo ? URL.createObjectURL(arquivo) : null;
    setImagemPendente(arquivo && previaDaImagem.current ? { arquivo, previa: previaDaImagem.current } : null);
  };
  React.useEffect(() => () => {
    if (previaDaImagem.current) URL.revokeObjectURL(previaDaImagem.current);
  }, []);
  // Fotos da tabela: uma assinatura em lote para a lista inteira (bucket privado).
  const caminhosDasFotos = React.useMemo(() => assets.map(a => a.image_url), [assets]);
  const fotosDosAtivos = useUrlsAssinadas(BUCKET_ARQUIVOS_DA_ORGANIZACAO, caminhosDasFotos);

  // Colaboradores (Fase 7). As marcas saíram daqui em 13/10/2026: o catálogo é
  // Configurações › Marcas e Modelos, e o campo do formulário (BrandModelPicker)
  // lê e cadastra nele direto.
  const [employees, setEmployees] = React.useState<any[]>([]);

  // Filtros de Rateio Contábil
  const [rateioStartDate, setRateioStartDate] = React.useState('');
  const [rateioEndDate, setRateioEndDate] = React.useState('');

  // Estados dos Formulários
  const [assetForm, setAssetForm] = React.useState(formularioAtivoVazio());
  // Estado do formulário no momento em que o drawer abriu. É contra ele que o
  // `dirty` compara: este form não tem funil único de escrita (cada campo chama
  // `setAssetForm` direto), então o §25 do guia manda usar diff por snapshot em
  // vez de instrumentar cada `onChange`.
  const [assetFormSnapshot, setAssetFormSnapshot] = React.useState('');
  const assetFormDirty = isNewAssetModalOpen && (JSON.stringify(assetForm) !== assetFormSnapshot || !!imagemPendente);
  const imagemSalvaAssinada = useUrlAssinada(BUCKET_ARQUIVOS_DA_ORGANIZACAO, assetForm.image_url);
  // Marca/modelo moram no catálogo da organização DO ATIVO (REGRA #5): na
  // edição, a do próprio ativo; no cadastro, a do topo ou a escolhida no campo
  // "Organização Proprietária". null = ainda não escolhida (campo desligado).
  const orgDoFormularioAtivo: string | null = assetForm.organization_id
    || (isWriteDisabled ? null : activeOrganizationId);
  // Modo "Ver" (o R do CRUD): o MESMO drawer, com os campos travados e sem salvar.
  // Não é uma segunda tela — duas telas quase iguais divergem na primeira mudança
  // de campo, e aí uma delas passa a mentir sobre o cadastro.
  const [assetFormReadOnly, setAssetFormReadOnly] = React.useState(false);
  // Quem pôs o valor em Categoria e Vida útil (utils/catalogoAutopreencher): o
  // modelo escolhido preenche esses dois campos, sem nunca trocar o que a
  // pessoa digitou — "60 meses" de fábrica e "60 meses" digitado são diferentes.
  // Fora do `assetForm` de propósito: origem não é dado do ativo, não deixa o
  // formulário "sujo".
  const [origemCampos, setOrigemCampos] = React.useState<{ category: OrigemCampo; useful_life_months: OrigemCampo }>({ category: 'padrao', useful_life_months: 'padrao' });
  const [preenchidoPeloModelo, setPreenchidoPeloModelo] = React.useState<string | null>(null);

  const [moveForm, setMoveForm] = React.useState({
    destination_project_id: '',
    notes: ''
  });

  const [reserveForm, setReserveForm] = React.useState({
    project_id: '',
    start_date: new Date().toISOString().split('T')[0],
    end_date: new Date(Date.now() + 86400000 * 7).toISOString().split('T')[0], // + 7 dias
    notes: '',
    responsible_employee_id: ''
  });

  const [maintForm, setMaintForm] = React.useState({
    asset_id: '',
    type: 'preventiva' as MaintenanceType,
    description: '',
    scheduled_date: new Date().toISOString().split('T')[0],
    cost: '' as string | number,
    status: 'agendada' as MaintenanceStatus,
    current_odometer: '' as string | number,
    current_hourmeter: '' as string | number,
    cost_center_id: ''
  });

  const [finishMaintForm, setFinishMaintForm] = React.useState({
    cost: '' as string | number,
    executed_date: new Date().toISOString().split('T')[0],
    current_odometer: '' as string | number,
    current_hourmeter: '' as string | number,
    notes: ''
  });

  const [docForm, setDocForm] = React.useState({
    type: 'seguro' as AssetDocumentType,
    name: '',
    document_number: '',
    expiration_date: '',
    file_url: ''
  });

  // Filtros de listagem
  const [searchQuery, setSearchQuery] = usePersistedState<string>('opuraAssets:search', '');
  const [filterCategory, setFilterCategory] = React.useState<string>('todos');
  const [filterStatus, setFilterStatus] = React.useState<string>('todos');
  const [viewMode, setViewMode] = usePersistedState<'grid' | 'list'>('opuraAssets:viewMode', 'grid');

  // Filtros de manutenção
  const [maintSearchQuery, setMaintSearchQuery] = usePersistedState<string>('opuraAssets:maintSearch', '');
  const [filterMaintType, setFilterMaintType] = React.useState<string>('todos');
  const [filterMaintStatus, setFilterMaintStatus] = React.useState<string>('todos');
  const [reservationSearch, setReservationSearch] = usePersistedState<string>('opuraAssets:reservationSearch', '');
  const [rateioSearch, setRateioSearch] = usePersistedState<string>('opuraAssets:rateioSearch', '');

  const confirm = useConfirm();

  const assetTableColumns = useTableColumns(ASSET_COLUMNS, 'opuraAssetsColumns');
  const assetCols = useResizableColumns(ASSET_COL_WIDTHS, 'opuraAssetsColWidths');
  const reservationTableColumns = useTableColumns(RESERVATION_COLUMNS, 'opuraReservationsColumns');
  const reservationCols = useResizableColumns(RESERVATION_COL_WIDTHS, 'opuraReservationsColWidths');
  const maintenanceTableColumns = useTableColumns(MAINTENANCE_COLUMNS, 'opuraMaintenanceColumns');
  const maintenanceCols = useResizableColumns(MAINTENANCE_COL_WIDTHS, 'opuraMaintenanceColWidths');
  const rateioTableColumns = useTableColumns(RATEIO_COLUMNS, 'opuraRateioColumns');
  const agruparBens = useAgrupamento<CampoAgruparBens>('opuraAssets:bens:groupBy');
  const agruparReservas = useAgrupamento<CampoAgruparReservas>('opuraAssets:reservas:groupBy');
  const agruparManutencoes = useAgrupamento<CampoAgruparManutencoes>('opuraAssets:manutencoes:groupBy');
  const rateioCols = useResizableColumns(RATEIO_COL_WIDTHS, 'opuraRateioColWidths');

  // Carregar dados
  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const orgIdParam = (!activeOrganizationId || activeOrganizationId === 'all' || activeOrganizationId === 'TODAS')
        ? undefined
        : activeOrganizationId;

      const loadedAssets = await assetService.list(orgIdParam);
      setAssets(loadedAssets);
      
      const loadedRes = await assetService.listReservations(orgIdParam);
      setReservations(loadedRes);

      const loadedMaint = await assetService.listMaintenances(orgIdParam);
      setMaintenances(loadedMaint);

      // Centros de custo (coluna e campo da aba Manutenções). Em "Todas" vem sem
      // filtro — a RLS recorta. Falha aqui não pode derrubar a tela inteira.
      try {
        setCostCenters(await financialRegistryService.listCostCenters(orgIdParam));
      } catch (err) {
        console.error('[OpuraAssetsModule] Erro ao carregar centros de custo:', err);
      }

      // Carregar colaboradores ativos do RH
      const loadedEmps = await laborService.listEmployees(orgIdParam);
      setEmployees(loadedEmps.filter((e: any) => e.status === 'ATIVO'));

      // Resumos por ativo das colunas "Última movimentação" e "Documentos"
      const [loadedMovs, loadedDocs] = await Promise.all([
        assetService.listLatestMovementsByOrg(orgIdParam),
        assetService.listDocumentsByOrg(orgIdParam),
      ]);
      setLastMovements(loadedMovs);
      setDocsByAsset(loadedDocs);

      // Almoxarifados: falha aqui não derruba a tela (a coluna fica "—").
      try {
        setWarehouses(await inventoryService.listWarehouses(orgIdParam ?? null));
      } catch (err) {
        console.error('[OpuraAssetsModule] Erro ao carregar almoxarifados:', err);
      }
    } catch (err) {
      console.error('[OpuraAssetsModule] Erro ao carregar dados:', err);
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  // LINK DIRETO (QR Code da etiqueta, 13/10/2026): `#/opura-assets?ativo=<id>`
  // abre a ficha do bem em modo leitura. Mesmo padrão da Planta
  // (`#/blueprint?studyId=…`): vale na montagem e quando o endereço muda com a
  // tela já aberta; o parâmetro sai do hash depois de usado.
  const [ativoPedido, setAtivoPedido] = React.useState<string | null>(() =>
    typeof window !== 'undefined' ? ativoDoHash(window.location.hash) : null);
  React.useEffect(() => {
    const aoMudar = () => { const id = ativoDoHash(window.location.hash); if (id) setAtivoPedido(id); };
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, []);
  React.useEffect(() => {
    if (!ativoPedido || loading) return;
    const id = ativoPedido;
    setAtivoPedido(null);
    if (ativoDoHash(window.location.hash)) window.history.replaceState(null, '', HASH_SEM_PEDIDO);
    // Fora da lista (topo noutra organização): busca pelo id — a RLS decide se pode ver.
    const daLista = assets.find(a => a.id === id);
    (daLista ? Promise.resolve(daLista) : assetService.getById(id))
      .then(ativo => {
        if (!ativo) { alert('Ativo da etiqueta não encontrado, ou sem acesso a ele com este usuário.'); return; }
        setActiveTab('bens');
        abrirVisualizacaoAtivo(ativo);
      })
      .catch((err: unknown) => alert(`Erro ao abrir o ativo da etiqueta: ${(err as Error).message}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ativoPedido, loading, assets]);

  // Recarregar só os documentos (coluna "Documentos") — depois de anexar um documento
  // não há motivo para refazer as 6 consultas do loadData (§22 do guia de UI).
  const loadAssetDocuments = React.useCallback(async () => {
    try {
      const orgIdParam = (!activeOrganizationId || activeOrganizationId === 'all' || activeOrganizationId === 'TODAS')
        ? undefined
        : activeOrganizationId;
      setDocsByAsset(await assetService.listDocumentsByOrg(orgIdParam));
    } catch (err) {
      console.error('[OpuraAssetsModule] Erro ao carregar documentos dos ativos:', err);
    }
  }, [activeOrganizationId]);

  // Carregar rateio de depreciação contábil por obra
  const loadRateioData = React.useCallback(async () => {
    if (!activeOrganizationId) {
      setDeprRateio([]);
      return;
    }
    try {
      const loadedRateio = await assetService.calculateDepreciationRateio(
        activeOrganizationId,
        rateioStartDate || undefined,
        rateioEndDate || undefined
      );
      setDeprRateio(loadedRateio);
    } catch (err) {
      console.error('[OpuraAssetsModule] Erro ao carregar dados de rateio:', err);
    }
  }, [activeOrganizationId, rateioStartDate, rateioEndDate]);

  React.useEffect(() => {
    if (activeTab === 'custos_rateio') {
      loadRateioData();
    }
  }, [activeTab, loadRateioData]);

  // Cadastrar / Editar / Duplicar Ativo
  const handleCreateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    // Rede de segurança do modo leitura: o botão "Editar" do rodapé já não submete
    // (ver o comentário no `SheetFooter`), mas um submit que escape por outro
    // caminho não pode gravar. Ver é ver.
    if (assetFormReadOnly) return;
    const targetOrgId = activeOrganizationId || assetForm.organization_id;
    if (!targetOrgId) {
      alert('Por favor, selecione a Organização Proprietária do bem.');
      return;
    }
    setActionLoading(true);
    // Imagem enviada nesta gravação — sai do bucket se o update falhar.
    let imagemEnviada: string | null = null;
    try {
      // Marca/modelo digitados e não cadastrados viram cadastro aqui, na org DO
      // ATIVO (nunca bloqueia o salvar). O banco espelha o texto a partir do id.
      const marcaModelo = await brandModelService.resolverMarcaModelo(
        orgDoFormularioAtivo ?? targetOrgId,
        { brandId: assetForm.brand_id, brandName: assetForm.brand, modelId: assetForm.model_id, modelName: assetForm.model },
        itemTypeDaCategoria(assetForm.category),
      );
      if (editingAssetId) {
        // Imagem nova sobe ANTES do update, já na pasta do ativo.
        if (imagemPendente) {
          const ativoAtual = assets.find(a => a.id === editingAssetId);
          setAssetImageUploading(true);
          try {
            imagemEnviada = await assetService.uploadImage(
              { id: editingAssetId, organization_id: ativoAtual?.organization_id ?? targetOrgId },
              imagemPendente.arquivo,
            );
          } finally {
            setAssetImageUploading(false);
          }
        }
        const updated = await assetService.update(editingAssetId, {
          name: assetForm.name,
          code: assetForm.code || undefined,
          category: assetForm.category,
          subcategory: assetForm.subcategory || undefined,
          // null (e não undefined) para LIMPAR: undefined é campo ausente no PATCH.
          ...marcaModelo,
          serial_number: assetForm.serial_number || undefined,
          purchase_date: assetForm.purchase_date || undefined,
          purchase_value: Number(assetForm.purchase_value) || 0,
          useful_life_months: Number(assetForm.useful_life_months) || undefined,
          residual_value: Number(assetForm.residual_value) || 0,
          // `null` e não `undefined`: remover a foto tem de APAGAR a coluna, e
          // `undefined` é campo ausente no PATCH — o valor antigo ficaria.
          image_url: imagemEnviada ?? (assetForm.image_url || null),
          notes: assetForm.notes || undefined
        });
        imagemEnviada = null; // gravada na coluna: agora é do ativo
        alert('Ativo patrimonial updated com sucesso!');
        if (selectedAsset && selectedAsset.id === editingAssetId) {
          setSelectedAsset(updated);
        }
      } else {
        // Código em branco: o banco numera na série da organização (OPR-PAT-000001…).
        // A imagem entra DEPOIS: a pasta dela leva o id do ativo novo.
        const criado = await assetService.create({
          organization_id: targetOrgId,
          code: assetForm.code.trim() || null,
          name: assetForm.name,
          category: assetForm.category,
          subcategory: assetForm.subcategory || undefined,
          ...marcaModelo,
          serial_number: assetForm.serial_number || undefined,
          purchase_date: assetForm.purchase_date || undefined,
          purchase_value: Number(assetForm.purchase_value) || 0,
          useful_life_months: Number(assetForm.useful_life_months) || undefined,
          residual_value: Number(assetForm.residual_value) || 0,
          status: 'disponivel',
          notes: assetForm.notes || undefined
        });
        let avisoDaImagem = '';
        try {
          if (imagemPendente) {
            setAssetImageUploading(true);
            imagemEnviada = await assetService.uploadImage(criado, imagemPendente.arquivo);
          } else if (isDuplicate && assetForm.image_url) {
            // Duplicata: cópia própria da foto do original, na pasta do ativo novo.
            try {
              imagemEnviada = await assetService.copyImage(assetForm.image_url, criado);
            } catch (errCopia) {
              // Sem cópia, a duplicata aponta para o arquivo do original (o
              // comportamento de antes) — continua visível enquanto o original existir.
              console.warn('[OpuraAssetsModule] cópia da imagem da duplicata falhou:', errCopia);
              await assetService.update(criado.id, { image_url: assetForm.image_url });
            }
          }
          if (imagemEnviada) await assetService.update(criado.id, { image_url: imagemEnviada });
        } catch (errImagem: any) {
          if (imagemEnviada) void assetService.removeImage(imagemEnviada);
          imagemEnviada = null;
          avisoDaImagem = ` A imagem não foi salva (${errImagem?.message || 'erro desconhecido'}): abra o ativo e envie de novo.`;
        } finally {
          setAssetImageUploading(false);
        }
        alert((isDuplicate ? 'Ativo duplicado com sucesso!' : 'Ativo patrimonial cadastrado com sucesso!') + avisoDaImagem);
      }

      // A imagem gravada pertence ao ativo — não é mais pendente para descartar.
      imagemEnviada = null;
      // Fecha sem pedir confirmação: acabou de salvar, não há pendência a descartar.
      fecharFormularioAtivo();
      loadData();
    } catch (err: any) {
      // Subiu a imagem e o update não gravou: o arquivo não tem dono.
      if (imagemEnviada) void assetService.removeImage(imagemEnviada);
      alert(`Erro ao salvar ativo: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Registrar Movimentação para Obra
  const handleMoveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAsset) return;
    const targetOrgId = activeOrganizationId || selectedAsset.organization_id;
    if (!targetOrgId) return;
    setActionLoading(true);
    try {
      await assetService.createMovement({
        organization_id: targetOrgId,
        asset_id: selectedAsset.id,
        origin_project_id: selectedAsset.current_project_id || undefined,
        destination_project_id: moveForm.destination_project_id || undefined,
        movement_date: new Date().toISOString(),
        notes: moveForm.notes || undefined
      });
      alert('Movimentação registrada com sucesso!');
      setIsMoveAssetModalOpen(false);
      setMoveForm({ destination_project_id: '', notes: '' });
      setSelectedAsset(null);
      loadData();
    } catch (err: any) {
      alert(`Erro ao registrar movimentação: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Registrar Reserva de Ativo
  const handleReserveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAsset) return;
    const targetOrgId = activeOrganizationId || selectedAsset.organization_id;
    if (!targetOrgId) return;
    setActionLoading(true);
    try {
      // Obter email fictício de teste ou do user logado
      const email = 'gestor.ativos@alpaconstrutora.com.br';
      await assetService.createReservation({
        organization_id: targetOrgId,
        asset_id: selectedAsset.id,
        project_id: reserveForm.project_id,
        start_date: reserveForm.start_date,
        end_date: reserveForm.end_date,
        status: 'aprovada', // Aprovado automático para simplificação do fluxo MVP
        requested_by_email: email,
        approved_by_email: email,
        notes: reserveForm.notes || undefined,
        responsible_employee_id: reserveForm.responsible_employee_id || undefined
      });
      alert('Reserva efetuada com sucesso!');
      setIsReserveModalOpen(false);
      setReserveForm({
        project_id: '',
        start_date: new Date().toISOString().split('T')[0],
        end_date: new Date(Date.now() + 86400000 * 7).toISOString().split('T')[0],
        notes: '',
        responsible_employee_id: ''
      });
      loadData();
    } catch (err: any) {
      alert(`Erro ao efetuar reserva: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Excluir Ativo. A confirmação é a do próprio `InlineDisclosureMenu` da linha
  // (§9 do guia de UI) e ativo `em_uso` nem chega aqui: o item vem desabilitado,
  // com o motivo no `title`.
  const handleDeleteAsset = async (asset: OpuraAsset) => {
    setActionLoading(true);
    try {
      await assetService.delete(asset.id);
      alert('Ativo excluído com sucesso!');
      setSelectedAsset(null);
      loadData();
    } catch (err: any) {
      alert(`Erro ao excluir ativo: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Iniciar Reserva (Entregar ativo à obra)
  const handleStartReservation = async (reservation: OpuraAssetReservation) => {
    if (!await confirm({ title: 'Entregar ativo à obra?', message: `O status do ativo será alterado para "${ASSET_STATUS_LABELS.em_uso}".`, confirmLabel: 'Entregar' })) {
      return;
    }
    setActionLoading(true);
    try {
      const email = 'gestor.ativos@alpaconstrutora.com.br';
      await assetService.startReservation(reservation, email);
      alert('Locação/Entrega iniciada com sucesso! O ativo foi alocado na obra.');
      loadData();
    } catch (err: any) {
      alert(`Erro ao iniciar reserva: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Finalizar Reserva (Devolução do ativo à sede)
  const handleFinalizeReservation = async (reservation: OpuraAssetReservation) => {
    if (!await confirm({ title: 'Devolver ativo à sede?', message: `O status do ativo voltará a ser "${ASSET_STATUS_LABELS.disponivel}".`, confirmLabel: 'Devolver' })) {
      return;
    }
    setActionLoading(true);
    try {
      await assetService.finalizeReservation(reservation);
      alert('Devolução registrada com sucesso! O ativo retornou ao estoque da sede.');
      loadData();
    } catch (err: any) {
      alert(`Erro ao finalizar reserva: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Cancelar Reserva
  const handleCancelReservation = async (reservationId: string) => {
    if (!await confirm({ title: 'Cancelar reserva?', message: 'Esta ação não pode ser desfeita.', variant: 'warning', confirmLabel: 'Cancelar reserva' })) {
      return;
    }
    setActionLoading(true);
    try {
      await assetService.cancelReservation(reservationId);
      alert('Reserva cancelada com sucesso!');
      loadData();
    } catch (err: any) {
      alert(`Erro ao cancelar reserva: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  const maintFormVazio = (assetId = '') => ({
    asset_id: assetId,
    type: 'preventiva' as MaintenanceType,
    description: '',
    scheduled_date: new Date().toISOString().split('T')[0],
    cost: 0 as string | number,
    status: 'agendada' as MaintenanceStatus,
    current_odometer: '' as string | number,
    current_hourmeter: '' as string | number,
    cost_center_id: ''
  });

  // Ver e Editar leem os MESMOS campos da ordem — só o modo muda (mesmo motivo
  // do `formularioDoAtivo`: mapeamento repetido é campo que entra num e falta no outro).
  const formularioDaManutencao = (m: OpuraAssetMaintenance) => ({
    asset_id: m.asset_id,
    type: m.type,
    description: m.description,
    scheduled_date: m.scheduled_date ? m.scheduled_date.split('T')[0] : new Date().toISOString().split('T')[0],
    cost: m.cost || 0,
    status: m.status,
    current_odometer: m.current_odometer ?? '',
    current_hourmeter: m.current_hourmeter ?? '',
    cost_center_id: m.cost_center_id ?? ''
  });

  const abrirFormularioManutencao = (form: ReturnType<typeof maintFormVazio>, modo: 'create' | 'edit' | 'view', id: string | null) => {
    setMaintForm(form);
    setMaintFormSnapshot(JSON.stringify(form));
    setEditingMaintenanceId(id);
    setMaintModalMode(modo);
    setIsNewMaintModalOpen(true);
  };

  const abrirCadastroManutencao = (assetId = '') => abrirFormularioManutencao(maintFormVazio(assetId), 'create', null);
  const abrirEdicaoManutencao = (m: OpuraAssetMaintenance) => abrirFormularioManutencao(formularioDaManutencao(m), 'edit', m.id);
  // "Ver" = o mesmo drawer travado. Guarda o id também: o botão "Editar" do rodapé
  // só precisa destravar o modo, sem remapear o formulário.
  const abrirVisualizacaoManutencao = (m: OpuraAssetMaintenance) => abrirFormularioManutencao(formularioDaManutencao(m), 'view', m.id);

  const maintFormDirty = isNewMaintModalOpen && maintModalMode !== 'view' && JSON.stringify(maintForm) !== maintFormSnapshot;

  // `listCostCenters` já devolve o nome achatado "Grupo > Filho" — é o que a
  // célula e a ordenação mostram. Vazio quando a ordem não tem centro de custo.
  const costCenterName = React.useCallback(
    (id?: string | null) => (id ? costCenters.find(c => c.id === id)?.name ?? '' : ''),
    [costCenters],
  );

  const fecharModalManutencao = () => {
    setIsNewMaintModalOpen(false);
    setEditingMaintenanceId(null);
    setMaintModalMode('create');
    setMaintFormSnapshot('');
  };

  // X do cabeçalho e botão Voltar/Cancelar. ESC e backdrop não passam por aqui:
  // quem os guarda é o `dirty` do próprio Sheet.
  const pedirParaFecharModalManutencao = async () => {
    if (maintFormDirty && !await confirm({
      title: 'Sair sem salvar?',
      message: 'Há alterações não salvas. Se sair agora, elas serão perdidas.',
      variant: 'warning',
      confirmLabel: 'Sair e descartar',
      cancelLabel: 'Continuar editando',
    })) return;
    fecharModalManutencao();
  };

  // Salvar alterações de uma ordem existente. Status NÃO passa por aqui: as
  // transições (iniciar/concluir/cancelar) têm efeito colateral no ativo e
  // continuam nos botões da linha. §22: atualiza o array local com o registro
  // devolvido — nada aqui muda o ativo, então não há por que recarregar tudo.
  const handleUpdateMaintenance = async () => {
    if (!editingMaintenanceId) return;
    setActionLoading(true);
    try {
      const salva = await assetService.updateMaintenance(editingMaintenanceId, {
        type: maintForm.type,
        description: maintForm.description,
        scheduled_date: maintForm.scheduled_date,
        cost: Number(maintForm.cost) || 0,
        current_odometer: maintForm.current_odometer !== '' ? Number(maintForm.current_odometer) : undefined,
        current_hourmeter: maintForm.current_hourmeter !== '' ? Number(maintForm.current_hourmeter) : undefined,
        cost_center_id: maintForm.cost_center_id || null
      });
      setMaintenances(prev => prev.map(m => (m.id === salva.id ? salva : m)));
      alert('Ordem de manutenção atualizada com sucesso!');
      fecharModalManutencao();
    } catch (err: any) {
      alert(`Erro ao atualizar manutenção: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Cadastrar Nova Ordem de Manutenção (ou salvar edição, conforme o modo do modal)
  const handleCreateMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (maintModalMode === 'edit') {
      await handleUpdateMaintenance();
      return;
    }
    if (!maintForm.asset_id) {
      alert('Por favor, selecione um ativo para realizar a manutenção.');
      return;
    }
    const targetAsset = assets.find(a => a.id === maintForm.asset_id);
    const targetOrgId = activeOrganizationId || targetAsset?.organization_id;
    if (!targetOrgId) return;
    setActionLoading(true);
    try {
      await assetService.createMaintenance({
        organization_id: targetOrgId,
        asset_id: maintForm.asset_id,
        type: maintForm.type,
        description: maintForm.description,
        status: maintForm.status,
        scheduled_date: maintForm.scheduled_date,
        cost: Number(maintForm.cost) || 0,
        current_odometer: maintForm.current_odometer ? Number(maintForm.current_odometer) : undefined,
        current_hourmeter: maintForm.current_hourmeter ? Number(maintForm.current_hourmeter) : undefined,
        cost_center_id: maintForm.cost_center_id || null
      });
      alert('Ordem de manutenção agendada com sucesso!');
      fecharModalManutencao();
      setMaintForm(maintFormVazio());
      // Criar pode mudar o status do ativo (em_execucao → 'manutencao'): recarrega.
      loadData();
    } catch (err: any) {
      alert(`Erro ao cadastrar manutenção: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Iniciar Manutenção (muda status para em_execucao e ativo para 'manutencao')
  const handleStartMaintenance = async (maint: OpuraAssetMaintenance) => {
    if (!await confirm({ title: 'Iniciar manutenção?', message: 'O ativo ficará indisponível e marcado como "Em Manutenção".', confirmLabel: 'Iniciar' })) {
      return;
    }
    setActionLoading(true);
    try {
      await assetService.updateMaintenance(maint.id, {
        status: 'em_execucao'
      });
      alert('Manutenção iniciada com sucesso!');
      loadData();
    } catch (err: any) {
      alert(`Erro ao iniciar manutenção: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Prepara o fechamento abrindo o modal de preenchimento
  const handleOpenFinishMaintModal = (maint: OpuraAssetMaintenance) => {
    setSelectedMaintenance(maint);
    setFinishMaintForm({
      cost: maint.cost || '',
      executed_date: new Date().toISOString().split('T')[0],
      current_odometer: maint.current_odometer || '',
      current_hourmeter: maint.current_hourmeter || '',
      notes: ''
    });
    setIsFinishMaintModalOpen(true);
  };

  // Concluir Manutenção (registra data real, custo final e libera o ativo)
  const handleFinalizeMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMaintenance) return;
    setActionLoading(true);
    try {
      await assetService.updateMaintenance(selectedMaintenance.id, {
        status: 'concluida',
        cost: Number(finishMaintForm.cost) || 0,
        executed_date: finishMaintForm.executed_date,
        current_odometer: finishMaintForm.current_odometer ? Number(finishMaintForm.current_odometer) : undefined,
        current_hourmeter: finishMaintForm.current_hourmeter ? Number(finishMaintForm.current_hourmeter) : undefined,
        checklist_responses: finishMaintForm.notes ? { observacoes_fechamento: finishMaintForm.notes } : undefined
      });
      alert('Manutenção concluída com sucesso! O ativo retornou ao estoque disponível.');
      setIsFinishMaintModalOpen(false);
      setSelectedMaintenance(null);
      loadData();
    } catch (err: any) {
      alert(`Erro ao finalizar manutenção: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Cancelar Manutenção
  const handleCancelMaintenance = async (maintId: string) => {
    if (!await confirm({ title: 'Cancelar manutenção?', message: 'Esta ação não pode ser desfeita.', variant: 'warning', confirmLabel: 'Cancelar manutenção' })) {
      return;
    }
    setActionLoading(true);
    try {
      await assetService.updateMaintenance(maintId, {
        status: 'cancelada'
      });
      alert('Manutenção cancelada com sucesso!');
      loadData();
    } catch (err: any) {
      alert(`Erro ao cancelar manutenção: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Excluir Manutenção
  const handleDeleteMaintenance = async (maintId: string) => {
    if (!await confirm({ title: 'Excluir manutenção do histórico?', message: 'Esta ação é irreversível.', variant: 'danger', confirmLabel: 'Excluir' })) {
      return;
    }
    setActionLoading(true);
    try {
      await assetService.deleteMaintenance(maintId);
      alert('Registro de manutenção excluído com sucesso!');
      loadData();
    } catch (err: any) {
      alert(`Erro ao excluir manutenção: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Cadastrar Novo Documento / Seguro
  const handleCreateDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAsset) return;
    const targetOrgId = activeOrganizationId || selectedAsset.organization_id;
    if (!targetOrgId) return;
    if (!docForm.name) {
      alert('Por favor, informe o nome ou descrição do documento.');
      return;
    }
    setActionLoading(true);
    try {
      let docStatus: AssetDocumentStatus = 'ativo';
      if (docForm.expiration_date) {
        const todayStr = new Date().toISOString().split('T')[0];
        if (docForm.expiration_date < todayStr) {
          docStatus = 'vencido';
        }
      }

      await assetService.createDocument({
        organization_id: targetOrgId,
        asset_id: selectedAsset.id,
        type: docForm.type,
        name: docForm.name,
        document_number: docForm.document_number || undefined,
        expiration_date: docForm.expiration_date || undefined,
        file_url: docForm.file_url || undefined,
        status: docStatus
      });

      alert('Documento cadastrado com sucesso!');
      setIsNewDocModalOpen(false);
      setDocForm({
        type: 'seguro',
        name: '',
        document_number: '',
        expiration_date: '',
        file_url: ''
      });
      loadAssetDocuments();
    } catch (err: any) {
      alert(`Erro ao cadastrar documento: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Calcular valor depreciado acumulado (Linear)
  const calculateDepreciation = (asset: OpuraAsset) => {
    if (!asset.purchase_date || !asset.useful_life_months) return { current: asset.purchase_value, depreciated: 0 };
    
    const purchase = new Date(asset.purchase_date);
    const today = new Date();
    const diffMonths = (today.getFullYear() - purchase.getFullYear()) * 12 + (today.getMonth() - purchase.getMonth());
    
    if (diffMonths <= 0) return { current: asset.purchase_value, depreciated: 0 };
    
    const depreciableValue = asset.purchase_value - (asset.residual_value || 0);
    const monthlyDepreciation = depreciableValue / asset.useful_life_months;
    const accumulatedDepreciation = Math.min(depreciableValue, monthlyDepreciation * diffMonths);
    
    return {
      current: Math.max(asset.residual_value || 0, asset.purchase_value - accumulatedDepreciation),
      depreciated: accumulatedDepreciation
    };
  };

  // ── Ações da linha da tabela ──────────────────────────────────────────────
  // Eram os seis botões do painel de detalhe da direita. Cada uma marca o ativo
  // alvo (`selectedAsset`, de onde os modais leem) e abre o modal correspondente.

  // A imagem escolhida e não salva só existe no navegador: descartar é soltar a prévia.
  const descartarImagemPendente = () => trocarImagemPendente(null);

  const handleAssetImageSelect = (file: File) => {
    const validacao = validateImageFile(file);
    if (!validacao.valid) {
      alert(validacao.error || 'Imagem não aceita.');
      return;
    }
    trocarImagemPendente(file);
  };

  // A foto já persistida some da coluna ao salvar — o arquivo fica, porque uma
  // duplicata antiga do ativo pode apontar para o MESMO caminho.
  const handleAssetImageRemove = () => {
    descartarImagemPendente();
    setAssetForm(prev => ({ ...prev, image_url: '' }));
  };

  // Único caminho para abrir o drawer do formulário: além de preencher o form,
  // grava o snapshot que o `dirty` compara e reseta o modo (editar/duplicar/criar).
  // Passar por aqui é o que impede "cancelei a edição, cliquei em Cadastrar Ativo
  // e o formulário veio com o ativo anterior — e salvou por cima dele".
  const abrirFormularioAtivo = (
    form: ReturnType<typeof formularioAtivoVazio>,
    modo: { editandoId?: string | null; duplicando?: boolean; somenteLeitura?: boolean; ativo?: OpuraAsset } = {},
  ) => {
    descartarImagemPendente();
    // Ativo novo: Categoria/Vida útil são valores de fábrica (o modelo pode trocar).
    // Editar/duplicar: o que veio do banco é da pessoa — só vida útil NULA aceita o modelo.
    setOrigemCampos(modo.ativo
      ? { category: 'manual', useful_life_months: origemInicial(modo.ativo.useful_life_months, false) }
      : { category: 'padrao', useful_life_months: 'padrao' });
    setPreenchidoPeloModelo(null);
    setAssetForm(form);
    setAssetFormSnapshot(JSON.stringify(form));
    setEditingAssetId(modo.editandoId ?? null);
    setIsDuplicate(modo.duplicando ?? false);
    setAssetFormReadOnly(modo.somenteLeitura ?? false);
    setIsNewAssetModalOpen(true);
  };

  const fecharFormularioAtivo = () => {
    descartarImagemPendente();
    setIsNewAssetModalOpen(false);
    setEditingAssetId(null);
    setIsDuplicate(false);
    setAssetFormReadOnly(false);
    setAssetForm(formularioAtivoVazio());
    setAssetFormSnapshot('');
  };

  // Fechamento pedido pelo usuário (X do cabeçalho, botão Voltar/Cancelar). O ESC
  // e o clique no backdrop NÃO passam por aqui: quem os guarda é o `dirty` do
  // próprio `Sheet`, que só chama `onClose` depois de confirmar.
  const pedirParaFecharFormularioAtivo = async () => {
    if (assetFormDirty && !await confirm({
      title: 'Sair sem salvar?',
      message: 'Há alterações não salvas. Se sair agora, elas serão perdidas.',
      variant: 'warning',
      confirmLabel: 'Sair e descartar',
      cancelLabel: 'Continuar editando',
    })) return;
    fecharFormularioAtivo();
  };

  const abrirCadastroAtivo = () => abrirFormularioAtivo(formularioAtivoVazio());

  // Tipos de item que fazem sentido para um bem patrimonial (material é estoque).
  const TIPOS_DE_ITEM_DO_ATIVO: ProductItemType[] = ['equipamento', 'componente', 'ferramenta', 'veiculo', 'tecnologia', 'mobiliario', 'outro'];

  const alterarMarcaModeloDoAtivo = (v: BrandModelValue, modelo?: ProductModel | null) => {
    if (!modelo) {
      setAssetForm(prev => ({ ...prev, brand: v.brandName, model: v.modelName, brand_id: v.brandId, model_id: v.modelId }));
      return;
    }
    const r = aplicarPadroesDoModelo({
      category: { valor: assetForm.category, origem: origemCampos.category },
      useful_life_months: { valor: assetForm.useful_life_months, origem: origemCampos.useful_life_months },
    }, modelo);
    setAssetForm(prev => ({
      ...prev, brand: v.brandName, model: v.modelName, brand_id: v.brandId, model_id: v.modelId,
      category: r.category.valor as AssetCategory,
      useful_life_months: r.useful_life_months.valor ?? prev.useful_life_months,
    }));
    setOrigemCampos({ category: r.category.origem, useful_life_months: r.useful_life_months.origem });
    const preenchidos = [
      r.category.origem === 'auto' && modelo.default_asset_category ? 'categoria' : null,
      r.useful_life_months.origem === 'auto' && modelo.default_useful_life_months != null ? 'vida útil' : null,
    ].filter(Boolean);
    setPreenchidoPeloModelo(preenchidos.length ? `${preenchidos.join(' e ')} preenchida${preenchidos.length > 1 ? 's' : ''} pelo modelo ${modelo.name}` : null);
  };

  // Ver, Editar e Duplicar leem os MESMOS campos do ativo — só o modo muda. Com o
  // mapeamento repetido, um campo novo entraria em um dos três e faltaria nos outros.
  const formularioDoAtivo = (asset: OpuraAsset) => ({
    organization_id: asset.organization_id,
    name: asset.name,
    code: asset.code,
    category: asset.category,
    subcategory: asset.subcategory || '',
    brand: asset.brand || '',
    model: asset.model || '',
    brand_id: asset.brand_id ?? null,
    model_id: asset.model_id ?? null,
    serial_number: asset.serial_number || '',
    purchase_date: asset.purchase_date ? asset.purchase_date.split('T')[0] : new Date().toISOString().split('T')[0],
    purchase_value: asset.purchase_value || 0,
    useful_life_months: asset.useful_life_months || 60,
    residual_value: asset.residual_value || 0,
    image_url: asset.image_url || '',
    notes: asset.notes || '',
    responsible_worker_id: asset.responsible_worker_id,
  });

  // Ação dominante: clicar na linha abre o cadastro preenchido para edição.
  const abrirEdicaoAtivo = (asset: OpuraAsset) => {
    setSelectedAsset(asset);
    abrirFormularioAtivo(formularioDoAtivo(asset), { editandoId: asset.id, ativo: asset });
  };

  // "Ver" = o mesmo drawer travado. Guarda `editandoId` também: é dele que sai o
  // título certo e é o que o botão "Editar" do rodapé precisa para destravar.
  const abrirVisualizacaoAtivo = (asset: OpuraAsset) => {
    setSelectedAsset(asset);
    abrirFormularioAtivo(formularioDoAtivo(asset), { editandoId: asset.id, somenteLeitura: true, ativo: asset });
  };

  const abrirDuplicacaoAtivo = (asset: OpuraAsset) => {
    setSelectedAsset(asset);
    abrirFormularioAtivo({
      ...formularioDoAtivo(asset),
      name: `${asset.name} (Cópia)`,
      code: '',            // Limpar para gerar novo
      serial_number: '',   // Limpar serial
    }, { duplicando: true, ativo: asset });
  };

  const abrirMovimentacaoAtivo = (asset: OpuraAsset) => {
    setSelectedAsset(asset);
    setMoveForm({ destination_project_id: '', notes: '' });
    setIsMoveAssetModalOpen(true);
  };

  const abrirReservaAtivo = (asset: OpuraAsset) => {
    setSelectedAsset(asset);
    setIsReserveModalOpen(true);
  };

  const abrirManutencaoAtivo = (asset: OpuraAsset) => {
    setSelectedAsset(asset);
    abrirCadastroManutencao(asset.id);
  };

  const abrirDocumentoAtivo = (asset: OpuraAsset) => {
    setSelectedAsset(asset);
    setDocForm({ type: 'seguro', name: '', document_number: '', expiration_date: '', file_url: '' });
    setIsNewDocModalOpen(true);
  };

  const abrirQrCodeAtivo = (asset: OpuraAsset) => {
    setSelectedAsset(asset);
    setIsQrCodeOpen(true);
  };

  // Menu ⋮ da linha (§9/§9.2): o que sobra depois do CRUD e da movimentação. São
  // ações de OPERAÇÃO do bem (agenda, oficina, papelada, etiqueta) — não CRUD do
  // cadastro, que ficou visível na coluna a pedido do usuário em 2026-09-09.
  const acoesSecundariasDoAtivo = (asset: OpuraAsset) => {
    const baixado = asset.status === 'baixado';
    const emObra = !!asset.current_project_id;
    return [
      { icon: <Wrench className="w-[18px] h-[18px]" />, label: 'Manutenção', onClick: () => abrirManutencaoAtivo(asset) },
      { icon: <Shield className="w-[18px] h-[18px]" />, label: 'Anexar documento', onClick: () => abrirDocumentoAtivo(asset) },
      { icon: <QrCode className="w-[18px] h-[18px]" />, label: 'QR Code', onClick: () => abrirQrCodeAtivo(asset) },
      {
        icon: <WarehouseIcon className="w-[18px] h-[18px]" />,
        label: asset.warehouse_id ? 'Trocar almoxarifado' : 'Guardar no almoxarifado',
        onClick: () => abrirGuardarAtivo(asset),
        disabled: baixado,
        title: baixado ? 'Ativo baixado — reative antes de guardar no almoxarifado' : undefined,
      },
      baixado
        ? { icon: <RotateCcw className="w-[18px] h-[18px]" />, label: 'Reativar ativo', onClick: () => reativarAtivo(asset) }
        : {
            icon: <Archive className="w-[18px] h-[18px]" />,
            label: 'Baixar ativo',
            onClick: () => baixarAtivo(asset),
            disabled: emObra,
            title: emObra ? 'O ativo está numa obra — registre a devolução antes de baixar' : undefined,
          },
    ];
  };

  const warehouseName = (id?: string | null) => (id ? warehouses.find(w => w.id === id)?.name : undefined);
  const codigoTravadoPeloAlmoxarifado = !!editingAssetId && !isDuplicate
    && !!assets.find(a => a.id === editingAssetId)?.stock_item_id;
  // Só almoxarifados ativos da organização DONA do ativo: a lista vem do contexto
  // do topo (em "Todas", de todas as orgs) e o banco recusa almoxarifado de outra.
  const almoxarifadosDoAtivo = guardarAtivo
    ? warehouses.filter(w => w.organizationId === guardarAtivo.organization_id && w.isActive !== false)
    : [];

  const substituirAtivoLocal = (atualizado: OpuraAsset) =>
    setAssets(prev => prev.map(a => (a.id === atualizado.id ? atualizado : a)));

  const abrirGuardarAtivo = (asset: OpuraAsset) => {
    setGuardarAtivo(asset);
    setGuardarWarehouseId(asset.warehouse_id ?? '');
    setGuardarErro('');
  };

  const salvarGuardarAtivo = async () => {
    if (!guardarAtivo || !guardarWarehouseId) return;
    setGuardando(true);
    setGuardarErro('');
    try {
      substituirAtivoLocal(await assetService.guardarNoAlmoxarifado(guardarAtivo, guardarWarehouseId));
      setGuardarAtivo(null);
    } catch (err: unknown) {
      setGuardarErro((err as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  const baixarAtivo = async (asset: OpuraAsset) => {
    const ok = await confirm({
      title: 'Baixar ativo?',
      message: asset.warehouse_id
        ? `"${asset.name}" (${asset.code}) deixa de existir fisicamente e sai do almoxarifado ${warehouseName(asset.warehouse_id) ?? ''}. O cadastro e o histórico ficam; dá para reativar depois.`
        : `"${asset.name}" (${asset.code}) deixa de existir fisicamente. O cadastro e o histórico ficam; dá para reativar depois.`,
      variant: 'warning',
      confirmLabel: 'Baixar ativo',
    });
    if (!ok) return;
    try {
      substituirAtivoLocal(await assetService.baixar(asset.id));
    } catch (err: unknown) {
      alert(`Erro ao baixar ativo: ${(err as Error).message}`);
    }
  };

  const reativarAtivo = async (asset: OpuraAsset) => {
    try {
      substituirAtivoLocal(await assetService.reativar(asset.id));
    } catch (err: unknown) {
      alert(`Erro ao reativar ativo: ${(err as Error).message}`);
    }
  };

  // Filtros de busca no cliente
  const filteredAssets = assets.filter(asset => {
    const matchesSearch = asset.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          asset.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          // codigo_anterior: a etiqueta antiga (antes da renumeração de 13/10/2026) ainda acha o bem.
                          (asset.codigo_anterior ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
                          (asset.brand && asset.brand.toLowerCase().includes(searchQuery.toLowerCase()));
    
    const matchesCategory = filterCategory === 'todos' || asset.category === filterCategory;
    const matchesStatus = filterStatus === 'todos' || asset.status === filterStatus;
    
    return matchesSearch && matchesCategory && matchesStatus;
  });

  const sortedAssets = sortRows(filteredAssets, assetTableColumns.sortColumn, assetTableColumns.sortDirection, (a, key) => {
    // Miniatura não tem ordem alfabética: ordena por "tem foto" (1) x "não tem" (0).
    if (key === 'image') return a.image_url ? 1 : 0;
    if (key === 'value') return calculateDepreciation(a).current;
    if (key === 'brand_model') return [a.brand, a.model].filter(Boolean).join(' ');
    if (key === 'allocation') return projects.find(p => p.id === a.current_project_id)?.name || 'Sede / Central';
    if (key === 'warehouse') return warehouseName(a.warehouse_id) ?? '';
    if (key === 'useful_life') return a.useful_life_months || 60;
    // Ordena pela data real (não pelo texto formatado); sem movimentação vai para o fim do "asc".
    if (key === 'last_movement') {
      const mov = lastMovements[a.id];
      return mov ? new Date(mov.movement_date).getTime() : 0;
    }
    if (key === 'documents') return docsByAsset[a.id]?.length ?? 0;
    return (a as unknown as Record<string, unknown>)[key];
  });

  // ── "Agrupar" (§6.12) — chaves com o MESMO texto das células ─────────────
  const chaveDoBem = (campo: CampoAgruparBens, a: OpuraAsset): ChaveDeGrupo => {
    switch (campo) {
      case 'categoria': return chavePorRotulo(a.category, ASSET_CATEGORY_LABELS);
      case 'status': return a.status ? { key: a.status, label: rotuloDoStatus(ASSET_STATUS_LABELS, a.status) } : null;
      case 'alocacao': return chavePorNome(projects.find(p => p.id === a.current_project_id)?.name);
      case 'almoxarifado': return a.warehouse_id ? chavePorNome(warehouseName(a.warehouse_id) ?? 'Outro almoxarifado') : null;
      case 'marca': return chavePorNome(a.brand);
    }
  };
  const chaveDaReserva = (campo: CampoAgruparReservas, r: OpuraAssetReservation): ChaveDeGrupo => {
    switch (campo) {
      case 'ativo': return chavePorNome(assets.find(a => a.id === r.asset_id)?.name);
      case 'obra': return chavePorNome(projects.find(p => p.id === r.project_id)?.name);
      case 'responsavel': return chavePorNome(employees.find(e => e.id === r.responsible_employee_id)?.name);
      case 'solicitante': return chavePorNome(r.requested_by_email);
      case 'status': return r.status ? { key: r.status, label: rotuloDoStatus(RESERVATION_STATUS_LABELS, r.status) } : null;
    }
  };
  const chaveDaManutencao = (campo: CampoAgruparManutencoes, m: OpuraAssetMaintenance): ChaveDeGrupo => {
    switch (campo) {
      case 'ativo': return chavePorNome(assets.find(a => a.id === m.asset_id)?.name);
      case 'tipo': return chavePorRotulo(m.type, MAINT_TYPE_LABELS);
      case 'centro_custo': return chavePorNome(costCenterName(m.cost_center_id));
      case 'mes': return chavePorMes(m.scheduled_date);
      case 'status': return m.status ? { key: m.status, label: rotuloDoStatus(MAINTENANCE_STATUS_LABELS, m.status) } : null;
    }
  };
  const gruposDeBens = (lista: OpuraAsset[]): Grupo<OpuraAsset>[] => (agruparBens.campo === 'none' ? [] : agruparLinhas(lista, {
    chave: a => chaveDoBem(agruparBens.campo as CampoAgruparBens, a),
    semRotulo: SEM_GRUPO_BENS[agruparBens.campo as CampoAgruparBens],
    valor: a => a.purchase_value,
    direcao: agruparBens.direcao,
  }));
  const gruposDeReservas = (lista: OpuraAssetReservation[]): Grupo<OpuraAssetReservation>[] => (agruparReservas.campo === 'none' ? [] : agruparLinhas(lista, {
    chave: r => chaveDaReserva(agruparReservas.campo as CampoAgruparReservas, r),
    semRotulo: SEM_GRUPO_RESERVAS[agruparReservas.campo as CampoAgruparReservas],
    direcao: agruparReservas.direcao,
  }));
  const gruposDeManutencoes = (lista: OpuraAssetMaintenance[]): Grupo<OpuraAssetMaintenance>[] => (agruparManutencoes.campo === 'none' ? [] : agruparLinhas(lista, {
    chave: m => chaveDaManutencao(agruparManutencoes.campo as CampoAgruparManutencoes, m),
    semRotulo: SEM_GRUPO_MANUTENCOES[agruparManutencoes.campo as CampoAgruparManutencoes],
    valor: m => m.cost,
    ordem: agruparManutencoes.campo === 'mes' ? 'chave' : 'aparicao',
    direcao: agruparManutencoes.direcao,
  }));
  /** Cabeçalhos + linhas; sem agrupamento, só as linhas. */
  function entradasAgrupadas<T>(lista: T[], grupos: Grupo<T>[], agrupando: boolean, recolhidos: Set<string>): EntradaDaTela<T>[] {
    return agrupando ? entradasDaPagina(grupos, recolhidos) : lista.map((item, indice) => ({ tipo: 'linha' as const, item, indice }));
  }
  // Bens: só no modo lista (a grade não tem linha de grupo).
  const agrupandoBens = viewMode === 'list' && agruparBens.agrupando;
  const gruposBens = gruposDeBens(sortedAssets);

  // Métricas para o Dashboard
  const totalPatrimony = assets.reduce((acc, a) => acc + a.purchase_value, 0);
  const totalDepreciated = assets.reduce((acc, a) => acc + calculateDepreciation(a).depreciated, 0);
  const activeCount = assets.filter(a => a.status === 'disponivel' || a.status === 'em_uso').length;
  const maintenanceCount = assets.filter(a => a.status === 'manutencao').length;
  const ociosoCount = assets.filter(a => a.status === 'ocioso').length;

  const categoryIcons: Record<AssetCategory, any> = {
    equipamento: Wrench,
    ferramenta: Wrench,
    veiculo: Truck,
    tecnologia: Package,
    imovel: Building2,
    mobiliario: Package,
    sistema_predial: Building2,
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho §20 — h1 + p direto, sem card/breadcrumb (§18/§23: o sidebar já diz onde estamos) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-gray-900 tracking-tight">Gestão de Ativos</h1>
          <p className="text-gray-400 text-sm mt-1.5 font-medium">Patrimônio, retiradas, manutenções e rateio de custos dos bens da empresa.</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            onClick={() => setIsImportModalOpen(true)}
            disabled={isWriteDisabled}
            title={isWriteDisabled ? "Selecione uma organização específica para importar ativos" : "Importar ativos via Excel"}
          >
            <FileSpreadsheet className="w-4 h-4" />
            Importar planilha
          </Button>

          <Button
            onClick={abrirCadastroAtivo}
            disabled={isWriteDisabled}
            title={isWriteDisabled ? "Selecione uma organização específica para cadastrar ativos" : "Cadastrar novo ativo"}
          >
            <Plus className="w-[15px] h-[15px]" />
            Cadastrar ativo
          </Button>
        </div>
      </div>

      {/* Tabs — mesmo desenho das abas do Suprimentos › Gestão de Almoxarifado
          (`InventoryModule.tsx`), a pedido do usuário em 24/09/2026: ícone +
          rótulo em caixa normal, sublinhado azul na ativa. O que havia aqui era
          `font-black uppercase tracking-widest` sem ícone — mesma mecânica,
          outro vocabulário visual.

          `flex-wrap` e não `overflow-x-auto`: rolagem horizontal corta o rótulo
          sem indício de que há mais aba (guia §19.1). São cinco abas, cabem. */}
      <div className="flex flex-wrap items-center gap-1 border-b border-gray-200">
        {ASSET_TABS.map(t => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
              activeTab === t.key
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            <t.icon className="w-4 h-4" />
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          <p className="text-xs font-black uppercase tracking-widest text-gray-400">Carregando painel de ativos...</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* 1. TAB: DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              {/* Cards de Métricas — KpiCard (guia §4) */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
                <KpiCard label="Patrimônio Total" value={`R$ ${totalPatrimony.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}`} icon={<DollarSign />} color="blue" />
                <KpiCard label="Depreciação Acum." value={`R$ ${totalDepreciated.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}`} icon={<TrendingUp />} color="rose" />
                <KpiCard label="Bens Ativos" value={activeCount} icon={<CheckCircle2 />} color="emerald" />
                <KpiCard label="Em Manutenção" value={maintenanceCount} icon={<AlertTriangle />} color="amber" />
                <KpiCard label="Bens Ociosos" value={ociosoCount} icon={<Package />} color="gray" />
              </div>

              {/* Seção Operacional */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Obras com ativos */}
                <div className="lg:col-span-2 bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
                  <h3 className="font-black text-gray-800 text-sm mb-4">Localização de Ativos por Projeto</h3>
                  <div className="space-y-4">
                    {projects.map(proj => {
                      const count = assets.filter(a => a.current_project_id === proj.id).length;
                      if (count === 0) return null;
                      return (
                        <div key={proj.id} className="flex items-center justify-between p-4 bg-gray-50/50 rounded-2xl border border-gray-100 hover:border-blue-100 transition-colors">
                          <div className="flex items-center gap-3">
                            <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
                              <Building2 className="w-4 h-4" />
                            </div>
                            <div>
                              <h4 className="font-bold text-gray-800 text-sm">{proj.name}</h4>
                              <p className="text-gray-400 text-xs font-medium">{proj.settings?.city || ''} - {proj.settings?.state || ''}</p>
                            </div>
                          </div>
                          <span className="bg-blue-100 text-blue-700 text-xs font-black uppercase tracking-wider px-2.5 py-1 rounded-lg">
                            {count} {count === 1 ? 'Ativo' : 'Ativos'}
                          </span>
                        </div>
                      );
                    })}
                    {assets.filter(a => !a.current_project_id && a.status !== 'baixado').length > 0 && (
                      <div className="flex items-center justify-between p-4 bg-gray-50/50 rounded-2xl border border-gray-100">
                        <div className="flex items-center gap-3">
                          <div className="p-2 bg-gray-100 text-gray-500 rounded-xl">
                            <MapPin className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="font-bold text-gray-700 text-sm">Sede / Central de Equipamentos</h4>
                            <p className="text-gray-400 text-xs font-medium">Estoque Geral de Bens</p>
                          </div>
                        </div>
                        <span className="bg-gray-100 text-gray-700 text-xs font-black uppercase tracking-wider px-2.5 py-1 rounded-lg">
                          {assets.filter(a => !a.current_project_id && a.status !== 'baixado').length} Ativos
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Reservas Ativas */}
                <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
                  <h3 className="font-black text-gray-800 text-sm mb-4">Próximas Reservas</h3>
                  <div className="space-y-3">
                    {reservations.slice(0, 5).map(res => {
                      const asset = assets.find(a => a.id === res.asset_id);
                      const proj = projects.find(p => p.id === res.project_id);
                      return (
                        <div key={res.id} className="p-4 border border-gray-50 rounded-2xl text-xs space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-gray-800">{asset?.name || 'Ativo'}</span>
                            <span className="text-xs font-black uppercase tracking-wider text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">Reserva</span>
                          </div>
                          <div className="flex justify-between text-gray-500">
                            <span>Destino: <strong>{proj?.name || 'Obra'}</strong></span>
                            <span>{new Date(res.start_date).toLocaleDateString('pt-BR')} até {new Date(res.end_date).toLocaleDateString('pt-BR')}</span>
                          </div>
                        </div>
                      );
                    })}
                    {reservations.length === 0 && (
                      <div className="flex flex-col items-center justify-center py-12 text-center text-gray-400">
                        <Calendar className="w-8 h-8 text-gray-300 mb-2" />
                        <p className="text-xs font-semibold">Nenhuma reserva ativa registrada.</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. TAB: LISTAGEM DE BENS
              Coluna única desde 2026-09-09: o painel de detalhe da direita virou
              coluna de tabela (docs/planos/2026-09-09-ativos-tabela-sem-painel.md). */}
          {/* §5.2 — toolbar e conteúdo dividem UM card: `border`/`rounded`/`shadow`/
              `overflow-hidden` só no pai, toolbar interna sem moldura própria, e a
              única linha entre os dois é o `border-b` dela. */}
          {activeTab === 'bens' && (
            <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
              <div className="p-2 border-b border-gray-100 bg-white">
                <div className="flex flex-wrap gap-2.5 items-center">
                  <div className="relative flex-[1_1_16rem] min-w-0">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Pesquisar por nome, código ou marca..."
                      className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                    />
                  </div>

                  <select
                    value={filterCategory}
                    onChange={(e) => setFilterCategory(e.target.value)}
                    className="h-9 pl-3 pr-8 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer shrink-0 enabled:hover:border-gray-400"
                  >
                    <option value="todos">Todas Categorias</option>
                    {ASSET_CATEGORIES.map(c => <option key={c} value={c}>{ASSET_CATEGORY_LABELS[c]}</option>)}
                  </select>

                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="h-9 pl-3 pr-8 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer shrink-0 enabled:hover:border-gray-400"
                  >
                    <option value="todos">Todos Status</option>
                    {(Object.keys(ASSET_STATUS_LABELS) as (keyof typeof ASSET_STATUS_LABELS)[]).map(s => (
                      <option key={s} value={s}>{ASSET_STATUS_LABELS[s]}</option>
                    ))}
                  </select>

                  {/* Agrupar — guia de UI §6.12. Só no modo lista. */}
                  {viewMode === 'list' && (
                    <AgruparControles
                      opcoes={OPCOES_AGRUPAR_BENS}
                      campo={agruparBens.campo}
                      onCampo={agruparBens.setCampo}
                      direcao={agruparBens.direcao}
                      onDirecao={agruparBens.setDirecao}
                      chavesDosGrupos={gruposBens.map(g => g.key)}
                      algumRecolhido={agruparBens.recolhidos.size > 0}
                      onAlternarTodos={agruparBens.alternarTodos}
                      title="Agrupar os bens"
                    />
                  )}

                  {/* Separador entre o grupo "filtrar" e o grupo "visualizar" (§5.1) */}
                  <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>

                  <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                    {/* Colunas + autofit — só fazem sentido no modo Lista (§6.1.2) */}
                    {viewMode === 'list' && (
                      <>
                        <ColumnConfigButton
                          columns={ASSET_COLUMNS.filter(c => c.key !== 'actions')}
                          visibleColumns={assetTableColumns.visibleColumns}
                          showColumnConfig={assetTableColumns.showColumnConfig}
                          onToggleShow={() => assetTableColumns.setShowColumnConfig(!assetTableColumns.showColumnConfig)}
                          onToggleColumn={assetTableColumns.toggleColumn}
                          onReset={assetTableColumns.resetColumns}
                        />
                        <button
                          onClick={() => assetCols.autoFit()}
                          className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                          title="Ajustar largura das colunas ao conteúdo"
                        >
                          <MoveHorizontal className="w-4 h-4" />
                        </button>
                        <div className="w-px h-5 bg-gray-200 mx-0.5"></div>
                      </>
                    )}

                    {/* Alternância de Visualização — ativo é `bg-blue-600 text-white` (§5) */}
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      className={`p-1.5 pointer-coarse:p-2 rounded-[6px] transition-all ${viewMode === 'grid' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-gray-600'}`}
                      title="Visualização em Blocos"
                    >
                      <LayoutGrid className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('list')}
                      className={`p-1.5 pointer-coarse:p-2 rounded-[6px] transition-all ${viewMode === 'list' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-gray-600'}`}
                      title="Visualização em Linhas"
                    >
                      <List className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
                {/* Grid ou Lista de Ativos */}
                {viewMode === 'grid' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
                    {sortedAssets.map(asset => {
                      const Icon = categoryIcons[asset.category] || Package;
                      const depreciation = calculateDepreciation(asset);
                      return (
                        <div
                          key={asset.id}
                          onClick={() => abrirEdicaoAtivo(asset)}
                          className="bg-white p-5 rounded-[10px] border border-gray-100 shadow-sm transition-all cursor-pointer flex flex-col justify-between h-44 hover:shadow-xl group"
                        >
                          <div className="flex items-start justify-between">
                            <div className="flex items-center gap-3">
                              <div className={`w-10 h-10 rounded-2xl flex items-center justify-center transition-transform group-hover:scale-110
                                ${asset.status === 'disponivel' ? 'bg-emerald-50 text-emerald-600' : asset.status === 'em_uso' ? 'bg-blue-50 text-blue-600' : 'bg-amber-50 text-amber-600'}`}>
                                <Icon className="w-5 h-5" />
                              </div>
                              <div>
                                <h4 className="font-bold text-gray-800 text-sm group-hover:text-blue-600 transition-colors truncate max-w-[180px]">{asset.name}</h4>
                                <p className="text-gray-400 text-xs font-semibold">{asset.code}</p>
                              </div>
                            </div>

                            <span className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md
                              ${asset.status === 'disponivel' ? 'bg-emerald-500/10 text-emerald-600' : asset.status === 'em_uso' ? 'bg-blue-500/10 text-blue-600' : 'bg-amber-500/10 text-amber-600'}`}>
                              {rotuloDoStatus(ASSET_STATUS_LABELS, asset.status)}
                            </span>
                          </div>

                          <div className="flex items-end justify-between mt-4 border-t border-gray-50 pt-3 text-xs">
                            <div>
                              <span className="text-gray-400 block text-[9px] font-bold uppercase tracking-wider">Custo Residual / Atual</span>
                              <span className="font-bold text-gray-700">R$ {depreciation.current.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-blue-500 font-bold text-xs uppercase tracking-wider">
                              Editar
                              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {filteredAssets.length === 0 && (
                      // §12 dentro do card acoplado: sem bg/border/rounded próprios (§5.2)
                      <div className="col-span-full py-12 text-center text-gray-400">
                        <Package className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                        <p className="font-semibold text-sm">Nenhum ativo encontrado com os filtros aplicados.</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    {sortedAssets.length === 0 ? (
                      <div className="py-12 text-center text-gray-400">
                        <Package className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                        <p className="font-semibold text-sm">Nenhum ativo encontrado com os filtros aplicados.</p>
                      </div>
                    ) : (() => {
                      const visible = ASSET_COLUMNS.filter(c => c.key !== 'actions' && assetTableColumns.visibleColumns.includes(c.key));
                      const tableWidth = visible.reduce((s, c) => s + assetCols.getWidth(c.key), 0) + assetCols.getWidth('actions');
                      const orderedVisibleKeys = assetTableColumns.orderedVisibleColumns.filter(k => k !== 'actions');
                      return (
                        <div className="overflow-x-auto">
                          <table ref={assetCols.tableRef} data-fixas={1} className={`text-left ${assetCols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableWidth, minWidth: '100%' }}>
                            <colgroup>
                              {orderedVisibleKeys.map(key => (
                                <col key={key} data-col-key={key} style={{ width: `${assetCols.getWidth(key)}px` }} />
                              ))}
                              <col />
                              <col data-col-key="actions" style={{ width: `${assetCols.getWidth('actions')}px` }} />
                            </colgroup>
                            <thead>
                              <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                {orderedVisibleKeys.map(key => {
                                  const def = ASSET_COLUMN_HEADERS[key];
                                  if (!def) return null;
                                  return (
                                    <SortableHeader key={key} colKey={key} label={def.label} uppercase={false}
                                      sortable={def.sortable !== false}
                                      sortColumn={assetTableColumns.sortColumn} sortDirection={assetTableColumns.sortDirection}
                                      onSort={assetTableColumns.handleColumnSort}
                                      onMoveColumn={assetTableColumns.moveColumn}
                                      className={def.className}>
                                      <assetCols.ResizeHandle colKey={key} />
                                    </SortableHeader>
                                  );
                                })}
                                <th aria-hidden="true" className="border-r border-gray-100" />
                                {assetTableColumns.visibleColumns.includes('actions') && (
                                  <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500">Ações</th>
                                )}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                              {entradasAgrupadas(sortedAssets, gruposBens, agrupandoBens, agruparBens.recolhidos).map(e => {
                                if (e.tipo === 'grupo') return (
                                  <LinhaDeGrupo key={`grupo:${e.grupo.key}`} grupo={e.grupo} recolhido={e.recolhido} continua={e.continua}
                                    colSpan={orderedVisibleKeys.length + 2} onAlternar={agruparBens.alternar}
                                    tituloTotal="Soma do valor de aquisição dos bens do grupo" />
                                );
                                const asset = e.item;
                                return (
                                  <tr
                                    key={asset.id}
                                    onClick={() => abrirEdicaoAtivo(asset)}
                                    title="Abrir cadastro do ativo"
                                    className="hover:bg-blue-50/50 transition-colors cursor-pointer"
                                  >
                                    {orderedVisibleKeys.map(key => (
                                      <td key={key} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                        {renderAssetCell(key, asset, { categoryIcons, calculateDepreciation, projects, lastMovements, docsByAsset, warehouseName, fotoUrl: caminho => (caminho ? fotosDosAtivos[caminho] ?? null : null) })}
                                      </td>
                                    ))}
                                    <td aria-hidden="true"></td>
                                    {assetTableColumns.visibleColumns.includes('actions') && (() => {
                                      // Visível: ver · editar · duplicar · reservar (excluir foi para o ⋮ "mais opções"
                                      // a pedido do usuário em 2026-10-11), mais movimentar. O ⋮ guarda só o que é operação do bem.
                                      return (
                                        <td className="px-6 py-2.5 text-right">
                                          <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                                            <ActionIconButton
                                              kind="view"
                                              title="Ver cadastro (somente leitura)"
                                              onClick={() => abrirVisualizacaoAtivo(asset)}
                                            />
                                            <ActionIconButton
                                              kind="edit"
                                              title="Editar ativo"
                                              onClick={() => abrirEdicaoAtivo(asset)}
                                            />
                                            <ActionIconButton
                                              kind="duplicate"
                                              title="Duplicar ativo"
                                              onClick={() => abrirDuplicacaoAtivo(asset)}
                                            />
                                            <ActionIconButton
                                              kind="move"
                                              title="Reservar ativo"
                                              icon={<Calendar className="w-4 h-4" />}
                                              onClick={() => abrirReservaAtivo(asset)}
                                            />
                                            <ActionIconButton
                                              kind="move"
                                              title="Movimentar para uma obra"
                                              icon={<MapPin className="w-4 h-4" />}
                                              onClick={() => abrirMovimentacaoAtivo(asset)}
                                            />
                                            <InlineDisclosureMenu
                                              menuItems={acoesSecundariasDoAtivo(asset)}
                                              onDelete={() => handleDeleteAsset(asset)}
                                              deleteDisabled={asset.status === 'em_uso'}
                                              deleteDisabledTitle="Ativo alocado em uma obra — registre a devolução antes de excluir"
                                            />
                                          </div>
                                        </td>
                                      );
                                    })()}
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      );
                    })()}
                  </>
                )}
            </div>
          )}

          {/* 3. TAB: RESERVAS */}
          {activeTab === 'reservas' && (
            <div className="space-y-6">
              {/* O título da aba é conteúdo de página (§20), não miolo de card —
                  por isso sai de dentro do card acoplado. */}
              <div>
                <h3 className="font-bold text-gray-800 text-lg">Central de Locação Interna</h3>
                <p className="text-gray-400 text-xs mt-1.5">Acompanhe e programe a reserva de ferramentas e máquinas para garantir dupla utilização bloqueada.</p>
              </div>

              <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
              {reservations.length > 0 && (
                <div className="p-2 border-b border-gray-100 bg-white">
                  <div className="flex flex-wrap gap-2.5 items-center">
                    <div className="relative flex-[1_1_16rem] min-w-0">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input
                        value={reservationSearch}
                        onChange={(e) => setReservationSearch(e.target.value)}
                        placeholder="Buscar por ativo, obra ou solicitante..."
                        className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                      />
                    </div>
                    {/* Agrupar — guia de UI §6.12. "Recolher todos" recebe as chaves da lista
                        inteira (a filtrada é calculada lá embaixo): chave sem grupo na tela não pesa. */}
                    <AgruparControles
                      opcoes={OPCOES_AGRUPAR_RESERVAS}
                      campo={agruparReservas.campo}
                      onCampo={agruparReservas.setCampo}
                      direcao={agruparReservas.direcao}
                      onDirecao={agruparReservas.setDirecao}
                      chavesDosGrupos={gruposDeReservas(reservations).map(g => g.key)}
                      algumRecolhido={agruparReservas.recolhidos.size > 0}
                      onAlternarTodos={agruparReservas.alternarTodos}
                      title="Agrupar as reservas"
                    />
                    <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                      <ColumnConfigButton
                        columns={RESERVATION_COLUMNS.filter(c => c.key !== 'actions')}
                        visibleColumns={reservationTableColumns.visibleColumns}
                        showColumnConfig={reservationTableColumns.showColumnConfig}
                        onToggleShow={() => reservationTableColumns.setShowColumnConfig(!reservationTableColumns.showColumnConfig)}
                        onToggleColumn={reservationTableColumns.toggleColumn}
                        onReset={reservationTableColumns.resetColumns}
                      />
                      <button onClick={() => reservationCols.autoFit()} className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all" title="Ajustar largura das colunas ao conteúdo">
                        <MoveHorizontal className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {reservations.length === 0 ? (
                <div className="py-12 text-center text-gray-400">
                  <Calendar className="w-12 h-12 text-gray-200 mx-auto mb-3" />
                  <p className="font-semibold text-sm">Nenhuma solicitação ou reserva ativa registrada.</p>
                </div>
              ) : (() => {
                const term = reservationSearch.trim().toLowerCase();
                const filteredReservations = reservations.filter(res => {
                  if (!term) return true;
                  const asset = assets.find(a => a.id === res.asset_id);
                  const proj = projects.find(p => p.id === res.project_id);
                  return (asset?.name || '').toLowerCase().includes(term)
                    || (proj?.name || '').toLowerCase().includes(term)
                    || (res.requested_by_email || '').toLowerCase().includes(term);
                });
                const sortedReservations = sortRows(filteredReservations, reservationTableColumns.sortColumn, reservationTableColumns.sortDirection, (r, key) => {
                  if (key === 'asset') return assets.find(a => a.id === r.asset_id)?.name || '';
                  if (key === 'project') return projects.find(p => p.id === r.project_id)?.name || '';
                  if (key === 'responsible') return employees.find(e => e.id === r.responsible_employee_id)?.name || 'Central';
                  return (r as unknown as Record<string, unknown>)[key === 'requester' ? 'requested_by_email' : key];
                });
                const visible = RESERVATION_COLUMNS.filter(c => c.key !== 'actions' && reservationTableColumns.visibleColumns.includes(c.key));
                const tableWidth = visible.reduce((s, c) => s + reservationCols.getWidth(c.key), 0) + reservationCols.getWidth('actions');
                const orderedVisibleKeys = reservationTableColumns.orderedVisibleColumns.filter(k => k !== 'actions');
                const statusColor: Record<string, string> = {
                  ativa: 'text-emerald-700', aprovada: 'text-blue-700', pendente: 'text-amber-700',
                  finalizada: 'text-gray-500', cancelada: 'text-rose-600',
                };

                if (sortedReservations.length === 0) {
                  return (
                    <div className="py-12 text-center text-gray-400">
                      <Calendar className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                      <p className="font-semibold text-sm">Nenhuma reserva encontrada com os filtros aplicados.</p>
                    </div>
                  );
                }

                return (
                  // Sem moldura própria: o card acoplado acima já é a moldura (§5.2)
                  <>
                    <div className="overflow-x-auto">
                      <table ref={reservationCols.tableRef} data-fixas={1} className={`text-left ${reservationCols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableWidth, minWidth: '100%' }}>
                        <colgroup>
                          {orderedVisibleKeys.map(key => (
                            <col key={key} data-col-key={key} style={{ width: `${reservationCols.getWidth(key)}px` }} />
                          ))}
                          <col />
                          <col data-col-key="actions" style={{ width: `${reservationCols.getWidth('actions')}px` }} />
                        </colgroup>
                        <thead>
                          <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                            {orderedVisibleKeys.map(key => {
                              const def = RESERVATION_COLUMN_HEADERS[key];
                              if (!def) return null;
                              return (
                                <SortableHeader key={key} colKey={key} label={def.label} uppercase={false}
                                  sortable={def.sortable !== false}
                                  sortColumn={reservationTableColumns.sortColumn} sortDirection={reservationTableColumns.sortDirection} onSort={reservationTableColumns.handleColumnSort}
                                  onMoveColumn={reservationTableColumns.moveColumn}
                                  className={def.className}>
                                  <reservationCols.ResizeHandle colKey={key} />
                                </SortableHeader>
                              );
                            })}
                            <th aria-hidden="true" className="border-r border-gray-100" />
                            {reservationTableColumns.visibleColumns.includes('actions') && (
                              <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500">Ações</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {entradasAgrupadas(sortedReservations, gruposDeReservas(sortedReservations), agruparReservas.agrupando, agruparReservas.recolhidos).map(e => {
                            if (e.tipo === 'grupo') return (
                              <LinhaDeGrupo key={`grupo:${e.grupo.key}`} grupo={e.grupo} recolhido={e.recolhido} continua={e.continua}
                                colSpan={orderedVisibleKeys.length + 2} onAlternar={agruparReservas.alternar} semTotal />
                            );
                            const res = e.item;
                            const asset = assets.find(a => a.id === res.asset_id);
                            const proj = projects.find(p => p.id === res.project_id);
                            return (
                              <tr key={res.id} className="hover:bg-blue-50/50 transition-colors">
                                {orderedVisibleKeys.map(key => (
                                  <td key={key} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                    {renderReservationCell(key, res, { asset, proj, employees, statusColor })}
                                  </td>
                                ))}
                                <td aria-hidden="true"></td>
                                {reservationTableColumns.visibleColumns.includes('actions') && (
                                  <td className="px-6 py-2.5 text-right">
                                    <div className="flex items-center justify-end gap-1">
                                      {(res.status === 'aprovada' || res.status === 'pendente') && (
                                        <>
                                          <button onClick={() => handleStartReservation(res)} title="Entregar equipamento à obra"
                                            className="text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 text-sm font-medium px-1.5 py-1 rounded-lg transition-all">
                                            Entregar
                                          </button>
                                          <button onClick={() => handleCancelReservation(res.id)} title="Cancelar reserva"
                                            className="text-red-600 hover:text-red-800 hover:bg-red-50 text-sm font-medium px-1.5 py-1 rounded-lg transition-all">
                                            Cancelar
                                          </button>
                                        </>
                                      )}
                                      {res.status === 'ativa' && (
                                        <button onClick={() => handleFinalizeReservation(res)} title="Devolver equipamento para a sede"
                                          className="text-blue-600 hover:text-blue-800 hover:bg-blue-50 text-sm font-medium px-1.5 py-1 rounded-lg transition-all">
                                          Devolver
                                        </button>
                                      )}
                                      {res.status !== 'ativa' && res.status !== 'aprovada' && res.status !== 'pendente' && (
                                        <span className="text-gray-300 text-sm">—</span>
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
                  </>
                );
              })()}
              </div>
            </div>
          )}

          {/* 3.5. TAB: MANUTENÇÕES */}
          {activeTab === 'manutencoes' && (
            <div className="space-y-6">
              {/* Métricas rápidas — KpiCard (guia §4) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <KpiCard label="Total Gasto em Oficina" value={`R$ ${maintenances.reduce((acc, m) => acc + (m.cost || 0), 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`} icon={<DollarSign />} color="blue" />
                <KpiCard label={MAINTENANCE_STATUS_LABELS.em_execucao} value={`${maintenances.filter(m => m.status === 'em_execucao').length} ordens`} icon={<AlertTriangle />} color="amber" />
                <KpiCard label="Próximas Agendadas" value={`${maintenances.filter(m => m.status === 'agendada').length} agendamentos`} icon={<Calendar />} color="blue" />
              </div>

              {/* Toolbar acoplada à tabela (§5.2) */}
              <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                <div className="p-2 border-b border-gray-100 bg-white flex flex-col md:flex-row gap-2.5 items-center">
                  <div className="flex-1 relative w-full">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      value={maintSearchQuery}
                      onChange={(e) => setMaintSearchQuery(e.target.value)}
                      placeholder="Pesquisar descrição do serviço ou ativo..."
                      className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                    />
                  </div>

                  <div className="flex gap-2 shrink-0">
                    <select
                      value={filterMaintType}
                      onChange={(e) => setFilterMaintType(e.target.value)}
                      className="h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer enabled:hover:border-gray-400"
                    >
                      <option value="todos">Todos Tipos</option>
                      <option value="preventiva">Preventiva</option>
                      <option value="corretiva">Corretiva</option>
                      <option value="preditiva">Preditiva</option>
                    </select>

                    <select
                      value={filterMaintStatus}
                      onChange={(e) => setFilterMaintStatus(e.target.value)}
                      className="h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer enabled:hover:border-gray-400"
                    >
                      <option value="todos">Todos Status</option>
                      {(Object.keys(MAINTENANCE_STATUS_LABELS) as (keyof typeof MAINTENANCE_STATUS_LABELS)[]).map(s => (
                        <option key={s} value={s}>{MAINTENANCE_STATUS_LABELS[s]}</option>
                      ))}
                    </select>

                    {/* Agrupar — guia de UI §6.12 (chaves da lista inteira, como em Reservas). */}
                    <AgruparControles
                      opcoes={OPCOES_AGRUPAR_MANUTENCOES}
                      campo={agruparManutencoes.campo}
                      onCampo={agruparManutencoes.setCampo}
                      direcao={agruparManutencoes.direcao}
                      onDirecao={agruparManutencoes.setDirecao}
                      chavesDosGrupos={gruposDeManutencoes(maintenances).map(g => g.key)}
                      algumRecolhido={agruparManutencoes.recolhidos.size > 0}
                      onAlternarTodos={agruparManutencoes.alternarTodos}
                      title="Agrupar as manutenções"
                    />
                    <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                      <ColumnConfigButton
                        columns={MAINTENANCE_COLUMNS.filter(c => c.key !== 'actions')}
                        visibleColumns={maintenanceTableColumns.visibleColumns}
                        showColumnConfig={maintenanceTableColumns.showColumnConfig}
                        onToggleShow={() => maintenanceTableColumns.setShowColumnConfig(!maintenanceTableColumns.showColumnConfig)}
                        onToggleColumn={maintenanceTableColumns.toggleColumn}
                        onReset={maintenanceTableColumns.resetColumns}
                      />
                      <button onClick={() => maintenanceCols.autoFit()} className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all" title="Ajustar largura das colunas ao conteúdo">
                        <MoveHorizontal className="w-4 h-4" />
                      </button>
                    </div>

                    <Button
                      size="sm"
                      onClick={() => abrirCadastroManutencao(selectedAsset?.id || '')}
                    >
                      <Plus className="w-4 h-4" />
                      Agendar Manutenção
                    </Button>
                  </div>
                </div>

                {/* Tabela de Manutenções — sem moldura própria (§5.2) */}
                {maintenances.length === 0 ? (
                  <div className="py-12 text-center text-gray-400">
                    <Wrench className="w-12 h-12 text-gray-200 mx-auto mb-3" />
                    <p className="font-semibold text-sm">Nenhuma ordem de manutenção registrada.</p>
                  </div>
                ) : (() => {
                  const term = maintSearchQuery.toLowerCase();
                  const filteredMaint = maintenances.filter(m => {
                    const asset = assets.find(a => a.id === m.asset_id);
                    const matchesSearch = m.description.toLowerCase().includes(term) ||
                      (asset && asset.name.toLowerCase().includes(term)) ||
                      (asset && asset.code.toLowerCase().includes(term));
                    const matchesType = filterMaintType === 'todos' || m.type === filterMaintType;
                    const matchesStatus = filterMaintStatus === 'todos' || m.status === filterMaintStatus;
                    return matchesSearch && matchesType && matchesStatus;
                  });
                  const sortedMaint = sortRows(filteredMaint, maintenanceTableColumns.sortColumn, maintenanceTableColumns.sortDirection, (m, key) => {
                    if (key === 'asset') return assets.find(a => a.id === m.asset_id)?.name || '';
                    if (key === 'cost_center') return costCenterName(m.cost_center_id);
                    return (m as unknown as Record<string, unknown>)[key];
                  });
                  const visible = MAINTENANCE_COLUMNS.filter(c => c.key !== 'actions' && maintenanceTableColumns.visibleColumns.includes(c.key));
                  const tableWidth = visible.reduce((s, c) => s + maintenanceCols.getWidth(c.key), 0) + maintenanceCols.getWidth('actions');
                  const orderedVisibleKeys = maintenanceTableColumns.orderedVisibleColumns.filter(k => k !== 'actions');
                  const statusColor: Record<string, string> = {
                    concluida: 'text-emerald-700', em_execucao: 'text-amber-700', agendada: 'text-blue-700', cancelada: 'text-rose-600',
                  };
                  const typeLabels: Record<string, string> = { preventiva: 'Preventiva', corretiva: 'Corretiva', preditiva: 'Preditiva' };

                  if (sortedMaint.length === 0) {
                    return (
                      <div className="py-12 text-center text-gray-400">
                        <Wrench className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                        <p className="font-semibold text-sm">Nenhuma ordem encontrada com os filtros aplicados.</p>
                      </div>
                    );
                  }

                  return (
                    <>
                      <div className="overflow-x-auto">
                        <table ref={maintenanceCols.tableRef} data-fixas={1} className={`text-left ${maintenanceCols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableWidth, minWidth: '100%' }}>
                          <colgroup>
                            {orderedVisibleKeys.map(key => (
                              <col key={key} data-col-key={key} style={{ width: `${maintenanceCols.getWidth(key)}px` }} />
                            ))}
                            <col />
                            <col data-col-key="actions" style={{ width: `${maintenanceCols.getWidth('actions')}px` }} />
                          </colgroup>
                          <thead>
                            <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                              {orderedVisibleKeys.map(key => {
                                const def = MAINTENANCE_COLUMN_HEADERS[key];
                                if (!def) return null;
                                return (
                                  <SortableHeader key={key} colKey={key} label={def.label} uppercase={false}
                                    sortable={def.sortable !== false}
                                    sortColumn={maintenanceTableColumns.sortColumn} sortDirection={maintenanceTableColumns.sortDirection} onSort={maintenanceTableColumns.handleColumnSort}
                                    onMoveColumn={maintenanceTableColumns.moveColumn}
                                    className={def.className}>
                                    <maintenanceCols.ResizeHandle colKey={key} />
                                  </SortableHeader>
                                );
                              })}
                              <th aria-hidden="true" className="border-r border-gray-100" />
                              {maintenanceTableColumns.visibleColumns.includes('actions') && (
                                <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500">Ações</th>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {entradasAgrupadas(sortedMaint, gruposDeManutencoes(sortedMaint), agruparManutencoes.agrupando, agruparManutencoes.recolhidos).map(e => {
                              if (e.tipo === 'grupo') return (
                                <LinhaDeGrupo key={`grupo:${e.grupo.key}`} grupo={e.grupo} recolhido={e.recolhido} continua={e.continua}
                                  colSpan={orderedVisibleKeys.length + 2} onAlternar={agruparManutencoes.alternar}
                                  tituloTotal="Soma do custo das manutenções do grupo" />
                              );
                              const m = e.item;
                              const asset = assets.find(a => a.id === m.asset_id);
                              return (
                                <tr key={m.id} className="hover:bg-blue-50/50 transition-colors">
                                  {orderedVisibleKeys.map(key => (
                                    <td key={key} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                      {renderMaintenanceCell(key, m, { asset, typeLabels, statusColor, costCenterName })}
                                    </td>
                                  ))}
                                  <td aria-hidden="true"></td>
                                  {maintenanceTableColumns.visibleColumns.includes('actions') && (
                                    <td className="px-6 py-2.5 text-right">
                                      {/* §9: a transição dominante fica em texto azul; o CRUD (ver · editar ·
                                          excluir) em ícones, como em Ativos; "Cancelar" é terciária e vai
                                          para o ⋮ — três botões de texto na linha não cabiam na coluna. */}
                                      <div className="flex items-center justify-end gap-1.5">
                                        {m.status === 'agendada' && (
                                          <button onClick={() => handleStartMaintenance(m)} title="Iniciar execução da manutenção"
                                            className="text-blue-600 hover:text-blue-800 hover:bg-blue-50 text-sm font-medium px-1.5 py-1 rounded-[6px] transition-all">
                                            Iniciar
                                          </button>
                                        )}
                                        {m.status === 'em_execucao' && (
                                          <button onClick={() => handleOpenFinishMaintModal(m)} title="Concluir manutenção e liberar ativo"
                                            className="text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 text-sm font-medium px-1.5 py-1 rounded-[6px] transition-all">
                                            Concluir
                                          </button>
                                        )}
                                        <ActionIconButton kind="view" title="Ver ordem (somente leitura)" onClick={() => abrirVisualizacaoManutencao(m)} />
                                        <ActionIconButton kind="edit" title="Editar ordem de manutenção" onClick={() => abrirEdicaoManutencao(m)} />
                                        <ActionIconButton kind="delete" title="Excluir do histórico" onClick={() => handleDeleteMaintenance(m.id)} />
                                        {(m.status === 'agendada' || m.status === 'em_execucao') && (
                                          <InlineDisclosureMenu
                                            menuItems={[
                                              {
                                                icon: <X className="w-[18px] h-[18px]" />,
                                                label: 'Cancelar manutenção',
                                                onClick: () => handleCancelMaintenance(m.id),
                                              },
                                            ]}
                                            showDelete={false}
                                          />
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
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          {/* 3.6. TAB: CUSTOS & RATEIO */}
          {activeTab === 'custos_rateio' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-bold text-gray-800 text-lg">Rateio Contábil de Depreciação</h3>
                <p className="text-gray-400 text-xs mt-1.5">Distribuição financeira de custos de desvalorização linear com base nos dias reais de uso dos bens em cada obra.</p>
              </div>

              {/* §5.3 — o período decide QUAL conjunto a tela está olhando: é escopo,
                  não recorte, então vive em barra própria e não junto da busca. */}
              <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500">Período</span>
                  <input
                    type="date"
                    value={rateioStartDate}
                    onChange={(e) => setRateioStartDate(e.target.value)}
                    className="h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                  />
                  <span className="text-xs text-gray-400">até</span>
                  <input
                    type="date"
                    value={rateioEndDate}
                    onChange={(e) => setRateioEndDate(e.target.value)}
                    className="h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                  />
                  {(rateioStartDate || rateioEndDate) && (
                    <button
                      onClick={() => {
                        setRateioStartDate('');
                        setRateioEndDate('');
                      }}
                      className="h-9 px-3 text-sm font-medium text-rose-600 hover:bg-rose-50 rounded-[6px] transition-all"
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>
              </div>

              {deprRateio.length > 0 ? (
                <>
                  {/* Métricas do período — KpiCard (guia §4) */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
                    <KpiCard label="Total Depreciado no Período" value={`R$ ${deprRateio.reduce((acc, r) => acc + r.allocated_cost, 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`} icon={<TrendingDown />} color="rose" />
                    <KpiCard label="Obras com Alocações" value={`${deprRateio.filter(r => r.allocated_cost > 0).length} canteiros ativos`} icon={<Building2 />} color="blue" />
                  </div>

                  {/* Toolbar acoplada à tabela de rateio (§5.2) */}
                  <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                  <div className="p-2 border-b border-gray-100 bg-white flex flex-col md:flex-row gap-2.5 items-center">
                    <div className="flex-1 relative w-full">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input
                        value={rateioSearch}
                        onChange={(e) => setRateioSearch(e.target.value)}
                        placeholder="Buscar por obra..."
                        className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                      />
                    </div>
                    <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                      <ColumnConfigButton
                        columns={RATEIO_COLUMNS}
                        visibleColumns={rateioTableColumns.visibleColumns}
                        showColumnConfig={rateioTableColumns.showColumnConfig}
                        onToggleShow={() => rateioTableColumns.setShowColumnConfig(!rateioTableColumns.showColumnConfig)}
                        onToggleColumn={rateioTableColumns.toggleColumn}
                        onReset={rateioTableColumns.resetColumns}
                      />
                      <button onClick={() => rateioCols.autoFit()} className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all" title="Ajustar largura das colunas ao conteúdo">
                        <MoveHorizontal className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {(() => {
                    const term = rateioSearch.trim().toLowerCase();
                    const filteredRateio = deprRateio.filter(r => !term || r.project_name.toLowerCase().includes(term));
                    const sortedRateio = sortRows(filteredRateio, rateioTableColumns.sortColumn, rateioTableColumns.sortDirection, (r, key) => (r as unknown as Record<string, unknown>)[key]);
                    const visible = RATEIO_COLUMNS.filter(c => rateioTableColumns.visibleColumns.includes(c.key));
                    const tableWidth = visible.reduce((s, c) => s + rateioCols.getWidth(c.key), 0);
                    const orderedVisibleKeys = rateioTableColumns.orderedVisibleColumns;

                    if (sortedRateio.length === 0) {
                      return (
                        <div className="py-12 text-center text-gray-400">
                          <TrendingDown className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                          <p className="font-semibold text-sm">Nenhuma obra encontrada com o filtro aplicado.</p>
                        </div>
                      );
                    }

                    return (
                      <>
                        <div className="overflow-x-auto">
                          <table ref={rateioCols.tableRef} data-fixas={1} className={`text-left ${rateioCols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableWidth }}>
                            <colgroup>
                              {orderedVisibleKeys.map(key => (
                                <col key={key} data-col-key={key} style={{ width: `${rateioCols.getWidth(key)}px` }} />
                              ))}
                            </colgroup>
                            <thead>
                              <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                {orderedVisibleKeys.map(key => {
                                  const def = RATEIO_COLUMN_HEADERS[key];
                                  if (!def) return null;
                                  return (
                                    <SortableHeader key={key} colKey={key} label={def.label} uppercase={false}
                                      sortable={def.sortable !== false}
                                      sortColumn={rateioTableColumns.sortColumn} sortDirection={rateioTableColumns.sortDirection} onSort={rateioTableColumns.handleColumnSort}
                                      onMoveColumn={rateioTableColumns.moveColumn}
                                      className={def.className}>
                                      <rateioCols.ResizeHandle colKey={key} />
                                    </SortableHeader>
                                  );
                                })}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                              {sortedRateio.map(r => (
                                <tr key={r.project_id} className="hover:bg-blue-50/50 transition-colors">
                                  {orderedVisibleKeys.map(key => (
                                    <td key={key} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                      {renderRateioCell(key, r)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    );
                  })()}
                  </div>
                </>
              ) : !activeOrganizationId ? (
                // §12 — o vazio ganha o card que a tabela teria ocupado
                <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm py-12 text-center text-gray-400 space-y-3">
                  <TrendingDown className="w-12 h-12 text-gray-200 mx-auto" />
                  <p className="font-semibold text-sm">Selecione uma organização para ver o rateio contábil.</p>
                  <p className="text-xs text-gray-400 max-w-md mx-auto">
                    O rateio de depreciação é calculado por empresa (plano de contas próprio); com "Todas as organizações" selecionado não há como consolidar o cálculo.
                  </p>
                </div>
              ) : (
                <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm py-12 text-center text-gray-400 space-y-3">
                  <TrendingDown className="w-12 h-12 text-gray-200 mx-auto" />
                  <p className="font-semibold text-sm">Nenhum custo de depreciação a ratear encontrado no período selecionado.</p>
                  <p className="text-xs text-gray-400 max-w-md mx-auto">
                    Certifique-se de que os bens patrimoniais possuem valor de compra e vida útil cadastrados e contam com histórico de locações (reservas aprovadas, ativas ou finalizadas).
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* DRAWER: GUARDAR NO ALMOXARIFADO (vínculo Ativo ↔ Almoxarifado, 13/10/2026).
          Formulário de um campo sobre um item da lista → painel lateral (UI_PATTERNS §3). */}
      <Sheet open={!!guardarAtivo} onClose={() => setGuardarAtivo(null)} size="md">
        <SheetHeader onClose={() => setGuardarAtivo(null)}>
          <SheetTitle>{guardarAtivo?.warehouse_id ? 'Trocar almoxarifado' : 'Guardar no almoxarifado'}</SheetTitle>
          <SheetDescription>{guardarAtivo ? `${guardarAtivo.name} · ${guardarAtivo.code}` : ''}</SheetDescription>
        </SheetHeader>
        <SheetPanel className="px-6 py-5 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="guardar-almoxarifado" className="text-xs font-semibold text-slate-500">Almoxarifado</label>
            <select
              id="guardar-almoxarifado"
              value={guardarWarehouseId}
              onChange={(e) => setGuardarWarehouseId(e.target.value)}
              disabled={almoxarifadosDoAtivo.length === 0}
              title={almoxarifadosDoAtivo.length === 0 ? 'Nenhum almoxarifado ativo na organização deste ativo — cadastre em Suprimentos › Almoxarifado' : undefined}
              className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 disabled:opacity-50 enabled:hover:border-gray-400 disabled:bg-gray-50"
            >
              <option value="">Escolha o almoxarifado…</option>
              {almoxarifadosDoAtivo.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </div>
          <div className="text-sm text-gray-600 space-y-2">
            <p>
              O ativo vira um item do catálogo do Almoxarifado com o mesmo código ({guardarAtivo?.code}) e
              1 UN de saldo neste almoxarifado.
            </p>
            <p className="text-gray-500">
              O saldo acompanha o ativo: sai quando ele é entregue a uma obra (Retirada ou Movimentar),
              volta na devolução e sai de vez na baixa. Editar o ativo atualiza o item.
            </p>
            {guardarAtivo?.current_project_id && (
              <p className="text-amber-700">
                Agora o ativo está numa obra: ele fica vinculado e a unidade entra no almoxarifado quando for devolvido.
              </p>
            )}
          </div>
          {guardarErro && <p className="text-sm text-red-600">{guardarErro}</p>}
        </SheetPanel>
        <SheetFooter>
          <button
            type="button"
            onClick={() => setGuardarAtivo(null)}
            className="h-9 px-3.5 text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-[6px] transition-all"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={salvarGuardarAtivo}
            disabled={!guardarWarehouseId || guardando || guardarWarehouseId === (guardarAtivo?.warehouse_id ?? '')}
            title={!guardarWarehouseId
              ? 'Escolha o almoxarifado'
              : guardarWarehouseId === (guardarAtivo?.warehouse_id ?? '') ? 'O ativo já está neste almoxarifado' : undefined}
            className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {guardando && <Loader2 className="w-[15px] h-[15px] animate-spin" />}
            {guardarAtivo?.warehouse_id ? 'Trocar almoxarifado' : 'Guardar no almoxarifado'}
          </button>
        </SheetFooter>
      </Sheet>

      {/* 4. DRAWER: VER / CADASTRAR / EDITAR / DUPLICAR ATIVO
          Era modal central até 2026-09-09. Editar item de lista é caso de painel
          lateral (UI_PATTERNS §3): mantém a tabela à vista atrás do formulário.
          O `dirty` liga a guarda de saída do próprio Sheet (ESC e backdrop). */}
      <Sheet
        open={isNewAssetModalOpen}
        onClose={fecharFormularioAtivo}
        size="2xl"
        dirty={assetFormDirty}
      >
        <SheetHeader onClose={pedirParaFecharFormularioAtivo}>
          <SheetTitle>
            {assetFormReadOnly ? 'Ativo Patrimonial' : editingAssetId ? 'Editar Ativo Patrimonial' : isDuplicate ? 'Duplicar Ativo Patrimonial' : 'Cadastrar Ativo Patrimonial'}
          </SheetTitle>
          <SheetDescription>
            {assetFormReadOnly ? 'Cadastro em modo de leitura. Use "Editar" para alterar.' : editingAssetId ? 'Ajuste as informações abaixo para atualizar o bem.' : isDuplicate ? 'Ajuste os dados da duplicata para dar entrada no novo bem.' : 'Preencha os campos abaixo para dar entrada operacional no bem.'}
          </SheetDescription>
        </SheetHeader>

        {/* `min-h-0` é o que deixa o SheetPanel rolar: sem ele o form estica o
            flex e o rodapé sai da área visível. */}
        <form onSubmit={handleCreateAsset} className="flex-1 flex flex-col min-h-0">
          <SheetPanel className="px-6 py-5">
            {/* `<fieldset disabled>` trava TODO controle descendente de uma vez —
                inclusive campo novo que alguém acrescente amanhã. Marcar
                `disabled` campo a campo é o que deixa buraco no modo leitura.
                `min-w-0` porque fieldset tem `min-width:min-content` por padrão e
                estoura a largura do painel. */}
            <fieldset disabled={assetFormReadOnly} className="min-w-0 space-y-4">
              {isWriteDisabled && (
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Organização Proprietária</label>
                  <select
                    required
                    value={assetForm.organization_id}
                    // Catálogo de marcas é por organização: trocar a org desvincula
                    // (o texto fica e será cadastrado na org nova ao salvar).
                    onChange={(e) => setAssetForm(prev => ({ ...prev, organization_id: e.target.value, brand_id: null, model_id: null }))}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                  >
                    <option value="">Selecione a Organização...</option>
                    {organizations.map((org: any) => (
                      <option key={org.id} value={org.id}>{org.name}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Nome do Bem</label>
                  <input
                    required
                    value={assetForm.name}
                    onChange={(e) => setAssetForm(prev => ({ ...prev, name: e.target.value }))}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                    placeholder="Ex: Retroescavadeira JCB"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Código Patrimonial (Opcional)</label>
                  <input
                    value={assetForm.code}
                    onChange={(e) => setAssetForm(prev => ({ ...prev, code: e.target.value }))}
                    disabled={codigoTravadoPeloAlmoxarifado}
                    title={codigoTravadoPeloAlmoxarifado ? 'O ativo está vinculado ao Almoxarifado: o código patrimonial é o código do item e não muda' : undefined}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed enabled:hover:border-gray-400 disabled:bg-gray-50"
                    placeholder="Gerado ao salvar (próximo número da série)"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Categoria</label>
                  <select
                    value={assetForm.category}
                    onChange={(e) => {
                      setAssetForm(prev => ({ ...prev, category: e.target.value as AssetCategory }));
                      setOrigemCampos(o => ({ ...o, category: 'manual' }));
                    }}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                  >
                    {ASSET_CATEGORIES.map(c => <option key={c} value={c}>{ASSET_CATEGORY_LABELS[c]}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Subcategoria</label>
                  <input
                    value={assetForm.subcategory}
                    onChange={(e) => setAssetForm(prev => ({ ...prev, subcategory: e.target.value }))}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                    placeholder="Ex: Escavadeira de Esteira"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                {/* Configurações › Marcas e Modelos: busca no catálogo da org do
                    ativo, "Cadastrar" na hora; o modelo preenche categoria e vida
                    útil sem trocar o que foi digitado. */}
                <BrandModelPicker
                  organizationId={orgDoFormularioAtivo}
                  value={{ brandId: assetForm.brand_id, brandName: assetForm.brand, modelId: assetForm.model_id, modelName: assetForm.model }}
                  onChange={alterarMarcaModeloDoAtivo}
                  itemTypes={TIPOS_DE_ITEM_DO_ATIVO}
                  defaultItemType={itemTypeDaCategoria(assetForm.category)}
                  disabled={assetFormReadOnly}
                  fieldClassName="space-y-1"
                  inputClassName="w-full pl-4 pr-8 py-2.5 border border-gray-100 rounded-xl bg-gray-50 focus:bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold disabled:opacity-60"
                  idPrefix="ativo"
                />
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Nº de Série</label>
                  <input
                    value={assetForm.serial_number}
                    onChange={(e) => setAssetForm(prev => ({ ...prev, serial_number: e.target.value }))}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                  />
                </div>
              </div>
              {preenchidoPeloModelo && (
                <p className="text-xs text-blue-600">
                  {preenchidoPeloModelo[0].toUpperCase() + preenchidoPeloModelo.slice(1)} — ajuste à mão se precisar.
                </p>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Data Aquisição</label>
                  <input
                    type="date"
                    value={assetForm.purchase_date}
                    onChange={(e) => setAssetForm(prev => ({ ...prev, purchase_date: e.target.value }))}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Valor Aquisição (R$)</label>
                  <MoneyCentsInput
                    value={assetForm.purchase_value || ''}
                    onChange={(v) => setAssetForm(prev => ({ ...prev, purchase_value: v === '' ? 0 : Number(v) }))}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Vida Útil (Meses)</label>
                  <input
                    type="number"
                    value={assetForm.useful_life_months || ''}
                    onChange={(e) => {
                      setAssetForm(prev => ({ ...prev, useful_life_months: parseInt(e.target.value, 10) || 60 }));
                      setOrigemCampos(o => ({ ...o, useful_life_months: 'manual' }));
                    }}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Valor Residual (R$)</label>
                  <MoneyCentsInput
                    value={assetForm.residual_value || ''}
                    onChange={(v) => setAssetForm(prev => ({ ...prev, residual_value: v === '' ? 0 : Number(v) }))}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-500">Imagem do Bem</label>
                {/* Fora do que `<fieldset disabled>` alcança: arraste não é evento de
                    controle de formulário, então o modo leitura entra pela prop. */}
                <ImageDropzone
                  value={imagemPendente?.previa ?? imagemSalvaAssinada}
                  onSelect={handleAssetImageSelect}
                  onRemove={handleAssetImageRemove}
                  uploading={assetImageUploading}
                  disabled={assetFormReadOnly}
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-500">Notas Observações</label>
                <textarea
                  value={assetForm.notes}
                  onChange={(e) => setAssetForm(prev => ({ ...prev, notes: e.target.value }))}
                  className="w-full px-4 py-2 border border-gray-300 rounded-xl bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold h-20 resize-none enabled:hover:border-gray-400"
                  placeholder="Informações adicionais do ativo..."
                />
              </div>
            </fieldset>
          </SheetPanel>

          <SheetFooter>
            {/* §25: em edição o secundário é "Voltar" — "Cancelar" sugere desfazer
                o que já foi salvo, e aqui só se sai da tela. */}
            <button
              type="button"
              onClick={pedirParaFecharFormularioAtivo}
              className="h-9 px-3.5 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-[6px] transition-all"
            >
              {assetFormReadOnly ? 'Fechar' : editingAssetId ? 'Voltar' : 'Cancelar'}
            </button>
            {assetFormReadOnly ? (
              // Destrava sem recarregar: o form já está preenchido com este ativo, e
              // o snapshot continua valendo como base do `dirty`.
              //
              // ⚠️ `preventDefault` NÃO é redundante com o `type="button"`, e o `key`
              // não é enfeite. Sem os dois, este clique SALVAVA o ativo (medido no
              // navegador em 2026-09-09: alert "Ativo patrimonial updated com
              // sucesso!" a partir do modo LEITURA). React reaproveita o mesmo nó DOM
              // nos dois ramos do ternário; `onClick` é evento discreto, então o
              // re-render é síncrono e o `type` do botão já virou `submit` quando o
              // navegador vai executar a ação padrão do clique. O `key` diferente
              // troca o nó em vez de mutá-lo; o `preventDefault` mata a ação padrão
              // de qualquer jeito.
              <Button key="destravar-edicao" type="button" onClick={(e) => { e.preventDefault(); setAssetFormReadOnly(false); }}>
                <Edit className="w-4 h-4" />
                Editar
              </Button>
            ) : (
              <Button
                key="salvar-ativo"
                type="submit"
                disabled={actionLoading}
              >
                {actionLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                {editingAssetId ? 'Salvar Alterações' : isDuplicate ? 'Salvar Duplicata' : 'Finalizar Cadastro'}
              </Button>
            )}
          </SheetFooter>
        </form>
      </Sheet>

      {/* 5. MODAL: REGISTRAR MOVIMENTAÇÃO */}
      {isMoveAssetModalOpen && selectedAsset && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-2xl w-full max-w-md relative animate-in zoom-in-95 duration-200 space-y-6">
            <button
              onClick={() => setIsMoveAssetModalOpen(false)}
              className="absolute right-4 top-4 p-2 bg-gray-50 hover:bg-gray-100 rounded-full text-gray-500"
            >
              <X className="w-4 h-4" />
            </button>

            <div>
              <h3 className="font-bold text-gray-800 text-lg">Registrar Movimentação</h3>
              <p className="text-gray-400 text-xs">Transfira este ativo para outro projeto ou de volta para a central.</p>
            </div>

            <form onSubmit={handleMoveAsset} className="space-y-4 text-xs font-semibold">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-500">Projeto de Destino</label>
                {/* Sem `required`: a opção "Sede" tem valor "" e o navegador
                    recusava o envio — não dava para devolver o bem à central. */}
                <select
                  value={moveForm.destination_project_id}
                  onChange={(e) => setMoveForm(prev => ({ ...prev, destination_project_id: e.target.value }))}
                  className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                >
                  <option value="">Sede / Central de Equipamentos</option>
                  {projects.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-500">Notas da Transferência</label>
                <textarea
                  value={moveForm.notes}
                  onChange={(e) => setMoveForm(prev => ({ ...prev, notes: e.target.value }))}
                  className="w-full px-4 py-2 border border-gray-300 rounded-xl bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold h-20 resize-none enabled:hover:border-gray-400"
                  placeholder="Ex: Enviado via transportadora para início da fase de escavação."
                />
              </div>

              <div className="flex gap-3 justify-end pt-4 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsMoveAssetModalOpen(false)}
                  className="px-5 py-2.5 border border-gray-200 text-gray-500 rounded-xl hover:bg-gray-50 font-bold"
                >
                  Cancelar
                </button>
                <Button
                  type="submit"
                  disabled={actionLoading}
                >
                  {actionLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                  Confirmar Transferência
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. MODAL: EFETUAR RESERVA */}
      {isReserveModalOpen && selectedAsset && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-2xl w-full max-w-md relative animate-in zoom-in-95 duration-200 space-y-6">
            <button
              onClick={() => setIsReserveModalOpen(false)}
              className="absolute right-4 top-4 p-2 bg-gray-50 hover:bg-gray-100 rounded-full text-gray-500"
            >
              <X className="w-4 h-4" />
            </button>

            <div>
              <h3 className="font-bold text-gray-800 text-lg">Agendar Reserva de Ativo</h3>
              <p className="text-gray-400 text-xs">Bloqueie a utilização dupla deste bem em um período de tempo específico.</p>
            </div>

            <form onSubmit={handleReserveAsset} className="space-y-4 text-xs font-semibold">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-500">Obra Reservista</label>
                <select
                  required
                  value={reserveForm.project_id}
                  onChange={(e) => setReserveForm(prev => ({ ...prev, project_id: e.target.value }))}
                  className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                >
                  <option value="">Sede / Central de Equipamentos</option>
                  {projects.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-500">Colaborador Responsável</label>
                <select
                  value={reserveForm.responsible_employee_id}
                  onChange={(e) => setReserveForm(prev => ({ ...prev, responsible_employee_id: e.target.value }))}
                  className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                >
                  <option value="">Selecione o Responsável...</option>
                  {employees.map(emp => (
                    <option key={emp.id} value={emp.id}>{emp.name} ({emp.role})</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Data de Início</label>
                  <input
                    type="date"
                    required
                    value={reserveForm.start_date}
                    onChange={(e) => setReserveForm(prev => ({ ...prev, start_date: e.target.value }))}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Data de Término</label>
                  <input
                    type="date"
                    required
                    value={reserveForm.end_date}
                    onChange={(e) => setReserveForm(prev => ({ ...prev, end_date: e.target.value }))}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-500">Notas de Reserva</label>
                <textarea
                  value={reserveForm.notes}
                  onChange={(e) => setReserveForm(prev => ({ ...prev, notes: e.target.value }))}
                  className="w-full px-4 py-2 border border-gray-300 rounded-xl bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold h-20 resize-none enabled:hover:border-gray-400"
                  placeholder="Explique o uso que será dado ao equipamento..."
                />
              </div>

              <div className="flex gap-3 justify-end pt-4 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsReserveModalOpen(false)}
                  className="px-5 py-2.5 border border-gray-200 text-gray-500 rounded-xl hover:bg-gray-50 font-bold"
                >
                  Cancelar
                </button>
                <Button
                  type="submit"
                  disabled={actionLoading}
                >
                  {actionLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                  Confirmar Reserva
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. MODAL: QR CODE PATRIMONIAL */}
      {/* Etiqueta com QR Code real (13/10/2026): codifica o link que abre a ficha do bem. */}
      {isQrCodeOpen && selectedAsset && (
        <AssetQrLabelModal
          asset={selectedAsset}
          organizationName={organizations.find(o => o.id === selectedAsset.organization_id)?.name}
          onClose={() => setIsQrCodeOpen(false)}
        />
      )}

      {/* 8. MODAL: IMPORTAR ATIVOS VIA EXCEL */}
      <AssetImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImportSuccess={loadData}
        activeOrganizationId={activeOrganizationId}
        existingAssets={assets}
      />

      {/* 9. DRAWER: AGENDAR / EDITAR / VER ORDEM DE MANUTENÇÃO
          Era modal central até 2026-09-13. Mesmo desenho do drawer de ativo (4):
          painel lateral (UI_PATTERNS §3) mantém a tabela à vista; `dirty` liga a
          guarda de saída do próprio Sheet (ESC e backdrop). */}
      {(() => {
        const somenteLeitura = maintModalMode === 'view';
        // Em editar/ver o ativo da ordem é fixo — vem do registro, não do `selectedAsset`
        // (que pode apontar para outro bem, escolhido na aba Ativos).
        const ativoFixo = maintModalMode === 'create'
          ? selectedAsset
          : assets.find(a => a.id === maintForm.asset_id) ?? null;
        const titulo = maintModalMode === 'create' ? 'Agendar Ordem de Manutenção'
          : maintModalMode === 'edit' ? 'Editar Ordem de Manutenção' : 'Ordem de Manutenção';
        const subtitulo = maintModalMode === 'create' ? 'Abra ou agende uma intervenção corretiva ou preventiva em um bem.'
          : maintModalMode === 'edit' ? 'Altere os dados da ordem. Para mudar o status use Iniciar/Concluir/Cancelar na tabela.'
          : 'Ordem em modo de leitura. Use "Editar" para alterar.';
        const campo = 'w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold disabled:bg-gray-100 disabled:text-gray-600 disabled:cursor-default enabled:hover:border-gray-400';
        // Área de texto não leva h-9: mantém a altura de várias linhas.
        const campoArea = 'w-full px-4 py-2.5 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold disabled:bg-gray-100 disabled:text-gray-600 disabled:cursor-default enabled:hover:border-gray-400';
        const rotulo = 'text-xs font-semibold text-slate-500';
        return (
        <Sheet
          open={isNewMaintModalOpen}
          onClose={fecharModalManutencao}
          size="xl"
          dirty={maintFormDirty}
        >
          <SheetHeader onClose={pedirParaFecharModalManutencao}>
            <SheetTitle>{titulo}</SheetTitle>
            <SheetDescription>{subtitulo}</SheetDescription>
          </SheetHeader>

          {/* `min-h-0` é o que deixa o SheetPanel rolar (ver drawer de ativo). */}
          <form onSubmit={handleCreateMaintenance} className="flex-1 flex flex-col min-h-0">
            <SheetPanel className="px-6 py-5">
              {/* `<fieldset disabled>` trava TODO controle descendente de uma vez no
                  modo leitura; `min-w-0` porque fieldset estoura a largura do painel. */}
              <fieldset disabled={somenteLeitura} className="min-w-0 space-y-4">
                <div className="space-y-1">
                  <label className={rotulo}>Ativo Patrimonial</label>
                  {ativoFixo ? (
                    <div className="w-full px-4 py-2.5 border border-gray-150 rounded-xl bg-gray-100 text-gray-600 font-bold text-sm">
                      {ativoFixo.name} ({ativoFixo.code})
                    </div>
                  ) : (
                    <select
                      required
                      value={maintForm.asset_id}
                      onChange={(e) => setMaintForm(prev => ({ ...prev, asset_id: e.target.value }))}
                      className={campo}
                    >
                      <option value="">Selecione o Ativo...</option>
                      {assets.map(a => (
                        <option key={a.id} value={a.id}>{a.name} ({a.code})</option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className={rotulo}>Tipo de Manutenção</label>
                    <select
                      value={maintForm.type}
                      onChange={(e) => setMaintForm(prev => ({ ...prev, type: e.target.value as MaintenanceType }))}
                      className={campo}
                    >
                      <option value="preventiva">Preventiva</option>
                      <option value="corretiva">Corretiva</option>
                      <option value="preditiva">Preditiva</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className={rotulo}>{maintModalMode === 'create' ? 'Status Inicial' : 'Status'}</label>
                    {/* Em edição o status é só mostrado: mudar de estado passa pelas
                        transições da linha (que também atualizam o ativo). */}
                    <select
                      value={maintForm.status}
                      disabled={maintModalMode !== 'create'}
                      onChange={(e) => setMaintForm(prev => ({ ...prev, status: e.target.value as MaintenanceStatus }))}
                      className={campo}
                    >
                      <option value="agendada">{MAINTENANCE_STATUS_LABELS.agendada}</option>
                      <option value="em_execucao">{MAINTENANCE_STATUS_LABELS.em_execucao} (em execução)</option>
                      {maintModalMode !== 'create' && (
                        <>
                          <option value="concluida">{MAINTENANCE_STATUS_LABELS.concluida}</option>
                          <option value="cancelada">{MAINTENANCE_STATUS_LABELS.cancelada}</option>
                        </>
                      )}
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className={rotulo}>Descrição do Serviço / Sintomas</label>
                  <textarea
                    required
                    value={maintForm.description}
                    onChange={(e) => setMaintForm(prev => ({ ...prev, description: e.target.value }))}
                    className={`${campoArea} py-2 h-20 resize-none`}
                    placeholder="Descreva detalhadamente o serviço ou as falhas apresentadas..."
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className={rotulo}>Data Agendada</label>
                    <input
                      type="date"
                      required
                      value={maintForm.scheduled_date}
                      onChange={(e) => setMaintForm(prev => ({ ...prev, scheduled_date: e.target.value }))}
                      className={campo}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className={rotulo}>Custo Estimado (R$)</label>
                    <MoneyCentsInput
                      value={maintForm.cost || ''}
                      onChange={(v) => setMaintForm(prev => ({ ...prev, cost: v === '' ? 0 : Number(v) }))}
                      className={campo}
                      placeholder="Opcional"
                    />
                  </div>
                </div>

                {/* Centro de custo — seletor padrão do app (drawer com busca), a
                    mesma dimensão contábil da folha e do financeiro. */}
                <div className="space-y-1">
                  <label className={rotulo}>Centro de Custo</label>
                  <CostCenterSelect
                    costCenters={costCenters}
                    value={maintForm.cost_center_id}
                    onChange={(v) => setMaintForm(prev => ({ ...prev, cost_center_id: v }))}
                    placeholder="Sem centro de custo"
                    disabled={somenteLeitura}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className={rotulo}>Odômetro Inicial (Km)</label>
                    <input
                      type="number"
                      value={maintForm.current_odometer || ''}
                      onChange={(e) => setMaintForm(prev => ({ ...prev, current_odometer: parseInt(e.target.value, 10) || '' }))}
                      className={campo}
                      placeholder="Se aplicável a frotas"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className={rotulo}>Horímetro Inicial (Horas)</label>
                    <input
                      type="number"
                      value={maintForm.current_hourmeter || ''}
                      onChange={(e) => setMaintForm(prev => ({ ...prev, current_hourmeter: parseInt(e.target.value, 10) || '' }))}
                      className={campo}
                      placeholder="Se aplicável a máquinas pesadas"
                    />
                  </div>
                </div>
              </fieldset>
            </SheetPanel>

            <SheetFooter>
              {/* §25: em edição o secundário é "Voltar"; em leitura, "Fechar". */}
              <button
                type="button"
                onClick={pedirParaFecharModalManutencao}
                className="h-9 px-3.5 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-[6px] transition-all"
              >
                {somenteLeitura ? 'Fechar' : maintModalMode === 'edit' ? 'Voltar' : 'Cancelar'}
              </button>
              {somenteLeitura ? (
                // `key` + preventDefault: sem eles o React reaproveita este <button>,
                // que já está como `type="submit"` quando o navegador executa a ação
                // padrão do clique — e o form era enviado só de destravar o modo
                // (medido no navegador em 2026-09-12).
                <Button key="destravar" type="button" onClick={(e) => { e.preventDefault(); setMaintModalMode('edit'); }}>
                  <Edit className="w-4 h-4" />
                  Editar
                </Button>
              ) : (
                <Button
                  key="salvar"
                  type="submit"
                  disabled={actionLoading}
                >
                  {actionLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                  {maintModalMode === 'edit' ? 'Salvar alterações' : 'Confirmar Abertura'}
                </Button>
              )}
            </SheetFooter>
          </form>
        </Sheet>
        );
      })()}

      {/* 10. MODAL: CONCLUIR MANUTENÇÃO */}
      {isFinishMaintModalOpen && selectedMaintenance && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-2xl w-full max-w-md relative animate-in zoom-in-95 duration-200 space-y-6">
            <button
              onClick={() => setIsFinishMaintModalOpen(false)}
              className="absolute right-4 top-4 p-2 bg-gray-50 hover:bg-gray-100 rounded-full text-gray-500"
            >
              <X className="w-4 h-4" />
            </button>

            <div>
              <h3 className="font-bold text-gray-800 text-lg">Concluir Ordem de Manutenção</h3>
              <p className="text-gray-400 text-xs">Lance os dados reais finais para fechar a ordem de serviço e liberar o bem.</p>
            </div>

            <div className="p-4 bg-gray-50 border border-gray-100 rounded-2xl text-xs space-y-1.5">
              <p className="text-gray-400 font-bold uppercase tracking-wider text-[8px]">Descrição do Serviço</p>
              <p className="font-bold text-gray-700">{selectedMaintenance.description}</p>
            </div>

            <form onSubmit={handleFinalizeMaintenance} className="space-y-4 text-xs font-semibold">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Data de Execução Real</label>
                  <input
                    type="date"
                    required
                    value={finishMaintForm.executed_date}
                    onChange={(e) => setFinishMaintForm(prev => ({ ...prev, executed_date: e.target.value }))}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Custo Real Final (R$)</label>
                  <MoneyCentsInput
                    required
                    value={finishMaintForm.cost || ''}
                    onChange={(v) => setFinishMaintForm(prev => ({ ...prev, cost: v === '' ? 0 : Number(v) }))}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                    placeholder="Custo real final do serviço"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Odômetro Final (Km)</label>
                  <input
                    type="number"
                    value={finishMaintForm.current_odometer || ''}
                    onChange={(e) => setFinishMaintForm(prev => ({ ...prev, current_odometer: parseInt(e.target.value, 10) || '' }))}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                    placeholder="Opcional"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Horímetro Final (Horas)</label>
                  <input
                    type="number"
                    value={finishMaintForm.current_hourmeter || ''}
                    onChange={(e) => setFinishMaintForm(prev => ({ ...prev, current_hourmeter: parseInt(e.target.value, 10) || '' }))}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                    placeholder="Opcional"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-500">Notas de Encerramento</label>
                <textarea
                  value={finishMaintForm.notes}
                  onChange={(e) => setFinishMaintForm(prev => ({ ...prev, notes: e.target.value }))}
                  className="w-full px-4 py-2 border border-gray-300 rounded-xl bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold h-20 resize-none enabled:hover:border-gray-400"
                  placeholder="Ex: Peças trocadas, garantia de 3 meses da oficina autorizada..."
                />
              </div>

              <div className="flex gap-3 justify-end pt-4 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsFinishMaintModalOpen(false)}
                  className="px-5 py-2.5 border border-gray-200 text-gray-500 rounded-xl hover:bg-gray-50 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black uppercase tracking-wider flex items-center gap-2 disabled:opacity-50"
                >
                  {actionLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                  Concluir Manutenção
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* 11. MODAL: CADASTRAR NOVO DOCUMENTO */}
      {isNewDocModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-2xl w-full max-w-md relative animate-in zoom-in-95 duration-200 space-y-6">
            <button
              onClick={() => setIsNewDocModalOpen(false)}
              className="absolute right-4 top-4 p-2 bg-gray-50 hover:bg-gray-100 rounded-full text-gray-500"
            >
              <X className="w-4 h-4" />
            </button>

            <div>
              <h3 className="font-bold text-gray-800 text-lg">Anexar Documento / Seguro</h3>
              <p className="text-gray-400 text-xs">Adicione apólices de seguro, licenciamento ou termos de responsabilidade ao ativo.</p>
            </div>

            <form onSubmit={handleCreateDocument} className="space-y-4 text-xs font-semibold">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-500">Tipo de Documento</label>
                <select
                  value={docForm.type}
                  onChange={(e) => setDocForm(prev => ({ ...prev, type: e.target.value as AssetDocumentType }))}
                  className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                >
                  <option value="seguro">Apólice de Seguro</option>
                  <option value="licenciamento">IPVA / Licenciamento</option>
                  <option value="termo_responsabilidade">Termo de Responsabilidade</option>
                  <option value="outro">Outro Documento</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-500">Nome / Descrição do Documento</label>
                <input
                  type="text"
                  required
                  value={docForm.name}
                  onChange={(e) => setDocForm(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                  placeholder="Ex: Apólice Porto Seguro 2026"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Número do Documento / Apólice</label>
                  <input
                    type="text"
                    value={docForm.document_number}
                    onChange={(e) => setDocForm(prev => ({ ...prev, document_number: e.target.value }))}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                    placeholder="Opcional"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500">Data de Vencimento</label>
                  <input
                    type="date"
                    value={docForm.expiration_date}
                    onChange={(e) => setDocForm(prev => ({ ...prev, expiration_date: e.target.value }))}
                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-500">Link / URL do Arquivo Anexo</label>
                <input
                  type="url"
                  value={docForm.file_url}
                  onChange={(e) => setDocForm(prev => ({ ...prev, file_url: e.target.value }))}
                  className="w-full px-4 h-9 border border-gray-300 rounded-[6px] bg-white outline-none focus:border-blue-600 transition-colors text-sm font-semibold enabled:hover:border-gray-400"
                  placeholder="Ex: https://drive.google.com/..."
                />
              </div>

              <div className="flex gap-3 justify-end pt-4 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsNewDocModalOpen(false)}
                  className="px-5 py-2.5 border border-gray-200 text-gray-500 rounded-xl hover:bg-gray-50 font-bold"
                >
                  Cancelar
                </button>
                <Button
                  type="submit"
                  disabled={actionLoading}
                >
                  {actionLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                  Confirmar Anexo
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default OpuraAssetsModule;
