import { describe, it, expect, vi, beforeEach } from 'vitest';

const listProjects = vi.fn();
vi.mock('../services/projectService', () => ({
  projectService: { listProjects: (...a: unknown[]) => listProjects(...a) },
}));
vi.mock('../lib/supabase', () => ({ supabase: {} }));

import { listOrcamentosDaOrganizacao } from '../services/blueprintService';

describe('listOrcamentosDaOrganizacao — destino da Planta', () => {
  beforeEach(() => listProjects.mockReset());

  it('pede só ORCAMENTO da organização, pela origem que corta projeto de sistema', async () => {
    // Até 13/12/2026 a lista lia `projects` direto e trazia obra, diário e
    // "Gestão Comercial" no seletor de destino (REGRAS #2 e #3).
    listProjects.mockResolvedValue([]);
    await listOrcamentosDaOrganizacao('org-1');
    expect(listProjects).toHaveBeenCalledWith({ organizationId: 'org-1', classifications: ['ORCAMENTO'], lean: true });
    // Sem `includeSystemProjects`: o default do listProjects corta "Gestão Comercial".
    expect(listProjects.mock.calls[0][0]).not.toHaveProperty('includeSystemProjects');
  });

  it('devolve id e nome, em ordem alfabética', async () => {
    listProjects.mockResolvedValue([
      { id: 'b', name: 'Torre B', settings: {} },
      { id: 'a', name: 'Garden', settings: {} },
    ]);
    expect(await listOrcamentosDaOrganizacao('org-1')).toEqual([
      { id: 'a', name: 'Garden' },
      { id: 'b', name: 'Torre B' },
    ]);
  });
});
