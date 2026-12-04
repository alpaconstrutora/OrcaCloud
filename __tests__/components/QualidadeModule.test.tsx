// @vitest-environment jsdom
/**
 * Módulo Qualidade (SiAC), fase 1 — casca, painel do nível e lista controlada
 * (docs/planos/2026-11-25-qualidade-siac-pbqph.md, "Telas (rascunho)" e "Regras de cálculo da tela").
 * O serviço é simulado: aqui se prova o que a tela MOSTRA a partir do que ele devolve.
 *
 *  (a) lista vazia → o vazio orienta: "Carregar a lista mínima do Anexo 4 (27 serviços)",
 *      e o clique grava na organização do topo (REGRA #5: o topo manda, não se pergunta);
 *  (b) 27 serviços no nível B → "procedimento aprovado 0/11" e "começa na fase 2" (nunca zero),
 *      e a coluna Treinados não tem fração "x de y" (sem denominador na fase 1);
 *  (c) 19 materiais → "abaixo do mínimo do Anexo 4: 19 de 20";
 *  (d) "Todas" com itens de 2 organizações → uma linha por organização, com o nome dela;
 *  (e) sem permissão de editar → o botão de carga desligado diz por quê no `title`;
 *  (f) clicar na linha abre o Sheet do item; salvar grava, recarrega e o Sheet fica aberto (§25)
 *      mostrando o item como veio da recarga;
 *  (g) o item some da lista depois de gravar um código → o próximo código soma ao gravado, não ao
 *      item de quando o Sheet abriu;
 *  (i) a aba "Por obra" mostra a visão por obra com os itens ativos da lista carregada;
 *  (j) arquivar pelo Sheet tira o item da lista e do N; "Mostrar arquivados (N)" o mostra; reativar volta
 *      (pendência da fase 1 corrigida em 25/11), com a justificativa; arquivado nunca aparece em "Por obra";
 *      "Mostrar arquivados" vale por sub-aba (não vaza de Serviços para Materiais);
 *  (h) "Registrar treinamento em obra" do Sheet do item abre o registro; gravar avisa quantos
 *      registros entraram e recarrega (os Treinados do item vêm da recarga).
 *
 * Fase 2 (Task 8): o painel conta "aplicados com registro" e "em obra em andamento" pelas inspeções
 * aprovadas (`contarAplicados`); a coluna "Executores treinados" mostra "x de y" da inspeção mais
 * recente; topo numa organização cujo SGQ é outra → faixa e sem lista/painel; a configuração
 * "Sistema da qualidade desta organização" grava pelo `definirSgq` (erro do banco no toast).
 * (b) e (b2) mudaram de texto: "meta N — começa na fase 2" virou "N (meta M)".
 */
import React from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import type { InspecaoAprovada, ItemControlado, RegistroTreinamento, SituacaoItem } from '../../types/qualidadeSiac';
import { MOTIVO_SEM_EDICAO_QUALIDADE } from '../../utils/permissaoQualidadeSiac';

const listarItens = vi.fn();
const listarNiveis = vi.fn();
const carregarAnexo4 = vi.fn();
const carregarSugestaoMateriais = vi.fn();
const resumirProcedimentos = vi.fn();
const listarTreinamentos = vi.fn();
const definirNivel = vi.fn();
const atualizarItem = vi.fn();
const definirCodigos = vi.fn();
const registrarTreinamentoEmObra = vi.fn();
const listEmployees = vi.fn();
const listarExclusoes = vi.fn();
const sgqDaOrganizacao = vi.fn();
const definirSgq = vi.fn();
const inspecoesAprovadas = vi.fn();
const recebimentosConferidos = vi.fn();
const criarFichaModelo = vi.fn();
const ncsDaQualidade = vi.fn();
let codigosDaBase: string[] = [];

vi.mock('../../lib/supabase', () => ({ supabase: {} }));

vi.mock('../../services/qualidadeSiacService', () => ({
    qualidadeSiacService: {
        listarItens: (...a: unknown[]) => listarItens(...a),
        listarNiveis: (...a: unknown[]) => listarNiveis(...a),
        carregarAnexo4: (...a: unknown[]) => carregarAnexo4(...a),
        carregarSugestaoMateriais: (...a: unknown[]) => carregarSugestaoMateriais(...a),
        resumirProcedimentos: (...a: unknown[]) => resumirProcedimentos(...a),
        listarTreinamentos: (...a: unknown[]) => listarTreinamentos(...a),
        definirNivel: (...a: unknown[]) => definirNivel(...a),
        criarItem: vi.fn(),
        atualizarItem: (...a: unknown[]) => atualizarItem(...a),
        definirCodigos: (...a: unknown[]) => definirCodigos(...a),
        registrarTreinamentoEmObra: (...a: unknown[]) => registrarTreinamentoEmObra(...a),
        listarExclusoes: (...a: unknown[]) => listarExclusoes(...a),
        sgqDaOrganizacao: (...a: unknown[]) => sgqDaOrganizacao(...a),
        definirSgq: (...a: unknown[]) => definirSgq(...a),
        inspecoesAprovadas: (...a: unknown[]) => inspecoesAprovadas(...a),
        recebimentosConferidos: (...a: unknown[]) => recebimentosConferidos(...a),
        criarFichaModelo: (...a: unknown[]) => criarFichaModelo(...a),
        ncsDaQualidade: (...a: unknown[]) => ncsDaQualidade(...a),
    },
}));
vi.mock('../../services/trainingsService', () => ({
    trainingsService: { listTrainingCourses: vi.fn(async () => []), createTrainingCourse: vi.fn() },
}));
vi.mock('../../services/laborService', () => ({ laborService: { listEmployees: (...a: unknown[]) => listEmployees(...a) } }));
vi.mock('../../services/documentService', () => ({ documentService: { uploadNewDocument: vi.fn() } }));
// O catálogo da Base instancia o serviço do SINAPI na importação (supabase simulado não tem `from`).
vi.mock('../../components/DatabasePickerModal', () => ({
    default: ({ isOpen, onSelectMany }: { isOpen: boolean; onSelectMany?: (i: Array<{ code: string }>) => void }) =>
        isOpen ? <button type="button" onClick={() => onSelectMany?.(codigosDaBase.map(code => ({ code })))}>confirmar base</button> : null,
}));

// O editor de modelos tem teste próprio: aqui só importa ONDE ele abre e qual modelo.
vi.mock('../../components/OperacionalTemplateManager', () => ({
    default: ({ orgId, somenteTemplateId }: { orgId: string; somenteTemplateId?: string }) => (
        <div data-testid="editor-da-ficha" data-org={orgId} data-template={somenteTemplateId}>editor da ficha</div>
    ),
}));

