import type { DocGenTipoDocumental, DocTipTap, NoTipTap } from '../../types/docGen';
import type { ContextoDoc } from './catalogoCampos';
import { dataCurta } from './dataExtenso';
import { REGRA_QUORUM, ROTULO_FORMA_DE_VOTO, ROTULO_QUORUM } from '../../utils/assembleiaTextos';

/**
 * Tabelas dinâmicas dos modelos (F6 — Fase 3). O modelo guarda só a FONTE
 * (`tabelaDinamica { fonte }`); as linhas vêm do documento na hora da prévia e
 * da emissão. PURO: lê o contexto já montado (`resolverContexto` carrega o
 * financeiro do contrato).
 */
export interface TabelaRender {
    colunas: string[];
    /** Alinhamento por coluna. */
    alinhamento: ('left' | 'right' | 'center')[];
    linhas: string[][];
    /** Linha de total (opcional), já formatada. */
    total?: string[] | null;
    /** Por que está vazia ("Sem contrato vinculado"). */
    vazia?: string | null;
}

export interface FonteTabela {
    id: string;
    rotulo: string;
    descricao: string;
    montar: (ctx: ContextoDoc) => TabelaRender;
    /** Tipos documentais que oferecem a fonte no editor. Ausente = todos. */
    tipos?: DocGenTipoDocumental[];
}

const moeda = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const somar = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;

const semContrato = (colunas: string[], alinhamento: TabelaRender['alinhamento']): TabelaRender =>
    ({ colunas, alinhamento, linhas: [], vazia: 'Sem contrato vinculado ao documento.' });

export const FONTES_TABELA: FonteTabela[] = [
    {
        id: 'parcelas_em_aberto',
        rotulo: 'Parcelas em aberto do contrato',
        descricao: 'Vencimento, descrição e valor das parcelas ainda não quitadas, com o total.',
        montar: ctx => {
            const col = ['Vencimento', 'Descrição', 'Valor'];
            const al: TabelaRender['alinhamento'] = ['left', 'left', 'right'];
            const f = ctx.financeiroContrato;
            if (!f) return semContrato(col, al);
            const abertas = f.parcelas.filter(p => !p.quitada);
            return {
                colunas: col, alinhamento: al,
                linhas: abertas.map(p => [dataCurta(p.vencimento), p.descricao, moeda(p.valor)]),
                total: abertas.length ? ['', 'Total em aberto', moeda(somar(abertas.map(p => p.valor)))] : null,
                vazia: abertas.length ? null : 'Nenhuma parcela em aberto.',
            };
        },
    },
    {
        id: 'parcelas_pagas',
        rotulo: 'Parcelas quitadas do contrato',
        descricao: 'Parcelas já quitadas (conciliadas), com o total pago.',
        montar: ctx => {
            const col = ['Vencimento', 'Descrição', 'Valor'];
            const al: TabelaRender['alinhamento'] = ['left', 'left', 'right'];
            const f = ctx.financeiroContrato;
            if (!f) return semContrato(col, al);
            const pagas = f.parcelas.filter(p => p.quitada);
            return {
                colunas: col, alinhamento: al,
                linhas: pagas.map(p => [dataCurta(p.vencimento), p.descricao, moeda(p.valor)]),
                total: pagas.length ? ['', 'Total pago', moeda(somar(pagas.map(p => p.valor)))] : null,
                vazia: pagas.length ? null : 'Nenhuma parcela quitada.',
            };
        },
    },
    {
        id: 'medicoes',
        rotulo: 'Medições do contrato',
        descricao: 'Número, período, data, situação e valor de cada medição.',
        montar: ctx => {
            const col = ['Nº', 'Período', 'Data', 'Situação', 'Valor'];
            const al: TabelaRender['alinhamento'] = ['left', 'left', 'left', 'left', 'right'];
            const f = ctx.financeiroContrato;
            if (!f) return semContrato(col, al);
            return {
                colunas: col, alinhamento: al,
                linhas: f.medicoes.map(m => [
                    m.numero, [dataCurta(m.inicio), dataCurta(m.fim)].filter(Boolean).join(' a '), dataCurta(m.data), m.situacao, moeda(m.valor),
                ]),
                total: f.medicoes.length ? ['', '', '', 'Total', moeda(somar(f.medicoes.map(m => m.valor)))] : null,
                vazia: f.medicoes.length ? null : 'Nenhuma medição registrada.',
            };
        },
    },
    {
        id: 'anexos',
        rotulo: 'Anexos do documento',
        descricao: 'Número e nome de cada anexo listado no documento.',
        montar: ctx => {
            const anexos = ctx.documento?.anexos ?? [];
            return {
                colunas: ['Nº', 'Documento'], alinhamento: ['left', 'left'],
                linhas: anexos.map((a, i) => [String(i + 1), a]),
                vazia: anexos.length ? null : 'Nenhum anexo.',
            };
        },
    },
];

