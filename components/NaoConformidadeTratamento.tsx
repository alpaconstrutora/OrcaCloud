import React, { useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, Loader2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { workOrderService } from '../services/workOrderService'
import type { NCEficacia, NonConformanceHistoryRow } from '../types/operational-control'
import { errorMessage } from '../hooks/useOrgContext'
import { useNomeDoUsuario } from '../hooks/usePermissaoQualidadeDaOE'
import Button from './ui/Button'
import { useConfirm } from './ui/confirm'
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetPanel, SheetTitle } from './ui/sheet'

/**
 * Tratamento da não conformidade — o formulário da Qualidade SiAC fase 2 (causa, ação corretiva, foto
 * da correção, verificação de eficácia, histórico), num lugar só para as duas origens:
 *  - NC de OE: a aba "NCs" da OE (`OperacionalNC`), com foto (a pasta e a evidência são da OE);
 *  - NC de recebimento (fase 3a, sem OE): a aba "Não conformidades" da Qualidade. SEM foto nesta
 *    fase: `evidence_files.work_order_id` é obrigatório (decisão do controlador, 04/12) — no lugar do
 *    campo, o aviso `AVISO_SEM_FOTO_NC_RECEBIMENTO`. O resto grava igual (`workOrderService`).
 *
 * `useTratamentoDaNC` devolve as ações e os três painéis (Encerrar, Verificar eficácia, Histórico);
 * quem usa renderiza `paineis` como IRMÃOS do que estiver aberto (Sheet dentro do painel de outro
 * fica preso no `transform` dele — UI_PATTERNS §4). `DetalheDaNC` é o corpo da NC (causa, ação,
 * eficácia, botões) — o mesmo na OE e na Qualidade.
 */

/** A NC como `non_conformances` a devolve (o que o tratamento lê e mostra). */
export interface NcTratavel {
  id: string
  description: string
  severity: 'minor' | 'moderate' | 'major'
  status: 'open' | 'in_treatment' | 'closed'
  due_date: string | null
  corrective_action: string | null
  causa: string | null
  eficacia: NCEficacia | null
  eficacia_em: string | null
  eficacia_por: string | null
  /** Motivo da última verificação de eficácia (gravado no "não eficaz"). */
  eficacia_motivo: string | null
  resolution_evidence_id: string | null
  created_at: string
  closed_at: string | null
  checklist_item_description?: string | null
}

export const SEVERITY_CONFIG = {
  minor: { label: 'Leve', cls: 'text-yellow-700' },
  moderate: { label: 'Moderada', cls: 'text-orange-700' },
  major: { label: 'Grave', cls: 'text-red-700' },
}

export const STATUS_CONFIG = {
  open: { label: 'Aberta', cls: 'text-red-700', icon: AlertTriangle },
  in_treatment: { label: 'Em tratamento', cls: 'text-amber-700', icon: Clock },
  closed: { label: 'Encerrada', cls: 'text-green-700', icon: CheckCircle2 },
}

export const EFICACIA_LABELS: Record<NCEficacia, string> = {
  pendente: 'pendente',
  eficaz: 'eficaz',
  nao_eficaz: 'não eficaz',
}

/** No lugar do campo de foto, na NC de recebimento (sem OE: não há onde gravar a evidência). */
export const AVISO_SEM_FOTO_NC_RECEBIMENTO = 'Foto da correção ainda não disponível para não conformidade de recebimento.'

const MOTIVO_SEM_CAUSA = 'Informe a causa para encerrar a não conformidade.'
const MOTIVO_SEM_ACAO = 'Informe a ação corretiva para encerrar a não conformidade.'
const MOTIVO_NAO_EFICAZ_SEM_MOTIVO = 'Informe o motivo para registrar a correção como não eficaz.'

export const fmtDataHora = (d: string | null) =>
  d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'

