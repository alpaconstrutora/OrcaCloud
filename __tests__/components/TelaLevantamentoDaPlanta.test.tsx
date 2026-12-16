// @vitest-environment jsdom
/**
 * F2 (14/12/2026) — a tela "Levantamento da Planta" no orçamento: lê o levantamento congelado na versão (por
 * `garantir`) e a prévia da MESMA versão, detalha por nível, mostra a situação de cada linha no orçamento aberto, as
 * pendências acima da tabela e a memória de cálculo. F3 (15/12): marcar linhas e Adicionar / Atualizar / Retirar, com
 * a troca de nível e os vínculos mostrados antes. F3b: a aba "Itens do desenho" (família direta), com a mesma barra.
 * F3c: Trocar item / Trocar etapa / Voltar ao da planta na barra, só na linha deste orçamento.
 * Dados sintéticos — o repositório é público.
 */
import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import type { BudgetEntry } from '../../types';
import type { Levantamento } from '../../utils/blueprintLevantamento';

const garantir = vi.fn();
vi.mock('../../services/blueprintSnapshotLevantamentoService', () => ({
  blueprintSnapshotLevantamentoService: { garantir: (...a: unknown[]) => garantir(...a) },
}));
const preverLancamentos = vi.fn();
const referenciaDoOrcamento = vi.fn();
const vinculosDasLinhas = vi.fn();
const resolverItens = vi.fn();
vi.mock('../../services/blueprintBudgetService', () => ({
  preverLancamentos: (...a: unknown[]) => preverLancamentos(...a),
  referenciaDoOrcamento: (...a: unknown[]) => referenciaDoOrcamento(...a),
  vinculosDasLinhas: (...a: unknown[]) => vinculosDasLinhas(...a),
  resolverItens: (...a: unknown[]) => resolverItens(...a),
}));
/** O catálogo (dublê): aberto, mostra o título e um botão por item que "escolhe". */
const DO_CATALOGO = [
  { code: 'VID-8', description: 'Vidro 8 mm', unit: 'M2', price: 1 },
  { code: 'VID-KG', description: 'Vidro a granel', unit: 'KG', price: 1 },
];
vi.mock('../../components/DatabasePickerModal', () => ({
  default: ({ isOpen, title, termoInicial, onSelect }: { isOpen: boolean; title?: string; termoInicial?: string; onSelect: (i: unknown) => void }) =>
    isOpen ? (
      <div data-testid="catalogo-dublê">
        <p>{title}</p>
        <p>{`busca: ${termoInicial}`}</p>
        {DO_CATALOGO.map((i) => (
          <button key={i.code} type="button" onClick={() => onSelect(i)}>{`escolher ${i.code}`}</button>
        ))}
      </div>
    ) : null,
}));
const recordAudit = vi.fn();
vi.mock('../../services/blueprintService', () => ({ recordAudit: (...a: unknown[]) => recordAudit(...a) }));
const writeFile = vi.fn();
vi.mock('xlsx', () => ({
  utils: { book_new: () => ({ folhas: [] as unknown[] }), aoa_to_sheet: (aoa: unknown) => ({ aoa }), book_append_sheet: (l: { folhas: unknown[] }, f: unknown) => l.folhas.push(f) },
  writeFile: (...a: unknown[]) => writeFile(...a),
}));

import { TelaLevantamentoDaPlanta } from '../../components/TelaLevantamentoDaPlanta';
import { ConfirmProvider } from '../../components/ui/confirm';

const LEV: Levantamento = {
  versao: 'levantamento-4',
  pavimentos: [{ uid: 'p0', nome: 'Térreo', elevacaoMm: 0, situacao: { tipo: 'SEM_TORRE' } }],
  torres: [
    { id: 'tA', nome: 'Torre A' },
    { id: 'tB', nome: 'Torre B' },
  ],
  unidades: [{ chave: 'u101', numero: '101', pavimento: 'p0' }],
  motivoSemTorre: null,
  medidas: [
    { medida: 'PISO', rotulo: 'Área de piso', dimensao: 'M2', total: 50, nivel: 'AMBIENTE', motivo: null },
    { medida: 'TERRA', rotulo: 'Escavação', dimensao: 'M3', total: 100, nivel: 'GLOBAL', motivo: 'É do terreno ou da obra inteira.' },
  ],
  linhas: [
    { medida: 'PISO', ref: 's1', rotulo: 'Sala 101', valor: 38, formula: 'área do contorno', variaveis: { area: 38 }, pavimento: 'p0', torres: [{ torreId: 'tA', fracao: 1 }], motivoDaTorre: 'UNIDADE', unidade: 'u101', ambiente: 's1' },
    { medida: 'PISO', ref: 's3', rotulo: 'Hall', valor: 12, formula: 'área do contorno', variaveis: {}, pavimento: 'p0', torres: [{ torreId: 'tA', fracao: 0.5 }, { torreId: 'tB', fracao: 0.5 }], motivoDaTorre: 'VIZINHAS', unidade: null, ambiente: 's3' },
    { medida: 'TERRA', ref: 'terreno', rotulo: 'Terraplenagem', valor: 100, formula: null, variaveis: {}, pavimento: null, torres: [], motivoDaTorre: 'SEM_TORRE', unidade: null, ambiente: null },
  ],
} as unknown as Levantamento;

