/**
 * Régua da praça no Painel do mercado (Pedido posterior 6 do plano
 * docs/planos/2026-12-13-opura-market-painel-do-mercado.md): padrão pelo preço,
 * régua por tipo, sugestão pelos dados, CUB por bairro e padrão informado × preço.
 */
import { describe, it, expect } from 'vitest';
import {
  reguaDoTipo, faixaDaRegua, rotuloDaFaixa, porFaixaDaRegua, sugerirLimites, padraoForaDaFaixa,
  viabilidadePorBairro, filtrarParaPainel, areaPonderada, TODOS, AMOSTRA_PARA_SUGERIR,
} from '../utils/opuraMarketPainel';
import { REGRAS_PADRAO, limitesDaRegua, reguaComLimites, limitesValidos } from '../utils/opuraMarketVocacao';
import { normalizarPadrao } from '../supabase/functions/opura-market-import/logica';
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
const NOMES = new Map([['b1', 'Centro']]);
const REGUA_CASA = reguaComLimites([2400, 3600, 4900, 7000], []);

describe('régua por tipo', () => {
  it('apartamento sem régua salva usa a padrão; casa sem régua salva não tem régua', () => {
    expect(reguaDoTipo('Apartamento', null)).toMatchObject({ origem: 'padrao', regras: REGRAS_PADRAO });
    expect(reguaDoTipo('Casa', null)).toBeNull();
    expect(reguaDoTipo('Casa', { rules: [], rulesCasa: REGUA_CASA })).toMatchObject({ tipo: 'Casa', origem: 'praca' });
    expect(reguaDoTipo('Terreno', { rules: REGRAS_PADRAO, rulesCasa: REGUA_CASA })).toBeNull();
  });

  it('faixas contíguas pelos limites, com as tipologias da base; limites só crescentes', () => {
    const r = reguaComLimites([5000, 5700, 6500, 7400], REGRAS_PADRAO);
    expect(r.map(x => [x.standard, x.minPrice, x.maxPrice])).toEqual([
      ['Econômico', 0, 5000], ['Médio', 5000, 5700], ['Médio-Alto', 5700, 6500], ['Alto Padrão', 6500, 7400], ['Luxo', 7400, null],
    ]);
    expect(r[1].tipologias).toEqual(REGRAS_PADRAO[1].tipologias);
    expect(limitesDaRegua(r)).toEqual([5000, 5700, 6500, 7400]);
    expect(limitesValidos([5000, 5700, 6500, 7400])).toBe(true);
    expect(limitesValidos([5000, 5000, 6500, 7400])).toBe(false);
    expect(limitesValidos([0, 5700, 6500, 7400])).toBe(false);
  });

  it('a faixa do R$/m², com o limite indo para a faixa de cima, e o rótulo', () => {
    expect(faixaDaRegua(3599, REGUA_CASA).standard).toBe('Médio');
    expect(faixaDaRegua(3600, REGUA_CASA).standard).toBe('Médio-Alto');
    expect(faixaDaRegua(50000, REGUA_CASA).standard).toBe('Luxo');
    expect(REGUA_CASA.map(rotuloDaFaixa)).toEqual([
      'até R$ 2.400/m²', 'R$ 2.400 a 3.600/m²', 'R$ 3.600 a 4.900/m²', 'R$ 4.900 a 7.000/m²', 'acima de R$ 7.000/m²',
    ]);
  });
});

describe('oferta por faixa da régua (padrão pelo preço + lacuna de produto)', () => {
  it('conta, mediana, participação, dias no ar e ticket sugerido; só o tipo da régua', () => {
    const regua = reguaDoTipo('Apartamento', null)!;
    const ls = [
      ...varios(5, { pricePerM2: 5000, price: 300000, publishedAt: '2026-08-01T00:00:00Z' }), // Médio-Alto, 134 dias
      ...varios(3, { pricePerM2: 3000 }), // Econômico, amostra pequena
      anuncio({ pricePerM2: null }),
      ...varios(4, { propertyType: 'Casa', pricePerM2: 5000 }),
    ];
    const { linhas, semM2 } = porFaixaDaRegua(ls, regua, AGORA);
    expect(semM2).toBe(1);
    const medioAlto = linhas.find(l => l.padrao === 'Médio-Alto')!;
    expect(medioAlto).toMatchObject({ n: 5, m2Mediano: 5000, precoMediano: 300000, diasMedianos: 134, comData: 5, acimaDoLimiar: 5 });
    expect(medioAlto.participacao).toBeCloseTo(5 / 8);
    expect(medioAlto.ticketSugerido).toBeCloseTo(5000 * areaPonderada(REGRAS_PADRAO[2].tipologias)!);
    expect(linhas.find(l => l.padrao === 'Econômico')).toMatchObject({ n: 3, amostraPequena: true, m2Mediano: null });
  });

  it('casa grande (terreno > 1.000 m²) fica fora da régua de casa', () => {
    const regua = { tipo: 'Casa' as const, regras: REGUA_CASA, origem: 'praca' as const };
    const ls = [...varios(5, { propertyType: 'Casa', pricePerM2: 3000, areaTotal: 300 }), anuncio({ propertyType: 'Casa', pricePerM2: 3000, areaTotal: 5000 })];
    expect(porFaixaDaRegua(ls, regua, AGORA).linhas.reduce((s, l) => s + l.n, 0)).toBe(5);
  });
});

