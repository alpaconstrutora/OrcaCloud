/**
 * PLANTA BAIXA POR TIPOLOGIA (Espelho de Vendas 3D, F5 — 10/11/2026): a chave que casa a tipologia da unidade com a
 * planta cadastrada, e a lista do cadastro. Puro. Plano: docs/planos/2026-11-09-espelho-de-vendas-3d.md.
 */
import { describe, expect, it } from 'vitest';
import {
  chaveDaTipologia,
  textoDaTipologiaParecida,
  tipologiaParecida,
  humanizadaExternaDa,
  pinosDaColuna,
  pinosDoEstilo,
  pinosGravadosDaExterna,
  plantaNaFicha,
  plantaParaAFicha,
  plantasNaFichaPorChave,
  recortarPelaTorre,
  seloDaPlanta,
  seloDoEstilo,
  textoDaAreaPrivativa,
  tipologiasDoEmpreendimento,
  type PlantaDaTipologia,
} from '../utils/espelhoPlantaDaTipologia';

const planta = (tipologia: string, url = `https://x/${tipologia}.png`): PlantaDaTipologia => ({ id: `p-${tipologia}`, tipologia, tipologia_chave: chaveDaTipologia(tipologia), imagem_url: url });

describe('chaveDaTipologia', () => {
  it('ignora caixa, acento e espaço sobrando', () => {
    expect([' Tipo  1 ', 'TIPO 1', 'tipo 1'].map(chaveDaTipologia)).toEqual(['tipo 1', 'tipo 1', 'tipo 1']);
    expect(chaveDaTipologia('2 Suítes')).toBe('2 suites');
  });

  it('vazio, nulo e só espaço = sem tipologia', () => {
    expect([null, undefined, '', '   '].map(chaveDaTipologia)).toEqual(['', '', '', '']);
  });

  it('"Tipo 1" e "Tipo 10" não se confundem', () => {
    expect(chaveDaTipologia('Tipo 1')).not.toBe(chaveDaTipologia('Tipo 10'));
  });
});

describe('plantaParaAFicha', () => {
  const porChave = plantasNaFichaPorChave([planta('Tipo 1'), planta('Tipo 2')]);

  it('acha a planta pela tipologia, escrita de outro jeito', () => {
    expect(plantaParaAFicha(porChave, 'TIPO  1').plantaUrl).toBe('https://x/Tipo 1.png');
  });

  it('unidade sem tipologia, ou tipologia sem planta: plantaUrl null e sem `planta`', () => {
    for (const t of [null, '', 'Tipo 9']) expect(plantaParaAFicha(porChave, t)).toEqual({ plantaUrl: null });
  });

  it('duas plantas com a mesma chave: vale a primeira; planta sem URL não entra', () => {
    const m = plantasNaFichaPorChave([planta('Tipo 1', 'https://x/a.png'), planta('tipo 1', 'https://x/b.png'), planta('Tipo 3', '')]);
    expect(m.get('tipo 1')!.estilos.HUMANIZADA).toBe('https://x/a.png');
    expect(m.has('tipo 3')).toBe(false);
  });

  it('lista ausente não estoura', () => {
    expect(plantasNaFichaPorChave(null).size).toBe(0);
  });
});

