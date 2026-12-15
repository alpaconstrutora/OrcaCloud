// @vitest-environment jsdom
/**
 * O PAINEL DE IMPORTAÇÃO COM O PAREADOR (15/12/2026): o lembrado da organização DONA DO ESTUDO entra por cima do
 * palpite, "Aplicar" grava só o mexido, falha ao gravar não impede a importação, e "camadas que faltam" respeita o
 * pareamento. DXF sintético com nomes neutros (o repositório é público).
 */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PainelImportarDxf from '../../components/blueprint/PainelImportarDxf';
import { ConfirmProvider } from '../../components/ui/confirm';
import { applyCommand, emptyModel } from '../../utils/blueprintKernel';
import type { Lembrado } from '../../utils/dxfPareamento';
import { camadasDeParede } from '../apoio/gavetaDoPareador';

vi.mock('../../services/blueprintDwgService', () => ({ converterDwgParaDxf: vi.fn() }));
const servico = vi.hoisted(() => ({ listarPareamentos: vi.fn(), gravarPareamentos: vi.fn() }));
vi.mock('../../services/blueprintPareamentosDxfService', () => servico);

const L = (x1: number, y1: number, x2: number, y2: number, camada: string): string[] => ['0', 'LINE', '8', camada, '10', String(x1), '20', String(y1), '11', String(x2), '21', String(y2)];
const dxf = (...linhas: string[][]) =>
  ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', ...linhas.flat(), '0', 'ENDSEC', '0', 'EOF'].join('\n');

/** Parede de 150 (faces em y ±75) com um buraco de 700 e, na camada ESQ-PC, a folha de correr rente à face de baixo. */
const comFolha = () =>
  dxf(
    L(-3000, -75, 0, -75, 'PAREDE'), L(-3000, 75, 0, 75, 'PAREDE'), L(700, -75, 3000, -75, 'PAREDE'), L(700, 75, 3000, 75, 'PAREDE'),
    L(0, -75, 0, 75, 'PAREDE'), L(700, -75, 700, 75, 'PAREDE'),
    L(0, -121, 700, -121, 'ESQ-PC'), L(700, -121, 700, -71, 'ESQ-PC'), L(700, -71, 0, -71, 'ESQ-PC'), L(0, -71, 0, -121, 'ESQ-PC'),
    L(0, -3000, 3000, -3000, 'ESQ-PX'),
  );

const lembrado = (nomeOriginal: string, nome: string, papel: Lembrado['destino']['papel']): Lembrado => ({ tipo: 'CAMADA', nome, nomeOriginal, destino: { papel, modeloId: null } });

function nivel() {
  return applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
}

async function abrir(texto: string, extra: Partial<React.ComponentProps<typeof PainelImportarDxf>> = {}) {
  const onImportar = vi.fn();
  const model = nivel();
  const ui = (mais: Partial<React.ComponentProps<typeof PainelImportarDxf>>) => (
    <ConfirmProvider>
      <PainelImportarDxf model={model} levelIdAtivo={model.levels[0].id} onImportar={onImportar} organizacaoDoEstudo="org-do-estudo" {...extra} {...mais} />
    </ConfirmProvider>
  );
  const { container, rerender } = render(ui({}));
  const input = container.querySelector('#importar-dxf-arquivo') as HTMLInputElement;
  const arquivo = new File([texto], 'planta.dxf', { type: 'application/dxf' });
  Object.defineProperty(arquivo, 'text', { value: async () => texto });
  fireEvent.change(input, { target: { files: [arquivo] } });
  await waitFor(() => expect(screen.getByText('planta.dxf')).toBeTruthy());
  /** O editor manda a lista de modelos de novo (o catálogo chegou depois do arquivo). */
  const trocarProps = (mais: Partial<React.ComponentProps<typeof PainelImportarDxf>>) => rerender(ui(mais));
  return { onImportar, trocarProps };
}

