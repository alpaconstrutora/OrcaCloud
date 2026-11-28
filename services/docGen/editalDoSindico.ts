import { supabase } from '../../lib/supabase';
import { chamarRpcDaAssembleia, ErroAssembleia } from '../condominioAssembleiaService';
import { documentoDaLinha, rascunhoDoModelo } from '../docGenDocumentoService';
import type { IdentidadeDoSindico } from '../sindicoPortalService';
import type { DocGenAssinatura, DocGenDocumento, DocGenModelo, DocTipTap } from '../../types/docGen';
import { hojeEmBrasilia } from '../../utils/mandatoSindico';
import { nomeDoCondominioNosDocumentos } from '../../utils/condominioIdentidade';
import { formatarTelefoneBR } from '../../utils/reciboRecebimento';
import type { ContextoDoc } from './catalogoCampos';
import { camposLivresDoModelo } from './motorRender';
import { validarDocumento } from './validarDocumento';
import { valoresDoDocumento } from './valoresDoDocumento';
import { tabelasDoDocumento } from './tabelasDinamicas';
import { dataHoraCurta } from './dataExtenso';
import {
    contextoDaAssembleia, entradaDoPayloadDoSindico, organizacaoDoPayloadDoSindico, type PayloadEditalDoSindico,
} from './contextoAssembleia';
import {
    docDoTexto, estadoDoEdital, motivoParaEmitir, sugestoesDoEdital, textoDoCampo,
    type EditalDaAssembleia, type ValorDoCampo,
} from './editalDaAssembleia';
import { MOTIVO_FORMATACAO_DA_ADMINISTRACAO, caracteresNaPorta, mesmoCampo, motivoDoCampoNaPorta } from './campoLivreDoSindico';
import type { CarregadorDeFonte } from './pdf';

/**
 * Edital da assembleia pela PORTA DO SÍNDICO (E5 de docs/planos/2026-11-27-edital-assembleia-modelo.md).
 * É o que `operacoesDoSindico.edital*` chama (import tardio: o pdfmake só carrega aqui).
 *
 * O síndico não é membro da organização que opera o condomínio: NADA aqui lê tabela (memória
 * "leitura de portal é SEMPRE RPC" — tabela direta devolveria [] em silêncio). Tudo pelas RPCs
 * da E1 (porta da B1, síndico LOGADO com mandato naquele prédio):
 *   sindico_portal_edital_contexto(p_token, p_client_id, p_assembleia)
 *   sindico_portal_edital_criar(p_token, p_client_id, p_assembleia)
 *   sindico_portal_edital_salvar(p_token, p_client_id, p_documento, p_conteudo, p_versao)
 *   sindico_portal_edital_emitir(p_token, p_client_id, p_assembleia, p_versao)   ← SEMPRE a versão lida
 *   sindico_portal_edital_vincular(p_token, p_client_id, p_assembleia, p_documento)
 * e a Edge Function `sindico-portal-documentos` (PDF no GED e nos documentos do condomínio;
 * URLs assinadas da fonte do modelo — o bucket de fontes é privado).
 *
 * O PDF sai no navegador do síndico, do contexto da RPC, pelo MESMO motor do gestor
 * (`previaDoDocumento` → pdfmake PDF/A, determinístico por id + emitido_em): mesmo contexto
 * (`contextoDaAssembleia`), mesmas variáveis e tabelas. O logo da organização vem no contexto
 * (`organizacao.logo_url` — data URL no cadastro de hoje; URL pública também serve).
 *
 * Ordem (E1): criar → gravar (só os campos editados, com a versão lida) → emitir (versão lida)
 * → publicar (função) → vincular. Cada passo idempotente: falhar no meio deixa "Publicar o
 * edital" refazer só o que falta.
 */

type Linha = Record<string, any>;

const FN_DOCUMENTOS = 'sindico-portal-documentos';

const quemDe = (id: IdentidadeDoSindico) => ({ p_token: id.token ?? null, p_client_id: id.clientId ?? null });

/** Frase do HINT (as mesmas do gestor e do banco). */
const erroComHint = (hint: string) => new ErroAssembleia({ hint, message: '' });

// ─── puro: payload da RPC → o que a tela mostra ──────────────────────────────

