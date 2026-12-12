/**
 * MODELOS 3D PROCEDURAIS (12/12/2026, `docs/planos/2026-12-12-tipos-novos-de-componente.md`): o tipo sem `.glb` ganha
 * um modelo montado em código, uma entrada por tipo. Aqui a TABELA pura (mm, sem three): tudo dentro da caixa da peça,
 * a caixa inteira ocupada, toda fatia declarada e toda parte do tipo pintando alguma coisa.
 */
import { describe, expect, it } from 'vitest';
import { CATALOGO_DE_COMPONENTES, PARTES_DO_COMPONENTE, type TipoDeComponente } from '../utils/blueprintKernel';
import { MODELOS_PROCEDURAIS, caixaDaPrimitiva, parteDaFatiaProcedural, primitivasDoTipo } from '../utils/blueprintModelosProcedurais';

const TIPOS = Object.keys(MODELOS_PROCEDURAIS) as TipoDeComponente[];
const MEDIDAS = (t: TipoDeComponente) => {
  const f = CATALOGO_DE_COMPONENTES[t];
  return [
    [f.larguraMm, f.profundidadeMm, f.alturaMm],
    [Math.round(f.larguraMm * 1.5), Math.round(f.profundidadeMm * 0.8), Math.round(f.alturaMm * 1.2)],
    [Math.round(f.larguraMm * 0.7), Math.round(f.profundidadeMm * 1.3), Math.round(f.alturaMm * 0.8)],
  ] as const;
};

describe('modelos procedurais — a tabela', () => {
  it('os quatro tipos novos têm modelo procedural', () => {
    expect(TIPOS.sort()).toEqual(['BANHEIRA', 'BIDE', 'CHURRASQUEIRA', 'CUBA_APOIO']);
  });

  it('toda primitiva cabe na caixa da peça e, juntas, ocupam a caixa inteira (padrão e esticada)', () => {
    for (const t of TIPOS) {
      for (const [L, P, H] of MEDIDAS(t)) {
        const ps = primitivasDoTipo(t, L, P, H);
        expect(ps.length, t).toBeGreaterThanOrEqual(2);
        const u = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity };
        for (const p of ps) {
          const c = caixaDaPrimitiva(p);
          for (const v of Object.values(c)) expect(Number.isFinite(v), `${t} ${p.pedaco}`).toBe(true);
          expect(c.x0, `${t} ${p.pedaco}`).toBeGreaterThanOrEqual(-1e-6);
          expect(c.y0, `${t} ${p.pedaco}`).toBeGreaterThanOrEqual(-1e-6);
          expect(c.z0, `${t} ${p.pedaco}`).toBeGreaterThanOrEqual(-1e-6);
          expect(c.x1, `${t} ${p.pedaco}`).toBeLessThanOrEqual(L + 1e-6);
          expect(c.y1, `${t} ${p.pedaco}`).toBeLessThanOrEqual(P + 1e-6);
          expect(c.z1, `${t} ${p.pedaco}`).toBeLessThanOrEqual(H + 1e-6);
          expect(c.x1 - c.x0, `${t} ${p.pedaco}`).toBeGreaterThan(0);
          expect(c.z1 - c.z0, `${t} ${p.pedaco}`).toBeGreaterThan(0);
          u.x0 = Math.min(u.x0, c.x0); u.y0 = Math.min(u.y0, c.y0); u.z0 = Math.min(u.z0, c.z0);
          u.x1 = Math.max(u.x1, c.x1); u.y1 = Math.max(u.y1, c.y1); u.z1 = Math.max(u.z1, c.z1);
        }
        expect(u.x0, t).toBeCloseTo(0, 6);
        expect(u.y0, t).toBeCloseTo(0, 6);
        expect(u.z0, t).toBeCloseTo(0, 6);
        expect(u.x1, t).toBeCloseTo(L, 6);
        expect(u.y1, t).toBeCloseTo(P, 6);
        expect(u.z1, t).toBeCloseTo(H, 6);
      }
    }
  });

  it('toda fatia usada é declarada; toda parte declarada é do tipo; toda parte do tipo pinta alguma fatia usada', () => {
    for (const t of TIPOS) {
      const m = MODELOS_PROCEDURAIS[t]!;
      const f = CATALOGO_DE_COMPONENTES[t];
      const usadas = new Set(primitivasDoTipo(t, f.larguraMm, f.profundidadeMm, f.alturaMm).map((p) => p.fatia));
      for (const fatia of usadas) expect(m.fatias[fatia], `${t}: ${fatia}`).toBeDefined();
      for (const [nome, d] of Object.entries(m.fatias)) if (d.parte) expect(PARTES_DO_COMPONENTE[t], `${t}: ${nome}`).toContain(d.parte);
      for (const parte of PARTES_DO_COMPONENTE[t]) {
        expect([...usadas].some((x) => m.fatias[x].parte === parte), `${t}: ${parte}`).toBe(true);
      }
    }
  });

  it('a parte da fatia: a louça é CORPO, o metal não pinta; churrasqueira separa a frente; tipo sem procedural = undefined', () => {
    expect(parteDaFatiaProcedural('BANHEIRA', 'louca')).toBe('CORPO');
    expect(parteDaFatiaProcedural('BANHEIRA', 'metal')).toBeNull();
    expect(parteDaFatiaProcedural('CHURRASQUEIRA', 'corpo')).toBe('CORPO');
    expect(parteDaFatiaProcedural('CHURRASQUEIRA', 'frente')).toBe('FRENTE');
    expect(parteDaFatiaProcedural('CHURRASQUEIRA', 'refratario')).toBeNull();
    expect(parteDaFatiaProcedural('CHURRASQUEIRA', 'inexistente')).toBeNull();
    expect(parteDaFatiaProcedural('VASO', 'louca')).toBeUndefined();
  });

  it('a frente fica na FRENTE da peça (y = 0, a mesma da planta) e a chaminé no fundo', () => {
    const ps = primitivasDoTipo('CHURRASQUEIRA', 900, 600, 2000);
    const frente = ps.filter((p) => p.fatia === 'frente').map(caixaDaPrimitiva);
    expect(frente.length).toBeGreaterThan(0);
    for (const c of frente) expect(c.y0).toBe(0);
    const chamine = caixaDaPrimitiva(ps.find((p) => p.pedaco === 'chamine')!);
    expect(chamine.y1).toBe(600);
    expect(chamine.z1).toBe(2000);
  });
});
