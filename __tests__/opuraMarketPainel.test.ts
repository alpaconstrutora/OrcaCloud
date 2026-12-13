/**
 * Contas do Painel do mercado do ÒPURA Market (plano
 * docs/planos/2026-12-13-opura-market-painel-do-mercado.md).
 */
import { describe, it, expect } from 'vitest';
import {
  mediana, percentil, filtrarParaPainel, resumo, porBairro, faixasDePreco, produtoPorDormitorios,
  produtoPorAreaDeTerreno, porPadrao, viabilidadePorBairro, codigoDoCub, oportunidades, tempoNoAr,
  velocidade, porFonte, comodidadesMaisFrequentes, qualidadeDosDados, anunciosRepetidos, idsParaRemover,
  reducoesDePreco, variacaoMensal, produtoPorTipo, ofertaPorBairro, tipoDoPainel, CASA_AREA_GRANDE, areaDo,
  SEM_BAIRRO, SEM_PADRAO, TODOS,
} from '../utils/opuraMarketPainel';
import type { OpuraMarketListing, PrecoObservado } from '../types';
import { chaveDeRepeticao } from '../supabase/functions/opura-market-import/logica';

let seq = 0;
const anuncio = (o: Partial<OpuraMarketListing> = {}): OpuraMarketListing => ({
  id: String(++seq), cityId: 'c1', neighborhoodId: 'b1', source: 'Sul Minas', sourceUrl: null,
  propertyType: 'Apartamento', address: null, zipCode: null, areaPrivate: 100, areaTotal: 120, bedrooms: 2, suites: 0,
  bathrooms: 1, parkingSpaces: 1, price: 600000, pricePerM2: 6000, condoFee: null, iptu: null, latitude: null,
  longitude: null, description: null, constructionStandard: null, listingStatus: 'active',
  capturedAt: '2026-12-01T00:00:00Z', lastSeenAt: '2026-12-12T00:00:00Z', createdAt: '2026-12-01T00:00:00Z', ...o,
});
const varios = (n: number, o: Partial<OpuraMarketListing> = {}) => Array.from({ length: n }, () => anuncio(o));
const AGORA = new Date('2026-12-13T12:00:00Z');
const NOMES = new Map([['b1', 'Centro'], ['b2', 'Jardim']]);

describe('estatística', () => {
  it('mediana e percentil iguais ao percentile_cont do Postgres', () => {
    expect(mediana([])).toBeNull();
    expect(mediana([3, 1, 2])).toBe(2);
    expect(mediana([1, 2, 3, 4])).toBe(2.5);
    expect(percentil([10, 20, 30, 40, 50], 0.25)).toBe(20);
    expect(percentil([1, 2, 3, 4], 0.75)).toBe(3.25);
  });
});

describe('filtro e resumo', () => {
  it('filtra por tipo, padrão (inclusive sem padrão) e bairro (inclusive sem bairro)', () => {
    const ls = [
      anuncio({ propertyType: 'Casa', constructionStandard: 'Médio' }),
      anuncio({ constructionStandard: null, neighborhoodId: null }),
    ];
    expect(filtrarParaPainel(ls, { tipo: 'Casa', padrao: TODOS, bairroId: TODOS })).toHaveLength(1);
    expect(filtrarParaPainel(ls, { tipo: TODOS, padrao: SEM_PADRAO, bairroId: TODOS })).toEqual([ls[1]]);
    expect(filtrarParaPainel(ls, { tipo: TODOS, padrao: TODOS, bairroId: SEM_BAIRRO })).toEqual([ls[1]]);
  });

  it('usa mediana (um preço fora da curva não puxa) e só conta dias de quem publica a data', () => {
    const ls = [
      anuncio({ price: 500000, pricePerM2: 5000, publishedAt: '2026-12-03T12:00:00Z' }), // 10 dias
      anuncio({ price: 600000, pricePerM2: 6000, publishedAt: '2026-06-16T12:00:00Z' }), // 180 dias
      anuncio({ price: 9_000_000, pricePerM2: 90000, neighborhoodId: null }),
    ];
    const r = resumo(ls, AGORA);
    expect(r.precoMediano).toBe(600000);
    expect(r.m2Mediano).toBe(6000);
    expect(r.comData).toBe(2);
    expect(r.diasMedianos).toBe(95);
    expect(r.acimaDoLimiar).toBe(1);
    expect(r.semBairro).toBe(1);
  });
});

