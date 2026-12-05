import { describe, expect, it } from 'vitest';
import {
    celulasDaFachada, celulasPelaOrdem, fachadaDaLanding, homografia, motivoDaFachada, rotuloDoAndar, trocarCelulas,
    type FachadaDaVista, type UnidadeDoEditor,
} from '../utils/landingFachada';

const QUADRADO = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
const perto = (p: { x: number; y: number } | undefined, x: number, y: number) => {
    expect(p!.x).toBeCloseTo(x, 5);
    expect(p!.y).toBeCloseTo(y, 5);
};

describe('homografia (Landing E3)', () => {
    it('no quadrado unitário é a identidade', () => {
        perto(homografia(QUADRADO)!(0.3, 0.7), 0.3, 0.7);
    });

    it('no trapézio leva os cantos aos cantos e o centro ao cruzamento das diagonais (perspectiva, não bilinear)', () => {
        const map = homografia([{ x: 0.2, y: 0.1 }, { x: 0.8, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }])!;
        perto(map(0, 0), 0.2, 0.1);
        perto(map(1, 1), 0.9, 0.9);
        perto(map(1, 0), 0.8, 0.1);
        perto(map(0, 1), 0.1, 0.9);
        perto(map(0.5, 0.5), 0.5, 0.442857);
    });

    it('cantos cruzados, colineares ou incompletos → null (RF 2)', () => {
        expect(homografia([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 0 }, { x: 0, y: 1 }])).toBeNull();
        expect(homografia([{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }])).toBeNull();
        expect(homografia(QUADRADO.slice(0, 3))).toBeNull();
    });
});

const fachada = (parte: Partial<FachadaDaVista> = {}): FachadaDaVista => ({
    id: 'f1', tower_id: 't1', cantos: QUADRADO, andar_de: 2, andar_ate: 3, colunas: 2,
    celulas: [['a', null], ['b', 'c']], ...parte,
});

describe('celulasDaFachada', () => {
    it('divide a fachada em linhas (de cima para baixo) e colunas, com o andar e a unidade de cada célula', () => {
        const cs = celulasDaFachada(fachada());
        expect(cs).toHaveLength(4);
        expect(cs[0]).toMatchObject({ linha: 0, coluna: 0, andar: 3, unit_id: 'a' });
        [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]].forEach(([x, y], i) => perto(cs[0].pontos[i], x, y));
        expect(cs[3]).toMatchObject({ linha: 1, coluna: 1, andar: 2, unit_id: 'c' });
    });

    it('sem 4 cantos válidos não há células', () => {
        expect(celulasDaFachada(fachada({ cantos: QUADRADO.slice(0, 3) }))).toEqual([]);
        expect(celulasDaFachada(fachada({ cantos: [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 0 }, { x: 0, y: 1 }] }))).toEqual([]);
    });
});

// A Torre A do Garden: quase tudo com sort_order 0 — o nome desempata.
const TORRE_A: UnidadeDoEditor[] = [
    { id: '002', name: '002', floor: 0, sort_order: 0 }, { id: '004', name: '004', floor: 0, sort_order: 0 },
    { id: '104', name: '104', floor: 1, sort_order: 0 }, { id: '103', name: '103', floor: 1, sort_order: 0 },
    { id: '101', name: '101', floor: 1, sort_order: 0 }, { id: '102', name: '102', floor: 1, sort_order: 0 },
    { id: '303', name: '303', floor: 3, sort_order: 12 }, { id: '304', name: '304', floor: 3, sort_order: 13 },
    { id: '301', name: '301', floor: 3, sort_order: 14 }, { id: '302', name: '302', floor: 3, sort_order: 15 },
];

describe('celulasPelaOrdem', () => {
    it('cada andar na ordem do cadastro e depois do nome; andar sem unidade vira linha vazia', () => {
        expect(celulasPelaOrdem(TORRE_A, 0, 3, 4)).toEqual([
            ['303', '304', '301', '302'],
            [null, null, null, null],
            ['101', '102', '103', '104'],
            ['002', '004', null, null],
        ]);
    });

    it('com menos colunas que unidades fica com as primeiras', () => {
        expect(celulasPelaOrdem(TORRE_A, 1, 1, 2)).toEqual([['101', '102']]);
    });
});

