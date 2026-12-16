// @vitest-environment jsdom
/**
 * F5b do gerador de escadas (16/12/2026): Mapa Regulatório › Legislação — a casa da legislação (decisão do usuário:
 * "o melhor lugar é na planta inteligente, aba Mapa Regulatório"). Lista cada lei com ONDE vale; a lei transcrita é só
 * leitura; a regra da organização nasce aqui, com o "Vale para" (todas as plantas, um estado, uma cidade).
 */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoDeRegras } from '../../services/blueprintRuleSetService';
import type { Regra } from '../../utils/blueprintRegras';

const servico = vi.hoisted(() => ({ list: vi.fn(), save: vi.fn(), remove: vi.fn() }));
vi.mock('../../services/blueprintRuleSetService', () => ({ blueprintRuleSetService: servico }));
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => vi.fn(async () => true) }));
vi.mock('../../components/regulatoryMap/CitySearchSelect', () => ({
  default: ({ onChange }: { onChange: (c: { id: string; name: string; state_code?: string } | null) => void }) => (
    <button type="button" onClick={() => onChange({ id: 'c1', name: 'Cambuí', state_code: 'MG' })}>
      escolher Cambuí
    </button>
  ),
}));

import LegislacaoDoMapa from '../../components/regulatoryMap/LegislacaoDoMapa';

const regraMG: Regra = { id: 'org-1', nome: 'Dormitório: 9 m²', escopo: 'AMBIENTE', quando: "tipo == 'SALA_DORMITORIO'", expressao: 'area >= 9', severidade: 'ERRO', fonte: 'Lei estadual (teste)' };
const conjuntoMG: ConjuntoDeRegras = { id: 's1', organizationId: 'org-a', nome: 'Regras da organização — MG', municipio: 'MG', leiReferencia: null, regras: [regraMG], active: true, updatedAt: '' };

function montar(organizationId: string | null = 'org-a', novaRegraAberta = false, onFecharNovaRegra = vi.fn()) {
  render(<LegislacaoDoMapa organizationId={organizationId} subAbas={<span>abas</span>} novaRegraAberta={novaRegraAberta} onFecharNovaRegra={onFecharNovaRegra} />);
}

beforeEach(() => {
  servico.list.mockReset().mockResolvedValue([conjuntoMG]);
  servico.save.mockReset().mockImplementation(async (org: string, nome: string, regras: Regra[], extras: { municipio?: string | null }) => ({ ...conjuntoMG, organizationId: org, nome, regras, municipio: extras.municipio ?? null }));
});

