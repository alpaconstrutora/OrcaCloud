// @vitest-environment jsdom
/**
 * ENVIAR AO ORÇAMENTO (F2, 13/12/2026) — a porta de Analisar › Quantidades › Quantitativos para Engenharia ›
 * Orçamentos. Só a versão PUBLICADA vira linha: sem versão, ou com o desenho mudado desde a última, o botão
 * fica desligado e diz por quê (botão desligado sempre diz o motivo).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TelaQuantitativos from '../../components/blueprint/TelaQuantitativos';
import { POLITICA_PADRAO, computeQuantities, emptyModel } from '../../utils/blueprintKernel';
import type { BlueprintQuantitySnapshot } from '../../types/blueprint';

const OFICIAL = { computed_at: '2026-12-13T10:00:00Z' } as unknown as BlueprintQuantitySnapshot;

function tela(p: { revisao: number; dirty: boolean; oficial?: BlueprintQuantitySnapshot | null; onEnviar?: () => void }) {
  const m = emptyModel();
  return render(
    <TelaQuantitativos
      model={m}
      quant={computeQuantities(m, POLITICA_PADRAO)}
      revisao={p.revisao}
      oficial={p.oficial ?? null}
      gerando={false}
      onGerar={() => {}}
      dirty={p.dirty}
      onEnviarAoOrcamento={p.onEnviar}
    />,
  );
}

const botao = () => screen.getByRole('button', { name: /enviar ao orçamento/i });

describe('TelaQuantitativos › Enviar ao orçamento', () => {
  it('versão publicada e desenho igual a ela: abre o envio', async () => {
    const onEnviar = vi.fn();
    tela({ revisao: 3, dirty: false, oficial: OFICIAL, onEnviar });
    expect(botao()).toBeEnabled();
    await userEvent.click(botao());
    expect(onEnviar).toHaveBeenCalledTimes(1);
  });

  it('sem versão publicada: desligado, e diz por quê', () => {
    tela({ revisao: 0, dirty: true, onEnviar: vi.fn() });
    expect(botao()).toBeDisabled();
    expect(botao().parentElement).toHaveAttribute('title', expect.stringMatching(/publique uma versão/i));
  });

  it('desenho mudou desde a publicação: desligado, e diz qual revisão', () => {
    tela({ revisao: 3, dirty: true, oficial: OFICIAL, onEnviar: vi.fn() });
    expect(botao()).toBeDisabled();
    expect(botao().parentElement).toHaveAttribute('title', expect.stringMatching(/mudou desde a revisão 3/i));
  });

  it('com "Gerar oficial" na tela, o azul é dele: Enviar fica secundário', () => {
    tela({ revisao: 3, dirty: false, oficial: null, onEnviar: vi.fn() });
    expect(screen.getByRole('button', { name: /gerar oficial/i })).toHaveClass('bg-blue-600');
    expect(botao()).not.toHaveClass('bg-blue-600');
  });

  it('sem quem receba o envio, o botão não aparece', () => {
    tela({ revisao: 3, dirty: false, oficial: OFICIAL });
    expect(screen.queryByRole('button', { name: /enviar ao orçamento/i })).not.toBeInTheDocument();
  });
});