/** O modelo como a RPC devolve → o que o motor e o validador leem. */
function modeloDoPayload(m: Linha | null | undefined): DocGenModelo | null {
    if (!m?.id) return null;
    return {
        id: String(m.id), organization_id: '', nome: String(m.nome ?? ''), descricao: null,
        tipo_documental: 'EDITAL_ASSEMBLEIA', categoria_ged: m.categoria_ged, department_id: null,
        status: m.status ?? 'ativo', conteudo: m.conteudo as DocTipTap, layout: m.layout,
        campos_obrigatorios: Array.isArray(m.campos_obrigatorios) ? m.campos_obrigatorios : [],
        signatario_member_id: null, responsavel_email: null,
        exige_aprovacao: m.exige_aprovacao === true, exige_assinatura: m.exige_assinatura === true,
        versao: Number(m.versao) || 1, created_by: null, created_at: '', updated_at: '',
    };
}

/** O edital que a RPC criar gravaria — para conferir o texto antes de existir (= o virtual do gestor). */
function rascunhoVirtual(p: PayloadEditalDoSindico, modelo: DocGenModelo) {
    const c = p.condominio ?? {};
    const nome = nomeDoCondominioNosDocumentos(c.condominio_razao_social, c.name);
    return rascunhoDoModelo(modelo, {
        organization_id: p.organizacao?.id ?? '',
        assunto: `Convocação — ${String(p.assembleia?.titulo ?? '')}`,
        destinatario_tipo: 'MANUAL',
        destinatario_snapshot: { tipo: 'MANUAL', razao_social: `Condôminos do ${nome}` },
        empreendimento_id: c.id ?? null,
        assembleia_id: p.assembleia?.id ?? null,
    });
}

type DocDoContexto = Pick<DocGenDocumento, 'assunto' | 'destinatario_snapshot' | 'signatarios' | 'data_documento' | 'cidade'
    | 'anexos' | 'resposta_esperada_ate'> & { numero?: string | null };

/**
 * O contexto do documento SÓ com o payload da RPC — o mesmo do gestor (`montarContexto`) para
 * o edital: a assembleia e a pauta por `contextoDaAssembleia`, o condomínio como empreendimento,
 * `empresa.*` = a organização que opera o condomínio (o edital não tem empresa do grupo). Puro.
 */
export function contextoDoSindico(p: PayloadEditalDoSindico, doc: DocDoContexto, f: { hoje: string; emailDaSessao: string | null }): ContextoDoc {
    const organization = p.organizacao ? organizacaoDoPayloadDoSindico(p.organizacao) : null;
    const nomeDoSindico = String(p.sindico?.nome ?? '').trim();
    return {
        organization,
        company: null,
        destinatario: doc.destinatario_snapshot,
        client: null,
        supplier: null,
        project: null,
        ...contextoDaAssembleia(entradaDoPayloadDoSindico(p)),
        contract: null,
        assinantes: doc.signatarios,
        usuario: nomeDoSindico || f.emailDaSessao ? { nome: nomeDoSindico || f.emailDaSessao || '', email: f.emailDaSessao ?? null } : null,
        financeiroContrato: null,
        documento: {
            numero: doc.numero ?? null,
            assunto: doc.assunto,
            // O edital sem data usa o dia de Brasília (como o gestor); emitido, a data gravada.
            data: doc.data_documento ?? f.hoje,
            cidade: doc.cidade,
            anexos: doc.anexos.map(a => a.nome),
            emRespostaA: null,
            respostaAte: doc.resposta_esperada_ate,
        },
    };
}

/** Assinaturas da versão atual (a RPC já filtra pela versão do edital). */
const assinaturasDoPayload = (p: PayloadEditalDoSindico, docId: string): DocGenAssinatura[] =>
    (p.assinaturas ?? []).map(s => ({ id: `${s.member_id}:${s.versao}`, documento_id: docId, member_id: s.member_id, nome: s.nome,
        versao: Number(s.versao), assinado_em: s.assinado_em } as unknown as DocGenAssinatura));

/**
 * O payload de `sindico_portal_edital_contexto` → o edital como a TELA o vê (o mesmo tipo do
 * gestor, com `portaDoSindico`): situação, campos (o gravado + a sugestão; o que a
 * administração gravou fora da gramática da porta vem `travado`, com o motivo), pendências do
 * texto e "publicado" (a assembleia tem o PDF deste edital ligado). Puro.
 */
