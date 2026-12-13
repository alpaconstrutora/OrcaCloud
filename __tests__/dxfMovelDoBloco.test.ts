/**
 * MODELO DO MÓVEL NA IMPORTAÇÃO DXF/DWG (12/12/2026). Pedido: "Escolher o modelo do móvel ao importar DWG/DXF. Na
 * importação, o móvel vem como bloco, e o bloco não recebe modelo do cadastro." — "implementar 1, 2 e 3".
 * Plano: docs/planos/2026-12-12-modelo-do-movel-na-importacao-dxf.md. DXF sintético (o repositório é público).
 */
import { describe, expect, it } from 'vitest';
import { lerDxf } from '../utils/dxfLeitor';
import {
  blocosDoDesenho,
  comandoDaPeca,
  jaNoLugar,
  palpiteDeModeloDoBloco,
  pecasDosBlocos,
  textoDaMedidaDivergente,
  tipoPeloNomeDoBloco,
} from '../utils/dxfMovelDoBloco';
import type { ModeloDaImportacao } from '../utils/dxfModeloDaCamada';
import { applyCommand, emptyModel, TIPOS_DE_COMPONENTE } from '../utils/blueprintKernel';

type Par = [string, string];
const L = (x1: number, y1: number, x2: number, y2: number, camada = '0'): Par[] => [['0', 'LINE'], ['8', camada], ['10', String(x1)], ['20', String(y1)], ['11', String(x2)], ['21', String(y2)]];
const retangulo = (x0: number, y0: number, x1: number, y1: number, camada = '0'): Par[] => [...L(x0, y0, x1, y0, camada), ...L(x1, y0, x1, y1, camada), ...L(x1, y1, x0, y1, camada), ...L(x0, y1, x0, y0, camada)];
const bloco = (nome: string, corpo: Par[], base: [number, number] = [0, 0]): Par[] => [['0', 'BLOCK'], ['8', '0'], ['2', nome], ['10', String(base[0])], ['20', String(base[1])], ...corpo, ['0', 'ENDBLK']];
const insert = (nome: string, x: number, y: number, o: { rot?: number; sx?: number; sy?: number; camada?: string } = {}): Par[] => [
  ['0', 'INSERT'], ['8', o.camada ?? 'MOBILIARIO'], ['2', nome], ['10', String(x)], ['20', String(y)],
  ...(o.sx !== undefined ? [['41', String(o.sx)] as Par] : []),
  ...(o.sy !== undefined ? [['42', String(o.sy)] as Par] : []),
  ...(o.rot !== undefined ? [['50', String(o.rot)] as Par] : []),
];
function dxf(blocos: Par[], entidades: Par[]): string {
  return [
    ['0', 'SECTION'], ['2', 'HEADER'], ['9', '$INSUNITS'], ['70', '4'], ['0', 'ENDSEC'],
    ['0', 'SECTION'], ['2', 'BLOCKS'], ...blocos, ['0', 'ENDSEC'],
    ['0', 'SECTION'], ['2', 'ENTITIES'], ...entidades, ['0', 'ENDSEC'], ['0', 'EOF'],
  ].flat().join('\n');
}

/** O vaso desenhado do canto (ponto-base no canto): 380 × 600, com a bacia (um círculo) dentro. */
const VASO: Par[] = bloco('VASO SANITARIO', [...retangulo(0, 0, 380, 600), ['0', 'CIRCLE'], ['8', '0'], ['10', '190'], ['20', '350'], ['40', '150']]);
/** A cama desenhada "deitada": 1900 de comprido em X, 1400 em Y. */
const CAMA: Par[] = bloco('CAMA CASAL', retangulo(0, 0, 1900, 1400));
const ARVORE: Par[] = bloco('ARVORE', [['0', 'CIRCLE'], ['8', '0'], ['10', '0'], ['20', '0'], ['40', '500']]);

const componente = (id: string, nome: string, tipoId: string, l: number, p: number, h: number, extra: Record<string, unknown> = {}): ModeloDaImportacao =>
  ({ id, nome, categoria: 'COMPONENTE', propriedades: { familia: 'COMPONENTE', tipoId, familiaDoComponente: tipoId === 'VASO' ? 'LOUCA' : 'MOBILIARIO', larguraMm: l, profundidadeMm: p, alturaMm: h, ...extra } }) as ModeloDaImportacao;
