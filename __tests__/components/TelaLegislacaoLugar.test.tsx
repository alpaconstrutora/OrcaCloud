// @vitest-environment jsdom
/**
 * F5 do gerador de escadas (16/12/2026): a tela Legislação diz o LUGAR da planta e as leis que valem nele — a IT 08 em
 * Minas, o código de Cambuí em Cambuí. Sem cidade, diz que a lei do estado e a do município não foram avaliadas (nunca
 * supõe MG). A aba Regras lista a semente, as leis do lugar e as da organização.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import TelaLegislacao from '../../components/blueprint/TelaLegislacao';
import { LEGISLACAO, REGRAS_SEMENTE, type LugarDaPlanta, type Regra } from '../../utils/blueprintRegras';

type Conjunto = { nome: string; municipio: string | null; regras: Regra[] };
function montar(lugar: LugarDaPlanta | null, conjuntos: Conjunto[] = [], onEditar = vi.fn()) {
  render(<TelaLegislacao resultados={[]} conjuntosDaOrganizacao={conjuntos} lugar={lugar} nomeDoPavimento={() => '—'} onSelecionar={vi.fn()} onEditarNoMapaRegulatorio={onEditar} />);
}
const regra = (id: string, nome: string): Regra => ({ id, nome, escopo: 'AMBIENTE', expressao: 'area >= 9', severidade: 'ERRO', fonte: 'Lei (teste)' });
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

  it('aba Regras só leitura: as da organização que valem aqui, com o Vale para, e o atalho para o Mapa Regulatório', () => {
    const editar = vi.fn();
    montar({ cidade: 'Cambuí', uf: 'MG' }, [
      { nome: 'Regras da organização — MG', municipio: 'MG', regras: [regra('org-mg', 'Regra de MG')] },
      { nome: 'Regras da organização — SP', municipio: 'SP', regras: [regra('org-sp', 'Regra de SP')] },
    ], editar);
    fireEvent.click(screen.getByRole('tab', { name: /Regras/ }));
    const linhaMG = screen.getAllByRole('row').find((r) => /Regra de MG/.test(r.textContent ?? ''))!;
    expect(linhaMG).toHaveTextContent('MG');
    expect(screen.queryByText('Regra de SP')).toBeNull();
    expect(screen.queryByTestId('nova-regra')).toBeNull();
    expect(screen.queryByRole('button', { name: /Remover a regra/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Editar no Mapa Regulatório' }));
    expect(editar).toHaveBeenCalled();
  });

  it('sem cidade: diz que a lei do estado e a do município não foram avaliadas', () => {
    montar(null);
    expect(screen.getByTestId('lugar-da-legislacao')).toHaveTextContent('Cidade não definida: leis municipais e estaduais não avaliadas');
    expect(screen.getByRole('tab', { name: /Regras/ })).toHaveTextContent(String(REGRAS_SEMENTE.length));
  });
});
