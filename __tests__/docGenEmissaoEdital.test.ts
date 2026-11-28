import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * E4 — services/docGen/emissaoEdital.ts (o edital da assembleia pelo GESTOR).
 * Plano: docs/planos/2026-11-27-edital-assembleia-modelo.md (E4; ordem obrigatória da E1:
 * emitir → publicar o PDF com doc_gen_documento_id → vincular → convocar).
 *
 * O banco (RPCs, trava, numeração) tem a prova SQL própria (scripts/teste-edital-assembleia.sql).
 * Aqui se trava o contrato do TS:
 *   • organização = orgDoCondominio(empreendimento) (REGRA #5) — o modelo ativo é lido nela;
 *   • o rascunho criado pela síndica aparece igual (o edital é o documento NÃO cancelado da assembleia);
 *   • a exigência de aprovação é a do DOCUMENTO (#802), não a do modelo de agora;
 *   • gravar os dados: cria pela RPC se faltar, controle de versão, texto igual não grava;
 *   • emitir: campos vazios recusam ANTES do número; doc_gen_emitir → GED na pasta
 *     Condomínios/<condomínio>/Editais/<ano> → linha EDITAL (visível no portal,
 *     doc_gen_documento_id) → condominio_assembleia_vincular_edital, nessa ordem;
 *   • publicar de novo refaz só o que falta (sem número novo, sem 2º PDF).
 */

type Chamada = { tabela: string; ops: { op: string; args: unknown[] }[] };
type Resposta = { data: unknown; error: { code?: string; hint?: string; message: string } | null };

const m = vi.hoisted(() => ({
    rpcs: [] as { fn: string; args: Record<string, unknown> }[],
    chamadas: [] as Chamada[],
    ordem: [] as string[],
    respostaRpc: (_fn: string): Resposta => ({ data: null, error: null }),
    responder: (_c: Chamada): Resposta => ({ data: [], error: null }),
}));

vi.mock('../lib/supabase', () => {
    const construtor = (tabela: string) => {
        const chamada: Chamada = { tabela, ops: [] };
        m.chamadas.push(chamada);
        const b: Record<string, unknown> = {};
        for (const op of ['select', 'insert', 'update', 'delete', 'eq', 'neq', 'in', 'order', 'limit', 'single', 'maybeSingle']) {
            b[op] = (...args: unknown[]) => { chamada.ops.push({ op, args }); return b; };
        }
        b.then = (ok: (r: Resposta) => unknown, falha?: (e: unknown) => unknown) =>
            Promise.resolve(m.responder(chamada)).then(ok, falha);
        return b;
    };
    return {
        supabase: {
            rpc: async (fn: string, args: Record<string, unknown>) => { m.rpcs.push({ fn, args }); m.ordem.push(`rpc:${fn}`); return m.respostaRpc(fn); },
            from: construtor,
            auth: { getUser: async () => ({ data: { user: { email: 'gestora@alpa.com' } } }) },
        },
    };
});

const s = vi.hoisted(() => ({
    get: vi.fn(), salvar: vi.fn(), remove: vi.fn(), enviarParaAprovacao: vi.fn(), retirarDaAprovacao: vi.fn(), listAssinaturas: vi.fn(async () => []),
    modeloGet: vi.fn(), modeloList: vi.fn(), getById: vi.fn(), uploadDocumento: vi.fn(),
    montarContexto: vi.fn(), arquivar: vi.fn(), valoresDaNumeracao: vi.fn(async () => ({})), urlDoPdf: vi.fn(), cancelarOficio: vi.fn(),
}));

vi.mock('../services/docGenDocumentoService', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../services/docGenDocumentoService')>()),
    docGenDocumentoService: {
        get: s.get, salvar: s.salvar, remove: s.remove, enviarParaAprovacao: s.enviarParaAprovacao,
        retirarDaAprovacao: s.retirarDaAprovacao, listAssinaturas: s.listAssinaturas,
    },
}));
vi.mock('../services/docGenModeloService', () => ({ docGenModeloService: { get: s.modeloGet, list: s.modeloList } }));
vi.mock('../services/empreendimentoService', () => ({ empreendimentoService: { getById: s.getById } }));
vi.mock('../services/condominioComunicacaoService', () => ({ condominioComunicacaoService: { uploadDocumento: s.uploadDocumento } }));
vi.mock('../services/docGen/resolverContexto', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../services/docGen/resolverContexto')>()),
    montarContexto: s.montarContexto,
}));
vi.mock('../services/docGen/emissao', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../services/docGen/emissao')>()),
    arquivarNoGedComArquivo: s.arquivar, valoresDaNumeracao: s.valoresDaNumeracao, urlDoPdf: s.urlDoPdf, cancelarOficio: s.cancelarOficio,
}));

