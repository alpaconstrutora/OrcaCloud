import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * TRAVA (REGRA #5, 18/12/2026): os modelos da Planta Inteligente são UM cadastro para todas as organizações.
 * A mesma janela aparecia 8 vezes porque cada organização tinha a sua cópia. Aqui, o código que lê e grava o catálogo
 * não pode voltar a conhecer organização.
 */
const ARQUIVOS = [
  'services/blueprintOpeningTypeService.ts',
  'services/blueprintElementTypeService.ts',
  'components/blueprint/SeletorDeTipo.tsx',
  'components/blueprint/PainelEsquadria.tsx',
  'components/blueprint/PainelEsquadrias.tsx',
  'components/blueprint/TelaCatalogoDeTipos.tsx',
  'components/blueprint/TabelaDeModelosDeEsquadria.tsx',
  'components/blueprint/TelaModelosDeComponentes.tsx',
  'components/blueprint/useVariacoesDoCatalogo.ts',
  'services/blueprintUsoDoAmbienteService.ts',
  'services/blueprintKitService.ts',
  'services/blueprintTabelaService.ts',
  'services/blueprintViewTemplateService.ts',
  'services/blueprintParameterDefinitionService.ts',
  'services/blueprintRuleSetService.ts',
  'hooks/useUsosDoAmbiente.ts',
  'components/blueprint/GerenciarUsosDoAmbiente.tsx',
  'components/blueprint/MenuVista.tsx',
  'components/blueprint/PainelKitsDeInsercao.tsx',
  'components/blueprint/PainelParametros.tsx',
  'components/blueprint/TelaParametros.tsx',
  'components/blueprint/TelaTabelas.tsx',
  'components/regulatoryMap/LegislacaoDoMapa.tsx',
];

describe('catálogo da ferramenta: um cadastro só', () => {
  it.each(ARQUIVOS)('%s não escolhe organização', (arquivo) => {
    const codigo = readFileSync(arquivo, 'utf8');
    expect(codigo).not.toMatch(/organization_?id|useOrgWriteTarget|forEachTargetOrg|useOrgContext/i);
  });

  // Modelo de processo: o cadastro é um só, mas o USO (dono, responsáveis, valor mínimo) é de cada organização, e os dois
  // moram nos mesmos arquivos. A trava olha as consultas: nenhuma a `process_templates` ou às etapas escolhe organização.
  it.each(['services/processService.ts', 'services/processMotor.ts', 'services/processFlowShared.ts'])('%s: o modelo de processo não tem organização', (arquivo) => {
    const consultas = readFileSync(arquivo, 'utf8').match(/\.from\('process_template(?:s|_steps)'\)[\s\S]*?;/g) ?? [];
    expect(consultas.length).toBeGreaterThan(0);
    for (const c of consultas) expect(c).not.toMatch(/organization_?id/i);
  });
});
