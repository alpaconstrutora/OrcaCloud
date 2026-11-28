// @ts-ignore
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { BUCKET } from "./regras.ts"
import { caminhoSemTravessia } from "../_shared/caminhoSemTravessia.ts"
import {
    BUCKET_FONTES, BUCKET_GED, VALIDADE_DA_FONTE_S, anoDe, caminhoDaPastaDoEdital, caminhoDaPublicacao, caminhoNoGed,
    caminhosDaFonte, conferirEditalDoContexto, conferirLinhaDoDocumento, ehPdf, ehUnicidade, linhaDaPublicacao, nomeDoArquivo,
    origemDoApp, registroNoGed, urlDeValidacao, validarPedidoDeEdital, validarPedidoDeFonte,
    type ContextoDoEdital, type EditalConferido,
} from "./regrasEdital.ts"

declare const Deno: { env: { get(key: string): string | undefined } };

// EDITAL pela Edge `sindico-portal-documentos` (E5 de docs/planos/2026-11-27-edital-assembleia-modelo.md).
//
// Publicar (multipart, `finalidade=edital`): token?, clientId?, categoria=EDITAL, assembleiaId,
//   documentoId (doc_gen_documentos.id do edital EMITIDO), file? (o PDF gerado no navegador).
//   Resposta: { documentoId } (condominio_documentos.id). Depois a tela liga pela RPC
//   `sindico_portal_edital_vincular` (com a credencial do síndico) — ordem da E1: emitir →
//   publicar → vincular → convocar.
// Fonte (JSON `{ acao: 'fonte_do_edital', token?, clientId?, assembleiaId }`): URLs assinadas
//   (5 min) dos arquivos da fonte do modelo — o bucket `doc-gen-assets` é privado e o síndico
//   não é membro da organização. Resposta: { fonte: null } (Roboto) ou { fonte: { id, nome, urls } }.
//
// Autorização (REGRA #7, pergunta 3 — no CÓDIGO): `exigirUsuario` (no index) e, ANTES de
// qualquer service_role, `sindico_portal_edital_contexto` chamada com a credencial de QUEM
// CHAMOU (porta da B1: o síndico LOGADO, com mandato naquele condomínio). As regras puras
// conferem no payload do banco que o documento é o edital EMITIDO desta assembleia; a
// organização vem do banco. A service_role relê o documento antes de escrever.
//
// GED (o mesmo do gestor): pasta Condomínios/<condomínio>/Editais/<ano>, "Edital de
// assembleia", SHA-256, versão congelada, registrado no documento numerado. A ordem aqui é
// registrar ANTES de congelar: perder a corrida (outra aba registrou primeiro) desfaz o que
// esta subiu — versão congelada não se apaga. Um PDF por edital nos documentos do condomínio
// (índice único): no 23505, relê a linha da outra.

export interface Resposta { status: number; corpo: Record<string, unknown> }

/** Recusa que já é resposta (409 de corrida com o cancelamento), não falha do servidor. */
class Recusa extends Error {
    constructor(public status: number, mensagem: string) { super(mensagem); }
}
const CANCELADO_NO_MEIO = 'O edital foi cancelado enquanto era publicado: recarregue a tela.';

const falha = (status: number, erro: string, hint?: string): Resposta =>
    ({ status, corpo: hint ? { error: erro, hint } : { error: erro } });

function ambiente() {
    return {
        supabaseUrl: Deno.env.get('SUPABASE_URL') ?? '',
        anonKey: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
        serviceRoleKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    };
}

/** O contexto do edital pela porta do síndico, com a credencial de quem chamou. */
async function contextoComoChamador(req: Request, p: { token: string | null; clientId: string | null; assembleiaId: string }):
    Promise<{ ok: true; contexto: ContextoDoEdital } | { ok: false; resposta: Resposta }> {
    const { supabaseUrl, anonKey } = ambiente();
    const comoChamador = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data, error } = await comoChamador.rpc('sindico_portal_edital_contexto', {
        p_token: p.token, p_client_id: p.clientId, p_assembleia: p.assembleiaId,
    });
    if (error) {
        console.error('[sindico-portal-documentos] edital_contexto:', error);
        // A frase do banco (português) e o HINT, para a tela traduzir como as outras portas.
        return { ok: false, resposta: falha(403, error.message || 'Não foi possível validar o acesso', error.hint || undefined) };
    }
    if (!data || typeof data !== 'object') return { ok: false, resposta: falha(403, 'Sem permissão') };
    return { ok: true, contexto: data as ContextoDoEdital };
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// deno-lint-ignore no-explicit-any
type Cliente = any;

