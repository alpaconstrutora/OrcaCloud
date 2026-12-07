/**
 * UNIR AMBIENTES (07/12/2026) — pedido: *"implemente ferramentas para edição de ambientes. criação, edição, exclusão,
 * união, etc"*; decisão do usuário: unir apaga os separadores entre os cômodos e, havendo PAREDE entre eles, pergunta
 * e tira só o trecho comum.
 *
 * O ambiente é DERIVADO (paredes + separadores `DIVISA`): unir é tirar o que está no lado comum. O plano devolve um
 * lote só (um Ctrl+Z) e o que ele vai apagar, para a tela perguntar antes. Fica a etiqueta do MAIOR (nome, uso e
 * unidade); as outras saem — senão o ambiente unido herdaria a etiqueta mais antiga, que pode ser a do closet.
 */
import { aberturasQueSaemDoTrecho, aplicarLote, type BlueprintModel, type Command, type Point, type Space } from './blueprintKernel';
import { dentroDoAmbiente, pontoAoLado } from './blueprintUnidades';

export interface PlanoDeUniao {
  comandos: Command[];
  /** Trechos de parede que saem, somados por parede. */
  paredes: { wallId: string; comprimentoMm: number }[];
  /** Aberturas que o trecho apagado leva junto. */
  aberturas: string[];
  separadores: number;
  /** O nome que o ambiente unido fica (o do maior com etiqueta); `null` = nenhum tinha. */
  nomeMantido: string | null;
}

const TOL_MM = 1;

interface Segmento {
  a: Point;
  b: Point;
}

const comprimento = (s: Segmento) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);

/** Distância do ponto à RETA do segmento. */
function distanciaAReta(p: Point, s: Segmento): number {
  const len = comprimento(s);
  if (len < TOL_MM) return Math.hypot(p.x - s.a.x, p.y - s.a.y);
  return Math.abs((s.b.x - s.a.x) * (s.a.y - p.y) - (s.a.x - p.x) * (s.b.y - s.a.y)) / len;
}

/** Posição de `p` ao longo de `s`, em mm a partir de `s.a`. */
function posicao(p: Point, s: Segmento): number {
  const len = comprimento(s);
  return ((p.x - s.a.x) * (s.b.x - s.a.x) + (p.y - s.a.y) * (s.b.y - s.a.y)) / len;
}

/** O trecho de `outro` que cai sobre `base` (colinear), em mm ao longo de `base`; `null` se não encostam. */
function sobreposicao(base: Segmento, outro: Segmento): [number, number] | null {
  if (comprimento(base) < TOL_MM || comprimento(outro) < TOL_MM) return null;
  if (distanciaAReta(outro.a, base) > TOL_MM || distanciaAReta(outro.b, base) > TOL_MM) return null;
  const t0 = posicao(outro.a, base);
  const t1 = posicao(outro.b, base);
  const de = Math.max(0, Math.min(t0, t1));
  const ate = Math.min(comprimento(base), Math.max(t0, t1));
  return ate - de >= TOL_MM ? [de, ate] : null;
}

const noPonto = (s: Segmento, t: number): Point => {
  const len = comprimento(s);
  return { x: s.a.x + ((s.b.x - s.a.x) * t) / len, y: s.a.y + ((s.b.y - s.a.y) * t) / len };
};
/** O mesmo, em milímetro inteiro — o que vai para comando (o kernel recusa fração). */
const noPontoEmMm = (s: Segmento, t: number): Point => {
  const p = noPonto(s, t);
  return { x: Math.round(p.x), y: Math.round(p.y) };
};

function lados(s: Space): Segmento[] {
  return [s.ring, ...s.holes].flatMap((anel) => anel.map((a, i) => ({ a, b: anel[(i + 1) % anel.length] })));
}

/** Junta intervalos que se tocam. */
function juntar(intervalos: [number, number][]): [number, number][] {
  const ordenados = [...intervalos].sort((x, y) => x[0] - y[0]);
  const saida: [number, number][] = [];
  for (const [de, ate] of ordenados) {
    const ultimo = saida[saida.length - 1];
    if (ultimo && de <= ultimo[1] + TOL_MM) ultimo[1] = Math.max(ultimo[1], ate);
    else saida.push([de, ate]);
  }
  return saida;
}

