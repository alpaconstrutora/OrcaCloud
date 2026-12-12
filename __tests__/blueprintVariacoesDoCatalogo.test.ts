/**
 * VARIAÇÕES DOS MODELOS DE MÓVEL, LOUÇA E ESCADA (frente 3c, 11/12/2026). Como na esquadria (3b): o modelo "Vaso R"
 * agrupa variações "Vaso R · 40", "Vaso R · 45"… O COMUM (tipo, item, cota, ponto) vale para todas; as medidas são de
 * cada variação. Cada variação é uma linha de `blueprint_element_types` com o `grupo`.
 */
import { describe, expect, it } from 'vitest';
import {
  propriedadesDasVariacoes,
  validarGrupoDoCatalogo,
  variacoesDoGrupoDoCatalogo,
  type ComumDaEscada,
  type ComumDoComponente,
  type VariacaoDoCatalogo,
} from '../utils/blueprintVariacoesDoCatalogo';
import type { TipoDoCatalogo } from '../utils/blueprintCatalogoDeTipos';
import type { PropriedadesDeComponente, PropriedadesDeEscada } from '../utils/blueprintTipos';

const comum: ComumDoComponente = { tipoId: 'VASO', familiaDoComponente: 'LOUCA', itemCode: '86888', descricao: 'Bacia', cotaMm: 0 };
const variacoes: VariacaoDoCatalogo[] = [
  { id: 'a', nome: 'Vaso R · 40', larguraMm: 400, profundidadeMm: 650, alturaMm: 400 },
  { id: null, nome: 'Vaso R · 45', larguraMm: 450, profundidadeMm: 680, alturaMm: 400 },
];

function tipo(id: string, familia: TipoDoCatalogo['familia'], nome: string, propriedades: TipoDoCatalogo['propriedades']): TipoDoCatalogo {
  return { id, organizationId: 'org', familia, nome, propriedades, active: true };
}

describe('variações do modelo do catálogo', () => {
  it('o comum vale para todas; as medidas são de cada variação', () => {
    const linhas = propriedadesDasVariacoes('COMPONENTE', ' Vaso R ', { ...comum, itemCode: '99999' }, variacoes);
    expect(linhas.map((l) => l.id)).toEqual(['a', null]);
    const [a, b] = linhas.map((l) => l.propriedades as PropriedadesDeComponente);
    expect(a).toMatchObject({ familia: 'COMPONENTE', tipoId: 'VASO', itemCode: '99999', grupo: 'Vaso R', larguraMm: 400, profundidadeMm: 650 });
    expect(b).toMatchObject({ itemCode: '99999', grupo: 'Vaso R', larguraMm: 450, profundidadeMm: 680 });
    expect('cotaMm' in a).toBe(false); // cota 0 = o modelo não declara
  });

  it('escada: tipo e espelho comuns; a largura de cada variação', () => {
    const c: ComumDaEscada = { tipo: 'ESCADA', alvoEspelhoMm: 175 };
    const [l] = propriedadesDasVariacoes('ESCADA', 'E1', c, [{ id: null, nome: 'E1 · 120', larguraMm: 1200 }]);
    expect(l.propriedades as PropriedadesDeEscada).toEqual({ familia: 'ESCADA', tipo: 'ESCADA', alvoEspelhoMm: 175, larguraMm: 1200, grupo: 'E1' });
  });

  it('acha as variações do grupo, pela largura; o modelo antigo sem grupo não entra', () => {
    const base = { familia: 'COMPONENTE' as const, tipoId: 'VASO' as const, familiaDoComponente: 'LOUCA' as const, profundidadeMm: 650, alturaMm: 400 };
    const tipos = [
      tipo('1', 'COMPONENTE', 'Vaso R · 45', { ...base, larguraMm: 450, grupo: 'Vaso R' }),
      tipo('2', 'COMPONENTE', 'Vaso R · 40', { ...base, larguraMm: 400, grupo: 'Vaso R' }),
      tipo('3', 'COMPONENTE', 'Vaso R', { ...base, larguraMm: 400 }),
      tipo('4', 'ESCADA', 'Vaso R · 1', { familia: 'ESCADA', tipo: 'ESCADA', larguraMm: 1200, alvoEspelhoMm: 175, grupo: 'Vaso R' }),
    ];
    expect(variacoesDoGrupoDoCatalogo(tipos, 'COMPONENTE', 'Vaso R').map((t) => t.id)).toEqual(['2', '1']);
  });
});