export function editalDoPayload(p: PayloadEditalDoSindico, f: { hoje: string; emailDaSessao: string | null }): EditalDaAssembleia {
    const doc = p.edital ? documentoDaLinha(p.edital) : null;
    const modelo = modeloDoPayload(p.modelo);
    const estado = estadoDoEdital(doc, !!modelo);
    const emitido = estado === 'EMITIDO';
    const c = p.condominio ?? {};
    const o = p.organizacao ?? null;
    const exigeAprovacao = !!(doc?.exige_aprovacao ?? modelo?.exige_aprovacao);
    const exigeAssinatura = !!(doc?.exige_assinatura ?? modelo?.exige_assinatura);

    const nomeDoSindico = String(p.sindico?.nome ?? '').trim();
    const sugestoes = emitido ? {} : sugestoesDoEdital({
        organizacao: o ? { nome: o.name, email: o.email ?? null, telefone: formatarTelefoneBR(o.phone ?? null) } : null,
        operadoraEhDoEmpreendimento: !c.condominio_org_id || c.condominio_org_id === c.organization_id,
        // O síndico da sessão É o do mandato (a porta exige): o contato dele é o e-mail com que entrou.
        sindico: nomeDoSindico ? { nome: nomeDoSindico, email: f.emailDaSessao, telefone: null } : null,
        hoje: f.hoje,
    });

    const campos = modelo
        ? camposLivresDoModelo(modelo.conteudo).map(campo => {
            const gravado = (doc?.conteudo?.[campo.nome] ?? null) as DocTipTap | null;
            const { texto, formatado } = textoDoCampo(gravado);
            // Fora da gramática da porta (link, variável…): mostra, não edita, e diz por quê (E1b r3).
            const travado = gravado && caracteresNaPorta(gravado) === null ? MOTIVO_FORMATACAO_DA_ADMINISTRACAO : null;
            return { nome: campo.nome, rotulo: campo.rotulo, texto, formatado, sugestao: sugestoes[campo.nome] ?? '', doc: gravado, travado };
        })
        : [];

    let pendencias: EditalDaAssembleia['pendencias'] = [];
    let faltamAssinar: string[] = [];
    if (modelo && !emitido) {
        const base = doc ?? rascunhoVirtual(p, modelo);
        const ctx = contextoDoSindico(p, base, f);
        const valores = valoresDoDocumento(modelo, ctx, base.valores);
        pendencias = validarDocumento({
            modelo,
            assunto: base.assunto,
            temDestinatario: !!base.destinatario_snapshot?.razao_social,
            quantidadeSignatarios: base.signatarios.length,
            conteudo: base.conteudo,
            valores,
        });
        if (doc && exigeAssinatura && doc.signatarios.length) {
            const lista = assinaturasDoPayload(p, doc.id);
            faltamAssinar = doc.signatarios
                .filter(s => !lista.some(a => a.versao === doc.versao && !!s.memberId && a.member_id === s.memberId))
                .map(s => s.nome);
        }
    }

    return {
        estado,
        documentoId: doc?.id ?? null,
        numero: doc?.numero ?? null,
        versao: doc?.versao ?? null,
        emitidoEm: doc?.emitido_em ?? null,
        arquivadoNoGed: !!doc?.ged_document_id,
        // O vínculo só aceita o PDF do edital emitido ATUAL, e cancelar o edital desliga o vínculo
        // (E1): com o edital emitido, vínculo presente = o PDF deste edital.
        publicado: emitido && !!p.assembleia?.edital_documento_id,
        modelo: modelo ? { id: modelo.id, nome: modelo.nome } : null,
        exigeAprovacao,
        exigeAssinatura,
        faltamAssinar,
        campos,
        pendencias,
        portaDoSindico: true,
        naoPublicaAqui: emitido ? motivoParaNaoPublicar(p) : null,
    };
}

/**
 * Decisão do usuário (28/11): "Só o dela, e marcado" — o síndico só publica o PDF do edital que
 * ELE emitiu pelo portal (o banco diz, pelo evento EDITAL_EMITIDO). null = publica. Puro.
 */
