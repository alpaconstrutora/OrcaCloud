// @vitest-environment jsdom
/**
 * PLANTA DE FUNDO NOS PAVIMENTOS (12/12/2026) — o painel.
 *
 * Pedido: *"avalie se o gerenciamento da planta de fundo importado poderia ser
 * gerenciada no painel lateral sessão pavimentos. assim cada pavimento teria
 * sua planta de fundo, podendo ser ocultado / exbido assim como é feito com a
 * sessao camadas"* — e o usuário: *"de acordo"*.
 *
 * Cada pavimento com prancha ganha uma seta que abre as pranchas dele; cada
 * prancha tem olho, meio-tom, opacidade, aferir, tornar ativa e remover (com
 * confirmação). Dados sintéticos.
 */
import React, { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const confirmar = vi.hoisted(() => vi.fn(async (_o: { title: string; message?: string }) => false));
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => confirmar }));

import PainelPavimentos, { type FundoDosPavimentos } from '../../components/blueprint/PainelPavimentos';
import { emptyModel, type BlueprintModel, type Level } from '../../utils/blueprintKernel';
import type { UnderlayRow } from '../../services/blueprintUnderlayService';
import type { EstadosDasPranchas } from '../../utils/blueprintPranchasDeFundo';

function nivel(id: string, name: string, elevationMm: number, over: Partial<Level> = {}): Level {
  return { id, uid: `uid-${id}`, name, elevationMm, defaultHeightMm: 2800, ...over } as Level;
}

function prancha(id: string, level_id: string | null, over: Partial<UnderlayRow> = {}): UnderlayRow {
  return {
    id,
    study_id: 'std_1',
    organization_id: 'org_1',
    level_id,
    storage_path: `org_1/std_1/${id}.png`,
    nome_arquivo: `${id}.png`,
    nome: `Prancha ${id}`,
    ordem: 0,
    file_sha256: id,
    pdf_pagina: null,
    origem_x_mm: 0,
    origem_y_mm: 0,
    mm_por_pixel: 10,
    rotacao_mrad: 0,
    calib_p1_px: 0,
    calib_p1_py: 0,
    calib_p2_px: 100,
    calib_p2_py: 0,
    calib_distancia_mm: 1000,
    calib_alinhado: false,
    escala_desenho: null,
    opacidade: 0.55,
    created_at: '',
    updated_at: '',
    ...over,
  };
}

function modelo(levels: Level[]): BlueprintModel {
  return { ...emptyModel(), levels };
}

const TERREO = nivel('L0', 'Térreo', 0);
const SUPERIOR = nivel('L1', 'Superior', 2800);

interface Opcoes {
  levels?: Level[];
  pranchas?: UnderlayRow[];
  nivelAtivoId?: string;
  naTelaId?: string | null;
  modoVista?: boolean;
  estadosIniciais?: EstadosDasPranchas;
  ocupado?: boolean;
}

function montar(o: Opcoes = {}) {
  const levels = o.levels ?? [TERREO, SUPERIOR];
  const pranchas = o.pranchas ?? [prancha('p1', 'L0', { nome: 'Térreo aprovado' })];
  const spies = {
    onEstados: vi.fn(),
    onOpacidade: vi.fn(),
    onTornarAtiva: vi.fn(),
    onAferir: vi.fn(),
    onDeclararEscala: vi.fn(),
    onDeclararMmPorPixel: vi.fn(),
    onRemover: vi.fn(),
    onMover: vi.fn(),
  };
  function Controlado() {
    const [estados, setEstados] = useState<EstadosDasPranchas>(o.estadosIniciais ?? {});
    const fundo: FundoDosPavimentos = {
      pranchas,
      ativaDoNivel: (id) => pranchas.find((p) => p.level_id === id)?.id ?? null,
      naTelaId: o.naTelaId === undefined ? (pranchas.find((p) => p.level_id === (o.nivelAtivoId ?? 'L0'))?.id ?? null) : o.naTelaId,
      estados,
      onEstados: (e) => {
        spies.onEstados(e);
        setEstados(e);
      },
      opacidadeDe: (id) => pranchas.find((p) => p.id === id)?.opacidade ?? 0.55,
      onOpacidade: spies.onOpacidade,
      onTornarAtiva: spies.onTornarAtiva,
      calibrando: false,
      onAferir: spies.onAferir,
      onDeclararEscala: spies.onDeclararEscala,
      onDeclararMmPorPixel: spies.onDeclararMmPorPixel,
      onRemover: spies.onRemover,
      onMover: spies.onMover,
      ocupado: o.ocupado ?? false,
    };
    return (
      <PainelPavimentos
        model={modelo(levels)}
        modoVista={o.modoVista ?? false}
        nivelAtivoId={o.nivelAtivoId ?? 'L0'}
        onEscolherAtivo={() => {}}
        niveisVisiveis={levels.map((l) => l.id)}
        onNiveisVisiveis={() => {}}
        run={() => []}
        adicionando={false}
        onAdicionando={() => {}}
        fundo={fundo}
      />
    );
  }
  render(<Controlado />);
  return spies;
}