import {
    editalDaAssembleia, gravarDadosDoEdital, emitirEditalDaAssembleia, enviarEditalParaAprovacao, cancelarEditalDaAssembleia,
    excluirRascunhoDoEdital, comErroLegivel,
} from '../services/docGen/emissaoEdital';
import { ErroAssembleia } from '../services/condominioAssembleiaService';
import { modeloPadraoDoEdital } from '../services/docGen/modeloPadraoEdital';
import { contextoDeExemplo } from '../services/docGen/catalogoCampos';
import { hojeEmBrasilia } from '../utils/mandatoSindico';
import type { DocGenDocumento, DocGenModelo } from '../types/docGen';

// ─── fixture: Bella Vista com ORG PRÓPRIA do condomínio (org-condo) ───────────

const EMP = {
    id: 'emp1', organization_id: 'org-construtora', condominio_org_id: 'org-condo', name: 'Bella Vista', code: 'BV',
    condominio_razao_social: 'Condomínio Residencial Bella Vista', condominio_cnpj: null,
    sindico_client_id: 'cli-sindica', sindico_mandato_inicio: '2026-01-01', sindico_mandato_fim: '2027-12-31',
};
const MODELO: DocGenModelo = {
    ...modeloPadraoDoEdital('ativo'), id: 'm1', organization_id: 'org-condo', versao: 3,
    created_by: null, created_at: '2026-11-27T10:00:00Z', updated_at: '2026-11-27T10:00:00Z',
} as DocGenModelo;

const texto = (t: string) => ({ type: 'doc' as const, content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });
const PREENCHIDO = {
    convocante: texto('Maria Síndica'), qualificacao: texto('síndico(a) do condomínio'),
    entrega: texto('28/11/2026, pelo Portal do Cliente'), contato: texto('adm@alpa.com'),
};

function doc(over: Partial<DocGenDocumento> = {}): DocGenDocumento {
    return {
        id: 'd1', organization_id: 'org-condo', company_id: null, modelo_id: 'm1', modelo_versao: 3, tipo_documental: 'EDITAL_ASSEMBLEIA',
        status: 'RASCUNHO', numero: null, assunto: 'Convocação — Instalação', data_documento: null, cidade: null, department_id: null,
        destinatario_tipo: 'MANUAL', destinatario_id: null,
        destinatario_snapshot: { tipo: 'MANUAL', razao_social: 'Condôminos do Condomínio Residencial Bella Vista' },
        project_id: null, empreendimento_id: 'emp1', contract_id: null, client_id: null, supplier_id: null, assembleia_id: 'a1',
        valores: {}, conteudo: {}, signatarios: [], anexos: [], documento_relacionado_id: null, resposta_esperada_ate: null,
        anexos_no_pdf: false, versao: 1, ged_document_id: null, ged_version_id: null, emitido_por: null, emitido_em: null,
        approval_status: 'RASCUNHO', approval_chain: [], approval_required_levels: 1, exige_aprovacao: false, exige_assinatura: false,
        created_by: 'sindica@bellavista.com', created_at: '2026-11-28T10:00:00Z', updated_at: '2026-11-28T10:00:00Z',
        ...over,
    };
}

const ops = (c: Chamada) => c.ops.map(o => o.op);

/** Banco falso: assembleia a1 (rascunho), edital `docId` (ou nenhum), linha EDITAL publicada (ou não). */
function banco(o: { docId?: string | null; editalDocumentoId?: string | null; publicadoDe?: string | null; linhaEdital?: string | null;
    orgSemContato?: boolean; linhaDepois?: string | null } = {}) {
    let leiturasDaLinha = 0;
    m.responder = (c) => {
        if (c.tabela === 'condominio_assembleias') {
            return { data: { id: 'a1', status: 'RASCUNHO', titulo: 'Instalação', empreendimento_id: 'emp1',
                edital_documento_id: o.editalDocumentoId ?? null }, error: null };
        }
        if (c.tabela === 'doc_gen_documentos') return { data: o.docId ? [{ id: o.docId }] : [], error: null };
        if (c.tabela === 'organizations') {
            return { data: o.orgSemContato ? { id: 'org-condo', name: 'Condomínio Bella Vista (operação)', email: null, phone: null }
                : { id: 'org-condo', name: 'Condomínio Bella Vista (operação)', email: 'adm@alpa.com', phone: '11940000000' }, error: null };
        }
        if (c.tabela === 'clients') return { data: { name: 'Maria Síndica', email: 'maria@bellavista.com', phone: '35999055003' }, error: null };
        if (c.tabela === 'condominio_documentos') {
            if (c.ops.some(x => x.op === 'maybeSingle')) {
                return { data: o.editalDocumentoId ? { id: o.editalDocumentoId, doc_gen_documento_id: o.publicadoDe ?? null } : null, error: null };
            }
            leiturasDaLinha += 1;
            const linha = leiturasDaLinha > 1 && o.linhaDepois ? o.linhaDepois : o.linhaEdital;
            return { data: linha ? [{ id: linha }] : [], error: null };
        }
        return { data: [], error: null };
    };
}

