import { supabase } from '../lib/supabase';
import type { AlvoRegua, CanalRegua } from '../utils/reguaCobranca';

/**
 * Réguas de cobrança: clientes e contas a pagar em Financeiro › Cobrança automática; tarefas de equipe
 * em Configurações › Rotinas automáticas (decisão do usuário em 29/11).
 * Plano: docs/planos/2026-11-29-reguas-cobranca.md.
 *
 * Uma RÉGUA (`dunning_reguas`) por assunto — clientes (`titulo_receber`, UMA por organização, a que o
 * Financeiro edita), tarefas de equipe, contas a pagar — com quantas ETAPAS (`dunning_rules`) o usuário
 * quiser. Quem executa é a Edge `dunning-notifier`, de hora em hora. Grava só quem pode editar a
 * cobrança (RLS `_cobranca_pode_editar`; na tela, utils/permissaoCobranca.ts).
 *
 * A coluna antiga `channel` de `dunning_rules` continua no banco até o contract: a tela não a lê nem
 * a grava (o canal agora é `canais`).
 */

// ── Tipos ─────────────────────────────────────────────────────

export type { AlvoRegua, CanalRegua };

/** Uma etapa da régua (linha de `dunning_rules`). */
export interface EtapaCobranca {
    id?: string;
    organization_id: string;
    /** Sem régua, o banco põe a etapa na régua de clientes da organização (gatilho). */
    regua_id?: string | null;
    name: string;
    /** Negativo = antes do vencimento; 0 = no dia; positivo = depois (−365…365). */
    days_offset: number;
    /** Hora de Brasília, 0–23. */
    trigger_hour: number;
    /** 1 ou 2 de 'email' / 'whatsapp'. */
    canais: CanalRegua[];
    subject_template: string;
    /** HTML. */
    body_template: string;
    whatsapp_template: string | null;
    /** null = não repete; 1–365. */
    repetir_a_cada_dias: number | null;
    /** Repetições ALÉM do 1º envio (1–100); null = enquanto estiver em aberto. Só com o intervalo. */
    repetir_vezes: number | null;
    is_active: boolean;
    sort_order: number;
    created_at?: string;
    updated_at?: string;
}

/** Nome antigo — a régua de clientes chamava cada etapa de "regra". */
export type DunningRule = EtapaCobranca;

export interface ReguaCobranca {
    id?: string;
    organization_id: string;
    nome: string;
    /** Fixo depois de criada. */
    alvo: AlvoRegua;
    ativa: boolean;
    /** Só `conta_pagar`: usuários (auth.users.id) da organização que recebem o aviso. */
    destinatarios: string[];
    criado_em?: string;
    atualizado_em?: string;
    /** Vem junto em `listReguas`. */
    etapas?: EtapaCobranca[];
}

export type StatusDoEnvio = 'sent' | 'failed' | 'skipped' | 'sem_contato' | 'na_fila';

export interface DunningEvent {
    id: string;
    organization_id: string;
    /** Legado (antes das réguas): o título. O item agora é entidade_tipo + entidade_id. */
    transaction_id: string | null;
    rule_id: string;
    channel: CanalRegua | string;
    entidade_tipo?: AlvoRegua | null;
    entidade_id?: string | null;
    /** 0 = o envio da etapa; k ≥ 1 = a k-ésima repetição. */
    ocorrencia?: number;
    /** E-mail ou telefone de quem recebeu; vazio quando não havia contato. */
    destinatario?: string;
    wa_mensagem_id?: string | null;
    recipient_email?: string;
    party_name?: string;
    amount?: number;
    due_date?: string;
    status: StatusDoEnvio;
    error_message?: string;
    sent_at: string;
    // joined
    rule_name?: string;
}

/** Etapa-modelo: o que vira etapa nova ao criar as padrão / os exemplos. */
export type ModeloDeEtapa = Omit<EtapaCobranca, 'id' | 'organization_id' | 'regua_id' | 'created_at' | 'updated_at'>;

