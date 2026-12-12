// @vitest-environment jsdom
/**
 * Portal do Síndico no celular — F1 (casca) e F2 (listas do dia a dia) (docs/planos/2026-11-29-portal-sindico-celular.md).
 *
 * O que fica travado:
 *  1. a barra do celular tem as 4 abas da decisão do usuário + "Mais", nessa ordem;
 *  2. o "Mais" abre as outras 5 e, com uma delas aberta, a barra mostra o nome dela;
 *  3. o cabeçalho do celular diz a seção aberta e o condomínio;
 *  4. a folha de conta mostra quem é e só oferece "Sair" quando há login por e-mail;
 *  5. a prévia ("Ver no celular") reserva a faixa do entalhe; o aparelho usa a área segura.
 *  6. F2: Chamados e Unidades viram lista no celular, com as ações e o contato à vista.
 *  7. F3: as 8 sub-abas do Financeiro viram um seletor; contas a pagar viram lista, e o
 *     motivo das ações desligadas vai ESCRITO (no toque o title não aparece).
 * O botão "Ver no celular" do Portal do Condomínio se confere no navegador (F5).
 * (O jsdom não aplica CSS: o `md:hidden` está no DOM, e é por ele que se testa.)
 */
import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const getDados = vi.fn();
vi.mock('../../services/sindicoPortalService', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../services/sindicoPortalService')>()),
    sindicoPortalService: {
        getDados: (...a: unknown[]) => getDados(...a),
        abrirDocumento: vi.fn(),
        comprovantesDoRateio: vi.fn(),
        getFinanceiro: vi.fn().mockResolvedValue({ competencia: '2026-12-01', hoje: '2026-12-11', condominios: [], titulos: [] }),
        documentosDosTitulos: vi.fn().mockResolvedValue({}),
    },
}));

import SindicoPortal from '../../components/sindico/SindicoPortal';
import TabelaTitulosDoSindico from '../../components/sindico/TabelaTitulosDoSindico';
import type { TituloDoCondominio } from '../../utils/financeiroDoSindico';
import { ConfirmProvider } from '../../components/ui/confirm';

const payload = {
    ok: true,
    sindico: { clientId: 's1', nome: 'Maria Síndica', email: 'maria@x.com' },
    condominios: [{ id: 'c1', codigo: '010', nome: '010 - Galeria Altavista', cnpj: null, razaoSocial: null, cidade: 'Uberaba', mandatoInicio: null, mandatoFim: null }],
    unidades: [], avisos: [], documentos: [], manutencao: [], ordens: [], ativos: [], rateios: [], chamados: [],
};

const barra = () => within(screen.getByRole('navigation', { name: 'Seções do portal' }));
const abrir = async (props: React.ComponentProps<typeof SindicoPortal>) => {
    render(<ConfirmProvider><SindicoPortal {...props} /></ConfirmProvider>);
    await screen.findByRole('button', { name: 'Minha conta' });
};

