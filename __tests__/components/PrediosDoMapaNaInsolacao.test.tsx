// @vitest-environment jsdom
/**
 * "Prédios do mapa" na gaveta de Insolação da Planta (fase 1 de docs/planos/2026-12-13-vizinhos-do-mapa-overture.md):
 * o botão desligado com o motivo, o estado vazio, o resumo do que está gravado e o resultado da busca (ok ou erro).
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PainelInsolacao, { HIPOTESES_DE_INSOLACAO_PADRAO, type PrediosDoMapaNoEntorno } from '../../components/blueprint/PainelInsolacao';
import { montarPrediosDoMapa, type PredioDoMapa } from '../../utils/blueprintPrediosDoMapa';

const GARDEN = { lat: -22.613432, lon: -46.058237 };
const anel = [GARDEN, { lat: GARDEN.lat, lon: GARDEN.lon + 0.0001 }, { lat: GARDEN.lat + 0.0001, lon: GARDEN.lon + 0.0001 }];
const predio = (id: string, origemDaAltura: PredioDoMapa['origemDaAltura']): PredioDoMapa => ({ id, anel, alturaM: 6, origemDaAltura, nome: null, classe: null });
const gravados = montarPrediosDoMapa({
  release: '2026-11-18.0',
  buscadoEm: '2026-12-13T15:20:00Z',
  centro: GARDEN,
  raioM: 250,
  predios: [predio('a', 'ESTIMADA'), predio('b', 'ESTIMADA'), predio('c', 'MAPA')],
});

const montar = (p: PrediosDoMapaNoEntorno) =>
  render(
    <PainelInsolacao
      hipoteses={HIPOTESES_DE_INSOLACAO_PADRAO}
      onHipoteses={() => {}}
      latitudeDoEstudo={GARDEN.lat}
      norteGraus={90}
      analise={[]}
      insolacaoMinimaH={null}
      temLote
      nomeDoPavimento="Térreo"
      onSelecionar={() => {}}
      prediosDoMapa={p}
    />,
  );

describe('Prédios do mapa na Insolação', () => {
  it('sem georreferência: desligado, com o motivo escrito e no title', () => {
    const motivo = 'Georreferencie o estudo (Terreno › Dados do lote) para buscar os prédios do mapa em volta dele.';
    montar({ dados: null, motivo, onBuscar: vi.fn() });
    const b = screen.getByTestId('buscar-predios-do-mapa');
    expect(b).toBeDisabled();
    expect(b.getAttribute('title')).toBe(motivo);
    expect(screen.getByTestId('buscar-predios-motivo').textContent).toBe(motivo);
  });

  it('nunca buscados: diz o que a busca faz e a regra da altura estimada', () => {
    montar({ dados: null, motivo: null, onBuscar: vi.fn() });
    const bloco = screen.getByTestId('predios-do-mapa').textContent ?? '';
    expect(bloco).toContain('Nenhum prédio do mapa neste estudo');
    expect(bloco).toContain('raio de 250 m');
    expect(bloco).toContain('6 m; 3,5 m abaixo de 70 m²; 8,5 m acima de 350 m²');
    expect(screen.queryByTestId('predios-do-mapa-uso')).toBeNull();
    expect(screen.getByTestId('buscar-predios-do-mapa').textContent).toBe('Buscar prédios do mapa');
  });

  it('gravados: o resumo por origem da altura, a versão, a data e a atribuição; o botão vira "Buscar de novo"', () => {
    montar({ dados: gravados, motivo: null, onBuscar: vi.fn() });
    const resumo = screen.getByTestId('predios-do-mapa-resumo').textContent ?? '';
    expect(resumo).toContain('3 prédio(s) num raio de 250 m: 1 com a altura do mapa, 0 pelos andares, 2 com a altura estimada');
    expect(resumo).toContain('Overture 2026-11-18.0, buscados em 13/12/2026');
    expect(screen.getByTestId('predios-do-mapa-uso').textContent).toBe(
      'Usados na Maquete (todos), no sol desta gaveta (até 60 m do lote) e no Espelho 3D (até 200 m, ao enviar o entorno). O prédio de dentro do lote fica de fora. Para corrigir a altura de um, clique nele no 3D.',
    );
    expect(screen.getByTestId('predios-do-mapa').textContent).toContain('© Overture Maps Foundation');
    expect(screen.getByTestId('buscar-predios-do-mapa').textContent).toBe('Buscar de novo');
  });

  it('a busca mostra o texto de quem gravou; a falha mostra o motivo', async () => {
    const onBuscar = vi.fn(async () => '812 prédio(s) do mapa gravados no estudo (Overture 2026-11-18.0).');
    const { unmount } = montar({ dados: null, motivo: null, onBuscar });
    fireEvent.click(screen.getByTestId('buscar-predios-do-mapa'));
    expect(await screen.findByText('812 prédio(s) do mapa gravados no estudo (Overture 2026-11-18.0).')).toBeTruthy();
    expect(onBuscar).toHaveBeenCalledTimes(1);
    unmount();

    montar({ dados: null, motivo: null, onBuscar: vi.fn(async () => Promise.reject(new Error('sem conexão com o Overture Maps'))) });
    fireEvent.click(screen.getByTestId('buscar-predios-do-mapa'));
    expect((await screen.findByRole('alert')).textContent).toBe('Os prédios não vieram: sem conexão com o Overture Maps.');
  });
});