beforeEach(() => {
    vi.clearAllMocks();
    m.rpcs = []; m.chamadas = []; m.ordem = [];
    m.respostaRpc = () => ({ data: null, error: null });
    s.getById.mockResolvedValue(EMP);
    s.modeloGet.mockResolvedValue(MODELO);
    s.modeloList.mockResolvedValue([MODELO]);
    s.listAssinaturas.mockResolvedValue([]);
    // O contexto real do edital é provado em docGenContextoEdital.test.ts; aqui, o de exemplo.
    s.montarContexto.mockImplementation(async () => contextoDeExemplo());
    s.valoresDaNumeracao.mockResolvedValue({});
});

describe('editalDaAssembleia — situação e sugestões', () => {
    it('sem edital: lê o modelo ATIVO na org do condomínio (orgDoCondominio), estado A_CRIAR, 4 campos com sugestões', async () => {
        banco();
        const e = await editalDaAssembleia('a1');
        expect(s.modeloList).toHaveBeenCalledWith('org-condo', { tipo: 'EDITAL_ASSEMBLEIA', status: 'ativo' });
        expect(e.estado).toBe('A_CRIAR');
        expect(e.documentoId).toBeNull();
        expect(e.campos.map(c => c.nome)).toEqual(['convocante', 'qualificacao', 'entrega', 'contato']);
        const sug = Object.fromEntries(e.campos.map(c => [c.nome, c.sugestao]));
        // Síndica com mandato vigente: ela convoca; o contato é o da org que opera o condomínio.
        expect(sug.convocante).toBe('Maria Síndica');
        expect(sug.qualificacao).toBe('síndico(a) do condomínio');
        // Telefone formatado (formatarTelefoneBR): '11940000000' → '(11) 94000-0000'.
        expect(sug.contato).toBe('(11) 94000-0000 · adm@alpa.com');
        expect(sug.entrega.startsWith(hojeEmBrasilia().split('-').reverse().join('/'))).toBe(true);
        // A organização lida é a do condomínio, nunca a do empreendimento.
        const org = m.chamadas.find(c => c.tabela === 'organizations')!;
        expect(org.ops).toContainEqual({ op: 'eq', args: ['id', 'org-condo'] });
        // Os 4 campos ainda vazios no rascunho virtual: pendências bloqueantes campo:*.
        expect(e.pendencias.filter(p => p.chave.startsWith('campo:')).map(p => p.chave))
            .toEqual(['campo:convocante', 'campo:qualificacao', 'campo:entrega', 'campo:contato']);
    });

    it('sem modelo ativo: SEM_MODELO (e nenhum campo)', async () => {
        banco();
        s.modeloList.mockResolvedValue([]);
        const e = await editalDaAssembleia('a1');
        expect(e.estado).toBe('SEM_MODELO');
        expect(e.campos).toEqual([]);
    });

    it('o rascunho criado pela síndica aparece para o gestor (o edital é o documento não cancelado da assembleia)', async () => {
        banco({ docId: 'd1' });
        s.get.mockResolvedValue(doc({ conteudo: PREENCHIDO, versao: 4 }));
        const e = await editalDaAssembleia('a1');
        const q = m.chamadas.find(c => c.tabela === 'doc_gen_documentos')!;
        expect(q.ops).toContainEqual({ op: 'eq', args: ['assembleia_id', 'a1'] });
        expect(q.ops).toContainEqual({ op: 'neq', args: ['status', 'CANCELADO'] });
        // Sem filtro de autoria nem de organização: a RLS e o vínculo decidem.
        expect(q.ops.some(o => o.op === 'eq' && ['created_by', 'organization_id'].includes(String(o.args[0])))).toBe(false);
        expect(e.estado).toBe('RASCUNHO');
        expect(e.versao).toBe(4);
        expect(e.campos.find(c => c.nome === 'convocante')!.texto).toBe('Maria Síndica');
        expect(e.pendencias.filter(p => p.chave.startsWith('campo:'))).toEqual([]);
        // O modelo é o DO DOCUMENTO.
        expect(s.modeloGet).toHaveBeenCalledWith('m1');
    });

    it('a exigência de aprovação é a guardada no DOCUMENTO (#802), não a do modelo de agora', async () => {
        banco({ docId: 'd1' });
        s.get.mockResolvedValue(doc({ exige_aprovacao: true }));
        expect((await editalDaAssembleia('a1')).exigeAprovacao).toBe(true);
        s.get.mockResolvedValue(doc({ exige_aprovacao: false }));
        s.modeloGet.mockResolvedValue({ ...MODELO, exige_aprovacao: true });
        expect((await editalDaAssembleia('a1')).exigeAprovacao).toBe(false);
    });

    it('em aprovação e aprovado viram estados próprios; emitido diz se o PDF publicado é o DESTE edital', async () => {
        banco({ docId: 'd1' });
        s.get.mockResolvedValue(doc({ approval_status: 'PENDENTE' }));
        expect((await editalDaAssembleia('a1')).estado).toBe('EM_APROVACAO');
        s.get.mockResolvedValue(doc({ approval_status: 'APROVADO' }));
        expect((await editalDaAssembleia('a1')).estado).toBe('APROVADO');

        const emitido = doc({ status: 'EMITIDO', numero: 'ED-001/2026', emitido_em: '2026-11-28T15:00:00Z', ged_document_id: 'g1' });
        s.get.mockResolvedValue(emitido);
        banco({ docId: 'd1', editalDocumentoId: 'cd1', publicadoDe: 'd1' });
        let e = await editalDaAssembleia('a1');
        expect(e).toMatchObject({ estado: 'EMITIDO', numero: 'ED-001/2026', publicado: true, arquivadoNoGed: true });
        // O PDF ligado é de OUTRO edital (um cancelado): não está publicado.
        banco({ docId: 'd1', editalDocumentoId: 'cd1', publicadoDe: 'd-velho' });
        e = await editalDaAssembleia('a1');
        expect(e.publicado).toBe(false);
        // Emitido não consulta o contexto (nada a validar).
        s.montarContexto.mockClear();
        await editalDaAssembleia('a1');
        expect(s.montarContexto).not.toHaveBeenCalled();
    });
});

