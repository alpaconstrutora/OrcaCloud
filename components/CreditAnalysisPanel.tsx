import { useApagarAviso } from '../hooks/useApagarAviso';
import React, { useEffect, useState } from 'react';
import { ShieldCheck, ShieldAlert, Shield, Upload, CheckCircle2, Clock, FileText } from 'lucide-react';
import {
    creditAnalysisService, DealCreditAnalysis, CreditChecklist, CreditResult,
    CHECKLIST_LABELS, CHECKLIST_WEIGHTS, calcScore, suggestResult,
} from '../services/creditAnalysisService';
import Button from './ui/Button';

interface Props {
    dealId: string;
    organizationId: string;
    clientName?: string;
    /** O resultado lido e o salvo — o rótulo da sub-aba (Negociação › Financeiro) mostra o status. */
    onResultado?: (r: CreditResult) => void;
}

const RESULT_CONFIG: Record<CreditResult, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
    PENDENTE:    { label: 'Pendente',     color: 'text-gray-500',   bg: 'bg-gray-50',    icon: <Clock size={16} /> },
    EM_ANALISE:  { label: 'Em análise',   color: 'text-amber-700',  bg: 'bg-amber-50',   icon: <Shield size={16} /> },
    APROVADO:    { label: 'Aprovado',     color: 'text-emerald-700',bg: 'bg-emerald-50', icon: <ShieldCheck size={16} /> },
    REPROVADO:   { label: 'Reprovado',    color: 'text-red-600',    bg: 'bg-red-50',     icon: <ShieldAlert size={16} /> },
};

/** Rótulo de cada resultado, para quem mostra o status fora do painel (sub-aba da negociação). */
export const ROTULO_DO_RESULTADO_DE_CREDITO: Record<CreditResult, string> = {
    PENDENTE: RESULT_CONFIG.PENDENTE.label,
    EM_ANALISE: RESULT_CONFIG.EM_ANALISE.label,
    APROVADO: RESULT_CONFIG.APROVADO.label,
    REPROVADO: RESULT_CONFIG.REPROVADO.label,
};

/**
 * Análise de crédito da negociação. Desde 30/11/2026 mora numa sub-aba própria
 * (Negociação › Financeiro › Análise de crédito) e abre direto: o cabeçalho
 * recolhível era para quando ficava empilhada embaixo do plano de pagamento.
 */
