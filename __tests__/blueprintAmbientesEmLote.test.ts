/**
 * TELA AMBIENTES (05/12/2026, plano `2026-12-05-tela-de-ambientes.md`): o lote e o filtro da tabela.
 * O lote tem de funcionar com ambiente SEM etiqueta (nome derivado "Ambiente N") e com vários
 * ambientes no mesmo `applyBatch` — os ids dos ambientes não podem se perder no meio do lote.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, USOS_DO_AMBIENTE, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { unidadePorEtiqueta } from '../utils/blueprintUnidades';
import {
  AREA_PEQUENA_M2,
  COR_A_CLASSIFICAR,
  COR_DO_USO,
  COR_MARCADO,
  COR_SOB_O_MOUSE,
  coresDaTela,
  comandosDeUnidade,
  ordemParaClassificar,
  proximoAClassificar,
  comandosDeUso,
  filtrarAmbientes,
  primeirasLinhasDoRotulo,
  comandosParaExcluirUso,
  type LinhaDoAmbiente,
} from '../utils/blueprintAmbientesEmLote';

/** Duas salas 4 × 3 m lado a lado, sem etiqueta, e a unidade 101. */
function cena(): { m: BlueprintModel; a: string; b: string; u101: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Tipo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 8000, 0), w(8000, 0, 8000, 3000), w(8000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000)]).model;
  const [a, b] = [...m.spaces].sort((p, q) => Math.min(...p.ring.map((r) => r.x)) - Math.min(...q.ring.map((r) => r.x))).map((s) => s.id);
  m = applyCommand(m, { type: 'AddUnidade', numero: '101' }).model;
  return { m, a, b, u101: m.unidades[0].id };
}

const linha = (over: Partial<LinhaDoAmbiente> & { id: string }): LinhaDoAmbiente => ({
  nome: '',
  rotulo: over.id,
  etiquetaId: null,
  unidadeId: null,
  uso: null,
  tipoDeAmbiente: null,
  areaM2: 10,
  perimetroM: 12,
  ...over,
});

