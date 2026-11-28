import { supabase } from '../../lib/supabase';
import { docGenDocumentoService, rascunhoDoDocumento, rascunhoDoModelo } from '../docGenDocumentoService';
import { docGenModeloService } from '../docGenModeloService';
import { empreendimentoService } from '../empreendimentoService';
import { condominioComunicacaoService } from '../condominioComunicacaoService';
import { chamarRpcDaAssembleia, ErroAssembleia } from '../condominioAssembleiaService';
import type { DocGenDocumento, DocGenDocumentoRascunho, DocGenModelo, DocTipTap } from '../../types/docGen';
import type { Empreendimento } from '../../types/empreendimento';
import type { Organization } from '../../types/users';
import { orgDoCondominio } from '../../utils/orgDoCondominio';
import { hojeEmBrasilia, mandatoVigente } from '../../utils/mandatoSindico';
import { nomeDoCondominioNosDocumentos } from '../../utils/condominioIdentidade';
import { formatarTelefoneBR } from '../../utils/reciboRecebimento';
import { camposLivresDoModelo } from './motorRender';
import { validarDocumento } from './validarDocumento';
import { montarContexto, valoresDoDocumento, type DepsContexto } from './resolverContexto';
import { modeloAtivoDoEdital } from './modeloPadraoEdital';
import { organizacaoDoPayloadDoSindico, type OrganizacaoDoPayload } from './contextoAssembleia';
import {
    anoDe, arquivarNoGedComArquivo, assinaturasValidas, caminhoDaPastaDoEdital, cancelarOficio, urlDoPdf, valoresDaNumeracao,
} from './emissao';
import {
    docDoTexto, estadoDoEdital, motivoParaEmitir, sugestoesDoEdital, textoDoCampo,
    type EditalDaAssembleia, type EstadoDoEdital, type ValorDoCampo,
} from './editalDaAssembleia';
import { mesmoCampo } from './campoLivreDoSindico';

/**
 * Edital da assembleia pelo GESTOR (E4 de docs/planos/2026-11-27-edital-assembleia-modelo.md).
 * É o que `operacoesDoGestor.edital*` chama (import tardio: pdfmake só carrega aqui).
 *
 * Ordem obrigatória (E1): criar o rascunho (RPC) → gravar os dados (campos livres, pela RLS
 * de sempre — `docGenDocumentoService.salvar`, com controle de versão) → emitir
 * (`doc_gen_emitir`, numera pelo TIPO: ED-…/ano) → PDF pdfmake no GED, pasta
 * Condomínios/<condomínio>/Editais/<ano>, tipo "Edital de assembleia" → o MESMO PDF nos
 * documentos do condomínio (categoria EDITAL, visível no portal, `doc_gen_documento_id`) →
 * `condominio_assembleia_vincular_edital`. Cada passo é idempotente: falhar no meio deixa
 * "Publicar o edital" refazer só o que falta (o número não volta — buraco > duplicidade).
 *
 * Organização (REGRA #5): a do condomínio, `orgDoCondominio(empreendimento)` — nunca o topo
 * nem prop. O documento já nasce nela (o gatilho da E1 exige `fn_org_do_condominio`).
 *
 * Aprovação/assinatura: o que o modelo exigia NA CRIAÇÃO do edital (guardado no documento,
 * #802) — é o que o banco confere. O rascunho criado pela síndica (E1) aparece aqui igual:
 * o edital da assembleia é UM documento, de quem quer que o tenha criado.
 */

type Linha = Record<string, any>;

const COLS_ORG = 'id, name, cnpj, email, phone, website, logo_url, address, code';

interface Base {
    assembleia: { id: string; status: string; titulo: string; empreendimentoId: string; editalDocumentoId: string | null };
    empreendimento: Empreendimento;
    /** orgDoCondominio(empreendimento). */
    org: string;
    documento: DocGenDocumento | null;
    modelo: DocGenModelo | null;
}

function falhar(error: { message: string; code?: string; hint?: string; details?: string }): never {
    throw new ErroAssembleia(error);
}

/**
 * Erro do PostgREST chega como objeto simples (`{ code, message, hint }`), não `Error` — o
 * docGenDocumentoService e o docGenModeloService o repassam cru. Toda função exportada passa
 * por aqui: a tela sempre recebe um `Error` com a frase (traduzida pelo HINT quando há).
 */
