import { describe, it, expect } from 'vitest';
import {
  rotasDeAnunciosArbo,
  anunciosDoMapaArbo,
  robotsPermite,
  escolherDetalhesArbo,
  novoLidoAte,
  lotesDeLinks,
  textoInformado,
  pontoDoBairro,
  deveContinuarImportacao,
  MAX_RODADAS_SEGUIDAS,
  lerAnuncioDaPagina,
  fonteTemColetaDiaria,
  TIPOS_DE_FONTE,
  type ItemDoMapaArbo,
} from '../supabase/functions/opura-market-import/logica';

/**
 * Fonte "Site de imobiliária (Arbo)" — plano docs/planos/2026-12-11-opura-market-site-arbo.md.
 * Os trechos são do site da YC Yasmin Costa Imobiliária, baixados em 11/12/2026
 * (mapa do site com 194 anúncios), mantidos links e datas reais.
 */

const ORIGEM = 'https://yasminaparecidadacosta.site.arboimoveis.com.br';

const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap><loc>${ORIGEM}/api/city-routes/cambui-mg-brasil.xml</loc> <lastmod>2026-12-12</lastmod> </sitemap>
  <sitemap><loc>${ORIGEM}/api/listing-routes/511ba71d02ba1537564aab362b5d0523.xml</loc> <lastmod>2026-12-12</lastmod> </sitemap>
  <sitemap><loc>${ORIGEM}/api/static-routes.xml</loc><lastmod>2026-12-12</lastmod> </sitemap>
  <sitemap><loc>https://outro-site.com.br/api/listing-routes/abc.xml</loc></sitemap>
</sitemapindex>`;

const LISTA = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`
  + `<url><loc>${ORIGEM}/imovel/terreno/venda/joanopolis/sp/bairro-do-rosario/TE0001_YASM</loc><lastmod>2025-09-19</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>`
  + `<url><loc>${ORIGEM}/imovel/casa/venda/cambui/mg/vale-do-itaim/CA0002_YASM</loc><lastmod>2026-10-30</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>`
  + `<url><loc>${ORIGEM}/imovel/terreno/venda/cambui/mg/vale-do-itaim/TE0002_YASM</loc><lastmod>2025-09-19</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>`
  + `<url><loc>${ORIGEM}/imovel/ponto/locacao/cambui/mg/vila-gloria/PT0005_YASM</loc><lastmod>2026-10-28</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>`
  + `<url><loc>${ORIGEM}/imovel/galpao-barracao/venda-e-locacao/cambui/mg/agua-comprida/BA0003_YASM</loc><lastmod>2025-09-19</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>`
  + `<url><loc>${ORIGEM}/imovel/apartamento/venda/cambui/mg/vila-mariana/AP0003_YASM</loc><lastmod>2026-11-20</lastmod></url>`
  + `</urlset>`;

const ROBOTS = `User-agent: Semrushbot-SA
Allow: /
User-agent: Semrushbot-SI
Allow: /

User-agent: Amazonbot
Disallow: /

User-agent: *
Disallow: /dashboard
Disallow: /proposta-compra
Disallow: /proposta-locacao
Disallow: /conheca/imobiliarias
`;

const AGENTE = 'OpuraMarketIntel/1.0 (OrcaCloud; contato@opura.com.br)';

describe('site Arbo — mapa do site', () => {
  it('acha só a lista de anúncios do próprio site', () => {
    expect(rotasDeAnunciosArbo(SITEMAP, ORIGEM)).toEqual([`${ORIGEM}/api/listing-routes/511ba71d02ba1537564aab362b5d0523.xml`]);
  });

  it('mapa sem lista de anúncios (site que não é Arbo) devolve vazio', () => {
    const wordpress = '<sitemapindex><sitemap><loc>https://www.diascorretoradeimoveis.com/wp-sitemap-posts-page-1.xml</loc></sitemap></sitemapindex>';
    expect(rotasDeAnunciosArbo(wordpress, 'https://www.diascorretoradeimoveis.com')).toEqual([]);
  });

  it('fica só com venda da cidade, pelo caminho do link', () => {
    const r = anunciosDoMapaArbo(LISTA, ORIGEM, 'Cambuí', 'MG');
    expect(r.itens.map((x) => x.url.split('/').pop())).toEqual(['CA0002_YASM', 'TE0002_YASM', 'BA0003_YASM', 'AP0003_YASM']);
    expect(r.itens[0].lastmod).toBe('2026-10-30');
    expect(r.ignorados).toEqual({ 'outra cidade': 1, 'só aluguel': 1 });
  });

  it('cidade com acento e espaço vira o slug do caminho', () => {
    const xml = `<urlset><url><loc>${ORIGEM}/imovel/casa/venda/corrego-do-bom-jesus/mg/anhumas/CA0099_YASM</loc></url></urlset>`;
    const r = anunciosDoMapaArbo(xml, ORIGEM, 'Córrego do Bom Jesus', 'MG');
    expect(r.itens).toEqual([{ url: `${ORIGEM}/imovel/casa/venda/corrego-do-bom-jesus/mg/anhumas/CA0099_YASM`, lastmod: null }]);
  });

  it('link de outro host no mapa não é seguido', () => {
    const xml = '<urlset><url><loc>https://intranet.local/imovel/casa/venda/cambui/mg/centro/X</loc></url></urlset>';
    const r = anunciosDoMapaArbo(xml, ORIGEM, 'Cambuí', 'MG');
    expect(r.itens).toEqual([]);
    expect(r.ignorados).toEqual({ 'link de outro site': 1 });
  });
});