const MODELOS: ModeloDaImportacao[] = [
  componente('vaso-ravena', 'Vaso Ravena', 'VASO', 400, 650, 400, { itemCode: 'LOU-01', descricao: 'Bacia com caixa acoplada', materiais: { CORPO: 'LOU-BR', ASSENTO: 'PP-BR' } }),
  componente('cama-queen', 'Cama queen', 'CAMA_CASAL', 1400, 1900, 500),
  componente('cama-solteiro', 'Cama de solteiro', 'CAMA_SOLTEIRO', 900, 1900, 500),
  componente('outro-hidro', 'Hidromassagem', 'OUTRO', 1700, 800, 600, { ligaAoPonto: 'CHUVEIRO' }),
  // Não é móvel: não entra no palpite do bloco.
  { id: 'p80', nome: 'Porta 80', categoria: 'PORTA', larguraMm: 800, esquadria: { kind: 'door', widthMm: 800, heightMm: 2100, sillMm: 0, embutida: false, itemCode: '', descricao: '', vidro: null, configuracao: null } },
];
const arred = (p: { x: number; y: number }) => ({ x: Math.round(p.x), y: Math.round(p.y) });

describe('leitor: a instância de cada traço', () => {
  it('dois INSERT do mesmo bloco: traços com índices diferentes; o aninhado leva o índice do INSERT de cima', () => {
    const SALA = bloco('SALA', [['0', 'INSERT'], ['8', '0'], ['2', 'VASO SANITARIO'], ['10', '0'], ['20', '0']]);
    const r = lerDxf(dxf([...VASO, ...SALA], [...insert('VASO SANITARIO', 0, 0), ...insert('VASO SANITARIO', 5000, 0), ...insert('SALA', 9000, 0)]));
    expect(r.insercoes.map((i) => [i.nome, i.indice])).toEqual([['VASO SANITARIO', 0], ['VASO SANITARIO', 1], ['SALA', 2]]);
    expect(new Set(r.segmentos.map((s) => s.insercao))).toEqual(new Set([0, 1, 2]));
    expect(r.segmentos.filter((s) => s.insercao === 2).every((s) => s.bloco === 'SALA')).toBe(true);
    expect(r.arcos.map((a) => a.insercao)).toEqual([0, 1, 2]);
    // Traço solto não tem instância.
    expect(lerDxf(dxf([], L(0, 0, 10, 0, 'PAREDE'))).segmentos[0].insercao).toBeUndefined();
  });
});

describe('blocosDoDesenho', () => {
  it('nome e quantidade dos blocos com desenho; anônimo, OPURA-* e sem definição ficam de fora', () => {
    const r = lerDxf(
      dxf([...VASO, ...CAMA, ...bloco('OPURA-PORTA', L(0, 0, 800, 0)), ...bloco('*U3', L(0, 0, 1, 0)), ...bloco('SO TEXTO', [])], [
        ...insert('VASO SANITARIO', 0, 0), ...insert('VASO SANITARIO', 5000, 0, { camada: 'LOUCAS' }), ...insert('CAMA CASAL', 0, 5000),
        ...insert('OPURA-PORTA', 0, 0), ...insert('*U3', 0, 0), ...insert('SO TEXTO', 0, 0), ...insert('NAO EXISTE', 0, 0),
      ]),
    );
    expect(blocosDoDesenho(r)).toEqual([
      { nome: 'VASO SANITARIO', quantas: 2, camadas: ['MOBILIARIO', 'LOUCAS'] },
      { nome: 'CAMA CASAL', quantas: 1, camadas: ['MOBILIARIO'] },
    ]);
  });
});

