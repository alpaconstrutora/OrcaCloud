import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// emissao.ts (as regras que a função copia) puxa serviços que consultam ao carregar: cadeia inerte.
vi.mock('../lib/supabase', () => {
    const cadeia: Record<string, unknown> = {};
    for (const op of ['from', 'select', 'eq', 'in', 'order', 'limit', 'maybeSingle', 'single']) cadeia[op] = () => cadeia;
    cadeia.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: [], count: 0, error: null }).then(ok);
    return { supabase: cadeia };
});

import {
    BUCKET_FONTES, CATEGORIA_EDITAL, FORMATO_PDF, PERFIL_DO_EDITAL, anoDe, caminhoDaPastaDoEdital, caminhoDaPublicacao, caminhoNoGed,
    caminhosDaFonte, conferirEditalDoContexto, conferirLinhaDoDocumento, ehPdf, ehUnicidade, linhaDaPublicacao, nomeDoArquivo,
    nomeDoCondominioNosDocumentos, origemDoApp, recusaDoJson, lerAteTeto, registroNoGed, urlDeValidacao, validarPedidoDeEdital, validarPedidoDeFonte,
    TETO_DO_JSON_BYTES,
    type ContextoDoEdital, type EditalConferido,
} from '../supabase/functions/sindico-portal-documentos/regrasEdital';
import { BUCKET, TAMANHO_MAXIMO_BYTES } from '../supabase/functions/sindico-portal-documentos/regras';
import * as emissao from '../services/docGen/emissao';
import { PERFIL_PDFA } from '../services/docGen/pdf';
import { urlDeValidacao as urlDoApp } from '../services/docGen/envio';
import { anoDe as anoDoApp } from '../services/docGen/gedPastas';
import { nomeDoCondominioNosDocumentos as nomeDoApp } from '../utils/condominioIdentidade';

// Edge `sindico-portal-documentos` — o EDITAL pelo síndico (E5 de
// docs/planos/2026-11-27-edital-assembleia-modelo.md). A autorização é do banco (a RPC do
// contexto com a credencial de quem chamou); aqui, a forma do pedido, a conferência do edital
// no payload do banco e as cópias das regras do app (pasta, perfil, nome do arquivo).

const ORG = '3f2a1c4e-9b7d-4e21-8a55-0c1d2e3f4a5b';
const EMP = '11111111-2222-4333-8444-555555555555';
const ASS = '22222222-3333-4444-8555-666666666666';
const DOC = '99999999-8888-4777-8666-555555555555';
const FONTE = '44444444-5555-4666-8777-888888888888';
const pdf = { name: 'edital.pdf', type: 'application/pdf', size: 2048 };

const contexto = (over: Partial<ContextoDoEdital> = {}, edital: Record<string, unknown> = {}): ContextoDoEdital => ({
    organizacao: { id: ORG },
    condominio: { id: EMP, name: 'Bella Vista', condominio_razao_social: 'Condomínio Bella Vista' },
    assembleia: { id: ASS, empreendimento_id: EMP, titulo: 'Instalação', status: 'RASCUNHO' },
    modelo: { id: 'm1', nome: 'Edital de assembleia', categoria_ged: 'administrativo' },
    sindico: { clientId: 'cli', nome: 'Sara Souza' },
    emissao: { papel: 'SINDICO', por_voce: true },
    edital: {
        id: DOC, tipo_documental: 'EDITAL_ASSEMBLEIA', status: 'EMITIDO', numero: 'ED-001/2026', organization_id: ORG,
        empreendimento_id: EMP, assembleia_id: ASS, ...edital,
    },
    ...over,
});
const pedido = { assembleiaId: ASS, documentoId: DOC };