/** Os trechos em que os contornos de dois ambientes correm juntos (o lado comum deles). */
function ladosComuns(x: Space, y: Space): Segmento[] {
  const comuns: Segmento[] = [];
  for (const lx of lados(x)) {
    for (const ly of lados(y)) {
      const t = sobreposicao(lx, ly);
      if (t) comuns.push({ a: noPonto(lx, t[0]), b: noPonto(lx, t[1]) });
    }
  }
  return comuns;
}

/**
 * O lado comum de dois ambientes que cai sobre a parede, em mm ao longo dela (a partir de `parede.a`), já juntado — o
 * mesmo trecho que o Unir tira dessa parede. Vazio: a parede não separa os dois.
 */
export function ladoComumNaParede(parede: { a: Point; b: Point }, x: Space, y: Space): [number, number][] {
  return juntar(ladosComuns(x, y).flatMap((c) => {
    const t = sobreposicao(parede, c);
    return t ? [t] : [];
  }));
}

export function planoDeUniao(model: BlueprintModel, spaceIds: readonly string[]): PlanoDeUniao | { motivo: string } {
  const espacos = [...new Set(spaceIds)].map((id) => model.spaces.find((s) => s.id === id)).filter((s): s is Space => !!s);
  if (espacos.length < 2) return { motivo: 'Marque dois ou mais ambientes vizinhos para unir' };
  const levelId = espacos[0].levelId;
  if (espacos.some((s) => s.levelId !== levelId)) return { motivo: 'Os ambientes marcados estão em pavimentos diferentes' };

  // Os lados comuns, par a par — e quem encosta em quem.
  const comuns: Segmento[] = [];
  const pai = espacos.map((_, i) => i);
  const raiz = (i: number): number => (pai[i] === i ? i : (pai[i] = raiz(pai[i])));
  for (let i = 0; i < espacos.length; i++) {
    for (let j = i + 1; j < espacos.length; j++) {
      const doPar = ladosComuns(espacos[i], espacos[j]);
      if (doPar.length === 0) continue;
      comuns.push(...doPar);
      pai[raiz(i)] = raiz(j);
    }
  }
  if (espacos.some((_, i) => raiz(i) !== raiz(0))) {
    return { motivo: 'Os ambientes marcados não são todos vizinhos — só dá para unir cômodos que encostam um no outro' };
  }

  // Todo lado comum tem de estar coberto por parede ou separador — o que o plano sabe tirar. Parede fora de prumo
  // (o anel corre a milímetros do eixo dela) ou guarda-corpo fechando o cômodo: sem isto o plano só apagaria a
  // etiqueta do menor e os cômodos continuariam separados (revisão de 07/12/2026).
  const pecas: Segmento[] = [
    ...model.walls.filter((w) => w.levelId === levelId),
    ...model.boundaries.filter((b) => b.levelId === levelId && b.kind === 'DIVISA'),
  ];
  const descoberto = comuns.some((c) => {
    const cobertos = juntar(pecas.flatMap((p) => {
      const t = sobreposicao(c, p);
      return t ? [t] : [];
    }));
    return comprimento(c) - cobertos.reduce((t, [de, ate]) => t + ate - de, 0) > 2 * TOL_MM;
  });
  if (descoberto) {
    return { motivo: 'Entre os ambientes marcados há algo que o app não sabe tirar (parede fora de prumo ou guarda-corpo) — apague na planta o que os separa' };
  }

  const trechosSobre = (peca: Segmento) =>
    juntar(comuns.flatMap((c) => {
      const t = sobreposicao(peca, c);
      return t ? [t] : [];
    }));

  // As etiquetas: fica a do maior (empate: a ordem marcada); as outras saem ANTES de mexer no desenho — o comando
  // acha a etiqueta pelo ambiente de agora.
  const porTamanho = espacos.map((s, i) => ({ s, i })).sort((x, y) => y.s.areaMm2 - x.s.areaMm2 || x.i - y.i);
  const mantida = porTamanho.find(({ s }) => s.labelUid)?.s ?? null;
  const comandos: Command[] = [];
  for (const s of espacos) {
    if (!s.labelUid || s === mantida || s.labelUid === mantida?.labelUid) continue;
    comandos.push({ type: 'NameSpace', spaceId: s.id, name: '' });
  }

  const paredes: PlanoDeUniao['paredes'] = [];
  const aberturas: string[] = [];
  for (const w of model.walls) {
    if (w.levelId !== levelId) continue;
    const trechos = trechosSobre(w);
    if (trechos.length === 0) continue;
    const doTrecho = trechos.map(([deMm, ateMm]) => ({ deMm, ateMm }));
    comandos.push({ type: 'DeleteWallStretch', wallId: w.id, trechos: doTrecho });
    paredes.push({ wallId: w.id, comprimentoMm: Math.round(trechos.reduce((t, [de, ate]) => t + ate - de, 0)) });
    aberturas.push(...aberturasQueSaemDoTrecho(w.id, w, model.openings, doTrecho));
  }

  let separadores = 0;
  for (const b of model.boundaries) {
    if (b.levelId !== levelId || b.kind !== 'DIVISA') continue;
    const trechos = trechosSobre(b);
    if (trechos.length === 0) continue;
    separadores++;
    // O que passa do lado comum continua separando os outros cômodos.
    const sobras: [number, number][] = [];
    let cursor = 0;
    for (const [de, ate] of [...trechos, [comprimento(b), comprimento(b)] as [number, number]]) {
      if (de - cursor >= TOL_MM) sobras.push([cursor, de]);
      cursor = Math.max(cursor, ate);
    }
    if (sobras.length === 0) {
      comandos.push({ type: 'DeleteBoundary', boundaryId: b.id });
      continue;
    }
    // A primeira sobra é o MESMO separador encurtado (07/12/2026): fica o id, o uid e o que se anotou nele. As
    // outras (o lado comum no meio dele) nascem separadores novos.
    const [inicio, fim] = [noPontoEmMm(b, sobras[0][0]), noPontoEmMm(b, sobras[0][1])];
    if (inicio.x !== b.a.x || inicio.y !== b.a.y) comandos.push({ type: 'MoveBoundaryVertex', boundaryId: b.id, end: 'a', to: inicio });
    if (fim.x !== b.b.x || fim.y !== b.b.y) comandos.push({ type: 'MoveBoundaryVertex', boundaryId: b.id, end: 'b', to: fim });
    for (const [de, ate] of sobras.slice(1)) comandos.push({ type: 'AddBoundary', levelId, a: noPontoEmMm(b, de), b: noPontoEmMm(b, ate), kind: 'DIVISA' });
  }

  return { comandos, paredes, aberturas, separadores, nomeMantido: mantida?.name ?? null };
}

