// components/condominio/assembleia/EditalAtaSecao.tsx
// Seção "Edital e ata" da tela da assembleia (E4 de
// docs/planos/2026-11-27-edital-assembleia-modelo.md): a situação do edital NUMERADO
// (modelo do gerador de documentos), a caixa "Dados do edital" (decisão do usuário,
// 28/11 — "Formulário antes de emitir") e a situação da ata.
//
// Tudo passa por `ops` (catraca B2 — a tela não fala com serviço por fora): o gestor
// implementa com o docGen (operacoesDoGestor → services/docGen/emissaoEdital.ts); o síndico,
// pelas RPCs dele (operacoesDoSindico → services/docGen/editalDoSindico.ts, E5). Sem
// `ops.edital`, a seção só diz quem emite (a regra que vale é a do banco: convocar sem edital
// emitido e publicado é recusado).
//
// A caixa abre com o texto GRAVADO; campo ainda vazio abre com a sugestão do app (memória
// "App já tem a informação → formulário preenche sozinho"), marcada como sugestão. Emitir
// grava antes o que estiver na caixa e fica desligado, com o motivo à vista, enquanto algum
// campo estiver vazio ou o texto tiver pendência (validarDocumento). Erro de qualquer
// ação aparece no card E no aviso da tela — nunca só no console.
//
// E5 (portal do síndico, `edital.portaDoSindico`): cada campo é o editor limitado à gramática
// da porta (EditorDoCampoLivre — parágrafo, título, listas, quebra de linha, negrito, itálico,
// sublinhado, tachado; sem variável e sem link). Campo que a administração gravou fora dessa
// gramática aparece SEM edição, com o motivo à vista (decisão E1b r3). Só os campos editados
// vão para a porta (o serviço do síndico compara com o gravado). Sem enviar/retirar da
// aprovação, excluir nem cancelar: são da administradora, no app.

import React from 'react';
import { FileText, Send, Save, Undo2, Ban, FileCheck2, LayoutTemplate, RefreshCw, Loader2, Trash2 } from 'lucide-react';
import SecaoTitulo from '../../ui/SecaoTitulo';
import { useConfirm } from '../../ui/confirm';
import { dataHoraBrasilia } from '../../../utils/assembleiaTextos';
import type { Assembleia, OperacoesAssembleia } from '../../../services/condominioAssembleiaService';
import {
    docDoTexto, motivoParaEmitir, situacaoDoEdital, textoDoCampo, type CampoDoEdital, type EditalDaAssembleia, type ValorDoCampo,
} from '../../../services/docGen/editalDaAssembleia';
import { CAMPO_VAZIO, mesmoCampo, motivoDoCampoNaPorta } from '../../../services/docGen/campoLivreDoSindico';
import type { DocTipTap } from '../../../types/docGen';
import { ACCENTS, BOTAO_SECUNDARIO, CARD, MOTIVO, ROTULO, mensagemDoErro, type AcentoDaAssembleia } from './comum';
import EditorDoCampoLivre from './EditorDoCampoLivre';

type TipoDeAviso = 'success' | 'error' | 'warning';

interface Props {
    assembleia: Assembleia;
    ata: { gerando: boolean; erro: string | null };
    ops: OperacoesAssembleia;
    /** O edital lido por `ops.edital` (null = ainda não lido, ou `ops` sem edital). */
    edital: EditalDaAssembleia | null;
    carregandoEdital: boolean;
    erroEdital: string | null;
    onRecarregarEdital: () => void;
    /** Uma ação mudou o edital: a tela guarda o novo e relê a assembleia (vínculo, trava). */
    onEditalMudou: (e: EditalDaAssembleia) => void;
    notify: (message: string, type?: TipoDeAviso) => void;
    /** Atalho para o modelo do edital (só o app; no portal não há). */
    onAbrirModeloDoEdital?: () => void;
    accent?: AcentoDaAssembleia;
}

const Par: React.FC<{ rotulo: string; children: React.ReactNode }> = ({ rotulo, children }) => (
    <div className="space-y-1.5">
        <p className="text-xs font-semibold text-slate-500">{rotulo}</p>
        <div className="text-sm font-normal text-gray-900">{children}</div>
    </div>
);

const msg = mensagemDoErro;