const botaoDoPareador = () => screen.getByRole('button', { name: /Parear camadas e blocos/ });
function parearNaGaveta(camada: string, componente: RegExp) {
  fireEvent.click(botaoDoPareador());
  fireEvent.click(screen.getByRole('checkbox', { name: `Marcar a camada ${camada}` }));
  fireEvent.click(screen.getByRole('button', { name: componente }));
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar e reconhecer' }));
}
function importar(onImportar: ReturnType<typeof vi.fn>) {
  fireEvent.click(screen.getByRole('radio', { name: 'Manter como no arquivo' }));
  fireEvent.click(screen.getByRole('button', { name: /^Importar/ }));
  return onImportar.mock.calls[0][0] as Array<Record<string, unknown>>;
}

/** A mesma parede, com a folha de correr ESTACIONADA inteira ao lado do vão (o caso do #1117). */
const comFolhaEstacionada = () =>
  dxf(
    L(-3000, -75, 0, -75, 'PAREDE'), L(-3000, 75, 0, 75, 'PAREDE'), L(700, -75, 3000, -75, 'PAREDE'), L(700, 75, 3000, 75, 'PAREDE'),
    L(0, -75, 0, 75, 'PAREDE'), L(700, -75, 700, 75, 'PAREDE'),
    L(-700, -121, 0, -121, 'ESQ-PC'), L(0, -121, 0, -71, 'ESQ-PC'), L(0, -71, -700, -71, 'ESQ-PC'), L(-700, -71, -700, -121, 'ESQ-PC'),
    L(0, -3000, 3000, -3000, 'ESQ-PX'),
  );
const CORRER_70 = {
  id: 'pc70', nome: 'PC-70 Correr', categoria: 'PORTA' as const, larguraMm: 700,
  esquadria: { kind: 'sliding' as const, widthMm: 700, heightMm: 2100, sillMm: 0, embutida: false, itemCode: 'ESQ-PC70', descricao: 'Descrição ESQ-PC70', vidro: null, configuracao: null },
};

/** ARC do DXF (graus). */
const A = (cx: number, cy: number, r: number, a0: number, a1: number, camada: string): string[] => ['0', 'ARC', '8', camada, '10', String(cx), '20', String(cy), '40', String(r), '50', String(a0), '51', String(a1)];
/** Uma parede de 150 com DOIS buracos na mesma camada ESQ-PM: 0–700 com a folha de correr; 2000–2800 com o arco de abrir. */
const comPortaMista = () =>
  dxf(
    L(-3000, -75, 0, -75, 'PAREDE'), L(-3000, 75, 0, 75, 'PAREDE'), L(700, -75, 2000, -75, 'PAREDE'), L(700, 75, 2000, 75, 'PAREDE'),
    L(2800, -75, 5000, -75, 'PAREDE'), L(2800, 75, 5000, 75, 'PAREDE'),
    L(0, -75, 0, 75, 'PAREDE'), L(700, -75, 700, 75, 'PAREDE'), L(2000, -75, 2000, 75, 'PAREDE'), L(2800, -75, 2800, 75, 'PAREDE'),
    L(0, -121, 700, -121, 'ESQ-PM'), L(700, -121, 700, -71, 'ESQ-PM'), L(700, -71, 0, -71, 'ESQ-PM'), L(0, -71, 0, -121, 'ESQ-PM'),
    A(2000, 75, 800, 0, 90, 'ESQ-PM'), L(2000, 75, 2000, 875, 'ESQ-PM'),
    L(0, -3000, 5000, -3000, 'ESQ-PX'),
  );
const ABRIR_80 = {
  id: 'pa80', nome: 'PA-80 Abrir', categoria: 'PORTA' as const, larguraMm: 800,
  esquadria: { kind: 'door' as const, widthMm: 800, heightMm: 2100, sillMm: 0, embutida: false, itemCode: 'ESQ-PA80', descricao: 'Descrição ESQ-PA80', vidro: null, configuracao: null },
};

