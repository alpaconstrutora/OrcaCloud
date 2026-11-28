import type { DocTipTap, NoTipTap } from '../../types/docGen';
import type { Pendencia } from './validarDocumento';
import { dataCurta } from './dataExtenso';

/**
 * O edital da assembleia como a TELA o vê (E4 de docs/planos/2026-11-27-edital-assembleia-modelo.md):
 * a situação, os campos livres da caixa "Dados do edital" (decisão do usuário, 28/11 —
 * "Formulário antes de emitir") e os motivos de Emitir/Convocar desligados.
 *
 * Puro (sem React, sem Supabase): o gestor (`emissaoEdital.ts`) monta o
 * `EditalDaAssembleia`; o síndico (E5) monta o mesmo a partir da RPC dele. A tela da
 * assembleia só lê isto e chama `ops` — a regra que vale é a do banco
 * (`_doc_gen_emitir_nucleo`, `_assembleia_convocar`); aqui só se diz o porquê antes de errar.
 */

/**
 * - SEM_MODELO: sem edital e sem modelo ativo na organização que opera o condomínio;
 * - A_CRIAR: há modelo, o rascunho ainda não existe (nasce ao gravar os dados do edital);
 * - RASCUNHO / EM_APROVACAO / APROVADO / REJEITADO: o rascunho e a situação da aprovação;
 * - EMITIDO: numerado (qualquer situação depois da emissão, menos cancelado).
 */
export type EstadoDoEdital = 'SEM_MODELO' | 'A_CRIAR' | 'RASCUNHO' | 'EM_APROVACAO' | 'APROVADO' | 'REJEITADO' | 'EMITIDO';

/**
 * O valor de um campo livre que a tela manda gravar: texto simples (a caixa do gestor — uma
 * linha, um parágrafo) ou o documento do editor limitado (a caixa do portal, E5).
 */
export type ValorDoCampo = string | DocTipTap;

export interface CampoDoEdital {
    /** Nome do campo livre no modelo (`campoLivre.attrs.nome`). */
    nome: string;
    rotulo: string;
    /** O texto gravado no rascunho (texto simples; '' = ainda não gravado). */
    texto: string;
    /** O que o app sabe para este campo ('' = não sabe). A caixa abre com ele quando o gravado está vazio. */
    sugestao: string;
    /** O gravado tem formatação (negrito, lista…) que a caixa de texto simples não mostra. */
    formatado: boolean;
    /**
     * E5 (porta do síndico): o documento gravado do campo — o portal edita no editor limitado à
     * gramática da porta (`campoLivreDoSindico`), não em texto simples. Ausente no gestor.
     */
    doc?: DocTipTap | null;
    /**
     * E5: por que o campo aparece SEM edição no portal (gravado pela administração fora da
     * gramática da porta — decisão E1b r3). null/ausente = editável.
     */
    travado?: string | null;
}

export interface EditalDaAssembleia {
    estado: EstadoDoEdital;
    /** `doc_gen_documentos.id` do edital (não cancelado); null em SEM_MODELO/A_CRIAR. */
    documentoId: string | null;
    numero: string | null;
    /** Versão gravada do rascunho — o controle de versão de "Gravar dados do edital". */
    versao: number | null;
    emitidoEm: string | null;
    /** O PDF está no GED (passo da emissão). */
    arquivadoNoGed: boolean;
    /** O PDF do edital emitido ATUAL está nos documentos do condomínio e ligado à assembleia. */
    publicado: boolean;
    modelo: { id: string; nome: string } | null;
    /** O que o modelo exigia na criação do edital (guardado no documento — #802). */
    exigeAprovacao: boolean;
    exigeAssinatura: boolean;
    /** Signatários do edital que ainda não assinaram a versão gravada (só conta com `exigeAssinatura`). */
    faltamAssinar: string[];
    campos: CampoDoEdital[];
    /** `validarDocumento` sobre o GRAVADO. As dos campos livres (`campo:<nome>`) a tela refaz pela caixa. */
    pendencias: Pendencia[];
    /**
     * E5: montado pela porta do SÍNDICO (Portal do Síndico). A caixa usa o editor limitado à
     * gramática da porta, a aprovação é pedida à administradora (o síndico não envia nem retira)
     * e as frases falam com o síndico. Ausente = gestor (app).
     */
    portaDoSindico?: boolean;
    /**
     * E5 r1 (decisão do usuário, 28/11 — "Só o dela, e marcado"): por que ESTA porta não publica o
     * PDF do edital emitido (o síndico só publica o que ele emitiu pelo portal). null = publica.
     */
    naoPublicaAqui?: string | null;
}

