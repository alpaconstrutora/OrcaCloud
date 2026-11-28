/**
 * E5 do edital (docs/planos/2026-11-27-edital-assembleia-modelo.md) — as portas do SÍNDICO
 * (`operacoesDoSindico.edital*` → services/docGen/editalDoSindico.ts), com os argumentos exatos
 * das RPCs da migration aplicar_20271127960000_edital_assembleia.sql:
 *   sindico_portal_edital_contexto(p_token, p_client_id, p_assembleia)
 *   sindico_portal_edital_criar(p_token, p_client_id, p_assembleia)
 *   sindico_portal_edital_salvar(p_token, p_client_id, p_documento, p_conteudo, p_versao)
 *   sindico_portal_edital_emitir(p_token, p_client_id, p_assembleia, p_versao)   ← a versão lida
 *   sindico_portal_edital_vincular(p_token, p_client_id, p_assembleia, p_documento)
 * e a Edge Function sindico-portal-documentos (publicar: FormData finalidade=edital; fonte: JSON).
 *
 * Trava também: nada lê tabela (portal = só RPC); só os campos EDITADOS vão para a porta; o
 * campo da administração fora da gramática vem travado e nunca é enviado; versão diferente
 * recusa ANTES de gravar/emitir; emitido no GED republica sem gerar outro PDF.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sb = vi.hoisted(() => ({
    rpc: vi.fn(),
    invoke: vi.fn(),
    from: vi.fn(() => { throw new Error('o síndico não lê tabela'); }),
}));
vi.mock('../lib/supabase', () => ({
    supabase: {
        rpc: sb.rpc,
        from: sb.from,
        functions: { invoke: sb.invoke },
        storage: { from: () => { throw new Error('o síndico não lê bucket'); } },
        auth: { getSession: async () => ({ data: { session: { user: { email: 'sara@exemplo.com' } } }, error: null }) },
    },
}));
const pdf = vi.hoisted(() => ({ previa: vi.fn(async () => new Blob(['%PDF-1.7 teste'], { type: 'application/pdf' })) }));
vi.mock('../services/docGen/previa', () => ({ previaDoDocumento: pdf.previa }));

import { operacoesDoSindico } from '../services/sindicoPortalService';
import { carregadorDeFonteDoSindico, camposParaGravar, editalDoPayload } from '../services/docGen/editalDoSindico';
import { ErroAssembleia } from '../services/condominioAssembleiaService';
import { MOTIVO_FORMATACAO_DA_ADMINISTRACAO } from '../services/docGen/campoLivreDoSindico';
import { CONTEUDO_PADRAO_EDITAL, LAYOUT_EDITAL } from '../services/docGen/modeloPadraoEdital';
import type { PayloadEditalDoSindico } from '../services/docGen/contextoAssembleia';
import type { DocTipTap } from '../types/docGen';

const QUEM = { p_token: 'tok', p_client_id: null };
const par = (t: string): DocTipTap => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });
const COM_LINK: DocTipTap = { type: 'doc', content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'Administradora', marks: [{ type: 'link', attrs: { href: 'https://x.invalid' } }] }] }] };

const MODELO = {
    id: 'm1', nome: 'Edital de assembleia', tipo_documental: 'EDITAL_ASSEMBLEIA', status: 'ativo', versao: 3,
    conteudo: CONTEUDO_PADRAO_EDITAL, layout: LAYOUT_EDITAL, campos_obrigatorios: [], categoria_ged: 'administrativo',
    exige_aprovacao: false, exige_assinatura: false,
};

function edital(over: Record<string, unknown> = {}) {
    return {
        id: 'd1', organization_id: 'org-condo', modelo_id: 'm1', modelo_versao: 3, tipo_documental: 'EDITAL_ASSEMBLEIA',
        status: 'RASCUNHO', numero: null, assunto: 'Convocação — Instalação', data_documento: null, cidade: null,
        department_id: null, destinatario_tipo: 'MANUAL', destinatario_id: null,
        destinatario_snapshot: { tipo: 'MANUAL', razao_social: 'Condôminos do Condomínio Bella Vista' },
        project_id: null, empreendimento_id: 'c1', contract_id: null, client_id: null, supplier_id: null, assembleia_id: 'a1',
        valores: {}, conteudo: {}, signatarios: [], anexos: [], documento_relacionado_id: null, resposta_esperada_ate: null,
        anexos_no_pdf: false, versao: 1, ged_document_id: null, ged_version_id: null, emitido_em: null,
        approval_status: 'RASCUNHO', approval_required_levels: 1, exige_aprovacao: false, exige_assinatura: false,
        created_at: '2026-11-28T12:00:00Z', updated_at: '2026-11-28T12:00:00Z',
        ...over,
    };
}

const CHEIO = { convocante: par('Sara Souza'), qualificacao: par('síndica'), entrega: par('28/11/2026, pelo portal'), contato: par('(35) 3000-0000') };

function payload(over: Partial<PayloadEditalDoSindico> = {}): PayloadEditalDoSindico {
    return {
        organizacao: { id: 'org-condo', name: 'Administradora Exemplo', email: 'adm@exemplo.com', phone: '3530000000', address: {} },
        condominio: {
            id: 'c1', name: 'Bella Vista', condominio_razao_social: 'Condomínio Bella Vista', condominio_cnpj: null,
            organization_id: 'org-construtora', condominio_org_id: 'org-condo', endereco_city: 'Cambuí', endereco_state: 'MG',
        },
        sindico: { clientId: 'cli-sara', nome: 'Sara Souza' },
        assembleia: {
            id: 'a1', organization_id: 'org-condo', empreendimento_id: 'c1', tipo: 'AGE', titulo: 'Instalação', local: 'Salão',
            link_transmissao: null, primeira_convocacao_em: '2026-12-10T22:00:00Z', segunda_convocacao_em: '2026-12-10T22:30:00Z',
            status: 'RASCUNHO', edital_documento_id: null, created_at: '2026-11-20T10:00:00Z', updated_at: '2026-11-20T10:00:00Z',
        },
        itens: [{ id: 'i1', assembleia_id: 'a1', ordem: 1, titulo: 'Eleger síndico', descricao: null, tipo: 'ESCOLHA',
            opcoes: ['Ana', 'Bruno'], quorum: 'MAIORIA_PRESENTES', assunto: 'ELEGER_SINDICO', deliberacao: null }],
        modelo: MODELO,
        fonte: null,
        edital: null,
        assinaturas: [],
        ...over,
    };
}

/** As RPCs respondem pelo nome; o contexto pode ser uma fila (uma leitura por chamada). */
function banco(r: Record<string, unknown>, contextos: PayloadEditalDoSindico[] = []) {
    const fila = [...contextos];
    sb.rpc.mockImplementation(async (fn: string) => {
        if (fn === 'sindico_portal_edital_contexto' && fila.length) return { data: fila.length > 1 ? fila.shift() : fila[0], error: null };
        return fn in r ? { data: r[fn], error: null } : { data: null, error: { message: `RPC inesperada: ${fn}` } };
    });
}
const chamadas = (fn: string) => sb.rpc.mock.calls.filter(c => c[0] === fn).map(c => c[1]);