describe('Ambientes em lote', () => {
  it('comandosDeUnidade: as duas salas sem etiqueta entram na 101 no MESMO lote', () => {
    const { m, a, b, u101 } = cena();
    const linhas = [linha({ id: a, rotulo: 'Ambiente 1' }), linha({ id: b, rotulo: 'Ambiente 2' })];
    const cmds = comandosDeUnidade(linhas, new Set([a, b]), u101);
    expect(cmds).toEqual([
      { type: 'SetUnidadeDoAmbiente', spaceId: a, unidadeId: u101, nome: 'Ambiente 1' },
      { type: 'SetUnidadeDoAmbiente', spaceId: b, unidadeId: u101, nome: 'Ambiente 2' },
    ]);
    const depois = applyBatch(m, cmds).model;
    const dono = unidadePorEtiqueta(depois);
    const daUnidade = depois.spaces.filter((s) => s.labelUid && dono.get(s.labelUid)?.id === u101);
    expect(daUnidade.map((s) => s.id).sort()).toEqual([a, b].sort());
  });

  it('comandosDeUnidade: null tira da unidade e ignora id fora da lista', () => {
    const { a } = cena();
    expect(comandosDeUnidade([linha({ id: a, rotulo: 'Sala', unidadeId: 'u1' })], new Set([a, 'outro']), null)).toEqual([
      { type: 'SetUnidadeDoAmbiente', spaceId: a, unidadeId: null, nome: 'Sala' },
    ]);
  });

  it('comandosDeUso: sem etiqueta cria pelo NameSpace com o rótulo; com etiqueta muda a etiqueta', () => {
    const { m, a, b } = cena();
    const linhas = [linha({ id: a, rotulo: 'Ambiente 1' }), linha({ id: b, rotulo: 'Sala', etiquetaId: 'lbl_9' })];
    const cmds = comandosDeUso(linhas, new Set([a, b]), 'COZINHA');
    expect(cmds).toEqual([
      { type: 'NameSpace', spaceId: a, name: 'Ambiente 1', uso: 'COZINHA' },
      { type: 'SetSpaceLabelProps', labelId: 'lbl_9', uso: 'COZINHA' },
    ]);
    // O de sem etiqueta aplica de verdade no kernel.
    const depois = applyBatch(m, [cmds[0]]).model;
    expect(depois.labels.find((l) => l.name === 'Ambiente 1')?.uso).toBe('COZINHA');
  });

  it('quem já está no alvo fica de fora: não cria etiqueta "Ambiente N" à toa', () => {
    const linhas = [
      linha({ id: 'a', rotulo: 'Ambiente 1', unidadeId: null, uso: null }),
      linha({ id: 'b', rotulo: 'Sala', etiquetaId: 'lbl_b', unidadeId: 'u1', uso: 'SALA' }),
    ];
    const ids = new Set(['a', 'b']);
    expect(comandosDeUnidade(linhas, ids, null)).toEqual([{ type: 'SetUnidadeDoAmbiente', spaceId: 'b', unidadeId: null, nome: 'Sala' }]);
    expect(comandosDeUnidade(linhas, ids, 'u1')).toEqual([{ type: 'SetUnidadeDoAmbiente', spaceId: 'a', unidadeId: 'u1', nome: 'Ambiente 1' }]);
    expect(comandosDeUso(linhas, ids, null)).toEqual([{ type: 'SetSpaceLabelProps', labelId: 'lbl_b', uso: null }]);
    expect(comandosDeUso(linhas, ids, 'SALA')).toEqual([{ type: 'NameSpace', spaceId: 'a', name: 'Ambiente 1', uso: 'SALA' }]);
  });

  it('coresDaTela: sob o mouse âmbar, marcado azul, classificado na cor do uso, a classificar branco', () => {
    const linhas = [linha({ id: 'a', uso: 'SALA' }), linha({ id: 'b' }), linha({ id: 'c', uso: 'BANHEIRO' }), linha({ id: 'd', uso: 'COZINHA' })];
    const cores = coresDaTela(linhas, new Set(['c', 'd']), 'd');
    expect(cores.get('a')).toBe(COR_DO_USO.SALA);
    expect(cores.get('b')).toBe(COR_A_CLASSIFICAR);
    expect(cores.get('c')).toBe(COR_MARCADO);
    expect(cores.get('d')).toBe(COR_SOB_O_MOUSE);
  });

  it('COR_DO_USO: uma cor por uso, todas diferentes entre si e das cores de marcação', () => {
    const cores = USOS_DO_AMBIENTE.map((u) => COR_DO_USO[u]);
    expect(new Set(cores).size).toBe(USOS_DO_AMBIENTE.length);
    for (const c of [COR_MARCADO, COR_SOB_O_MOUSE, COR_A_CLASSIFICAR]) expect(cores).not.toContain(c);
  });

  it('ordemParaClassificar: por unidade (sem unidade por último) e, dentro dela, pelo nome com número natural', () => {
    const rotulo = new Map([['u1', '101'], ['u2', '102']]);
    const linhas = [
      linha({ id: 'x', rotulo: 'Hall', unidadeId: null }),
      linha({ id: 'b', rotulo: 'Ambiente 10', unidadeId: 'u2' }),
      linha({ id: 'a', rotulo: 'Ambiente 2', unidadeId: 'u2' }),
      linha({ id: 'c', rotulo: 'Sala', unidadeId: 'u1' }),
    ];
    expect(ordemParaClassificar(linhas, rotulo).map((l) => l.id)).toEqual(['c', 'a', 'b', 'x']);
  });

  it('proximoAClassificar: o primeiro sem uso depois do dado, volta ao começo, pula os ignorados, null quando acabou', () => {
    const ordem = [linha({ id: 'a' }), linha({ id: 'b', uso: 'SALA' }), linha({ id: 'c' }), linha({ id: 'd' })];
    expect(proximoAClassificar(ordem, 'a', new Set(['a']))).toBe('c');
    expect(proximoAClassificar(ordem, 'd', new Set(['d']))).toBe('a');
    expect(proximoAClassificar(ordem, null, new Set())).toBe('a');
    expect(proximoAClassificar(ordem, 'c', new Set(['c', 'd', 'a']))).toBeNull();
  });

  it('filtrarAmbientes: sem unidade, sem uso e pequenos (< 1 m²)', () => {
    const linhas = [
      linha({ id: 'a', unidadeId: 'u1', uso: 'SALA', areaM2: 12 }),
      linha({ id: 'b', unidadeId: null, uso: 'SALA', areaM2: 0.99 }),
      linha({ id: 'c', unidadeId: 'u1', uso: null, areaM2: AREA_PEQUENA_M2 }),
    ];
    expect(filtrarAmbientes(linhas, 'TODOS').map((l) => l.id)).toEqual(['a', 'b', 'c']);
    expect(filtrarAmbientes(linhas, 'SEM_UNIDADE').map((l) => l.id)).toEqual(['b']);
    expect(filtrarAmbientes(linhas, 'SEM_USO').map((l) => l.id)).toEqual(['c']);
    expect(filtrarAmbientes(linhas, 'PEQUENOS').map((l) => l.id)).toEqual(['b']);
  });

  it('filtrarAmbientes "Sem uso" usa o MESMO critério do contador: o uso excluído conta como sem uso', () => {
    const linhas = [linha({ id: 'a', uso: 'SALA' }), linha({ id: 'orfao', uso: 'ESCRITORIO', usoDoCatalogo: 'apagado' })];
    const classificado = (l: LinhaDoAmbiente) => !!l.uso && l.usoDoCatalogo !== 'apagado';
    expect(filtrarAmbientes(linhas, 'SEM_USO', classificado).map((l) => l.id)).toEqual(['orfao']);
  });
});