/** Caixa do portal (E5): o documento gravado; vazio → a sugestão do app em parágrafos. */
const docInicial = (c: CampoDoEdital): DocTipTap => {
    // Travado (gravado pela administração fora da gramática): o gravado, nunca a sugestão por cima.
    if (c.travado) return c.doc ?? CAMPO_VAZIO;
    return c.texto.trim() && c.doc ? c.doc : c.sugestao ? docDoTexto(c.sugestao) : c.doc ?? CAMPO_VAZIO;
};

/** Valores da caixa: o gravado; vazio → a sugestão do app. */
const valoresIniciais = (e: EditalDaAssembleia | null): Record<string, ValorDoCampo> =>
    Object.fromEntries((e?.campos ?? []).map(c => [c.nome, e?.portaDoSindico ? docInicial(c) : c.texto || c.sugestao]));

/** O texto de um valor da caixa (o que "vazio" e as pendências leem). */
const textoDoValor = (v: ValorDoCampo | undefined): string => (typeof v === 'string' ? v : textoDoCampo(v).texto);

/** O campo mudou em relação ao gravado? (texto simples no app; documento no portal). */
function campoMudou(c: CampoDoEdital, v: ValorDoCampo | undefined): boolean {
    if (v === undefined) return false;
    if (typeof v === 'string') return v.trim() !== c.texto.trim();
    return !c.travado && !mesmoCampo(v, c.doc ?? null);
}