/** Garante Condomínios/<condomínio>/Editais/<ano> no GED da org (mesma busca do `garantirPasta` do app). */
async function garantirPasta(admin: Cliente, org: string, categoria: string, caminho: string[]): Promise<string> {
    let paiId: string | null = null;
    for (const nome of caminho) {
        let q = admin.from('opura_folders').select('id')
            .eq('organization_id', org).eq('categoria', categoria).eq('name', nome).is('project_id', null);
        q = paiId ? q.eq('parent_id', paiId) : q.is('parent_id', null);
        const { data, error } = await q.limit(1);
        if (error) throw new Error(`pasta: ${error.message}`);
        if (data && data.length > 0) { paiId = data[0].id as string; continue; }
        const { data: criada, error: e2 } = await admin.from('opura_folders')
            .insert({ organization_id: org, name: nome, categoria, parent_id: paiId }).select('id').single();
        if (e2 || !criada) throw new Error(`pasta: ${e2?.message ?? 'sem id'}`);
        paiId = criada.id as string;
    }
    return paiId!;
}

/**
 * Arquiva o PDF no GED e registra no documento numerado. `false` = outra publicação registrou
 * antes (o que esta subiu foi desfeito): use o arquivo dela.
 */
async function arquivarNoGed(admin: Cliente, e: EditalConferido, doc: Record<string, unknown>, bytes: Uint8Array,
    email: string, validacao: string | null): Promise<boolean> {
    const pastaId = await garantirPasta(admin, e.org, e.categoriaGed,
        caminhoDaPastaDoEdital(e.nomeDoCondominio, anoDe(doc.data_documento as string | null)));
    const sha256 = await sha256Hex(bytes);
    const { data: ged, error: erroGed } = await admin.from('opura_documents')
        .insert(registroNoGed({ edital: e, documento: doc, pastaId, email, validacao })).select('id').single();
    if (erroGed || !ged?.id) throw new Error(`GED: ${erroGed?.message ?? 'sem id'}`);
    const versaoId = crypto.randomUUID();
    const caminho = caminhoNoGed(e.org, ged.id, versaoId, nomeDoArquivo(e.numero));
    const desfazer = async () => {
        await admin.from('opura_document_versions').delete().eq('id', versaoId);
        await admin.from('opura_documents').delete().eq('id', ged.id);
        const { error } = await admin.storage.from(BUCKET_GED).remove([caminho]);
        if (error) console.warn('[sindico-portal-documentos] arquivo órfão no GED:', caminho, error.message);
    };
    try {
        const { error: erroUpload } = await admin.storage.from(BUCKET_GED)
            .upload(caminho, bytes, { contentType: 'application/pdf', cacheControl: '3600', upsert: false });
        if (erroUpload) throw new Error(`upload GED: ${erroUpload.message}`);
        const { error: erroVersao } = await admin.from('opura_document_versions').insert({
            id: versaoId, document_id: ged.id, version_number: 1, storage_path: caminho, tamanho: bytes.length,
            mime_type: 'application/pdf', criado_por: email || 'sistema', sha256,
        });
        if (erroVersao) throw new Error(`versão GED: ${erroVersao.message}`);
        const { error: erroAtiva } = await admin.from('opura_documents').update({ active_version_id: versaoId }).eq('id', ged.id);
        if (erroAtiva) throw new Error(`versão ativa: ${erroAtiva.message}`);
        // Registro condicional: só se ninguém registrou antes (fn_doc_gen_congelar recusa trocar depois).
        const { data: reg, error: erroReg } = await admin.from('doc_gen_documentos')
            .update({ ged_document_id: ged.id, ged_version_id: versaoId })
            .eq('id', e.documentoId).is('ged_document_id', null).select('id');
        // Cancelado no meio (fn_doc_gen_congelar recusa GED em documento CANCELADO): é recusa, não 500.
        if (erroReg?.code === '42501') throw new Recusa(409, CANCELADO_NO_MEIO);
        if (erroReg) throw new Error(`registrar no edital: ${erroReg.message}`);
        if (!reg || reg.length === 0) {
            await desfazer();
            return false;
        }
    } catch (err) {
        await desfazer();
        throw err;
    }
    // Congela por ÚLTIMO (versão oficial: não muda, não é apagada) — como o app.
    const { error: erroCongelar } = await admin.from('opura_document_versions').update({ congelada: true }).eq('id', versaoId);
    if (erroCongelar) console.error('[sindico-portal-documentos] congelar versão do GED:', versaoId, erroCongelar.message);
    const { error: erroLog } = await admin.from('opura_document_audit_logs').insert({
        organization_id: e.org, document_id: ged.id, user_email: email || 'sistema', action: 'criado',
        details: `Edital ${e.numero} publicado pelo Portal do Síndico · SHA-256 ${sha256.slice(0, 12)}… · versão congelada`,
    });
    if (erroLog) console.warn('[sindico-portal-documentos] auditoria do GED:', erroLog.message);
    return true;
}