describe('validarPedidoDeEdital', () => {
    const campos = { token: 'tok', categoria: 'edital', assembleiaId: ASS.toUpperCase(), documentoId: DOC };

    it('categoria EDITAL, assembleia e documento UUID; pelo link o clientId não vai', () => {
        const r = validarPedidoDeEdital({ ...campos, clientId: EMP }, pdf);
        expect(r).toEqual({ ok: true, pedido: { token: 'tok', clientId: null, assembleiaId: ASS, documentoId: DOC, comArquivo: true } });
        expect(validarPedidoDeEdital(campos, null)).toMatchObject({ ok: true, pedido: { comArquivo: false } });
    });

    it('recusa categoria, ids, identidade e arquivo fora da forma', () => {
        expect(validarPedidoDeEdital({ ...campos, categoria: 'ATA' }, pdf)).toMatchObject({ ok: false, status: 400 });
        expect(validarPedidoDeEdital({ ...campos, assembleiaId: 'x' }, pdf)).toMatchObject({ ok: false, status: 400 });
        expect(validarPedidoDeEdital({ ...campos, documentoId: '../a' }, pdf)).toMatchObject({ ok: false, status: 400 });
        expect(validarPedidoDeEdital({ ...campos, token: '' }, pdf)).toMatchObject({ ok: false, status: 400 });
        expect(validarPedidoDeEdital({ ...campos, token: '', clientId: 'nao-uuid' }, pdf)).toMatchObject({ ok: false, status: 400 });
        expect(validarPedidoDeEdital(campos, { ...pdf, type: 'image/png' })).toMatchObject({ ok: false, status: 415 });
        expect(validarPedidoDeEdital(campos, { ...pdf, size: 0 })).toMatchObject({ ok: false, status: 400 });
        expect(validarPedidoDeEdital(campos, { ...pdf, size: TAMANHO_MAXIMO_BYTES + 1 })).toMatchObject({ ok: false, status: 413 });
    });

    it('ehPdf confere os bytes (%PDF-), não o tipo declarado', () => {
        expect(ehPdf(new TextEncoder().encode('%PDF-1.7\n'))).toBe(true);
        expect(ehPdf(new TextEncoder().encode('<html>'))).toBe(false);
        expect(ehPdf(new Uint8Array([0x25, 0x50]))).toBe(false);
    });
});

