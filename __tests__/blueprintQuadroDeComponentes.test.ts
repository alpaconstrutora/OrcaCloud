/**
 * QUADRO DE COMPONENTES (08/12/2026, Analisar › Quantitativos: *"incluir todos os componentes por exemplo (janelas,
 * portas, varandas etc). Listar todos os detalhes de cada componente (quantidade, tipo, modelo, medidas etc)"*).
 *
 * Uma linha por TIPO igual, com quantidade, modelo, medidas e onde está. Só o que é NOVO (o que se compra) — o
 * existente e o demolido seguem no Resumo.
 */
import { describe, expect, it } from 'vitest';
import {
  POLITICA_PADRAO,
  applyBatch,
  applyCommand,
  computeQuantities,
  emptyModel,
  point,
  type BlueprintModel,
  type Command,
  type ConfiguracaoDaEsquadria,
} from '../utils/blueprintKernel';
import { dentroDoAmbiente } from '../utils/blueprintUnidades';
import { quadroDeComponentes, type LinhaDoQuadroDeComponentes } from '../utils/blueprintQuadroDeComponentes';
import { abasDoQuantitativo } from '../utils/blueprintPlanilha';
import { FICHA_DO_USO } from '../utils/blueprintPrograma';

const DUAS_DE_CORRER: ConfiguracaoDaEsquadria = { folhas: [{ mecanismo: 'CORRER', larguraPct: 50 }, { mecanismo: 'CORRER', larguraPct: 50 }] };

/**
 * Sala 4,00 × 3,00 m (paredes de 15) e, à direita, a Varanda 2,00 × 3,00 m fechada por guarda-corpo de vidro.
 * Na parede de cima, três J1 iguais — duas com peitoril 110 e uma com 90. Na de baixo, um vão livre; na da esquerda,
 * duas portas de 80 (uma EXISTENTE); entre a sala e a varanda, uma porta de correr.
 */
