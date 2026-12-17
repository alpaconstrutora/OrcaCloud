import { describe, expect, it } from 'vitest';
import { FORMATOS, formatoDoCatalogo } from '../utils/paginaDeVenda/formatos';
import { paginaDeVendaPublica } from '../utils/paginaDeVenda/pagina';
import {
    celulasNaImagem, enquadrar, estadoNaRolagem, motivoDaPagina, paginaDeVendaDoEmpreendimento, paginaVazia,
    paradasPadrao, plantaDaUnidade, roteiro, rotuloDaSituacao, tituloDaUnidade, unidadesDeBaixoParaCima, vistaDaParada,
    type PaginaFachadaQueAcende,
} from '../utils/paginaDeVenda/fachadaQueAcende';
import type { FachadaDaVista } from '../utils/landingFachada';
import { paginaDeVendaPublicaBruta } from './fixtures/paginaDeVendaPublica';

const CANTOS = [{ x: 0.25, y: 0.2 }, { x: 0.75, y: 0.2 }, { x: 0.75, y: 0.65 }, { x: 0.25, y: 0.65 }];

/** Prédio fictício: andares 1–3, 2 por andar; linha 0 = 3º andar. */
const fachada = (celulas: (string | null)[][] = [['301', '302'], ['201', '202'], ['101', '102']]): FachadaDaVista => ({
    id: 'f1', tower_id: 't1', cantos: CANTOS, andar_de: 1, andar_ate: 3, colunas: 2, celulas,
});

const imagem = (url: string) => ({ url, path: null, url_celular: null, path_celular: null });

const completa = (): PaginaFachadaQueAcende => ({
    ...paginaVazia(),
    imagens: { noite: imagem('n.webp'), acesa: imagem('a.webp'), dia: null },
    largura: 3840, altura: 2160, fachadas: [fachada()], paradas: ['101'],
});

describe('catálogo de formatos', () => {
    it('lista a fachada que acende e acha pelo id', () => {
        expect(FORMATOS.map(f => f.id)).toContain('FACHADA_QUE_ACENDE');
        expect(formatoDoCatalogo('FACHADA_QUE_ACENDE')?.nome).toBe('Fachada que acende');
        expect(formatoDoCatalogo('OUTRO')).toBeNull();
    });
});

describe('paginaDeVendaDoEmpreendimento (leitura tolerante)', () => {
    it('formato desconhecido, nulo ou lista = null', () => {
        expect(paginaDeVendaDoEmpreendimento(null)).toBeNull();
        expect(paginaDeVendaDoEmpreendimento([])).toBeNull();
        expect(paginaDeVendaDoEmpreendimento({ formato: 'OUTRO' })).toBeNull();
    });

    it('jsonb torto: imagem sem url some, tamanho inválido vira null, fachada sem torre some', () => {
        const p = paginaDeVendaDoEmpreendimento({
            formato: 'FACHADA_QUE_ACENDE', publicada: 'sim', titulo: '  ',
            imagens: { noite: { url: ' n.webp ', path: 'org/x.webp' }, acesa: { path: 'só caminho' }, dia: 'texto' },
            largura: -3, altura: 'x',
            fachadas: [fachada(), { ...fachada(), tower_id: '' }],
        })!;
        expect(p.publicada).toBe(false);
        expect(p.titulo).toBeNull();
        expect(p.imagens.noite).toEqual({ url: 'n.webp', path: 'org/x.webp', url_celular: null, path_celular: null });
        expect(p.imagens.acesa).toBeNull();
        expect(p.imagens.dia).toBeNull();
        expect(p.largura).toBeNull();
        expect(p.altura).toBeNull();
        expect(p.fachadas).toHaveLength(1);
    });

    it('parada repetida ou fora da grade some; a ordem gravada fica', () => {
        const p = paginaDeVendaDoEmpreendimento({ formato: 'FACHADA_QUE_ACENDE', fachadas: [fachada()], paradas: ['202', 'x', '101', '202', 7] })!;
        expect(p.paradas).toEqual(['202', '101']);
    });
});