describe('por bairro', () => {
  it('bairro com menos de 5 anúncios vira "pequeno", não número', () => {
    const ls = [...varios(5, { pricePerM2: 7000 }), ...varios(4, { neighborhoodId: 'b2', pricePerM2: 3000 })];
    const { linhas, pequenos } = porBairro(ls, NOMES);
    expect(linhas).toEqual([expect.objectContaining({ nome: 'Centro', n: 5, m2Mediano: 7000 })]);
    expect(pequenos).toBe(1);
  });
});

describe('faixas de preço', () => {
  it('corta as faixas vazias das pontas e mantém as do meio', () => {
    const f = faixasDePreco([anuncio({ price: 150000 }), anuncio({ price: 600000 })]);
    expect(f.map(x => x.rotulo)).toEqual(['100 mil–200 mil', '200 mil–350 mil', '350 mil–500 mil', '500 mil–750 mil']);
    expect(f.map(x => x.n)).toEqual([1, 0, 0, 1]);
  });
});

describe('produto típico', () => {
  it('agrupa por dormitórios e esconde a mediana de amostra pequena', () => {
    const ls = [...varios(5, { bedrooms: 2, areaPrivate: 70 }), anuncio({ bedrooms: 4 }), anuncio({ bedrooms: 0 })];
    const p = produtoPorDormitorios(ls);
    expect(p.map(x => x.rotulo)).toEqual(['2 dormitórios', '4 ou mais']);
    expect(p[0]).toMatchObject({ n: 5, areaMediana: 70, amostraPequena: false });
    expect(p[1]).toMatchObject({ n: 1, areaMediana: null, amostraPequena: true });
  });

  it('terreno por tamanho do lote usa a área total', () => {
    const ls = [anuncio({ propertyType: 'Terreno', areaPrivate: null, areaTotal: 300 }), anuncio({ propertyType: 'Terreno', areaPrivate: null, areaTotal: 1500 })];
    expect(produtoPorAreaDeTerreno(ls).map(x => [x.rotulo, x.n])).toEqual([['até 360 m²', 1], ['1.000 a 10.000 m²', 1]]);
  });

  it('padrão construtivo na ordem dada, com "Sem padrão" no fim', () => {
    const ls = [anuncio({ constructionStandard: 'Luxo' }), anuncio({ constructionStandard: null })];
    expect(porPadrao(ls, ['Médio', 'Luxo']).map(x => x.padrao)).toEqual(['Luxo', 'Sem padrão']);
  });
});

describe('viabilidade por bairro', () => {
  it('cada tipo com a sua mediana (nunca misturados) e venda ÷ CUB', () => {
    const ls = [
      ...varios(5, { propertyType: 'Terreno', pricePerM2: 500 }),
      ...varios(5, { propertyType: 'Apartamento', pricePerM2: 6000 }),
      ...varios(2, { propertyType: 'Casa', pricePerM2: 4000 }),
    ];
    const [linha] = viabilidadePorBairro(ls, NOMES, 2000);
    expect(linha).toMatchObject({ nome: 'Centro', terrenoM2: 500, apartamentoM2: 6000, casaM2: null, nCasa: 2, vendaSobreCub: 3 });
  });

  it('bairro só com terreno não entra; sem CUB não há razão', () => {
    expect(viabilidadePorBairro(varios(5, { propertyType: 'Terreno', pricePerM2: 500 }), NOMES, 2000)).toEqual([]);
    expect(viabilidadePorBairro(varios(5, { propertyType: 'Casa', pricePerM2: 4000 }), NOMES, null)[0].vendaSobreCub).toBeNull();
  });

  it('código do CUB pelo padrão escolhido', () => {
    expect(codigoDoCub(TODOS)).toBe('R8-N');
    expect(codigoDoCub('Econômico')).toBe('R8-B');
    expect(codigoDoCub('Alto Padrão')).toBe('R8-A');
  });
});

