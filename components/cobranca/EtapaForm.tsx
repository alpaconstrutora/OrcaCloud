import React from 'react';
import { AlertTriangle, CalendarClock, Mail, MessageCircle, Repeat, Braces } from 'lucide-react';
import Button from '../ui/Button';
import SaveStatus from '../ui/SaveStatus';
import { HtmlSanitizado } from '../ui/HtmlSanitizado';
import { SecaoTitulo } from '../ui/SecaoTitulo';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import type { EtapaCobranca } from '../../services/dunningService';
import {
    VARIAVEIS, renderizar, exemploDasVariaveis, offsetDoQuando, quandoDoOffset, resumoDaEtapa, validarEtapa,
    type AlvoRegua, type CanalRegua, type TipoQuando,
} from '../../utils/reguaCobranca';

/**
 * Formulário de UMA etapa de régua — Financeiro › Cobrança automática (abas Clientes e Contas a pagar)
 * e Configurações › Rotinas automáticas (réguas de tarefas). Decisão do usuário em 29/11.
 * Plano: docs/planos/2026-11-29-reguas-cobranca.md (entrega 3). Extraído do antigo `RuleModal`.
 *
 * "Nada fixo": dias antes / no dia / depois, qualquer hora, e-mail e/ou WhatsApp, textos com as
 * variáveis do alvo, repetição a cada N dias (até X vezes ou enquanto estiver em aberto).
 * Limites = CHECKs de `dunning_rules` (utils/reguaCobranca.ts › validarEtapa).
 *
 * §25: editar grava e PERMANECE; criar grava e fecha (`onCancelar`). Quem persiste é o pai
 * (`onSalvar` devolve a etapa gravada).
 */

/** Uma etapa nova, com textos de partida do alvo. */
export function etapaEmBranco(alvo: AlvoRegua, organizationId: string, reguaId?: string | null): EtapaCobranca {
    const textos: Record<AlvoRegua, { assunto: string; corpo: string }> = {
        titulo_receber: {
            assunto: 'Lembrete: {{descricao}} — {{valor}}',
            corpo: 'Olá {{nome}},<br><br>Sua parcela <strong>{{descricao}}</strong> no valor de <strong>{{valor}}</strong> vence em <strong>{{vencimento}}</strong>.<br><br>Att,<br>{{empresa}}',
        },
        tarefa_equipe: {
            assunto: 'Tarefa: {{tarefa}} — prazo {{vencimento}}',
            corpo: 'Olá {{responsavel}},<br><br>A tarefa <strong>{{tarefa}}</strong> tem prazo em <strong>{{vencimento}}</strong>.<br><br>{{empresa}}',
        },
        conta_pagar: {
            assunto: 'Conta a pagar: {{fornecedor}} — {{valor}}',
            corpo: 'A conta <strong>{{descricao}}</strong> de <strong>{{fornecedor}}</strong>, no valor de <strong>{{valor}}</strong>, vence em <strong>{{vencimento}}</strong>.<br><br>{{empresa}}',
        },
    };
    return {
        organization_id: organizationId,
        regua_id: reguaId ?? null,
        name: '',
        days_offset: 3,
        trigger_hour: 9,
        canais: ['email'],
        subject_template: textos[alvo].assunto,
        body_template: textos[alvo].corpo,
        whatsapp_template: null,
        repetir_a_cada_dias: null,
        repetir_vezes: null,
        is_active: true,
        sort_order: 99,
    };
}

interface EtapaFormProps {
    alvo: AlvoRegua;
    /** A etapa a editar; sem `id` = criar. */
    etapa: EtapaCobranca;
    /** Grava e devolve a etapa gravada. Erro lançado aparece no formulário. */
    onSalvar: (etapa: EtapaCobranca) => Promise<EtapaCobranca>;
    /** Fecha o formulário (Cancelar/Voltar, e depois de CRIAR). */
    onCancelar: () => void;
    podeEditar: boolean;
    /** Por que não pode editar (aparece no topo e no title do botão). */
    motivo?: string | null;
    /** Avisa o pai das pendências — para o `Sheet dirty` guardar o ESC e o clique fora. */
    onDirtyChange?: (dirty: boolean) => void;
}