describe('gravarDadosDoEdital — a caixa "Dados do edital"', () => {
    it('sem rascunho: cria pela RPC (gestor) e grava os 4 campos como texto, com a versão de então', async () => {
        banco();
        m.respostaRpc = (fn) => (fn === 'condominio_assembleia_edital_criar' ? { data: { id: 'd1' }, error: null } : { data: null, error: null });
        s.get.mockResolvedValue(doc());
        s.salvar.mockResolvedValue(doc({ versao: 2 }));
        await gravarDadosDoEdital('a1', {
            convocante: 'Maria Síndica', qualificacao: 'síndico(a) do condomínio', entrega: 'hoje,\npelo portal', contato: 'adm@alpa.com',
        }, null);
        expect(m.rpcs).toEqual([{ fn: 'condominio_assembleia_edital_criar', args: { p_assembleia: 'a1' } }]);
        expect(s.salvar).toHaveBeenCalledTimes(1);
        const [atual, rascunho] = s.salvar.mock.calls[0];
        expect(atual.versao).toBe(1);
        expect(rascunho.conteudo.convocante).toEqual(texto('Maria Síndica'));
        expect(rascunho.conteudo.entrega).toEqual({ type: 'doc', content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'hoje,' }] },
            { type: 'paragraph', content: [{ type: 'text', text: 'pelo portal' }] },
        ] });
        // O resto do rascunho é o gravado (tipo, assembleia, assunto, destinatário).
        expect(rascunho).toMatchObject({ tipo_documental: 'EDITAL_ASSEMBLEIA', assembleia_id: 'a1', assunto: 'Convocação — Instalação' });
    });

    it('versão diferente da lida (outra pessoa gravou) recusa com a frase da versão, sem gravar', async () => {
        banco({ docId: 'd1' });
        s.get.mockResolvedValue(doc({ versao: 7 }));
        const erro = await gravarDadosDoEdital('a1', { convocante: 'X' }, 6).catch(e => e);
        expect(erro).toBeInstanceOf(ErroAssembleia);
        expect(erro.hint).toBe('edital_versao_desatualizada');
        expect(erro.message).toMatch(/recarregue/i);
        // A tela leu "sem rascunho" e agora existe (a síndica criou): também recusa.
        expect((await gravarDadosDoEdital('a1', { convocante: 'X' }, null).catch(e => e)).hint).toBe('edital_versao_desatualizada');
        expect(s.salvar).not.toHaveBeenCalled();
        expect(m.rpcs).toEqual([]);
    });

    it('texto igual ao gravado não grava (a versão e a aprovação não andam); em aprovação e emitido recusam', async () => {
        banco({ docId: 'd1' });
        s.get.mockResolvedValue(doc({ conteudo: PREENCHIDO, versao: 3 }));
        await gravarDadosDoEdital('a1', { convocante: ' Maria Síndica ', contato: 'adm@alpa.com' }, 3);
        expect(s.salvar).not.toHaveBeenCalled();

        s.get.mockResolvedValue(doc({ approval_status: 'PENDENTE', versao: 3 }));
        expect((await gravarDadosDoEdital('a1', { convocante: 'Y' }, 3).catch(e => e)).hint).toBe('edital_em_aprovacao');
        s.get.mockResolvedValue(doc({ status: 'EMITIDO', numero: 'ED-001/2026', versao: 3 }));
        expect((await gravarDadosDoEdital('a1', { convocante: 'Y' }, 3).catch(e => e)).hint).toBe('edital_nao_editavel');
        expect(s.salvar).not.toHaveBeenCalled();
    });

    it('sem modelo e sem rascunho: recusa com a frase do sem_modelo', async () => {
        banco();
        s.modeloList.mockResolvedValue([]);
        const erro = await gravarDadosDoEdital('a1', { convocante: 'X' }, null).catch(e => e);
        expect(erro.hint).toBe('sem_modelo');
        expect(m.rpcs).toEqual([]);
    });
});

