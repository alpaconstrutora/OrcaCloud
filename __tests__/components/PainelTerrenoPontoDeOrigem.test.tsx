// @vitest-environment jsdom
/**
 * O painel "Ponto de origem do projeto" em Dados do lote › Onde fica (L3, 14/12/2026).
 *
 * Pedido: "implementar uma forma de inserir um ponto de origem ou um ponto que o usuário escolher para que uma
 * importação caia na mesma coordenada que a outra". O ponto que a primeira importação grava aparece aqui para conferir,
 * digitar, trocar e limpar.
 *
 * O que estes casos protegem:
 * - X e Y andam juntos. Digitar só o X não pode sumir do campo (o desenho recusa meio ponto) nem gravar Y = 0.
 * - O sistema decide LOCAL × UTM: com nome é UTM, vazio é local. Não existe UTM sem sistema, que o kernel recusa.
 */
import React, { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PainelTerreno from '../../components/blueprint/PainelTerreno';
import { point, type Boundary, type OrigemDoProjeto } from '../../utils/blueprintKernel';

const DIVISA: Boundary = {
  id: 'bnd_0001',
  uid: '11111111-2222-4333-8444-555555555555',
  levelId: 'lvl_0001',
  kind: 'LOTE',
  a: point(0, 0),
  b: point(10000, 0),
  papel: null,
} as Boundary;

/** O painel com a origem num estado de verdade: cada gravação volta como prop, como no editor. */
function montar(inicial: OrigemDoProjeto | null) {
  const gravou = vi.fn();
  function Controlado() {
    const [origem, setOrigem] = useState<OrigemDoProjeto | null>(inicial);
    return (
      <PainelTerreno
        terreno={null}
        divisaSelecionada={DIVISA}
        onComprimento={vi.fn()}
        onPapel={vi.fn()}
        recuos={{}}
        onRecuo={vi.fn()}
        envelope={null}
        aproveitamento={null}
        taxaOcupacaoMax={null}
        coeficienteMax={null}
        onTaxaOcupacaoMax={vi.fn()}
        onCoeficienteMax={vi.fn()}
        empreendimentos={[]}
        empreendimentoId=""
        onEmpreendimento={vi.fn()}
        onGravarArea={vi.fn()}
        onAbrirQuadro={vi.fn()}
        ladosSemPapel={0}
        ladosDivergentes={0}
        gabaritoAlturaMaxM={null}
        gabaritoPavimentos={null}
        taxaPermeabilidadeMin={null}
        pavimentosDesenhados={1}
        alturaDesenhadaM={null}
        georreferencia={null}
        onGeorreferencia={vi.fn()}
        origemDoProjeto={origem}
        onOrigemDoProjeto={(o) => {
          gravou(o);
          setOrigem(o);
        }}
      />
    );
  }
  render(<Controlado />);
  return { gravou, painel: within(screen.getByTestId('ponto-de-origem-do-projeto')) };
}

describe('Ponto de origem do projeto · Dados do lote', () => {
  it('sem origem, diz que a primeira importação a define e não oferece Limpar', () => {
    const { painel } = montar(null);
    expect(painel.getByText(/a primeira importação/)).toBeTruthy();
    expect(painel.queryByRole('button', { name: 'Limpar' })).toBeNull();
  });

  it('digitar X e depois Y grava o ponto LOCAL só com os dois', () => {
    const { gravou, painel } = montar(null);
    fireEvent.change(painel.getByLabelText('X no arquivo (E)'), { target: { value: '500' } });
    expect(gravou).not.toHaveBeenCalled();
    // O X digitado continua no campo enquanto falta o Y.
    expect((painel.getByLabelText('X no arquivo (E)') as HTMLInputElement).value).toBe('500');
    expect(painel.getByText(/Falta o Y/)).toBeTruthy();
    fireEvent.change(painel.getByLabelText('Y no arquivo (N)'), { target: { value: '300.075' } });
    expect(gravou).toHaveBeenCalledTimes(1);
    expect(gravou.mock.calls[0][0]).toMatchObject({
      noArquivo: { xM: 500, yM: 300.075, sistema: 'LOCAL' },
      definidaPor: 'Digitado em Dados do lote',
    });
    expect(painel.getByText(/é o zero do desenho/)).toBeTruthy();
  });

  it('dar nome ao sistema torna o ponto UTM; apagar o nome volta a LOCAL', () => {
    const { gravou, painel } = montar({ noArquivo: { xM: 333000, yM: 7496000, sistema: 'LOCAL' }, cotaM: null, definidaPor: null });
    const sistema = painel.getByLabelText('Sistema de coordenadas da origem');
    fireEvent.change(sistema, { target: { value: 'SIRGAS 2000 / UTM 23S' } });
    fireEvent.blur(sistema);
    expect(gravou.mock.calls.at(-1)![0].noArquivo).toEqual({ xM: 333000, yM: 7496000, sistema: 'UTM', crs: 'SIRGAS 2000 / UTM 23S' });
    const deNovo = painel.getByLabelText('Sistema de coordenadas da origem');
    fireEvent.change(deNovo, { target: { value: '' } });
    fireEvent.blur(deNovo);
    expect(gravou.mock.calls.at(-1)![0].noArquivo).toEqual({ xM: 333000, yM: 7496000, sistema: 'LOCAL' });
  });

  it('a cota do zero grava sem mexer no ponto', () => {
    const { gravou, painel } = montar({ noArquivo: { xM: 1, yM: 2, sistema: 'LOCAL' }, cotaM: null, definidaPor: 'Importação DXF — a.dxf' });
    fireEvent.change(painel.getByLabelText('Cota do zero'), { target: { value: '745.2' } });
    expect(gravou.mock.calls.at(-1)![0]).toMatchObject({ noArquivo: { xM: 1, yM: 2, sistema: 'LOCAL' }, cotaM: 745.2 });
    expect(painel.getByText(/Definido por: Importação DXF — a.dxf/)).toBeTruthy();
  });

  it('Limpar apaga a origem inteira', () => {
    const { gravou, painel } = montar({ noArquivo: { xM: 1, yM: 2, sistema: 'LOCAL' }, cotaM: 10, definidaPor: null });
    fireEvent.click(painel.getByRole('button', { name: 'Limpar' }));
    expect(gravou).toHaveBeenCalledWith(null);
    expect(painel.getByText(/a primeira importação/)).toBeTruthy();
  });
});
