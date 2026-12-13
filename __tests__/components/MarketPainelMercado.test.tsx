// @vitest-environment jsdom
/**
 * Painel do mercado do ÒPURA Market (plano
 * docs/planos/2026-12-13-opura-market-painel-do-mercado.md): indicadores do
 * topo, estados vazios e os atalhos para o Detalhes e a Tabela.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

const saidasDoAr = vi.fn();
vi.mock('../../services/opuraMarketService', () => ({
  opuraMarketService: { listarSaidasDoAr: (...a: unknown[]) => saidasDoAr(...a) },
}));
vi.mock('../../services/cubService', () => ({
  cubDoPadrao: vi.fn(async () => ({ valorM2: 2000, fonte: 'TABELA', referencia: '11/2026 · Com Desoneração' })),
}));

import MarketPainelMercado from '../../components/market/MarketPainelMercado';
import type { OpuraMarketListing } from '../../types';

let seq = 0;
const anuncio = (o: Partial<OpuraMarketListing> = {}): OpuraMarketListing => ({
  id: String(++seq), cityId: 'c1', neighborhoodId: 'b1', source: 'Site imobiliariasulminas.com.br', sourceUrl: null,
  propertyType: 'Apartamento', address: null, zipCode: null, areaPrivate: 100, areaTotal: 100, bedrooms: 2, suites: 0,
  bathrooms: 1, parkingSpaces: 1, price: 600000, pricePerM2: 6000, condoFee: null, iptu: null, latitude: null,
  longitude: null, description: null, constructionStandard: null, listingStatus: 'active',
  capturedAt: '2026-12-01T00:00:00Z', lastSeenAt: '2026-12-12T00:00:00Z', createdAt: '2026-12-01T00:00:00Z', ...o,
});
const bairros = [{ id: 'b1', name: 'Centro' }] as never;

/** Monta e espera o CUB chegar (consulta própria do card de viabilidade). */
async function abrir(listings: OpuraMarketListing[], motivo?: string) {
  const onDetalhes = vi.fn();
  const onVerNaTabela = vi.fn();
  const onRemoverRepetidos = vi.fn();
  render(<MarketPainelMercado listings={listings} neighborhoods={bairros} cityId="c1" uf="MG" filtroFonte={null}
    onDetalhes={onDetalhes} onVerNaTabela={onVerNaTabela} onRemoverRepetidos={onRemoverRepetidos} motivoSemRemover={motivo} />);
  await screen.findByText(/CUB R8-N de R\$\s2\.000\/m²/);
  return { onDetalhes, onVerNaTabela, onRemoverRepetidos };
}

/** O cartão do indicador: sobe do rótulo até o bloco que tem o valor. */
const cartao = (rotulo: string, contem: string) => {
  let el: HTMLElement | null = screen.getByText(rotulo);
  while (el && !el.textContent?.includes(contem)) el = el.parentElement;
  return el?.textContent ?? '';
};

beforeEach(() => {
  localStorage.clear();
  saidasDoAr.mockReset();
  saidasDoAr.mockResolvedValue([]);
});

describe('Painel do mercado', () => {
  it('indicadores do topo pela mediana, só do tipo escolhido (apartamento por padrão)', async () => {
    await abrir([
      ...Array.from({ length: 3 }, () => anuncio({ propertyType: 'Casa', pricePerM2: 4000 })),
      anuncio({ pricePerM2: 5000, price: 500000 }),
      anuncio({ pricePerM2: 6000, price: 600000 }),
      anuncio({ pricePerM2: 9000, price: 900000 }),
      anuncio({ propertyType: 'Terreno', pricePerM2: 300, price: 150000 }),
    ]);
    expect(cartao('R$/m² mediano', 'metade entre')).toMatch(/R\$\s6\.000/);
    expect(cartao('Preço mediano', 'área mediana')).toMatch(/R\$\s600\.000/);
    expect(screen.getByText(/^3 anúncios ativos\./)).toBeTruthy();
    // Velocidade: sem saída do ar é "não medido", com a frase do porquê.
    expect(await screen.findByText(/Nenhum anúncio deste recorte saiu do ar/)).toBeTruthy();
  });

  it('tempo no ar sem data na fonte: diz que não dá para medir', async () => {
    await abrir([anuncio()]);
    expect(screen.getByText(/não dá para medir o tempo no ar/)).toBeTruthy();
    expect(screen.getByText(/nenhuma fonte deste recorte publica a data do anúncio/)).toBeTruthy();
    await screen.findByText(/Nenhum anúncio deste recorte saiu do ar/);
  });

  it('oportunidade abre o Detalhes do anúncio', async () => {
    const barato = anuncio({ pricePerM2: 4500, sourceCode: '2037' });
    const { onDetalhes } = await abrir([barato, ...Array.from({ length: 4 }, () => anuncio({ pricePerM2: 6000 }))]);
    fireEvent.click(screen.getByText(/código 2037/));
    expect(onDetalhes).toHaveBeenCalledWith(barato);
    await screen.findByText(/Nenhum anúncio deste recorte saiu do ar/);
  });

  it('qualidade dos dados leva à Tabela já filtrada (sem bairro)', async () => {
    const { onVerNaTabela } = await abrir([anuncio({ neighborhoodId: null }), anuncio()]);
    const linha = screen.getByText('sem bairro').closest('li')!;
    fireEvent.click(within(linha).getByText(/Preencher na tabela/));
    expect(onVerNaTabela).toHaveBeenCalledWith({ tipo: 'Apartamento', padrao: 'Todos', soSemBairro: true });
    await screen.findByText(/Nenhum anúncio deste recorte saiu do ar/);
  });

  it('cópias repetidas: conta as que sobram e entrega os grupos para revisar', async () => {
    const copia = () => anuncio({ source: 'Planilha Importada', address: 'Rua A, 10', organizationId: 'org' });
    const { onRemoverRepetidos } = await abrir([copia(), copia(), copia(), anuncio()]);
    const linha = screen.getByText('cópias repetidas do mesmo anúncio').closest('li')!;
    expect(linha.textContent).toMatch(/^2 cópias repetidas/);
    fireEvent.click(within(linha).getByText(/Revisar e remover/));
    expect(onRemoverRepetidos).toHaveBeenCalledTimes(1);
    expect(onRemoverRepetidos.mock.calls[0][0][0].remover).toHaveLength(2);
    await screen.findByText(/Nenhum anúncio deste recorte saiu do ar/);
  });

  it('sem organização no topo, a remoção fica desligada e diz por quê', async () => {
    const copia = () => anuncio({ source: 'Planilha Importada', address: 'Rua A, 10', organizationId: 'org' });
    await abrir([copia(), copia()], 'Selecione uma organização no topo da tela.');
    const botao = screen.getByText(/Revisar e remover/).closest('button')!;
    expect(botao.disabled).toBe(true);
    expect(botao.title).toBe('Selecione uma organização no topo da tela.');
    await screen.findByText(/Nenhum anúncio deste recorte saiu do ar/);
  });

  it('falha ao ler as saídas do ar: mensagem com "Tentar de novo", e o resto do painel segue', async () => {
    saidasDoAr.mockRejectedValueOnce(new Error('rede'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await abrir([anuncio()]);
    fireEvent.click(await screen.findByText('Tentar de novo'));
    expect(await screen.findByText(/Nenhum anúncio deste recorte saiu do ar/)).toBeTruthy();
    expect(saidasDoAr).toHaveBeenCalledTimes(2);
    expect(screen.getByText('R$/m² mediano')).toBeTruthy();
  });
});