describe('sugestão de limites pelos dados', () => {
  it('P25, P50, P75 e P90 do tipo, arredondados a R$ 100', () => {
    const ls = Array.from({ length: 100 }, (_, i) => anuncio({ pricePerM2: 4000 + i * 40 }));
    expect(sugerirLimites(ls, 'Apartamento')).toEqual({ limites: [5000, 6000, 7000, 7600], n: 100 });
  });

  it('pouca amostra = sem sugestão; outro tipo não entra', () => {
    expect(sugerirLimites(varios(AMOSTRA_PARA_SUGERIR - 1), 'Apartamento')).toBeNull();
    expect(sugerirLimites(varios(30, { propertyType: 'Casa' }), 'Apartamento')).toBeNull();
  });

  it('limites repetidos (oferta toda no mesmo preço) sobem R$ 100 para a régua seguir crescente', () => {
    expect(sugerirLimites(varios(30, { pricePerM2: 5000 }), 'Apartamento')!.limites).toEqual([5000, 5100, 5200, 5300]);
  });
});

describe('padrão informado × padrão pelo preço', () => {
  it('nomes da planilha unificados', () => {
    expect(normalizarPadrao('Baixo')).toBe('Econômico');
    expect(normalizarPadrao(' alto ')).toBe('Alto Padrão');
    expect(normalizarPadrao('MEDIO-ALTO')).toBe('Médio-Alto');
    expect(normalizarPadrao('Premium')).toBe('Premium');
    expect(normalizarPadrao('')).toBeNull();
  });

  it('o filtro de padrão do painel lê o nome unificado', () => {
    const ls = [anuncio({ constructionStandard: 'Baixo' }), anuncio({ constructionStandard: 'Médio' })];
    expect(filtrarParaPainel(ls, { tipo: TODOS, padrao: 'Econômico', bairroId: TODOS })).toHaveLength(1);
  });

  it('acusa só quem tem padrão conhecido, R$/m² e régua do tipo', () => {
    const regua = reguaDoTipo('Apartamento', null)!; // Médio = 3.200 a 4.300
    const fora = padraoForaDaFaixa([
      anuncio({ constructionStandard: 'Baixo', pricePerM2: 6000 }), // Econômico × Alto Padrão
      anuncio({ constructionStandard: 'Médio', pricePerM2: 4000 }), // bate
      anuncio({ constructionStandard: 'Médio', pricePerM2: null }),
      anuncio({ constructionStandard: 'Premium', pricePerM2: 6000 }),
      anuncio({ propertyType: 'Casa', constructionStandard: 'Luxo', pricePerM2: 3000 }), // casa sem régua
    ], [regua]);
    expect(fora.map(f => [f.informado, f.pelaRegua])).toEqual([['Econômico', 'Alto Padrão']]);
  });
});

describe('venda ÷ CUB pelo padrão do bairro', () => {
  it('cada bairro usa o CUB que a função devolve para o R$/m² de venda', () => {
    const ls = varios(5, { pricePerM2: 6000 });
    const [linha] = viabilidadePorBairro(ls, NOMES, (venda, tipo) => ({ codigo: tipo === 'Apartamento' && venda > 5500 ? 'R8-A' : 'R8-N', valorM2: 3000 }));
    expect(linha).toMatchObject({ vendaSobreCub: 2, cubCodigo: 'R8-A' });
  });

  it('número fixo continua valendo (filtro de padrão escolhido)', () => {
    expect(viabilidadePorBairro(varios(5), NOMES, 2000)[0]).toMatchObject({ vendaSobreCub: 3, cubCodigo: null });
  });
});