const ops = operacoesDoSindico({ token: 'tok' }, 'c1');

beforeEach(() => {
    vi.clearAllMocks();
});

describe('edital (leitura) — só pela RPC do contexto', () => {
    it('sindico_portal_edital_contexto(p_token, p_client_id, p_assembleia) e nada de tabela', async () => {
        banco({}, [payload()]);
        const e = await ops.edital!('a1');
        expect(sb.rpc).toHaveBeenCalledWith('sindico_portal_edital_contexto', { ...QUEM, p_assembleia: 'a1' });
        expect(sb.from).not.toHaveBeenCalled();
        expect(e).toMatchObject({ estado: 'A_CRIAR', documentoId: null, versao: null, portaDoSindico: true, publicado: false,
            modelo: { id: 'm1', nome: 'Edital de assembleia' } });
    });

    it('sugestões: o síndico da sessão convoca; contato = a organização que opera; entrega com a data de hoje', () => {
        const e = editalDoPayload(payload(), { hoje: '2026-11-28', emailDaSessao: 'sara@exemplo.com' });
        const sug = Object.fromEntries(e.campos.map(c => [c.nome, c.sugestao]));
        expect(sug.convocante).toBe('Sara Souza');
        expect(sug.qualificacao).toBe('síndico(a) do condomínio');
        expect(sug.entrega).toMatch(/^28\/11\/2026, pelo Portal do Cliente/);
        expect(sug.contato).toBe('(35) 3000-0000 · adm@exemplo.com');
        // Sem contato da organização: o e-mail com que o síndico entrou.
        const semOrg = editalDoPayload(payload({ organizacao: { id: 'org-condo', name: 'Adm', address: {} } }),
            { hoje: '2026-11-28', emailDaSessao: 'sara@exemplo.com' });
        expect(semOrg.campos.find(c => c.nome === 'contato')?.sugestao).toBe('sara@exemplo.com');
    });

    it('campo da administração com link: travado, com o motivo; os outros editáveis com o documento gravado', () => {
        const e = editalDoPayload(payload({ edital: edital({ conteudo: { convocante: COM_LINK, contato: par('(35) 3000-0000') }, versao: 2 }) }),
            { hoje: '2026-11-28', emailDaSessao: null });
        const conv = e.campos.find(c => c.nome === 'convocante')!;
        expect(conv).toMatchObject({ texto: 'Administradora', travado: MOTIVO_FORMATACAO_DA_ADMINISTRACAO });
        expect(conv.doc).toEqual(COM_LINK);
        expect(e.campos.find(c => c.nome === 'contato')).toMatchObject({ travado: null, doc: par('(35) 3000-0000') });
        expect(e).toMatchObject({ estado: 'RASCUNHO', versao: 2, documentoId: 'd1' });
    });

    it('situação: aprovado, em aprovação, emitido; publicado = emitido com o PDF ligado à assembleia', () => {
        const f = { hoje: '2026-11-28', emailDaSessao: null };
        expect(editalDoPayload(payload({ edital: edital({ approval_status: 'APROVADO' }) }), f).estado).toBe('APROVADO');
        expect(editalDoPayload(payload({ edital: edital({ approval_status: 'PENDENTE' }) }), f).estado).toBe('EM_APROVACAO');
        const emitido = edital({ status: 'EMITIDO', numero: 'ED-001/2026', emitido_em: '2026-11-28T15:00:00Z' });
        expect(editalDoPayload(payload({ edital: emitido }), f)).toMatchObject({ estado: 'EMITIDO', numero: 'ED-001/2026', publicado: false });
        const p = payload({ edital: emitido });
        p.assembleia.edital_documento_id = 'cd1';
        expect(editalDoPayload(p, f).publicado).toBe(true);
        expect(editalDoPayload(payload({ modelo: null }), f).estado).toBe('SEM_MODELO');
    });

    it('pendências do texto saem do contexto da RPC (o título da assembleia, a pauta) — sem [[…]] da assembleia', () => {
        const e = editalDoPayload(payload({ edital: edital({ conteudo: CHEIO }) }), { hoje: '2026-11-28', emailDaSessao: null });
        expect(e.pendencias.filter(p => p.severidade === 'bloqueante' && p.chave.startsWith('assembleia.'))).toEqual([]);
        expect(e.pendencias.filter(p => p.chave.startsWith('campo:'))).toEqual([]);
    });
});

