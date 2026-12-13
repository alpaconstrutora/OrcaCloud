import { describe, it, expect, vi, beforeEach } from 'vitest';

const loadProject = vi.fn();
const saveProject = vi.fn();
const getTemplate = vi.fn();
vi.mock('../services/projectService', () => ({
  projectService: { loadProject: (...a: unknown[]) => loadProject(...a), saveProject: (...a: unknown[]) => saveProject(...a) },
}));
vi.mock('../services/projectTypeTemplatesService', () => ({
  projectTypeTemplatesService: { getTemplate: (...a: unknown[]) => getTemplate(...a) },
}));

import { criarOrcamentoDaObra, herdarDaObra } from '../services/orcamentoDaObraService';
import type { ProjectSettings } from '../types';

const OBRA = {
  id: 'obra-1',
  organization_id: 'org-obra',
  settings: { classification: 'OBRA', tipoObra: 'RESIDENCIAL', location: 'MG', standard: 'R8-N' },
};
const TEMPLATE = { eap_phases: [{ code: '01', name: 'Serviços preliminares' }, { code: '02', name: 'Fundação' }] };

beforeEach(() => {
  vi.clearAllMocks();
  getTemplate.mockResolvedValue(TEMPLATE);
});

describe('herdarDaObra', () => {
  it('herda a organização da obra, ao criar e ao editar', async () => {
    const s = { classification: 'PLANEJAMENTO', organizationId: 'org-do-modal' } as unknown as ProjectSettings;
    expect((await herdarDaObra(s, OBRA, { criando: false })).organizationId).toBe('org-obra');
    expect((await herdarDaObra(s, OBRA, { criando: true })).organizationId).toBe('org-obra');
  });

  it('ao CRIAR um orçamento sem EAP, monta a EAP do template do tipo de obra', async () => {
    const s = { classification: 'ORCAMENTO', wbs: [] } as unknown as ProjectSettings;
    const r = await herdarDaObra(s, OBRA, { criando: true });
    expect(getTemplate).toHaveBeenCalledWith('RESIDENCIAL', 'org-obra');
    expect(r.wbs).toEqual([
      { id: 'eap-padrao', name: 'EAP Padrão', phases: [
        { id: 'eap-01', name: '01 Serviços preliminares', subPhases: [] },
        { id: 'eap-02', name: '02 Fundação', subPhases: [] },
      ] },
    ]);
  });

  it('não mexe na EAP ao editar, nem em orçamento que já tem EAP, nem em planejamento', async () => {
    const comEap = { classification: 'ORCAMENTO', wbs: [{ id: 'g', name: 'G', phases: [] }] } as unknown as ProjectSettings;
    expect((await herdarDaObra(comEap, OBRA, { criando: true })).wbs).toEqual(comEap.wbs);
    const editando = { classification: 'ORCAMENTO', wbs: [] } as unknown as ProjectSettings;
    expect((await herdarDaObra(editando, OBRA, { criando: false })).wbs).toEqual([]);
    const plan = { classification: 'PLANEJAMENTO' } as unknown as ProjectSettings;
    expect((await herdarDaObra(plan, OBRA, { criando: true })).wbs).toBeUndefined();
    expect(getTemplate).not.toHaveBeenCalled();
  });

  it('template indisponível não impede: segue sem EAP', async () => {
    getTemplate.mockRejectedValue(new Error('fora do ar'));
    const s = { classification: 'ORCAMENTO', wbs: [] } as unknown as ProjectSettings;
    expect((await herdarDaObra(s, OBRA, { criando: true })).wbs).toEqual([]);
  });
});

describe('criarOrcamentoDaObra', () => {
  it('cria pelo saveProject um ORCAMENTO pendurado na obra, na org e UF dela, com a EAP do template', async () => {
    loadProject.mockResolvedValue(OBRA);
    saveProject.mockResolvedValue({ id: 'orc-novo' });

    expect(await criarOrcamentoDaObra('obra-1', '  Garden — Planta ')).toEqual({ id: 'orc-novo', name: 'Garden — Planta' });

    const { name, settings, budget } = saveProject.mock.calls[0][0];
    expect(name).toBe('Garden — Planta');
    expect(budget).toEqual([]);
    expect(settings).toMatchObject({
      name: 'Garden — Planta',
      classification: 'ORCAMENTO',
      linkedProjectId: 'obra-1',
      organizationId: 'org-obra',
      location: 'MG',
      standard: 'R8-N',
    });
    expect(settings.wbs[0].phases).toHaveLength(2);
    // Sem código: quem numera é o saveProject (get_next_orcamento_code).
    expect(settings.code).toBeFalsy();
  });

  it('obra sem template de EAP: o orçamento nasce com a EAP padrão, como no modal', async () => {
    loadProject.mockResolvedValue(OBRA);
    saveProject.mockResolvedValue({ id: 'orc-novo' });
    getTemplate.mockResolvedValue(null);
    await criarOrcamentoDaObra('obra-1', 'Orç');
    const { INITIAL_PROJECT_SETTINGS } = await import('../constants');
    expect(saveProject.mock.calls[0][0].settings.wbs).toEqual(INITIAL_PROJECT_SETTINGS.wbs);
  });

  it('recusa pai que não é OBRA, obra inexistente e nome vazio — sem gravar', async () => {
    loadProject.mockResolvedValue({ ...OBRA, settings: { classification: 'ORCAMENTO' } });
    await expect(criarOrcamentoDaObra('x', 'Orç')).rejects.toThrow(/OBRA/);
    loadProject.mockResolvedValue(null);
    await expect(criarOrcamentoDaObra('x', 'Orç')).rejects.toThrow(/não encontrada/);
    loadProject.mockResolvedValue(OBRA);
    await expect(criarOrcamentoDaObra('obra-1', '   ')).rejects.toThrow(/nome/);
    expect(saveProject).not.toHaveBeenCalled();
  });
});