import { useStore } from '../../store/useStore';
import { ConfirmProvider } from '../../components/ui/confirm';
import QualidadeModule from '../../components/qualidade/QualidadeModule';

const item = (p: Partial<ItemControlado>): ItemControlado => ({
    id: 'i', organization_id: 'org-a', tipo: 'SERVICO', nome: 'Serviço', etapa: 'Estrutura', origem: 'ANEXO4',
    anexo4_numero: null, chave_padrao: null, substitui_item_id: null, situacao: 'ATIVO', justificativa: null,
    procedure_document_id: null, training_course_id: null, ordem: 0, codigos: [], ...p,
});

const servicos = (n: number, org = 'org-a'): ItemControlado[] =>
    Array.from({ length: n }, (_, i) => item({
        id: `${org}-s${i + 1}`, organization_id: org, nome: `Serviço ${i + 1}`, anexo4_numero: i + 1, ordem: i + 1,
        // dois com curso e registro de treinamento: a coluna Treinados tem de mostrar contagem, não fração
        training_course_id: i < 2 ? `curso-${i + 1}` : null,
        // procedimento em rascunho: aparece na linha, mas não conta no "procedimento aprovado"
        procedure_document_id: i < 2 ? 'doc-1' : null,
    }));

const PROCEDIMENTOS = {
    'doc-1': { id: 'doc-1', nome: 'PES-06', revisao: '2', status: 'ativo', approval_status: 'rascunho', versao_ativa_em: '2026-09-01T10:00:00Z', aprovado_em: null },
};

const materiais = (n: number): ItemControlado[] =>
    Array.from({ length: n }, (_, i) => item({
        id: `m${i + 1}`, tipo: 'MATERIAL', nome: `Material ${i + 1}`, etapa: null, origem: 'PROPRIO', ordem: i + 1,
    }));

const TREINOS: Record<string, RegistroTreinamento[]> = {
    'curso-1': [
        { employee_id: 'e1', data_realizacao: '2026-10-01', aprovado: true, externo: false, registrado_em: null },
        { employee_id: 'e2', data_realizacao: '2026-10-01', aprovado: true, externo: true, registrado_em: null },
    ],
    'curso-2': [{ employee_id: 'e3', data_realizacao: '2026-10-01', aprovado: true, externo: false, registrado_em: null }],
};

const montar = (acessoTotal = false) => render(<ConfirmProvider><QualidadeModule acessoTotal={acessoTotal} /></ConfirmProvider>);

/** Células de uma coluna da tabela, achada pelo cabeçalho. */
function celulasDaColuna(rotulo: string): HTMLElement[] {
    const tabela = screen.getByRole('table');
    const cabecalhos = within(tabela).getAllByRole('columnheader');
    const idx = cabecalhos.findIndex(h => h.textContent?.trim().startsWith(rotulo));
    expect(idx).toBeGreaterThanOrEqual(0);
    const linhas = within(tabela).getAllByRole('row').slice(1);
    return linhas.map(l => within(l).getAllByRole('cell')[idx]);
}

beforeEach(() => {
    localStorage.clear();
    listarItens.mockReset().mockResolvedValue([]);
    listarNiveis.mockReset().mockResolvedValue({});
    carregarAnexo4.mockReset().mockResolvedValue(27);
    carregarSugestaoMateriais.mockReset().mockResolvedValue(24);
    resumirProcedimentos.mockReset().mockResolvedValue({});
    listarTreinamentos.mockReset().mockResolvedValue({});
    definirNivel.mockReset().mockResolvedValue(undefined);
    atualizarItem.mockReset().mockResolvedValue(undefined);
    definirCodigos.mockReset().mockResolvedValue(undefined);
    registrarTreinamentoEmObra.mockReset().mockResolvedValue(2);
    listEmployees.mockReset().mockResolvedValue([]);
    listarExclusoes.mockReset().mockResolvedValue([]);
    sgqDaOrganizacao.mockReset().mockImplementation(async (org: string) => org);
    definirSgq.mockReset().mockResolvedValue(undefined);
    inspecoesAprovadas.mockReset().mockResolvedValue([]);
    recebimentosConferidos.mockReset().mockResolvedValue([]);
    criarFichaModelo.mockReset().mockResolvedValue('tpl-novo');
    ncsDaQualidade.mockReset().mockResolvedValue([]);
    codigosDaBase = [];
    useStore.setState({
        activeOrganizationId: 'org-a',
        activeEmpresaId: null,
        companies: [],
        session: null,
        organizations: [
            { id: 'org-a', name: 'Construtora A', address: {}, members: [] },
            { id: 'org-b', name: 'Construtora B', address: {}, members: [] },
        ] as never,
        projects: [{ id: 'p1', name: 'Residencial Sol', organization_id: 'org-a', settings: {}, budget: [] }] as never,
        viewFocus: null,
    });
});

