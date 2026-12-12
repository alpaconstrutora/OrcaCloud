/**
 * GRAVAR O MODELO DE MÓVEL, LOUÇA E ESCADA E ATUALIZAR AS PEÇAS (frente 3c, 11/12/2026). O mesmo desenho da esquadria
 * (3b): grava excluir → atualizar → criar; depois pergunta "N peças deste desenho usam … — atualizar?" e atualiza pela
 * regra do override (o campo igual ao modelo antigo segue o novo; o próprio fica; renomear troca o `modelo`).
 */
import { describe, expect, it, vi } from 'vitest';
import { applyBatch, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import {
  comandosParaAtualizarPecasDoCatalogo,
  gravarGrupoDoCatalogo,
  pecasComModelo,
  type DepsDaGravacaoDoCatalogo,
  type GravacaoDoCatalogo,
} from '../utils/blueprintGravarModeloDoCatalogo';
import type { PropriedadesDeComponente, PropriedadesDeEscada } from '../utils/blueprintTipos';

const vaso = (larguraMm: number, alturaMm: number, extra: Partial<PropriedadesDeComponente> = {}): PropriedadesDeComponente => ({
  familia: 'COMPONENTE',
  tipoId: 'VASO',
  familiaDoComponente: 'LOUCA',
  larguraMm,
  profundidadeMm: 650,
  alturaMm,
  grupo: 'Vaso R',
  ...extra,
});

function desenho(): BlueprintModel {
  const m0 = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }]).model;
  const t = m0.levels[0].id;
  return applyBatch(m0, [
    { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0), larguraMm: 420, profundidadeMm: 650, alturaMm: 400, modelo: 'Vaso R · 40', itemCode: 'A' },
    { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(2000, 0), larguraMm: 400, profundidadeMm: 650, alturaMm: 400 },
    { type: 'AddEscada', levelId: t, pontos: [point(0, 3000), point(4000, 3000)], larguraMm: 1200, alvoEspelhoMm: 175, modelo: 'E1 · 120' },
  ]).model;
}

const rodar = (m: BlueprintModel, cmds: Command[]) => applyBatch(m, cmds).model;

describe('atualizar as peças do modelo (override)', () => {
  it('Review Focus 5: largura própria fica; altura igual à antiga segue a nova', () => {
    const m = desenho();
    const r = comandosParaAtualizarPecasDoCatalogo(m, 'COMPONENTE', [
      { antes: { nome: 'Vaso R · 40', propriedades: vaso(400, 400, { itemCode: 'A' }) }, depois: { nome: 'Vaso R · 40', propriedades: vaso(400, 420, { itemCode: 'B' }) } },
    ]);
    expect(r.pecas).toBe(1);
    const [c, semModelo] = rodar(m, r.comandos).componentes!;
    expect(c).toMatchObject({ larguraMm: 420, alturaMm: 420, itemCode: 'B', modelo: 'Vaso R · 40' });
    expect(semModelo).toMatchObject({ larguraMm: 400, alturaMm: 400 }); // peça sem modelo, mesmas medidas: não alcançada
    expect('modelo' in semModelo).toBe(false);
  });

  it('pequenos adiados: modelo que não declarava a cota passa a declarar — a peça na cota da ficha segue o modelo', () => {
    const m0 = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }]).model;
    const t = m0.levels[0].id;
    // A evaporadora nasce na cota da ficha (2200); a outra, com cota própria (2600), fica com a dela.
    const m = applyBatch(m0, [
      { type: 'AddComponente', levelId: t, tipoId: 'EVAPORADORA', at: point(0, 0), modelo: 'Evap · 90' },
      { type: 'AddComponente', levelId: t, tipoId: 'EVAPORADORA', at: point(2000, 0), cotaMm: 2600, modelo: 'Evap · 90' },
    ]).model;
    expect(m.componentes![0].cotaMm).toBe(2200);
    const evap = (cotaMm?: number): PropriedadesDeComponente => ({ familia: 'COMPONENTE', tipoId: 'EVAPORADORA', familiaDoComponente: 'CLIMATIZACAO', larguraMm: 900, profundidadeMm: 220, alturaMm: 300, grupo: 'Evap', ...(cotaMm ? { cotaMm } : {}) });
    const r = comandosParaAtualizarPecasDoCatalogo(m, 'COMPONENTE', [{ antes: { nome: 'Evap · 90', propriedades: evap() }, depois: { nome: 'Evap · 90', propriedades: evap(2400) } }]);
    const [a, b] = rodar(m, r.comandos).componentes!;
    expect(a.cotaMm).toBe(2400);
    expect(b.cotaMm).toBe(2600);
  });

  it('renomear o modelo troca o `modelo` da peça; o tipo de base nunca muda', () => {
    const m = desenho();
    const r = comandosParaAtualizarPecasDoCatalogo(m, 'COMPONENTE', [
      { antes: { nome: 'Vaso R · 40', propriedades: vaso(400, 400, { itemCode: 'A' }) }, depois: { nome: 'Vaso Ravena · 40', propriedades: vaso(400, 400, { itemCode: 'A' }) } },
    ]);
    expect(r.comandos.every((c) => !('tipoId' in c))).toBe(true);
    expect(rodar(m, r.comandos).componentes![0]).toMatchObject({ tipoId: 'VASO', modelo: 'Vaso Ravena · 40', larguraMm: 420 });
  });

  it('escada: largura e espelho pela mesma regra', () => {
    const m = desenho();
    const antes: PropriedadesDeEscada = { familia: 'ESCADA', tipo: 'ESCADA', larguraMm: 1200, alvoEspelhoMm: 175, grupo: 'E1' };
    const r = comandosParaAtualizarPecasDoCatalogo(m, 'ESCADA', [{ antes: { nome: 'E1 · 120', propriedades: antes }, depois: { nome: 'E1 · 130', propriedades: { ...antes, larguraMm: 1300 } } }]);
    expect(r.pecas).toBe(1);
    expect(rodar(m, r.comandos).stairs![0]).toMatchObject({ larguraMm: 1300, alvoEspelhoMm: 175, modelo: 'E1 · 130' });
  });

  it('pecasComModelo conta pelo nome, na família', () => {
    const m = desenho();
    expect(pecasComModelo(m, 'COMPONENTE', ['Vaso R · 40', 'E1 · 120'])).toBe(1);
    expect(pecasComModelo(m, 'ESCADA', ['E1 · 120'])).toBe(1);
    expect(pecasComModelo(m, 'COMPONENTE', ['Outro'])).toBe(0);
  });
});