describe('motivoDaPagina', () => {
    it('completa = pode publicar', () => {
        expect(motivoDaPagina(completa())).toBeNull();
    });

    it('diz o primeiro que falta, na ordem do editor', () => {
        const p = completa();
        expect(motivoDaPagina({ ...p, imagens: { ...p.imagens, noite: null } })).toMatch(/apagados/);
        expect(motivoDaPagina({ ...p, imagens: { ...p.imagens, acesa: null } })).toMatch(/acesos/);
        expect(motivoDaPagina({ ...p, largura: null })).toMatch(/tamanho/);
        expect(motivoDaPagina({ ...p, fachadas: [] })).toMatch(/Marque a fachada/);
        expect(motivoDaPagina({ ...p, fachadas: [{ ...fachada(), cantos: CANTOS.slice(0, 3) }] })).toMatch(/4 cantos da fachada\./);
        expect(motivoDaPagina({ ...p, fachadas: [{ ...fachada(), cantos: [CANTOS[0], CANTOS[2], CANTOS[1], CANTOS[3]] }] })).toMatch(/se cruzam/);
        expect(motivoDaPagina({ ...p, fachadas: [fachada([[null, null], [null, null], [null, null]])], paradas: [] })).toMatch(/Nenhuma célula/);
        expect(motivoDaPagina({ ...p, paradas: [] })).toMatch(/ao menos um apartamento/);
    });

    it('com duas fachadas, numera a que falta', () => {
        const p = completa();
        expect(motivoDaPagina({ ...p, fachadas: [fachada(), { ...fachada(), id: 'f2', cantos: [] }] })).toMatch(/fachada 2\./);
    });
});

describe('paradas', () => {
    it('de baixo para cima, da esquerda para a direita', () => {
        expect(unidadesDeBaixoParaCima([fachada()])).toEqual(['101', '102', '201', '202', '301', '302']);
    });

    it('padrão: só as disponíveis, até 8 — num prédio de 16 andares × 4', () => {
        const celulas = Array.from({ length: 16 }, (_, l) => Array.from({ length: 4 }, (_, k) => `${16 - l}0${k + 1}`));
        const grande: FachadaDaVista = { ...fachada(), andar_de: 1, andar_ate: 16, colunas: 4, celulas };
        const disponiveis = new Set(['102', '104', '301', '1601', '502', '503', '701', '801', '901', '1001', '1101']);
        expect(paradasPadrao([grande], id => disponiveis.has(id))).toEqual(['102', '104', '301', '502', '503', '701', '801', '901']);
    });
});

describe('roteiro e estado da rolagem', () => {
    it('com dia: abre de dia, a noite cai, cada parada acende, e o fecho acende tudo', () => {
        const r = roteiro(6, true);
        expect(r.telas).toBeCloseTo(8.65, 5);
        const inicio = estadoNaRolagem(r, 0);
        expect(inicio).toMatchObject({ noite: 0, acesas: 0, ativa: -1, abertura: true, fecho: false, indicador: false });
        const meioDaNoite = estadoNaRolagem(r, 1.1 / r.telas);
        expect(meioDaNoite.noite).toBeCloseTo(0.5, 5);
        const primeira = estadoNaRolagem(r, (r.primeira + 0.01) / r.telas);
        expect(primeira).toMatchObject({ noite: 1, acesas: 1, ativa: 0, abertura: false, indicador: true });
        const ultima = estadoNaRolagem(r, (r.fechoDe - 0.01) / r.telas);
        expect(ultima).toMatchObject({ acesas: 6, ativa: 5, fecho: false });
        expect(estadoNaRolagem(r, 1)).toMatchObject({ acesas: 6, ativa: -1, fecho: true, indicador: false });
    });

    it('sem dia: abre já à noite e a primeira parada vem antes', () => {
        const r = roteiro(1, false);
        expect(estadoNaRolagem(r, 0).noite).toBe(1);
        expect(r.primeira).toBeLessThan(roteiro(1, true).primeira);
    });

    it('a seção cresce uma tela por parada; fração fora de 0–1 ou NaN fica no limite', () => {
        expect(roteiro(8, true).telas - roteiro(1, true).telas).toBeCloseTo(7, 5);
        const r = roteiro(2, true);
        expect(estadoNaRolagem(r, -1).abertura).toBe(true);
        expect(estadoNaRolagem(r, NaN).abertura).toBe(true);
        expect(estadoNaRolagem(r, 9).fecho).toBe(true);
    });
});