describe('plantaNaFicha (P1 da Planta no Espelho)', () => {
  const pino = { x: 0.25, y: 0.5, nome: 'Sala', area_m2: 18.4 };
  const gerada: PlantaDaTipologia = {
    ...planta('Tipo 1'),
    origem: 'PLANTA',
    tecnica_url: 'https://x/t.png',
    com_medidas_url: 'https://x/m.png',
    pinos: [pino],
  };

  it('a gerada pela Planta traz os três estilos e os pinos', () => {
    expect(plantaNaFicha(gerada)).toEqual({
      origem: 'PLANTA',
      estilos: { HUMANIZADA: 'https://x/Tipo 1.png', TECNICA: 'https://x/t.png', COM_MEDIDAS: 'https://x/m.png' },
      pinos: [pino],
    });
  });

  it('a enviada à mão (ou linha de antes da migration) só tem a humanizada, sem pinos — mesmo com sobra nas colunas', () => {
    expect(plantaNaFicha({ ...gerada, origem: 'ENVIADA' })).toEqual({ origem: 'ENVIADA', estilos: { HUMANIZADA: 'https://x/Tipo 1.png' }, pinos: [] });
    expect(plantaNaFicha(planta('Tipo 1'))!.origem).toBe('ENVIADA');
  });

  it('estilo sem URL fica de fora; sem a humanizada não há planta', () => {
    expect(plantaNaFicha({ ...gerada, tecnica_url: '  ' })!.estilos).toEqual({ HUMANIZADA: 'https://x/Tipo 1.png', COM_MEDIDAS: 'https://x/m.png' });
    expect(plantaNaFicha({ ...gerada, imagem_url: '' })).toBeNull();
    expect(plantaNaFicha(null)).toBeNull();
  });

  it('pino torto não derruba a ficha: só ele sai', () => {
    expect(pinosDaColuna([pino, { ...pino, x: 1.2 }, { ...pino, y: Number.NaN }, { ...pino, nome: ' ' }, null, 'x', { ...pino, area_m2: 'grande' }])).toEqual([
      pino,
      { ...pino, area_m2: 0 },
    ]);
    expect(pinosDaColuna({ x: 1 })).toEqual([]);
  });

  it('o selo diz de onde a planta veio', () => {
    expect(seloDaPlanta('PLANTA')).toMatch(/projeto/);
    expect(seloDaPlanta('ENVIADA')).toBe('Imagem ilustrativa');
  });
});

describe('humanizada externa (P1b)', () => {
  const pino = { x: 0.25, y: 0.5, nome: 'Sala', area_m2: 18.4 };
  const naExterna = { x: 0.6, y: 0.4, nome: 'Sala', area_m2: 18.4 };
  const gerada: PlantaDaTipologia = {
    ...planta('Tipo 1'),
    imagem_path: 'o/e/plantas/render.jpg',
    origem: 'PLANTA',
    tecnica_url: 'https://x/t.png',
    com_medidas_url: 'https://x/m.png',
    pinos: [pino],
    humanizada_externa: true,
    pinos_humanizada: [naExterna],
  };

  it('a ficha leva os pinos da externa à parte; cada estilo tem os seus e o seu selo', () => {
    const f = plantaNaFicha(gerada)!;
    expect(f).toMatchObject({ origem: 'PLANTA', pinos: [pino], humanizadaExterna: true, pinosDaHumanizada: [naExterna] });
    expect(pinosDoEstilo(f, 'HUMANIZADA')).toEqual([naExterna]);
    expect(pinosDoEstilo(f, 'TECNICA')).toEqual([pino]);
    expect(seloDoEstilo(f, 'HUMANIZADA')).toBe('Imagem ilustrativa');
    expect(seloDoEstilo(f, 'COM_MEDIDAS')).toMatch(/projeto/);
  });

  it('externa sem pinos: a humanizada fica sem; a gerada continua com os pinos em todos os estilos', () => {
    const f = plantaNaFicha({ ...gerada, pinos_humanizada: [] })!;
    expect(pinosDoEstilo(f, 'HUMANIZADA')).toEqual([]);
    const g = plantaNaFicha({ ...gerada, humanizada_externa: false })!;
    expect(g.humanizadaExterna).toBeUndefined();
    expect(pinosDoEstilo(g, 'HUMANIZADA')).toEqual([pino]);
    expect(seloDoEstilo(g, 'HUMANIZADA')).toMatch(/projeto/);
  });

  it('qual humanizada é externa: a enviada à mão e a marcada na gerada; a gerada pela Planta não', () => {
    expect(humanizadaExternaDa(gerada)).toEqual({ url: 'https://x/Tipo 1.png', path: 'o/e/plantas/render.jpg' });
    expect(humanizadaExternaDa({ ...planta('Tipo 1'), imagem_path: 'o/e/plantas/a.png' })).toEqual({ url: 'https://x/Tipo 1.png', path: 'o/e/plantas/a.png' });
    expect(humanizadaExternaDa({ ...gerada, humanizada_externa: false })).toBeNull();
    expect(humanizadaExternaDa({ ...gerada, imagem_path: undefined })).toBeNull();
    expect(humanizadaExternaDa(null)).toBeNull();
  });

  it('os pinos gravados na externa, para o próximo envio começar deles; nenhum fora da externa', () => {
    expect(pinosGravadosDaExterna(gerada)).toEqual([naExterna]);
    expect(pinosGravadosDaExterna({ ...gerada, humanizada_externa: false })).toEqual([]);
    expect(pinosGravadosDaExterna({ ...gerada, origem: 'ENVIADA' })).toEqual([]);
    expect(pinosGravadosDaExterna(null)).toEqual([]);
  });
});

