/**
 * EXCLUIR VÃO LIVRE (07/12/2026) — *"ao excluir um vão o app deve perguntar ao usuário se gera parede ou não"*.
 * Escolha do usuário: **Fechar com parede · Trocar por separador · Juntar os ambientes · Cancelar**.
 *
 * A abertura é um furo numa parede que corre por baixo dela:
 * - **PAREDE** — apagar só a abertura (`DeleteOpening`): a parede fica inteira.
 * - **SEPARADOR** — tirar o trecho de parede do vão (`DeleteWallStretch`, o mesmo comando do Unir) e traçar um
 *   separador `DIVISA` no eixo dele: os cômodos seguem dois, sem material entre eles.
 * - **JUNTAR** — tirar só o trecho: os cômodos dos dois lados viram um, com a regra de nomes do Unir
 *   (`planoComNomesJuntados`: fica a etiqueta do maior).
 *
 * Só o vão livre pergunta; porta, janela e correr saem sempre fechando com parede — e ANTES do trecho, porque o
 * `DeleteWallStretch` troca o id da parede. UM `DeleteWallStretch` por parede, com todos os trechos dela, pelo mesmo
 * motivo. Cada saída que não se aplica volta como `{ motivo }` (o botão desligado diz por quê).
 */
import { aplicarLote, type BlueprintModel, type Command, type ObjectId, type Opening, type Point } from './blueprintKernel';
import { dentroDoAmbiente } from './blueprintUnidades';
import { planoComNomesJuntados, type PlanoComNomesJuntados } from './blueprintUnirAmbientes';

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

export function planoDeExcluirVaos(model: BlueprintModel, openingIds: readonly ObjectId[]): PlanoDeExcluirVaos {
  const ids = new Set(openingIds);
  const aberturas = model.openings.filter((o) => ids.has(o.id));
  const vaos = aberturas.filter((o) => o.kind === 'passage');
  const outras = aberturas.filter((o) => o.kind !== 'passage');
  const fecharOutras: Command[] = outras.map((o) => ({ type: 'DeleteOpening', openingId: o.id }));

  const parede = { comandos: aberturas.map((o): Command => ({ type: 'DeleteOpening', openingId: o.id })) };

  const porParede = new Map<ObjectId, { deMm: number; ateMm: number }[]>();
  for (const o of vaos) porParede.set(o.wallId, [...(porParede.get(o.wallId) ?? []), { deMm: o.offsetMm, ateMm: o.offsetMm + o.widthMm }]);
  const trechos: Command[] = [...porParede].map(([wallId, t]) => ({ type: 'DeleteWallStretch', wallId, trechos: [...t].sort((p, q) => p.deMm - q.deMm) }));
  const gesto = [...fecharOutras, ...trechos];

  const paredeDe = (o: Opening) => model.walls.find((w) => w.id === o.wallId);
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

  return { PAREDE: parede, SEPARADOR: separador, JUNTAR: planoDeJuntar(model, vaos, gesto, paredeDe) };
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
    const meio = noEixo(w.a, w.b, o.offsetMm + o.widthMm / 2);
    const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
    const passo = w.thicknessMm / 2 + 50;
    const n = { x: (-(w.b.y - w.a.y) / len) * passo, y: ((w.b.x - w.a.x) / len) * passo };
    const temAmbiente = (p: Point) => model.spaces.some((s) => s.levelId === w.levelId && dentroDoAmbiente(s, p));
    if (!temAmbiente({ x: meio.x + n.x, y: meio.y + n.y }) || !temAmbiente({ x: meio.x - n.x, y: meio.y - n.y })) {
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