export const CreditAnalysisPanel: React.FC<Props> = ({ dealId, organizationId, clientName, onResultado }) => {
    const [analysis, setAnalysis] = useState<DealCreditAnalysis | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState(false);

    const [checklist, setChecklist] = useState<Partial<CreditChecklist>>({});
    const [notes, setNotes] = useState('');
    const [result, setResult] = useState<CreditResult>('PENDENTE');
    const [notification, setNotification] = useState<string | null>(null);
    const apagarAvisoEm = useApagarAviso(setNotification);

    const notify = (msg: string) => { setNotification(msg); apagarAvisoEm(3000); };

    useEffect(() => {
        if (!dealId) return;
        setLoading(true);
        creditAnalysisService.get(dealId)
            .then(data => {
                if (data) {
                    setAnalysis(data);
                    setChecklist(data.checklist ?? {});
                    setNotes(data.notes ?? '');
                    setResult(data.result);
                }
                onResultado?.(data?.result ?? 'PENDENTE');
            })
            .finally(() => setLoading(false));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dealId]);

    const score = calcScore(checklist);
    const suggested = suggestResult(score);

    const handleSave = async () => {
        setSaving(true);
        try {
            const updated = await creditAnalysisService.upsert(organizationId, dealId, {
                score, result, checklist, notes: notes || undefined,
                analyzed_by: 'Usuário',
                analyzed_at: new Date().toISOString(),
            });
            setAnalysis(updated);
            onResultado?.(updated.result);
            notify('Análise salva.');
        } catch (e) {
            notify(`Erro: ${e instanceof Error ? e.message : 'Tente novamente.'}`);
        } finally { setSaving(false); }
    };

    const handleUpload = async (file: File) => {
        setUploading(true);
        try {
            const url = await creditAnalysisService.uploadReport(organizationId, dealId, file);
            const updated = await creditAnalysisService.upsert(organizationId, dealId, { report_pdf_url: url });
            setAnalysis(updated);
            notify('Laudo enviado.');
        } catch (e) {
            notify(`Erro: ${e instanceof Error ? e.message : 'Tente novamente.'}`);
        } finally { setUploading(false); }
    };

    return (
        <div>
            {notification && (
                <div className="fixed bottom-6 right-6 z-50 bg-gray-900 text-white px-4 py-3 rounded-xl text-sm shadow-lg">
                    {notification}
                </div>
            )}

            {/* Sem cabeçalho nem moldura: a sub-aba já se chama "Análise de crédito" e mostra o
                status no rótulo; o parecer escolhido aparece nos botões de Parecer (30/11/2026). */}
            {loading ? (
                <p className="text-sm text-gray-500">Carregando…</p>
            ) : (
                <div className="space-y-5">
                    {/* Score bar */}
                    <div className="space-y-1.5">
                        <div className="flex justify-between items-center">
                            <p className="text-xs font-semibold text-slate-500">Score documental</p>
                            <div className="flex items-center gap-2">
                                <span className="text-lg font-black text-gray-900">{score}</span>
                                <span className="text-xs text-gray-500">/100</span>
                                {suggested !== result && (
                                    <button
                                        type="button"
                                        onClick={() => setResult(suggested)}
                                        className="text-xs text-blue-600 hover:underline"
                                    >
                                        Sugerir: {RESULT_CONFIG[suggested].label}
                                    </button>
                                )}
                            </div>
                        </div>
                        <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                            <div
                                className={`h-full rounded-full transition-all duration-500 ${score >= 80 ? 'bg-emerald-500' : score >= 50 ? 'bg-amber-500' : 'bg-red-400'}`}
                                style={{ width: `${score}%` }}
                            />
                        </div>
                    </div>

                    {/* Checklist */}
                    <div className="space-y-2">
                        <p className="text-xs font-semibold text-slate-500">Documentos</p>
                        <div className="grid grid-cols-1 gap-1.5">
                            {(Object.keys(CHECKLIST_LABELS) as (keyof CreditChecklist)[]).map(key => (
                                <label key={key} className="relative flex items-center gap-3 cursor-pointer group">
                                    <input
                                        type="checkbox"
                                        className="sr-only peer"
                                        checked={!!checklist[key]}
                                        onChange={() => setChecklist(prev => ({ ...prev, [key]: !prev[key] }))}
                                    />
                                    <div
                                        aria-hidden="true"
                                        className={`w-5 h-5 rounded-[6px] border-2 flex items-center justify-center transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 peer-focus-visible:ring-offset-1 ${
                                            checklist[key]
                                                ? 'bg-emerald-500 border-emerald-500'
                                                : 'bg-white border-gray-300 group-hover:border-emerald-400'
                                        }`}
                                    >
                                        {checklist[key] && <CheckCircle2 size={13} className="text-white" />}
                                    </div>
                                    <span className="text-sm text-gray-700 flex-1">{CHECKLIST_LABELS[key]}</span>
                                    <span className="text-xs text-gray-500 tabular-nums">+{CHECKLIST_WEIGHTS[key]} pts</span>
                                </label>
                            ))}
                        </div>
                    </div>

                    {/* Resultado */}
                    <div className="space-y-2">
                        <p className="text-xs font-semibold text-slate-500">Parecer</p>
                        <div className="flex gap-2">
                            {(['PENDENTE', 'EM_ANALISE', 'APROVADO', 'REPROVADO'] as CreditResult[]).map(r => (
                                <button
                                    key={r}
                                    type="button"
                                    onClick={() => setResult(r)}
                                    aria-pressed={result === r}
                                    className={`flex-1 h-8 rounded-[6px] text-xs font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                                        result === r
                                            ? `${RESULT_CONFIG[r].bg} ${RESULT_CONFIG[r].color} ring-1 ring-current`
                                            : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                                    }`}
                                >
                                    {RESULT_CONFIG[r].label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Notas */}
                    <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-slate-500">Observações</p>
                        <textarea
                            value={notes}
                            onChange={e => setNotes(e.target.value)}
                            rows={3}
                            placeholder="Restrições encontradas, condicionantes, justificativa do parecer…"
                            aria-label="Observações da análise de crédito"
                            className="w-full rounded-[6px] border border-gray-300 px-3 py-2 text-sm bg-white text-gray-700 placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none enabled:hover:border-gray-400"
                        />
                    </div>

                    {/* Laudo PDF */}
                    <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-slate-500">Laudo de crédito (PDF)</p>
                        {analysis?.report_pdf_url ? (
                            <div className="flex items-center gap-2 p-3 bg-blue-50 rounded-[6px]">
                                <FileText size={15} className="text-blue-600" />
                                <a href={analysis.report_pdf_url} target="_blank" rel="noopener noreferrer"
                                    className="text-sm text-blue-600 hover:underline flex-1 truncate">
                                    Ver laudo anexado
                                </a>
                            </div>
                        ) : (
                            <label className="relative flex items-center gap-2 p-3 bg-white border border-dashed border-gray-300 rounded-[6px] cursor-pointer hover:border-blue-400 hover:bg-blue-50 transition-colors focus-within:ring-2 focus-within:ring-blue-500">
                                <Upload size={15} className="text-gray-500" aria-hidden="true" />
                                <span className="text-sm text-gray-600">{uploading ? 'Enviando…' : 'Anexar PDF do laudo'}</span>
                                <input type="file" accept=".pdf" className="sr-only" disabled={uploading}
                                    onChange={e => e.target.files?.[0] && handleUpload(e.target.files[0])} />
                            </label>
                        )}
                    </div>

                    {/* Actions */}
                    <div className="flex justify-end gap-3 pt-1">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={handleSave}
                            disabled={saving}
                        >
                            {saving ? 'Salvando…' : 'Salvar análise'}
                        </Button>
                    </div>

                    {analysis?.analyzed_by && (
                        <p className="text-xs text-gray-500 text-right">
                            Analisado por {analysis.analyzed_by}
                            {analysis.analyzed_at && ` em ${new Date(analysis.analyzed_at).toLocaleDateString('pt-BR')}`}
                        </p>
                    )}
                </div>
            )}
        </div>
    );
};

export default CreditAnalysisPanel;
