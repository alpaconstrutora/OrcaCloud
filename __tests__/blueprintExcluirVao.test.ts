/**
 * EXCLUIR VÃO LIVRE (07/12/2026) — *"Hoje se eu excluir um vão o app cria automaticamente uma parede no lugar do vão.
 * Existem situações que o usuário queira que não gere parede, a exemplo do vão VL4. Então ao excluir um vão o app deve
 * perguntar"*. Escolha do usuário: **Fechar com parede · Trocar por separador · Juntar os ambientes · Cancelar**.
 * Fechar = `DeleteOpening` (a parede já corre por baixo do vão); separador = tirar o trecho de parede e traçar um
 * separador no eixo dele (os cômodos seguem separados, sem material); juntar = tirar o trecho e deixar os dois cômodos
 * virarem um, com a regra de nomes do Unir. Porta, janela e correr saem sempre fechando com parede.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, pontasSoltasDoNivel, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { planoDeExcluirVaos, vaosLivres } from '../utils/blueprintExcluirVao';
import { vaosEntrePontas } from '../utils/blueprintVaosEntrePontas';

/** Dois cômodos lado a lado (0..4000 e 4000..8000 × 0..3000); a parede do meio é `meio`, a de baixo `fachada`. */
function cena(): { m: BlueprintModel; meio: string; fachada: string; levelId: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Tipo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const levelId = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 8000, 0), w(8000, 0, 8000, 3000), w(8000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000)]).model;
  const meio = m.walls.find((x) => x.a.x === 4000 && x.b.x === 4000)!.id;
  const fachada = m.walls.find((x) => x.a.y === 0 && x.b.y === 0)!.id;
  return { m, meio, fachada, levelId };
}
const vao = (wallId: string, offsetMm: number, kind: 'passage' | 'door' = 'passage'): Command => ({ type: 'AddOpening', wallId, kind, offsetMm, widthMm: 900, heightMm: 2100, sillMm: 0 });
const nomear = (m: BlueprintModel, x: number, name: string): BlueprintModel => {
  const s = m.spaces.find((e) => e.ring.some((p) => p.x < x) && e.ring.some((p) => p.x > x))!;
  return applyCommand(m, { type: 'NameSpace', spaceId: s.id, name }).model;
};
function comandos<T>(p: { comandos: T } | { motivo: string }): T {
  if ('motivo' in p) throw new Error(`esperava comandos, veio o motivo: ${p.motivo}`);
  return p.comandos;
}