describe('câmera', () => {
    it('cabe na imagem e na proporção da tela', () => {
        const c = enquadrar({ cx: 0, cy: 0, w: 99999 }, 1920, 1080, 16 / 9);
        expect(c).toEqual({ w: 1920, cx: 960, cy: 540 });
    });

    it('no computador aproxima pouco e anda metade do caminho até a parada', () => {
        const c = vistaDaParada({ x: 900, y: 700 }, 1920, 1080, 16 / 9, false);
        expect(c.w).toBeCloseTo(1920 / 1.14, 5);
        expect(c.cx).toBeCloseTo(930, 5);
        // perto da borda, a câmera não sai da imagem
        expect(vistaDaParada({ x: 100, y: 700 }, 1920, 1080, 16 / 9, false).cx).toBeCloseTo(1920 / 1.14 / 2, 5);
    });

    it('no celular em pé aproxima mais', () => {
        const geral = vistaDaParada(null, 1920, 1080, 0.9, true);
        const perto = vistaDaParada({ x: 600, y: 700 }, 1920, 1080, 0.9, true);
        expect(perto.w).toBeLessThanOrEqual(geral.w);
        expect(perto.cx).toBeLessThan(geral.cx);
    });
});

describe('células em pixels e cartão', () => {
    it('a célula do 101 é a de baixo à esquerda, em pixels da imagem', () => {
        const m = celulasNaImagem([fachada()], 1920, 1080);
        const c = m.get('101')!;
        expect(c.andar).toBe(1);
        expect(c.caixa.x).toBeCloseTo(480, 5);
        expect(c.caixa.y).toBeCloseTo(540, 5);
        expect(c.caixa.w).toBeCloseTo(480, 5);
        expect(c.caixa.h).toBeCloseTo(162, 5);
        expect(m.size).toBe(6);
    });

    it('título e planta da unidade', () => {
        expect(tituloDaUnidade('101')).toBe('Apartamento 101');
        expect(tituloDaUnidade('Cobertura 1')).toBe('Cobertura 1');
        expect(rotuloDaSituacao({ nome: '102', situacao: 'vendida' })).toBe('Vendido');
        expect(rotuloDaSituacao({ nome: 'Cobertura 1', situacao: 'reservada' })).toBe('Reservada');
        const plantas = [{ tipologia_chave: 'tipo 3', imagem_url: 'p3.webp' }];
        expect(plantaDaUnidade({ tipologia: 'Tipo 3' }, plantas)).toBe('p3.webp');
        expect(plantaDaUnidade({ tipologia: 'Tipo 4' }, plantas)).toBeNull();
        expect(plantaDaUnidade({ tipologia: null }, plantas)).toBeNull();
    });
});

describe('paginaDeVendaPublica (F2: o que os links recebem)', () => {
  it('lê página, unidades e plantas; preço de quem não está disponível some', () => {
    const r = paginaDeVendaPublica(paginaDeVendaPublicaBruta());
    const pagina = r?.pagina;
    if (pagina?.formato !== 'FACHADA_QUE_ACENDE') throw new Error('formato errado');
    expect(pagina.paradas).toEqual(['u101']);
    expect(pagina.imagens.acesa?.url).toBe('https://x/acesa.webp');
    expect(r?.unidades.map(u => [u.nome, u.situacao, u.preco])).toEqual([['101', 'disponivel', 900000], ['102', 'vendida', null]]);
    expect(r?.plantas).toEqual([{ tipologia_chave: 'tipo 3', imagem_url: 'https://x/tipo3.webp' }]);
  });

  it('sem página, não publicada, sem as imagens da noite ou com situação estranha: tolera', () => {
    expect(paginaDeVendaPublica(null)).toBeNull();
    expect(paginaDeVendaPublica(paginaDeVendaPublicaBruta({ publicada: false }))).toBeNull();
    expect(paginaDeVendaPublica(paginaDeVendaPublicaBruta({ imagens: { noite: null, acesa: { url: 'a' } } }))).toBeNull();
    const r = paginaDeVendaPublica(paginaDeVendaPublicaBruta({ unidades: [{ id: 'u101', nome: '101', situacao: 'x', preco: 5 }, 'lixo'], plantas: 'lixo' }));
    expect(r?.unidades).toEqual([expect.objectContaining({ id: 'u101', situacao: 'indisponivel', preco: null, quartos: null })]);
    expect(r?.plantas).toEqual([]);
  });
});

