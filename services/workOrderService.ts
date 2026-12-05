import { supabase } from '../lib/supabase'
import type {
  WorkOrderStatus,
  CreateWorkOrderInput,
  UpdateWorkOrderInput,
  CreateWorkLogInput,
  CreateEvidenceInput,
  CreateNonConformanceInput,
  EvidenceGate,
  TransitionValidationResult,
  NonConformanceHistoryRow,
  OeChecklistResponseHistoryRow,
  SiteDiarySnapshot,
} from '../types/operational-control'
import { ALLOWED_TRANSITIONS } from '../types/operational-control'

// Re-export para uso nos componentes
export { ALLOWED_TRANSITIONS } from '../types/operational-control'

type ErroBanco = { message: string; code?: string } | null

/** Linha de `project_ops_config` da obra; `null` = a obra não tem (vale o padrão). */
type ConfigOperacionalDaObra = { gate_config: { minPctForInspection?: number } | null } | null

/** Erro do supabase como `Error` de verdade (a tela mostra `e.message`), com o `code` (42501/P0001…). */
function erroDoBanco(error: NonNullable<ErroBanco>): Error {
  return Object.assign(new Error(error.message), { code: error.code })
}

// ────────────────────────────────────────────────────────────
// WORK ORDERS — CRUD
// ────────────────────────────────────────────────────────────

