// @vitest-environment jsdom
/**
 * Painel do TIPO DE ESQUADRIA (dentro de "Parede selecionada", na abertura).
 *
 * O que se trava aqui é o contrato com o editor, não o visual:
 *
 *   1. dar NOME cria o tipo na abertura; apagar o nome REMOVE;
 *   2. escolher item exige nome antes — o kernel recusa item sem nome;
 *   3. aplicar um tipo salvo devolve o tipo INTEIRO a `onAplicarTipo` (é o
 *      editor que faz o lote de três comandos);
 *   4. só aparecem os tipos do MESMO kind da abertura;
 *   5. vão livre não tem tipo, e o painel diz isso.
 *
 * O catálogo vai ao Supabase na montagem: mockado, como no painel de camadas.
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import PainelEsquadria from '../../components/blueprint/PainelEsquadria';
import type { Opening } from '../../utils/blueprintKernel';
import type { TipoDeEsquadria } from '../../services/blueprintOpeningTypeService';
import { saveOpeningType } from '../../services/blueprintOpeningTypeService';
import { forEachTargetOrg } from '../../hooks/useOrgContext';
import { AbrirModeloContexto } from '../../components/blueprint/abrirModeloContexto';

const P1: TipoDeEsquadria = {
  id: 't1',
  organizationId: 'org_1',
  nome: 'P1',
  kind: 'door',
  widthMm: 800,
  heightMm: 2100,
  sillMm: 0,
  embutida: false,
  itemCode: '90843',
  descricao: 'Porta semi-oca',
  vidro: null,
  active: true,
  createdAt: '',
  updatedAt: '',
};
const J1: TipoDeEsquadria = { ...P1, id: 't2', nome: 'J1', kind: 'window', widthMm: 1200, heightMm: 1200, sillMm: 900 };

const listOpeningTypes = vi.fn();
vi.mock('../../services/blueprintOpeningTypeService', () => ({
  listOpeningTypes: (...a: unknown[]) => listOpeningTypes(...a),
  saveOpeningType: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../hooks/useOrgContext', () => ({
  useOrgContext: () => ({ orgId: 'org_1' }),
  useOrgWriteTarget: () => ({
    resolveWriteOrg: vi.fn().mockResolvedValue({ kind: 'org', orgId: 'org_1' }),
    orgTargetModal: null,
  }),
  forEachTargetOrg: vi.fn().mockResolvedValue({ ok: 1, failed: [] }),
}));

// O DatabasePickerModal fala com o SINAPI; aqui só interessa que ele exista.
vi.mock('../../components/DatabasePickerModal', () => ({
  default: ({ isOpen, onSelect }: { isOpen: boolean; onSelect: (i: { code: string; description: string }) => void }) =>
    isOpen ? (
      <button type="button" onClick={() => onSelect({ code: '90843', description: 'Porta semi-oca' })}>
        escolher-item-fake
      </button>
    ) : null,
}));

function porta(over: Partial<Opening> = {}): Opening {
  return {
    id: 'opn_1',
    uid: 'u-1',
    wallId: 'wal_1',
    kind: 'door',
    offsetMm: 1500,
    widthMm: 900,
    heightMm: 2100,
    sillMm: 0,
    hingeAtStart: true,
    swingReversed: false,
    embutida: false,
    ...over,
  };
}

function montar(over: Partial<React.ComponentProps<typeof PainelEsquadria>> = {}) {
  const props: React.ComponentProps<typeof PainelEsquadria> = {
    abertura: porta(),
    onEsquadria: vi.fn(),
    onAplicarTipo: vi.fn(),
    onVidro: vi.fn(),
    ...over,
  };
  render(<PainelEsquadria {...props} />);
  return props;
}

beforeEach(() => {
  listOpeningTypes.mockReset();
  listOpeningTypes.mockResolvedValue([P1, J1]);
});

describe('PainelEsquadria · 1. o nome', () => {
  it('dar um nome cria a esquadria na abertura, sem item', async () => {
    const user = userEvent.setup();
    const props = montar();
    const campo = screen.getByLabelText(/Código de projeto/);
    await user.type(campo, 'P1');
    await user.tab();
    expect(props.onEsquadria).toHaveBeenCalledWith({ nome: 'P1', itemCode: '', descricao: '' });
  });

  it('apagar o nome REMOVE o tipo — é o gesto de quem quer a abertura sem tipo', async () => {
    const user = userEvent.setup();
    const props = montar({ abertura: porta({ esquadria: { nome: 'P1', itemCode: '1', descricao: 'x' } }) });
    const campo = screen.getByLabelText(/Código de projeto/);
    await user.clear(campo);
    await user.tab();
    expect(props.onEsquadria).toHaveBeenCalledWith(null);
  });

  it('mostra o nome do tipo, ou o nome derivado quando não há', () => {
    montar();
    // Em CENTÍMETRO desde 23/09/2026 (P2.46): "Porta 90×210", como se fala em projeto.
    expect(screen.getByText('Porta 90×210')).toBeTruthy();
  });
});

describe('PainelEsquadria · 2. o item', () => {
  it('sem nome, o botão de item fica desabilitado — item sem nome não é tipo', () => {
    montar();
    expect((screen.getByText(/Escolher item de catálogo/).closest('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('com nome, escolher o item grava código e descrição mantendo o nome', async () => {
    const user = userEvent.setup();
    const props = montar({ abertura: porta({ esquadria: { nome: 'P1', itemCode: '', descricao: '' } }) });
    await user.click(screen.getByText(/Escolher item de catálogo/));
    await user.click(screen.getByText('escolher-item-fake'));
    expect(props.onEsquadria).toHaveBeenCalledWith({ nome: 'P1', itemCode: '90843', descricao: 'Porta semi-oca' });
  });

  it('avisa que sem item o tipo fica FORA do orçamento', () => {
    montar({ abertura: porta({ esquadria: { nome: 'P1', itemCode: '', descricao: '' } }) });
    expect(screen.getByText(/FORA do/)).toBeTruthy();
  });
});

describe('PainelEsquadria · 3 e 4. aplicar um tipo salvo', () => {
  it('lista só os tipos do MESMO kind, e devolve o tipo inteiro ao aplicar', async () => {
    const user = userEvent.setup();
    const props = montar();
    const select = (await screen.findByLabelText(/Aplicar um tipo de esquadria salvo/)) as HTMLSelectElement;
    await waitFor(() => expect(select.disabled).toBe(false));

    const opcoes = Array.from(select.options).map((o) => o.textContent);
    expect(opcoes.some((t) => t?.includes('P1'))).toBe(true);
    // J1 é janela; a abertura é porta.
    expect(opcoes.some((t) => t?.includes('J1'))).toBe(false);

    await user.selectOptions(select, 't1');
    expect(props.onAplicarTipo).toHaveBeenCalledWith(P1);
  });

  it('sem tipo compatível, o seletor fica desabilitado e diz por quê', async () => {
    listOpeningTypes.mockResolvedValue([J1]);
    montar();
    const select = (await screen.findByLabelText(/Aplicar um tipo de esquadria salvo/)) as HTMLSelectElement;
    await waitFor(() => expect(select.disabled).toBe(true));
    expect(select.title).toMatch(/Nenhum tipo de porta/);
  });
});

describe('PainelEsquadria · 5. vão livre', () => {
  it('não oferece tipo, e diz o motivo', () => {
    montar({ abertura: porta({ kind: 'passage' }) });
    expect(screen.getByText(/não há caixilho a orçar/)).toBeTruthy();
    expect(screen.queryByLabelText(/Código de projeto/)).toBeNull();
  });
});

/**
 * VIDRO E PROTEÇÃO SOLAR (04/10/2026, E1.1 da climatização, kernel 0.91.0): o
 * que a carga térmica lê da janela. Declarar a proteção cria a declaração; os
 * números são opcionais e têm faixa; a personalizada parte do que valia.
 */