describe('importar DXF · o pareador', () => {
  beforeEach(() => {
    localStorage.clear();
    servico.listarPareamentos.mockReset().mockResolvedValue([]);
    servico.gravarPareamentos.mockReset().mockResolvedValue(undefined);
  });

  it('sem lembrado, a folha na camada ESQ-PC não é porta de correr (o nome não diz nada)', async () => {
    await abrir(comFolha());
    expect(screen.getByTestId('resumo-esquadrias').textContent).not.toMatch(/de correr/);
    expect(botaoDoPareador().textContent).toMatch(/0 de 3 pareados/);
  });

  it('o lembrado da organização DO ESTUDO (CORRER para ESQ-PC) já abre pareado e a prévia conta a porta de correr', async () => {
    servico.listarPareamentos.mockResolvedValue([lembrado('esq-pc', 'esq pc', 'CORRER')]);
    await abrir(comFolha());
    expect(servico.listarPareamentos).toHaveBeenCalledWith('org-do-estudo');
    await waitFor(() => expect(screen.getByTestId('resumo-esquadrias').textContent).toMatch(/1 de correr/));
    expect(botaoDoPareador().textContent).toMatch(/1 de 3 pareados/);
    fireEvent.click(botaoDoPareador());
    expect(within(screen.getByTestId('entrada-ESQ-PC')).getByText('Qualquer porta de correr')).toBeTruthy();
  });

  it('pareado na gaveta vale na hora; "Aplicar" com Lembrar grava SÓ o mexido, na organização do estudo', async () => {
    servico.listarPareamentos.mockResolvedValue([lembrado('ESQ-PX', 'esq px', 'FUNDO')]);
    await abrir(comFolha());
    parearNaGaveta('ESQ-PC', /Qualquer porta de correr/);
    expect(screen.getByTestId('resumo-esquadrias').textContent).toMatch(/1 de correr/);
    await waitFor(() => expect(servico.gravarPareamentos).toHaveBeenCalledTimes(1));
    expect(servico.gravarPareamentos).toHaveBeenCalledWith(
      'org-do-estudo',
      [{ tipo: 'CAMADA', nome: 'esq pc', nomeOriginal: 'ESQ-PC', destino: { papel: 'CORRER', modeloId: null } }],
      [],
    );
  });

  it('a gravação recusada aparece no painel, e a importação acontece assim mesmo', async () => {
    servico.gravarPareamentos.mockRejectedValue(new Error('sem permissão'));
    const { onImportar } = await abrir(comFolha());
    parearNaGaveta('ESQ-PC', /Qualquer porta de correr/);
    await waitFor(() => expect(screen.getByText(/Os pareamentos não foram lembrados: sem permissão/)).toBeTruthy());
    const comandos = importar(onImportar);
    expect(comandos.filter((c) => c.kind === 'sliding')).toHaveLength(1);
  });

  it('a leitura dos lembrados falhando não impede abrir o arquivo — avisa e segue pelo palpite', async () => {
    servico.listarPareamentos.mockRejectedValue(new Error('rede caiu'));
    await abrir(comFolha());
    await waitFor(() => expect(screen.getByText(/Os pareamentos lembrados não foram lidos: rede caiu/)).toBeTruthy());
    expect(screen.getByTestId('resumo-dxf').textContent).toMatch(/parede/);
  });

  it('sem a organização do estudo, nada é lido nem gravado', async () => {
    await abrir(comFolha(), { organizacaoDoEstudo: null });
    parearNaGaveta('ESQ-PC', /Qualquer porta de correr/);
    expect(servico.listarPareamentos).not.toHaveBeenCalled();
    expect(servico.gravarPareamentos).not.toHaveBeenCalled();
  });

  it('camada de nome de parede pareada a Só fundo sai do reconhecimento', async () => {
    await abrir(dxf(L(0, 0, 4000, 0, 'PAREDE'), L(0, 150, 4000, 150, 'PAREDE')));
    expect(screen.getByTestId('resumo-dxf').textContent).toMatch(/1 parede/);
    parearNaGaveta('PAREDE', /Só fundo/);
    expect(screen.getByTestId('resumo-dxf').textContent).toMatch(/Nenhuma camada de parede/);
  });

  it('"camadas que faltam" da prancha guardada respeita o lembrado: a pareada a Só fundo não falta', async () => {
    servico.listarPareamentos.mockResolvedValue([lembrado('PAREDE-15', 'parede 15', 'FUNDO')]);
    const texto = dxf(
      L(0, 0, 4000, 0, 'PAREDE-20'), L(0, 200, 4000, 200, 'PAREDE-20'),
      L(0, 3000, 4000, 3000, 'PAREDE-15'), L(0, 3150, 4000, 3150, 'PAREDE-15'),
      L(0, 6000, 4000, 6000, 'PAREDE-10'), L(0, 6100, 4000, 6100, 'PAREDE-10'),
    );
    const guardado = { v: 1 as const, nomeArquivo: 'planta.dxf', mmPorUnidade: 1, camada: 'PAREDE-20', modo: 'FACES' as const, espessuraMm: 150, dx: 0, dy: 0, texto };
    const model = nivel();
    render(
      <ConfirmProvider>
        <PainelImportarDxf model={model} levelIdAtivo={model.levels[0].id} onImportar={vi.fn()} organizacaoDoEstudo="org-do-estudo" onDesenhoGuardado={async () => guardado} />
      </ConfirmProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('camadas-que-faltam').textContent).toMatch(/Uma camada de parede ainda não foi gerada\s*PAREDE-10/));
  });
  it('pareada a um modelo de correr, a porta da folha ESTACIONADA entra com o modelo', async () => {
    const { onImportar } = await abrir(comFolhaEstacionada(), { modelos: [CORRER_70] });
    parearNaGaveta('ESQ-PC', /PC-70 Correr/);
    const correr = importar(onImportar).filter((c) => c.kind === 'sliding');
    expect(correr).toHaveLength(1);
    expect(correr[0]).toMatchObject({ esquadria: { nome: 'PC-70 Correr', itemCode: 'ESQ-PC70' } });
  });
  it('parede lembrada num arquivo sem nome de parede: a camada de MAIS TRAÇO não entra junto', async () => {
    servico.listarPareamentos.mockResolvedValue([lembrado('PAR-15', 'par 15', 'PAREDE')]);
    await abrir(
      dxf(
        L(-3000, -75, 3000, -75, 'PAR-15'), L(-3000, 75, 3000, 75, 'PAR-15'),
        L(-9000, 5000, 9000, 5000, 'HACH'), L(-9000, 6000, 9000, 6000, 'HACH'), L(-9000, 7000, 9000, 7000, 'HACH'),
      ),
    );
    await waitFor(() => expect(camadasDeParede()).toMatch(/PAR-15/));
    expect(camadasDeParede()).not.toMatch(/HACH/);
  });

  it('sem parede lembrada, segue o palpite de sempre: a de mais traço (controle)', async () => {
    await abrir(dxf(L(-3000, -75, 3000, -75, 'PAR-15'), L(-9000, 5000, 9000, 5000, 'HACH')));
    expect(camadasDeParede()).toMatch(/HACH/);
  });
  it('o modelo lembrado sobrevive ao catálogo que chega DEPOIS do arquivo: aviso só enquanto falta, e a porta entra com ele', async () => {
    servico.listarPareamentos.mockResolvedValue([{ tipo: 'CAMADA', nome: 'esq pc', nomeOriginal: 'ESQ-PC', destino: { papel: 'CORRER', modeloId: 'pc70' } }]);
    const { onImportar, trocarProps } = await abrir(comFolha(), { modelos: [] });
    await waitFor(() => expect(screen.getByText(/o modelo lembrado para "ESQ-PC"/)).toBeTruthy());
    trocarProps({ modelos: [CORRER_70] });
    expect(screen.queryByText(/o modelo lembrado para "ESQ-PC"/)).toBeNull();
    const correr = importar(onImportar).filter((c) => c.kind === 'sliding');
    expect(correr[0]).toMatchObject({ esquadria: { nome: 'PC-70 Correr' } });
  });
  it('camada mista pareada a "Porta (abrir e correr)" com modelo de abrir: a de abrir pega o modelo, a de correr segue sem', async () => {
    const { onImportar } = await abrir(comPortaMista(), { modelos: [ABRIR_80] });
    fireEvent.click(botaoDoPareador());
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar a camada ESQ-PM' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Portas de abrir e de correr' })).getByRole('button', { name: /PA-80 Abrir/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar e reconhecer' }));
    const comandos = importar(onImportar);
    expect(comandos.filter((c) => c.kind === 'door')).toEqual([expect.objectContaining({ esquadria: expect.objectContaining({ nome: 'PA-80 Abrir' }) })]);
    const correr = comandos.filter((c) => c.kind === 'sliding');
    expect(correr).toHaveLength(1);
    expect(correr[0].esquadria).toBeUndefined();
  });
});
