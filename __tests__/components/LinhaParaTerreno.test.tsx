// @vitest-environment jsdom
/**
 * A LINHA SELECIONADA → CAMADA LOTE/TERRENO (09/12/2026). Pedido: "ao selecionar uma linha importada ou desenhada,
 * que pode ser alterada para a camada lote/terreno e essa linha ou polilinha se transforma em terreno/lote". O botão
 * aparece no painel da anotação LINHA (planta) e no do limite solto (DIVISA) — não no texto, nem na divisa do lote.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PainelAnotacaoSelecionada from '../../components/blueprint/PainelAnotacaoSelecionada';
import PainelTerreno from '../../components/blueprint/PainelTerreno';
import { point, type Anotacao, type Boundary } from '../../utils/blueprintKernel';

const anotacao = (tipo: Anotacao['tipo']): Anotacao =>
  ({ id: 'ann_0001', uid: 'u', vista: { tipo: 'PLANTA', levelId: 'lvl_0001' }, tipo, pontos: [point(0, 0), point(5000, 0)], texto: tipo === 'TEXTO' ? 'Sala' : null, alturaMm: 250, traco: 'CONTINUO', hachura: null, rotacaoGraus: 0, cor: null }) as Anotacao;

const limite = (kind: Boundary['kind']): Boundary => ({ id: 'bnd_0001', uid: 'u', levelId: 'lvl_0001', kind, a: point(0, 0), b: point(10000, 0), papel: null }) as Boundary;

function painelTerreno(divisa: Boundary, onPassarParaTerreno = vi.fn()) {
  render(
    <PainelTerreno
      terreno={null}
      divisaSelecionada={divisa}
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
      onPassarParaTerreno={onPassarParaTerreno}
    />,
  );
  return onPassarParaTerreno;
}

describe('linha → Lote/Terreno · os botões', () => {
  it('anotação Linha: "Passar para Lote/Terreno" chama o editor', () => {
    const onPassarParaTerreno = vi.fn();
    render(<PainelAnotacaoSelecionada anotacao={anotacao('LINHA')} onProps={() => {}} onExcluir={() => {}} onPassarParaTerreno={onPassarParaTerreno} />);
    fireEvent.click(screen.getByRole('button', { name: /Passar para Lote\/Terreno/ }));
    expect(onPassarParaTerreno).toHaveBeenCalled();
  });

  it('texto não oferece', () => {
    render(<PainelAnotacaoSelecionada anotacao={anotacao('TEXTO')} onProps={() => {}} onExcluir={() => {}} onPassarParaTerreno={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Passar para Lote\/Terreno/ })).toBeNull();
  });

  it('limite solto (DIVISA): oferece e chama o editor', () => {
    const chamado = painelTerreno(limite('DIVISA'));
    fireEvent.click(screen.getByRole('button', { name: /Passar para Lote\/Terreno/ }));
    expect(chamado).toHaveBeenCalled();
  });

  it('a divisa que já é do lote (TERRENO) não oferece', () => {
    painelTerreno(limite('TERRENO'));
    expect(screen.queryByRole('button', { name: /Passar para Lote\/Terreno/ })).toBeNull();
  });
});
