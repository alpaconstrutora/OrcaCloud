// @vitest-environment jsdom
/**
 * Portal do Cliente — entradas da central de ajuda e do tour.
 * 14/10/2026, docs/planos/2026-10-14-ajuda-tour-portal-cliente.md
 *
 * O que trava (o mesmo do Fornecedor, SupplierPortalAjuda.test.tsx):
 *   1. LINK: botão "?" no header e item "Ajuda" no menu da conta abrem o painel
 *      (era um toast "Dúvidas? Fale com a construtora…");
 *   2. a ajuda lê a casca do token (client_portal_help_get) e só mostra as
 *      seções das abas liberadas;
 *   3. no celular a barra inferior tem "Mais" SEMPRE, com "Ajuda" dentro;
 *   4. o link real chega com portalToken E isPreview (App.tsx) e mesmo assim
 *      não é prévia — a prévia do gestor (isPreview sem token) não abre nada;
 *   5. cliente LOGADO (sem a casca do link) também tem o "?".
 *   6. o mesmo vale para ASSINAR: no link real o cartão não é "Prévia do portal"
 *      (22/11/2026 — o cliente via "só o cliente assina" e não conseguia assinar).
 */
import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

const getByToken = vi.fn();
const getMine = vi.fn(async () => ({ orgs: [], help: null }));
vi.mock('../../services/portalHelpService', () => ({
  portalHelpService: {
    getByToken: (...a: unknown[]) => getByToken(...a),
    getMine: (...a: unknown[]) => getMine(...a),
    markTour: vi.fn(async () => undefined),
  },
}));

// Serviço "qualquer método devolve lista vazia" — o portal só precisa montar.
// (vi.hoisted: as fábricas de vi.mock sobem para o topo do arquivo)
const { servicoVazio } = vi.hoisted(() => ({
  servicoVazio: () => new Proxy({}, {
    get: (_alvo, nome) => (nome === 'then' ? undefined : vi.fn(async () => [])),
  }),
}));
vi.mock('../../lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn(), auth: { getSession: vi.fn(async () => ({ data: { session: null } })) } } }));
vi.mock('../../services/clientService', () => ({ clientService: servicoVazio() }));
vi.mock('../../services/clientRequestsService', () => ({ clientRequestsService: servicoVazio() }));
vi.mock('../../services/clientMessagesService', () => ({ clientMessagesService: servicoVazio() }));
vi.mock('../../services/exportService', () => ({ exportService: servicoVazio() }));
vi.mock('../../services/financialReceiptService', () => ({ financialReceiptService: servicoVazio() }));
vi.mock('../../services/commercialFinanceService', () => ({ commercialFinanceService: servicoVazio() }));
vi.mock('../../services/contractService', () => ({ contractService: servicoVazio() }));
vi.mock('../../services/documentService', () => ({ documentService: servicoVazio() }));
vi.mock('../../services/projectService', () => ({ projectService: servicoVazio() }));
vi.mock('../../services/orderService', () => ({ orderService: servicoVazio() }));
vi.mock('../../services/clientPortalService', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../services/clientPortalService')>();
  const vazio = servicoVazio() as Record<string, unknown>;
  return {
    ...original,
    // A aba Condomínio precisa do formato do payload (não de []) para montar.
    clientPortalService: new Proxy(vazio, {
      get: (alvo, nome) => (typeof nome === 'string' && nome.startsWith('getCondominio')
        ? async () => original.CONDOMINIO_VAZIO
        : (alvo as Record<string | symbol, unknown>)[nome]),
    }),
  };
});
vi.mock('../../components/ProjectGallery', () => ({ default: () => null }));
vi.mock('../../components/FinishSelection', () => ({ default: () => null }));
vi.mock('../../components/ClientList', () => ({ default: () => null }));
vi.mock('../../components/AIInsightCard', () => ({ default: () => null }));
vi.mock('../../components/MobilePreviewFrame', () => ({ default: () => null }));
// Mídia do diário é assinada na leitura (bucket privado) — aqui só importa a contagem.
vi.mock('../../hooks/useDiaryMediaUrls', () => ({ useDiaryMediaUrls: () => ({}) }));
vi.mock('../../components/client/ClientPortalLinkModal', () => ({ default: () => null }));
vi.mock('../../components/client/portal/ClientPortalMyData', () => ({ default: () => null }));
// Cartão de assinar: só interessa se o portal o deixa assinar (somenteLeitura).
const assinarProps = vi.fn();
vi.mock('../../components/assinatura/DocumentosParaAssinar', () => ({
  DocumentosParaAssinar: (p: { somenteLeitura?: boolean }) => { assinarProps(p); return null; },
}));