describe('primeirasLinhasDoRotulo (06/12/2026): o uso escrito na planta; o nome original é opção do Exibir', () => {
  it('com uso, a 1ª linha é o uso — o "Ambiente 6" some', () => {
    expect(primeirasLinhasDoRotulo({ rotulo: 'Ambiente 6', rotuloDoUso: 'Sala' }, { nomeOriginal: false })).toEqual(['Sala']);
  });

  it('com a opção ligada, o nome original vem abaixo do uso', () => {
    expect(primeirasLinhasDoRotulo({ rotulo: 'Ambiente 6', rotuloDoUso: 'Sala' }, { nomeOriginal: true })).toEqual(['Sala', 'Ambiente 6']);
  });

  it('nome igual ao uso não se repete', () => {
    expect(primeirasLinhasDoRotulo({ rotulo: 'Sala', rotuloDoUso: 'Sala' }, { nomeOriginal: true })).toEqual(['Sala']);
  });

  it('sem uso e sem texto próprio para isso, o nome continua (o editor)', () => {
    expect(primeirasLinhasDoRotulo({ rotulo: 'Ambiente 6', rotuloDoUso: null }, { nomeOriginal: false })).toEqual(['Ambiente 6']);
    expect(primeirasLinhasDoRotulo({ rotulo: 'Ambiente 6', rotuloDoUso: null }, { nomeOriginal: true })).toEqual(['Ambiente 6']);
  });

  it('sem uso com texto próprio (a tela Ambientes: "a classificar"); o nome só com a opção', () => {
    expect(primeirasLinhasDoRotulo({ rotulo: 'Ambiente 6', rotuloDoUso: null }, { nomeOriginal: false, semUso: 'a classificar' })).toEqual(['a classificar']);
    expect(primeirasLinhasDoRotulo({ rotulo: 'Ambiente 6', rotuloDoUso: null }, { nomeOriginal: true, semUso: 'a classificar' })).toEqual(['a classificar', 'Ambiente 6']);
  });
});