describe('site Arbo — robots.txt', () => {
  it('o robots.txt real da Yasmin deixa ler /imovel/', () => {
    expect(robotsPermite(ROBOTS, AGENTE, '/imovel/')).toBe(true);
    expect(robotsPermite(ROBOTS, AGENTE, '/dashboard/x')).toBe(false);
  });

  it('sem robots.txt é permitido', () => {
    expect(robotsPermite('', AGENTE, '/imovel/')).toBe(true);
  });

  it('Disallow: / para todos barra (robots.txt da Fonseca, Kenlo)', () => {
    const kenlo = 'User-agent: Googlebot\nAllow: /\nDisallow: /api/*\n\nUser-agent: *\nAllow: /ads.txt\nDisallow: /\n';
    expect(robotsPermite(kenlo, AGENTE, '/imovel/')).toBe(false);
  });

  it('grupo do nosso agente vale mais que o *', () => {
    const r = 'User-agent: *\nDisallow: /\n\nUser-agent: OpuraMarketIntel\nAllow: /imovel/\n';
    expect(robotsPermite(r, AGENTE, '/imovel/')).toBe(true);
    expect(robotsPermite('User-agent: OpuraMarketIntel\nDisallow: /imovel\n', AGENTE, '/imovel/')).toBe(false);
  });

  it('regra mais longa vence; coringa e $', () => {
    const r = 'User-agent: *\nDisallow: /imovel/\nAllow: /imovel/*/venda/\n';
    expect(robotsPermite(r, AGENTE, '/imovel/casa/venda/x')).toBe(true);
    expect(robotsPermite(r, AGENTE, '/imovel/casa/locacao/x')).toBe(false);
    expect(robotsPermite('User-agent: *\nDisallow: /*.xml$\n', AGENTE, '/imovel/')).toBe(true);
    expect(robotsPermite('User-agent: *\nDisallow:\n', AGENTE, '/imovel/')).toBe(true);
  });
});

describe('site Arbo — o que ler em cada rodada', () => {
  const it_ = (n: string, lastmod: string | null): ItemDoMapaArbo => ({ url: `${ORIGEM}/imovel/x/venda/cambui/mg/b/${n}`, lastmod });
  const A = it_('A', '2026-12-01');
  const B = it_('B', '2026-12-10');
  const C = it_('C', '2026-11-01');
  const D = it_('D', '2026-12-05');

  it('primeira rodada: novos, o mais recente primeiro; já gravado não é relido', () => {
    const r = escolherDetalhesArbo([A, B, C], { jaGravados: new Set([C.url]), lidoAte: null, pulados: {} });
    expect(r.fila.map((x) => [x.url.slice(-1), x.novo])).toEqual([['B', true], ['A', true]]);
    expect(r.presentes).toEqual([C.url]);
  });

  it('depois: só relê o já gravado alterado desde lidoAte (≥), o mais antigo primeiro', () => {
    const r = escolherDetalhesArbo([A, B, C, D], { jaGravados: new Set([A.url, B.url, C.url, D.url]), lidoAte: '2026-12-05', pulados: {} });
    expect(r.fila.map((x) => x.url.slice(-1))).toEqual(['D', 'B']);
    expect(r.presentes.sort()).toEqual([A.url, C.url].sort());
  });

  it('novo que veio sem preço não é relido enquanto não mudar', () => {
    const r = escolherDetalhesArbo([A, B], { jaGravados: new Set(), lidoAte: '2026-12-01', pulados: { [A.url]: '2026-12-01', [B.url]: '2026-12-01' } });
    expect(r.fila.map((x) => x.url.slice(-1))).toEqual(['B']);
    expect(r.puladosMantidos).toEqual({ [A.url]: '2026-12-01' });
  });

  it('lidoAte: hoje sem pendência; segura no alterado mais antigo que ficou sem leitura', () => {
    expect(novoLidoAte(null, [C], '2026-12-11')).toBe('2026-12-11');
    expect(novoLidoAte('2026-12-01', [], '2026-12-11')).toBe('2026-12-11');
    expect(novoLidoAte('2026-12-01', [B, D], '2026-12-11')).toBe('2026-12-05');
    expect(novoLidoAte('2026-12-01', [it_('E', null)], '2026-12-11')).toBe('2026-12-01');
  });
});

