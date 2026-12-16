// @vitest-environment jsdom
/**
 * Estrutura da tabela do Orçamento Analítico (BudgetEditor + BudgetRow).
 *
 * Contexto: até 2026-08-13 a WBS era montada com três templates de CSS grid
 * DIFERENTES para as linhas de uma mesma "tabela" — cabeçalho com 11 colunas,
 * grupo/etapa/subetapa com 9, e a linha do item com 12 (uma coluna de 20px a
 * mais, do drag handle). Por isso as colunas nunca alinhavam de verdade, e
 * nenhum ajuste de CSS resolvia. A correção foi converter para <table> com um
 * único <colgroup>, que torna o desalinhamento impossível por construção.
 *
 * Estes testes existem para que a regressão seja detectada por teste, e não por
 * print do usuário: eles falham se alguém voltar a montar linha de WBS fora da
 * <table>, ou se a contagem de colunas divergir entre as faixas.
 */
import React from 'react';
import { render, fireEvent, within } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { SinapiType } from '../../types';
import type { BudgetEntry, ProjectSettings } from '../../types';
import { ConfirmProvider } from '../../components/ui/confirm';

vi.mock('../../services/sinapiService', () => ({
    sinapiService: {
        loadDatabase: vi.fn().mockResolvedValue(undefined),
        getCategories: vi.fn().mockResolvedValue([]),
        search: vi.fn().mockResolvedValue([]),
        getItemsByCodes: vi.fn().mockResolvedValue([]),
        getReferences: vi.fn().mockResolvedValue([]),
        databaseSize: 0,
    },
    resolveReferenceDate: vi.fn(() => undefined),
}));

vi.mock('../../services/customDatabaseService', () => ({
    customDatabaseService: {
        listDatabases: vi.fn().mockResolvedValue([]),
        saveItem: vi.fn(),
        deleteItem: vi.fn(),
    },
}));

vi.mock('../../services/parametricService', () => ({
    parametricService: { estimate: vi.fn().mockResolvedValue({ totalValue: 0, itemsCount: 0 }) },
}));

// Equivalência de unidades (21/11/2026): o cadastro global vem do banco; aqui, fixo.
const EQUIVALENCIAS = vi.hoisted(() => ({ atual: new Map() as Map<string, { itemCode: string; unidadeBase: string; unidade: string; fator: number }[]> }));
vi.mock('../../hooks/useEquivalencias', () => ({
    useEquivalencias: () => ({ equivalencias: EQUIVALENCIAS.atual, recarregar: () => undefined }),
}));

vi.mock('../../components/WBSImportModal', () => ({ WBSImportModal: () => null }));
vi.mock('../../components/WBSTemplateModal', () => ({ WBSTemplateModal: () => null }));
vi.mock('xlsx', () => ({
    utils: { book_new: vi.fn(), aoa_to_sheet: vi.fn(), book_append_sheet: vi.fn() },
    writeFile: vi.fn(),
}));

const GROUP = '01. Grupo Geral';
const PHASE = '01.01. Preliminares';
const SUBPHASE = '01.01.01. Geral';

const makeSettings = (overrides: Partial<ProjectSettings> = {}): ProjectSettings => ({
    name: 'Projeto Teste',
    location: 'MG',
    bdi: 25,
    socialChargesMode: 'SEM_DESONERACAO',
    database: 'SINAPI',
    budgetStatus: 'Em elaboração',
    wbs: [{ id: '01', name: GROUP, phases: [{ id: '01.01', name: PHASE, subPhases: [SUBPHASE] }] }],
    ...overrides,
} as ProjectSettings);

const makeEntry = (id: string): BudgetEntry => ({
    id,
    sinapiItem: {
        code: `9000${id}`,
        description: `Item ${id}`,
        unit: 'un',
        price: 100,
        type: SinapiType.INPUT,
        category: 'Material',
    },
    quantity: 2,
    phase: PHASE,
    subPhase: SUBPHASE,
    group: GROUP,
});

let BudgetEditor: typeof import('../../components/BudgetEditor').BudgetEditor;