describe('palpite pelo nome do bloco', () => {
  it('o tipo pelo nome, sem acento e sem caixa', () => {
    expect(tipoPeloNomeDoBloco('VASO')).toBe('VASO');
    expect(tipoPeloNomeDoBloco('Bacia_Sanitária-Deca')).toBe('VASO');
    expect(tipoPeloNomeDoBloco('BACIA')).toBe('VASO');
    expect(tipoPeloNomeDoBloco('CAMA CASAL')).toBe('CAMA_CASAL');
    expect(tipoPeloNomeDoBloco('cama-queen')).toBe('CAMA_CASAL');
    expect(tipoPeloNomeDoBloco('Cama Solteiro 88')).toBe('CAMA_SOLTEIRO');
    expect(tipoPeloNomeDoBloco('LAVATORIO')).toBe('LAVATORIO');
    expect(tipoPeloNomeDoBloco('Geladeira Duplex')).toBe('GELADEIRA');
    expect(tipoPeloNomeDoBloco('MESA JANTAR 6 LUGARES')).toBe('MESA_JANTAR');
    expect(tipoPeloNomeDoBloco('Sofá 3 lugares')).toBe('SOFA');
    expect(tipoPeloNomeDoBloco('Pia cozinha')).toBe('BANCADA');
    // Sem tipo: árvore, carro, a cota.
    expect(tipoPeloNomeDoBloco('ARVORE')).toBeNull();
    expect(tipoPeloNomeDoBloco('CARRO')).toBeNull();
    // Palavra inteira: "CAMARIM" não é cama.
    expect(tipoPeloNomeDoBloco('CAMARIM')).toBeNull();
  });

  it.runIf((TIPOS_DE_COMPONENTE as readonly string[]).includes('BANHEIRA'))('os tipos novos do #1045 entram quando existem no kernel', () => {
    expect(tipoPeloNomeDoBloco('BANHEIRA')).toBe('BANHEIRA');
    expect(tipoPeloNomeDoBloco('Bidê')).toBe('BIDE');
    expect(tipoPeloNomeDoBloco('CUBA DE APOIO')).toBe('CUBA_APOIO');
    expect(tipoPeloNomeDoBloco('Churrasqueira')).toBe('CHURRASQUEIRA');
  });

  it('o modelo: pelo nome do modelo primeiro, senão pelo tipo; só modelos de COMPONENTE', () => {
    expect(palpiteDeModeloDoBloco('VASO RAVENA', MODELOS)).toBe('vaso-ravena');
    expect(palpiteDeModeloDoBloco('BACIA', MODELOS)).toBe('vaso-ravena');
    expect(palpiteDeModeloDoBloco('CAMA CASAL', MODELOS)).toBe('cama-queen');
    expect(palpiteDeModeloDoBloco('Hidromassagem', MODELOS)).toBe('outro-hidro');
    expect(palpiteDeModeloDoBloco('PORTA 80', MODELOS)).toBeNull();
    expect(palpiteDeModeloDoBloco('ARVORE', MODELOS)).toBeNull();
    // Tipo reconhecido, mas sem modelo desse tipo no cadastro: sem palpite.
    expect(palpiteDeModeloDoBloco('GELADEIRA', MODELOS)).toBeNull();
  });
});

describe('a peça de cada INSERT pareado', () => {
  const vaso = MODELOS[0];
  const cama = MODELOS[1];
  const modeloDe = (nome: string) => (nome === 'VASO SANITARIO' ? vaso : nome === 'CAMA CASAL' ? cama : null);

  it('no CENTRO da caixa do bloco (o ponto-base é o canto), com o giro do INSERT', () => {
    const r = lerDxf(dxf([...VASO], [...insert('VASO SANITARIO', 1000, 2000), ...insert('VASO SANITARIO', 5000, 5000, { rot: 90 })]));
    const pecas = pecasDosBlocos(r, 1, modeloDe);
    expect(pecas.map((p) => [arred(p.at), p.rotacaoGraus])).toEqual([
      [{ x: 1190, y: 2300 }, 0],
      // (190, 300) girado 90° = (−300, 190).
      [{ x: 4700, y: 5190 }, 90],
    ]);
    expect(pecas[0].caixa).toEqual({ larguraMm: 380, profundidadeMm: 600 });
  });

  it('proporção trocada (a cama desenhada deitada) soma 90°, e a caixa vem no sentido da peça', () => {
    const r = lerDxf(dxf([...CAMA], insert('CAMA CASAL', 0, 0)));
    const [p] = pecasDosBlocos(r, 1, modeloDe);
    expect(p.rotacaoGraus).toBe(90);
    expect(arred(p.at)).toEqual({ x: 950, y: 700 });
    expect(p.caixa).toEqual({ larguraMm: 1400, profundidadeMm: 1900 });
  });

  it('espelho em X não muda o giro; espelho em Y vira 180°; a escala só entra na caixa', () => {
    const r = lerDxf(dxf([...VASO], [
      ...insert('VASO SANITARIO', 1000, 2000, { sx: -1 }),
      ...insert('VASO SANITARIO', 1000, 2000, { sy: -1 }),
      ...insert('VASO SANITARIO', 1000, 2000, { sx: 2, sy: 2 }),
    ]));
    const [x, y, dobro] = pecasDosBlocos(r, 1, modeloDe);
    expect([arred(x.at), x.rotacaoGraus]).toEqual([{ x: 810, y: 2300 }, 0]);
    expect([arred(y.at), y.rotacaoGraus]).toEqual([{ x: 1190, y: 1700 }, 180]);
    expect([arred(dobro.at), dobro.rotacaoGraus, dobro.caixa]).toEqual([{ x: 1380, y: 2600 }, 0, { larguraMm: 760, profundidadeMm: 1200 }]);
  });

  it('arquivo em metro: a posição passa a milímetro', () => {
    const VASO_M = bloco('VASO SANITARIO', retangulo(0, 0, 0.38, 0.6));
    const [p] = pecasDosBlocos(lerDxf(dxf(VASO_M, insert('VASO SANITARIO', 1, 2))), 1000, modeloDe);
    expect(arred(p.at)).toEqual({ x: 1190, y: 2300 });
    expect(p.caixa).toEqual({ larguraMm: 380, profundidadeMm: 600 });
  });

  it('bloco sem modelo ("—") não vira peça', () => {
    const r = lerDxf(dxf([...VASO, ...ARVORE], [...insert('VASO SANITARIO', 0, 0), ...insert('ARVORE', 0, 0)]));
    expect(pecasDosBlocos(r, 1, () => null)).toEqual([]);
    expect(pecasDosBlocos(r, 1, modeloDe).map((p) => p.bloco)).toEqual(['VASO SANITARIO']);
  });
});

