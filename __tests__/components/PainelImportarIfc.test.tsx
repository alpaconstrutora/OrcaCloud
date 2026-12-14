// @vitest-environment jsdom
/**
 * A tela de importação de IFC — o passo "onde o modelo cai".
 *
 * ─── POR QUE ESTE ARQUIVO EXISTE ────────────────────────────────────────────
 *
 * Esta tela existe inteira para impedir erro SILENCIOSO: peça entrando um andar
 * fora, peça sumindo sem aviso, e — desde 06/09/2026 — modelo caindo longe do
 * desenho sem que ninguém tenha sido avisado. Uma tela assim não pode ser
 * verificada só pelo compilador.
 *
 * O parser de IFC é trocado por dublê: o que se verifica aqui é a TELA (o que
 * ela mostra e o que ela manda para o kernel), não a leitura do arquivo — essa
 * já está provada contra o modelo real em `ifcParaKernel`.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { applyCommand, emptyModel, point, type BlueprintModel } from '../../utils/blueprintKernel';
import { modeloDeParedeDaImportacao } from '../../utils/dxfModeloDaCamada';

vi.mock('../../hooks/useOrgContext', () => ({ useOrgContext: () => ({ orgId: 'org_1' }) }));
vi.mock('../../services/digitalFileService', () => ({
  listarArquivos: vi.fn(async () => []),
  baixarArquivo: vi.fn(),
}));
vi.mock('../../services/ifcViewerService', () => ({
  obterApi: vi.fn(async () => ({ OpenModel: () => 7, CloseModel: () => undefined })),
}));
/**
 * O cenário é MUTÁVEL para que um caso possa trocar os pavimentos sem remontar
 * os dublês. `elevacaoMm` vem preenchido de propósito: é o serviço que converte,
 * medindo o fator na matriz — a tela não converte nada, e foi converter na tela
 * que causou o defeito de 06/09/2026.
 */
const cenario: {
  pavimentos: { expressID: number; nome: string; elevacao: number; elevacaoMm: number | null }[];
  pecas: PecaTraduzidaFalsa[];
  paredes: ParedeFalsa[];
  vaos: VaoFalso[];
} = {
  pavimentos: [{ expressID: 100, nome: 'Térreo', elevacao: 0, elevacaoMm: 0 }],
  pecas: [],
  paredes: [],
  vaos: [],
};

/** Um vão traduzido, como `traduzirVaos` o entrega. */
type VaoFalso = ReturnType<typeof vaoFalso>;
function vaoFalso(kind: 'door' | 'window' | 'passage', paredeExpressID = 900) {
  return {
    expressID: 950, globalId: 'V', nome: 'J1',
    uid: '3c6f9f4a-1c3d-4e5f-8a9b-0c1d2e3f4a5c',
    paredeExpressID, kind,
    offsetMm: 1000, widthMm: 1200, heightMm: 1200, sillMm: 900,
  };
}

/** Uma parede traduzida, como `traduzirParedes` a entrega. */
type ParedeFalsa = ReturnType<typeof paredeFalsa>;
function paredeFalsa(uid: string | null, alturaMm: number | null, nomeDoConjunto = '') {
  return {
    expressID: 900, globalId: 'G', nome: 'Wand-1', uid, nomeDoConjunto,
    a: { x: 0, y: 0 }, b: { x: 4000, y: 0 },
    espessuraMm: 190, alturaMm,
    camadas: [
      { espessuraMm: 25, itemCode: '', descricao: 'Reboco', funcao: 'VEDACAO' as const },
      { espessuraMm: 165, itemCode: '', descricao: 'Bloco', funcao: 'VEDACAO' as const },
    ],
    alinhamento: 'DIREITA' as const,
    cotaBaseMm: 0, pavimento: 100,
  };
}

