import React, { useState, useEffect } from 'react'
import { AlertTriangle, Plus, Loader2, AlertCircle } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { workOrderService } from '../services/workOrderService'
import { errorMessage } from '../hooks/useOrgContext'
import { useToast } from '../hooks/useToast'
import Button from './ui/Button'
import {
  CAMPO_LINHA, CAMPO_TEXTO, DetalheDaNC, ROTULO, SEVERITY_CONFIG, STATUS_CONFIG,
  useTratamentoDaNC, type NcTratavel,
} from './NaoConformidadeTratamento'

/**
 * Aba "NCs" da OE. O tratamento (encerrar com causa/ação/foto, eficácia, histórico) é o de
 * `NaoConformidadeTratamento` — o mesmo que a Qualidade usa para a NC de recebimento (fase 3a).
 */
interface Props {
  workOrderId: string
}

const OperacionalNC: React.FC<Props> = ({ workOrderId }) => {
  const [ncs, setNcs] = useState<NcTratavel[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const [form, setForm] = useState({
    description: '',
    severity: 'minor' as 'minor' | 'moderate' | 'major',
    dueDate: '',
    causa: '',
    correctiveAction: '',
  })

  const { showToast, localToast } = useToast()

  useEffect(() => {
    loadNCs()
  }, [workOrderId])

  /** `silencioso`: recarrega depois de uma ação sem trocar a lista pelo "carregando". */
  const loadNCs = async (silencioso = false) => {
    if (!silencioso) setLoading(true)
    setError(null)
    try {
      const { data, error: fetchErr } = await supabase
        .from('non_conformances')
        .select(`
          *,
          oe_checklist_responses!nc_id(
            oe_checklist_items(description)
          )
        `)
        .eq('work_order_id', workOrderId)
        .order('created_at', { ascending: false })
      if (fetchErr) throw fetchErr

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const mapped = (data ?? []).map((nc: any) => ({
        ...nc,
        checklist_item_description:
          nc.oe_checklist_responses?.[0]?.oe_checklist_items?.description ?? null,
      }))
      setNcs(mapped)
    } catch (e: unknown) {
      setError(errorMessage(e, 'Erro ao carregar NCs'))
    } finally {
      setLoading(false)
    }
  }

  const tratamento = useTratamentoDaNC({ workOrderId, onMudou: () => loadNCs(true), showToast })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      await workOrderService.createNonConformance({
        workOrderId,
        description: form.description,
        severity: form.severity,
        dueDate: form.dueDate || undefined,
        causa: form.causa || undefined,
        correctiveAction: form.correctiveAction || undefined,
      })
      setForm({ description: '', severity: 'minor', dueDate: '', causa: '', correctiveAction: '' })
      setShowForm(false)
      await loadNCs(true)
    } catch (e: unknown) {
      showToast(errorMessage(e, 'Erro ao registrar NC'), 'error')
    } finally {
      setSaving(false)
    }
  }

  const avisoLocal = localToast && (
    <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
      localToast.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
    }`}>
      <AlertCircle className="w-4 h-4 shrink-0" />
      {localToast.message}
    </div>
  )

  if (loading) {
    return (
      <div className="flex items-center justify-center h-40">
        <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
      </div>
    )
  }

  const openCount = ncs.filter(n => n.status === 'open').length
  const inTreatmentCount = ncs.filter(n => n.status === 'in_treatment').length
  const closedCount = ncs.filter(n => n.status === 'closed').length

  return (
    <div className="space-y-4">
      {/* Summary */}
      {ncs.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-red-50 rounded-xl p-3 text-center">
            <p className="text-xs text-red-400 font-bold uppercase">Abertas</p>
            <p className="text-2xl font-black text-red-700">{openCount}</p>
          </div>
          <div className="bg-amber-50 rounded-xl p-3 text-center">
            <p className="text-xs text-amber-400 font-bold uppercase">Em tratamento</p>
            <p className="text-2xl font-black text-amber-700">{inTreatmentCount}</p>
          </div>
          <div className="bg-green-50 rounded-xl p-3 text-center">
            <p className="text-xs text-green-400 font-bold uppercase">Encerradas</p>
            <p className="text-2xl font-black text-green-700">{closedCount}</p>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-100 rounded-xl text-red-700 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      <Button
        variant="danger"
        onClick={() => setShowForm(s => !s)}
        className="flex items-center gap-2"
      >
        <Plus className="w-4 h-4" />
        {showForm ? 'Cancelar' : 'Registrar NC'}
      </Button>

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-slate-50 rounded-[10px] p-4 border border-slate-100">
          <div className="grid grid-cols-2 gap-x-6 gap-y-4">
            <div className="col-span-2 space-y-1.5">
              <label htmlFor="nc-nova-descricao" className={ROTULO}>Descrição</label>
              <textarea
                id="nc-nova-descricao"
                value={form.description}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                required
                rows={2}
                placeholder="Descreva a não conformidade..."
                className={CAMPO_TEXTO}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="nc-nova-severidade" className={ROTULO}>Severidade</label>
              <select
                id="nc-nova-severidade"
                value={form.severity}
                onChange={e => setForm(f => ({ ...f, severity: e.target.value as typeof form.severity }))}
                className={CAMPO_LINHA}
              >
                <option value="minor">Leve</option>
                <option value="moderate">Moderada</option>
                <option value="major">Grave</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="nc-nova-prazo" className={ROTULO}>Prazo</label>
              <input
                id="nc-nova-prazo"
                type="date"
                value={form.dueDate}
                onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))}
                className={CAMPO_LINHA}
              />
            </div>
            <div className="col-span-2 space-y-1.5">
              <label htmlFor="nc-nova-causa" className={ROTULO}>Causa (opcional)</label>
              <textarea
                id="nc-nova-causa"
                value={form.causa}
                onChange={e => setForm(f => ({ ...f, causa: e.target.value }))}
                rows={2}
                placeholder="Se já conhecida — para encerrar, a causa é obrigatória"
                className={CAMPO_TEXTO}
              />
            </div>
            <div className="col-span-2 space-y-1.5">
              <label htmlFor="nc-nova-acao" className={ROTULO}>Ação corretiva</label>
              <textarea
                id="nc-nova-acao"
                value={form.correctiveAction}
                onChange={e => setForm(f => ({ ...f, correctiveAction: e.target.value }))}
                rows={2}
                placeholder="Descreva a ação corretiva planejada..."
                className={CAMPO_TEXTO}
              />
            </div>
          </div>
          <div className="flex justify-end mt-4">
            <span className="inline-flex" title={saving ? 'Registrando…' : undefined}>
              <Button
                variant="danger"
                type="submit"
                disabled={saving}
                className="flex items-center gap-2"
              >
                {saving && <Loader2 className="w-3 h-3 animate-spin" />}
                Registrar
              </Button>
            </span>
          </div>
        </form>
      )}

      {ncs.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-32 text-slate-300">
          <AlertTriangle className="w-10 h-10 mb-2" />
          <p className="text-sm font-bold">Nenhuma não conformidade</p>
        </div>
      ) : (
        <div className="space-y-2">
          {ncs.map(nc => {
            const sevCfg = SEVERITY_CONFIG[nc.severity]
            const stsCfg = STATUS_CONFIG[nc.status]
            const StsIcon = stsCfg.icon
            const isExpanded = expandedId === nc.id

            return (
              <div key={nc.id} data-nc className="bg-white rounded-[10px] border border-slate-100 overflow-hidden">
                <button
                  onClick={() => setExpandedId(isExpanded ? null : nc.id)}
                  className="w-full flex items-start justify-between px-4 py-3 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-start gap-3 text-left">
                    <StsIcon className={`w-4 h-4 mt-0.5 shrink-0 ${nc.status === 'open' ? 'text-red-500' : nc.status === 'in_treatment' ? 'text-amber-500' : 'text-green-500'}`} />
                    <div>
                      <p className="text-sm font-bold text-slate-800 whitespace-pre-line">{nc.description}</p>
                      <div className="flex items-center gap-x-3 gap-y-1 mt-1 flex-wrap">
                        <span className={`text-sm font-normal ${sevCfg.cls}`}>{sevCfg.label}</span>
                        <span className={`text-sm font-normal ${stsCfg.cls}`}>{stsCfg.label}</span>
                        {nc.status === 'closed' && (
                          <span className={`text-sm font-normal ${nc.eficacia === 'eficaz' ? 'text-green-700' : 'text-amber-700'}`}>
                            Eficácia {nc.eficacia === 'eficaz' ? 'verificada' : 'pendente'}
                          </span>
                        )}
                        {nc.due_date && (
                          <span className="text-xs text-slate-500">
                            Prazo: {new Date(nc.due_date + 'T12:00:00').toLocaleDateString('pt-BR')}
                          </span>
                        )}
                        {nc.checklist_item_description && (
                          <span className="text-xs font-bold text-purple-600 bg-purple-50 px-1.5 py-0.5 rounded">
                            Checklist: {nc.checklist_item_description}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>

                {isExpanded && (
                  <div className="px-4 pb-4 pt-3 border-t border-slate-50">
                    <DetalheDaNC nc={nc} tratamento={tratamento} comFoto />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {tratamento.paineis}

      {avisoLocal}
    </div>
  )
}

export default OperacionalNC