export const CAMPO_TEXTO = 'w-full px-3 py-2 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-red-400 resize-none enabled:hover:border-gray-400'
export const CAMPO_LINHA = 'w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-slate-900 focus:outline-none focus:border-red-400 enabled:hover:border-gray-400'
export const ROTULO = 'text-xs font-semibold text-slate-500'

interface OpcoesDoTratamento {
  /**
   * OE das NCs: com ela, o encerramento aceita foto (sobe para a pasta da org DA OE — o service lê
   * `work_orders.org_id`, nunca o topo, REGRA #5). `null` = NC de recebimento: sem campo de foto.
   */
  workOrderId: string | null
  /** Depois de cada gravação (recarregar sem trocar a tela pelo "carregando"). */
  onMudou(): Promise<void> | void
  showToast(mensagem: string, tipo?: 'success' | 'error'): void
  /** Camada dos painéis — acima de um Sheet já aberto (o detalhe da NC na Qualidade). */
  zIndex?: number
}

export interface TratamentoDaNC {
  iniciarTratamento(nc: NcTratavel): Promise<void>
  abrirEncerrar(nc: NcTratavel): void
  abrirEficacia(nc: NcTratavel): void
  abrirHistorico(nc: NcTratavel): Promise<void>
  /** Os três painéis — renderizar como irmãos do conteúdo (nunca dentro de outro Sheet). */
  paineis: React.ReactNode
}

