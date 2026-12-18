// @vitest-environment jsdom
/**
 * Editor da COMPOSIÇÃO da parede (aba Ambientes do editor de plantas).
 *
 * Pedido do usuário em 01/09/2026: "adicionar, excluir, duplicar e editar
 * quantas camadas ele quiser, e para cada camada mover a ordem, definir
 * espessura e material, com cálculo automático de área e volume". Este arquivo
 * trava exatamente essas seis ações — é o contrato com o usuário, e cada teste
 * abaixo corresponde a uma palavra daquele pedido.
 *
 * O que NÃO se testa aqui: o arraste do dnd-kit. Arrastar depende de
 * `PointerEvent` com captura, que jsdom não implementa — e é por isso que a
 * reordenação tem TAMBÉM botões ↑/↓, que são o caminho testável e, de quebra, o
 * acessível por teclado. O arraste é conferido por print no harness.
 *
 * `ConfirmProvider` vem do root do app (`index.tsx`); montar sem ele faria
 * `useConfirm` estourar na exclusão — a mesma razão de `BlueprintEditor.test`.
 */
import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import PainelCamadasParede from '../../components/blueprint/PainelCamadasParede';
import { ConfirmProvider } from '../../components/ui/confirm';
import { point, type CamadaParede, type Wall } from '../../utils/blueprintKernel';
import type { TipoDeElemento } from '../../services/blueprintElementTypeService';
import { AbrirModeloContexto } from '../../components/blueprint/abrirModeloContexto';

const COMPOSICAO: CamadaParede[] = [
  { espessuraMm: 25, itemCode: '87879', descricao: 'Reboco externo', funcao: 'REVESTIMENTO' },
  { espessuraMm: 140, itemCode: '103333', descricao: 'Bloco cerâmico', funcao: 'VEDACAO' },
  { espessuraMm: 25, itemCode: '87879', descricao: 'Reboco interno', funcao: 'REVESTIMENTO' },
];

function parede(over: Partial<Wall> = {}): Wall {
  return {
    id: 'wal_0001',
    levelId: 'lvl_1',
    a: point(0, 0),
    b: point(4000, 0),
    thicknessMm: 190,
    heightMm: 2800,
    camadas: COMPOSICAO,
    ...over,
  };
}

/** Medidas como `computeQuantities` as devolve para 4,00 × 2,80 m. */
const MEDIDAS = COMPOSICAO.map((c, i) => ({
  indice: i,
  itemCode: c.itemCode,
  descricao: c.descricao,
  funcao: c.funcao,
  espessuraM: c.espessuraMm / 1000,
  areaFaceM2: 11.2,
  volumeM3: (11.2 * c.espessuraMm) / 1000,
  formula: '(comprimento × altura − aberturas) × espessura da camada',
}));

function montar(over: Partial<React.ComponentProps<typeof PainelCamadasParede>> = {}) {
  const aoMudar = vi.fn();
  render(
    <ConfirmProvider>
      <PainelCamadasParede
        parede={parede()}
        medidas={MEDIDAS}
        aoMudar={aoMudar}
        {...over}
      />
    </ConfirmProvider>,
  );
  return { aoMudar };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('painel de camadas · parede homogênea', () => {
  it('oferece dividir em camadas, semeando UMA camada com a espessura atual', async () => {
    // Semear com a espessura inteira, e não com um valor arbitrário, é o que
    // faz a conversão não mexer na geometria: a soma continua sendo 150.
    const { aoMudar } = montar({ parede: parede({ camadas: undefined, thicknessMm: 150 }), medidas: [] });

    expect(screen.getByText(/parede homogênea de 150 mm/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /dividir em camadas/i }));

    expect(aoMudar).toHaveBeenCalledWith([
      { espessuraMm: 150, itemCode: '', descricao: '', funcao: 'VEDACAO' },
    ]);
  });
});