/** Abre os detalhes do pavimento (14/12/2026: a seta é a dos detalhes; o ativo já nasce aberto). */
const expandir = async (nome: string) => {
  const seta = screen.getByRole('button', { name: new RegExp(`^(Expandir|Recolher) detalhes de ${nome}$`) });
  if (seta.getAttribute('aria-expanded') !== 'true') await userEvent.click(seta);
};

beforeEach(() => {
  confirmar.mockReset();
  confirmar.mockResolvedValue(false);
});

describe('PainelPavimentos · seta e ícone de quem tem fundo', () => {
  it('pavimento COM prancha tem o ícone; SEM prancha, não (a seta dos detalhes todos têm)', () => {
    montar();
    expect(screen.getByTestId('tem-fundo-L0')).toBeInTheDocument();
    expect(screen.queryByTestId('tem-fundo-L1')).toBeNull();
    expect(screen.getByRole('button', { name: 'Expandir detalhes de Superior' })).toBeInTheDocument();
  });

  it('fechado, o pavimento não mostra as pranchas; a seta abre as daquele pavimento', async () => {
    montar({ nivelAtivoId: 'L1' });
    expect(screen.queryByText('Térreo aprovado')).toBeNull();
    await expandir('Térreo');
    const lista = screen.getByRole('list', { name: 'Plantas de fundo de Térreo' });
    expect(within(lista).getByText('Térreo aprovado')).toBeInTheDocument();
  });

  it('MODO VISTA: nada da planta de fundo (ela só é desenhada na planta)', () => {
    montar({ modoVista: true });
    expect(screen.queryByRole('button', { name: /plantas de fundo/ })).toBeNull();
    expect(screen.queryByTestId('tem-fundo-L0')).toBeNull();
  });

  it('sem a prop `fundo` o painel continua como antes', () => {
    render(
      <PainelPavimentos
        model={modelo([TERREO])}
        modoVista={false}
        nivelAtivoId="L0"
        onEscolherAtivo={() => {}}
        niveisVisiveis={['L0']}
        onNiveisVisiveis={() => {}}
        run={() => []}
        adicionando={false}
        onAdicionando={() => {}}
      />,
    );
    expect(screen.getByText('Térreo')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /plantas de fundo/ })).toBeNull();
  });
});