export const workOrderService = {

  async list(projectId: string, filters?: {
    status?: WorkOrderStatus[]
    teamId?: string
    phase?: string
    overdueOnly?: boolean
  }) {
    let query = supabase
      .from('work_orders')
      .select(`
        *,
        team:labor_teams(id, name),
        responsible:employees(id, name, role),
        non_conformances(id, status)
      `)
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })

    if (filters?.status?.length) {
      query = query.in('status', filters.status)
    }
    if (filters?.teamId) {
      query = query.eq('team_id', filters.teamId)
    }
    if (filters?.phase) {
      query = query.eq('phase', filters.phase)
    }
    if (filters?.overdueOnly) {
      query = query
        .lt('planned_end_date', new Date().toISOString().split('T')[0])
        .not('status', 'in', '("measured","closed")')
    }

    const { data, error } = await query
    if (error) throw error
    return data ?? []
  },

  async getById(id: string) {
    const { data, error } = await supabase
      .from('work_orders')
      .select(`
        *,
        team:labor_teams(id, name),
        responsible:employees(id, name, role),
        predecessor:work_orders!predecessor_id(id, code, title, status),
        checklist_template:oe_checklist_templates(
          *,
          items:oe_checklist_items(*)
        ),
        work_logs(*),
        evidence_files(*),
        checklist_responses:oe_checklist_responses(
          *,
          item:oe_checklist_items(*)
        ),
        non_conformances(*),
        validations:work_order_validations(*),
        status_history:work_order_status_log(*)
      `)
      .eq('id', id)
      .single()

    if (error) throw error
    return data
  },

  async create(input: CreateWorkOrderInput) {
    const code = await workOrderService._generateCode(input.projectId)

    // Nota: planning_item_ref é adicionado condicionalmente para evitar erro
    // caso a migration 20260630000002 ainda não tenha sido aplicada no banco.
    const payload: Record<string, unknown> = {
      org_id: input.orgId,
      project_id: input.projectId,
      code,
      title: input.title,
      description: input.description ?? null,
      phase: input.phase ?? null,
      type: input.type ?? 'own',
      priority: input.priority ?? 'normal',
      team_id: input.teamId ?? null,
      responsible_id: input.responsibleId ?? null,
      collaborator_ids: input.collaboratorIds ?? [],
      planned_start_date: input.plannedStartDate ?? null,
      planned_end_date: input.plannedEndDate ?? null,
      measurement_unit: input.measurementUnit ?? null,
      planned_quantity: input.plannedQuantity ?? null,
      planned_cost: input.plannedCost ?? null,
      predecessor_id: input.predecessorId ?? null,
      checklist_template_id: input.checklistTemplateId ?? null,
      controlled_item_id: input.controlledItemId ?? null,
      budget_item_ref: input.budgetItemRef ?? null,
      status: 'planned',
    }

    // Incluir apenas se tiver valor (coluna adicionada na migration 20260630000002)
    if (input.planningItemRef != null) {
      payload.planning_item_ref = input.planningItemRef
    }

    const { data, error } = await supabase
      .from('work_orders')
      .insert(payload)
      .select()
      .single()

    if (error) throw error
    return data
  },

  async update(id: string, input: UpdateWorkOrderInput) {
    const current = await workOrderService.getById(id)

    // Impede alteração de baseline após liberação
    const baselineFields = ['baseline_start', 'baseline_end'] as const
    if (current.status !== 'planned') {
      for (const field of baselineFields) {
        if (field in (input as Record<string, unknown>)) {
          throw new Error(`Baseline não pode ser alterado após liberação da OE ${current.code}`)
        }
      }
    }

    const updatePayload: Record<string, unknown> = {
      title: input.title,
      description: input.description,
      phase: input.phase,
      type: input.type,
      priority: input.priority,
      team_id: input.teamId,
      responsible_id: input.responsibleId,
      collaborator_ids: input.collaboratorIds,
      planned_start_date: input.plannedStartDate,
      planned_end_date: input.plannedEndDate,
      measurement_unit: input.measurementUnit,
      planned_quantity: input.plannedQuantity,
      planned_cost: input.plannedCost,
      predecessor_id: input.predecessorId,
      checklist_template_id: input.checklistTemplateId,
      budget_item_ref: input.budgetItemRef,
    }

    // Incluir apenas se explicitamente enviado (coluna adicionada na migration 20260630000002)
    if ('planningItemRef' in input) {
      updatePayload.planning_item_ref = input.planningItemRef ?? null
    }
    // Serviço controlado: só se enviado. Mudar com a OE em inspeção ou com registro o banco
    // recusa (42501, work_orders_servico_controlado_do_sgq); mandar o MESMO valor passa.
    if ('controlledItemId' in input) {
      updatePayload.controlled_item_id = input.controlledItemId ?? null
    }

    const { data, error } = await supabase
      .from('work_orders')
      .update(updatePayload)
      .eq('id', id)
      .select()
      .single()

    if (error) throw error
    return data
  },

  async delete(id: string) {
    const { error } = await supabase
      .from('work_orders')
      .delete()
      .eq('id', id)
    if (error) throw error
  },

  // ────────────────────────────────────────────────────────────
  // WORKFLOW — Transições de status
  // ────────────────────────────────────────────────────────────

  async validateTransition(
    workOrderId: string,
    newStatus: WorkOrderStatus
  ): Promise<TransitionValidationResult> {
    const errors: string[] = []

    const wo = await workOrderService.getById(workOrderId)

    // 1. Verificar se a transição é permitida
    const allowed = ALLOWED_TRANSITIONS[wo.status as WorkOrderStatus] ?? []
    if (!allowed.includes(newStatus)) {
      return {
        valid: false,
        errors: [`Transição de '${wo.status}' para '${newStatus}' não permitida`],
      }
    }

    // 2. Checagens próprias do app (as de checklist/NC/executores/inspeção são do banco — passo 3)
    if (newStatus === 'released') {
      // Equipe cadastrada OU colaboradores escolhidos na OE: quem não tem equipe cadastrada
      // informa as pessoas (pendência da Qualidade fase 2, 26/11).
      const colaboradores = (wo.collaborator_ids as string[] | null | undefined) ?? []
      if (!wo.team_id && colaboradores.length === 0) {
        errors.push('Informe a equipe ou os colaboradores que vão executar')
      }
      if (!wo.responsible_id) errors.push('Responsável não definido')
      if (!wo.planned_start_date || !wo.planned_end_date) errors.push('Datas planejadas não preenchidas')
      if (!wo.planned_cost) errors.push('Custo previsto não informado')

      // Predecessora
      if (wo.predecessor && wo.predecessor.status !== 'closed') {
        errors.push(`Predecessora "${wo.predecessor.title}" ainda não encerrada`)
      }
    }

    if (newStatus === 'pending_inspection') {
      // Gate configurável: min % padrão 95, pode ser sobrescrito por project_ops_config. Obra sem
      // linha é o normal (padrão); erro ao ler vira motivo — a inspeção não fica liberada calada.
      let config: ConfigOperacionalDaObra = null
      try {
        config = await workOrderService._getProjectConfig(wo.project_id)
      } catch (e) {
        errors.push(`Configuração da obra não lida: ${e instanceof Error ? e.message : String(e)}`)
      }
      const minPct = config?.gate_config?.minPctForInspection ?? 95

      if (wo.completion_pct < minPct) {
        errors.push(`Execução em ${wo.completion_pct}% — mínimo ${minPct}% para solicitar inspeção`)
      }
    }

    // 3. Portões do banco (Qualidade SiAC fase 2) — fonte única: checklist ("cumprido" = conforme,
    // ou não aplicável com observação), NC em aberto, executores da OE controlada, inspeção
    // aprovada/reprovada pela RPC, medir/encerrar na ordem. O gatilho de status em work_orders
    // confere o mesmo; aqui é só para mostrar o motivo antes de tentar. Erro da RPC (ex.: 42501)
    // vira motivo: a transição não fica liberada calada.
    const { data: portoes, error: erroPortoes } = await supabase.rpc('oe_portoes', {
      p_work_order_id: workOrderId,
      p_novo_status: newStatus,
    })
    if (erroPortoes) {
      errors.push(erroPortoes.message)
    } else {
      errors.push(...((portoes as string[] | null) ?? []))
    }

    return { valid: errors.length === 0, errors }
  },

  async transition(
    workOrderId: string,
    newStatus: WorkOrderStatus,
    options?: { changedById?: string; reason?: string }
  ) {
    const validation = await workOrderService.validateTransition(workOrderId, newStatus)
    if (!validation.valid) {
      const err = new Error(validation.errors.join('; '))
      ;(err as Error & { errors: string[] }).errors = validation.errors
      throw err
    }

    const current = await workOrderService.getById(workOrderId)
    const previousStatus = current.status as WorkOrderStatus

    const updatePayload: Record<string, unknown> = { status: newStatus }

    // Ao bloquear: o BANCO grava status_before_block (o status de antes — gatilho
    // work_orders_portoes_de_status, Qualidade SiAC fase 2); o que o app mandasse seria ignorado.
    // Ao desbloquear (não é uma transição normal — chame unblock() diretamente)

    // Baseline: gravar na primeira liberação
    if (newStatus === 'released' && !current.baseline_start) {
      updatePayload.baseline_start = current.planned_start_date
      updatePayload.baseline_end = current.planned_end_date
    }

    // Data início real: ao entrar em execução
    if (newStatus === 'in_progress' && !current.actual_start_date) {
      updatePayload.actual_start_date = new Date().toISOString().split('T')[0]
    }

    // Data fim real: ao fechar
    if (newStatus === 'closed' && !current.actual_end_date) {
      updatePayload.actual_end_date = new Date().toISOString().split('T')[0]
    }

    // Replanejamento: contar quando muda datas após baseline fixado
    if (previousStatus === 'blocked' && newStatus !== 'blocked') {
      updatePayload.replanning_count = (current.replanning_count ?? 0) + 1
    }

    const { data, error } = await supabase
      .from('work_orders')
      .update(updatePayload)
      .eq('id', workOrderId)
      .select()
      .single()

    // P0001 do gatilho de portões traz os motivos juntos por "; " — sobe como Error com a mensagem.
    if (error) throw erroDoBanco(error)

    // Gravar no histórico — erro aqui não passa calado (o status mudou e o histórico, que o portão
    // "approved" usa como corte, não): sobe com a mensagem do banco.
    const { error: erroLog } = await supabase.from('work_order_status_log').insert({
      work_order_id: workOrderId,
      previous_status: previousStatus,
      new_status: newStatus,
      changed_by_id: options?.changedById ?? null,
      reason: options?.reason ?? null,
    })
    if (erroLog) throw erroDoBanco(erroLog)

    return data
  },

  async unblock(workOrderId: string, options?: { changedById?: string; reason?: string }) {
    const { data: current, error: fetchError } = await supabase
      .from('work_orders')
      .select('status, status_before_block, replanning_count')
      .eq('id', workOrderId)
      .single()

    if (fetchError) throw fetchError
    if (current.status !== 'blocked') throw new Error('OE não está bloqueada')

    const restoreStatus = current.status_before_block ?? 'planned'

    const { data, error } = await supabase
      .from('work_orders')
      .update({
        status: restoreStatus,
        status_before_block: null,
        replanning_count: (current.replanning_count ?? 0) + 1,
      })
      .eq('id', workOrderId)
      .select()
      .single()

    if (error) throw error

    const { error: erroLog } = await supabase.from('work_order_status_log').insert({
      work_order_id: workOrderId,
      previous_status: 'blocked',
      new_status: restoreStatus,
      changed_by_id: options?.changedById ?? null,
      reason: options?.reason ?? null,
    })
    if (erroLog) throw erroDoBanco(erroLog)

    return data
  },

  // ────────────────────────────────────────────────────────────
  // WORK LOGS — Apontamentos
  // ────────────────────────────────────────────────────────────

  async addWorkLog(input: CreateWorkLogInput) {
    // Buscar custo médio/hora da equipe
    let calculatedCost: number | null = null
    if (input.teamId && input.hoursWorked) {
      // Equipe sem custo/hora na view é legítimo (custo fica vazio): maybeSingle, não 406.
      const { data: teamCost, error: erroCusto } = await supabase
        .from('vw_team_hourly_cost')
        .select('avg_hourly_cost')
        .eq('team_id', input.teamId)
        .maybeSingle()
      if (erroCusto) throw erroDoBanco(erroCusto)

      if (teamCost) {
        calculatedCost = input.hoursWorked * teamCost.avg_hourly_cost
      }
    }

    const { data: log, error } = await supabase
      .from('work_logs')
      .insert({
        work_order_id: input.workOrderId,
        log_date: input.logDate,
        team_id: input.teamId ?? null,
        hours_worked: input.hoursWorked ?? null,
        quantity_executed: input.quantityExecuted ?? null,
        calculated_cost: calculatedCost,
        notes: input.notes ?? null,
        logged_by_id: input.loggedById ?? null,
      })
      .select()
      .single()

    if (error) throw error

    // Recalcular totais da OE
    await workOrderService._recalculateTotals(input.workOrderId)

    return log
  },

  async deleteWorkLog(logId: string) {
    const { data: log, error: fetchError } = await supabase
      .from('work_logs')
      .select('work_order_id')
      .eq('id', logId)
      .single()

    if (fetchError) throw fetchError

    const { error } = await supabase.from('work_logs').delete().eq('id', logId)
    if (error) throw error

    await workOrderService._recalculateTotals(log.work_order_id)
  },

  // ────────────────────────────────────────────────────────────
  // EVIDENCE FILES — Fotos e documentos
  // ────────────────────────────────────────────────────────────

  async addEvidence(input: CreateEvidenceInput) {
    const { data, error } = await supabase
      .from('evidence_files')
      .insert({
        work_order_id: input.workOrderId,
        file_type: input.fileType ?? 'photo',
        file_url: input.fileUrl,
        thumbnail_url: input.thumbnailUrl ?? null,
        gate: input.gate ?? 'execution',
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        captured_at: input.capturedAt ?? new Date().toISOString(),
        description: input.description ?? null,
        uploaded_by_id: input.uploadedById ?? null,
      })
      .select()
      .single()

    if (error) throw error
    return data
  },

  /**
   * Foto de evidência da OE (checklist e correção de NC — um upload só): sobe no bucket privado
   * `operational-evidence` em `evidence/{orgDaOE}/{workOrderId}/{prefixo}_{ts}.{ext}` (a policy
   * do bucket confere a org pelo 2º segmento) e grava `evidence_files` com o PATH em `file_url`
   * (a leitura resolve signed URL — ver OperacionalEvidence.resolveSignedUrls). Devolve o id.
   *
   * A pasta é a da organização DA OE (`work_orders.org_id`), lida aqui — nunca a do topo (REGRA #5:
   * com "Todas" ou outra org no topo, a foto ia para a pasta errada). Sem conseguir ler, não sobe.
   */
  async enviarFotoEvidencia(input: {
    workOrderId: string
    file: File
    prefixo: string
    gate: EvidenceGate
    description: string
  }): Promise<string> {
    const { data: oe, error: erroOE } = await supabase
      .from('work_orders')
      .select('org_id')
      .eq('id', input.workOrderId)
      .single()
    if (erroOE) throw erroDoBanco(erroOE)
    const orgDaOE = (oe as { org_id?: string | null } | null)?.org_id
    if (!orgDaOE) throw new Error('Não foi possível ler a organização da OE para guardar a foto.')

    const ext = input.file.name.split('.').pop() ?? 'jpg'
    const path = `evidence/${orgDaOE}/${input.workOrderId}/${input.prefixo}_${Date.now()}.${ext}`

    const { error: upErr } = await supabase.storage
      .from('operational-evidence')
      .upload(path, input.file, { upsert: false })
    if (upErr) throw erroDoBanco(upErr)

    const { data, error } = await supabase
      .from('evidence_files')
      .insert({
        work_order_id: input.workOrderId,
        file_type: 'photo',
        file_url: path,
        gate: input.gate,
        description: input.description,
        captured_at: new Date().toISOString(),
      })
      .select('id')
      .single()
    if (error) throw erroDoBanco(error)
    return (data as { id: string }).id
  },

  // ────────────────────────────────────────────────────────────
  // CHECKLIST
  // ────────────────────────────────────────────────────────────

  async initChecklistForWorkOrder(workOrderId: string, templateId: string) {
    const { data: items, error: itemsError } = await supabase
      .from('oe_checklist_items')
      .select('id')
      .eq('template_id', templateId)

    if (itemsError) throw itemsError

    if (!items?.length) return []

    const responses = items.map(item => ({
      work_order_id: workOrderId,
      item_id: item.id,
      completed: false,
    }))

    const { data, error } = await supabase
      .from('oe_checklist_responses')
      .upsert(responses, { onConflict: 'work_order_id,item_id' })
      .select()

    if (error) throw error
    return data
  },

  async toggleChecklistItem(responseId: string, completed: boolean, options?: {
    evidenceId?: string
    notes?: string
    completedById?: string
  }) {
    const { data, error } = await supabase
      .from('oe_checklist_responses')
      .update({
        completed,
        evidence_id: options?.evidenceId ?? null,
        notes: options?.notes ?? null,
        completed_by_id: options?.completedById ?? null,
        completed_at: completed ? new Date().toISOString() : null,
      })
      .eq('id', responseId)
      .select()
      .single()

    if (error) throw error
    return data
  },

  // ────────────────────────────────────────────────────────────
  // NON-CONFORMANCES
  // ────────────────────────────────────────────────────────────

  async createNonConformance(input: CreateNonConformanceInput) {
    const { data, error } = await supabase
      .from('non_conformances')
      .insert({
        work_order_id: input.workOrderId,
        description: input.description,
        severity: input.severity ?? 'moderate',
        responsible_id: input.responsibleId ?? null,
        due_date: input.dueDate || null,
        causa: input.causa?.trim() || null,
        corrective_action: input.correctiveAction?.trim() || null,
        status: 'open',
      })
      .select()
      .single()

    if (error) throw erroDoBanco(error)
    return data
  },

  // ────────────────────────────────────────────────────────────
  // QUALIDADE SiAC (fase 2) — inspeção e NC de OE
  // ────────────────────────────────────────────────────────────

  /**
   * "Aprovar inspeção" (OE em pending_inspection): grava a validação (quem/quando, executores com
   * "treinado na revisão" e a revisão do procedimento, se a OE é de serviço controlado), muda o
   * status para approved/rejected e grava o histórico. Reprovar exige `notas`. Devolve o id da
   * validação. P0001 = portões (mensagens por "; "); 42501 = sem permissão.
   */
  /**
   * Portões do banco (`oe_portoes`) para a OE ir a `novoStatus` — as mensagens, uma por problema
   * (vazio = passa). Erro do banco sobe (quem chama fecha, com a mensagem como motivo).
   */
  async portoesDaOE(workOrderId: string, novoStatus: WorkOrderStatus): Promise<string[]> {
    const { data, error } = await supabase.rpc('oe_portoes', {
      p_work_order_id: workOrderId,
      p_novo_status: novoStatus,
    })
    if (error) throw erroDoBanco(error)
    return (data as string[] | null) ?? []
  },

  async aprovarInspecao(workOrderId: string, aprovar: boolean, notas: string): Promise<string> {
    const { data, error } = await supabase.rpc('quality_aprovar_inspecao', {
      p_work_order_id: workOrderId,
      p_aprovar: aprovar,
      p_notas: notas,
    })
    if (error) throw erroDoBanco(error)
    return data as string
  },

  /**
   * A NC inteira pelo id — o que o tratamento (encerrar, eficácia, histórico) mostra. Serve às duas
   * origens: NC de OE (policy pela OE) e NC de recebimento, sem OE (Qualidade SiAC fase 3a, policy
   * `non_conformances_recebimento_select`: membro da organização do pedido). `null` = a RLS não mostra.
   */
  async lerNC(ncId: string): Promise<Record<string, unknown> | null> {
    const { data, error } = await supabase
      .from('non_conformances')
      .select('*')
      .eq('id', ncId)
      .maybeSingle()
    if (error) throw erroDoBanco(error)
    return (data ?? null) as Record<string, unknown> | null
  },

  /**
   * Encerra a NC: causa e ação corretiva obrigatórias (o banco também exige — CHECK), foto da
   * correção opcional. A eficácia fica pendente de verificação.
   * Vale também para NC de recebimento, sem OE (fase 3a): o UPDATE passa pela policy
   * `non_conformances_recebimento_update` e os gatilhos da fase 2 gravam o histórico com
   * `receipt_quality_id`. A foto é só de NC de OE (`evidence_files.work_order_id` é obrigatório).
   */
  async encerrarNC(ncId: string, input: { causa: string; acaoCorretiva: string; evidenciaId?: string }): Promise<void> {
    const causa = input.causa.trim()
    const acaoCorretiva = input.acaoCorretiva.trim()
    if (!causa) throw new Error('Informe a causa da não conformidade para encerrá-la.')
    if (!acaoCorretiva) throw new Error('Informe a ação corretiva para encerrar a não conformidade.')

    // Sem foto nova, a evidência de um encerramento anterior fica (não zera resolution_evidence_id).
    const patch: Record<string, unknown> = {
      status: 'closed',
      causa,
      corrective_action: acaoCorretiva,
      closed_at: new Date().toISOString(),
      eficacia: 'pendente',
      // O motivo do "não eficaz" anterior fica no histórico; a NC encerrada de novo começa sem.
      eficacia_motivo: null,
    }
    if (input.evidenciaId) patch.resolution_evidence_id = input.evidenciaId

    const { error } = await supabase
      .from('non_conformances')
      .update(patch)
      .eq('id', ncId)
    if (error) throw erroDoBanco(error)
  },

  /**
   * Verificação de eficácia da NC encerrada. Não eficaz reabre a NC (o histórico guarda o
   * encerramento anterior). Quem/quando verificou é o banco que grava.
   * `motivo` (não eficaz) vai em `eficacia_motivo` — coluna própria, copiada para o histórico
   * (aplicar_20271126120000). A descrição da NC nunca é tocada. Eficaz limpa o motivo.
   * Vale também para NC de recebimento (sem OE), pela mesma policy de UPDATE do `encerrarNC`.
   */
  async registrarEficacia(ncId: string, eficaz: boolean, motivo?: string): Promise<void> {
    const patch = eficaz
      ? { eficacia: 'eficaz', eficacia_motivo: null }
      : { eficacia: 'nao_eficaz', status: 'open', closed_at: null, eficacia_motivo: motivo?.trim() || null }
    const { error } = await supabase.from('non_conformances').update(patch).eq('id', ncId)
    if (error) throw erroDoBanco(error)
  },

  /**
   * Cada mudança da NC (o estado novo), em ordem cronológica — só leitura. NC de recebimento: o
   * histórico tem `receipt_quality_id` (policy `non_conformance_history_recebimento_select`).
   */
  async listarHistoricoNC(ncId: string): Promise<NonConformanceHistoryRow[]> {
    const { data, error } = await supabase
      .from('non_conformance_history')
      .select('*')
      .eq('nc_id', ncId)
      .order('created_at', { ascending: true })
    if (error) throw erroDoBanco(error)
    return (data ?? []) as NonConformanceHistoryRow[]
  },

  /** As respostas anteriores do item (reinspeções), em ordem cronológica — só leitura. */
  async listarHistoricoResposta(responseId: string): Promise<OeChecklistResponseHistoryRow[]> {
    const { data, error } = await supabase
      .from('oe_checklist_response_history')
      .select('*')
      .eq('response_id', responseId)
      .order('created_at', { ascending: true })
    if (error) throw erroDoBanco(error)
    return (data ?? []) as OeChecklistResponseHistoryRow[]
  },

  // ────────────────────────────────────────────────────────────
  // SITE DIARY — Diário de obra
  // ────────────────────────────────────────────────────────────

  async generateDiary(projectId: string, date: string) {
    // Verificar se já existe diário revisado (não sobrescreve)
    // Dia ainda sem diário é o caso normal: maybeSingle (0 linhas não é 406).
    const { data: existing, error: erroExistente } = await supabase
      .from('site_diary')
      .select('id, auto_generated, reviewed_at')
      .eq('project_id', projectId)
      .eq('diary_date', date)
      .maybeSingle()
    if (erroExistente) throw erroDoBanco(erroExistente)

    if (existing && !existing.auto_generated) return existing

    // Buscar dados do dia
    const [{ data: workOrders }, { data: logs }] = await Promise.all([
      supabase
        .from('work_orders')
        .select('id, code, title, status, completion_pct')
        .eq('project_id', projectId)
        .in('status', ['in_progress', 'pending_inspection', 'released']),
      supabase
        .from('work_logs')
        .select('work_order_id, team_id, hours_worked, quantity_executed, team:labor_teams(name)')
        .eq('log_date', date),
    ])

    const workersPresent = (logs ?? []).reduce(
      (sum: number, l: { hours_worked: number | null }) => sum + (l.hours_worked ? 1 : 0),
      0
    )

    const { data, error } = await supabase
      .from('site_diary')
      .upsert({
        project_id: projectId,
        diary_date: date,
        workers_present: workersPresent,
        auto_generated: true,
        field_condition: 'normal',
      }, { onConflict: 'project_id,diary_date', ignoreDuplicates: false })
      .select()
      .single()

    if (error) throw error
    return data
  },

  /**
   * NC abertas (ou em tratamento) das OEs da obra — o que o snapshot do Diário lista. Filtra pela
   * OE (`work_orders!inner` + `project_id`): desde a Qualidade SiAC fase 3a `non_conformances`
   * também guarda NC de RECEBIMENTO (sem OE, tratada na Qualidade) — ela nunca aparece nem conta
   * dentro de uma OE/obra. Antes a leitura nem filtrava a obra (vinham NC de todas as obras que a
   * RLS mostrava). Erro sobe. Usada pelo `reviewDiary` e pelo `OperacionalDiary`.
   */
  async ncsAbertasDaObra(projectId: string): Promise<SiteDiarySnapshot['nonConformances']> {
    const { data, error } = await supabase
      .from('non_conformances')
      .select('id, description, severity, status, work_order:work_orders!inner(project_id)')
      .eq('work_order.project_id', projectId)
      .in('status', ['open', 'in_treatment'])
    if (error) throw erroDoBanco(error)
    return ((data ?? []) as SiteDiarySnapshot['nonConformances'])
      .map(nc => ({ id: nc.id, description: nc.description, severity: nc.severity, status: nc.status }))
  },

  async reviewDiary(diaryId: string, options: {
    weather?: string
    fieldCondition?: string
    generalNotes?: string
    reviewedById?: string
  }) {
    // Gravar snapshot ao revisar
    const { data: current } = await supabase
      .from('site_diary')
      .select('project_id, diary_date')
      .eq('id', diaryId)
      .single()

    const [{ data: workOrders }, ncs] = await Promise.all([
      supabase
        .from('work_orders')
        .select('id, code, title, status, completion_pct')
        .eq('project_id', current!.project_id)
        .in('status', ['in_progress', 'pending_inspection', 'released']),
      workOrderService.ncsAbertasDaObra(current!.project_id),
    ])

    const snapshot = {
      workOrders: workOrders ?? [],
      nonConformances: ncs ?? [],
      snapshotAt: new Date().toISOString(),
    }

    const { data, error } = await supabase
      .from('site_diary')
      .update({
        weather: options.weather ?? null,
        field_condition: options.fieldCondition ?? 'normal',
        general_notes: options.generalNotes ?? null,
        reviewed_by_id: options.reviewedById ?? null,
        reviewed_at: new Date().toISOString(),
        auto_generated: false,
        snapshot,
      })
      .eq('id', diaryId)
      .select()
      .single()

    if (error) throw error
    return data
  },

  // ────────────────────────────────────────────────────────────
  // DASHBOARD — Comparativo de custo
  // ────────────────────────────────────────────────────────────

  async getProjectCostComparison(projectId: string) {
    const { data, error } = await supabase
      .from('vw_project_cost_comparison')
      .select('*')
      .eq('project_id', projectId)

    if (error) throw error
    return data ?? []
  },

  // ────────────────────────────────────────────────────────────
  // HELPERS INTERNOS
  // ────────────────────────────────────────────────────────────

  async _generateCode(projectId: string): Promise<string> {
    const { data, error } = await supabase
      .rpc('generate_work_order_code', { p_project_id: projectId })

    if (error) throw error
    return data as string
  },

  /**
   * Configuração operacional da obra, ou `null` quando a obra não tem linha (o normal — vale o
   * padrão). `maybeSingle`: com `.single()` a obra sem linha era HTTP 406 no console a cada
   * "Solicitar inspeção" (pendência da Qualidade fase 2, 26/11). Erro de leitura sobe.
   */
  async _getProjectConfig(projectId: string): Promise<ConfigOperacionalDaObra> {
    const { data, error } = await supabase
      .from('project_ops_config')
      .select('gate_config')
      .eq('project_id', projectId)
      .maybeSingle()
    if (error) throw erroDoBanco(error)
    return data as ConfigOperacionalDaObra
  },

  async _recalculateTotals(workOrderId: string) {
    const { data: logs, error } = await supabase
      .from('work_logs')
      .select('quantity_executed, calculated_cost')
      .eq('work_order_id', workOrderId)

    if (error) throw error

    const { data: wo } = await supabase
      .from('work_orders')
      .select('planned_quantity')
      .eq('id', workOrderId)
      .single()

    const totalQty = (logs ?? []).reduce(
      (sum: number, l: { quantity_executed: number | null }) => sum + (l.quantity_executed ?? 0),
      0
    )
    const totalLaborCost = (logs ?? []).reduce(
      (sum: number, l: { calculated_cost: number | null }) => sum + (l.calculated_cost ?? 0),
      0
    )

    const plannedQty = wo?.planned_quantity ?? 0
    const completionPct = plannedQty > 0
      ? Math.min(100, (totalQty / plannedQty) * 100)
      : 0

    // busca o custo de material já registrado (via consumo de estoque ou lançamento manual)
    const { data: woCosts } = await supabase
      .from('work_orders')
      .select('actual_material_cost')
      .eq('id', workOrderId)
      .single()

    const materialCost = woCosts?.actual_material_cost ?? 0

    await supabase
      .from('work_orders')
      .update({
        executed_quantity: totalQty,
        completion_pct: Number(completionPct.toFixed(2)),
        actual_labor_cost: totalLaborCost,
        actual_total_cost: totalLaborCost + materialCost,
      })
      .eq('id', workOrderId)
  },
}
