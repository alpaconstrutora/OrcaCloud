// @vitest-environment jsdom
/**
 * E4 — o painel de versões, exportação e comparação.
 *
 * Classe alvo: **ação apresentada ao usuário que não funciona**. Aqui o
 * candidato principal é o botão de exportar habilitado numa escala em que o
 * desenho não cabe — clicar produziria uma folha que diz 1:50 e mede outra
 * coisa, ou um erro depois do clique, quando já era para ter sido dito antes.
 */
import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../../lib/queryClient';
import { preferenciasKeys } from '../../lib/queryKeys';
import { exibicaoEletricaDaPrancha, type LinhaDePreferencia } from '../../utils/preferencias/resolver';
import type { BlueprintStudy } from '../../types/blueprint';
import {
  applyBatch,
  applyCommand,
  canonicalPayload,
  emptyModel,
  modelFromCanonicalPayload,
  parseCanonicalPayload,
  point,
  snapshotHash,
  type BlueprintModel,
  type Command,
} from '../../utils/blueprintKernel';

const listSnapshots = vi.fn();
const getSnapshot = vi.fn();
const exportarPranchasPdf = vi.fn();
const exportarPranchasPng = vi.fn();
const exportarManifesto = vi.fn();
const exportarDxf = vi.fn();
const exportarDwg = vi.fn();
const exportarIfc = vi.fn();
const publicarNoGed = vi.fn();
const compartilharComCliente = vi.fn();
const listClients = vi.fn();
const exportarConjuntoPdf = vi.fn();
const listSheetTemplates = vi.fn();
const createSheetTemplate = vi.fn();
const removeSheetTemplate = vi.fn();

// As preferências da planta elétrica: o painel pede a PRANCHA da organização e do estudo abertos (REGRA #5)
// e a leva nas opções de exportação.
const PRANCHA_DA_EMPRESA = { fios: true, circuitoNosFios: true, bitola: false, diametro: true, circuitoNoPonto: true, potencia: false, comando: true, instrucaoSugerida: false, condutoresDoTrecho: true };
const usePreferenciasEletricas = vi.fn();
vi.mock('../../hooks/usePreferenciasEletricas', () => ({
  usePreferenciasEletricas: (...a: unknown[]) => usePreferenciasEletricas(...a),
}));
// "Padrão da prancha: da empresa" apaga as linhas ESTUDO — o serviço é a única camada que fala com o banco.
const apagarDoEstudo = vi.fn();
vi.mock('../../services/preferenciasService', () => ({
  preferenciasService: { apagarDoEstudo: (...a: unknown[]) => apagarDoEstudo(...a) },
}));
const alterarPreferencia = vi.fn();

vi.mock('../../services/blueprintSheetTemplateService', () => ({
  blueprintSheetTemplateService: {
    list: (...a: unknown[]) => listSheetTemplates(...a),
    create: (...a: unknown[]) => createSheetTemplate(...a),
    remove: (...a: unknown[]) => removeSheetTemplate(...a),
  },
}));

vi.mock('../../services/blueprintGedService', () => ({
  publicarNoGed: (...a: unknown[]) => publicarNoGed(...a),
  compartilharComCliente: (...a: unknown[]) => compartilharComCliente(...a),
}));

vi.mock('../../services/clientService', () => ({
  clientService: { listClients: (...a: unknown[]) => listClients(...a) },
}));

// O vínculo com a topografia é buscado a cada render do painel: sem simular, o teste ia ao banco de
// verdade e a resposta chegava depois do fim do arquivo — setState sem `window` (CI, 17/12).
vi.mock('../../services/blueprintSnapshotTopografiaService', () => ({
  blueprintSnapshotTopografiaService: { porEstudo: () => Promise.resolve({}) },
}));

vi.mock('../../services/blueprintService', () => ({
  listSnapshots: (...a: unknown[]) => listSnapshots(...a),
  getSnapshot: (...a: unknown[]) => getSnapshot(...a),
}));

vi.mock('../../services/blueprintExportService', () => ({
  exportarPranchasPdf: (...a: unknown[]) => exportarPranchasPdf(...a),
  exportarPranchasPng: (...a: unknown[]) => exportarPranchasPng(...a),
  exportarManifesto: (...a: unknown[]) => exportarManifesto(...a),
  exportarDxf: (...a: unknown[]) => exportarDxf(...a),
  exportarDwg: (...a: unknown[]) => exportarDwg(...a),
  exportarIfc: (...a: unknown[]) => exportarIfc(...a),
  exportarConjuntoPdf: (...a: unknown[]) => exportarConjuntoPdf(...a),
  // Puro — a mesma lista do serviço (E2.1 acrescentou hidráulica e esgoto).
  ehPlantaDaPrancha: (p: string) => ['planta', 'eletrica', 'humanizada', 'hidraulica', 'sanitaria'].includes(p),
}));

const study: BlueprintStudy = {
  id: 'std_1',
  organization_id: 'org_1',
  project_id: 'prj_1',
  name: 'Casa térrea',
  unit_system: 'METRIC',
  status: 'RASCUNHO',
  created_by: null,
  created_at: '',
  updated_at: '',
};

/** Payload canônico de uma sala de `l` × `a` metros. */
function payloadSala(l: number, a: number) {
  const r = applyCommand(emptyModel(), {
    type: 'AddLevel',
    name: 'Térreo',
    elevationMm: 0,
    defaultHeightMm: 2800,
  });
  const levelId = r.model.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({
    type: 'AddWall',
    levelId,
    a: point(ax, ay),
    b: point(bx, by),
    thicknessMm: 150,
    heightMm: 2800,
  });

  const m = applyBatch(r.model, [
    w(0, 0, l * 1000, 0),
    w(l * 1000, 0, l * 1000, a * 1000),
    w(l * 1000, a * 1000, 0, a * 1000),
    w(0, a * 1000, 0, 0),
  ]).model;

  return JSON.parse(canonicalPayload(m));
}