describe('usos da organização no lote (06/12/2026)', () => {
  const base = { nome: '', unidadeId: null, tipoDeAmbiente: null, areaM2: 10, perimetroM: 13 } as const;
  const linhas: LinhaDoAmbiente[] = [
    { ...base, id: 'a', rotulo: 'Ambiente 1', etiquetaId: 'lbl_a', uso: 'ESCRITORIO', usoDoCatalogo: null },
    { ...base, id: 'b', rotulo: 'Ambiente 2', etiquetaId: 'lbl_b', uso: 'ESCRITORIO', usoDoCatalogo: 'u1' },
    { ...base, id: 'c', rotulo: 'Ambiente 3', etiquetaId: null, uso: null, usoDoCatalogo: null },
  ];
  const todos = new Set(['a', 'b', 'c']);

  it('um uso criado grava a base e o id; quem já o tem fica de fora', () => {
    expect(comandosDeUso(linhas, todos, { uso: 'ESCRITORIO', usoDoCatalogo: 'u1' })).toEqual([
      { type: 'SetSpaceLabelProps', labelId: 'lbl_a', uso: 'ESCRITORIO', usoDoCatalogo: 'u1' },
      { type: 'NameSpace', spaceId: 'c', name: 'Ambiente 3', uso: 'ESCRITORIO', usoDoCatalogo: 'u1' },
    ]);
  });

  it('o padrão (mesma base) tira o criado de quem o tinha', () => {
    expect(comandosDeUso(linhas, todos, { uso: 'ESCRITORIO', usoDoCatalogo: null })).toEqual([
      { type: 'SetSpaceLabelProps', labelId: 'lbl_b', uso: 'ESCRITORIO' },
      { type: 'NameSpace', spaceId: 'c', name: 'Ambiente 3', uso: 'ESCRITORIO' },
    ]);
  });

  it('o próximo a classificar segue o critério de quem chama (uso excluído conta como a classificar)', () => {
    const classificado = (l: LinhaDoAmbiente) => !!l.uso && l.usoDoCatalogo !== 'u1';
    expect(proximoAClassificar(linhas, 'a', new Set(), classificado)).toBe('b');
    expect(proximoAClassificar(linhas, 'a', new Set())).toBe('c');
  });

  it('as cores seguem quem chama (a cor do uso da organização)', () => {
    const cores = coresDaTela(linhas, new Set(), null, (l) => (l.usoDoCatalogo === 'u1' ? '#123456' : null));
    expect(cores.get('b')).toBe('#123456');
    expect(cores.get('a')).toBe(COR_A_CLASSIFICAR);
    expect(coresDaTela(linhas, new Set(), null).get('a')).toBe(COR_DO_USO.ESCRITORIO);
  });
});

describe('comandosParaExcluirUso — revisão de 06/12/2026: o kernel recusa editar a CÓPIA', () => {
  /** Um cômodo 4 × 3 m no "Tipo", classificado com o uso criado X1 (base Escritório). */
  function tipoComOffice(): { m: BlueprintModel; tipo: string } {
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Tipo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const tipo = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: tipo, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
    m = applyBatch(m, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
    m = applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Office', uso: 'ESCRITORIO', usoDoCatalogo: 'X1' }).model;
    return { m, tipo };
  }

  it('pavimento-tipo: manda só à origem, conta as duas, e o lote passa limpando a cópia', () => {
    const { m: m0, tipo } = tipoComOffice();
    const m = applyCommand(m0, { type: 'AddLevel', name: '2', elevationMm: 3000, defaultHeightMm: 2800, tipoDeId: tipo }).model;
    expect(m.labels.filter((l) => l.usoDoCatalogo === 'X1')).toHaveLength(2);
    const { comandos, ambientes } = comandosParaExcluirUso(m, 'X1');
    expect(ambientes).toBe(2);
    expect(comandos).toHaveLength(1);
    const depois = applyBatch(m, comandos).model;
    expect(depois.labels.filter((l) => l.usoDoCatalogo || l.uso)).toEqual([]);
  });

  it('instância de grupo: a cópia também fica de fora do lote', () => {
    const { m: m0 } = tipoComOffice();
    const m = applyCommand(m0, {
      type: 'AddGrupo',
      nome: 'Sala tipo',
      wallIds: m0.walls.map((w) => w.id),
      labelIds: m0.labels.map((l) => l.id),
      instancias: [{ translacao: point(6000, 0) }],
    }).model;
    expect(m.labels.filter((l) => l.usoDoCatalogo === 'X1')).toHaveLength(2);
    const { comandos, ambientes } = comandosParaExcluirUso(m, 'X1');
    expect(ambientes).toBe(2);
    expect(comandos).toHaveLength(1);
    expect(applyBatch(m, comandos).model.labels.filter((l) => l.usoDoCatalogo || l.uso)).toEqual([]);
  });
});