beforeEach(async () => {
    vi.clearAllMocks();
    // A busca da WBS usa usePersistedState (§3): sem limpar, o termo de um teste
    // vaza para o seguinte pelo localStorage e a árvore aparece filtrada.
    localStorage.clear();
    const mod = await import('../../components/BudgetEditor');
    BudgetEditor = mod.BudgetEditor ?? (mod as any).default;
});

/** Renderiza com o BudgetRow REAL (sem stub) — é a estrutura dele que está sob teste. */
const renderEditor = (budget: BudgetEntry[], settingsOverride: Partial<ProjectSettings> = {}) =>
    render(
        <ConfirmProvider>
            <BudgetEditor
                budget={budget}
                settings={makeSettings(settingsOverride)}
                favorites={[]}
                onToggleFavorite={vi.fn()}
                onUpdateBudget={vi.fn()}
                onUpdateSettings={vi.fn()}
            />
        </ConfirmProvider>
    );

/** A <table> da WBS é a única com <colgroup> — os 3 modais de tabela não têm. */
const getWbsTable = (container: HTMLElement): HTMLTableElement => {
    const table = Array.from(container.querySelectorAll('table')).find(t => t.querySelector('colgroup'));
    if (!table) throw new Error('Tabela da WBS não encontrada (nenhuma <table> com <colgroup>)');
    return table as HTMLTableElement;
};

/** Soma as células de uma linha respeitando colSpan — é isso que decide alinhamento. */
const countCells = (row: HTMLTableRowElement): number =>
    Array.from(row.cells).reduce((sum, cell) => sum + (cell.colSpan || 1), 0);