export const EditalAtaSecao: React.FC<Props> = ({
    assembleia: a, ata, ops, edital, carregandoEdital, erroEdital, onRecarregarEdital, onEditalMudou, notify,
    onAbrirModeloDoEdital, accent = 'indigo',
}) => {
    const confirm = useConfirm();
    const ac = ACCENTS[accent];
    const [acao, setAcao] = React.useState<string | null>(null);
    const [erro, setErro] = React.useState<string | null>(null);

    // Outro rascunho ou outra versão gravada (por esta tela, por outro gestor ou pela síndica):
    // a caixa recomeça do gravado. Na MESMA renderização (estado guardado com a chave), não num
    // efeito depois: senão a caixa apareceria um instante vazia, com "Preencha…" à vista.
    const chave = edital ? `${edital.documentoId ?? 'novo'}:${edital.versao ?? 0}:${edital.estado}` : '';
    const [form, setForm] = React.useState(() => ({ chave, valores: valoresIniciais(edital) }));
    const valores = form.chave === chave ? form.valores : valoresIniciais(edital);
    if (form.chave !== chave) setForm({ chave, valores });
    const setValores = (f: (v: Record<string, ValorDoCampo>) => Record<string, ValorDoCampo>) =>
        setForm(atual => ({ chave, valores: f(atual.chave === chave ? atual.valores : valores) }));
    const noPortal = !!edital?.portaDoSindico;
    // O que "vazio" e as pendências leem: o texto de cada campo.
    const textos: Record<string, string> = Object.fromEntries(Object.entries(valores).map(([k, v]) => [k, textoDoValor(v)]));

    const temEdital = !!ops.edital;
    const rascunhoDaAssembleia = a.status === 'RASCUNHO';
    const estado = edital?.estado ?? null;
    const caixaVisivel = temEdital && rascunhoDaAssembleia && !!edital && !!ops.gravarDadosDoEdital
        && estado !== 'SEM_MODELO' && estado !== 'EMITIDO';
    const caixaTravada = estado === 'EM_APROVACAO';
    const alterado = !!edital && edital.campos.some(c => campoMudou(c, valores[c.nome]));
    const ocupado = acao !== null;
    // Portal: o campo editado cabe na porta (forma e 2.000 caracteres)? O banco confere o mesmo.
    const motivoDoCampo = (c: CampoDoEdital): string | null => {
        const v = valores[c.nome];
        return noPortal && v !== undefined && typeof v !== 'string' && campoMudou(c, v) ? motivoDoCampoNaPorta(v, c.rotulo) : null;
    };
    const motivoDosCampos = edital?.campos.map(motivoDoCampo).find(Boolean) ?? null;

    const executar = async (nome: string, f: () => Promise<EditalDaAssembleia>, sucesso: (e: EditalDaAssembleia) => string) => {
        setAcao(nome);
        setErro(null);
        try {
            const novo = await f();
            onEditalMudou(novo);
            notify(sucesso(novo));
        } catch (err) {
            const texto = msg(err, 'Não foi possível concluir a ação do edital.');
            setErro(texto);
            notify(texto, 'error');
            onRecarregarEdital(); // o que ficou gravado (ex.: o número saiu e o PDF não) aparece
        } finally {
            setAcao(null);
        }
    };

    const confirmarSaidaDaAprovacao = async () => {
        if (estado !== 'APROVADO') return true;
        return confirm({
            title: 'Alterar o edital aprovado?',
            message: 'Gravar a alteração devolve o edital a rascunho: ele precisa ser aprovado de novo antes de emitir.',
            variant: 'warning', confirmLabel: 'Gravar e voltar a rascunho', cancelLabel: 'Voltar',
        });
    };

    const gravar = async () => {
        if (!edital || !ops.gravarDadosDoEdital || !(await confirmarSaidaDaAprovacao())) return;
        await executar('gravar', () => ops.gravarDadosDoEdital!(a.id, valores, edital.versao),
            e => `Dados do edital gravados (versão ${e.versao ?? 1}).`);
    };

    const emitir = async () => {
        if (!edital || !ops.emitirEdital) return;
        const ok = await confirm({
            title: 'Emitir o edital?',
            message: 'O número do edital é atribuído agora e não volta. O PDF vai para o GED e para os documentos do '
                + 'condomínio (visível no portal), e a assembleia trava: data, local, título e pauta só mudam '
                + 'cancelando este edital e emitindo outro.',
            variant: 'warning', confirmLabel: 'Emitir edital',
        });
        if (!ok) return;
        await executar('emitir', async () => {
            // Emite o que está na caixa: grava antes, se mudou — e emite a versão que ESTA tela gravou
            // ou mostrou (a síndica ou a pauta mudou no meio → recusa por versão).
            const gravado = alterado && ops.gravarDadosDoEdital ? await ops.gravarDadosDoEdital(a.id, valores, edital.versao) : null;
            return ops.emitirEdital!(a.id, gravado ? gravado.versao : edital.versao);
        }, e => (e.publicado ? `Edital ${e.numero} emitido e publicado.` : `Edital ${e.numero} emitido; o PDF ainda não foi publicado.`));
    };

    const publicar = () => ops.emitirEdital && executar('publicar', () => ops.emitirEdital!(a.id, edital?.versao ?? null),
        e => (e.publicado ? `Edital ${e.numero} publicado.` : `O PDF do edital ${e.numero} ainda não foi publicado.`));

    const enviarParaAprovacao = () => ops.enviarEditalParaAprovacao && executar('enviar',
        () => ops.enviarEditalParaAprovacao!(a.id), () => 'Edital enviado para aprovação.');

    const retirarDaAprovacao = () => ops.retirarEditalDaAprovacao && executar('retirar',
        () => ops.retirarEditalDaAprovacao!(a.id), () => 'Edital retirado da aprovação: voltou a rascunho.');

    const excluirRascunho = async () => {
        if (!edital || !ops.excluirRascunhoDoEdital) return;
        const ok = await confirm({
            title: 'Excluir o rascunho do edital?',
            message: 'O rascunho (sem número) e os dados do edital gravados nele são apagados. Para emitir, grave os '
                + 'dados de novo: um rascunho novo nasce do modelo ativo da organização que opera o condomínio.',
            variant: 'danger', confirmLabel: 'Excluir rascunho', cancelLabel: 'Voltar',
        });
        if (!ok) return;
        await executar('excluir', () => ops.excluirRascunhoDoEdital!(a.id), () => 'Rascunho do edital excluído.');
    };

    const cancelarEdital = async () => {
        if (!edital || !ops.cancelarEdital) return;
        const ok = await confirm({
            title: `Cancelar o edital ${edital.numero ?? ''}?`.replace(' ?', '?'),
            message: 'O número continua usado e o PDF fica no GED marcado como cancelado; ele sai do portal. A assembleia '
                + 'volta a aceitar mudanças, e para convocar é preciso emitir outro edital.',
            variant: 'danger', confirmLabel: 'Cancelar edital', cancelLabel: 'Voltar',
        });
        if (!ok) return;
        await executar('cancelar', () => ops.cancelarEdital!(a.id, 'Cancelado para alterar a assembleia.'),
            () => 'Edital cancelado. Ajuste a assembleia e emita outro edital.');
    };

    // ── motivos (botão desligado SEMPRE diz por quê, à vista) ──
    const motivoEmitir = !edital ? null
        : ocupado ? 'Aguarde: concluindo a ação anterior.' : motivoDosCampos ?? motivoParaEmitir(edital, textos, alterado);
    const motivoGravar = ocupado || !alterado ? null : motivoDosCampos;
    const mostraEnviar = !!ops.enviarEditalParaAprovacao && !!edital?.exigeAprovacao
        && (estado === 'RASCUNHO' || estado === 'REJEITADO' || estado === 'A_CRIAR');
    const motivoEnviar = ocupado ? 'Aguarde.'
        : alterado || estado === 'A_CRIAR' ? 'Grave os dados do edital antes de enviar: a aprovação vale para a versão gravada.'
            : null;
    const pendenciasDoTexto = (edital?.pendencias ?? []).filter(p => !p.chave.startsWith('campo:'));

    const situacao = (): React.ReactNode => {
        if (!temEdital) {
            return a.editalDocumentoId
                ? 'Edital emitido: botão "Baixar edital" no topo.'
                : 'O edital numerado é emitido pela administradora, no app. Convocar exige o edital emitido e publicado.';
        }
        if (carregandoEdital && !edital) return 'Conferindo o edital...';
        if (erroEdital && !edital) {
            return (
                <span className="text-amber-700">
                    Não foi possível conferir o edital ({erroEdital}).{' '}
                    <button type="button" onClick={onRecarregarEdital} className={`font-medium underline ${ac.link}`}>Tentar de novo</button>
                </span>
            );
        }
        if (!edital) return null;
        if (!rascunhoDaAssembleia && edital.estado !== 'EMITIDO') {
            return a.status === 'CANCELADA'
                ? 'Assembleia cancelada sem edital numerado.'
                : 'Convocada antes do edital numerado: não há edital emitido pelo sistema para esta assembleia.';
        }
        const texto = situacaoDoEdital(edital, edital.emitidoEm ? dataHoraBrasilia(edital.emitidoEm) : undefined);
        const cor = edital.estado === 'EMITIDO' ? (edital.publicado ? 'text-emerald-700' : 'text-amber-700')
            : edital.estado === 'SEM_MODELO' || edital.estado === 'REJEITADO' ? 'text-amber-700' : 'text-gray-900';
        return <span className={cor}>{texto}</span>;
    };

    return (
        <div className={CARD}>
            <SecaoTitulo icon={FileText} titulo="Edital e ata"
                acoes={temEdital ? (
                    <button type="button" onClick={onRecarregarEdital} disabled={carregandoEdital || ocupado}
                        className={BOTAO_SECUNDARIO} title="Relê o edital (outra pessoa pode ter alterado)">
                        <RefreshCw className={`w-[15px] h-[15px] ${carregandoEdital ? 'animate-spin' : ''}`} /> Atualizar edital
                    </button>
                ) : undefined} />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                <Par rotulo="Edital de convocação">{situacao()}</Par>
                <Par rotulo="Ata">
                    {a.status !== 'ENCERRADA' ? (
                        a.status === 'CANCELADA' ? 'Assembleia cancelada: não tem ata.' : 'Sai ao encerrar, do retrato gravado pelo banco.'
                    ) : a.ataDocumentoId ? (
                        <span className="text-emerald-700">Ata gravada em Documentos, visível no portal.</span>
                    ) : ata.gerando ? (
                        'Gerando a ata...'
                    ) : (
                        <span className="text-amber-700">
                            A ata ainda não foi gravada{ata.erro ? `: ${ata.erro}` : ''}. "Gerar ata novamente" refaz do mesmo retrato.
                        </span>
                    )}
                </Par>
            </div>

            {erro && (
                <div role="alert" className="bg-red-50 border border-red-200 text-red-700 rounded-[10px] px-4 py-3 text-sm">{erro}</div>
            )}

            {/* Sem modelo: o atalho para o modelo do edital (o mesmo editor dos ofícios). */}
            {temEdital && rascunhoDaAssembleia && estado === 'SEM_MODELO' && onAbrirModeloDoEdital && (
                <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={onAbrirModeloDoEdital} className={BOTAO_SECUNDARIO}>
                        <LayoutTemplate className="w-[15px] h-[15px]" /> Abrir o modelo do edital
                    </button>
                </div>
            )}

            {/* Emitido: publicar o que faltou, ou cancelar para mudar a assembleia. */}
            {temEdital && edital?.estado === 'EMITIDO' && (
                <div className="flex flex-wrap items-center gap-2">
                    {!edital.publicado && edital.naoPublicaAqui && (
                        <p className={`${MOTIVO} basis-full`}>Publicar o edital: {edital.naoPublicaAqui}</p>
                    )}
                    {!edital.publicado && !edital.naoPublicaAqui && ops.emitirEdital && (a.status === 'RASCUNHO' || a.status === 'CONVOCADA') && (
                        <button type="button" onClick={publicar} disabled={ocupado} className={ac.primario}>
                            {acao === 'publicar' ? <Loader2 className="w-[15px] h-[15px] animate-spin" /> : <FileCheck2 className="w-[15px] h-[15px]" />}
                            {acao === 'publicar' ? 'Publicando...' : 'Publicar o edital'}
                        </button>
                    )}
                    {rascunhoDaAssembleia && ops.cancelarEdital && (
                        <button type="button" onClick={cancelarEdital} disabled={ocupado} className={BOTAO_SECUNDARIO}>
                            <Ban className="w-[15px] h-[15px]" /> Cancelar edital
                        </button>
                    )}
                    {rascunhoDaAssembleia && (
                        <p className="text-xs text-gray-500 basis-full">
                            O edital emitido trava a assembleia: para mudar data, local, título ou pauta, cancele o edital e emita outro.
                        </p>
                    )}
                </div>
            )}

            {caixaVisivel && edital && (
                <section className="space-y-4 border-t border-gray-100 pt-4" aria-label="Dados do edital">
                    <div>
                        <h4 className="text-sm font-semibold text-gray-900">Dados do edital</h4>
                        <p className="text-xs text-gray-500 mt-0.5">
                            O que o sistema não sabe da assembleia. Os campos vazios vêm com a sugestão do app: confira antes de emitir.
                        </p>
                    </div>

                    {caixaTravada && (
                        <p className={MOTIVO}>
                            {noPortal
                                ? 'Em aprovação na administradora: os dados não mudam até a decisão.'
                                : 'Em aprovação: os dados não mudam até a decisão (ou retire o edital da aprovação).'}
                        </p>
                    )}
                    {noPortal && estado === 'APROVADO' && (
                        <p className={MOTIVO}>
                            O edital está aprovado pela administradora: alterar os dados o devolve a rascunho, e ele precisa ser aprovado de novo antes de emitir.
                        </p>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                        {edital.campos.map(c => {
                            const id = `edital-campo-${c.nome}`;
                            const v = valores[c.nome];
                            const texto = textoDoValor(v);
                            if (noPortal) {
                                const sugerido = !c.texto && !!c.sugestao && typeof v !== 'string' && mesmoCampo(v, docDoTexto(c.sugestao));
                                const problema = motivoDoCampo(c);
                                return (
                                    <div key={c.nome} className="space-y-1.5">
                                        <p id={id} className={ROTULO}>{c.rotulo}</p>
                                        {c.travado ? (
                                            <>
                                                <div role="textbox" aria-readonly="true" aria-labelledby={id}
                                                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-[6px] text-sm font-normal text-gray-900 whitespace-pre-line">
                                                    {c.texto || '(vazio)'}
                                                </div>
                                                <p className={MOTIVO}>{c.travado}</p>
                                            </>
                                        ) : (
                                            <EditorDoCampoLivre key={`${chave}:${c.nome}`} rotuloId={id} accent={accent}
                                                value={typeof v === 'string' || v === undefined ? docInicial(c) : v}
                                                disabled={caixaTravada || ocupado}
                                                onChange={doc => setValores(o => ({ ...o, [c.nome]: doc }))} />
                                        )}
                                        {sugerido && <p className="text-xs text-gray-500">Sugestão do app (ainda não gravada).</p>}
                                        {!texto.trim() && <p className={MOTIVO}>Obrigatório para emitir.</p>}
                                        {problema && <p className={MOTIVO}>{problema}</p>}
                                    </div>
                                );
                            }
                            const sugerido = !c.texto && !!c.sugestao && v === c.sugestao;
                            return (
                                <div key={c.nome} className="space-y-1.5">
                                    <label htmlFor={id} className={ROTULO}>{c.rotulo}</label>
                                    <textarea id={id} rows={2} value={texto} disabled={caixaTravada || ocupado}
                                        onChange={ev => setValores(o => ({ ...o, [c.nome]: ev.target.value }))}
                                        className={`${ac.areaDeTexto} disabled:bg-gray-50 disabled:cursor-not-allowed`} />
                                    {sugerido && <p className="text-xs text-gray-500">Sugestão do app (ainda não gravada).</p>}
                                    {!texto.trim() && <p className={MOTIVO}>Obrigatório para emitir.</p>}
                                    {c.formatado && (
                                        <p className="text-xs text-gray-500">
                                            O texto gravado tem formatação (negrito, lista…) que esta caixa não mostra: alterar aqui grava como texto simples.
                                        </p>
                                    )}
                                </div>
                            );
                        })}
                    </div>

                    {pendenciasDoTexto.length > 0 && (
                        <ul className="space-y-1">
                            {pendenciasDoTexto.map(p => (
                                <li key={p.chave} className={p.severidade === 'bloqueante' ? 'text-sm text-amber-700' : 'text-sm text-gray-600'}>
                                    {p.mensagem}
                                </li>
                            ))}
                        </ul>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                        {estado === 'EM_APROVACAO' ? (
                            ops.retirarEditalDaAprovacao && (
                                <button type="button" onClick={retirarDaAprovacao} disabled={ocupado} className={BOTAO_SECUNDARIO}>
                                    <Undo2 className="w-[15px] h-[15px]" /> Retirar da aprovação
                                </button>
                            )
                        ) : (
                            <>
                                <button type="button" onClick={gravar} disabled={!alterado || ocupado || !!motivoGravar} className={BOTAO_SECUNDARIO}>
                                    {acao === 'gravar' ? <Loader2 className="w-[15px] h-[15px] animate-spin" /> : <Save className="w-[15px] h-[15px]" />}
                                    {acao === 'gravar' ? 'Gravando...' : alterado ? 'Gravar dados do edital' : 'Dados do edital gravados'}
                                </button>
                                {mostraEnviar && (
                                    <button type="button" onClick={enviarParaAprovacao} disabled={!!motivoEnviar} className={BOTAO_SECUNDARIO}>
                                        <Send className="w-[15px] h-[15px]" /> Enviar para aprovação
                                    </button>
                                )}
                                {ops.excluirRascunhoDoEdital && edital.documentoId && (
                                    <button type="button" onClick={excluirRascunho} disabled={ocupado} className={BOTAO_SECUNDARIO}>
                                        {acao === 'excluir' ? <Loader2 className="w-[15px] h-[15px] animate-spin" /> : <Trash2 className="w-[15px] h-[15px]" />}
                                        Excluir rascunho do edital
                                    </button>
                                )}
                                {ops.emitirEdital && (
                                    <button type="button" onClick={emitir} disabled={!!motivoEmitir} className={ac.primario}>
                                        {acao === 'emitir' ? <Loader2 className="w-[15px] h-[15px] animate-spin" /> : <FileCheck2 className="w-[15px] h-[15px]" />}
                                        {acao === 'emitir' ? 'Emitindo...' : 'Emitir edital'}
                                    </button>
                                )}
                            </>
                        )}
                    </div>
                    {motivoGravar && <p className={MOTIVO}>Gravar: {motivoGravar}</p>}
                    {mostraEnviar && motivoEnviar && <p className={MOTIVO}>Enviar para aprovação: {motivoEnviar}</p>}
                    {ops.emitirEdital && motivoEmitir && estado !== 'EM_APROVACAO' && <p className={MOTIVO}>Emitir: {motivoEmitir}</p>}
                </section>
            )}
        </div>
    );
};

export default EditalAtaSecao;
