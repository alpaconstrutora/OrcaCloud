import { useApagarAviso } from '../hooks/useApagarAviso';
import React, { useState } from 'react';
import { moverEntreAbas } from './ui/abasPeloTeclado';
import { OrganizationMember, OrganizationRole, UserPermissions, OrganizationCustomRole, ProductContext, ModuleVisibilityConfig, ProductModuleMap } from '../types';
import { User, Plus, Trash2, Shield, MoreVertical, Mail, Check, X, Settings as SettingsIcon, ChevronDown, ChevronUp, Briefcase, Users, Edit2, Send, Save, Building2, Palette, AlertCircle, Search, ArrowLeft, MoveHorizontal } from 'lucide-react';
import { InlineDisclosureMenu } from './ui/inline-disclosure-menu';
import { supabase } from '../lib/supabase';
import { useStore } from '../store/useStore';
import { organizationService } from '../services/organizationService';
import Button from './ui/Button';
import { useConfirm } from './ui/confirm';
import { ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader, usePersistedState, useResizableColumns } from './ui/TableUtils';
import { useAgrupamento } from '../hooks/useAgrupamento';
import { AgruparControles, LinhaDeGrupo } from './ui/Agrupamento';
import { entradasDaPagina, type EntradaDaTela } from '../utils/agruparLinhas';
import { agruparMembros, OPCOES_AGRUPAR_MEMBRO, ROTULO_FUNCAO, type CampoAgruparMembro } from '../utils/membrosGrupos';
import { useDepartamentosDaOrg } from '../hooks/useDepartamentosDaOrg';
import { temAcessoTotal } from '../lib/acessoTotal';
import LinkDoCelularBloco, { motivoGerarBloqueadoPara } from './celular/LinkDoCelularBloco';
import { CreatableCombobox } from './ui/CreatableCombobox';
import { laborService, type ColaboradorParaConvite } from '../services/laborService';
import { opcoesDeColaborador, type OpcaoColaborador } from '../lib/convidarColaborador';
import { MOTIVO_VINCULO_SO_GESTOR } from '../lib/vinculoColaboradorUsuario';

const comPonto = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

/**
 * Motivo real de uma falha da Edge Function: o supabase-js só diz "Edge Function returned a
 * non-2xx status code"; o motivo (ex.: "Somente administradores…") vem no corpo da resposta.
 */
async function motivoDaFalhaDaEdge(error: { message: string; context?: unknown }): Promise<string> {
    try {
        const ctx = error.context as { json?: () => Promise<{ error?: string }> } | undefined;
        const corpo = ctx?.json ? await ctx.json() : null;
        if (corpo?.error) return corpo.error;
    } catch { /* corpo ilegível: fica a mensagem genérica */ }
    return error.message;
}

/** Erro do Supabase ao gravar a ficha: 42501 é a trava do vínculo (só owner/admin da org do colaborador). */
const motivoDoErroNaFicha = (err: unknown): { texto: string; semPermissao: boolean } => {
    const e = err as { code?: string; message?: string } | null;
    if (e?.code === '42501') return { texto: MOTIVO_VINCULO_SO_GESTOR, semPermissao: true };
    return { texto: e?.message || 'erro desconhecido', semPermissao: false };
};

// §6.3: toda coluna de valor único é ordenável. "Função / Cargo" é composta
// (papel + nome do cargo customizado opcional na mesma célula) — exceção
// legítima documentada, igual ao padrão de "Contato" em SupplierList.tsx.
/** Convite antigo só por e-mail (`user_id` NULL): sem conta de acesso não há link do celular. */
const MOTIVO_SEM_CONTA = 'Esta pessoa ainda não tem conta de acesso — o link do celular só pode ser gerado depois que ela entrar no sistema.';

const MEMBER_COLUMNS: ColumnConfig[] = [
    { key: 'code', label: 'Código', sortable: true },
    { key: 'name', label: 'Membro', sortable: true },
    { key: 'email', label: 'Email', sortable: true },
    { key: 'role', label: 'Função / Cargo', sortable: false },
    { key: 'joinedAt', label: 'Entrou em', sortable: true },
];

// Larguras default do redimensionamento (§6.1 do guia) — já próximas do
// container real (padrão de SupplierList.tsx), para não nascer truncando
// nome/email nem deixando faixa vazia grande antes do usuário mexer.
const MEMBER_COL_WIDTHS: Record<string, number> = {
    code: 118, name: 260, email: 300, role: 240, joinedAt: 150, actions: 220,
};