interface Estado {
    nome: string;
    quando: TipoQuando;
    dias: string;
    hora: number;
    email: boolean;
    whatsapp: boolean;
    assunto: string;
    corpo: string;
    textoWa: string;
    repetir: boolean;
    aCada: string;
    vezes: string;
    ativa: boolean;
}

function estadoDe(e: EtapaCobranca): Estado {
    const q = quandoDoOffset(e.days_offset);
    const canais = e.canais?.length ? e.canais : ['email'];
    return {
        nome: e.name ?? '',
        quando: q.tipo,
        dias: String(q.dias),
        hora: e.trigger_hour,
        email: canais.includes('email'),
        whatsapp: canais.includes('whatsapp'),
        assunto: e.subject_template ?? '',
        corpo: e.body_template ?? '',
        textoWa: e.whatsapp_template ?? '',
        repetir: !!e.repetir_a_cada_dias,
        aCada: e.repetir_a_cada_dias ? String(e.repetir_a_cada_dias) : '7',
        vezes: e.repetir_vezes ? String(e.repetir_vezes) : '',
        ativa: e.is_active,
    };
}

/** Texto do campo numérico → número; vazio ou lixo → NaN (a validação diz o que falta). */
const numero = (s: string) => (s.trim() === '' ? Number.NaN : Number(s));

function etapaDe(base: EtapaCobranca, s: Estado): EtapaCobranca {
    const canais: CanalRegua[] = [...(s.email ? ['email' as const] : []), ...(s.whatsapp ? ['whatsapp' as const] : [])];
    return {
        ...base,
        name: s.nome,
        days_offset: offsetDoQuando(s.quando, numero(s.dias)),
        trigger_hour: s.hora,
        canais,
        subject_template: s.assunto,
        body_template: s.corpo,
        whatsapp_template: s.textoWa.trim() ? s.textoWa : null,
        repetir_a_cada_dias: s.repetir ? numero(s.aCada) : null,
        repetir_vezes: s.repetir && s.vezes.trim() ? numero(s.vezes) : null,
        is_active: s.ativa,
    };
}

const escapeHtml = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

type CampoDeTexto = 'assunto' | 'corpo' | 'textoWa';

const ROTULO = 'block text-xs font-semibold text-slate-500';
const CAMPO = 'w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-900 placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all disabled:bg-slate-50 disabled:cursor-not-allowed enabled:hover:border-gray-400';
const AREA = 'w-full px-3 py-2 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-900 placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all resize-y disabled:bg-slate-50 disabled:cursor-not-allowed enabled:hover:border-gray-400';
const OPCAO = 'inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer';

const HORAS = Array.from({ length: 24 }, (_, h) => h);