/** O PDF já arquivado no GED (republicar sem gerar outro). */
async function pdfDoGed(admin: Cliente, versaoId: unknown): Promise<Uint8Array> {
    const { data, error } = await admin.from('opura_document_versions').select('storage_path').eq('id', versaoId).maybeSingle();
    if (error || !data?.storage_path) throw new Error(`versão do GED: ${error?.message ?? 'não encontrada'}`);
    // O caminho vem de linha do GED (gravada pelo app): sem travessia antes de a service_role baixar.
    const caminho = String(data.storage_path);
    if (!caminhoSemTravessia(caminho)) throw new Error('versão do GED: caminho inválido');
    const { data: blob, error: e2 } = await admin.storage.from(BUCKET_GED).download(caminho);
    if (e2 || !blob) throw new Error(`arquivo do GED: ${e2?.message ?? 'não encontrado'}`);
    return new Uint8Array(await blob.arrayBuffer());
}

async function linhaPublicada(admin: Cliente, documentoId: string): Promise<string | null> {
    const { data, error } = await admin.from('condominio_documentos').select('id')
        .eq('doc_gen_documento_id', documentoId).eq('categoria', 'EDITAL').limit(1);
    if (error) throw new Error(`linha publicada: ${error.message}`);
    return (data?.[0]?.id as string | undefined) ?? null;
}

const COLS_DOC = 'id, organization_id, empreendimento_id, assembleia_id, tipo_documental, status, numero, assunto, data_documento, '
    + 'destinatario_snapshot, signatarios, modelo_versao, emitido_por, emitido_em, anexos_no_pdf, ged_document_id, ged_version_id';