describe('gravarDadosDoEdital — só os campos editados, com a versão lida', () => {
    it('sem rascunho: cria (criar) e grava os campos com valor, p_versao 1', async () => {
        banco({ sindico_portal_edital_criar: edital(), sindico_portal_edital_salvar: edital({ versao: 2 }) },
            [payload(), payload({ edital: edital({ versao: 2, conteudo: CHEIO }) })]);
        await ops.gravarDadosDoEdital!('a1', { convocante: par('Sara Souza'), qualificacao: par('síndica'), entrega: 'x', contato: par('') }, null);
        expect(chamadas('sindico_portal_edital_criar')).toEqual([{ ...QUEM, p_assembleia: 'a1' }]);
        expect(chamadas('sindico_portal_edital_salvar')).toEqual([{
            ...QUEM, p_documento: 'd1', p_versao: 1,
            p_conteudo: { convocante: par('Sara Souza'), qualificacao: par('síndica'), entrega: par('x') },
        }]);
        expect(sb.from).not.toHaveBeenCalled();
    });

    it('com rascunho: só o campo que mudou vai (o igual, mesmo com as chaves em outra ordem, fica de fora)', async () => {
        const gravado = edital({ versao: 3, conteudo: CHEIO });
        banco({ sindico_portal_edital_salvar: edital({ versao: 4 }) }, [payload({ edital: gravado }), payload({ edital: edital({ versao: 4 }) })]);
        const reordenado = JSON.parse('{"content":[{"content":[{"text":"Sara Souza","type":"text"}],"type":"paragraph"}],"type":"doc"}');
        await ops.gravarDadosDoEdital!('a1', { ...CHEIO, convocante: reordenado, contato: par('(35) 9 9999-0000') }, 3);
        expect(chamadas('sindico_portal_edital_criar')).toEqual([]);
        expect(chamadas('sindico_portal_edital_salvar')).toEqual([{
            ...QUEM, p_documento: 'd1', p_conteudo: { contato: par('(35) 9 9999-0000') }, p_versao: 3,
        }]);
    });

    it('nada mudou: não chama a porta (a versão e a aprovação não andam)', async () => {
        banco({}, [payload({ edital: edital({ versao: 3, conteudo: CHEIO }) })]);
        const e = await ops.gravarDadosDoEdital!('a1', CHEIO, 3);
        expect(chamadas('sindico_portal_edital_salvar')).toEqual([]);
        expect(e.versao).toBe(3);
    });

    it('o campo travado (link da administração) nunca é enviado; tentar mudá-lo é erro com o motivo', async () => {
        const gravado = edital({ versao: 2, conteudo: { ...CHEIO, convocante: COM_LINK } });
        banco({ sindico_portal_edital_salvar: edital({ versao: 3 }) }, [payload({ edital: gravado }), payload({ edital: gravado })]);
        await ops.gravarDadosDoEdital!('a1', { ...CHEIO, convocante: COM_LINK, entrega: par('outra') }, 2);
        expect(chamadas('sindico_portal_edital_salvar')).toEqual([{ ...QUEM, p_documento: 'd1', p_conteudo: { entrega: par('outra') }, p_versao: 2 }]);
        sb.rpc.mockClear();
        banco({}, [payload({ edital: gravado })]);
        await expect(ops.gravarDadosDoEdital!('a1', { convocante: par('Sara') }, 2)).rejects.toThrow(MOTIVO_FORMATACAO_DA_ADMINISTRACAO);
        expect(chamadas('sindico_portal_edital_salvar')).toEqual([]);
    });

    it('fora da gramática (link digitado/colado) ou acima de 2.000 caracteres: erro antes do banco', async () => {
        banco({}, [payload({ edital: edital({ versao: 2 }) })]);
        await expect(ops.gravarDadosDoEdital!('a1', { contato: COM_LINK }, 2)).rejects.toThrow(/tem formatação que o portal não grava/);
        await expect(ops.gravarDadosDoEdital!('a1', { contato: 'a'.repeat(2001) }, 2)).rejects.toThrow(/passa de 2\.000 caracteres/);
        expect(chamadas('sindico_portal_edital_salvar')).toEqual([]);
    });

    it('versão diferente da lida (ou rascunho criado no meio): recusa com a frase da versão, sem gravar', async () => {
        banco({}, [payload({ edital: edital({ versao: 5 }) })]);
        const e1 = await ops.gravarDadosDoEdital!('a1', CHEIO, 4).catch(x => x);
        expect(e1).toBeInstanceOf(ErroAssembleia);
        expect((e1 as ErroAssembleia).hint).toBe('edital_versao_desatualizada');
        expect((e1 as Error).message).toMatch(/foi alterado depois que você abriu a tela/);
        const e2 = await ops.gravarDadosDoEdital!('a1', CHEIO, null).catch(x => x);
        expect((e2 as ErroAssembleia).hint).toBe('edital_versao_desatualizada');
        // A tela leu "sem rascunho"; criar devolveu um que outra pessoa já gravou (versão 2).
        banco({ sindico_portal_edital_criar: edital({ versao: 2 }) }, [payload()]);
        const e3 = await ops.gravarDadosDoEdital!('a1', CHEIO, null).catch(x => x);
        expect((e3 as ErroAssembleia).hint).toBe('edital_versao_desatualizada');
        expect(chamadas('sindico_portal_edital_salvar')).toEqual([]);
    });

    it('a tela tinha um rascunho (versão lida) que não existe mais: recarregar, nunca recriar', async () => {
        banco({ sindico_portal_edital_criar: edital() }, [payload()]);
        const e = await ops.gravarDadosDoEdital!('a1', CHEIO, 3).catch(x => x);
        expect((e as ErroAssembleia).hint).toBe('edital_versao_desatualizada');
        expect(chamadas('sindico_portal_edital_criar')).toEqual([]);
        expect(chamadas('sindico_portal_edital_salvar')).toEqual([]);
    });

    it('em aprovação / emitido: a frase do HINT, sem chamar a porta', async () => {
        banco({}, [payload({ edital: edital({ approval_status: 'PENDENTE', versao: 2 }) })]);
        expect(((await ops.gravarDadosDoEdital!('a1', CHEIO, 2).catch(x => x)) as ErroAssembleia).hint).toBe('edital_em_aprovacao');
        banco({}, [payload({ edital: edital({ status: 'EMITIDO', numero: 'ED-001/2026', versao: 2 }) })]);
        expect(((await ops.gravarDadosDoEdital!('a1', CHEIO, 2).catch(x => x)) as ErroAssembleia).hint).toBe('edital_nao_editavel');
        expect(chamadas('sindico_portal_edital_salvar')).toEqual([]);
    });

    it('erro do banco (HINT) chega traduzido', async () => {
        sb.rpc.mockResolvedValue({ data: null, error: { code: '42501', hint: 'sindico_sem_sessao', message: 'x' } });
        await expect(ops.edital!('a1')).rejects.toThrow(/entre no Portal do Síndico com seu e-mail e senha/);
    });

    it('camposParaGravar: texto simples vira parágrafos; campo ausente não vai', () => {
        const e = editalDoPayload(payload({ edital: edital({ conteudo: { convocante: par('A') } }) }), { hoje: '2026-11-28', emailDaSessao: null });
        expect(camposParaGravar(e, { convocante: 'B\nC' })).toEqual({ convocante: {
            type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'B' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'C' }] }],
        } });
    });
});