/**
 * Situação do edital a partir do documento não cancelado da assembleia (`null` = não há) e de
 * haver modelo ativo. A mesma conta para o gestor (linha da tabela) e o síndico (RPC). Puro.
 */
export function estadoDoEdital(
    doc: { status: string; approval_status?: string | null } | null | undefined, temModelo: boolean,
): EstadoDoEdital {
    if (!doc) return temModelo ? 'A_CRIAR' : 'SEM_MODELO';
    if (doc.status !== 'RASCUNHO') return 'EMITIDO';
    if (doc.approval_status === 'PENDENTE') return 'EM_APROVACAO';
    if (doc.approval_status === 'APROVADO') return 'APROVADO';
    if (doc.approval_status === 'REJEITADO') return 'REJEITADO';
    return 'RASCUNHO';
}

// ─── texto simples ⇄ documento TipTap (os campos livres) ─────────────────────

/** Só parágrafos de texto sem marca e quebras de linha — o que a caixa grava. */
function ehSimples(doc: DocTipTap | null | undefined): boolean {
    return (doc?.content ?? []).every(b =>
        b.type === 'paragraph'
        && !(b.attrs && Object.values(b.attrs).some(v => v !== null && v !== undefined && v !== 'left'))
        && (b.content ?? []).every(n => (n.type === 'text' && !(n.marks?.length)) || n.type === 'hardBreak'));
}

function textoDoBloco(n: NoTipTap): string {
    if (n.type === 'text') return n.text ?? '';
    if (n.type === 'hardBreak') return '\n';
    if (n.type === 'variavel') return `{{${String(n.attrs?.chave ?? '')}}}`;
    const filhos = n.content ?? [];
    if (n.type === 'bulletList' || n.type === 'orderedList') return filhos.map(f => `• ${textoDoBloco(f)}`).join('\n');
    if (n.type === 'listItem') return filhos.map(textoDoBloco).join('\n');
    return filhos.map(textoDoBloco).join('');
}

/** O campo livre gravado → o texto da caixa (um parágrafo por linha). Puro. */
export function textoDoCampo(doc: DocTipTap | null | undefined): { texto: string; formatado: boolean } {
    const texto = (doc?.content ?? []).map(textoDoBloco).join('\n').replace(/\s+$/, '');
    return { texto, formatado: !!texto && !ehSimples(doc) };
}

/** O texto da caixa → o documento do campo livre: uma linha, um parágrafo (vazio = doc vazio). Puro. */
export function docDoTexto(texto: string): DocTipTap {
    const linhas = texto.replace(/\r\n?/g, '\n').replace(/\s+$/, '').split('\n');
    if (linhas.length === 1 && linhas[0].trim() === '') return { type: 'doc', content: [{ type: 'paragraph' }] };
    return {
        type: 'doc',
        content: linhas.map(l => (l.trim() ? { type: 'paragraph', content: [{ type: 'text', text: l }] } : { type: 'paragraph' })),
    };
}

// ─── o que o app sabe (sugestões) ────────────────────────────────────────────

export interface FatosDoEdital {
    /** A organização que opera o condomínio (`orgDoCondominio`). */
    organizacao: { nome: string; email?: string | null; telefone?: string | null } | null;
    /**
     * O condomínio não tem organização própria: quem opera é a organização do empreendimento
     * — quem institui o condomínio, e portanto convoca a assembleia de instalação.
     */
    operadoraEhDoEmpreendimento: boolean;
    /** Síndico com mandato vigente hoje (Brasília; sem datas = vigente). */
    sindico: { nome: string; email?: string | null; telefone?: string | null } | null;
    /** Hoje em Brasília, `YYYY-MM-DD`. */
    hoje: string;
}