describe('Portal do Síndico no celular', () => {
    beforeEach(() => {
        getDados.mockReset(); localStorage.clear();
        getDados.mockResolvedValue(payload);
    });

    it('1. barra: Visão geral, Financeiro, Chamados, Avisos e Mais — e não as 9 numa faixa', async () => {
        await abrir({ token: 'tok' });
        const botoes = barra().getAllByRole('button').map(b => b.textContent);
        expect(botoes).toEqual(['Visão geral', 'Financeiro', 'Chamados', 'Avisos', 'Mais']);
        expect(barra().getByRole('button', { name: 'Visão geral' }).getAttribute('aria-current')).toBe('page');
    });

    it('2. "Mais" abre as outras 5; a aba aberta dali dá nome ao botão', async () => {
        await abrir({ token: 'tok' });
        fireEvent.click(barra().getByRole('button', { name: 'Mais' }));
        const folha = within(screen.getByRole('dialog', { name: 'Mais seções' }));
        expect(folha.getAllByRole('button').map(b => b.textContent))
            .toEqual(['Unidades', 'Assembleias', 'Documentos', 'Manutenção', 'Equipamentos']);
        fireEvent.click(folha.getByRole('button', { name: 'Unidades' }));
        expect(screen.queryByRole('dialog', { name: 'Mais seções' })).toBeNull();
        const noLugarDoMais = barra().getByRole('button', { name: 'Unidades' });
        expect(noLugarDoMais.getAttribute('aria-current')).toBe('page');
        expect(barra().queryByRole('button', { name: 'Mais' })).toBeNull();
    });

    it('3. cabeçalho do celular: seção aberta e o condomínio', async () => {
        await abrir({ token: 'tok' });
        const cabecalho = screen.getByRole('button', { name: 'Minha conta' }).closest('header')!;
        expect(within(cabecalho).getByRole('heading', { name: 'Visão geral' })).toBeTruthy();
        expect(within(cabecalho).getByText('010 - Galeria Altavista')).toBeTruthy();
        fireEvent.click(barra().getByRole('button', { name: 'Chamados' }));
        expect(within(cabecalho).getByRole('heading', { name: 'Chamados' })).toBeTruthy();
    });

    it('4. folha de conta: nome, e-mail; "Sair" só com login por e-mail', async () => {
        const sair = vi.fn();
        await abrir({ token: 'tok', onLogout: sair });
        fireEvent.click(screen.getByRole('button', { name: 'Minha conta' }));
        const folha = within(screen.getByRole('dialog', { name: 'Minha conta' }));
        expect(folha.getByText('Maria Síndica')).toBeTruthy();
        expect(folha.getByText('maria@x.com')).toBeTruthy();
        fireEvent.click(folha.getByRole('button', { name: /Sair/ }));
        expect(sair).toHaveBeenCalled();
    });

    it('4b. pelo link, sem login por e-mail, a folha de conta não oferece "Sair"', async () => {
        await abrir({ token: 'tok' });
        fireEvent.click(screen.getByRole('button', { name: 'Minha conta' }));
        expect(within(screen.getByRole('dialog', { name: 'Minha conta' })).queryByRole('button', { name: /Sair/ })).toBeNull();
    });

    it('5. prévia reserva o entalhe; o aparelho usa a área segura', async () => {
        const { unmount } = render(<ConfirmProvider><SindicoPortal clientId="s1" comoAdministradora previa /></ConfirmProvider>);
        const naPrevia = (await screen.findByRole('button', { name: 'Minha conta' })).closest('header')!;
        expect(naPrevia.className).toContain('pt-7');
        expect(screen.getByText(/como administradora: o que gravar aqui vale/)).toBeTruthy();
        unmount();
        await abrir({ token: 'tok' });
        const noAparelho = screen.getByRole('button', { name: 'Minha conta' }).closest('header')!;
        expect(noAparelho.className).toContain('safe-area-inset-top');
    });

    it('6. F2: Chamados no celular — um por linha, com "Responder" e a situação', async () => {
        getDados.mockResolvedValue({ ...payload, chamados: [{
            id: 'ch1', titulo: 'Vazamento', descricao: null, categoria: 'Hidráulica', prioridade: 'Alta', status: 'Aberto',
            abertoEm: '2026-10-01', resolvidoEm: null, notaDaEquipe: null, unitId: 'u1', unidade: 'Sala - 201', torre: null,
            morador: 'João Inquilino', moradorEmail: null, moradorTelefone: null, condominioId: 'c1', condominioNome: '010', eventos: [],
        }] });
        await abrir({ token: 'tok' });
        fireEvent.click(barra().getByRole('button', { name: 'Chamados' }));
        const lista = within(await screen.findByRole('list', { name: 'Chamados' }));
        expect(lista.getByText('Vazamento')).toBeTruthy();
        expect(lista.getByText(/Hidráulica · prioridade Alta/)).toBeTruthy();
        expect(lista.getByText('Aberto')).toBeTruthy();
        fireEvent.click(lista.getByRole('button', { name: 'Responder' }));
        expect(await screen.findByLabelText('Resposta ao morador')).toBeTruthy();
    });

    it('6b. F2: Unidades no celular — ocupante com contato e a situação da cota', async () => {
        getDados.mockResolvedValue({ ...payload, unidades: [{
            unitId: 'u1', unidade: 'Sala - 201', torre: 'Torre Única', pavimento: 2, tipologia: 'Sala',
            areaPrivativa: 17, fracaoIdeal: null, fracaoOrigem: null, papeis: [],
            condominioId: 'c1', condominioCode: '010', condominioNome: '010 - Galeria Altavista', condominioCnpj: null,
            ocupacoes: [{ papel: 'INQUILINO', nome: 'João Inquilino', clientId: 'p1', email: 'joao@x.com', telefone: '34 9999-0000', desde: null }],
        }] });
        await abrir({ token: 'tok' });
        fireEvent.click(barra().getByRole('button', { name: 'Mais' }));
        fireEvent.click(within(screen.getByRole('dialog', { name: 'Mais seções' })).getByRole('button', { name: 'Unidades' }));
        const lista = within(await screen.findByRole('list', { name: 'Unidades de 010 - Galeria Altavista' }));
        expect(lista.getByText('Sala - 201')).toBeTruthy();
        expect(lista.getByText('joao@x.com').closest('a')!.getAttribute('href')).toBe('mailto:joao@x.com');
        expect(lista.getByText('Sem rateio fechado')).toBeTruthy();
    });

    it('7. F3: as 8 sub-abas do Financeiro viram um seletor no celular', async () => {
        await abrir({ token: 'tok' });
        fireEvent.click(barra().getByRole('button', { name: 'Financeiro' }));
        const seletor = await screen.findByLabelText('Seção do financeiro') as HTMLSelectElement;
        expect(seletor.closest('label')!.className).toContain('md:hidden');
        expect(seletor.options).toHaveLength(8);
        fireEvent.change(seletor, { target: { value: 'pagar' } });
        expect((screen.getByLabelText('Seção do financeiro') as HTMLSelectElement).value).toBe('pagar');
    });

    it('7b. F3: contas a pagar em lista; motivo geral uma vez no topo, o da linha na linha', async () => {
        const base = {
            condominioId: 'c1', direcao: 'DEBIT', supplierId: null, competencia: '2026-10-01', status: 'PENDING',
            businessStatus: 'PREVISTO', approvalStatus: 'APROVADO', pagoEm: null, formaPagamento: null, contaId: null,
            centroId: null, categoriaId: null, categoria: null, planoId: null, lancadoPeloSindico: false, travaAsaas: null,
        };
        const titulos = [
            { ...base, id: 'k1', origem: 'CONTRACT_RECURRING', descricao: 'Portaria terceirizada', credor: 'Vigia SA', vencimento: '2026-10-10', valor: 1200 },
            { ...base, id: 'm1', origem: 'MANUAL', descricao: 'Lâmpadas', credor: 'Loja X', vencimento: '2026-10-15', valor: 80 },
        ] as unknown as TituloDoCondominio[];
        const props = {
            tipo: 'pagar' as const, titulos, hoje: '2026-10-24', competenciaRotulo: 'outubro de 2026', documentos: {},
            nomeDoCondominio: new Map([['c1', '010']]), abrindoDocumento: null, onAbrirDocumento: vi.fn(),
        };
        const acoes = { onBaixar: vi.fn(), onDesfazer: vi.fn(), onEditar: vi.fn(), onCancelar: vi.fn() };
        const { unmount } = render(<TabelaTitulosDoSindico {...props} acoes={{ ...acoes, motivoDoCondominio: () => 'Entre com seu login.' }} />);
        let lista = within(screen.getByRole('list', { name: 'Contas a pagar' }));
        expect(lista.getByText('Portaria terceirizada')).toBeTruthy();
        expect(lista.getAllByRole('button', { name: 'Pagar' }).every(b => (b as HTMLButtonElement).disabled)).toBe(true);
        expect(screen.getAllByText('Entre com seu login.')).toHaveLength(1);
        unmount();
        render(<TabelaTitulosDoSindico {...props} acoes={{ ...acoes, motivoDoCondominio: () => null }} />);
        lista = within(screen.getByRole('list', { name: 'Contas a pagar' }));
        expect(lista.getByText('Este título vem de um contrato: corrija o contrato com a administradora.')).toBeTruthy();
        fireEvent.click(lista.getAllByRole('button', { name: 'Pagar' })[0]);
        expect(acoes.onBaixar).toHaveBeenCalledWith(titulos[0]);
    });
});
