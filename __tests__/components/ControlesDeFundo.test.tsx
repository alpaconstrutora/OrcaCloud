// @vitest-environment jsdom
/**
 * Planta de fundo — os controles e o aviso.
 *
 * A classe alvo é a de sempre: **ação apresentada que não funciona**, e aqui há
 * uma variante pior — o desenho que PARECE certo. Uma planta de fundo sem escala
 * aferida deixa traçar normalmente, com aparência perfeita, e produz geometria
 * fora de escala. Nada na tela denuncia isso a não ser o aviso.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import ControlesDeFundo, { ResumoDaAfericao } from '../../components/blueprint/ControlesDeFundo';
import type { UnderlayRow } from '../../services/blueprintUnderlayService';
import { calibrar } from '../../utils/blueprintUnderlay';

const P1 = { px: 100, py: 400 };
const P2 = { px: 500, py: 400 };
const UNDERLAY = calibrar({ p1: P1, p2: P2, distanciaMm: 4000 });

function linha(over: Partial<UnderlayRow> = {}): UnderlayRow {
  return {
    id: 'und_1',
    study_id: 'std_1',
    organization_id: 'org_1',
    level_id: 'lvl_0001',
    storage_path: 'org_1/std_1/abc.png',
    nome_arquivo: 'planta.pdf',
    nome: 'planta.pdf · p.2',
    ordem: 0,
    file_sha256: 'abc123',
    pdf_pagina: 2,
    origem_x_mm: UNDERLAY.origemXMm,
    origem_y_mm: UNDERLAY.origemYMm,
    mm_por_pixel: UNDERLAY.mmPorPixel,
    rotacao_mrad: UNDERLAY.rotacaoMrad,
    calib_p1_px: P1.px,
    calib_p1_py: P1.py,
    calib_p2_px: P2.px,
    calib_p2_py: P2.py,
    calib_distancia_mm: 4000,
    calib_alinhado: false,
    opacidade: 0.55,
    created_at: '',
    updated_at: '',
    ...over,
  };
}

function montar(over: Partial<React.ComponentProps<typeof ControlesDeFundo>> = {}) {
  const props = {
    linha: null,
    ocupado: false,
    totalPaginas: 1,
    onImportar: vi.fn(),
    ...over,
  };
  render(<ControlesDeFundo {...props} />);
  return props;
}

/**
 * PLANTA DE FUNDO NOS PAVIMENTOS (12/12/2026): o ribbon Inserir › Referência
 * fica SÓ com importar. Escolher a prancha, escala, aferir, opacidade, ocultar
 * e remover passaram para o painel Pavimentos (guia §18.1, "uma operação, um
 * lugar") — ver `PainelPavimentosFundo.test.tsx`.
 */
