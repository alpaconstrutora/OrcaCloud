import { describe, it, expect } from 'vitest';
import {
  lerAnuncioDaPagina,
  lerAnuncioSulMinas,
  anuncioConferido,
  dadosPublicadosDaFonte,
  lidoAteDaLeitura,
  escolherDetalhesArbo,
  dataIso,
  VERSAO_DA_LEITURA,
} from '../supabase/functions/opura-market-import/logica';

/**
 * ÒPURA Market (12/12/2026): data de publicação, código e comodidades que os sites
 * publicam e não eram gravados. Trechos reduzidos das páginas baixadas em 12/12/2026.
 */
const ARBO = 'https://yasminaparecidadacosta.site.arboimoveis.com.br';
const SUL = 'https://imobiliariasulminas.com.br';

const paginaArbo = (imovel: object) =>
  `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { imovel } } })}</script></body></html>`;

describe('dados publicados pela fonte — leitura', () => {
  it('Arbo: código e comodidades (CA0017_YASM, reduzido); a Arbo não publica data', () => {
    const imovel = {
      url_amiga: `${ARBO}/imovel/casa/venda/cambui/mg/centro/CA0017_YASM`, imv_cod_gaia: 'CA0017_YASM',
      imv_titulo: 'Casa à venda, Centro, Cambuí, MG', imv_preco_venda: 900000, imv_area_util: 180,
      imv_bairro: 'Centro', imv_cidade: 'Cambuí', imv_estado: 'MG', imv_hide_address_wl: true,
      tipo_imovel: { timv_nome: 'Casa' }, tipo_negocio: { tpng_nome: 'Venda' },
      comodidades: [
        { id: 1, comodidade: { cmd_nome: 'Lavanderia', cmd_icone: 'fas fa-washer' } },
        { id: 2, comodidade: { cmd_nome: 'Churrasqueira' } },
        { id: 3, comodidade: { cmd_nome: 'Lavanderia' } },
        { id: 4, comodidade: null },
      ],
    };
    const r = lerAnuncioDaPagina(paginaArbo(imovel), imovel.url_amiga);
    expect(r.anuncio).toMatchObject({ codigo: 'CA0017_YASM', comodidades: ['Lavanderia', 'Churrasqueira'], publicadoEm: null });
  });

  it('Sul Minas: data de publicação (datePosted) e código (identifier) — casa 1740', () => {
    const ld = {
      '@context': 'https://schema.org', '@type': 'RealEstateListing', name: 'Casa com Armários Planejados à Venda em Cambuí MG',
      address: { '@type': 'PostalAddress', addressCountry: 'BR', addressRegion: 'MG', addressLocality: 'Cambuí' },
      offers: { '@type': 'Offer', priceCurrency: 'BRL', price: 430000, businessFunction: 'http://purl.org/goodrelations/v1#Sell' },
      identifier: '1740', datePosted: '2023-07-24T13:42:25+00:00', dateModified: '2026-12-08T14:38:15+00:00',
    };
    const html = `<html><head><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body></body></html>`;
    const { lido } = lerAnuncioSulMinas(html, `${SUL}/imovel/casa-com-armarios-planejados-a-venda-em-cambui-mg/`);
    expect(lido.anuncio).toMatchObject({ codigo: '1740', publicadoEm: '2023-07-24T13:42:25.000Z' });
  });

  it('data inválida não vira data', () => {
    expect(dataIso('ontem')).toBeNull();
    expect(dataIso('2023-13-45')).toBeNull();
    expect(dataIso(20230724)).toBeNull();
  });
});

describe('dados publicados pela fonte — gravação', () => {
  it('só o que veio: fonte que não publica não apaga o já gravado', () => {
    expect(dadosPublicadosDaFonte({ publicadoEm: '2023-07-24T13:42:25.000Z', codigo: '1740', comodidades: ['Piscina'] }))
      .toEqual({ published_at: '2023-07-24T13:42:25.000Z', source_code: '1740', amenities: ['Piscina'] });
    expect(dadosPublicadosDaFonte({ publicadoEm: null, codigo: null, comodidades: [] })).toEqual({});
  });

  it('o anúncio conferido na tela ("Colar link") leva os três, validados', () => {
    const r = anuncioConferido({
      url: `${SUL}/imovel/x/`, preco: '430.000', area: '70', cidade: 'Cambuí',
      publicadoEm: '2023-07-24T13:42:25+00:00', codigo: ' 1740 ', comodidades: ['Piscina', 'Piscina', 3, ''],
    });
    expect(r.ok && r.anuncio).toMatchObject({ publicadoEm: '2023-07-24T13:42:25.000Z', codigo: '1740', comodidades: ['Piscina', '3'] });
  });
});

describe('releitura única do que já estava gravado (versão da leitura)', () => {
  const itens = [{ url: 'a', lastmod: '2024-01-01' }, { url: 'b', lastmod: '2026-12-12' }];
  const jaGravados = new Set(['a', 'b']);

  it('estado de leitura antiga relê tudo o que já está gravado', () => {
    const lidoAte = lidoAteDaLeitura('2026-12-12', null);
    expect(lidoAte).toBe('0000-01-01');
    const e = escolherDetalhesArbo(itens, { jaGravados, lidoAte, pulados: {} });
    expect(e.fila.map((x) => x.url)).toEqual(['a', 'b']);
  });

  it('estado da leitura atual só relê o alterado; 1ª rodada não muda', () => {
    const lidoAte = lidoAteDaLeitura('2026-12-12', VERSAO_DA_LEITURA);
    expect(lidoAte).toBe('2026-12-12');
    expect(escolherDetalhesArbo(itens, { jaGravados, lidoAte, pulados: {} }).fila.map((x) => x.url)).toEqual(['b']);
    expect(lidoAteDaLeitura(null, null)).toBeNull();
  });
});