describe('emitirEdital — versão lida, PDF no navegador, função, vínculo', () => {
    const emitido = (over: Record<string, unknown> = {}) => edital({
        status: 'EMITIDO', numero: 'ED-001/2026', emitido_em: '2026-11-28T15:00:00Z', data_documento: '2026-11-28', versao: 4, conteudo: CHEIO, ...over,
    });
    /** Emitido por ESTE síndico pelo portal (o banco diz, pelo evento EDITAL_EMITIDO). */
    const DELA = { emissao: { papel: 'SINDICO', por_voce: true } };

    it('rascunho: emitir(p_versao = a lida) → PDF do contexto → função (FormData) → vincular', async () => {
        const publicado = payload({ ...DELA, edital: emitido() });
        publicado.assembleia = { ...publicado.assembleia, edital_documento_id: 'cd1' };
        banco({
            sindico_portal_edital_emitir: { numero: 'ED-001/2026', edital: emitido() },
            sindico_portal_edital_vincular: { editalDocumentoId: 'cd1', numero: 'ED-001/2026' },
        }, [payload({ edital: edital({ versao: 4, conteudo: CHEIO }) }), payload({ ...DELA, edital: emitido() }), publicado]);
        sb.invoke.mockResolvedValue({ data: { documentoId: 'cd1' }, error: null });

        const e = await ops.emitirEdital!('a1', 4);

        expect(chamadas('sindico_portal_edital_emitir')).toEqual([{ ...QUEM, p_assembleia: 'a1', p_versao: 4 }]);
        // O PDF: o MESMO motor do gestor, definitivo (id + emitido_em), com a fonte pela função.
        expect(pdf.previa).toHaveBeenCalledTimes(1);
        const [entrada, oficial] = pdf.previa.mock.calls[0] as unknown as [Record<string, any>, { id: string; criadoEm: Date }];
        expect(oficial).toEqual({ id: 'd1', criadoEm: new Date('2026-11-28T15:00:00Z') });
        expect(entrada).toMatchObject({ titulo: 'Edital ED-001/2026 — Convocação — Instalação', numero: 'ED-001/2026',
            camposLivres: CHEIO, organization: { id: 'org-condo', name: 'Administradora Exemplo' } });
        expect(entrada.validacaoUrl).toMatch(/\/publico\/validar-documento\/d1$/);
        expect(entrada.valores['assembleia.titulo']).toBe('Instalação');
        expect(entrada.valores['condominio.nome']).toBe('Condomínio Bella Vista');
        expect(Object.keys(entrada.tabelas ?? {})).toContain('assembleia_pauta');
        expect(typeof entrada.carregarFonte).toBe('function');

        expect(sb.invoke).toHaveBeenCalledTimes(1);
        const [fn, { body }] = sb.invoke.mock.calls[0] as [string, { body: FormData }];
        expect(fn).toBe('sindico-portal-documentos');
        expect(Object.fromEntries([...body.entries()].filter(([k]) => k !== 'file'))).toEqual({
            finalidade: 'edital', categoria: 'EDITAL', token: 'tok', assembleiaId: 'a1', documentoId: 'd1',
        });
        expect((body.get('file') as File).type).toBe('application/pdf');
        expect(chamadas('sindico_portal_edital_vincular')).toEqual([{ ...QUEM, p_assembleia: 'a1', p_documento: 'cd1' }]);
        expect(e).toMatchObject({ estado: 'EMITIDO', numero: 'ED-001/2026', publicado: true });
        expect(sb.from).not.toHaveBeenCalled();
    });

    it('versão velha: recusa ANTES de emitir (nenhum número consumido)', async () => {
        banco({}, [payload({ edital: edital({ versao: 5, conteudo: CHEIO }) })]);
        const e = await ops.emitirEdital!('a1', 4).catch(x => x);
        expect((e as ErroAssembleia).hint).toBe('edital_versao_desatualizada');
        expect(chamadas('sindico_portal_edital_emitir')).toEqual([]);
        expect(sb.invoke).not.toHaveBeenCalled();
    });

    it('campo vazio ou modelo que exige aprovação sem aprovação: o motivo, sem emitir', async () => {
        banco({}, [payload({ edital: edital({ versao: 2, conteudo: { convocante: par('Sara') } }) })]);
        await expect(ops.emitirEdital!('a1', 2)).rejects.toThrow(/^Preencha os dados do edital/);
        banco({}, [payload({ edital: edital({ versao: 2, conteudo: CHEIO, exige_aprovacao: true }) })]);
        await expect(ops.emitirEdital!('a1', 2)).rejects.toThrow(/peça a ela que aprove o edital/);
        expect(chamadas('sindico_portal_edital_emitir')).toEqual([]);
    });

    it('emitido e já no GED, sem o vínculo: a função republica o arquivo do GED (sem gerar PDF, sem enviar arquivo)', async () => {
        const noGed = emitido({ ged_document_id: 'g1', ged_version_id: 'gv1' });
        banco({ sindico_portal_edital_vincular: { editalDocumentoId: 'cd1' } }, [payload({ ...DELA, edital: noGed }), payload({ ...DELA, edital: noGed })]);
        sb.invoke.mockResolvedValue({ data: { documentoId: 'cd1' }, error: null });
        await ops.emitirEdital!('a1', null);
        expect(chamadas('sindico_portal_edital_emitir')).toEqual([]);
        expect(pdf.previa).not.toHaveBeenCalled();
        const { body } = sb.invoke.mock.calls[0][1] as { body: FormData };
        expect(body.get('file')).toBeNull();
        expect(body.get('documentoId')).toBe('d1');
        expect(chamadas('sindico_portal_edital_vincular')).toEqual([{ ...QUEM, p_assembleia: 'a1', p_documento: 'cd1' }]);
    });

    it('"Só o dela": edital emitido pela administradora não é publicado pelo síndico (nem PDF, nem função)', async () => {
        const daAdm = payload({ emissao: { papel: 'GESTOR', por_voce: false }, edital: emitido() });
        banco({}, [daAdm]);
        await expect(ops.emitirEdital!('a1', null)).rejects.toThrow('O PDF do edital ED-001/2026 não é publicado por aqui: a administradora emitiu este edital e publica o PDF dele pelo app.');
        expect(pdf.previa).not.toHaveBeenCalled();
        expect(sb.invoke).not.toHaveBeenCalled();
        expect(chamadas('sindico_portal_edital_vincular')).toEqual([]);
        const f = { hoje: '2026-11-28', emailDaSessao: null };
        expect(editalDoPayload(daAdm, f).naoPublicaAqui).toBe('a administradora emitiu este edital e publica o PDF dele pelo app.');
        expect(editalDoPayload(payload({ ...DELA, edital: emitido() }), f).naoPublicaAqui).toBeNull();
        expect(editalDoPayload(payload({ emissao: { papel: 'SINDICO', por_voce: false }, edital: emitido() }), f).naoPublicaAqui)
            .toMatch(/outro síndico/);
    });

    it('emitido e publicado: nada a refazer', async () => {
        const p = payload({ ...DELA, edital: emitido() });
        p.assembleia = { ...p.assembleia, edital_documento_id: 'cd1' };
        banco({}, [p]);
        const e = await ops.emitirEdital!('a1', null);
        expect(sb.invoke).not.toHaveBeenCalled();
        expect(chamadas('sindico_portal_edital_vincular')).toEqual([]);
        expect(e.publicado).toBe(true);
    });

    it('a função recusa: a frase dela (traduzida pelo HINT quando vem) chega à tela; o vínculo não é chamado', async () => {
        banco({}, [payload({ ...DELA, edital: emitido({ ged_document_id: 'g1', ged_version_id: 'gv1' }) })]);
        const resp = new Response(JSON.stringify({ error: 'Emita o edital antes de publicá-lo.' }), { status: 409 });
        sb.invoke.mockResolvedValue({ data: null, error: { context: resp } });
        await expect(ops.emitirEdital!('a1', null)).rejects.toThrow('Emita o edital antes de publicá-lo.');
        const resp2 = new Response(JSON.stringify({ error: 'x', hint: 'sindico_fora_do_mandato' }), { status: 403 });
        sb.invoke.mockResolvedValue({ data: null, error: { context: resp2 } });
        const e = await ops.emitirEdital!('a1', null).catch(x => x);
        expect(e).toBeInstanceOf(ErroAssembleia);
        expect(chamadas('sindico_portal_edital_vincular')).toEqual([]);
    });
});