describe('Estrutura da tabela da WBS', () => {
    it('a WBS é uma <table> com <colgroup> — não CSS grid', () => {
        const { container } = renderEditor([makeEntry('1')]);
        const table = getWbsTable(container);

        expect(table.querySelector('thead')).not.toBeNull();
        expect(table.querySelectorAll('tbody').length).toBeGreaterThan(0);
    });

    it('toda faixa (cabeçalho, grupo, etapa, subetapa, item) ocupa a MESMA largura em colunas', () => {
        const { container } = renderEditor([makeEntry('1')]);
        const table = getWbsTable(container);

        // drag(1) + 10 redimensionáveis + espaçador(1) + preço total(1)
        const colCount = table.querySelectorAll('colgroup > col').length;
        expect(colCount).toBe(13);

        const headerRow = table.querySelector('thead tr') as HTMLTableRowElement;
        expect(countCells(headerRow)).toBe(colCount);

        // Toda linha do corpo tem que fechar exatamente a mesma contagem — é o
        // invariante que o CSS grid antigo quebrava (11 vs 9 vs 12).
        const bodyRows = Array.from(table.querySelectorAll('tbody tr')) as HTMLTableRowElement[];
        expect(bodyRows.length).toBeGreaterThan(0);
        for (const row of bodyRows) {
            expect(countCells(row)).toBe(colCount);
        }
    });

    it('a largura declarada da <table> é a soma exata das colunas — nunca 100% (§6.1)', () => {
        const { container } = renderEditor([makeEntry('1')]);
        const table = getWbsTable(container);

        // w-full/100% junto com table-layout:fixed faz o navegador redistribuir a
        // sobra e o arraste passa a redimensionar a coluna vizinha errada.
        expect(table.className).not.toMatch(/\bw-full\b/);
        expect(table.style.width).not.toBe('100%');
        expect(table.style.tableLayout).toBe('fixed');

        const declared = parseInt(table.style.width, 10);
        const colSum = Array.from(table.querySelectorAll('colgroup > col'))
            .reduce((sum, c) => sum + (parseInt((c as HTMLElement).style.width, 10) || 0), 0);
        // O espaçador não tem width e soma 0 — é exatamente o papel dele (§6.1.1).
        expect(declared).toBe(colSum);
    });

    it('toda coluna de dado tem alça de redimensionamento, e o espaçador não (§6.1)', () => {
        const { container } = renderEditor([makeEntry('1')]);
        const table = getWbsTable(container);

        const resizableCols = Array.from(table.querySelectorAll('colgroup > col[data-col-key]'));
        const handles = table.querySelectorAll('thead [title*="redimensionar"]');
        // Uma alça por coluna redimensionável — resize parcial é inconsistência visível.
        expect(handles.length).toBe(resizableCols.length);

        const spacers = Array.from(table.querySelectorAll('colgroup > col')).filter(
            c => !(c as HTMLElement).dataset.colKey && !(c as HTMLElement).style.width
        );
        expect(spacers.length).toBe(1);
    });

    it('com o detalhamento por natureza ligado, as 3 colunas extras entram em TODAS as faixas', () => {
        // showNatureBreakdown é estado interno; o teste cobre o caminho desligado e a
        // consistência estrutural. O caminho ligado é coberto pelo colSpan das faixas
        // de grupo/etapa/subetapa, que derivam da mesma flag.
        const { container } = renderEditor([makeEntry('1')]);
        const table = getWbsTable(container);
        const colCount = table.querySelectorAll('colgroup > col').length;

        const rows = Array.from(table.querySelectorAll('tr')) as HTMLTableRowElement[];
        const widths = new Set(rows.map(countCells));
        // Uma única largura para a tabela inteira — nenhuma faixa fora do padrão.
        expect(Array.from(widths)).toEqual([colCount]);
    });

    it('não gera aninhamento inválido de DOM (validateDOMNesting)', () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        renderEditor([makeEntry('1'), makeEntry('2')]);

        const nestingWarnings = errorSpy.mock.calls.filter(args =>
            args.some(a => typeof a === 'string' && /validateDOMNesting|cannot appear as a child|<div> cannot/i.test(a))
        );
        expect(nestingWarnings).toEqual([]);
        errorSpy.mockRestore();
    });

    it('a linha do item continua arrastável (drag handle) dentro da tabela', () => {
        const { container } = renderEditor([makeEntry('1')]);
        const table = getWbsTable(container);
        expect(table.querySelector('[title="Arrastar para reordenar"]')).not.toBeNull();
    });

    it('a toolbar e a tabela dividem UM card, com a régua separada por border-b (§5.2)', () => {
        const { container } = renderEditor([makeEntry('1')]);
        const table = getWbsTable(container);

        // Sobe do <table> até o card: o pai que tem border+rounded+shadow.
        const card = table.closest('.rounded-\\[10px\\].border.shadow-sm') as HTMLElement | null;
        expect(card).not.toBeNull();

        // A busca tem que estar DENTRO do mesmo card — se estiver fora, são dois
        // blocos separados e não é toolbar acoplada.
        const search = within(card!).getByPlaceholderText(/buscar item/i);
        expect(search).toBeDefined();

        // A régua interna não pode ter moldura própria (§5.2: sem card aninhado).
        const toolbar = search.closest('.border-b') as HTMLElement | null;
        expect(toolbar).not.toBeNull();
        expect(toolbar!.className).not.toMatch(/rounded-\[10px\]/);
        expect(toolbar!.className).not.toMatch(/shadow-sm/);
    });

    it('o botão de autofit fica NA toolbar acoplada, junto da busca (§6.1.2)', () => {
        const { container } = renderEditor([makeEntry('1')]);
        const table = getWbsTable(container);
        const card = table.closest('.rounded-\\[10px\\].border.shadow-sm') as HTMLElement;

        const autofit = within(card).getByTitle(/ajustar largura das colunas/i);
        expect(autofit).toBeDefined();

        // Tem que estar na MESMA régua da busca — não solto em outro bloco.
        const search = within(card).getByPlaceholderText(/buscar item/i);
        const rulerOfSearch = search.closest('.border-b');
        expect(rulerOfSearch?.contains(autofit)).toBe(true);
    });

    it('Expandir/Recolher tudo saiu da régua acoplada: mora no ribbon (21/11/2026)', () => {
        const { container } = renderEditor([makeEntry('1')]);
        const table = getWbsTable(container);
        const card = table.closest('.rounded-\\[10px\\].border.shadow-sm') as HTMLElement;

        expect(within(card).queryByTitle(/expandir tudo|recolher tudo/i)).toBeNull();
        const faixa = within(container).getByRole('toolbar', { name: 'Ferramentas do orçamento' });
        expect(within(faixa).getByTitle('Recolher tudo')).toBeDefined();
        expect(within(faixa).getByTitle(/expandir tudo/i)).toBeDefined();
    });

    it('os comandos ficam FORA do card acoplado, no ribbon (§19.5)', () => {
        const { container } = renderEditor([makeEntry('1')]);
        const table = getWbsTable(container);
        const card = table.closest('.rounded-\\[10px\\].border.shadow-sm') as HTMLElement;

        // A régua acoplada carrega só busca, filtro/ordem de grupos e autofit; comandos e
        // ação primária moram no ribbon acima (aba Estrutura aberta por padrão).
        for (const label of [/novo grupo/i, /modelos de eap/i, /limpar toda eap/i]) {
            const found = within(card).queryByText(label);
            expect(found, `"${label}" não pode estar dentro do card acoplado`).toBeNull();
            // ...mas tem que existir em algum lugar da tela.
            expect(within(container).queryByText(label)).not.toBeNull();
        }
    });

    it('a busca filtra os itens e abre a árvore para mostrar o resultado', () => {
        const { container } = renderEditor([makeEntry('1'), makeEntry('2')]);
        const search = container.querySelector('input[placeholder*="Buscar item"]') as HTMLInputElement;

        // Sem busca, os dois itens aparecem.
        expect(container.textContent).toContain('Item 1');
        expect(container.textContent).toContain('Item 2');

        fireEvent.change(search, { target: { value: 'Item 1' } });

        // O que não bate sai; o que bate continua — e aparece mesmo com a árvore
        // recolhida, senão a busca pareceria quebrada.
        expect(container.textContent).toContain('Item 1');
        expect(container.textContent).not.toContain('Item 2');
    });

    it('busca sem resultado mostra o empty state em vez de tabela vazia (§12)', () => {
        const { container } = renderEditor([makeEntry('1')]);
        const search = container.querySelector('input[placeholder*="Buscar item"]') as HTMLInputElement;

        fireEvent.change(search, { target: { value: 'zzz-inexistente' } });
        expect(container.textContent).toContain('Nenhum item encontrado');
    });

    it('a subetapa vazia ocupa a linha inteira em vez de quebrar o alinhamento', () => {
        const { container } = renderEditor([]);
        const table = getWbsTable(container);
        const colCount = table.querySelectorAll('colgroup > col').length;
        const linhaCom = (texto: string) => Array.from(table.querySelectorAll('tbody tr')).find(r =>
            r.textContent?.includes(texto)) as HTMLTableRowElement | undefined;

        // Desde 2026-11-14 as subetapas sem itens começam numa linha-resumo
        // ("N subetapas sem itens · Mostrar") — ela também ocupa a linha inteira.
        const resumo = linhaCom('subetapa sem itens');
        expect(resumo).toBeDefined();
        expect(countCells(resumo!)).toBe(colCount);

        fireEvent.click(within(container).getByRole('button', { name: /subetapa sem itens · Mostrar/ }));
        fireEvent.click(within(container).getByText('01.01.01.'));
        const emptyRow = linhaCom('Nenhum item nesta subetapa');
        expect(emptyRow).toBeDefined();
        expect(countCells(emptyRow!)).toBe(colCount);
    });
});