const PISO_CERAMICO = { code: '87251', description: 'Piso cerâmico', unit: 'M2', price: 1 };
const PREVIA = {
  entries: [{ id: 'bp:std-1:m1:total', quantity: 50, sinapiItem: PISO_CERAMICO }],
  divergencias: [],
  contexto: { studyId: 'std-1', snapshotId: 'snap-3', revision: 3 },
  procedencia: 'Gerado da planta "Planta Teste", versão 3.',
  mapeamentos: [{ id: 'm1', medida: 'PISO', active: true, item_code: '87251' }],
  mapeamentosDasCamadas: [],
  envio: [{ mapeamento: { id: 'm1', medida: 'PISO', phase: 'Pisos', budget_group: 'Acabamentos' }, item: PISO_CERAMICO, conversao: { dimensao: 'M2', fator: 1 }, refs: null }],
  cobertura: {
    linhas: [
      { medidaId: 'PISO', rotulo: 'Área de piso', dimensao: 'M2', quantidade: 50, estado: 'COM_PRECO', itemCode: '87251', precoUnitario: 1, valor: 50 },
      { medidaId: 'TERRA', rotulo: 'Escavação', dimensao: 'M3', quantidade: 100, estado: 'SEM_MAPEAMENTO', itemCode: '', precoUnitario: null, valor: null },
    ],
  },
};

const PLANTA = {
  study: { id: 'std-1', name: 'Planta Teste', organization_id: 'org-1' },
  ultimoSnapshotId: 'snap-3',
  ultimaRevisao: 3,
  ultimaPublicacaoEm: '2026-12-14T15:25:00Z',
} as never;

const NO_ORCAMENTO = [{ id: 'bp:std-1:m1:total', quantity: 50, sinapiItem: PISO_CERAMICO, calculationMemory: { variables: { snapshot: 'snap-3' } } } as unknown as BudgetEntry];

const WBS = [
  { id: 'g1', name: 'Acabamentos', phases: [{ id: 'f1', name: 'Pisos', subPhases: [] }] },
  { id: 'g2', name: 'Esquadrias', phases: [{ id: 'f2', name: 'Vidros', subPhases: [] }, { id: 'f3', name: 'Esquadrias', subPhases: [] }] },
];

function montar(props: Partial<React.ComponentProps<typeof TelaLevantamentoDaPlanta>> = {}) {
  const onVoltar = vi.fn();
  const onAbrirDePara = vi.fn();
  const aplicar = vi.fn(() => ({ adicionadas: 2, atualizadas: 0, removidas: 1, trocasDesfeitas: 0 }));
  const trocar = vi.fn(() => ({ trocadas: 1, recusadas: [] as { id: string; motivo: string }[] }));
  const tela = (p: Partial<React.ComponentProps<typeof TelaLevantamentoDaPlanta>>) => (
    <ConfirmProvider>
      <TelaLevantamentoDaPlanta
        planta={PLANTA}
        orcamentoId="orc-1"
        budget={NO_ORCAMENTO}
        onVoltar={onVoltar}
        onAbrirDePara={onAbrirDePara}
        recarga={0}
        fechado={false}
        wbs={WBS}
        aplicar={aplicar}
        trocar={trocar}
        {...p}
      />
    </ConfirmProvider>
  );
  const r = render(tela(props));
  return { ...r, onVoltar, onAbrirDePara, aplicar, trocar, rerenderCom: (p: Partial<React.ComponentProps<typeof TelaLevantamentoDaPlanta>>) => r.rerender(tela({ ...props, ...p })) };
}

/** As linhas de DADO da tabela (sem cabeçalho, grupo e totais): o texto de cada célula. */
const linhasDeDado = () =>
  screen
    .getAllByRole('row')
    .filter((tr) => tr.querySelector('button[aria-label^="Detalhes de"]'))
    .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent?.trim()).filter(Boolean));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  garantir.mockResolvedValue(LEV);
  referenciaDoOrcamento.mockResolvedValue({ uf: 'SP' });
  preverLancamentos.mockResolvedValue(PREVIA);
  vinculosDasLinhas.mockResolvedValue([]);
  recordAudit.mockResolvedValue(undefined);
});

