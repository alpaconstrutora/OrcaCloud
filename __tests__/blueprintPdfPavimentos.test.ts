/**
 * PAVIMENTOS NO PDF E NO PNG (18/12/2026). As pranchas avulsas desenhavam o modelo INTEIRO numa folha: todos os
 * pavimentos um por cima do outro, como o DXF fazia. Agora sai uma folha por pavimento, ou só a do escolhido. E o
 * SEPARADOR de ambiente de um andar não aparece na folha de outro — nem no conjunto de pranchas, que também errava.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, emptyModel, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { desenharPlanta, enquadrar, PAPEIS, type Desenhista, type OpcoesExportacao } from '../utils/blueprintExport';
import { enquadrarPlantas, modeloDoPavimento, plantasDosPavimentos } from '../utils/blueprintPranchas';
import { EscalaNaoCabe, montarPdf, paginasDasPranchas } from '../services/blueprintExportService';

const opc = (extra: Partial<OpcoesExportacao> = {}): OpcoesExportacao => ({ titulo: 'Casa', revisao: 3, hash: 'abcdef0123456789', denominador: 100, papel: PAPEIS[0], ...extra });

const sala = (levelId: string, w: number, h: number): Command[] =>
  ([[0, 0, w, 0], [w, 0, w, h], [w, h, 0, h], [0, h, 0, 0]] as const).map(([ax, ay, bx, by]) => ({
    type: 'AddWall', levelId, a: { x: ax, y: ay }, b: { x: bx, y: by }, thicknessMm: 150, heightMm: 2800,
  }));

/** Superior criado antes do Térreo (a ordem é a da altura), um pavimento vazio, e um separador só no Superior. */
function predio(): { m: BlueprintModel; ter: string; sup: string; vazio: string } {
  let m = applyBatch(emptyModel(), [
    { type: 'AddLevel', name: 'Superior', elevationMm: 3000, defaultHeightMm: 2800 },
    { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 },
    { type: 'AddLevel', name: 'Cobertura', elevationMm: 6000, defaultHeightMm: 2800 },
  ]).model;
  const [sup, ter, vazio] = m.levels.map((l) => l.id);
  m = applyBatch(m, [
    ...sala(ter, 4000, 3000),
    ...sala(sup, 8000, 3000),
    { type: 'AddBoundary', levelId: sup, a: { x: 6000, y: 0 }, b: { x: 6000, y: 3000 }, kind: 'DIVISA' } as Command,
  ]).model;
  return { m, ter, sup, vazio };
}

/** Conta o que cada folha desenha. */
function espiar(desenhar: (d: Desenhista) => void) {
  const textos: string[] = [];
  let tracos = 0;
  desenhar(new Proxy({}, {
    get: (_t, nome: string) => (...a: unknown[]) => {
      if (nome === 'texto') textos.push(String(a[2]));
      else if (nome === 'linha' || nome === 'poligono') tracos++;
    },
  }) as Desenhista);
  return { textos, tracos };
}

describe('pavimentos nas pranchas avulsas (PDF e PNG)', () => {
  it('TODOS: uma folha por pavimento desenhado, de baixo para cima, com o nome — e nada do outro pavimento', () => {
    const { m, ter, sup } = predio();
    const paginas = paginasDasPranchas(m, opc(), ['planta']);
    expect(paginas.map((p) => p.titulo)).toEqual(['Casa — Planta — Térreo', 'Casa — Planta — Superior']);
    expect(paginas.map((p) => p.png)).toEqual(['casa-planta-terreo-v3-1_100-planta.png', 'casa-planta-superior-v3-1_100-planta.png']);
    [ter, sup].forEach((id, i) => {
      const so = modeloDoPavimento(m, id);
      const esperado = espiar((d) => desenharPlanta(d, so, opc(), enquadrar(so, 100, PAPEIS[0]))).tracos;
      const folha = espiar(paginas[i].desenhar);
      expect(folha.tracos).toBe(esperado);
      expect(folha.textos.join(' ')).toContain(i === 0 ? 'Térreo' : 'Superior');
    });
  });

  it('UM: só o escolhido; ausente vale TODOS; o PDF do GED tem uma página por pavimento e o nome do escolhido', async () => {
    const { m, sup } = predio();
    const um = opc({ pavimentos: { modo: 'UM', levelId: sup } });
    expect(paginasDasPranchas(m, um, ['planta']).map((p) => p.titulo)).toEqual(['Casa — Planta — Superior']);
    const paginasDo = async (o: OpcoesExportacao) => {
      const [pdf] = montarPdf(m, o);
      return { nome: pdf.nome, n: ((await pdf.blob.text()).match(/\/Type \/Page\b/g) ?? []).length };
    };
    expect(await paginasDo(opc())).toEqual({ nome: 'casa-v3-1_100.pdf', n: 2 });
    expect(await paginasDo(um)).toEqual({ nome: 'casa-v3-1_100-superior.pdf', n: 1 });
  });

  it('um pavimento desenhado só: a folha de sempre, sem nome de pavimento', () => {
    const base = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }]).model;
    const m = applyBatch(base, sala(base.levels[0].id, 4000, 3000)).model;
    expect(plantasDosPavimentos(m)).toEqual([{ nome: null, model: m }]);
    expect(paginasDasPranchas(m, opc(), ['planta']).map((p) => [p.titulo, p.png])).toEqual([['Casa — Planta', 'casa-planta-v3-1_100-planta.png']]);
  });

  it('quem manda na escala é o MAIOR pavimento, e a recusa vem antes de qualquer folha', () => {
    const { m, ter } = predio();
    const enq = enquadrarPlantas(plantasDosPavimentos(m), 50, PAPEIS[0]);
    expect(enq.desenhoLarguraMm).toBeCloseTo(8150 / 50, 6);
    expect(() => paginasDasPranchas(m, opc({ denominador: 20 }), ['planta'])).toThrow(EscalaNaoCabe);
    // Só o Térreo (4 m) cabe em 1:25, onde o Superior (8 m) não cabe.
    expect(paginasDasPranchas(m, opc({ denominador: 25, pavimentos: { modo: 'UM', levelId: ter } }), ['planta'])).toHaveLength(1);
    expect(() => paginasDasPranchas(m, opc({ denominador: 25 }), ['planta'])).toThrow(EscalaNaoCabe);
  });

  it('elétrica e climatização: as plantas por pavimento e DEPOIS as folhas do desenho inteiro, uma vez; a fachada sai uma vez', () => {
    const { m } = predio();
    expect(paginasDasPranchas(m, opc(), ['eletrica', 'climatizacao', 'frente']).map((p) => p.titulo.replace('Casa — ', ''))).toEqual([
      'Planta elétrica — Térreo', 'Planta elétrica — Superior', 'Quadro de cargas', 'Diagrama unifilar', 'Lista de materiais — elétrica',
      'Planta de climatização — Térreo', 'Planta de climatização — Superior', 'Climatização — quadro-resumo e legenda',
      'Elevação frente',
    ]);
  });

  it('o separador de ambiente fica na folha do pavimento dele; o terreno segue em todas', () => {
    const { m, ter, sup } = predio();
    const comLote = applyBatch(m, [{ type: 'AddBoundary', levelId: ter, a: { x: -1000, y: -1000 }, b: { x: 9000, y: -1000 }, kind: 'TERRENO' } as Command]).model;
    const tipos = (id: string) => modeloDoPavimento(comLote, id).boundaries.map((b) => b.kind).sort();
    expect(tipos(ter)).toEqual(['TERRENO']);
    expect(tipos(sup)).toEqual(['DIVISA', 'TERRENO']);
  });
});