describe('oportunidades', () => {
  it('compara só com o mesmo bairro e tipo, e só em grupo com amostra', () => {
    const barato = anuncio({ pricePerM2: 4500 });
    const ls = [
      barato, ...varios(4, { pricePerM2: 6000 }),
      // Casa barata no mesmo bairro não é comparada com apartamento.
      anuncio({ propertyType: 'Casa', pricePerM2: 1000 }),
      // Grupo pequeno no outro bairro.
      ...varios(3, { neighborhoodId: 'b2', pricePerM2: 100 }),
    ];
    const ops = oportunidades(ls);
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ m2: 4500, m2MedianoDoGrupo: 6000, nDoGrupo: 5 });
    expect(ops[0].abaixo).toBeCloseTo(0.25);
    expect(ops[0].anuncio).toBe(barato);
  });
});

describe('oportunidades de terreno', () => {
  it('gleba não é oportunidade diante de lote urbano: compara só na mesma faixa de lote', () => {
    const terreno = (area: number, m2: number) => anuncio({ propertyType: 'Terreno', areaPrivate: null, areaTotal: area, pricePerM2: m2 });
    const lotes = Array.from({ length: 5 }, () => terreno(300, 500));
    const gleba = terreno(18000, 22);
    expect(oportunidades([...lotes, gleba])).toEqual([]);
    const loteBarato = terreno(300, 250);
    expect(oportunidades([...lotes, loteBarato, gleba]).map(o => o.anuncio)).toEqual([loteBarato]);
  });
});

describe('tempo no ar', () => {
  it('faixas a partir da data da fonte; acima de 90 dias marcado', () => {
    const ls = [anuncio({ publishedAt: '2026-12-01T12:00:00Z' }), anuncio({ publishedAt: '2025-01-01T12:00:00Z' }), anuncio()];
    const f = tempoNoAr(ls, AGORA);
    expect(f.map(x => x.n)).toEqual([1, 0, 0, 0, 1]);
    expect(f.map(x => x.acimaDoLimiar)).toEqual([false, false, true, true, true]);
  });

  it('ninguém publica a data: sem faixas (não medido)', () => {
    expect(tempoNoAr([anuncio()], AGORA)).toEqual([]);
  });
});

describe('velocidade aproximada', () => {
  it('sem saída do ar no período é não medido (null), não zero', () => {
    expect(velocidade(100, [], AGORA)).toBeNull();
  });

  it('saídas por mês, VSO mensal e meses de estoque', () => {
    const saidas = [
      ...varios(3, { listingStatus: 'inactive', removedAt: '2026-12-05T00:00:00Z' }),
      ...varios(3, { listingStatus: 'inactive', removedAt: '2026-11-05T00:00:00Z' }),
    ];
    const v = velocidade(60, saidas, AGORA)!;
    expect(v.meses.map(m => m.rotulo)).toEqual(['jul/26', 'ago', 'set', 'out', 'nov', 'dez']);
    expect(v.meses.map(m => m.n)).toEqual([0, 0, 0, 0, 3, 3]);
    expect(v.mediaMensal).toBe(1);
    expect(v.vsoMensal).toBeCloseTo(1 / 60);
    expect(v.mesesDeEstoque).toBe(60);
  });
});

describe('fontes, comodidades e qualidade', () => {
  it('participação por fonte e comodidades contadas uma vez por anúncio', () => {
    const ls = [anuncio({ amenities: ['Piscina', 'Piscina', 'Sala'] }), anuncio({ source: 'Yasmin', amenities: ['Piscina'] }), anuncio()];
    expect(porFonte(ls).map(f => [f.fonte, f.n])).toEqual([['Sul Minas', 2], ['Yasmin', 1]]);
    expect(comodidadesMaisFrequentes(ls)).toEqual({ base: 2, linhas: [{ rotulo: 'Piscina', n: 2 }, { rotulo: 'Sala', n: 1 }] });
  });

  it('qualidade: dormitório só conta para casa e apartamento; preço oculto só informa', () => {
    const ls = [
      anuncio({ propertyType: 'Terreno', bedrooms: 0, neighborhoodId: null }),
      anuncio({ bedrooms: 0, precoOcultoNaFonte: true, pricePerM2: null }),
    ];
    expect(qualidadeDosDados(ls)).toMatchObject({ total: 2, semBairro: 1, semDormitorios: 1, precoOculto: 1, semM2: 1, semDataNaFonte: 2 });
  });
});

