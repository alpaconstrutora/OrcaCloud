import { describe, it, expect } from 'vitest';
import {
  fonteEhSulMinas,
  mapasDoSiteSulMinas,
  cidadesDoMapaSulMinas,
  anunciosDoMapaSulMinas,
  lerAnuncioSulMinas,
  bairroDoTitulo,
  fonteTemColetaDiaria,
  deveContinuarImportacao,
  TIPOS_DE_FONTE,
} from '../supabase/functions/opura-market-import/logica';

/**
 * Fonte "Site da Imobiliária Sul Minas" (12/12/2026) — plano
 * docs/planos/2026-12-11-opura-market-site-arbo.md. Trechos do site baixados em
 * 12/12/2026, reduzidos (sem descrição nem fotos), com links, preços e áreas reais.
 * A fonte é só sob comando, por decisão do usuário.
 */

const ORIGEM = 'https://imobiliariasulminas.com.br';

const INDICE = `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap><loc>${ORIGEM}/property-sitemap.xml</loc><lastmod>2026-12-12T14:38:07+00:00</lastmod></sitemap>
  <sitemap><loc>${ORIGEM}/page-sitemap.xml</loc></sitemap>
  <sitemap><loc>${ORIGEM}/dicas-sitemap.xml</loc></sitemap>
  <sitemap><loc>${ORIGEM}/property_city-sitemap.xml</loc></sitemap>
  <sitemap><loc>${ORIGEM}/property_type-sitemap.xml</loc></sitemap>
  <sitemap><loc>${ORIGEM}/paginas-bairro-sitemap.xml</loc></sitemap>
  <sitemap><loc>https://outro-site.com.br/property-sitemap.xml</loc></sitemap>
</sitemapindex>`;

const CIDADES = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${ORIGEM}/cidade/bom-repouso-mg/</loc></url>
  <url><loc>${ORIGEM}/cidade/cambui-mg/</loc></url>
  <url><loc>${ORIGEM}/cidade/corrego-do-bom-jesus-mg/</loc></url>
  <url><loc>${ORIGEM}/cidade/pouso-alegre-mg/</loc></url>
</urlset>`;

const url = (slug: string, lastmod: string) => `<url><loc>${ORIGEM}/imovel/${slug}/</loc><lastmod>${lastmod}</lastmod></url>`;
const ANUNCIOS = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`
  + url('lote-a-venda-em-cambui-com-257-m%c2%b2', '2026-12-12T14:38:07+00:00')
  + url('casa-com-armarios-planejados-a-venda-em-cambui-mg', '2026-11-03T07:52:34+00:00')
  + url('area-industrial-a-venda-150-000-m%c2%b2-em-pouso-alegre-mg-2', '2026-10-20T10:00:00+00:00')
  + url('chacara-com-lago-e-pomar', '2026-10-21T10:00:00+00:00')
  + url('terreno-entre-cambui-e-corrego-do-bom-jesus', '2026-10-22T10:00:00+00:00')
  + `<url><loc>https://outro-site.com.br/imovel/x/</loc></url>`
  + `<url><loc>${ORIGEM}/cidade/cambui-mg/</loc></url>`
  + `</urlset>`;

const pagina = (titulo: string, ld: object) =>
  `<html><head><title>${titulo}</title><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body></body></html>`;

const vende = 'http://purl.org/goodrelations/v1#Sell';
const aluga = 'http://purl.org/goodrelations/v1#LeaseOut';
const endereco = { '@type': 'PostalAddress', addressCountry: 'BR', addressRegion: 'MG', addressLocality: 'Cambuí' };

/** Código 1429: lote; só o `floorSize` de cima e a "Área do terreno". */
const LOTE = pagina('Lote a venda em Cambuí com 257 m² Imobiliaria Sul Minas', {
  '@context': 'https://schema.org', '@type': 'RealEstateListing', name: 'Lote a venda em Cambuí com 257 m²',
  floorSize: { '@type': 'QuantitativeValue', value: 257, unitText: 'SQM' }, address: endereco,
  offers: { '@type': 'Offer', priceCurrency: 'BRL', price: 270000, businessFunction: vende },
  about: { '@type': 'Place', address: endereco, additionalProperty: [{ '@type': 'PropertyValue', name: 'Área do terreno', value: 257 }] },
  identifier: '1429',
});