export function motivoParaNaoPublicar(p: Pick<PayloadEditalDoSindico, 'emissao'>): string | null {
    if (p.emissao?.por_voce === true) return null;
    return p.emissao?.papel === 'SINDICO'
        ? 'foi emitido por outro síndico; a administradora publica o PDF dele pelo app.'
        : 'a administradora emitiu este edital e publica o PDF dele pelo app.';
}

/**
 * Os campos que a porta grava: SÓ os editados (o que difere do gravado) e nunca um travado.
 * Texto simples vira parágrafos (`docDoTexto`); documento vai como veio. Forma fora da
 * gramática ou acima de 2.000 caracteres → erro com o porquê, antes do banco. Puro.
 */
export function camposParaGravar(e: Pick<EditalDaAssembleia, 'campos'>, valores: Record<string, ValorDoCampo>): Record<string, DocTipTap> {
    const out: Record<string, DocTipTap> = {};
    for (const c of e.campos) {
        const v = valores[c.nome];
        if (v === undefined) continue;
        const doc = typeof v === 'string' ? docDoTexto(v) : v;
        if (mesmoCampo(doc, c.doc ?? null)) continue;
        if (c.travado) throw new Error(`"${c.rotulo}": ${c.travado}`);
        const motivo = motivoDoCampoNaPorta(doc, c.rotulo);
        if (motivo) throw new Error(motivo);
        out[c.nome] = doc;
    }
    return out;
}

// ─── I/O ─────────────────────────────────────────────────────────────────────

async function emailDaSessao(): Promise<string | null> {
    try {
        const { data } = await supabase.auth.getSession();
        return data.session?.user?.email ?? null;
    } catch {
        return null;
    }
}

async function lerContexto(id: IdentidadeDoSindico, assembleiaId: string): Promise<PayloadEditalDoSindico> {
    const p = await chamarRpcDaAssembleia<PayloadEditalDoSindico | null>('sindico_portal_edital_contexto',
        { ...quemDe(id), p_assembleia: assembleiaId });
    if (!p || typeof p !== 'object') throw new Error('Não foi possível ler o edital da assembleia.');
    return p;
}

const fatos = async () => ({ hoje: hojeEmBrasilia(), emailDaSessao: await emailDaSessao() });

/** O corpo da Edge Function que respondeu 4xx/5xx: a frase, traduzida pelo HINT quando há. */
async function erroDaFuncao(error: unknown, padrao: string): Promise<Error> {
    const corpo = await (error as { context?: Response }).context?.json?.().catch(() => null);
    const msg = typeof corpo?.error === 'string' && corpo.error ? corpo.error : padrao;
    return corpo?.hint ? new ErroAssembleia({ message: msg, hint: String(corpo.hint) }) : new Error(msg);
}

/** A situação do edital da assembleia pela porta do síndico. */
export async function editalDoSindico(id: IdentidadeDoSindico, assembleiaId: string): Promise<EditalDaAssembleia> {
    const [p, f] = await Promise.all([lerContexto(id, assembleiaId), fatos()]);
    return editalDoPayload(p, f);
}

/**
 * Grava os campos livres editados no rascunho (cria o rascunho do modelo ativo se faltar).
 * `versaoLida` = a versão que a tela mostrou (null = não havia rascunho). Outra gravação no
 * meio (a administradora, outra aba, a pauta) → recusa com a frase da versão; nunca por cima.
 */
export async function gravarDadosDoEditalDoSindico(
    id: IdentidadeDoSindico, assembleiaId: string, valores: Record<string, ValorDoCampo>, versaoLida: number | null,
): Promise<EditalDaAssembleia> {
    const [p, f] = await Promise.all([lerContexto(id, assembleiaId), fatos()]);
    const atual = editalDoPayload(p, f);
    if (p.edital && (versaoLida === null || Number(p.edital.versao) !== versaoLida)) throw erroComHint('edital_versao_desatualizada');
    // A tela mostrava um rascunho (versão lida) e ele não existe mais (excluído pela administradora):
    // recarregar — nunca recriar por trás com o que a tela tinha.
    if (!p.edital && versaoLida !== null) throw erroComHint('edital_versao_desatualizada');
    if (atual.estado === 'SEM_MODELO') throw erroComHint('sem_modelo');
    if (atual.estado === 'EMITIDO') throw erroComHint('edital_nao_editavel');
    if (atual.estado === 'EM_APROVACAO') throw erroComHint('edital_em_aprovacao');

    const mudancas = camposParaGravar(atual, valores);
    if (Object.keys(mudancas).length === 0) return atual;

    let documentoId = p.edital?.id as string | undefined;
    let versao = p.edital ? Number(p.edital.versao) : null;
    if (!documentoId) {
        const criado = await chamarRpcDaAssembleia<Linha>('sindico_portal_edital_criar', { ...quemDe(id), p_assembleia: assembleiaId });
        // Criado agora = versão 1. Outra versão = alguém criou E gravou entre a leitura e aqui.
        if (!criado?.id || Number(criado.versao) !== 1) throw erroComHint('edital_versao_desatualizada');
        documentoId = String(criado.id);
        versao = 1;
    }
    await chamarRpcDaAssembleia('sindico_portal_edital_salvar', {
        ...quemDe(id), p_documento: documentoId, p_conteudo: mudancas, p_versao: versao,
    });
    return editalDoSindico(id, assembleiaId);
}