describe('trocarCelulas', () => {
    it('troca duas células (a vazia recebe a unidade) sem mudar a grade original', () => {
        const grade = celulasPelaOrdem(TORRE_A, 0, 3, 4);
        const nova = trocarCelulas(grade, { linha: 0, coluna: 0 }, { linha: 3, coluna: 2 });
        expect(nova[0][0]).toBeNull();
        expect(nova[3][2]).toBe('303');
        expect(grade[0][0]).toBe('303');
    });
});

describe('fachadaDaLanding (leitura tolerante, RF 5)', () => {
    it('prende colunas, inverte andares trocados e monta a grade do tamanho certo', () => {
        const f = fachadaDaLanding({ id: 'x', tower_id: 't', cantos: QUADRADO, andar_de: 3, andar_ate: 1, colunas: 999 })!;
        expect(f.colunas).toBe(20);
        expect([f.andar_de, f.andar_ate]).toEqual([1, 3]);
        expect(f.celulas).toHaveLength(3);
        expect(f.celulas.every(l => l.length === 20 && l.every(c => c === null))).toBe(true);
    });

    it('completa linha curta, corta linha longa e troca o que não é texto por vazio', () => {
        const f = fachadaDaLanding({ id: 'x', tower_id: 't', cantos: QUADRADO, andar_de: 1, andar_ate: 2, colunas: 2,
            celulas: [['a'], ['b', 'c', 'd'], ['sobra']] })!;
        expect(f.celulas).toEqual([['a', null], ['b', 'c']]);
        const g = fachadaDaLanding({ id: 'x', tower_id: 't', andar_de: 1, andar_ate: 1, colunas: 2, celulas: [[7, { a: 1 }]] })!;
        expect(g.celulas).toEqual([[null, null]]);
    });

    it('sem torre não há fachada; cantos a mais ou inválidos saem; no máximo 200 andares, de cima', () => {
        expect(fachadaDaLanding({ id: 'x', andar_de: 1, andar_ate: 1, colunas: 1 })).toBeNull();
        expect(fachadaDaLanding('lixo')).toBeNull();
        const f = fachadaDaLanding({ id: 'x', tower_id: 't', cantos: [{ x: 'a' }, ...QUADRADO, { x: 0.5, y: 0.5 }], andar_de: 1, andar_ate: 500, colunas: 1 })!;
        expect(f.cantos).toEqual(QUADRADO);
        expect(f.celulas).toHaveLength(200);
        expect(f.andar_ate).toBe(500);
        expect(f.andar_de).toBe(301);
    });
});

describe('motivoDaFachada', () => {
    it('diz o que falta, na ordem: torre, 4 cantos, cantos que se cruzam', () => {
        expect(motivoDaFachada(fachada({ tower_id: '' }), 1, 'Fachada')).toBe('Escolha a torre da fachada 1 da vista "Fachada".');
        expect(motivoDaFachada(fachada({ cantos: QUADRADO.slice(0, 3) }), 1, 'Fachada')).toBe('Clique os 4 cantos da fachada 1 da vista "Fachada".');
        expect(motivoDaFachada(fachada({ cantos: [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 0 }, { x: 0, y: 1 }] }), 1, 'Fachada'))
            .toBe('Os cantos da fachada 1 da vista "Fachada" se cruzam: clique na ordem superior esquerdo, superior direito, inferior direito, inferior esquerdo.');
        expect(motivoDaFachada(fachada(), 1, 'Fachada')).toBeNull();
    });
});

describe('rotuloDoAndar', () => {
    it('térreo, andar e subsolo', () => {
        expect(rotuloDoAndar(0)).toBe('Térreo');
        expect(rotuloDoAndar(3)).toBe('3º andar');
        expect(rotuloDoAndar(-1)).toBe('1º subsolo');
    });
});

describe('motivoDaFachada — revisão final', () => {
    it('faixa invertida e mais de 200 andares', () => {
        const base = { id: 'f', tower_id: 't', cantos: QUADRADO, colunas: 1 };
        expect(motivoDaFachada({ ...base, andar_de: 3, andar_ate: 1, celulas: [] }, 1, 'Fachada'))
            .toBe('"Do andar" está acima de "Até o andar" na fachada 1 da vista "Fachada".');
        expect(motivoDaFachada({ ...base, andar_de: 1, andar_ate: 201, celulas: [] }, 1, 'Fachada')).toBe('No máximo 200 andares por fachada.');
    });

    it('celulasPelaOrdem com faixa invertida não tem linhas', () => {
        expect(celulasPelaOrdem(TORRE_A, 3, 1, 2)).toEqual([]);
    });
});