describe('painel de camadas · as seis ações do pedido', () => {
  it('ADICIONAR acrescenta uma camada no fim, sem tocar nas existentes', async () => {
    const { aoMudar } = montar();
    // `name` exato: `/camada/i` também casaria com "Mover camada 2 para cima".
    await userEvent.click(screen.getByRole('button', { name: 'Camada' }));

    const nova = aoMudar.mock.calls[0][0] as CamadaParede[];
    expect(nova).toHaveLength(4);
    expect(nova.slice(0, 3)).toEqual(COMPOSICAO);
    expect(nova[3].espessuraMm).toBe(25);
  });

  it('DUPLICAR insere a cópia logo ABAIXO da original, não no fim', async () => {
    // Duplicar para reboco dos dois lados é o caso comum, e a cópia tem de
    // nascer vizinha: jogada no fim, ela ficaria do lado errado da parede e o
    // usuário teria de reordenar toda vez.
    const { aoMudar } = montar();
    await userEvent.click(screen.getAllByTitle('Duplicar')[1]);

    const nova = aoMudar.mock.calls[0][0] as CamadaParede[];
    expect(nova).toHaveLength(4);
    expect(nova[1]).toEqual(COMPOSICAO[1]);
    expect(nova[2]).toEqual(COMPOSICAO[1]);
    expect(nova[3]).toEqual(COMPOSICAO[2]);
  });

  it('EXCLUIR pede confirmação e avisa a espessura que vai sobrar', async () => {
    const { aoMudar } = montar();
    await userEvent.click(screen.getAllByTitle('Excluir')[0]);

    // 190 − 25 = 165. O número tem de estar na pergunta: excluir camada MOVE a
    // parede, e confirmar sem saber quanto é confirmar no escuro.
    expect(await screen.findByText(/190 mm para 165 mm/i)).toBeInTheDocument();
    // Dentro do DIÁLOGO: fora dele, "Excluir" também é o title do ícone da linha.
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /^excluir$/i }),
    );

    await waitFor(() => expect(aoMudar).toHaveBeenCalled());
    expect(aoMudar.mock.calls[0][0]).toEqual([COMPOSICAO[1], COMPOSICAO[2]]);
  });

  it('EXCLUIR a última camada devolve `null` — homogênea, e não lista vazia', async () => {
    // O kernel recusa `[]` (`EMPTY_LAYERS`): lista vazia e ausente seriam duas
    // escritas do mesmo estado. "Tirei a última camada" significa "voltou a ser
    // homogênea", e é isso que o painel manda.
    const uma: CamadaParede[] = [COMPOSICAO[1]];
    const { aoMudar } = montar({
      parede: parede({ camadas: uma, thicknessMm: 140 }),
      medidas: [MEDIDAS[1]],
    });

    await userEvent.click(screen.getByTitle('Excluir'));
    const dialogo = await screen.findByRole('dialog');
    await userEvent.click(within(dialogo).getByRole('button', { name: /^excluir$/i }));

    await waitFor(() => expect(aoMudar).toHaveBeenCalledWith(null));
  });

  it('MOVER A ORDEM troca a camada de posição pelos botões ↑/↓', async () => {
    const { aoMudar } = montar();
    await userEvent.click(screen.getByRole('button', { name: /mover camada 2 para cima/i }));

    expect(aoMudar).toHaveBeenCalledWith([COMPOSICAO[1], COMPOSICAO[0], COMPOSICAO[2]]);
  });

  it('MOVER desabilita ↑ na primeira e ↓ na última — não há para onde ir', () => {
    montar();
    expect(screen.getByRole('button', { name: /mover camada 1 para cima/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /mover camada 3 para baixo/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /mover camada 2 para cima/i })).toBeEnabled();
  });

  it('EDITAR A ESPESSURA aplica o valor digitado só naquela camada', async () => {
    const { aoMudar } = montar();
    const campo = screen.getByLabelText(/espessura da camada 2, em milímetros/i);

    await userEvent.clear(campo);
    await userEvent.type(campo, '190');
    await userEvent.tab();

    expect(aoMudar).toHaveBeenCalledWith([
      COMPOSICAO[0],
      { ...COMPOSICAO[1], espessuraMm: 190 },
      COMPOSICAO[2],
    ]);
  });

  it('EDITAR A FUNÇÃO troca só a função daquela camada', async () => {
    const { aoMudar } = montar();
    await userEvent.selectOptions(screen.getByLabelText(/função da camada 1/i), 'ISOLAMENTO');

    expect(aoMudar).toHaveBeenCalledWith([
      { ...COMPOSICAO[0], funcao: 'ISOLAMENTO' },
      COMPOSICAO[1],
      COMPOSICAO[2],
    ]);
  });

  it('O MATERIAL aparece por código e descrição, e dá para desvincular', async () => {
    const { aoMudar } = montar();
    expect(screen.getByText(/103333 · Bloco cerâmico/)).toBeInTheDocument();

    await userEvent.click(screen.getAllByText('limpar')[1]);
    expect(aoMudar).toHaveBeenCalledWith([
      COMPOSICAO[0],
      { ...COMPOSICAO[1], itemCode: '', descricao: '' },
      COMPOSICAO[2],
    ]);
  });
});

