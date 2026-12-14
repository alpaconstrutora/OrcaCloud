/**
 * O LOTE PELO LEVANTAMENTO — contorno E cota exatos (L2, 14/12/2026). `utils/blueprintLoteDaTopografia.ts` e o
 * contorno de `importarPontos`.
 *
 * Pedido do usuário: *"o primeiro mais importante é o lote criado atraves de topografica, pois alem do contorno exato
 * também traz a elevação exata"*; a cota: *"Ponto que eu escolher"* — a cota do ponto escolhido é a elevação do
 * pavimento em que o lote entra.
 *
 * Arquivos sintéticos (o repositório é público): um PNEZD com M1…M4 e uma RN, um LandXML com `<Parcel>` 3D e
 * `<CgPoints>` nomeados, um DXF com a divisa numa LWPOLYLINE com elevação.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { importarPontos } from '../utils/blueprintTopografiaImportacao';
import { roteiroPerimetrico } from '../utils/blueprintRoteiroPerimetrico';
import {
  comandosDoLoteDaTopografia,
  conflitoDaCotaDoZero,
  cotaDoZeroPelaReferencia,
  nomeDoVertice,
  referenciaSugerida,
  referenciasDeCota,
  tipoDoVertice,
} from '../utils/blueprintLoteDaTopografia';

const SEM_LOTE = { anel: null, georreferencia: null };

/** PNEZD: número, N, E, cota, código. 12 m × 30 m; o terreno sobe 1,5 m da frente aos fundos. */
const PNEZD = [
  '17;0,000;0,000;812,400;M1',
  '18;0,000;12,000;812,550;M2',
  '19;30,000;12,000;813,900;M3',
  '20;30,000;0,000;813,750;M4',
  '21;15,000;6,000;813,100;LEV',
  '22;-5,000;-5,000;811,000;RN-1',
].join('\n');

/** Um estudo com Térreo (0) e Pavimento 1 (+3,00 m). */
function estudo(): { m: BlueprintModel; terreo: string; pav1: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  m = applyCommand(m, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: 3000, defaultHeightMm: 2800 }).model;
  return { m, terreo: m.levels[0].id, pav1: m.levels[1].id };
}

describe('o contorno do levantamento chega com nome, código e cota', () => {
  it('PNEZD: os marcos M1…M4 formam o lote, cada vértice com a cota medida', () => {
    const r = importarPontos(PNEZD, 'TEXTO', SEM_LOTE);
    expect(r.contorno!.origem).toBe('CODIGO_DOS_PONTOS');
    expect(r.contorno!.pontos.map((v) => [v.codigo, v.cotaM])).toEqual([
      ['M1', 812.4],
      ['M2', 812.55],
      ['M3', 813.9],
      ['M4', 813.75],
    ]);
  });

  it('LandXML: o <Parcel> com cota no <Start> e os nomes dos <CgPoint> no mesmo lugar', () => {
    const xml = `<LandXML linearUnit="meter">
      <CgPoints>
        <CgPoint name="M1" code="M">0 0 812.4</CgPoint>
        <CgPoint name="M2" code="M">0 12 812.55</CgPoint>
      </CgPoints>
      <Parcels><Parcel name="Lote 12"><CoordGeom>
        <Line><Start>0 0 812.4</Start><End>0 12</End></Line>
        <Line><Start>0 12 812.55</Start><End>30 12</End></Line>
        <Line><Start>30 12 813.9</Start><End>30 0</End></Line>
        <Line><Start>30 0 813.75</Start><End>0 0</End></Line>
      </CoordGeom></Parcel></Parcels>
    </LandXML>`;
    const r = importarPontos(xml, 'LANDXML', SEM_LOTE);
    expect(r.contorno!.origem).toBe('POLIGONO_DO_ARQUIVO');
    expect(r.contorno!.pontos.map((v) => v.cotaM)).toEqual([812.4, 812.55, 813.9, 813.75]);
    expect(r.contorno!.pontos.map((v) => v.nome ?? null)).toEqual(['M1', 'M2', null, null]);
  });

  it('DXF: a divisa numa LWPOLYLINE com elevação traz a cota; sem elevação, nenhuma cota inventada', () => {
    const par = (c: number | string, v: number | string) => `${c}\n${v}\n`;
    const dxf = (elev: number) =>
      par(0, 'SECTION') + par(2, 'HEADER') + par(9, '$INSUNITS') + par(70, 6) + par(0, 'ENDSEC') +
      par(0, 'SECTION') + par(2, 'ENTITIES') +
      par(0, 'POINT') + par(8, 'TOPO') + par(10, 5) + par(20, 5) + par(30, 812.9) +
      par(0, 'LWPOLYLINE') + par(8, 'DIVISA') + par(90, 4) + par(70, 1) + (elev ? par(38, elev) : '') +
      par(10, 0) + par(20, 0) + par(10, 10) + par(20, 0) + par(10, 10) + par(20, 20) + par(10, 0) + par(20, 20) +
      par(0, 'ENDSEC') + par(0, 'EOF');
    const com = importarPontos(dxf(812.5), 'DXF', SEM_LOTE);
    expect(com.contorno!.pontos.every((v) => v.cotaM === 812.5)).toBe(true);
    const sem = importarPontos(dxf(0), 'DXF', SEM_LOTE);
    expect(sem.contorno!.pontos.some((v) => v.cotaM !== undefined)).toBe(false);
  });
});