describe('PainelPavimentos · olho e meio-tom (como em Camadas)', () => {
  it('o olho oculta e mostra a prancha', async () => {
    const s = montar();
    await expandir('Térreo');
    await userEvent.click(screen.getByRole('button', { name: 'Ocultar Térreo aprovado' }));
    expect(s.onEstados).toHaveBeenLastCalledWith({ p1: 'OCULTA' });
    await userEvent.click(screen.getByRole('button', { name: 'Exibir Térreo aprovado' }));
    expect(s.onEstados).toHaveBeenLastCalledWith({});
  });

  it('o meio-tom deixa a prancha clara, por baixo do desenho', async () => {
    const s = montar();
    await expandir('Térreo');
    await userEvent.click(screen.getByRole('button', { name: /Térreo aprovado em meio-tom/ }));
    expect(s.onEstados).toHaveBeenLastCalledWith({ p1: 'ATENUADA' });
    expect(screen.getByRole('button', { name: 'Tirar Térreo aprovado do meio-tom' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('pavimento com TODAS as pranchas ocultas: o ícone diz isso', () => {
    montar({ estadosIniciais: { p1: 'OCULTA' } });
    expect(screen.getByTestId('tem-fundo-L0')).toHaveAttribute('title', expect.stringMatching(/oculta/));
  });
});

describe('PainelPavimentos · opacidade, aferir, escala e tornar ativa', () => {
  it('a opacidade EXIBE porcento e DEVOLVE fração, por prancha', async () => {
    const s = montar();
    await expandir('Térreo');
    const campo = screen.getByLabelText('Opacidade de Térreo aprovado') as HTMLInputElement;
    expect(campo.value).toBe('55');
    fireEvent.change(campo, { target: { value: '80' } });
    expect(s.onOpacidade).toHaveBeenCalledWith('p1', 0.8);
  });

  it('Aferir escala na prancha que está na tela', async () => {
    const s = montar();
    await expandir('Térreo');
    await userEvent.click(screen.getByRole('button', { name: 'Aferir a escala de Térreo aprovado' }));
    expect(s.onAferir).toHaveBeenCalled();
  });

  it('Aferir DESLIGADO em prancha de outro pavimento, dizendo por quê', async () => {
    montar({ pranchas: [prancha('p1', 'L0'), prancha('p2', 'L1', { nome: 'Cobertura' })], nivelAtivoId: 'L0' });
    await expandir('Superior');
    const botao = screen.getByRole('button', { name: 'Aferir a escala de Cobertura' });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAttribute('title', expect.stringContaining('Abra o pavimento "Superior"'));
  });

  it('Aferir DESLIGADO com a prancha oculta, dizendo por quê', async () => {
    montar({ estadosIniciais: { p1: 'OCULTA' } });
    await expandir('Térreo');
    const botao = screen.getByRole('button', { name: 'Aferir a escala de Térreo aprovado' });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAttribute('title', expect.stringMatching(/Mostre a prancha/));
  });

  it('prancha sem escala ganha o marcador "sem escala"', async () => {
    montar({ pranchas: [prancha('p1', 'L0', { nome: 'Foto', calib_distancia_mm: null, calib_p1_px: null, calib_p2_px: null })] });
    await expandir('Térreo');
    expect(screen.getByText('sem escala')).toBeInTheDocument();
  });

  it('ESCALA DECLARADA só para prancha de PDF, aplicada no Enter', async () => {
    const s = montar({ pranchas: [prancha('p1', 'L0', { nome: 'Projeto p.2', pdf_pagina: 2 })] });
    await expandir('Térreo');
    const campo = screen.getByLabelText('Escala do desenho de Projeto p.2');
    await userEvent.type(campo, '50{Enter}');
    expect(s.onDeclararEscala).toHaveBeenCalledWith(50);
  });

  it('prancha de DXF: o mm por pixel mora na linha da prancha (vírgula aceita, Enter aplica); a imagem não tem', async () => {
    // 16/12/2026: a faixa verde "Escala exata, vinda do arquivo…" ocupava 3 linhas, fixa, sobre o desenho.
    const DXF = { calib_p1_px: 0, calib_p1_py: 0, calib_p2_px: 100, calib_p2_py: 0, calib_alinhado: true, mm_por_pixel: 18.208 };
    const s = montar({ pranchas: [prancha('p1', 'L0', { nome: 'Planta DXF', ...DXF })] });
    await expandir('Térreo');
    const campo = screen.getByLabelText('Milímetros por pixel de Planta DXF');
    expect(campo).toHaveAttribute('placeholder', '18,208');
    await userEvent.type(campo, '1,8636{Enter}');
    expect(s.onDeclararMmPorPixel).toHaveBeenCalledWith(1.8636);
  });

  it('imagem comum (não DXF) não oferece o mm por pixel', async () => {
    montar();
    await expandir('Térreo');
    expect(screen.queryByLabelText(/Milímetros por pixel/)).toBeNull();
  });

  it('imagem (não PDF) não oferece escala declarada', async () => {
    montar();
    await expandir('Térreo');
    expect(screen.queryByLabelText(/Escala do desenho/)).toBeNull();
  });

  it('com DUAS pranchas no pavimento, escolhe-se qual aparece', async () => {
    const s = montar({ pranchas: [prancha('p1', 'L0', { nome: 'Térreo A' }), prancha('p2', 'L0', { nome: 'Térreo B' })] });
    await expandir('Térreo');
    const a = screen.getByRole('radio', { name: 'Mostrar Térreo A neste pavimento' });
    const b = screen.getByRole('radio', { name: 'Mostrar Térreo B neste pavimento' });
    expect(a).toBeChecked();
    expect(b).not.toBeChecked();
    await userEvent.click(b);
    expect(s.onTornarAtiva).toHaveBeenCalledWith('p2');
  });

  it('com UMA só, não há escolha', async () => {
    montar();
    await expandir('Térreo');
    expect(screen.queryByRole('radio', { name: /neste pavimento/ })).toBeNull();
  });
});

describe('PainelPavimentos · remover pede confirmação', () => {
  it('cancelar não remove', async () => {
    const s = montar();
    await expandir('Térreo');
    await userEvent.click(screen.getByRole('button', { name: 'Remover Térreo aprovado' }));
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(confirmar.mock.calls[0][0].title).toMatch(/Térreo aprovado/);
    expect(s.onRemover).not.toHaveBeenCalled();
  });

  it('confirmar remove', async () => {
    confirmar.mockResolvedValue(true);
    const s = montar();
    await expandir('Térreo');
    await userEvent.click(screen.getByRole('button', { name: 'Remover Térreo aprovado' }));
    expect(s.onRemover).toHaveBeenCalledWith('p1');
  });

  it('prancha de DWG/DXF: a confirmação avisa que o desenho guardado sai junto', async () => {
    montar({ pranchas: [prancha('p1', 'L0', { nome: 'fundo · casa.dxf', nome_arquivo: 'casa.dxf' })] });
    await expandir('Térreo');
    await userEvent.click(screen.getByRole('button', { name: 'Remover fundo · casa.dxf' }));
    expect(confirmar.mock.calls[0][0].message).toMatch(/desenho DWG\/DXF guardado/);
  });

  it('prancha de imagem: a confirmação não fala de DWG/DXF', async () => {
    montar();
    await expandir('Térreo');
    await userEvent.click(screen.getByRole('button', { name: 'Remover Térreo aprovado' }));
    expect(confirmar.mock.calls[0][0].message).not.toMatch(/DWG/);
    expect(confirmar.mock.calls[0][0].message).toMatch(/medições traçadas nela continuam/);
  });
});

describe('PainelPavimentos · pavimento tipo e sem pavimento', () => {
  it('CÓPIA sem prancha própria não repete as sublinhas: diz que usa a do tipo', async () => {
    const tipo = nivel('T', 'Tipo', 2800);
    const copia = nivel('C', 'Tipo 2', 5600, { tipoDeId: 'T' });
    montar({ levels: [TERREO, tipo, copia], pranchas: [prancha('pt', 'T', { nome: 'Planta tipo' })] });
    await expandir('Tipo 2');
    expect(screen.queryByRole('list', { name: 'Plantas de fundo de Tipo 2' })).toBeNull();
    expect(screen.getByTestId('fundo-do-tipo-C')).toHaveTextContent('planta de fundo do tipo Tipo');
  });

  it('SEM PAVIMENTO: linha no fim só quando houver (pavimento removido), com remover', async () => {
    confirmar.mockResolvedValue(true);
    const s = montar({ pranchas: [prancha('p1', 'L0'), prancha('orfa', 'L_REMOVIDO', { nome: 'Corte AA' })] });
    const linha = screen.getByRole('button', { name: 'Expandir as plantas de fundo de Sem pavimento' });
    await userEvent.click(linha);
    const lista = screen.getByRole('list', { name: 'Plantas de fundo de Sem pavimento' });
    expect(within(lista).getByText('Corte AA')).toBeInTheDocument();
    await userEvent.click(within(lista).getByRole('button', { name: 'Remover Corte AA' }));
    expect(s.onRemover).toHaveBeenCalledWith('orfa');
  });

  it('sem órfãs, não há a linha "Sem pavimento"', () => {
    montar();
    expect(screen.queryByText('Sem pavimento')).toBeNull();
  });
});

describe('PainelPavimentos · mover a prancha de pavimento (13/12/2026)', () => {
  it('o seletor Pavimento mostra o atual; escolher outro chama onMover', async () => {
    const s = montar();
    await expandir('Térreo');
    const seletor = screen.getByRole('combobox', { name: 'Pavimento de Térreo aprovado' });
    expect(seletor).toHaveValue('L0');
    await userEvent.selectOptions(seletor, 'L1');
    expect(s.onMover).toHaveBeenCalledWith('p1', 'L1');
  });

  it('as opções vão de cima para baixo e as CÓPIAS do tipo ficam fora (elas usam a prancha do tipo)', async () => {
    const tipo = nivel('T', 'Tipo', 2800);
    const copia = nivel('C', 'Tipo 2', 5600, { tipoDeId: 'T' });
    montar({ levels: [TERREO, tipo, copia] });
    await expandir('Térreo');
    const seletor = screen.getByRole('combobox', { name: 'Pavimento de Térreo aprovado' });
    const opcoes = within(seletor).getAllByRole('option').map((o) => o.textContent);
    expect(opcoes).toEqual(['Tipo', 'Térreo']);
  });

  it('a ÓRFÃ (Sem pavimento) ganha o seletor e pode ir para um pavimento', async () => {
    const s = montar({ pranchas: [prancha('p1', 'L0'), prancha('orfa', 'L_REMOVIDO', { nome: 'Corte AA' })] });
    await userEvent.click(screen.getByRole('button', { name: 'Expandir as plantas de fundo de Sem pavimento' }));
    const seletor = screen.getByRole('combobox', { name: 'Pavimento de Corte AA' });
    expect(seletor).toHaveValue('');
    expect(within(seletor).getByRole('option', { name: 'Sem pavimento' })).toBeDisabled();
    await userEvent.selectOptions(seletor, 'L1');
    expect(s.onMover).toHaveBeenCalledWith('orfa', 'L1');
  });

  it('com outra operação em andamento o seletor fica desligado e diz por quê', async () => {
    montar({ ocupado: true });
    await expandir('Térreo');
    const seletor = screen.getByRole('combobox', { name: 'Pavimento de Térreo aprovado' });
    expect(seletor).toBeDisabled();
    expect(seletor.closest('[title]')).toHaveAttribute('title', expect.stringMatching(/Aguarde/));
  });
});