describe('anúncios repetidos', () => {
  const copia = (o: Partial<OpuraMarketListing> = {}) =>
    anuncio({ source: 'Planilha Importada', address: 'Rua A, 10', description: 'Apto 3 quartos', organizationId: 'org', ...o });

  it('só cópia idêntica é repetida; mesmo preço e área com link diferente não é', () => {
    const a = copia({ createdAt: '2026-06-13T19:33:00Z' });
    const b = copia({ createdAt: '2026-06-13T19:40:00Z' });
    const outroLink = anuncio({ source: 'Conexão 381', sourceUrl: 'https://x/1' });
    const outroLink2 = anuncio({ source: 'Conexão 381', sourceUrl: 'https://x/2' });
    const g = anunciosRepetidos([a, b, outroLink, outroLink2]);
    expect(g).toHaveLength(1);
    expect(g[0].manter).toBe(a);
    expect(g[0].remover).toEqual([b]);
    expect(qualidadeDosDados([a, b, outroLink]).copiasRepetidas).toBe(1);
  });

  it('fica a cópia que já tem bairro, mesmo sendo a mais nova; bairro não separa as cópias', () => {
    const velha = copia({ neighborhoodId: null, createdAt: '2026-06-13T19:33:00Z' });
    const comBairro = copia({ neighborhoodId: 'b1', createdAt: '2026-06-13T19:54:00Z' });
    expect(anunciosRepetidos([velha, comBairro])[0].manter).toBe(comBairro);
  });

  it('organizações diferentes nunca são cópia uma da outra', () => {
    expect(anunciosRepetidos([copia(), copia({ organizationId: 'outra' })])).toEqual([]);
  });

  it('a cópia monitorada como concorrente fica; as outras saem', () => {
    const [a, b, c] = [copia({ createdAt: '2026-06-13T19:33:00Z' }), copia({ createdAt: '2026-06-13T19:40:00Z' }), copia({ createdAt: '2026-06-13T19:45:00Z' })];
    const grupos = anunciosRepetidos([a, b, c]);
    expect(idsParaRemover(grupos, new Set())).toEqual([b.id, c.id]);
    expect(idsParaRemover(grupos, new Set([c.id]))).toEqual([a.id, b.id]);
  });
});

describe('chave de repetição (a mesma da importação de planilha)', () => {
  it('número que o banco devolve como texto e espaços nas pontas não separam a cópia', () => {
    const base = { organizationId: 'o1', source: 'Planilha Importada', propertyType: 'Casa', price: 400000, areaPrivate: 92, areaTotal: 92, address: 'Rua A, 10', description: null, bedrooms: 2, suites: 0, bathrooms: 1, parkingSpaces: 1 };
    expect(chaveDeRepeticao({ ...base, price: '400000', address: ' Rua A, 10 ', description: '' })).toBe(chaveDeRepeticao(base));
    expect(chaveDeRepeticao({ ...base, price: 390000 })).not.toBe(chaveDeRepeticao(base));
    expect(chaveDeRepeticao({ ...base, organizationId: 'o2' })).not.toBe(chaveDeRepeticao(base));
  });
});