describe('TelaLevantamentoDaPlanta', () => {
  it('abre na versão publicada: lê por garantir e a prévia da MESMA versão, com a referência do orçamento', async () => {
    montar();
    expect(screen.getByRole('heading', { name: 'Levantamento da Planta' })).toHaveFocus();
    expect(screen.getByText(/Planta "Planta Teste" · versão 3, publicada em 14\/12\/2026/)).toBeInTheDocument();
    await waitFor(() => expect(linhasDeDado()).toHaveLength(2));
    expect(garantir).toHaveBeenCalledWith('snap-3');
    expect(referenciaDoOrcamento).toHaveBeenCalledWith('orc-1');
    expect(preverLancamentos).toHaveBeenCalledWith('snap-3', undefined, { uf: 'SP' });
    expect(linhasDeDado()).toEqual([
      ['Área de piso', 'Toda a obra', '50,00 m²', '2', 'No orçamento', '87251'],
      ['Escavação', 'Toda a obra', '100,00 m³', '1', 'Sem item', '—'],
    ]);
    expect(screen.getByTestId('resumo-do-levantamento')).toHaveTextContent('1 sem item+1 no orçamento=2 linhas');
  });

  it('Detalhar por Torre: a peça dividida entra pela fração; a medida no orçamento por Global fica Fora, dizendo por quê', async () => {
    montar();
    await waitFor(() => expect(linhasDeDado()).toHaveLength(2));
    await userEvent.click(within(screen.getByTestId('detalhar-por')).getByRole('button', { name: 'Torre' }));
    expect(within(screen.getByTestId('detalhar-por')).getByRole('button', { name: 'Torre' })).toHaveAttribute('aria-pressed', 'true');
    expect(linhasDeDado()).toEqual([
      ['Área de piso', 'Torre A', '44,00 m²', '2', 'Fora', '87251'],
      ['Área de piso', 'Torre B', '6,00 m²', '1', 'Fora', '87251'],
      ['Escavação', 'Toda a obra', '100,00 m³', '1', 'Sem item', '—'],
    ]);
    expect(screen.getAllByText('Fora')[0]).toHaveAttribute('title', expect.stringMatching(/por global: adicionar esta linha troca o nível/));
    // A escolha fica para a próxima abertura.
    expect(localStorage.getItem('orcamento:levantamento:nivel')).toContain('TORRE');
  });

  it('a situação acompanha o orçamento aberto, sem ir ao banco de novo', async () => {
    const { rerenderCom } = montar();
    await waitFor(() => expect(linhasDeDado()[0]).toContain('No orçamento'));
    rerenderCom({ budget: [] });
    expect(linhasDeDado()[0]).toContain('Fora');
    expect(preverLancamentos).toHaveBeenCalledTimes(1);
  });

  it('memória de cálculo: os elementos da linha e a parte de cada um', async () => {
    montar();
    await waitFor(() => expect(linhasDeDado()).toHaveLength(2));
    await userEvent.click(within(screen.getByTestId('detalhar-por')).getByRole('button', { name: 'Torre' }));
    const abrir = screen.getByRole('button', { name: 'Detalhes de Área de piso · Torre A' });
    expect(abrir).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(abrir);
    expect(abrir).toHaveAttribute('aria-expanded', 'true');
    const memoria = screen.getByRole('region', { name: 'Memória de cálculo de Área de piso · Torre A' });
    const celulas = within(memoria)
      .getAllByRole('row')
      .slice(1)
      .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
    expect(celulas).toEqual([
      ['Sala 101', 'área do contorno', '100%', '38,00 m²'],
      ['Hall', 'área do contorno', '50%', '6,00 m²'],
    ]);
    // A fórmula longa é cortada na célula: o título traz o texto inteiro e as variáveis.
    expect(within(memoria).getAllByText('área do contorno')[0].getAttribute('title')).toBe('área do contorno\narea = 38');
  });

  it('pendências acima da tabela, recolhidas; o que é do de-para abre o drawer', async () => {
    const { onAbrirDePara } = montar();
    const titulo = await screen.findByRole('button', { name: /Pendências do levantamento/ });
    expect(titulo).toHaveAttribute('aria-expanded', 'false');
    expect(titulo).toHaveTextContent('3 pendências');
    await userEvent.click(titulo);
    expect(screen.getByText(/1 pavimento\(s\) sem ligação com os andares do Empreendimento: Térreo/)).toBeInTheDocument();
    expect(screen.getByText(/1 medida\(s\) sem item no de-para: Escavação/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Abrir o de-para' }));
    expect(onAbrirDePara).toHaveBeenCalledTimes(1);
  });

  it('filtro de situação e Exportar Excel com as linhas do nível e do filtro', async () => {
    montar();
    await waitFor(() => expect(linhasDeDado()).toHaveLength(2));
    await userEvent.click(screen.getByRole('button', { name: /^Situação/ }));
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Sem item' }));
    expect(linhasDeDado()).toEqual([['Escavação', 'Toda a obra', '100,00 m³', '1', 'Sem item', '—']]);

    await userEvent.click(screen.getByRole('button', { name: 'Exportar Excel' }));
    await waitFor(() => expect(writeFile).toHaveBeenCalledTimes(1));
    const [livro, nome] = writeFile.mock.calls[0] as [{ folhas: { aoa: unknown[][] }[] }, string];
    expect(nome).toBe('levantamento-planta-v3-global.xlsx');
    expect(livro.folhas[0].aoa).toHaveLength(2);
    expect(livro.folhas[0].aoa[1]).toEqual(expect.arrayContaining(['Escavação', 'Global', 100, 'm³', 'Sem item']));
  });

  it('falha ao carregar: diz o motivo e tenta de novo', async () => {
    garantir.mockRejectedValueOnce(new Error('sem rede'));
    montar();
    expect(await screen.findByRole('alert')).toHaveTextContent(/Não deu para carregar o levantamento.*sem rede/);
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(linhasDeDado()).toHaveLength(2));
    expect(garantir).toHaveBeenCalledTimes(2);
  });

  it('planta sem versão publicada: diz como resolver, sem ler nada; Exportar desligado com o motivo', async () => {
    montar({ planta: { ...(PLANTA as object), ultimoSnapshotId: null, ultimaRevisao: 0, ultimaPublicacaoEm: null } as never });
    expect(screen.getByText('A planta ainda não publicou uma versão')).toBeInTheDocument();
    expect(screen.getByText(/Arquivo › Publicar versão/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exportar Excel' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Exportar Excel' }).parentElement).toHaveAttribute('title', 'A planta ainda não publicou uma versão');
    expect(garantir).not.toHaveBeenCalled();
    expect(preverLancamentos).not.toHaveBeenCalled();
  });

  it('só a linha com item tem caixa; marcar mostra a barra de lote azul, com o motivo do que está desligado', async () => {
    montar();
    await waitFor(() => expect(linhasDeDado()).toHaveLength(2));
    expect(screen.getByRole('checkbox', { name: 'Selecionar Área de piso · Toda a obra' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Escavação/ })).toBeNull();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Área de piso · Toda a obra' }));
    const barra = screen.getByRole('region', { name: 'Ações nas linhas marcadas' });
    expect(barra).toHaveTextContent('1 linha marcada');
    // Já está no orçamento, igual a esta versão: Adicionar e Atualizar não têm o que fazer.
    expect(within(barra).getByRole('button', { name: 'Adicionar ao orçamento' })).toBeDisabled();
    expect(within(barra).getByRole('button', { name: 'Adicionar ao orçamento' }).parentElement).toHaveAttribute('title', 'As marcadas já estão no orçamento, iguais a esta versão');
    expect(within(barra).getByRole('button', { name: 'Atualizar para esta versão' }).parentElement).toHaveAttribute('title', 'As marcadas já estão iguais a esta versão');
    expect(within(barra).getByRole('button', { name: 'Retirar do orçamento' })).toBeEnabled();
    // Trocar de nível desmarca.
    await userEvent.click(within(screen.getByTestId('detalhar-por')).getByRole('button', { name: 'Torre' }));
    expect(screen.queryByRole('region', { name: 'Ações nas linhas marcadas' })).toBeNull();
  });

  it('Adicionar por Torre com a medida no Global: confirma a troca de nível (e os vínculos) e aplica o plano', async () => {
    vinculosDasLinhas.mockResolvedValue([{ id: 'bp:std-1:m1:total', descricao: 'Piso cerâmico', vinculos: ['contrato'] }]);
    const { aplicar } = montar();
    await waitFor(() => expect(linhasDeDado()).toHaveLength(2));
    await userEvent.click(within(screen.getByTestId('detalhar-por')).getByRole('button', { name: 'Torre' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todas as linhas visíveis' }));
    await userEvent.click(within(screen.getByRole('region', { name: 'Ações nas linhas marcadas' })).getByRole('button', { name: 'Adicionar ao orçamento' }));
    const dialogo = await screen.findByRole('dialog');
    expect(dialogo).toHaveTextContent(/Área de piso: de global para torre \(1 linha sai\)/);
    expect(dialogo).toHaveTextContent(/1 em contrato/);
    expect(vinculosDasLinhas).toHaveBeenCalledWith('orc-1', [expect.objectContaining({ id: 'bp:std-1:m1:total' })]);
    expect(aplicar).not.toHaveBeenCalled();
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Adicionar ao orçamento' }));
    await waitFor(() => expect(aplicar).toHaveBeenCalledTimes(1));
    const [plano, studyId] = aplicar.mock.calls[0] as unknown as [{ por: BudgetEntry[]; tirar: string[] }, string];
    expect(studyId).toBe('std-1');
    expect(plano.por.map((e) => [e.id, e.quantity, e.location])).toEqual([
      ['bp:std-1:m1:torre~tA', 44, { tower: 'Torre A' }],
      ['bp:std-1:m1:torre~tB', 6, { tower: 'Torre B' }],
    ]);
    expect(plano.tirar).toEqual(['bp:std-1:m1:total']);
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: 'ORCAMENTO_ATUALIZADO', targetId: 'orc-1', metadata: expect.objectContaining({ acao: 'ADICIONAR', nivel: 'TORRE' }) }));
  });

  it('Adicionar sem nada a sair não pergunta nada', async () => {
    const { aplicar } = montar({ budget: [] });
    await waitFor(() => expect(linhasDeDado()).toHaveLength(2));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Área de piso · Toda a obra' }));
    await userEvent.click(within(screen.getByRole('region', { name: 'Ações nas linhas marcadas' })).getByRole('button', { name: 'Adicionar ao orçamento' }));
    await waitFor(() => expect(aplicar).toHaveBeenCalledTimes(1));
    expect(vinculosDasLinhas).not.toHaveBeenCalled();
    expect((aplicar.mock.calls[0] as unknown as [{ por: BudgetEntry[] }])[0].por.map((e) => e.id)).toEqual(['bp:std-1:m1:total']);
  });

  describe('C4 — camadas do modelo de parede (materiais-em-composicoes)', () => {
    const ALV = { code: 'C-ALV', description: 'Alvenaria sintética', unit: 'M3', price: 10 };
    const comParede = (comComposicao: boolean) => {
      const lev = LEV as unknown as { medidas: unknown[]; linhas: unknown[] };
      garantir.mockResolvedValue({
        ...lev,
        medidas: [
          ...lev.medidas,
          { medida: 'PAREDE~Interna 14', rotulo: 'Parede · Interna 14', dimensao: 'M2', total: 10, nivel: 'PAVIMENTO', motivo: 'x' },
          { medida: 'PAREDE~Sem composição', rotulo: 'Parede · Sem composição', dimensao: 'M2', total: 5, nivel: 'PAVIMENTO', motivo: 'x' },
        ],
        linhas: [
          ...lev.linhas,
          { medida: 'PAREDE~Interna 14', ref: 'w1', rotulo: 'Parede 4,00 m', valor: 10, formula: 'x', variaveis: { comprimentoM: 4, camadas: 1, camada1: 'I-BLOCO', camada1Mm: 140, externaADireita: 0 }, pavimento: 'p0', torres: [], motivoDaTorre: 'SEM_TORRE', unidade: null, ambiente: null },
          { medida: 'PAREDE~Sem composição', ref: 'w2', rotulo: 'Parede 2,00 m', valor: 5, formula: 'x', variaveis: {}, pavimento: 'p0', torres: [], motivoDaTorre: 'SEM_TORRE', unidade: null, ambiente: null },
        ],
      });
      preverLancamentos.mockResolvedValue({
        ...PREVIA,
        mapeamentosDasCamadas: comComposicao ? [{ id: 'cmp~t1~0', medida: 'PAREDE~Interna 14' }] : [],
        envio: [
          ...PREVIA.envio,
          ...(comComposicao
            ? [{
                mapeamento: { id: 'cmp~t1~0', medida: 'PAREDE~Interna 14', phase: '', budget_group: 'Camadas de parede' },
                item: ALV,
                conversao: { dimensao: 'M2', fator: 1 },
                refs: null,
                camada: { familia: 'PAREDE', indice: 0, medirEm: 'AREA', camadasDoModelo: [{ codigo: 'I-BLOCO', mm: 140 }] },
                unidadeDiferente: { unidadeDaPlanta: 'M2', equivalencia: null },
              }]
            : []),
        ],
      });
    };
    const adicionarParede = async () => {
      await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Selecionar Parede · Interna 14 · Toda a obra' })).toBeInTheDocument());
      await userEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Parede · Interna 14 · Toda a obra' }));
      await userEvent.click(within(screen.getByRole('region', { name: 'Ações nas linhas marcadas' })).getByRole('button', { name: 'Adicionar ao orçamento' }));
    };

    it('a medida do modelo só aparece com composição; unidade diferente pergunta, e "na unidade da Planta" entra sem preço e marcada', async () => {
      comParede(true);
      const { aplicar } = montar({ budget: [] });
      await adicionarParede();
      expect(screen.queryByText('Parede · Sem composição')).toBeNull();
      expect(await screen.findByText('Unidade diferente da composição')).toBeInTheDocument();
      // Sem equivalência cadastrada, a opção fica visível, desligada, dizendo por quê.
      expect(screen.getByRole('button', { name: /Usar a equivalência/ })).toBeDisabled();
      await userEvent.click(screen.getByRole('button', { name: /Enviar na unidade da Planta/ }));
      await waitFor(() => expect(aplicar).toHaveBeenCalledTimes(1));
      const [linha] = (aplicar.mock.calls[0] as unknown as [{ por: BudgetEntry[] }])[0].por;
      expect(linha).toMatchObject({ id: 'bp:std-1:cmp~t1~0:total', quantity: 10, sinapiItem: { code: 'C-ALV', unit: 'M2', price: 0 }, unidadeDiferenteDaComposicao: { unidade: 'M3' } });
    });

    it('Cancelar a pergunta não envia nada', async () => {
      comParede(true);
      const { aplicar } = montar({ budget: [] });
      await adicionarParede();
      await userEvent.click(await screen.findByRole('button', { name: 'Cancelar o envio' }));
      expect(aplicar).not.toHaveBeenCalled();
    });

    it('sem composição em nenhuma camada, a medida do modelo não aparece', async () => {
      comParede(false);
      montar({ budget: [] });
      await waitFor(() => expect(linhasDeDado()).toHaveLength(2));
      expect(screen.queryByText('Parede · Interna 14')).toBeNull();
    });
  });

  it('orçamento Fechado: as ações ficam desligadas e dizem por quê', async () => {
    const { aplicar } = montar({ fechado: true });
    await waitFor(() => expect(linhasDeDado()).toHaveLength(2));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Área de piso · Toda a obra' }));
    const barra = screen.getByRole('region', { name: 'Ações nas linhas marcadas' });
    for (const nome of ['Adicionar ao orçamento', 'Atualizar para esta versão', 'Retirar do orçamento']) {
      expect(within(barra).getByRole('button', { name: nome })).toBeDisabled();
      expect(within(barra).getByRole('button', { name: nome }).parentElement).toHaveAttribute('title', expect.stringMatching(/^O orçamento está fechado/));
    }
    expect(aplicar).not.toHaveBeenCalled();
  });

  it('voltar e De-para chamam quem abriu a tela', async () => {
    const { onVoltar, onAbrirDePara } = montar();
    await userEvent.click(screen.getByRole('button', { name: 'De-para' }));
    expect(onAbrirDePara).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Voltar ao orçamento' }));
    expect(onVoltar).toHaveBeenCalledTimes(1);
  });

  describe('F3b — aba "Itens do desenho"', () => {
    const PAREDE = { code: 'REV-1', description: 'Reboco', unit: 'M2', price: 30 };
    const VIDRO = { code: 'VID-6', description: 'Vidro 6 mm', unit: 'M2', price: 90 };
    const CAMADA = 'bp:std-1:camada:REV-1:REVESTIMENTO';
    const PARTE = 'bp:std-1:esquadria-parte:VIDRO:VID-6';
    const COM_DESENHO = {
      ...PREVIA,
      entries: [
        ...PREVIA.entries,
        { id: CAMADA, quantity: 120, sinapiItem: PAREDE, group: 'Planta Inteligente', phase: 'Revestimentos', calculationMemory: { formula: 'área × faces', variables: { areaM2: 120, snapshot: 'snap-3' } } },
        { id: PARTE, quantity: 4.2, sinapiItem: VIDRO, group: 'Esquadrias — partes', phase: 'Esquadrias', calculationMemory: { variables: { snapshot: 'snap-3' } } },
      ],
      divergencias: [{ mapeamentoId: 'camada:GESSO-9', medida: 'CAMADA', itemCode: 'GESSO-9', motivo: 'Item GESSO-9 não encontrado no catálogo (SINAPI nem base própria).' }],
    };
    const ORFA = { id: 'bp:std-1:camada:SAIU:REBOCO', quantity: 9, sinapiItem: PAREDE, calculationMemory: { variables: { snapshot: 'snap-2' } } } as unknown as BudgetEntry;
    const NA_VERSAO = { id: PARTE, quantity: 4.2, sinapiItem: VIDRO, calculationMemory: { variables: { snapshot: 'snap-3' } } } as unknown as BudgetEntry;

    beforeEach(() => preverLancamentos.mockResolvedValue(COM_DESENHO));

    const abrirAba = async () => {
      const aba = await screen.findByRole('tab', { name: /Itens do desenho/ });
      await waitFor(() => expect(aba).toHaveTextContent('2'));
      await userEvent.click(aba);
    };

    it('lista uma linha por item, pela família, com a situação no orçamento aberto; sem "Detalhar por"', async () => {
      montar({ budget: [...NO_ORCAMENTO, NA_VERSAO] });
      await abrirAba();
      expect(screen.queryByTestId('detalhar-por')).toBeNull();
      const camada = screen.getByRole('checkbox', { name: 'Selecionar REV-1 · Camadas de parede' }).closest('tr')!;
      expect(camada).toHaveTextContent(/REV-1 — Reboco.*120 M2.*Fora.*Planta Inteligente › Revestimentos/);
      const parte = screen.getByRole('checkbox', { name: 'Selecionar VID-6 · Partes da esquadria' }).closest('tr')!;
      expect(parte).toHaveTextContent(/No orçamento/);
      // As partes da esquadria num grupo próprio (somam à esquadria: a contagem dobrada fica à vista).
      expect(screen.getByText('Partes da esquadria', { selector: 'span, td, th, div' })).toBeInTheDocument();
      expect(screen.getByTestId('resumo-do-desenho')).toHaveTextContent(/1\s*fora.*1\s*no orçamento.*2\s*itens/);
    });

    it('Adicionar o item marcado aplica só ele, sem pergunta, e audita a aba', async () => {
      const { aplicar } = montar({ budget: NO_ORCAMENTO });
      await abrirAba();
      await userEvent.click(screen.getByRole('checkbox', { name: 'Selecionar REV-1 · Camadas de parede' }));
      await userEvent.click(within(screen.getByRole('region', { name: 'Ações nas linhas marcadas' })).getByRole('button', { name: 'Adicionar ao orçamento' }));
      await waitFor(() => expect(aplicar).toHaveBeenCalledTimes(1));
      const [plano] = aplicar.mock.calls[0] as unknown as [{ por: BudgetEntry[]; tirar: string[] }];
      expect(plano.por.map((e) => [e.id, e.quantity])).toEqual([[CAMADA, 120]]);
      expect(plano.tirar).toEqual([]);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ metadata: expect.objectContaining({ acao: 'ADICIONAR', aba: 'desenho', nivel: null }) }));
    });

    it('Retirar e Atualizar desligados com o motivo quando nada marcado está no orçamento; trocar de aba desmarca', async () => {
      montar({ budget: NO_ORCAMENTO });
      await abrirAba();
      await userEvent.click(screen.getByRole('checkbox', { name: 'Selecionar REV-1 · Camadas de parede' }));
      const barra = screen.getByRole('region', { name: 'Ações nas linhas marcadas' });
      expect(within(barra).getByRole('button', { name: 'Retirar do orçamento' }).parentElement).toHaveAttribute('title', 'Nenhuma das marcadas está no orçamento');
      expect(within(barra).getByRole('button', { name: 'Atualizar para esta versão' })).toBeDisabled();
      await userEvent.click(screen.getByRole('tab', { name: /Medidas/ }));
      expect(screen.queryByRole('region', { name: 'Ações nas linhas marcadas' })).toBeNull();
    });

    it('pendências: a linha que a versão não gera mais (com botão para retirar, confirmado) e o material recusado', async () => {
      const { aplicar } = montar({ budget: [...NO_ORCAMENTO, ORFA] });
      await abrirAba();
      const titulo = screen.getByRole('button', { name: /Pendências dos itens do desenho/ });
      expect(titulo).toHaveTextContent('2 pendências');
      await userEvent.click(titulo);
      expect(screen.getByText(/1 linha de item do desenho está no orçamento e esta versão não a\(s\) gera mais/)).toBeInTheDocument();
      expect(screen.getByText(/Item GESSO-9 não encontrado no catálogo/)).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Retirar as que a versão não gera' }));
      const dialogo = await screen.findByRole('dialog');
      expect(dialogo).toHaveTextContent(/Retirar as linhas que esta versão não gera mais/);
      await userEvent.click(within(dialogo).getByRole('button', { name: 'Retirar as linhas' }));
      await waitFor(() => expect(aplicar).toHaveBeenCalledTimes(1));
      expect((aplicar.mock.calls[0] as unknown as [{ tirar: string[] }])[0].tirar).toEqual(['bp:std-1:camada:SAIU:REBOCO']);
    });

    it('Exportar Excel na aba: a planilha dos itens do desenho', async () => {
      montar();
      await abrirAba();
      await userEvent.click(screen.getByRole('button', { name: 'Exportar Excel' }));
      await waitFor(() => expect(writeFile).toHaveBeenCalledTimes(1));
      const [livro, nome] = writeFile.mock.calls[0] as [{ folhas: { aoa: unknown[][] }[] }, string];
      expect(nome).toBe('levantamento-planta-v3-itens-do-desenho.xlsx');
      expect(livro.folhas[0].aoa).toHaveLength(3);
      expect(livro.folhas[0].aoa[1]).toEqual(expect.arrayContaining(['Camadas de parede', 'REV-1', 'Reboco', 120, 'M2', 'Fora']));
    });

    describe('F3c — Trocar item / Trocar etapa, só neste orçamento', () => {
      const barra = () => within(screen.getByRole('region', { name: 'Ações nas linhas marcadas' }));
      const marcarVidro = () => userEvent.click(screen.getByRole('checkbox', { name: 'Selecionar VID-6 · Partes da esquadria' }));

      it('Trocar item: o catálogo abre para o item da linha; o escolhido entra com o preço da referência do orçamento', async () => {
        resolverItens.mockResolvedValue(new Map([['VID-8', { ...DO_CATALOGO[0], price: 321 }]]));
        const { trocar } = montar({ budget: [...NO_ORCAMENTO, NA_VERSAO] });
        await abrirAba();
        await marcarVidro();
        expect(barra().getByRole('button', { name: 'Trocar item' }).parentElement).toHaveAttribute('title', expect.stringMatching(/só nestas linhas deste orçamento \(o de-para da organização não muda\)/));
        await userEvent.click(barra().getByRole('button', { name: 'Trocar item' }));
        expect(screen.getByTestId('catalogo-dublê')).toHaveTextContent('Trocar VID-6 — Vidro 6 mm');
        await userEvent.click(screen.getByRole('button', { name: 'escolher VID-8' }));
        await waitFor(() => expect(trocar).toHaveBeenCalledTimes(1));
        expect(resolverItens).toHaveBeenCalledWith(['VID-8'], { uf: 'SP' });
        const [troca, ids, versao, studyId] = trocar.mock.calls[0] as unknown as [unknown, Set<string>, Map<string, BudgetEntry>, string];
        expect(troca).toEqual({ tipo: 'ITEM', de: 'VID-6', para: expect.objectContaining({ code: 'VID-8', price: 321 }) });
        expect([...ids]).toEqual([PARTE]);
        expect(versao.get(PARTE)?.sinapiItem.code).toBe('VID-6');
        expect(studyId).toBe('std-1');
        expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ metadata: expect.objectContaining({ acao: 'TROCAR_ITEM', de: 'VID-6', para: 'VID-8' }) }));
      });

      it('Trocar item por um de outra unidade: não troca nem vai ao banco', async () => {
        const { trocar } = montar({ budget: [...NO_ORCAMENTO, NA_VERSAO] });
        await abrirAba();
        await marcarVidro();
        await userEvent.click(barra().getByRole('button', { name: 'Trocar item' }));
        await userEvent.click(screen.getByRole('button', { name: 'escolher VID-KG' }));
        expect(screen.queryByTestId('catalogo-dublê')).toBeNull();
        expect(resolverItens).not.toHaveBeenCalled();
        expect(trocar).not.toHaveBeenCalled();
      });

      it('Trocar etapa: escolhe na EAP do orçamento (vem marcada a atual) e troca', async () => {
        const { trocar } = montar({ budget: [...NO_ORCAMENTO, { ...NA_VERSAO, group: 'Esquadrias', phase: 'Esquadrias' } as BudgetEntry] });
        await abrirAba();
        await marcarVidro();
        await userEvent.click(barra().getByRole('button', { name: 'Trocar etapa' }));
        const dialogo = await screen.findByRole('dialog', { name: 'Trocar etapa' });
        const etapa = within(dialogo).getByLabelText('Etapa') as HTMLSelectElement;
        expect(etapa.selectedOptions[0].textContent).toBe('Esquadrias › Esquadrias');
        await userEvent.selectOptions(etapa, 'Esquadrias\u0000Vidros');
        await userEvent.click(within(dialogo).getByRole('button', { name: 'Trocar etapa' }));
        await waitFor(() => expect(trocar).toHaveBeenCalledTimes(1));
        expect(trocar.mock.calls[0][0]).toEqual({ tipo: 'ETAPA', group: 'Esquadrias', phase: 'Vidros' });
      });

      it('desligados com o motivo: marcada fora do orçamento; Voltar sem nada trocado; EAP vazia', async () => {
        const { rerenderCom } = montar({ budget: [...NO_ORCAMENTO, NA_VERSAO] });
        await abrirAba();
        await userEvent.click(screen.getByRole('checkbox', { name: 'Selecionar REV-1 · Camadas de parede' }));
        expect(barra().getByRole('button', { name: 'Trocar item' })).toBeDisabled();
        expect(barra().getByRole('button', { name: 'Trocar item' }).parentElement).toHaveAttribute('title', 'Nenhuma das marcadas está no orçamento: adicione antes de trocar');
        await userEvent.click(screen.getByRole('checkbox', { name: 'Selecionar REV-1 · Camadas de parede' }));
        await marcarVidro();
        expect(barra().getByRole('button', { name: 'Trocar item' })).toBeEnabled();
        expect(barra().getByRole('button', { name: 'Voltar ao da planta' }).parentElement).toHaveAttribute('title', 'Nenhuma das marcadas tem item ou etapa trocados neste orçamento');
        rerenderCom({ budget: [...NO_ORCAMENTO, NA_VERSAO], wbs: [] });
        expect(barra().getByRole('button', { name: 'Trocar etapa' }).parentElement).toHaveAttribute('title', 'O orçamento ainda não tem etapas na EAP');
      });

      it('a linha com item trocado mostra o do orçamento, marcado "trocado"; Voltar ao da planta confirma e desfaz', async () => {
        const trocado = { ...NA_VERSAO, sinapiItem: DO_CATALOGO[0], trocadoNoOrcamento: { item: true } } as unknown as BudgetEntry;
        const { trocar } = montar({ budget: [...NO_ORCAMENTO, trocado] });
        await abrirAba();
        const linha = screen.getByRole('checkbox', { name: 'Selecionar VID-6 · Partes da esquadria' }).closest('tr')!;
        expect(linha).toHaveTextContent(/VID-8 — Vidro 8 mm\s*trocado/);
        expect(linha).toHaveTextContent(/No orçamento/);
        await marcarVidro();
        await userEvent.click(barra().getByRole('button', { name: 'Voltar ao da planta' }));
        const dialogo = await screen.findByRole('dialog');
        await userEvent.click(within(dialogo).getByRole('button', { name: 'Voltar ao da planta' }));
        await waitFor(() => expect(trocar).toHaveBeenCalledTimes(1));
        expect(trocar.mock.calls[0][0]).toEqual({ tipo: 'VOLTAR' });
      });
    });
  });

  it('F3c — medida com dois itens no de-para: pergunta qual item trocar, e o catálogo abre para ele', async () => {
    const CONTRAPISO = { code: 'CPISO', description: 'Contrapiso, argamassa traço 1:4', unit: 'M2', price: 1 };
    preverLancamentos.mockResolvedValue({
      ...PREVIA,
      mapeamentos: [...PREVIA.mapeamentos, { id: 'm2', medida: 'PISO', active: true, item_code: 'CPISO' }],
      envio: [...PREVIA.envio, { mapeamento: { id: 'm2', medida: 'PISO', phase: 'Contrapiso', budget_group: 'Acabamentos' }, item: CONTRAPISO, conversao: { dimensao: 'M2', fator: 1 }, refs: null }],
    });
    resolverItens.mockResolvedValue(new Map());
    const dois = [...NO_ORCAMENTO, { id: 'bp:std-1:m2:total', quantity: 50, sinapiItem: CONTRAPISO, calculationMemory: { variables: { snapshot: 'snap-3' } } } as unknown as BudgetEntry];
    const { trocar } = montar({ budget: dois });
    await waitFor(() => expect(linhasDeDado()).toHaveLength(2));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Área de piso · Toda a obra' }));
    await userEvent.click(within(screen.getByRole('region', { name: 'Ações nas linhas marcadas' })).getByRole('button', { name: 'Trocar item' }));
    const dialogo = await screen.findByRole('dialog');
    expect(dialogo).toHaveTextContent('Qual item trocar?');
    await userEvent.click(within(dialogo).getByRole('button', { name: /CPISO — Contrapiso/ }));
    expect(await screen.findByTestId('catalogo-dublê')).toHaveTextContent('Trocar CPISO — Contrapiso');
    // A busca começa pelas duas primeiras palavras, sem a pontuação (achado da conferência de tela, 15/12).
    expect(screen.getByTestId('catalogo-dublê')).toHaveTextContent('busca: Contrapiso argamassa');
    await userEvent.click(screen.getByRole('button', { name: 'escolher VID-8' }));
    await waitFor(() => expect(trocar).toHaveBeenCalledTimes(1));
    const [troca, ids] = trocar.mock.calls[0] as unknown as [{ tipo: string; de: string; para: { code: string } }, Set<string>];
    // Sem o item na referência do orçamento: fica o do catálogo (e o aviso diz).
    expect(troca).toMatchObject({ tipo: 'ITEM', de: 'CPISO', para: { code: 'VID-8' } });
    expect([...ids].sort()).toEqual(['bp:std-1:m1:total', 'bp:std-1:m2:total']);
  });
});