/** Botões de variável do texto antigo (`{{chave}}`) — a lista por alvo é `VARIAVEIS` (utils/reguaCobranca). */
export const DUNNING_VARS = [
    { key: '{{nome}}',        label: 'Nome do cliente' },
    { key: '{{valor}}',       label: 'Valor da parcela' },
    { key: '{{vencimento}}',  label: 'Data de vencimento' },
    { key: '{{descricao}}',   label: 'Descrição' },
    { key: '{{projeto}}',     label: 'Nome do projeto' },
    { key: '{{dias_atraso}}', label: 'Dias em atraso' },
];

const SO_EMAIL = { canais: ['email'] as CanalRegua[], whatsapp_template: null, repetir_a_cada_dias: null, repetir_vezes: null };

/** As 6 etapas padrão da régua de CLIENTES (Financeiro › Cobrança automática › "Criar regras padrão"). */
export const DEFAULT_RULES: ModeloDeEtapa[] = [
    {
        name: 'Lembrete 7 dias antes',
        days_offset: -7,
        trigger_hour: 9,
        ...SO_EMAIL,
        subject_template: 'Lembrete: {{descricao}} vence em 7 dias',
        body_template: 'Olá {{nome}},<br><br>Este é um lembrete amigável: a parcela <strong>{{descricao}}</strong> no valor de <strong>{{valor}}</strong> vence em <strong>{{vencimento}}</strong> (em 7 dias).<br><br>Qualquer dúvida, entre em contato.<br><br>Att,<br>Equipe ORÇACLOUD',
        is_active: true,
        sort_order: 10,
    },
    {
        name: 'Lembrete 1 dia antes',
        days_offset: -1,
        trigger_hour: 9,
        ...SO_EMAIL,
        subject_template: 'Atenção: {{descricao}} vence amanhã',
        body_template: 'Olá {{nome}},<br><br>A parcela <strong>{{descricao}}</strong> no valor de <strong>{{valor}}</strong> vence <strong>amanhã, {{vencimento}}</strong>.<br><br>Evite encargos realizando o pagamento até a data de vencimento.<br><br>Att,<br>Equipe ORÇACLOUD',
        is_active: true,
        sort_order: 20,
    },
    {
        name: 'Aviso no dia do vencimento',
        days_offset: 0,
        trigger_hour: 9,
        ...SO_EMAIL,
        subject_template: 'Hoje é o vencimento: {{descricao}}',
        body_template: 'Olá {{nome}},<br><br>A parcela <strong>{{descricao}}</strong> no valor de <strong>{{valor}}</strong> vence <strong>hoje, {{vencimento}}</strong>.<br><br>Realize o pagamento para evitar juros e multas.<br><br>Att,<br>Equipe ORÇACLOUD',
        is_active: false,
        sort_order: 30,
    },
    {
        name: '1ª Cobrança — 3 dias atraso',
        days_offset: 3,
        trigger_hour: 9,
        ...SO_EMAIL,
        subject_template: 'Pagamento em atraso: {{descricao}}',
        body_template: 'Olá {{nome}},<br><br>Identificamos que a parcela <strong>{{descricao}}</strong> no valor de <strong>{{valor}}</strong> com vencimento em <strong>{{vencimento}}</strong> está em aberto há {{dias_atraso}} dias.<br><br>Por favor, regularize o quanto antes para evitar maiores encargos.<br><br>Att,<br>Equipe ORÇACLOUD',
        is_active: true,
        sort_order: 40,
    },
    {
        name: '2ª Cobrança — 15 dias atraso',
        days_offset: 15,
        trigger_hour: 9,
        ...SO_EMAIL,
        subject_template: 'Pendência: {{descricao}} — {{dias_atraso}} dias em atraso',
        body_template: 'Olá {{nome}},<br><br>A parcela <strong>{{descricao}}</strong> ({{valor}}) está há <strong>{{dias_atraso}} dias em atraso</strong> desde {{vencimento}}.<br><br>Entre em contato para regularizar ou negociar condições de pagamento.<br><br>Att,<br>Equipe ORÇACLOUD',
        is_active: true,
        sort_order: 50,
    },
    {
        name: 'Último aviso — 30 dias atraso',
        days_offset: 30,
        trigger_hour: 9,
        ...SO_EMAIL,
        subject_template: 'URGENTE: {{descricao}} — {{dias_atraso}} dias em atraso',
        body_template: 'Olá {{nome}},<br><br>A parcela <strong>{{descricao}}</strong> ({{valor}}) está há <strong>{{dias_atraso}} dias</strong> sem pagamento.<br><br>Este é o último aviso automático. Por favor, entre em contato imediatamente para regularizar sua situação.<br><br>Att,<br>Equipe ORÇACLOUD',
        is_active: true,
        sort_order: 60,
    },
];