describe('nome e tipo do vértice', () => {
  it('o código com cara de vértice é o nome (o número do PNEZD não é)', () => {
    expect(nomeDoVertice({ nome: '17', codigo: 'M1' })).toBe('M1');
    expect(nomeDoVertice({ nome: '17', codigo: 'DIV' })).toBe('17');
    expect(nomeDoVertice({ codigo: 'ABCD-M-0001' })).toBe('ABCD-M-0001');
    expect(tipoDoVertice({ codigo: 'ABCD-P-0002' })).toBe('P');
    expect(tipoDoVertice({ nome: 'Canto' })).toBeNull();
  });
});

describe('a cota de referência — "Ponto que eu escolher"', () => {
  it('oferece os vértices com cota e a RN; sugere o primeiro marco', () => {
    const r = importarPontos(PNEZD, 'TEXTO', SEM_LOTE);
    const refs = referenciasDeCota(r.contorno!, r.pontos);
    expect(refs.map((x) => x.rotulo)).toEqual(['M1', 'M2', 'M3', 'M4', 'RN-1 (RN)']);
    expect(refs[referenciaSugerida(refs)].rotulo).toBe('M1');
    expect(referenciaSugerida([])).toBe(-1);
  });

  it('a cota escolhida é a elevação do pavimento: M1 (812,40) no Pavimento 1 (+3,00) põe o zero em 809,40', () => {
    const { m, pav1 } = estudo();
    expect(cotaDoZeroPelaReferencia(m, pav1, { cotaM: 812.4 })).toBe(809.4);
  });

  it('conflito só quando o zero já tem OUTRA cota', () => {
    const { m } = estudo();
    expect(conflitoDaCotaDoZero(m, 809.4)).toBeNull();
    const comZero = applyCommand(m, { type: 'SetOrigemDoProjeto', origem: { cotaM: 809.4 } }).model;
    expect(conflitoDaCotaDoZero(comZero, 809.4)).toBeNull();
    expect(conflitoDaCotaDoZero(comZero, 810)).toEqual({ atualM: 809.4, novaM: 810 });
  });
});

describe('lançar o lote do levantamento', () => {
  it('divisas, vértices com nome/tipo/cota e o zero do desenho — num lote só', () => {
    const { m, pav1 } = estudo();
    const r = importarPontos(PNEZD, 'TEXTO', SEM_LOTE);
    const cotaDoZeroM = cotaDoZeroPelaReferencia(m, pav1, { cotaM: 812.4 });
    const depois = applyBatch(m, comandosDoLoteDaTopografia(m, pav1, r.contorno!, { substituir: false, cotaDoZeroM, referencia: 'M1' })).model;
    const divisas = depois.boundaries.filter((b) => b.kind === 'TERRENO');
    expect(divisas).toHaveLength(4);
    expect(new Set(divisas.map((b) => b.levelId))).toEqual(new Set([pav1]));
    const vs = depois.verticesDoTerreno ?? [];
    expect(vs.map((v) => [v.nome, v.tipo, v.cotaM, v.metodo])).toEqual([
      ['M1', 'M', 812.4, 'levantamento topográfico'],
      ['M2', 'M', 812.55, 'levantamento topográfico'],
      ['M3', 'M', 813.9, 'levantamento topográfico'],
      ['M4', 'M', 813.75, 'levantamento topográfico'],
    ]);
    expect(depois.origemDoProjeto).toMatchObject({ cotaM: 809.4, definidaPor: 'Levantamento — M1' });
    // O Quadro de divisas mostra a cota de cada vértice (coluna "Cota").
    expect(roteiroPerimetrico(depois).vertices.map((v) => v.cotaM).sort()).toEqual([812.4, 812.55, 813.75, 813.9]);
  });

  it('"não amarrar a cota" não mexe no zero; o ponto de origem do arquivo que já existe fica', () => {
    const { m, terreo } = estudo();
    const comOrigem = applyCommand(m, { type: 'SetOrigemDoProjeto', origem: { noArquivo: { xM: 1000, yM: 2000, sistema: 'LOCAL' }, cotaM: 800 } }).model;
    const r = importarPontos(PNEZD, 'TEXTO', SEM_LOTE);
    const sem = applyBatch(comOrigem, comandosDoLoteDaTopografia(comOrigem, terreo, r.contorno!, { substituir: false, cotaDoZeroM: null })).model;
    expect(sem.origemDoProjeto?.cotaM).toBe(800);
    const com = applyBatch(comOrigem, comandosDoLoteDaTopografia(comOrigem, terreo, r.contorno!, { substituir: false, cotaDoZeroM: 812.4, referencia: 'M1' })).model;
    expect(com.origemDoProjeto?.noArquivo).toEqual({ xM: 1000, yM: 2000, sistema: 'LOCAL' });
    expect(com.origemDoProjeto?.cotaM).toBe(812.4);
  });

  it('substituir tira o lote antigo (e os nomes dele) antes de pôr o do levantamento', () => {
    const { m, terreo } = estudo();
    const velho = [point(0, 0), point(5000, 0), point(5000, 5000)];
    const comLote = applyBatch(m, [
      ...velho.map((a, i): Command => ({ type: 'AddBoundary', levelId: terreo, a, b: velho[(i + 1) % 3], kind: 'TERRENO' })),
      { type: 'SetVerticeDoTerreno', ponto: point(5000, 5000), nome: 'Velho' },
    ]).model;
    const r = importarPontos(PNEZD, 'TEXTO', SEM_LOTE);
    const depois = applyBatch(comLote, comandosDoLoteDaTopografia(comLote, terreo, r.contorno!, { substituir: true, cotaDoZeroM: null })).model;
    expect(depois.boundaries.filter((b) => b.kind === 'TERRENO')).toHaveLength(4);
    expect((depois.verticesDoTerreno ?? []).map((v) => v.nome)).toEqual(['M1', 'M2', 'M3', 'M4']);
  });
});
