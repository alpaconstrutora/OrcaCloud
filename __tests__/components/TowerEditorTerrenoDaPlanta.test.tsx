// @vitest-environment jsdom
/**
 * Empreendimento › Torres & Unidades › Terreno mostra a planta vinculada (plano
 * docs/planos/2026-10-21-terreno-ficha-planta.md, item 3): "Planta: …" sob cada campo, o vazio da
 * ficha já vem no FORMULÁRIO (sem gravar), "Usar valores da Planta" copia tudo e o motivo aparece
 * quando não há planta para comparar.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach, onTestFinished } from 'vitest';
import type { TerrenoDaPlanta } from '../../services/blueprintTerrenoDaPlanta';

const svc = vi.hoisted(() => ({
  update: vi.fn(async () => ({})),
  daPlanta: { current: null as null | TerrenoDaPlanta },
}));
vi.mock('../../services/empreendimentoService', () => ({
  empreendimentoService: { listTowers: vi.fn(async () => []), listFloorsDasTorres: vi.fn(async () => []), listUnits: vi.fn(async () => []), update: svc.update },
}));
vi.mock('../../services/blueprintTerrenoDaPlanta', () => ({
  terrenoDaPlantaVinculada: vi.fn(async () => svc.daPlanta.current),
}));
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => vi.fn(async () => true) }));

import { TowerEditor } from '../../components/empreendimento/TowerEditor';

const GARDEN = {
  id: 'emp-1',
  organization_id: 'org-1',
  name: '011 - Garden Cambuhy',
  blueprint_study_id: 'planta-1',
  terreno_tipo: 'Irregular (Geometria complexa)',
  terreno_area: 1229,
  terreno_frente: 18,
  terreno_fundos: 11,
  terreno_profundidade: null,
};
const PLANTA_OK: TerrenoDaPlanta = {
  ok: true,
  plantaNome: 'Garden',
  medidas: { areaM2: 1229, frenteM: 18, fundosM: 12, lateralDireitaM: 70, lateralEsquerdaM: 72, profundidadeM: 71, tipo: 'Irregular (Geometria complexa)' },
};

const montar = (emp = GARDEN) =>
  render(<TowerEditor empreendimentoId={emp.id} organizationId={emp.organization_id} empreendimento={emp as never} />);
const campo = (rotulo: string) => screen.getByLabelText(rotulo) as HTMLInputElement;
/** Sub-abas desde 25/11/2026 (docs/planos/2026-11-25-torres-unidades-sub-abas.md): a escolha fica no navegador. */
const abrirAba = (nome: string) => fireEvent.click(screen.getByRole('tab', { name: new RegExp(nome) }));
beforeEach(() => localStorage.clear());

describe('Torres & Unidades › Terreno × Planta vinculada', () => {
  beforeEach(() => {
    svc.update.mockClear();
    svc.daPlanta.current = PLANTA_OK;
  });

  it('mostra "Planta: …" por campo, marca a diferença e preenche no formulário só o que a ficha tem vazio — sem gravar', async () => {
    montar();
    await waitFor(() => expect(screen.getByTestId('terreno-da-planta')).toHaveTextContent('Planta vinculada: Garden'));
    // Igual à Planta: a dica diz de onde vem o número (21/11/2026, trava por origem).
    expect(screen.getByTestId('planta-terreno_area')).toHaveTextContent('Vem da Planta Inteligente');
    // Tipo deduzido do desenho (22/10/2026): igual ao da ficha.
    expect(screen.getByTestId('planta-terreno_tipo')).toHaveTextContent('Vem da Planta Inteligente');
    expect(screen.getByTestId('planta-terreno_fundos')).toHaveTextContent('Planta: 12,00 m · diferente');
    // Fundos tem valor na ficha: não é trocado sozinho.
    expect(campo('Fundos (m)').value).toBe('11');
    // Profundidade estava vazia: vem da Planta, avisando — e nada foi gravado. O preenchimento é um
    // efeito que roda DEPOIS de a mensagem aparecer: esperar o campo, não supor a ordem (a CI da #84,
    // mais lenta, leu o campo nesse intervalo).
    await waitFor(() => expect(campo('Profundidade (m)').value).toBe('71'));
    expect(screen.getByTestId('planta-terreno_profundidade')).toHaveTextContent('Da Planta — confira e salve');
    expect(svc.update).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Salvar terreno/ })).not.toBeDisabled();
  });

  it('trava por origem: o campo que a Planta mede não se digita; o que ela não mede continua livre', async () => {
    svc.daPlanta.current = { ...PLANTA_OK, medidas: { ...PLANTA_OK.medidas, fundosM: null } } as TerrenoDaPlanta;
    montar();
    await waitFor(() => expect(screen.getByTestId('terreno-da-planta')).toHaveTextContent('Os campos com cadeado vêm dela'));
    expect(campo('Área total (m²)')).toHaveAttribute('readonly');
    expect(campo('Área total (m²)').title).toMatch(/Vem da Planta Inteligente/);
    expect(campo('Testada / frente (m)')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('Tipo de terreno')).toBeDisabled();
    // A Planta não mede fundos aqui: o campo segue editável, sem cadeado.
    expect(campo('Fundos (m)')).not.toHaveAttribute('readonly');
    expect(screen.queryByTestId('planta-terreno_fundos')).toBeNull();
    // O nome da Planta leva a ela.
    expect(screen.getByRole('link', { name: 'Garden' })).toHaveAttribute('href', '#/blueprint?studyId=planta-1');
  });

  it('sem Planta vinculada, nada trava', async () => {
    svc.daPlanta.current = { ok: false, motivo: 'Sem planta vinculada.' };
    montar({ ...GARDEN, blueprint_study_id: null } as never);
    await waitFor(() => expect(screen.getByTestId('terreno-da-planta')).toHaveTextContent('Sem planta vinculada.'));
    expect(campo('Área total (m²)')).not.toHaveAttribute('readonly');
    expect(screen.getByLabelText('Tipo de terreno')).not.toBeDisabled();
  });

  it('"Usar valores da Planta" copia os quatro para o formulário; salvar grava', async () => {
    montar();
    const usar = await screen.findByRole('button', { name: 'Usar valores da Planta' });
    fireEvent.click(usar);
    expect(campo('Fundos (m)').value).toBe('12');
    expect(usar).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Salvar terreno/ }));
    await waitFor(() => expect(svc.update).toHaveBeenCalledTimes(1));
    expect(svc.update).toHaveBeenCalledWith('emp-1', expect.objectContaining({ terreno_area: 1229, terreno_fundos: 12, terreno_profundidade: 71 }));
  });

  it('sem planta para comparar: diz o motivo e não mexe em nada', async () => {
    svc.daPlanta.current = { ok: false, motivo: 'A planta Garden ainda não tem lote fechado.' };
    montar();
    await waitFor(() => expect(screen.getByTestId('terreno-da-planta')).toHaveTextContent('ainda não tem lote fechado'));
    expect(screen.queryByRole('button', { name: 'Usar valores da Planta' })).toBeNull();
    expect(campo('Profundidade (m)').value).toBe('');
  });
});

