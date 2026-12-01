import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import type { ImovibStudy } from '../types';
import type { ImovibMathResult } from '../hooks/useImovibMath';
import { useImovibEdicao } from '../hooks/useImovibEdicao';
import { imovibService, ErroDoParecerDaIa } from '../services/imovibService';
import { assinaturaDaEntrada, entradaDoParecer, type ParecerDaIa } from '../utils/imovibParecerIa';
import type { AchadoDaAuditoria } from '../utils/imovibAuditoria';

/**
 * Parecer da IA sobre a Auditoria (plano docs/planos/2026-12-01-imovib-auditoria-e-alvo.md, Entrega 2).
 * Fica ACIMA da fila de achados (§6.14). A IA lê só os achados e os números-resumo (utils/imovibParecerIa.ts);
 * o parecer fica guardado no estudo e a tela avisa quando o estudo mudou desde ele (assinatura diferente).
 * Apoio à análise: a decisão é do parecer da pessoa (Resumo Executivo) e do Comitê.
 */

const BOTAO = 'flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 shrink-0';
const COR_DA_PRIORIDADE: Record<ParecerDaIa['pontos'][number]['prioridade'], string> = {
    alta: 'text-red-700',
    media: 'text-amber-700',
    baixa: 'text-gray-600',
};
const ROTULO_DA_PRIORIDADE: Record<ParecerDaIa['pontos'][number]['prioridade'], string> = { alta: 'Alta', media: 'Média', baixa: 'Baixa' };

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

interface Props {
    study: ImovibStudy;
    math: ImovibMathResult;
    /** null = a auditoria ainda está conferindo. */
    achados: AchadoDaAuditoria[] | null;
    /** Recarrega o estudo depois de gravar o parecer. */
    onGerado: () => void;
}

const ImovibParecerDaIaCard: React.FC<Props> = ({ study, math, achados, onGerado }) => {
    const { pode, motivo } = useImovibEdicao();
    const [gerando, setGerando] = useState(false);
    const [erro, setErro] = useState<{ texto: string; naoConfigurada: boolean } | null>(null);
    // Parecer que voltou sem ficar guardado (o estudo recusou a gravação): mostra assim mesmo.
    const [soNaTela, setSoNaTela] = useState<{ parecer: ParecerDaIa; aviso: string } | null>(null);
    const entrada = useMemo(() => (achados ? entradaDoParecer(study, math, achados) : null), [study, math, achados]);
    const [assinaturaAtual, setAssinaturaAtual] = useState<string | null>(null);
    useEffect(() => {
        let vivo = true;
        if (!entrada) { setAssinaturaAtual(null); return; }
        void assinaturaDaEntrada(entrada).then(a => { if (vivo) setAssinaturaAtual(a); });
        return () => { vivo = false; };
    }, [entrada]);

    const parecer = soNaTela?.parecer ?? study.auditoria_ia ?? null;
    const desatualizado = !!parecer && !!assinaturaAtual && parecer.assinatura !== assinaturaAtual;
    const motivoDesligado = !pode ? motivo : !entrada ? 'Aguarde a auditoria terminar de conferir o estudo.' : gerando ? 'Gerando o parecer…' : undefined;

    const gerar = async () => {
        if (!entrada || motivoDesligado) return;
        setGerando(true);
        setErro(null);
        try {
            const r = await imovibService.gerarParecerDaAuditoria(study, entrada);
            if (r.gravado) { setSoNaTela(null); onGerado(); }
            else setSoNaTela({ parecer: r.parecer, aviso: r.aviso ?? 'O estudo não aceitou a gravação.' });
        } catch (e) {
            setErro({ texto: (e as Error).message, naoConfigurada: e instanceof ErroDoParecerDaIa && e.naoConfigurada });
        } finally {
            setGerando(false);
        }
    };

    return (
        <section aria-labelledby="imovib-parecer-ia-titulo" className="bg-white rounded-[10px] border border-gray-100 shadow-sm p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <h2 id="imovib-parecer-ia-titulo" className="text-base font-semibold text-gray-900 flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-blue-600" aria-hidden="true" /> Parecer da IA
                    </h2>
                    <p className="text-sm text-gray-600 mt-0.5">
                        Lê os achados abaixo e os números do estudo. É apoio à análise: a decisão continua sendo o parecer do Resumo Executivo e o Comitê.
                    </p>
                </div>
                <span className="inline-flex" title={motivoDesligado ?? (parecer ? 'Gera um parecer novo com a auditoria de agora (usa uma do limite diário).' : 'Usa uma do limite diário de pareceres.')}>
                    <button type="button" onClick={() => void gerar()} disabled={!!motivoDesligado} className={BOTAO}>
                        {gerando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Sparkles className="w-4 h-4" aria-hidden="true" />}
                        {gerando ? 'Gerando…' : parecer ? 'Gerar de novo' : 'Gerar parecer'}
                    </button>
                </span>
            </div>

            {erro && (
                <p role="alert" className={`text-sm ${erro.naoConfigurada ? 'text-amber-700' : 'text-red-700'}`}>{erro.texto}</p>
            )}
            {soNaTela && <p role="status" className="text-sm text-amber-700">Este parecer não ficou guardado no estudo: {soNaTela.aviso}</p>}

            {!parecer ? (
                <p className="text-sm text-gray-600">{gerando ? 'A IA está lendo a auditoria — leva perto de um minuto.' : 'Ainda sem parecer para este estudo.'}</p>
            ) : (
                <div className="space-y-3">
                    <p className="text-xs text-gray-500">
                        {parecer.gerado_por_nome ? `${parecer.gerado_por_nome} · ` : ''}{quando(parecer.gerado_em)}
                        {desatualizado && <span className="text-amber-700 font-medium"> · o estudo mudou desde este parecer — gere de novo para atualizar</span>}
                    </p>
                    <p className="text-sm text-gray-900 leading-relaxed">{parecer.texto}</p>
                    {parecer.pontos.length > 0 && (
                        <ol className="space-y-2">
                            {parecer.pontos.map((p, i) => (
                                <li key={i} className="text-sm">
                                    <p className="font-medium text-gray-900">
                                        {p.titulo} <span className={`text-xs font-medium ${COR_DA_PRIORIDADE[p.prioridade]}`}>· prioridade {ROTULO_DA_PRIORIDADE[p.prioridade].toLowerCase()}</span>
                                    </p>
                                    <p className="text-gray-700">{p.detalhe}</p>
                                </li>
                            ))}
                        </ol>
                    )}
                    {parecer.observacoes.length > 0 && (
                        <div className="pt-3 border-t border-gray-100">
                            <h3 className="text-xs font-semibold text-slate-500">Observações da IA (fora das regras da auditoria)</h3>
                            <ul className="mt-1.5 space-y-1 list-disc pl-5 text-sm text-gray-700">
                                {parecer.observacoes.map((o, i) => <li key={i}>{o}</li>)}
                            </ul>
                        </div>
                    )}
                </div>
            )}
        </section>
    );
};

export default ImovibParecerDaIaCard;
