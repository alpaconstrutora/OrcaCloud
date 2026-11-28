// Regras PURAS do EDITAL na Edge `sindico-portal-documentos` (E5 de
// docs/planos/2026-11-27-edital-assembleia-modelo.md). Sem Deno e sem import por URL: o
// Vitest importa este arquivo (`__tests__/sindicoPortalDocumentosEdital.test.ts`).
//
// O síndico NÃO é membro da organização que opera o condomínio: o PDF do edital (gerado no
// navegador dele, com o contexto da RPC `sindico_portal_edital_contexto`, pelo mesmo motor
// pdfmake do gestor) chega aqui e a service_role arquiva no GED e publica nos documentos do
// condomínio — DEPOIS de o banco dizer, com a credencial de quem chamou, que a sessão é do
// síndico com mandato naquele prédio (a própria RPC do contexto) e de estas regras conferirem
// que o documento é o edital EMITIDO daquela assembleia. A organização vem SEMPRE do banco
// (o documento numerado e a organização do contexto), nunca do pedido.
//
// O mesmo arquivamento do gestor (services/docGen/emissao.ts › arquivarNoGedComArquivo +
// emissaoEdital.ts › publicarNoCondominio): pasta Condomínios/<nome do condomínio nos
// documentos>/Editais/<ano>, tipo "Edital de assembleia", versão congelada com SHA-256 e os
// mesmos metadados; o MESMO PDF na linha EDITAL (visível no portal, `doc_gen_documento_id`).
// O teste confere estas cópias contra as do app (nome da pasta, perfil, nome do arquivo).
//
// E5 r1 — DECISÃO DO USUÁRIO (28/11): "Só o dela, e marcado". O síndico só publica o PDF do
// edital que ELE emitiu pelo portal (`emissao.por_voce` do contexto, lido pelo banco do evento
// EDITAL_EMITIDO); o da administradora é ela quem publica, no app (409). O GED leva a marca
// `publicado_por: "Portal do Síndico — <nome>"` só como informação: a validação pública (E5 r2)
// calcula "Emitido pelo Portal do Síndico — <nome>" do evento EDITAL_EMITIDO, não destes metadados.

import { TAMANHO_MAXIMO_BYTES, caminhoDoDocumento } from './regras.ts';

export const CATEGORIA_EDITAL = 'EDITAL';
/** Bucket do GED (o de `documentService.uploadNewDocument`). */
export const BUCKET_GED = 'opura-docs';
/** Bucket PRIVADO das fontes dos modelos (o de `docGenFonteService`). */
export const BUCKET_FONTES = 'doc-gen-assets';
/** = PERFIL_DO_ARQUIVO.EDITAL_ASSEMBLEIA (services/docGen/emissao.ts). */
export const PERFIL_DO_EDITAL = { nome: 'Edital', tipoDocumento: 'Edital de assembleia', etiqueta: 'edital' } as const;
/** = PERFIL_PDFA (services/docGen/pdf.ts). */
export const FORMATO_PDF = 'PDF/A-2b';
/** Validade das URLs assinadas da fonte (s): o navegador baixa na hora e gera o PDF. */
export const VALIDADE_DA_FONTE_S = 300;
/** Teto do corpo JSON (remover, fonte do edital): poucos campos — 64 KB sobram. */
export const TETO_DO_JSON_BYTES = 65536;

/** 413 quando o corpo JSON passa do teto (pelo Content-Length declarado ou pelo tamanho lido). */
export function recusaDoJson(tamanho: string | number | null | undefined): { status: 413; erro: string } | null {
    const n = typeof tamanho === 'number' ? tamanho : /^\d+$/.test((tamanho ?? '').trim()) ? Number((tamanho ?? '').trim()) : 0;
    return n > TETO_DO_JSON_BYTES ? { status: 413, erro: 'Pedido grande demais.' } : null;
}

/**
 * Lê o corpo em stream e PARA ao passar do teto (sem Content-Length, o corpo nunca é lido
 * inteiro na memória só para ser recusado). `null` = passou do teto (o leitor é cancelado).
 * Sem Deno: o Vitest roda com o ReadableStream do Node.
 */