function snap(id: string, revision: number, l = 4, a = 3) {
  return {
    id,
    study_id: 'std_1',
    branch_id: 'brc_1',
    organization_id: 'org_1',
    revision,
    hash: `hash${revision}00000000000000`,
    kernel_version: 'blueprint-kernel-ts-0.3.0',
    notes: null,
    published_by: null,
    published_at: '2026-08-09T12:00:00Z',
    payload: payloadSala(l, a),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  listSnapshots.mockResolvedValue([snap('snap_2', 2), snap('snap_1', 1)]);
  // Sempre uma promessa: o painel busca os clientes assim que há o que
  // compartilhar, e um mock sem retorno derruba casos que não falam de cliente.
  listClients.mockResolvedValue([]);
  listSheetTemplates.mockResolvedValue([]);
  usePreferenciasEletricas.mockReturnValue({
    tela: PRANCHA_DA_EMPRESA,
    prancha: PRANCHA_DA_EMPRESA,
    linhasDaPrancha: [],
    alterar: alterarPreferencia,
  });
  alterarPreferencia.mockResolvedValue(undefined);
  apagarDoEstudo.mockResolvedValue(undefined);
  getSnapshot.mockImplementation(async (id: string) =>
    id === 'snap_1' ? snap('snap_1', 1) : snap('snap_2', 2),
  );
});

async function montar(modeloAtual?: BlueprintModel) {
  const { default: PainelVersoes } = await import('../../components/blueprint/PainelVersoes');
  // O `ClientSelect` (compartilhar com o cliente) abre um `Sheet`, que usa `useConfirm`.
  const { ConfirmProvider } = await import('../../components/ui/confirm');
  // O painel lê o cliente do PROVEDOR (`useQueryClient`); o teste usa o singleton do app para espiá-lo.
  render(
    <QueryClientProvider client={queryClient}>
      <ConfirmProvider><PainelVersoes study={study} modeloAtual={modeloAtual} /></ConfirmProvider>
    </QueryClientProvider>,
  );
  // ⚠️ Esperar a LISTA CHEGAR, não só a chamada sair. `toHaveBeenCalled()`
  // satisfaz-se antes de a promessa resolver e de o painel sair de
  // "Carregando…" — e os testes seguem com `getByLabelText(/escala/i)`
  // SÍNCRONO. Na máquina local a corrida era ganha; no CI do GitHub, sob a
  // suíte inteira, perdeu-se em 13/09/2026 (4 testes, "Unable to find a label
  // /escala/i", "Versão 1"), em dois commits seguidos que nem tocavam neste
  // painel. Ancorar no fim do carregamento fecha a corrida de vez.
  await waitFor(() => expect(listSnapshots).toHaveBeenCalled());
  await waitFor(() => expect(screen.queryByText(/^Carregando…$/)).not.toBeInTheDocument());
}

/**
 * ⚠️ AS CONSULTAS DE BOTÃO SÃO EXATAS, e não por regex.
 *
 * Desde 08/09/2026 este painel tem DOIS botões por formato: um que BAIXA
 * ("PDF") e um que PUBLICA NO GED ("Publicar PDF no GED"). Uma consulta
 * `/PDF/i` casa os dois e falha por ambiguidade — e, se casasse só um, seria
 * pior: o teste poderia estar afirmando sobre o botão errado sem avisar.
 */
describe('PainelVersoes · histórico', () => {
  it('lista as versões com número, data e hash', async () => {
    await montar();
    // Por `role`, e não por texto: "Versão 1" também aparece como opção do
    // seletor de comparação, e `getByText` acharia as duas.
    expect(await screen.findByRole('button', { name: /Versão 2/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Versão 1/ })).toBeInTheDocument();
    // O hash é o que liga a folha impressa à versão.
    expect(screen.getAllByText(/hash200000000000/).length).toBeGreaterThan(0);
  });

  it('sem versão publicada, explica em vez de mostrar tela vazia', async () => {
    listSnapshots.mockResolvedValue([]);
    await montar();
    expect(await screen.findByText(/Nenhuma versão publicada ainda/i)).toBeInTheDocument();
  });

  it('com uma versão só, não oferece comparação', async () => {
    listSnapshots.mockResolvedValue([snap('snap_1', 1)]);
    await montar();
    expect(await screen.findByText(/não há com o que comparar/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/versão a comparar/i)).not.toBeInTheDocument();
  });
});

describe('PainelVersoes · exportação', () => {
  it('⚠️ as preferências da prancha (da organização e do estudo abertos) chegam às opções de exportação', async () => {
    await montar();
    const user = userEvent.setup();
    expect(usePreferenciasEletricas).toHaveBeenCalledWith({ organizationId: 'org_1', studyId: 'std_1' });

    await waitFor(() => expect(screen.getByRole('button', { name: 'PDF' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'PDF' }));

    expect(exportarPranchasPdf).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ exibicaoEletrica: PRANCHA_DA_EMPRESA }),
      expect.anything(),
    );
  });

  it('exporta na escala escolhida, e a escala chega ao serviço', async () => {
    await montar();
    const user = userEvent.setup();

    await waitFor(() => expect(screen.getByRole('button', { name: 'PDF' })).toBeEnabled());
    await user.selectOptions(screen.getByLabelText(/escala/i), '50');
    await user.click(screen.getByRole('button', { name: 'PDF' }));

    expect(exportarPranchasPdf).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ denominador: 50, revisao: 2 }),
      expect.arrayContaining(['planta']),
    );
  });

  it('A ESCALA QUE NÃO CABE DESABILITA O BOTÃO, E DIZ QUAL CABERIA', async () => {
    // Descobrir que não cabe DEPOIS de clicar é descobrir tarde. E exportar
    // encolhido produziria uma folha que diz 1:20 e mede outra coisa.
    await montar();
    const user = userEvent.setup();

    await user.selectOptions(screen.getByLabelText(/escala/i), '20');

    await waitFor(() =>
      expect(screen.getByText(/não cabe em 1:20 neste papel/i)).toBeInTheDocument(),
    );
    expect(screen.getByText(/A partir de 1:\d+ cabe/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'PDF' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'PNG' })).toBeDisabled();
  });

  it('o manifesto continua disponível mesmo quando o desenho não cabe', async () => {
    // Ele não é uma folha: é o JSON que liga o arquivo à versão, e independe de
    // escala.
    await montar();
    await userEvent.setup().selectOptions(screen.getByLabelText(/escala/i), '20');

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /manifesto/i })).toBeEnabled(),
    );
  });

  it('trocar o papel volta a fazer caber', async () => {
    await montar();
    const user = userEvent.setup();

    await user.selectOptions(screen.getByLabelText(/escala/i), '20');
    await waitFor(() => expect(screen.getByRole('button', { name: 'PDF' })).toBeDisabled());

    await user.selectOptions(screen.getByLabelText(/papel/i), 'A1');
    await waitFor(() => expect(screen.getByRole('button', { name: 'PDF' })).toBeEnabled());
  });

  it('exportar parte da VERSÃO escolhida, não do rascunho', async () => {
    await montar();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: /Versão 1/ }));
    await waitFor(() => expect(getSnapshot).toHaveBeenCalledWith('snap_1'));

    await user.click(screen.getByRole('button', { name: 'PDF' }));
    expect(exportarPranchasPdf).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ revisao: 1, hash: 'hash100000000000000' }),
      expect.anything(),
    );
  });
});