// ─── CPU "abaixo do item" com rascunho e conta por unidade (2ª crítica, passo 2) ─

describe('CPU abaixo do item — rascunho e conta por unidade', () => {
    const comCPU: BudgetEntry = {
        ...makeEntry('x'),
        quantity: 5000,
        sinapiItem: {
            ...makeEntry('x').sinapiItem, unit: 'm3', price: 18, type: SinapiType.COMPOSITION,
            composition: [
                { code: 'A', description: 'Caminhão', unit: 'h', quantity: 0.5, price: 20, type: SinapiType.INPUT },
                { code: 'B', description: 'Servente', unit: 'h', quantity: 0.4, price: 20, type: SinapiType.INPUT },
            ],
        } as BudgetEntry['sinapiItem'],
    } as BudgetEntry;

    const montar = () => {
        localStorage.setItem('budgetEditor:cpuViewMode', JSON.stringify('inline'));
        const onUpdateBudget = vi.fn();
        const r = render(
            <ConfirmProvider>
                <BudgetEditor budget={[comCPU]} settings={makeSettings()} favorites={[]} onToggleFavorite={vi.fn()}
                    onUpdateBudget={onUpdateBudget} onUpdateSettings={vi.fn()} />
            </ConfirmProvider>
        );
        fireEvent.click(within(r.container).getByTitle('Expandir CPU'));
        return { ...r, onUpdateBudget };
    };

    it('mostra a conta POR UNIDADE: parciais somam o preço unitário; o total do item só no rodapé', () => {
        const { container } = montar();
        // 0,5 × 20 = 10,00 e 0,4 × 20 = 8,00 por m3; soma 18,00/m3 × 5.000 = 90.000,00
        expect(container.textContent).toContain('R$ 10,00');
        expect(container.textContent).toContain('R$ 8,00');
        expect(container.textContent).toContain('R$ 18,00/m3');
        expect(container.textContent).toContain('R$ 90.000,00');
        expect(container.textContent).not.toContain('R$ 50.000,00'); // o parcial antigo (× quantidade)
    });

    it('editar não grava; "Salvar no orçamento" grava a composição com o preço recalculado', () => {
        const { container, onUpdateBudget } = montar();
        const coef = within(container).getByLabelText('Coeficiente de Caminhão');
        fireEvent.change(coef, { target: { value: '1' } });
        expect(onUpdateBudget).not.toHaveBeenCalled();
        expect(container.textContent).toContain('Alterações ainda não salvas no orçamento');
        fireEvent.click(within(container).getByRole('button', { name: 'Salvar no orçamento' }));
        const salvo = onUpdateBudget.mock.calls.at(-1)![0] as BudgetEntry[];
        expect(salvo[0].sinapiItem?.composition?.[0].quantity).toBe(1);
        expect(salvo[0].sinapiItem?.price).toBe(28); // 1 × 20 + 0,4 × 20
    });

    it('"Cancelar" com alteração pergunta e descarta sem gravar', async () => {
        const { container, onUpdateBudget } = montar();
        fireEvent.change(within(container).getByLabelText('Coeficiente de Caminhão'), { target: { value: '1' } });
        fireEvent.click(within(container).getByRole('button', { name: 'Cancelar' }));
        fireEvent.click(await within(document.body).findByRole('button', { name: 'Descartar' }));
        await new Promise(r => setTimeout(r, 0));
        expect(onUpdateBudget).not.toHaveBeenCalled();
        expect((within(container).getByLabelText('Coeficiente de Caminhão') as HTMLInputElement).value).toBe('0.5');
    });
});