export function useTratamentoDaNC({ workOrderId, onMudou, showToast, zIndex }: OpcoesDoTratamento): TratamentoDaNC {
  const comFoto = workOrderId !== null

  // Encerrar (Sheet): causa e ação corretiva obrigatórias, foto da correção opcional (só NC de OE).
  const [encerrarDe, setEncerrarDe] = useState<NcTratavel | null>(null)
  const [encerrarForm, setEncerrarForm] = useState({ causa: '', acao: '' })
  const [foto, setFoto] = useState<File | null>(null)
  /** Foto já enviada nesta tentativa: se o encerramento falhar, tentar de novo não sobe outra. */
  const [fotoEnviada, setFotoEnviada] = useState<{ file: File; id: string } | null>(null)
  const [encerrando, setEncerrando] = useState(false)

  // Verificar eficácia (Sheet)
  const [eficaciaDe, setEficaciaDe] = useState<NcTratavel | null>(null)
  const [motivoNaoEficaz, setMotivoNaoEficaz] = useState('')
  const [registrandoEficacia, setRegistrandoEficacia] = useState(false)

  // Histórico (Sheet)
  const [historicoDe, setHistoricoDe] = useState<NcTratavel | null>(null)
  const [historico, setHistorico] = useState<NonConformanceHistoryRow[]>([])
  const [carregandoHistorico, setCarregandoHistorico] = useState(false)

  const confirm = useConfirm()
  const nomeDoUsuario = useNomeDoUsuario()

  const iniciarTratamento = async (nc: NcTratavel) => {
    try {
      const { error: updErr } = await supabase.from('non_conformances').update({ status: 'in_treatment' }).eq('id', nc.id)
      if (updErr) throw updErr
      await onMudou()
    } catch (e: unknown) {
      showToast(errorMessage(e, 'Erro ao atualizar NC'), 'error')
    }
  }

  // ── Encerrar ────────────────────────────────────────────────────────────────

  const abrirEncerrar = (nc: NcTratavel) => {
    setEncerrarDe(nc)
    setEncerrarForm({ causa: nc.causa ?? '', acao: nc.corrective_action ?? '' })
    setFoto(null)
    setFotoEnviada(null)
  }

  const motivoSemEncerrar = !encerrarForm.causa.trim()
    ? MOTIVO_SEM_CAUSA
    : !encerrarForm.acao.trim()
      ? MOTIVO_SEM_ACAO
      : null

  const encerrarSujo = Boolean(encerrarDe) && (
    encerrarForm.causa !== (encerrarDe?.causa ?? '') ||
    encerrarForm.acao !== (encerrarDe?.corrective_action ?? '') ||
    foto !== null
  )

  /** X e "Cancelar": com texto/foto, pergunta antes de descartar (Esc e clique fora: `dirty` do Sheet). */
  const confirmarDescarte = () => confirm({
    title: 'Sair sem salvar?',
    message: 'Há alterações não salvas. Se sair agora, elas serão perdidas.',
    variant: 'warning',
    confirmLabel: 'Sair e descartar',
    cancelLabel: 'Continuar editando',
  })

  const fecharEncerrar = async () => {
    if (encerrarSujo && !encerrando && !(await confirmarDescarte())) return
    setEncerrarDe(null)
  }

  const handleEncerrar = async () => {
    const nc = encerrarDe
    if (!nc || motivoSemEncerrar || encerrando) return
    setEncerrando(true)
    try {
      let evidenciaId: string | undefined
      if (foto && workOrderId) {
        if (fotoEnviada?.file === foto) {
          evidenciaId = fotoEnviada.id
        } else {
          // A pasta é a da org DA OE (o service lê work_orders.org_id) — não a do topo (REGRA #5).
          evidenciaId = await workOrderService.enviarFotoEvidencia({
            workOrderId,
            file: foto,
            prefixo: `nc_${nc.id}`,
            gate: 'free',
            description: `Correção da NC: ${nc.description}`,
          })
          setFotoEnviada({ file: foto, id: evidenciaId })
        }
      }
      await workOrderService.encerrarNC(nc.id, {
        causa: encerrarForm.causa,
        acaoCorretiva: encerrarForm.acao,
        ...(evidenciaId ? { evidenciaId } : {}),
      })
      setEncerrarDe(null)
      showToast('Não conformidade encerrada — a eficácia fica pendente de verificação.')
      await onMudou()
    } catch (e: unknown) {
      showToast(errorMessage(e, 'Erro ao encerrar a NC'), 'error')
    } finally {
      setEncerrando(false)
    }
  }

  // ── Eficácia ────────────────────────────────────────────────────────────────

  const abrirEficacia = (nc: NcTratavel) => {
    setEficaciaDe(nc)
    setMotivoNaoEficaz('')
  }

  const eficaciaSujo = Boolean(eficaciaDe) && motivoNaoEficaz.trim() !== ''

  const fecharEficacia = async () => {
    if (eficaciaSujo && !registrandoEficacia && !(await confirmarDescarte())) return
    setEficaciaDe(null)
  }

  const handleEficacia = async (eficaz: boolean) => {
    const nc = eficaciaDe
    if (!nc || registrandoEficacia) return
    const motivo = motivoNaoEficaz.trim()
    if (!eficaz && !motivo) return
    // O motivo é do "não eficaz": registrar eficaz com motivo digitado descarta o texto — pergunta antes.
    if (eficaz && motivo) {
      const ok = await confirm({
        title: 'Registrar como eficaz?',
        message: 'O motivo digitado é para o "não eficaz" e não será gravado.',
        variant: 'warning',
        confirmLabel: 'Registrar eficaz',
        cancelLabel: 'Voltar',
      })
      if (!ok) return
    }
    setRegistrandoEficacia(true)
    try {
      if (eficaz) await workOrderService.registrarEficacia(nc.id, true)
      else await workOrderService.registrarEficacia(nc.id, false, motivo)
      setEficaciaDe(null)
      showToast(eficaz ? 'Correção verificada como eficaz.' : 'Não eficaz: a não conformidade foi reaberta.')
      await onMudou()
    } catch (e: unknown) {
      showToast(errorMessage(e, 'Erro ao registrar a eficácia'), 'error')
    } finally {
      setRegistrandoEficacia(false)
    }
  }

  // ── Histórico ───────────────────────────────────────────────────────────────

  const abrirHistorico = async (nc: NcTratavel) => {
    setHistoricoDe(nc)
    setHistorico([])
    setCarregandoHistorico(true)
    try {
      setHistorico(await workOrderService.listarHistoricoNC(nc.id))
    } catch (e: unknown) {
      showToast(errorMessage(e, 'Erro ao carregar o histórico da NC'), 'error')
    } finally {
      setCarregandoHistorico(false)
    }
  }

  const paineis = (
    <>
      {/* Encerrar NC */}
      <Sheet open={Boolean(encerrarDe)} onClose={() => setEncerrarDe(null)} size="lg" dirty={encerrarSujo && !encerrando} zIndex={zIndex}>
        {encerrarDe && (
          <>
            <SheetHeader onClose={fecharEncerrar}>
              <SheetTitle>Encerrar não conformidade</SheetTitle>
              <SheetDescription>{encerrarDe.description}</SheetDescription>
            </SheetHeader>
            <SheetPanel className="px-6 py-5 space-y-4">
              <p className="text-sm text-slate-600">
                Causa e ação corretiva são obrigatórias. Depois de encerrada, a eficácia da correção fica pendente de verificação.
              </p>
              <div className="space-y-1.5">
                <label htmlFor="nc-encerrar-causa" className={ROTULO}>Causa</label>
                <textarea
                  id="nc-encerrar-causa"
                  value={encerrarForm.causa}
                  onChange={e => setEncerrarForm(f => ({ ...f, causa: e.target.value }))}
                  rows={3}
                  placeholder="Por que a não conformidade aconteceu?"
                  className={CAMPO_TEXTO}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="nc-encerrar-acao" className={ROTULO}>Ação corretiva</label>
                <textarea
                  id="nc-encerrar-acao"
                  value={encerrarForm.acao}
                  onChange={e => setEncerrarForm(f => ({ ...f, acao: e.target.value }))}
                  rows={3}
                  placeholder="O que foi feito para corrigir?"
                  className={CAMPO_TEXTO}
                />
              </div>
              {comFoto ? (
                <div className="space-y-1.5">
                  <label htmlFor="nc-encerrar-foto" className={ROTULO}>Foto da correção (opcional)</label>
                  <input
                    id="nc-encerrar-foto"
                    type="file"
                    accept="image/*"
                    onChange={e => setFoto(e.target.files?.[0] ?? null)}
                    className="block w-full text-sm text-slate-900 file:mr-3 file:h-9 file:px-3 file:rounded-[6px] file:border-0 file:bg-slate-100 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200"
                  />
                  {encerrarDe.resolution_evidence_id && !foto && (
                    <p className="text-xs text-slate-600">Já há foto de um encerramento anterior; sem foto nova, ela continua.</p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-600">{AVISO_SEM_FOTO_NC_RECEBIMENTO}</p>
              )}
            </SheetPanel>
            <SheetFooter>
              <Button variant="secondary" onClick={fecharEncerrar}>Cancelar</Button>
              <span className="inline-flex" title={motivoSemEncerrar ?? (encerrando ? 'Encerrando…' : undefined)}>
                <Button onClick={handleEncerrar} disabled={Boolean(motivoSemEncerrar) || encerrando} className="flex items-center gap-2">
                  {encerrando && <Loader2 className="w-3 h-3 animate-spin" />}
                  Encerrar
                </Button>
              </span>
            </SheetFooter>
          </>
        )}
      </Sheet>

      {/* Verificar eficácia */}
      <Sheet open={Boolean(eficaciaDe)} onClose={() => setEficaciaDe(null)} size="lg" dirty={eficaciaSujo && !registrandoEficacia} zIndex={zIndex}>
        {eficaciaDe && (
          <>
            <SheetHeader onClose={fecharEficacia}>
              <SheetTitle>Verificar eficácia</SheetTitle>
              <SheetDescription>{eficaciaDe.description}</SheetDescription>
            </SheetHeader>
            <SheetPanel className="px-6 py-5 space-y-4">
              <div className="rounded-[10px] border border-slate-200 p-3 space-y-2">
                <div className="space-y-0.5">
                  <p className={ROTULO}>Causa</p>
                  <p className="text-sm text-slate-800 whitespace-pre-line">{eficaciaDe.causa || '—'}</p>
                </div>
                <div className="space-y-0.5">
                  <p className={ROTULO}>Ação corretiva</p>
                  <p className="text-sm text-slate-800 whitespace-pre-line">{eficaciaDe.corrective_action || '—'}</p>
                </div>
              </div>
              <p className="text-sm text-slate-600">
                A correção resolveu a não conformidade? Não eficaz reabre a NC; o motivo fica na NC e no histórico.
              </p>
              <div className="space-y-1.5">
                <label htmlFor="nc-eficacia-motivo" className={ROTULO}>Motivo (obrigatório se não eficaz)</label>
                <textarea
                  id="nc-eficacia-motivo"
                  value={motivoNaoEficaz}
                  onChange={e => setMotivoNaoEficaz(e.target.value)}
                  rows={3}
                  placeholder="O que mostra que a correção não resolveu?"
                  className={CAMPO_TEXTO}
                />
              </div>
            </SheetPanel>
            <SheetFooter>
              <Button variant="secondary" onClick={fecharEficacia}>Cancelar</Button>
              <span
                className="inline-flex"
                title={!motivoNaoEficaz.trim() ? MOTIVO_NAO_EFICAZ_SEM_MOTIVO : (registrandoEficacia ? 'Registrando…' : undefined)}
              >
                <Button
                  variant="danger"
                  onClick={() => handleEficacia(false)}
                  disabled={!motivoNaoEficaz.trim() || registrandoEficacia}
                >
                  Não eficaz
                </Button>
              </span>
              <span className="inline-flex" title={registrandoEficacia ? 'Registrando…' : undefined}>
                <Button onClick={() => handleEficacia(true)} disabled={registrandoEficacia}>
                  Eficaz
                </Button>
              </span>
            </SheetFooter>
          </>
        )}
      </Sheet>

      {/* Histórico */}
      <Sheet open={Boolean(historicoDe)} onClose={() => setHistoricoDe(null)} size="lg" zIndex={zIndex}>
        {historicoDe && (
          <>
            <SheetHeader onClose={() => setHistoricoDe(null)}>
              <SheetTitle>Histórico da não conformidade</SheetTitle>
              <SheetDescription>{historicoDe.description}</SheetDescription>
            </SheetHeader>
            <SheetPanel className="px-6 py-5 space-y-4">
              {carregandoHistorico ? (
                <div className="text-center py-12"><Loader2 className="w-5 h-5 text-blue-600 animate-spin inline" /></div>
              ) : historico.length === 0 ? (
                <p className="text-sm text-slate-500">Nenhuma mudança registrada desde a abertura.</p>
              ) : (
                <ol className="space-y-3">
                  {[...historico].reverse().map((h, i, lista) => {
                    // Descrição só aparece quando muda em relação à linha anterior (mais antiga).
                    const anterior = lista[i + 1]
                    const descricaoMudou = Boolean(h.description) && (anterior ? anterior.description !== h.description : false)
                    const status = h.status && h.status in STATUS_CONFIG
                      ? STATUS_CONFIG[h.status as keyof typeof STATUS_CONFIG].label
                      : (h.status ?? '—')
                    return (
                      <li key={h.id} className="rounded-[10px] border border-slate-200 p-3 space-y-0.5">
                        <p className="text-sm font-semibold text-slate-900">
                          {h.evento === 'exclusao' ? 'Não conformidade apagada' : status}
                        </p>
                        {h.causa && <p className="text-xs text-slate-700">Causa: {h.causa}</p>}
                        {h.corrective_action && <p className="text-xs text-slate-700">Ação corretiva: {h.corrective_action}</p>}
                        {h.eficacia && <p className="text-xs text-slate-700">Eficácia: {EFICACIA_LABELS[h.eficacia] ?? h.eficacia}</p>}
                        {h.eficacia_motivo && <p className="text-xs text-slate-700">Motivo: {h.eficacia_motivo}</p>}
                        {descricaoMudou && <p className="text-xs text-slate-700">Descrição: {h.description}</p>}
                        <p className="text-xs text-slate-500">
                          {nomeDoUsuario(h.alterado_por)} · {fmtDataHora(h.created_at)}
                        </p>
                      </li>
                    )
                  })}
                </ol>
              )}
            </SheetPanel>
          </>
        )}
      </Sheet>
    </>
  )

  return { iniciarTratamento, abrirEncerrar, abrirEficacia, abrirHistorico, paineis }
}

/**
 * O corpo da NC (causa, ação corretiva, eficácia, ações) — o mesmo no cartão da aba "NCs" da OE e no
 * Sheet da NC de recebimento da Qualidade.
 */
export const DetalheDaNC: React.FC<{ nc: NcTratavel; tratamento: TratamentoDaNC; comFoto: boolean }> = ({ nc, tratamento, comFoto }) => {
  const nomeDoUsuario = useNomeDoUsuario()
  const podeVerificarEficacia = nc.status === 'closed' && nc.eficacia !== 'eficaz'
  return (
    <div className="space-y-3">
      {nc.causa && (
        <div className="space-y-0.5">
          <p className={ROTULO}>Causa</p>
          <p className="text-sm text-slate-800 whitespace-pre-line">{nc.causa}</p>
        </div>
      )}
      {nc.corrective_action && (
        <div className="space-y-0.5">
          <p className={ROTULO}>Ação corretiva</p>
          <p className="text-sm text-slate-800 whitespace-pre-line">{nc.corrective_action}</p>
        </div>
      )}
      {comFoto && nc.resolution_evidence_id && (
        <p className="text-xs text-slate-600">Foto da correção anexada (aba Evidências).</p>
      )}
      {nc.status === 'closed' && nc.eficacia === 'eficaz' && (
        <p className="text-xs text-slate-600">
          Eficácia verificada: eficaz · {nomeDoUsuario(nc.eficacia_por)} · {fmtDataHora(nc.eficacia_em)}
        </p>
      )}
      {nc.status !== 'closed' && nc.eficacia === 'nao_eficaz' && (
        <div className="space-y-0.5">
          <p className="text-xs text-red-700">
            Reaberta: a correção anterior foi verificada como não eficaz
            ({nomeDoUsuario(nc.eficacia_por)} · {fmtDataHora(nc.eficacia_em)}).
          </p>
          {nc.eficacia_motivo && (
            <p className="text-sm text-slate-800 whitespace-pre-line">Motivo: {nc.eficacia_motivo}</p>
          )}
        </div>
      )}
      <div className="flex items-center gap-2 flex-wrap">
        {nc.status === 'open' && (
          <Button size="sm" variant="secondary" onClick={() => tratamento.iniciarTratamento(nc)}>
            Iniciar tratamento
          </Button>
        )}
        {nc.status !== 'closed' && (
          <Button size="sm" variant="secondary" onClick={() => tratamento.abrirEncerrar(nc)}>
            Encerrar NC
          </Button>
        )}
        {podeVerificarEficacia && (
          <Button size="sm" variant="secondary" onClick={() => tratamento.abrirEficacia(nc)}>
            Verificar eficácia
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => tratamento.abrirHistorico(nc)}>
          Histórico
        </Button>
      </div>
      {nc.closed_at && (
        <p className="text-xs text-slate-500">
          Encerrada em {new Date(nc.closed_at).toLocaleDateString('pt-BR')}
        </p>
      )}
    </div>
  )
}