vi.mock('../../services/ifcParametricoService', () => ({
  lerPecasParametricas: vi.fn(async () => ({
    pecas: [],
    // A tela lê paredes e vãos desde 07/09/2026; os casos abaixo são de
    // ESTRUTURA, e as listas vazias mantêm o cenário de cada um como era.
    paredes: [],
    vaos: [],
    pavimentos: cenario.pavimentos,
    recusas: [],
    fatorParaMm: 10,
  })),
  // E7.2: a elétrica — vazia nos casos de estrutura, para cada cenário ficar como era.
  lerEletricaParametrica: vi.fn(async () => ({ pontos: [], eletrodutos: [], recusas: [] })),
  // E9.3: o incêndio — vazio também.
  lerIncendioParametrico: vi.fn(async () => ({ pontos: [], eletrodutos: [], recusas: [] })),
  // E10.1: a climatização — vazia também.
  lerClimatizacaoParametrica: vi.fn(async () => ({ pontos: [], eletrodutos: [], recusas: [] })),
}));
// Duas peças nos extremos MEDIDOS do arquivo real (Igreja Divino): a pegada
// resultante é de 19,78 × 19,18 m, nascendo quase na origem do IFC.
type PecaTraduzidaFalsa = ReturnType<typeof pilar>;

/** Um pilar no ponto dado, pertencente ao pavimento dado. */
function pilar(x: number, y: number, pavimento: number, nome: string) {
  return {
    expressID: x, globalId: nome, nome, kind: 'PILAR' as const,
    pontos: [point(x, y)], larguraMm: 200, profundidadeMm: 400,
    alturaMm: 3000, cotaBaseMm: 0, circular: false, rotacaoDeg: 0, pavimento,
  };
}

vi.mock('../../utils/ifcParaKernel', async (real) => {
  const mod = await real<typeof import('../../utils/ifcParaKernel')>();
  return {
    ...mod,
    traduzirPecas: vi.fn(() => ({ pecas: cenario.pecas, recusas: [] })),
    traduzirParedes: vi.fn(() => ({ paredes: cenario.paredes, recusas: [] })),
    traduzirVaos: vi.fn(() => ({ vaos: cenario.vaos, recusas: [] })),
  };
});

import PainelImportarIfc from '../../components/blueprint/PainelImportarIfc';

/**
 * L3 (14/12/2026): sem origem do projeto, a primeira importação a define — o lote ganha um `SetOrigemDoProjeto` no
 * fim. Estes casos tratam de outra coisa; a origem tem os testes dela (`PainelImportarOrigemDoProjeto.test.tsx`).
 */
const semOrigem = <T,>(cs: T): T => (cs as unknown as { type: string }[]).filter((c) => c.type !== 'SetOrigemDoProjeto') as unknown as T;

// Duas peças nos extremos MEDIDOS do arquivo real (Igreja Divino): a pegada
// resultante é de 19,78 × 19,18 m, nascendo quase na origem do IFC.
const NOS_EXTREMOS = [pilar(150, 750, 100, 'P1'), pilar(19930, 19930, 100, 'P2')];

/** Desenho existente: uma parede a 50 m da origem, longe do IFC de propósito. */
function comParede(): { model: BlueprintModel; levelId: string } {
  const base = applyCommand(emptyModel(), {
    type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800,
  });
  const levelId = base.model.levels[0].id;
  const r = applyCommand(base.model, {
    type: 'AddWall', levelId, a: point(50000, 50000), b: point(56000, 50000),
    thicknessMm: 150, heightMm: 2800,
  });
  return { model: r.model, levelId };
}

/** Térreo em 0 e Superior em 7,80 m — as cotas reais do modelo. */
function comDoisNiveis(): { model: BlueprintModel; levelId: string } {
  const a = applyCommand(emptyModel(), {
    type: 'AddLevel', name: 'Térreo', elevationMm: 3400, defaultHeightMm: 2800,
  });
  const b = applyCommand(a.model, {
    type: 'AddLevel', name: 'Superior', elevationMm: 7800, defaultHeightMm: 2800,
  });
  return { model: b.model, levelId: b.model.levels[0].id };
}

/** Dispara a leitura do arquivo e espera a tela de conferência. */
async function lerArquivo(container: HTMLElement) {
  const input = container.querySelector('#importar-ifc-arquivo') as HTMLInputElement;
  const arquivo = new File(['x'], 'estrutural.ifc', { type: 'application/octet-stream' });
  Object.defineProperty(arquivo, 'arrayBuffer', { value: async () => new ArrayBuffer(8) });
  fireEvent.change(input, { target: { files: [arquivo] } });
  await waitFor(() => expect(screen.getByText(/Pavimentos/)).toBeTruthy());
}