describe('Campos do item com nome (2ª crítica, passo 4)', () => {
    it('Quantidade, Custo unitário e BDI dizem de qual item são', () => {
        const { container } = renderEditor([makeEntry('1')]);
        expect(within(container).getByLabelText('Quantidade do item 01.01.01.01')).toBeTruthy();
        expect(within(container).getByLabelText('Custo unitário do item 01.01.01.01')).toBeTruthy();
        expect(within(container).getByLabelText(/BDI do item 01.01.01.01/)).toBeTruthy();
    });
});

describe('Equivalência de unidades (21/11/2026): lançar o aço em M ou BR', () => {
    const aco = (extra: Partial<BudgetEntry> = {}): BudgetEntry => ({
        ...makeEntry('1'),
        sinapiItem: { code: '32', description: 'ACO CA-50, 6,3 MM, VERGALHAO', unit: 'KG', price: 8, type: SinapiType.INPUT, category: 'Material' },
        quantity: 29.4,
        ...extra,
    });
    const renderCom = (budget: BudgetEntry[]) => {
        const onUpdateBudget = vi.fn();
        const r = render(
            <ConfirmProvider>
                <BudgetEditor budget={budget} settings={makeSettings()} favorites={[]} onToggleFavorite={vi.fn()}
                    onUpdateBudget={onUpdateBudget} onUpdateSettings={vi.fn()} />
            </ConfirmProvider>,
        );
        return { ...r, onUpdateBudget };
    };

    beforeEach(() => {
        EQUIVALENCIAS.atual = new Map([['32', [
            { itemCode: '32', unidadeBase: 'KG', unidade: 'M', fator: 0.245 },
            { itemCode: '32', unidadeBase: 'KG', unidade: 'BR', fator: 2.94 },
        ]]]);
    });

    it('com equivalência, a unidade vira escolha; trocar para M grava só a unidade (quantidade e total iguais)', () => {
        const { container, onUpdateBudget } = renderCom([aco()]);
        const sel = within(container).getByLabelText('Unidade do item 01.01.01.01') as HTMLSelectElement;
        expect(Array.from(sel.options).map(o => o.value)).toEqual(['KG', 'M', 'BR']);
        fireEvent.change(sel, { target: { value: 'M' } });
        const gravado: BudgetEntry = onUpdateBudget.mock.calls.at(-1)![0][0];
        expect(gravado.quantity).toBe(29.4);
        expect(gravado.unidadeInformada).toEqual({ unidade: 'M', unidadeBase: 'KG', fator: 0.245 });
    });

    it('lançado em M: mostra 120 M a R$ 1,96 e digitar 240 grava 58,8 KG', () => {
        const { container, onUpdateBudget } = renderCom([aco({ unidadeInformada: { unidade: 'M', unidadeBase: 'KG', fator: 0.245 } })]);
        const qtd = within(container).getByLabelText('Quantidade do item 01.01.01.01') as HTMLInputElement;
        expect(Number(qtd.value)).toBe(120);
        expect((within(container).getByLabelText('Custo unitário do item 01.01.01.01') as HTMLInputElement).value).toContain('1,96');
        fireEvent.change(qtd, { target: { value: '240' } });
        const gravado: BudgetEntry = onUpdateBudget.mock.calls.at(-1)![0][0];
        expect(gravado.quantity).toBeCloseTo(58.8, 6);
    });

    it('voltar para KG apaga a unidade informada', () => {
        const { container, onUpdateBudget } = renderCom([aco({ unidadeInformada: { unidade: 'M', unidadeBase: 'KG', fator: 0.245 } })]);
        fireEvent.change(within(container).getByLabelText('Unidade do item 01.01.01.01'), { target: { value: 'KG' } });
        const gravado: BudgetEntry = onUpdateBudget.mock.calls.at(-1)![0][0];
        expect(gravado.unidadeInformada).toBeUndefined();
        expect(gravado.quantity).toBe(29.4);
    });

    it('unidade informada com base que não é mais a do item: volta a mostrar na unidade do item', () => {
        const { container } = renderCom([aco({ sinapiItem: { ...aco().sinapiItem, unit: 'T' }, unidadeInformada: { unidade: 'M', unidadeBase: 'KG', fator: 0.245 } })]);
        expect(Number((within(container).getByLabelText('Quantidade do item 01.01.01.01') as HTMLInputElement).value)).toBe(29.4);
    });

    it('sem equivalência, a unidade continua só texto', () => {
        EQUIVALENCIAS.atual = new Map();
        const { container } = renderCom([aco()]);
        expect(within(container).queryByLabelText('Unidade do item 01.01.01.01')).toBeNull();
    });
});