describe('conferirEditalDoContexto — o edital EMITIDO desta assembleia, org do banco', () => {
    it('ok: org, condomínio, número, título e nome do condomínio nos documentos (razão social)', () => {
        expect(conferirEditalDoContexto(contexto(), pedido)).toEqual({ ok: true, edital: {
            org: ORG, empreendimentoId: EMP, assembleiaId: ASS, documentoId: DOC, numero: 'ED-001/2026', titulo: 'Instalação',
            nomeDoCondominio: 'Condomínio Bella Vista', categoriaGed: 'administrativo', modeloNome: 'Edital de assembleia',
            publicadoPor: 'Portal do Síndico — Sara Souza',
        } });
        const semRazao = contexto({ condominio: { id: EMP, name: 'Bella Vista', condominio_razao_social: null } });
        expect(conferirEditalDoContexto(semRazao, pedido)).toMatchObject({ ok: true, edital: { nomeDoCondominio: 'Bella Vista' } });
    });

    it.each([
        ['outro documento (cancelado e emitido outro)', contexto({}, { id: ORG }), 409],
        ['sem edital', contexto({ edital: null }), 409],
        ['rascunho', contexto({}, { status: 'RASCUNHO', numero: null }), 409],
        ['cancelado', contexto({}, { status: 'CANCELADO' }), 409],
        ['sem número', contexto({}, { numero: '' }), 409],
        ['ofício', contexto({}, { tipo_documental: 'OFICIO' }), 409],
        ['de outra organização', contexto({}, { organization_id: EMP }), 409],
        ['de outro condomínio', contexto({}, { empreendimento_id: ORG }), 409],
        ['de outra assembleia', contexto({}, { assembleia_id: DOC }), 409],
        ['assembleia de outro condomínio', contexto({ assembleia: { id: ASS, empreendimento_id: ORG } }), 403],
        ['outra assembleia no payload', contexto({ assembleia: { id: DOC, empreendimento_id: EMP } }), 403],
        ['sem organização', contexto({ organizacao: null }), 403],
        ['modelo sem categoria do GED', contexto({ modelo: { id: 'm1', categoria_ged: null } }), 409],
        ['emitido pela administradora', contexto({ emissao: { papel: 'GESTOR', por_voce: false } }), 409],
        ['emitido por outro síndico', contexto({ emissao: { papel: 'SINDICO', por_voce: false } }), 409],
        ['sem a emissão no contexto', contexto({ emissao: null }), 409],
        ['por_voce que não é booleano', contexto({ emissao: { papel: 'SINDICO', por_voce: 'true' } }), 409],
    ])('recusa %s', (_n, c, status) => {
        expect(conferirEditalDoContexto(c, pedido)).toMatchObject({ ok: false, status });
    });

    it('"Só o dela": a frase diz quem publica o edital da administradora (e o de outro síndico)', () => {
        expect(conferirEditalDoContexto(contexto({ emissao: { papel: 'GESTOR', por_voce: false } }), pedido))
            .toMatchObject({ erro: 'Este edital foi emitido pela administradora: só ela publica o PDF dele, pelo app.' });
        expect(conferirEditalDoContexto(contexto({ emissao: { papel: 'SINDICO', por_voce: false } }), pedido))
            .toMatchObject({ erro: /emitido por outro síndico/ });
    });

    it('a linha relida pela service_role tem de ser a mesma conferida', () => {
        const e = (conferirEditalDoContexto(contexto(), pedido) as { edital: EditalConferido }).edital;
        const linha = contexto().edital!;
        expect(conferirLinhaDoDocumento(linha, e)).toBeNull();
        expect(conferirLinhaDoDocumento(null, e)).toMatchObject({ status: 409 });
        expect(conferirLinhaDoDocumento({ ...linha, status: 'CANCELADO' }, e)).toMatchObject({ status: 409 });
        expect(conferirLinhaDoDocumento({ ...linha, organization_id: EMP }, e)).toMatchObject({ status: 409 });
        expect(conferirLinhaDoDocumento({ ...linha, numero: 'ED-002/2026' }, e)).toMatchObject({ status: 409 });
    });
});

