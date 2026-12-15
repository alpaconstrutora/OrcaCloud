/**
 * Painel Pavimentos agrupado por torre (14/12/2026) — docs/planos/2026-12-14-painel-pavimentos-por-torre.md.
 * A torre vem da LIGAÇÃO com os andares do Empreendimento, nunca do nome. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { gruposDosPavimentos, nomeNaTorre } from '../utils/blueprintPavimentosPorTorre';
import type { SituacaoDoPavimento } from '../utils/blueprintAndaresNaPlanta';

const nv = (id: string) => ({ id, uid: `u-${id}`, name: id });
const A = (andar = 1): SituacaoDoPavimento => ({ tipo: 'TORRE', torreId: 'a', torre: 'Torre A', andares: [{ numero: andar, nome: `Andar ${andar}` }] });
const B: SituacaoDoPavimento = { tipo: 'TORRE', torreId: 'b', torre: 'Torre B', andares: [{ numero: 1, nome: 'Andar 1' }] };
const AB: SituacaoDoPavimento = {
  tipo: 'COMPARTILHADO',
  torres: [
    { torreId: 'a', torre: 'Torre A', andares: [{ numero: 0, nome: 'Térreo' }] },
    { torreId: 'b', torre: 'Torre B', andares: [{ numero: 0, nome: 'Térreo' }] },
  ],
};
const SEM: SituacaoDoPavimento = { tipo: 'SEM_TORRE' };

describe('gruposDosPavimentos', () => {
  it('torres por nome, depois compartilhados, depois os não ligados — a ordem de dentro é a recebida', () => {
    const sit: Record<string, SituacaoDoPavimento> = { b2: B, a3: A(3), x: SEM, a2: A(2), t: AB };
    const g = gruposDosPavimentos([nv('b2'), nv('a3'), nv('x'), nv('a2'), nv('t')], (uid) => sit[uid.slice(2)]);
    expect(g?.map((x) => [x.chave, x.rotulo, x.niveis.map((n) => n.id)])).toEqual([
      ['torre:a', 'Torre A', ['a3', 'a2']],
      ['torre:b', 'Torre B', ['b2']],
      ['compartilhados', 'Compartilhados', ['t']],
      ['sem-torre', 'Não ligados aos andares', ['x']],
    ]);
    expect(g?.[0].torre).toBe('Torre A');
    expect(g?.[2].torre).toBeNull();
  });

  it('Torre 10 depois de Torre 2 (ordem natural)', () => {
    const t = (id: string, nome: string): SituacaoDoPavimento => ({ tipo: 'TORRE', torreId: id, torre: nome, andares: [] });
    const sit: Record<string, SituacaoDoPavimento> = { p: t('10', 'Torre 10'), q: t('2', 'Torre 2') };
    expect(gruposDosPavimentos([nv('p'), nv('q')], (uid) => sit[uid.slice(2)])?.map((g) => g.rotulo)).toEqual(['Torre 2', 'Torre 10']);
  });

  it('sem grupo (null): nenhum ligado, torres ainda lendo, ou lista vazia', () => {
    expect(gruposDosPavimentos([nv('a'), nv('b')], () => SEM)).toBeNull();
    expect(gruposDosPavimentos([nv('a'), nv('b')], (uid) => (uid === 'u-a' ? A() : null))).toBeNull();
    expect(gruposDosPavimentos([], () => A())).toBeNull();
  });

  it('grupo vazio não aparece', () => {
    const g = gruposDosPavimentos([nv('a')], () => A());
    expect(g?.map((x) => x.chave)).toEqual(['torre:a']);
  });
});

describe('nomeNaTorre', () => {
  it('tira o prefixo da torre (· - –), sem caixa', () => {
    expect(nomeNaTorre('Torre A · Pavimento 3', 'Torre A')).toBe('Pavimento 3');
    expect(nomeNaTorre('torre a - Térreo', 'Torre A')).toBe('Térreo');
    expect(nomeNaTorre('Torre A – Cobertura', 'Torre A')).toBe('Cobertura');
  });
  it('sem o prefixo, ou sem nada depois dele, fica o nome inteiro', () => {
    expect(nomeNaTorre('Pavimento 3', 'Torre A')).toBe('Pavimento 3');
    expect(nomeNaTorre('Torre AB · Pavimento 3', 'Torre A')).toBe('Torre AB · Pavimento 3');
    expect(nomeNaTorre('Torre A · ', 'Torre A')).toBe('Torre A · ');
    expect(nomeNaTorre('Torre A · Pavimento 3', null)).toBe('Torre A · Pavimento 3');
  });
});