describe('histórico de preço', () => {
  let fid = 0;
  const foto = (l: OpuraMarketListing, price: number, observedAt: string, area = 100): PrecoObservado =>
    ({ id: ++fid, listingId: l.id, price, pricePerM2: price / area, observedAt });

  it('redução: preço atual contra o anterior; quem só tem uma foto não mudou', () => {
    const [a, b, c, d] = varios(4);
    const fora = anuncio();
    const r = reducoesDePreco([a, b, c, d], [
      foto(a, 500000, '2026-12-10T00:00:00+00:00'), foto(a, 450000, '2026-12-20T00:00:00+00:00'),
      foto(b, 500000, '2026-12-10T00:00:00+00:00'), foto(b, 550000, '2026-12-20T00:00:00+00:00'),
      // fora de ordem no banco: vale a data, não a posição
      foto(c, 400000, '2026-12-20T00:00:00+00:00'), foto(c, 500000, '2026-12-10T00:00:00+00:00'),
      foto(d, 300000, '2026-12-10T00:00:00+00:00'),
      foto(fora, 100, '2026-12-10T00:00:00+00:00'), foto(fora, 50, '2026-12-11T00:00:00+00:00'),
    ]);
    expect(r).toMatchObject({ acompanhados: 4, mudaram: 3, subiram: 1, reduziram: 2, quedaMediana: null });
    expect(r.maiores.map(q => [q.anuncio.id, q.anterior, q.atual, q.queda])).toEqual([[c.id, 500000, 400000, 0.2], [a.id, 500000, 450000, 0.1]]);
  });

  it('queda mediana só com 5 ou mais reduções', () => {
    const ls = varios(5);
    const fotos = ls.flatMap((l, i) => [foto(l, 100000, '2026-12-01T00:00:00Z'), foto(l, 100000 * (1 - (i + 1) / 100), '2026-12-05T00:00:00Z')]);
    expect(reducoesDePreco(ls, fotos).quedaMediana).toBeCloseTo(0.03);
  });

  it('mês a mês: começa na primeira foto, usa o último preço do mês e respeita entrada e saída do ar', () => {
    const agora = new Date('2027-02-15T12:00:00Z');
    const ls = varios(5, { capturedAt: '2026-12-01T00:00:00Z' });
    const fotos = ls.map(l => foto(l, 500000, '2026-12-12T00:00:00Z'));
    // três baixam em janeiro, duas vezes no mês: vale a última (300 mil, não 480 mil)
    for (const l of ls.slice(0, 3)) fotos.push(foto(l, 480000, '2027-01-05T00:00:00Z'), foto(l, 300000, '2027-01-20T00:00:00Z'));
    // um sai do ar em janeiro: em fevereiro fica fora
    ls[4].removedAt = '2027-01-10T00:00:00Z';
    // um nasce em fevereiro: não conta antes
    const novo = anuncio({ capturedAt: '2027-02-02T00:00:00Z' });
    fotos.push(foto(novo, 700000, '2027-02-02T00:00:00Z'));
    const m = variacaoMensal([...ls, novo], fotos, agora);
    expect(m.map(x => x.rotulo)).toEqual(['dez/26', 'jan/27', 'fev']);
    expect(m.map(x => x.n)).toEqual([5, 5, 5]);
    expect(m.map(x => x.m2Mediano)).toEqual([5000, 3000, 3000]);
    expect(m[0].variacao).toBeNull();
    expect(m[1].variacao).toBeCloseTo(-0.4);
    expect(m[2].variacao).toBe(0);
  });

  it('mês com amostra pequena fica sem número e a variação pula para o último mês com número', () => {
    const agora = new Date('2027-01-15T12:00:00Z');
    const ls = varios(5);
    const fotos = ls.map(l => foto(l, 500000, '2026-12-12T00:00:00Z'));
    ls[0].removedAt = '2026-12-20T00:00:00Z';
    const m = variacaoMensal(ls, fotos, agora);
    expect(m.map(x => [x.n, x.m2Mediano])).toEqual([[5, 5000], [4, null]]);
    expect(variacaoMensal(ls, [], agora)).toEqual([]);
  });
});