describe('o comando da peça', () => {
  const nivel = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const levelId = nivel.levels[0].id;

  it('AddComponente com o nome, as medidas, o item e os materiais do modelo — o kernel aceita', () => {
    const r = lerDxf(dxf([...VASO], insert('VASO SANITARIO', 1000, 2000, { rot: 90 })));
    const [peca] = pecasDosBlocos(r, 1, () => MODELOS[0]);
    const cmd = comandoDaPeca(levelId, peca, 10, -20);
    expect(cmd).toMatchObject({
      type: 'AddComponente', levelId, tipoId: 'VASO', at: { x: 710, y: 2170 }, rotacaoGraus: 90,
      larguraMm: 400, profundidadeMm: 650, alturaMm: 400, familia: 'LOUCA', modelo: 'Vaso Ravena', itemCode: 'LOU-01', descricao: 'Bacia com caixa acoplada', materiais: { CORPO: 'LOU-BR', ASSENTO: 'PP-BR' },
    });
    const c = applyCommand(nivel, cmd).model.componentes![0];
    expect(c).toMatchObject({ tipoId: 'VASO', modelo: 'Vaso Ravena', larguraMm: 400, rotacaoGraus: 90, materiais: { CORPO: 'LOU-BR', ASSENTO: 'PP-BR' } });
  });

  it('o OUTRO leva o ponto que o modelo pede', () => {
    const r = lerDxf(dxf([...VASO], insert('VASO SANITARIO', 0, 0)));
    const [peca] = pecasDosBlocos(r, 1, () => MODELOS[3]);
    const cmd = comandoDaPeca(levelId, peca, 0, 0);
    expect(cmd).toMatchObject({ tipoId: 'OUTRO', modelo: 'Hidromassagem', ligaAoPonto: 'CHUVEIRO' });
    expect(applyCommand(nivel, cmd).model.componentes![0].ligaAoPonto).toBe('CHUVEIRO');
  });

  it('jaNoLugar: o mesmo modelo a até 5 cm do centro no mesmo pavimento', () => {
    const com = applyCommand(nivel, { type: 'AddComponente', levelId, tipoId: 'VASO', at: { x: 1000, y: 1000 }, modelo: 'Vaso Ravena' }).model;
    expect(jaNoLugar(com, levelId, { x: 1030, y: 1040 }, 'Vaso Ravena')).toBe(true);
    expect(jaNoLugar(com, levelId, { x: 1100, y: 1000 }, 'Vaso Ravena')).toBe(false);
    expect(jaNoLugar(com, levelId, { x: 1000, y: 1000 }, 'Outro vaso')).toBe(false);
  });
});

describe('textoDaMedidaDivergente', () => {
  it('agrupa por modelo, com a caixa do bloco em cm', () => {
    expect(textoDaMedidaDivergente([
      { nome: 'Vaso Ravena', caixa: { larguraMm: 760, profundidadeMm: 1200 } },
      { nome: 'Vaso Ravena', caixa: { larguraMm: 760, profundidadeMm: 1200 } },
      { nome: 'Cama queen', caixa: { larguraMm: 1600, profundidadeMm: 2000 } },
    ])).toBe("3 peças com a medida do modelo diferente da do bloco (mais de 10 cm) — ficou a do modelo: 'Vaso Ravena': bloco de 76 × 120 cm; 'Cama queen': bloco de 160 × 200 cm");
  });
});