describe('excluir vão livre', () => {
  it('vaosLivres: só os vãos livres entre as aberturas dadas', () => {
    const { m: m0, meio } = cena();
    const m = applyBatch(m0, [vao(meio, 300), vao(meio, 1800, 'door')]).model;
    const [vl, pt] = m.openings;
    expect(vaosLivres(m, [vl.id, pt.id]).map((o) => o.id)).toEqual([vl.id]);
  });

  it('fechar com parede: só sai o vão — a parede fica inteira e os dois cômodos continuam separados', () => {
    const { m: m0, meio } = cena();
    const m = applyCommand(m0, vao(meio, 1000)).model;
    const lote = planoDeExcluirVaos(m, [m.openings[0].id]).PAREDE.comandos;
    expect(lote).toEqual([{ type: 'DeleteOpening', openingId: m.openings[0].id }]);
    const depois = applyBatch(m, lote).model;
    expect(depois.openings).toHaveLength(0);
    expect(depois.walls.some((w) => w.id === meio)).toBe(true);
    expect(depois.spaces).toHaveLength(2);
  });

  it('trocar por separador: sai o trecho de parede e entra um separador no eixo dele — os cômodos seguem dois', () => {
    const { m: m0, meio, levelId } = cena();
    const m = applyCommand(m0, vao(meio, 1000)).model;
    const lote = comandos(planoDeExcluirVaos(m, [m.openings[0].id]).SEPARADOR);
    expect(lote).toEqual([
      { type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 1000, ateMm: 1900 }] },
      { type: 'AddBoundary', levelId, a: point(4000, 1000), b: point(4000, 1900), kind: 'DIVISA' },
    ]);
    const depois = applyBatch(m, lote).model;
    expect(depois.openings).toHaveLength(0);
    expect(depois.boundaries.filter((b) => b.kind === 'DIVISA')).toHaveLength(1);
    expect(depois.spaces).toHaveLength(2);
  });

  it('juntar os ambientes: sai o trecho de parede e os cômodos viram um; fica o nome do maior', () => {
    const { m: m0, meio } = cena();
    let m = applyCommand(m0, vao(meio, 1000)).model;
    m = nomear(m, 2000, 'Sala');
    m = nomear(m, 6000, 'Cozinha');
    const plano = planoDeExcluirVaos(m, [m.openings[0].id]).JUNTAR;
    if ('motivo' in plano) throw new Error(plano.motivo);
    expect(plano.juntados).toHaveLength(1);
    expect(plano.juntados[0].nomes.sort()).toEqual(['Cozinha', 'Sala']);
    const depois = applyBatch(m, plano.comandos).model;
    expect(depois.spaces).toHaveLength(1);
    expect(depois.labels.filter((l) => l.name !== '')).toHaveLength(1);
  });

  it('vão de fachada: juntar fica desligado com o motivo; separador e parede seguem valendo', () => {
    const { m: m0, fachada } = cena();
    const m = applyCommand(m0, vao(fachada, 1000)).model;
    const plano = planoDeExcluirVaos(m, [m.openings[0].id]);
    expect(plano.JUNTAR).toEqual({ motivo: expect.stringMatching(/fachada/i) });
    expect(applyBatch(m, comandos(plano.SEPARADOR)).model.spaces).toHaveLength(2);
  });

  it('dois vãos na mesma parede: um DeleteWallStretch com os dois trechos (a parede troca de id no primeiro)', () => {
    const { m: m0, meio } = cena();
    const m = applyBatch(m0, [vao(meio, 200), vao(meio, 1800)]).model;
    const ids = m.openings.map((o) => o.id);
    const plano = planoDeExcluirVaos(m, ids, { manterPontas: true });
    // Sem porta na parede, nenhuma ponta fica (16/12/2026: "se não tem porta não criar colunete").
    expect(comandos(plano.JUNTAR)[0]).toEqual({ type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 0, ateMm: 3000 }] });
    expect(applyBatch(m, comandos(plano.SEPARADOR)).model.spaces).toHaveLength(2);
  });

  it('porta junto com o vão na mesma parede: a porta sai antes do trecho (o id da parede ainda vale)', () => {
    const { m: m0, meio } = cena();
    const m = applyBatch(m0, [vao(meio, 200), vao(meio, 1800, 'door')]).model;
    const [vl, pt] = m.openings;
    const lote = comandos(planoDeExcluirVaos(m, [vl.id, pt.id], { manterPontas: true }).JUNTAR);
    // A porta também sai: não segura colunete nenhum.
    expect(lote).toEqual([
      { type: 'DeleteOpening', openingId: pt.id },
      { type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 0, ateMm: 3000 }] },
    ]);
    expect(applyBatch(m, lote).model.openings).toHaveLength(0);
  });

  // Pedido (07/12/2026): *"ao escolher juntar ambientes o app está criando colunete. Coloque como opção em preferências
  // e por padrão desabilitado"*. Tirar só o trecho do vão deixava as pontas da parede (entre o vão e os cantos) soltas
  // dentro do ambiente unido. Padrão: sai a parede do lado comum inteira; a preferência devolve as pontas.
  const paredesNoMeio = (m: BlueprintModel) => m.walls.filter((w) => w.a.x === 4000 && w.b.x === 4000);

  it('juntar (padrão): sai a parede do lado comum inteira — nenhuma ponta fica solta no ambiente unido', () => {
    const { m: m0, meio } = cena();
    const m = applyCommand(m0, vao(meio, 1000)).model;
    const lote = comandos(planoDeExcluirVaos(m, [m.openings[0].id]).JUNTAR);
    expect(lote).toEqual([{ type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 0, ateMm: 3000 }] }]);
    const depois = applyBatch(m, lote).model;
    expect(paredesNoMeio(depois)).toHaveLength(0);
    expect(depois.spaces).toHaveLength(1);
  });

  it('juntar mantendo as pontas, SEM porta na parede: nenhum colunete — sai o lado comum inteiro (16/12/2026)', () => {
    // Pedido: "colunete somente se houver porta, se não tem porta não criar colunete".
    const { m: m0, meio } = cena();
    const m = applyCommand(m0, vao(meio, 1000)).model;
    const depois = applyBatch(m, comandos(planoDeExcluirVaos(m, [m.openings[0].id], { manterPontas: true }).JUNTAR)).model;
    expect(paredesNoMeio(depois)).toHaveLength(0);
    expect(depois.spaces).toHaveLength(1);
  });

  it('juntar mantendo as pontas, COM porta que fica: o colunete fica só do lado da porta (o batente dela)', () => {
    const { m: m0, meio } = cena();
    const m = applyBatch(m0, [vao(meio, 300), vao(meio, 1800, 'door')]).model;
    const [vl, pt] = m.openings;
    const lote = comandos(planoDeExcluirVaos(m, [vl.id], { manterPontas: true }).JUNTAR);
    // Lado de baixo (0..300) sem porta: sai. Lado de cima (1200..1800, até a porta): fica.
    expect(lote).toEqual([{ type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 0, ateMm: 1200 }] }]);
    const depois = applyBatch(m, lote).model;
    expect(depois.openings.map((o) => o.id)).toEqual([pt.id]);
    expect(paredesNoMeio(depois).map((w) => [w.a.y, w.b.y])).toEqual([[1200, 3000]]);
    // Porta de correr também é porta.
    const mc = applyBatch(m0, [vao(meio, 300), { ...vao(meio, 1800), kind: 'sliding' } as Command]).model;
    expect(comandos(planoDeExcluirVaos(mc, [mc.openings[0].id], { manterPontas: true }).JUNTAR)).toEqual([{ type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 0, ateMm: 1200 }] }]);
  });

  it('juntar (padrão): uma porta que fica na mesma parede segura a parede dela — o corte para na porta', () => {
    const { m: m0, meio } = cena();
    const m = applyBatch(m0, [vao(meio, 300), vao(meio, 1800, 'door')]).model;
    const [vl, pt] = m.openings;
    const lote = comandos(planoDeExcluirVaos(m, [vl.id]).JUNTAR);
    expect(lote).toEqual([{ type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 0, ateMm: 1800 }] }]);
    const depois = applyBatch(m, lote).model;
    expect(depois.openings.map((o) => o.id)).toEqual([pt.id]);
    expect(depois.spaces).toHaveLength(1);
  });

  it('juntar (padrão): dois vãos, ou vão + porta que também sai, viram um corte só do lado comum inteiro', () => {
    const { m: m0, meio } = cena();
    const m = applyBatch(m0, [vao(meio, 200), vao(meio, 1800, 'door')]).model;
    const [vl, pt] = m.openings;
    expect(comandos(planoDeExcluirVaos(m, [vl.id, pt.id]).JUNTAR)).toEqual([
      { type: 'DeleteOpening', openingId: pt.id },
      { type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 0, ateMm: 3000 }] },
    ]);
    const m2 = applyBatch(m0, [vao(meio, 200), vao(meio, 1800)]).model;
    expect(comandos(planoDeExcluirVaos(m2, m2.openings.map((o) => o.id)).JUNTAR)).toEqual([
      { type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 0, ateMm: 3000 }] },
    ]);
  });

  it('juntar (padrão): a parede que passa do lado comum continua separando o vizinho', () => {
    const { m: m0, meio, levelId } = cena();
    // O lado direito vira dois cômodos (y 0..1500 e 1500..3000); o vão liga o esquerdo só ao de baixo.
    const m1 = applyCommand(m0, { type: 'AddWall', levelId, a: point(4000, 1500), b: point(8000, 1500), thicknessMm: 150, heightMm: 2800 }).model;
    const meio1 = m1.walls.find((w) => w.a.x === 4000 && w.b.x === 4000 && Math.min(w.a.y, w.b.y) === 0)!;
    const m = applyCommand(m1, vao(meio1.id, 300)).model;
    const depois = applyBatch(m, comandos(planoDeExcluirVaos(m, [m.openings[0].id]).JUNTAR)).model;
    const fica = paredesNoMeio(depois).map((w) => [Math.min(w.a.y, w.b.y), Math.max(w.a.y, w.b.y)]);
    expect(fica).toEqual([[1500, 3000]]);
    expect(depois.spaces).toHaveLength(2);
    void meio;
  });

  // Ponto 1 de 07/12/2026: *"ao excluir um vão livre e escolher juntar ambientes, a ferramenta em vez de concluir volta
  // a sugerir criação de porta, vão livre etc."* — a sugestão de vãos entre pontas soltas via as duas pontas que sobravam.
  it('juntar não deixa pontas soltas sem porta — a sugestão de "vão entre pontas" não aparece em nenhum dos dois modos', () => {
    const { m: m0, meio } = cena();
    const m = applyCommand(m0, vao(meio, 1000)).model;
    const sugeridos = (pontas: boolean) => {
      const depois = applyBatch(m, comandos(planoDeExcluirVaos(m, [m.openings[0].id], { manterPontas: pontas }).JUNTAR)).model;
      const soltas = pontasSoltasDoNivel(depois, depois.levels[0]).map((s) => ({ p: s.p, wallId: s.wallId, end: s.end, oposta: s.oposta }));
      return vaosEntrePontas(soltas, depois.walls);
    };
    expect(sugeridos(false)).toHaveLength(0);
    expect(sugeridos(true)).toHaveLength(0);
  });
});