// ─── Edital de assembleia (E2) ─────────────────────────────────────────────────
const SEM_ASSEMBLEIA = 'Sem assembleia vinculada ao documento.';

const semAssembleia = (colunas: string[], alinhamento: TabelaRender['alinhamento']): TabelaRender =>
    ({ colunas, alinhamento, linhas: [], vazia: SEM_ASSEMBLEIA });

const texto = (v: string | null | undefined) => (v ?? '').trim();

/**
 * Fontes do EDITAL de assembleia. Fora de `FONTES_TABELA` (que o editor dos Ofícios
 * lista), dentro de `FONTE_POR_ID`; `fontesDoTipo` as oferece só ao tipo delas. A pauta
 * já vem na ordem (`contextoDaAssembleia`).
 */
export const FONTES_TABELA_EDITAL_ASSEMBLEIA: FonteTabela[] = [
    {
        id: 'assembleia_pauta',
        rotulo: 'Pauta da assembleia (ordem do dia)',
        descricao: 'Número, item (com a descrição), forma de voto e quórum (com a regra legal) de cada item da pauta.',
        tipos: ['EDITAL_ASSEMBLEIA'],
        montar: ctx => {
            const col = ['#', 'Item', 'Forma de voto', 'Quórum'];
            const al: TabelaRender['alinhamento'] = ['left', 'left', 'left', 'left'];
            const a = ctx.assembleia;
            if (!a) return semAssembleia(col, al);
            return {
                colunas: col, alinhamento: al,
                linhas: a.itens.map((it, i) => [
                    String(i + 1),
                    texto(it.descricao) ? `${texto(it.titulo)} — ${texto(it.descricao)}` : texto(it.titulo),
                    ROTULO_FORMA_DE_VOTO[it.tipo] ?? '',
                    // Rótulo + regra legal, como o edital antigo (montarEdital: quorum + regraQuorum).
                    [ROTULO_QUORUM[it.quorum], REGRA_QUORUM[it.quorum]].filter(Boolean).join(' — '),
                ]),
                vazia: a.itens.length ? null : 'Nenhum item na pauta.',
            };
        },
    },
    {
        id: 'assembleia_candidaturas',
        rotulo: 'Candidaturas da assembleia',
        descricao: 'Para cada item de escolha (eleição), o cargo e os candidatos ou chapas.',
        tipos: ['EDITAL_ASSEMBLEIA'],
        montar: ctx => {
            const col = ['Cargo', 'Candidatos'];
            const al: TabelaRender['alinhamento'] = ['left', 'left'];
            const a = ctx.assembleia;
            if (!a) return semAssembleia(col, al);
            const escolhas = a.itens.filter(it => it.tipo === 'ESCOLHA');
            return {
                colunas: col, alinhamento: al,
                linhas: escolhas.map(it => [texto(it.titulo), (it.opcoes ?? []).map(texto).filter(Boolean).join(' · ')]),
                vazia: escolhas.length ? null : 'Não há eleição de candidatos ou chapas nesta pauta.',
            };
        },
    },
];

export const FONTE_POR_ID: Record<string, FonteTabela> = Object.fromEntries(
    [...FONTES_TABELA, ...FONTES_TABELA_EDITAL_ASSEMBLEIA].map(f => [f.id, f]),
);

/** As fontes que o editor oferece a um tipo documental. OFICIO (o padrão) = exatamente `FONTES_TABELA`. */
export function fontesDoTipo(tipo: DocGenTipoDocumental = 'OFICIO'): FonteTabela[] {
    return [...FONTES_TABELA, ...FONTES_TABELA_EDITAL_ASSEMBLEIA].filter(f => !f.tipos || f.tipos.includes(tipo));
}

/** Fontes de tabela usadas no modelo, sem repetição. */
export function fontesDoModelo(conteudo: DocTipTap): string[] {
    const out = new Set<string>();
    const visita = (n: NoTipTap | undefined) => {
        if (!n) return;
        if (n.type === 'tabelaDinamica' && typeof n.attrs?.fonte === 'string') out.add(n.attrs.fonte);
        n.content?.forEach(visita);
    };
    visita(conteudo);
    return [...out];
}

/** As tabelas que o modelo usa, montadas para o documento. */
export function tabelasDoDocumento(modelo: { conteudo: DocTipTap }, ctx: ContextoDoc): Record<string, TabelaRender> {
    const out: Record<string, TabelaRender> = {};
    for (const fonte of fontesDoModelo(modelo.conteudo)) {
        const f = FONTE_POR_ID[fonte];
        if (f) out[fonte] = f.montar(ctx);
    }
    return out;
}