/**
 * DESEMPENHO TÉRMICO (04/10/2026, E0.3 do roadmap de climatização — achado 4): o U
 * da parede era calculado só para piso e forro; aqui, onde as camadas se editam,
 * ele não aparecia. Com λ em toda camada sai U e R; sem λ numa delas, o painel
 * diz qual falta em vez de inventar um número.
 */
describe('painel de camadas · desempenho térmico (E0.3)', () => {
  const material = (codigo: string, condutividadeWmK: number | null) => ({ id: codigo, organizationId: 'org_1', codigo, nome: codigo, fonte: 'SINAPI', unidade: 'm3', custo: 0, fabricante: null, densidadeKgM3: null, condutividadeWmK, cor: null }) as unknown as import('../../utils/blueprintMateriais').Material;

  it('com λ em toda camada mostra U e R pela NBR 15220 (Rsi 0,13 / Rse 0,04)', async () => {
    const { desempenhoTermico } = await import('../../utils/blueprintMateriais');
    const materiais = [material('87879', 1.15), material('103333', 0.9)];
    montar({ materiais });
    const esperado = desempenhoTermico(COMPOSICAO, new Map(materiais.map((m) => [m.codigo, m])), 0.13, 0.04);
    const linha = screen.getByTestId('parede-desempenho-termico');
    expect(esperado.transmitanciaWm2K).not.toBeNull();
    expect(linha).toHaveTextContent(`U ${esperado.transmitanciaWm2K!.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} W/m²·K`);
    expect(linha).toHaveTextContent(/R 0,\d\d m²·K\/W/);
    // Conta à mão: 2 × 0,025/1,15 + 0,14/0,90 = 0,199 → U = 1/(0,13 + 0,199 + 0,04) ≈ 2,71.
    expect(esperado.transmitanciaWm2K!).toBeCloseTo(2.71, 2);
  });

  it('camada sem λ: não inventa U — diz quantas faltam', () => {
    montar({ materiais: [material('87879', 1.15), material('103333', null)] });
    expect(screen.getByTestId('parede-desempenho-termico')).toHaveTextContent(/sem λ em 1 camada\(s\) — U não calculado/);
  });

  it('sem biblioteca de materiais a linha nem aparece', () => {
    montar();
    expect(screen.queryByTestId('parede-desempenho-termico')).not.toBeInTheDocument();
  });
});

