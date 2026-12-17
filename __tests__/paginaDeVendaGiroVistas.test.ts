/**
 * Página de venda — "Prédio que gira", vistas fixas (docs/planos/2026-12-17-predio-que-gira.md, P1): leitura tolerante,
 * motivo de publicar, para que vista girar ao escolher na lista, e o que vale para os dois formatos (pagina.ts).
 */
import { describe, expect, it } from 'vitest';
import type { FachadaDaVista } from '../utils/landingFachada';
import {
    idsDasVistas, motivoDaPaginaGiroVistas, paginaGiroVistasDoBruto, paginaGiroVistasVazia, vistaQueMostra, type VistaDoGiro,
} from '../utils/paginaDeVenda/giroVistas';
import {
    idsDaPaginaDeVenda, imagensDaPaginaDeVenda, lerPaginaDeVenda, motivoDaPaginaDeVenda, paginaDeVendaPublica, paginaVaziaDoFormato,
} from '../utils/paginaDeVenda/pagina';
import { FORMATOS } from '../utils/paginaDeVenda/formatos';
import { paginaDeVendaPublicaBruta } from './fixtures/paginaDeVendaPublica';

const fachada = (celulas: (string | null)[][], cantos = [{ x: 0.2, y: 0.2 }, { x: 0.6, y: 0.2 }, { x: 0.6, y: 0.8 }, { x: 0.2, y: 0.8 }]): FachadaDaVista => ({
  id: 'f', tower_id: 't1', cantos, andar_de: 1, andar_ate: celulas.length, colunas: celulas[0].length, celulas,
});
const img = (n: number) => ({ url: `https://x/${n}.webp`, path: `o/e/${n}.webp`, url_celular: `https://x/${n}-m.webp`, path_celular: `o/e/${n}-m.webp` });
const vista = (n: number, fachadas: FachadaDaVista[], extra: Partial<VistaDoGiro> = {}): VistaDoGiro => ({
  id: `v${n}`, nome: null, imagem: img(n), largura: 1000, altura: 1000, fachadas, ...extra,
});

describe('catálogo', () => {
  it('tem os dois formatos, cada um com a sua página vazia', () => {
    expect(FORMATOS.map(f => f.id)).toEqual(['FACHADA_QUE_ACENDE', 'GIRO_VISTAS']);
    expect(paginaVaziaDoFormato('GIRO_VISTAS')).toEqual(paginaGiroVistasVazia());
    expect(paginaVaziaDoFormato('FACHADA_QUE_ACENDE').formato).toBe('FACHADA_QUE_ACENDE');
  });
});

describe('paginaGiroVistasDoBruto (leitura tolerante)', () => {
  it('formato errado = null; vista sem imagem some; nome vazio vira null; no máximo 8 vistas', () => {
    expect(paginaGiroVistasDoBruto({ formato: 'FACHADA_QUE_ACENDE' })).toBeNull();
    expect(paginaGiroVistasDoBruto('x')).toBeNull();
    const p = paginaGiroVistasDoBruto({
      formato: 'GIRO_VISTAS', publicada: true, titulo: '  ',
      vistas: [
        { id: 'a', nome: ' Frente ', imagem: img(1), largura: 3840, altura: 2160, fachadas: [fachada([['u1']]), { sem: 'torre' }] },
        { id: 'b', imagem: null },
        'lixo',
        ...Array.from({ length: 10 }, (_, i) => ({ id: `z${i}`, imagem: img(i), nome: '' })),
      ],
    })!;
    expect(p.publicada).toBe(true);
    expect(p.titulo).toBeNull();
    expect(p.vistas).toHaveLength(8);
    expect(p.vistas[0]).toMatchObject({ id: 'a', nome: 'Frente', largura: 3840, altura: 2160 });
    expect(p.vistas[0].fachadas).toHaveLength(1);
    expect(p.vistas[1]).toMatchObject({ id: 'z0', nome: null, largura: null, fachadas: [] });
  });

  it('lerPaginaDeVenda escolhe pelo formato', () => {
    expect(lerPaginaDeVenda({ formato: 'GIRO_VISTAS', vistas: [] })?.formato).toBe('GIRO_VISTAS');
    expect(lerPaginaDeVenda({ formato: 'FACHADA_QUE_ACENDE' })?.formato).toBe('FACHADA_QUE_ACENDE');
    expect(lerPaginaDeVenda({ formato: 'GIRO_3D' })).toBeNull();
  });
});