describe('validarGrupoDoCatalogo', () => {
  const outros = [
    tipo('x', 'COMPONENTE', 'Vaso R · 45', { familia: 'COMPONENTE', tipoId: 'VASO', familiaDoComponente: 'LOUCA', larguraMm: 450, profundidadeMm: 650, alturaMm: 400 }),
    tipo('y', 'ESCADA', 'Vaso R · 40', { familia: 'ESCADA', tipo: 'ESCADA', larguraMm: 1200, alvoEspelhoMm: 175 }),
  ];

  it('válido: null; o mesmo nome em OUTRA família é aceito', () => {
    expect(validarGrupoDoCatalogo('COMPONENTE', 'Vaso R', comum, [variacoes[0]], outros)).toBeNull();
  });

  it('nome repetido com outro modelo da família → motivo', () => {
    expect(validarGrupoDoCatalogo('COMPONENTE', 'Vaso R', comum, variacoes, outros)).toMatch(/Já existe/);
  });

  it('o nome de uma variação já gravada (pelo id) não conta como repetido', () => {
    expect(validarGrupoDoCatalogo('COMPONENTE', 'Vaso R', comum, [{ ...variacoes[1], id: 'x' }], outros)).toBeNull();
  });

  it('pequenos adiados: variação gravada que esta gravação exclui não bloqueia recriar o mesmo nome', () => {
    // A variação 'x' (gravada) foi removida no editor e uma nova, sem id, ganhou o nome dela: o Gravar exclui antes de criar.
    expect(validarGrupoDoCatalogo('COMPONENTE', 'Vaso R', comum, [variacoes[1]], outros, ['x'])).toBeNull();
    expect(validarGrupoDoCatalogo('COMPONENTE', 'Vaso R', comum, [variacoes[1]], outros)).toMatch(/Já existe/);
  });

  it('motivos: grupo vazio, sem variação, nome vazio, medida fora', () => {
    expect(validarGrupoDoCatalogo('COMPONENTE', ' ', comum, variacoes, [])).toMatch(/nome ao modelo/);
    expect(validarGrupoDoCatalogo('COMPONENTE', 'Vaso R', comum, [], [])).toMatch(/pelo menos uma variação/);
    expect(validarGrupoDoCatalogo('COMPONENTE', 'Vaso R', comum, [{ ...variacoes[0], nome: ' ' }], [])).toMatch(/nome a cada variação/);
    expect(validarGrupoDoCatalogo('COMPONENTE', 'Vaso R', comum, [{ ...variacoes[0], larguraMm: 50 }], [])).toMatch(/largura entre 10 e 1000 cm/);
    expect(validarGrupoDoCatalogo('COMPONENTE', 'Vaso R', comum, [{ ...variacoes[0], alturaMm: 20000 }], [])).toMatch(/altura/);
  });

  it('escada: largura 600–3000 e espelho 150–200', () => {
    const v = [{ id: null, nome: 'E1 · 120', larguraMm: 1200 }];
    expect(validarGrupoDoCatalogo('ESCADA', 'E1', { tipo: 'ESCADA', alvoEspelhoMm: 175 }, v, [])).toBeNull();
    expect(validarGrupoDoCatalogo('ESCADA', 'E1', { tipo: 'ESCADA', alvoEspelhoMm: 175 }, [{ ...v[0], larguraMm: 500 }], [])).toMatch(/largura entre 60 e 300 cm/);
    expect(validarGrupoDoCatalogo('ESCADA', 'E1', { tipo: 'ESCADA', alvoEspelhoMm: 220 }, v, [])).toMatch(/[Ee]spelho/);
  });

  it('ponto declarado fora do Outro → motivo', () => {
    expect(validarGrupoDoCatalogo('COMPONENTE', 'Vaso R', { ...comum, ligaAoPonto: 'CHUVEIRO' }, [variacoes[0]], [])).toMatch(/Outro/);
    expect(validarGrupoDoCatalogo('COMPONENTE', 'Banheira', { ...comum, tipoId: 'OUTRO', familiaDoComponente: 'MOBILIARIO', ligaAoPonto: 'CHUVEIRO' }, [{ ...variacoes[0], nome: 'Banheira 170' }], [])).toBeNull();
  });
});
