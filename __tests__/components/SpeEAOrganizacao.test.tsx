// @vitest-environment jsdom
/**
 * Plano docs/planos/2026-11-30-spe-e-a-organizacao-do-empreendimento.md (itens 2 a 4): a SPE é a Organização do
 * Empreendimento. Pedido do usuário (30/11/2026): "Em empreendimento > visão geral > formulario Organização: define
 * qual é a SPE. Essa é a fonte. estudo e oportunidade deve puxar essa informacao". As três telas só leem.
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const ORG = { id: 'org', name: 'Construção do Edifício Garden Cambuhy SPE', cnpj: '60.897.254/0001-86', address: {} };

// Qualquer consulta direta devolve vazio (a ficha lê empresas e obras da organização).
const vazio = (): unknown => new Proxy(Object.assign(() => {}, { then: (r: (v: unknown) => void) => r({ data: [], error: null }) }), { get: (t, k) => (k === 'then' ? (t as { then: unknown }).then : vazio), apply: () => vazio() });
vi.mock('../../lib/supabase', () => ({ supabase: { from: () => vazio(), rpc: () => vazio(), functions: { invoke: vi.fn() } } }));
vi.mock('../../hooks/useOrgContext', async (orig) => ({
    ...(await orig<typeof import('../../hooks/useOrgContext')>()),
    useWritableOrganizations: () => [ORG],
}));
const imovib = vi.hoisted(() => ({
    getStudies: vi.fn(), listarVersoes: vi.fn(), updateStudy: vi.fn(), listarEmpreendimentosParaVincular: vi.fn(),
}));
vi.mock('../../services/imovibService', () => ({ imovibService: imovib }));
vi.mock('../../services/empreendimentoService', () => ({
    empreendimentoService: new Proxy({}, { get: (_t, k) => (k === 'getById' ? async () => null : async () => []) }),
}));
vi.mock('../../services/empreendimentoTypeService', () => ({ empreendimentoTypeService: { list: vi.fn(async () => []) } }));
vi.mock('../../services/companyService', () => ({ companyService: { list: vi.fn(async () => []), get: vi.fn(async () => null), getIncorporacao: vi.fn(async () => null) } }));
vi.mock('../../services/blueprintService', () => ({ listStudies: vi.fn(async () => []) }));
vi.mock('../../services/storageService', () => ({ storageService: {} }));
vi.mock('../../services/speService', () => ({ speService: { list: vi.fn(async () => [{ id: 'spe', organization_id: 'org', name: ORG.name, cnpj: ORG.cnpj, capital_social: 0 }]) } }));
vi.mock('../../services/investorPortalService', async (orig) => ({
    ...(await orig<typeof import('../../services/investorPortalService')>()),
    investorPortalService: { lidoDoEstudo: vi.fn(async () => ({ local: null, parecer: null, empreendimento: null })) },
}));

import { useStore } from '../../store/useStore';
import EmpreendimentoForm from '../../components/empreendimento/EmpreendimentoForm';
import ImovibPremisesForm from '../../components/ImovibPremisesForm';
import OpportunityForm from '../../components/investor/OpportunityForm';
import { ConfirmProvider } from '../../components/ui/confirm';
import { ToastProvider } from '../../components/ui/toast';
import { ImovibEdicaoProvider } from '../../hooks/useImovibEdicao';
import { baseStudy } from '../fixtures/imovibEstudos';

beforeEach(() => {
    useStore.setState({ organizations: [ORG] } as never);
    imovib.getStudies.mockResolvedValue([]);
    imovib.listarVersoes.mockResolvedValue([]);
    imovib.updateStudy.mockResolvedValue({});
    imovib.listarEmpreendimentosParaVincular.mockResolvedValue([]);
});

describe('a SPE é a Organização', () => {
    it('Empreendimento › Visão geral: a seção SPE mostra a Organização e não se digita', async () => {
        render(
            <ToastProvider><ConfirmProvider>
                <EmpreendimentoForm modo="embutido" organizationId="org" onClose={vi.fn()} onSaved={vi.fn()}
                    editing={{ id: 'e1', organization_id: 'org', name: 'Garden', status: 'EM_OBRAS', spe_nome_fantasia: 'Garden SPE', created_at: '', updated_at: '' } as never} />
            </ConfirmProvider></ToastProvider>,
        );
        const razao = await screen.findByLabelText('Razão social') as HTMLInputElement;
        expect(razao.value).toBe(ORG.name);
        expect(razao.readOnly).toBe(true);
        expect((screen.getByLabelText('CNPJ') as HTMLInputElement).value).toBe(ORG.cnpj);
        expect((screen.getByLabelText('Nome fantasia') as HTMLInputElement).value).toBe('Garden SPE');
        expect(screen.getByText(/Vem da Organização acima/)).toBeTruthy();
    });

    it('Estudo com Empreendimento vinculado: "CNPJ da SPE" só lê e diz que é a Organização', () => {
        render(
            <ToastProvider><ConfirmProvider>
                <ImovibEdicaoProvider value={{ pode: true, motivo: '' }}>
                    <ImovibPremisesForm onDataChanged={vi.fn()} study={{
                        ...baseStudy({ cnpj: ORG.cnpj }), organization_id: 'org', version: '1.0', created_at: '', updated_at: '',
                        estrutura: { origem: 'empreendimento', empreendimento_id: 'e1', empreendimento_nome: '011 - Garden Cambuhy', blueprint_study_id: null, torres: 2, unidades: 38, blocos_fora_do_calculo: [] },
                    } as never} />
                </ImovibEdicaoProvider>
            </ConfirmProvider></ToastProvider>,
        );
        const cnpj = screen.getByLabelText('CNPJ da SPE') as HTMLInputElement;
        expect(cnpj.value).toBe(ORG.cnpj);
        expect(cnpj.readOnly).toBe(true);
        expect(screen.getByText(`SPE: ${ORG.name} — a Organização do Empreendimento 011 - Garden Cambuhy. O CNPJ se edita em Minha Organização › Organização.`)).toBeTruthy();
    });

    it('Estudo sem Empreendimento: o CNPJ continua digitado', () => {
        render(
            <ToastProvider><ConfirmProvider>
                <ImovibEdicaoProvider value={{ pode: true, motivo: '' }}>
                    <ImovibPremisesForm onDataChanged={vi.fn()} study={{ ...baseStudy(), organization_id: 'org', version: '1.0', created_at: '', updated_at: '' } as never} />
                </ImovibEdicaoProvider>
            </ConfirmProvider></ToastProvider>,
        );
        expect(screen.queryByLabelText('CNPJ da SPE')).toBeNull(); // o campo digitado não tem id (renderInput)
        expect(screen.getByPlaceholderText('Ex: 00.000.000/0001-00')).toBeTruthy();
    });

    it('Oportunidade: "SPE da captação" é a da Organização, sem escolha', async () => {
        render(<OpportunityForm initial={{ title: 'Garden' }} organizationId="org" onSave={vi.fn()} onClose={vi.fn()} />);
        const spe = screen.getByLabelText('SPE da captação') as HTMLInputElement;
        await waitFor(() => expect(spe.value).toBe(ORG.name));
        expect(spe.readOnly).toBe(true);
        expect(spe.tagName).toBe('INPUT');
        expect(screen.getByText(/A SPE é a Organização do Empreendimento/)).toBeTruthy();
    });
});