describe('Qualidade (SiAC) — lista controlada e painel do nível', () => {
    it('(a) lista vazia: o vazio oferece carregar o Anexo 4 e grava na organização do topo', async () => {
        const user = userEvent.setup();
        montar();
        await waitFor(() => expect(listarItens).toHaveBeenCalledWith('org-a'));
        const botao = await screen.findByRole('button', { name: 'Carregar a lista mínima do Anexo 4 (27 serviços)' });
        await user.click(botao);
        await waitFor(() => expect(carregarAnexo4).toHaveBeenCalledWith('org-a'));
        // recarrega depois de gravar
        await waitFor(() => expect(listarItens).toHaveBeenCalledTimes(2));
    });

    it('(b) 27 serviços no nível B: procedimento aprovado 0/11, fases futuras rotuladas, Treinados sem fração', async () => {
        listarItens.mockResolvedValue(servicos(27));
        listarTreinamentos.mockResolvedValue(TREINOS);
        resumirProcedimentos.mockResolvedValue(PROCEDIMENTOS);
        montar();
        const painel = await screen.findByRole('region', { name: /Quanto falta para o nível/ });
        await waitFor(() => expect(within(painel).getByText(/procedimento aprovado 0\/11/)).toBeTruthy());
        // fase 2: serviços contam pelas inspeções aprovadas (nenhuma aqui); fase 3a: materiais contam pelos
        // recebimentos conferidos — nenhuma linha fica mais "começa na fase N"
        // (40% de 27 = 11; metade = 6; um quarto = 3)
        expect(within(painel).getByText(/aplicados com registro: 0 \(meta 6\)/)).toBeTruthy();
        expect(within(painel).getByText(/em obra em andamento: 0 \(meta 3\)/)).toBeTruthy();
        expect(within(painel).queryByText(/começa na fase/)).toBeNull();
        await waitFor(() => expect(listarTreinamentos).toHaveBeenCalledWith(['curso-1', 'curso-2']));

        const treinados = celulasDaColuna('Treinados');
        expect(treinados.length).toBe(27);
        await waitFor(() => expect(treinados.some(c => /2 \(1 próprios, 1 empreit\.\)/.test(c.textContent ?? ''))).toBe(true));
        for (const c of celulasDaColuna('Treinados')) expect(c.textContent ?? '').not.toMatch(/\d+ de \d+/);
    });

    it('(c) 19 materiais: aviso de abaixo do mínimo do Anexo 4', async () => {
        listarItens.mockResolvedValue([...servicos(27), ...materiais(19)]);
        montar();
        const painel = await screen.findByRole('region', { name: /Quanto falta para o nível/ });
        await waitFor(() => expect(within(painel).getByText(/abaixo do mínimo do Anexo 4: 19 de 20/)).toBeTruthy());
    });

    it('(d) "Todas" com itens de 2 organizações: uma linha por organização, com o nome dela', async () => {
        useStore.setState({ activeOrganizationId: null });
        listarItens.mockResolvedValue([...servicos(3, 'org-a'), ...servicos(2, 'org-b')]);
        listarNiveis.mockResolvedValue({ 'org-b': 'A' });
        montar();
        await waitFor(() => expect(listarItens).toHaveBeenCalledWith(null));
        const painel = await screen.findByRole('region', { name: /Quanto falta para o nível/ });
        await waitFor(() => expect(within(painel).getAllByRole('listitem').length).toBe(2));
        const [a, b] = within(painel).getAllByRole('listitem');
        expect(a.textContent).toContain('Construtora A');
        expect(a.textContent).toContain('Serviços (3)');
        expect(b.textContent).toContain('Construtora B');
        expect(b.textContent).toContain('Serviços (2)');
        // nível por organização: B é o padrão de quem não tem linha; A veio do banco
        expect((within(a).getByLabelText(/Nível alvo/) as HTMLSelectElement).value).toBe('B');
        expect((within(b).getByLabelText(/Nível alvo/) as HTMLSelectElement).value).toBe('A');
        // fase 2: em "Todas" não há configuração do SGQ nem faixa (é por organização)
        expect(screen.queryByLabelText('Sistema da qualidade desta organização')).toBeNull();
        expect(screen.queryByText(/usa o sistema da qualidade de/)).toBeNull();
        expect(sgqDaOrganizacao).not.toHaveBeenCalled();
        // as inspeções são lidas por organização do painel (cada uma é o SGQ dos próprios itens)
        await waitFor(() => expect(inspecoesAprovadas).toHaveBeenCalledWith('org-a'));
        expect(inspecoesAprovadas).toHaveBeenCalledWith('org-b');
    });

    it('(e) sem permissão de editar: o botão de carga fica desligado e diz por quê', async () => {
        useStore.setState({
            session: { user: { id: 'u1', email: 'Ana@Alpa.com' } },
            organizations: [
                { id: 'org-a', name: 'Construtora A', address: {}, members: [{ email: 'ana@alpa.com', role: 'viewer', permissions: {} }] },
            ] as never,
        });
        montar();
        const botao = await screen.findByRole('button', { name: 'Carregar a lista mínima do Anexo 4 (27 serviços)' }) as HTMLButtonElement;
        expect(botao.disabled).toBe(true);
        expect(botao.title).toBe(MOTIVO_SEM_EDICAO_QUALIDADE);
    });
    // Pendência da fase 1 corrigida em 25/11 (REGRA #5 item 5): a permissão segue a organização que a
    // tela MOSTRA (useOrgContext), não o `activeOrganizationId` cru — com empresa no topo ele é null.
    const ANA_EDITORA_EM_A_VISITANTE_EM_B = () => useStore.setState({
        session: { user: { id: 'u1', email: 'ana@alpa.com' } },
        organizations: [
            { id: 'org-a', name: 'Construtora A', address: {}, members: [{ email: 'ana@alpa.com', role: 'member', permissions: {} }] },
            { id: 'org-b', name: 'Construtora B', address: {}, members: [{ email: 'ana@alpa.com', role: 'viewer', permissions: {} }] },
        ] as never,
    });

    it('(e2) empresa no topo (cru null, org resolvida A): editora em A e visitante em B edita', async () => {
        ANA_EDITORA_EM_A_VISITANTE_EM_B();
        useStore.setState({
            activeOrganizationId: null,
            activeEmpresaId: 'emp-1',
            companies: [{ id: 'emp-1', name: 'Empresa da A', org_id: 'org-a' }] as never,
        });
        montar();
        await waitFor(() => expect(listarItens).toHaveBeenCalledWith('org-a'));
        const botao = await screen.findByRole('button', { name: 'Carregar a lista mínima do Anexo 4 (27 serviços)' }) as HTMLButtonElement;
        expect(botao.disabled).toBe(false);
        expect(screen.queryByText(MOTIVO_SEM_EDICAO_QUALIDADE)).toBeNull();
    });

    it('(e3) "Todas" com a mesma usuária (visitante em B): só leitura, com o motivo', async () => {
        ANA_EDITORA_EM_A_VISITANTE_EM_B();
        useStore.setState({ activeOrganizationId: null, activeEmpresaId: null });
        montar();
        await waitFor(() => expect(listarItens).toHaveBeenCalledWith(null));
        const botao = await screen.findByRole('button', { name: 'Carregar a lista mínima do Anexo 4 (27 serviços)' }) as HTMLButtonElement;
        expect(botao.disabled).toBe(true);
        expect(botao.title).toBe(MOTIVO_SEM_EDICAO_QUALIDADE);
    });

    it('(e4) acesso total (desenvolvedor) edita mesmo visitante na organização do topo', async () => {
        useStore.setState({
            session: { user: { id: 'u1', email: 'ana@alpa.com' } },
            organizations: [
                { id: 'org-a', name: 'Construtora A', address: {}, members: [{ email: 'ana@alpa.com', role: 'viewer', permissions: {} }] },
            ] as never,
        });
        montar(true);
        const botao = await screen.findByRole('button', { name: 'Carregar a lista mínima do Anexo 4 (27 serviços)' }) as HTMLButtonElement;
        expect(botao.disabled).toBe(false);
    });

    it('(b2) nível A: 27 serviços pedem 27 procedimentos, meta 14 aplicados e 7 em obra', async () => {
        listarItens.mockResolvedValue(servicos(27));
        listarNiveis.mockResolvedValue({ 'org-a': 'A' });
        montar();
        const painel = await screen.findByRole('region', { name: /Quanto falta para o nível A/ });
        await waitFor(() => expect(within(painel).getByText(/procedimento aprovado 0\/27/)).toBeTruthy());
        expect(within(painel).getByText(/aplicados com registro: 0 \(meta 14\)/)).toBeTruthy();
        expect(within(painel).getByText(/em obra em andamento: 0 \(meta 7\)/)).toBeTruthy();
    });

    it('troca de organização durante a gravação: a recarga é da organização NOVA (REGRA #5)', async () => {
        const user = userEvent.setup();
        listarItens.mockImplementation(async (org: string | null) => (org === 'org-b' ? servicos(3, 'org-b') : []));
        let terminarCarga: (n: number) => void = () => undefined;
        carregarAnexo4.mockImplementation(() => new Promise<number>(r => { terminarCarga = r; }));
        montar();
        await user.click(await screen.findByRole('button', { name: 'Carregar a lista mínima do Anexo 4 (27 serviços)' }));
        await waitFor(() => expect(carregarAnexo4).toHaveBeenCalledWith('org-a'));

        act(() => { useStore.setState({ activeOrganizationId: 'org-b' }); });
        await waitFor(() => expect(listarItens).toHaveBeenCalledWith('org-b'));
        expect(await screen.findByText('Serviço 1')).toBeTruthy();

        await act(async () => { terminarCarga(27); });
        await waitFor(() => expect(listarItens).toHaveBeenCalledTimes(3));
        expect(listarItens).toHaveBeenLastCalledWith('org-b');
        await waitFor(() => expect(screen.getByText('Serviço 1')).toBeTruthy());
        expect(screen.queryByRole('button', { name: 'Carregar a lista mínima do Anexo 4 (27 serviços)' })).toBeNull();
    });

    it('falha de carga: só a faixa de erro, sem o vazio que oferece carregar', async () => {
        listarItens.mockRejectedValue(new Error('timeout do banco'));
        montar();
        expect(await screen.findByText(/Não foi possível carregar a lista controlada: timeout do banco/)).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Carregar a lista mínima do Anexo 4 (27 serviços)' })).toBeNull();
        expect(screen.queryByText('Nenhum serviço controlado')).toBeNull();
    });

    it('toast da carga conta o que entrou: "27 serviços incluídos"', async () => {
        const user = userEvent.setup();
        montar();
        await user.click(await screen.findByRole('button', { name: 'Carregar a lista mínima do Anexo 4 (27 serviços)' }));
        expect(await screen.findByText('27 serviços incluídos.')).toBeTruthy();
    });

    it('toast da carga sem nada novo: "Nada novo: a lista já estava carregada"', async () => {
        const user = userEvent.setup();
        carregarAnexo4.mockResolvedValue(0);
        montar();
        await user.click(await screen.findByRole('button', { name: 'Carregar a lista mínima do Anexo 4 (27 serviços)' }));
        expect(await screen.findByText('Nada novo: a lista já estava carregada.')).toBeTruthy();
    });

    it('(f) clicar na linha abre o item; salvar grava, recarrega e o Sheet fica aberto com o item recarregado', async () => {
        const user = userEvent.setup();
        let nome = 'Serviço 1';
        listarItens.mockImplementation(async () => [item({ id: 's1', nome, anexo4_numero: 1, ordem: 1 })]);
        atualizarItem.mockImplementation(async (_id: string, patch: { nome: string }) => { nome = patch.nome; });
        montar();
        await user.click(await screen.findByText('Serviço 1'));
        const campo = await screen.findByLabelText('Nome');
        await user.clear(campo);
        await user.type(campo, 'Serviço renomeado');
        await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));
        await waitFor(() => expect(atualizarItem).toHaveBeenCalledWith('s1', expect.objectContaining({ nome: 'Serviço renomeado' })));
        await waitFor(() => expect(listarItens).toHaveBeenCalledTimes(2));
        // continua aberto (§25) e o título já é o do item recarregado
        expect(await screen.findByRole('heading', { name: 'Serviço renomeado' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Salvar alterações' })).toBeTruthy();
    });

    it('(j) arquivar: some da lista e do N; "Mostrar arquivados (1)" mostra; reativar volta', async () => {
        const user = userEvent.setup();
        const situacao: Record<string, SituacaoItem> = {};
        const justificativa: Record<string, string | null> = {};
        listarItens.mockImplementation(async () => servicos(3).map(i => ({
            ...i, situacao: situacao[i.id] ?? 'ATIVO', justificativa: justificativa[i.id] ?? null,
        })));
        atualizarItem.mockImplementation(async (id: string, patch: { situacao?: SituacaoItem; justificativa?: string | null }) => {
            if (patch.situacao) situacao[id] = patch.situacao;
            if (patch.justificativa !== undefined) justificativa[id] = patch.justificativa;
        });
        montar();
        const tabela = await screen.findByRole('table');
        const painel = await screen.findByRole('region', { name: /Quanto falta para o nível/ });
        await waitFor(() => expect(painel.textContent).toContain('Serviços (3)'));
        // sem arquivado, não há o botão
        expect(screen.queryByRole('button', { name: /Mostrar arquivados/ })).toBeNull();

        // arquivar um item ATIVO pelo Sheet
        await user.click(await within(tabela).findByText('Serviço 2'));
        const select = await screen.findByLabelText('Situação') as HTMLSelectElement;
        expect([...select.options].map(o => o.textContent)).toEqual(['Ativo', 'Dispensado', 'Arquivado']);
        await user.selectOptions(select, 'ARQUIVADO');
        await user.type(screen.getByLabelText('Justificativa do arquivamento'), 'Criado por engano');
        await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));
        await waitFor(() => expect(atualizarItem).toHaveBeenCalledWith('org-a-s2', expect.objectContaining({ situacao: 'ARQUIVADO', justificativa: 'Criado por engano' })));
        await waitFor(() => expect(listarItens).toHaveBeenCalledTimes(2));
        await user.click(screen.getByRole('button', { name: 'Voltar' }));

        // some da lista e do N do painel
        await waitFor(() => expect(within(screen.getByRole('table')).queryByText('Serviço 2')).toBeNull());
        expect(screen.getByRole('region', { name: /Quanto falta para o nível/ }).textContent).toContain('Serviços (2)');

        // o botão aparece com a contagem e mostra o arquivado
        const mostrar = screen.getByRole('button', { name: 'Mostrar arquivados (1)' });
        expect(mostrar.getAttribute('aria-pressed')).toBe('false');
        await user.click(mostrar);
        expect(screen.getByRole('button', { name: 'Mostrar arquivados (1)' }).getAttribute('aria-pressed')).toBe('true');
        const linhaArquivada = await within(screen.getByRole('table')).findByText('Serviço 2');
        expect(within(linhaArquivada.closest('tr') as HTMLElement).getByText(/^Arquivado/)).toBeTruthy();
        // mostrar não muda o N: arquivado nunca conta
        expect(screen.getByRole('region', { name: /Quanto falta para o nível/ }).textContent).toContain('Serviços (2)');

        // reabrir e reativar
        await user.click(linhaArquivada);
        await user.selectOptions(await screen.findByLabelText('Situação'), 'ATIVO');
        await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));
        await waitFor(() => expect(atualizarItem).toHaveBeenLastCalledWith('org-a-s2', expect.objectContaining({ situacao: 'ATIVO', justificativa: null })));
        await waitFor(() => expect(listarItens).toHaveBeenCalledTimes(3));
        await user.click(screen.getByRole('button', { name: 'Voltar' }));
        await waitFor(() => expect(screen.queryByRole('button', { name: /Mostrar arquivados/ })).toBeNull());
        expect(within(screen.getByRole('table')).getByText('Serviço 2')).toBeTruthy();
        expect(screen.getByRole('region', { name: /Quanto falta para o nível/ }).textContent).toContain('Serviços (3)');
    });

    it('(j4) "Mostrar arquivados" ligado em Serviços não vaza para Materiais', async () => {
        const user = userEvent.setup();
        listarItens.mockResolvedValue([
            item({ id: 's1', nome: 'Serviço arquivado', anexo4_numero: 1, ordem: 1, situacao: 'ARQUIVADO', justificativa: 'engano' }),
            item({ id: 'm1', tipo: 'MATERIAL', nome: 'Material arquivado', etapa: null, origem: 'PROPRIO', ordem: 1, situacao: 'ARQUIVADO', justificativa: 'engano' }),
            item({ id: 'm2', tipo: 'MATERIAL', nome: 'Material ativo', etapa: null, origem: 'PROPRIO', ordem: 2 }),
        ]);
        montar();
        await user.click(await screen.findByRole('button', { name: 'Mostrar arquivados (1)' }));
        expect(screen.getByRole('button', { name: 'Mostrar arquivados (1)' }).getAttribute('aria-pressed')).toBe('true');
        expect(await screen.findByText('Serviço arquivado')).toBeTruthy();
        await user.click(screen.getByRole('tab', { name: 'Materiais' }));
        expect(await screen.findByText('Material ativo')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Mostrar arquivados (1)' }).getAttribute('aria-pressed')).toBe('false');
        expect(screen.queryByText('Material arquivado')).toBeNull();
    });

    it('(j2) todos os itens arquivados: o vazio manda mostrar os arquivados, não oferece a carga', async () => {
        listarItens.mockResolvedValue(servicos(2).map(i => ({ ...i, situacao: 'ARQUIVADO' as const })));
        montar();
        expect(await screen.findByText('Todos os serviços estão arquivados')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Carregar a lista mínima do Anexo 4 (27 serviços)' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Mostrar arquivados (2)' })).toBeTruthy();
    });

    it('(j3) arquivado não aparece em "Por obra"', async () => {
        const user = userEvent.setup();
        listarItens.mockResolvedValue([
            item({ id: 'a1', nome: 'Serviço ativo', anexo4_numero: 1, ordem: 1 }),
            item({ id: 'a2', nome: 'Serviço arquivado', anexo4_numero: 2, ordem: 2, situacao: 'ARQUIVADO' }),
        ]);
        montar();
        await screen.findByRole('table');
        await user.click(screen.getByRole('tab', { name: 'Por obra' }));
        await waitFor(() => expect(listarExclusoes).toHaveBeenCalledWith('p1'));
        expect(await screen.findByText('Serviço ativo')).toBeTruthy();
        expect(screen.queryByText('Serviço arquivado')).toBeNull();
    });

    it('(g) item some da lista depois de gravar C1: incluir C2 grava [C1, C2]', async () => {
        const user = userEvent.setup();
        listarItens.mockResolvedValueOnce([item({ id: 's1', nome: 'Serviço 1', anexo4_numero: 1, ordem: 1 })]);
        listarItens.mockResolvedValue([]); // a recarga depois de gravar já não traz o item
        montar();
        await user.click(await screen.findByText('Serviço 1'));
        codigosDaBase = ['C1'];
        await user.click(await screen.findByRole('button', { name: 'Buscar composição na Base' }));
        await user.click(screen.getByRole('button', { name: 'confirmar base' }));
        await waitFor(() => expect(definirCodigos).toHaveBeenCalledWith('s1', ['C1']));
        await waitFor(() => expect(listarItens).toHaveBeenCalledTimes(2));
        codigosDaBase = ['C2'];
        await waitFor(() => expect((screen.getByRole('button', { name: 'Buscar composição na Base' }) as HTMLButtonElement).disabled).toBe(false));
        await user.click(screen.getByRole('button', { name: 'Buscar composição na Base' }));
        await user.click(screen.getByRole('button', { name: 'confirmar base' }));
        await waitFor(() => expect(definirCodigos).toHaveBeenCalledTimes(2));
        expect(definirCodigos).toHaveBeenLastCalledWith('s1', ['C1', 'C2']);
    });

    it('(h) Registrar treinamento em obra: abre pelo Sheet do item, grava, avisa e recarrega', async () => {
        const user = userEvent.setup();
        listarItens.mockResolvedValue([item({ id: 's1', nome: 'Serviço 1', anexo4_numero: 1, ordem: 1, training_course_id: 'curso-1' })]);
        listEmployees.mockResolvedValue([
            { id: 'e1', org_id: 'org-a', name: 'Ana Própria', contract_type: 'CLT', status: 'ATIVO', role: 'Pedreira' },
            { id: 'e2', org_id: 'org-a', name: 'Bruno Próprio', contract_type: 'CLT', status: 'ATIVO', role: 'Servente' },
        ]);
        montar();
        await user.click(await screen.findByText('Serviço 1'));
        await user.click(await screen.findByRole('button', { name: 'Registrar treinamento em obra' }));
        expect(await screen.findByRole('heading', { name: 'Registrar treinamento em obra' })).toBeTruthy();
        await user.click(await screen.findByRole('checkbox', { name: /Ana Própria/ }));
        await user.click(screen.getByRole('checkbox', { name: /Bruno Próprio/ }));
        await user.click(screen.getByRole('button', { name: 'Registrar treinamento' }));
        await waitFor(() => expect(registrarTreinamentoEmObra).toHaveBeenCalledWith(expect.objectContaining({
            organizationId: 'org-a', courseId: 'curso-1', employeeIds: ['e1', 'e2'], novosTerceiros: [],
        })));
        expect(await screen.findByText('2 registros de treinamento gravados.')).toBeTruthy();
        await waitFor(() => expect(listarItens).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(listarTreinamentos).toHaveBeenCalledTimes(2));
        // o registro fecha; o Sheet do item continua aberto
        await waitFor(() => expect(screen.queryByRole('heading', { name: 'Registrar treinamento em obra' })).toBeNull());
        expect(screen.getByRole('heading', { name: 'Serviço 1' })).toBeTruthy();
    });

    it('(i) a aba "Por obra" mostra os itens ativos da lista carregada, por obra', async () => {
        const user = userEvent.setup();
        listarItens.mockResolvedValue([item({ id: 's1', nome: 'Serviço 1', anexo4_numero: 1, ordem: 1 })]);
        montar();
        await screen.findByText('Serviço 1');
        await user.click(screen.getByRole('tab', { name: 'Por obra' }));
        expect(await screen.findByRole('heading', { name: 'Qualidade por obra' })).toBeTruthy();
        expect(await screen.findByLabelText('Obra')).toBeTruthy();
        await waitFor(() => expect(listarExclusoes).toHaveBeenCalledWith('p1'));
        expect(await screen.findByText('aplica')).toBeTruthy();
    });
});

