/**
 * GERADOR DE TRECHOS DE REVESTIMENTO (13/12/2026, plano modelos-de-parede-e-composicoes §1/§4): o ambiente declara o
 * revestimento de parede (modelo + faixa); "Gerar trechos" cria um trecho por lado com parede, editável trecho a trecho
 * (azulejo só na parede da pia). O trecho vale no lugar do derivado — a soma tem de bater com o que o ambiente media.
 * Dados sintéticos (o repositório é público).
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, computeQuantities, emptyModel, point, type BlueprintModel, type CamadaParede, type Command } from '../utils/blueprintKernel';
import { sugerirRevestimentos } from '../utils/blueprintRevestimento';

const CERAMICA: CamadaParede[] = [
  { espessuraMm: 5, itemCode: 'ARG', descricao: 'Argamassa colante', funcao: 'REVESTIMENTO' },
  { espessuraMm: 8, itemCode: 'CER', descricao: 'Cerâmica', funcao: 'ACABAMENTO' },
];

/** Banheiro 2 × 3 m com porta 0,80 na parede sul, e uma sala ao lado sem declaração. */
function planta(): { m: BlueprintModel; banheiro: string; sala: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 2000, 0), w(2000, 0, 5000, 0), w(5000, 0, 5000, 3000), w(5000, 3000, 2000, 3000), w(2000, 3000, 0, 3000), w(0, 3000, 0, 0), w(2000, 0, 2000, 3000)]).model;
  const sul = m.walls.find((x) => x.a.x === 0 && x.a.y === 0 && x.b.y === 0)!.id;
  m = applyCommand(m, { type: 'AddOpening', wallId: sul, kind: 'door', offsetMm: 600, widthMm: 800, heightMm: 2100, sillMm: 0 }).model;
  const banheiro = m.spaces.find((s) => s.ring.every((p) => p.x <= 2000))!.id;
  const sala = m.spaces.find((s) => s.id !== banheiro)!.id;
  m = applyBatch(m, [
    { type: 'NameSpace', spaceId: banheiro, name: 'Banheiro', acabamentos: { parede: { camadas: CERAMICA, baseMm: 0, topoMm: null, modelo: 'Cerâmica até o teto' } } },
    { type: 'NameSpace', spaceId: sala, name: 'Sala' },
  ]).model;
  return { m, banheiro, sala };
}

describe('sugerirRevestimentos', () => {
  it('um trecho por lado com parede, com a faixa, as camadas e o modelo do ambiente; a sala sem declaração é pulada com o motivo', () => {
    const { m, banheiro, sala } = planta();
    const r = sugerirRevestimentos(m, m.levels[0].id);
    expect(r.comandos).toHaveLength(4);
    for (const c of r.comandos) {
      expect(c).toMatchObject({ type: 'AddRevestimento', baseMm: 0, topoMm: null, modelo: 'Cerâmica até o teto', sugerido: true });
    }
    expect(r.pulados).toEqual([{ spaceId: sala, nome: 'Sala', motivo: 'sem revestimento declarado' }]);
    expect(r.comandos.every((c) => c.type === 'AddRevestimento' && c.spaceUid === m.spaces.find((s) => s.id === banheiro)!.labelUid)).toBe(true);
  });

  it('a soma dos trechos bate com o derivado do ambiente (vão descontado), e o derivado sai', () => {
    const { m } = planta();
    const antes = computeQuantities(m);
    const derivado = antes.ambientes.find((a) => a.nome === 'Banheiro')!.revestimento!.areaM2;
    const depois = computeQuantities(applyBatch(m, sugerirRevestimentos(m, m.levels[0].id).comandos).model);
    const soma = depois.revestimentos.reduce((s, r) => s + r.areaM2, 0);
    expect(soma).toBeCloseTo(derivado, 2);
    expect(depois.ambientes.find((a) => a.nome === 'Banheiro')!.revestimento).toBeUndefined();
  });

  it('é idempotente: ambiente que já tem trechos é pulado', () => {
    const { m } = planta();
    const comTrechos = applyBatch(m, sugerirRevestimentos(m, m.levels[0].id).comandos).model;
    const r = sugerirRevestimentos(comTrechos, comTrechos.levels[0].id);
    expect(r.comandos).toHaveLength(0);
    expect(r.pulados.map((p) => p.motivo)).toContain('já tem trechos de revestimento');
  });

  it('só os ambientes pedidos', () => {
    const { m, sala } = planta();
    expect(sugerirRevestimentos(m, m.levels[0].id, [sala]).comandos).toHaveLength(0);
  });
});
