import { projectService } from './projectService';
import { projectTypeTemplatesService } from './projectTypeTemplatesService';
import { INITIAL_PROJECT_SETTINGS } from '../constants';
import { isObra, isOrcamento, type ClassifiableProject } from '../utils/projectClassification';
import type { ProjectSettings } from '../types';
import type { TipoObra } from '../types/project';
import type { WBSGroup, WBSPhase } from '../types/budget';

/** O mínimo da obra (projeto pai) que a herança lê. */
export interface ObraParaHeranca {
  organization_id?: string | null;
  settings?: Partial<ProjectSettings> | null;
}

/** EAP vazia ou idêntica à padrão (`INITIAL_PROJECT_SETTINGS.wbs`): ninguém a montou ainda. */
function eapAindaNaoMontada(wbs: ProjectSettings['wbs'] | undefined): boolean {
  return !wbs || wbs.length === 0 || JSON.stringify(wbs) === JSON.stringify(INITIAL_PROJECT_SETTINGS.wbs);
}

/**
 * O que um orçamento/planejamento vinculado herda da obra (`linkedProjectId`).
 *
 * 1. **Organização, sempre** (criar e editar): o vinculado mora na organização
 *    da obra, que remonta ao Empreendimento. Sem isto a org vinha do seletor do
 *    modal e podia divergir da obra, criando "mistura". A trava do banco é a
 *    rede de segurança.
 * 2. **EAP do template do tipo de obra, só ao CRIAR um ORCAMENTO** com a EAP
 *    vazia ou ainda a padrão de `INITIAL_PROJECT_SETTINGS` — o modal parte dela,
 *    e até 13/12/2026 isso fazia o template nunca entrar por lá
 *    (`project_type_templates.eap_phases`). Falha ao ler o template, ou tipo sem
 *    template, não impede a criação: a EAP fica como veio.
 *
 * Um lugar só para as duas portas que criam orçamento de obra: o modal de
 * projeto (`useProjectOperations`) e a Planta ("Criar orçamento").
 */
export async function herdarDaObra(
  settings: ProjectSettings,
  obra: ObraParaHeranca,
  opcoes: { criando: boolean },
): Promise<ProjectSettings> {
  const resultado = { ...settings };
  const orgDaObra = obra.organization_id || (obra.settings as { organizationId?: string } | null)?.organizationId;
  if (orgDaObra) resultado.organizationId = orgDaObra;

  if (opcoes.criando && isOrcamento({ settings: resultado }) && eapAindaNaoMontada(resultado.wbs)) {
    try {
      const tipoObra = (obra.settings as { tipoObra?: TipoObra } | null)?.tipoObra;
      if (tipoObra) {
        const tmpl = await projectTypeTemplatesService.getTemplate(tipoObra, resultado.organizationId);
        if (tmpl && tmpl.eap_phases.length > 0) {
          const phases: WBSPhase[] = tmpl.eap_phases.map((p) => ({
            id: `eap-${p.code}`,
            name: `${p.code} ${p.name}`,
            subPhases: [],
          }));
          const grupo: WBSGroup = { id: 'eap-padrao', name: 'EAP Padrão', phases };
          resultado.wbs = [grupo];
        }
      }
    } catch {
      // Não crítico: segue sem a EAP pré-montada.
    }
  }
  return resultado;
}

/**
 * Cria um ORCAMENTO pendurado na obra, como o modal de projeto faria.
 *
 * O código sequencial (`get_next_orcamento_code`) e a recusa de nome repetido
 * vêm do `projectService.saveProject` — o mesmo caminho do modal, nunca um
 * INSERT direto.
 */
export async function criarOrcamentoDaObra(obraId: string, nome: string): Promise<{ id: string; name: string }> {
  const obra = await projectService.loadProject(obraId);
  if (!obra) throw new Error('Obra não encontrada — não há onde pendurar o orçamento.');
  if (!isObra(obra as ClassifiableProject)) {
    throw new Error('O orçamento só se pendura numa OBRA.');
  }
  const nomeLimpo = nome.trim();
  if (!nomeLimpo) throw new Error('Dê um nome ao orçamento.');

  const daObra = (obra.settings ?? {}) as Partial<ProjectSettings>;
  const base: ProjectSettings = {
    ...INITIAL_PROJECT_SETTINGS,
    name: nomeLimpo,
    classification: 'ORCAMENTO',
    linkedProjectId: obraId,
    // Preço e padrão da obra: o orçamento nasce orçando na UF dela.
    ...(daObra.location ? { location: daObra.location } : {}),
    ...(daObra.standard ? { standard: daObra.standard } : {}),
    // EAP: a padrão de INITIAL_PROJECT_SETTINGS, como no modal; a herança a troca
    // pela do template do tipo de obra quando houver.
  } as ProjectSettings;
  const settings = await herdarDaObra(base, obra as ObraParaHeranca, { criando: true });

  const salvo = await projectService.saveProject({ name: nomeLimpo, settings, budget: [] });
  if (!salvo) throw new Error('O orçamento não foi criado.');
  return { id: (salvo as { id: string }).id, name: nomeLimpo };
}