export async function comErroLegivel<T>(f: () => Promise<T>): Promise<T> {
    try {
        return await f();
    } catch (e) {
        if (e instanceof Error) throw e;
        const o = e as { message?: unknown; code?: string; hint?: string; details?: string } | null;
        if (o && typeof o === 'object' && typeof o.message === 'string') {
            throw new ErroAssembleia({ message: o.message, code: o.code, hint: o.hint, details: o.details });
        }
        throw new Error('Falha inesperada no edital.');
    }
}

/** Frase do HINT (o banco não levanta estes no caminho do gestor, mas a regra é a mesma). */
const erroComHint = (hint: string) => new ErroAssembleia({ hint, message: '' });

async function carregarBase(assembleiaId: string): Promise<Base> {
    const [a, d] = await Promise.all([
        supabase.from('condominio_assembleias').select('id, status, titulo, empreendimento_id, edital_documento_id')
            .eq('id', assembleiaId).maybeSingle(),
        // O edital da assembleia = o documento NÃO cancelado dela (o índice único garante um só).
        supabase.from('doc_gen_documentos').select('id').eq('assembleia_id', assembleiaId).neq('status', 'CANCELADO')
            .order('created_at', { ascending: false }).limit(1),
    ]);
    if (a.error) falhar(a.error);
    if (d.error) falhar(d.error);
    if (!a.data) throw new Error('Assembleia não encontrada.');
    const l = a.data as Linha;
    const e = await empreendimentoService.getById(l.empreendimento_id);
    if (!e) throw new Error('Condomínio da assembleia não encontrado.');
    const org = orgDoCondominio(e as Empreendimento);
    const docId = ((d.data ?? []) as Linha[])[0]?.id as string | undefined;
    const documento = docId ? await docGenDocumentoService.get(docId) : null;
    // O modelo do edital existente (o que ele usa); sem edital, o ATIVO da org do condomínio
    // (o mesmo critério da RPC criar — modeloAtivoDoEdital).
    const modelo = documento
        ? await docGenModeloService.get(documento.modelo_id)
        : modeloAtivoDoEdital(await docGenModeloService.list(org, { tipo: 'EDITAL_ASSEMBLEIA', status: 'ativo' }));
    return {
        assembleia: {
            id: l.id, status: l.status, titulo: l.titulo ?? '', empreendimentoId: l.empreendimento_id,
            editalDocumentoId: l.edital_documento_id ?? null,
        },
        empreendimento: e as Empreendimento,
        org,
        documento,
        modelo,
    };
}

/** A organização do edital (a do condomínio), lida pela RLS — `empresa.*` e o contato sugerido. */
async function organizacaoDe(orgId: string): Promise<Organization | null> {
    const { data, error } = await supabase.from('organizations').select(COLS_ORG).eq('id', orgId).maybeSingle();
    if (error || !data) return null;
    return organizacaoDoPayloadDoSindico(data as OrganizacaoDoPayload);
}

async function emailDaSessao(): Promise<string | null> {
    const { data } = await supabase.auth.getUser();
    return data.user?.email ?? null;
}

/**
 * Síndico com mandato vigente hoje (Brasília) — a sugestão de convocante e, sem contato da
 * organização, a de contato (decisão por analogia, 28/11 — "o app já tem a informação").
 * Mandato sem datas conta como vigente, como o app já faz (`mandatoVigente`). Falha = sem sugestão.
 */
async function sindicoVigente(e: Empreendimento): Promise<{ nome: string; email: string | null; telefone: string | null } | null> {
    if (!e.sindico_client_id || !mandatoVigente(e.sindico_mandato_inicio, e.sindico_mandato_fim)) return null;
    const { data, error } = await supabase.from('clients').select('name, email, phone').eq('id', e.sindico_client_id).maybeSingle();
    if (error || !data) return null;
    const l = data as Linha;
    const nome = String(l.name ?? '').trim();
    return nome ? { nome, email: (l.email as string | null) ?? null, telefone: (l.phone as string | null) ?? null } : null;
}