export interface PlanoDeExclusao {
  /** Os marcados sem vizinho nenhum (todo lado dá para fora): as paredes deles podem sair junto. */
  isolados: string[];
  /** As aberturas que estão nas paredes dos isolados — saem junto se as paredes saírem. */
  aberturas: string[];
  /** O lote: tira nome, uso e unidade dos marcados; `comParedes` apaga também as paredes dos isolados. */
  comandos: (comParedes: boolean) => Command[];
}

/**
 * EXCLUIR AMBIENTE (07/12/2026). O ambiente é derivado: "excluir" tira a etiqueta (nome, uso, unidade) e o cômodo
 * volta a "a classificar". O cômodo ISOLADO — uma guarita, um depósito solto — pode sumir de fato: as paredes do
 * contorno dele não servem a mais ninguém. Só o trecho do contorno (`DeleteWallStretch`): a parede que passa adiante
 * continua.
 */
export function planoDeExclusao(model: BlueprintModel, spaceIds: readonly string[]): PlanoDeExclusao {
  const espacos = spaceIds.map((id) => model.spaces.find((s) => s.id === id)).filter((s): s is Space => !!s);
  const EPS_MM = 20;
  const isolado = (s: Space) => {
    const outros = model.spaces.filter((x) => x.levelId === s.levelId && x.id !== s.id);
    return lados(s).every((l) => {
      const esq = pontoAoLado(l.a, l.b, EPS_MM);
      const fora = dentroDoAmbiente(s, esq) ? pontoAoLado(l.a, l.b, -EPS_MM) : esq;
      return !outros.some((x) => dentroDoAmbiente(x, fora));
    });
  };
  const isolados = espacos.filter(isolado);
  const contorno = isolados.flatMap(lados);
  const paredes = model.walls.flatMap((w) => {
    if (!isolados.some((s) => s.levelId === w.levelId)) return [];
    const trechos = juntar(contorno.flatMap((c) => {
      const t = sobreposicao(w, c);
      return t ? [t] : [];
    }));
    return trechos.length > 0 ? [{ wallId: w.id, parede: w, trechos: trechos.map(([deMm, ateMm]) => ({ deMm, ateMm })) }] : [];
  });
  const aberturas = paredes.flatMap((p) => aberturasQueSaemDoTrecho(p.wallId, p.parede, model.openings, p.trechos));
  return {
    isolados: isolados.map((s) => s.id),
    aberturas,
    comandos: (comParedes) => {
      const comandos: Command[] = espacos.filter((s) => s.labelUid).map((s) => ({ type: 'NameSpace', spaceId: s.id, name: '' }));
      if (!comParedes) return comandos;
      for (const p of paredes) comandos.push({ type: 'DeleteWallStretch', wallId: p.wallId, trechos: p.trechos });
      return comandos;
    },
  };
}