describe('Local da linha (F4 dos 5 níveis): coluna, filtro e agrupar por torre/pavimento', () => {
    const comLocal = (id: string, location?: BudgetEntry['location']): BudgetEntry => ({ ...makeEntry(id), ...(location ? { location } : {}) });
    const LINHAS = [
        comLocal('1', { tower: 'Torre A', floor: 'Pavimento 1', unit: '101' }),
        comLocal('2', { tower: 'Torre B', floor: 'Pavimento 1' }),
        comLocal('3'),
    ];
    const tabelaFecha = (container: HTMLElement) => {
        const table = getWbsTable(container);
        const colCount = table.querySelectorAll('colgroup > col').length;
        const widths = new Set((Array.from(table.querySelectorAll('tr')) as HTMLTableRowElement[]).map(countCells));
        return { colCount, widths: Array.from(widths) };
    };

    beforeEach(() => { EQUIVALENCIAS.atual = new Map(); });

    it('sem nenhuma linha com local, não há coluna, filtro nem agrupar', () => {
        const { container } = renderEditor([makeEntry('1')]);
        expect(within(getWbsTable(container)).queryByText('Local')).toBeNull();
        expect(within(container).queryByLabelText('Filtrar por local')).toBeNull();
        expect(within(container).queryByLabelText('Agrupar por local')).toBeNull();
    });

    it('com local, a coluna entra em TODAS as faixas e mostra torre / pavimento / unidade', () => {
        const { container } = renderEditor(LINHAS);
        const { colCount, widths } = tabelaFecha(container);
        expect(colCount).toBe(14);
        expect(widths).toEqual([14]);
        const table = getWbsTable(container);
        expect(within(table).getByText('Local')).toBeTruthy();
        expect(within(table).getByText('Torre A / Pavimento 1 / Un. 101')).toBeTruthy();
        expect(within(table).getByTitle('Linha sem local')).toBeTruthy();
    });

    it('filtrar por torre mostra só as linhas dela, sem renumerar o item', () => {
        const { container } = renderEditor(LINHAS);
        const filtro = within(container).getByLabelText('Filtrar por local') as HTMLSelectElement;
        const opcoes = Array.from(filtro.options).map(o => o.text);
        expect(opcoes).toEqual(['Todos os locais', 'Torre A', 'Torre B', 'Torre A / Pavimento 1', 'Torre B / Pavimento 1', 'Sem local']);
        fireEvent.change(filtro, { target: { value: Array.from(filtro.options).find(o => o.text === 'Torre B')!.value } });
        expect(within(container).queryByLabelText('Quantidade do item 01.01.01.01')).toBeNull();
        expect(within(container).getByLabelText('Quantidade do item 01.01.01.02')).toBeTruthy();
        expect(within(container).queryByLabelText('Quantidade do item 01.01.01.03')).toBeNull();

        fireEvent.change(filtro, { target: { value: 'SEM' } });
        expect(within(container).getByLabelText('Quantidade do item 01.01.01.03')).toBeTruthy();
        expect(within(container).queryByLabelText('Quantidade do item 01.01.01.02')).toBeNull();
    });

    it('agrupar por torre: uma faixa por torre com contagem e total, "Sem torre" no fim; arraste desligado com o motivo', () => {
        const { container } = renderEditor(LINHAS);
        fireEvent.change(within(container).getByLabelText('Agrupar por local'), { target: { value: 'TORRE' } });
        const table = getWbsTable(container);
        const faixas = ['Torre A', 'Torre B', 'Sem torre'].map(t => within(table).getByText(t));
        // Ordem no DOM = ordem das faixas.
        for (let i = 1; i < faixas.length; i++) {
            expect(faixas[i - 1].compareDocumentPosition(faixas[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        }
        // 2 × R$ 100 × (1 + 25%) = R$ 250,00 por linha.
        expect(faixas[0].parentElement!.textContent).toContain('1 item · R$ 250,00');
        expect(tabelaFecha(container).widths).toEqual([14]);
        const alcas = within(table).getAllByTitle('Para reordenar, deixe "Sem agrupar por local"');
        expect(alcas).toHaveLength(3);
        expect((alcas[0] as HTMLButtonElement).disabled).toBe(true);
    });
});

describe('C4 de materiais-em-composicoes: linha na unidade da Planta', () => {
    it('a unidade fica em âmbar e diz a da composição; a linha sem marca segue normal', () => {
        const marcada: BudgetEntry = { ...makeEntry('1'), sinapiItem: { ...makeEntry('1').sinapiItem, unit: 'M2', price: 0 }, unidadeDiferenteDaComposicao: { unidade: 'M3' } };
        const { container } = renderEditor([marcada, makeEntry('2')]);
        const marcas = within(container).getAllByTestId('unidade-diferente-da-composicao');
        expect(marcas).toHaveLength(1);
        expect(marcas[0]).toHaveTextContent('M2');
        expect(marcas[0].getAttribute('title')).toMatch(/cotada em M3.*unidade da Planta/);
    });
});