function depsDoContexto(organization: Organization | null, emailUsuario: string | null): DepsContexto {
    // O edital não tem empresa do grupo, obra nem departamento: `empresa.*` = a organização do documento.
    return { organization, companies: [], projects: [], nomeDepartamento: () => '', emailUsuario };
}

const estadoDe = (doc: DocGenDocumento | null, modelo: DocGenModelo | null): EstadoDoEdital => estadoDoEdital(doc, !!modelo);

/** O rascunho que a criação (RPC) gravaria — para conferir o texto antes de existir. */
function rascunhoVirtual(b: Base, modelo: DocGenModelo): DocGenDocumentoRascunho {
    const nome = nomeDoCondominioNosDocumentos(b.empreendimento.condominio_razao_social, b.empreendimento.name);
    return rascunhoDoModelo(modelo, {
        organization_id: b.org,
        assunto: `Convocação — ${b.assembleia.titulo}`,
        destinatario_tipo: 'MANUAL',
        destinatario_snapshot: { tipo: 'MANUAL', razao_social: `Condôminos do ${nome}` },
        empreendimento_id: b.empreendimento.id,
        assembleia_id: b.assembleia.id,
    });
}

/** O PDF do edital emitido ATUAL está publicado e ligado à assembleia? */
async function estaPublicado(b: Base): Promise<boolean> {
    const doc = b.documento;
    if (!doc || doc.status === 'RASCUNHO' || !b.assembleia.editalDocumentoId) return false;
    const { data, error } = await supabase.from('condominio_documentos').select('id, doc_gen_documento_id')
        .eq('id', b.assembleia.editalDocumentoId).maybeSingle();
    if (error || !data) return false;
    return (data as Linha).doc_gen_documento_id === doc.id;
}

async function montar(b: Base): Promise<EditalDaAssembleia> {
    const doc = b.documento;
    const modelo = b.modelo;
    const estado = estadoDe(doc, modelo);
    const emitido = estado === 'EMITIDO';
    const [organization, email, sindico, publicado] = await Promise.all([
        organizacaoDe(doc?.organization_id ?? b.org),
        emailDaSessao(),
        emitido ? Promise.resolve(null) : sindicoVigente(b.empreendimento),
        estaPublicado(b),
    ]);
    const exigeAprovacao = !!(doc?.exige_aprovacao ?? modelo?.exige_aprovacao);
    const exigeAssinatura = !!(doc?.exige_assinatura ?? modelo?.exige_assinatura);

    const sugestoes = emitido ? {} : sugestoesDoEdital({
        organizacao: organization
            ? { nome: organization.name, email: organization.email, telefone: formatarTelefoneBR(organization.phone) } : null,
        operadoraEhDoEmpreendimento: !b.empreendimento.condominio_org_id
            || b.empreendimento.condominio_org_id === b.empreendimento.organization_id,
        sindico: sindico ? { ...sindico, telefone: formatarTelefoneBR(sindico.telefone) } : null,
        hoje: hojeEmBrasilia(),
    });
    const campos = modelo
        ? camposLivresDoModelo(modelo.conteudo).map(c => {
            const { texto, formatado } = textoDoCampo(doc?.conteudo?.[c.nome]);
            return { nome: c.nome, rotulo: c.rotulo, texto, formatado, sugestao: sugestoes[c.nome] ?? '' };
        })
        : [];

    // Pendências do texto (o que validarDocumento barra) — só antes de emitir.
    let pendencias: EditalDaAssembleia['pendencias'] = [];
    let faltamAssinar: string[] = [];
    if (modelo && !emitido) {
        const rascunho = doc ? rascunhoDoDocumento(doc) : rascunhoVirtual(b, modelo);
        const ctx = await montarContexto(rascunho, depsDoContexto(organization, email));
        const valores = valoresDoDocumento(modelo, ctx, rascunho.valores);
        pendencias = validarDocumento({
            modelo,
            assunto: rascunho.assunto,
            temDestinatario: !!rascunho.destinatario_snapshot?.razao_social,
            quantidadeSignatarios: rascunho.signatarios.length,
            conteudo: rascunho.conteudo,
            valores,
        });
        if (doc && exigeAssinatura && doc.signatarios.length) {
            const assinaturas = await docGenDocumentoService.listAssinaturas(doc.id);
            const validas = assinaturasValidas(doc.signatarios, assinaturas, doc.versao);
            faltamAssinar = doc.signatarios.filter((_, i) => !validas[i]).map(s => s.nome);
        }
    }

    return {
        estado,
        documentoId: doc?.id ?? null,
        numero: doc?.numero ?? null,
        versao: doc?.versao ?? null,
        emitidoEm: doc?.emitido_em ?? null,
        arquivadoNoGed: !!doc?.ged_document_id,
        publicado,
        modelo: modelo ? { id: modelo.id, nome: modelo.nome } : null,
        exigeAprovacao,
        exigeAssinatura,
        faltamAssinar,
        campos,
        pendencias,
    };
}

