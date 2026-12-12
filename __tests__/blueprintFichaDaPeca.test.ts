/**
 * A FICHA DA PEÇA e o tipo OUTRO no desenho (frente 3c, 11/12/2026). Quem decide o ponto que um componente pede lê
 * `fichaDaPeca` — o genérico pede o que o modelo dele declara. Na planta, o OUTRO é uma caixa com o nome dentro.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, emptyModel, point, type BlueprintModel, type Componente } from '../utils/blueprintKernel';
import { pontosDaLouca, pontosEletricosDoComponente } from '../utils/blueprintPontosHidraulicos';
import { textoDaPecaNaPlanta, tracosDoMobiliario } from '../utils/blueprintSimbolosMobiliario';
import { ITENS_DA_BIBLIOTECA } from '../utils/blueprintBiblioteca';

function comOutro(campos: Partial<Componente>): { m: BlueprintModel; c: Componente } {
  const m0 = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }]).model;
  const t = m0.levels[0].id;
  const m = applyBatch(m0, [
    { type: 'AddWall', levelId: t, a: point(0, 0), b: point(4000, 0), thicknessMm: 150, heightMm: 2800 },
    { type: 'AddComponente', levelId: t, tipoId: 'OUTRO', at: point(1500, 500), ...campos },
  ]).model;
  return { m, c: m.componentes![0] };
}

describe('ficha da peça: o OUTRO pede o que declara', () => {
  it('pontos da louça: o OUTRO com ponto de chuveiro lança o ponto de chuveiro; sem ponto, nada', () => {
    const com = comOutro({ ligaAoPonto: 'CHUVEIRO' });
    const cmds = pontosDaLouca(com.m, com.c);
    expect(cmds.length).toBeGreaterThan(0);
    expect(cmds.every((c) => c.tipoHidraulico === 'CHUVEIRO')).toBe(true);
    const sem = comOutro({});
    expect(pontosDaLouca(sem.m, sem.c)).toEqual([]);
  });

  it('ponto elétrico: o OUTRO com TUE lança o ponto TUE', () => {
    const { m, c } = comOutro({ ligaAoPontoEletrico: 'TUE' });
    const cmds = pontosEletricosDoComponente(m, c);
    expect(cmds).toHaveLength(1);
    expect(cmds[0].tipoEletrico).toBe('TUE');
  });
});

describe('o OUTRO no desenho', () => {
  it('texto na planta: o modelo, senão o rótulo, senão "Outro"; os outros tipos não têm texto', () => {
    expect(textoDaPecaNaPlanta({ tipoId: 'OUTRO', modelo: 'Banheira 170', rotulo: 'Banheira da suíte' })).toBe('Banheira 170');
    expect(textoDaPecaNaPlanta({ tipoId: 'OUTRO', rotulo: 'Banheira da suíte' })).toBe('Banheira da suíte');
    expect(textoDaPecaNaPlanta({ tipoId: 'OUTRO', rotulo: null })).toBe('Outro');
    expect(textoDaPecaNaPlanta({ tipoId: 'VASO', modelo: 'Vaso R' })).toBeNull();
  });

  it('o símbolo do OUTRO é uma caixa com traços; ele está na biblioteca', () => {
    expect(tracosDoMobiliario('OUTRO', 600, 600).tracos.length).toBeGreaterThan(0);
    expect(ITENS_DA_BIBLIOTECA.some((i) => i.tipoId === 'OUTRO' && i.rotulo === 'Outro')).toBe(true);
  });
});