describe('motivoDaPaginaGiroVistas', () => {
  const pronta = () => ({ ...paginaGiroVistasVazia(), vistas: [vista(1, [fachada([['u1', 'u2']])]), vista(2, [fachada([['u2', 'u3']])])] });

  it('pede 2 vistas, tamanho gravado, fachada em cada vista e cantos válidos', () => {
    expect(motivoDaPaginaGiroVistas(paginaGiroVistasVazia())).toBe('Envie ao menos 2 imagens do prédio, de ângulos diferentes (faltam 2).');
    expect(motivoDaPaginaGiroVistas({ ...pronta(), vistas: [pronta().vistas[0]] })).toMatch(/\(falta 1\)/);
    expect(motivoDaPaginaGiroVistas(pronta())).toBeNull();
    const semTamanho = pronta(); semTamanho.vistas[1] = { ...semTamanho.vistas[1], largura: null };
    expect(motivoDaPaginaGiroVistas(semTamanho)).toBe('Envie de novo a imagem da vista "Vista 2": o tamanho dela não ficou gravado.');
    const semFachada = pronta(); semFachada.vistas[0] = { ...semFachada.vistas[0], nome: 'Frente', fachadas: [] };
    expect(motivoDaPaginaGiroVistas(semFachada)).toBe('Marque a fachada da vista "Frente": a torre, os andares e os apartamentos por andar.');
    const tresCantos = pronta(); tresCantos.vistas[1] = { ...tresCantos.vistas[1], fachadas: [{ ...fachada([['u1']]), cantos: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] }] };
    expect(motivoDaPaginaGiroVistas(tresCantos)).toBe('Clique os 4 cantos da fachada 1 da vista "Vista 2".');
    const vazia = pronta(); vazia.vistas = vazia.vistas.map(v => ({ ...v, fachadas: [fachada([[null]])] }));
    expect(motivoDaPaginaGiroVistas(vazia)).toBe('Nenhuma célula das fachadas tem unidade.');
    expect(motivoDaPaginaDeVenda(pronta())).toBeNull();
  });

  it('as unidades e as imagens da página juntam todas as vistas', () => {
    expect([...idsDasVistas(pronta().vistas)].sort()).toEqual(['u1', 'u2', 'u3']);
    expect([...idsDaPaginaDeVenda(pronta())].sort()).toEqual(['u1', 'u2', 'u3']);
    expect(imagensDaPaginaDeVenda(pronta()).map(i => i.path)).toEqual(['o/e/1.webp', 'o/e/2.webp']);
    expect(imagensDaPaginaDeVenda(null)).toEqual([]);
  });
});

describe('vistaQueMostra', () => {
  // u2 aparece nas duas: pequena na vista 0 (fachada estreita), grande na vista 2.
  const estreita = [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.1 }, { x: 0.2, y: 0.2 }, { x: 0.1, y: 0.2 }];
  const vistas = [vista(1, [fachada([['u1', 'u2']], estreita)]), vista(2, [fachada([['u3']])]), vista(3, [fachada([['u2']])])];

  it('fica na vista de agora se a unidade aparece nela; senão vai para onde ela aparece maior', () => {
    expect(vistaQueMostra(vistas, 'u2', 0)).toBe(0);
    expect(vistaQueMostra(vistas, 'u2', 1)).toBe(2);
    expect(vistaQueMostra(vistas, 'u3', 0)).toBe(1);
    expect(vistaQueMostra(vistas, 'nenhuma', 1)).toBeNull();
  });
});

describe('paginaDeVendaPublica com GIRO_VISTAS', () => {
  it('lê as vistas e as unidades; sem vista nenhuma, a página segue sem a cena', () => {
    const bruto = (vistas: unknown[]) => paginaDeVendaPublicaBruta({ formato: 'GIRO_VISTAS', imagens: undefined, fachadas: undefined, paradas: undefined, vistas });
    const r = paginaDeVendaPublica(bruto([{ id: 'v1', nome: 'Frente', imagem: { url: 'https://x/1.webp', url_celular: null }, largura: 1000, altura: 800, fachadas: [fachada([['u101', 'u102']])] }]));
    expect(r?.pagina.formato).toBe('GIRO_VISTAS');
    if (r?.pagina.formato !== 'GIRO_VISTAS') return;
    expect(r.pagina.vistas[0]).toMatchObject({ id: 'v1', nome: 'Frente', imagem: { url: 'https://x/1.webp', path: null } });
    expect(r.unidades.map(u => [u.id, u.preco])).toEqual([['u101', 900000], ['u102', null]]);
    expect(paginaDeVendaPublica(bruto([]))).toBeNull();
  });
});