/** A situação do edital da assembleia (seção "Edital e ata" e a caixa "Dados do edital"). */
export async function editalDaAssembleia(assembleiaId: string): Promise<EditalDaAssembleia> {
    return montar(await carregarBase(assembleiaId));
}

/** Cria o rascunho pela RPC (idempotente: existindo, devolve o mesmo) e o lê pela RLS. */
async function garantirRascunho(b: Base): Promise<DocGenDocumento> {
    if (b.documento) return b.documento;
    if (!b.modelo) throw erroComHint('sem_modelo');
    const criado = await chamarRpcDaAssembleia<Linha>('condominio_assembleia_edital_criar', { p_assembleia: b.assembleia.id });
    const doc = criado?.id ? await docGenDocumentoService.get(String(criado.id)) : null;
    if (!doc) throw new Error('O rascunho do edital foi criado, mas não pôde ser lido. Recarregue a tela.');
    return doc;
}

/**
 * Grava os campos livres da caixa "Dados do edital" no `conteudo` do rascunho (decisão
 * 28/11). `versaoLida` = a versão que a tela mostrou (null = ainda não havia rascunho):
 * outra pessoa gravou antes (inclusive a síndica) → recusa com a frase da versão, nunca
 * sobrescreve. Campo com o mesmo texto não muda (a formatação gravada fica). Nada mudou =
 * nada grava (a versão e a aprovação não andam à toa).
 */
export async function gravarDadosDoEdital(
    assembleiaId: string, valores: Record<string, ValorDoCampo>, versaoLida: number | null,
): Promise<EditalDaAssembleia> {
    const b = await carregarBase(assembleiaId);
    const existia = !!b.documento;
    if (existia && versaoLida !== null && b.documento!.versao !== versaoLida) throw erroComHint('edital_versao_desatualizada');
    if (existia && versaoLida === null) throw erroComHint('edital_versao_desatualizada');
    const doc = await garantirRascunho(b);
    if (doc.status !== 'RASCUNHO') throw erroComHint('edital_nao_editavel');
    if (doc.approval_status === 'PENDENTE') throw erroComHint('edital_em_aprovacao');
    const modelo = b.modelo ?? await docGenModeloService.get(doc.modelo_id);
    if (!modelo) throw new Error('Modelo do edital não encontrado.');

    const conteudo: Record<string, DocTipTap> = { ...(doc.conteudo ?? {}) };
    let mudou = false;
    for (const c of camposLivresDoModelo(modelo.conteudo)) {
        const novo = valores[c.nome];
        if (novo === undefined) continue;
        // Documento (editor rico — o da porta do síndico, se um dia o app o usar): grava como veio, se mudou.
        if (typeof novo !== 'string') {
            if (mesmoCampo(novo, doc.conteudo?.[c.nome])) continue;
            conteudo[c.nome] = novo;
            mudou = true;
            continue;
        }
        if (novo.trim() === textoDoCampo(doc.conteudo?.[c.nome]).texto.trim()) continue;
        conteudo[c.nome] = docDoTexto(novo);
        mudou = true;
    }
    if (mudou) await docGenDocumentoService.salvar(doc, { ...rascunhoDoDocumento(doc), conteudo });
    return montar({ ...b, documento: await docGenDocumentoService.get(doc.id), modelo });
}

/**
 * Exclui o rascunho do edital (sem número) — o caminho quando o rascunho não serve mais
 * (o condomínio mudou de organização, o modelo errado). Em aprovação, não: retire antes.
 * Depois, "Gravar dados do edital" cria outro do modelo ativo.
 */
