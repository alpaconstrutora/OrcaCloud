import React, { useEffect, useMemo, useRef, useState } from 'react'
import { X, Loader2, Save, Trash2, Bell, ChevronDown } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { TaskStatus } from '../services/taskService'
import { statusNameKey } from '../utils/taskStatusByName'
import { useConfirm } from './ui/confirm'
import { notificationService } from '../services/notificationService'
import { MSG_EXCLUSAO_RECUSADA, dicaVisibilidade, explicarErroTarefa, motivoParaNaoExcluirTarefa } from '../utils/tarefaPermissoes'
import Button from './ui/Button';

export type TaskRecord = {
  id: string
  org_id: string
  user_id: string
  title: string
  description: string | null
  start_date: string | null
  due_date: string | null
  priority: number
  status: 'open' | 'done' | 'snoozed'
  status_id: string | null
  source_module: string
  source_ref: { type?: string; id?: string; route?: string } | null
  assignee_employee_id: string | null
  project_id: string | null
  parent_task_id: string | null
  space_id: string | null
  folder_id: string | null
  completed_at: string | null
  created_at: string
  alert_at: string | null
}

export type EmployeeOption = { id: string; name: string; role: string; email?: string }
export type ProjectOption  = { id: string; name: string }
export type OrgOption      = { id: string; name: string }
export type FolderOption   = { id: string; space_id: string; name: string }
export type SpaceOption    = { id: string; name: string; color: string; folders: FolderOption[] }

export interface TaskDefaults {
  status_id?: string | null
  assignee_employee_id?: string | null
  priority?: number
  project_id?: string | null
  space_id?: string | null
  folder_id?: string | null
}

interface Props {
  orgId: string
  orgs: OrgOption[]
  employees: EmployeeOption[]
  projects: ProjectOption[]
  statuses?: TaskStatus[]
  spaces?: SpaceOption[]
  task?: TaskRecord | null
  initialDefaults?: TaskDefaults
  parentTaskId?: string | null
  parentTaskTitle?: string | null
  onClose: () => void
  onSaved: () => void
  onOrgChange?: (orgId: string) => void
}

