// @vitest-environment jsdom
/**
 * F5 do gerador de escadas (16/12/2026): a tela Legislação diz o LUGAR da planta e as leis que valem nele — a IT 08 em
 * Minas, o código de Cambuí em Cambuí. Sem cidade, diz que a lei do estado e a do município não foram avaliadas (nunca
 * supõe MG). A aba Regras lista a semente, as leis do lugar e as da organização.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import TelaLegislacao from '../../components/blueprint/TelaLegislacao';
import { LEGISLACAO, REGRAS_SEMENTE, type LugarDaPlanta } from '../../utils/blueprintRegras';

function montar(lugar: LugarDaPlanta | null) {
  render(<TelaLegislacao resultados={[]} regrasDaOrganizacao={[]} lugar={lugar} nomeDoPavimento={() => '—'} onSelecionar={vi.fn()} onSalvarRegra={null} onRemoverRegra={null} />);
}
const regrasDe = (id: string) => LEGISLACAO.find((l) => l.id === id)!.regras.length;

describe('TelaLegislacao · o lugar da planta', () => {
  it('Cambuí/MG: a IT 08 e o código de Cambuí valem, e a aba Regras os conta', () => {
    montar({ cidade: 'Cambuí', uf: 'MG' });
    const lugar = screen.getByTestId('lugar-da-legislacao');
    expect(lugar).toHaveTextContent('Cambuí/MG');
    expect(lugar).toHaveTextContent('IT 08 CBMMG');
    expect(lugar).toHaveTextContent('Código de Edificações de Cambuí (LC 14/2020)');
    expect(screen.getByRole('tab', { name: /Regras/ })).toHaveTextContent(String(REGRAS_SEMENTE.length + regrasDe('it08-cbmmg') + regrasDe('cambui-lc14-2020')));
  });

  it('Belo Horizonte/MG: só a IT 08', () => {
    montar({ cidade: 'Belo Horizonte', uf: 'MG' });
    const lugar = screen.getByTestId('lugar-da-legislacao');
    expect(lugar).toHaveTextContent('IT 08 CBMMG');
    expect(lugar).not.toHaveTextContent('Cambuí');
  });

  it('sem cidade: diz que a lei do estado e a do município não foram avaliadas', () => {
    montar(null);
    expect(screen.getByTestId('lugar-da-legislacao')).toHaveTextContent('Cidade não definida: leis municipais e estaduais não avaliadas');
    expect(screen.getByRole('tab', { name: /Regras/ })).toHaveTextContent(String(REGRAS_SEMENTE.length));
  });
});