describe('o mesmo arquivamento do gestor (cópias conferidas contra o app)', () => {
    const e = (conferirEditalDoContexto(contexto(), pedido) as { edital: EditalConferido }).edital;

    it('pasta, nome do arquivo, perfil, formato, ano, validação e nome do condomínio = os do app', () => {
        for (const [c, ano] of [['Condomínio Bella Vista', '2026'], ['', '2027'], [null, '2026']] as const) {
            expect(caminhoDaPastaDoEdital(c, ano)).toEqual(emissao.caminhoDaPastaDoEdital(c, ano));
        }
        for (const n of ['ED-001/2026', ' ED 7/2026 ', '']) expect(nomeDoArquivo(n)).toBe(emissao.nomeDoArquivo(n));
        expect(PERFIL_DO_EDITAL).toEqual(emissao.PERFIL_DO_ARQUIVO.EDITAL_ASSEMBLEIA);
        expect(FORMATO_PDF).toBe(PERFIL_PDFA);
        expect(anoDe('2026-11-28')).toBe(anoDoApp('2026-11-28'));
        expect(anoDe(null, new Date('2027-01-02T12:00:00Z'))).toBe('2027');
        expect(urlDeValidacao(DOC, 'https://app.exemplo/')).toBe(urlDoApp(DOC, 'https://app.exemplo/'));
        for (const [r, n] of [['  ', 'Bella'], ['Razão', 'Bella'], [null, null]] as const) {
            expect(nomeDoCondominioNosDocumentos(r, n)).toBe(nomeDoApp(r, n));
        }
    });

    it('registro do GED: org do banco, "Edital de assembleia", etiqueta, pasta, metadados do edital', () => {
        const r = registroNoGed({
            edital: e, pastaId: 'p1', email: 'sara@exemplo.com', validacao: urlDeValidacao(DOC, 'https://app.exemplo'),
            documento: { assunto: 'Convocação — Instalação', data_documento: '2026-11-28', modelo_versao: 3, emitido_por: 'sara@exemplo.com',
                emitido_em: '2026-11-28T15:00:00Z', destinatario_snapshot: { razao_social: 'Condôminos do Condomínio Bella Vista' }, signatarios: [] },
        });
        expect(r).toMatchObject({
            organization_id: ORG, nome: 'Edital ED-001/2026', criado_por: 'sara@exemplo.com', descricao: 'Convocação — Instalação',
            categoria: 'administrativo', tipo_documento: 'Edital de assembleia', status: 'ativo', data_emissao: '2026-11-28',
            tags: ['edital', 'ED-001/2026', 'portal-do-sindico'], folder_id: 'p1',
            metadados: { tipo: 'EDITAL_ASSEMBLEIA', doc_gen_documento_id: DOC, numero: 'ED-001/2026', assembleia_id: ASS,
                // Só informação no GED: a validação pública NÃO lê isto (E5 r2 — calcula do evento).
                publicado_por: 'Portal do Síndico — Sara Souza', publicado_pelo_portal_do_sindico: true,
                formato: 'PDF/A-2b', destinatario: 'Condôminos do Condomínio Bella Vista', modelo: 'Edital de assembleia',
                validacao: `https://app.exemplo/publico/validar-documento/${DOC}` },
        });
    });

    it('linha publicada: EDITAL, visível no portal, ligada ao edital, no caminho da org do banco', () => {
        const caminho = caminhoDaPublicacao(e, DOC);
        expect(caminho).toBe(`${ORG}/${EMP}/${DOC}.pdf`);
        expect(linhaDaPublicacao({ edital: e, documento: { assunto: 'Convocação — Instalação' }, caminho, tamanho: 10 })).toEqual({
            empreendimento_id: EMP, organization_id: ORG, titulo: 'Edital ED-001/2026 — Instalação', categoria: CATEGORIA_EDITAL,
            descricao: 'Convocação — Instalação', url: null, storage_path: caminho, file_name: 'ED-001-2026.pdf',
            mime_type: 'application/pdf', file_size: 10, visivel_portal: true, doc_gen_documento_id: DOC,
        });
        expect(BUCKET).toBe('condominio-documentos');
        expect(ehUnicidade({ code: '23505' })).toBe(true);
        expect(ehUnicidade({ code: '23514' })).toBe(false);
    });

    it('caminho no GED só com UUIDs conferidos; origem da validação = a FIXA (FRONTEND_URL), nunca o pedido', () => {
        expect(caminhoNoGed(ORG, DOC, EMP, 'ED-001-2026.pdf')).toBe(`${ORG}/${DOC}/${EMP}_ED-001-2026.pdf`);
        expect(() => caminhoNoGed('../x', DOC, EMP, 'a.pdf')).toThrow();
        expect(origemDoApp('https://app.opura.com.br/')).toBe('https://app.opura.com.br');
        expect(origemDoApp('http://localhost:5173')).toBe('http://localhost:5173');
        expect(origemDoApp('javascript:alert(1)')).toBe('');
        expect(origemDoApp('http://evil.invalid')).toBe('');
        expect(origemDoApp(undefined)).toBe('');
    });

    it('teto do JSON: 64 KB, pelo Content-Length ou pelo tamanho lido', () => {
        expect(TETO_DO_JSON_BYTES).toBe(65536);
        expect(recusaDoJson('65536')).toBeNull();
        expect(recusaDoJson('65537')).toMatchObject({ status: 413 });
        expect(recusaDoJson(70000)).toMatchObject({ status: 413 });
        expect(recusaDoJson(null)).toBeNull();
        expect(recusaDoJson('lixo')).toBeNull();
    });

    it('sem Content-Length: lê em stream e para ao passar de 64 KB (cancela o resto)', async () => {
        const pedacos = (n: number, tamanho: number) => {
            let enviados = 0;
            let cancelado = false;
            const stream = new ReadableStream<Uint8Array>({
                pull(c) {
                    if (enviados >= n) { c.close(); return; }
                    enviados += 1;
                    c.enqueue(new Uint8Array(tamanho).fill(0x61));
                },
                cancel() { cancelado = true; },
            });
            return { stream, lidos: () => enviados, cancelado: () => cancelado };
        };
        const pequeno = pedacos(4, 1000);
        expect(await lerAteTeto(pequeno.stream)).toBe('a'.repeat(4000));
        const grande = pedacos(1000, 16384);   // 16 MB anunciados
        expect(await lerAteTeto(grande.stream)).toBeNull();
        expect(grande.lidos()).toBeLessThanOrEqual(6);   // parou logo depois de 64 KB
        expect(grande.cancelado()).toBe(true);
        expect(await lerAteTeto(new Response('{"acao":"fonte_do_edital"}').body)).toBe('{"acao":"fonte_do_edital"}');
        expect(await lerAteTeto(null)).toBe('');
    });
});

