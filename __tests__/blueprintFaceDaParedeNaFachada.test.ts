/**
 * MODELOS DE PAREDE (13/12/2026, `docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md`): na fachada, a face da
 * parede mostra o PADRÃO DE SUPERFÍCIE do material da camada daquela face (a camada que olha para quem vê), como no
 * Revit. Uma conta só (`pinturaDaFaceDaParede`) para a tela e o PDF. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type CamadaParede } from '../utils/blueprintKernel';
import { projetarElevacao, type BaseElevacao } from '../utils/blueprintElevation';
import { pinturaDaFaceDaParede } from '../utils/blueprintAparenciaDaParte';
import { desenharElevacao, enquadrarElevacao, PAPEIS, type Desenhista, type OpcoesExportacao } from '../utils/blueprintExport';
import type { Material } from '../utils/blueprintMateriais';

const camada = (itemCode: string, espessuraMm: number, funcao: CamadaParede['funcao']): CamadaParede => ({ itemCode, espessuraMm, descricao: itemCode, funcao });

function parede(camadas?: CamadaParede[]): BlueprintModel {
  const base = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
  const levelId = base.model.levels[0].id;
  return applyBatch(base.model, [
    { type: 'AddWall', levelId, a: point(0, 0), b: point(6000, 0), thicknessMm: 150, heightMm: 2800, ...(camadas ? { camadas } : {}) },
  ]).model;
}

// a → b ao longo de +x: a camada [0] fica à ESQUERDA (y > 0), a última à direita (y < 0).
const CAMADAS = [camada('TST-REB-ESQ', 20, 'REVESTIMENTO'), camada('TST-BLOCO', 140, 'VEDACAO'), camada('TST-REB-DIR', 25, 'REVESTIMENTO')];
const OLHANDO_PARA_MAIS_Y: BaseElevacao = { origem: 'EIXOS_FIXOS', d: { x: 0, y: 1 } as never, u: { x: 1, y: 0 } as never };
const OLHANDO_PARA_MENOS_Y: BaseElevacao = { origem: 'EIXOS_FIXOS', d: { x: 0, y: -1 } as never, u: { x: -1, y: 0 } as never };

const material = (codigo: string, propriedades: Record<string, unknown>): Material => ({
  id: codigo,
  organizationId: 'org',
  codigo,
  nome: codigo,
  fonte: 'INTERNA',
  unidade: 'm²',
  custo: 0,
  fabricante: null,
  densidadeKgM3: null,
  condutividadeWmK: null,
  cor: null,
  funcao: null,
  espessuraPadraoMm: null,
  propriedades,
  active: true,
  createdAt: '2026-12-13T00:00:00Z',
  updatedAt: '2026-12-13T00:00:00Z',
});

const COM_SUPERFICIE = new Map<string, Material>([
  ['TST-REB-DIR', material('TST-REB-DIR', { hachuraSuperficie: { padrao: 'DIAGONAL', escalaPct: 100, rotacaoGraus: 0 } })],
  ['TST-REB-ESQ', material('TST-REB-ESQ', { hachura: { padrao: 'CRUZADA', escalaPct: 100, rotacaoGraus: 0 } })],
]);

describe('face da parede na fachada', () => {
  it('a projeção leva a camada da face que olha para quem vê', () => {
    const m = parede(CAMADAS);
    // Olhando para +y, quem vê está em y < 0: a face da direita (a última camada).
    expect(projetarElevacao(m, { direcao: 'FRENTE', base: OLHANDO_PARA_MAIS_Y }).paredes[0].camadaDaFace?.itemCode).toBe('TST-REB-DIR');
    expect(projetarElevacao(m, { direcao: 'FRENTE', base: OLHANDO_PARA_MENOS_Y }).paredes[0].camadaDaFace?.itemCode).toBe('TST-REB-ESQ');
  });

  it('parede homogênea (sem camadas) não tem camada da face', () => {
    expect(projetarElevacao(parede(), { direcao: 'FRENTE', base: OLHANDO_PARA_MAIS_Y }).paredes[0].camadaDaFace).toBeUndefined();
  });

  it('pinta o padrão de SUPERFÍCIE do material — o padrão de corte não entra na fachada', () => {
    const m = parede(CAMADAS);
    const vista = projetarElevacao(m, { direcao: 'FRENTE', base: OLHANDO_PARA_MAIS_Y }).paredes[0];
    const p = pinturaDaFaceDaParede(vista, COM_SUPERFICIE);
    expect(p).not.toBeNull();
    expect(p!.linhas.length).toBeGreaterThan(0);
    expect(p!.preenchimento).toBeNull();
    expect(p!.contorno).toBe(false);
    for (const s of p!.linhas) {
      for (const q of [s.a, s.b]) {
        expect(q.x).toBeGreaterThanOrEqual(vista.uMin - 1);
        expect(q.x).toBeLessThanOrEqual(vista.uMax + 1);
        expect(q.y).toBeGreaterThanOrEqual(vista.vMin - 1);
        expect(q.y).toBeLessThanOrEqual(vista.vMax + 1);
      }
    }
    // O outro lado: o material só tem padrão de CORTE → nada na fachada.
    const outro = projetarElevacao(m, { direcao: 'FRENTE', base: OLHANDO_PARA_MENOS_Y }).paredes[0];
    expect(pinturaDaFaceDaParede(outro, COM_SUPERFICIE)).toBeNull();
    // Sem biblioteca: o desenho de hoje.
    expect(pinturaDaFaceDaParede(vista, undefined)).toBeNull();
  });

  it('o PDF desenha as mesmas linhas na face da parede', () => {
    const m = parede(CAMADAS);
    const proj = projetarElevacao(m, { direcao: 'FRENTE', base: OLHANDO_PARA_MAIS_Y });
    const enq = enquadrarElevacao(proj, 100, PAPEIS[0]);
    const finas = (materiaisPorCodigo?: ReadonlyMap<string, Material>) => {
      const linhas: number[] = [];
      const d: Desenhista = {
        linha: (_x1, _y1, _x2, _y2, e) => void (e.cor === '#64748b' && linhas.push(e.espessuraMm)),
        poligono: () => {},
        texto: () => {},
        retangulo: () => {},
      } as Desenhista;
      const opcoes: OpcoesExportacao = { denominador: 100, papel: PAPEIS[0], titulo: 'T', revisao: 1, hash: 'h', materiaisPorCodigo };
      desenharElevacao(d, proj, opcoes, enq);
      return linhas.length;
    };
    const esperadas = pinturaDaFaceDaParede(proj.paredes[0], COM_SUPERFICIE)!.linhas.length;
    expect(finas(COM_SUPERFICIE) - finas(undefined)).toBe(esperadas);
  });
});