describe('Torres & Unidades › Terreno e Torres em sub-abas (28/10/2026 blocos separados; 25/11/2026 sub-abas)', () => {
  it('abre em Terreno; a aba Torres mostra só as torres', async () => {
    svc.daPlanta.current = PLANTA_OK;
    montar();
    const terreno = await screen.findByTestId('secao-terreno');
    expect(terreno).toHaveAttribute('aria-label', 'Terreno');
    // Na sub-aba (guia §19.1.1): sem caixa própria e sem repetir o título que a sub-aba ativa já mostra.
    expect(terreno.className).not.toContain('border');
    expect(within(terreno).queryByRole('heading', { name: 'Terreno' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('secao-torres')).not.toBeInTheDocument();
    abrirAba('Torres');
    const torres = await screen.findByTestId('secao-torres');
    expect(torres).toHaveAttribute('aria-label', 'Torres');
    expect(screen.queryByTestId('secao-terreno')).not.toBeInTheDocument();
    // Sem caixa própria desde 29/11/2026 (guia §19.1.1): o card é o da aba de cima.
    expect(torres.className).not.toContain('border');
  });
});

describe('Torres & Unidades › distância entre torres (28/10/2026)', () => {
  it('com 2 torres: um campo por par, com o valor salvo; salvar grava a lista no empreendimento', async () => {
    // Durante o teste inteiro (não "Once"): sob carga, outra montagem podia consumir a resposta única.
    const { empreendimentoService } = await import('../../services/empreendimentoService');
    const listTowers = empreendimentoService.listTowers as unknown as { mockImplementation: (f: () => Promise<unknown>) => void };
    listTowers.mockImplementation(async () => [
      { id: 'tA', empreendimento_id: 'emp-1', name: 'Torre A', sort_order: 0, created_at: '', updated_at: '' },
      { id: 'tB', empreendimento_id: 'emp-1', name: 'Torre B', sort_order: 1, created_at: '', updated_at: '' },
    ]);
    onTestFinished(() => listTowers.mockImplementation(async () => []));
    svc.update.mockClear();
    montar({ ...GARDEN, distancias_entre_torres: [{ torre_a: 'tA', torre_b: 'tB', distancia_m: 6 }] } as never);
    abrirAba('Torres');
    const campo = (await screen.findByLabelText('Torre A ↔ Torre B (m)', {}, { timeout: 5000 })) as HTMLInputElement;
    expect(campo.value).toBe('6,00');
    // O formulário volta ao valor salvo quando a lista de torres chega (efeito de `pares`); no CI carregado isso podia
    // acontecer DEPOIS de digitar, e o "Salvar" ficava desligado (falhou no CI em 28 e 29/11/2026). Reaplica até valer.
    await waitFor(() => {
      const atual = screen.getByLabelText('Torre A ↔ Torre B (m)') as HTMLInputElement;
      if (atual.value !== '8,5') fireEvent.change(atual, { target: { value: '8,5' } });
      expect(screen.getByRole('button', { name: /Salvar distâncias/ })).toBeEnabled();
    }, { timeout: 5000 });
    fireEvent.click(screen.getByRole('button', { name: /Salvar distâncias/ }));
    await waitFor(() => expect(svc.update).toHaveBeenCalledWith('emp-1', { distancias_entre_torres: [{ torre_a: 'tA', torre_b: 'tB', distancia_m: 8.5 }] }), { timeout: 5000 });
  });

  it('uma torre só: o bloco de distâncias não aparece', async () => {
    montar();
    abrirAba('Torres');
    await screen.findByTestId('secao-torres');
    expect(screen.queryByTestId('distancias-entre-torres')).not.toBeInTheDocument();
  });
});