/**
 * Sugestões dos 4 campos livres do modelo padrão (memória "App já tem a informação →
 * formulário preenche sozinho"). O que o app NÃO sabe fica '' — nunca um texto pela
 * metade que passaria na validação (ex.: "por ____"). Campo de modelo personalizado
 * (outro nome) não tem sugestão. Puro.
 *
 * - convocante: o síndico com mandato; sem ele, a organização que opera o condomínio;
 * - qualificação: "síndico(a)…" com o síndico; sem ele, "incorporadora…" só quando a
 *   organização que opera é a do empreendimento; senão, em branco (o rótulo do campo diz as opções);
 * - entrega: a data de hoje e o caminho que o app faz (o PDF nos documentos do condomínio,
 *   visível no portal, e o aviso no mural ao convocar);
 * - contato: telefone e e-mail da organização que opera o condomínio (espelho da matriz); sem
 *   nenhum dos dois, os do síndico com mandato (decisão por analogia, 28/11 — o app já os tem).
 *   Telefone já chega formatado por quem chama (formatarTelefoneBR).
 */
export function sugestoesDoEdital(f: FatosDoEdital): Record<string, string> {
    const org = f.organizacao;
    const juntar = (tel?: string | null, email?: string | null) => [tel?.trim(), email?.trim()].filter(Boolean).join(' · ');
    const contato = juntar(org?.telefone, org?.email) || juntar(f.sindico?.telefone, f.sindico?.email);
    return {
        convocante: f.sindico?.nome?.trim() || org?.nome?.trim() || '',
        qualificacao: f.sindico?.nome?.trim()
            ? 'síndico(a) do condomínio'
            : f.operadoraEhDoEmpreendimento ? 'incorporadora responsável pela instituição do condomínio' : '',
        entrega: f.hoje ? `${dataCurta(f.hoje)}, pelo Portal do Cliente (documentos do condomínio e aviso no mural)` : '',
        contato,
    };
}

// ─── situação e motivos ──────────────────────────────────────────────────────

/** Situação em uma linha (seção "Edital e ata"). Puro. */
export function situacaoDoEdital(e: EditalDaAssembleia, emitidoEmTexto?: string): string {
    // E5: o síndico não cria modelo nem envia para aprovação — quem faz é a administradora, no app.
    if (e.portaDoSindico) {
        switch (e.estado) {
            case 'SEM_MODELO': return 'A administradora ainda não tem um modelo de edital ativo: peça a ela que crie o modelo do edital.';
            case 'RASCUNHO': return `Rascunho, versão ${e.versao ?? 1}${e.exigeAprovacao ? ' · o modelo exige a aprovação da administradora antes de emitir' : ''}.`;
            case 'EM_APROVACAO': return 'Em aprovação na administradora: o texto não muda até a decisão.';
            case 'REJEITADO': return 'Rejeitado na aprovação da administradora: ajuste os dados e peça a ela nova aprovação.';
            default: break;
        }
    }
    switch (e.estado) {
        case 'SEM_MODELO': return 'Sem modelo de edital ativo na organização que opera o condomínio: crie o modelo do edital.';
        case 'A_CRIAR': return `Ainda não redigido. Preencha os dados do edital${e.modelo ? ` (modelo "${e.modelo.nome}")` : ''}.`;
        case 'RASCUNHO': return `Rascunho, versão ${e.versao ?? 1}${e.exigeAprovacao ? ' · o modelo exige aprovação antes de emitir' : ''}.`;
        case 'EM_APROVACAO': return 'Em aprovação na administradora (fila de Aprovações): o texto não muda até a decisão.';
        case 'APROVADO': return 'Aprovado: pronto para emitir.';
        case 'REJEITADO': return 'Rejeitado na aprovação: ajuste os dados e envie de novo.';
        case 'EMITIDO': return `Emitido ${e.numero ?? ''}${emitidoEmTexto ? ` em ${emitidoEmTexto}` : ''}`
            + (e.publicado ? '. PDF publicado nos documentos do condomínio (visível no portal).'
                : e.naoPublicaAqui ? `. O PDF ainda não foi publicado: ${e.naoPublicaAqui}`
                    : '. O PDF ainda não foi publicado: "Publicar o edital" termina a emissão.');
    }
}