describe('site Arbo — página do anúncio e tipo de fonte', () => {
  it('lê o anúncio pelo __NEXT_DATA__ (AP0003_YASM, reduzido)', () => {
    const imovel = {
      url_amiga: `${ORIGEM}/imovel/apartamento/venda/cambui/mg/vila-mariana/AP0003_YASM`,
      imv_titulo: 'Apartamento à venda, Vila Mariana, Cambuí, MG', imv_preco_venda: 506000, imv_preco_locacao: null,
      imv_ocultar_preco: false, imv_preco_cond: null, imv_preco_iptu: null, imv_area_util: 69, imv_area_construida: null,
      imv_area_total: null, imv_area_terreno: 0, imv_qtd_dorm: 2, imv_qtd_suite: 1, imv_qtd_banheiros: 2, imv_qtd_vagas: 1,
      imv_bairro: 'Vila Mariana', imv_cidade: 'Cambuí', imv_estado: 'MG', imv_hide_address_wl: true, imv_endereco: null,
      imv_end_numero: null, imv_latitude: null, imv_longitude: null, imv_location: null,
      tipo_imovel: { timv_nome: 'Apartamento' }, tipo_negocio: { tpng_nome: 'Venda' },
    };
    const html = `<html><head></head><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { imovel } }, page: '/imovel/[...cod_gaia]' })}</script></body></html>`;
    const r = lerAnuncioDaPagina(html, imovel.url_amiga);
    expect(r.leitor).toBe('arbo');
    expect(r.anuncio).toMatchObject({
      url: imovel.url_amiga, preco: 506000, area: 69, quartos: 2, suites: 1, banheiros: 2, vagas: 1,
      bairro: 'Vila Mariana', cidade: 'Cambuí', tipo: 'Apartamento', rua: null, lat: null,
    });
  });

  it('"Não informado" do schema.org não vira rua, CEP nem cidade (TE0055_YASM, reduzido)', () => {
    // Endereço escondido pelo anunciante: o leitor Arbo deixa a rua vazia e,
    // até 12/12/2026, o bloco schema.org da mesma página a preenchia com
    // "Não informado" (gravado como "Não informado, Colinas").
    const imovel = {
      url_amiga: `${ORIGEM}/imovel/terreno/venda/cambui/mg/colinas/TE0055_YASM`,
      imv_titulo: 'Terreno à venda, Colinas, Cambuí, MG', imv_preco_venda: 330000, imv_preco_locacao: null,
      imv_ocultar_preco: false, imv_area_util: null, imv_area_total: 481, imv_area_terreno: null,
      imv_bairro: 'Colinas', imv_cidade: 'Cambuí', imv_estado: 'MG', imv_hide_address_wl: true, imv_endereco: null,
      imv_end_numero: null, imv_cep: null, imv_latitude: null, imv_longitude: null, imv_location: null,
      tipo_imovel: { timv_nome: 'Terreno' }, tipo_negocio: { tpng_nome: 'Venda' },
    };
    const ld = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
    const html = '<html><head>'
      + ld({ '@context': 'https://schema.org', '@type': 'RealEstateListing', name: imovel.imv_titulo,
        address: { '@type': 'PostalAddress', addressCountry: 'BR', addressLocality: 'Cambuí', addressRegion: 'MG', postalCode: 'Não informado', streetAddress: 'Não informado' },
        geo: { '@type': 'GeoCoordinates', latitude: 0, longitude: 0 } })
      + ld({ '@context': 'https://schema.org', '@type': 'Place',
        address: { '@type': 'PostalAddress', addressCountry: 'BR', addressLocality: 'Não informado', addressRegion: 'Não informado', streetAddress: 'Não informado' } })
      + `</head><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { imovel } }, page: '/imovel/[...cod_gaia]' })}</script></body></html>`;
    const r = lerAnuncioDaPagina(html, imovel.url_amiga);
    expect(r.leitor).toBe('arbo');
    expect(r.anuncio).toMatchObject({ bairro: 'Colinas', cidade: 'Cambuí', uf: 'MG', rua: null, numero: null, cep: null, lat: null });
  });

  it('tipo site_arbo existe e pode ter coleta diária', () => {
    expect(TIPOS_DE_FONTE.site_arbo).toBe('Site de imobiliária (Arbo)');
    expect(fonteTemColetaDiaria('site_arbo')).toBe(true);
  });
});

