// @vitest-environment jsdom
/**
 * EDITOR DE MODELO DE COMPOSIÇÃO (13/12/2026, docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md).
 *
 * Pedido: "Preciso criar modelos de paredes, por exemplo, primeira camada blocos cerâmico de 14x29x39, segunda
 * camada, chapisco espessura x, terceira camada e assim por diante" — como a família do Revit. As camadas valem para
 * todas as variações; a camada marcada "varia" dá as variações de espessura (bloco 9/14/19).
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import EditorDeModeloDeComposicao from '../../components/blueprint/EditorDeModeloDeComposicao';
import { ConfirmProvider } from '../../components/ui/confirm';
import type { TipoDoCatalogo } from '../../utils/blueprintCatalogoDeTipos';
import type { GravacaoDeComposicao } from '../../utils/blueprintModelosDeComposicao';
import type { FamiliaDeComposicao } from '../../utils/blueprintModelosDeComposicao';
import type { PropriedadesDoTipo } from '../../utils/blueprintTipos';

// A prévia 3D usa WebGL, que jsdom não tem; o corte em SVG continua sendo desenhado.
vi.mock('../../components/blueprint/Previa3dDoDesenho', () => ({ default: () => <div data-testid="previa-3d" /> }));
vi.mock('../../services/equivalenciaUnidadesService', () => ({
  equivalenciaUnidadesService: { listarPorCodigos: vi.fn(async () => new Map()) },
}));
// O catálogo (C3): um falso que mostra o que recebeu e devolve uma composição sintética em M2.
vi.mock('../../components/DatabasePickerModal', () => ({
  default: (p: { isOpen: boolean; title?: string; termoInicial?: string; somenteServicos?: boolean; onSelect: (i: unknown) => void }) =>
    p.isOpen ? (
      <div data-testid="catalogo-falso">
        <span data-testid="catalogo-termo">{p.termoInicial}</span>
        <span data-testid="catalogo-so-servicos">{String(!!p.somenteServicos)}</span>
        <button type="button" onClick={() => p.onSelect({ code: 'C-REBOCO', description: 'Reboco sintético', unit: 'M2', type: 'COMPOSITION' })}>escolher</button>
      </div>
    ) : null,
}));

function montar(familia: FamiliaDeComposicao, inicial: TipoDoCatalogo | null = null, copiaDe: PropriedadesDoTipo | null = null, tipos: TipoDoCatalogo[] = []) {
  const onGravar = vi.fn(async (_g: GravacaoDeComposicao) => {});
  render(
    <ConfirmProvider>
      <EditorDeModeloDeComposicao familia={familia} tipos={tipos} inicial={inicial} copiaDe={copiaDe} usos={() => 0} materiais={[]} onGravar={onGravar} onFechar={vi.fn()} />
    </ConfirmProvider>,
  );
  return { onGravar, user: userEvent.setup() };
}

async function digitar(user: ReturnType<typeof userEvent.setup>, rotulo: string, valor: string) {
  const el = screen.getByLabelText(rotulo);
  await user.clear(el);
  await user.type(el, valor);
}

describe('EditorDeModeloDeComposicao', () => {
  it('parede nova: três camadas na ordem, a do bloco varia (14 e 19), grava duas variações do mesmo grupo', async () => {
    const { onGravar, user } = montar('PAREDE');
    const gravar = () => screen.getByTestId('gravar-modelo-de-parede') as HTMLButtonElement;
    await user.type(screen.getByLabelText('Nome do modelo'), 'Bloco cerâmico');
    // Sem camada não grava, e o botão diz por quê.
    expect(gravar()).toBeDisabled();
    for (let i = 0; i < 3; i++) await user.click(screen.getByRole('button', { name: /adicionar camada/i }));
    await digitar(user, 'Descrição da camada 1', 'Bloco cerâmico 14x29x39');
    await user.selectOptions(screen.getByLabelText('Função da camada 1'), 'VEDACAO');
    await digitar(user, 'Espessura da camada 1 (mm)', '140');
    await digitar(user, 'Descrição da camada 2', 'Chapisco');
    await digitar(user, 'Espessura da camada 2 (mm)', '5');
    await digitar(user, 'Descrição da camada 3', 'Emboço');
    await digitar(user, 'Espessura da camada 3 (mm)', '20');
    expect(screen.getByTestId('camadas-do-modelo')).toHaveTextContent('165 mm');
    await user.click(screen.getByLabelText('A camada 1 varia entre as variações'));
    expect(screen.getByLabelText('Nome da variação 1')).toHaveValue('Bloco cerâmico · 14');
    await user.click(screen.getByRole('button', { name: /adicionar variação/i }));
    await digitar(user, 'Camada 1 da variação 2 (mm)', '190');
    expect(screen.getByLabelText('Nome da variação 2')).toHaveValue('Bloco cerâmico · 19');
    expect(screen.getByTestId('corte-da-composicao')).toBeInTheDocument();
    await user.click(gravar());
    const g = onGravar.mock.calls[0][0];
    expect(g.familia).toBe('PAREDE');
    expect(g.criar.map((c) => c.nome)).toEqual(['Bloco cerâmico · 14', 'Bloco cerâmico · 19']);
    const [v14, v19] = g.criar.map((c) => c.propriedades);
    expect(v14).toMatchObject({ familia: 'PAREDE', grupo: 'Bloco cerâmico', camadaQueVaria: 0 });
    const camadas = (p: PropriedadesDoTipo) => ('camadas' in p ? p.camadas : []) ?? [];
    expect(camadas(v14).map((c) => [c.descricao, c.espessuraMm])).toEqual([['Bloco cerâmico 14x29x39', 140], ['Chapisco', 5], ['Emboço', 20]]);
    expect(camadas(v19).map((c) => c.espessuraMm)).toEqual([190, 5, 20]);
  });

  it('subir e descer reordenam as camadas; excluir tira', async () => {
    const { user } = montar('PAREDE');
    for (let i = 0; i < 2; i++) await user.click(screen.getByRole('button', { name: /adicionar camada/i }));
    await digitar(user, 'Descrição da camada 1', 'A');
    await digitar(user, 'Descrição da camada 2', 'B');
    expect(screen.getByLabelText('Subir camada 1')).toBeDisabled();
    await user.click(screen.getByLabelText('Descer camada 1'));
    expect(screen.getByLabelText('Descrição da camada 1')).toHaveValue('B');
    await user.click(screen.getByLabelText('Excluir camada 1'));
    expect(screen.getByLabelText('Descrição da camada 1')).toHaveValue('A');
    expect(screen.queryByLabelText('Descrição da camada 2')).toBeNull();
  });

  it('"criar a partir desta parede": as camadas da parede chegam semeadas e a função vem junto', () => {
    montar('PAREDE', null, {
      familia: 'PAREDE',
      funcaoDaParede: 'EXTERNA',
      camadas: [
        { espessuraMm: 25, itemCode: '', descricao: 'Reboco externo', funcao: 'REVESTIMENTO' },
        { espessuraMm: 140, itemCode: '', descricao: 'Bloco', funcao: 'VEDACAO' },
      ],
    });
    expect(screen.getByLabelText('Descrição da camada 1')).toHaveValue('Reboco externo');
    expect(screen.getByLabelText('Descrição da camada 2')).toHaveValue('Bloco');
    expect(screen.getByLabelText('Função da parede')).toHaveValue('EXTERNA');
  });

  it('piso: grava camadas e rodapé; sem o "varia" das paredes', async () => {
    const { onGravar, user } = montar('PISO');
    await user.type(screen.getByLabelText('Nome do modelo'), 'Porcelanato');
    await user.click(screen.getByRole('button', { name: /adicionar camada/i }));
    await digitar(user, 'Descrição da camada 1', 'Porcelanato 60x60');
    expect(screen.queryByLabelText('A camada 1 varia entre as variações')).toBeNull();
    await user.click(screen.getByTestId('gravar-modelo-de-piso'));
    const g = onGravar.mock.calls[0][0];
    expect(g.criar[0]).toMatchObject({ nome: 'Porcelanato', propriedades: { familia: 'PISO', grupo: 'Porcelanato' } });
  });

  it('editar um modelo: abre com as camadas dele e grava em "atualizar", não em "criar"', async () => {
    const parede: TipoDoCatalogo = {
      id: 'p1',
      organizationId: 'o1',
      familia: 'PAREDE',
      nome: 'Interna 9',
      propriedades: { familia: 'PAREDE', funcaoDaParede: 'INTERNA', camadas: [{ espessuraMm: 90, itemCode: '', descricao: 'Bloco 9', funcao: 'VEDACAO' }] },
      active: true,
    };
    const { onGravar, user } = montar('PAREDE', parede, null, [parede]);
    expect(screen.getByLabelText('Descrição da camada 1')).toHaveValue('Bloco 9');
    await digitar(user, 'Espessura da camada 1 (mm)', '115');
    await user.click(screen.getByTestId('gravar-modelo-de-parede'));
    const g = onGravar.mock.calls[0][0];
    expect(g.criar).toEqual([]);
    expect(g.atualizar[0]).toMatchObject({ id: 'p1' });
  });

  it('C3: a camada escolhe a composição (só serviços, buscando pela descrição), mede em m³ e a composição anda com a camada', async () => {
    const { onGravar, user } = montar('PAREDE');
    await user.type(screen.getByLabelText('Nome do modelo'), 'Interna');
    for (let i = 0; i < 2; i++) await user.click(screen.getByRole('button', { name: /adicionar camada/i }));
    await digitar(user, 'Descrição da camada 1', 'Bloco');
    await digitar(user, 'Descrição da camada 2', 'Reboco');
    await user.click(screen.getByLabelText('Composição da camada 2'));
    expect(screen.getByTestId('catalogo-termo')).toHaveTextContent('Reboco');
    expect(screen.getByTestId('catalogo-so-servicos')).toHaveTextContent('true');
    await user.click(screen.getByRole('button', { name: 'escolher' }));
    expect(screen.queryByTestId('catalogo-falso')).toBeNull();
    expect(screen.getByTestId('composicao-da-camada-2')).toHaveTextContent('C-REBOCO · Reboco sintético');
    // A grandeza começa na da unidade (M2 → área); medir em m³ marca a diferença e diz o que acontece no envio.
    const medir = () => screen.getByLabelText('Medir a camada 2 em') as HTMLSelectElement;
    expect(medir()).toHaveValue('AREA');
    expect(medir()).not.toHaveAttribute('title');
    await user.selectOptions(medir(), 'VOLUME');
    expect(medir().title).toMatch(/está em M2.*equivalência/);
    // Subir a camada leva a composição junto.
    await user.click(screen.getByLabelText('Subir camada 2'));
    expect(screen.getByTestId('composicao-da-camada-1')).toHaveTextContent('C-REBOCO');
    expect(screen.queryByTestId('composicao-da-camada-2')).toBeNull();
    await user.click(screen.getByTestId('gravar-modelo-de-parede'));
    const p = onGravar.mock.calls[0][0].criar[0].propriedades;
    expect(p).toMatchObject({ composicoesDasCamadas: [{ codigo: 'C-REBOCO', descricao: 'Reboco sintético', unidade: 'M2', medirEm: 'VOLUME' }, null] });
  });

  it('C3: editar abre com a composição gravada; tirar a composição grava o modelo sem o campo', async () => {
    const parede: TipoDoCatalogo = {
      id: 'p2',
      organizationId: 'o1',
      familia: 'PAREDE',
      nome: 'Interna 14',
      propriedades: {
        familia: 'PAREDE',
        funcaoDaParede: 'INTERNA',
        camadas: [{ espessuraMm: 140, itemCode: '', descricao: 'Bloco 14', funcao: 'VEDACAO' }],
        composicoesDasCamadas: [{ codigo: 'C-ALV', descricao: 'Alvenaria sintética', unidade: 'M2', medirEm: 'AREA' }],
      },
      active: true,
    };
    const { onGravar, user } = montar('PAREDE', parede, null, [parede]);
    expect(screen.getByTestId('composicao-da-camada-1')).toHaveTextContent('C-ALV · Alvenaria sintética');
    await user.click(screen.getByLabelText('Tirar a composição da camada 1'));
    expect(screen.getByLabelText('Composição da camada 1')).toHaveTextContent('Composição');
    await user.click(screen.getByTestId('gravar-modelo-de-parede'));
    expect('composicoesDasCamadas' in onGravar.mock.calls[0][0].atualizar[0].propriedades).toBe(false);
  });
});
