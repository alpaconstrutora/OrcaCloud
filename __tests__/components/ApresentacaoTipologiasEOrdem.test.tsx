// @vitest-environment jsdom
/**
 * Ajustes do usuário na Apresentação (30/11/2026): tipologias do EMPREENDIMENTO (a versão do Garden, de 16/11, não tinha
 * as da Torre B), sem aviso de risco, simulador nem Localização e quem constrói, a obra ao vivo na aba Acompanhamento e
 * as imagens no fim — com as tipologias em painel lateral, na imagem de cada uma.
 */
import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const svc = vi.hoisted(() => ({
    versaoToken: vi.fn(), obraToken: vi.fn(), acompToken: vi.fn(),
    versaoSessao: vi.fn(), vista: vi.fn(), interesses: vi.fn(), estudo: vi.fn(), unidades: vi.fn(),
}));
vi.mock('../../services/investorPortalTokenService', () => ({
    investorPortalTokenService: {
        getVersaoPublicadaByToken: svc.versaoToken, getObraDaOportunidadeByToken: svc.obraToken,
        getAcompanhamentoByToken: svc.acompToken, submitInterestByToken: vi.fn(),
    },
}));
vi.mock('../../services/imovibService', () => ({ imovibService: { versaoPublicada: svc.versaoSessao, getStudyById: svc.estudo } }));
vi.mock('../../services/investorPortalService', async (orig) => ({
    ...(await orig<typeof import('../../services/investorPortalService')>()),
    investorPortalService: { vistaDoGestor: svc.vista, listInterests: svc.interesses, unidadesDoEmpreendimento: svc.unidades },
}));
vi.mock('../../services/opportunityDocumentsService', async (orig) => ({
    ...(await orig<typeof import('../../services/opportunityDocumentsService')>()),
    opportunityDocumentsService: { listar: () => Promise.resolve([]), listByToken: () => Promise.resolve([]) },
}));
vi.mock('../../lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as never;

import PortalOportunidadeDetalhe, { type AbaDoDetalhe } from '../../components/investor/portal/PortalOportunidadeDetalhe';
import { slidesDoCarrossel } from '../../components/investor/ApresentacaoDaOportunidade';
import { baseStudy } from '../fixtures/imovibEstudos';

const OBRA = { nome: 'Obra Garden', avanco: 42, fase: 'Estrutura', marcos: [{ nome: 'Fundação', previsto: '2026-01-10', concluido: '2026-02-01', status: 'completed' }] };
// A versão congelada: só "Tipo 1" — o empreendimento tem mais.
const estudo = { ...baseStudy(), blocks: [{ units: [{ name: 'Tipo 1', private_area: 81, quantity: 4, pavimentos: 1, is_vendavel: true }] }] };
const vp = {
    study: estudo as never, cenarios: [], relatorio: {}, calculo: null,
    versao: { id: 'v1', label: 'Conferência', created_at: '2026-11-16T03:00:00Z' },
    organizacao: { name: 'SPE', logo_url: null },
};
const base = {
    id: 'op1', organization_id: 'spe', title: 'Garden 01', status: 'captacao', is_published: true, imovib_study_id: 'e1', imovib_version_id: 'v1',
    fotos: [{ url: 'https://x/1.jpg', legenda: 'Fachada' }, { url: 'https://x/2.jpg', legenda: 'Planta — Tipo 1', tipologia: 'Tipo 1' }],
    local: { cidade: 'Cambuí', uf: 'MG', obra_id: 'p1', empreendimento_id: 'emp1', endereco: 'Rua A, 10' },
};

beforeEach(() => {
    Object.values(svc).forEach(f => f.mockReset());
    svc.versaoToken.mockResolvedValue(vp);
    svc.versaoSessao.mockResolvedValue(vp);
    svc.obraToken.mockResolvedValue(OBRA);
    svc.acompToken.mockResolvedValue(null);
    svc.vista.mockResolvedValue({ obra: OBRA, acompanhamento: null });
    svc.interesses.mockResolvedValue([]);
    svc.estudo.mockResolvedValue(null);
    svc.unidades.mockResolvedValue([
        { typology: 'Tipo 1', private_area: 81 }, { typology: 'Tipo 10', private_area: 104 }, { typology: 'Tipo 10', private_area: 104 },
    ]);
});

type PropsDoDetalhe = React.ComponentProps<typeof PortalOportunidadeDetalhe>;
const Detalhe: React.FC<Partial<PropsDoDetalhe>> = (p) => {
    const [aba, setAba] = React.useState<AbaDoDetalhe>('apresentacao');
    return <PortalOportunidadeDetalhe opportunity={base as never} aba={aba} onAba={setAba} onVoltar={() => {}} {...p} />;
};

const imagens = () => screen.findByRole('region', { name: 'Imagens do empreendimento' });
/** O cartão do carrossel que leva o painel da tipologia. */
const cartaoDa = (regiao: HTMLElement, tipologia: string) => within(regiao).getByRole('group', { name: `Tipologia ${tipologia}` }).closest('[role="listitem"]') as HTMLElement;

describe('tipologias no carrossel (puro)', () => {
    const T = [
        { tipologia: 'Tipo 1', areaPrivativa: 81, unidades: 3 },
        { tipologia: 'Tipo 1', areaPrivativa: 85, unidades: 1 },
        { tipologia: 'Tipo 2', areaPrivativa: 90, unidades: 2 },
    ];
    it('a imagem da tipologia leva o painel dela; a tipologia sem imagem entra no fim, só com o painel', () => {
        const s = slidesDoCarrossel([
            { url: 'a', legenda: 'Fachada' },
            { url: 'b', legenda: 'Planta — Tipo 1', tipologia: ' TIPO 1 ' },
        ], T);
        expect(s.map(x => [x.foto?.url ?? null, x.fotoIdx, x.tipologia?.nome ?? null])).toEqual([
            ['a', 0, null], ['b', 1, 'Tipo 1'], [null, null, 'Tipo 2'],
        ]);
        expect(s[1].tipologia!.linhas.map(l => l.areaPrivativa)).toEqual([81, 85]);
    });
    it('sem tipologias, as imagens como eram; sem nada, vazio', () => {
        expect(slidesDoCarrossel([{ url: 'a', legenda: null }], null)).toEqual([{ foto: { url: 'a', legenda: null }, fotoIdx: 0, tipologia: null }]);
        expect(slidesDoCarrossel(null, [])).toEqual([]);
    });
});

describe('tipologias do empreendimento', () => {
    it('pelo link: as que a vitrine traz do empreendimento (não as da versão), no carrossel', async () => {
        const op = { ...base, unidades_do_empreendimento: [{ typology: 'Tipo 1', private_area: '81', unidades: 3 }, { typology: 'Tipo 10', private_area: '104', unidades: 1 }] };
        render(<Detalhe opportunity={op as never} portalToken="tok" />);
        const r = await imagens();
        // Tipo 1 tem planta: o painel fica ao lado dela.
        const tipo1 = cartaoDa(r, 'Tipo 1');
        expect(within(tipo1).getByRole('button', { name: 'Ampliar Planta — Tipo 1' })).toBeTruthy();
        expect(within(tipo1).getByText('81 m²')).toBeTruthy();
        expect(within(tipo1).getByText('3 unidades')).toBeTruthy();
        // Tipo 10 não tem imagem: cartão só com o painel.
        const tipo10 = cartaoDa(r, 'Tipo 10');
        expect(within(tipo10).queryByRole('button')).toBeNull();
        expect(within(tipo10).getByText('1 unidade')).toBeTruthy();
        expect(svc.unidades).not.toHaveBeenCalled();
    });

    it('pelo link, sem unidades no empreendimento: cai na versão congelada', async () => {
        render(<Detalhe portalToken="tok" />);
        const r = await imagens();
        await waitFor(() => expect(within(r).getByRole('group', { name: 'Tipologia Tipo 1' })).toBeTruthy());
        expect(within(r).queryByRole('group', { name: 'Tipologia Tipo 10' })).toBeNull();
    });

    it('o gestor lê as unidades do empreendimento', async () => {
        render(<Detalhe gestor={{ onEditar: vi.fn(), onVerInteresses: vi.fn() }} />);
        const r = await imagens();
        await waitFor(() => expect(within(r).getByRole('group', { name: 'Tipologia Tipo 10' })).toBeTruthy());
        expect(within(cartaoDa(r, 'Tipo 10')).getByText('2 unidades')).toBeTruthy();
        expect(svc.unidades).toHaveBeenCalledWith('emp1');
    });
});

describe('ordem da apresentação', () => {
    it('imagens por último; sem Tipologias, Localização, aviso de risco, simulador nem obra; a obra está em Acompanhamento', async () => {
        const user = userEvent.setup();
        render(<Detalhe portalToken="tok" />);
        await imagens();
        const regioes = screen.getAllByRole('region').map(r => r.getAttribute('aria-label')).filter(n => n !== 'Garden 01');
        expect(regioes[regioes.length - 1]).toBe('Imagens do empreendimento');
        for (const fora of ['Tipologias', 'Localização e quem constrói', 'Aviso de risco', 'Simulador', 'Obra ao vivo']) expect(regioes).not.toContain(fora);
        await user.click(screen.getByRole('button', { name: 'Acompanhamento' }));
        const obra = await screen.findByRole('region', { name: 'Obra ao vivo' });
        expect(obra.textContent).toMatch(/Fundação/);
    });
});