/** Nome com que cada régua nova nasce (o usuário troca no Sheet). */
export const NOME_PADRAO_DA_REGUA: Record<Exclude<AlvoRegua, 'titulo_receber'>, string> = {
    tarefa_equipe: 'Tarefas de equipe atrasadas',
    conta_pagar: 'Contas a pagar',
};

/**
 * Etapas de exemplo de uma régua NOVA (a régua nasce desligada — nada sai antes de o usuário ligar).
 * "Nada fixo": são só o ponto de partida; o usuário muda, apaga e acrescenta.
 */
export const EXEMPLOS_DE_ETAPAS: Record<Exclude<AlvoRegua, 'titulo_receber'>, ModeloDeEtapa[]> = {
    tarefa_equipe: [
        {
            name: 'Tarefa atrasada',
            days_offset: 3,
            trigger_hour: 8,
            canais: ['email', 'whatsapp'],
            subject_template: 'Tarefa atrasada: {{tarefa}}',
            body_template: 'Olá {{responsavel}},<br><br>A tarefa <strong>{{tarefa}}</strong> venceu em <strong>{{vencimento}}</strong> e está há {{dias_atraso}} dias em aberto.<br><br>Se já terminou, conclua a tarefa no app para parar este aviso.<br><br>{{empresa}}',
            whatsapp_template: 'Olá {{responsavel}}, a tarefa "{{tarefa}}" venceu em {{vencimento}} e está há {{dias_atraso}} dias em aberto. Se já terminou, conclua no app.',
            repetir_a_cada_dias: 7,
            repetir_vezes: null,
            is_active: true,
            sort_order: 10,
        },
    ],
    conta_pagar: [
        {
            name: 'Vence em 3 dias',
            days_offset: -3,
            trigger_hour: 8,
            ...SO_EMAIL,
            subject_template: 'Conta a pagar em 3 dias: {{fornecedor}} — {{valor}}',
            body_template: 'A conta <strong>{{descricao}}</strong> de <strong>{{fornecedor}}</strong>, no valor de <strong>{{valor}}</strong>, vence em <strong>{{vencimento}}</strong> (faltam {{dias_para_vencer}} dias).<br><br>{{empresa}}',
            is_active: true,
            sort_order: 10,
        },
        {
            name: 'Vence hoje',
            days_offset: 0,
            trigger_hour: 8,
            ...SO_EMAIL,
            subject_template: 'Conta a pagar vence hoje: {{fornecedor}} — {{valor}}',
            body_template: 'A conta <strong>{{descricao}}</strong> de <strong>{{fornecedor}}</strong>, no valor de <strong>{{valor}}</strong>, vence <strong>hoje, {{vencimento}}</strong>.<br><br>{{empresa}}',
            is_active: true,
            sort_order: 20,
        },
    ],
};

// ── Service ───────────────────────────────────────────────────

const RULE_COLS = 'id,organization_id,regua_id,name,days_offset,trigger_hour,canais,subject_template,body_template,whatsapp_template,repetir_a_cada_dias,repetir_vezes,is_active,sort_order,created_at,updated_at';
const REGUA_COLS = 'id,organization_id,nome,alvo,ativa,destinatarios,criado_em,atualizado_em';
const EVENT_COLS = 'id,organization_id,transaction_id,rule_id,channel,entidade_tipo,entidade_id,ocorrencia,destinatario,wa_mensagem_id,recipient_email,party_name,amount,due_date,status,error_message,sent_at';