describe('fonte do modelo (URLs assinadas)', () => {
    it('validarPedidoDeFonte', () => {
        expect(validarPedidoDeFonte({ acao: 'fonte_do_edital', token: 'tok', assembleiaId: ASS }))
            .toEqual({ ok: true, pedido: { token: 'tok', clientId: null, assembleiaId: ASS } });
        expect(validarPedidoDeFonte({ acao: 'remover', token: 'tok', assembleiaId: ASS })).toMatchObject({ ok: false, status: 400 });
        expect(validarPedidoDeFonte({ acao: 'fonte_do_edital', assembleiaId: ASS })).toMatchObject({ ok: false, status: 400 });
        expect(validarPedidoDeFonte(null)).toMatchObject({ ok: false });
    });

    it('só os arquivos da fonte do modelo, na pasta da org do banco; sem fonte = Roboto', () => {
        expect(caminhosDaFonte(ORG, null)).toEqual({ ok: true, caminhos: [] });
        const fonte = { id: FONTE, nome: 'Inter', arquivos: { normal: `${ORG}/fontes/${FONTE}/normal.ttf`, bold: `${ORG}/fontes/${FONTE}/bold.otf`, italics: null } };
        expect(caminhosDaFonte(ORG, fonte)).toEqual({ ok: true, caminhos: [['normal', fonte.arquivos.normal], ['bold', fonte.arquivos.bold]] });
        for (const ruim of [
            { normal: `${EMP}/fontes/${FONTE}/normal.ttf` },                    // outra org
            { normal: `${ORG}/fontes/${FONTE}/../../x/normal.ttf` },           // travessia
            { normal: `${ORG}/fontes/${FONTE}/bold.ttf` },                     // variação trocada
            { normal: `${ORG}/assinaturas/${FONTE}/normal.ttf` },              // outra pasta
            { normal: `${ORG}/fontes/${FONTE}/normal.ttf`, extra: 'x' },       // variação inexistente
            { normal: `${ORG}/fontes/${FONTE}/normal.ttf`, '.*': `${ORG}/fontes/${FONTE}/x.ttf` }, // variação que seria regex
            { bold: `${ORG}/fontes/${FONTE}/bold.ttf` },                       // sem Regular
        ]) {
            expect(caminhosDaFonte(ORG, { id: FONTE, nome: 'x', arquivos: ruim })).toMatchObject({ ok: false, status: 409 });
        }
        expect(BUCKET_FONTES).toBe('doc-gen-assets');
    });
});

