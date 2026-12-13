/**
 * SOL E VIZINHOS NO ESPELHO 3D (E4 de docs/planos/2026-12-02-espelho-publico-do-comprador.md): o formato gravado em
 * `empreendimentos.espelho_entorno`, a leitura que nunca derruba o portal, o sol de Campinas nas 3 datas de referência
 * com a frase por fachada, a passagem até a cena e a trava de texto da migration.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { entornoDaColuna, entornoDasTorres, entornoParaGravar, mesmoEntorno, solNoEspelho, textoDaHora, type EntornoDoEspelho } from '../utils/espelhoEntorno';
import { montarCenaDoEspelho, type TorreDoEspelho } from '../utils/espelhoDeVendas3d';
import { montarEspelhoDoInvestidor, type ObraDoEspelho } from '../utils/espelhoDoInvestidor';
import { posicaoSolar as daPlanta } from '../utils/blueprintInsolacao';
import { posicaoSolar } from '../utils/posicaoSolar';

const CAMPINAS = -22.9;
const QUADRADO = [{ x: 0, y: 0 }, { x: 10_000, y: 0 }, { x: 10_000, y: 10_000 }, { x: 0, y: 10_000 }];
const ENTORNO: EntornoDoEspelho = {
  versao: 1,
  latitude: CAMPINAS,
  norteDeg: 0,
  vizinhos: [{ rotulo: 'Lateral direita · 9 m', anel: [{ x: 11_000, y: 0 }, { x: 20_000, y: 0 }, { x: 20_000, y: 10_000 }, { x: 11_000, y: 10_000 }], alturaMm: 9000 }],
};

describe('formato gravado', () => {
  it('entornoParaGravar arredonda ao mm e descarta prisma sem chão ou sem altura', () => {
    const e = entornoParaGravar({
      latitude: -22.90512345678,
      norteDeg: 12.3456,
      prismas: [
        { rotulo: 'Fundos · 12 m', anel: [{ x: 0.4, y: 0.6 }, { x: 1000.2, y: 0 }, { x: 1000, y: 999.7 }], alturaMm: 12000.4 },
        { rotulo: 'linha', anel: [{ x: 0, y: 0 }, { x: 1, y: 1 }], alturaMm: 3000 },
        { rotulo: 'sem altura', anel: QUADRADO, alturaMm: 0 },
      ],
    });
    expect(e).toEqual({ versao: 1, latitude: -22.905123, norteDeg: 12.35, vizinhos: [{ rotulo: 'Fundos · 12 m', anel: [{ x: 0, y: 1 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }], alturaMm: 12000 }] });
  });

  it('entornoDaColuna: fora do formato = null (o portal segue sem o sol), e o vizinho torto sai sozinho', () => {
    expect(entornoDaColuna(null)).toBeNull();
    expect(entornoDaColuna([])).toBeNull();
    expect(entornoDaColuna({ ...ENTORNO, versao: 2 })).toBeNull();
    expect(entornoDaColuna({ ...ENTORNO, latitude: 95 })).toBeNull();
    expect(entornoDaColuna({ ...ENTORNO, latitude: '-22' })).toBeNull();
    expect(entornoDaColuna({ ...ENTORNO, norteDeg: null })).toBeNull();
    const torto = entornoDaColuna({ ...ENTORNO, vizinhos: [...ENTORNO.vizinhos, { anel: [{ x: 'a', y: 0 }], alturaMm: 3 }, { anel: QUADRADO, alturaMm: -1 }] });
    expect(torto?.vizinhos).toHaveLength(1);
    expect(entornoDaColuna({ ...ENTORNO, vizinhos: 'x' })?.vizinhos).toEqual([]);
  });

  it('atribuição (créditos do mapa): grava quando vem, some quando é vazia, e volta do banco', () => {
    const base = { latitude: -22.9, norteDeg: 0, prismas: ENTORNO.vizinhos };
    expect(entornoParaGravar(base)).not.toHaveProperty('atribuicao');
    expect(entornoParaGravar({ ...base, atribuicao: null })).not.toHaveProperty('atribuicao');
    const com = entornoParaGravar({ ...base, atribuicao: '© Overture Maps Foundation' });
    expect(com.atribuicao).toBe('© Overture Maps Foundation');
    expect(entornoDaColuna(JSON.parse(JSON.stringify(com)))?.atribuicao).toBe('© Overture Maps Foundation');
    expect(entornoDaColuna({ ...ENTORNO, atribuicao: '' })).not.toHaveProperty('atribuicao');
    expect(entornoDaColuna({ ...ENTORNO, atribuicao: 7 })).not.toHaveProperty('atribuicao');
    expect(mesmoEntorno(com, entornoParaGravar(base))).toBe(false);
  });

  it('mesmoEntorno: igual depois de ir e voltar do banco; outra altura = mudou', () => {
    expect(mesmoEntorno(ENTORNO, JSON.parse(JSON.stringify(ENTORNO)))).toBe(true);
    expect(mesmoEntorno(ENTORNO, { ...ENTORNO, vizinhos: [{ ...ENTORNO.vizinhos[0], alturaMm: 12_000 }] })).toBe(false);
    expect(mesmoEntorno(ENTORNO, null)).toBe(false);
    expect(mesmoEntorno(null, undefined)).toBe(true);
  });

  it('entornoDasTorres: o primeiro válido das linhas de torre', () => {
    expect(entornoDasTorres([{ espelho_entorno: null }, { espelho_entorno: ENTORNO }])).toEqual(ENTORNO);
    expect(entornoDasTorres([{}])).toBeNull();
    expect(entornoDasTorres(undefined)).toBeNull();
  });
});

describe('o sol de Campinas (−22,9°) nas 3 datas de referência', () => {
  // A frente do lote para a rua ao sul (−y do desenho); norte = +y.
  const FRENTE_AO_SUL = { x: 0, y: -1 };

  it('a conta é a mesma da Planta (o módulo leve só mudou de lugar)', () => {
    expect(posicaoSolar(CAMPINAS, 172, 9)).toEqual(daPlanta(CAMPINAS, 172, 9));
  });

  it('21/06 ao meio-dia: sol ao norte, ~44° — bate nos fundos (lado norte), o resto na sombra', () => {
    const s = solNoEspelho(ENTORNO, 'INVERNO', 12, FRENTE_AO_SUL);
    expect(s.posicao.alturaGraus).toBeGreaterThan(42);
    expect(s.posicao.alturaGraus).toBeLessThan(46);
    expect(s.frase).toBe('21/06 às 12h: sol vindo do norte, 44° acima do horizonte. Bate sol nos fundos; frente, lateral direita e lateral esquerda na sombra.');
    // Cena do three: x = x do desenho, y = para cima, z = −y do desenho (o norte fica em −z).
    const [x, y, z] = s.direcaoNaCena!;
    expect(x).toBeCloseTo(0, 5);
    expect(y).toBeGreaterThan(0);
    expect(z).toBeLessThan(0);
  });

  it('21/06 às 9h: sol de nordeste — fundos e lateral direita (leste, para quem olha da rua ao sul)', () => {
    const s = solNoEspelho(ENTORNO, 'INVERNO', 9, FRENTE_AO_SUL);
    expect(s.frase).toMatch(/^21\/06 às 9h: sol vindo do nordeste, \d+° acima do horizonte\. Bate sol nos fundos e na lateral direita; frente e lateral esquerda na sombra\.$/);
  });

  it('sem a frente do lote, a frase fala em fachadas por ponto cardeal; o norte girado gira as fachadas', () => {
    expect(solNoEspelho(ENTORNO, 'INVERNO', 9).frase).toMatch(/Bate sol na fachada norte e na fachada leste; fachada sul e fachada oeste na sombra\.$/);
    // Norte do desenho girado 90°: o norte aponta para +x. A frente ao sul do desenho (−y) agora é o oeste.
    const girado = solNoEspelho({ ...ENTORNO, norteDeg: 90 }, 'INVERNO', 12, FRENTE_AO_SUL);
    expect(girado.frase).toMatch(/Bate sol na lateral (direita|esquerda);/);
    const [x, , z] = girado.direcaoNaCena!;
    expect(x).toBeGreaterThan(0);
    expect(z).toBeCloseTo(0, 5);
  });

  it('21/03 ao meio-dia: ~67° ao norte; 21/12 ao meio-dia: quase a pino', () => {
    const eq = solNoEspelho(ENTORNO, 'EQUINOCIO', 12, FRENTE_AO_SUL);
    expect(eq.posicao.alturaGraus).toBeGreaterThan(65);
    expect(eq.posicao.alturaGraus).toBeLessThan(69);
    expect(eq.frase).toContain('Bate sol nos fundos');
    const verao = solNoEspelho(ENTORNO, 'VERAO', 12, FRENTE_AO_SUL);
    expect(verao.posicao.alturaGraus).toBeGreaterThan(88);
    expect(verao.frase).toContain('sol quase a pino');
  });

  it('21/12 às 16h: sol de sudoeste/oeste — a frente (sul) pega sol à tarde no verão', () => {
    const s = solNoEspelho(ENTORNO, 'VERAO', 16, FRENTE_AO_SUL);
    expect(s.frase).toMatch(/sol vindo do (sudoeste|oeste)/);
    expect(s.frase).toContain('lateral esquerda');
  });

  it('antes do nascer: sem direção, e a frase diz', () => {
    const s = solNoEspelho(ENTORNO, 'INVERNO', 6, FRENTE_AO_SUL);
    expect(s.direcaoNaCena).toBeNull();
    expect(s.frase).toBe('21/06 às 6h: o sol está abaixo do horizonte.');
  });

  it('hora no texto', () => {
    expect(textoDaHora(9)).toBe('9h');
    expect(textoDaHora(14.5)).toBe('14h30');
  });
});

describe('o entorno até a cena', () => {
  const andar = (n: number) => [1, 2].map((k) => ({ id: `${n}${k}`, name: `${n}0${k}`, floor: n, floor_tipo: null, private_area: 50, status: 'DISPONIVEL' as never, sort_order: k }));
  const TORRE: TorreDoEspelho = { id: 'A', name: 'Torre A', sort_order: 0, units: [...andar(1), ...andar(2)] };

  it('com torre da Planta: a cena leva o entorno e a frente do lote da torre', () => {
    const cena = montarCenaDoEspelho({ torres: [{ ...TORRE, contorno: { anel: QUADRADO, frenteParaFora: { x: 0, y: -1 }, rotacaoNorteDeg: 0 } }], entorno: ENTORNO });
    expect(cena.entorno).toEqual({ ...ENTORNO, frenteParaFora: { x: 0, y: -1 } });
  });

  it('só torre esquemática: sem entorno (o entorno está no referencial do desenho, que ela não tem)', () => {
    expect(montarCenaDoEspelho({ torres: [TORRE], entorno: ENTORNO }).entorno).toBeNull();
    expect(montarCenaDoEspelho({ torres: [{ ...TORRE, contorno: { anel: QUADRADO } }] }).entorno).toBeNull();
  });

  it('Portal do Investidor: a chave `espelho_entorno` da torre chega à cena', () => {
    const obra: ObraDoEspelho = {
      project_id: 'p1', project_name: 'Garden', vgv_vendido: 0,
      torres: [{
        id: 't1', name: 'Torre A', sort_order: 0, floors_count: 2, units_per_floor: 2, pe_direito_padrao_m: 3, elevacao_terreo_m: null,
        ordem_das_unidades_na_planta: 'POSICAO', blueprint_quadra_uid: null, distancias_entre_torres: null, floors: [],
        contorno_na_planta: QUADRADO, contorno_frente: { x: 0, y: -1 }, contorno_norte_deg: 0,
        espelho_entorno: ENTORNO,
        units: [1, 2].map((n) => ({ id: `u${n}`, name: `${n}01`, floor: n, floor_tipo: null, typology: null, private_area: 80, bedrooms: null, bathrooms: null, parking_spaces: null, position_type: null, sun_orientation: null, sort_order: 0, vaga_na_planta: null, is_vendavel: true, price: null, status: 'available' })),
      }],
    } as ObraDoEspelho;
    expect(montarEspelhoDoInvestidor(obra).cena.entorno?.vizinhos).toHaveLength(1);
  });
});

describe('migration do entorno (trava de texto)', () => {
  const sql = readFileSync(path.join(process.cwd(), 'supabase/migrations/aplicar_20271204230500_espelho_entorno.sql'), 'utf8');
  const corpo = (nome: string) => {
    const i = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
    return sql.slice(i, sql.indexOf('REVOKE ALL ON FUNCTION', i));
  };

  it('a coluna é geometria com formato conferido no banco', () => {
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS espelho_entorno jsonb');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS espelho_entorno_em timestamptz');
    expect(sql).toMatch(/empreendimentos_espelho_entorno_check CHECK[\s\S]*'latitude'[\s\S]*'norteDeg'[\s\S]*'vizinhos'/);
  });

  it('as duas funções do espelho entregam a chave em cada torre, sem perder o filtro do decorado publicado', () => {
    expect(corpo('fn_broker_portal_get_espelho')).toContain("'espelho_entorno', e.espelho_entorno");
    expect(corpo('fn_espelho_de_vendas_das_obras')).toContain("'espelho_entorno', t.espelho_entorno");
    expect(corpo('fn_broker_portal_get_espelho')).toContain('WHERE dc.publicado');
    expect(corpo('fn_espelho_de_vendas_das_obras')).toContain('WHERE dc.publicado');
  });

  it('a ACL de hoje, repetida: get_espelho para o link (anon); das_obras só service_role', () => {
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.fn_broker_portal_get_espelho(text) FROM PUBLIC;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.fn_broker_portal_get_espelho(text) TO anon, authenticated, service_role;');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.fn_espelho_de_vendas_das_obras(uuid, uuid[]) FROM PUBLIC, anon, authenticated;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.fn_espelho_de_vendas_das_obras(uuid, uuid[]) TO service_role;');
    expect(sql).not.toMatch(/CREATE POLICY/i);
  });
});
