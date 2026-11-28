// @vitest-environment jsdom
// 28/11/2026: sem as policies "do dono" em projects, a RLS recusa obra sem organização. Criar
// ("Sem vínculo" em "Todas") e importar Excel resolvem a organização pelo useOrgWriteTarget
// ('single'): com uma organização no topo usa ela; em "Todas" pergunta; cancelar avisa.
import { renderHook, act } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const saveProject = vi.fn(async (p: { name: string }) => ({ id: 'novo', name: p.name }));
const resolveWriteOrg = vi.fn();

vi.mock('../services/projectService', () => ({
    projectService: { saveProject: (p: { name: string }) => saveProject(p), loadProject: vi.fn(async () => null) },
}));
vi.mock('../hooks/useOrgContext', () => ({
    useOrgWriteTarget: () => ({ resolveWriteOrg, orgTargetModal: null }),
}));
vi.mock('../components/ui/confirm', () => ({ useConfirm: () => vi.fn(async () => true) }));

import { useProjectOperations } from '../hooks/useProjectOperations';

function montar(mode: 'create' | 'edit' | 'import', activeOrganizationId: string | null) {
    const showToast = vi.fn();
    const props = {
        organizations: [], projects: [], projectSettings: null, projectModalMode: mode, projectId: null, budget: [],
        activeOrganizationId, activeView: 'dashboard', session: null,
        fetchProjects: vi.fn(), fetchOrganizations: vi.fn(), setProjectSettings: vi.fn(), setBudget: vi.fn(),
        setProjectId: vi.fn(), setIsProjectModalOpen: vi.fn(), setProjectModalInitialClassification: vi.fn(),
        showToast, setActiveView: vi.fn(), editingOrganizationId: null, setIsCreatingOrganization: vi.fn(),
        setEditingOrganizationId: vi.fn(), editingContract: null, setIsCreatingContract: vi.fn(),
        setEditingContract: vi.fn(), setContractsVersion: vi.fn(),
    } as unknown as Parameters<typeof useProjectOperations>[0];
    const { result } = renderHook(() => useProjectOperations(props));
    return { result, showToast };
}

const salvoCom = () => (saveProject.mock.calls[0][0] as unknown as { settings: { organizationId?: string } }).settings;

describe('useProjectOperations — obra nova sempre com organização', () => {
    beforeEach(() => { saveProject.mockClear(); resolveWriteOrg.mockReset(); });

    it('importar Excel grava a organização resolvida (a planilha não traz)', async () => {
        resolveWriteOrg.mockResolvedValue({ kind: 'org', orgId: 'org-a' });
        const { result } = montar('import', null);
        await act(() => result.current.handleImportProject({ name: 'Obra da planilha', budget: [] }));
        expect(resolveWriteOrg).toHaveBeenCalledWith('single');
        expect(salvoCom().organizationId).toBe('org-a');
    });

    it('importar e cancelar a escolha: não grava e diz por quê', async () => {
        resolveWriteOrg.mockResolvedValue(null);
        const { result, showToast } = montar('import', null);
        await act(() => result.current.handleImportProject({ name: 'X', budget: [] }));
        expect(saveProject).not.toHaveBeenCalled();
        expect(showToast).toHaveBeenCalledWith(expect.stringContaining('escolha a organização'), 'error');
    });

    it('criar em "Todas" com "Sem vínculo" pergunta a organização e grava nela', async () => {
        resolveWriteOrg.mockResolvedValue({ kind: 'org', orgId: 'org-b' });
        const { result } = montar('create', null);
        await act(() => result.current.handleUpsertProject({ name: 'Obra nova' }));
        expect(resolveWriteOrg).toHaveBeenCalledWith('single');
        expect(salvoCom().organizationId).toBe('org-b');
    });

    it('criar com organização no topo não pergunta', async () => {
        const { result } = montar('create', 'org-topo');
        await act(() => result.current.handleUpsertProject({ name: 'Obra nova' }));
        expect(resolveWriteOrg).not.toHaveBeenCalled();
        expect(salvoCom().organizationId).toBe('org-topo');
    });

    it('criar com empresa e sem organização não pergunta (a organização vem da empresa)', async () => {
        const { result } = montar('create', null);
        await act(() => result.current.handleUpsertProject({ name: 'Obra nova', empresaId: 'emp-1' }));
        expect(resolveWriteOrg).not.toHaveBeenCalled();
        expect(saveProject).toHaveBeenCalled();
    });

    it('criar e cancelar a escolha: não grava e diz por quê', async () => {
        resolveWriteOrg.mockResolvedValue(null);
        const { result, showToast } = montar('create', null);
        await act(() => result.current.handleUpsertProject({ name: 'Obra nova' }));
        expect(saveProject).not.toHaveBeenCalled();
        expect(showToast).toHaveBeenCalledWith(expect.stringContaining('escolha a organização'), 'error');
    });
});
