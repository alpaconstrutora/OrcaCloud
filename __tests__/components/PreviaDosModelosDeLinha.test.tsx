// @vitest-environment jsdom
/**
 * PRÉVIAS DO GUARDA-CORPO, DO MURO E DA VAGA NO EDITOR DE MODELOS (12/12/2026,
 * `docs/planos/2026-12-12-guarda-corpo-muro-vaga-no-editor-comum.md`). Um desenho sintético feito pelo próprio kernel; a
 * vista de frente (guarda-corpo, muro) ou a planta (vaga) em SVG; o 3D pequeno e preguiçoso — a vaga não tem 3D (o
 * visualizador não desenha a demarcação de piso) e a prévia diz isso. Dados sintéticos.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// O 3D não roda no jsdom: a prévia só precisa dizer que o tem.
vi.mock('../../components/espelho3d/webglDisponivel', () => ({ webglDisponivel: () => false }));

import PreviaDoGuardaCorpo, { desenhoDoGuardaCorpo } from '../../components/blueprint/PreviaDoGuardaCorpo';
import PreviaDoMuro, { desenhoDoMuro } from '../../components/blueprint/PreviaDoMuro';
import PreviaDaVaga from '../../components/blueprint/PreviaDaVaga';
import { pecasPadrao, solidosDoGuardaCorpo } from '../../utils/blueprintGuardaCorpoPecas';

describe('prévia do guarda-corpo', () => {
  const pecas = pecasPadrao('GUARDA_CORPO', 'VIDRO', 1100, 50);

  it('vista de frente: um retângulo por sólido da conta única das peças', () => {
    const gc = { nome: 'GC · 110', tipo: 'GUARDA_CORPO' as const, material: 'VIDRO' as const, alturaMm: 1100, espessuraMm: 50, pecas };
    const model = desenhoDoGuardaCorpo(gc)!;
    const esperado = solidosDoGuardaCorpo(model.guardaCorpos![0], []).length;
    render(<PreviaDoGuardaCorpo guardaCorpo={gc} />);
    expect(screen.getByRole('img', { name: 'Vista de frente de GC · 110' })).toBeTruthy();
    expect(screen.getAllByTestId('peca-da-previa')).toHaveLength(esperado);
    expect(screen.getByText(/O 3D não abre neste navegador/)).toBeTruthy();
  });

  it('sem peças: a placa simples, e o texto diz isso', () => {
    render(<PreviaDoGuardaCorpo guardaCorpo={{ nome: 'GC', tipo: 'GUARDA_CORPO', material: 'METALICO', alturaMm: 1100, espessuraMm: 50 }} />);
    expect(screen.getAllByTestId('peca-da-previa')).toHaveLength(1);
    expect(screen.getByText(/Sem peças detalhadas/)).toBeTruthy();
  });

  it('a peça que não cabe na altura da variação não desenha, e a prévia avisa', () => {
    const baixo = { nome: 'GC · 12', tipo: 'GUARDA_CORPO' as const, material: 'VIDRO' as const, alturaMm: 120, espessuraMm: 50, pecas };
    render(<PreviaDoGuardaCorpo guardaCorpo={baixo} />);
    expect(screen.getByText(/não cabe(m)? nesta altura/)).toBeTruthy();
  });

  it('medida inválida: pede para completar', () => {
    render(<PreviaDoGuardaCorpo guardaCorpo={{ nome: 'GC', tipo: 'GUARDA_CORPO', material: 'VIDRO', alturaMm: NaN, espessuraMm: 50 }} />);
    expect(screen.getByText('Complete altura e espessura para ver a prévia.')).toBeTruthy();
  });
});

describe('prévia do muro', () => {
  it('mureta com grade: a mureta embaixo e as barras da grade em cima', () => {
    const muro = { nome: 'Divisa · 200', tipo: 'MURETA_COM_GRADE' as const, alturaMm: 2000, espessuraMm: 150, alturaDaMuretaMm: 600 };
    expect(desenhoDoMuro(muro)!.muros![0]).toMatchObject({ alturaDaMuretaMm: 600 });
    render(<PreviaDoMuro muro={muro} />);
    expect(screen.getByRole('img', { name: 'Vista de frente de Divisa · 200' })).toBeTruthy();
    expect(screen.getByTestId('alvenaria-da-previa')).toBeTruthy();
    expect(screen.getAllByTestId('barra-da-previa').length).toBeGreaterThan(5);
  });

  it('alvenaria: sem barras', () => {
    render(<PreviaDoMuro muro={{ nome: 'M', tipo: 'ALVENARIA', alturaMm: 2000, espessuraMm: 150 }} />);
    expect(screen.getByTestId('alvenaria-da-previa')).toBeTruthy();
    expect(screen.queryAllByTestId('barra-da-previa')).toHaveLength(0);
  });

  it('mureta acima do muro: o kernel recusa e a prévia pede para completar', () => {
    render(<PreviaDoMuro muro={{ nome: 'M', tipo: 'MURETA_COM_GRADE', alturaMm: 500, espessuraMm: 150, alturaDaMuretaMm: 600 }} />);
    expect(screen.getByText(/para ver a prévia/)).toBeTruthy();
  });
});

describe('prévia da vaga', () => {
  it('planta com as medidas; diz que a vaga não aparece no 3D', () => {
    render(<PreviaDaVaga vaga={{ nome: 'PCD · 370 × 500', tipo: 'PCD', larguraMm: 3700, comprimentoMm: 5000 }} />);
    expect(screen.getByRole('img', { name: 'Planta de PCD · 370 × 500' })).toBeTruthy();
    expect(screen.getByText(/3,70 × 5,00 m/)).toBeTruthy();
    expect(screen.getByText(/A vaga não aparece no 3D/)).toBeTruthy();
  });
});
