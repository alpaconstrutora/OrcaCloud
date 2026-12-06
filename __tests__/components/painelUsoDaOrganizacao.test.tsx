// @vitest-environment jsdom
/**
 * O USO QUE OS PAINÉIS MOSTRAM (07/12/2026): climatização, mobiliário e grafo espacial mostravam o rótulo do kernel
 * ("Escritório") mesmo com o uso renomeado ou criado na organização. Cada painel recebe `rotuloDoUso(spaceId, uso)`
 * do editor — a mesma leitura do catálogo da tela Ambientes.
 */
import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import PainelGrafoEspacial from '../../components/blueprint/PainelGrafoEspacial';
import PainelMobiliario from '../../components/blueprint/PainelMobiliario';
import PainelClimatizacao from '../../components/blueprint/PainelClimatizacao';
import type { GrafoEspacial } from '../../utils/blueprintGrafoEspacial';
import type { MobiliarioDoAmbiente } from '../../utils/blueprintMobiliario';
import { HIPOTESES_MOBILIARIO_PADRAO } from '../../utils/blueprintMobiliario';
import { HIPOTESES_CLIMATIZACAO_PADRAO, condicoesExternas } from '../../utils/blueprintClimatizacao';

const rotuloDoUso = (spaceId: string, uso: string) => (spaceId === 's1' && uso === 'ESCRITORIO' ? 'Home office' : uso);

describe('painéis mostram o uso pelo catálogo da organização', () => {
  it('grafo espacial', () => {
    const grafo: GrafoEspacial = {
      levelId: 'l1',
      nos: [{ spaceId: 's1', levelId: 'l1', nome: 'Escritório', rotulo: 'Escritório', uso: 'ESCRITORIO', circulacao: false, etiquetaId: null, areaMm2: 9_000_000, centro: { x: 0, y: 0 }, fachadas: [], portas: [] } as unknown as GrafoEspacial['nos'][number]],
      arestas: [],
      areaUtilMm2: 9_000_000,
      areaCirculacaoMm2: 0,
      circulacaoPct: 0,
      saidas: [],
      norteGraus: null,
    };
    render(<PainelGrafoEspacial grafo={grafo} nomeDoPavimento="Térreo" onSelecionar={() => {}} rotuloDoUso={rotuloDoUso} />);
    expect(screen.getByText('Home office')).toBeTruthy();
  });

  it('mobiliário', () => {
    const lista = [{ spaceId: 's1', levelId: 'l1', rotulo: 'Escritório', uso: 'ESCRITORIO', giro: null, interno: null, pecas: [], naoCouberam: [], reduzidas: [], circulacao: { larguraLivreMm: null, ok90: true, ok120: true, foraDaRota90: [], semPorta: false } } as unknown as MobiliarioDoAmbiente];
    render(
      <PainelMobiliario
        lista={lista}
        hipoteses={HIPOTESES_MOBILIARIO_PADRAO}
        onHipoteses={() => {}}
        mostrarNoDesenho={false}
        onMostrarNoDesenho={() => {}}
        nomeDoPavimento="Térreo"
        onSelecionar={() => {}}
        garagens={[]}
        onLancarVagas={() => {}}
        vagasResultado={null}
        shaft={{ possivel: false, motivo: '' }}
        onSugerirShaft={() => {}}
        rotuloDoUso={rotuloDoUso}
      />,
    );
    expect(screen.getByText('Home office')).toBeTruthy();
  });

  it('climatização', () => {
    render(
      <PainelClimatizacao
        hip={HIPOTESES_CLIMATIZACAO_PADRAO}
        onHip={() => {}}
        condicoes={condicoesExternas(HIPOTESES_CLIMATIZACAO_PADRAO.clima)}
        ambientes={[{ spaceId: 's1', uid: 'e1', rotulo: 'Escritório', areaPisoM2: 9, peDireitoMm: 2800, uso: 'ESCRITORIO' }]}
        nomeDoPavimento="Térreo"
        persistenciaIndisponivel={false}
        rotuloDoUso={rotuloDoUso}
      />,
    );
    expect(screen.getByText('Home office')).toBeTruthy();
  });
});
