// @vitest-environment jsdom
/**
 * DE QUAL TORRE É CADA PAVIMENTO, na seção Pavimentos (14/12/2026): a linha de cada pavimento diz a torre e o
 * andar (ou "Compartilhado", ou "Sem torre"), o menu ⋮ abre "Ligar aos andares do Empreendimento", e o Sheet grava.
 * Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md (F0.3). Dados sintéticos.
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => vi.fn(async () => false) }));
import PainelPavimentos from '../../components/blueprint/PainelPavimentos';
import LigarPavimentoAosAndares from '../../components/blueprint/LigarPavimentoAosAndares';
import { ToastProvider } from '../../components/ui/toast';
import { emptyModel, type BlueprintModel, type Level } from '../../utils/blueprintKernel';
import { situacaoDoPavimento, situacoesDosPavimentos, type TorreDosVinculos } from '../../utils/blueprintAndaresNaPlanta';

const nivel = (id: string, name: string, elevationMm: number, over: Partial<Level> = {}): Level => ({ id, uid: `uid-${id}`, name, elevationMm, defaultHeightMm: 2800, ...over }) as Level;
const modelo = (levels: Level[]): BlueprintModel => ({ ...emptyModel(), levels });

const ANDARES = [
  { numero: 0, nome: 'Térreo' },
  { numero: 1, nome: 'Pavimento 1' },
];
const torres = (a: [number, string][], b: [number, string][]): TorreDosVinculos[] => [
  { torreId: 'A', nome: 'Torre A', andaresDoCadastro: ANDARES, vinculos: new Map(a), ambientes: new Set() },
  { torreId: 'B', nome: 'Torre B', andaresDoCadastro: ANDARES, vinculos: new Map(b), ambientes: new Set() },
];

// "Junto" desenha o andar 1 das duas torres (coladas); "Só A" é o térreo da A; "Rascunho" não está ligado.
const NIVEIS = [nivel('L0', 'Só A', 0), nivel('L1', 'Junto', 2800), nivel('L2', 'Rascunho', 5600)];
const TORRES = torres([[0, 'uid-L0'], [1, 'uid-L1']], [[1, 'uid-L1']]);

function painel(o: { motivoSemLigar?: string | null; onLigar?: (id: string) => void; carregando?: boolean } = {}) {
  const situacoes = situacoesDosPavimentos(TORRES);
  render(
    <PainelPavimentos
      model={modelo(NIVEIS)}
      modoVista={false}
      nivelAtivoId="L0"
      onEscolherAtivo={() => {}}
      niveisVisiveis={['L0', 'L1', 'L2']}
      onNiveisVisiveis={() => {}}
      run={() => []}
      adicionando={false}
      onAdicionando={() => {}}
      torres={{
        situacaoDe: (uid) => (o.carregando ? null : situacaoDoPavimento(situacoes, uid)),
        onLigar: o.onLigar ?? (() => {}),
        motivoSemLigar: o.motivoSemLigar ?? null,
      }}
    />,
  );
}

describe('Pavimentos · torre de cada pavimento', () => {
  it('cada linha diz a torre: de uma, compartilhado, ou sem torre (nos detalhes, 14/12/2026)', () => {
    painel();
    for (const nome of ['Junto', 'Rascunho']) fireEvent.click(screen.getByRole('button', { name: `Expandir detalhes de ${nome}` }));
    expect(screen.getByTestId('torre-L0').textContent).toBe('Torre A · Térreo');
    expect(screen.getByTestId('torre-L1').textContent).toBe('Compartilhado: Torre A e Torre B');
    expect(screen.getByTestId('torre-L2').textContent).toBe('Não ligado aos andares');
  });

  it('enquanto lê as torres a linha não aparece ("Sem torre" seria falso)', () => {
    painel({ carregando: true });
    expect(screen.queryByTestId('torre-L0')).toBeNull();
  });

  it('⋮ › "Ligar aos andares do Empreendimento…" chama o editor com o pavimento', () => {
    const onLigar = vi.fn();
    painel({ onLigar });
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Rascunho' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Ligar aos andares do Empreendimento/ }));
    expect(onLigar).toHaveBeenCalledWith('L2');
  });

  it('sem como ligar (leitor): o item fica desligado e diz por quê', () => {
    painel({ motivoSemLigar: 'Você é leitor deste estudo: pode ver tudo, mas não alterar.' });
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Rascunho' }));
    const item = screen.getByRole('menuitem', { name: /Ligar aos andares do Empreendimento/ }) as HTMLButtonElement;
    expect(item.disabled).toBe(true);
    expect(item.getAttribute('title')).toMatch(/leitor/);
  });

  it('"Vincular a um tipo": o tipo de OUTRA torre aparece marcado', () => {
    // "Só B" é da Torre B; vinculando "Só A" a ele, a opção diz "(outra torre)".
    const situacoes = situacoesDosPavimentos(torres([[0, 'uid-L0']], [[0, 'uid-L3']]));
    render(
      <PainelPavimentos
        model={modelo([nivel('L0', 'Só A', 0), nivel('L3', 'Só B', 0)])}
        modoVista={false}
        nivelAtivoId="L0"
        onEscolherAtivo={() => {}}
        niveisVisiveis={['L0', 'L3']}
        onNiveisVisiveis={() => {}}
        run={() => []}
        adicionando={false}
        onAdicionando={() => {}}
        torres={{ situacaoDe: (uid) => situacaoDoPavimento(situacoes, uid), onLigar: () => {}, motivoSemLigar: null }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Só A' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Vincular a um tipo/ }));
    const select = screen.getByRole('combobox', { name: 'Vincular Só A a um pavimento tipo' });
    expect(within(select).getByRole('option', { name: 'Só B (outra torre)' })).toBeTruthy();
  });

  it('sem Empreendimento (prop ausente): nada de torre no painel', () => {
    render(
      <PainelPavimentos
        model={modelo(NIVEIS)}
        modoVista={false}
        nivelAtivoId="L0"
        onEscolherAtivo={() => {}}
        niveisVisiveis={[]}
        onNiveisVisiveis={() => {}}
        run={() => []}
        adicionando={false}
        onAdicionando={() => {}}
      />,
    );
    expect(screen.queryByTestId('torre-L0')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Só A' }));
    expect(screen.queryByRole('menuitem', { name: /Ligar aos andares/ })).toBeNull();
  });
});

describe('Sheet "Ligar aos andares do Empreendimento"', () => {
  function sheet(o: { torres?: TorreDosVinculos[] | null; onGravar?: (m: ReadonlyMap<string, ReadonlyMap<number, string>>) => Promise<void>; somenteLeitura?: boolean; sugestao?: (uid: string) => { torreId: string; andar: number; unidades: string[] }[] } = {}) {
    const onGravar = vi.fn(o.onGravar ?? (async () => {}));
    const onFechar = vi.fn();
    render(
      <ToastProvider>
        <LigarPavimentoAosAndares
          pavimento={{ uid: 'uid-L2', nome: 'Rascunho' }}
          onFechar={onFechar}
          torres={o.torres === undefined ? TORRES : o.torres}
          nomeDoPavimento={(uid) => NIVEIS.find((l) => l.uid === uid)?.name ?? null}
          onGravar={onGravar}
          somenteLeitura={o.somenteLeitura}
          sugestao={o.sugestao}
        />
      </ToastProvider>,
    );
    return { onGravar, onFechar };
  }
  const salvar = () => screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement;

  it('começa pelo gravado; sem mudança, Salvar diz "Nada mudou"', () => {
    sheet();
    const torreA = screen.getByRole('group', { name: 'Torre A' });
    expect((within(torreA).getByRole('checkbox', { name: /Térreo/ }) as HTMLInputElement).checked).toBe(false);
    // O andar já ligado a outro pavimento diz qual.
    expect(within(torreA).getByText('hoje: Só A')).toBeTruthy();
    expect(salvar().disabled).toBe(true);
    expect(salvar().parentElement!.getAttribute('title')).toBe('Nada mudou');
  });

  it('marcar o térreo das duas torres: avisa que é compartilhado, avisa de onde o andar sai, e grava as duas torres', async () => {
    const { onGravar, onFechar } = sheet();
    fireEvent.click(within(screen.getByRole('group', { name: 'Torre A' })).getByRole('checkbox', { name: /Térreo/ }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Torre B' })).getByRole('checkbox', { name: /Térreo/ }));
    expect(screen.getByTestId('aviso-compartilhado')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Torre A' })).getByText('sai de "Só A"')).toBeTruthy();
    fireEvent.click(salvar());
    await waitFor(() => expect(onGravar).toHaveBeenCalledTimes(1));
    const m = onGravar.mock.calls[0][0];
    expect(m.get('A')!.get(0)).toBe('uid-L2');
    expect(m.get('B')!.get(0)).toBe('uid-L2');
    await waitFor(() => expect(onFechar).toHaveBeenCalled());
    expect(await screen.findByText('Rascunho ligado aos andares marcados.')).toBeTruthy();
  });

  it('pavimento sem andar ligado: abre com os andares das unidades ligadas dele marcados, e diz de onde veio', async () => {
    const { onGravar } = sheet({ sugestao: (uid) => (uid === 'uid-L2' ? [{ torreId: 'B', andar: 1, unidades: ['305', '306'] }] : []) });
    expect((within(screen.getByRole('group', { name: 'Torre B' })).getByRole('checkbox', { name: /Pavimento 1/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByTestId('sugestao-pelas-unidades').textContent).toContain('Torre B · Pavimento 1 (305, 306)');
    fireEvent.click(salvar());
    await waitFor(() => expect(onGravar).toHaveBeenCalledTimes(1));
    expect(onGravar.mock.calls[0][0].get('B')!.get(1)).toBe('uid-L2');
  });

  it('falha ao gravar: o erro aparece e o Sheet fica aberto', async () => {
    const { onFechar } = sheet({ onGravar: async () => Promise.reject(new Error('Os pavimentos da Torre A não foram ligados — você não tem permissão para alterar esta torre.')) });
    fireEvent.click(within(screen.getByRole('group', { name: 'Torre A' })).getByRole('checkbox', { name: /Pavimento 1/ }));
    fireEvent.click(salvar());
    expect(await screen.findByText(/não tem permissão/)).toBeTruthy();
    expect(onFechar).not.toHaveBeenCalled();
  });

  it('leitor: caixas desligadas e Salvar diz por quê', () => {
    sheet({ somenteLeitura: true });
    expect((screen.getAllByRole('checkbox')[0] as HTMLInputElement).disabled).toBe(true);
    expect(salvar().parentElement!.getAttribute('title')).toMatch(/leitor/);
  });

  it('torres ainda lendo: diz isso e não grava', () => {
    sheet({ torres: null });
    expect(screen.getAllByText('Carregando as torres do Empreendimento…').length).toBeGreaterThan(0);
    expect(salvar().disabled).toBe(true);
  });
});