/** Código 1740: casa; o `floorSize` de cima (200) é o TERRENO, a construída (70) está no `about`. */
const CASA = pagina('Casa com Armários Planejados à Venda em Cambuí MG', {
  '@context': 'https://schema.org', '@type': 'RealEstateListing', name: 'Casa com Armários Planejados à Venda em Cambuí MG',
  floorSize: { '@type': 'QuantitativeValue', value: 200, unitText: 'SQM' }, address: endereco,
  offers: { '@type': 'Offer', priceCurrency: 'BRL', price: 430000, businessFunction: vende },
  about: {
    '@type': 'House', address: endereco, numberOfBedrooms: 3, numberOfBathroomsTotal: 1,
    floorSize: { '@type': 'QuantitativeValue', value: 70, unitCode: 'MTK' },
    additionalProperty: [
      { '@type': 'PropertyValue', name: 'Área do terreno', value: 200 },
      { '@type': 'PropertyValue', name: 'Vagas de garagem', value: 3 },
    ],
  },
  identifier: '1740',
});

/** Código 2456: apartamento para LOCAÇÃO (R$ 3.200 é aluguel, não preço de venda). */
const ALUGUEL = pagina('Apartamento Alto Padrão para Locação no Centro de Cambuí/MG – 140 m²', {
  '@context': 'https://schema.org', '@type': 'RealEstateListing',
  name: 'Apartamento Alto Padrão para Locação no Centro de Cambuí/MG – 140 m², Vista Panorâmica e Área de Lazer Completa',
  address: endereco,
  offers: { '@type': 'Offer', priceCurrency: 'BRL', price: 3200, businessFunction: aluga },
  about: { '@type': 'Accommodation', address: endereco, numberOfBedrooms: 3, floorSize: { '@type': 'QuantitativeValue', value: 140 } },
  identifier: '2456',
});

describe('Sul Minas — link e tipo de fonte', () => {
  it('só o site da Sul Minas, em https', () => {
    expect(fonteEhSulMinas('https://imobiliariasulminas.com.br/')).toBe(true);
    expect(fonteEhSulMinas('https://www.imobiliariasulminas.com.br')).toBe(true);
    expect(fonteEhSulMinas('http://imobiliariasulminas.com.br')).toBe(false);
    expect(fonteEhSulMinas('https://imobiliariasulminas.com.br.outro.com')).toBe(false);
    expect(fonteEhSulMinas('nada')).toBe(false);
  });

  it('tipo existe, é só sob comando e o clique repete as rodadas', () => {
    expect(TIPOS_DE_FONTE.site_sulminas).toBe('Site da Imobiliária Sul Minas');
    expect(fonteTemColetaDiaria('site_sulminas')).toBe(false);
    expect(deveContinuarImportacao('site_sulminas', { adiados: 10, buscados: 25, semDetalhe: 0 }, 1)).toBe(true);
  });
});

describe('Sul Minas — mapa do site', () => {
  it('acha os mapas de anúncios e de cidades do próprio site', () => {
    expect(mapasDoSiteSulMinas(INDICE, ORIGEM)).toEqual({
      anuncios: [`${ORIGEM}/property-sitemap.xml`],
      cidades: [`${ORIGEM}/property_city-sitemap.xml`],
    });
  });

  it('cidades do site viram slug sem a UF', () => {
    expect(cidadesDoMapaSulMinas(CIDADES, ORIGEM)).toEqual(['bom-repouso', 'cambui', 'corrego-do-bom-jesus', 'pouso-alegre']);
  });

  it('link que cita só OUTRA cidade fica de fora sem requisição; sem cidade (ou com a nossa) entra', () => {
    const r = anunciosDoMapaSulMinas(ANUNCIOS, ORIGEM, 'Cambuí', cidadesDoMapaSulMinas(CIDADES, ORIGEM));
    expect(r.itens.map((i) => i.url)).toEqual([
      `${ORIGEM}/imovel/lote-a-venda-em-cambui-com-257-m%c2%b2/`,
      `${ORIGEM}/imovel/casa-com-armarios-planejados-a-venda-em-cambui-mg/`,
      `${ORIGEM}/imovel/chacara-com-lago-e-pomar/`,
      `${ORIGEM}/imovel/terreno-entre-cambui-e-corrego-do-bom-jesus/`,
    ]);
    expect(r.itens[0].lastmod).toBe('2026-12-12');
    expect(r.ignorados).toEqual({ 'outra cidade': 1, 'link de outro site': 1, 'link fora do padrão': 1 });
  });
});