// Metadados de header por coluna — usados para renderizar o <thead> a partir de
// `memberColumns.orderedVisibleColumns` (ordem que o usuário arrasta), em vez de
// uma sequência fixa de JSX. 'role' (Função/Cargo) não tem valor único pra
// ordenar (§6.3).
const MEMBER_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
    code: { label: 'Código', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    name: { label: 'Membro', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    email: { label: 'Email', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    role: { label: 'Função / Cargo', sortable: false, className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    joinedAt: { label: 'Entrou em', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
};

// Conteúdo de cada <td> por coluna — extraído para função pura para que o <tbody>
// possa mapear `memberColumns.orderedVisibleColumns` (ordem arrastável) em vez de
// repetir um bloco condicional fixo por coluna.
function renderMemberCell(
    key: string,
    member: OrganizationMember,
    ctx: { customRoles: OrganizationCustomRole[]; onRoleChange: (id: string, role: OrganizationRole) => void; podePromoverProprietario: boolean },
): React.ReactNode {
    switch (key) {
        case 'code':
            return <span className="text-sm font-normal text-gray-600 whitespace-nowrap">{member.code || '-'}</span>;
        case 'name':
            return (
                <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center font-semibold text-xs shrink-0">
                        {member.name.charAt(0).toUpperCase()}
                    </div>
                    <p className="text-sm font-normal text-gray-700 truncate">{member.name}</p>
                </div>
            );
        case 'email':
            return (
                <div className="flex items-center gap-1.5 text-sm text-gray-600 font-normal">
                    <Mail className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    <span className="truncate">{member.email}</span>
                </div>
            );
        case 'role':
            return (
                <div className="flex flex-col gap-1">
                    {/* Select editável inline — MESMA tipografia do TD comum (§7.1),
                        nunca pílula/caixa-alta/peso pesado só porque parece um chip
                        (era exatamente esse erro que já vazou em BankReconciliation.tsx). */}
                    <select
                        value={member.role}
                        onChange={(e) => ctx.onRoleChange(member.id, e.target.value as OrganizationRole)}
                        className="w-fit text-sm font-normal text-gray-900 bg-white border border-gray-300 rounded px-2 py-1 outline-none cursor-pointer appearance-none transition-all enabled:hover:border-gray-400"
                    >
                        {/* Proprietário e admin (e o desenvolvedor) podem promover a proprietário — decisão do usuário,
                            12/11/2026; é o que a RLS (`is_org_manager`) já permitia. Quem JÁ é proprietário sempre tem a
                            opção: sem ela o select não tem o valor dele e mostraria "Admin". */}
                        {(member.role === 'owner' || ctx.podePromoverProprietario) && <option value="owner">{ROTULO_FUNCAO.owner}</option>}
                        <option value="admin">Admin</option>
                        <option value="member">Membro</option>
                        <option value="viewer">Visitante</option>
                    </select>
                    {member.customRoleId && (
                        <span className="text-xs font-medium text-gray-400">
                            Cargo: {ctx.customRoles.find(r => r.id === member.customRoleId)?.name || 'Customizado'}
                        </span>
                    )}
                </div>
            );
        case 'joinedAt':
            return <span className="text-sm font-normal text-gray-600">{new Date(member.joinedAt).toLocaleDateString('pt-BR')}</span>;
        default:
            return null;
    }
}

interface OrganizationUsersProps {
    organizationId?: string;
    /** Nome da organização da lista — vai no título quando o topo não diz qual é (vindo de "Todos os usuários"). */
    orgName?: string;
    /** Seta "Voltar" ao lado do título (§23.1). Só existe quando se chegou por outra tela ("Todos os usuários"). */
    onBack?: () => void;
    /** Abre a edição deste membro ao montar (botão "Editar" de "Todos os usuários"). */
    abrirMembroId?: string | null;
    /** Avisa que a edição foi aberta, para quem mandou limpar o pedido — senão voltaria a abrir ao reentrar na aba. */
    onAbriuMembro?: () => void;
    members: OrganizationMember[];
    /** Pode devolver a promessa da gravação: o convite a partir do RH espera por ela antes de ler o login do membro. */
    onUpdateMembers: (updatedMembers: OrganizationMember[]) => void | Promise<void>;
    customRoles: OrganizationCustomRole[];
    onUpdateCustomRoles: (updatedRoles: OrganizationCustomRole[]) => void;
    onUpdateAll: (updates: { members?: OrganizationMember[], customRoles?: OrganizationCustomRole[], settings?: any }) => void;
}

export const getDefaultPermissions = (role: OrganizationRole): UserPermissions => {
    const baseViewer: UserPermissions = {
        canViewBudget: true, canEditBudget: false,
        canViewCompositions: true, canEditCompositions: false,
        canViewPlanning: true, canEditPlanning: false,
        canViewDiary: true, canEditDiary: false,
        // Aprovar é de admin/owner; member só com a chave (o banco confere: fn_pode_aprovar_diario).
        canApproveDiary: false,
        canViewReports: true, canEditReports: false,
        canViewTechnicalData: true, canEditTechnicalData: false,
        canViewOrders: true, canEditOrders: false,
        canViewReceipts: true, canEditReceipts: false,
        canViewFinancial: true, canEditFinancial: false,
        canViewClientPortal: true, canEditClientPortal: false,
        canViewInvestorPortal: true, canEditInvestorPortal: false,
        canViewSupplierPortal: true, canEditSupplierPortal: false,
        canViewBrokerPortal: true, canEditBrokerPortal: false,
        canViewSettings: true, canEditSettings: false,
        canManageUsers: false,
        
        canViewLabor: true,
        canViewOffices: true,
        canViewPro: true,
        canViewSales: true,
        canViewImovib: true,
        canViewFiscal: true,
        canViewQuality: true,
        canViewRentals: true,
        canViewStructural: true,

        // Módulos adicionados junto com a expansão de DETAILED_PERMISSIONS.
        // Visualizar = true por padrão (o menu já filtra por produto/plano);
        // Editar fica false — quem edita é `member`/`admin`, abaixo.
        canViewCommandCenter: true,
        canViewTasks: true, canEditTasks: false,
        canViewNotifications: true,
        canViewBi: true,
        canViewOpuraReports: true,
        canViewCentralObra: true,
        canViewCentralCliente: true,
        canViewCentralFornecedor: true,
        canViewMarket: true,
        canViewGovernance: true, canEditGovernance: false,
        canViewOrganization: true, canEditOrganization: false,
        canViewClients: true, canEditClients: false,
        canViewSuppliers: true, canEditSuppliers: false,
        canViewInvestors: true, canEditInvestors: false,
        canViewBankAccounts: true, canEditBankAccounts: false,
        canViewCostCenters: true, canEditCostCenters: false,
        canViewChartOfAccounts: true, canEditChartOfAccounts: false,
        canViewAssets: true, canEditAssets: false,
        canViewDocs: true, canEditDocs: false,
        canViewProcesses: true, canEditProcesses: false,
        canViewMasterData: true, canEditMasterData: false,
        canViewProjects: true, canEditProjects: false,
        canEditStructural: false,
        canViewAreaEngine: true, canEditAreaEngine: false,
        canViewProjectTemplates: true, canEditProjectTemplates: false,
        canViewOperational: true, canEditOperational: false,
        canEditQuality: false,
        canViewWarranty: true, canEditWarranty: false,
        // Riscos (14/11/2026): mesmo padrão do Pós-Obra — ver sim, editar não.
        canViewRisks: true, canEditRisks: false,
        // Qualidade (SiAC) (25/11/2026): mesmo padrão de Riscos — ver sim, editar não.
        canViewQualitySystem: true, canEditQualitySystem: false,
        // Qualidade (SiAC) fase 2 (26/11/2026): inspecionar e aprovar inspeção de serviço controlado.
        // false EXPLÍCITO aqui: o reduce de owner/admin abaixo liga (é o que o banco faz —
        // `_qualidade_pode`), e member/viewer herdam o false de `baseViewer` (sem herança de Obras).
        canInspectQualitySystem: false, canReleaseQualitySystem: false,
        // Diretoria / ÒPURA CEO (17/11/2026): desligada para todos os cargos, admin inclusive;
        // só liga quem marcar aqui (utils/permissaoDiretoria.ts, conferida também no banco).
        canViewDiretoria: false, canEditDiretoria: false,
        // WhatsApp da empresa / OpenWA (23/11/2026): mesmo modelo da Diretoria — desligada para
        // todos, só liga quem marcar (utils/permissaoWhatsappEmpresa.ts, conferida no banco: `wa_pode_usar`).
        canUseWhatsappEmpresa: false,
        canEditLabor: false,
        // Gestão de treinamentos fora do RH (16/10/2026). Mesmo padrão do RH:
        // ver sim, editar não. Membro já gravado SEM a chave herda do RH (ver
        // `effectivePerms` abaixo e utils/permissaoTreinamentos.ts).
        canViewTrainings: true, canEditTrainings: false,
        canViewPayroll: true, canEditPayroll: false,
        canViewTimeTracking: true, canEditTimeTracking: false,
        canViewEsocial: true, canEditEsocial: false,
        canViewSst: true, canEditSst: false,
        canViewIncentives: true, canEditIncentives: false,
        canViewPartnerComp: true, canEditPartnerComp: false,
        canViewRecruitment: true, canEditRecruitment: false,
        canViewP2P: true, canEditP2P: false,
        canViewProcurementPlan: true, canEditProcurementPlan: false,
        canViewSupplyContracts: true, canEditSupplyContracts: false,
        canViewQuotations: true, canEditQuotations: false,
        canViewInventory: true, canEditInventory: false,
        canViewFpa: true, canEditFpa: false,
        canViewReceivables: true, canEditReceivables: false,
        canViewPayables: true, canEditPayables: false,
        canViewTaxPayables: true, canEditTaxPayables: false,
        canViewBoletos: true, canEditBoletos: false,
        canViewBankReconciliation: true, canEditBankReconciliation: false,
        canViewFinancialApproval: true, canEditFinancialApproval: false,
        canViewDunning: true, canEditDunning: false,
        canViewFinancialIntelligence: true,
        canViewControladoria: true, canEditControladoria: false,
        canEditFiscal: false,
        canEditSales: false,
        canEditRentals: false,
        canViewServiceContracts: true, canEditServiceContracts: false,
        canViewServicesCrm: true, canEditServicesCrm: false,
        canViewDevelopments: true, canEditDevelopments: false,
        canViewRegulatoryMap: true, canEditRegulatoryMap: false,
        canViewOpportunities: true, canEditOpportunities: false,
        canEditImovib: false,
        canViewAppraisal: true, canEditAppraisal: false,
        canViewPartnerPortal: true, canEditPartnerPortal: false,
        canEditPro: false,
        canEditOffices: false,
        canViewReformas: true, canEditReformas: false,
        canViewCno: true, canEditCno: false,
        // `canViewEcommerce` fica INTENCIONALMENTE ausente: Layout.checkModule dá
        // precedência à permissão do membro sobre a matriz de visibilidade da
        // organização. Defini-la aqui forçaria o módulo visível para todos.
    };

    switch (role) {
        // `owner` = todas as permissões, como o admin. Sem este caso caía no `default` (visitante): promover a
        // proprietário pelo select zerava as permissões da pessoa, e o proprietário aparecia com o padrão de visitante
        // onde a tela usa o padrão do papel como fallback.
        case 'owner':
        case 'admin':
            return {
                ...Object.keys(baseViewer).reduce((acc, key) => ({
                    ...acc,
                    [key]: true
                }), {} as UserPermissions),
                // Diretoria / ÒPURA CEO (17/11/2026): desligada TAMBÉM para owner/admin (decisão 3 do
                // plano). Sem isto o reduce acima ligava ver+editar, e salvar qualquer dado de um
                // admin gravava a permissão — que o banco aceita (`_diretoria_orgs`).
                canViewDiretoria: false, canEditDiretoria: false,
                // WhatsApp da empresa (23/11/2026): idem — o reduce ligava a flag, e o banco
                // (`wa_pode_usar`) aceitaria o envio pelo número do ÒPURA de qualquer admin.
                canUseWhatsappEmpresa: false,
            };
        case 'member':
            // `member` = operacional: edita o que produz obra/compra/venda,
            // mas não mexe em cadastro mestre, organização, contábil, RH
            // sensível, aprovações nem configurações.
            return {
                ...baseViewer,
                canEditBudget: true,
                canEditCompositions: true,
                canEditPlanning: true,
                canEditDiary: true,
                canEditOrders: true,
                canEditReceipts: true,
                canEditFinancial: true,
                canEditTechnicalData: true,

                canEditTasks: true,
                canEditProjects: true,
                canEditStructural: true,
                canEditAreaEngine: true,
                canEditOperational: true,
                canEditQuality: true,
                canEditWarranty: true,
                canEditRisks: true,
                canEditQualitySystem: true,
                canEditP2P: true,
                canEditProcurementPlan: true,
                canEditSupplyContracts: true,
                canEditQuotations: true,
                canEditInventory: true,
                canEditReceivables: true,
                canEditPayables: true,
                canEditBoletos: true,
                canEditBankReconciliation: true,
                canEditSales: true,
                canEditRentals: true,
                canEditServiceContracts: true,
                canEditServicesCrm: true,
                canEditDevelopments: true,
                canEditImovib: true,
                canEditAppraisal: true,
                canEditDocs: true,
                canEditProcesses: true,
            };
        case 'viewer':
            return baseViewer;
        default:
            return baseViewer;
    }
};

// Produtos Òpura disponíveis
const PRODUCTS: { id: ProductContext; label: string; icon: string; color: string; description: string }[] = [
    { id: 'platform', label: 'Plataforma', icon: '🏗️', color: 'blue', description: 'Construtoras, incorporadoras e engenheiros' },
    { id: 'pro',      label: 'Òpura Pro',  icon: '⚡', color: 'orange', description: 'Autônomos, prestadores e contratantes' },
    { id: 'offices',  label: 'Offices',    icon: '🎨', color: 'violet', description: 'Arquitetos e designers de interiores' },
    { id: 'ecommerce', label: 'E-commerce', icon: '🛡️', color: 'blue', description: 'Governança operacional e controle do regime TTS' },
];

// Módulos disponíveis por produto
const MODULES_BY_PRODUCT: Record<ProductContext, { key: string; label: string; description: string }[]> = {
    platform: [
        { key: 'obras',      label: 'Engenharia / Obras',               description: 'Obras, Orçamentos, Cronogramas e Composições' },
        { key: 'compras',    label: 'Suprimentos / Compras',            description: 'Solicitações, Pedidos, Cotações, Recebimento e Contratos' },
        { key: 'rh',         label: 'Mão de Obra / RH',                 description: 'Colaboradores, Equipes, Ponto, Folha e SST' },
        // Sem valor gravado na matriz, segue o que o cargo tem em "Mão de Obra / RH".
        { key: 'treinamentos', label: 'Treinamentos',                   description: 'Catálogo, atribuições, registros e Portal de Treinamentos (colaboradores e terceirizados)' },
        { key: 'crm',        label: 'Comercial & Vendas',               description: 'Espelho de vendas e CRM de serviços' },
        { key: 'rentals',    label: 'Comercial — Locações',             description: 'Gestão de locações, contratos de aluguel e inadimplência' },
        { key: 'incorporacao', label: 'Viabilidade Imobiliária',        description: 'Estudos e simulações financeiras de empreendimentos' },
        { key: 'fiscal',     label: 'Fiscal & NF-e',                    description: 'Notas fiscais eletrônicas e automação de impostos' },
        // A chave segue `quality` (persistida nos planos já contratados); só o
        // rótulo acompanha a consolidação de 2026-08-26.
        { key: 'quality',    label: 'Pós-Obra & Garantia',              description: 'Chamados de assistência técnica, prazos NBR 17170 e SLAs' },
        // Sem valor gravado na matriz, segue o que o cargo tem em "Engenharia / Obras".
        { key: 'riscos',     label: 'Riscos',                           description: 'Registro, avaliação e tratamento de riscos do empreendimento, da obra e do contrato' },
        // Qualidade (SiAC) (25/11/2026): sem valor gravado, segue o cargo em "Engenharia / Obras".
        { key: 'qualidade_siac', label: 'Qualidade (SiAC)',            description: 'Sistema de gestão da qualidade da obra (PBQP-H/SiAC): lista de serviços e materiais controlados, procedimentos, treinamentos e o painel do nível' },
        { key: 'pro',       label: 'ÒPURA Pro (Add-on)',               description: 'Modelos rápidos de orçamento para prestadores' },
        { key: 'offices',    label: 'ÒPURA Offices (Add-on)',           description: 'Projetos e especificações de arquitetura/design' },
        { key: 'ecommerce',  label: 'ÒPURA E-commerce (Add-on)',        description: 'Governança operacional e conformidade TTS' },
    ],
    pro: [
        { key: 'pro',        label: 'ÒPURA Pro',                        description: 'Modelos e estimativas rápidas de orçamento' },
    ],
    offices: [
        { key: 'offices',    label: 'ÒPURA Offices',                    description: 'Projetos e especificações de arquitetura/design' },
        { key: 'crm',        label: 'CRM de Serviços',                  description: 'Contratos e gestão de clientes de arquitetura' },
    ],
    ecommerce: [
        { key: 'ecommerce',  label: 'ÒPURA E-commerce',                 description: 'Dashboard de conformidade, mapa físico e checklists' },
    ],
};

// §19.1/§20: título e subtítulo mudam junto com a aba ativa — cada aba troca o
// assunto inteiro da tela (membros × cargos-template × visibilidade por papel).
const SUBTAB_HEADERS: Record<'members' | 'roles' | 'visibility', { title: string; subtitle: string }> = {
    members: { title: 'Usuários', subtitle: 'Gerencie os membros desta organização e suas permissões individuais.' },
    roles: { title: 'Cargos Customizados', subtitle: 'Templates de permissões reutilizáveis para aplicar a múltiplos membros.' },
    visibility: { title: 'Visibilidade de Módulos', subtitle: 'Defina quais módulos cada papel enxerga por padrão, por produto Òpura.' },
};

// Espelha a navegação real de `components/Layout.tsx`. Ao adicionar um item novo
// ao menu lateral, adicione a permissão correspondente aqui — e a chave em
// `UserPermissions` (types/users.ts) + o default em `getDefaultPermissions`.
export const DETAILED_PERMISSIONS: { group: string; title: string; view: string; edit?: string }[] = [
    // --- Geral ---
    { group: 'Geral', title: 'Central de Controle', view: 'canViewCommandCenter' },
    { group: 'Geral', title: 'Minhas Tarefas', view: 'canViewTasks', edit: 'canEditTasks' },
    { group: 'Geral', title: 'Notificações', view: 'canViewNotifications' },
    // Diretoria / ÒPURA CEO (17/11/2026, docs/planos/2026-11-17-opura-ceo.md): o banco confere
    // as mesmas flags no painel e nas gravações (`_diretoria_orgs`). Vem desligada.
    // Grupo PRÓPRIO: no grupo "Geral", marcar o grupo inteiro (para dar Tarefas a alguém) ligava junto o
    // painel da diretoria (revisão de 17/11).
    { group: 'Diretoria', title: 'Diretoria (CEO)', view: 'canViewDiretoria', edit: 'canEditDiretoria' },
    // WhatsApp da empresa / OpenWA (23/11/2026): o banco confere a flag (`wa_pode_usar`). Vem desligada.
    // Grupo PRÓPRIO pelo mesmo motivo da Diretoria: marcar o grupo inteiro não pode ligá-la de carona.
    { group: 'WhatsApp', title: 'Usar o WhatsApp da empresa', view: 'canUseWhatsappEmpresa' },

    // --- Inteligência de Negócios ---
    { group: 'Inteligência de Negócios', title: 'BI Executivo', view: 'canViewBi' },
    { group: 'Inteligência de Negócios', title: 'ÒPURA Relatórios', view: 'canViewOpuraReports' },
    { group: 'Inteligência de Negócios', title: 'Central de Obras', view: 'canViewCentralObra' },
    { group: 'Inteligência de Negócios', title: 'Central de Clientes', view: 'canViewCentralCliente' },
    { group: 'Inteligência de Negócios', title: 'Central de Fornecedores', view: 'canViewCentralFornecedor' },
    { group: 'Inteligência de Negócios', title: 'ÒPURA Market', view: 'canViewMarket' },
    { group: 'Inteligência de Negócios', title: 'Governança Corporativa', view: 'canViewGovernance', edit: 'canEditGovernance' },

    // --- Corporativo ---
    { group: 'Corporativo', title: 'Minha Organização', view: 'canViewOrganization', edit: 'canEditOrganization' },
    { group: 'Corporativo', title: 'Clientes', view: 'canViewClients', edit: 'canEditClients' },
    { group: 'Corporativo', title: 'Fornecedores', view: 'canViewSuppliers', edit: 'canEditSuppliers' },
    { group: 'Corporativo', title: 'Investidores', view: 'canViewInvestors', edit: 'canEditInvestors' },
    { group: 'Corporativo', title: 'Contas Bancárias', view: 'canViewBankAccounts', edit: 'canEditBankAccounts' },
    { group: 'Corporativo', title: 'Centros de Custo', view: 'canViewCostCenters', edit: 'canEditCostCenters' },
    { group: 'Corporativo', title: 'Plano de Contas', view: 'canViewChartOfAccounts', edit: 'canEditChartOfAccounts' },
    { group: 'Corporativo', title: 'Gestão de Ativos', view: 'canViewAssets', edit: 'canEditAssets' },
    { group: 'Corporativo', title: 'Gestão de Documentos', view: 'canViewDocs', edit: 'canEditDocs' },
    { group: 'Corporativo', title: 'Processos', view: 'canViewProcesses', edit: 'canEditProcesses' },
    { group: 'Corporativo', title: 'Cadastros (Dados Mestres)', view: 'canViewMasterData', edit: 'canEditMasterData' },

    // --- Engenharia ---
    { group: 'Engenharia', title: 'Obras', view: 'canViewProjects', edit: 'canEditProjects' },
    { group: 'Engenharia', title: 'Orçamento', view: 'canViewBudget', edit: 'canEditBudget' },
    { group: 'Engenharia', title: 'Composições', view: 'canViewCompositions', edit: 'canEditCompositions' },
    { group: 'Engenharia', title: 'Planejamento', view: 'canViewPlanning', edit: 'canEditPlanning' },
    { group: 'Engenharia', title: 'Relatórios de Engenharia', view: 'canViewReports', edit: 'canEditReports' },
    { group: 'Engenharia', title: 'Dados Técnicos', view: 'canViewTechnicalData', edit: 'canEditTechnicalData' },
    { group: 'Engenharia', title: 'Ferragem & Aço (Estrutural)', view: 'canViewStructural', edit: 'canEditStructural' },
    { group: 'Engenharia', title: 'Tipos e Templates de Obra', view: 'canViewProjectTemplates', edit: 'canEditProjectTemplates' },

    // --- Operação de Obra ---
    { group: 'Operação de Obra', title: 'Controle Operacional', view: 'canViewOperational', edit: 'canEditOperational' },
    { group: 'Operação de Obra', title: 'Diário de Obra', view: 'canViewDiary', edit: 'canEditDiary' },
    { group: 'Operação de Obra', title: 'Diário de Obra — aprovar e recusar registros', view: 'canApproveDiary' },
    // "Qualidade e Entrega" foi consolidado em Pós-Obra & Garantia em 2026-08-26
    // (docs/planos/2026-08-26-consolidar-qualidade-em-garantia.md). Eram DUAS
    // linhas aqui, mas o roteador só consulta `canViewQuality`
    // (AppRouter.tsx: `isModuleAllowed('canViewQuality', 'quality')`) —
    // `canViewWarranty`/`canEditWarranty` eram chaves órfãs: marcar ou desmarcar
    // não mudava nada, e a tela sugeria dois módulos onde há um. A chave
    // `canViewQuality` fica como está: está persistida nos perfis já gravados.
    { group: 'Operação de Obra', title: 'Pós-Obra e Garantia', view: 'canViewQuality', edit: 'canEditQuality' },
    // Riscos (14/11/2026, docs/planos/2026-11-13-modulo-riscos.md F1.4): o roteador
    // consulta `canViewRisks` (AppRouter) e a tela, `canEditRisks`. Sem valor
    // gravado, herda de Obras (utils/permissaoRiscos.ts).
    { group: 'Operação de Obra', title: 'Riscos', view: 'canViewRisks', edit: 'canEditRisks' },
    // Qualidade (SiAC) (25/11/2026): sem valor gravado, herda de Obras (utils/permissaoQualidadeSiac.ts).
    { group: 'Operação de Obra', title: 'Qualidade (SiAC)', view: 'canViewQualitySystem', edit: 'canEditQualitySystem' },
    // Qualidade (SiAC) fase 2 (26/11/2026): sem herança; dono/admin sempre podem (o banco confere
    // `_qualidade_pode` na organização dona do SGQ da OE — utils/permissaoQualidadeSiac.ts).
    { group: 'Operação de Obra', title: 'Qualidade — inspecionar serviço controlado', view: 'canInspectQualitySystem' },
    { group: 'Operação de Obra', title: 'Qualidade — aprovar inspeção', view: 'canReleaseQualitySystem' },

    // --- Treinamentos --- (saiu de dentro do RH em 16/10/2026: quem gerencia
    // treinamento não é só o RH — segurança do trabalho, engenharia de obra)
    { group: 'Treinamentos', title: 'Gestão de treinamentos (catálogo, atribuições, registros, Portal de Treinamentos)', view: 'canViewTrainings', edit: 'canEditTrainings' },

    // --- Recursos Humanos ---
    { group: 'Recursos Humanos', title: 'Mão de Obra / RH', view: 'canViewLabor', edit: 'canEditLabor' },
    { group: 'Recursos Humanos', title: 'Folha de Pagamento', view: 'canViewPayroll', edit: 'canEditPayroll' },
    { group: 'Recursos Humanos', title: 'Ponto e Banco de Horas', view: 'canViewTimeTracking', edit: 'canEditTimeTracking' },
    { group: 'Recursos Humanos', title: 'eSocial', view: 'canViewEsocial', edit: 'canEditEsocial' },
    { group: 'Recursos Humanos', title: 'SST e EPIs', view: 'canViewSst', edit: 'canEditSst' },
    { group: 'Recursos Humanos', title: 'Incentivos & Produtividade', view: 'canViewIncentives', edit: 'canEditIncentives' },
    { group: 'Recursos Humanos', title: 'Remuneração Societária', view: 'canViewPartnerComp', edit: 'canEditPartnerComp' },
    { group: 'Recursos Humanos', title: 'Recrutamento', view: 'canViewRecruitment', edit: 'canEditRecruitment' },

    // --- Suprimentos ---
    { group: 'Suprimentos', title: 'Fluxo Integrado (P2P)', view: 'canViewP2P', edit: 'canEditP2P' },
    { group: 'Suprimentos', title: 'Plano de Aquisições', view: 'canViewProcurementPlan', edit: 'canEditProcurementPlan' },
    { group: 'Suprimentos', title: 'Contratos de Suprimentos', view: 'canViewSupplyContracts', edit: 'canEditSupplyContracts' },
    { group: 'Suprimentos', title: 'Cotações', view: 'canViewQuotations', edit: 'canEditQuotations' },
    { group: 'Suprimentos', title: 'Pedidos', view: 'canViewOrders', edit: 'canEditOrders' },
    { group: 'Suprimentos', title: 'Recebimento', view: 'canViewReceipts', edit: 'canEditReceipts' },
    { group: 'Suprimentos', title: 'Almoxarifado', view: 'canViewInventory', edit: 'canEditInventory' },

    // --- Financeiro ---
    { group: 'Financeiro', title: 'Financeiro (Geral)', view: 'canViewFinancial', edit: 'canEditFinancial' },
    { group: 'Financeiro', title: 'FP&A', view: 'canViewFpa', edit: 'canEditFpa' },
    { group: 'Financeiro', title: 'Contas a Receber', view: 'canViewReceivables', edit: 'canEditReceivables' },
    { group: 'Financeiro', title: 'Contas a Pagar', view: 'canViewPayables', edit: 'canEditPayables' },
    { group: 'Financeiro', title: 'Tributos a Pagar', view: 'canViewTaxPayables', edit: 'canEditTaxPayables' },
    { group: 'Financeiro', title: 'Boletos', view: 'canViewBoletos', edit: 'canEditBoletos' },
    { group: 'Financeiro', title: 'Conciliação Bancária', view: 'canViewBankReconciliation', edit: 'canEditBankReconciliation' },
    { group: 'Financeiro', title: 'Aprovações Financeiras', view: 'canViewFinancialApproval', edit: 'canEditFinancialApproval' },
    { group: 'Financeiro', title: 'Cobrança Automática', view: 'canViewDunning', edit: 'canEditDunning' },
    { group: 'Financeiro', title: 'Inteligência Financeira', view: 'canViewFinancialIntelligence' },
    { group: 'Financeiro', title: 'Controladoria', view: 'canViewControladoria', edit: 'canEditControladoria' },
    { group: 'Financeiro', title: 'Fiscal e NF-e', view: 'canViewFiscal', edit: 'canEditFiscal' },

    // --- Comercial ---
    { group: 'Comercial', title: 'Vendas de Ativos', view: 'canViewSales', edit: 'canEditSales' },
    { group: 'Comercial', title: 'Locações', view: 'canViewRentals', edit: 'canEditRentals' },
    { group: 'Comercial', title: 'Contratos de Serviço', view: 'canViewServiceContracts', edit: 'canEditServiceContracts' },
    { group: 'Comercial', title: 'CRM de Serviços', view: 'canViewServicesCrm', edit: 'canEditServicesCrm' },

    // --- Incorporação ---
    { group: 'Incorporação', title: 'Empreendimentos', view: 'canViewDevelopments', edit: 'canEditDevelopments' },
    // Desde 14/10/2026 a EDIÇÃO vale de fato: classificar/hipóteses na tela Áreas NBR 12721 da Planta,
    // aprovar a versão e levar a fração ao Empreendimento (conferida também no banco, nas RPCs).
    // As chaves mantêm o nome do Motor antigo para não perder o que já está gravado nos membros.
    { group: 'Incorporação', title: 'Áreas NBR 12721 (Planta)', view: 'canViewAreaEngine', edit: 'canEditAreaEngine' },
    { group: 'Incorporação', title: 'Mapa Regulatório', view: 'canViewRegulatoryMap', edit: 'canEditRegulatoryMap' },
    { group: 'Incorporação', title: 'Oportunidades', view: 'canViewOpportunities', edit: 'canEditOpportunities' },
    { group: 'Incorporação', title: 'Estudos de Viabilidade (Imovib)', view: 'canViewImovib', edit: 'canEditImovib' },
    { group: 'Incorporação', title: 'Laudo de Avaliação', view: 'canViewAppraisal', edit: 'canEditAppraisal' },

    // --- Portais ---
    { group: 'Portais', title: 'Portal do Cliente', view: 'canViewClientPortal', edit: 'canEditClientPortal' },
    { group: 'Portais', title: 'Portal do Investidor', view: 'canViewInvestorPortal', edit: 'canEditInvestorPortal' },
    { group: 'Portais', title: 'Portal do Fornecedor', view: 'canViewSupplierPortal', edit: 'canEditSupplierPortal' },
    { group: 'Portais', title: 'Portal do Corretor', view: 'canViewBrokerPortal', edit: 'canEditBrokerPortal' },
    { group: 'Portais', title: 'Portal de Parceiros', view: 'canViewPartnerPortal', edit: 'canEditPartnerPortal' },

    // --- Especialidades ÒPURA ---
    { group: 'Especialidades ÒPURA', title: 'ÒPURA Pro', view: 'canViewPro', edit: 'canEditPro' },
    { group: 'Especialidades ÒPURA', title: 'ÒPURA Offices', view: 'canViewOffices', edit: 'canEditOffices' },
    { group: 'Especialidades ÒPURA', title: 'ÒPURA Reformas', view: 'canViewReformas', edit: 'canEditReformas' },
    { group: 'Especialidades ÒPURA', title: 'ÒPURA CNO e Previdência', view: 'canViewCno', edit: 'canEditCno' },
    { group: 'Especialidades ÒPURA', title: 'ÒPURA E-commerce / TTS', view: 'canViewEcommerce', edit: 'canEditEcommerce' },

    // --- Sistema ---
    { group: 'Sistema', title: 'Configurações', view: 'canViewSettings', edit: 'canEditSettings' },
    { group: 'Sistema', title: 'Gestão de Usuários', view: 'canManageUsers' },
];

// Ordem de exibição dos grupos = ordem em que aparecem na lista acima.
const PERMISSION_GROUPS: { group: string; modules: typeof DETAILED_PERMISSIONS }[] =
    DETAILED_PERMISSIONS.reduce((acc, module) => {
        const bucket = acc.find(g => g.group === module.group);
        if (bucket) bucket.modules.push(module);
        else acc.push({ group: module.group, modules: [module] });
        return acc;
    }, [] as { group: string; modules: typeof DETAILED_PERMISSIONS }[]);

const OrganizationUsers: React.FC<OrganizationUsersProps> = ({
    organizationId,
    orgName,
    onBack,
    abrirMembroId,
    onAbriuMembro,
    members = [],
    onUpdateMembers,
    customRoles = [],
    onUpdateCustomRoles,
    onUpdateAll
}) => {
    const { currentProfile, session, organizations } = useStore();
    const currentOrg = organizations.find(o => o.id === organizationId);
    
    const userEmail = session?.user?.email?.toLowerCase() || '';
    const isDevEmail = temAcessoTotal(userEmail);
    
    // O usuário é desenvolvedor?
    const isDeveloper = isDevEmail;
    
    // O usuário é admin na organização?
    const memberSelf = members.find(m => m.email.toLowerCase() === userEmail);
    const isAdmin = memberSelf?.role === 'admin' || isDeveloper;
    // Quem pode promover a proprietário: proprietário e admin da organização (e o desenvolvedor) — mesma regra da RLS.
    const podePromoverProprietario = memberSelf?.role === 'owner' || memberSelf?.role === 'admin' || isDeveloper;

    const [activeSubTab, setActiveSubTab] = useState<'members' | 'roles' | 'visibility'>('members');
    const [memberSearch, setMemberSearch] = usePersistedState<string>('organizationUsersMembersSearch', '');
    const memberColumns = useTableColumns(MEMBER_COLUMNS, 'organizationUsersMembersColumns');
    const cols = useResizableColumns(MEMBER_COL_WIDTHS, 'organizationUsersMembersColWidths');
    // NUNCA w-full/100% com table-layout:fixed — ver ui_ux_guia_unificado.md §6.1
    // (a largura precisa ser a soma exata das colunas visíveis).
    const memberTableTotalWidth = ['code', 'name', 'email', 'role', 'joinedAt']
        .reduce((sum, key) => sum + (memberColumns.visibleColumns.includes(key) ? cols.getWidth(key) : 0), 0)
        + cols.getWidth('actions');
    const sortedMembers = React.useMemo(() => {
        const term = memberSearch.trim().toLowerCase();
        const filtered = !term ? members : members.filter(m =>
            m.name.toLowerCase().includes(term) ||
            m.email.toLowerCase().includes(term) ||
            (m.code || '').toLowerCase().includes(term)
        );
        const dir = memberColumns.sortDirection === 'asc' ? 1 : -1;
        if (memberColumns.sortColumn === 'code') {
            return [...filtered].sort((a, b) => (a.code || '').localeCompare(b.code || '', 'pt-BR', { numeric: true }) * dir);
        }
        if (memberColumns.sortColumn === 'name') {
            return [...filtered].sort((a, b) => a.name.localeCompare(b.name) * dir);
        }
        if (memberColumns.sortColumn === 'email') {
            return [...filtered].sort((a, b) => a.email.localeCompare(b.email) * dir);
        }
        if (memberColumns.sortColumn === 'joinedAt') {
            return [...filtered].sort((a, b) => (new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime()) * dir);
        }
        return filtered;
    }, [members, memberSearch, memberColumns.sortColumn, memberColumns.sortDirection]);

    // "Agrupar" — guia de UI §6.12. Os grupos saem da lista já filtrada e ordenada; as linhas
    // dentro de cada grupo seguem a coluna ordenada no <thead>.
    const agrupamento = useAgrupamento<CampoAgruparMembro>('organizationUsersMembersGroupBy');
    const membrosAgrupados = agrupamento.agrupando;
    const grupos = React.useMemo(
        () => (agrupamento.campo === 'none' ? [] : agruparMembros(sortedMembers, agrupamento.campo, customRoles, agrupamento.direcao)),
        [sortedMembers, agrupamento.campo, agrupamento.direcao, customRoles],
    );
    const entradas: EntradaDaTela<OrganizationMember>[] = React.useMemo(
        () => (membrosAgrupados
            ? entradasDaPagina(grupos, agrupamento.recolhidos)
            : sortedMembers.map((item, indice) => ({ tipo: 'linha' as const, item, indice }))),
        [membrosAgrupados, grupos, agrupamento.recolhidos, sortedMembers],
    );
    const confirm = useConfirm();
    const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const apagarAvisoEm = useApagarAviso(setNotification);
    const notify = (message: string, type: 'success' | 'error' = 'success') => {
        setNotification({ message, type });
        apagarAvisoEm(4500);
    };
    const [activeProductTab, setActiveProductTab] = useState<ProductContext>('platform');

    // Helper: normaliza module_visibility legado (flat) para a nova estrutura por produto
    const normalizeVisibility = (raw: any): ModuleVisibilityConfig => {
        if (!raw) return { platform: {}, pro: {}, offices: {} };
        if (raw.platform !== undefined || raw.pro !== undefined || raw.offices !== undefined) {
            return { platform: raw.platform || {}, pro: raw.pro || {}, offices: raw.offices || {} };
        }
        // Formato legado: tratar como configuração de 'platform'
        return { platform: raw as ProductModuleMap, pro: {}, offices: {} };
    };

    // Visibilidade de Módulos State
    const [visibilitySettings, setVisibilitySettings] = useState<ModuleVisibilityConfig>(() =>
        normalizeVisibility(currentOrg?.settings?.module_visibility)
    );

    React.useEffect(() => {
        if (currentOrg?.settings?.module_visibility !== undefined) {
            setVisibilitySettings(normalizeVisibility(currentOrg.settings.module_visibility));
        }
    }, [currentOrg]);

    /**
     * O que a matriz vale para o cargo: o gravado, senão ligado. Exceção:
     * Treinamentos (saiu do RH em 16/10/2026) sem valor gravado segue o que o
     * cargo tem em "Mão de Obra / RH" — a mesma herança do menu e da rota
     * (utils/permissaoTreinamentos.ts).
     */
    const visivelNaMatriz = (settings: typeof visibilitySettings, roleId: string, moduleKey: string): boolean => {
        const roleSettings = (settings[activeProductTab] || {})[roleId];
        if (roleSettings && roleSettings[moduleKey] !== undefined) return roleSettings[moduleKey];
        if (moduleKey === 'treinamentos') return visivelNaMatriz(settings, roleId, 'rh');
        // Riscos (14/11/2026) sem valor gravado segue "Engenharia / Obras" (utils/permissaoRiscos.ts).
        if (moduleKey === 'riscos') return visivelNaMatriz(settings, roleId, 'obras');
        if (moduleKey === 'qualidade_siac') return visivelNaMatriz(settings, roleId, 'obras');
        return true;
    };

    const handleToggleVisibility = (roleId: string, moduleKey: string) => {
        setVisibilitySettings(prev => {
            const productMap: ProductModuleMap = { ...(prev[activeProductTab] || {}) };
            const defaults: Record<string, boolean> = {};
            MODULES_BY_PRODUCT[activeProductTab].forEach(m => { defaults[m.key] = true; });
            const roleSettings = productMap[roleId] || defaults;
            return {
                ...prev,
                [activeProductTab]: {
                    ...productMap,
                    [roleId]: {
                        ...roleSettings,
                        // Inverte o que a tela mostra (inclui a herança de Treinamentos).
                        [moduleKey]: !visivelNaMatriz(prev, roleId, moduleKey)
                    }
                }
            };
        });
    };

    const getVisibility = (roleId: string, moduleKey: string): boolean =>
        visivelNaMatriz(visibilitySettings, roleId, moduleKey);

    const handleSaveVisibility = async () => {
        try {
            const updatedSettings = {
                ...(currentOrg?.settings || {}),
                module_visibility: visibilitySettings as any
            };
            onUpdateAll({ settings: updatedSettings });
            notify('Configurações de visibilidade de módulos atualizadas com sucesso!', 'success');
        } catch (error) {
            console.error('Erro ao salvar visibilidade de módulos:', error);
            notify('Ocorreu um erro ao salvar as configurações.', 'error');
        }
    };

    // Member State
    const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
    const [newMemberEmail, setNewMemberEmail] = useState('');
    const [newMemberRole, setNewMemberRole] = useState<OrganizationRole>('member');
    const [newMemberCustomRoleId, setNewMemberCustomRoleId] = useState<string>('');
    const [newMemberName, setNewMemberName] = useState('');
    const [newMemberPermissions, setNewMemberPermissions] = useState<UserPermissions>(getDefaultPermissions('member'));
    const [newMemberProductContext, setNewMemberProductContext] = useState<ProductContext>('platform');
    const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
    const [permissionsSearch, setPermissionsSearch] = usePersistedState<string>('orgUsers:permissionsSearch', '');

    // Edit member state
    const [editingMember, setEditingMember] = useState<OrganizationMember | null>(null);
    const [editMemberName, setEditMemberName] = useState('');
    const [editMemberEmail, setEditMemberEmail] = useState('');
    const [editMemberRole, setEditMemberRole] = useState<OrganizationRole>('member');
    const [editMemberProductContext, setEditMemberProductContext] = useState<ProductContext>('platform');
    // Dados de SIGNATÁRIO (Documentos › Ofícios, 07/10/2026): o usuário é quem assina
    // os documentos gerados. Gravados só na linha do membro (updateMemberSignatario).
    const [editCargo, setEditCargo] = useState('');
    const [editDepartmentId, setEditDepartmentId] = useState('');
    const [editPhone, setEditPhone] = useState('');
    const [editRegistro, setEditRegistro] = useState('');
    const [editAssinaturaFile, setEditAssinaturaFile] = useState<File | null>(null);
    const [editAssinaturaPreview, setEditAssinaturaPreview] = useState<string | null>(null);
    const [editSalvando, setEditSalvando] = useState(false);
    const assinaturaInputRef = React.useRef<HTMLInputElement>(null);
    const { departamentos: departamentosDaOrg } = useDepartamentosDaOrg(organizationId ?? null);

    // Invite loading state
    const [isInviting, setIsInviting] = useState(false);
    const [inviteError, setInviteError] = useState<string | null>(null);

    // Convidar a partir de um colaborador do RH (16/11/2026 — docs/planos/2026-11-16-usuarios-convidar-colaborador.md).
    // A lista traz os colaboradores da organização e os disponibilizados para ela.
    const [colaboradoresDaOrg, setColaboradoresDaOrg] = useState<ColaboradorParaConvite[]>([]);
    const [erroColaboradores, setErroColaboradores] = useState(false);
    const [carregandoColaboradores, setCarregandoColaboradores] = useState(false);
    // Convite feito (membro gravado) mas com pendência: o rodapé vira "Fechar" — reenviar o
    // formulário regravaria a ficha e esbarraria no "já é usuário desta organização".
    const [conviteConcluido, setConviteConcluido] = useState(false);
    const [colaboradorTexto, setColaboradorTexto] = useState('');
    const [colaboradorEscolhido, setColaboradorEscolhido] = useState<OpcaoColaborador | null>(null);
    // Vincular a ficha a um login exige owner/admin da organização DO colaborador
    // (gatilho trg_employees_vinculo_so_gestor). Quem pula a trava no banco é is_superadmin()
    // (public.superadmins = temAcessoTotal) — NÃO o group DESENVOLVEDOR, que qualquer membro
    // ganha ao entrar pela "Área do Desenvolvedor" (visto na tela real, 17/11).
    const opcoesColaborador = React.useMemo(
        () => opcoesDeColaborador(colaboradoresDaOrg, members, organizationId ? {
            organizationId,
            nomeDaOrg: id => organizations.find(o => o.id === id)?.name,
            podeVincularNaOrg: id => isDevEmail || ['owner', 'admin'].includes(
                organizations.find(o => o.id === id)?.members?.find(m => (m.email || '').toLowerCase() === userEmail)?.role ?? ''),
        } : undefined),
        [colaboradoresDaOrg, members, organizationId, organizations, isDevEmail, userEmail],
    );
    React.useEffect(() => {
        if (!isInviteModalOpen || !organizationId) return;
        let vivo = true;
        setErroColaboradores(false);
        setCarregandoColaboradores(true);
        laborService.listColaboradoresParaConvite(organizationId)
            .then(lista => { if (vivo) setColaboradoresDaOrg(lista); })
            .catch(() => { if (vivo) setErroColaboradores(true); })
            .finally(() => { if (vivo) setCarregandoColaboradores(false); });
        return () => { vivo = false; };
    }, [isInviteModalOpen, organizationId]);

    // Role State
    const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
    const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
    const [roleFormData, setRoleFormData] = useState<Omit<OrganizationCustomRole, 'id'>>({
        name: '',
        permissions: getDefaultPermissions('member')
    });

    const handleRoleChangeWithDefaults = (role: OrganizationRole) => {
        setNewMemberRole(role);
        setNewMemberCustomRoleId('');
        setNewMemberPermissions(getDefaultPermissions(role));
    };

    const handleCustomRoleSelect = (roleId: string) => {
        setNewMemberCustomRoleId(roleId);
        const selectedRole = customRoles.find(r => r.id === roleId);
        if (selectedRole) {
            setNewMemberPermissions(selectedRole.permissions);
        } else {
            // If "Nenhum" is selected, reset to default member permissions
            setNewMemberPermissions(getDefaultPermissions('member'));
        }
    };

    const togglePermission = (perm: keyof UserPermissions) => {
        setNewMemberPermissions(prev => ({
            ...prev,
            [perm]: !prev[perm]
        }));
    };

    const handleInvite = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsInviting(true);
        setInviteError(null);

        const email = newMemberEmail.trim().toLowerCase();
        const colaborador = colaboradorEscolhido;
        const pendenciasDaFicha: string[] = [];
        let fichaNegadaPorPermissao = false;

        // E-mail de quem já é membro: o upsert por (organização, e-mail) sobrescreveria o papel e
        // as permissões dessa pessoa com os do convite (rebaixaria um admin a membro, calado).
        if (members.some(m => (m.email || '').trim().toLowerCase() === email)) {
            setIsInviting(false);
            setInviteError(colaborador
                ? 'Este e-mail já é de um usuário desta organização. Para vincular a ficha a ele, use RH › Colaboradores › Usuário do sistema.'
                : 'Este e-mail já é de um usuário desta organização.');
            return;
        }

        // 1) Ficha sem e-mail recebe o digitado ANTES do convite. Ficha que já tem e-mail
        //    não muda: o login pode usar outro endereço (desenho › "Não pode acontecer").
        if (colaborador && !colaborador.email) {
            try {
                await laborService.updateEmployee(colaborador.id, { email });
            } catch (err: unknown) {
                const motivo = motivoDoErroNaFicha(err);
                fichaNegadaPorPermissao ||= motivo.semPermissao;
                pendenciasDaFicha.push(comPonto(`O e-mail não foi gravado na ficha do colaborador: ${motivo.texto}`));
            }
        }

        const newMember: OrganizationMember = {
            id: crypto.randomUUID(),
            name: newMemberName,
            email,
            role: newMemberRole,
            customRoleId: newMemberCustomRoleId || undefined,
            joinedAt: new Date().toISOString(),
            permissions: newMemberPermissions,
            productContext: newMemberProductContext,
        };

        let emailError: string | null = null;
        // A Edge não manda e-mail para quem já tem conta no sistema (`alreadyRegistered`): a
        // pessoa só entra na organização. O toast não pode dizer "convite enviado" nesse caso.
        let jaTinhaConta = false;
        try {
            if (organizationId) {
                const { data: resposta, error: fnError } = await supabase.functions.invoke('invite-member', {
                    body: { email, name: newMemberName, organizationId, role: newMemberRole },
                });
                if (fnError) emailError = await motivoDaFalhaDaEdge(fnError);
                else if (resposta?.error) emailError = String(resposta.error);
                else jaTinhaConta = !!resposta?.alreadyRegistered;
            }
        } catch (err: unknown) {
            emailError = err instanceof Error ? err.message : 'Erro desconhecido';
        }

        // Always add the member to the local list. Aguardar: quando o e-mail já tinha login,
        // a Edge não cria a linha de membro — quem cria é esta gravação, e o vínculo abaixo
        // precisa dela para achar o `user_id`.
        let erroAoGravarMembro: string | null = null;
        try {
            await onUpdateMembers([...members, newMember]);
        } catch (err: unknown) {
            erroAoGravarMembro = err instanceof Error ? err.message : 'Erro desconhecido';
        }

        // 2) Vínculo ficha → login, só se a ficha ainda não tem um.
        let vinculouAgora = false;
        if (colaborador && !colaborador.userId && organizationId && !erroAoGravarMembro) {
            try {
                // A gravação do membro não avisa quando falha (handleUpsertOrganization só dá
                // um alert e o upsert por membro não confere erro): a prova é a linha existir.
                const membro = await organizationService.membroPorEmail(organizationId, email);
                if (!membro) {
                    erroAoGravarMembro = 'a linha do membro não foi encontrada depois de gravar';
                } else if (membro.userId) {
                    await laborService.updateEmployee(colaborador.id, { user_id: membro.userId });
                    vinculouAgora = true;
                } else {
                    pendenciasDaFicha.push('O colaborador não foi vinculado ao login: a conta de acesso ainda não existe.');
                }
            } catch (err: unknown) {
                const motivo = motivoDoErroNaFicha(err);
                fichaNegadaPorPermissao ||= motivo.semPermissao;
                pendenciasDaFicha.push(comPonto(`O colaborador não foi vinculado ao login: ${motivo.texto}`));
            }
        }
        setIsInviting(false);

        if (erroAoGravarMembro && colaborador && !colaborador.userId) {
            pendenciasDaFicha.push('O colaborador não foi vinculado ao login.');
        }
        if (emailError || erroAoGravarMembro || pendenciasDaFicha.length > 0) {
            const partes = [
                erroAoGravarMembro
                    ? comPonto(`O membro não foi gravado na organização: ${erroAoGravarMembro}`)
                    : emailError
                        ? `${comPonto(`Membro adicionado, mas o e-mail de convite não pôde ser enviado: ${emailError}`)} Para tentar de novo, use "Reenviar convite" na linha do membro.`
                        : 'Membro adicionado.',
                ...pendenciasDaFicha,
                ...(pendenciasDaFicha.length === 0 ? []
                    : fichaNegadaPorPermissao
                        ? ['Peça a um owner ou admin da organização do colaborador para concluir em RH › Colaboradores.']
                        : ['Resolva em RH › Colaboradores.']),
            ];
            setInviteError(partes.join(' '));
            // Membro gravado: não há o que reenviar daqui (o rodapé vira "Fechar").
            // Membro NÃO gravado: "Enviar Convite" continua, para tentar de novo.
            if (!erroAoGravarMembro) setConviteConcluido(true);
        } else {
            setIsInviteModalOpen(false);
            resetInviteForm();
            // Sempre diz o que aconteceu, com ou sem colaborador: calado, quem já tinha conta (em
            // outra organização) parecia ter recebido um e-mail que nunca saiu (28/11/2026).
            const base = jaTinhaConta
                ? `${newMember.name || email} já tinha conta no sistema: entrou na organização sem e-mail de convite`
                : `Convite enviado para ${email}`;
            const ficha = vinculouAgora ? ' — ficha do colaborador vinculada'
                : colaborador?.userId ? ' — a ficha do colaborador já estava vinculada a um login'
                : '';
            const acesso = jaTinhaConta ? ' O acesso é com a senha que a pessoa já usa.' : '';
            notify(`${base}${ficha}.${acesso}`, 'success');
        }
    };

    const fecharConvite = () => {
        setIsInviteModalOpen(false);
        setInviteError(null);
        if (conviteConcluido) {
            resetInviteForm();
            setConviteConcluido(false);
        }
    };

    const resetInviteForm = () => {
        setNewMemberEmail('');
        setNewMemberRole('member');
        setNewMemberCustomRoleId('');
        setNewMemberName('');
        setNewMemberPermissions(getDefaultPermissions('member'));
        setNewMemberProductContext('platform');
        setColaboradorTexto('');
        setColaboradorEscolhido(null);
    };

    const handleOpenEditMember = (member: OrganizationMember) => {
        setEditMemberName(member.name);
        setEditMemberEmail(member.email);
        setEditMemberRole(member.role);
        setEditMemberProductContext(member.productContext || 'platform');
        // Cargo funcional: o gravado, ou o nome do cargo customizado como sugestão.
        setEditCargo(member.cargo ?? (member.customRoleId ? customRoles.find(r => r.id === member.customRoleId)?.name ?? '' : ''));
        setEditDepartmentId(member.departmentId ?? '');
        setEditPhone(member.phone ?? '');
        setEditRegistro(member.registroProfissional ?? '');
        setEditAssinaturaFile(null);
        setEditAssinaturaPreview(null);
        if (member.assinaturaPath) {
            void organizationService.urlAssinaturaMembro(member.assinaturaPath).then(url => setEditAssinaturaPreview(url));
        }
        setEditingMember(member);
    };

    // "Editar" em "Todos os usuários" cai aqui já com a pessoa escolhida: abre a edição dela uma vez só.
    const membroAbertoPorPedido = React.useRef<string | null>(null);
    React.useEffect(() => {
        if (!abrirMembroId || membroAbertoPorPedido.current === abrirMembroId) return;
        const alvo = members.find(m => m.id === abrirMembroId);
        if (!alvo) return;
        membroAbertoPorPedido.current = abrirMembroId;
        handleOpenEditMember(alvo);
        onAbriuMembro?.();
    }, [abrirMembroId, members]);

    const handleEscolherAssinatura = (file: File | null) => {
        setEditAssinaturaFile(file);
        if (file) {
            const fr = new FileReader();
            fr.onload = () => setEditAssinaturaPreview(typeof fr.result === 'string' ? fr.result : null);
            fr.readAsDataURL(file);
        }
    };

    const handleResendInvite = async (member: OrganizationMember) => {
        // Ação (não leitura): o convite é sempre PARA uma organização específica.
        // Com "Todas as organizações" selecionado não há org de destino — avisa
        // em vez de falhar em silêncio (CLAUDE.md REGRA #5, caso 3).
        if (!organizationId) {
            notify('Selecione uma organização específica para reenviar o convite.', 'error');
            return;
        }
        // O reenvio apaga o login ainda não confirmado e cria outro, com id novo. O gatilho do
        // banco reaponta a linha do membro, mas não a ficha do colaborador vinculada a ele —
        // por isso o login de antes é lido aqui e as fichas são reapontadas depois.
        const loginAntes = await organizationService.membroPorEmail(organizationId, member.email)
            .then(m => m?.userId ?? null).catch(() => null);
        const { data, error } = await supabase.functions.invoke('invite-member', {
            body: { email: member.email, name: member.name, organizationId, role: member.role, resend: true },
        });
        if (error) {
            notify(`Não foi possível reenviar o convite: ${await motivoDaFalhaDaEdge(error)}`, 'error');
        } else if (data?.error) {
            notify(`Não foi possível reenviar o convite: ${data.error}`, 'error');
        } else if (data?.alreadyConfirmed) {
            notify(`${member.email} já possui conta ativa no sistema.`, 'error');
        } else {
            const loginDepois = loginAntes
                ? await organizationService.membroPorEmail(organizationId, member.email).then(m => m?.userId ?? null).catch(() => null)
                : null;
            if (loginAntes && loginDepois && loginDepois !== loginAntes) {
                const r = await organizationService.reapontarFichasDoLogin(loginAntes, loginDepois)
                    .catch((err: unknown) => ({ trocadas: 0, falhas: [err instanceof Error ? err.message : 'erro desconhecido'] }));
                if (r.falhas.length > 0) {
                    notify(`Convite reenviado, mas a ficha do colaborador continua ligada ao login antigo (${r.falhas.join('; ')}). Refaça o vínculo em RH › Colaboradores.`, 'error');
                    return;
                }
            }
            notify(`Convite reenviado para ${member.email}`, 'success');
        }
    };

    const handleSaveEditMember = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingMember) return;
        setEditSalvando(true);
        // 1) Dados de signatário: só a linha do membro, antes do caminho antigo
        //    (que reescreve a organização inteira e recarrega tudo).
        let assinaturaPath: string | null | undefined = undefined;
        try {
            if (editAssinaturaFile) {
                const orgId = editingMember && organizationId ? organizationId : null;
                if (!orgId) {
                    notify('Selecione uma organização específica para subir a assinatura.', 'error');
                    setEditSalvando(false);
                    return;
                }
                assinaturaPath = await organizationService.uploadAssinaturaMembro(orgId, editingMember.id, editAssinaturaFile);
            }
            await organizationService.updateMemberSignatario(editingMember.id, {
                cargo: editCargo.trim() || null,
                departmentId: editDepartmentId || null,
                phone: editPhone.trim() || null,
                registroProfissional: editRegistro.trim() || null,
                ...(assinaturaPath !== undefined ? { assinaturaPath } : {}),
            });
        } catch (error) {
            console.error('[OrganizationUsers] Erro ao gravar dados de signatário:', error);
            notify(error instanceof Error ? error.message : 'Não foi possível salvar os dados de assinatura.', 'error');
            setEditSalvando(false);
            return;
        }
        // 2) Nome/e-mail/função: o caminho que já existia.
        onUpdateMembers(members.map(m =>
            m.id === editingMember.id
                ? {
                    ...m, name: editMemberName, email: editMemberEmail.trim().toLowerCase(), role: editMemberRole, productContext: editMemberProductContext, permissions: getDefaultPermissions(editMemberRole),
                    cargo: editCargo.trim() || null, departmentId: editDepartmentId || null, phone: editPhone.trim() || null, registroProfissional: editRegistro.trim() || null,
                    ...(assinaturaPath !== undefined ? { assinaturaPath } : {}),
                }
                : m
        ));
        setEditSalvando(false);
        setEditingMember(null);
    };

    const handleRemoveMember = async (id: string) => {
        const ok = await confirm({
            title: 'Remover membro?',
            message: 'Tem certeza que deseja remover este membro da organização?',
            variant: 'danger',
            confirmLabel: 'Remover',
        });
        if (!ok) return;
        onUpdateMembers(members.filter(m => m.id !== id));
        notify('Membro removido.', 'success');
    };

    // Papel/cargo/permissões de UM membro: grava só esse registro e atualiza a
    // organização no store no mesmo instante (a tela lê `members` de lá via
    // AppRouter → OrganizationList). NÃO passa por onUpdateMembers: aquele caminho
    // reescreve a organização inteira (upsert sequencial de cada membro e cargo)
    // e depois recarrega todas as organizações — era por isso que o checkbox
    // levava segundos para mudar de estado. Se a gravação falhar, o store volta
    // ao que era e o usuário é avisado.
    const persistMemberAccess = async (
        memberId: string,
        patch: { role?: OrganizationRole; customRoleId?: string | null; permissions?: UserPermissions },
    ) => {
        const { organizations: before, setOrganizations } = useStore.getState();
        const applyTo = (orgs: typeof before, fn: (m: OrganizationMember) => OrganizationMember) => orgs.map(o =>
            o.id !== organizationId ? o : { ...o, members: (o.members || []).map(m => (m.id === memberId ? fn(m) : m)) }
        );
        setOrganizations(applyTo(before, m => ({
            ...m,
            ...(patch.role !== undefined && { role: patch.role }),
            ...(patch.customRoleId !== undefined && { customRoleId: patch.customRoleId ?? undefined }),
            ...(patch.permissions !== undefined && { permissions: patch.permissions }),
        })));
        try {
            await organizationService.updateMemberAccess(memberId, patch);
        } catch (error) {
            console.error('[OrganizationUsers] Erro ao gravar acesso do membro:', error);
            const previous = before.find(o => o.id === organizationId)?.members?.find(m => m.id === memberId);
            if (previous) setOrganizations(applyTo(useStore.getState().organizations, () => previous));
            notify('Não foi possível salvar a permissão. Tente novamente.', 'error');
        }
    };

    const handleMemberRoleChange = async (id: string, newRole: OrganizationRole) => {
        const alvo = members.find(m => m.id === id);
        if (!alvo || alvo.role === newRole) return;
        // Promover a proprietário ou rebaixar um proprietário troca as permissões da pessoa pelas da função nova
        // (como toda troca de função) — nas duas pontas do topo da hierarquia vale confirmar antes. Não bloqueia:
        // rebaixar o último proprietário é permitido, só avisa que é o último.
        if (newRole === 'owner') {
            const ok = await confirm({
                title: `Tornar ${alvo.name} proprietário?`,
                message: 'Esta pessoa passa a ter todas as permissões da organização, menos a Diretoria (CEO) e o WhatsApp da empresa, que só ligam para quem os marcar em Permissões detalhadas. O cargo e as permissões atuais são substituídos.',
                variant: 'warning',
                confirmLabel: 'Tornar proprietário',
            });
            if (!ok) return;
        } else if (alvo.role === 'owner') {
            const ultimo = members.filter(m => m.role === 'owner').length === 1;
            const ok = await confirm({
                title: `Deixar de ser proprietário?`,
                message: `${alvo.name} passa a ter a função ${ROTULO_FUNCAO[newRole]}, e as permissões atuais são substituídas pelas dessa função.${ultimo ? ' Esta é a única pessoa com a função de proprietário nesta organização.' : ''}`,
                variant: 'warning',
                confirmLabel: 'Alterar função',
            });
            if (!ok) return;
        }
        void persistMemberAccess(id, {
            role: newRole,
            customRoleId: null,
            permissions: getDefaultPermissions(newRole),
        });
    };

    const handleToggleMemberPermission = (userId: string, perm: keyof UserPermissions) => {
        const m = members.find(x => x.id === userId);
        if (!m) return;
        const currentPerms = m.permissions || getDefaultPermissions(m.role);
        void persistMemberAccess(userId, {
            customRoleId: null, // Clear template link if manually overridden
            // Inverte o que a tela MOSTRA (efetivo), não o valor cru gravado: chave
            // que o membro ainda não tem gravada aparece pelo padrão/herança, e
            // `!undefined` a gravaria como `true` — o clique não desmarcaria nada.
            permissions: { ...currentPerms, [perm]: !effectivePerms(m)[perm] },
        });
    };

    /** Permissões efetivas do membro (as salvas, com o default do papel como fallback). */
    const effectivePerms = (member: OrganizationMember): UserPermissions => {
        const salvas = (member.permissions || {}) as UserPermissions;
        const efetivas: UserPermissions = { ...getDefaultPermissions(member.role), ...salvas };
        // Treinamentos saiu do RH em 16/10/2026: membro gravado antes disso não
        // tem a chave e HERDA o que tem no RH — a tela mostra a herança, igual ao
        // menu e à rota (utils/permissaoTreinamentos.ts).
        if (salvas.canViewTrainings === undefined && salvas.canViewLabor !== undefined) efetivas.canViewTrainings = salvas.canViewLabor;
        if (salvas.canEditTrainings === undefined && salvas.canEditLabor !== undefined) efetivas.canEditTrainings = salvas.canEditLabor;
        // Riscos (14/11/2026): membro gravado antes sem a chave HERDA de Obras (Orçamento),
        // igual ao menu e à rota (utils/permissaoRiscos.ts).
        if (salvas.canViewRisks === undefined && salvas.canViewBudget !== undefined) efetivas.canViewRisks = salvas.canViewBudget;
        if (salvas.canEditRisks === undefined && salvas.canEditBudget !== undefined) efetivas.canEditRisks = salvas.canEditBudget;
        // Qualidade (SiAC) (25/11/2026): idem — herda de Obras (utils/permissaoQualidadeSiac.ts).
        if (salvas.canViewQualitySystem === undefined && salvas.canViewBudget !== undefined) efetivas.canViewQualitySystem = salvas.canViewBudget;
        if (salvas.canEditQualitySystem === undefined && salvas.canEditBudget !== undefined) efetivas.canEditQualitySystem = salvas.canEditBudget;
        return efetivas;
    };

    const isGroupFullyChecked = (member: OrganizationMember, modules: typeof DETAILED_PERMISSIONS) => {
        const perms = effectivePerms(member);
        return modules.every(mod =>
            !!perms[mod.view as keyof UserPermissions] &&
            (!mod.edit || !!perms[mod.edit as keyof UserPermissions])
        );
    };

    /** Marca/desmarca de uma vez todas as permissões de um grupo de módulos. */
    const handleToggleMemberGroup = (member: OrganizationMember, modules: typeof DETAILED_PERMISSIONS) => {
        const next = !isGroupFullyChecked(member, modules);
        const currentPerms = member.permissions || getDefaultPermissions(member.role);
        const patch: Record<string, boolean> = {};
        modules.forEach(mod => {
            patch[mod.view] = next;
            if (mod.edit) patch[mod.edit] = next;
        });
        void persistMemberAccess(member.id, {
            customRoleId: null, // igual ao toggle individual: quebra o vínculo com o template
            permissions: { ...currentPerms, ...patch },
        });
    };

    // Role Management
    const handleSaveRole = (e: React.FormEvent) => {
        e.preventDefault();
        if (editingRoleId) {
            const updatedRoles = customRoles.map(r =>
                r.id === editingRoleId ? { ...roleFormData, id: editingRoleId } : r
            );
            // Perform a single update to the parent to avoid race conditions
            onUpdateAll({
                customRoles: updatedRoles,
                members: members.map(m =>
                    m.customRoleId === editingRoleId ? { ...m, permissions: roleFormData.permissions } : m
                )
            });
        } else {
            const newRole = { ...roleFormData, id: crypto.randomUUID() };
            onUpdateCustomRoles([...customRoles, newRole]);
        }
        setIsRoleModalOpen(false);
        setEditingRoleId(null);
        setRoleFormData({ name: '', permissions: getDefaultPermissions('member') });
    };

    const handleEditRole = (role: OrganizationCustomRole) => {
        setEditingRoleId(role.id);
        setRoleFormData({ name: role.name, permissions: role.permissions });
        setIsRoleModalOpen(true);
    };

    const handleDeleteRole = async (id: string) => {
        const ok = await confirm({
            title: 'Excluir cargo?',
            message: 'Usuários vinculados manterão suas permissões atuais mas perderão o vínculo com este cargo.',
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;
        onUpdateCustomRoles(customRoles.filter(r => r.id !== id));
        onUpdateMembers(members.map(m =>
            m.customRoleId === id ? { ...m, customRoleId: undefined } : m
        ));
        notify('Cargo excluído.', 'success');
    };

    const PermissionCheckbox = ({
        label,
        checked,
        onChange,
        description
    }: {
        label: string;
        checked: boolean | undefined;
        onChange: () => void;
        description: string;
    }) => (
        <div className="flex items-start gap-3 p-2 hover:bg-gray-50 rounded-lg transition-colors cursor-pointer" onClick={onChange}>
            <div className={`mt-1 w-4 h-4 rounded border flex items-center justify-center transition-colors ${checked ? 'bg-blue-600 border-blue-600' : 'bg-white border-gray-300'}`}>
                {checked && <Check className="w-3 h-3 text-white" />}
            </div>
            <div>
                <div className="text-sm font-medium text-gray-900">{label}</div>
                <div className="text-xs text-gray-500">{description}</div>
            </div>
        </div>
    );

    // Membro cuja tela de Permissões Detalhadas está aberta — busca sempre a versão
    // fresca em `members` (não uma cópia presa no momento do clique), já que cada
    // toggle de checkbox atualiza a organização no store (persistMemberAccess) e
    // `members` chega daqui de novo, via AppRouter → OrganizationList.
    const permissionsMember = editingMemberId ? members.find(m => m.id === editingMemberId) || null : null;

    // Toast local — renderizado nas DUAS visões (lista e Permissões detalhadas).
    // Antes só existia na lista, então uma falha ao gravar permissão no detalhe
    // ficaria muda (ver [[project_toast_mudo_useToast_nao_renderizado]]).
    const toastElement = notification && (
        <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
            notification.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
        }`}>
            <AlertCircle className="w-4 h-4 shrink-0" />
            {notification.message}
        </div>
    );

    // Tela dedicada de Permissões Detalhadas — troca o conteúdo da aba "Membros"
    // pelo detalhe, no mesmo padrão de lista→detalhe já usado em
    // ContractDetailView.tsx (seta "voltar" + <h1>, sem overlay/backdrop, o
    // shell/sidebar continua visível). NÃO é modal, painel lateral nem tela cheia.
    if (permissionsMember) {
        const permissionsSearchNormalized = permissionsSearch.trim().toLowerCase();
        const visiblePermissionGroups = PERMISSION_GROUPS
            .map(section => ({
                ...section,
                modules: section.modules.filter(mod => !permissionsSearchNormalized || mod.title.toLowerCase().includes(permissionsSearchNormalized) || section.group.toLowerCase().includes(permissionsSearchNormalized)),
            }))
            .filter(section => section.modules.length > 0);

        return (
            <div className="space-y-6 animate-in fade-in duration-300 pb-4">
                {/* Cabeçalho — mesmo padrão de ContractDetailView.tsx: seta "voltar" +
                    identidade do registro, título em text-2xl (detalhe, não raiz de lista) */}
                <div className="flex items-center gap-4">
                    <button
                        onClick={() => setEditingMemberId(null)}
                        className="p-2.5 bg-white border border-gray-200 rounded-[6px] text-gray-500 hover:text-blue-600 hover:border-blue-200 transition-all shadow-sm active:scale-95 group shrink-0"
                    >
                        <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                    </button>
                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center font-semibold text-sm shrink-0">
                        {permissionsMember.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                            <span className="text-xs font-medium text-blue-600 truncate">{permissionsMember.email}</span>
                            <span className="w-1 h-1 bg-gray-300 rounded-full shrink-0" />
                            <span className="text-xs font-medium text-gray-400">Permissões detalhadas</span>
                        </div>
                        <h1 className="text-2xl font-black text-gray-900 tracking-tight leading-tight truncate">{permissionsMember.name}</h1>
                    </div>
                </div>

                {/* Toolbar de busca — variante desaninhada (§5.1) */}
                <div className="flex flex-wrap gap-2.5 items-center">
                    <div className="relative flex-[1_1_16rem] min-w-0 max-w-md">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                            type="text"
                            placeholder="Buscar módulo ou área..."
                            value={permissionsSearch}
                            onChange={(e) => setPermissionsSearch(e.target.value)}
                            className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                        />
                    </div>
                </div>

                {/* Tabela — container/thead/tbody §6, tipografia §7, separadores §6.6 */}
                <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                {/* §6.3: nenhuma coluna é ordenável por valor único — "Módulo" segue a
                                    ordem fixa dos grupos (Geral → Sistema, espelhando Layout.tsx), e
                                    Visualizar/Editar são toggles, não dado comparável. Exceção legítima
                                    documentada, mesmo padrão da matriz de Visibilidade de Módulos abaixo
                                    neste arquivo (Administrador/Membro/Visualizador também não ordenam). */}
                                <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                    <th className="px-6 py-2 border-r border-gray-100">Módulo</th>
                                    <th className="px-6 py-2 border-r border-gray-100 text-center w-32 last:border-r-0">Visualizar</th>
                                    <th className="px-6 py-2 text-center w-32">Editar</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-200">
                                {visiblePermissionGroups.length === 0 ? (
                                    <tr>
                                        <td colSpan={3} className="px-6 py-8 text-center text-sm text-gray-400">
                                            Nenhum módulo encontrado para "{permissionsSearch}".
                                        </td>
                                    </tr>
                                ) : visiblePermissionGroups.map((section) => (
                                    <React.Fragment key={section.group}>
                                        <tr className="bg-gray-50/70">
                                            <td colSpan={3} className="px-6 py-2">
                                                <div className="flex items-center gap-3">
                                                    <span className="text-xs font-black text-gray-700 uppercase tracking-widest">{section.group}</span>
                                                    <div className="flex-1 h-px bg-gray-200" />
                                                    <button
                                                        type="button"
                                                        onClick={() => handleToggleMemberGroup(permissionsMember, section.modules)}
                                                        className="text-xs font-medium text-blue-600 hover:text-blue-800 hover:bg-blue-50 px-2 py-1 rounded transition-colors shrink-0"
                                                    >
                                                        {isGroupFullyChecked(permissionsMember, section.modules) ? 'Desmarcar tudo' : 'Marcar tudo'}
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                        {section.modules.map((module) => {
                                            const perms = effectivePerms(permissionsMember);
                                            const viewChecked = !!perms[module.view as keyof UserPermissions];
                                            const editChecked = module.edit ? !!perms[module.edit as keyof UserPermissions] : false;
                                            return (
                                                <tr key={module.view} className="hover:bg-gray-50/40 transition-colors">
                                                    <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-700">{module.title}</td>
                                                    <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-center">
                                                        <input
                                                            type="checkbox"
                                                            checked={viewChecked}
                                                            onChange={() => handleToggleMemberPermission(permissionsMember.id, module.view as keyof UserPermissions)}
                                                            className="w-4 h-4 rounded text-blue-600 border-gray-300 focus:ring-blue-500 cursor-pointer"
                                                            title={`Permite ver o módulo ${module.title}.`}
                                                        />
                                                    </td>
                                                    <td className="px-6 py-2.5 text-center">
                                                        {module.edit ? (
                                                            <input
                                                                type="checkbox"
                                                                checked={editChecked}
                                                                onChange={() => handleToggleMemberPermission(permissionsMember.id, module.edit as keyof UserPermissions)}
                                                                className="w-4 h-4 rounded text-blue-600 border-gray-300 focus:ring-blue-500 cursor-pointer"
                                                                title={`Permite salvar alterações no módulo ${module.title}.`}
                                                            />
                                                        ) : (
                                                            <span className="text-gray-300 text-sm" title="Este módulo não tem ação de edição própria">—</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </React.Fragment>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
                {toastElement}
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div>
                {/* Seta de voltar ao lado do título (§23.1) — só quando se chegou por "Todos os usuários". */}
                <div className="flex items-center gap-3">
                    {onBack && (
                        <button
                            type="button"
                            onClick={onBack}
                            title="Voltar para Todos os usuários"
                            aria-label="Voltar para Todos os usuários"
                            className="flex items-center justify-center h-9 w-9 -ml-2 rounded-[6px] text-gray-500 hover:bg-gray-100 hover:text-gray-900 transition-all shrink-0"
                        >
                            <ArrowLeft className="w-5 h-5" />
                        </button>
                    )}
                    <h1 className="text-3xl font-black text-gray-900 tracking-tight">
                        {SUBTAB_HEADERS[activeSubTab].title}{orgName ? ` · ${orgName}` : ''}
                    </h1>
                </div>
                <p className={`text-gray-400 text-sm mt-1.5 font-medium ${onBack ? 'ml-12' : ''}`}>{SUBTAB_HEADERS[activeSubTab].subtitle}</p>
            </div>

            {/* §19.1 — toolbar de abas: card branco próprio + trilho bg-gray-50 */}
            <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                <div role="tablist" onKeyDown={moverEntreAbas} className="flex flex-wrap items-center bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 max-w-full">
                    <button type="button" role="tab" aria-selected={activeSubTab === 'members'} tabIndex={activeSubTab === 'members' ? 0 : -1}
                        onClick={() => setActiveSubTab('members')}
                        className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all ${activeSubTab === 'members' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'}`}
                    >
                        <Users className="w-4 h-4 inline mr-2" />
                        Membros
                    </button>
                    <button type="button" role="tab" aria-selected={activeSubTab === 'roles'} tabIndex={activeSubTab === 'roles' ? 0 : -1}
                        onClick={() => setActiveSubTab('roles')}
                        className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all ${activeSubTab === 'roles' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'}`}
                    >
                        <Briefcase className="w-4 h-4 inline mr-2" />
                        Cargos Customizados
                    </button>
                    {isAdmin && (
                        <button type="button" role="tab" aria-selected={activeSubTab === 'visibility'} tabIndex={activeSubTab === 'visibility' ? 0 : -1}
                            onClick={() => setActiveSubTab('visibility')}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all ${activeSubTab === 'visibility' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'}`}
                        >
                            <Shield className="w-4 h-4 inline mr-2" />
                            Visibilidade de Módulos
                        </button>
                    )}
                </div>
                {activeSubTab === 'members' ? (
                    <button
                        onClick={() => setIsInviteModalOpen(true)}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95"
                    >
                        <Plus className="w-[15px] h-[15px]" />
                        Convidar membro
                    </button>
                ) : activeSubTab === 'roles' ? (
                    <button
                        onClick={() => {
                            setEditingRoleId(null);
                            setRoleFormData({ name: '', permissions: getDefaultPermissions('member') });
                            setIsRoleModalOpen(true);
                        }}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95"
                    >
                        <Plus className="w-[15px] h-[15px]" />
                        Novo cargo
                    </button>
                ) : (
                    <button
                        onClick={handleSaveVisibility}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-emerald-600 text-white rounded-[6px] hover:bg-emerald-700 font-medium text-[13px] transition-all active:scale-95"
                    >
                        <Save className="w-4 h-4" />
                        Salvar configurações
                    </button>
                )}
            </div>

            {activeSubTab === 'members' ? (
                // Toolbar acoplada à tabela (§5.2 do guia): toolbar e tabela dividem um
                // único card — moldura/sombra só no pai, a única linha visível entre os
                // dois é o border-b da toolbar interna.
                <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                    <div className="p-2 border-b border-gray-100 bg-white flex flex-col md:flex-row gap-2.5 items-center">
                        <div className="flex-1 relative w-full">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                                type="text"
                                placeholder="Buscar por nome, e-mail ou código..."
                                value={memberSearch}
                                onChange={(e) => setMemberSearch(e.target.value)}
                                className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                            />
                        </div>
                        <AgruparControles
                            opcoes={OPCOES_AGRUPAR_MEMBRO}
                            campo={agrupamento.campo}
                            onCampo={agrupamento.setCampo}
                            direcao={agrupamento.direcao}
                            onDirecao={agrupamento.setDirecao}
                            chavesDosGrupos={grupos.map(g => g.key)}
                            algumRecolhido={agrupamento.recolhidos.size > 0}
                            onAlternarTodos={agrupamento.alternarTodos}
                            title="Agrupar os membros"
                        />
                        <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                            <ColumnConfigButton
                                columns={MEMBER_COLUMNS}
                                visibleColumns={memberColumns.visibleColumns}
                                showColumnConfig={memberColumns.showColumnConfig}
                                onToggleShow={() => memberColumns.setShowColumnConfig(!memberColumns.showColumnConfig)}
                                onToggleColumn={memberColumns.toggleColumn}
                                onReset={memberColumns.resetColumns}
                            />
                            {/* Ajustar largura ao conteúdo — sob comando explícito, nunca automático (§6.1.2). */}
                            <button
                                onClick={() => cols.autoFit()}
                                className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                                title="Ajustar largura das colunas ao conteúdo"
                            >
                                <MoveHorizontal className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                    <div className="overflow-x-auto">
                        <table ref={cols.tableRef} data-fixas={1} className={`text-left ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: memberTableTotalWidth, minWidth: '100%' }}>
                            <colgroup>
                                {memberColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                    <col key={key} data-col-key={key} style={{ width: `${cols.getWidth(key)}px` }} />
                                ))}
                                {/* espaçador — absorve a folga ANTES de "Ações", senão a borda dela anda a cada resize (§6.1.1) */}
                                <col />
                                <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />
                            </colgroup>
                            <thead>
                                <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                    {memberColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => {
                                        const def = MEMBER_COLUMN_HEADERS[key];
                                        if (!def) return null;
                                        return (
                                            <SortableHeader key={key} colKey={key} label={def.label} sortable={def.sortable !== false} uppercase={false}
                                                sortColumn={memberColumns.sortColumn} sortDirection={memberColumns.sortDirection}
                                                onSort={memberColumns.handleColumnSort}
                                                onMoveColumn={memberColumns.moveColumn}
                                                className={def.className}>
                                                <cols.ResizeHandle colKey={key} />
                                            </SortableHeader>
                                        );
                                    })}
                                    {/* espaçador — casa com o <col /> sem largura, na mesma ordem (§6.1.1) */}
                                    <th aria-hidden="true" className="border-r border-gray-100" />
                                    <th className="px-6 py-2 text-right relative overflow-hidden text-table-header font-semibold text-gray-500">
                                        Ações
                                        <cols.ResizeHandle colKey="actions" />
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-200">
                                {sortedMembers.length === 0 ? (
                                    <tr>
                                        <td colSpan={memberColumns.visibleColumns.length + 2} className="px-6 py-8 text-center text-sm text-gray-400">
                                            Nenhum membro encontrado.
                                        </td>
                                    </tr>
                                ) : (
                                    entradas.map((e) => {
                                        if (e.tipo === 'grupo') return (
                                            <LinhaDeGrupo key={`grupo:${e.grupo.key}`} grupo={e.grupo} recolhido={e.recolhido} continua={e.continua}
                                                colSpan={memberColumns.orderedVisibleColumns.filter(key => key !== 'actions').length + 2}
                                                onAlternar={agrupamento.alternar} semTotal />
                                        );
                                        const member = e.item;
                                        return (
                                        <React.Fragment key={member.id}>
                                            <tr className="hover:bg-blue-50/50 transition-colors">
                                                {memberColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                                    <td key={key} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                                        {renderMemberCell(key, member, { customRoles, onRoleChange: handleMemberRoleChange, podePromoverProprietario })}
                                                    </td>
                                                ))}
                                                {/* espaçador — casa com o <col /> sem largura, antes de "Ações" */}
                                                <td aria-hidden="true" className="border-r border-gray-100"></td>
                                                <td className="px-6 py-2.5 text-right">
                                                    <div className="flex items-center justify-end gap-3">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleOpenEditMember(member)}
                                                            className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-lg transition-all"
                                                        >
                                                            Editar
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditingMemberId(member.id)}
                                                            className="p-1.5 pointer-coarse:p-2 rounded-lg transition-colors text-gray-400 hover:text-blue-600 hover:bg-blue-50"
                                                            title="Permissões"
                                                        >
                                                            <Shield className="w-4 h-4" />
                                                        </button>
                                                        <InlineDisclosureMenu
                                                            menuItems={[
                                                                { icon: <Send className="w-[18px] h-[18px]" />, label: 'Reenviar convite', onClick: () => handleResendInvite(member) },
                                                            ]}
                                                            showDelete
                                                            onDelete={() => handleRemoveMember(member.id)}
                                                        />
                                                    </div>
                                                </td>
                                            </tr>
                                        </React.Fragment>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : activeSubTab === 'roles' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {customRoles.length === 0 ? (
                        <div className="col-span-full py-12 bg-white rounded-xl border-2 border-dashed border-gray-200 flex flex-col items-center justify-center text-gray-400">
                            <Briefcase className="w-12 h-12 mb-2 opacity-20" />
                            <p>Nenhum cargo customizado criado.</p>
                            <button
                                onClick={() => {
                                    setEditingRoleId(null);
                                    setRoleFormData({ name: '', permissions: getDefaultPermissions('member') });
                                    setIsRoleModalOpen(true);
                                }}
                                className="mt-4 text-blue-600 hover:underline font-medium"
                            >
                                Criar o primeiro template
                            </button>
                        </div>
                    ) : (
                        customRoles.map(role => (
                            <div key={role.id} className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm hover:shadow-md transition-all group">
                                <div className="flex items-center justify-between mb-4">
                                    <h4 className="font-bold text-gray-900 group-hover:text-blue-600 transition-colors">{role.name}</h4>
                                    <InlineDisclosureMenu
                                        menuItems={[
                                            {
                                                icon: <SettingsIcon className="w-[18px] h-[18px]" />,
                                                label: 'Editar Cargo',
                                                onClick: () => handleEditRole(role),
                                            },
                                        ]}
                                        showDelete
                                        onDelete={() => handleDeleteRole(role.id)}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <div className="flex flex-wrap gap-1">
                                        {Object.entries(role.permissions)
                                            .filter(([key, val]) => val && key.startsWith('canEdit'))
                                            .slice(0, 3)
                                            .map(([key], i, arr) => (
                                                <span key={key} className="text-xs font-normal text-emerald-700">
                                                    {key.replace('canEdit', '')}{i < arr.length - 1 ? ',' : ''}
                                                </span>
                                            ))}
                                        {Object.values(role.permissions).filter(v => v).length > 3 && (
                                            <span className="text-[9px] text-gray-400 font-medium">+{Object.values(role.permissions).filter(v => v).length - 3} mais</span>
                                        )}
                                    </div>
                                </div>
                                <div className="mt-4 pt-4 border-t border-gray-50 text-xs text-gray-400 italic">
                                    {members.filter(m => m.customRoleId === role.id).length} membros vinculados
                                </div>
                            </div>
                        ))
                    )}
                </div>
            ) : (
                // ── Visibilidade de Módulos por Produto ─────────────────────────────
                <div className="space-y-6 animate-in fade-in duration-300">
                    {/* Aviso informativo */}
                    <div className="p-4 bg-indigo-50/50 border border-indigo-100 rounded-xl text-sm text-indigo-700 flex items-start gap-3">
                        <Shield className="w-5 h-5 mt-0.5 shrink-0 text-indigo-600" />
                        <div>
                            <strong className="block font-bold mb-1">Painel de Controle de Visibilidade</strong>
                            Defina quais módulos ficam visíveis para cada cargo em cada produto Òpura. Administradores sempre têm acesso total. Salve ao terminar.
                        </div>
                    </div>

                    {/* Tabs de produto */}
                    <div className="flex gap-2 flex-wrap">
                        {PRODUCTS.map(p => {
                            const isActive = activeProductTab === p.id;
                            const colorMap: Record<string, string> = {
                                blue:   isActive ? 'bg-blue-600 text-white shadow-lg shadow-blue-200'   : 'bg-blue-50 text-blue-600 hover:bg-blue-100',
                                orange: isActive ? 'bg-orange-500 text-white shadow-lg shadow-orange-200' : 'bg-orange-50 text-orange-600 hover:bg-orange-100',
                                violet: isActive ? 'bg-violet-600 text-white shadow-lg shadow-violet-200' : 'bg-violet-50 text-violet-600 hover:bg-violet-100',
                            };
                            return (
                                <button
                                    key={p.id}
                                    onClick={() => setActiveProductTab(p.id)}
                                    className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition-all ${ colorMap[p.color] }`}
                                >
                                    <span>{p.icon}</span>
                                    <div className="text-left">
                                        <div className="font-black text-xs uppercase tracking-widest">{p.label}</div>
                                        {isActive && <div className="text-[9px] font-medium opacity-80">{p.description}</div>}
                                    </div>
                                </button>
                            );
                        })}
                    </div>

                    {/* Matriz para o produto ativo */}
                    <div className="overflow-x-auto bg-white border border-gray-100 rounded-[10px] shadow-sm">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                {/* §6.3: "Módulo/Recurso" não ordena — é lista fixa e curta (até 11 itens
                                    por produto, MODULES_BY_PRODUCT) na ordem em que aparecem no menu, e as
                                    colunas de papel são toggles, não dado comparável. Mesma exceção
                                    documentada na tabela de Permissões Detalhadas acima. */}
                                <tr className="bg-white border-b border-gray-200 text-xs font-semibold text-gray-700">
                                    <th className="px-6 py-2 min-w-[280px] border-r border-gray-100">Módulo / Recurso</th>
                                    <th className="px-6 py-2 text-center border-r border-gray-100">
                                        <div className="flex flex-col items-center gap-0.5">
                                            <span>Administrador</span>
                                            <span className="text-[9px] text-emerald-500 font-black uppercase">Sempre ativo</span>
                                        </div>
                                    </th>
                                    <th className="px-6 py-2 text-center border-r border-gray-100">Membro</th>
                                    <th className="px-6 py-2 text-center border-r border-gray-100 last:border-r-0">Visualizador</th>
                                    {customRoles.map(role => (
                                        <th key={role.id} className="px-6 py-2 text-center truncate max-w-[150px] border-r border-gray-100 last:border-r-0">{role.name}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-200 text-sm text-gray-700">
                                {MODULES_BY_PRODUCT[activeProductTab].map(modItem => (
                                    <tr key={modItem.key} className="hover:bg-gray-50/40 transition-colors">
                                        <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                            <div className="text-sm font-normal text-gray-700">{modItem.label}</div>
                                            <div className="text-xs text-gray-400 font-medium">{modItem.description}</div>
                                        </td>
                                        {/* Admin: sempre habilitado */}
                                        <td className="px-6 py-2.5 text-center border-r border-gray-100">
                                            <div className="flex justify-center">
                                                <div className="w-5 h-5 rounded-full bg-emerald-100 flex items-center justify-center">
                                                    <Check className="w-3 h-3 text-emerald-600" />
                                                </div>
                                            </div>
                                        </td>
                                        {/* Membro */}
                                        <td className="px-6 py-2.5 text-center border-r border-gray-100">
                                            <div className="flex justify-center">
                                                <input type="checkbox"
                                                    checked={getVisibility('member', modItem.key)}
                                                    onChange={() => handleToggleVisibility('member', modItem.key)}
                                                    className="w-4 h-4 rounded text-blue-600 border-gray-300 focus:ring-blue-500 cursor-pointer"
                                                />
                                            </div>
                                        </td>
                                        {/* Visualizador */}
                                        <td className="px-6 py-2.5 text-center border-r border-gray-100 last:border-r-0">
                                            <div className="flex justify-center">
                                                <input type="checkbox"
                                                    checked={getVisibility('viewer', modItem.key)}
                                                    onChange={() => handleToggleVisibility('viewer', modItem.key)}
                                                    className="w-4 h-4 rounded text-blue-600 border-gray-300 focus:ring-blue-500 cursor-pointer"
                                                />
                                            </div>
                                        </td>
                                        {/* Cargos customizados */}
                                        {customRoles.map(role => (
                                            <td key={role.id} className="px-6 py-2.5 text-center border-r border-gray-100 last:border-r-0">
                                                <div className="flex justify-center">
                                                    <input type="checkbox"
                                                        checked={getVisibility(role.id, modItem.key)}
                                                        onChange={() => handleToggleVisibility(role.id, modItem.key)}
                                                        className="w-4 h-4 rounded text-blue-600 border-gray-300 focus:ring-blue-500 cursor-pointer"
                                                    />
                                                </div>
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <div className="flex justify-end pt-4">
                        <button
                            type="button"
                            onClick={handleSaveVisibility}
                            className="flex items-center px-6 py-3 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition-colors shadow-lg text-sm font-bold active:scale-95"
                        >
                            <Save className="w-4 h-4 mr-2" />
                            Salvar Visibilidade — {PRODUCTS.find(p => p.id === activeProductTab)?.label}
                        </button>
                    </div>
                </div>
            )}


            {/* Edit Member Modal */}
            {editingMember && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                    <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-200 border border-gray-200">
                        <div className="p-6 border-b border-gray-100 flex items-center justify-between">
                            <h3 className="text-lg font-bold text-gray-900">Editar Membro</h3>
                            <button onClick={() => setEditingMember(null)} className="text-gray-400 hover:text-gray-600 p-2 rounded-lg hover:bg-gray-100 transition-colors">
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <form onSubmit={handleSaveEditMember} className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1">Nome</label>
                                <input type="text" required value={editMemberName} onChange={(e) => setEditMemberName(e.target.value)}
                                    className="w-full px-3 h-9 text-sm border border-gray-300 rounded-[6px] outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400" />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1">E-mail</label>
                                <input type="email" required value={editMemberEmail} onChange={(e) => setEditMemberEmail(e.target.value)}
                                    className="w-full px-3 h-9 text-sm border border-gray-300 rounded-[6px] outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400" />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1">Função</label>
                                <select value={editMemberRole} onChange={(e) => setEditMemberRole(e.target.value as OrganizationRole)}
                                    className="w-full px-3 h-9 text-sm border border-gray-300 rounded-[6px] outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400">
                                    <option value="admin">Administrador</option>
                                    <option value="member">Membro</option>
                                    <option value="viewer">Visualizador</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1">Produto Òpura</label>
                                <div className="grid grid-cols-3 gap-2">
                                    {PRODUCTS.map(p => (
                                        <button key={p.id} type="button"
                                            onClick={() => setEditMemberProductContext(p.id)}
                                            className={`flex flex-col items-center gap-1 p-2.5 rounded-xl border-2 transition-all text-table-header font-bold ${
                                                editMemberProductContext === p.id
                                                    ? 'border-blue-500 bg-blue-50 text-blue-700'
                                                    : 'border-gray-200 text-gray-500 hover:border-gray-300'
                                            }`}>
                                            <span className="text-lg">{p.icon}</span>
                                            <span>{p.label}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                            {/* Assinatura de documentos (Documentos › Ofícios) — §30: seção com título + linha,
                                campos curtos em grade, rótulo §21. */}
                            <div className="space-y-4 pt-2">
                                <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                                    <h4 className="text-sm font-semibold text-gray-900">Assinatura de documentos</h4>
                                    <span className="text-xs text-gray-400">impresso nos ofícios gerados pelo sistema</span>
                                </div>
                                <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-semibold text-slate-500">Cargo</label>
                                        <input value={editCargo} onChange={e => setEditCargo(e.target.value)} placeholder="Ex.: Diretor de Engenharia"
                                            className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 enabled:hover:border-gray-400" />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-semibold text-slate-500">Departamento</label>
                                        <select value={editDepartmentId} onChange={e => setEditDepartmentId(e.target.value)}
                                            className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 enabled:hover:border-gray-400">
                                            <option value="">— Sem departamento —</option>
                                            {departamentosDaOrg.map(d => <option key={d.id} value={d.id}>{d.nome}{d.companyNome ? ` · ${d.companyNome}` : ''}</option>)}
                                        </select>
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-semibold text-slate-500">Telefone</label>
                                        <input value={editPhone} onChange={e => setEditPhone(e.target.value)} placeholder="(35) 99999-0000"
                                            className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 enabled:hover:border-gray-400" />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-semibold text-slate-500">Registro profissional (CREA/CAU/OAB)</label>
                                        <input value={editRegistro} onChange={e => setEditRegistro(e.target.value)} placeholder="Ex.: CREA-MG 123456/D"
                                            className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 enabled:hover:border-gray-400" />
                                    </div>
                                    <div className="space-y-1.5 col-span-2">
                                        <label className="text-xs font-semibold text-slate-500">Imagem da assinatura (PNG, JPG ou WebP, até 5 MB)</label>
                                        <div className="flex items-center gap-3">
                                            {/* input escondido + botão: o seletor nativo muda de idioma por navegador (memória do plano de 04/10). */}
                                            <input ref={assinaturaInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
                                                onChange={e => handleEscolherAssinatura(e.target.files?.[0] ?? null)} />
                                            <button type="button" onClick={() => assinaturaInputRef.current?.click()}
                                                className="h-9 px-3.5 bg-white border border-gray-200 text-gray-700 rounded-[6px] hover:bg-gray-50 font-medium text-[13px]">
                                                {editAssinaturaPreview ? 'Trocar imagem' : 'Escolher arquivo'}
                                            </button>
                                            {editAssinaturaPreview
                                                ? <img src={editAssinaturaPreview} alt="Assinatura" className="h-12 max-w-[200px] object-contain border border-gray-100 rounded-[6px] bg-white px-2" />
                                                : <span className="text-sm text-gray-400">Nenhuma imagem</span>}
                                        </div>
                                    </div>
                                </div>
                            </div>
                            {/* Link do celular (Minhas Tarefas sem login) — §30: seção com título + linha.
                                O link é da CONTA (user_id) na organização desta tela; convite antigo só por
                                e-mail ainda não tem conta, então o bloco aparece desligado dizendo o motivo.
                                Os botões do bloco são type="button": estão dentro deste <form>. */}
                            <div className="space-y-4 pt-2">
                                <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                                    <h4 className="text-sm font-semibold text-gray-900">Link do celular</h4>
                                    <span className="text-xs text-gray-400">abre Minhas Tarefas no celular, sem senha</span>
                                </div>
                                {editingMember.userId && organizationId ? (
                                    <LinkDoCelularBloco
                                        userId={editingMember.userId}
                                        orgId={organizationId}
                                        nomePessoa={editMemberName.trim() || editingMember.name}
                                        // O banco só deixa o gestor gerar o link de quem é `member` (papel SALVO,
                                        // não o que está sendo editado no modal); admin/owner geram o próprio e
                                        // visualizador não recebe (revogar continua liberado).
                                        motivoGerarBloqueado={motivoGerarBloqueadoPara(editingMember.role, editingMember.userId === session?.user?.id)}
                                    />
                                ) : (
                                    <div className="space-y-2">
                                        <Button type="button" disabled title={MOTIVO_SEM_CONTA}>Gerar link</Button>
                                        <p className="text-xs text-slate-500">{organizationId ? MOTIVO_SEM_CONTA : 'Não foi possível identificar a organização desta tela.'}</p>
                                    </div>
                                )}
                            </div>
                            <div className="flex justify-end gap-3 pt-2">
                                <button type="button" onClick={() => setEditingMember(null)} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">Cancelar</button>
                                <Button type="submit" disabled={editSalvando}>{editSalvando ? 'Salvando…' : 'Salvar'}</Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Invite Modal */}
            {isInviteModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                    <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl h-full max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200 overflow-hidden border border-gray-200">
                        <div className="p-6 border-b border-gray-100 flex items-center justify-between">
                            <h3 className="text-lg font-bold text-gray-900">Convidar Novo Membro</h3>
                            <button onClick={fecharConvite} className="text-gray-400 hover:text-gray-600 p-2 rounded-lg hover:bg-gray-100 transition-colors">
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <div className="flex-1 overflow-y-auto p-6">

                            <form onSubmit={handleInvite} className="space-y-6">
                                {/* Convidar a partir de um colaborador do RH (guia §7.1.3): preenche nome e
                                    e-mail; quem já é usuário desta organização vem desligado, com o motivo. */}
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <label htmlFor="convite-colaborador" className="block text-xs font-semibold text-slate-500 mb-1">Colaborador (opcional)</label>
                                        <CreatableCombobox<OpcaoColaborador>
                                            id="convite-colaborador"
                                            ariaLabel="Colaborador"
                                            value={colaboradorTexto}
                                            selectedId={colaboradorEscolhido?.id ?? null}
                                            options={opcoesColaborador}
                                            onSelect={o => {
                                                setColaboradorEscolhido(o);
                                                setColaboradorTexto(o.name);
                                                setNewMemberName(o.name);
                                                // ficha sem e-mail não apaga o que já foi digitado
                                                setNewMemberEmail(atual => o.email || atual);
                                            }}
                                            onTextChange={texto => {
                                                setColaboradorTexto(texto);
                                                setColaboradorEscolhido(null);
                                            }}
                                            getHint={o => [o.email || 'sem e-mail', o.cargo, o.origem && `disponibilizado por ${o.origem}`].filter(Boolean).join(' · ')}
                                            getDisabledReason={o => o.motivoDesligado}
                                            placeholder="Buscar colaborador do RH"
                                            disabled={erroColaboradores || carregandoColaboradores}
                                            disabledReason={carregandoColaboradores ? 'Carregando colaboradores…' : 'Não foi possível carregar os colaboradores'}
                                            vazio="Nenhum colaborador ativo nesta organização."
                                            avisoSemVinculo="Nenhum colaborador escolhido — o convite não fica vinculado ao RH."
                                            inputClassName="w-full pl-3 pr-8 h-9 text-sm text-gray-900 placeholder:text-gray-400 border border-gray-300 rounded-[6px] outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50 disabled:cursor-not-allowed"
                                        />
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-semibold text-slate-500 mb-1">Nome</label>
                                        <input
                                            type="text"
                                            required
                                            value={newMemberName}
                                            onChange={(e) => setNewMemberName(e.target.value)}
                                            className="w-full px-3 h-9 text-sm border border-gray-300 rounded-[6px] outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400"
                                            placeholder="Nome"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-slate-500 mb-1">E-mail</label>
                                        <input
                                            type="email"
                                            required
                                            value={newMemberEmail}
                                            onChange={(e) => setNewMemberEmail(e.target.value)}
                                            className="w-full px-3 h-9 text-sm border border-gray-300 rounded-[6px] outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400"
                                            placeholder="email@empresa.com"
                                        />
                                        {colaboradorEscolhido && !colaboradorEscolhido.email && (
                                            <p className="mt-1 text-xs text-gray-500">Será gravado na ficha do colaborador.</p>
                                        )}
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-semibold text-slate-500 mb-1">Função Base</label>
                                        <select value={newMemberRole} onChange={(e) => handleRoleChangeWithDefaults(e.target.value as OrganizationRole)}
                                            className="w-full px-3 h-9 text-sm border border-gray-300 rounded-[6px] outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400">
                                            <option value="member">Membro</option>
                                            <option value="admin">Administrador</option>
                                            <option value="viewer">Visualizador</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-slate-500 mb-1">Cargo Template (Opcional)</label>
                                        <select value={newMemberCustomRoleId} onChange={(e) => handleCustomRoleSelect(e.target.value)}
                                            className="w-full px-3 h-9 text-sm border border-gray-300 rounded-[6px] outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400">
                                            <option value="">Nenhum (Usar Permissões Customizadas)</option>
                                            {customRoles.map(role => (
                                                <option key={role.id} value={role.id}>{role.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                {/* Produto Òpura */}
                                <div>
                                    <label className="block text-xs font-semibold text-slate-500 mb-2">Produto Òpura</label>
                                    <div className="grid grid-cols-3 gap-2">
                                        {PRODUCTS.map(p => (
                                            <button key={p.id} type="button"
                                                onClick={() => setNewMemberProductContext(p.id)}
                                                className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border-2 transition-all text-button font-bold ${
                                                    newMemberProductContext === p.id
                                                        ? 'border-blue-500 bg-blue-50 text-blue-700'
                                                        : 'border-gray-200 text-gray-500 hover:border-gray-300'
                                                }`}>
                                                <span className="text-xl">{p.icon}</span>
                                                <span className="font-black text-xs uppercase tracking-wide">{p.label}</span>
                                                <span className="text-[9px] text-gray-400 text-center leading-tight">{p.description}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="space-y-4">
                                    <label className="block text-xs font-semibold text-slate-500">Revisão de Permissões</label>
                                    <div className="bg-gray-50 rounded-xl border border-gray-200 overflow-hidden">
                                        <div className="p-6 space-y-8 max-h-[400px] overflow-y-auto">
                                            {PERMISSION_GROUPS.map((section) => (
                                                <div key={section.group} className="space-y-4">
                                                    <div className="flex items-center gap-3">
                                                        <div className="text-xs font-black text-gray-700 uppercase tracking-widest">{section.group}</div>
                                                        <div className="flex-1 h-px bg-gray-200" />
                                                    </div>
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-y-6 gap-x-12">
                                                        {section.modules.map((module) => (
                                                            <div key={module.view} className="space-y-2">
                                                                <div className="text-xs font-black text-gray-400 uppercase tracking-widest border-b border-gray-100 pb-2">{module.title}</div>
                                                                <div className="space-y-2">
                                                                    <PermissionCheckbox
                                                                        label="Visualizar"
                                                                        checked={!!newMemberPermissions[module.view as keyof UserPermissions]}
                                                                        onChange={() => togglePermission(module.view as keyof UserPermissions)}
                                                                        description=""
                                                                    />
                                                                    {module.edit && (
                                                                        <PermissionCheckbox
                                                                            label="Editar"
                                                                            checked={!!newMemberPermissions[module.edit as keyof UserPermissions]}
                                                                            onChange={() => togglePermission(module.edit as keyof UserPermissions)}
                                                                            description=""
                                                                        />
                                                                    )}
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                {inviteError && (
                                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
                                        {inviteError}
                                    </div>
                                )}
                                <div className="flex justify-end gap-3 pt-6 border-t border-gray-100 mt-6">
                                    {conviteConcluido ? (
                                        <Button type="button" onClick={fecharConvite}>Fechar</Button>
                                    ) : (
                                        <>
                                            <button type="button" onClick={fecharConvite} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">Cancelar</button>
                                            <Button type="submit" disabled={isInviting}>
                                                {isInviting ? 'Enviando...' : 'Enviar Convite'}
                                            </Button>
                                        </>
                                    )}
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}

            {/* Role Modal */}
            {isRoleModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                    <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl h-full max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200 overflow-hidden border border-gray-200">
                        <div className="p-6 border-b border-gray-100 flex items-center justify-between">
                            <h3 className="text-lg font-bold text-gray-900">{editingRoleId ? 'Editar Cargo' : 'Criar Novo Cargo Template'}</h3>
                            <button onClick={() => setIsRoleModalOpen(false)} className="text-gray-400 hover:text-gray-600 p-2 rounded-lg hover:bg-gray-100 transition-colors">
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <div className="flex-1 overflow-y-auto p-6">

                            <form onSubmit={handleSaveRole} className="space-y-6">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-500 mb-1">Nome do Cargo</label>
                                    <input
                                        type="text"
                                        required
                                        value={roleFormData.name}
                                        onChange={(e) => setRoleFormData(prev => ({ ...prev, name: e.target.value }))}
                                        className="w-full px-3 h-9 text-sm border border-gray-300 rounded-[6px] outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400"
                                        placeholder="Ex: Engenheiro Junior"
                                    />
                                </div>

                                <div className="space-y-3">
                                    <label className="block text-xs font-semibold text-slate-500">Permissões do Template</label>
                                    <div className="bg-gray-50 rounded-xl border border-gray-200 overflow-hidden">
                                        <div className="p-6 space-y-8 max-h-[400px] overflow-y-auto">
                                            {PERMISSION_GROUPS.map((section) => (
                                                <div key={section.group} className="space-y-4">
                                                    <div className="flex items-center gap-3">
                                                        <div className="text-xs font-black text-gray-700 uppercase tracking-widest">{section.group}</div>
                                                        <div className="flex-1 h-px bg-gray-200" />
                                                        <button
                                                            type="button"
                                                            onClick={() => setRoleFormData(prev => {
                                                                const next = !section.modules.every(mod =>
                                                                    !!prev.permissions[mod.view as keyof UserPermissions] &&
                                                                    (!mod.edit || !!prev.permissions[mod.edit as keyof UserPermissions])
                                                                );
                                                                const patch: Record<string, boolean> = {};
                                                                section.modules.forEach(mod => {
                                                                    patch[mod.view] = next;
                                                                    if (mod.edit) patch[mod.edit] = next;
                                                                });
                                                                return { ...prev, permissions: { ...prev.permissions, ...patch } };
                                                            })}
                                                            className="text-xs font-medium text-blue-600 hover:text-blue-800 hover:bg-blue-50 px-2 py-1 rounded transition-colors"
                                                        >
                                                            {section.modules.every(mod =>
                                                                !!roleFormData.permissions[mod.view as keyof UserPermissions] &&
                                                                (!mod.edit || !!roleFormData.permissions[mod.edit as keyof UserPermissions])
                                                            ) ? 'Desmarcar tudo' : 'Marcar tudo'}
                                                        </button>
                                                    </div>
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-y-6 gap-x-12">
                                                        {section.modules.map((module) => (
                                                            <div key={module.view} className="space-y-2">
                                                                <div className="text-xs font-black text-gray-400 uppercase tracking-widest border-b border-gray-100 pb-2">{module.title}</div>
                                                                <div className="space-y-2">
                                                                    <PermissionCheckbox
                                                                        label="Visualizar"
                                                                        checked={!!roleFormData.permissions[module.view as keyof UserPermissions]}
                                                                        onChange={() => setRoleFormData(prev => ({
                                                                            ...prev,
                                                                            permissions: { ...prev.permissions, [module.view as keyof UserPermissions]: !prev.permissions[module.view as keyof UserPermissions] }
                                                                        }))}
                                                                        description=""
                                                                    />
                                                                    {module.edit && (
                                                                        <PermissionCheckbox
                                                                            label="Editar"
                                                                            checked={!!roleFormData.permissions[module.edit as keyof UserPermissions]}
                                                                            onChange={() => setRoleFormData(prev => ({
                                                                                ...prev,
                                                                                permissions: { ...prev.permissions, [module.edit as keyof UserPermissions]: !prev.permissions[module.edit as keyof UserPermissions] }
                                                                            }))}
                                                                            description=""
                                                                        />
                                                                    )}
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                <div className="flex justify-end gap-3 pt-6 border-t border-gray-100 mt-6">
                                    <button type="button" onClick={() => setIsRoleModalOpen(false)} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">Cancelar</button>
                                    <Button type="submit">Salvar Template</Button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}

            {toastElement}
        </div>
    );
};

export default OrganizationUsers;