import { ClientArea } from '../../components/ClientArea';
import { ConfirmProvider } from '../../components/ui/confirm';
import type { BudgetEntry, Client, DiaryEntry, ProjectSettings } from '../../types';

const SETTINGS = { name: '', location: '', standard: '', cubRate: 0, area: 0, bdi: 0, ls: 0, database: '', referenceMonth: '', socialChargesMode: '', wbs: [] } as unknown as ProjectSettings;

function montar(tabs: string[], extra: { isPreview?: boolean; portalToken?: string; profile?: { group: string; role: string }; category?: string;
  settings?: ProjectSettings; budget?: BudgetEntry[]; diaryEntries?: DiaryEntry[] } = { portalToken: 'tok-cli', isPreview: true }) {
  const cliente = { id: 'cli1', name: 'Maria Souza', email: 'maria@x.com', portalTabs: tabs, category: extra.category, diaryEntries: extra.diaryEntries } as unknown as Client;
  render(
    <ConfirmProvider>
      <ClientArea settings={extra.settings ?? SETTINGS} budget={extra.budget ?? []} profile={extra.profile ?? { group: 'CLIENTE', role: '' }} clientProfile={cliente}
        organizationId="org1" portalToken={extra.portalToken} isPreview={extra.isPreview} onClientSelect={() => {}} />
    </ConfirmProvider>,
  );
}

const barra = () => document.querySelector('.md\\:hidden.fixed.bottom-0') as HTMLElement;
// o Sheet aninha dois role=dialog; o painel da ajuda é o que tem o subtítulo
const painelAjuda = async () => (await screen.findByText(/Portal do Cliente · como usar/)).closest('[role="dialog"]') as HTMLElement;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  getByToken.mockResolvedValue({
    org_id: 'org1',
    contact: { name: 'Alpa', email: 'atendimento@alpa.com', phone: null, website: null },
    items: [],
    seen: [{ tour_id: 'geral', status: 'concluido' }],
  });
});

