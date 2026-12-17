/**
 * EXCLUIR VÃO LIVRE (07/12/2026) — *"ao excluir um vão o app deve perguntar ao usuário se gera parede ou não"*.
 * Escolha do usuário: **Fechar com parede · Trocar por separador · Juntar os ambientes · Cancelar**.
 *
 * A abertura é um furo numa parede que corre por baixo dela:
 * - **PAREDE** — apagar só a abertura (`DeleteOpening`): a parede fica inteira.
 * - **SEPARADOR** — tirar o trecho de parede do vão (`DeleteWallStretch`, o mesmo comando do Unir) e traçar um
 *   separador `DIVISA` no eixo dele: os cômodos seguem dois, sem material entre eles.
 * - **JUNTAR** — tirar a parede do lado comum dos dois cômodos (`trechoSemPontas`): eles viram um, com a regra de
 *   nomes do Unir (`planoComNomesJuntados`: fica a etiqueta do maior). Com a preferência `pontasAoJuntar` ligada, fica
 *   só a ponta junto de PORTA (o batente dela); sem porta, nenhum colunete (16/12/2026).
 *
 * Só o vão livre pergunta; porta, janela e correr saem sempre fechando com parede — e ANTES do trecho, porque o
 * `DeleteWallStretch` troca o id da parede. UM `DeleteWallStretch` por parede, com todos os trechos dela, pelo mesmo
 * motivo. Cada saída que não se aplica volta como `{ motivo }` (o botão desligado diz por quê).
 */
import { aplicarLote, type BlueprintModel, type Command, type ObjectId, type Opening, type Point, type Space, type Wall } from './blueprintKernel';
import { dentroDoAmbiente } from './blueprintUnidades';
import { ladoComumNaParede, planoComNomesJuntados, type PlanoComNomesJuntados } from './blueprintUnirAmbientes';

/** Os vãos livres entre as aberturas dadas, na ordem do modelo. */
export function vaosLivres(model: BlueprintModel, openingIds: readonly ObjectId[]): Opening[] {
  const ids = new Set(openingIds);
  return model.openings.filter((o) => ids.has(o.id) && o.kind === 'passage');
}

export type SaidaDoVao = 'PAREDE' | 'SEPARADOR' | 'JUNTAR';

export interface PlanoDeExcluirVaos {
  PAREDE: { comandos: Command[] };
  SEPARADOR: { comandos: Command[] } | { motivo: string };
  JUNTAR: PlanoComNomesJuntados | { motivo: string };
}

const mm = (v: number) => Math.round(v);

/** O ponto do eixo da parede a `t` mm da ponta `a`. */
function noEixo(a: Point, b: Point, t: number): Point {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: mm(a.x + ((b.x - a.x) * t) / len), y: mm(a.y + ((b.y - a.y) * t) / len) };
}