/** As URLs assinadas da fonte do modelo (Edge Function) → os arquivos em base64 para o pdfmake. */
export function carregadorDeFonteDoSindico(id: IdentidadeDoSindico, assembleiaId: string): CarregadorDeFonte {
    return async fonteId => {
        const { data, error } = await supabase.functions.invoke(FN_DOCUMENTOS, {
            body: { acao: 'fonte_do_edital', ...id, assembleiaId },
        });
        if (error) throw await erroDaFuncao(error, 'Não foi possível ler a fonte do modelo do edital.');
        const fonte = data?.fonte as { id: string; nome: string; urls: Record<string, string> } | null | undefined;
        if (!fonte || fonte.id !== fonteId || !fonte.urls?.normal) {
            throw new Error('A fonte do modelo do edital não existe mais: peça à administradora que escolha outra no modelo.');
        }
        const arquivos: Record<string, string> = {};
        const base64: Record<string, string> = {};
        for (const [variacao, url] of Object.entries(fonte.urls)) {
            const resp = await fetch(url);
            if (!resp.ok) throw new Error(`Não foi possível baixar a fonte "${fonte.nome}" (${variacao}).`);
            const bytes = new Uint8Array(await resp.arrayBuffer());
            let s = '';
            for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
            base64[variacao] = btoa(s);
            const ext = new URL(url, 'https://x.invalid').pathname.split('.').pop()?.toLowerCase();
            arquivos[variacao] = `fonte.${ext === 'otf' ? 'otf' : 'ttf'}`;
        }
        return { fonte: { nome: fonte.nome, arquivos }, base64 };
    };
}

/** O PDF DEFINITIVO do edital emitido, no navegador, só com o contexto da RPC. */
export async function pdfDoEditalDoSindico(p: PayloadEditalDoSindico, id: IdentidadeDoSindico, assembleiaId: string): Promise<File> {
    if (!p.edital) throw new Error('O edital não foi encontrado.');
    const doc = documentoDaLinha(p.edital);
    const modelo = modeloDoPayload(p.modelo);
    if (!modelo) throw new Error('O modelo do edital não foi encontrado: peça à administradora que confira o modelo.');
    if (!doc.numero || !doc.emitido_em) throw new Error('O edital ainda não foi emitido.');
    if (doc.anexos_no_pdf && doc.anexos.length) {
        throw new Error('Este edital leva anexos dentro do PDF: a administradora publica pelo app.');
    }
    const f = await fatos();
    const ctx = contextoDoSindico(p, doc, f);
    const valores = valoresDoDocumento(modelo, ctx, doc.valores);
    const organization = p.organizacao ? organizacaoDoPayloadDoSindico(p.organizacao) : null;
    const [{ previaDoDocumento }, { urlDeValidacao }] = await Promise.all([import('./previa'), import('./envio')]);
    // O bloco de assinaturas como `emissao.assinaturasParaPdf` monta, sem a imagem da assinatura
    // (arquivo da organização, que o síndico não lê): o carimbo da assinatura eletrônica vale igual.
    const lista = assinaturasDoPayload(p, doc.id);
    const assinaturas = doc.signatarios.map(s => {
        const a = lista.find(x => x.versao === doc.versao && !!s.memberId && x.member_id === s.memberId);
        return { nome: s.nome, cargo: s.cargo, registroProfissional: s.registroProfissional, imagemDataUrl: null,
            assinadoEm: a ? dataHoraCurta(a.assinado_em) : null };
    });
    const blob = await previaDoDocumento({
        conteudoModelo: modelo.conteudo,
        layout: modelo.layout,
        titulo: `Edital ${doc.numero} — ${doc.assunto}`,
        valores,
        camposLivres: doc.conteudo,
        assinaturas,
        anexos: doc.anexos.map(a => a.nome),
        organization,
        numero: doc.numero,
        validacaoUrl: urlDeValidacao(doc.id),
        tabelas: tabelasDoDocumento(modelo, ctx),
        paginasAnexas: null,
        carregarFonte: carregadorDeFonteDoSindico(id, assembleiaId),
    }, { id: doc.id, criadoEm: new Date(doc.emitido_em) });
    // O nome do arquivo publicado é a função que dá (`nomeDoArquivo` do número); este é só o envio.
    return new File([blob], 'edital.pdf', { type: 'application/pdf' });
}