describe('ControlesDeFundo · o ribbon só importa', () => {
  it('sem fundo: o botão de importar', () => {
    montar();
    expect(screen.getByRole('button', { name: /planta de fundo/i })).toBeInTheDocument();
  });

  it('COM fundo: nem lixeira, nem opacidade, nem aferir, nem seletor, nem escala', () => {
    const l = linha();
    montar({ linha: l });
    expect(screen.queryByRole('button', { name: /remover/i })).toBeNull();
    expect(screen.queryByLabelText(/opacidade/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /aferir/i })).toBeNull();
    expect(screen.queryByLabelText(/prancha ativa/i)).toBeNull();
    expect(screen.queryByLabelText(/escala do desenho/i)).toBeNull();
  });

  it('IMPORTAR ACRESCENTA, e não substitui', () => {
    // O rótulo é a única coisa na tela que diz o que o botão faz com a prancha
    // que já existe. Enquanto ele dizia "Trocar fundo", a promessa era a de
    // SUBSTITUIR — e a aferição da primeira, que é trabalho manual, ia junto.
    montar({ linha: linha() });
    expect(screen.getByRole('button', { name: /acrescentar prancha/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /trocar fundo/i })).not.toBeInTheDocument();
  });

  it('o botão diz onde a prancha entra e onde ela se gerencia', () => {
    montar({ linha: linha() });
    expect(screen.getByRole('button', { name: /acrescentar prancha/i }).title).toMatch(/pavimento ativo.*painel Pavimentos/);
  });

  it('a escolha de página só aparece em PDF de mais de uma página', () => {
    montar({ linha: linha(), totalPaginas: 1 });
    expect(screen.queryByLabelText(/página do pdf/i)).not.toBeInTheDocument();
  });

  it('com várias páginas, a escolha aparece e é limitada ao total', () => {
    montar({ linha: linha(), totalPaginas: 12 });
    const campo = screen.getByLabelText(/página do pdf/i);
    expect(campo).toHaveAttribute('max', '12');
    expect(screen.getByText(/de 12/)).toBeInTheDocument();
  });

  it('o arquivo escolhido vai ao pai com a página', () => {
    const props = montar({ totalPaginas: 3 });
    fireEvent.change(screen.getByLabelText(/página do pdf/i), { target: { value: '2' } });
    const arq = new File(['x'], 'planta.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText('Arquivo da planta de fundo'), { target: { files: [arq] } });
    expect(props.onImportar).toHaveBeenCalledWith(arq, 2);
  });
});

describe('ResumoDaAfericao · o desenho que parece certo', () => {
  it('SEM AFERIÇÃO, AVISA QUE O TRAÇADO SAI FORA DE ESCALA', () => {
    // É o defeito silencioso deste recurso: dá para traçar normalmente sobre uma
    // imagem sem escala, com aparência perfeita, e todo o quantitativo depois
    // fica errado. Nada mais na tela denuncia.
    render(
      <ResumoDaAfericao
        linha={linha({ calib_distancia_mm: null, calib_p1_px: null, calib_p2_px: null })}
        underlay={UNDERLAY}
      />,
    );
    expect(screen.getByText(/ainda NÃO aferida/i)).toBeInTheDocument();
  });

  it('o aviso sobre raster fica VISÍVEL, não escondido em ajuda', () => {
    // A escala aferida num canto da folha pode não valer no outro, e nenhuma
    // conta detecta isso.
    render(<ResumoDaAfericao linha={linha()} underlay={UNDERLAY} />);
    expect(screen.getByText(/pode não valer no resto da folha/i)).toBeInTheDocument();
  });

  it('mostra a aferição por extenso e a confere de volta', () => {
    // Guardar só o mm/px tornaria impossível saber QUAL cota foi clicada. E
    // conferir de volta é a verificação que o usuário faria com o escalímetro.
    render(<ResumoDaAfericao linha={linha()} underlay={UNDERLAY} />);

    // A distância declarada vem em negrito; a conferida, no texto corrido. As
    // duas dizem "4,00 m", daí a busca por papel em vez de por texto solto.
    expect(screen.getByText('4,00 m').tagName).toBe('STRONG');
    expect(screen.getByText(/confere em 4,00 m/)).toBeInTheDocument();
    // 4000 mm em 400 px = 10 mm por pixel.
    expect(screen.getByText(/10,00 mm por pixel/)).toBeInTheDocument();
  });

  it('avisa quando a planta foi endireitada pela referência', () => {
    render(
      <ResumoDaAfericao linha={linha({ calib_alinhado: true })} underlay={UNDERLAY} />,
    );
    expect(screen.getByText(/planta alinhada pela referência/i)).toBeInTheDocument();
  });
});

/**
 * O FUNDO QUE VEIO DO ARQUIVO (P2.57).
 *
 * ⚠️ O relato: importando um DXF, a tela dizia "a escala aferida num ponto
 * pode não valer no resto da folha" e "equivale a 1:110,1 num escaneamento de
 * 150 dpi", e o usuário perguntou se devia declarar 1:110,1 — com as paredes
 * certas. Declarar 1:100 teria encolhido a imagem 9%.
 *
 * Os números são os do banco dele: 4097 px, 18,636 mm/px, p1 (0,0) → p2 (4097,0).
 */