/** Um lote que pode juntar cômodos com nome, já com as etiquetas que saem — ver `planoComNomesJuntados`. */
export interface PlanoComNomesJuntados {
  /** As etiquetas que saem (antes, enquanto o cômodo delas ainda existe) e depois o lote do gesto. */
  comandos: Command[];
  /** Cada ambiente que passa a ter dois ou mais nomes: os nomes (do maior ao menor) e o que fica. */
  juntados: { nomes: string[]; mantido: string }[];
}

/**
 * AJUSTAR SEPARADORES (07/12/2026, tela Ambientes). Apagar ou deslocar um separador — ou arrastar a ponta dele para fora
 * da parede — junta os cômodos dos dois lados, e o ambiente unido herdaria a etiqueta de id MENOR, calado, deixando a
 * outra órfã dentro dele. Mesma regra do Unir: fica a etiqueta do MAIOR (nome, uso e unidade), as outras saem no mesmo
 * lote, ANTES do gesto. Quem juntou o quê sai do próprio kernel (o lote aplicado numa cópia), sem refazer geometria aqui.
 * Lote que o kernel recusa volta como veio: rodar é que mostra o erro.
 */
export function planoComNomesJuntados(model: BlueprintModel, gesto: Command[]): PlanoComNomesJuntados {
  if (gesto.length === 0) return { comandos: [], juntados: [] };
  let depois: BlueprintModel;
  try {
    depois = aplicarLote(model, gesto).model;
  } catch {
    return { comandos: gesto, juntados: [] };
  }
  const porDepois = new Map<string, { s: Space; nome: string }[]>();
  for (const s of model.spaces) {
    const etiqueta = s.labelUid ? model.labels.find((l) => l.uid === s.labelUid) : undefined;
    if (!etiqueta) continue;
    const unido = depois.spaces.find((x) => x.levelId === s.levelId && dentroDoAmbiente(x, etiqueta.at));
    if (!unido) continue;
    porDepois.set(unido.id, [...(porDepois.get(unido.id) ?? []), { s, nome: etiqueta.name }]);
  }
  const comandos: Command[] = [];
  const juntados: PlanoComNomesJuntados['juntados'] = [];
  for (const grupo of porDepois.values()) {
    if (grupo.length < 2) continue;
    const porTamanho = [...grupo].sort((x, y) => y.s.areaMm2 - x.s.areaMm2);
    for (const { s } of porTamanho.slice(1)) comandos.push({ type: 'NameSpace', spaceId: s.id, name: '' });
    juntados.push({ nomes: porTamanho.map((g) => g.nome), mantido: porTamanho[0].nome });
  }
  return { comandos: [...comandos, ...gesto], juntados };
}
