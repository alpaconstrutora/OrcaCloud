// @vitest-environment jsdom
/**
 * E3 do edital de assembleia (docs/planos/2026-11-27-edital-assembleia-modelo.md):
 * o MESMO editor de modelos dos ofícios, aberto do Condomínio com tipo EDITAL_ASSEMBLEIA.
 *
 *   • o editor grava o tipo recebido (padrão OFICIO — Ofícios inalterados) e, no edital,
 *     cria na org do condomínio sem perguntar (REGRA #5: a org vem de orgDoCondominio);
 *   • Ofícios não listam editais e vice-versa (serviço + tela);
 *   • o painel de variáveis/tabelas do edital oferece assembleia.* / condominio.*, o do ofício não;
 *   • "Criar a partir do padrão" grava o modelo EDITAL_ASSEMBLEIA na org do condomínio;
 *   • a aba Assembleias mostra a entrada "Modelo do edital".
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import type { DocGenModelo } from '../../types/docGen';
import type { Empreendimento } from '../../types/empreendimento';

const { cadeia, chamadas, modeloSvc, resolveWriteOrg } = vi.hoisted(() => {
    const chamadas: Array<[string, unknown[]]> = [];
    const c: Record<string, unknown> = {};
    ['select', 'eq', 'in', 'order', 'is', 'not', 'limit', 'match', 'maybeSingle', 'single'].forEach(m => {
        c[m] = (...args: unknown[]) => { chamadas.push([m, args]); return c; };
    });
    c.then = (ok: (v: unknown) => unknown, erro?: (e: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok, erro);
    return {
        cadeia: c, chamadas,
        modeloSvc: { list: vi.fn(), create: vi.fn(), update: vi.fn(), setStatus: vi.fn(), duplicate: vi.fn(), remove: vi.fn() },
        resolveWriteOrg: vi.fn(),
    };
});

vi.mock('../../lib/supabase', () => ({
    supabase: {
        from: (t: string) => { chamadas.push(['from', [t]]); return cadeia; },
        rpc: vi.fn(async () => ({ data: [], error: null })),
        auth: { getUser: async () => ({ data: { user: { email: 'eu@x.com' } } }) },
        storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }) }) },
    },
}));
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => vi.fn(async () => true) }));
vi.mock('../../store/useStore', () => {
    const estado = {
        activeOrganizationId: 'topo', currentProfile: { email: 'eu@x.com' },
        organizations: [{ id: 'topo', name: 'Org do topo' }, { id: 'condo', name: 'Condomínio Bella Vista (org)' }, { id: 'alpa', name: 'Alpa' }],
        navigateToFocus: () => {}, companies: [], projects: [],
    };
    const useStore = (sel?: (s: unknown) => unknown) => (sel ? sel(estado) : estado);
    useStore.getState = () => estado;
    return { useStore };
});
vi.mock('../../hooks/useOrgContext', async importOriginal => ({
    ...(await importOriginal<typeof import('../../hooks/useOrgContext')>()),
    useOrgContext: () => ({ orgId: 'topo' }),
    useOrgWriteTarget: () => ({ resolveWriteOrg, orgTargetModal: null }),
}));
vi.mock('../../services/docGenDocumentoService', async importOriginal => ({
    ...(await importOriginal<typeof import('../../services/docGenDocumentoService')>()),
    docGenDocumentoService: { list: vi.fn(async () => []), listVinculosDoGed: vi.fn(async () => []) },
}));
vi.mock('../../services/docGen/tramitacao', async importOriginal => ({
    ...(await importOriginal<typeof import('../../services/docGen/tramitacao')>()),
    listarRecebidos: vi.fn(async () => []),
}));
vi.mock('../../hooks/useDepartamentosDaOrg', () => ({ useDepartamentosDaOrg: () => ({ departamentos: [], nomePorId: {} }) }));
vi.mock('../../services/docGenModeloService', async importOriginal => ({
    ...(await importOriginal<typeof import('../../services/docGenModeloService')>()),
    docGenModeloService: modeloSvc,
}));

import ModeloEditorTela from '../../components/oficios/ModeloEditorTela';
import OficiosModule from '../../components/oficios/OficiosModule';
import EditorRico from '../../components/oficios/EditorRico';
import ModelosList from '../../components/oficios/ModelosList';
import EscolherModeloSheet from '../../components/oficios/EscolherModeloSheet';
import ModeloDoEditalTela from '../../components/condominio/ModeloDoEditalTela';
import AssembleiasTab from '../../components/condominio/AssembleiasTab';
import type { OperacoesAssembleia } from '../../services/condominioAssembleiaService';
import { CONTEUDO_PADRAO_EDITAL, LAYOUT_EDITAL } from '../../services/docGen/modeloPadraoEdital';
import { ToastProvider } from '../../components/ui/toast';
import { DOC_TIPTAP_VAZIO, LAYOUT_PADRAO } from '../../types/docGen';

const modelo = (id: string, nome: string, tipo: DocGenModelo['tipo_documental'], status: DocGenModelo['status'] = 'ativo', extra: Partial<DocGenModelo> = {}): DocGenModelo => ({
    id, organization_id: 'condo', nome, descricao: null, tipo_documental: tipo, categoria_ged: 'juridico', department_id: null, status,
    conteudo: DOC_TIPTAP_VAZIO, layout: LAYOUT_PADRAO, campos_obrigatorios: [], signatario_member_id: null, responsavel_email: null,
    exige_aprovacao: false, exige_assinatura: false, versao: 1, created_by: null, created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-20T10:00:00Z',
    ...extra,
} as DocGenModelo);

const condominio = { id: 'e1', name: 'Bella Vista', code: '010', organization_id: 'alpa', condominio_org_id: 'condo' } as unknown as Empreendimento;

beforeEach(() => {
    vi.clearAllMocks();
    chamadas.length = 0;
    window.localStorage.clear();
    modeloSvc.create.mockImplementation(async (input: Record<string, unknown>) => modelo('novo', String(input.nome), input.tipo_documental as DocGenModelo['tipo_documental'], input.status as DocGenModelo['status'], { organization_id: String(input.organization_id), conteudo: input.conteudo as DocGenModelo['conteudo'] }));
});

// ─── serviço ─────────────────────────────────────────────────────────────────

describe('docGenModeloService.list — filtro por tipo documental', () => {
    it('com tipo: .eq(tipo_documental); sem tipo, nenhum filtro de tipo (compatível)', async () => {
        // O serviço DE VERDADE (o import do arquivo é o simulado), sobre o supabase encadeado.
        const { docGenModeloService: servicoReal } = await vi.importActual<typeof import('../../services/docGenModeloService')>('../../services/docGenModeloService');
        await servicoReal.list('org1', { tipo: 'OFICIO' });
        expect(chamadas).toContainEqual(['eq', ['tipo_documental', 'OFICIO']]);
        expect(chamadas).toContainEqual(['eq', ['organization_id', 'org1']]);
        chamadas.length = 0;
        await servicoReal.list(null);
        expect(chamadas.some(([m, a]) => m === 'eq' && a[0] === 'tipo_documental')).toBe(false);
    });
});

describe('OficiosModule — Ofícios só leem OFICIO', () => {
    it('modelos e documentos pedidos com tipo OFICIO; o edital nunca aparece em Ofícios › Modelos', async () => {
        const { docGenDocumentoService } = await import('../../services/docGenDocumentoService');
        modeloSvc.list.mockImplementation(async (_org: unknown, opts?: { tipo?: string }) =>
            [modelo('o1', 'Ofício padrão', 'OFICIO'), modelo('e1', 'Edital de assembleia', 'EDITAL_ASSEMBLEIA')]
                .filter(m => !opts?.tipo || m.tipo_documental === opts.tipo));
        render(<OficiosModule projects={[]} currentProfile={{ group: 'ADMIN', role: 'admin' }} onChangeView={() => {}} />);
        await waitFor(() => expect(modeloSvc.list).toHaveBeenCalled());
        fireEvent.click(screen.getByRole('tab', { name: /Modelos/ }));
        // A tabela e a gaveta "Novo ofício" (montada fechada) — nas duas, só o ofício.
        expect((await screen.findAllByText('Ofício padrão')).length).toBeGreaterThan(0);
        expect(modeloSvc.list).toHaveBeenCalledWith('topo', { tipo: 'OFICIO' });
        expect(docGenDocumentoService.list).toHaveBeenCalledWith('topo', { tipo: 'OFICIO' });
        expect(screen.queryByText('Edital de assembleia')).toBeNull();
    });
});

// ─── editor ──────────────────────────────────────────────────────────────────

describe('ModeloEditorTela — grava o tipo recebido', () => {
    it('padrão (Ofícios): tipo OFICIO, texto do ofício, org pela regra do topo (resolveWriteOrg)', async () => {
        resolveWriteOrg.mockResolvedValue({ kind: 'org', orgId: 'topo' });
        render(<ModeloEditorTela modelo={null} organizationId="topo" onClose={() => {}} onSaved={() => {}} />);
        expect(screen.getByRole('heading', { name: 'Novo modelo de ofício' })).toBeInTheDocument();
        fireEvent.change(screen.getByPlaceholderText('Ex.: Ofício para prefeitura'), { target: { value: 'Ofício X' } });
        fireEvent.click(screen.getByRole('button', { name: /Criar modelo/ }));
        await waitFor(() => expect(modeloSvc.create).toHaveBeenCalledTimes(1));
        expect(resolveWriteOrg).toHaveBeenCalledWith('all-allowed');
        expect(modeloSvc.create.mock.calls[0][0]).toMatchObject({ organization_id: 'topo', tipo_documental: 'OFICIO', nome: 'Ofício X' });
        expect(modeloSvc.create.mock.calls[0][0].campos_obrigatorios).toEqual(['destinatario.razao_social', 'documento.assunto']);
    });

    it('edital com orgFixa: tipo EDITAL_ASSEMBLEIA, texto padrão do edital, na org fixa SEM perguntar', async () => {
        const onSaved = vi.fn();
        render(<ModeloEditorTela modelo={null} organizationId="condo" orgFixa="condo" tipo="EDITAL_ASSEMBLEIA" onClose={() => {}} onSaved={onSaved} />);
        expect(screen.getByRole('heading', { name: 'Novo modelo de edital de assembleia' })).toBeInTheDocument();
        fireEvent.change(screen.getByPlaceholderText('Ex.: Edital de assembleia'), { target: { value: 'Edital' } });
        fireEvent.click(screen.getByRole('button', { name: /Criar modelo/ }));
        await waitFor(() => expect(modeloSvc.create).toHaveBeenCalledTimes(1));
        expect(resolveWriteOrg).not.toHaveBeenCalled();
        const input = modeloSvc.create.mock.calls[0][0];
        expect(input).toMatchObject({ organization_id: 'condo', tipo_documental: 'EDITAL_ASSEMBLEIA', nome: 'Edital' });
        expect(input.conteudo).toEqual(CONTEUDO_PADRAO_EDITAL);
        expect(input.layout).toEqual(LAYOUT_EDITAL);
        expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 'novo' }), true);
    });

    it('modelo existente mantém o próprio tipo ao salvar (o tipo da prop não troca o tipo gravado)', async () => {
        const atual = modelo('m1', 'Edital antigo', 'EDITAL_ASSEMBLEIA', 'ativo', { conteudo: CONTEUDO_PADRAO_EDITAL });
        modeloSvc.update.mockImplementation(async (_a: DocGenModelo, patch: Record<string, unknown>) => ({ ...atual, ...patch }));
        render(<ModeloEditorTela modelo={atual} organizationId="topo" onClose={() => {}} onSaved={() => {}} />);
        fireEvent.change(screen.getByDisplayValue('Edital antigo'), { target: { value: 'Edital novo' } });
        fireEvent.click(screen.getByRole('button', { name: /Salvar modelo/ }));
        await waitFor(() => expect(modeloSvc.update).toHaveBeenCalledTimes(1));
        expect(modeloSvc.update.mock.calls[0][1]).toMatchObject({ tipo_documental: 'EDITAL_ASSEMBLEIA', nome: 'Edital novo' });
    });
});

describe('EditorRico — variáveis e tabelas por tipo', () => {
    const abrir = (tipo?: 'OFICIO' | 'EDITAL_ASSEMBLEIA') => {
        render(<EditorRico value={DOC_TIPTAP_VAZIO} onChange={() => {}} modo="modelo" tipo={tipo} />);
        fireEvent.click(screen.getByRole('button', { name: /Variável/ }));
        return screen.getByRole('complementary', { name: 'Variáveis disponíveis' });
    };

    it('edital: grupos Assembleia e Condomínio; sem os "Avançado" do motor legado', async () => {
        const painel = abrir('EDITAL_ASSEMBLEIA');
        expect(within(painel).getByText('{{assembleia.titulo}}')).toBeInTheDocument();
        expect(within(painel).getByText('{{condominio.cnpj}}')).toBeInTheDocument();
        expect(within(painel).queryByText(/^Avançado ›/)).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: /Tabela/ }));
        expect(screen.getByText('Pauta da assembleia (ordem do dia)')).toBeInTheDocument();
        expect(screen.getByText('Candidaturas da assembleia')).toBeInTheDocument();
    });

    it('ofício (padrão): nada de assembleia.* / condominio.* nem tabelas do edital; "Avançado" continua', () => {
        const painel = abrir();
        expect(within(painel).queryByText('{{assembleia.titulo}}')).toBeNull();
        expect(within(painel).queryByText('{{condominio.nome}}')).toBeNull();
        expect(within(painel).getAllByText(/^Avançado ›/).length).toBeGreaterThan(0);
        fireEvent.click(screen.getByRole('button', { name: /Tabela/ }));
        expect(screen.queryByText('Pauta da assembleia (ordem do dia)')).toBeNull();
    });
});

// ─── listas ──────────────────────────────────────────────────────────────────

describe('ModelosList / EscolherModeloSheet — só o tipo pedido', () => {
    const lista = [modelo('o1', 'Ofício padrão', 'OFICIO'), modelo('e1', 'Edital de assembleia', 'EDITAL_ASSEMBLEIA'),
        { ...modelo('o2', 'Ofício antigo sem tipo', 'OFICIO'), tipo_documental: undefined } as unknown as DocGenModelo];
    const props = { loading: false, nomeDepartamento: () => '', onAbrir: () => {}, onDuplicar: () => {}, onAlternarStatus: () => {}, onExcluir: () => {} };

    it('Ofícios (padrão) não mostram edital; o Condomínio só mostra edital', () => {
        const { unmount } = render(<ModelosList modelos={lista} {...props} />);
        expect(screen.getByText('Ofício padrão')).toBeInTheDocument();
        expect(screen.getByText('Ofício antigo sem tipo')).toBeInTheDocument();
        expect(screen.queryByText('Edital de assembleia')).toBeNull();
        unmount();
        render(<ModelosList modelos={lista} {...props} tipo="EDITAL_ASSEMBLEIA" />);
        expect(screen.getByText('Edital de assembleia')).toBeInTheDocument();
        expect(screen.queryByText('Ofício padrão')).toBeNull();
    });

    it('EscolherModeloSheet: o "Novo ofício" não oferece o modelo do edital', () => {
        render(<EscolherModeloSheet open onClose={() => {}} modelos={lista} nomeOrganizacao={() => ''} multiplasOrgs={false} onEscolher={() => {}} onIrParaModelos={() => {}} />);
        expect(screen.getByText('Ofício padrão')).toBeInTheDocument();
        expect(screen.queryByText('Edital de assembleia')).toBeNull();
    });
});

// ─── Condomínio ──────────────────────────────────────────────────────────────

describe('ModeloDoEditalTela — o modelo do edital na org do condomínio', () => {
    it('lista só editais da org do condomínio (orgDoCondominio, não a do topo nem a do empreendimento)', async () => {
        modeloSvc.list.mockResolvedValue([]);
        render(<ModeloDoEditalTela empreendimento={condominio} onVoltar={() => {}} />);
        await waitFor(() => expect(modeloSvc.list).toHaveBeenCalledWith('condo', { tipo: 'EDITAL_ASSEMBLEIA' }));
        expect(await screen.findByText(/Nenhum modelo de edital ativo/)).toBeInTheDocument();
    });

    it('"Criar a partir do padrão" sem modelo ativo: cria ATIVO, tipo EDITAL_ASSEMBLEIA, na org do condomínio, e abre o editor', async () => {
        modeloSvc.list.mockResolvedValue([modelo('r1', 'Rascunho velho', 'EDITAL_ASSEMBLEIA', 'rascunho')]);
        render(<ModeloDoEditalTela empreendimento={condominio} onVoltar={() => {}} />);
        await screen.findByText(/Nenhum modelo de edital ativo/);
        fireEvent.click(screen.getByRole('button', { name: /Criar a partir do padrão/ }));
        await waitFor(() => expect(modeloSvc.create).toHaveBeenCalledTimes(1));
        expect(modeloSvc.create.mock.calls[0][0]).toMatchObject({
            organization_id: 'condo', tipo_documental: 'EDITAL_ASSEMBLEIA', nome: 'Edital de assembleia', status: 'ativo',
            categoria_ged: 'juridico', exige_aprovacao: false, exige_assinatura: false, conteudo: CONTEUDO_PADRAO_EDITAL, layout: LAYOUT_EDITAL,
        });
        // O "há ativo?" é relido do banco logo antes de criar.
        expect(modeloSvc.list).toHaveBeenLastCalledWith('condo', { tipo: 'EDITAL_ASSEMBLEIA', status: 'ativo' });
        expect(resolveWriteOrg).not.toHaveBeenCalled();
        expect(await screen.findByRole('heading', { name: 'Editar modelo' })).toBeInTheDocument();
    });

    it('com modelo ativo: mostra qual está em uso (hora de Brasília); "Criar outro" é secundário e nasce rascunho "(padrão)"', async () => {
        // 13:30 UTC = 10:30 de Brasília (o CI roda em UTC).
        modeloSvc.list.mockResolvedValue([modelo('a1', 'Edital da Alpa', 'EDITAL_ASSEMBLEIA', 'ativo', { versao: 3, updated_at: '2026-11-20T13:30:00Z' })]);
        render(<ModeloDoEditalTela empreendimento={condominio} onVoltar={() => {}} />);
        expect(await screen.findByText('Edital da Alpa', { selector: 'strong' })).toBeInTheDocument();
        expect(screen.getByText(/versão 3 · alterado em 20\/11\/2026 às 10:30/)).toBeInTheDocument();
        const botao = screen.getByRole('button', { name: /Criar outro a partir do padrão/ });
        expect(botao.className).not.toContain('bg-blue-600');
        fireEvent.click(botao);
        await waitFor(() => expect(modeloSvc.create).toHaveBeenCalledTimes(1));
        expect(modeloSvc.create.mock.calls[0][0]).toMatchObject({ status: 'rascunho', nome: 'Edital de assembleia (padrão)' });
    });

    it('a lista da tela estava velha (sem ativo), mas o banco já tem um ativo: relê e cria em rascunho', async () => {
        modeloSvc.list
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([modelo('a9', 'Ativado em outra aba', 'EDITAL_ASSEMBLEIA', 'ativo')]);
        render(<ModeloDoEditalTela empreendimento={condominio} onVoltar={() => {}} />);
        await screen.findByText(/Nenhum modelo de edital ativo/);
        fireEvent.click(screen.getByRole('button', { name: /^Criar a partir do padrão/ }));
        await waitFor(() => expect(modeloSvc.create).toHaveBeenCalledTimes(1));
        expect(modeloSvc.create.mock.calls[0][0]).toMatchObject({ status: 'rascunho', nome: 'Edital de assembleia (padrão)' });
    });

    it('RLS (42501) ao criar: aviso em português dizendo que falta ser membro da org do condomínio', async () => {
        modeloSvc.list.mockResolvedValue([]);
        modeloSvc.create.mockRejectedValue({ code: '42501', message: 'new row violates row-level security policy for table "doc_gen_modelos"' });
        render(<ToastProvider><ModeloDoEditalTela empreendimento={condominio} onVoltar={() => {}} /></ToastProvider>);
        await screen.findByText(/Nenhum modelo de edital ativo/);
        fireEvent.click(screen.getByRole('button', { name: /Criar a partir do padrão/ }));
        expect(await screen.findByText(/Você não é membro da organização do condomínio \(Condomínio Bella Vista \(org\)\)/)).toBeInTheDocument();
        expect(screen.queryByText(/row-level security/)).toBeNull();
    });

    it('"Abrir o modelo em uso" abre o MESMO editor dos ofícios com o modelo do edital', async () => {
        modeloSvc.list.mockResolvedValue([modelo('a1', 'Edital da Alpa', 'EDITAL_ASSEMBLEIA', 'ativo')]);
        render(<ModeloDoEditalTela empreendimento={condominio} onVoltar={() => {}} />);
        fireEvent.click(await screen.findByRole('button', { name: 'Abrir o modelo em uso' }));
        expect(await screen.findByRole('heading', { name: 'Editar modelo' })).toBeInTheDocument();
        expect(screen.getByDisplayValue('Edital da Alpa')).toBeInTheDocument();
    });
});

describe('AssembleiasTab — entrada "Modelo do edital"', () => {
    const ops = { listar: vi.fn(async () => []) } as unknown as OperacoesAssembleia;

    it('mostra o botão e ele abre a tela do modelo (callback do pai)', async () => {
        const abrir = vi.fn();
        render(<AssembleiasTab empreendimento={condominio} ops={ops} registrarAcaoDoTitulo={() => {}} onAbrirAssembleia={() => {}} onAbrirModeloDoEdital={abrir} />);
        fireEvent.click(await screen.findByRole('button', { name: /Modelo do edital/ }));
        expect(abrir).toHaveBeenCalledTimes(1);
    });

    it('sem o callback (outro uso da aba), o botão não aparece', async () => {
        render(<AssembleiasTab empreendimento={condominio} ops={ops} registrarAcaoDoTitulo={() => {}} onAbrirAssembleia={() => {}} />);
        await waitFor(() => expect(ops.listar).toHaveBeenCalled());
        expect(screen.queryByRole('button', { name: /Modelo do edital/ })).toBeNull();
    });
});