export default function EtapaForm({ alvo, etapa, onSalvar, onCancelar, podeEditar, motivo, onDirtyChange }: EtapaFormProps) {
    const criando = !etapa.id;
    const [base, setBase] = React.useState<EtapaCobranca>(etapa);
    const [s, setS] = React.useState<Estado>(() => estadoDe(etapa));
    const [erro, setErro] = React.useState<string | null>(null);
    const [salvando, setSalvando] = React.useState(false);
    const [savedAt, setSavedAt] = React.useState<number | null>(null);
    const [previa, setPrevia] = React.useState(false);
    const { dirty, markDirty, markSaved, confirmDiscard } = useUnsavedChanges();
    const id = React.useId();

    React.useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

    const refs = {
        assunto: React.useRef<HTMLInputElement>(null),
        corpo: React.useRef<HTMLTextAreaElement>(null),
        textoWa: React.useRef<HTMLTextAreaElement>(null),
    };
    const [ultimoCampo, setUltimoCampo] = React.useState<CampoDeTexto | null>(null);

    const set = <K extends keyof Estado>(k: K, v: Estado[K]) => {
        setS(prev => ({ ...prev, [k]: v }));
        setErro(null);
        markDirty();
    };

    // O campo que recebe a variável: o último em que o usuário esteve, se ainda está na tela;
    // senão o texto do e-mail (ou o do WhatsApp, quando só ele está ligado).
    const campoDaVariavel = (): CampoDeTexto | null => {
        const visivel = (c: CampoDeTexto) => (c === 'textoWa' ? s.whatsapp : s.email && !(c === 'corpo' && previa));
        if (ultimoCampo && visivel(ultimoCampo)) return ultimoCampo;
        if (s.email && !previa) return 'corpo';
        if (s.whatsapp) return 'textoWa';
        if (s.email) return 'assunto';
        return null;
    };

    const inserirVariavel = (chave: string) => {
        const campo = campoDaVariavel();
        if (!campo) return;
        const texto = `{{${chave}}}`;
        const el = refs[campo].current;
        const atual = s[campo];
        const ini = el?.selectionStart ?? atual.length;
        const fim = el?.selectionEnd ?? ini;
        set(campo, atual.slice(0, ini) + texto + atual.slice(fim));
        requestAnimationFrame(() => {
            const alvoEl = refs[campo].current;
            if (!alvoEl) return;
            alvoEl.focus();
            alvoEl.setSelectionRange(ini + texto.length, ini + texto.length);
        });
    };

    const montada = etapaDe(base, s);
    const exemplo = exemploDasVariaveis(alvo, Number.isFinite(montada.days_offset) ? montada.days_offset : 0);

    const salvar = async () => {
        if (!podeEditar) return;
        const problema = validarEtapa(montada);
        if (problema) { setErro(problema); return; }
        setSalvando(true);
        setErro(null);
        try {
            const gravada = await onSalvar(montada);
            markSaved();
            if (criando) { onCancelar(); return; }
            setBase(gravada);
            setSavedAt(Date.now());
        } catch (e) {
            const msg = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e);
            setErro(`Não foi possível gravar a etapa: ${msg}`);
        } finally {
            setSalvando(false);
        }
    };

    const sair = async () => { if (await confirmDiscard()) onCancelar(); };

    const variaveis = VARIAVEIS[alvo];
    const resumo = Number.isFinite(montada.days_offset) && (montada.repetir_a_cada_dias == null || Number.isFinite(montada.repetir_a_cada_dias))
        ? resumoDaEtapa(montada, alvo)
        : null;

    return (
        <div className="space-y-6">
            {!podeEditar && motivo && (
                <div className="flex items-start gap-2 rounded-[10px] border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> <span>{motivo}</span>
                </div>
            )}
            {erro && (
                <div role="alert" className="flex items-start gap-2 rounded-[10px] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> <span>{erro}</span>
                </div>
            )}

            <fieldset disabled={!podeEditar} className="space-y-8 min-w-0">
                {/* ── Quando ───────────────────────────────────────── */}
                <div className="space-y-4">
                    <SecaoTitulo icon={CalendarClock} titulo="Quando sai" />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                        <div className="space-y-1.5 sm:col-span-2">
                            <label htmlFor={`${id}-nome`} className={ROTULO}>Nome da etapa</label>
                            <input id={`${id}-nome`} type="text" value={s.nome} onChange={e => set('nome', e.target.value)}
                                placeholder="Ex.: Faltam 2 dias para vencer" className={CAMPO} />
                        </div>
                        <div className="space-y-1.5">
                            <label htmlFor={`${id}-quando`} className={ROTULO}>Quando</label>
                            <select id={`${id}-quando`} value={s.quando} onChange={e => set('quando', e.target.value as TipoQuando)} className={CAMPO}>
                                <option value="antes">Dias antes do {alvo === 'tarefa_equipe' ? 'prazo' : 'vencimento'}</option>
                                <option value="no_dia">No dia do {alvo === 'tarefa_equipe' ? 'prazo' : 'vencimento'}</option>
                                <option value="depois">Dias depois do {alvo === 'tarefa_equipe' ? 'prazo' : 'vencimento'}</option>
                            </select>
                        </div>
                        {s.quando !== 'no_dia' && (
                            <div className="space-y-1.5">
                                <label htmlFor={`${id}-dias`} className={ROTULO}>Dias</label>
                                <input id={`${id}-dias`} type="number" min={1} max={365} step={1} inputMode="numeric"
                                    value={s.dias} onChange={e => set('dias', e.target.value)} className={CAMPO} />
                            </div>
                        )}
                        <div className="space-y-1.5">
                            <label htmlFor={`${id}-hora`} className={ROTULO}>Hora (Brasília)</label>
                            <select id={`${id}-hora`} value={s.hora} onChange={e => set('hora', Number(e.target.value))} className={CAMPO}>
                                {HORAS.map(h => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
                            </select>
                        </div>
                        <div className="space-y-1.5">
                            <span className={ROTULO}>Situação</span>
                            <label className={`${OPCAO} h-9`}>
                                <input type="checkbox" checked={s.ativa} onChange={e => set('ativa', e.target.checked)} className="w-4 h-4 accent-blue-600" />
                                Etapa ligada
                            </label>
                        </div>
                    </div>
                    {resumo && <p className="text-sm text-gray-700" aria-live="polite">{resumo}</p>}
                </div>

                {/* ── Canais e textos ──────────────────────────────── */}
                <div className="space-y-4">
                    <SecaoTitulo icon={Mail} titulo="Canais e mensagens" />
                    <div className="flex flex-wrap gap-x-6 gap-y-2">
                        <label className={OPCAO}>
                            <input type="checkbox" checked={s.email} onChange={e => set('email', e.target.checked)} className="w-4 h-4 accent-blue-600" />
                            E-mail
                        </label>
                        <label className={OPCAO}>
                            <input type="checkbox" checked={s.whatsapp} onChange={e => set('whatsapp', e.target.checked)} className="w-4 h-4 accent-blue-600" />
                            WhatsApp
                        </label>
                    </div>

                    {(s.email || s.whatsapp) && (
                        <div className="space-y-1.5">
                            <span className={`${ROTULO} flex items-center gap-1.5`}><Braces className="w-3.5 h-3.5" /> Inserir variável no campo em que você está</span>
                            <div className="flex flex-wrap gap-1.5">
                                {variaveis.map(v => (
                                    <button
                                        key={v.chave}
                                        type="button"
                                        title={v.descricao}
                                        // mousedown sem efeito padrão: o campo de texto não perde o foco nem o cursor
                                        onMouseDown={e => e.preventDefault()}
                                        onClick={() => inserirVariavel(v.chave)}
                                        className="h-7 px-2 rounded-[6px] border border-gray-200 bg-white text-xs text-gray-700 hover:border-blue-300 hover:text-blue-700 transition-colors"
                                    >
                                        {`{{${v.chave}}}`}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {s.email && (
                        <div className="space-y-4">
                            <div className="space-y-1.5">
                                <label htmlFor={`${id}-assunto`} className={ROTULO}>Assunto do e-mail</label>
                                <input id={`${id}-assunto`} ref={refs.assunto} type="text" value={s.assunto}
                                    onFocus={() => setUltimoCampo('assunto')} onChange={e => set('assunto', e.target.value)} className={CAMPO} />
                            </div>
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                    <label htmlFor={`${id}-corpo`} className={ROTULO}>Texto do e-mail (HTML)</label>
                                    <div className="flex rounded-[6px] border border-gray-200 overflow-hidden" role="group" aria-label="Texto do e-mail">
                                        {([false, true] as const).map(p => (
                                            <button key={String(p)} type="button" aria-pressed={previa === p} onClick={() => setPrevia(p)}
                                                className={`h-7 px-2.5 text-xs font-medium ${previa === p ? 'bg-blue-50 text-blue-700' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
                                                {p ? 'Prévia' : 'Editar'}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                {previa ? (
                                    <HtmlSanitizado
                                        className="border border-gray-200 rounded-[6px] p-4 text-sm text-gray-900 bg-gray-50 min-h-[120px] prose prose-sm max-w-none"
                                        html={renderizar(s.corpo, exemplo, escapeHtml)}
                                    />
                                ) : (
                                    <textarea id={`${id}-corpo`} ref={refs.corpo} rows={7} value={s.corpo}
                                        onFocus={() => setUltimoCampo('corpo')} onChange={e => set('corpo', e.target.value)}
                                        className={`${AREA} font-mono`} />
                                )}
                            </div>
                        </div>
                    )}

                    {s.whatsapp && (
                        <div className="space-y-1.5">
                            <label htmlFor={`${id}-wa`} className={`${ROTULO} flex items-center gap-1.5`}>
                                <MessageCircle className="w-3.5 h-3.5" /> Texto do WhatsApp
                            </label>
                            <textarea id={`${id}-wa`} ref={refs.textoWa} rows={4} value={s.textoWa}
                                onFocus={() => setUltimoCampo('textoWa')} onChange={e => set('textoWa', e.target.value)}
                                placeholder="Ex.: Olá {{nome}}, sua parcela de {{valor}} vence em {{vencimento}}."
                                className={AREA} />
                            <p className="text-xs text-gray-500">
                                Sai pelo número do ÒPURA; a mensagem começa com o nome da empresa. Só sai se a organização usa o WhatsApp do ÒPURA e a pessoa tem telefone.
                            </p>
                            {s.textoWa.trim() && (
                                <p className="whitespace-pre-wrap rounded-[6px] border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-900">
                                    {`*${exemplo.empresa}*\n\n${renderizar(s.textoWa, exemplo)}`}
                                </p>
                            )}
                        </div>
                    )}
                </div>

                {/* ── Repetição ────────────────────────────────────── */}
                <div className="space-y-4">
                    <SecaoTitulo icon={Repeat} titulo="Repetição" />
                    <label className={OPCAO}>
                        <input type="checkbox" checked={s.repetir} onChange={e => set('repetir', e.target.checked)} className="w-4 h-4 accent-blue-600" />
                        Repetir
                    </label>
                    {s.repetir && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                            <div className="space-y-1.5">
                                <label htmlFor={`${id}-acada`} className={ROTULO}>A cada (dias)</label>
                                <input id={`${id}-acada`} type="number" min={1} max={365} step={1} inputMode="numeric"
                                    value={s.aCada} onChange={e => set('aCada', e.target.value)} className={CAMPO} />
                            </div>
                            <div className="space-y-1.5">
                                <label htmlFor={`${id}-vezes`} className={ROTULO}>Mais quantas vezes</label>
                                <input id={`${id}-vezes`} type="number" min={1} max={100} step={1} inputMode="numeric"
                                    value={s.vezes} onChange={e => set('vezes', e.target.value)}
                                    placeholder={alvo === 'tarefa_equipe' ? 'Vazio = enquanto não concluir' : 'Vazio = enquanto não pagar'}
                                    className={CAMPO} />
                            </div>
                        </div>
                    )}
                </div>
            </fieldset>

            <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                {!criando && <SaveStatus dirty={dirty} savedAt={savedAt} className="mr-auto" />}
                <Button variant="ghost" type="button" onClick={() => { void sair(); }}>{criando ? 'Cancelar' : 'Voltar'}</Button>
                <span className="inline-flex" title={!podeEditar ? (motivo ?? undefined) : !criando && !dirty ? 'Nada a salvar: nenhuma alteração.' : undefined}>
                    <Button type="button" onClick={() => { void salvar(); }} disabled={!podeEditar || salvando || (!criando && !dirty)}>
                        {salvando ? 'Salvando…' : criando ? 'Criar etapa' : 'Salvar alterações'}
                    </Button>
                </span>
            </div>
        </div>
    );
}