/** Monta a tela e chega ao passo de conferência, com o arquivo já lido. */
async function abrirComArquivo(onImportar = vi.fn(), extras: Partial<React.ComponentProps<typeof PainelImportarIfc>> = {}) {
  const { model, levelId } = comParede();
  const { container } = render(
    <PainelImportarIfc model={model} levelIdAtivo={levelId} onImportar={onImportar} {...extras} />,
  );
  const input = container.querySelector('#importar-ifc-arquivo') as HTMLInputElement;
  const arquivo = new File(['x'], 'estrutural.ifc', { type: 'application/octet-stream' });
  // jsdom não implementa File.arrayBuffer.
  Object.defineProperty(arquivo, 'arrayBuffer', { value: async () => new ArrayBuffer(8) });
  fireEvent.change(input, { target: { files: [arquivo] } });
  await waitFor(() => expect(screen.getByText(/Posição/)).toBeTruthy());
  return { onImportar };
}

describe('PainelImportarIfc · onde o modelo cai', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cenario.pavimentos = [{ expressID: 100, nome: 'Térreo', elevacao: 0, elevacaoMm: 0 }];
    cenario.pecas = NOS_EXTREMOS;
    cenario.paredes = [];
    cenario.vaos = [];
  });

  it('⚠️ E7.2: se a leitura da ELÉTRICA falhar, a estrutura entra mesmo assim e a falha vira recusa com o motivo', async () => {
    const { lerEletricaParametrica } = await import('../../services/ifcParametricoService');
    (lerEletricaParametrica as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('malha corrompida'));
    const { onImportar } = await abrirComArquivo();
    expect(screen.getByText(/não foi possível ler a elétrica do arquivo: malha corrompida/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Importar 2$/ }));
    expect(onImportar).toHaveBeenCalledTimes(1);
    expect((semOrigem(onImportar.mock.calls[0][0]) as { type: string }[]).filter((c) => c.type === 'AddStructural')).toHaveLength(2);
  });

  it('⚠️ E9.3: se a leitura do INCÊNDIO falhar, a estrutura entra mesmo assim e a falha vira recusa com o motivo', async () => {
    const { lerIncendioParametrico } = await import('../../services/ifcParametricoService');
    (lerIncendioParametrico as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('sistema ilegível'));
    const { onImportar } = await abrirComArquivo();
    expect(screen.getByText(/não foi possível ler o incêndio do arquivo: sistema ilegível/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Importar 2$/ }));
    expect((semOrigem(onImportar.mock.calls[0][0]) as { type: string }[]).filter((c) => c.type === 'AddStructural')).toHaveLength(2);
  });

  it('⚠️ E10.1: se a leitura da CLIMATIZAÇÃO falhar, a estrutura entra mesmo assim e a falha vira recusa com o motivo', async () => {
    const { lerClimatizacaoParametrica } = await import('../../services/ifcParametricoService');
    (lerClimatizacaoParametrica as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('duto ilegível'));
    const { onImportar } = await abrirComArquivo();
    expect(screen.getByText(/não foi possível ler a climatização do arquivo: duto ilegível/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Importar 2$/ }));
    expect((semOrigem(onImportar.mock.calls[0][0]) as { type: string }[]).filter((c) => c.type === 'AddStructural')).toHaveLength(2);
  });

  it('DIZ a pegada e a distância até o desenho, antes de confirmar', async () => {
    await abrirComArquivo();
    // 19,78 × 19,18 m — e o centro do IFC (10,04 · 10,34) contra o da parede
    // (53,00 · 50,00) dá hipotenusa de 42,96 e 39,66 = 58,47 m. Era exatamente
    // uma distância assim que o usuário via sem nenhum aviso na tela.
    expect(screen.getByText(/19,78 × 19,18 m/)).toBeTruthy();
    expect(screen.getByText(/58,47/)).toBeTruthy();
  });

  it('o padrão NÃO desloca: as coordenadas do arquivo são preservadas', async () => {
    const { onImportar } = await abrirComArquivo();
    fireEvent.click(screen.getByRole('button', { name: /Importar/ }));
    const comandos = semOrigem(onImportar.mock.calls[0][0]);
    expect(comandos).toHaveLength(2);
    expect(comandos[0].pontos[0]).toEqual({ x: 150, y: 750 });
    expect(comandos[1].pontos[0]).toEqual({ x: 19930, y: 19930 });
  });

  it('"Centralizar no desenho" move as peças, e move TODAS pelo mesmo vetor', async () => {
    const { onImportar } = await abrirComArquivo();
    fireEvent.change(screen.getByLabelText('Onde ancorar o modelo importado'), {
      target: { value: 'DESENHO' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Importar/ }));
    const comandos = semOrigem(onImportar.mock.calls[0][0]);
    const dx = comandos[0].pontos[0].x - 150;
    const dy = comandos[0].pontos[0].y - 750;
    expect(comandos[1].pontos[0].x - 19930).toBeCloseTo(dx, 6);
    expect(comandos[1].pontos[0].y - 19930).toBeCloseTo(dy, 6);
    // O centro das peças passa a ser o centro da parede.
    const cx = (comandos[0].pontos[0].x + comandos[1].pontos[0].x) / 2;
    const cy = (comandos[0].pontos[0].y + comandos[1].pontos[0].y) / 2;
    expect(cx).toBeCloseTo(53000, 6);
    expect(cy).toBeCloseTo(50000, 6);
  });

  it('sugere o pavimento pela COTA EM MM, e mostra a cota na tela', async () => {
    // Os dois primeiros pavimentos do modelo real: Térreo a 3,40 m e Superior
    // a 7,80 m (o arquivo está em centímetro; o serviço já converteu).
    cenario.pavimentos = [
      { expressID: 100, nome: 'Térreo', elevacao: 340, elevacaoMm: 3400 },
      { expressID: 200, nome: 'Superior', elevacao: 780, elevacaoMm: 7800 },
    ];
    cenario.pecas = [pilar(1000, 1000, 100, 'P1'), pilar(2000, 2000, 200, 'P2')];

    const { model, levelId } = comDoisNiveis();
    const { container } = render(
      <PainelImportarIfc model={model} levelIdAtivo={levelId} onImportar={vi.fn()} />,
    );
    await lerArquivo(container);

    // A cota aparece: sem ela, um par errado não teria como ser percebido.
    // `getAllByText` porque o mesmo "3,40 m" aparece também na opção do nível
    // do desenho — e as duas coincidirem é justamente o acerto que se quer.
    expect(screen.getAllByText(/3,40 m/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/7,80 m/).length).toBeGreaterThan(0);

    // E cada pavimento do IFC aponta para o do desenho na MESMA cota.
    const selects = screen.getAllByLabelText(/Para qual pavimento do desenho vai/);
    expect((selects[0] as HTMLSelectElement).value).toBe(model.levels[0].id);
    expect((selects[1] as HTMLSelectElement).value).toBe(model.levels[1].id);
  });

  it('com o fator ANTIGO (1) os dois pavimentos cairiam no mesmo andar', async () => {
    // É o defeito reproduzido: 340 e 780 lidos como MILÍMETROS. O primeiro fica
    // a 34 cm do térreo (dentro da tolerância de meio metro) e o segundo, a
    // 78 cm de tudo, não tem par — desde a P2.32 a sugestão é CRIAR o pavimento
    // na cota do arquivo (antes caía no ativo, um andar fora). Nenhum aponta para o Superior.
    cenario.pavimentos = [
      { expressID: 100, nome: 'Térreo', elevacao: 340, elevacaoMm: 340 },
      { expressID: 200, nome: 'Superior', elevacao: 780, elevacaoMm: 780 },
    ];
    cenario.pecas = [pilar(1000, 1000, 100, 'P1'), pilar(2000, 2000, 200, 'P2')];

    const { model, levelId } = comDoisNiveis();
    const { container } = render(
      <PainelImportarIfc model={model} levelIdAtivo={levelId} onImportar={vi.fn()} />,
    );
    await lerArquivo(container);

    const selects = screen.getAllByLabelText(/Para qual pavimento do desenho vai/);
    // Com o fator errado, as duas cotas (0,34 e 0,78 m) ficam longe dos pavimentos do desenho (3,40 e 7,80 m):
    // a tela propõe CRIAR dois pavimentos esquisitos — visível, em vez de empilhar tudo no ativo.
    expect((selects[0] as HTMLSelectElement).value).toBe('NOVO');
    expect(within(selects[0] as HTMLElement).getByRole('option', { name: /Criar «Pavimento \+0,34»/ })).toBeInTheDocument();
    expect((selects[1] as HTMLSelectElement).value).toBe('NOVO');
    expect(within(selects[1] as HTMLElement).getByRole('option', { name: /Criar «Pavimento \+0,78»/ })).toBeInTheDocument();
    expect((selects[1] as HTMLSelectElement).value).not.toBe(model.levels[1].id);
  });

  it('a PAREDE do arquivo entra como parede, com a identidade e a composição', async () => {
    cenario.pecas = [];
    cenario.paredes = [paredeFalsa('2b5f9f4a-1c3d-4e5f-8a9b-0c1d2e3f4a5b', 2800)];
    const { onImportar } = await abrirComArquivo();
    fireEvent.click(screen.getByRole('button', { name: /Importar 1/ }));

    const [cmd] = semOrigem(onImportar.mock.calls[0][0]);
    expect(cmd.type).toBe('AddWall');
    // O uid vem do arquivo: é ele que faz a ida e volta com o Revit fechar.
    expect(cmd.uid).toBe('2b5f9f4a-1c3d-4e5f-8a9b-0c1d2e3f4a5b');
    expect(cmd.camadas).toHaveLength(2);
    expect(cmd.alinhamento).toBe('DIREITA');
    expect(cmd.heightMm).toBe(2800);
  });

  it('parede RECORTADA usa o pé-direito do nível, e não zero', async () => {
    // Corpo cortado pelo telhado não traz altura. Zero faria uma parede sem
    // corpo; o pé-direito é a única outra coisa que o desenho sabe.
    cenario.pecas = [];
    cenario.paredes = [paredeFalsa('2b5f9f4a-1c3d-4e5f-8a9b-0c1d2e3f4a5b', null)];
    const { onImportar } = await abrirComArquivo();
    fireEvent.click(screen.getByRole('button', { name: /Importar 1/ }));
    expect(semOrigem(onImportar.mock.calls[0][0])[0].heightMm).toBe(2800);
  });

  it('sem uid no arquivo a parede entra assim mesmo — perde-se a volta, não a parede', async () => {
    cenario.pecas = [];
    cenario.paredes = [paredeFalsa(null, 2800)];
    const { onImportar } = await abrirComArquivo();
    fireEvent.click(screen.getByRole('button', { name: /Importar 1/ }));
    expect(semOrigem(onImportar.mock.calls[0][0])[0].uid).toBeUndefined();
  });

  it('o VÃO aponta para a parede pelo uid, porque o id ainda não existe', async () => {
    // A lista inteira é montada antes de aplicar — é o que faz a importação ser
    // "ou tudo, ou nada". A parede nasce nessa mesma lista, então só a
    // identidade vinda do arquivo pode amarrar o vão a ela.
    cenario.pecas = [];
    cenario.paredes = [paredeFalsa('2b5f9f4a-1c3d-4e5f-8a9b-0c1d2e3f4a5b', 2800)];
    cenario.vaos = [vaoFalso('window')];
    const { onImportar } = await abrirComArquivo();
    fireEvent.click(screen.getByRole('button', { name: /Importar/ }));

    const comandos = semOrigem(onImportar.mock.calls[0][0]);
    const vao = comandos.find((c: { type: string }) => c.type === 'AddOpening');
    expect(vao.wallUid).toBe('2b5f9f4a-1c3d-4e5f-8a9b-0c1d2e3f4a5b');
    expect(vao.kind).toBe('window');
    expect(vao.sillMm).toBe(900);
    // E vem DEPOIS da parede no lote: o kernel resolve o uid contra o que já
    // foi aplicado.
    expect(comandos.findIndex((c: { type: string }) => c.type === 'AddWall')).toBeLessThan(
      comandos.indexOf(vao),
    );
  });

  it('vão de parede que NÃO entrou fica de fora, em vez de pendurado em outra', async () => {
    cenario.pecas = [];
    cenario.paredes = [paredeFalsa('2b5f9f4a-1c3d-4e5f-8a9b-0c1d2e3f4a5b', 2800)];
    cenario.vaos = [vaoFalso('door', 999)];
    const { onImportar } = await abrirComArquivo();
    fireEvent.click(screen.getByRole('button', { name: /Importar/ }));
    const comandos = semOrigem(onImportar.mock.calls[0][0]);
    expect(comandos.some((c: { type: string }) => c.type === 'AddOpening')).toBe(false);
  });

  it('"Encostar na origem" leva o canto da pegada para (0,0)', async () => {
    const { onImportar } = await abrirComArquivo();
    fireEvent.change(screen.getByLabelText('Onde ancorar o modelo importado'), {
      target: { value: 'ORIGEM' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Importar/ }));
    const comandos = semOrigem(onImportar.mock.calls[0][0]);
    expect(comandos[0].pontos[0]).toEqual({ x: 0, y: 0 });
  });
});

