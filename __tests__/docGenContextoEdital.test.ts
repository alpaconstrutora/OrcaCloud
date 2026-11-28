import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * E2 do edital de assembleia: `montarContexto` carrega a assembleia e a pauta
 * quando o documento tem `assembleia_id` — e só então (ofício não consulta nada novo).
 * O gestor lê pelas tabelas (RLS); a org do documento é a da operação do condomínio
 * (gatilho da E1), e é ela quem vira `empresa.*` quando o documento não tem empresa.
 */

const m = vi.hoisted(() => ({
    tabelas: [] as string[],
    linhas: {} as Record<string, unknown>,
}));

vi.mock('../lib/supabase', () => {
    const construtor = (tabela: string) => {
        m.tabelas.push(tabela);
        const b: Record<string, unknown> = {};
        for (const op of ['select', 'eq', 'order', 'in', 'neq', 'limit']) b[op] = () => b;
        const resposta = () => ({ data: m.linhas[tabela] ?? null, error: null });
        b.maybeSingle = () => Promise.resolve(resposta());
        b.single = () => Promise.resolve(resposta());
        b.then = (ok: (r: unknown) => unknown, erro?: (e: unknown) => unknown) => Promise.resolve(resposta()).then(ok, erro);
        return b;
    };
    return { supabase: { from: construtor, rpc: vi.fn() } };
});

vi.mock('../services/clientService', () => ({ clientService: { getById: vi.fn(async () => null) } }));
vi.mock('../services/supplierService', () => ({ supplierService: { getById: vi.fn(async () => null) } }));
vi.mock('../services/investorService', () => ({ investorService: {} }));
vi.mock('../services/laborService', () => ({ laborService: {} }));
vi.mock('../services/organizationService', () => ({ organizationService: {} }));
vi.mock('../services/empreendimentoService', () => ({
    empreendimentoService: {
        getById: vi.fn(async () => ({
            id: 'e1', organization_id: 'o0', condominio_org_id: 'o1', name: '010 - Bella Vista', code: '010',
            condominio_razao_social: 'Condomínio Residencial Bella Vista', condominio_cnpj: null,
            endereco_street: 'Rua das Palmeiras', endereco_number: '10', endereco_city: 'Cambuí', endereco_state: 'MG',
        })),
    },
}));

import { montarContexto, type DepsContexto } from '../services/docGen/resolverContexto';
import { resolverTodos } from '../services/docGen/catalogoCampos';
import { FONTE_POR_ID } from '../services/docGen/tabelasDinamicas';
import type { DocGenDocumentoRascunho } from '../types/docGen';
import type { Organization } from '../types/users';

const org = { id: 'o1', name: 'Administradora Exemplo Ltda.', cnpj: '11.222.333/0001-44', address: { city: 'Cambuí', state: 'MG' } } as Organization;
const deps: DepsContexto = { organization: org, companies: [], projects: [], nomeDepartamento: () => '' };

const base = {
    organization_id: 'o1', company_id: null, modelo_id: 'm1', modelo_versao: 1, tipo_documental: 'OFICIO',
    assunto: 'Assunto', data_documento: null, cidade: null, department_id: null,
    destinatario_tipo: 'MANUAL', destinatario_id: null, destinatario_snapshot: { tipo: 'MANUAL', razao_social: 'Prefeitura' },
    project_id: null, empreendimento_id: null, contract_id: null, client_id: null, supplier_id: null,
    valores: {}, conteudo: {}, signatarios: [], anexos: [], documento_relacionado_id: null, resposta_esperada_ate: null, anexos_no_pdf: false,
} as unknown as DocGenDocumentoRascunho;

const edital = {
    ...base, tipo_documental: 'EDITAL_ASSEMBLEIA', assunto: 'Convocação — Instalação', empreendimento_id: 'e1', assembleia_id: 'a1',
    destinatario_snapshot: { tipo: 'MANUAL', razao_social: 'Condôminos do Condomínio Residencial Bella Vista' },
} as unknown as DocGenDocumentoRascunho;

beforeEach(() => {
    m.tabelas = [];
    m.linhas = {
        condominio_assembleias: {
            id: 'a1', organization_id: 'o1', empreendimento_id: 'e1', tipo: 'AGO', titulo: 'Instalação',
            local: 'Salão', link_transmissao: null, primeira_convocacao_em: '2026-12-10T22:00:00Z', segunda_convocacao_em: '2026-12-10T22:30:00Z',
            status: 'RASCUNHO', created_at: '2026-11-20T10:00:00Z', updated_at: '2026-11-20T10:00:00Z',
        },
        condominio_assembleia_itens: [
            { id: 'i2', assembleia_id: 'a1', ordem: 2, titulo: 'Eleição do síndico', descricao: null, tipo: 'ESCOLHA', opcoes: ['Ana', 'Bruno'], quorum: 'MAIORIA_PRESENTES', assunto: null, deliberacao: null },
            { id: 'i1', assembleia_id: 'a1', ordem: 1, titulo: 'Contas', descricao: null, tipo: 'APROVACAO', opcoes: null, quorum: 'MAIORIA_PRESENTES', assunto: null, deliberacao: null },
        ],
    };
});

afterEach(() => { vi.useRealTimers(); });

describe('montarContexto × assembleia', () => {
    it('ofício (sem assembleia_id): não lê assembleia e o contexto não tem assembleia', async () => {
        const ctx = await montarContexto(base, deps);
        expect(ctx.assembleia ?? null).toBeNull();
        expect(m.tabelas.filter(t => t.startsWith('condominio_assembleia'))).toEqual([]);
        expect(resolverTodos(ctx)['assembleia.titulo']).toBe('');
    });

    it('edital (com assembleia_id): carrega assembleia + pauta, variáveis e tabelas resolvem', async () => {
        const ctx = await montarContexto(edital, deps);
        expect(m.tabelas).toEqual(expect.arrayContaining(['condominio_assembleias', 'condominio_assembleia_itens']));
        // Só assembleia e pauta: unidades e votos não entram no edital.
        expect(m.tabelas).not.toContain('condominio_assembleia_unidades');
        expect(m.tabelas).not.toContain('condominio_assembleia_votos');
        expect(ctx.assembleia?.itens.map(i => i.ordem)).toEqual([1, 2]);
        const v = resolverTodos(ctx);
        expect(v['assembleia.titulo']).toBe('Instalação');
        expect(v['assembleia.tipo']).toBe('Assembleia Geral Ordinária');
        expect(v['assembleia.primeira_convocacao']).toBe('10/12/2026 às 19:00');
        expect(v['condominio.nome']).toBe('Condomínio Residencial Bella Vista');
        // Documento sem empresa: empresa.* = a organização do documento (a que opera o condomínio).
        expect(v['empresa.razao_social']).toBe('Administradora Exemplo Ltda.');
        expect(FONTE_POR_ID.assembleia_candidaturas.montar(ctx).linhas).toEqual([['Eleição do síndico', 'Ana · Bruno']]);
    });

    it('edital sem data: o "hoje" é o de Brasília (01:30 UTC de 28/11 ainda é 27/11)', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-11-28T01:30:00Z'));
        const ctx = await montarContexto(edital, deps);
        expect(ctx.documento?.data).toBe('2026-11-27');
        expect(resolverTodos(ctx)['assembleia.data_emissao']).toBe('27/11/2026');
    });

    it('edital cuja assembleia não volta (apagada / sem acesso): erro claro, não um edital em branco', async () => {
        m.linhas.condominio_assembleias = null;
        await expect(montarContexto(edital, deps)).rejects.toThrow(/Assembleia do edital não encontrada/);
    });
});