export async function excluirRascunhoDoEdital(assembleiaId: string): Promise<EditalDaAssembleia> {
    const b = await carregarBase(assembleiaId);
    if (!b.documento) throw new Error('A assembleia não tem rascunho de edital.');
    if (b.documento.status !== 'RASCUNHO') throw erroComHint('edital_nao_editavel');
    if (b.documento.approval_status === 'PENDENTE') throw erroComHint('edital_em_aprovacao');
    // O filtro do banco repete as duas condições (rascunho E fora de aprovação): enviado para a fila
    // (ou emitido) entre a leitura e o DELETE, nada se apaga. Evento na linha do tempo da assembleia:
    // não há — condominio_assembleia_eventos só aceita escrita do banco (o app tem só SELECT).
    const { data, error } = await supabase.from('doc_gen_documentos').delete()
        .eq('id', b.documento.id).eq('status', 'RASCUNHO').neq('approval_status', 'PENDENTE').select('id');
    if (error) falhar(error);
    if (!data || (data as unknown[]).length === 0) {
        throw new Error('O edital foi enviado para aprovação (ou emitido) enquanto você excluía: recarregue a tela.');
    }
    return editalDaAssembleia(assembleiaId);
}

/** Envia o rascunho GRAVADO para a fila de aprovação (o modelo exige aprovação). */
export async function enviarEditalParaAprovacao(assembleiaId: string): Promise<EditalDaAssembleia> {
    const b = await carregarBase(assembleiaId);
    if (!b.documento) throw new Error('Grave os dados do edital antes de enviar para aprovação.');
    if (b.documento.status !== 'RASCUNHO') throw erroComHint('edital_nao_editavel');
    const doc = await docGenDocumentoService.enviarParaAprovacao(b.documento);
    return montar({ ...b, documento: doc });
}

/** Tira da fila de aprovação (volta a rascunho; a cadeia fica como histórico). */
export async function retirarEditalDaAprovacao(assembleiaId: string): Promise<EditalDaAssembleia> {
    const b = await carregarBase(assembleiaId);
    if (!b.documento) throw new Error('A assembleia não tem edital.');
    const doc = await docGenDocumentoService.retirarDaAprovacao(b.documento);
    return montar({ ...b, documento: doc });
}

/**
 * Cancela o edital EMITIDO (decisão do usuário, 27/11: "para mudar, cancela o edital e emite
 * outro"). O banco só aceita com a assembleia em rascunho (`edital_de_assembleia_convocada`),
 * tira o PDF do portal e desliga o vínculo; o arquivo do GED fica, marcado como cancelado.
 */
export async function cancelarEditalDaAssembleia(assembleiaId: string, motivo: string): Promise<EditalDaAssembleia> {
    const b = await carregarBase(assembleiaId);
    if (!b.documento || b.documento.status === 'RASCUNHO') throw new Error('Só o edital emitido se cancela.');
    // doc_gen_tramitar devolve a mensagem do gatilho (23514) já em português.
    await cancelarOficio(b.documento, motivo.trim() || undefined);
    return editalDaAssembleia(assembleiaId);
}

/** O PDF já arquivado no GED (repetir a publicação sem gerar outro). */
async function pdfDoGed(doc: DocGenDocumento): Promise<File> {
    const url = await urlDoPdf(doc, await emailDaSessao());
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`Não foi possível ler o PDF do edital no GED (${resp.status}).`);
    return new File([await resp.blob()], `${(doc.numero ?? 'edital').replace(/[\\/:*?"<>|\s]+/g, '-')}.pdf`, { type: 'application/pdf' });
}

/** A linha EDITAL nos documentos do condomínio (uma por edital numerado) — cria se faltar. */
async function linhaPublicada(docId: string): Promise<string | undefined> {
    const ja = await supabase.from('condominio_documentos').select('id')
        .eq('doc_gen_documento_id', docId).eq('categoria', 'EDITAL').limit(1);
    if (ja.error) falhar(ja.error);
    return ((ja.data ?? []) as Linha[])[0]?.id as string | undefined;
}