// ─── MODELOS DE PAREDE (13/12/2026) ────────────────────────────────────────────
describe('PainelImportarIfc · o nome do conjunto de camadas sugere o modelo', () => {
  const cam = (itemCode: string, espessuraMm: number) => ({ itemCode, espessuraMm, descricao: itemCode, funcao: 'VEDACAO' as const });
  const ALV_19 = modeloDeParedeDaImportacao('a19', 'Alvenaria 19', { familia: 'PAREDE', funcaoDaParede: 'EXTERNA', camadas: [cam('TST-REB', 25), cam('TST-BLOCO', 165)] });
  const DW_150 = modeloDeParedeDaImportacao('dw', 'Drywall 150', { familia: 'PAREDE', funcaoDaParede: 'INTERNA', camadas: [cam('TST-PLACA', 150)] });
  const seletor = (nome: string) => screen.queryByRole('combobox', { name: `Modelo do conjunto ${nome}` }) as HTMLSelectElement | null;
  beforeEach(() => {
    vi.clearAllMocks();
    cenario.pecas = [];
    cenario.vaos = [];
    cenario.paredes = [paredeFalsa('2b5f9f4a-1c3d-4e5f-8a9b-0c1d2e3f4a5b', 2800, 'Alvenaria 19')];
  });

  it('sem a lista de modelos, não há seletor — a importação de sempre', async () => {
    await abrirComArquivo();
    expect(seletor('Alvenaria 19')).toBeNull();
  });

  it('o palpite pelo nome; a parede entra com as camadas e o nome do modelo', async () => {
    const { onImportar } = await abrirComArquivo(vi.fn(), { modelosDeParede: [ALV_19, DW_150] });
    expect(seletor('Alvenaria 19')!.value).toBe('a19');
    fireEvent.click(screen.getByRole('button', { name: /Importar 1/ }));
    const [cmd] = semOrigem(onImportar.mock.calls[0][0]);
    expect(cmd).toMatchObject({ type: 'AddWall', modelo: 'Alvenaria 19', camadas: ALV_19.propriedades.camadas });
    expect(screen.queryByTestId('resumo-parede-divergente')).toBeNull();
  });

  it('"—": a composição do arquivo, sem modelo', async () => {
    const { onImportar } = await abrirComArquivo(vi.fn(), { modelosDeParede: [ALV_19, DW_150] });
    fireEvent.change(seletor('Alvenaria 19')!, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Importar 1/ }));
    const [cmd] = semOrigem(onImportar.mock.calls[0][0]);
    expect(cmd.modelo).toBeUndefined();
    expect(cmd.camadas.map((c: { descricao: string }) => c.descricao)).toEqual(['Reboco', 'Bloco']);
  });

  it('modelo de largura diferente (> 5 mm): entra o modelo, e o resumo aponta', async () => {
    await abrirComArquivo(vi.fn(), { modelosDeParede: [ALV_19, DW_150] });
    fireEvent.change(seletor('Alvenaria 19')!, { target: { value: 'dw' } });
    expect(screen.getByTestId('resumo-parede-divergente').textContent).toBe(
      "1 parede com o modelo de largura diferente da medida (mais de 5 mm) — ficou o modelo: 'Drywall 150': medida de 190 mm",
    );
  });
});
