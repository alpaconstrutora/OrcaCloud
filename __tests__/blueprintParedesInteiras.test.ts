/**
 * PAREDES INTEIRAS (18/12/2026, kernel 0.134.0). Pedido: entre duas áreas comuns a parede dividia pelo eixo — mas a
 * parede que "cria" o elevador (ou a escada, o shaft) é dele. Decisão do usuário: *"o usuário pudesse escolher se o
 * ambiente que está dividido pelo eixo deve ser pela face ou não … não gera erro para o app"* — a marca é do AMBIENTE,
 * vale SÓ entre áreas comuns; unidade × unidade (eixo) e unidade × área comum (a unidade fica com a parede) não mudam.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, canonicalPayload, modelFromCanonicalPayload, parseCanonicalPayload, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { contornoDasUnidades, tracadoDoContorno } from '../utils/blueprintUnidades';
import { andarComDoisAptos } from './fixtures/andarComDoisAptos';

function andar(unidades: Record<string, string[]>, inteiras: string[]) {
  const { m: m0, levelId, id } = andarComDoisAptos();
  let m = applyBatch(m0, Object.keys(unidades).map((numero) => ({ type: 'AddUnidade', numero }) as Command)).model;
  for (const [numero, nomes] of Object.entries(unidades)) {
    const u = m.unidades.find((x) => x.numero === numero)!.id;
    for (const n of nomes) m = applyCommand(m, { type: 'SetUnidadeDoAmbiente', spaceId: id(n), unidadeId: u }).model;
  }
  const etiqueta = (nome: string, mm: BlueprintModel) => mm.labels.find((l) => l.uid === mm.spaces.find((s) => s.id === id(nome))!.labelUid)!;
  for (const n of inteiras) m = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(n, m).id, paredesInteiras: true }).model;
  return { m, levelId, etiqueta: (n: string) => etiqueta(n, m) };
}

/** Onde corre o tracejado na parede x = 6000 entre Sala A (x < 6000) e Dorm A (x > 6000), parede de 150. */
function xDaDivisa(m: BlueprintModel, levelId: string): number[] {
  const trechos = contornoDasUnidades(m, levelId).filter((t) => t.a.x === 6000 && t.b.x === 6000 && Math.max(t.a.y, t.b.y) <= 3000);
  return [...new Set(tracadoDoContorno(trechos).flatMap((p) => [Math.round(p.a.x), Math.round(p.b.x)]))];
}

describe('paredes inteiras (área comum × área comum)', () => {
  it('sem marca: no eixo, como antes', () => {
    const { m, levelId } = andar({}, []);
    expect(xDaDivisa(m, levelId)).toEqual([6000]);
  });

  it('a área comum marcada fica com a parede inteira: o tracejado vai para a face do lado da outra', () => {
    const { m, levelId } = andar({}, ['Dorm A']);
    expect(xDaDivisa(m, levelId)).toEqual([5925]);
    const outra = andar({}, ['Sala A']);
    expect(xDaDivisa(outra.m, outra.levelId)).toEqual([6075]);
  });

  it('as duas marcadas: no eixo', () => {
    const { m, levelId } = andar({}, ['Sala A', 'Dorm A']);
    expect(xDaDivisa(m, levelId)).toEqual([6000]);
  });

  it('contra unidade a marca não muda nada: a unidade fica com a parede', () => {
    const { m, levelId } = andar({ '101': ['Sala A'] }, ['Dorm A']);
    expect(xDaDivisa(m, levelId)).toEqual([6075]);
  });

  it('a marca grava no canônico só quando ligada, e desliga com false', () => {
    const { m, etiqueta } = andar({}, ['Dorm A']);
    const volta = modelFromCanonicalPayload(parseCanonicalPayload(JSON.parse(JSON.stringify(canonicalPayload(m)))));
    expect(volta.labels.find((l) => l.uid === etiqueta('Dorm A').uid)!.paredesInteiras).toBe(true);
    const sem = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta('Dorm A').id, paredesInteiras: false }).model;
    expect('paredesInteiras' in sem.labels.find((l) => l.uid === etiqueta('Dorm A').uid)!).toBe(false);
    expect(JSON.stringify(canonicalPayload(sem))).not.toContain('paredesInteiras');
  });
});