/** O que vai para o banco de uma etapa — sem `channel` (legado), sem carimbos. */
function payloadDaEtapa(e: EtapaCobranca) {
    return {
        organization_id:     e.organization_id,
        ...(e.regua_id ? { regua_id: e.regua_id } : {}),
        name:                e.name.trim(),
        days_offset:         e.days_offset,
        trigger_hour:        e.trigger_hour,
        canais:              e.canais,
        subject_template:    e.subject_template ?? '',
        body_template:       e.body_template ?? '',
        whatsapp_template:   e.whatsapp_template?.trim() ? e.whatsapp_template : null,
        repetir_a_cada_dias: e.repetir_a_cada_dias,
        repetir_vezes:       e.repetir_a_cada_dias ? e.repetir_vezes : null,
        is_active:           e.is_active,
        sort_order:          e.sort_order,
    };
}

const porOffset = (a: EtapaCobranca, b: EtapaCobranca) =>
    a.days_offset - b.days_offset || a.trigger_hour - b.trigger_hour || a.sort_order - b.sort_order;

export const dunningService = {

    // ── Réguas ────────────────────────────────────────────────

    /** Réguas com as etapas (ordenadas por dia). `null` = "Todas as organizações": a RLS recorta. */
    async listReguas(organizationId: string | null): Promise<ReguaCobranca[]> {
        let q = supabase
            .from('dunning_reguas')
            .select(`${REGUA_COLS},etapas:dunning_rules(${RULE_COLS})`)
            .order('criado_em', { ascending: true });
        if (organizationId) q = q.eq('organization_id', organizationId);
        const { data, error } = await q;
        if (error) throw error;
        return ((data || []) as unknown as ReguaCobranca[]).map(r => ({
            ...r,
            destinatarios: r.destinatarios ?? [],
            etapas: [...(r.etapas ?? [])].sort(porOffset),
        }));
    },

    /** Cria (sem id) ou atualiza. Alvo e organização não mudam depois de criada. */
    async upsertRegua(r: ReguaCobranca): Promise<ReguaCobranca> {
        const destinatarios = r.alvo === 'conta_pagar' ? r.destinatarios : [];
        const { data, error } = r.id
            ? await supabase.from('dunning_reguas')
                .update({ nome: r.nome.trim(), ativa: r.ativa, destinatarios })
                .eq('id', r.id).select(REGUA_COLS).single()
            : await supabase.from('dunning_reguas')
                .insert({ organization_id: r.organization_id, nome: r.nome.trim(), alvo: r.alvo, ativa: r.ativa, destinatarios })
                .select(REGUA_COLS).single();
        if (error) throw error;
        const salva = data as ReguaCobranca;
        return { ...salva, destinatarios: salva.destinatarios ?? [] };
    },

    /** Apaga a régua e, em cascata, as etapas dela e o histórico de envios dessas etapas. */
    async deleteRegua(id: string): Promise<void> {
        const { error } = await supabase.from('dunning_reguas').delete().eq('id', id);
        if (error) throw error;
    },

    /** Grava as etapas de exemplo numa régua recém-criada. */
    /** Grava, de uma vez, as etapas que o usuário montou no rascunho de uma régua nova (pode ser nenhuma). */
    async criarEtapas(regua: { id: string; organization_id: string }, etapas: EtapaCobranca[]): Promise<EtapaCobranca[]> {
        if (etapas.length === 0) return [];
        const rows = etapas.map(e => payloadDaEtapa({ ...e, organization_id: regua.organization_id, regua_id: regua.id }));
        const { data, error } = await supabase.from('dunning_rules').insert(rows).select(RULE_COLS);
        if (error) throw error;
        return ((data || []) as EtapaCobranca[]).sort(porOffset);
    },

    // ── Etapas ────────────────────────────────────────────────

    async listEtapas(reguaId: string): Promise<EtapaCobranca[]> {
        const { data, error } = await supabase
            .from('dunning_rules')
            .select(RULE_COLS)
            .eq('regua_id', reguaId);
        if (error) throw error;
        return ((data || []) as EtapaCobranca[]).sort(porOffset);
    },

    async upsertEtapa(etapa: EtapaCobranca): Promise<EtapaCobranca> {
        const payload = payloadDaEtapa(etapa);
        const { data, error } = etapa.id
            ? await supabase.from('dunning_rules').update(payload).eq('id', etapa.id).select(RULE_COLS).single()
            : await supabase.from('dunning_rules').insert(payload).select(RULE_COLS).single();
        if (error) throw error;
        return data as EtapaCobranca;
    },

    /** Apaga a etapa e, em cascata, o histórico de envios dela. */
    async deleteEtapa(id: string): Promise<void> {
        const { error } = await supabase.from('dunning_rules').delete().eq('id', id);
        if (error) throw error;
    },

    // ── Régua de clientes (Financeiro › Cobrança automática) ──

    /** A régua de CLIENTES de cada organização visível (uma por org). `null` = "Todas". */
    async listReguasDeClientes(organizationId: string | null): Promise<ReguaCobranca[]> {
        let q = supabase.from('dunning_reguas').select(REGUA_COLS).eq('alvo', 'titulo_receber');
        if (organizationId) q = q.eq('organization_id', organizationId);
        const { data, error } = await q;
        if (error) throw error;
        return ((data || []) as ReguaCobranca[]).map(r => ({ ...r, destinatarios: r.destinatarios ?? [] }));
    },

    /**
     * Etapas da régua de CLIENTES (`titulo_receber`). `null` = "Todas": as das réguas de clientes de
     * cada organização que a RLS deixa ver.
     */
    async listRules(organizationId: string | null): Promise<EtapaCobranca[]> {
        const reguas = await dunningService.listReguasDeClientes(organizationId);
        const ids = reguas.map(r => r.id!).filter(Boolean);
        if (ids.length === 0) return [];
        const { data, error } = await supabase.from('dunning_rules').select(RULE_COLS).in('regua_id', ids);
        if (error) throw error;
        return ((data || []) as EtapaCobranca[]).sort(porOffset);
    },

    upsertRule(rule: EtapaCobranca): Promise<EtapaCobranca> {
        return dunningService.upsertEtapa(rule);
    },

    deleteRule(id: string): Promise<void> {
        return dunningService.deleteEtapa(id);
    },

    /** As 6 etapas padrão na régua de clientes da organização (o banco cria a régua se faltar). */
    async seedDefaults(organizationId: string): Promise<void> {
        const rows = DEFAULT_RULES.map(r => payloadDaEtapa({ ...r, organization_id: organizationId }));
        const { error } = await supabase.from('dunning_rules').insert(rows);
        if (error) throw error;
    },

    // ── Events ────────────────────────────────────────────────

    /** Histórico de envios. `null` = "Todas" (a RLS recorta); `alvo` recorta pelo assunto da régua. */
    async listEvents(
        organizationId: string | null,
        filters?: { status?: string; alvo?: AlvoRegua; alvos?: AlvoRegua[]; dateFrom?: string; dateTo?: string; limit?: number },
    ): Promise<DunningEvent[]> {
        let q = supabase
            .from('dunning_events')
            .select(EVENT_COLS)
            .order('sent_at', { ascending: false })
            .limit(filters?.limit ?? 200);
        if (organizationId) q = q.eq('organization_id', organizationId);
        if (filters?.status) q = q.eq('status', filters.status);
        if (filters?.alvo) q = q.eq('entidade_tipo', filters.alvo);
        if (filters?.alvos?.length) q = q.in('entidade_tipo', filters.alvos);
        if (filters?.dateFrom) q = q.gte('sent_at', filters.dateFrom);
        if (filters?.dateTo)   q = q.lte('sent_at', filters.dateTo + 'T23:59:59');
        const { data, error } = await q;
        if (error) throw error;
        return (data || []) as DunningEvent[];
    },

    // ── Execução manual (chama a Edge Function) ───────────────

    /** Roda agora TODAS as réguas ligadas da organização, ignorando a hora marcada. */
    async triggerManual(organizationId: string): Promise<{ totalSent: number; totalSkipped: number; totalFailed: number }> {
        const { data, error } = await supabase.functions.invoke('dunning-notifier', {
            body: { organization_id: organizationId },
        });
        if (error) throw error;
        return data as { totalSent: number; totalSkipped: number; totalFailed: number };
    },
};