describe('Qualidade (SiAC) — fase 2: SGQ da organização e painel com números', () => {
    const PROC_OK = {
        id: 'doc-ok', nome: 'PES-01', revisao: '1', status: 'ativo', approval_status: 'aprovado',
        versao_ativa_em: '2026-09-01T10:00:00Z', aprovado_em: '2026-09-02T10:00:00Z',
    };
    /** 25 serviços; o 1º com procedimento que conta. */
    const vinteECinco = () => servicos(25).map((s, i) => (i === 0 ? { ...s, procedure_document_id: 'doc-ok' } : s));
    // Formato de contagem (RPC quality_inspecoes_aprovadas_do_sgq): sem nomes nem ids.
    const inspecao = (p: Partial<InspecaoAprovada>): InspecaoAprovada => ({
        controlled_item_id: 'org-a-s1', aprovado_em: '2026-11-20T10:00:00Z', obra_em_andamento: true,
        executores_total: 1, executores_treinados: 1, ...p,
    });

    it('painel: 1 inspeção toda treinada em obra "Em andamento" → 1 (meta 5) e 1 (meta 3); materiais contam à parte', async () => {
        listarItens.mockResolvedValue(vinteECinco());
        resumirProcedimentos.mockResolvedValue({ ...PROCEDIMENTOS, 'doc-ok': PROC_OK });
        inspecoesAprovadas.mockResolvedValue([inspecao({})]);
        montar();
        const painel = await screen.findByRole('region', { name: /Quanto falta para o nível B/ });
        await waitFor(() => expect(within(painel).getByText(/aplicados com registro: 1 \(meta 5\)/)).toBeTruthy());
        expect(within(painel).getByText(/em obra em andamento: 1 \(meta 3\)/)).toBeTruthy();
        expect(within(painel).getByText(/Materiais \(0\).*com registro: 0 \(meta 0\) · em obra em andamento: 0 \(meta 0\)/)).toBeTruthy();
        expect(inspecoesAprovadas).toHaveBeenCalledWith('org-a');
    });

    it('linha do serviço: "1 de 2" quando um executor não estava treinado (e não conta no painel); sem inspeção "—"', async () => {
        listarItens.mockResolvedValue(vinteECinco());
        resumirProcedimentos.mockResolvedValue({ ...PROCEDIMENTOS, 'doc-ok': PROC_OK });
        inspecoesAprovadas.mockResolvedValue([inspecao({ executores_total: 2, executores_treinados: 1 })]);
        montar();
        const painel = await screen.findByRole('region', { name: /Quanto falta para o nível B/ });
        await waitFor(() => expect(within(painel).getByText(/aplicados com registro: 0 \(meta 5\)/)).toBeTruthy());
        const tabela = screen.getByRole('table');
        const celulas = celulasDaColuna('Executores treinados');
        expect(celulas.length).toBe(25);
        const linha1 = within(tabela).getByText('Serviço 1').closest('tr') as HTMLElement;
        const idx = within(tabela).getAllByRole('row').indexOf(linha1) - 1;
        expect(celulas[idx].textContent).toBe('1 de 2');
        expect(celulas.filter((_, i) => i !== idx).every(c => c.textContent === '—')).toBe(true);
    });

    it('falha ao ler as inspeções: o painel diz que não contou (nunca um zero que mente) e a lista continua', async () => {
        listarItens.mockResolvedValue(vinteECinco());
        inspecoesAprovadas.mockRejectedValue(new Error('timeout do banco'));
        montar();
        const painel = await screen.findByRole('region', { name: /Quanto falta para o nível B/ });
        await waitFor(() => expect(within(painel).getByText(/Não foi possível contar as inspeções aprovadas: timeout do banco/)).toBeTruthy());
        expect(within(painel).queryByText(/aplicados com registro: 0/)).toBeNull();
        expect(screen.getByRole('table')).toBeTruthy();
        // a coluna também não finge "nenhuma inspeção": diz que não contou, e o title diz por quê
        const celulas = celulasDaColuna('Executores treinados');
        expect(celulas.every(c => c.textContent === 'não contado')).toBe(true);
        expect((celulas[0].querySelector('span') as HTMLElement).title).toMatch(/Não foi possível ler as inspeções aprovadas/);
    });

    it('"Todas": 42501 numa organização não derruba o painel das outras — só a dela fica "não contado"', async () => {
        useStore.setState({ activeOrganizationId: null });
        const daA = servicos(3, 'org-a').map((s, i) => (i === 0 ? { ...s, procedure_document_id: 'doc-ok' } : s));
        listarItens.mockResolvedValue([...daA, ...servicos(2, 'org-b')]);
        resumirProcedimentos.mockResolvedValue({ ...PROCEDIMENTOS, 'doc-ok': PROC_OK });
        inspecoesAprovadas.mockImplementation(async (org: string) => {
            if (org === 'org-b') throw new Error('Sem acesso ao sistema da qualidade desta organização.');
            return [inspecao({ executores_total: 2, executores_treinados: 2 })];
        });
        montar();
        const painel = await screen.findByRole('region', { name: /Quanto falta para o nível/ });
        await waitFor(() => expect(within(painel).getAllByRole('listitem').length).toBe(2));
        const [a, b] = within(painel).getAllByRole('listitem');
        await waitFor(() => expect(a.textContent).toMatch(/aplicados com registro: 1 \(meta/));
        expect(a.textContent).not.toMatch(/não contado/);
        expect(b.textContent).toMatch(/aplicados com registro: não contado/);
        expect(within(painel).getByText(/Não foi possível contar as inspeções aprovadas de Construtora B: Sem acesso/)).toBeTruthy();
        // coluna: a linha da A conta ("2 de 2"); as 2 da B dizem que não contou; o resto da A, "—"
        const tabela = screen.getByRole('table');
        const linhas = within(tabela).getAllByRole('row').slice(1);
        const celulas = celulasDaColuna('Executores treinados');
        const idxA1 = linhas.findIndex(l => l.textContent?.includes('PES-01'));   // Serviço 1 da A
        expect(celulas[idxA1].textContent).toBe('2 de 2');
        expect(celulas.map(c => c.textContent).sort()).toEqual(['2 de 2', 'não contado', 'não contado', '—', '—']);
    });

    it('"Editar ficha" abre o editor FORA do Sheet do item (irmão, não aninhado); fechar recarrega', async () => {
        const user = userEvent.setup();
        listarItens.mockResolvedValue([item({ id: 's1', nome: 'Serviço 1', anexo4_numero: 1, ordem: 1, checklist_template_id: 'tpl-7' })]);
        montar();
        await user.click(await screen.findByText('Serviço 1'));
        const painelDoItem = await screen.findByRole('dialog', { name: 'Serviço 1' });
        await user.click(within(painelDoItem).getByRole('button', { name: 'Editar ficha' }));
        const editor = await screen.findByTestId('editor-da-ficha');
        expect(editor.getAttribute('data-template')).toBe('tpl-7');
        expect(editor.getAttribute('data-org')).toBe('org-a');
        expect(painelDoItem.contains(editor)).toBe(false);
        const painelDoEditor = screen.getByRole('dialog', { name: 'Editar ficha de verificação' });
        expect(painelDoEditor.contains(editor)).toBe(true);
        expect(painelDoItem.contains(painelDoEditor)).toBe(false);
        expect(painelDoEditor.contains(painelDoItem)).toBe(false);
        const cargas = listarItens.mock.calls.length;
        await user.click(within(painelDoEditor).getByRole('button', { name: /Fechar/ }));
        await waitFor(() => expect(screen.queryByTestId('editor-da-ficha')).toBeNull());
        await waitFor(() => expect(listarItens.mock.calls.length).toBe(cargas + 1));
        // o Sheet do item continua aberto
        expect(screen.getByRole('dialog', { name: 'Serviço 1' })).toBeTruthy();
    });

    it('topo numa SPE cujo SGQ é outra organização: faixa, sem lista nem painel; a configuração fica para desfazer', async () => {
        const user = userEvent.setup();
        sgqDaOrganizacao.mockResolvedValue('org-b');
        montar();
        expect(await screen.findByText('Esta organização usa o sistema da qualidade de Construtora B.')).toBeTruthy();
        // teste real 04/12: os recebimentos de material (fase 3a) também contam no painel de lá
        expect(screen.getByText(/as OEs e os recebimentos de material das obras daqui contam no painel de lá\./)).toBeTruthy();
        expect(sgqDaOrganizacao).toHaveBeenCalledWith('org-a');
        expect(screen.queryByRole('table')).toBeNull();
        expect(screen.queryByRole('region', { name: /Quanto falta para o nível/ })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Carregar a lista mínima do Anexo 4 (27 serviços)' })).toBeNull();
        const select = screen.getByLabelText('Sistema da qualidade desta organização') as HTMLSelectElement;
        expect(select.value).toBe('org-b');
        // desfazer: volta ao próprio, sem confirmação
        sgqDaOrganizacao.mockImplementation(async (org: string) => org);
        await user.selectOptions(select, '');
        await waitFor(() => expect(definirSgq).toHaveBeenCalledWith('org-a', null));
        expect(await screen.findByRole('button', { name: 'Carregar a lista mínima do Anexo 4 (27 serviços)' })).toBeTruthy();
    });

    it('configuração do SGQ: apontar para outra organização confirma, grava, avisa e recarrega', async () => {
        const user = userEvent.setup();
        montar();
        const select = await screen.findByLabelText('Sistema da qualidade desta organização') as HTMLSelectElement;
        expect(select.value).toBe('');
        expect([...select.options].map(o => o.textContent)).toEqual(['Usa o próprio sistema da qualidade', 'Construtora B']);
        await user.selectOptions(select, 'org-b');
        await user.click(await screen.findByRole('button', { name: 'Usar o de Construtora B' }));
        await waitFor(() => expect(definirSgq).toHaveBeenCalledWith('org-a', 'org-b'));
        expect(await screen.findByText('Esta organização passou a usar o sistema da qualidade de Construtora B.')).toBeTruthy();
        await waitFor(() => expect(listarItens).toHaveBeenCalledTimes(2));
    });

    it('configuração do SGQ: recusar a confirmação não grava', async () => {
        const user = userEvent.setup();
        montar();
        await user.selectOptions(await screen.findByLabelText('Sistema da qualidade desta organização'), 'org-b');
        await user.click(await screen.findByRole('button', { name: 'Cancelar' }));
        expect(definirSgq).not.toHaveBeenCalled();
        expect((screen.getByLabelText('Sistema da qualidade desta organização') as HTMLSelectElement).value).toBe('');
    });

    it('configuração do SGQ: erro do banco aparece no aviso, com a mensagem dele', async () => {
        const user = userEvent.setup();
        definirSgq.mockRejectedValue(new Error('só dono ou administrador das duas organizações [42501]'));
        montar();
        await user.selectOptions(await screen.findByLabelText('Sistema da qualidade desta organização'), 'org-b');
        await user.click(await screen.findByRole('button', { name: 'Usar o de Construtora B' }));
        expect(await screen.findByText(/Não foi possível gravar o sistema da qualidade: só dono ou administrador das duas organizações \[42501\]/)).toBeTruthy();
        expect((screen.getByLabelText('Sistema da qualidade desta organização') as HTMLSelectElement).value).toBe('');
    });

    it('configuração do SGQ: quem não edita não a vê; a faixa da SPE aparece assim mesmo', async () => {
        useStore.setState({
            session: { user: { id: 'u1', email: 'ana@alpa.com' } },
            organizations: [
                { id: 'org-a', name: 'Construtora A', address: {}, members: [{ email: 'ana@alpa.com', role: 'viewer', permissions: {} }] },
                { id: 'org-b', name: 'Construtora B', address: {}, members: [{ email: 'ana@alpa.com', role: 'viewer', permissions: {} }] },
            ] as never,
        });
        sgqDaOrganizacao.mockResolvedValue('org-b');
        montar();
        expect(await screen.findByText('Esta organização usa o sistema da qualidade de Construtora B.')).toBeTruthy();
        expect(screen.queryByLabelText('Sistema da qualidade desta organização')).toBeNull();
    });
});

describe('Qualidade (SiAC) — fase 3a: material com ficha, painel de materiais e Não conformidades', () => {
    const PROC_OK = {
        id: 'doc-ok', nome: 'PES-M1', revisao: '1', status: 'ativo', approval_status: 'aprovado',
        versao_ativa_em: '2026-09-01T10:00:00Z', aprovado_em: '2026-09-02T10:00:00Z',
    };
    /** 20 materiais (nível B: meta 10 com procedimento, 5 com registro, 3 em obra); m1 e m2 com procedimento que conta. */
    const vinteMateriais = () => materiais(20).map((m, i) => (i < 2 ? { ...m, procedure_document_id: 'doc-ok' } : m));
    const conferido = (p: Partial<{ controlled_item_id: string; obra_em_andamento: boolean; aceito: boolean }>) => ({
        controlled_item_id: 'm1', conferido_em: '2026-12-03T10:00:00Z', obra_em_andamento: true, aceito: true, ...p,
    });

    it('painel: materiais contam pelos recebimentos conferidos — "com registro: N (meta M) · em obra em andamento: N (meta M)"', async () => {
        listarItens.mockResolvedValue(vinteMateriais());
        resumirProcedimentos.mockResolvedValue({ 'doc-ok': PROC_OK });
        recebimentosConferidos.mockResolvedValue([
            conferido({}),                                                    // m1: aceito, obra em andamento
            conferido({ controlled_item_id: 'm2', obra_em_andamento: false }), // m2: aceito, obra parada → só "com registro"
            conferido({ controlled_item_id: 'm3' }),                           // m3: sem procedimento que conta → não conta
            conferido({ controlled_item_id: 'm2', aceito: false }),            // reprovado não muda nada
        ]);
        montar();
        const painel = await screen.findByRole('region', { name: /Quanto falta para o nível B/ });
        await waitFor(() => expect(within(painel).getByText(
            /Materiais \(20\) · procedimento aprovado 2\/10 · com registro: 2 \(meta 5\) · em obra em andamento: 1 \(meta 3\)/,
        )).toBeTruthy());
        expect(within(painel).queryByText(/começa na fase/)).toBeNull();
        expect(recebimentosConferidos).toHaveBeenCalledWith('org-a');
    });

    it('painel: falha ao ler os recebimentos conferidos → materiais "não contado" (nunca zero), serviços seguem contados', async () => {
        listarItens.mockResolvedValue(vinteMateriais());
        recebimentosConferidos.mockRejectedValue(new Error('timeout do banco'));
        montar();
        const painel = await screen.findByRole('region', { name: /Quanto falta para o nível B/ });
        await waitFor(() => expect(within(painel).getByText(/Não foi possível contar os recebimentos conferidos: timeout do banco/)).toBeTruthy());
        expect(within(painel).getByText(/Materiais \(20\).*com registro: não contado \(meta 5\) · em obra em andamento: não contado \(meta 3\)/)).toBeTruthy();
        expect(within(painel).getByText(/Serviços \(0\).*aplicados com registro: 0 \(meta 0\)/)).toBeTruthy();
    });

    it('Sheet do material: "Criar ficha" como o serviço — cria o modelo na organização do item e vincula', async () => {
        const user = userEvent.setup();
        localStorage.setItem('qualidade:lista:tipo', JSON.stringify('MATERIAL'));
        listarItens.mockResolvedValue([item({ id: 'm1', tipo: 'MATERIAL', nome: 'Cimento CP-II', etapa: null, origem: 'PROPRIO', ordem: 1 })]);
        montar();
        await user.click(await screen.findByText('Cimento CP-II'));
        const painelDoItem = await screen.findByRole('dialog', { name: 'Cimento CP-II' });
        expect(within(painelDoItem).getByText('Sem ficha de verificação.')).toBeTruthy();
        await user.click(within(painelDoItem).getByRole('button', { name: 'Criar ficha' }));
        await waitFor(() => expect(criarFichaModelo).toHaveBeenCalledWith('org-a', 'Cimento CP-II', null));
        await waitFor(() => expect(atualizarItem).toHaveBeenCalledWith('m1', { checklist_template_id: 'tpl-novo' }));
    });

    it('Sheet do material com ficha: "Editar ficha" abre o mesmo editor (somenteTemplateId), irmão do Sheet', async () => {
        const user = userEvent.setup();
        localStorage.setItem('qualidade:lista:tipo', JSON.stringify('MATERIAL'));
        listarItens.mockResolvedValue([item({ id: 'm1', tipo: 'MATERIAL', nome: 'Cimento CP-II', etapa: null, origem: 'PROPRIO', ordem: 1, checklist_template_id: 'tpl-m1' })]);
        montar();
        await user.click(await screen.findByText('Cimento CP-II'));
        const painelDoItem = await screen.findByRole('dialog', { name: 'Cimento CP-II' });
        await user.click(within(painelDoItem).getByRole('button', { name: 'Editar ficha' }));
        const editor = await screen.findByTestId('editor-da-ficha');
        expect(editor.getAttribute('data-template')).toBe('tpl-m1');
        expect(painelDoItem.contains(editor)).toBe(false);
    });

    it('lista de materiais: coluna "Ficha" diz quais travam o recebimento', async () => {
        localStorage.setItem('qualidade:lista:tipo', JSON.stringify('MATERIAL'));
        listarItens.mockResolvedValue([
            item({ id: 'm1', tipo: 'MATERIAL', nome: 'Cimento CP-II', etapa: null, origem: 'PROPRIO', ordem: 1, checklist_template_id: 'tpl-m1' }),
            item({ id: 'm2', tipo: 'MATERIAL', nome: 'Areia', etapa: null, origem: 'PROPRIO', ordem: 2 }),
        ]);
        montar();
        await screen.findByText('Cimento CP-II');
        expect(celulasDaColuna('Ficha').map(c => c.textContent)).toEqual(['Com ficha', 'Sem ficha']);
    });

    it('aba "Não conformidades": lê as NCs do sistema da qualidade da organização do topo', async () => {
        const user = userEvent.setup();
        montar();
        await waitFor(() => expect(listarItens).toHaveBeenCalled());
        await user.click(await screen.findByRole('tab', { name: 'Não conformidades' }));
        await waitFor(() => expect(ncsDaQualidade).toHaveBeenCalledWith('org-a'));
        expect(screen.getByRole('heading', { level: 1, name: 'Não conformidades' })).toBeTruthy();
    });
});