export async function publicarEdital(req: Request, form: FormData, email: string): Promise<Resposta> {
    const file = form.get('file');
    const arquivo = file instanceof File ? file : null;
    const v = validarPedidoDeEdital({
        token: form.get('token'), clientId: form.get('clientId'), categoria: form.get('categoria'),
        assembleiaId: form.get('assembleiaId'), documentoId: form.get('documentoId'),
    }, arquivo ? { name: arquivo.name, type: arquivo.type, size: arquivo.size } : null);
    if (!v.ok) return falha(v.status, v.erro);
    const pedido = v.pedido;

    // 1. O banco decide, com a credencial de quem chamou (o síndico logado, no prédio dele).
    const ctx = await contextoComoChamador(req, pedido);
    if (!ctx.ok) return ctx.resposta;
    const conferido = conferirEditalDoContexto(ctx.contexto, pedido);
    if (!conferido.ok) return falha(conferido.status, conferido.erro);
    const e = conferido.edital;

    // 2. Só agora a service_role — e relê o documento antes de escrever.
    const { supabaseUrl, serviceRoleKey } = ambiente();
    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    try {
        const { data: doc, error: erroDoc } = await admin.from('doc_gen_documentos').select(COLS_DOC).eq('id', e.documentoId).maybeSingle();
        if (erroDoc) throw new Error(`edital: ${erroDoc.message}`);
        const mudou = conferirLinhaDoDocumento(doc, e);
        if (mudou) return falha(mudou.status, mudou.erro);

        // Já publicado (outro clique, outra aba): devolve a mesma linha.
        const ja = await linhaPublicada(admin, e.documentoId);
        if (ja) return { status: 200, corpo: { documentoId: ja } };

        // 3. O PDF: o do GED, se já arquivado (o mesmo arquivo em todo lugar); senão, o enviado.
        let bytes: Uint8Array;
        if (doc.ged_document_id) {
            bytes = await pdfDoGed(admin, doc.ged_version_id);
        } else {
            if (!arquivo) return falha(400, 'Envie o PDF do edital.');
            bytes = new Uint8Array(await arquivo.arrayBuffer());
            if (!ehPdf(bytes)) return falha(415, 'O arquivo enviado não é um PDF.');
            // Origem FIXA do app (FRONTEND_URL), nunca o Origin do pedido.
            const validacao = origemDoApp(Deno.env.get('FRONTEND_URL'));
            const registrou = await arquivarNoGed(admin, e, doc, bytes, email, validacao ? urlDeValidacao(e.documentoId, validacao) : null);
            if (!registrou) {
                const { data: outro } = await admin.from('doc_gen_documentos').select('ged_version_id').eq('id', e.documentoId).maybeSingle();
                bytes = await pdfDoGed(admin, outro?.ged_version_id);
            }
        }

        // 4. O MESMO PDF nos documentos do condomínio (EDITAL, visível no portal, ligado ao edital).
        const caminho = caminhoDaPublicacao(e, crypto.randomUUID());
        const { error: erroUpload } = await admin.storage.from(BUCKET)
            .upload(caminho, bytes, { contentType: 'application/pdf', cacheControl: '3600', upsert: false });
        if (erroUpload) throw new Error(`upload: ${erroUpload.message}`);
        const { data: linha, error: erroLinha } = await admin.from('condominio_documentos')
            .insert(linhaDaPublicacao({ edital: e, documento: doc, caminho, tamanho: bytes.length })).select('id').single();
        if (erroLinha || !linha?.id) {
            const { error: erroLimpeza } = await admin.storage.from(BUCKET).remove([caminho]);
            if (erroLimpeza) console.warn('[sindico-portal-documentos] arquivo órfão no bucket:', caminho, erroLimpeza.message);
            // Cancelado no meio (gatilho do PDF: edital_nao_publicavel) → recusa com a frase.
            if (erroLinha?.hint === 'edital_nao_publicavel') throw new Recusa(409, CANCELADO_NO_MEIO);
            // Um PDF por edital (índice único): outro publicou junto → a linha dele.
            if (ehUnicidade(erroLinha)) {
                const outra = await linhaPublicada(admin, e.documentoId);
                if (outra) return { status: 200, corpo: { documentoId: outra } };
            }
            throw new Error(`linha: ${erroLinha?.message ?? 'sem id'}`);
        }
        return { status: 200, corpo: { documentoId: linha.id } };
    } catch (err) {
        if (err instanceof Recusa) return falha(err.status, err.message);
        console.error('[sindico-portal-documentos] publicar edital:', err);
        return falha(500, 'Erro ao publicar o edital: tente "Publicar o edital" de novo.');
    }
}

export async function fonteDoEdital(req: Request, corpo: unknown): Promise<Resposta> {
    try {
        return await lerFonteDoEdital(req, corpo);
    } catch (err) {
        console.error('[sindico-portal-documentos] fonte do edital:', err);
        return falha(502, 'Não foi possível ler a fonte do modelo do edital: tente de novo.');
    }
}

async function lerFonteDoEdital(req: Request, corpo: unknown): Promise<Resposta> {
    const v = validarPedidoDeFonte(corpo);
    if (!v.ok) return falha(v.status, v.erro);
    const ctx = await contextoComoChamador(req, v.pedido);
    if (!ctx.ok) return ctx.resposta;
    const org = String(ctx.contexto.organizacao?.id ?? '');
    const r = caminhosDaFonte(org, ctx.contexto.fonte);
    if (!r.ok) return falha(r.status, r.erro);
    if (r.caminhos.length === 0) return { status: 200, corpo: { fonte: null } };

    const { supabaseUrl, serviceRoleKey } = ambiente();
    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data, error } = await admin.storage.from(BUCKET_FONTES).createSignedUrls(r.caminhos.map(([, c]) => c), VALIDADE_DA_FONTE_S);
    if (error || !Array.isArray(data)) {
        console.error('[sindico-portal-documentos] fonte do edital:', error);
        return falha(500, 'Não foi possível ler a fonte do modelo do edital.');
    }
    const urls: Record<string, string> = {};
    r.caminhos.forEach(([variacao], i) => { if (data[i]?.signedUrl) urls[variacao] = data[i].signedUrl; });
    if (!urls.normal) return falha(500, 'Não foi possível ler a fonte do modelo do edital.');
    const f = ctx.contexto.fonte!;
    return { status: 200, corpo: { fonte: { id: String(f.id), nome: String(f.nome ?? ''), urls } } };
}