describe('ResumoDaAfericao · fundo vindo do arquivo', () => {
  const DO_DXF = {
    pdf_pagina: null,
    calib_p1_px: 0,
    calib_p1_py: 0,
    calib_p2_px: 4097,
    calib_p2_py: 0,
    calib_alinhado: true,
    calib_distancia_mm: 76350.1,
  };
  const U = { origemXMm: 0, origemYMm: 0, mmPorPixel: 18.636, rotacaoMrad: 0 };

  it('⚠️ não repete o alarme de escaneamento nem a escala "equivalente"', () => {
    render(<ResumoDaAfericao linha={linha(DO_DXF)} underlay={U} />);
    expect(screen.queryByText(/pode não valer no resto da folha/i)).toBeNull();
    expect(screen.queryByText(/num escaneamento de 150 dpi/i)).toBeNull();
    expect(screen.queryByText(/1:110/)).toBeNull();
  });

  it('diz que a escala é exata e de onde ela veio', () => {
    render(<ResumoDaAfericao linha={linha(DO_DXF)} underlay={U} />);
    const bloco = screen.getByTestId('fundo-do-arquivo');
    expect(bloco).toHaveTextContent('exata, vinda do arquivo');
    expect(bloco).toHaveTextContent('18,636 mm por pixel');
    expect(bloco).toHaveTextContent('sem clique e sem papel para distorcer');
    // E explica por que não há "1:100" a declarar.
    expect(bloco).toHaveTextContent('escala de impressão é coisa de papel');
  });

  it('o ajuste oferecido é o mm por pixel, aplicado no Enter', async () => {
    const user = userEvent.setup();
    const onDeclararMmPorPixel = vi.fn();
    render(<ResumoDaAfericao linha={linha(DO_DXF)} underlay={U} onDeclararMmPorPixel={onDeclararMmPorPixel} />);
    const campo = screen.getByLabelText(/Milímetros por pixel/i);
    await user.type(campo, '1,8636');
    await user.keyboard('{Enter}');
    // Vírgula aceita: é como se digita número em português.
    expect(onDeclararMmPorPixel).toHaveBeenCalledWith(1.8636);
  });

  it('o fundo de PDF continua no caminho antigo, com o aviso e a escala 1:N', () => {
    render(<ResumoDaAfericao linha={linha({ ...DO_DXF, pdf_pagina: 1 })} underlay={U} />);
    expect(screen.queryByTestId('fundo-do-arquivo')).toBeNull();
    expect(screen.getByText(/pode não valer no resto da folha/i)).toBeInTheDocument();
  });
});

describe('ControlesDeFundo · ortofoto georreferenciada (A3)', () => {
  it('sem o callback, não há o botão; com ele, os arquivos escolhidos (vários) vão juntos', () => {
    montar();
    expect(screen.queryByRole('button', { name: /^ortofoto$/i })).toBeNull();
  });

  it('o botão explica o que escolher e manda TODOS os arquivos da seleção', () => {
    const onImportarOrtofoto = vi.fn();
    montar({ onImportarOrtofoto });
    const botao = screen.getByRole('button', { name: /^ortofoto$/i });
    expect(botao.title).toMatch(/GeoTIFF.*world file.*\.prj.*sem aferir/);
    const input = screen.getByLabelText('Arquivos da ortofoto georreferenciada') as HTMLInputElement;
    expect(input.multiple).toBe(true);
    expect(input.accept).toContain('.tfw');
    const img = new File(['x'], 'orto.png', { type: 'image/png' });
    const pgw = new File(['0.5'], 'orto.pgw');
    fireEvent.change(input, { target: { files: [img, pgw] } });
    expect(onImportarOrtofoto).toHaveBeenCalledWith([img, pgw]);
  });
});