describe('Portal do Cliente › ajuda', () => {
  it('link real (portalToken E isPreview): a ajuda é lida na montagem para decidir o tour — não é prévia do gestor', async () => {
    montar(['dashboard', 'documentos']);
    await waitFor(() => expect(getByToken).toHaveBeenCalledWith('cliente', 'tok-cli'));
  });

  it('prévia do gestor (isPreview sem token): nada abre nem é lido sozinho', async () => {
    montar(['dashboard', 'documentos'], { isPreview: true });
    await new Promise(r => setTimeout(r, 100));
    expect(getMine).not.toHaveBeenCalled();
    expect(getByToken).not.toHaveBeenCalled();
  });

  it('link real (portalToken E isPreview): o cliente ASSINA — o cartão não vem como prévia do gestor', async () => {
    montar(['dashboard', 'contratos']);
    await waitFor(() => expect(assinarProps).toHaveBeenCalled());
    expect(assinarProps.mock.calls.every(([p]) => p.somenteLeitura === false)).toBe(true);
  });

  it('botão "?" do header abre a central, só com as seções liberadas e o contato da construtora', async () => {
    const user = userEvent.setup();
    montar(['dashboard', 'financeiro']);
    // jsdom não aplica CSS: o "?" do cabeçalho do computador e o do celular estão os dois no DOM.
    const botoes = await screen.findAllByRole('button', { name: 'Abrir a ajuda do portal' });
    expect(botoes).toHaveLength(2);
    await user.click(botoes[0]);
    const painel = await painelAjuda();
    await within(painel).findByRole('button', { name: 'Financeiro' });
    expect(within(painel).getByRole('button', { name: 'Geral' })).toBeInTheDocument();
    expect(within(painel).queryByRole('button', { name: 'Manutenção' })).not.toBeInTheDocument();
    expect(within(painel).getByRole('heading', { name: 'Falar com Alpa' })).toBeInTheDocument();
  });

  it('o item do menu da conta chama-se "Ajuda" e abre o painel (não há mais toast)', async () => {
    const user = userEvent.setup();
    montar(['dashboard', 'documentos']);
    await user.click(await screen.findByRole('button', { name: /\(CLIENTE\)/ }));
    expect(screen.queryByRole('menuitem', { name: 'Ajuda e comandos' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Ajuda' }));
    expect(await painelAjuda()).toBeInTheDocument();
    expect(screen.queryByText(/Fale com a construtora responsável/)).not.toBeInTheDocument();
  });

  // Régua comum dos portais (utils/barraDoCelular.ts), plano 2026-11-29-portal-cliente-celular F1.3:
  // até 5 abas, todas na barra e sem "Mais"; a Ajuda do link mora no cabeçalho do celular.
  it('celular: com 5 abas todas cabem na barra, na ordem do celular, sem "Mais"', async () => {
    montar(['dashboard', 'obra', 'documentos', 'financeiro', 'manutencao']);
    const b = await screen.findByRole('navigation', { name: 'Seções do portal' });
    expect(within(b).getAllByRole('button').map(x => x.textContent?.trim())).toEqual(['Início', 'Financeiro', 'Obra', 'Documentos', 'Manutenção']);
    expect(within(b).getByRole('button', { name: 'Início' })).toHaveAttribute('aria-current', 'page');
  });

  it('celular: com 6 abas a barra tem 4 + "Mais", e a folha traz as outras 2 (sem a Ajuda, que está no cabeçalho)', async () => {
    const user = userEvent.setup();
    montar(['dashboard', 'obra', 'documentos', 'financeiro', 'manutencao', 'contratos']);
    const b = await screen.findByRole('navigation', { name: 'Seções do portal' });
    expect(within(b).getAllByRole('button').map(x => x.textContent?.trim())).toEqual(['Início', 'Financeiro', 'Obra', 'Documentos', 'Mais']);
    await user.click(within(b).getByRole('button', { name: 'Mais' }));
    const folha = screen.getByRole('dialog', { name: 'Mais seções' });
    expect(within(folha).getAllByRole('button').map(x => x.textContent?.trim())).toEqual(['Contratos', 'Manutenção']);
    await user.click(within(folha).getByRole('button', { name: 'Contratos' }));
    expect(within(b).getByRole('button', { name: 'Mais' })).toHaveAttribute('aria-current', 'page');
  });

  it('celular: com 2 abas não há "Mais" — a Ajuda abre pelo cabeçalho e pela folha de conta', async () => {
    const user = userEvent.setup();
    montar(['dashboard', 'documentos']);
    const b = await screen.findByRole('navigation', { name: 'Seções do portal' });
    expect(within(b).getAllByRole('button').map(x => x.textContent?.trim())).toEqual(['Início', 'Documentos']);
    await user.click(screen.getByRole('button', { name: 'Minha conta' }));
    const conta = screen.getByRole('dialog', { name: 'Minha conta' });
    expect(within(conta).getAllByRole('button').map(x => x.textContent?.trim())).toEqual(['Meus dados', 'Ajuda']);
    await user.click(within(conta).getByRole('button', { name: 'Ajuda' }));
    expect(await painelAjuda()).toBeInTheDocument();
  });

  it('fora da casca do link (cliente logado no app): o "Mais" continua levando à Ajuda', async () => {
    const user = userEvent.setup();
    getMine.mockResolvedValue({ orgs: [{ id: 'org1', name: 'Alpa' }], help: { org_id: 'org1', contact: null, items: [], seen: [{ tour_id: 'geral', status: 'concluido' }] } } as never);
    montar(['dashboard', 'documentos'], {});
    const b = await screen.findByRole('navigation', { name: 'Seções do portal' });
    expect(screen.queryByRole('button', { name: 'Minha conta' })).not.toBeInTheDocument();
    expect(within(b).getAllByRole('button').map(x => x.textContent?.trim())).toEqual(['Início', 'Documentos', 'Mais']);
    await user.click(within(b).getByRole('button', { name: 'Mais' }));
    const folha = screen.getByRole('dialog', { name: 'Mais seções' });
    expect(within(folha).getAllByRole('button').map(x => x.textContent?.trim())).toEqual(['Ajuda']);
  });

  it('cliente logado (sem link): o "?" fica no título e a ajuda é lida pelo e-mail (get_mine), na organização do cliente', async () => {
    const user = userEvent.setup();
    getMine.mockResolvedValue({ orgs: [{ id: 'org1', name: 'Alpa' }], help: { org_id: 'org1', contact: null, items: [], seen: [{ tour_id: 'geral', status: 'concluido' }] } } as never);
    montar(['dashboard', 'documentos'], {});
    await user.click(await screen.findByRole('button', { name: 'Abrir a ajuda do portal' }));
    await waitFor(() => expect(getMine).toHaveBeenCalledWith('cliente', 'org1'));
    expect(getByToken).not.toHaveBeenCalled();
    expect(await painelAjuda()).toBeInTheDocument();
  });
});

// Plano docs/planos/2026-11-29-portal-cliente-grupo-minha-compra.md, passo 5. As 6 abas do caso real.
describe('Portal do Cliente › grupo "Minha compra" (cliente com condomínio)', () => {
  // Documentos primeiro: o portal abre na 1ª liberada, e o UnidadeTab precisa de RPC que este mock não tem.
  const JOSE = ['documentos', 'unidade', 'contratos', 'financeiro', 'manutencao', 'condominio'];
  const link = (category: string) => ({ portalToken: 'tok-cli', isPreview: true, category });
  const menu = () => document.querySelector('aside[data-tour="menu"]') as HTMLElement;

  it('Venda e Condomínio: Contratos, Financeiro e Manutenção da compra ficam dentro de "Minha compra"', async () => {
    const user = userEvent.setup();
    montar(JOSE, link('Venda e Condomínio'));
    await screen.findByRole('navigation', { name: 'Seções do portal' });
    const grupo = within(menu()).getByRole('button', { name: 'Minha compra' });
    // abre na 1ª liberada (Documentos), que não é do grupo: começa fechado
    expect(grupo).toHaveAttribute('aria-expanded', 'false');
    const raiz = Array.from(menu().children).map(el => el.textContent?.trim());
    expect(raiz).toEqual(['Dados da Unidade', 'Documentos', 'Minha compra', expect.stringMatching(/^Condomínio/)]);
    await user.click(grupo);
    const secoes = menu().querySelector('[data-tour="grupo-negocio-secoes"]') as HTMLElement;
    expect(within(secoes).getAllByRole('button').map(b => b.textContent?.trim())).toEqual(['Contratos', 'Financeiro', 'Manutenção']);
    await user.click(within(secoes).getByRole('button', { name: 'Financeiro' }));
    expect(within(secoes).getByRole('button', { name: 'Financeiro' })).toHaveAttribute('aria-current', 'page');
  });

  it('só Vendas (sem condomínio): lista simples, sem o grupo', async () => {
    montar(['dashboard', 'contratos', 'financeiro', 'documentos'], link('Vendas'));
    await screen.findByRole('navigation', { name: 'Seções do portal' });
    expect(within(menu()).queryByRole('button', { name: 'Minha compra' })).not.toBeInTheDocument();
    expect(within(menu()).getByRole('button', { name: 'Financeiro' })).toBeInTheDocument();
  });

  // Plano 2026-12-02-portal-cliente-minha-compra-celular: até então o grupo só aparecia na
  // folha "Mais" — e com 5 abas ou menos não há "Mais", então ele sumia no celular.
  it('celular: "Minha compra" é UM item da barra e as abas dele viram sub-abas no topo', async () => {
    const user = userEvent.setup();
    montar(JOSE, link('Venda e Condomínio'));
    const barra = await screen.findByRole('navigation', { name: 'Seções do portal' });
    // 6 abas, 3 delas no grupo: cabem 4 itens, sem "Mais"
    expect(within(barra).getAllByRole('button').map(b => b.textContent?.trim()))
      .toEqual(['Minha compra', expect.stringMatching(/^Condomínio/), 'Documentos', 'Unidade']);
    await user.click(within(barra).getByRole('button', { name: 'Minha compra' }));
    expect(within(barra).getByRole('button', { name: 'Minha compra' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getAllByRole('heading', { level: 1 }).some(h => h.textContent === 'Minha compra')).toBe(true);
    const subAbas = document.querySelector('.min-h-\\[500px\\] [data-tour="grupo-negocio-secoes"]') as HTMLElement;
    expect(within(subAbas).getAllByRole('button').map(b => b.textContent?.trim())).toEqual(['Contratos', 'Financeiro', 'Manutenção']);
    await user.click(within(subAbas).getByRole('button', { name: 'Manutenção' }));
    expect(await screen.findByRole('button', { name: /Abrir Chamado/ })).toBeInTheDocument();
    // sai do grupo e volta: reabre na última aba do grupo vista
    await user.click(within(barra).getByRole('button', { name: 'Documentos' }));
    await user.click(within(barra).getByRole('button', { name: 'Minha compra' }));
    expect(await screen.findByRole('button', { name: /Abrir Chamado/ })).toBeInTheDocument();
  });

  it('celular com a barra cheia (5 botões): o grupo aparece como "Compra", que cabe em 1/5 da tela', async () => {
    montar(['documentos', 'dashboard', 'unidade', 'contratos', 'financeiro', 'condominio'], link('Venda e Condomínio'));
    const barra = await screen.findByRole('navigation', { name: 'Seções do portal' });
    expect(within(barra).getAllByRole('button').map(b => b.textContent?.trim()))
      .toEqual(['Início', 'Compra', expect.stringMatching(/^Condomínio/), 'Documentos', 'Unidade']);
  });
});

// Plano 2026-12-02-portal-cliente-minha-compra-celular, rodada 2 (11/12/2026): "o celular imita o
// app". No jsdom as duas cópias (md:hidden × hidden md:block) montam juntas — por isso as contagens.
describe('Portal do Cliente › celular com o que o computador mostra (Início e Diário)', () => {
  const link = (category: string) => ({ portalToken: 'tok-cli', isPreview: true, category });
  const OBRA = { ...SETTINGS, id: 'p1', bdi: 0,
    wbs: [{ id: 'g1', name: 'Estrutura', phases: [{ id: 'f1', name: '1.1 Fundação' }] }],
    schedule: { itemSchedules: [{ id: 'b1', startDate: '2099-01-10' }], distributions: [], periods: [] },
  } as unknown as ProjectSettings;
  const ORCAMENTO = [{ id: 'b1', group: 'Estrutura', phase: '1.1 Fundação', quantity: 10, bdi: 0, sinapiItem: { price: 100 } }] as unknown as BudgetEntry[];

  it('Início de compra com orçamento: Total orçado, Distribuição de custos e Próximos eventos também no celular', async () => {
    montar(['dashboard', 'financeiro'], { ...link('Vendas'), settings: OBRA, budget: ORCAMENTO });
    await screen.findByRole('navigation', { name: 'Seções do portal' });
    const celular = document.querySelector('.md\\:hidden [data-tour="dashboard-resumo"]')!.parentElement as HTMLElement;
    expect(within(celular).getByText('Total orçado').nextElementSibling?.textContent).toBe('R$ 1.000,00');
    expect(within(celular).getByText('Distribuição de Custos')).toBeInTheDocument();
    expect(within(celular).getByText('Próximos Eventos')).toBeInTheDocument();
    expect(within(celular).getAllByText('Fundação').length).toBe(2); // legenda da rosca + evento
    // uma fonte só: o computador mostra os mesmos dois blocos
    expect(screen.getAllByText('Distribuição de Custos')).toHaveLength(2);
    expect(screen.getAllByText('Próximos Eventos')).toHaveLength(2);
  });

  it('Início de compra SEM orçamento: o celular não inventa os blocos (mesma condição do computador)', async () => {
    montar(['dashboard', 'financeiro'], link('Vendas'));
    await screen.findByRole('navigation', { name: 'Seções do portal' });
    expect(screen.queryByText('Total orçado')).toBeNull();
    expect(screen.queryByText('Distribuição de Custos')).toBeNull();
  });

  it('Diário: a linha do celular traz temperatura, fotos, vídeos e anexos; impedimento em texto, sem pílula', async () => {
    const user = userEvent.setup();
    montar(['diario', 'financeiro'], { ...link('Vendas'), diaryEntries: [{
      id: 'd1', date: '2026-12-01', weather: 'Ensolarado', description: 'Concretagem da laje', temperature: '28°C',
      images: ['a.jpg', 'b.jpg'], videos: ['v.mp4'], documents: [{ name: 'laudo.pdf', url: 'l.pdf' }], impediments: 'Chuva à tarde',
    }] });
    const barra = await screen.findByRole('navigation', { name: 'Seções do portal' });
    await user.click(within(barra).getByRole('button', { name: /Diário/ }));
    const resumo = await screen.findByText('28°C · 2 fotos · 1 vídeo · 1 anexo');
    expect(resumo).not.toHaveClass('truncate'); // quebra, nunca corta (§4)
    const linha = resumo.closest('.cursor-pointer') as HTMLElement;
    expect(within(linha).getByText('Impedimento')).toHaveClass('text-red-600');
    expect(linha.querySelector('.rounded-full')).toBeNull();
  });
});

describe('Portal do Cliente › aba inicial', () => {
  // 26/11/2026: o condômino com só ['condominio'] abria no `dashboard` (não liberado)
  // e via o painel genérico "Acompanhamento de Obra". 3 clientes reais estavam assim.
  it('cliente só com a aba Condomínio abre no Condomínio, não em "Acompanhamento de Obra"', async () => {
    montar(['condominio']);
    expect(await screen.findByText('Nenhuma unidade de condomínio')).toBeTruthy();
    expect(screen.queryByText('Acompanhamento de Obra')).toBeNull();
  });

  it('cliente com o dashboard liberado continua abrindo nele', async () => {
    montar(['dashboard', 'condominio']);
    expect(await screen.findByText('Acompanhamento de Obra')).toBeTruthy();
    expect(screen.queryByText('Nenhuma unidade de condomínio')).toBeNull();
  });
});

describe('Portal do Cliente › instalar no celular (plano 2026-11-30, parte 3)', () => {
  const TOKEN = '11111111-2222-3333-4444-555555555555';
  const CHAVE = 'orca_portal_cliente_acesso';
  const abrirConta = async (user: ReturnType<typeof userEvent.setup>) => {
    await screen.findByRole('navigation', { name: 'Seções do portal' });
    await user.click(screen.getByRole('button', { name: 'Minha conta' }));
    return screen.getByRole('dialog', { name: 'Minha conta' });
  };
  const comoIphone = () => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1');
  const pedidoDoAndroid = (outcome: 'accepted' | 'dismissed') => {
    const e = new Event('beforeinstallprompt') as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
    e.prompt = vi.fn(async () => {});
    e.userChoice = Promise.resolve({ outcome });
    window.dispatchEvent(e);
    return e;
  };
  afterEach(() => vi.restoreAllMocks());

  it('iPhone: mostra os passos do Safari e NÃO grava o link (o ícone guarda o endereço)', async () => {
    comoIphone();
    const user = userEvent.setup();
    montar(['dashboard', 'documentos'], { portalToken: TOKEN, isPreview: true });
    const conta = await abrirConta(user);
    await user.click(within(conta).getByRole('button', { name: 'Instalar no celular' }));
    const passos = screen.getByRole('dialog', { name: 'Instalar no celular' });
    expect(within(passos).getByText('Adicionar à Tela de Início')).toBeInTheDocument();
    expect(localStorage.getItem(CHAVE)).toBeNull();
  });

  it('Android: aceita o pedido → o link fica lembrado e "Esquecer este aparelho" aparece', async () => {
    const user = userEvent.setup();
    const pedido = pedidoDoAndroid('accepted');
    montar(['dashboard', 'documentos'], { portalToken: TOKEN, isPreview: true });
    let conta = await abrirConta(user);
    await user.click(within(conta).getByRole('button', { name: 'Instalar no celular' }));
    expect(pedido.prompt).toHaveBeenCalled();
    await waitFor(() => expect(localStorage.getItem(CHAVE)).toBe(TOKEN));
    conta = await abrirConta(user);
    expect(within(conta).getByRole('button', { name: 'Esquecer este aparelho' })).toBeInTheDocument();
    expect(within(conta).queryByRole('button', { name: 'Instalar no celular' })).toBeNull();
  });

  it('Android: recusa o pedido → nada fica gravado', async () => {
    const user = userEvent.setup();
    pedidoDoAndroid('dismissed');
    montar(['dashboard', 'documentos'], { portalToken: TOKEN, isPreview: true });
    const conta = await abrirConta(user);
    await user.click(within(conta).getByRole('button', { name: 'Instalar no celular' }));
    await waitFor(() => expect(localStorage.getItem(CHAVE)).toBeNull());
  });

  it('"Esquecer este aparelho" apaga o link lembrado', async () => {
    localStorage.setItem(CHAVE, TOKEN);
    const user = userEvent.setup();
    montar(['dashboard', 'documentos'], { portalToken: TOKEN, isPreview: true });
    const conta = await abrirConta(user);
    await user.click(within(conta).getByRole('button', { name: 'Esquecer este aparelho' })).catch(() => {});
    expect(localStorage.getItem(CHAVE)).toBeNull();
  });

  it('prévia do gestor (sem token): nenhum "Instalar no celular", mesmo no iPhone', async () => {
    comoIphone();
    const user = userEvent.setup();
    montar(['dashboard', 'documentos'], { isPreview: true, profile: { group: 'ADMIN', role: 'admin' } });
    await screen.findByRole('navigation', { name: 'Seções do portal' });
    await user.click(screen.getByRole('button', { name: 'Minha conta' }));
    expect(within(screen.getByRole('dialog', { name: 'Minha conta' })).queryByRole('button', { name: 'Instalar no celular' })).toBeNull();
    expect(localStorage.getItem(CHAVE)).toBeNull();
  });
});