describe('lotes de links para o filtro .in(source_url)', () => {
  // 12/12/2026: 149 links de venda de Cambuí num lote só de 200 viraram uma URL de
  // ~25 mil caracteres e o PostgREST recusou ("http2 error: stream error").
  const links = Array.from({ length: 149 }, (_, i) => `${ORIGEM}/imovel/terreno/venda/cambui/mg/condominio-vale-das-rosas/TE${String(i).padStart(4, '0')}_YASM`);

  it('cada lote cabe no teto, codificado, e nenhum link se perde ou repete', () => {
    const lotes = lotesDeLinks(links);
    expect(lotes.length).toBeGreaterThan(1);
    for (const l of lotes) expect(l.map(encodeURIComponent).join('%2C').length).toBeLessThanOrEqual(6000);
    expect(lotes.flat()).toEqual(links);
  });

  it('vazio não gera lote; link maior que o teto vai sozinho', () => {
    expect(lotesDeLinks([])).toEqual([]);
    const enorme = `${ORIGEM}/${'x'.repeat(7000)}`;
    expect(lotesDeLinks([links[0], enorme, links[1]])).toEqual([[links[0]], [enorme], [links[1]]]);
  });
});

describe('localização sem o geocodificador (12/12/2026: Photon recusando a Supabase)', () => {
  const BAIRROS = [
    { id: 'b-centro', name: 'Centro', centroid_lat: -22.6119, centroid_lng: -46.0577 },
    { id: 'b-sem-ponto', name: 'Vila Mariana', centroid_lat: null, centroid_lng: null },
  ];

  it('ponto do bairro cadastrado, só pelo nome', () => {
    expect(pontoDoBairro('CENTRO', BAIRROS)).toEqual({ lat: -22.6119, lng: -46.0577, precisao: 'bairro' });
    expect(pontoDoBairro('Vila Mariana', BAIRROS)).toBeNull();   // cadastrado sem ponto
    expect(pontoDoBairro('Água Comprida', BAIRROS)).toBeNull();  // não cadastrado
    expect(pontoDoBairro(null, BAIRROS)).toBeNull();
  });

  it('"Não informado" e afins não são dado', () => {
    for (const v of ['Não informado', 'nao informada', 'Sem informação', '-', '--', 's/n', 'S/N', 'sn', '', '  ', null]) {
      expect(textoInformado(v)).toBeNull();
    }
    expect(textoInformado(' Rua Tiradentes ')).toBe('Rua Tiradentes');
    expect(textoInformado('Informado Neto')).toBe('Informado Neto');
  });
});

describe('"Importar agora" repete sozinho no site Arbo', () => {
  const d = (adiados: number, buscados: number, semDetalhe = 0) => ({ adiados, buscados, semDetalhe });

  it('continua enquanto sobra anúncio e a rodada leu algum', () => {
    expect(deveContinuarImportacao('site_arbo', d(102, 47), 1)).toBe(true);
    expect(deveContinuarImportacao('site_arbo', d(8, 0, 3), 3)).toBe(true);
  });

  it('para quando acabou, quando não houve progresso, no teto, ou sem detalhes', () => {
    expect(deveContinuarImportacao('site_arbo', d(0, 8), 4)).toBe(false);
    expect(deveContinuarImportacao('site_arbo', d(8, 0), 2)).toBe(false);
    expect(deveContinuarImportacao('site_arbo', d(8, 47), MAX_RODADAS_SEGUIDAS)).toBe(false);
    expect(deveContinuarImportacao('site_arbo', undefined, 1)).toBe(false);
  });

  it('um clique vai até o fim: a Sul Minas (≈22 por rodada, 303 relidos) não para na 8ª rodada', () => {
    expect(deveContinuarImportacao('site_sulminas', d(127, 22), 8, 149)).toBe(true);
    expect(MAX_RODADAS_SEGUIDAS).toBeGreaterThanOrEqual(30);
  });

  it('para quando a fila não andou desde a rodada anterior (páginas que sempre falham)', () => {
    expect(deveContinuarImportacao('site_sulminas', d(60, 0, 60), 5, 60)).toBe(false);
    expect(deveContinuarImportacao('site_sulminas', d(61, 0, 60), 5, 60)).toBe(false);
    expect(deveContinuarImportacao('site_sulminas', d(59, 1, 59), 5, 60)).toBe(true);
  });

  it('Conexão 381 nunca repete sozinha (termos do site: só sob comando)', () => {
    expect(deveContinuarImportacao('api_conexao381', d(100, 60), 1)).toBe(false);
  });
});