describe('tipologiasDoEmpreendimento', () => {
  // Garden Cambuhy em 10/11/2026: as unidades do Empreendimento só têm Tipo 1–4 (29 sem tipologia); os imóveis do
  // estoque têm Tipo 1–8. A lista do cadastro precisa das duas fontes.
  it('junta as tipologias das unidades e dos imóveis, sem contar a mesma unidade duas vezes', () => {
    const r = tipologiasDoEmpreendimento({
      unidades: ['Tipo 1', 'Tipo 1', 'Tipo 2', null, ''],
      imoveis: ['tipo 1', 'Tipo 1', 'Tipo 1', 'Tipo 5', 'Tipo 5'],
      plantas: [planta('Tipo 5')],
    });
    expect(r.map((t) => [t.rotulo, t.unidades, !!t.planta])).toEqual([
      ['Tipo 1', 3, false],
      ['Tipo 2', 1, false],
      ['Tipo 5', 2, true],
    ]);
  });

  it('ordena pelo número ("Tipo 2" antes de "Tipo 10")', () => {
    const r = tipologiasDoEmpreendimento({ unidades: ['Tipo 10', 'Tipo 2'], imoveis: [], plantas: [] });
    expect(r.map((t) => t.rotulo)).toEqual(['Tipo 2', 'Tipo 10']);
  });

  it('planta de tipologia que saiu do cadastro aparece no fim, com 0 unidades, para poder ser removida', () => {
    const r = tipologiasDoEmpreendimento({ unidades: ['Tipo 1'], imoveis: [], plantas: [planta('Antiga')] });
    expect(r.map((t) => [t.rotulo, t.unidades])).toEqual([['Tipo 1', 1], ['Antiga', 0]]);
    expect(r[1].planta?.id).toBe('p-Antiga');
  });

  it('sem tipologia em lugar nenhum: lista vazia', () => {
    expect(tipologiasDoEmpreendimento({ unidades: [null, ''], imoveis: [undefined], plantas: [] })).toEqual([]);
  });

  it('área privativa por tipologia, pela posição de cada unidade: igual = um número; varia = de/até (27/11/2026)', () => {
    const r = tipologiasDoEmpreendimento({
      unidades: ['Tipo 1', 'Tipo 1', 'Tipo 4', 'Tipo 4', 'Tipo 9'],
      areasDasUnidades: [81, 81, 127, 130.5, null],
      imoveis: ['Tipo 1', 'Só no estoque'], plantas: [],
    });
    const area = (rot: string) => textoDaAreaPrivativa(r.find((t) => t.rotulo === rot)?.areaPrivativa);
    expect(area('Tipo 1')).toBe('81 m²');
    expect(area('Tipo 4')).toBe('127–130,5 m²');
    // Sem área na unidade (ou só no estoque): sem texto, nunca "0 m²".
    expect(area('Tipo 9')).toBeNull();
    expect(area('Só no estoque')).toBeNull();
  });

  it('sem as áreas (quem não manda): a lista sai igual, só sem área', () => {
    const r = tipologiasDoEmpreendimento({ unidades: ['Tipo 1'], imoveis: [], plantas: [] });
    expect(r[0].areaPrivativa).toBeNull();
  });
});