describe('emitirEditalDaAssembleia — número, GED, documentos do condomínio, vínculo', () => {
    it('campo livre vazio recusa ANTES do número (o banco não confere campo livre)', async () => {
        banco({ docId: 'd1' });
        s.get.mockResolvedValue(doc({ conteudo: { ...PREENCHIDO, contato: texto('') } }));
        await expect(emitirEditalDaAssembleia('a1', 1)).rejects.toThrow(/Preencha os dados do edital: Telefone e e-mail/);
        expect(m.rpcs).toEqual([]);
        expect(s.arquivar).not.toHaveBeenCalled();
    });

    it('modelo que exige aprovação e edital não aprovado: recusa antes do número', async () => {
        banco({ docId: 'd1' });
        s.get.mockResolvedValue(doc({ conteudo: PREENCHIDO, exige_aprovacao: true }));
        await expect(emitirEditalDaAssembleia('a1', 1)).rejects.toThrow(/exige aprovação/);
        expect(m.rpcs).toEqual([]);
    });

    it('caminho inteiro, na ordem: doc_gen_emitir (tipo do documento) → GED → linha EDITAL → vincular', async () => {
        banco({ docId: 'd1' });
        const emitido = doc({ conteudo: PREENCHIDO, status: 'EMITIDO', numero: 'ED-001/2026', data_documento: '2026-11-28',
            emitido_em: '2026-11-28T15:00:00Z' });
        s.get.mockResolvedValueOnce(doc({ conteudo: PREENCHIDO })).mockResolvedValue(emitido);
        s.valoresDaNumeracao.mockResolvedValue({ EMPREENDIMENTO: 'BV' });
        const pdf = new File([new Uint8Array([37, 80, 68, 70])], 'ED-001-2026.pdf', { type: 'application/pdf' });
        s.arquivar.mockImplementation(async () => { m.ordem.push('ged'); return { documento: { ...emitido, ged_document_id: 'g1' }, arquivo: pdf }; });
        s.uploadDocumento.mockImplementation(async () => { m.ordem.push('upload'); return { id: 'cd1' }; });

        await emitirEditalDaAssembleia('a1', 1);

        expect(m.ordem).toEqual(['rpc:doc_gen_emitir', 'ged', 'upload', 'rpc:condominio_assembleia_vincular_edital']);
        // p_versao = a versão que a tela viu (o banco confere de novo depois do lock — E4 r2).
        expect(m.rpcs[0]).toEqual({ fn: 'doc_gen_emitir', args: { p_documento_id: 'd1', p_values: { EMPREENDIMENTO: 'BV' }, p_versao: 1 } });
        // A máscara da numeração é a do TIPO do documento (o valoresDaNumeracao lê doc.tipo_documental).
        expect(s.valoresDaNumeracao.mock.calls[0][0]).toMatchObject({ tipo_documental: 'EDITAL_ASSEMBLEIA', organization_id: 'org-condo' });
        // GED: pasta Condomínios/<condomínio>/Editais/<ano>, com o modelo do edital.
        const [id, deps] = s.arquivar.mock.calls[0];
        expect(id).toBe('d1');
        // Decisão 28/11: o nome do condomínio nos documentos (razão social, senão o cadastro).
        expect(deps.caminhoNoGed).toEqual(['Condomínios', 'Condomínio Residencial Bella Vista', 'Editais', '2026']);
        expect(deps.modelo.id).toBe('m1');
        expect(deps.organization?.id).toBe('org-condo');
        // O MESMO PDF nos documentos do condomínio: EDITAL, visível no portal, ligado ao edital numerado.
        expect(s.uploadDocumento).toHaveBeenCalledWith(pdf, expect.objectContaining({
            empreendimento_id: 'emp1', organization_id: 'org-condo', categoria: 'EDITAL', visivel_portal: true,
            doc_gen_documento_id: 'd1', titulo: 'Edital ED-001/2026 — Instalação',
        }));
        expect(m.rpcs[1]).toEqual({ fn: 'condominio_assembleia_vincular_edital', args: { p_assembleia: 'a1', p_documento: 'cd1' } });
    });

    it('publicar de novo: já emitido e com a linha EDITAL, não numera nem sobe outro PDF — só vincula', async () => {
        banco({ docId: 'd1', linhaEdital: 'cd-existente' });
        const emitido = doc({ conteudo: PREENCHIDO, status: 'EMITIDO', numero: 'ED-002/2026', data_documento: '2026-11-28',
            emitido_em: '2026-11-28T15:00:00Z', ged_document_id: 'g1', ged_version_id: 'v1' });
        s.get.mockResolvedValue(emitido);
        s.arquivar.mockResolvedValue({ documento: emitido, arquivo: null });
        await emitirEditalDaAssembleia('a1', 1);
        expect(m.rpcs.map(r => r.fn)).toEqual(['condominio_assembleia_vincular_edital']);
        expect(m.rpcs[0].args).toEqual({ p_assembleia: 'a1', p_documento: 'cd-existente' });
        expect(s.uploadDocumento).not.toHaveBeenCalled();
    });

    it('já no GED mas sem a linha EDITAL: publica o PDF do GED (não gera outro)', async () => {
        banco({ docId: 'd1' });
        const emitido = doc({ conteudo: PREENCHIDO, status: 'EMITIDO', numero: 'ED-003/2026', data_documento: '2026-11-28',
            emitido_em: '2026-11-28T15:00:00Z', ged_document_id: 'g1', ged_version_id: 'v1' });
        s.get.mockResolvedValue(emitido);
        s.arquivar.mockResolvedValue({ documento: emitido, arquivo: null });
        s.urlDoPdf.mockResolvedValue('https://assinada/ged.pdf');
        s.uploadDocumento.mockResolvedValue({ id: 'cd9' });
        const fetchOriginal = globalThis.fetch;
        globalThis.fetch = vi.fn(async () => new Response(new Blob([new Uint8Array([1, 2, 3])]), { status: 200 })) as typeof fetch;
        try {
            await emitirEditalDaAssembleia('a1', 1);
        } finally {
            globalThis.fetch = fetchOriginal;
        }
        expect(s.urlDoPdf).toHaveBeenCalledWith(emitido, 'gestora@alpa.com');
        const [arquivo, payload] = s.uploadDocumento.mock.calls[0];
        expect((arquivo as File).type).toBe('application/pdf');
        expect((arquivo as File).name).toBe('ED-003-2026.pdf');
        expect(payload.doc_gen_documento_id).toBe('d1');
        expect(m.rpcs.at(-1)).toEqual({ fn: 'condominio_assembleia_vincular_edital', args: { p_assembleia: 'a1', p_documento: 'cd9' } });
    });

    it('erro do banco na emissão vem traduzido (ErroAssembleia) e nada segue', async () => {
        banco({ docId: 'd1' });
        s.get.mockResolvedValue(doc({ conteudo: PREENCHIDO }));
        m.respostaRpc = () => ({ data: null, error: { code: 'P0001', hint: 'edital_em_aprovacao', message: 'x' } });
        const erro = await emitirEditalDaAssembleia('a1', 1).catch(e => e);
        expect(erro).toBeInstanceOf(ErroAssembleia);
        expect(erro.message).toMatch(/em aprovação/);
        expect(s.arquivar).not.toHaveBeenCalled();
    });

    it('edital de outra organização (o condomínio mudou de operadora): recusa antes de numerar', async () => {
        banco({ docId: 'd1' });
        s.get.mockResolvedValue(doc({ conteudo: PREENCHIDO, organization_id: 'org-construtora' }));
        await expect(emitirEditalDaAssembleia('a1', 1)).rejects.toThrow(/não é da organização que opera o condomínio/);
        expect(m.rpcs).toEqual([]);
    });
});

