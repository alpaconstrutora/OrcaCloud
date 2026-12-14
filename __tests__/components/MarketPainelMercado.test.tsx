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
const historico = vi.fn();
vi.mock('../../services/opuraMarketService', () => ({
  opuraMarketService: {
    listarSaidasDoAr: (...a: unknown[]) => saidasDoAr(...a),
    listarHistoricoDePreco: (...a: unknown[]) => historico(...a),
  },
}));
vi.mock('../../services/cubService', () => ({
  cubDoPadrao: vi.fn(async () => ({ valorM2: 2000, fonte: 'TABELA', referencia: '11/2026 · Com Desoneração' })),
}));

import MarketPainelMercado from '../../components/market/MarketPainelMercado';
import type { OpuraMarketCityConfig, OpuraMarketListing } from '../../types';
import { reguaComLimites } from '../../utils/opuraMarketVocacao';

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
async function abrir(listings: OpuraMarketListing[], motivo?: string, cityConfig: OpuraMarketCityConfig | null = null) {
  const onDetalhes = vi.fn();
  const onVerNaTabela = vi.fn();
  const onRemoverRepetidos = vi.fn();
  render(<MarketPainelMercado listings={listings} neighborhoods={bairros} cityId="c1" nomeDaPraca="Cambuí" fonte={null} uf="MG" cityConfig={cityConfig} filtroFonte={null}
    onDetalhes={onDetalhes} onVerNaTabela={onVerNaTabela} onRemoverRepetidos={onRemoverRepetidos} motivoSemRemover={motivo} />);
  // Em "Todos os padrões", cada bairro usa o CUB do padrão da régua: espera a referência chegar.
  await screen.findByText(/R8-B, R8-N ou R8-A.*referência 11\/2026/);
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
  historico.mockReset();
  historico.mockResolvedValue([]);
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

  it('reduções de preço: conta quem baixou, lista a queda e abre o anúncio', async () => {
    const caiu = anuncio({ price: 450000 });
    const igual = anuncio();
    historico.mockResolvedValue([
      { id: 1, listingId: caiu.id, price: 500000, pricePerM2: 5000, observedAt: '2026-12-10T00:00:00+00:00' },
      { id: 2, listingId: caiu.id, price: 450000, pricePerM2: 4500, observedAt: '2026-12-12T00:00:00+00:00' },
      { id: 3, listingId: igual.id, price: 600000, pricePerM2: 6000, observedAt: '2026-12-10T00:00:00+00:00' },
    ]);
    const { onDetalhes } = await abrir([caiu, igual]);
    const card = (await screen.findByText(/1 reduziu/)).closest('div')!.parentElement!;
    expect(card.textContent).toMatch(/de 2 anúncios acompanhados/);
    fireEvent.click(within(card).getByText(/de R\$\s500\.000 para R\$\s450\.000/));
    expect(onDetalhes).toHaveBeenCalledWith(caiu);
  });

  it('sem a tabela de histórico (migration não aplicada) o card mostra o erro com "tentar de novo"', async () => {
    historico.mockRejectedValue(new Error('relation does not exist'));
    await abrir([anuncio()]);
    // os dois cards do histórico avisam e oferecem tentar de novo; o resto do painel segue
    expect(await screen.findAllByText(/Não foi possível carregar o histórico de preço/)).toHaveLength(2);
    expect(screen.getByText('R$/m² mediano')).toBeTruthy();
    historico.mockResolvedValue([]);
    fireEvent.click(screen.getAllByText('Tentar de novo')[0]);
    expect(await screen.findAllByText(/deste recorte tem histórico de preço ainda/)).toHaveLength(2);
  });

  it('"Todos os tipos": soma a oferta, mas o R$/m² vem por tipo e nunca misturado', async () => {
    await abrir([
      ...Array.from({ length: 5 }, () => anuncio({ propertyType: 'Terreno', pricePerM2: 320, price: 128000, areaPrivate: null, areaTotal: 400 })),
      ...Array.from({ length: 5 }, () => anuncio({ pricePerM2: 5700, price: 570000 })),
    ]);
    fireEvent.change(screen.getByLabelText('Tipo de imóvel'), { target: { value: 'Todos' } });
    expect(cartao('Anúncios ativos', '10')).toContain('10');
    const m2 = cartao('R$/m² mediano', 'por tipo');
    expect(m2).toMatch(/Terreno R\$\s320/);
    expect(m2).toMatch(/Apartamento R\$\s5\.700/);
    expect(screen.getByText('Anúncios por bairro')).toBeTruthy();
    expect(screen.queryByText('R$/m² por bairro')).toBeNull();
    expect(screen.getByText('Produto típico por tipo')).toBeTruthy();
    expect(screen.getByText(/Escolha um tipo de imóvel\. Com todos juntos/)).toBeTruthy();
  });
  it('padrão pela régua: apartamento usa a régua padrão (dita como tal), o mix sugerido e o CUB do bairro pela faixa', async () => {
    await abrir(Array.from({ length: 5 }, () => anuncio({ pricePerM2: 6000, price: 600000 })));
    expect(screen.getByText('Padrão pela régua da praça')).toBeTruthy();
    expect(screen.getByText(/régua padrão do sistema \(nenhuma salva nas Regras da Praça/)).toBeTruthy();
    // R$ 6.000/m² cai em Alto Padrão na régua padrão (5.500 a 7.500): CUB R8-A, mix das suítes.
    expect(screen.getByRole('table', { name: 'Oferta por padrão da régua' }).textContent).toMatch(/Alto Padrão.*R\$\s5\.500 a 7\.500\/m²5100,0%/);
    expect(screen.getByText(/Mix sugerido para Alto Padrão/).closest('p')?.textContent).toMatch(/3 Suítes Premium, 120 m² \(70%\)/);
    expect(screen.getByRole('table', { name: 'Viabilidade por bairro' }).textContent).toMatch(/\(R8-A\)/);
  });

  it('casa com régua salva nas Regras da Praça: classifica pela régua da casa, sem ticket sugerido', async () => {
    const rulesCasa = reguaComLimites([2400, 3600, 4900, 7000], []);
    await abrir(Array.from({ length: 5 }, () => anuncio({ propertyType: 'Casa', pricePerM2: 3000, price: 450000, areaTotal: 300 })), undefined,
      { organizationId: 'o1', cityId: 'c1', rules: [], rulesCasa });
    fireEvent.change(screen.getByLabelText('Tipo de imóvel'), { target: { value: 'Casa' } });
    const tabela = screen.getByRole('table', { name: 'Oferta por padrão da régua' }).textContent ?? '';
    expect(tabela).toMatch(/MédioR\$\s2\.400 a 3\.600\/m²5100,0%/);
    expect(tabela).not.toMatch(/sugerido/);
    expect(screen.getByText(/régua salva nas Regras da Praça/)).toBeTruthy();
  });

  it('casa sem régua salva: o card diz como definir', async () => {
    const casas = Array.from({ length: 5 }, () => anuncio({ propertyType: 'Casa', pricePerM2: 3000, price: 450000, areaTotal: 300 }));
    await abrir(casas);
    fireEvent.change(screen.getByLabelText('Tipo de imóvel'), { target: { value: 'Casa' } });
    expect(screen.getByText(/A régua de casa ainda não foi definida/)).toBeTruthy();
  });

  it('padrão informado fora da faixa aparece em Qualidade dos dados e abre o anúncio', async () => {
    const fora = anuncio({ pricePerM2: 6000, constructionStandard: 'Baixo' });
    const { onDetalhes } = await abrir([fora, ...Array.from({ length: 4 }, () => anuncio({ pricePerM2: 6000 }))]);
    expect(screen.getByText('com padrão informado fora da faixa de preço')).toBeTruthy();
    fireEvent.click(screen.getByText('Ver quais →'));
    fireEvent.click(screen.getByText(/informado Econômico · pelo preço Alto Padrão/));
    expect(onDetalhes).toHaveBeenCalledWith(fora);
  });
  it('cruzamentos: bairro × padrão em R$/m², troca de medida e aviso de tipos misturados', async () => {
    await abrir([
      ...Array.from({ length: 5 }, () => anuncio({ pricePerM2: 4000, price: 400000 })),
      ...Array.from({ length: 5 }, () => anuncio({ pricePerM2: 6000, price: 600000 })),
    ]);
    const tabela = () => screen.getByRole('table', { name: 'Cruzamento' }).textContent ?? '';
    expect(tabela()).toMatch(/CentroR\$\s4\.0005R\$\s6\.0005R\$\s5\.00010/);
    fireEvent.change(screen.getByLabelText('Medida do cruzamento'), { target: { value: 'n' } });
    expect(tabela()).toMatch(/Centro5510/);
    fireEvent.change(screen.getByLabelText('Medida do cruzamento'), { target: { value: 'm2' } });
    fireEvent.change(screen.getByLabelText('Tipo de imóvel'), { target: { value: 'Todos' } });
    expect(screen.getByText(/a medida R\$\/m² \(mediana\) misturaria terreno e apartamento/)).toBeTruthy();
  });

});