function casa(): BlueprintModel {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  m = applyCommand(m, { type: 'AddLevel', name: 'Superior', elevationMm: 2800, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
  const [baixo, direita, cima, esquerda] = m.walls.map((x) => x.id);
  const j1 = (offsetMm: number, sillMm: number): Command => ({ type: 'AddOpening', wallId: cima, kind: 'window', offsetMm, widthMm: 1200, heightMm: 1000, sillMm, esquadria: { nome: 'J1', itemCode: 'JAN-AL-120', descricao: 'Janela de alumínio' }, configuracao: DUAS_DE_CORRER });
  m = applyBatch(m, [
    j1(100, 1100),
    j1(1400, 1100),
    j1(2700, 900),
    { type: 'AddOpening', wallId: baixo, kind: 'passage', offsetMm: 1500, widthMm: 900, heightMm: 2100, sillMm: 0 },
    { type: 'AddOpening', wallId: esquerda, kind: 'door', offsetMm: 300, widthMm: 800, heightMm: 2100, sillMm: 0 },
    { type: 'AddOpening', wallId: esquerda, kind: 'door', offsetMm: 1800, widthMm: 800, heightMm: 2100, sillMm: 0 },
    { type: 'AddOpening', wallId: direita, kind: 'sliding', offsetMm: 700, widthMm: 1600, heightMm: 2100, sillMm: 0 },
    { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [point(4000, 0), point(6000, 0), point(6000, 3000), point(4000, 3000)], material: 'VIDRO', alturaMm: 1100 },
    { type: 'AddGuardaCorpo', levelId: t, tipo: 'CORRIMAO', pontos: [point(9000, 0), point(9000, 2000)], material: 'INOX', alturaMm: 900 },
    { type: 'AddConjunto', levelId: t, tipoId: 'CONJUNTO_BANHEIRO', at: point(2000, 1500) },
    { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(800, 800) },
    { type: 'AddVaga', levelId: t, at: point(20000, 20000), tipo: 'PCD', numero: '1' },
    { type: 'AddMuro', levelId: t, pontos: [point(0, -3000), point(10000, -3000)], tipo: 'ALVENARIA', alturaMm: 1800, espessuraMm: 150, portoes: [{ tipo: 'PEDESTRE', offsetMm: 1000, larguraMm: 1000 }] },
    { type: 'AddEscada', levelId: t, pontos: [point(12000, 0), point(12000, 5000)], larguraMm: 1200 },
  ]).model;
  const existente = m.openings.find((o) => o.wallId === esquerda && o.offsetMm === 1800)!;
  m = applyCommand(m, { type: 'SetFase', ids: [existente.id], fase: 'EXISTENTE' }).model;
  const sala = m.spaces.find((s) => dentroDoAmbiente(s, point(2000, 1500)))!;
  const varanda = m.spaces.find((s) => dentroDoAmbiente(s, point(5000, 1500)))!;
  m = applyCommand(m, { type: 'NameSpace', spaceId: sala.id, name: 'Sala' }).model;
  m = applyCommand(m, { type: 'NameSpace', spaceId: varanda.id, name: 'Varanda', uso: 'VARANDA' }).model;
  return m;
}

const quadro = (m: BlueprintModel) => quadroDeComponentes(m, computeQuantities(m, POLITICA_PADRAO));
const doGrupo = (q: LinhaDoQuadroDeComponentes[], grupo: LinhaDoQuadroDeComponentes['grupo']) => q.filter((l) => l.grupo === grupo);

describe('quadroDeComponentes', () => {
  it('janelas iguais numa linha só: quantidade, modelo, medidas com a faixa de peitoril, área total e onde', () => {
    const q = quadro(casa());
    const [j1, ...resto] = doGrupo(q, 'Janelas');
    expect(resto).toHaveLength(0);
    expect(j1).toMatchObject({ tipo: 'J1', quantidade: 3, total: '3,60 m²', onde: 'Térreo: Sala' });
    expect(j1.medidas).toBe('120 × 100 cm · peitoril 90–110 cm');
    expect(j1.modelo).toContain('2 folhas: de correr · de correr');
    expect(j1.modelo).toContain('JAN-AL-120');
    expect(j1.modelo).toContain('Janela de alumínio');
    expect(j1.ids).toHaveLength(3);
  });

  it('porta de correr, vão livre e porta em grupos próprios; a porta EXISTENTE não entra', () => {
    const q = quadro(casa());
    const [correr] = doGrupo(q, 'Portas de correr');
    expect(correr).toMatchObject({ quantidade: 1, medidas: '160 × 210 cm' });
    expect(correr.onde).toMatch(/Sala/);
    expect(correr.onde).toMatch(/Varanda/);
    expect(doGrupo(q, 'Vãos livres')).toEqual([expect.objectContaining({ tipo: 'Vão livre', quantidade: 1, medidas: '90 × 210 cm' })]);
    expect(doGrupo(q, 'Portas')).toEqual([expect.objectContaining({ quantidade: 1, medidas: '80 × 210 cm' })]);
  });

  it('varanda: a área, o perímetro e o guarda-corpo que a fecha', () => {
    const [v, ...resto] = doGrupo(quadro(casa()), 'Varandas');
    expect(resto).toHaveLength(0);
    expect(v).toMatchObject({ tipo: 'Varanda', quantidade: 1, onde: 'Térreo' });
    expect(v.medidas).toMatch(/^piso \d+,\d{2} m² · perímetro \d+,\d{2} m$/);
    expect(v.modelo).toBe('Guarda-corpo · Vidro · h 110 cm · 7,00 m');
  });

  it('guarda-corpo e corrimão em grupos próprios, com material, altura, espessura e o comprimento somado', () => {
    const q = quadro(casa());
    expect(doGrupo(q, 'Guarda-corpos')).toEqual([expect.objectContaining({ tipo: 'Vidro', quantidade: 1, medidas: 'h 110 cm · esp. 5 cm', total: '7,00 m' })]);
    expect(doGrupo(q, 'Corrimãos')).toEqual([expect.objectContaining({ tipo: 'Aço inox', quantidade: 1, medidas: 'h 90 cm · esp. 5 cm', total: '2,00 m' })]);
  });

  it('móveis e louças: o conjunto conta pelos filhos (nunca o pai), e vasos iguais somam', () => {
    const moveis = doGrupo(quadro(casa()), 'Móveis, louças e equipamentos');
    expect(moveis.some((l) => /conjunto/i.test(l.tipo))).toBe(false);
    const vaso = moveis.find((l) => l.tipo === 'Vaso sanitário')!;
    expect(vaso.quantidade).toBe(2);
    expect(vaso.medidas).toMatch(/^\d+(,\d)? × \d+(,\d)? × \d+(,\d)? cm$/);
    expect(vaso.onde).toBe('Térreo: Sala');
  });

  it('vaga, muro, portão e escada', () => {
    const q = quadro(casa());
    expect(doGrupo(q, 'Vagas')).toEqual([expect.objectContaining({ tipo: 'PCD', quantidade: 1, onde: 'Térreo' })]);
    expect(doGrupo(q, 'Muros')).toEqual([expect.objectContaining({ tipo: 'Muro de alvenaria', quantidade: 1, medidas: 'h 180 cm · esp. 15 cm', total: '10,00 m' })]);
    expect(doGrupo(q, 'Portões')).toEqual([expect.objectContaining({ tipo: 'Portão de pedestre', quantidade: 1, medidas: '100 × 180 cm' })]);
    const [escada] = doGrupo(q, 'Escadas e rampas');
    expect(escada).toMatchObject({ tipo: 'Escada', quantidade: 1 });
    expect(escada.medidas).toMatch(/^largura 120 cm · \d+ degraus · espelho [\d,]+ cm · piso [\d,]+ cm$/);
  });

  it('com modelo do cadastro (kernel 0.117.0), o Tipo é o nome do modelo, e modelos diferentes não se somam', () => {
    let m = casa();
    const t = m.levels[0].id;
    m = applyBatch(m, [
      { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [point(0, 6000), point(2000, 6000)], material: 'VIDRO', modelo: 'GC vidro 1,10' },
      { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [point(0, 7000), point(2000, 7000)], material: 'VIDRO', modelo: 'GC vidro temperado' },
      { type: 'AddVaga', levelId: t, at: point(9000, 9000), tipo: 'COMUM', modelo: 'Vaga comum 2,50×5,00' },
      { type: 'AddMuro', levelId: t, pontos: [point(0, 20000), point(3000, 20000)], modelo: 'Muro de divisa 2,00' },
    ]).model;
    const q = quadro(m);
    const tipos = (grupo: LinhaDoQuadroDeComponentes['grupo']) => doGrupo(q, grupo).map((l) => l.tipo);
    expect(tipos('Guarda-corpos')).toEqual(expect.arrayContaining(['GC vidro 1,10', 'GC vidro temperado']));
    expect(tipos('Vagas')).toContain('Vaga comum 2,50×5,00');
    expect(tipos('Muros')).toContain('Muro de divisa 2,00');
  });

  it('móvel, louça e escada com modelo (frente 3c): o Tipo é o nome do modelo; o tipo do catálogo vai para a coluna Modelo', () => {
    let m = casa();
    const t = m.levels[0].id;
    m = applyBatch(m, [
      { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(9000, 0), modelo: 'Vaso Ravena · 40' },
      { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(9000, 2000) },
      { type: 'AddEscada', levelId: t, pontos: [point(9000, 9000), point(13000, 9000)], modelo: 'E1 · 120' },
    ]).model;
    const moveis = doGrupo(quadro(m), 'Móveis, louças e equipamentos');
    const ravena = moveis.find((l) => l.tipo === 'Vaso Ravena · 40')!;
    expect(ravena).toMatchObject({ quantidade: 1 });
    expect(ravena.modelo).toContain('Vaso sanitário');
    // A casa já tem dois vasos sem modelo (o avulso e o do conjunto): o vaso novo sem modelo soma a eles.
    const antes = doGrupo(quadro(casa()), 'Móveis, louças e equipamentos').find((l) => l.tipo === 'Vaso sanitário')!.quantidade;
    expect(moveis.find((l) => l.tipo === 'Vaso sanitário')).toMatchObject({ quantidade: antes + 1 });
    expect(doGrupo(quadro(m), 'Escadas e rampas').map((l) => l.tipo)).toContain('E1 · 120');
  });

  it('a ordem dos grupos é a do quadro: esquadrias, varandas, guarda-corpos, escadas, móveis, vagas, muros', () => {
    const grupos = [...new Set(quadro(casa()).map((l) => l.grupo))];
    expect(grupos).toEqual(['Portas', 'Portas de correr', 'Janelas', 'Vãos livres', 'Varandas', 'Guarda-corpos', 'Corrimãos', 'Escadas e rampas', 'Móveis, louças e equipamentos', 'Vagas', 'Muros', 'Portões']);
  });

  it('desenho sem nada: quadro vazio', () => {
    const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    expect(quadro(m)).toEqual([]);
  });
  it('planilha: aba "Componentes" com as mesmas colunas quando o quadro vem; sem ele, sem aba', () => {
    const m = casa();
    const quant = computeQuantities(m, POLITICA_PADRAO);
    const ctx = { titulo: 'x', revisao: 1, hash: 'h', kernelVersion: 'teste' };
    const aba = abasDoQuantitativo(quant, ctx, null, null, quadroDeComponentes(m, quant)).find((a) => a.nome === 'Componentes')!;
    expect(aba.linhas[0]).toEqual(['Grupo', 'Tipo', 'Modelo / descrição', 'Medidas', 'Quantidade (un)', 'Total', 'Onde']);
    expect(aba.linhas).toContainEqual(['Janelas', 'J1', expect.stringContaining('de correr'), '120 × 100 cm · peitoril 90–110 cm', 3, '3,60 m²', 'Térreo: Sala']);
    expect(abasDoQuantitativo(quant, ctx).some((a) => a.nome === 'Componentes')).toBe(false);
    expect(abasDoQuantitativo(quant, ctx, null, null, []).some((a) => a.nome === 'Componentes')).toBe(false);
  });
  it('⚠️ o ambiente aparece pelo USO, como no desenho — o nome "Ambiente 7" só sem uso (rascunho real de 08/12/2026)', () => {
    let m = casa();
    const sala = m.spaces.find((s) => dentroDoAmbiente(s, point(2000, 1500)))!;
    m = applyCommand(m, { type: 'NameSpace', spaceId: sala.id, name: 'Ambiente 7', uso: 'DORMITORIO' }).model;
    const quant = computeQuantities(m, POLITICA_PADRAO);
    const j1 = (q: LinhaDoQuadroDeComponentes[]) => doGrupo(q, 'Janelas')[0];
    expect(j1(quadroDeComponentes(m, quant)).onde).toBe(`Térreo: ${FICHA_DO_USO.DORMITORIO.rotulo}`);
    // O editor passa o rótulo do catálogo da organização.
    expect(j1(quadroDeComponentes(m, quant, (_id, uso) => (uso === 'DORMITORIO' ? 'Quarto' : FICHA_DO_USO[uso].rotulo))).onde).toBe('Térreo: Quarto');
    // A varanda também: o tipo é o uso, e não "Ambiente N".
    expect(doGrupo(quadroDeComponentes(m, quant), 'Varandas')[0].tipo).toBe(FICHA_DO_USO.VARANDA.rotulo);
  });
});