describe('aprovação e cancelamento', () => {
    it('enviar para aprovação usa o rascunho GRAVADO; sem rascunho recusa', async () => {
        banco();
        await expect(enviarEditalParaAprovacao('a1')).rejects.toThrow(/Grave os dados do edital/);
        banco({ docId: 'd1' });
        const d = doc({ conteudo: PREENCHIDO });
        s.get.mockResolvedValue(d);
        s.enviarParaAprovacao.mockResolvedValue({ ...d, approval_status: 'PENDENTE' });
        const e = await enviarEditalParaAprovacao('a1');
        expect(s.enviarParaAprovacao).toHaveBeenCalledWith(d);
        expect(e.estado).toBe('EM_APROVACAO');
    });

    it('cancelar só o emitido, pela tramitação de sempre (cancelarOficio: GED marcado, nada apagado)', async () => {
        banco({ docId: 'd1' });
        s.get.mockResolvedValue(doc());
        await expect(cancelarEditalDaAssembleia('a1', 'mudar a data')).rejects.toThrow(/Só o edital emitido/);
        const emitido = doc({ status: 'EMITIDO', numero: 'ED-001/2026' });
        s.get.mockResolvedValue(emitido);
        await cancelarEditalDaAssembleia('a1', ' mudar a data ');
        expect(s.cancelarOficio).toHaveBeenCalledWith(emitido, 'mudar a data');
    });
});