describe('gravarGrupoDoCatalogo', () => {
  function deps(model: BlueprintModel | null, resposta: boolean) {
    const ordem: string[] = [];
    const d: DepsDaGravacaoDoCatalogo = {
      excluir: vi.fn(async (id: string) => void ordem.push(`excluir ${id}`)),
      atualizar: vi.fn(async (id: string, nome: string) => void ordem.push(`atualizar ${id} ${nome}`)),
      criar: vi.fn(async (lista) => void ordem.push(`criar ${lista.map((l) => l.nome).join(',')}`)),
      model: () => model,
      perguntar: vi.fn(async () => resposta),
      tentarLote: vi.fn(() => null),
      avisar: vi.fn(),
    };
    return { d, ordem };
  }
  const g: GravacaoDoCatalogo = {
    familia: 'COMPONENTE',
    criar: [{ nome: 'Vaso R · 45', propriedades: vaso(450, 400) }],
    atualizar: [{ id: 'a', nome: 'Vaso R · 40', propriedades: vaso(400, 420), antes: { nome: 'Vaso R · 40', propriedades: vaso(400, 400) } }],
    excluir: ['z'],
  };

  it('ordem: excluir, atualizar, criar; pergunta e atualiza as peças num lote', async () => {
    const { d, ordem } = deps(desenho(), true);
    await gravarGrupoDoCatalogo(g, d);
    expect(ordem).toEqual(['excluir z', 'atualizar a Vaso R · 40', 'criar Vaso R · 45']);
    expect(d.perguntar).toHaveBeenCalledWith(1, 'Vaso R');
    expect(d.tentarLote).toHaveBeenCalledTimes(1);
  });

  it('"Só o modelo" não mexe no desenho', async () => {
    const { d } = deps(desenho(), false);
    await gravarGrupoDoCatalogo(g, d);
    expect(d.perguntar).toHaveBeenCalled();
    expect(d.tentarLote).not.toHaveBeenCalled();
  });

  it('sem peça usando o modelo, não pergunta', async () => {
    const { d } = deps(desenho(), true);
    await gravarGrupoDoCatalogo({ ...g, atualizar: [{ ...g.atualizar[0], antes: { nome: 'Vaso X', propriedades: vaso(400, 400) } }] }, d);
    expect(d.perguntar).not.toHaveBeenCalled();
  });

  it('recusa do lote vira aviso', async () => {
    const { d } = deps(desenho(), true);
    d.tentarLote = vi.fn(() => 'BAD_COMPONENT');
    await gravarGrupoDoCatalogo(g, d);
    expect(d.avisar).toHaveBeenCalledWith(expect.stringMatching(/recusou/));
  });
});