describe('todos os tipos', () => {
  it('produto por tipo: cada tipo com a sua mediana, do mais ofertado ao menos; amostra pequena sem número', () => {
    const ls = [
      ...varios(6, { propertyType: 'Terreno', pricePerM2: 320, areaPrivate: null, areaTotal: 400 }),
      ...varios(5, { propertyType: 'Apartamento', pricePerM2: 5700 }),
      ...varios(2, { propertyType: 'Casa', pricePerM2: 3200 }),
    ];
    const p = produtoPorTipo(ls);
    expect(p.map(x => [x.rotulo, x.n, x.m2Mediano])).toEqual([['Terreno', 6, 320], ['Apartamento', 5, 5700], ['Casa', 2, null]]);
    expect(p[2].amostraPequena).toBe(true);
  });

  it('oferta por bairro conta anúncios (sem preço) e deixa de fora quem não tem bairro', () => {
    const ls = [...varios(3, { neighborhoodId: 'b2' }), ...varios(2, { neighborhoodId: 'b1', propertyType: 'Terreno' }), anuncio({ neighborhoodId: null })];
    expect(ofertaPorBairro(ls, NOMES)).toEqual([{ bairroId: 'b2', nome: 'Jardim', n: 3 }, { bairroId: 'b1', nome: 'Centro', n: 2 }]);
  });
});

describe('casa acima de 1.000 m² é outro tipo no painel', () => {
  // Conexão 381 grava o terreno como área privativa: sítio de 84.700 m² a R$ 7/m².
  const chacara = (o: Partial<OpuraMarketListing> = {}) =>
    anuncio({ propertyType: 'Casa', areaPrivate: 84700, areaTotal: 84700, price: 600000, pricePerM2: 7, ...o });

  it('tipo do painel: só casa, só acima de 1.000 m² (privativa, ou total sem privativa)', () => {
    expect(tipoDoPainel(chacara())).toBe(CASA_AREA_GRANDE);
    expect(tipoDoPainel(anuncio({ propertyType: 'Casa', areaPrivate: 1000, areaTotal: 1000 }))).toBe('Casa');
    expect(tipoDoPainel(anuncio({ propertyType: 'Casa', areaPrivate: null, areaTotal: 1200 }))).toBe(CASA_AREA_GRANDE);
    expect(tipoDoPainel(anuncio({ propertyType: 'Terreno', areaPrivate: null, areaTotal: 84700 }))).toBe('Terreno');
  });

  it('filtro "Casa" e a mediana da casa não levam a chácara', () => {
    const ls = [...varios(5, { propertyType: 'Casa', pricePerM2: 4200 }), chacara()];
    expect(filtrarParaPainel(ls, { tipo: 'Casa', padrao: TODOS, bairroId: TODOS })).toHaveLength(5);
    expect(filtrarParaPainel(ls, { tipo: CASA_AREA_GRANDE, padrao: TODOS, bairroId: TODOS })).toHaveLength(1);
    expect(viabilidadePorBairro(ls, NOMES, null)[0]).toMatchObject({ casaM2: 4200, nCasa: 5 });
  });

  it('chácara não é "oportunidade" diante da casa urbana do bairro', () => {
    const ls = [...varios(5, { propertyType: 'Casa', pricePerM2: 4200 }), anuncio({ propertyType: 'Casa', pricePerM2: 3000 }), chacara()];
    expect(oportunidades(ls).map(o => o.m2)).toEqual([3000]);
  });
});

describe('área do terreno (13/12/2026: R$/m² do terreno pela área total)', () => {
  it('terreno mede pela total; chácara com a casa de 60 m² na privativa cai na faixa de 4.500 m²', () => {
    const chacara = anuncio({ propertyType: 'Terreno', areaPrivate: 60, areaTotal: 4500 });
    expect(areaDo(chacara)).toBe(4500);
    expect(areaDo(anuncio({ propertyType: 'Terreno', areaPrivate: null, areaTotal: 272 }))).toBe(272);
    expect(areaDo(anuncio({ propertyType: 'Casa', areaPrivate: 120, areaTotal: 154 }))).toBe(120);
  });

  it('casa grande pelo TERRENO: 150 m² construídos em 15.000 m² é chácara; casa de 250 m² em lote de 360 não é', () => {
    expect(tipoDoPainel(anuncio({ propertyType: 'Casa', areaPrivate: 150, areaTotal: 15000 }))).toBe(CASA_AREA_GRANDE);
    expect(tipoDoPainel(anuncio({ propertyType: 'Casa', areaPrivate: 250, areaTotal: 360 }))).toBe('Casa');
  });
});