function motivoDoErro(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Os ambientes dos dois lados do meio do vão (a meia espessura + 5 cm do eixo); `undefined` = fachada desse lado. */
function ambientesDosLados(model: BlueprintModel, w: Wall, o: Opening): [Space | undefined, Space | undefined] {
  const meio = noEixo(w.a, w.b, o.offsetMm + o.widthMm / 2);
  const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
  const passo = w.thicknessMm / 2 + 50;
  const n = { x: (-(w.b.y - w.a.y) / len) * passo, y: ((w.b.x - w.a.x) / len) * passo };
  const ambiente = (p: Point) => model.spaces.find((s) => s.levelId === w.levelId && dentroDoAmbiente(s, p));
  return [ambiente({ x: meio.x + n.x, y: meio.y + n.y }), ambiente({ x: meio.x - n.x, y: meio.y - n.y })];
}

/**
 * Juntar SEM as pontas (07/12/2026 — *"ao escolher juntar ambientes o app está criando colunete. Coloque como opção em
 * preferências e por padrão desabilitado"*): o trecho do vão se estende pelo lado comum dos dois ambientes (o mesmo que
 * o Unir tiraria), senão os pedaços de parede entre o vão e os cantos ficam soltos dentro do ambiente unido. Para
 * numa abertura que FICA na parede (a porta segura o pedaço dela) e no fim do lado comum (dali em diante a parede
 * separa outro vizinho).
 */
function trechoSemPontas(
  model: BlueprintModel,
  w: Wall,
  o: Opening,
  saem: ReadonlySet<ObjectId>,
  pontaSoJuntoDePorta = false,
): { deMm: number; ateMm: number } {
  const vao = { deMm: o.offsetMm, ateMm: o.offsetMm + o.widthMm };
  const [x, y] = ambientesDosLados(model, w, o);
  if (!x || !y || x.id === y.id) return vao;
  const lado = ladoComumNaParede(w, x, y).find(([de, ate]) => de <= vao.deMm + 1 && ate >= vao.ateMm - 1);
  if (!lado) return vao;
  let [de, ate] = lado;
  // A abertura que FICA mais perto do vão, de cada lado.
  let antes: Opening | null = null;
  let depois: Opening | null = null;
  for (const f of model.openings) {
    if (f.wallId !== w.id || saem.has(f.id)) continue;
    if (f.offsetMm + f.widthMm <= vao.deMm + 0.5) {
      if (f.offsetMm + f.widthMm > de) {
        de = f.offsetMm + f.widthMm;
        antes = f;
      }
    } else if (f.offsetMm >= vao.ateMm - 0.5) {
      if (f.offsetMm < ate) {
        ate = f.offsetMm;
        depois = f;
      }
    }
  }
  // MANTER AS PONTAS = só junto de PORTA (16/12/2026: "colunete somente se houver porta, se não tem porta não criar
  // colunete"): o pedaço entre o vão e uma porta que fica é o batente dela e fica; o do lado sem porta sai.
  if (pontaSoJuntoDePorta) {
    if (antes && ehPorta(antes)) de = vao.deMm;
    if (depois && ehPorta(depois)) ate = vao.ateMm;
  }
  return { deMm: Math.min(vao.deMm, mm(de)), ateMm: Math.max(vao.ateMm, mm(ate)) };
}

/** Porta de abrir ou de correr — a abertura que pede batente (colunete) ao lado. */
const ehPorta = (f: Opening) => f.kind === 'door' || f.kind === 'sliding';

/** Um `DeleteWallStretch` por parede (o comando troca o id dela), com os trechos em ordem e os que se tocam juntos. */
function trechosPorParede(lista: { wallId: ObjectId; deMm: number; ateMm: number }[]): Command[] {
  const porParede = new Map<ObjectId, { deMm: number; ateMm: number }[]>();
  for (const { wallId, deMm, ateMm } of lista) porParede.set(wallId, [...(porParede.get(wallId) ?? []), { deMm, ateMm }]);
  return [...porParede].map(([wallId, t]) => {
    const juntos: { deMm: number; ateMm: number }[] = [];
    for (const p of [...t].sort((a, b) => a.deMm - b.deMm)) {
      const ultimo = juntos[juntos.length - 1];
      if (ultimo && p.deMm <= ultimo.ateMm) ultimo.ateMm = Math.max(ultimo.ateMm, p.ateMm);
      else juntos.push({ ...p });
    }
    return { type: 'DeleteWallStretch', wallId, trechos: juntos };
  });
}

export interface OpcoesDeExcluirVaos {
  /**
   * Preferência "Juntar ambientes: manter as pontas de parede" (`planta.lancamento.pontasAoJuntar`; no app o padrão é LIGADA desde 15/12/2026 — quem chama passa o valor):
   * ligada, fica só a ponta entre o vão e uma porta que fica (16/12/2026: "colunete somente se houver porta"); o lado
   * sem porta sai até o fim do lado comum, como com ela desligada.
   */
  manterPontas?: boolean;
}

export function planoDeExcluirVaos(
  model: BlueprintModel,
  openingIds: readonly ObjectId[],
  { manterPontas = false }: OpcoesDeExcluirVaos = {},
): PlanoDeExcluirVaos {
  const ids = new Set(openingIds);
  const aberturas = model.openings.filter((o) => ids.has(o.id));
  const vaos = aberturas.filter((o) => o.kind === 'passage');
  const outras = aberturas.filter((o) => o.kind !== 'passage');
  const fecharOutras: Command[] = outras.map((o) => ({ type: 'DeleteOpening', openingId: o.id }));

  const parede = { comandos: aberturas.map((o): Command => ({ type: 'DeleteOpening', openingId: o.id })) };

  const paredeDe = (o: Opening) => model.walls.find((w) => w.id === o.wallId);
  const doVao = vaos.map((o) => ({ wallId: o.wallId, deMm: o.offsetMm, ateMm: o.offsetMm + o.widthMm }));
  const gesto = [...fecharOutras, ...trechosPorParede(doVao)];
  const gestoDoJuntar = [
    ...fecharOutras,
    ...trechosPorParede(vaos.flatMap((o) => {
      const w = paredeDe(o);
      return w ? [{ wallId: o.wallId, ...trechoSemPontas(model, w, o, ids, manterPontas) }] : [];
    })),
  ];

  const curva = vaos.some((o) => paredeDe(o)?.arco);

  // SEPARADOR — no eixo do trecho; parede curva não tem um eixo reto onde traçar.
  let separador: PlanoDeExcluirVaos['SEPARADOR'];
  if (curva) separador = { motivo: 'Parede curva: o separador é reto e não acompanha a curva do vão' };
  else {
    const linhas: Command[] = vaos.flatMap((o): Command[] => {
      const w = paredeDe(o);
      if (!w) return [];
      return [{ type: 'AddBoundary', levelId: w.levelId, a: noEixo(w.a, w.b, o.offsetMm), b: noEixo(w.a, w.b, o.offsetMm + o.widthMm), kind: 'DIVISA' }];
    });
    const comandos = [...gesto, ...linhas];
    try {
      aplicarLote(model, comandos);
      separador = { comandos };
    } catch (e) {
      separador = { motivo: motivoDoErro(e) };
    }
  }

  return { PAREDE: parede, SEPARADOR: separador, JUNTAR: planoDeJuntar(model, vaos, gestoDoJuntar, paredeDe) };
}

/** Juntar: os dois lados de cada vão têm de ser ambiente, e nenhum cômodo com nome pode deixar de fechar. */
function planoDeJuntar(
  model: BlueprintModel,
  vaos: Opening[],
  gesto: Command[],
  paredeDe: (o: Opening) => BlueprintModel['walls'][number] | undefined,
): PlanoDeExcluirVaos['JUNTAR'] {
  for (const o of vaos) {
    const w = paredeDe(o);
    if (!w) continue;
    const [x, y] = ambientesDosLados(model, w, o);
    if (!x || !y) {
      return { motivo: 'Vão de fachada: não há ambiente do outro lado — o cômodo se abriria para fora' };
    }
  }
  const plano = planoComNomesJuntados(model, gesto);
  let depois: BlueprintModel;
  try {
    depois = aplicarLote(model, plano.comandos).model;
  } catch (e) {
    return { motivo: motivoDoErro(e) };
  }
  for (const l of model.labels) {
    if (!l.name) continue;
    const tinha = model.spaces.some((s) => s.levelId === l.levelId && dentroDoAmbiente(s, l.at));
    const tem = depois.spaces.some((s) => s.levelId === l.levelId && dentroDoAmbiente(s, l.at));
    if (tinha && !tem) return { motivo: `O ambiente "${l.name}" deixaria de fechar` };
  }
  return plano;
}