describe('painel de camadas · o cálculo automático', () => {
  it('mostra volume e área de CADA camada, na própria linha', () => {
    // "Cálculo automático de área e volume de cada" — a razão de o número morar
    // aqui, e não só na aba de quantitativos: escolher espessura sem ver quanto
    // de material aquilo dá é chute.
    montar();

    // Bloco: 11,20 × 0,140 = 1,568 m³.
    expect(screen.getByText(/1,568 m³/)).toBeInTheDocument();
    // Reboco: 11,20 × 0,025 = 0,280 m³, duas vezes (uma por face).
    expect(screen.getAllByText(/0,280 m³/)).toHaveLength(2);
    // A área de face é a mesma para as três — o vão atravessa a espessura.
    expect(screen.getAllByText(/11,20 m²/)).toHaveLength(3);
  });

  it('a espessura total é a SOMA, e aparece em leitura — não como campo', () => {
    // Com composição, `SetThickness` é recusado pelo kernel. Um campo editável
    // aqui prometeria uma edição que não acontece.
    montar();

    expect(screen.getByText('Espessura total')).toBeInTheDocument();
    expect(screen.getByText(/190 mm/)).toBeInTheDocument();
    expect(screen.getByText(/soma das camadas/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/espessura total/i)).not.toBeInTheDocument();
  });
});

// MODELO DE PAREDE (13/12/2026): o painel aplica um modelo da organização (família PAREDE), diz quando a peça foi
// mexida à mão, volta ao modelo, vira as faces e cria um modelo a partir da parede. O catálogo vem do editor.
function modeloDeParede(nome: string, camadas: CamadaParede[], grupo?: string): TipoDeElemento {
  return {
    id: `t_${nome}`,
    organizationId: 'org_1',
    familia: 'PAREDE',
    nome,
    propriedades: { familia: 'PAREDE', funcaoDaParede: 'EXTERNA', camadas, ...(grupo ? { grupo } : {}) },
    active: true,
    createdAt: '',
    updatedAt: '',
  };
}
const MODELOS = [modeloDeParede('Externa 19', COMPOSICAO, 'Externa'), modeloDeParede('Interna 14', [COMPOSICAO[1]])];