/** Publica pela Edge Function (GED + documentos do condomínio). Devolve condominio_documentos.id. */
async function publicarPelaFuncao(id: IdentidadeDoSindico, assembleiaId: string, documentoId: string, arquivo: File | null): Promise<string> {
    const form = new FormData();
    form.append('finalidade', 'edital');
    form.append('categoria', 'EDITAL');
    if (id.token) form.append('token', id.token);
    if (id.clientId) form.append('clientId', id.clientId);
    form.append('assembleiaId', assembleiaId);
    form.append('documentoId', documentoId);
    if (arquivo) form.append('file', arquivo);
    const { data, error } = await supabase.functions.invoke(FN_DOCUMENTOS, { body: form });
    if (error) throw await erroDaFuncao(error, 'Não foi possível publicar o edital.');
    if (!data?.documentoId) throw new Error(data?.error || 'Não foi possível publicar o edital.');
    return String(data.documentoId);
}

/**
 * Emite (número, pela versão lida) e termina a publicação: PDF → função → vínculo. Já
 * emitido = só refaz o que falta (o GED já arquivado não gera outro PDF).
 */
export async function emitirEditalDoSindico(id: IdentidadeDoSindico, assembleiaId: string, versaoLida: number | null): Promise<EditalDaAssembleia> {
    let p = await lerContexto(id, assembleiaId);
    if (!p.edital) throw new Error('Preencha e grave os dados do edital antes de emitir.');
    if (p.edital.status === 'RASCUNHO') {
        // Emite o que o síndico VIU: a administradora (ou a pauta) mudou no meio → recarregar.
        if (versaoLida === null || Number(p.edital.versao) !== versaoLida) throw erroComHint('edital_versao_desatualizada');
        const atual = editalDoPayload(p, await fatos());
        const motivo = motivoParaEmitir(atual, Object.fromEntries(atual.campos.map(c => [c.nome, c.texto])), false);
        if (motivo) throw new Error(motivo);
        // p_versao: o banco confere de novo DEPOIS do lock (E4 r2).
        await chamarRpcDaAssembleia('sindico_portal_edital_emitir', { ...quemDe(id), p_assembleia: assembleiaId, p_versao: versaoLida });
        p = await lerContexto(id, assembleiaId);
    }
    if (!p.edital || p.edital.status === 'RASCUNHO') throw new Error('O edital não foi emitido: recarregue a tela.');

    if (!p.assembleia?.edital_documento_id) {
        // "Só o dela": o edital da administradora (ou de outro síndico) quem publica é ela, no app.
        const naoPublica = motivoParaNaoPublicar(p);
        if (naoPublica) throw new Error(`O PDF do edital ${p.edital.numero ?? ''} não é publicado por aqui: ${naoPublica}`.replace('  ', ' '));
        // Já no GED = a função publica o MESMO arquivo; senão, o PDF sai daqui.
        const arquivo = p.edital.ged_document_id ? null : await pdfDoEditalDoSindico(p, id, assembleiaId);
        const documentoId = await publicarPelaFuncao(id, assembleiaId, String(p.edital.id), arquivo);
        await chamarRpcDaAssembleia('sindico_portal_edital_vincular', { ...quemDe(id), p_assembleia: assembleiaId, p_documento: documentoId });
    }
    return editalDoSindico(id, assembleiaId);
}