const PRIORITIES: Array<{ value: number; label: string; cls: string }> = [
  { value: 1, label: 'Urgente', cls: 'bg-red-100 text-red-700 border-red-200' },
  { value: 2, label: 'Alta',    cls: 'bg-orange-100 text-orange-700 border-orange-200' },
  { value: 3, label: 'Normal',  cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  { value: 4, label: 'Baixa',   cls: 'bg-blue-50 text-blue-700 border-blue-200' },
]

function toLocalInput(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

const TaskForm: React.FC<Props> = ({
  orgId, orgs, employees, projects, statuses = [], spaces = [], task, initialDefaults = {},
  parentTaskId = null, parentTaskTitle = null,
  onClose, onSaved, onOrgChange,
}) => {
  const confirm = useConfirm()
  const [selectedOrgId, setSelectedOrgId] = useState(task?.org_id ?? orgId)
  const [title, setTitle]             = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [startDate, setStartDate]     = useState(toLocalInput(task?.start_date ?? null))
  const [due, setDue]                 = useState(toLocalInput(task?.due_date ?? null))
  const [priority, setPriority]       = useState<number>(
    task?.priority ?? initialDefaults.priority ?? 3
  )
  const [statusId, setStatusId]       = useState<string>(
    task?.status_id ?? initialDefaults.status_id ?? statuses.find(s => s.is_default)?.id ?? ''
  )
  const [assigneeId, setAssigneeId]   = useState<string>(
    task?.assignee_employee_id ?? initialDefaults.assignee_employee_id ?? ''
  )
  const [projectId, setProjectId]     = useState<string>(
    task?.project_id ?? initialDefaults.project_id ?? ''
  )
  const [spaceId, setSpaceId]         = useState<string>(
    task?.space_id ?? initialDefaults.space_id ?? ''
  )
  const [folderId, setFolderId]       = useState<string>(
    task?.folder_id ?? initialDefaults.folder_id ?? ''
  )
  const [alertAt, setAlertAt]         = useState(toLocalInput(task?.alert_at ?? null))
  const [collaboratorIds, setCollaboratorIds] = useState<string[]>([])
  const [showCollabDropdown, setShowCollabDropdown] = useState(false)
  const collabRef = useRef<HTMLDivElement>(null)
  const [saving, setSaving]           = useState(false)
  const [error, setError]             = useState<string | null>(null)
  const errorRef = useRef<HTMLDivElement>(null)
  // Quem está logado: só quem criou a tarefa exclui (tasks_delete). Sessão local, sem ida
  // ao servidor; enquanto não chega, o botão fica ligado e o banco decide.
  const [meuId, setMeuId] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    supabase.auth.getSession()
      .then(({ data }) => { if (vivo) setMeuId(data.session?.user?.id ?? null) })
      .catch(() => {})
    return () => { vivo = false }
  }, [])
  const motivoNaoExclui = task?.id ? motivoParaNaoExcluirTarefa(meuId, task.user_id) : null

  // O aviso de erro fica no fim do formulário, que rola: ao aparecer, rola até ele.
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [error])

  // Pastas do espaço selecionado
  const spaceFolders = useMemo(
    () => spaces.find(s => s.id === spaceId)?.folders ?? [],
    [spaces, spaceId]
  )

  // Filtra apenas os status da org selecionada
  const orgStatuses = useMemo(
    () => statuses.filter(s => s.org_id === selectedOrgId),
    [statuses, selectedOrgId]
  )

  // Status é por organização: se o status atual não é da org escolhida (padrão vindo de
  // um grupo/coluna em "Todas", ou troca de organização no form), usa o de MESMO NOME da
  // org; sem ele, o padrão dela. Antes gravava status_id de outra organização.
  useEffect(() => {
    if (orgStatuses.length === 0) return
    if (statusId && orgStatuses.some(s => s.id === statusId)) return
    const current = statuses.find(s => s.id === statusId)
    const sameName = current ? orgStatuses.find(s => statusNameKey(s.name) === statusNameKey(current.name)) : undefined
    const def = sameName ?? orgStatuses.find(s => s.is_default) ?? orgStatuses[0]
    if (def) setStatusId(def.id)
  }, [orgStatuses])

  // Carrega colaboradores ao editar tarefa existente
  useEffect(() => {
    if (!task?.id) return
    supabase
      .from('task_collaborators')
      .select('employee_id')
      .eq('task_id', task.id)
      .then(({ data }) => {
        if (data) setCollaboratorIds(data.map(r => r.employee_id))
      })
  }, [task?.id])

  // Fecha dropdown de envolvidos ao clicar fora
  useEffect(() => {
    if (!showCollabDropdown) return
    const handler = (e: MouseEvent) => {
      if (collabRef.current && !collabRef.current.contains(e.target as Node))
        setShowCollabDropdown(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [showCollabDropdown])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const save = async () => {
    if (!title.trim()) { setError('Título é obrigatório'); return }
    if (!selectedOrgId) { setError('Selecione uma organização'); return }
    setSaving(true); setError(null)
    const selectedStatus = orgStatuses.find(s => s.id === statusId)
    const legacyStatus = selectedStatus?.is_done ? 'done' : 'open'

    const payload = {
      title:                title.trim(),
      description:          description.trim() || null,
      start_date:           startDate ? new Date(startDate).toISOString() : null,
      due_date:             due       ? new Date(due).toISOString()       : null,
      priority,
      status_id:            statusId  || null,
      status:               legacyStatus,
      assignee_employee_id: assigneeId || null,
      project_id:           projectId  || null,
      space_id:             spaceId    || null,
      folder_id:            folderId   || null,
      alert_at:             alertAt    ? new Date(alertAt).toISOString() : null,
    }
    try {
      let taskId: string
      if (task?.id) {
        const { error: e } = await supabase.from('tasks').update({ ...payload, org_id: selectedOrgId }).eq('id', task.id)
        if (e) throw e
        taskId = task.id
      } else {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) throw new Error('Usuário não autenticado')
        const { data: inserted, error: e } = await supabase
          .from('tasks')
          .insert({
            ...payload,
            org_id: selectedOrgId,
            user_id: user.id,
            source_module: 'manual',
            parent_task_id: parentTaskId ?? null,
          })
          .select().single()
        if (e) throw e
        if (!inserted) throw new Error('Tarefa não foi salva — tente novamente')
        taskId = (inserted as { id: string }).id
      }
      // Colaboradores anteriores (para detectar novos)
      const { data: prevCollabs } = await supabase
        .from('task_collaborators')
        .select('employee_id')
        .eq('task_id', taskId)
      const prevIds = new Set((prevCollabs ?? []).map((r: { employee_id: string }) => r.employee_id))
      const newlyAdded = collaboratorIds.filter(id => !prevIds.has(id))

      // Sincroniza colaboradores: remove todos e reinsere os selecionados
      await supabase.from('task_collaborators').delete().eq('task_id', taskId)
      if (collaboratorIds.length > 0) {
        await supabase.from('task_collaborators').insert(
          collaboratorIds.map(eid => ({ task_id: taskId, employee_id: eid }))
        )
      }

      // Notifica colaboradores recém-adicionados
      if (newlyAdded.length > 0) {
        const notifPromises = newlyAdded
          .map(eid => employees.find(e => e.id === eid))
          .filter((emp): emp is EmployeeOption & { email: string } => !!emp?.email)
          .map(emp =>
            notificationService.sendNotification({
              recipientEmail: emp.email,
              title: 'Você foi adicionado como envolvido em uma tarefa',
              message: `A tarefa "${title.trim()}" foi compartilhada com você.`,
              type: 'operacional',
            }).catch(() => null)
          )
        await Promise.all(notifPromises)
      }

      onSaved()
    } catch (e) {
      setError(explicarErroTarefa(e as { code?: string; message?: string; details?: string }))
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!task?.id) return
    if (!await confirm({
      title: 'Excluir esta tarefa?',
      message: 'As subtarefas também serão excluídas. Essa ação não pode ser desfeita.',
      variant: 'danger',
      confirmLabel: 'Excluir',
    })) return
    setSaving(true)
    // A RLS esconde o que não pode ser apagado: o DELETE volta 0 linhas, sem erro.
    // Sem a comparação, o formulário fechava como se tivesse excluído.
    const { data, error: e } = await supabase.from('tasks').delete().eq('id', task.id).select('id')
    setSaving(false)
    if (e) { setError(explicarErroTarefa(e)); return }
    if (!data || data.length === 0) { setError(MSG_EXCLUSAO_RECUSADA); return }
    onSaved()
  }

  const toggleCollaborator = (empId: string) =>
    setCollaboratorIds(prev =>
      prev.includes(empId) ? prev.filter(id => id !== empId) : [...prev, empId]
    )

  const sel = 'w-full px-3 h-9 border border-gray-300 rounded-[6px] text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none bg-white enabled:hover:border-gray-400'
  // Área de texto não leva h-9: mantém a altura de várias linhas.
  const selArea = 'w-full px-3 py-2.5 border border-gray-300 rounded-[6px] text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none bg-white enabled:hover:border-gray-400'
  const inp = 'mt-1.5 ' + sel

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="bg-white rounded-[10px] shadow-2xl w-full max-w-xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 flex-shrink-0">
          <div>
            <h2 className="text-lg font-black text-slate-900">
              {task?.id ? 'Editar tarefa' : parentTaskId ? 'Nova subtarefa' : 'Nova tarefa'}
            </h2>
            {parentTaskTitle && (
              <p className="text-xs text-slate-400 mt-0.5 font-medium">↳ {parentTaskTitle}</p>
            )}
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="text-slate-400">
            <X className="w-5 h-5" />
          </Button>
        </div>

        <div className="px-6 py-5 space-y-4 overflow-y-auto flex-1">
          {orgs.length > 1 && !parentTaskId && (
            <div>
              <label className="text-xs font-semibold text-slate-500">Organização</label>
              <select
                value={selectedOrgId}
                onChange={(e) => {
                  const newOrg = e.target.value
                  setSelectedOrgId(newOrg)
                  // Espaço, pasta e status são vinculados à org — resetar ao trocar
                  setSpaceId('')
                  setFolderId('')
                  setStatusId('')
                  onOrgChange?.(newOrg)
                }}
                className={inp}
              >
                <option value="">Selecione...</option>
                {orgs.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-slate-500">Título *</label>
            <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} className={inp} placeholder="O que precisa ser feito?" />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-500">Descrição</label>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} className={'mt-1.5 ' + selArea + ' resize-none'} placeholder="Opcional" />
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-500">Responsável</label>
              <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className={inp}>
                <option value="">Nenhum</option>
                {employees.map(emp => <option key={emp.id} value={emp.id}>{emp.name}{emp.role ? ` — ${emp.role}` : ''}</option>)}
              </select>
              <p className="mt-1 text-xs text-slate-500">{dicaVisibilidade(assigneeId, spaceId)}</p>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500">Obra / Projeto</label>
              <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className={inp}>
                <option value="">Nenhuma</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          </div>

          {/* Envolvidos — multi-select */}
          {employees.length > 0 && (
            <div ref={collabRef}>
              <label className="text-xs font-semibold text-slate-500">Envolvidos (visualização)</label>
              <div className="mt-1.5 relative">
                {collaboratorIds.length > 0 && (
                  <div className="flex flex-wrap gap-1 mb-1.5">
                    {collaboratorIds.map(id => {
                      const emp = employees.find(e => e.id === id)
                      if (!emp) return null
                      return (
                        <span key={id} className="flex items-center gap-1 px-2 py-1 bg-blue-50 text-blue-700 rounded-[6px] text-xs font-medium border border-blue-200">
                          {emp.name}
                          <button
                            type="button"
                            onClick={() => toggleCollaborator(id)}
                            className="hover:text-red-500 transition-colors"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      )
                    })}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setShowCollabDropdown(v => !v)}
                  className={`${sel} flex items-center justify-between text-left ${collaboratorIds.length === 0 ? 'text-slate-400' : 'text-slate-700'}`}
                >
                  <span className="text-sm">
                    {collaboratorIds.length === 0
                      ? 'Selecionar envolvidos...'
                      : `${collaboratorIds.length} envolvido${collaboratorIds.length > 1 ? 's' : ''} selecionado${collaboratorIds.length > 1 ? 's' : ''}`}
                  </span>
                  <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${showCollabDropdown ? 'rotate-180' : ''}`} />
                </button>
                {showCollabDropdown && (
                  <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-[10px] shadow-lg max-h-44 overflow-y-auto">
                    {employees
                      .filter(emp => emp.id !== assigneeId)
                      .map(emp => (
                        <label
                          key={emp.id}
                          className="flex items-center gap-2.5 px-3 py-2 hover:bg-slate-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={collaboratorIds.includes(emp.id)}
                            onChange={() => toggleCollaborator(emp.id)}
                            className="w-3.5 h-3.5 rounded text-blue-600 border-slate-300"
                          />
                          <span className="text-sm font-medium text-slate-700">{emp.name}</span>
                          {emp.role && <span className="text-xs text-slate-400">{emp.role}</span>}
                        </label>
                      ))}
                    {employees.filter(emp => emp.id !== assigneeId).length === 0 && (
                      <p className="px-3 py-2 text-xs text-slate-400">Nenhum colaborador disponível</p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Espaço → Pasta (encadeados) — oculto em subtarefas */}
          {!parentTaskId && spaces.length > 0 && (
            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-500">Espaço</label>
                <div className="relative mt-1.5">
                  {/* ponto colorido do espaço selecionado */}
                  {spaceId && (
                    <span
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full pointer-events-none"
                      style={{ backgroundColor: spaces.find(s => s.id === spaceId)?.color ?? '#94a3b8' }}
                    />
                  )}
                  <select
                    value={spaceId}
                    onChange={(e) => { setSpaceId(e.target.value); setFolderId('') }}
                    className={sel + (spaceId ? ' pl-8' : '')}
                  >
                    <option value="">Nenhum</option>
                    {spaces.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500">Pasta</label>
                <select
                  value={folderId}
                  onChange={(e) => setFolderId(e.target.value)}
                  disabled={!spaceId || spaceFolders.length === 0}
                  className={inp + ' disabled:opacity-40 disabled:cursor-not-allowed'}
                >
                  <option value="">Nenhuma</option>
                  {spaceFolders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-x-6 gap-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-500">Data início</label>
              <input type="datetime-local" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inp} />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500">Término</label>
              <input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className={inp} />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
              <Bell className="w-3 h-3" /> Alerta / Lembrete
            </label>
            <div className="relative mt-1.5">
              <input
                type="datetime-local"
                value={alertAt}
                onChange={(e) => setAlertAt(e.target.value)}
                className={sel + ' pr-8'}
              />
              {alertAt && (
                <button
                  type="button"
                  onClick={() => setAlertAt('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-300 hover:text-red-400 transition-colors"
                  title="Remover alerta"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {alertAt && (
              <p className="text-xs text-amber-600 font-medium mt-1 flex items-center gap-1">
                <Bell className="w-3 h-3" />
                Alerta agendado para {new Date(alertAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </p>
            )}
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-500">Prioridade</label>
            <div className="mt-1.5 flex gap-1.5">
              {PRIORITIES.map(p => (
                <button key={p.value} onClick={() => setPriority(p.value)}
                  className={`flex-1 px-2 py-2 rounded-[6px] text-sm font-medium border transition-all
                    ${priority === p.value ? p.cls + ' ring-2 ring-offset-1 ring-slate-300' : 'bg-white text-slate-400 border-slate-100 hover:border-slate-200'}`}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {orgStatuses.length > 0 && (
            <div>
              <label className="text-xs font-semibold text-slate-500">Status</label>
              <div className="mt-1.5 flex gap-1.5 flex-wrap">
                {orgStatuses.map(s => (
                  <button
                    key={s.id}
                    onClick={() => setStatusId(s.id)}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-[6px] text-sm font-medium border transition-all
                      ${statusId === s.id
                        ? 'ring-2 ring-offset-1 ring-slate-300 border-transparent'
                        : 'bg-white border-slate-100 text-slate-400 hover:border-slate-200'}`}
                    style={statusId === s.id ? { backgroundColor: s.color + '20', color: s.color, borderColor: s.color } : {}}
                  >
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: s.color }} />
                    {s.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && <div ref={errorRef} role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-[6px] px-3 py-2">{error}</div>}
        </div>

        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 border-t border-slate-100 flex-shrink-0">
          <div>
            {task?.id && (
              // Desligado diz o motivo: o title fica no <span>, porque botão desligado não recebe o hover.
              <span className="inline-flex" title={motivoNaoExclui ?? undefined}>
                <button onClick={remove} disabled={saving || !!motivoNaoExclui}
                  aria-describedby={motivoNaoExclui ? 'tarefa-motivo-nao-exclui' : undefined}
                  className="flex items-center gap-1.5 text-sm font-medium text-red-600 hover:text-red-700 disabled:text-slate-400 disabled:cursor-not-allowed pointer-coarse:py-1.5 pointer-coarse:-my-1.5">
                  <Trash2 className="w-3.5 h-3.5" /> Excluir
                </button>
                {motivoNaoExclui && <span id="tarefa-motivo-nao-exclui" className="sr-only">{motivoNaoExclui}</span>}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={onClose} disabled={saving} className="text-slate-500">Cancelar</Button>
            <Button variant="primary" onClick={save} disabled={saving}>
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Salvar
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default TaskForm
