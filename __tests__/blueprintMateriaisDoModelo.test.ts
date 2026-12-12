/**
 * O MODELO LEVA OS MATERIAIS DAS PARTES ATÉ A PEÇA (frente 3c, entrega 2, 11/12/2026). Aplicar, aplicar às N, atualizar
 * as peças e gravar as variações. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, emptyModel, point, type BlueprintModel } from '../utils/blueprintKernel';
import { comandoDoModelo, comandosParaAplicarATodas } from '../utils/blueprintAplicarModelo';
import { comandosParaAtualizarPecasDoCatalogo } from '../utils/blueprintGravarModeloDoCatalogo';
import { propriedadesDasVariacoes } from '../utils/blueprintVariacoesDoCatalogo';
import { assinaturaDoTipo, propriedadesDoComponente, type PropriedadesDeComponente, type PropriedadesDeEscada } from '../utils/blueprintTipos';

const vaso = (extra: Partial<PropriedadesDeComponente> = {}): PropriedadesDeComponente => ({
  familia: 'COMPONENTE',
  tipoId: 'VASO',
  familiaDoComponente: 'LOUCA',
  larguraMm: 400,
  profundidadeMm: 650,
  alturaMm: 400,
  grupo: 'Vaso R',
  ...extra,
});
const escada = (extra: Partial<PropriedadesDeEscada> = {}): PropriedadesDeEscada => ({ familia: 'ESCADA', tipo: 'ESCADA', larguraMm: 1200, alvoEspelhoMm: 175, grupo: 'E1', ...extra });

function desenho(): BlueprintModel {
  const m0 = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }]).model;
  const t = m0.levels[0].id;
  return applyBatch(m0, [
    { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0), larguraMm: 400, profundidadeMm: 650, alturaMm: 400 },
    { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(2000, 0), larguraMm: 400, profundidadeMm: 650, alturaMm: 400 },
    { type: 'AddEscada', levelId: t, pontos: [point(0, 3000), point(4000, 3000)], larguraMm: 1200, alvoEspelhoMm: 175 },
    { type: 'AddEscada', levelId: t, pontos: [point(0, 6000), point(4000, 6000)], larguraMm: 1200, alvoEspelhoMm: 175 },
  ]).model;
}
const rodar = (m: BlueprintModel, cmds: Parameters<typeof applyBatch>[1]) => applyBatch(m, cmds).model;

describe('aplicar o modelo', () => {
  it('copia os materiais do modelo; modelo sem materiais tira os da peça', () => {
    const m = desenho();
    const c = m.componentes![0];
    const peca = { familia: 'COMPONENTE' as const, id: c.id, tipoId: c.tipoId };
    const com = rodar(m, [comandoDoModelo(peca, 'Vaso R · 40', vaso({ materiais: { CORPO: 'LOU-1' } }))]);
    expect(com.componentes![0].materiais).toEqual({ CORPO: 'LOU-1' });
    const sem = rodar(com, [comandoDoModelo(peca, 'Vaso S · 40', vaso())]);
    expect('materiais' in sem.componentes![0]).toBe(false);
  });

  it('escada: aplicar e aplicar às N gravam os materiais', () => {
    const m = desenho();
    const [e1, e2] = m.stairs;
    const props = escada({ materiais: { DEGRAU: 'GR' } });
    const um = rodar(m, [comandoDoModelo({ familia: 'ESCADA', id: e1.id }, 'E1 · 120', props)]);
    expect(um.stairs[0].materiais).toEqual({ DEGRAU: 'GR' });
    const todas = rodar(m, comandosParaAplicarATodas(m, { familia: 'ESCADA', id: e1.id }, 'E1 · 120', props));
    expect(todas.stairs.find((e) => e.id === e2.id)!.materiais).toEqual({ DEGRAU: 'GR' });
  });

  it('a peça com os materiais do modelo tem a assinatura do modelo', () => {
    const m = desenho();
    const c = m.componentes![0];
    const props = vaso({ materiais: { CORPO: 'LOU-1' } });
    const com = rodar(m, [comandoDoModelo({ familia: 'COMPONENTE', id: c.id, tipoId: c.tipoId }, 'Vaso R · 40', props)]);
    const { grupo: _g, ...semGrupo } = props;
    expect(assinaturaDoTipo(propriedadesDoComponente(com.componentes![0]))).toBe(assinaturaDoTipo(semGrupo));
  });
});

describe('atualizar as peças', () => {
  it('material igual ao do modelo antigo segue o novo; material próprio da peça fica', () => {
    const m0 = desenho();
    const [a, b] = m0.componentes!;
    const m = rodar(m0, [
      { type: 'SetComponenteProps', componenteId: a.id, modelo: 'Vaso R · 40', materiais: { CORPO: 'LOU-1' } },
      { type: 'SetComponenteProps', componenteId: b.id, modelo: 'Vaso R · 40', materiais: { CORPO: 'LOU-9' } },
    ]);
    const r = comandosParaAtualizarPecasDoCatalogo(m, 'COMPONENTE', [
      { antes: { nome: 'Vaso R · 40', propriedades: vaso({ materiais: { CORPO: 'LOU-1' } }) }, depois: { nome: 'Vaso R · 40', propriedades: vaso({ materiais: { CORPO: 'LOU-2', ASSENTO: 'PP' } }) } },
    ]);
    const depois = rodar(m, r.comandos);
    expect(depois.componentes!.find((c) => c.id === a.id)!.materiais).toEqual({ CORPO: 'LOU-2', ASSENTO: 'PP' });
    expect(depois.componentes!.find((c) => c.id === b.id)!.materiais).toEqual({ CORPO: 'LOU-9' });
  });

  it('escada: o material segue o modelo', () => {
    const m0 = desenho();
    const m = rodar(m0, [{ type: 'SetEscadaProps', escadaId: m0.stairs[0].id, modelo: 'E1 · 120' }]);
    const r = comandosParaAtualizarPecasDoCatalogo(m, 'ESCADA', [{ antes: { nome: 'E1 · 120', propriedades: escada() }, depois: { nome: 'E1 · 120', propriedades: escada({ materiais: { DEGRAU: 'GR', ESPELHO: 'GR' } }) } }]);
    expect(rodar(m, r.comandos).stairs[0].materiais).toEqual({ DEGRAU: 'GR', ESPELHO: 'GR' });
  });
});

describe('gravar as variações', () => {
  it('grava os materiais só quando há, sem partes fora do tipo de base', () => {
    const comum = { tipoId: 'VASO' as const, familiaDoComponente: 'LOUCA' as const, cotaMm: 0 };
    const v = [{ id: null, nome: 'Vaso R · 40', larguraMm: 400, profundidadeMm: 650, alturaMm: 400 }];
    const sem = propriedadesDasVariacoes('COMPONENTE', 'Vaso R', { ...comum, materiais: {} }, v)[0].propriedades;
    expect('materiais' in sem).toBe(false);
    const com = propriedadesDasVariacoes('COMPONENTE', 'Vaso R', { ...comum, materiais: { CORPO: ' LOU-1 ', TAMPO: 'X', ASSENTO: '' } }, v)[0].propriedades as PropriedadesDeComponente;
    expect(com.materiais).toEqual({ CORPO: 'LOU-1' });
    const esc = propriedadesDasVariacoes('ESCADA', 'E1', { tipo: 'RAMPA', alvoEspelhoMm: 175, materiais: { DEGRAU: 'GR', ESPELHO: 'GR' } }, [{ id: null, nome: 'E1 · 120', larguraMm: 1200 }])[0].propriedades as PropriedadesDeEscada;
    expect(esc.materiais).toEqual({ DEGRAU: 'GR', ESPELHO: 'GR' });
  });
});