describe('PainelEsquadria · 6. vidro e proteção solar', () => {
  const VIDRO = { fatorSolar: 0.87, uWm2K: 5.7, protecao: 'PELICULA_CORTINA' as const, fatorSombreamento: null };

  it('sem declaração: diz que a carga usa a hipótese do estudo; escolher a proteção cria o vidro só com ela', async () => {
    const user = userEvent.setup();
    const props = montar({ abertura: porta({ kind: 'window' }) });
    expect(screen.getByTestId('vidro-em-uso')).toHaveTextContent(/hipótese do estudo/);
    await user.selectOptions(screen.getByLabelText('Proteção solar da abertura'), 'PELICULA');
    expect(props.onVidro).toHaveBeenCalledWith({ fatorSolar: null, uWm2K: null, protecao: 'PELICULA', fatorSombreamento: null });
  });

  it('com vidro: o fator em uso vem da tabela (CONFERIR); fator solar na faixa grava, fora dela não; remover limpa', async () => {
    const user = userEvent.setup();
    const props = montar({ abertura: porta({ kind: 'window', vidro: VIDRO }) });
    expect(screen.getByTestId('vidro-em-uso')).toHaveTextContent(/0,55 \(tabela da proteção — CONFERIR NA NORMA/);
    const fs = screen.getByLabelText('Fator solar');
    await user.clear(fs);
    await user.type(fs, '0.6');
    await user.tab();
    expect(props.onVidro).toHaveBeenCalledWith({ ...VIDRO, fatorSolar: 0.6 });
    (props.onVidro as ReturnType<typeof vi.fn>).mockClear();
    // Fora da faixa (15 > 1): não grava. Sem ponto decimal de propósito — o input numérico do jsdom
    // sanitiza "1." para vazio no meio da digitação, e vazio significaria "não declarado".
    await user.clear(fs);
    await user.type(fs, '15');
    await user.tab();
    expect(props.onVidro).not.toHaveBeenCalled();
    expect(fs).toHaveAttribute('aria-invalid', 'true');
    await user.click(screen.getByRole('button', { name: 'Remover declaração' }));
    expect(props.onVidro).toHaveBeenCalledWith(null);
  });

  it('personalizada parte do fator que valia (0,55 da película + cortina); o declarado aparece como declarado', async () => {
    const user = userEvent.setup();
    const props = montar({ abertura: porta({ kind: 'window', vidro: VIDRO }) });
    await user.selectOptions(screen.getByLabelText('Proteção solar da abertura'), 'PERSONALIZADA');
    expect(props.onVidro).toHaveBeenCalledWith({ ...VIDRO, protecao: 'PERSONALIZADA', fatorSombreamento: 0.55 });
    montar({ abertura: porta({ id: 'opn_2', kind: 'window', vidro: { ...VIDRO, fatorSombreamento: 0.3 } }) });
    expect(screen.getAllByTestId('vidro-em-uso').at(-1)).toHaveTextContent(/0,3 \(declarado\)/);
  });

  it('salvar como tipo leva o vidro da abertura', async () => {
    const user = userEvent.setup();
    montar({ abertura: porta({ kind: 'window', esquadria: { nome: 'J1', itemCode: '', descricao: '' }, vidro: VIDRO }) });
    await user.click(screen.getByRole('button', { name: /Salvar tipo/ }));
    // `forEachTargetOrg` é mock e não executa o callback: capturamos e chamamos como o app faria.
    await waitFor(() => expect(forEachTargetOrg).toHaveBeenCalled());
    const gravar = vi.mocked(forEachTargetOrg).mock.calls.at(-1)![1] as (org: string) => Promise<unknown>;
    await gravar('org_1');
    expect(saveOpeningType).toHaveBeenCalledWith('org_1', expect.objectContaining({ nome: 'J1', vidro: VIDRO }));
  });

  it('salvar como tipo leva as FOLHAS da abertura (F8, coluna configuracao do catálogo)', async () => {
    const user = userEvent.setup();
    const configuracao = { folhas: [{ mecanismo: 'FIXA' as const, larguraPct: 40 }, { mecanismo: 'CORRER' as const, larguraPct: 60 }], bandeira: { alturaMm: 300, mecanismo: 'BASCULANTE' as const } };
    montar({ abertura: porta({ kind: 'window', esquadria: { nome: 'J2', itemCode: '', descricao: '' }, configuracao }) });
    await user.click(screen.getByRole('button', { name: /Salvar tipo/ }));
    await waitFor(() => expect(forEachTargetOrg).toHaveBeenCalled());
    const gravar = vi.mocked(forEachTargetOrg).mock.calls.at(-1)![1] as (org: string) => Promise<unknown>;
    await gravar('org_1');
    expect(saveOpeningType).toHaveBeenCalledWith('org_1', expect.objectContaining({ nome: 'J2', configuracao }));
  });
});

describe('PainelEsquadria · material por parte (frente 3a, revisão final)', () => {
  it('renomear a peça guarda os materiais por parte', async () => {
    const user = userEvent.setup();
    const props = montar({ abertura: porta({ esquadria: { nome: 'P1', itemCode: '1', descricao: 'x', materiais: { VIDRO: 'VID-6' } } }) });
    const campo = screen.getByLabelText(/Código de projeto/);
    await user.clear(campo);
    await user.type(campo, 'P2');
    await user.tab();
    expect(props.onEsquadria).toHaveBeenCalledWith({ nome: 'P2', itemCode: '1', descricao: 'x', materiais: { VIDRO: 'VID-6' } });
  });
});

describe('PainelEsquadria · Editar modelo (14/12/2026)', () => {
  // O "Editar modelo" das outras peças, agora em porta e janela: abre Gerenciar › Modelos com o editor do modelo.
  function comAbridor(abertura: Opening) {
    const abrir = vi.fn();
    render(
      <AbrirModeloContexto.Provider value={abrir}>
        <PainelEsquadria abertura={abertura} onEsquadria={vi.fn()} onAplicarTipo={vi.fn()} onVidro={vi.fn()} />
      </AbrirModeloContexto.Provider>,
    );
    return abrir;
  }

  it('a porta que segue um modelo salvo abre o editor dele', async () => {
    const abrir = comAbridor(porta({ esquadria: { nome: 'P1', itemCode: '90843', descricao: 'Porta semi-oca' } }));
    const botao = await screen.findByRole('button', { name: /Editar modelo/ });
    await waitFor(() => expect(botao).toBeEnabled());
    await userEvent.setup().click(botao);
    expect(abrir).toHaveBeenCalledWith('ESQUADRIA', 'P1');
  });

  it('sem modelo salvo com esse nome o botão fica desligado e diz por quê', async () => {
    comAbridor(porta({ esquadria: { nome: 'P9', itemCode: '', descricao: '' } }));
    const botao = await screen.findByRole('button', { name: /Editar modelo/ });
    expect(botao).toBeDisabled();
    expect(botao.getAttribute('title')).toMatch(/P9/);
  });

  it('sem nome de modelo na peça: desligado, com o motivo', async () => {
    comAbridor(porta());
    const botao = await screen.findByRole('button', { name: /Editar modelo/ });
    expect(botao).toBeDisabled();
    expect(botao.getAttribute('title')).toBeTruthy();
  });

  it('"Aplicar a várias portas" entrega os modelos lidos; sem modelo do tipo, diz o motivo', async () => {
    const onAplicarAVarias = vi.fn();
    montar({ abertura: porta(), onAplicarAVarias });
    const botao = await screen.findByRole('button', { name: 'Aplicar a várias portas' });
    await waitFor(() => expect(botao).toBeEnabled());
    await userEvent.click(botao);
    expect(onAplicarAVarias.mock.lastCall![0].map((t: TipoDeEsquadria) => t.id)).toContain('t1');
  });

  it('"Aplicar a várias" desligado sem modelo salvo', async () => {
    listOpeningTypes.mockResolvedValue([]);
    montar({ abertura: porta(), onAplicarAVarias: vi.fn() });
    const botao = screen.getByRole('button', { name: 'Aplicar a várias portas' });
    expect(botao).toBeDisabled();
    expect(botao.title).toMatch(/Salvar tipo/);
  });

  it('fora do editor da planta (sem abridor) o botão não aparece', () => {
    montar({ abertura: porta({ esquadria: { nome: 'P1', itemCode: '', descricao: '' } }) });
    expect(screen.queryByRole('button', { name: /Editar modelo/ })).toBeNull();
  });
});