describe('o portão do edital está no código (REGRA #7, pergunta 3)', () => {
    const dir = path.join(process.cwd(), 'supabase', 'functions', 'sindico-portal-documentos');
    const index = readFileSync(path.join(dir, 'index.ts'), 'utf8');
    const edital = readFileSync(path.join(dir, 'edital.ts'), 'utf8');
    const trecho = (nome: string) => edital.slice(edital.indexOf(`export async function ${nome}`));

    it('index: o edital só é alcançado DEPOIS de exigirUsuario; o Content-Length antes do formulário', () => {
        const usuario = index.indexOf('await exigirUsuario(req)');
        expect(usuario).toBeGreaterThan(0);
        expect(index.indexOf('await fonteDoEdital(req')).toBeGreaterThan(usuario);
        // JSON: o teto vem ANTES de ler o corpo (clone) e de qualquer ação.
        const teto = index.indexOf("recusaDoJson(req.headers.get('content-length'))");
        expect(teto).toBeGreaterThan(usuario);
        expect(index.indexOf('await lerAteTeto(req.clone().body)')).toBeGreaterThan(teto);
        expect(index).not.toMatch(/req\.clone\(\)\.(text|json)\(\)/);
        expect(index.indexOf('await fonteDoEdital(req')).toBeGreaterThan(teto);
        expect(index.indexOf('return await removerDocumento(req)')).toBeGreaterThan(teto);
        const publicar = index.indexOf('await publicarEdital(req, form, usuario.email)');
        expect(publicar).toBeGreaterThan(index.indexOf("recusaPeloTamanhoDoCorpo(req.headers.get('content-length'))"));
        expect(publicar).toBeGreaterThan(index.indexOf('await req.formData()'));
    });

    it('a RPC do contexto roda com a credencial de quem chamou', () => {
        expect(edital).toMatch(/comoChamador = createClient\(supabaseUrl, anonKey, \{\s*global: \{ headers: \{ Authorization: req\.headers\.get\('Authorization'\)/);
        expect(edital).toMatch(/comoChamador\.rpc\('sindico_portal_edital_contexto', \{\s*p_token: p\.token, p_client_id: p\.clientId, p_assembleia: p\.assembleiaId,/);
    });

    it('publicar: contexto do banco → conferência → service_role → relê o documento → escreve', () => {
        const t = trecho('publicarEdital');
        const ctx = t.indexOf('await contextoComoChamador(req, pedido)');
        const conf = t.indexOf('conferirEditalDoContexto(ctx.contexto, pedido)');
        const admin = t.indexOf('createClient(supabaseUrl, serviceRoleKey');
        const relida = t.indexOf('conferirLinhaDoDocumento(doc, e)');
        const upload = t.indexOf('.upload(');
        const insert = t.indexOf(".from('condominio_documentos')\n            .insert(");
        expect(ctx).toBeGreaterThan(0);
        expect(conf).toBeGreaterThan(ctx);
        expect(admin).toBeGreaterThan(conf);
        expect(relida).toBeGreaterThan(admin);
        expect(upload).toBeGreaterThan(relida);
        expect(insert).toBeGreaterThan(upload);
        // O GED também só depois da conferência; um PDF por edital (23505 relê); o arquivo órfão sai.
        expect(t.indexOf('await arquivarNoGed(')).toBeGreaterThan(relida);
        expect(t).toMatch(/if \(ehUnicidade\(erroLinha\)\)/);
        expect(t).toMatch(/\.remove\(\[caminho\]\)/);
    });

    it('fonte: contexto do banco ANTES da service_role; registro do GED condicional', () => {
        const t = trecho('fonteDoEdital');
        expect(t.indexOf('createClient(supabaseUrl, serviceRoleKey')).toBeGreaterThan(t.indexOf('await contextoComoChamador(req, v.pedido)'));
        expect(t.indexOf('caminhosDaFonte(org, ctx.contexto.fonte)')).toBeLessThan(t.indexOf('createSignedUrls'));
        expect(edital).toMatch(/\.eq\('id', e\.documentoId\)\.is\('ged_document_id', null\)/);
        // Erro na fonte é resposta tratada, não 500 sem corpo.
        expect(t).toMatch(/try \{\s*return await lerFonteDoEdital\(req, corpo\);\s*\} catch/);
    });

    it('a origem do endereço de validação é a fixa da função, nunca o Origin do pedido', () => {
        expect(edital).toMatch(/origemDoApp\(Deno\.env\.get\('FRONTEND_URL'\)\)/);
        expect(edital).not.toMatch(/headers\.get\('origin'\)/i);
    });
});