describe('recortarPelaTorre (29/11/2026: seletor de torre em Tipologias e Decorado)', () => {
  const cadastro = {
    unidades: ['Tipo 1', 'Tipo 1', 'Tipo 2', 'Tipo 1'],
    areasDasUnidades: [50, 55, 80, 70],
    torresDasUnidades: ['tA', 'tA', 'tA', 'tB'],
    imoveis: ['Tipo 1', 'Studio'],
  };
  const lista = tipologiasDoEmpreendimento({ ...cadastro, plantas: [planta('Antiga')] });

  it('fica a tipologia da torre, com a contagem e a área DELA; a de outra torre sai', () => {
    const b = recortarPelaTorre(lista, cadastro, 'tB');
    expect(b.find((t) => t.chave === 'tipo 1')).toMatchObject({ unidades: 1, areaPrivativa: { min: 70, max: 70 } });
    expect(b.some((t) => t.chave === 'tipo 2')).toBe(false);
    const a = recortarPelaTorre(lista, cadastro, 'tA');
    expect(a.find((t) => t.chave === 'tipo 1')).toMatchObject({ unidades: 2, areaPrivativa: { min: 50, max: 55 } });
    expect(a.some((t) => t.chave === 'tipo 2')).toBe(true);
  });

  it('a que nenhuma torre usa (só no estoque, ou órfã com imagem) aparece em toda torre', () => {
    for (const torre of ['tA', 'tB']) {
      const chaves = recortarPelaTorre(lista, cadastro, torre).map((t) => t.chave);
      expect(chaves).toEqual(expect.arrayContaining(['studio', 'antiga']));
    }
  });

  it('sem torre, a lista volta igual', () => {
    expect(recortarPelaTorre(lista, cadastro, null)).toEqual(lista);
  });
});

describe('tipologia parecida (caso Garden 305/306, 12/12/2026)', () => {
  const t = (rotulo: string, a: number) => ({ chave: rotulo.toLowerCase(), rotulo, areaPrivativa: { min: a, max: a } });
  // O cadastro do Garden ANTES da correção: Tipo 5 = 104 e Tipo 6 = 108 (trocados); Tipo 10/11 iguais aos 6/5.
  const antes = [t('Tipo 1', 81), t('Tipo 2', 81), t('Tipo 3', 127), t('Tipo 4', 127), t('Tipo 5', 104), t('Tipo 6', 108), t('Tipo 7', 113), t('Tipo 8', 111)];

  it('o desenho do 305 (107,65 m²) parece o Tipo 6 (108), não o Tipo 5 (104): avisa, com o texto das duas áreas', () => {
    const outra = tipologiaParecida(107.65, 'tipo 5', antes);
    expect(outra?.rotulo).toBe('Tipo 6');
    expect(textoDaTipologiaParecida(107.65, antes[4], outra!)).toBe(
      'O desenho tem 107,65 m² e parece o Tipo 6 (108 m²), não o Tipo 5 (104 m²). Confira a tipologia da unidade e a área e a imagem de cada tipo no cadastro do Empreendimento.',
    );
    expect(tipologiaParecida(103.53, 'tipo 6', antes)?.rotulo).toBe('Tipo 5');
  });

  it('depois da correção (Tipo 5 = 108, Tipo 6 = 104, e Tipos 10/11 de mesma área) não avisa', () => {
    const depois = [...antes.filter((x) => !['tipo 5', 'tipo 6'].includes(x.chave)), t('Tipo 5', 108), t('Tipo 6', 104), t('Tipo 10', 104), t('Tipo 11', 108)];
    expect(tipologiaParecida(107.65, 'tipo 5', depois)).toBeNull();
    expect(tipologiaParecida(103.53, 'tipo 6', depois)).toBeNull();
  });

  it('diferença grande sem outra tipologia perto não avisa (103: 70,92 × 81 m², aceita pelo usuário); empate não avisa', () => {
    expect(tipologiaParecida(70.92, 'tipo 2', antes)).toBeNull();
    expect(tipologiaParecida(80.37, 'tipo 1', antes)).toBeNull(); // Tipo 2 também tem 81: empate
    expect(tipologiaParecida(127.46, 'tipo 3', antes)).toBeNull();
  });

  it('sem área da própria no cadastro, ou sem área do desenho, não há com o que comparar', () => {
    expect(tipologiaParecida(107.65, 'tipo 5', [{ chave: 'tipo 5', rotulo: 'Tipo 5', areaPrivativa: null }, t('Tipo 6', 108)])).toBeNull();
    expect(tipologiaParecida(0, 'tipo 5', antes)).toBeNull();
  });

  it('faixa de áreas (unidades da tipologia com áreas diferentes): dentro da faixa é distância zero', () => {
    const faixa = [{ chave: 'tipo 5', rotulo: 'Tipo 5', areaPrivativa: { min: 100, max: 108 } }, t('Tipo 6', 108)];
    expect(tipologiaParecida(107.65, 'tipo 5', faixa)).toBeNull();
  });
});
