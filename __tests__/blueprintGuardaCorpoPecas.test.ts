/**
 * Guarda-corpo por peças (10/12/2026): a CONTA ÚNICA — sólidos, peças padrão e medidas. Planta, 3D e orçamento leem
 * daqui. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { MATERIAIS_DE_GUARDA_CORPO, point, type GuardaCorpo, type PecaDoGuardaCorpo } from '../utils/blueprintKernel';
import { alturaResolvida, desenhaPorPecas, medidasDasPecas, pecaTemTamanho, pecasPadrao, solidosDoGuardaCorpo } from '../utils/blueprintGuardaCorpoPecas';

const peca = (p: Partial<PecaDoGuardaCorpo> & Pick<PecaDoGuardaCorpo, 'arranjo'>): PecaDoGuardaCorpo => ({
  id: 'p1',
  nome: 'Peça',
  de: { ref: 'PISO', mm: 0 },
  ate: { ref: 'TOPO', mm: 0 },
  larguraMm: 40,
  ...(p.arranjo === 'REPETIDA' ? { comprimentoMm: 40, espacamentoMm: 1200 } : {}),
  ...p,
});
const gc = (pecas: PecaDoGuardaCorpo[], pontos = [point(0, 0), point(3000, 0)], alturaMm = 1100): GuardaCorpo => ({
  id: 'grc_1',
  uid: 'u' as GuardaCorpo['uid'],
  levelId: 'lvl_1',
  tipo: 'GUARDA_CORPO',
  pontos,
  alturaMm,
  material: 'VIDRO',
  itemCode: '',
  descricao: '',
  pecas,
});

describe('solidosDoGuardaCorpo', () => {
  it('Repetida a cada 1200 num trecho de 3000: as duas pontas e duas no meio (0, 1000, 2000, 3000)', () => {
    const s = solidosDoGuardaCorpo(gc([peca({ arranjo: 'REPETIDA' })]), []);
    expect(s.map((x) => x.centro.x)).toEqual([0, 1000, 2000, 3000]);
    expect(s.every((x) => x.centro.y === 0 && x.comprimentoMm === 40 && x.larguraMm === 40)).toBe(true);
  });

  it('polilinha em L com espaçamento maior que os trechos: três peças, o canto uma vez só', () => {
    const s = solidosDoGuardaCorpo(gc([peca({ arranjo: 'REPETIDA', espacamentoMm: 5000 })], [point(0, 0), point(3000, 0), point(3000, 2000)]), []);
    expect(s.map((x) => [x.centro.x, x.centro.y])).toEqual([[0, 0], [3000, 0], [3000, 2000]]);
  });

  it('trecho de 800 com espaçamento 1200: só as pontas, sem NaN', () => {
    const s = solidosDoGuardaCorpo(gc([peca({ arranjo: 'REPETIDA' })], [point(0, 0), point(800, 0)]), []);
    expect(s.map((x) => x.centro.x)).toEqual([0, 800]);
    expect(s.every((x) => Number.isFinite(x.centro.x) && Number.isFinite(x.direcao.x))).toBe(true);
  });

  it('Contínua e Painel: um sólido por trecho, do tamanho do trecho, no meio dele, com a direção unitária', () => {
    const s = solidosDoGuardaCorpo(gc([peca({ arranjo: 'CONTINUA' }), peca({ id: 'p2', arranjo: 'PAINEL' })], [point(0, 0), point(3000, 0), point(3000, 2000)]), []);
    expect(s).toHaveLength(4);
    const [a, b] = s.filter((x) => x.pecaId === 'p1');
    expect(a).toMatchObject({ trecho: 1, centro: { x: 1500, y: 0 }, direcao: { x: 1, y: 0 }, comprimentoMm: 3000 });
    expect(b).toMatchObject({ trecho: 2, centro: { x: 3000, y: 1000 }, direcao: { x: 0, y: 1 }, comprimentoMm: 2000 });
  });

  it('alturas: TOPO acompanha a altura do guarda-corpo, PISO não', () => {
    expect(alturaResolvida({ ref: 'TOPO', mm: 40 }, 1100)).toBe(1060);
    expect(alturaResolvida({ ref: 'TOPO', mm: 40 }, 1200)).toBe(1160);
    expect(alturaResolvida({ ref: 'PISO', mm: 100 }, 1200)).toBe(100);
    const [s] = solidosDoGuardaCorpo(gc([peca({ arranjo: 'CONTINUA', de: { ref: 'TOPO', mm: 40 } })]), []);
    expect([s.zMinMm, s.zMaxMm]).toEqual([1060, 1100]);
  });

  it('peça que fica sem tamanho com a altura atual: não gera sólido', () => {
    const p = peca({ arranjo: 'PAINEL', ate: { ref: 'TOPO', mm: 1000 } });
    expect(pecaTemTamanho(p, 300)).toBe(false);
    expect(pecaTemTamanho(p, 1100)).toBe(true);
    expect(solidosDoGuardaCorpo(gc([p], undefined, 300), [])).toEqual([]);
  });

  it('ponta presa na parede atravessada: o sólido começa na face dela, não no eixo', () => {
    const parede = { a: point(0, -2000), b: point(0, 0), thicknessMm: 200 };
    const [s] = solidosDoGuardaCorpo(gc([peca({ arranjo: 'CONTINUA' })]), [parede]);
    expect(s.comprimentoMm).toBe(2900);
    expect(s.centro.x).toBe(1550);
  });

  it('sem lista: nada', () => {
    expect(solidosDoGuardaCorpo({ ...gc([]), pecas: undefined }, [])).toEqual([]);
  });
});

describe('medidasDasPecas', () => {
  it('Contínua em m, Painel em m² bruta, Repetida em un; un da Contínua = trechos', () => {
    const m = medidasDasPecas(
      gc([peca({ arranjo: 'CONTINUA' }), peca({ id: 'p2', arranjo: 'PAINEL', de: { ref: 'PISO', mm: 100 }, ate: { ref: 'TOPO', mm: 40 } }), peca({ id: 'p3', arranjo: 'REPETIDA' })]),
      [],
    );
    expect(m.get('p1')).toMatchObject({ comprimentoM: 3, unidades: 1 });
    expect(m.get('p1')!.areaM2).toBeCloseTo(3.3, 9);
    expect(m.get('p2')!.areaM2).toBeCloseTo(3 * 0.96, 9);
    expect(m.get('p3')!.unidades).toBe(4);
  });

  it('peça sem tamanho: medida zero', () => {
    const m = medidasDasPecas(gc([peca({ arranjo: 'PAINEL', ate: { ref: 'TOPO', mm: 1000 } })], undefined, 300), []);
    expect(m.get('p1')).toEqual({ comprimentoM: 0, areaM2: 0, unidades: 0 });
  });
});

describe('pecasPadrao', () => {
  const nomes = (l: PecaDoGuardaCorpo[]) => l.map((p) => p.nome);
  it('a tabela do spec, por vedação, ids p1…pn, todas com tamanho a 1100', () => {
    expect(nomes(pecasPadrao('GUARDA_CORPO', 'VIDRO', 1100))).toEqual(['Corrimão', 'Vidro', 'Perfil de base']);
    expect(nomes(pecasPadrao('GUARDA_CORPO', 'METALICO', 1100))).toEqual(['Corrimão', 'Travessa inferior', 'Montante', 'Balaústre']);
    expect(nomes(pecasPadrao('GUARDA_CORPO', 'INOX', 1100))).toEqual(['Corrimão', 'Travessa', 'Travessa', 'Montante']);
    expect(nomes(pecasPadrao('GUARDA_CORPO', 'MADEIRA', 1100))).toEqual(['Corrimão', 'Rodapé', 'Montante', 'Balaústre']);
    expect(nomes(pecasPadrao('GUARDA_CORPO', 'ALVENARIA', 1100))).toEqual(['Mureta', 'Chapim']);
    for (const v of MATERIAIS_DE_GUARDA_CORPO) {
      const l = pecasPadrao('GUARDA_CORPO', v, 1100);
      expect(l.map((p) => p.id)).toEqual(l.map((_, i) => `p${i + 1}`));
      expect(l.every((p) => pecaTemTamanho(p, 1100))).toBe(true);
      expect(nomes(pecasPadrao('CORRIMAO', v, 920))).toEqual(['Corrimão', 'Suporte']);
      expect(pecasPadrao('CORRIMAO', v, 920).every((p) => pecaTemTamanho(p, 920))).toBe(true);
    }
  });

  it('valores pinados: corrimão do vidro e balaústre do gradil', () => {
    const [corrimao, vidro] = pecasPadrao('GUARDA_CORPO', 'VIDRO', 1100);
    expect(corrimao).toEqual({ id: 'p1', nome: 'Corrimão', arranjo: 'CONTINUA', de: { ref: 'TOPO', mm: 40 }, ate: { ref: 'TOPO', mm: 0 }, larguraMm: 50 });
    expect(vidro).toEqual({ id: 'p2', nome: 'Vidro', arranjo: 'PAINEL', de: { ref: 'PISO', mm: 100 }, ate: { ref: 'TOPO', mm: 40 }, larguraMm: 10 });
    const balaustre = pecasPadrao('GUARDA_CORPO', 'METALICO', 1100)[3];
    expect(balaustre).toEqual({ id: 'p4', nome: 'Balaústre', arranjo: 'REPETIDA', de: { ref: 'PISO', mm: 120 }, ate: { ref: 'TOPO', mm: 50 }, larguraMm: 20, comprimentoMm: 20, espacamentoMm: 120 });
  });

  it('mureta pela espessura da peça (ou 150) e chapim 50 mais largo', () => {
    expect(pecasPadrao('GUARDA_CORPO', 'ALVENARIA', 1100, 200).map((p) => p.larguraMm)).toEqual([200, 250]);
    expect(pecasPadrao('GUARDA_CORPO', 'ALVENARIA', 1100).map((p) => p.larguraMm)).toEqual([150, 200]);
  });

  it('numa altura onde não cabem, as peças somem e os ids continuam em sequência', () => {
    const l = pecasPadrao('GUARDA_CORPO', 'METALICO', 100);
    expect(l.every((p) => pecaTemTamanho(p, 100))).toBe(true);
    expect(l.map((p) => p.id)).toEqual(l.map((_, i) => `p${i + 1}`));
    expect(l.length).toBeLessThan(4);
  });
});

// ─── Task 3: aparência e pegadas na planta ──────────────────────────────────────────────────────────────────────────
import { aparenciaDaPeca, pegadasDoGuardaCorpo } from '../utils/blueprintGuardaCorpoPecas';
import { indicePorCodigo, type Material } from '../utils/blueprintMateriais';

const material = (codigo: string, cor: string | null, propriedades: Record<string, unknown> = {}): Material => ({
  id: codigo, organizationId: 'org', codigo, nome: codigo, fonte: 'INTERNA', unidade: 'm', custo: 0, fabricante: null,
  densidadeKgM3: null, condutividadeWmK: null, cor, funcao: null, espessuraPadraoMm: null, propriedades, active: true,
  createdAt: '', updatedAt: '',
});
const biblioteca = indicePorCodigo([
  material('AL-1', '#f97316', { opacidadePct: 30 }),
  material('VD-1', '#22c55e', { hachura: { padrao: 'DIAGONAL', escalaPct: 100, rotacaoGraus: 0 } }),
]);

describe('aparenciaDaPeca', () => {
  it('com o material na biblioteca: cor, opacidade e hachura dele', () => {
    const a = aparenciaDaPeca(peca({ arranjo: 'CONTINUA', material: 'AL-1' }), 'VIDRO', biblioteca);
    expect(a).toMatchObject({ cor: '#f97316', opacidade: 0.3, hachura: null, doMaterial: true, corDoMaterial: '#f97316' });
    expect(aparenciaDaPeca(peca({ arranjo: 'PAINEL', material: 'VD-1' }), 'VIDRO', biblioteca).hachura?.padrao).toBe('DIAGONAL');
  });

  it('código fora da biblioteca, ou biblioteca ainda carregando: o padrão do tipo de vedação', () => {
    const fora = aparenciaDaPeca(peca({ arranjo: 'PAINEL', material: 'XX-9' }), 'VIDRO', biblioteca);
    expect(fora).toMatchObject({ cor: '#bae6fd', opacidade: 0.4, hachura: null, doMaterial: false, corDoMaterial: null });
    expect(aparenciaDaPeca(peca({ arranjo: 'PAINEL' }), 'MADEIRA', undefined)).toMatchObject({ cor: '#a16207', opacidade: 1 });
    expect(aparenciaDaPeca(peca({ arranjo: 'PAINEL' }), 'ALVENARIA', undefined).cor).toBe('#e7e5e4');
    expect(aparenciaDaPeca(peca({ arranjo: 'PAINEL' }), 'METALICO', undefined).cor).toBe('#334155');
    expect(aparenciaDaPeca(peca({ arranjo: 'CONTINUA' }), 'VIDRO', undefined).cor).toBe('#334155');
    expect(aparenciaDaPeca(peca({ arranjo: 'REPETIDA' }), 'MADEIRA', undefined).cor).toBe('#a16207');
  });
});

describe('pegadasDoGuardaCorpo', () => {
  const emL = [point(0, 0), point(3000, 0), point(3000, 2000)];
  it('Contínua em L: um polígono só, com o canto externo em meia-esquadria', () => {
    const [p] = pegadasDoGuardaCorpo(gc([peca({ arranjo: 'CONTINUA', larguraMm: 50 })], emL), [], undefined);
    expect(p.contorno.some((q) => Math.abs(q.x - 3025) < 1e-6 && Math.abs(q.y + 25) < 1e-6)).toBe(true);
    expect(p.contorno.some((q) => Math.abs(q.x - 2975) < 1e-6 && Math.abs(q.y - 25) < 1e-6)).toBe(true);
    expect(p.contorno).toHaveLength(6);
  });

  it('Repetida: um retângulo comprimento × largura por peça', () => {
    const ps = pegadasDoGuardaCorpo(gc([peca({ arranjo: 'REPETIDA', larguraMm: 40, comprimentoMm: 60 })]), [], undefined);
    expect(ps).toHaveLength(4);
    const xs = ps[1].contorno.map((q) => q.x);
    const ys = ps[1].contorno.map((q) => q.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(60, 9);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(40, 9);
  });

  it('ordem pela altura do topo (a mais alta por cima); sem material, sem preenchimento; com hachura, linhas', () => {
    const ps = pegadasDoGuardaCorpo(
      gc([peca({ id: 'p1', arranjo: 'CONTINUA', de: { ref: 'TOPO', mm: 40 }, material: 'AL-1' }), peca({ id: 'p2', arranjo: 'PAINEL', de: { ref: 'PISO', mm: 100 }, ate: { ref: 'TOPO', mm: 40 }, material: 'VD-1' }), peca({ id: 'p3', arranjo: 'CONTINUA', ate: { ref: 'PISO', mm: 100 } })]),
      [],
      biblioteca,
    );
    expect(ps.map((p) => p.pecaId)).toEqual(['p3', 'p2', 'p1']);
    expect(ps[0].preenchimento).toBeNull();
    expect(ps[1].preenchimento).toBe('#22c55e');
    expect(ps[1].linhas.length).toBeGreaterThan(0);
    expect(ps[2].preenchimento).toBe('#f97316');
  });
});

describe('desenhaPorPecas — revisão final, I-3', () => {
  it('sem lista: desenho simples', () => {
    expect(desenhaPorPecas({ ...gc([]), pecas: undefined })).toBe(false);
  });
  it('com ao menos uma peça com tamanho: por peças', () => {
    expect(desenhaPorPecas(gc([peca({ arranjo: 'CONTINUA', de: { ref: 'TOPO', mm: 50 }, ate: { ref: 'TOPO', mm: 0 } })]))).toBe(true);
  });
  it('lista toda sem tamanho na altura atual (rodapé até 150 num guarda-corpo de 100): volta ao desenho simples, nunca some', () => {
    const rodape = peca({ arranjo: 'CONTINUA', de: { ref: 'PISO', mm: 0 }, ate: { ref: 'PISO', mm: 150 } });
    expect(desenhaPorPecas(gc([rodape], undefined, 100))).toBe(false);
    expect(desenhaPorPecas(gc([rodape], undefined, 1100))).toBe(true);
  });
});