describe('painel de camadas · modelo de parede', () => {
  it('escolher um modelo chama aoAplicarModelo com o nome — também na parede homogênea', async () => {
    const aoAplicarModelo = vi.fn();
    montar({ parede: parede({ camadas: undefined }), medidas: [], modelos: MODELOS, aoAplicarModelo });
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /modelo de parede/i }), 'Interna 14');
    expect(aoAplicarModelo).toHaveBeenCalledWith('Interna 14');
  });

  it('parede igual ao modelo mostra o nome, sem "ajustada"', () => {
    montar({ parede: parede({ modelo: 'Externa 19' }), modelos: MODELOS, aoAplicarModelo: vi.fn() });
    expect(screen.getByRole('combobox', { name: /modelo de parede/i })).toHaveValue('Externa 19');
    expect(screen.queryByText(/ajustada na peça/i)).toBeNull();
  });

  it('parede igual ao modelo com as faces viradas continua igual ao modelo', () => {
    montar({ parede: parede({ modelo: 'Externa 19', camadas: [...COMPOSICAO].reverse() }), modelos: MODELOS, aoAplicarModelo: vi.fn() });
    expect(screen.queryByText(/ajustada na peça/i)).toBeNull();
  });

  it('parede mexida à mão diz "ajustada na peça" e "Voltar ao modelo" reaplica o modelo', async () => {
    const aoAplicarModelo = vi.fn();
    const mexida = COMPOSICAO.map((c, i) => (i === 1 ? { ...c, espessuraMm: 90 } : c));
    montar({ parede: parede({ modelo: 'Externa 19', camadas: mexida }), modelos: MODELOS, aoAplicarModelo });
    expect(screen.getByText(/ajustada na peça/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /voltar ao modelo/i }));
    expect(aoAplicarModelo).toHaveBeenCalledWith('Externa 19');
  });

  it('modelo que não está no catálogo aparece pelo nome, marcado', () => {
    montar({ parede: parede({ modelo: 'Antigo' }), modelos: MODELOS, aoAplicarModelo: vi.fn() });
    expect(screen.getByRole('option', { name: /Antigo \(fora do catálogo\)/ })).toBeInTheDocument();
  });

  it('sem modelos na organização o seletor fica desligado e diz por quê', () => {
    montar({ modelos: [], aoAplicarModelo: vi.fn() });
    const sel = screen.getByRole('combobox', { name: /modelo de parede/i });
    expect(sel).toBeDisabled();
    expect(sel.getAttribute('title')).toMatch(/nenhum modelo de parede/i);
  });

  it('virar faces e criar modelo a partir desta parede chamam o editor', async () => {
    const aoVirarFaces = vi.fn();
    const aoCriarModelo = vi.fn();
    montar({ modelos: MODELOS, aoAplicarModelo: vi.fn(), aoVirarFaces, aoCriarModelo });
    await userEvent.click(screen.getByRole('button', { name: /virar faces/i }));
    await userEvent.click(screen.getByRole('button', { name: /criar modelo a partir desta parede/i }));
    expect(aoVirarFaces).toHaveBeenCalledTimes(1);
    expect(aoCriarModelo).toHaveBeenCalledTimes(1);
  });

  it('"Aplicar a várias paredes" chama o editor; sem modelos, desligado com o motivo', async () => {
    const aoAplicarAVarias = vi.fn();
    const r = montar({ modelos: MODELOS, aoAplicarModelo: vi.fn(), aoAplicarAVarias });
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar a várias paredes' }));
    expect(aoAplicarAVarias).toHaveBeenCalledTimes(1);
    r.unmount();
    montar({ modelos: [], aoAplicarModelo: vi.fn(), aoAplicarAVarias });
    expect(screen.getByRole('button', { name: 'Aplicar a várias paredes' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Aplicar a várias paredes' }).getAttribute('title')).toMatch(/nenhum modelo de parede/i);
  });

  it('o painel não tem mais o "Salvar tipo" antigo', () => {
    montar({ modelos: MODELOS, aoAplicarModelo: vi.fn() });
    expect(screen.queryByRole('button', { name: /salvar tipo/i })).toBeNull();
  });
});

// "EDITAR MODELO" (14/12/2026, docs/planos/2026-12-14-aba-gerenciar-e-editar-modelo.md): o "Editar tipo" do Revit.
describe('painel de camadas · Editar modelo', () => {
  function comAbridor(p: Partial<Wall>) {
    const abrir = vi.fn();
    render(
      <AbrirModeloContexto.Provider value={abrir}>
        <ConfirmProvider>
          <PainelCamadasParede parede={parede(p)} medidas={MEDIDAS} aoMudar={vi.fn()} modelos={MODELOS} aoAplicarModelo={vi.fn()} />
        </ConfirmProvider>
      </AbrirModeloContexto.Provider>,
    );
    return abrir;
  }

  it('parede com modelo do catálogo: "Editar modelo" abre Modelos › Paredes nele', async () => {
    const abrir = comAbridor({ modelo: 'Externa 19' });
    await userEvent.click(screen.getByRole('button', { name: 'Editar modelo' }));
    expect(abrir).toHaveBeenCalledWith('PAREDE', 'Externa 19');
  });

  it('parede sem modelo: sem o botão', () => {
    comAbridor({ modelo: undefined });
    expect(screen.queryByRole('button', { name: 'Editar modelo' })).toBeNull();
  });

  it('modelo fora do catálogo: sem o botão', () => {
    comAbridor({ modelo: 'Antigo' });
    expect(screen.queryByRole('button', { name: 'Editar modelo' })).toBeNull();
  });

  it('sem abridor (fora do editor): sem o botão', () => {
    montar({ parede: parede({ modelo: 'Externa 19' }), modelos: MODELOS, aoAplicarModelo: vi.fn() });
    expect(screen.queryByRole('button', { name: 'Editar modelo' })).toBeNull();
  });
});