describe('fonte do modelo: URLs assinadas pela função (o bucket é privado)', () => {
    it('pede { acao: fonte_do_edital, token, assembleiaId } e devolve os arquivos em base64', async () => {
        sb.invoke.mockResolvedValue({ data: { fonte: { id: 'f1', nome: 'Inter', urls: {
            normal: 'https://s.invalid/storage/v1/object/sign/doc-gen-assets/o/fontes/f1/normal.ttf?token=1',
            bold: 'https://s.invalid/storage/v1/object/sign/doc-gen-assets/o/fontes/f1/bold.otf?token=2',
        } } }, error: null });
        const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(new Uint8Array([0, 1, 0, 0])));
        const r = await carregadorDeFonteDoSindico({ token: 'tok' }, 'a1')('f1');
        expect(sb.invoke).toHaveBeenCalledWith('sindico-portal-documentos', { body: { acao: 'fonte_do_edital', token: 'tok', assembleiaId: 'a1' } });
        expect(r.fonte).toEqual({ nome: 'Inter', arquivos: { normal: 'fonte.ttf', bold: 'fonte.otf' } });
        expect(r.base64).toEqual({ normal: 'AAEAAA==', bold: 'AAEAAA==' });
        fetch.mockRestore();
    });

    it('sem fonte (ou outra) no servidor: erro claro — o PDF não sai com fonte trocada em silêncio', async () => {
        sb.invoke.mockResolvedValue({ data: { fonte: null }, error: null });
        await expect(carregadorDeFonteDoSindico({ token: 'tok' }, 'a1')('f1')).rejects.toThrow(/peça à administradora/);
    });
});
