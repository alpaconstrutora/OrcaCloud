// @vitest-environment jsdom
/**
 * Painel do mercado › "Enviar ao estudo de viabilidade" (plano
 * docs/planos/2026-12-14-imovib-mercado-do-painel.md, F2): o botão do topo e o
 * ícone de cada card abrem o mesmo Sheet; o recorte é o da tela (fonte, tipo,
 * bairro e o cruzamento como está); os estudos vêm da organização do topo, e
 * em "Todas" de todas (REGRA #5), com o estudo só leitura desligado.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';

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
const getStudies = vi.fn();
const salvarLeituras = vi.fn();
vi.mock('../../services/imovibService', () => ({
  imovibService: {
    getStudies: (...a: unknown[]) => getStudies(...a),
    salvarLeituras: (...a: unknown[]) => salvarLeituras(...a),
  },
}));

import MarketPainelMercado from '../../components/market/MarketPainelMercado';
import { ToastProvider } from '../../components/ui/toast';
import { ConfirmProvider } from '../../components/ui/confirm';
import { useStore } from '../../store/useStore';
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
const anuncios = Array.from({ length: 6 }, (_, i) => anuncio({ pricePerM2: 5000 + i * 300, price: 500000 + i * 30000 }));

const EU = 'eu@exemplo.test';
const organizacoes = [
  { id: 'org-1', name: 'Org Um', members: [{ email: EU, role: 'member' }] },
  { id: 'org-2', name: 'Org Dois', members: [{ email: EU, role: 'viewer' }] },
];

async function abrir(fonte: string | null = null) {
  render(
    <ToastProvider><ConfirmProvider>
      <MarketPainelMercado listings={anuncios} neighborhoods={bairros} cityId="c1" nomeDaPraca="Cambuí" fonte={fonte} uf="MG" cityConfig={null}
        filtroFonte={null} onDetalhes={vi.fn()} onVerNaTabela={vi.fn()} onRemoverRepetidos={vi.fn()} />
    </ConfirmProvider></ToastProvider>,
  );
  await screen.findByText(/R8-B, R8-N ou R8-A.*referência 11\/2026/);
}

/** O ícone "Enviar ao estudo" do card de título `titulo`. */
const iconeDoCard = (titulo: string) => {
  const h3 = screen.getByRole('heading', { name: titulo });
  return within(h3.parentElement!.parentElement!).getByRole('button', { name: 'Enviar ao estudo de viabilidade' });
};

beforeEach(() => {
  localStorage.clear();
  saidasDoAr.mockReset().mockResolvedValue([]);
  historico.mockReset().mockResolvedValue([]);
  getStudies.mockReset();
  salvarLeituras.mockReset().mockImplementation(async (_id: string, ls: unknown[]) => ls.map((l, i) => ({ ...(l as object), id: `l${i}` })));
  useStore.setState({ organizations: organizacoes, activeOrganizationId: 'org-1', activeEmpresaId: null, session: { user: { email: EU } } } as never);
});

describe('Painel do mercado › Enviar ao estudo de viabilidade', () => {
  it('pelo topo: estudos da org do topo, botão diz o motivo até escolher, grava com o recorte da tela', async () => {
    getStudies.mockResolvedValue([
      { id: 'e1', name: 'Garden', organization_id: 'org-1' },
      { id: 'e2', name: 'Alameda', organization_id: 'org-1' },
    ]);
    await abrir('Site imobiliariasulminas.com.br');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar ao estudo…' }));

    const destino = await screen.findByLabelText('Estudo de destino');
    expect(getStudies).toHaveBeenCalledWith('org-1');
    expect(within(destino).getAllByRole('option').map(o => o.textContent)).toEqual(['Escolha o estudo…', 'Alameda', 'Garden']);
    expect(screen.getByText('Recorte: Cambuí (cidade toda) · Apartamento · todos os padrões · imobiliariasulminas.com.br · 6 anúncios')).toBeTruthy();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Enviar Indicadores do mercado' }));
    const enviar = screen.getByRole('button', { name: 'Enviar 1 leitura' });
    expect((enviar as HTMLButtonElement).disabled).toBe(true);
    expect(enviar.parentElement!.getAttribute('title')).toBe('Escolha o estudo de destino.');

    fireEvent.change(destino, { target: { value: 'e1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar 1 leitura' }));
    await waitFor(() => expect(salvarLeituras).toHaveBeenCalledTimes(1));
    expect(salvarLeituras).toHaveBeenCalledWith('e1', [expect.objectContaining({
      leitura: 'indicadores',
      n_anuncios: 6,
      recorte: expect.objectContaining({ praca: { id: 'c1', nome: 'Cambuí' }, bairro: null, tipo: 'Apartamento', fonte: 'Site imobiliariasulminas.com.br' }),
    })], EU);
    expect(await screen.findByText('1 leitura enviada ao estudo «Garden» (Premissas › Mercado).')).toBeTruthy();
    await waitFor(() => expect(screen.queryByLabelText('Estudo de destino')).toBeNull());
  });

  it('pelo ícone do card: já vem marcado e leva o cruzamento como está na tela; estudo único já vem escolhido', async () => {
    getStudies.mockResolvedValue([{ id: 'e1', name: 'Garden', organization_id: 'org-1' }]);
    await abrir();
    fireEvent.change(screen.getByLabelText('Bairro'), { target: { value: 'b1' } });
    fireEvent.change(screen.getByLabelText('Linhas do cruzamento'), { target: { value: 'dormitorios' } });
    fireEvent.click(iconeDoCard('Cruzamentos'));

    const caixa = await screen.findByRole('checkbox', { name: 'Enviar Cruzamento' });
    expect((caixa as HTMLInputElement).checked).toBe(true);
    await waitFor(() => expect((screen.getByLabelText('Estudo de destino') as HTMLSelectElement).value).toBe('e1'));
    fireEvent.click(screen.getByRole('button', { name: 'Enviar 1 leitura' }));
    await waitFor(() => expect(salvarLeituras).toHaveBeenCalledTimes(1));
    const [, [linha]] = salvarLeituras.mock.calls[0] as [string, { recorte: Record<string, unknown>; titulo: string }[]];
    expect(linha.recorte).toMatchObject({ bairro: { id: 'b1', nome: 'Centro' }, cruzamento: { linha: 'dormitorios', coluna: 'padrao', medida: 'm2' } });
    expect(linha.titulo).toMatch(/por dormitórios × padrão/);
  });

  it('em "Todas as organizações": lista os estudos de todas, com a org; o só-leitura fica desligado e diz por quê', async () => {
    useStore.setState({ activeOrganizationId: null } as never);
    getStudies.mockResolvedValue([
      { id: 'e1', name: 'Garden', organization_id: 'org-1' },
      { id: 'e2', name: 'Vila', organization_id: 'org-2' },
    ]);
    await abrir();
    fireEvent.click(iconeDoCard('Faixas de preço'));

    const destino = await screen.findByLabelText('Estudo de destino');
    expect(getStudies).toHaveBeenCalledWith(undefined);
    const vila = within(destino).getByRole('option', { name: 'Vila · Org Dois (só leitura)' }) as HTMLOptionElement;
    expect(vila.disabled).toBe(true);
    expect((within(destino).getByRole('option', { name: 'Garden · Org Um' }) as HTMLOptionElement).disabled).toBe(false);
    expect(screen.getByText(/1 estudo está só para leitura: Seu usuário não tem permissão/)).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: 'Enviar Faixas de preço' }) as HTMLInputElement).checked).toBe(true);
  });
});
