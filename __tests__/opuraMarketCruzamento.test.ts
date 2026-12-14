/**
 * Cruzamentos, oportunidades por comparáveis e filtro de padrão pela régua
 * (Pedido posterior 7 do plano docs/planos/2026-12-13-opura-market-painel-do-mercado.md).
 */
import { describe, it, expect } from 'vitest';
import { cruzar } from '../utils/opuraMarketCruzamento';
import {
  oportunidades, precosSuspeitos, filtrarParaPainel, padraoEfetivo, reguaDoTipo, TODOS, LIMITE_DE_PRECO_SUSPEITO,
} from '../utils/opuraMarketPainel';
import type { OpuraMarketListing } from '../types';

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
const REGUAS = [reguaDoTipo('Apartamento', null)!]; // régua padrão: Médio 3.200–4.300, Alto Padrão 5.500–7.500
const CTX = { reguas: REGUAS, nomes: NOMES, agora: AGORA };

describe('cruzamento linha × coluna × medida', () => {
  const ls = [
    ...varios(5, { pricePerM2: 4000, price: 400000 }), // Centro, Médio
    ...varios(5, { pricePerM2: 6000 }), // Centro, Alto Padrão
    ...varios(2, { neighborhoodId: 'b2', pricePerM2: 4000 }), // Jardim, Médio
  ];

  it('bairro × padrão em R$/m²: mediana por célula, totais do grupo inteiro e amostra pequena sem número', () => {
    const c = cruzar(ls, 'bairro', 'padrao', 'm2', CTX);
    expect(c.colunas.map(x => x.rotulo)).toEqual(['Médio', 'Alto Padrão']);
    const centro = c.linhas.find(l => l.rotulo === 'Centro')!;
    expect(centro.celulas['Médio']).toEqual({ n: 5, valor: 4000 });
    expect(centro.celulas['Alto Padrão']).toEqual({ n: 5, valor: 6000 });
    expect(centro.total).toEqual({ n: 10, valor: 5000 });
    expect(c.linhas.find(l => l.rotulo === 'Jardim')!.celulas['Médio']).toEqual({ n: 2, valor: null });
    expect(c.totalDaColuna['Médio']).toEqual({ n: 7, valor: 4000 });
    expect(c.total.n).toBe(12);
    expect(c.linhas[0].rotulo).toBe('Centro'); // bairro: quem tem mais anúncios primeiro
  });

  it('medida "anúncios" conta qualquer célula; sem coluna, só o total', () => {
    const c = cruzar(ls, 'bairro', null, 'n', CTX);
    expect(c.colunas).toEqual([]);
    expect(c.linhas.map(l => [l.rotulo, l.total.valor])).toEqual([['Centro', 10], ['Jardim', 2]]);
  });

  it('faixas na ordem delas, com "não informado" no fim; limite corta os de menos anúncios', () => {
    const d = [...varios(3, { bedrooms: 3 }), ...varios(2, { bedrooms: 1 }), anuncio({ bedrooms: 0 }), anuncio({ bedrooms: 6 })];
    expect(cruzar(d, 'dormitorios', null, 'n', CTX).linhas.map(l => l.rotulo)).toEqual(['1 dormitório', '3 dormitórios', '4 ou mais', 'Não informado']);
    const c = cruzar(d, 'dormitorios', null, 'n', CTX, { linhas: 2, colunas: 10 });
    expect(c.linhas.map(l => l.rotulo)).toEqual(['1 dormitório', '3 dormitórios']);
    expect(c.linhasOcultas).toBe(2);
  });

  it('faixa de área: terreno por lote, construído por área', () => {
    const d = [anuncio({ areaPrivate: 60 }), anuncio({ propertyType: 'Terreno', areaPrivate: null, areaTotal: 500 })];
    expect(cruzar(d, 'area', null, 'n', CTX).linhas.map(l => l.rotulo)).toEqual(['50 a 80 m²', 'lote 360 a 1.000 m²']);
  });
});

describe('oportunidades por comparáveis', () => {
  it('apartamento compara com o mesmo número de dormitórios quando há amostra', () => {
    // 3 dormitórios têm R$/m² menor: contra o bairro inteiro, todos pareceriam oportunidade.
    const ls = [...varios(5, { bedrooms: 1, pricePerM2: 7000 }), ...varios(4, { bedrooms: 3, pricePerM2: 5000 }), anuncio({ bedrooms: 3, pricePerM2: 4500 })];
    const ops = oportunidades(ls);
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ m2: 4500, m2MedianoDoGrupo: 5000, comparadoCom: '3 dormitórios', nDoGrupo: 5 });
  });

  it('sem amostra por dormitório, volta ao bairro e tipo', () => {
    const ls = [...varios(4, { bedrooms: 2, pricePerM2: 6000 }), anuncio({ bedrooms: 3, pricePerM2: 5000 })];
    expect(oportunidades(ls)[0]).toMatchObject({ m2: 5000, comparadoCom: null, nDoGrupo: 5 });
  });

  it(`mais de ${LIMITE_DE_PRECO_SUSPEITO * 100}% abaixo sai das oportunidades e vai para "conferir preço"`, () => {
    const erro = anuncio({ propertyType: 'Terreno', areaPrivate: null, areaTotal: 4000, price: 1000, pricePerM2: 0.25, bedrooms: 0 });
    const ls = [...varios(5, { propertyType: 'Terreno', areaPrivate: null, areaTotal: 4000, pricePerM2: 100, bedrooms: 0 }), erro];
    expect(oportunidades(ls).map(o => o.anuncio)).not.toContain(erro);
    expect(precosSuspeitos(ls).map(o => o.anuncio)).toEqual([erro]);
    expect(precosSuspeitos(ls)[0].comparadoCom).toBe('lote 1.000 a 10.000 m²');
  });
});

describe('filtro de padrão pela régua', () => {
  it('casa e apartamento pela faixa de R$/m²; outros tipos pelo informado', () => {
    expect(padraoEfetivo(anuncio({ pricePerM2: 4000, constructionStandard: 'Luxo' }), REGUAS)).toBe('Médio');
    expect(padraoEfetivo(anuncio({ propertyType: 'Comercial', constructionStandard: 'Alto' }), REGUAS)).toBe('Alto Padrão');
    expect(padraoEfetivo(anuncio({ pricePerM2: null, constructionStandard: null }), REGUAS)).toBeNull();
    const ls = [anuncio({ pricePerM2: 4000 }), anuncio({ pricePerM2: 6000 }), anuncio({ pricePerM2: null })];
    expect(filtrarParaPainel(ls, { tipo: TODOS, padrao: 'Médio', bairroId: TODOS, reguas: REGUAS })).toHaveLength(1);
    expect(filtrarParaPainel(ls, { tipo: TODOS, padrao: '__sem_padrao__', bairroId: TODOS, reguas: REGUAS })).toHaveLength(1);
  });
});