describe('PainelVersoes · comparação (RF-124)', () => {
  it('compara duas versões e mostra a alteração em frase', async () => {
    // A versão 1 é uma sala 4 × 3; a 2, uma 6 × 3. O que interessa a quem revisa
    // é "o ambiente cresceu", não "3 linhas mudaram no JSON".
    listSnapshots.mockResolvedValue([snap('snap_2', 2, 6, 3), snap('snap_1', 1, 4, 3)]);
    getSnapshot.mockImplementation(async (id: string) =>
      id === 'snap_1' ? snap('snap_1', 1, 4, 3) : snap('snap_2', 2, 6, 3),
    );

    await montar();
    const user = userEvent.setup();

    await user.selectOptions(await screen.findByLabelText(/versão a comparar/i), 'snap_1');
    await user.click(screen.getByRole('button', { name: /comparar/i }));

    // 12,00 → 18,00 m² de área de eixo.
    expect(await screen.findByText(/\+6,00 m²/)).toBeInTheDocument();
  });

  it('versões idênticas dizem isso, em vez de lista vazia', async () => {
    await montar();
    const user = userEvent.setup();

    await user.selectOptions(await screen.findByLabelText(/versão a comparar/i), 'snap_1');
    await user.click(screen.getByRole('button', { name: /comparar/i }));

    expect(await screen.findByText(/mesma geometria/i)).toBeInTheDocument();
  });
});

