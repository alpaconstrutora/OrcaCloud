// @vitest-environment jsdom
/**
 * GAVETA "Mobiliário e circulação" — a opção das peças opcionais (12/12/2026,
 * `docs/planos/2026-12-12-agua-quente-e-mobiliario-tipos-novos.md`): "Propor banheira, bidê, cuba de apoio e
 * churrasqueira", ligada por padrão, como as outras hipóteses da gaveta. Dados sintéticos.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PainelMobiliario from '../../components/blueprint/PainelMobiliario';
import { HIPOTESES_MOBILIARIO_PADRAO, type HipotesesDeMobiliario } from '../../utils/blueprintMobiliario';

function montar(hipoteses: HipotesesDeMobiliario) {
  const onHipoteses = vi.fn();
  render(
    <PainelMobiliario
      lista={[]}
      hipoteses={hipoteses}
      onHipoteses={onHipoteses}
      mostrarNoDesenho={false}
      onMostrarNoDesenho={vi.fn()}
      nomeDoPavimento="Térreo"
      onSelecionar={vi.fn()}
      garagens={[]}
      onLancarVagas={vi.fn()}
      vagasResultado={null}
      shaft={{ possivel: false, motivo: 'um pavimento só' }}
      onSugerirShaft={vi.fn()}
    />,
  );
  return { onHipoteses, user: userEvent.setup() };
}

describe('PainelMobiliario — peças opcionais', () => {
  it('ligada por padrão; desligar grava pecasOpcionais: false', async () => {
    const { onHipoteses, user } = montar(HIPOTESES_MOBILIARIO_PADRAO);
    const caixa = screen.getByLabelText('Propor banheira, bidê, cuba de apoio e churrasqueira') as HTMLInputElement;
    expect(caixa.checked).toBe(true);
    await user.click(caixa);
    expect(onHipoteses).toHaveBeenCalledWith({ ...HIPOTESES_MOBILIARIO_PADRAO, pecasOpcionais: false });
  });

  it('a gaveta gravada antes (sem a chave) mostra ligada', () => {
    montar({ acessivel: false, giroDaPortaMm: 900 });
    expect((screen.getByLabelText('Propor banheira, bidê, cuba de apoio e churrasqueira') as HTMLInputElement).checked).toBe(true);
  });

  it('o texto do kit diz quando as opcionais entram', () => {
    montar(HIPOTESES_MOBILIARIO_PADRAO);
    expect(screen.getByTestId('resumo-do-mobiliario').textContent).toMatch(/banheira e bidê no banheiro com espaço/);
  });
});
