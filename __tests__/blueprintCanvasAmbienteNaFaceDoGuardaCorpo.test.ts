/**
 * AMBIENTE PELA FACE DO GUARDA-CORPO (14/12/2026, print do Garden): *"quando o ambiente tem varanda, o ambiente está
 * sendo criado pelo eixo da varanda e não pela face interna como todos os outros ambientes"*.
 *
 * O ambiente é derivado nos EIXOS; na tela, a parede pintada por cima cobre a meia espessura e o preenchimento para na
 * face. O guarda-corpo é só traço — o azul do ambiente atravessava a faixa até o eixo. O preenchimento passa a ser
 * recortado fora da faixa de cada guarda-corpo (a mesma do PDF/DXF, `tracosSimplesDoGuardaCorpo`).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { recortarForaDosGuardaCorpos } from '../components/blueprint/BlueprintCanvas';
import type { GuardaCorpo } from '../utils/blueprintKernel';
import { point } from '../utils/blueprintKernel';

type P = { x: number; y: number };

/** Contexto falso que guarda cada recorte (os subcaminhos e a regra) para perguntar se um ponto de tela é pintado. */
function contextoFalso() {
  const recortes: { caminhos: P[][]; regra: string }[] = [];
  let caminhos: P[][] = [];
  let pilha = 0;
  const ctx = {
    save() {
      pilha++;
    },
    restore() {
      pilha--;
    },
    beginPath() {
      caminhos = [];
    },
    moveTo(x: number, y: number) {
      caminhos.push([{ x, y }]);
    },
    lineTo(x: number, y: number) {
      caminhos[caminhos.length - 1].push({ x, y });
    },
    rect(x: number, y: number, w: number, h: number) {
      caminhos.push([{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }]);
    },
    closePath() {},
    clip(regra = 'nonzero') {
      recortes.push({ caminhos: caminhos.map((c) => [...c]), regra });
    },
  };
  const dentro = (p: P, anel: P[]) => {
    let d = false;
    for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
      const a = anel[i];
      const b = anel[j];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) d = !d;
    }
    return d;
  };
  /** Pintado = dentro de TODOS os recortes (cada `clip` intersecta), cada um pela regra par-ímpar. */
  const pintado = (p: P) =>
    recortes.every((r) => {
      expect(r.regra).toBe('evenodd');
      return r.caminhos.filter((c) => dentro(p, c)).length % 2 === 1;
    });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, recortes, pintado, pilha: () => pilha, chamadas: () => recortes.length + pilha };
}

const gc = (over: Partial<GuardaCorpo>): GuardaCorpo => ({
  id: 'grc_1', uid: 'u' as GuardaCorpo['uid'], levelId: 'lvl_1', tipo: 'GUARDA_CORPO', pontos: [point(0, 0), point(3000, 0)],
  alturaMm: 1100, material: 'VIDRO', itemCode: '', descricao: '', ...over,
});
// Tela = mm / 10, y para baixo (como a planta).
const paraTela = (p: P) => ({ x: p.x / 10, y: -p.y / 10 + 500 });

describe('recortarForaDosGuardaCorpos', () => {
  it('o miolo da faixa (entre o eixo e a face interna) NÃO é pintado; o ambiente além da face é', () => {
    const { ctx, pintado } = contextoFalso();
    recortarForaDosGuardaCorpos(ctx, [gc({ espessuraMm: 200 })], [], paraTela, 1000, 1000);
    expect(pintado(paraTela({ x: 1500, y: 50 }))).toBe(false); // meia faixa do lado do ambiente — onde o azul vazava
    expect(pintado(paraTela({ x: 1500, y: -50 }))).toBe(false);
    expect(pintado(paraTela({ x: 1500, y: 300 }))).toBe(true); // dentro da varanda, além da face interna
    expect(pintado(paraTela({ x: 3500, y: 50 }))).toBe(true); // fora do comprimento do guarda-corpo
  });

  it('dois guarda-corpos que se cruzam no canto: a sobreposição também fica de fora', () => {
    const { ctx, pintado } = contextoFalso();
    const a = gc({ id: 'a', pontos: [point(0, 0), point(3000, 0)], espessuraMm: 200 });
    const b = gc({ id: 'b', pontos: [point(0, -500), point(0, 2000)], espessuraMm: 200 });
    recortarForaDosGuardaCorpos(ctx, [a, b], [], paraTela, 1000, 1000);
    expect(pintado(paraTela({ x: 20, y: 20 }))).toBe(false);
    expect(pintado(paraTela({ x: 500, y: 500 }))).toBe(true);
  });

  it('sem guarda-corpo (ou só corrimão): nenhuma chamada ao contexto — o desenho sem varanda fica IDÊNTICO', () => {
    for (const lista of [[], [gc({ tipo: 'CORRIMAO' })]]) {
      const { ctx, recortes, pilha } = contextoFalso();
      expect(recortarForaDosGuardaCorpos(ctx, lista, [], paraTela, 1000, 1000)).toBe(false);
      expect(recortes).toHaveLength(0);
      expect(pilha()).toBe(0);
    }
  });

  it('com guarda-corpo: salva o contexto UMA vez antes de recortar e avisa quem chama (que restaura)', () => {
    const { ctx, pilha } = contextoFalso();
    expect(recortarForaDosGuardaCorpos(ctx, [gc({}), gc({ id: 'b' })], [], paraTela, 1000, 1000)).toBe(true);
    expect(pilha()).toBe(1);
  });

  it('sem espessura: a nominal (a mesma da área útil); corrimão não recorta', () => {
    const { ctx, pintado, recortes } = contextoFalso();
    recortarForaDosGuardaCorpos(ctx, [gc({}), gc({ id: 'c', tipo: 'CORRIMAO', pontos: [point(0, 1000), point(3000, 1000)] })], [], paraTela, 1000, 1000);
    expect(recortes).toHaveLength(1);
    expect(pintado(paraTela({ x: 1500, y: 20 }))).toBe(false);
    expect(pintado(paraTela({ x: 1500, y: 40 }))).toBe(true);
    expect(pintado(paraTela({ x: 1500, y: 1000 }))).toBe(true);
  });
});

describe('BlueprintCanvas: o preenchimento do ambiente e o realce da ferramenta Ambiente usam o recorte', () => {
  const fonte = readFileSync(resolve(__dirname, '../components/blueprint/BlueprintCanvas.tsx'), 'utf8');
  it('o laço "Ambientes derivados" recorta antes de pintar e devolve o contexto depois', () => {
    const i = fonte.indexOf('// Ambientes derivados — pintados antes das paredes');
    const trecho = fonte.slice(i, fonte.indexOf('// F7 — REGIÕES NO PLANO DE FUNDO', i));
    expect(trecho).toMatch(/recortarForaDosGuardaCorpos\(ctx, guardaCorpos, paredesDoNivel/);
    expect(trecho.indexOf('recortarForaDosGuardaCorpos(')).toBeLessThan(trecho.indexOf("ctx.fill('evenodd')"));
    expect(trecho).toMatch(/const recortou = recortarForaDosGuardaCorpos\(/);
    expect(trecho).toMatch(/if \(recortou\) ctx\.restore\(\)/);
  });
  it('o realce do ambiente sob o cursor também', () => {
    const i = fonte.indexOf('// AMBIENTE SOB O CURSOR (F2)');
    const trecho = fonte.slice(i, i + 1500);
    expect(trecho).toMatch(/recortarForaDosGuardaCorpos\(ctx, guardaCorpos, paredesDoNivel/);
  });
});