describe('Sul Minas — página do anúncio', () => {
  it('lote: preço, área do terreno, tipo e cidade (código 1429)', () => {
    const { lido, finalidade } = lerAnuncioSulMinas(LOTE, `${ORIGEM}/imovel/lote-a-venda-em-cambui-com-257-m%c2%b2/`);
    expect(finalidade).toBe('venda');
    expect(lido.anuncio).toMatchObject({ tipo: 'Terreno', preco: 270000, area: 257, cidade: 'Cambuí', uf: 'MG', bairro: null, rua: null });
  });

  it('casa: área CONSTRUÍDA do `about` (70), terreno em área total (200), quartos, banheiro e vagas (código 1740)', () => {
    const { lido, finalidade } = lerAnuncioSulMinas(CASA, `${ORIGEM}/imovel/casa-com-armarios-planejados-a-venda-em-cambui-mg/`);
    expect(finalidade).toBe('venda');
    expect(lido.anuncio).toMatchObject({ tipo: 'Casa', preco: 430000, area: 70, areaTotal: 200, quartos: 3, banheiros: 1, vagas: 3 });
  });

  it('locação é reconhecida pelo businessFunction — o aluguel não vira preço de venda (código 2456)', () => {
    expect(lerAnuncioSulMinas(ALUGUEL, `${ORIGEM}/imovel/apto/`).finalidade).toBe('locacao');
  });

  it('área vendida POR M²: o preço é o total escrito ao lado e a área sai da conta (código 2037)', () => {
    const ld = {
      '@context': 'https://schema.org', '@type': 'RealEstateListing', name: 'Área industrial com 66.838m² a 1.5km da Fernão Dias',
      floorSize: { '@type': 'QuantitativeValue', value: 66.838, unitText: 'SQM' }, address: endereco,
      offers: { '@type': 'Offer', priceCurrency: 'BRL', price: 60, businessFunction: vende },
      identifier: '2037',
    };
    const html = pagina('Área industrial com 66.838m² a 1.5km da Fernão Dias', ld).replace('<body></body>',
      '<body><div class="smcp-imv-cab-preco"><span class="smcp-imv-cab-rot">Valor por m²</span>'
      + '<strong>R$ 60,00<small class="smcp-imv-preco-suf">/m²</small></strong>'
      + '<span class="smcp-imv-cab-m2">Total R$ 4.010.280</span></div></body>');
    const { lido } = lerAnuncioSulMinas(html, `${ORIGEM}/imovel/area-industrial-com-66-838m%c2%b2-a-1-5km-da-fernao-dias/`);
    expect(lido.anuncio).toMatchObject({ preco: 4010280, area: 66838 });
    // Preço comum (sem "/m²" no preço) não é tocado.
    expect(lerAnuncioSulMinas(LOTE, `${ORIGEM}/imovel/lote/`).lido.anuncio).toMatchObject({ preco: 270000, area: 257 });
  });

  it('sem businessFunction, "Locação" no título basta', () => {
    const semFuncao = ALUGUEL.replace(`,"businessFunction":"${aluga}"`, '');
    expect(semFuncao).not.toContain('LeaseOut');
    expect(lerAnuncioSulMinas(semFuncao, `${ORIGEM}/imovel/apto/`).finalidade).toBe('locacao');
  });
});

describe('Sul Minas — bairro pelo título', () => {
  const bairros = [
    { id: 'c', name: 'Centro' },
    { id: 'v', name: 'Vila Mariana' },
    { id: 'x', name: 'Cambuí' }, // bairro com o nome da cidade (cadastrado em 12/12/2026): não conta
    { id: 'b', name: 'Bairro Vazes' },
  ];
  it('"no/na/bairro <nome>" é o lugar do imóvel', () => {
    expect(bairroDoTitulo('Apartamento com 102 m² no Centro à Venda em Cambuí MG', bairros, 'Cambuí')?.id).toBe('c');
    expect(bairroDoTitulo('Casa na Vila Mariana em Cambuí', bairros, 'Cambuí')?.id).toBe('v');
    expect(bairroDoTitulo('Terreno no Bairro Vazes', bairros, 'Cambuí')?.id).toBe('b');
  });
  it('"a 2 km do Centro" e "próximo ao Centro" não são o bairro; a cidade não é bairro', () => {
    expect(bairroDoTitulo('Lote a 2 km do Centro de Cambuí', bairros, 'Cambuí')).toBeNull();
    expect(bairroDoTitulo('Chácara próxima ao Centro', bairros, 'Cambuí')).toBeNull();
    expect(bairroDoTitulo('Casa com Armários Planejados à Venda em Cambuí MG', bairros, 'Cambuí')).toBeNull();
  });
});