async function publicarNoCondominio(b: Base, doc: DocGenDocumento, arquivo: File | null): Promise<string> {
    const existente = await linhaPublicada(doc.id);
    if (existente) return existente;
    const pdf = arquivo ?? await pdfDoGed(doc);
    // O índice único (doc_gen_documento_id) barra a 2ª linha do mesmo edital: dois cliques ou duas
    // abas publicando juntos → o segundo recebe 23505 (o upload apaga o próprio arquivo) e usa a
    // linha que o primeiro gravou.
    const linha = await condominioComunicacaoService.uploadDocumento(pdf, {
        empreendimento_id: b.empreendimento.id,
        // A org da OPERAÇÃO do condomínio (REGRA #5) — a mesma do documento numerado.
        organization_id: b.org,
        titulo: `Edital ${doc.numero} — ${b.assembleia.titulo}`,
        categoria: 'EDITAL',
        descricao: doc.assunto,
        visivel_portal: true,
        doc_gen_documento_id: doc.id,
    }).catch(async (e: unknown) => {
        const outra = await linhaPublicada(doc.id).catch(() => undefined);
        if (outra) return { id: outra };
        throw e;
    });
    return linha.id;
}

/**
 * Emite o edital e termina a publicação: número (ED-…/ano) → PDF no GED → PDF nos
 * documentos do condomínio → vínculo com a assembleia. Já emitido = só refaz o que falta.
 * A caixa da tela grava os dados ANTES (este passo emite o que está gravado).
 */
export async function emitirEditalDaAssembleia(assembleiaId: string, versaoLida: number | null): Promise<EditalDaAssembleia> {
    const b = await carregarBase(assembleiaId);
    let doc = b.documento;
    if (!doc) throw new Error('Preencha e grave os dados do edital antes de emitir.');
    // Emite o que o gestor VIU: a síndica (ou a pauta, que sobe a versão do rascunho) mudou no
    // meio → recarregar antes, nunca numerar outro texto.
    if (doc.status === 'RASCUNHO' && doc.versao !== versaoLida) throw erroComHint('edital_versao_desatualizada');
    const modelo = b.modelo;
    if (!modelo) throw new Error('Modelo do edital não encontrado.');
    if (doc.organization_id !== b.org) {
        throw new Error('Este edital não é da organização que opera o condomínio: use "Excluir rascunho do edital" (seção Edital e ata) e crie o edital de novo.');
    }

    if (doc.status === 'RASCUNHO') {
        // O banco confere assunto, destinatário, aprovação e assinatura; os campos livres e as
        // obrigatórias do modelo são do validarDocumento — conferidos AQUI, antes do número.
        const atual = await montar(b);
        const motivo = motivoParaEmitir(atual, Object.fromEntries(atual.campos.map(c => [c.nome, c.texto])), false);
        if (motivo) throw new Error(motivo);
        // p_versao (E4 r2): o banco confere de novo DEPOIS do lock — fecha a janela entre a
        // conferência acima e a emissão.
        await chamarRpcDaAssembleia<string>('doc_gen_emitir', {
            p_documento_id: doc.id, p_values: await valoresDaNumeracao(doc), p_versao: versaoLida,
        });
        doc = await docGenDocumentoService.get(doc.id);
        if (!doc) throw new Error('Edital emitido, mas não pôde ser lido. Recarregue a tela.');
    }
    if (doc.status === 'CANCELADO') throw new Error('Este edital foi cancelado.');

    const email = await emailDaSessao();
    const organization = await organizacaoDe(doc.organization_id);
    const { documento, arquivo } = await arquivarNoGedComArquivo(doc.id, {
        ...depsDoContexto(organization, email),
        modelo,
        // Decisão (28/11, por analogia): o nome do condomínio nos documentos — o mesmo do edital e da
        // ata (razão social, senão o cadastro). Não havia pasta de condomínio no GED (conferido no banco).
        caminhoNoGed: caminhoDaPastaDoEdital(
            nomeDoCondominioNosDocumentos(b.empreendimento.condominio_razao_social, b.empreendimento.name),
            anoDe(doc.data_documento)),
    });
    const documentoId = await publicarNoCondominio(b, documento, arquivo);
    await chamarRpcDaAssembleia('condominio_assembleia_vincular_edital', { p_assembleia: b.assembleia.id, p_documento: documentoId });
    return editalDaAssembleia(assembleiaId);
}
