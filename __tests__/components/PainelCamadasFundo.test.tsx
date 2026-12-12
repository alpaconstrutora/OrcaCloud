// @vitest-environment jsdom
/**
 * PLANTA DE FUNDO NOS PAVIMENTOS (12/12/2026) — "Ocultar todas" de Camadas.
 *
 * O olho de cada prancha mora no painel Pavimentos, mas "Ocultar todas" é
 * "tudo o que está na tela": ocultar tudo e a planta de fundo ficar seria
 * defeito, como era com o mapa. E "Mostrar todas" DEVOLVE a planta de fundo —
 * ao contrário do mapa, ela não baixa nada da internet.
 */
import React, { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PainelCamadas from '../../components/blueprint/PainelCamadas';
import {
  CAMADAS,
  ESTADOS_PADRAO,
  definirTodas,
  type ContagemDasCamadas,
  type EstadosDasCamadas,
} from '../../utils/blueprintCamadasPorDisciplina';

const CONTAGEM = Object.fromEntries(CAMADAS.map((c) => [c, 1])) as ContagemDasCamadas;

function Controlado({ inicial, pranchas }: { inicial: EstadosDasCamadas; pranchas: React.ComponentProps<typeof PainelCamadas>['pranchas'] }) {
  const [estados, setEstados] = useState(inicial);
  return (
    <PainelCamadas
      estados={estados}
      onMudar={setEstados}
      contagem={CONTAGEM}
      baseAtenuada
      onBaseAtenuada={() => {}}
      onIsolar={() => {}}
      onReexibir={() => {}}
      pranchas={pranchas}
    />
  );
}

describe('PainelCamadas · a planta de fundo no "Ocultar/Mostrar todas"', () => {
  it('"Ocultar todas" também oculta a planta de fundo', async () => {
    const onOcultarTodas = vi.fn();
    render(<Controlado inicial={ESTADOS_PADRAO} pranchas={{ algumaAVista: true, todasVisiveis: true, onOcultarTodas, onMostrarTodas: vi.fn() }} />);
    await userEvent.click(screen.getByRole('button', { name: /Ocultar todas/ }));
    expect(onOcultarTodas).toHaveBeenCalledTimes(1);
  });

  it('com as camadas já ocultas mas a planta de fundo à vista, "Ocultar todas" segue ligado', () => {
    render(<Controlado inicial={definirTodas('OCULTA')} pranchas={{ algumaAVista: true, todasVisiveis: true, onOcultarTodas: vi.fn(), onMostrarTodas: vi.fn() }} />);
    expect(screen.getByRole('button', { name: /Ocultar todas/ })).toBeEnabled();
  });

  it('"Mostrar todas" devolve a planta de fundo (não baixa nada da internet)', async () => {
    const onMostrarTodas = vi.fn();
    render(<Controlado inicial={ESTADOS_PADRAO} pranchas={{ algumaAVista: false, todasVisiveis: false, onOcultarTodas: vi.fn(), onMostrarTodas }} />);
    const botao = screen.getByRole('button', { name: /Mostrar todas/ });
    // Camadas todas visíveis, mas a planta de fundo oculta: ainda há o que mostrar.
    expect(botao).toBeEnabled();
    await userEvent.click(botao);
    expect(onMostrarTodas).toHaveBeenCalledTimes(1);
  });

  it('tudo visível (camadas e plantas de fundo): "Mostrar todas" desligado', () => {
    render(<Controlado inicial={ESTADOS_PADRAO} pranchas={{ algumaAVista: true, todasVisiveis: true, onOcultarTodas: vi.fn(), onMostrarTodas: vi.fn() }} />);
    expect(screen.getByRole('button', { name: /Mostrar todas/ })).toBeDisabled();
  });
});