export async function lerAteTeto(corpo: ReadableStream<Uint8Array> | null, teto: number = TETO_DO_JSON_BYTES): Promise<string | null> {
    if (!corpo) return '';
    const leitor = corpo.getReader();
    const partes: Uint8Array[] = [];
    let total = 0;
    for (;;) {
        const { done, value } = await leitor.read();
        if (done) break;
        total += value.byteLength;
        if (total > teto) {
            await leitor.cancel().catch(() => undefined);
            return null;
        }
        partes.push(value);
    }
    const tudo = new Uint8Array(total);
    let i = 0;
    for (const p of partes) { tudo.set(p, i); i += p.byteLength; }
    return new TextDecoder().decode(tudo);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const uuidOuVazio = (v: unknown): string => {
    const t = texto(v).toLowerCase();
    return UUID.test(t) ? t : '';
};

export type Falha = { ok: false; status: 400 | 403 | 409 | 413 | 415; erro: string };

// ─── identidade do síndico (o banco decide; aqui só a forma) ─────────────────

function identidade(c: Record<string, unknown>): { token: string | null; clientId: string | null } | Falha {
    const token = texto(c.token) || null;
    const clientIdCru = texto(c.clientId).toLowerCase() || null;
    if (!token && !clientIdCru) return { ok: false, status: 400, erro: 'Informe o acesso do síndico (token ou clientId).' };
    if (!token && clientIdCru && !UUID.test(clientIdCru)) return { ok: false, status: 400, erro: 'clientId inválido.' };
    // Pelo link: o token vai para o banco e o clientId não (como o resto desta função).
    return { token, clientId: token ? null : clientIdCru };
}

// ─── publicar o PDF do edital (multipart, finalidade=edital) ─────────────────

export interface PedidoDeEdital {
    token: string | null;
    clientId: string | null;
    assembleiaId: string;
    /** doc_gen_documentos.id do edital emitido. */
    documentoId: string;
    /** Veio o PDF? Sem ele, só serve se o GED já tem o arquivo (republicar). */
    comArquivo: boolean;
}

export function validarPedidoDeEdital(
    campos: Record<string, unknown>, arquivo: { name: string; type: string; size: number } | null,
): { ok: true; pedido: PedidoDeEdital } | Falha {
    if (texto(campos.categoria).toUpperCase() !== CATEGORIA_EDITAL) {
        return { ok: false, status: 400, erro: 'Categoria inválida: o edital é publicado na categoria Edital.' };
    }
    const assembleiaId = uuidOuVazio(campos.assembleiaId);
    if (!assembleiaId) return { ok: false, status: 400, erro: 'Informe a assembleia (assembleiaId).' };
    const documentoId = uuidOuVazio(campos.documentoId);
    if (!documentoId) return { ok: false, status: 400, erro: 'Informe o edital (documentoId).' };
    const quem = identidade(campos);
    if ('ok' in quem) return quem;
    if (arquivo) {
        if (typeof arquivo.size !== 'number' || arquivo.size <= 0) return { ok: false, status: 400, erro: 'O PDF do edital veio vazio.' };
        if ((arquivo.type || '').toLowerCase() !== 'application/pdf') {
            return { ok: false, status: 415, erro: 'O edital é publicado em PDF.' };
        }
        if (arquivo.size > TAMANHO_MAXIMO_BYTES) {
            return { ok: false, status: 413, erro: `O PDF do edital passa do limite de ${TAMANHO_MAXIMO_BYTES / 1048576} MB.` };
        }
    }
    return { ok: true, pedido: { ...quem, assembleiaId, documentoId, comArquivo: !!arquivo } };
}

/** Os primeiros bytes são de um PDF (`%PDF-`)? O tipo declarado não basta. */
export function ehPdf(bytes: Uint8Array): boolean {
    return bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
}

type Linha = Record<string, unknown>;

/** O que a função usa do payload de `sindico_portal_edital_contexto` (E1). */
export interface ContextoDoEdital {
    organizacao?: { id?: unknown } | null;
    condominio?: { id?: unknown; name?: unknown; condominio_razao_social?: unknown } | null;
    assembleia?: { id?: unknown; empreendimento_id?: unknown; titulo?: unknown; status?: unknown } | null;
    modelo?: { id?: unknown; nome?: unknown; categoria_ged?: unknown } | null;
    edital?: Linha | null;
    fonte?: { id?: unknown; nome?: unknown; arquivos?: unknown } | null;
    /** E5 r1: quem emitiu o edital (evento EDITAL_EMITIDO), calculado pelo banco para a sessão. */
    emissao?: { papel?: unknown; por_voce?: unknown } | null;
    /** O síndico da sessão (o banco resolve). */
    sindico?: { clientId?: unknown; nome?: unknown } | null;
}

export interface EditalConferido {
    org: string;
    empreendimentoId: string;
    assembleiaId: string;
    documentoId: string;
    numero: string;
    /** Título da assembleia (o título da linha publicada). */
    titulo: string;
    nomeDoCondominio: string;
    categoriaGed: string;
    modeloNome: string;
    /** "Portal do Síndico — <nome>": a marca do GED e da validação pública. */
    publicadoPor: string;
}

/** A marca de quem publicou pelo portal (decisão "Só o dela, e marcado"). */
export const marcaDoPortal = (nome: unknown): string => {
    const n = texto(nome);
    return n ? `Portal do Síndico — ${n}` : 'Portal do Síndico';
};

/**
 * Confere, no payload que o BANCO devolveu para a sessão de quem chamou, que o documento
 * pedido é o edital EMITIDO (numerado, não cancelado) desta assembleia, na organização que
 * opera o condomínio e no condomínio da assembleia. A org devolvida é a do banco.
 */
export function conferirEditalDoContexto(c: ContextoDoEdital, pedido: Pick<PedidoDeEdital, 'assembleiaId' | 'documentoId'>): { ok: true; edital: EditalConferido } | Falha {
    const e = c.edital ?? null;
    const org = uuidOuVazio(c.organizacao?.id);
    const condominio = uuidOuVazio(c.condominio?.id);
    if (!org || !condominio || uuidOuVazio(c.assembleia?.id) !== pedido.assembleiaId) {
        return { ok: false, status: 403, erro: 'Assembleia fora do seu condomínio.' };
    }
    if (uuidOuVazio(c.assembleia?.empreendimento_id) !== condominio) {
        return { ok: false, status: 403, erro: 'Assembleia fora do seu condomínio.' };
    }
    if (!e || uuidOuVazio(e.id) !== pedido.documentoId) {
        return { ok: false, status: 409, erro: 'Este não é mais o edital da assembleia (foi cancelado ou trocado): recarregue a tela.' };
    }
    const status = texto(e.status);
    const numero = texto(e.numero);
    if (e.tipo_documental !== 'EDITAL_ASSEMBLEIA' || status === 'RASCUNHO' || status === 'CANCELADO' || !status || !numero) {
        return { ok: false, status: 409, erro: 'Emita o edital antes de publicá-lo.' };
    }
    if (uuidOuVazio(e.assembleia_id) !== pedido.assembleiaId || uuidOuVazio(e.empreendimento_id) !== condominio
        || uuidOuVazio(e.organization_id) !== org) {
        return { ok: false, status: 409, erro: 'O edital não é desta assembleia, deste condomínio ou da organização que o opera.' };
    }
    // "Só o dela": o síndico só publica o edital que ELE emitiu pelo portal (o banco diz, pelo evento).
    if (c.emissao?.por_voce !== true) {
        return {
            ok: false, status: 409,
            erro: c.emissao?.papel === 'SINDICO'
                ? 'Este edital foi emitido por outro síndico: o PDF dele é publicado pela administradora, no app.'
                : 'Este edital foi emitido pela administradora: só ela publica o PDF dele, pelo app.',
        };
    }
    const categoriaGed = texto(c.modelo?.categoria_ged);
    if (!categoriaGed) return { ok: false, status: 409, erro: 'O modelo do edital não foi encontrado: peça à administradora que confira o modelo.' };
    return {
        ok: true,
        edital: {
            org, empreendimentoId: condominio, assembleiaId: pedido.assembleiaId, documentoId: pedido.documentoId, numero,
            titulo: texto(c.assembleia?.titulo),
            nomeDoCondominio: nomeDoCondominioNosDocumentos(texto(c.condominio?.condominio_razao_social), texto(c.condominio?.name)),
            categoriaGed,
            modeloNome: texto(c.modelo?.nome),
            publicadoPor: marcaDoPortal(c.sindico?.nome),
        },
    };
}

/**
 * A linha do documento relida pela service_role continua igual ao que foi conferido (entre a
 * RPC e a escrita ninguém trocou o edital)? `null` = segue; senão, a falha.
 */
export function conferirLinhaDoDocumento(l: Linha | null, e: EditalConferido): Falha | null {
    if (!l) return { ok: false, status: 409, erro: 'Edital não encontrado: recarregue a tela.' };
    const status = texto(l.status);
    if (uuidOuVazio(l.id) !== e.documentoId || l.tipo_documental !== 'EDITAL_ASSEMBLEIA'
        || uuidOuVazio(l.organization_id) !== e.org || uuidOuVazio(l.empreendimento_id) !== e.empreendimentoId
        || uuidOuVazio(l.assembleia_id) !== e.assembleiaId || texto(l.numero) !== e.numero
        || status === 'RASCUNHO' || status === 'CANCELADO') {
        return { ok: false, status: 409, erro: 'O edital mudou enquanto era publicado (cancelado ou trocado): recarregue a tela.' };
    }
    return null;
}

// ─── cópias das regras do app (o teste confere que batem) ────────────────────

/** = utils/condominioIdentidade.ts › nomeDoCondominioNosDocumentos. */
export function nomeDoCondominioNosDocumentos(razaoSocial?: string | null, name?: string | null): string {
    const razao = (razaoSocial || '').trim();
    return razao || (name || '');
}

/** = services/docGen/emissao.ts › caminhoDaPastaDoEdital. */
export function caminhoDaPastaDoEdital(condominio: string | null | undefined, ano: string): string[] {
    return ['Condomínios', (condominio ?? '').trim() || 'Sem nome', 'Editais', ano];
}

/** = services/docGen/gedPastas.ts › anoDe (a emissão grava data_documento; sem ela, o ano de agora). */
export const anoDe = (data: string | null | undefined, agora: Date = new Date()): string =>
    (data ?? '').slice(0, 4) || String(agora.getFullYear());

/** = services/docGen/emissao.ts › nomeDoArquivo ("ED-001/2026" → "ED-001-2026.pdf"). */
export function nomeDoArquivo(numero: string): string {
    const base = numero.trim().replace(/[\\/:*?"<>|\s]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
    return `${base || 'oficio'}.pdf`;
}

/** = services/docGen/envio.ts › urlDeValidacao. */
export function urlDeValidacao(documentoId: string, origem: string): string {
    return `${origem.replace(/\/+$/, '')}/publico/validar-documento/${documentoId}`;
}

/**
 * Origem do app para o endereço de validação gravado nos metadados do GED: a FIXA da função
 * (`FRONTEND_URL`, a mesma das outras funções que montam link do app) — nunca o `Origin` do
 * pedido. Só https (ou http do localhost); sem barra no fim; o resto → '' (sem endereço).
 */
export function origemDoApp(frontendUrl: string | null | undefined): string {
    const o = texto(frontendUrl).replace(/\/+$/, '');
    return /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(o) ? o : '';
}

/** `{org}/{doc}/{versao}_{arquivo}` — o caminho de `uploadNewDocument`, só com o que o servidor conferiu. */
export function caminhoNoGed(org: string, gedDocumentoId: string, versaoId: string, arquivo: string): string {
    if (!UUID.test(org) || !UUID.test(gedDocumentoId) || !UUID.test(versaoId)) {
        throw new Error('caminhoNoGed: org, documento e versão têm de ser UUID.');
    }
    return `${org}/${gedDocumentoId}/${versaoId}_${arquivo.replace(/[\\/]/g, '-')}`;
}

/** Caminho do PDF nos documentos do condomínio (o mesmo de `uploadDocumento`). */
export const caminhoDaPublicacao = (e: Pick<EditalConferido, 'org' | 'empreendimentoId'>, id: string): string =>
    caminhoDoDocumento(e.org, e.empreendimentoId, id, 'edital.pdf');

/** O registro do GED (opura_documents) e os metadados — os mesmos do gestor. */
export function registroNoGed(p: {
    edital: EditalConferido;
    documento: Linha;
    pastaId: string;
    email: string;
    validacao: string | null;
}): Record<string, unknown> {
    const d = p.documento;
    const dest = (d.destinatario_snapshot ?? null) as { razao_social?: string } | null;
    const signatarios = Array.isArray(d.signatarios) ? (d.signatarios as { nome?: string }[]) : [];
    return {
        organization_id: p.edital.org,
        nome: `${PERFIL_DO_EDITAL.nome} ${p.edital.numero}`,
        criado_por: p.email || 'sistema',
        descricao: texto(d.assunto) || null,
        categoria: p.edital.categoriaGed,
        tipo_documento: PERFIL_DO_EDITAL.tipoDocumento,
        status: 'ativo',
        data_emissao: texto(d.data_documento) || null,
        alerta_dias_antecedencia: 30,
        tags: [PERFIL_DO_EDITAL.etiqueta, p.edital.numero, 'portal-do-sindico'],
        folder_id: p.pastaId,
        metadados: {
            tipo: 'EDITAL_ASSEMBLEIA',
            doc_gen_documento_id: p.edital.documentoId,
            numero: p.edital.numero,
            assunto: texto(d.assunto) || null,
            data: texto(d.data_documento) || null,
            destinatario: dest?.razao_social ?? null,
            destinatario_tipo: dest ? 'Destinatário manual' : null,
            modelo: p.edital.modeloNome || null,
            modelo_versao: d.modelo_versao ?? null,
            departamento: null,
            emitido_por: d.emitido_por ?? null,
            emitido_em: d.emitido_em ?? null,
            signatarios: signatarios.map(s => s.nome ?? ''),
            assinado_eletronicamente: [],
            validacao: p.validacao,
            anexos_no_pdf: d.anexos_no_pdf === true,
            formato: FORMATO_PDF,
            assembleia_id: p.edital.assembleiaId,
            // "Só o dela, e marcado": quem publicou pelo portal — a validação pública mostra.
            publicado_pelo_portal_do_sindico: true,
            publicado_por: p.edital.publicadoPor,
        },
    };
}

/** A linha EDITAL nos documentos do condomínio (a mesma do gestor: título, descrição, visível no portal). */
export function linhaDaPublicacao(p: {
    edital: EditalConferido; documento: Linha; caminho: string; tamanho: number;
}): Record<string, unknown> {
    return {
        empreendimento_id: p.edital.empreendimentoId,
        organization_id: p.edital.org,
        titulo: `Edital ${p.edital.numero} — ${p.edital.titulo}`.slice(0, 300),
        categoria: CATEGORIA_EDITAL,
        descricao: texto(p.documento.assunto) || null,
        url: null,
        storage_path: p.caminho,
        file_name: nomeDoArquivo(p.edital.numero),
        mime_type: 'application/pdf',
        file_size: p.tamanho,
        visivel_portal: true,
        doc_gen_documento_id: p.edital.documentoId,
    };
}

/** Erro do PostgREST de violação de unicidade (o índice "um PDF por edital"). */
export const ehUnicidade = (e: { code?: string } | null | undefined): boolean => e?.code === '23505';

// ─── fonte do modelo (JSON { acao: 'fonte_do_edital' }) ─────────────────────

export interface PedidoDeFonte { token: string | null; clientId: string | null; assembleiaId: string }

export function validarPedidoDeFonte(corpo: unknown): { ok: true; pedido: PedidoDeFonte } | Falha {
    const c = (corpo && typeof corpo === 'object' ? corpo : {}) as Record<string, unknown>;
    if (texto(c.acao) !== 'fonte_do_edital') return { ok: false, status: 400, erro: 'Ação inválida.' };
    const assembleiaId = uuidOuVazio(c.assembleiaId);
    if (!assembleiaId) return { ok: false, status: 400, erro: 'Informe a assembleia (assembleiaId).' };
    const quem = identidade(c);
    if ('ok' in quem) return quem;
    return { ok: true, pedido: { ...quem, assembleiaId } };
}

const VARIACOES = ['normal', 'bold', 'italics', 'bolditalics'];

/**
 * Os arquivos da fonte que o BANCO devolveu (a do modelo do edital, da organização que opera
 * o condomínio): cada caminho tem de ser `<org>/fontes/<id da fonte>/<variação>.<ttf|otf>` —
 * nada de outro lugar do bucket. Sem fonte = `[]` (o PDF sai em Roboto, como no app).
 */
export function caminhosDaFonte(org: string, fonte: ContextoDoEdital['fonte']): { ok: true; caminhos: [string, string][] } | Falha {
    if (!fonte) return { ok: true, caminhos: [] };
    const id = uuidOuVazio(fonte.id);
    const arquivos = fonte.arquivos && typeof fonte.arquivos === 'object' ? fonte.arquivos as Record<string, unknown> : null;
    if (!id || !UUID.test(org) || !arquivos) return { ok: false, status: 409, erro: 'A fonte do modelo do edital não pôde ser lida.' };
    const caminhos: [string, string][] = [];
    for (const [variacao, caminho] of Object.entries(arquivos)) {
        if (caminho == null || caminho === '') continue;
        // A variação é conferida ANTES de entrar na expressão (org e id já são UUID).
        if (!VARIACOES.includes(variacao) || typeof caminho !== 'string') {
            return { ok: false, status: 409, erro: 'A fonte do modelo do edital está fora do lugar esperado.' };
        }
        const esperado = new RegExp(`^${org}/fontes/${id}/${variacao}\\.(ttf|otf)$`, 'i');
        if (!esperado.test(caminho)) {
            return { ok: false, status: 409, erro: 'A fonte do modelo do edital está fora do lugar esperado.' };
        }
        caminhos.push([variacao, caminho]);
    }
    if (!caminhos.some(([v]) => v === 'normal')) return { ok: false, status: 409, erro: 'A fonte do modelo do edital está sem o arquivo Regular.' };
    return { ok: true, caminhos };
}