describe('revisão E4 r1', () => {
    it('emitir recusa ANTES do número quando a versão mudou no meio (síndica ou pauta)', async () => {
        banco({ docId: 'd1' });
        s.get.mockResolvedValue(doc({ conteudo: PREENCHIDO, versao: 5 }));
        const erro = await emitirEditalDaAssembleia('a1', 4).catch(e => e);
        expect(erro).toBeInstanceOf(ErroAssembleia);
        expect(erro.hint).toBe('edital_versao_desatualizada');
        expect(m.rpcs).toEqual([]);
        expect(s.arquivar).not.toHaveBeenCalled();
        // Já emitido: publicar de novo não depende da versão (o texto está congelado).
        const emitido = doc({ conteudo: PREENCHIDO, status: 'EMITIDO', numero: 'ED-001/2026', versao: 5, ged_document_id: 'g1' });
        s.get.mockResolvedValue(emitido);
        banco({ docId: 'd1', linhaEdital: 'cd1' });
        s.arquivar.mockResolvedValue({ documento: emitido, arquivo: null });
        await emitirEditalDaAssembleia('a1', 4);
        expect(m.rpcs.map(r => r.fn)).toEqual(['condominio_assembleia_vincular_edital']);
    });

    it('dois publicando juntos: o 23505 do índice único relê a linha que o outro gravou', async () => {
        banco({ docId: 'd1', linhaEdital: null, linhaDepois: 'cd-do-outro' });
        const emitido = doc({ conteudo: PREENCHIDO, status: 'EMITIDO', numero: 'ED-001/2026', data_documento: '2026-11-28',
            emitido_em: '2026-11-28T15:00:00Z', ged_document_id: 'g1' });
        s.get.mockResolvedValue(emitido);
        s.arquivar.mockResolvedValue({ documento: emitido, arquivo: new File([new Uint8Array([1])], 'x.pdf', { type: 'application/pdf' }) });
        s.uploadDocumento.mockRejectedValue(new Error('Falha ao cadastrar o documento: duplicate key value violates unique constraint "condominio_documentos_um_pdf_por_edital"'));
        await emitirEditalDaAssembleia('a1', 1);
        expect(m.rpcs.at(-1)).toEqual({ fn: 'condominio_assembleia_vincular_edital', args: { p_assembleia: 'a1', p_documento: 'cd-do-outro' } });
    });

    it('upload que falha sem outra linha gravada: o erro sobe (nada vincula)', async () => {
        banco({ docId: 'd1' });
        const emitido = doc({ conteudo: PREENCHIDO, status: 'EMITIDO', numero: 'ED-001/2026', ged_document_id: 'g1' });
        s.get.mockResolvedValue(emitido);
        s.arquivar.mockResolvedValue({ documento: emitido, arquivo: new File([new Uint8Array([1])], 'x.pdf', { type: 'application/pdf' }) });
        s.uploadDocumento.mockRejectedValue(new Error('Falha ao enviar o arquivo: rede'));
        await expect(emitirEditalDaAssembleia('a1', 1)).rejects.toThrow('Falha ao enviar o arquivo: rede');
        expect(m.rpcs).toEqual([]);
    });

    it('contato: sem telefone e e-mail da org, o do síndico com mandato (formatado)', async () => {
        banco({ orgSemContato: true });
        const e = await editalDaAssembleia('a1');
        expect(e.campos.find(c => c.nome === 'contato')!.sugestao).toBe('(35) 99905-5003 · maria@bellavista.com');
    });

    it('síndico sem datas de mandato conta como vigente', async () => {
        banco();
        s.getById.mockResolvedValue({ ...EMP, sindico_mandato_inicio: null, sindico_mandato_fim: null });
        const e = await editalDaAssembleia('a1');
        expect(e.campos.find(c => c.nome === 'convocante')!.sugestao).toBe('Maria Síndica');
    });

    it('excluir rascunho: só rascunho fora de aprovação — o DELETE repete as duas condições no filtro', async () => {
        banco({ docId: 'd1' });
        s.get.mockResolvedValue(doc({ approval_status: 'PENDENTE' }));
        expect((await excluirRascunhoDoEdital('a1').catch(e => e)).hint).toBe('edital_em_aprovacao');
        s.get.mockResolvedValue(doc({ status: 'EMITIDO', numero: 'ED-001/2026' }));
        expect((await excluirRascunhoDoEdital('a1').catch(e => e)).hint).toBe('edital_nao_editavel');
        expect(m.chamadas.some(c => c.ops.some(o => o.op === 'delete'))).toBe(false);

        s.get.mockResolvedValue(doc());
        const responder = m.responder;
        m.responder = (c) => (c.ops.some(o => o.op === 'delete') ? { data: [{ id: 'd1' }], error: null } : responder(c));
        await excluirRascunhoDoEdital('a1');
        const del = m.chamadas.find(c => c.ops.some(o => o.op === 'delete'))!;
        expect(del.tabela).toBe('doc_gen_documentos');
        expect(del.ops).toEqual(expect.arrayContaining([
            { op: 'eq', args: ['id', 'd1'] }, { op: 'eq', args: ['status', 'RASCUNHO'] },
            { op: 'neq', args: ['approval_status', 'PENDENTE'] },
        ]));
        expect(s.remove).not.toHaveBeenCalled();
    });

    it('excluir: enviado para aprovação no meio (0 linhas apagadas) → recarregue', async () => {
        banco({ docId: 'd1' });
        s.get.mockResolvedValue(doc());
        const responder = m.responder;
        m.responder = (c) => (c.ops.some(o => o.op === 'delete') ? { data: [], error: null } : responder(c));
        await expect(excluirRascunhoDoEdital('a1'))
            .rejects.toThrow('O edital foi enviado para aprovação (ou emitido) enquanto você excluía: recarregue a tela.');
    });

    it('a frase do rascunho de outra organização aponta para o botão', async () => {
        banco({ docId: 'd1' });
        s.get.mockResolvedValue(doc({ conteudo: PREENCHIDO, organization_id: 'org-construtora' }));
        await expect(emitirEditalDaAssembleia('a1', 1)).rejects.toThrow('use "Excluir rascunho do edital" (seção Edital e ata)');
    });

    it('comErroLegivel: erro do PostgREST (objeto simples) vira ErroAssembleia com a frase', async () => {
        const e1 = await comErroLegivel(async () => { throw { code: '42501', message: 'permission denied for table x' }; }).catch(e => e);
        expect(e1).toBeInstanceOf(Error);
        expect(e1.message).toBe('Sem permissão neste condomínio.');
        const e2 = await comErroLegivel(async () => { throw { code: 'P0001', hint: 'edital_em_aprovacao', message: 'x' }; }).catch(e => e);
        expect(e2.message).toMatch(/em aprovação/);
        const e3 = await comErroLegivel(async () => { throw { code: 'XX', message: 'texto do banco' }; }).catch(e => e);
        expect(e3.message).toBe('texto do banco');
        const original = new Error('já é Error');
        expect(await comErroLegivel(async () => { throw original; }).catch(e => e)).toBe(original);
    });
});