describe('Mapa Regulatório › Legislação', () => {
  it('lista cada lei com onde vale: regras-base (Brasil), IT 08 (MG), Cambuí (Cambuí/MG) e o conjunto da organização', async () => {
    montar();
    const linha = async (texto: RegExp) => (await screen.findAllByRole('row')).find((r) => texto.test(r.textContent ?? ''))!;
    expect(await linha(/Regras-base/)).toHaveTextContent('Brasil');
    expect(await linha(/IT 08 CBMMG/)).toHaveTextContent('MG');
    expect(await linha(/Código de Edificações de Cambuí/)).toHaveTextContent('Cambuí/MG');
    const daOrg = await linha(/Regras da organização — MG/);
    expect(daOrg).toHaveTextContent('Da organização');
    expect(daOrg).toHaveTextContent('1');
  });

  it('a lei transcrita abre na própria tela (com Voltar), só leitura, com o artigo de cada regra', async () => {
    montar();
    fireEvent.click(await screen.findByText(/Código de Edificações de Cambuí/));
    expect(await screen.findByRole('heading', { name: /Código de Edificações de Cambuí/ })).toBeInTheDocument();
    expect(screen.getByText('Art. 57, I')).toBeInTheDocument();
    expect(screen.getByText('Anexo VI')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Excluir a regra/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para as leis' }));
    expect(await screen.findByText(/IT 08 CBMMG/)).toBeInTheDocument();
  });

  it('a regra da organização se exclui na gaveta do conjunto', async () => {
    montar();
    fireEvent.click(await screen.findByText(/Regras da organização — MG/));
    await screen.findByRole('heading', { name: /Regras da organização — MG/ });
    fireEvent.click(screen.getByRole('button', { name: 'Excluir a regra Dormitório: 9 m²' }));
    await waitFor(() => expect(servico.save).toHaveBeenCalledWith('org-a', 'Regras da organização — MG', [], { municipio: 'MG', leiReferencia: null }));
  });

  it('nova regra para uma cidade: grava no conjunto "Regras da organização — Cambuí/MG" com o Vale para', async () => {
    const fechar = vi.fn();
    montar('org-a', true, fechar);
    const gaveta = await screen.findByRole('dialog', { name: 'Nova regra da organização' });
    fireEvent.change(within(gaveta).getByLabelText('Nome da regra'), { target: { value: 'Escada: largura 1,30' } });
    fireEvent.change(within(gaveta).getByLabelText('Escopo da regra'), { target: { value: 'ESCADA' } });
    fireEvent.change(within(gaveta).getByLabelText('Expressão da regra'), { target: { value: 'largura >= 1.3' } });
    fireEvent.change(within(gaveta).getByLabelText('Fonte da regra'), { target: { value: 'Decreto (teste)' } });
    fireEvent.click(within(gaveta).getByLabelText('Uma cidade'));
    fireEvent.click(within(gaveta).getByRole('button', { name: 'escolher Cambuí' }));
    fireEvent.click(within(gaveta).getByRole('button', { name: 'Adicionar regra' }));
    await waitFor(() => expect(servico.save).toHaveBeenCalled());
    const [org, nome, regras, extras] = servico.save.mock.calls[0];
    expect(org).toBe('org-a');
    expect(nome).toBe('Regras da organização — Cambuí/MG');
    expect(regras).toHaveLength(1);
    expect(regras[0]).toMatchObject({ nome: 'Escada: largura 1,30', escopo: 'ESCADA', expressao: 'largura >= 1.3', fonte: 'Decreto (teste)' });
    expect(extras).toEqual({ municipio: 'Cambuí/MG', leiReferencia: null });
    await waitFor(() => expect(fechar).toHaveBeenCalled());
  });

  it('nova regra para um estado entra no conjunto que já existe daquele estado', async () => {
    montar('org-a', true);
    const gaveta = await screen.findByRole('dialog', { name: 'Nova regra da organização' });
    fireEvent.change(within(gaveta).getByLabelText('Nome da regra'), { target: { value: 'Banheiro 3 m²' } });
    fireEvent.change(within(gaveta).getByLabelText('Expressão da regra'), { target: { value: 'area >= 3' } });
    fireEvent.change(within(gaveta).getByLabelText('Fonte da regra'), { target: { value: 'Lei (teste)' } });
    fireEvent.click(within(gaveta).getByLabelText('Um estado'));
    fireEvent.change(within(gaveta).getByLabelText('Estado'), { target: { value: 'MG' } });
    fireEvent.click(within(gaveta).getByRole('button', { name: 'Adicionar regra' }));
    await waitFor(() => expect(servico.save).toHaveBeenCalled());
    const [, nome, regras, extras] = servico.save.mock.calls[0];
    expect(nome).toBe('Regras da organização — MG');
    expect(regras.map((r: Regra) => r.id)).toEqual(['org-1', expect.stringMatching(/^org-/)]);
    expect(extras).toEqual({ municipio: 'MG', leiReferencia: null });
  });

  it('em "Todas as organizações" não grava, e o botão diz por quê', async () => {
    montar(null, true);
    const gaveta = await screen.findByRole('dialog', { name: 'Nova regra da organização' });
    const botao = within(gaveta).getByRole('button', { name: 'Adicionar regra' });
    expect(botao).toBeDisabled();
    expect(within(gaveta).getByText('Escolha uma organização no topo para gravar regras.')).toBeInTheDocument();
  });

  it('a regra é validada pelo motor antes de gravar: variável que não existe no escopo', async () => {
    montar('org-a', true);
    const gaveta = await screen.findByRole('dialog', { name: 'Nova regra da organização' });
    fireEvent.change(within(gaveta).getByLabelText('Nome da regra'), { target: { value: 'Dormitório 9 m²' } });
    fireEvent.change(within(gaveta).getByLabelText('Expressão da regra'), { target: { value: 'largura >= 9' } });
    expect(gaveta).toHaveTextContent(/variável "largura" não existe no escopo Ambiente/);
    expect(within(gaveta).getByRole('button', { name: 'Adicionar regra' })).toBeDisabled();
  });

  it('formulário vazio: o botão desligado diz o que falta', async () => {
    montar('org-a', true);
    const gaveta = await screen.findByRole('dialog', { name: 'Nova regra da organização' });
    expect(within(gaveta).getByRole('button', { name: 'Adicionar regra' })).toBeDisabled();
    expect(within(gaveta).getByText(/Dê um nome à regra\./)).toBeInTheDocument();
  });
});
