/**
 * O PONTO DE ORIGEM DO PROJETO NAS IMPORTAÇÕES (L3, 14/12/2026) — as contas, sem tela.
 *
 * Pedido do usuário: *"implementar uma forma de inserir um ponto de origem ou um ponto que o usuário escolher para que
 * uma importação caia na mesma coordenada que a outra"*.
 *
 * O caso que importa: o DWG do arquiteto e o levantamento do topógrafo no MESMO sistema de coordenadas local (a km do
 * zero, como o CAD real). O primeiro define a origem; o segundo, pela origem, cai em cima — mesmo trazendo outra coisa
 * (o levantamento tem pontos fora da casa, o DWG não), que com "Encostar na origem" daria outro canto e outro lugar.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, type BlueprintModel } from '../utils/blueprintKernel';
import { ancoragemPadrao, caixaDePontos, comandoDeDefinirOrigem, deslocamentoDaImportacao, verticeMaisPerto } from '../utils/ancoragemImportacao';
import { importarPontos } from '../utils/blueprintTopografiaImportacao';
import { comandosDoLoteDaTopografia } from '../utils/blueprintLoteDaTopografia';

const comNivel = (): BlueprintModel => applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;

describe('ancoragem pelo ponto de origem', () => {
  it('o ponto do arquivo gravado vai para o zero; sem origem, não desloca', () => {
    expect(deslocamentoDaImportacao('PONTO_DE_ORIGEM', null, null, { xM: 1000.5, yM: 2000 })).toEqual({ dx: -1_000_500, dy: -2_000_000 });
    expect(deslocamentoDaImportacao('PONTO_DE_ORIGEM', { minX: 5, minY: 5, maxX: 9, maxY: 9 }, null, null)).toEqual({ dx: 0, dy: 0 });
  });

  it('o padrão é a origem quando o projeto tem uma', () => {
    const m = comNivel();
    expect(ancoragemPadrao(m, 'ORIGEM')).toBe('ORIGEM');
    const comOrigem = applyCommand(m, { type: 'SetOrigemDoProjeto', origem: { noArquivo: { xM: 1, yM: 2, sistema: 'LOCAL' } } }).model;
    expect(ancoragemPadrao(comOrigem, 'ARQUIVO')).toBe('PONTO_DE_ORIGEM');
  });

  it('definir a origem guarda o ponto que foi para o zero e não perde a cota do zero', () => {
    const m = applyCommand(comNivel(), { type: 'SetOrigemDoProjeto', origem: { cotaM: 812.4 } }).model;
    const depois = applyCommand(m, comandoDeDefinirOrigem(m, { dx: -1_000_000, dy: -2_000_500 }, 'Importação DXF — a.dxf')).model;
    expect(depois.origemDoProjeto).toMatchObject({ noArquivo: { xM: 1000, yM: 2000.5, sistema: 'LOCAL' }, cotaM: 812.4, definidaPor: 'Importação DXF — a.dxf' });
  });
});

describe('o DWG do arquiteto e o levantamento caem um sobre o outro', () => {
  // O sistema local do topógrafo/arquiteto: a casa a (1.010; 2.010) m, o lote de 1.000 a 1.030 × 2.000 a 2.020.
  const LEVANTAMENTO = [
    '1;2000,000;1000,000;812,40;M1',
    '2;2000,000;1030,000;812,55;M2',
    '3;2020,000;1030,000;813,90;M3',
    '4;2020,000;1000,000;813,75;M4',
    '5;1990,000;995,000;811,00;RUA', // fora do lote: muda o canto mínimo do que entra
  ].join('\n');

  it('o primeiro (DWG) define a origem; o levantamento, pela origem, põe M1 no canto certo da casa', () => {
    // 1) DWG: a casa de 10 × 8 m em (1.010.000; 2.010.000) mm do arquivo, "Encostar na origem" → o canto da casa no zero.
    const casa = [{ x: 1_010_000, y: 2_010_000 }, { x: 1_020_000, y: 2_018_000 }];
    const desloc = deslocamentoDaImportacao('ORIGEM', caixaDePontos(casa), null);
    const m = applyCommand(comNivel(), comandoDeDefinirOrigem(comNivel(), desloc, 'Importação DXF — arquitetura.dwg')).model;
    expect(m.origemDoProjeto?.noArquivo).toMatchObject({ xM: 1010, yM: 2010 });

    // 2) O levantamento, Automático: com origem gravada, ela manda.
    const r = importarPontos(LEVANTAMENTO, 'TEXTO', { anel: null, georreferencia: null, origemDoProjeto: m.origemDoProjeto!.noArquivo }, { unidade: 'M' });
    expect(r.detectado.ancoragem).toBe('PONTO_DE_ORIGEM');
    // M1 = (1.000; 2.000) m no arquivo, 10 m antes do canto da casa nos dois eixos.
    expect(r.contorno!.pontos[0]).toMatchObject({ x: -10_000, y: -10_000, nome: '1', codigo: 'M1' });
    expect(r.detectado.deslocamentoMm).toEqual({ dx: -1_010_000, dy: -2_010_000 });
  });

  it('o PRIMEIRO levantamento, sem lote nem origem e longe do zero, encosta o canto do lote no zero — e o lote entra', () => {
    // Conferência na tela (14/12/2026): com "Direto", a origem típica do topógrafo (1.000; 1.000) m punha o lote a
    // 1 km do zero, além do que o desenho aceita (±1.000.000 mm) — o lote era recusado e a origem gravada era (0; 0).
    const r = importarPontos(LEVANTAMENTO, 'TEXTO', { anel: null, georreferencia: null }, { unidade: 'M' });
    expect(r.detectado.ancoragem).toBe('CANTO_NA_ORIGEM');
    // O canto do LOTE (M1), e não o dos pontos: o ponto da rua, fora do lote, fica em coordenada negativa.
    expect(r.contorno!.pontos[0]).toMatchObject({ x: 0, y: 0, codigo: 'M1' });
    expect(r.detectado.deslocamentoMm).toEqual({ dx: -1_000_000, dy: -2_000_000 });
    expect(r.avisos.some((a) => /canto do lote foi levado ao zero/.test(a))).toBe(true);
    const m = comNivel();
    const cmds = comandosDoLoteDaTopografia(m, m.levels[0].id, r.contorno!, {
      substituir: false,
      cotaDoZeroM: 812.4,
      origemNoArquivo: { xM: 1000, yM: 2000 },
    });
    const depois = applyBatch(m, cmds).model;
    expect(depois.boundaries.filter((b) => b.kind === 'TERRENO')).toHaveLength(4);
    expect(depois.origemDoProjeto?.noArquivo).toMatchObject({ xM: 1000, yM: 2000 });
  });

  it('perto do zero, o Automático continua Direto (o arquivo já está nas coordenadas do desenho)', () => {
    const perto = ['1;0;0;10;M1', '2;0;30;10;M2', '3;20;30;10;M3', '4;20;0;10;M4'].join('\n');
    const r = importarPontos(perto, 'TEXTO', { anel: null, georreferencia: null }, { unidade: 'M' });
    expect(r.detectado.ancoragem).toBe('DIRETO');
    expect(r.contorno!.pontos[1]).toMatchObject({ x: 30_000, y: 0 });
  });

  it('pela origem e fora do lote desenhado: avisa que o arquivo pode estar em outro sistema', () => {
    const anel = [{ x: 500_000, y: 500_000 }, { x: 530_000, y: 500_000 }, { x: 530_000, y: 520_000 }];
    const r = importarPontos(LEVANTAMENTO, 'TEXTO', { anel, georreferencia: null, origemDoProjeto: { xM: 1010, yM: 2010 } }, { unidade: 'M' });
    expect(r.avisos.some((a) => /outro sistema de coordenadas/.test(a))).toBe(true);
  });

  it('o levantamento que lança o lote também pode definir a origem (o ponto do arquivo no zero)', () => {
    const m = comNivel();
    // "Centro do lote": o desenho já tem um lote de 30 × 20 m no zero; o levantamento é levado até ele.
    const anel = [{ x: 0, y: 0 }, { x: 30_000, y: 0 }, { x: 30_000, y: 20_000 }, { x: 0, y: 20_000 }];
    const r = importarPontos(LEVANTAMENTO, 'TEXTO', { anel, georreferencia: null }, { unidade: 'M', ancoragem: 'CENTRO_DO_LOTE' });
    const d = r.detectado.deslocamentoMm!;
    const origemNoArquivo = { xM: (0 - d.dx) / 1000, yM: (0 - d.dy) / 1000 };
    const depois = applyBatch(m, comandosDoLoteDaTopografia(m, m.levels[0].id, r.contorno!, { substituir: false, cotaDoZeroM: null, origemNoArquivo })).model;
    const o = depois.origemDoProjeto!.noArquivo!;
    expect(o.sistema).toBe('LOCAL');
    expect(depois.origemDoProjeto?.definidaPor).toBe('Levantamento');
    // O vértice M1 no desenho + a origem = M1 no arquivo (1.000; 2.000) m: é isso que faz o próximo arquivo cair aqui.
    const m1 = r.contorno!.pontos[0];
    expect(m1.x + o.xM * 1000).toBeCloseTo(1_000_000, 0);
    expect(m1.y + o.yM * 1000).toBeCloseTo(2_000_000, 0);
  });
});

describe('"Por um ponto" (L3b)', () => {
  const pecas = { minX: 500_000, minY: 300_000, maxX: 504_000, maxY: 300_150 };

  it('o ponto do arquivo cai no ponto do desenho', () => {
    const par = { noArquivo: { x: 500_000, y: 300_000 }, noDesenho: { x: 10_000, y: 20_000 } };
    expect(deslocamentoDaImportacao('POR_UM_PONTO', pecas, null, null, par)).toEqual({ dx: -490_000, dy: -280_000 });
  });

  it('enquanto falta um dos pontos, a prévia fica encostada na origem — é nela que se aponta', () => {
    expect(deslocamentoDaImportacao('POR_UM_PONTO', pecas, null, null, { noArquivo: { x: 1, y: 2 }, noDesenho: null })).toEqual({ dx: -500_000, dy: -300_000 });
    expect(deslocamentoDaImportacao('POR_UM_PONTO', pecas, null, null, null)).toEqual({ dx: -500_000, dy: -300_000 });
  });

  it('o canto mais perto dentro da tolerância; longe de todos, nenhum', () => {
    const cantos = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
    expect(verticeMaisPerto(cantos, { x: 90, y: 20 }, 50)).toEqual({ x: 100, y: 0 });
    expect(verticeMaisPerto(cantos, { x: 50, y: 50 }, 50)).toBeNull();
  });
});