describe('PainelVersoes · DXF, IFC e cotas', () => {
  it('DXF e IFC NÃO dependem da escala caber — eles não têm escala', () => {
    // Os dois saem em 1:1, em unidade real. Desabilitá-los junto com o PDF
    // esconderia uma exportação que funcionaria perfeitamente.
    return (async () => {
      await montar();
      const user = userEvent.setup();

      await user.selectOptions(screen.getByLabelText(/escala/i), '20');
      await waitFor(() => expect(screen.getByRole('button', { name: 'PDF' })).toBeDisabled());

      expect(screen.getByRole('button', { name: 'DXF' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'IFC' })).toBeEnabled();
    })();
  });

  it('a tela diz o que o IFC LEVA e o que NÃO leva', async () => {
    // O que um IFC não contém é indistinguível do que não existe. Descobrir isso
    // só depois de abrir o arquivo no visualizador é tarde. Desde 04/09/2026 o
    // IFC leva portas e janelas; o aviso passou a listar o que ficou de fora.
    await montar();
    // `findByText` casa os nós de texto DIRETOS de um elemento: "não leva" mora
    // num <strong> próprio, e o resto da frase no <p>. Duas asserções, então.
    expect(await screen.findByText(/leva portas e janelas com vão/i)).toBeInTheDocument();
    expect(await screen.findByText(/^não leva$/i)).toBeInTheDocument();
    // E7.1 (29/09/2026): a frase dizia "não leva escada, forro, instalações nem armadura" — e as três
    // primeiras SAEM no IFC (IfcStair/IfcRamp, IfcCovering, as redes e a elétrica). Agora ela diz o que
    // a cobertura do próprio arquivo declara de fora.
    expect(await screen.findByText(/armadura, ar-condicionado, gás nem os preventivos de incêndio/i)).toBeInTheDocument();
    expect(await screen.findByText(/escada, forro e as instalações/i)).toBeInTheDocument();
  });

  // A1b (18/12/2026): o DWG mora entre o DXF e o IFC, em "Para outros programas" — é o mesmo desenho do DXF.
  it('DWG: fica entre DXF e IFC, exporta com as mesmas vistas do DXF, e a falha aparece como a das outras', async () => {
    await montar();
    const user = userEvent.setup();
    const dwg = await screen.findByRole('button', { name: /exportar dwg/i });
    const ordem = ['DXF', 'Exportar DWG (AutoCAD 2018)', 'IFC'].map((n) => screen.getByRole('button', { name: n }));
    expect(ordem[0].compareDocumentPosition(ordem[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(ordem[1].compareDocumentPosition(ordem[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    exportarDwg.mockResolvedValueOnce(undefined);
    await user.click(dwg);
    expect(exportarDwg).toHaveBeenCalledTimes(1);

    exportarDwg.mockRejectedValueOnce(new Error('O DWG sairia sem 2 HATCH — exporte o DXF.'));
    await user.click(dwg);
    expect(await screen.findByText(/O DWG sairia sem 2 HATCH/)).toBeInTheDocument();
  });

  it('PAVIMENTOS no DXF/DWG: com 2 pavimentos desenhados, o seletor aparece; "Só" um chega ao serviço; padrão = todos lado a lado', async () => {
    // 18/12/2026: o DXF punha os pavimentos um sobre o outro — "parede onde nunca existiu".
    const doisPavimentos = () => {
      const base = applyBatch(emptyModel(), [
        { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 },
        { type: 'AddLevel', name: 'Superior', elevationMm: 3000, defaultHeightMm: 2800 },
      ]).model;
      const parede = (levelId: string, x: number): Command => ({ type: 'AddWall', levelId, a: point(x, 0), b: point(x, 3000), thicknessMm: 150, heightMm: 2800 });
      return JSON.parse(canonicalPayload(applyBatch(base, [parede(base.levels[0].id, 0), parede(base.levels[1].id, 2000)]).model));
    };
    getSnapshot.mockImplementation(async (id: string) => ({ ...snap(id, id === 'snap_1' ? 1 : 2), payload: doisPavimentos() }));
    await montar();
    const user = userEvent.setup();
    const seletor = await screen.findByLabelText('Pavimentos');
    expect((seletor as HTMLSelectElement).value).toBe('TODOS');
    await user.click(screen.getByRole('button', { name: 'DXF' }));
    expect(exportarDxf.mock.calls[0][1]).toMatchObject({ pavimentos: { modo: 'TODOS' } });

    await user.selectOptions(seletor, 'Só Superior');
    exportarDwg.mockResolvedValueOnce(undefined);
    await user.click(screen.getByRole('button', { name: /exportar dwg/i }));
    expect(exportarDwg.mock.calls[0][1]).toMatchObject({ pavimentos: { modo: 'UM', levelId: 'lvl_0002' } });
    // O mesmo seletor vale para o PDF.
    await user.click(screen.getByRole('button', { name: 'PDF' }));
    expect(exportarPranchasPdf.mock.calls[0][1]).toMatchObject({ pavimentos: { modo: 'UM', levelId: 'lvl_0002' } });
  });

  it('com UM pavimento desenhado, sem seletor de pavimentos', async () => {
    await montar();
    await screen.findByRole('button', { name: 'DXF' });
    expect(screen.queryByLabelText('Pavimentos')).toBeNull();
  });

  it('a tela declara que DXF e IFC saem em 1:1', async () => {
    await montar();
    expect(await screen.findByText(/1:1, em milímetro real/i)).toBeInTheDocument();
  });

  it('ligar cota chega ao serviço e avisa que a cota é de EIXO', async () => {
    await montar();
    const user = userEvent.setup();

    await user.click(screen.getByRole('checkbox', { name: /cotas/i }));
    expect(await screen.findByText(/medidas no EIXO das paredes/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'PDF' }));
    expect(exportarPranchasPdf).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ cotas: true }),
      expect.anything(),
    );
  });
});

describe('PainelVersoes · publicar no GED', () => {
  beforeEach(() => {
    publicarNoGed.mockReset();
    publicarNoGed.mockResolvedValue([
      { documento: { id: 'doc-1' }, artefato: { tipo: 'ifc' } },
      { documento: { id: 'doc-2' }, artefato: { tipo: 'cobertura' } },
    ]);
  });

  it('leva a ORGANIZAÇÃO e a OBRA do estudo, e a revisão da versão escolhida', async () => {
    // Errar a organização aqui não dá erro de tipo: dá recusa da RLS de
    // `opura_documents`, em produção, com o arquivo já no Storage.
    const user = userEvent.setup();
    await montar();
    await waitFor(() => expect(screen.getByRole('button', { name: 'IFC' })).toBeEnabled());

    await user.click(screen.getByRole('button', { name: 'Publicar IFC no GED' }));

    await waitFor(() => expect(publicarNoGed).toHaveBeenCalled());
    const [formato, , , alvo] = publicarNoGed.mock.calls[0];
    expect(formato).toBe('ifc');
    expect(alvo).toEqual(
      expect.objectContaining({
        organizationId: 'org_1',
        projectId: 'prj_1',
        titulo: 'Casa térrea',
        revisao: 2,
      }),
    );
    expect(String(alvo.hash).length).toBeGreaterThan(0);
  });

  it('diz o que foi parar no GED — inclusive a COBERTURA', async () => {
    const user = userEvent.setup();
    await montar();
    await waitFor(() => expect(screen.getByRole('button', { name: 'IFC' })).toBeEnabled());

    await user.click(screen.getByRole('button', { name: 'Publicar IFC no GED' }));

    // Na MESMA frase: "2 arquivos" sem dizer quais deixaria quem publicou sem
    // saber se a cobertura foi junto — que é justamente o ponto.
    const aviso = await screen.findByText(/2 arquivos em Documentos/);
    expect(aviso).toHaveTextContent('ifc, cobertura');
  });

  it('⚠️ a FALHA aparece ao lado do botão, e não no rodapé', async () => {
    // A fatia anterior desta etapa foi publicada QUEBRADA porque o erro
    // renderizava abaixo da dobra: o serviço levantava, o estado era gravado, e
    // a tela não mostrava nada onde quem clicou estava olhando.
    publicarNoGed.mockRejectedValue(new Error('permission denied for table opura_documents'));
    const user = userEvent.setup();
    await montar();
    await waitFor(() => expect(screen.getByRole('button', { name: 'IFC' })).toBeEnabled());

    await user.click(screen.getByRole('button', { name: 'Publicar IFC no GED' }));

    const aviso = await screen.findByText(/permission denied for table opura_documents/);
    const secao = screen.getByText('Publicar no GED').closest('div');
    expect(secao).toContainElement(aviso);
  });
});

/**
 * Compartilhar com o cliente, de dentro do editor (09/09/2026).
 *
 * Classe alvo: **mandar ao cliente a revisão errada sem nenhum aviso**. O
 * caminho antigo era sair da planta e achar os arquivos no módulo Documentos,
 * com a revisão anterior ao lado da nova e a cobertura como um segundo arquivo
 * de nome parecido — achar o arquivo é o passo que erra, e errar ali não dá
 * erro, dá o arquivo errado no Portal.
 */
describe('PainelVersoes · compartilhar com o cliente', () => {
  beforeEach(() => {
    publicarNoGed.mockReset();
    compartilharComCliente.mockReset();
    listClients.mockReset();
    publicarNoGed.mockResolvedValue([
      { documento: { id: 'doc-1' }, artefato: { tipo: 'ifc' } },
      { documento: { id: 'doc-2' }, artefato: { tipo: 'cobertura' } },
    ]);
    compartilharComCliente.mockResolvedValue(undefined);
    listClients.mockResolvedValue([
      { id: 'cli-1', name: 'Construtora Alfa' },
      { id: 'cli-2', name: 'Beta Incorporações' },
    ]);
  });

  /**
   * O campo Cliente é o `ClientSelect` (drawer com busca), não um `<select>`:
   * abre pelo gatilho (`aria-haspopup="dialog"`) e escolhe clicando na linha.
   */
  async function escolherCliente(user: ReturnType<typeof userEvent.setup>, nome: string) {
    const gatilho = screen.getAllByRole('button').find(b => b.getAttribute('aria-haspopup') === 'dialog')!;
    await user.click(gatilho);
    await user.click(await screen.findByRole('cell', { name: new RegExp(nome) }));
  }

  /** Publica o IFC e devolve o `user` já pronto para o resto do caso. */
  async function publicarIfc() {
    const user = userEvent.setup();
    await montar();
    await waitFor(() => expect(screen.getByRole('button', { name: 'IFC' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Publicar IFC no GED' }));
    await waitFor(() => expect(publicarNoGed).toHaveBeenCalled());
    return user;
  }

  it('não oferece compartilhar ANTES de publicar — não há o que mandar', async () => {
    await montar();
    await waitFor(() => expect(screen.getByRole('button', { name: 'IFC' })).toBeEnabled());
    expect(screen.queryByRole('button', { name: 'Compartilhar' })).toBeNull();
  });

  it('manda os arquivos que ACABARAM de ser publicados — a cobertura junto', async () => {
    const user = await publicarIfc();

    await screen.findByRole('button', { name: 'Compartilhar' });
    await waitFor(() => expect(listClients).toHaveBeenCalledWith('org_1'));
    await escolherCliente(user, 'Construtora Alfa');
    await user.click(screen.getByRole('button', { name: 'Compartilhar' }));

    // Os DOIS: reter a cobertura entregaria o IFC parcial sem o que o limita.
    await waitFor(() => expect(compartilharComCliente).toHaveBeenCalledWith(['doc-1', 'doc-2'], 'cli-1'));
    expect(await screen.findByText(/2 arquivos no Portal de Construtora Alfa/)).toBeTruthy();
  });

  it('⚠️ os clientes vêm da organização do ESTUDO, e não do seletor do topo', async () => {
    // Com "Todas as organizações" no topo, o contexto devolve nulo e a lista
    // viria de TODAS — e compartilhar documento da org A com cliente da org B é
    // vazamento entre inquilinos.
    await publicarIfc();
    await waitFor(() => expect(listClients).toHaveBeenCalledWith('org_1'));
  });

  it('⚠️ TROCAR DE VERSÃO apaga a oferta — senão o cliente recebe a revisão errada', async () => {
    // Publicar a revisão 2, mudar o seletor para a 1 e clicar em compartilhar:
    // os ids são os da 2, a tela fala da 1, e ninguém é avisado.
    const user = await publicarIfc();
    await screen.findByRole('button', { name: 'Compartilhar' });

    await user.click(screen.getByRole('button', { name: /Versão 1/ }));
    await waitFor(() => expect(getSnapshot).toHaveBeenCalledWith('snap_1'));

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Compartilhar' })).toBeNull());
    expect(compartilharComCliente).not.toHaveBeenCalled();
  });

  it('publicar DOIS formatos manda os dois — o segundo não substitui o primeiro', async () => {
    const user = await publicarIfc();
    publicarNoGed.mockResolvedValue([{ documento: { id: 'doc-9' }, artefato: { tipo: 'pdf' } }]);
    await user.click(screen.getByRole('button', { name: 'Publicar PDF no GED' }));

    // O número vai dentro de um `<strong>`, então a frase está partida em
    // vários nós — a asserção é sobre o texto da SEÇÃO.
    await waitFor(() => {
      const secao = screen.getByText('Compartilhar com o cliente').closest('div')!;
      expect(secao.textContent).toContain('3 arquivos que você acabou de publicar');
    });
    await escolherCliente(user, 'Beta Incorporações');
    await user.click(screen.getByRole('button', { name: 'Compartilhar' }));

    await waitFor(() =>
      expect(compartilharComCliente).toHaveBeenCalledWith(['doc-1', 'doc-2', 'doc-9'], 'cli-2'),
    );
  });

  it('a FALHA aparece ao lado do botão, e o aviso de sucesso não fica', async () => {
    compartilharComCliente.mockRejectedValue(new Error('permission denied for opura_document_portal_shares'));
    const user = await publicarIfc();
    await screen.findByRole('button', { name: 'Compartilhar' });
    await escolherCliente(user, 'Construtora Alfa');
    await user.click(screen.getByRole('button', { name: 'Compartilhar' }));

    const aviso = await screen.findByText(/permission denied for opura_document_portal_shares/);
    const secao = screen.getByText('Compartilhar com o cliente').closest('div');
    expect(secao).toContainElement(aviso);
    expect(screen.queryByText(/no Portal de/)).toBeNull();
  });
});

describe('PainelVersoes · planta humanizada (E8.4)', () => {
  it('a prancha "Humanizada" chega ao serviço como prancha própria, e o botão obedece à escala como a planta técnica', async () => {
    await montar();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Humanizada' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Planta' }));
    await userEvent.click(screen.getByRole('button', { name: 'PDF' }));
    expect(exportarPranchasPdf).toHaveBeenCalledTimes(1);
    expect(exportarPranchasPdf.mock.calls[0][2]).toEqual(['humanizada']);
    // Escala que não cabe desabilita — a humanizada é uma planta.
    await userEvent.selectOptions(screen.getByLabelText(/escala/i), '20');
    expect(screen.getByRole('button', { name: 'PDF' })).toBeDisabled();
  });
});

describe('PainelVersoes · conjunto de pranchas (E8.3)', () => {
  it('o plano do conjunto é DERIVADO do modelo: índice, planta, 4 fachadas e tabelas numerados com o prefixo; desligar as fachadas tira as folhas; gerar leva o template ao serviço', async () => {
    await montar();
    const painel = screen.getByTestId('conjunto-de-pranchas');
    // Templates de fábrica no seletor; nenhum da organização.
    const seletor = within(painel).getByLabelText('Template de prancha') as HTMLSelectElement;
    expect(Array.from(seletor.options).map((o) => o.textContent)).toEqual(['A1 · 1:50 (padrão) (fábrica)', 'A3 · 1:100 (estudo) (fábrica)', 'A0 · 1:50 (executivo + instalações) (fábrica)']);
    // Topo em "Todas" (REGRA #5): a lista vem de TODAS as organizações do usuário (a RLS filtra), não da org do estudo.
    expect(listSheetTemplates).toHaveBeenCalledWith(null);
    // Sala 4×3 sem corte, sem molhado e sem elétrica: índice + planta + 4 fachadas + tabelas = 7 folhas.
    // O modelo da versão chega depois da lista (getSnapshot): esperar o plano aparecer.
    const plano = await within(painel).findByTestId('plano-do-conjunto');
    expect(within(plano).getAllByRole('listitem')).toHaveLength(7);
    expect(within(plano).getByLabelText('Prancha A-01')).toHaveTextContent(/Índice de pranchas/);
    expect(within(plano).getByLabelText('Prancha A-02')).toHaveTextContent(/Planta — Térreo/);
    expect(within(plano).getByLabelText('Prancha A-02')).toHaveTextContent(/1:50/);
    expect(within(plano).getByLabelText('Prancha A-07')).toHaveTextContent(/Quadro de áreas/);
    // Editar: tirar as fachadas e trocar o prefixo — o plano acompanha na hora.
    await userEvent.click(within(painel).getByTestId('editar-template-de-prancha'));
    const edicao = within(painel).getByTestId('edicao-do-template-de-prancha');
    await userEvent.click(within(edicao).getByLabelText('Fachadas'));
    const prefixo = within(edicao).getByLabelText('Prefixo da numeração das pranchas');
    await userEvent.clear(prefixo);
    await userEvent.type(prefixo, 'ARQ');
    expect(within(plano).getAllByRole('listitem')).toHaveLength(3);
    expect(within(plano).getByLabelText('Prancha ARQ-03')).toHaveTextContent(/Quadro de áreas/);
    await userEvent.type(within(edicao).getByLabelText('Empresa no carimbo'), 'ACME');
    // Gerar: o template editado (sem fachadas, prefixo ARQ, empresa ACME) chega ao serviço, com o modelo e as opções.
    await userEvent.click(within(painel).getByTestId('gerar-conjunto'));
    expect(exportarConjuntoPdf).toHaveBeenCalledTimes(1);
    const [modelo, opcoes, template] = exportarConjuntoPdf.mock.calls[0] as [unknown, { titulo: string; revisao: number }, { incluir: { elevacoes: boolean }; carimbo: { prefixo: string; empresa: string } }];
    expect(modelo).toBeTruthy();
    expect(opcoes.revisao).toBe(2);
    expect(template.incluir.elevacoes).toBe(false);
    expect(template.carimbo).toMatchObject({ prefixo: 'ARQ', empresa: 'ACME' });
  });

  it('salvar como template: nome repetido é recusado ANTES de ir ao banco; nome novo grava na organização e o novo template entra no seletor', async () => {
    const { useStore } = await import('../../store/useStore');
    const orgsAntes = useStore.getState().organizations;
    useStore.setState({ organizations: [{ id: 'org_1', name: 'Org de teste', members: [] }] as never });
    try {
      createSheetTemplate.mockImplementation(async (org: string, nome: string, t: unknown) => ({ id: 'tpl_1', nome, template: t, organization_id: org }));
      await montar();
      const painel = screen.getByTestId('conjunto-de-pranchas');
      await userEvent.click(within(painel).getByTestId('editar-template-de-prancha'));
      await userEvent.click(within(painel).getByTestId('salvar-template-de-prancha'));
      const nome = within(painel).getByLabelText('Nome do template de prancha');
      await userEvent.type(nome, 'A3 · 1:100 (estudo)');
      await userEvent.click(within(painel).getByTestId('confirmar-template-de-prancha'));
      expect(within(painel).getByTestId('erro-do-template-de-prancha')).toHaveTextContent(/já existe/);
      expect(createSheetTemplate).not.toHaveBeenCalled();
      await userEvent.clear(nome);
      await userEvent.type(nome, 'Prefeitura');
      listSheetTemplates.mockResolvedValue([{ id: 'tpl_1', nome: 'Prefeitura', organizationId: 'org_1', active: true, deFabrica: false, template: { papel: 'A2', paisagem: true, denominadorPlanta: 100, denominadorCortes: 100, denominadorAmpliacao: 50, cotas: true, carimbo: { empresa: '', responsavel: '', registro: '', cliente: '', endereco: '', prefixo: 'PM', camposExtras: [] }, incluir: { indice: true, plantas: true, cortes: true, elevacoes: true, ampliacoes: true, tabelas: true, eletrica: true } } }]);
      await userEvent.click(within(painel).getByTestId('confirmar-template-de-prancha'));
      await waitFor(() => expect(createSheetTemplate).toHaveBeenCalledTimes(1));
      expect(createSheetTemplate.mock.calls[0][0]).toBe('org_1');
      expect(createSheetTemplate.mock.calls[0][1]).toBe('Prefeitura');
      // Recarregou e o template está no seletor; escolhê-lo troca o plano (prefixo PM).
      const seletor = within(painel).getByLabelText('Template de prancha') as HTMLSelectElement;
      await waitFor(() => expect(Array.from(seletor.options).map((o) => o.textContent)).toContain('Prefeitura'));
      await userEvent.selectOptions(seletor, 'tpl_1');
      expect(within(painel).getByTestId('plano-do-conjunto')).toHaveTextContent(/PM-01/);
      expect(within(within(painel).getByTestId('plano-do-conjunto')).getByLabelText('Prancha PM-02')).toHaveTextContent(/1:100/);
    } finally {
      useStore.setState({ organizations: orgsAntes });
    }
  });
});

describe('PainelVersoes · padrão da prancha elétrica por planta', () => {
  const PREFIXO = 'planta.eletrica.prancha.';
  /** A empresa mostra a bitola (true); ESTE estudo a esconde (false). */
  const PRANCHA_DO_ESTUDO = { ...PRANCHA_DA_EMPRESA, bitola: false };
  const LINHAS_DO_ESTUDO = [
    { escopo: 'ORGANIZACAO', chave: 'planta.eletrica.prancha.bitola', valor: true },
    { escopo: 'ESTUDO', chave: 'planta.eletrica.prancha.bitola', valor: false },
  ];

  function comEstudoPersonalizado() {
    usePreferenciasEletricas.mockReturnValue({
      tela: PRANCHA_DA_EMPRESA,
      prancha: PRANCHA_DO_ESTUDO,
      linhasDaTela: [],
      linhasDaPrancha: LINHAS_DO_ESTUDO,
      carregando: false,
      erro: null,
      alterar: alterarPreferencia,
    });
  }

  async function abrirComEletrica() {
    await montar();
    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox', { name: 'Elétrica' }));
    return user;
  }

  it('só aparece com a prancha Elétrica marcada', async () => {
    await montar();
    expect(screen.queryByLabelText('Padrão da prancha elétrica')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Elétrica' }));
    expect(screen.getByLabelText('Padrão da prancha elétrica')).toBeInTheDocument();
  });

  it('sem linhas ESTUDO: "da empresa" escolhido e a lista fechada', async () => {
    await abrirComEletrica();
    expect(screen.getByLabelText('Padrão da prancha elétrica')).toHaveValue('empresa');
    expect(screen.queryByRole('heading', { name: 'Prancha' })).not.toBeInTheDocument();
  });

  it('com linhas ESTUDO: "personalizado" escolhido, lista só com a coluna Prancha', async () => {
    comEstudoPersonalizado();
    await abrirComEletrica();
    expect(screen.getByLabelText('Padrão da prancha elétrica')).toHaveValue('estudo');
    expect(screen.getByRole('heading', { name: 'Prancha' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Tela' })).not.toBeInTheDocument();
  });

  it('⚠️ estudo personalizado vence a empresa: as opções levam a prancha do estudo (bitola desligada)', async () => {
    comEstudoPersonalizado();
    const user = await abrirComEletrica();
    await waitFor(() => expect(screen.getByRole('button', { name: 'PDF' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'PDF' }));
    const opcoes = exportarPranchasPdf.mock.calls[0][1] as { exibicaoEletrica: { bitola: boolean } };
    expect(opcoes.exibicaoEletrica.bitola).toBe(false);
  });

  it('escolher "personalizado" sem linhas só abre a lista — nada é gravado nem apagado', async () => {
    const user = await abrirComEletrica();
    await user.selectOptions(screen.getByLabelText('Padrão da prancha elétrica'), 'estudo');
    expect(screen.getByRole('heading', { name: 'Prancha' })).toBeInTheDocument();
    expect(apagarDoEstudo).not.toHaveBeenCalled();
    expect(alterarPreferencia).not.toHaveBeenCalled();
  });

  it('mexer numa chave da lista grava no escopo ESTUDO', async () => {
    const user = await abrirComEletrica();
    await user.selectOptions(screen.getByLabelText('Padrão da prancha elétrica'), 'estudo');
    await user.click(screen.getByRole('checkbox', { name: 'Diâmetro do eletroduto · Prancha' }));
    expect(alterarPreferencia).toHaveBeenCalledWith('prancha', 'diametro', false, 'ESTUDO');
  });

  it('⚠️ escolher "da empresa" apaga as linhas ESTUDO desta planta e refaz a leitura da prancha', async () => {
    comEstudoPersonalizado();
    const invalidar = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined);
    try {
      const user = await abrirComEletrica();
      await user.selectOptions(screen.getByLabelText('Padrão da prancha elétrica'), 'empresa');
      expect(apagarDoEstudo).toHaveBeenCalledWith('std_1', PREFIXO);
      await waitFor(() =>
        expect(invalidar).toHaveBeenCalledWith({ queryKey: ['preferencias', 'prancha', 'org_1', 'std_1'] }),
      );
      expect(screen.getByLabelText('Padrão da prancha elétrica')).toHaveValue('empresa');
      expect(screen.queryByRole('heading', { name: 'Prancha' })).not.toBeInTheDocument();
    } finally {
      invalidar.mockRestore();
    }
  });

  it('"Voltar ao padrão" da lista faz o mesmo que "da empresa"', async () => {
    comEstudoPersonalizado();
    const user = await abrirComEletrica();
    await user.click(screen.getByRole('button', { name: 'Voltar ao padrão da empresa' }));
    expect(apagarDoEstudo).toHaveBeenCalledWith('std_1', PREFIXO);
  });

  it('⚠️ falha ao apagar: avisa o motivo e o seletor continua em "personalizado"', async () => {
    comEstudoPersonalizado();
    apagarDoEstudo.mockRejectedValue(new Error('sem rede'));
    const user = await abrirComEletrica();
    await user.selectOptions(screen.getByLabelText('Padrão da prancha elétrica'), 'empresa');
    expect(await screen.findByText(/sem rede/)).toBeInTheDocument();
    expect(screen.getByLabelText('Padrão da prancha elétrica')).toHaveValue('estudo');
    expect(screen.getByRole('heading', { name: 'Prancha' })).toBeInTheDocument();
  });

  it('⚠️ linha lixo do estudo (chave desconhecida / valor não booleano) não deixa o seletor em "personalizado"', async () => {
    usePreferenciasEletricas.mockReturnValue({
      tela: PRANCHA_DA_EMPRESA,
      prancha: PRANCHA_DA_EMPRESA,
      linhasDaPrancha: [
        { escopo: 'ESTUDO', chave: 'planta.eletrica.prancha.xyz', valor: true },
        { escopo: 'ESTUDO', chave: 'planta.eletrica.prancha.bitola', valor: 'sim' },
      ],
      linhasDaTela: [],
      carregando: false,
      erro: null,
      alterar: alterarPreferencia,
    });
    await abrirComEletrica();
    expect(screen.getByLabelText('Padrão da prancha elétrica')).toHaveValue('empresa');
    expect(screen.queryByRole('heading', { name: 'Prancha' })).not.toBeInTheDocument();
  });

  describe('durante e logo depois da troca para "da empresa"', () => {
    afterEach(() => queryClient.clear());

    const SEM_LINHAS: LinhaDePreferencia[] = [];
    /** Hook que lê o MESMO cache do painel (sem refetch): o que o painel tira do cache é o que o desenho enxerga. */
    function hookSobreOCache(linhas: unknown[]) {
      const chave = preferenciasKeys.prancha('org_1', 'std_1');
      queryClient.setQueryData(chave, linhas);
      usePreferenciasEletricas.mockImplementation(() => {
        const atual = React.useSyncExternalStore(
          (cb) => queryClient.getQueryCache().subscribe(cb),
          () => queryClient.getQueryData<LinhaDePreferencia[]>(chave) ?? SEM_LINHAS,
        );
        return {
          tela: PRANCHA_DA_EMPRESA,
          prancha: exibicaoEletricaDaPrancha(atual),
          linhasDaTela: [],
          linhasDaPrancha: atual,
          carregando: false,
          erro: null,
          alterar: alterarPreferencia,
        };
      });
    }

    it('⚠️ exportar logo após "da empresa" já sai com a prancha da empresa, mesmo sem refetch', async () => {
      hookSobreOCache([
        { escopo: 'ORGANIZACAO', chave: 'planta.eletrica.prancha.bitola', valor: true },
        { escopo: 'ESTUDO', chave: 'planta.eletrica.prancha.bitola', valor: false },
      ]);
      // Sem observador ativo não há refetch: o cache só muda se o PAINEL o limpar.
      const user = await abrirComEletrica();
      await user.click(screen.getByRole('button', { name: 'PDF' }));
      expect((exportarPranchasPdf.mock.calls[0][1] as { exibicaoEletrica: { bitola: boolean } }).exibicaoEletrica.bitola).toBe(false);

      await user.selectOptions(screen.getByLabelText('Padrão da prancha elétrica'), 'empresa');
      await waitFor(() => expect(screen.getByRole('button', { name: 'PDF' })).toBeEnabled());
      await user.click(screen.getByRole('button', { name: 'PDF' }));
      expect((exportarPranchasPdf.mock.calls[1][1] as { exibicaoEletrica: { bitola: boolean } }).exibicaoEletrica.bitola).toBe(true);
    });

    it('⚠️ durante a troca: exportações desligadas com o motivo escrito e a lista travada (clique não grava)', async () => {
      comEstudoPersonalizado();
      let terminar: () => void = () => undefined;
      apagarDoEstudo.mockReturnValue(new Promise<void>((r) => { terminar = r; }));
      const user = await abrirComEletrica();
      await user.selectOptions(screen.getByLabelText('Padrão da prancha elétrica'), 'empresa');

      await waitFor(() => expect(screen.getByRole('button', { name: 'PDF' })).toBeDisabled());
      expect(screen.getByRole('button', { name: 'PNG' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'DXF' })).toBeDisabled();
      expect(screen.getAllByText(/Voltando ao padrão da empresa/).length).toBeGreaterThan(0);

      const chave = screen.getByRole('checkbox', { name: 'Diâmetro do eletroduto · Prancha' });
      expect(chave).toBeDisabled();
      await user.click(chave);
      expect(alterarPreferencia).not.toHaveBeenCalled();

      terminar();
      await waitFor(() => expect(screen.getByRole('button', { name: 'PDF' })).toBeEnabled());
    });
  });
});

describe('PainelVersoes · exportar o DESENHO ATUAL (18/12/2026)', () => {
  // O usuário exportou a versão 2 (de 15/12) achando que era o que via na tela: "tem parede onde nunca existiu".
  // "A exportação continua saindo só de versão publicada? Não."
  const desenho = (l: number, a: number) => modelFromCanonicalPayload(parseCanonicalPayload(JSON.stringify(payloadSala(l, a))));
  const item = (nome: RegExp) => screen.findByRole('button', { name: nome });

  it('abre no desenho atual quando ele difere da última versão, e exporta ELE — sem número de versão', async () => {
    const atual = desenho(6, 3);
    await montar(atual);
    expect(await item(/^desenho atual/i)).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('heading', { name: 'Exportar desenho atual' })).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'DXF' }));
    const [modelo, opcoes] = exportarDxf.mock.calls[0];
    expect(modelo).toBe(atual);
    expect(opcoes).toMatchObject({ revisao: null, hash: snapshotHash(atual) });
  });

  it('abre na última versão quando ela É o desenho atual (mesmo hash)', async () => {
    const atual = desenho(4, 3);
    listSnapshots.mockResolvedValue([{ ...snap('snap_2', 2), hash: snapshotHash(atual) }]);
    await montar(atual);
    expect(await item(/^versão 2/i)).toHaveAttribute('aria-current', 'true');
  });

  it('trocar para a versão exporta a versão; o GED só aceita versão e diz por quê', async () => {
    await montar(desenho(6, 3));
    const user = userEvent.setup();
    expect(screen.getByRole('button', { name: 'Publicar PDF no GED' })).toBeDisabled();
    expect(screen.getByText(/vai para o GED/)).toBeInTheDocument();
    await user.click(await item(/^versão 1/i));
    await waitFor(() => expect(screen.getByRole('button', { name: 'DXF' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'DXF' }));
    expect(exportarDxf.mock.calls[0][1]).toMatchObject({ revisao: 1 });
  });

  it('resposta atrasada de uma versão não troca o desenho atual escolhido depois', async () => {
    const atual = desenho(6, 3);
    let soltar: (v: unknown) => void = () => {};
    getSnapshot.mockImplementation(() => new Promise((ok) => { soltar = ok; }));
    await montar(atual);
    const user = userEvent.setup();
    await user.click(await item(/^versão 1/i));
    await user.click(await item(/^desenho atual/i));
    soltar(snap('snap_1', 1));
    await new Promise((ok) => setTimeout(ok, 20));
    await user.click(screen.getByRole('button', { name: 'DXF' }));
    expect(exportarDxf.mock.calls[0][0]).toBe(atual);
  });

  it('estudo sem nenhuma versão publicada: o desenho atual exporta', async () => {
    listSnapshots.mockResolvedValue([]);
    const atual = desenho(4, 3);
    await montar(atual);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'DXF' }));
    expect(exportarDxf.mock.calls[0][0]).toBe(atual);
  });
});