const vazio = (t: string | null | undefined) => !(t ?? '').trim();

/** Rótulos dos campos da caixa ainda vazios (o que a tela mostra agora, não o gravado). Puro. */
export function camposVazios(e: Pick<EditalDaAssembleia, 'campos'>, valores: Record<string, string>): string[] {
    return e.campos.filter(c => vazio(valores[c.nome])).map(c => c.rotulo);
}

/**
 * Por que "Emitir edital" está desligado (null = pode emitir). `valores` = o que está na
 * caixa agora; `alterado` = a caixa difere do gravado (emitir grava antes). Puro.
 */
export function motivoParaEmitir(e: EditalDaAssembleia, valores: Record<string, string>, alterado: boolean): string | null {
    if (e.estado === 'SEM_MODELO') {
        return e.portaDoSindico ? 'A administradora precisa criar o modelo do edital antes da emissão.' : 'Crie o modelo do edital antes de emitir.';
    }
    if (e.estado === 'EMITIDO') return null;
    if (e.estado === 'EM_APROVACAO') {
        return e.portaDoSindico
            ? 'O edital está em aprovação na administradora: aguarde a decisão para emitir.'
            : 'O edital está em aprovação: aguarde a decisão (ou retire da aprovação) para emitir.';
    }
    const faltam = camposVazios(e, valores);
    if (faltam.length) return `Preencha os dados do edital: ${faltam.join('; ')}.`;
    const outras = e.pendencias.filter(p => p.severidade === 'bloqueante' && !p.chave.startsWith('campo:'));
    if (outras.length) {
        return outras.length === 1 ? outras[0].mensagem : `${outras[0].mensagem} (e mais ${outras.length - 1} pendência(s) do texto).`;
    }
    if (e.exigeAprovacao) {
        // E5: o síndico não envia para a fila — a administradora aprova no app (fila de Aprovações).
        if (e.portaDoSindico) {
            if (alterado) return 'O modelo exige a aprovação da administradora: grave os dados do edital e peça a ela que aprove.';
            if (e.estado !== 'APROVADO') return 'O modelo exige a aprovação da administradora antes da emissão: peça a ela que aprove o edital.';
        }
        if (alterado) return 'O modelo exige aprovação: grave os dados do edital e envie para aprovação.';
        if (e.estado !== 'APROVADO') return 'O modelo exige aprovação antes da emissão: envie o edital para aprovação.';
    }
    if (e.exigeAssinatura && e.faltamAssinar.length) return `Falta a assinatura de: ${e.faltamAssinar.join(', ')}.`;
    return null;
}

/**
 * Por que "Convocar" está desligado por causa do edital (null = o edital não impede). O
 * banco confere o mesmo (`sem_edital`, `edital_nao_publicado`). Puro.
 */
export function motivoParaConvocar(e: EditalDaAssembleia | null, carregando: boolean, erro: string | null): string | null {
    if (carregando && !e) return 'Conferindo o edital…';
    if (!e) return erro ? `Não foi possível conferir o edital (${erro}).` : null;
    if (e.estado !== 'EMITIDO') return 'Emita o edital antes de convocar (seção Edital e ata).';
    if (!e.publicado && e.naoPublicaAqui) {
        return `O PDF do edital ${e.numero ?? ''} ainda não foi publicado: ${e.naoPublicaAqui}`.replace('  ', ' ');
    }
    if (!e.publicado) return `Publique o PDF do edital ${e.numero ?? ''} antes de convocar (seção Edital e ata).`.replace('  ', ' ');
    return null;
}
