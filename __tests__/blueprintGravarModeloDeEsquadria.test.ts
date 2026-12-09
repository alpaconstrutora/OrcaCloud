/**
 * GRAVAR O MODELO DE ESQUADRIA E PERGUNTAR PELAS PEÇAS — editor de modelos, 3b (09/12/2026). Decisão do usuário
 * (caminho A): ao gravar, "N peças deste desenho usam a P1 — atualizar?". Gravar: primeiro as exclusões, depois as
 * variações existentes (pelo id), por fim as novas. Só então a pergunta; "Só o modelo" não toca no desenho; a peça que
 * não coube com a medida nova é avisada, nunca calada.
 */
import { describe, expect, it, vi } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { gravarGrupoDeEsquadria, paresDaGravacao, type DepsDaGravacao, type GravacaoDoGrupo } from '../utils/blueprintGravarModeloDeEsquadria';
import type { TipoDeEsquadria } from '../services/blueprintOpeningTypeService';

const esq = (id: string, nome: string, widthMm: number, extra: Partial<TipoDeEsquadria> = {}): TipoDeEsquadria => ({
  id, organizationId: 'o1', nome, kind: 'door', widthMm, heightMm: 2100, sillMm: 0, embutida: false, itemCode: 'ESQ-1', descricao: 'Porta',
  vidro: null, configuracao: null, grupo: 'P1', active: true, createdAt: '', updatedAt: '', ...extra,
});
const dados = (t: TipoDeEsquadria, mudar: Partial<TipoDeEsquadria> = {}) => {
  const { id: _i, organizationId: _o, active: _a, createdAt: _c, updatedAt: _u, ...d } = { ...t, ...mudar };
  return d;
};

const A = esq('a', 'P1 · 70', 700);
const B = esq('b', 'P1 · 80', 800);

/** Duas "P1 · 70" numa parede longa e uma numa parede de 1 m (onde 950 não cabe). */
function desenho(): BlueprintModel {
  const n = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = n.levels[0].id;
  const w = applyBatch(n, [
    { type: 'AddWall', levelId: t, a: point(0, 0), b: point(6000, 0), thicknessMm: 150, heightMm: 2800 },
    { type: 'AddWall', levelId: t, a: point(0, 3000), b: point(1000, 3000), thicknessMm: 150, heightMm: 2800 },
  ]).model;
  const e = { nome: 'P1 · 70', itemCode: 'ESQ-1', descricao: 'Porta' };
  return applyBatch(w, [
    { type: 'AddOpening', wallId: w.walls[0].id, kind: 'door', offsetMm: 500, widthMm: 700, heightMm: 2100, sillMm: 0, esquadria: e },
    { type: 'AddOpening', wallId: w.walls[0].id, kind: 'door', offsetMm: 3000, widthMm: 700, heightMm: 2100, sillMm: 0, esquadria: e },
    { type: 'AddOpening', wallId: w.walls[1].id, kind: 'door', offsetMm: 100, widthMm: 700, heightMm: 2100, sillMm: 0, esquadria: e },
  ]).model;
}

function deps(model: BlueprintModel | null, resposta = true, recusa: string | null = null) {
  const ordem: string[] = [];
  const aplicados: Command[][] = [];
  const avisos: string[] = [];
  const d: DepsDaGravacao = {
    excluir: vi.fn(async (id: string) => void ordem.push(`excluir ${id}`)),
    atualizar: vi.fn(async (id: string) => void ordem.push(`atualizar ${id}`)),
    criar: vi.fn(async (lista) => void ordem.push(`criar ${lista.map((x) => x.nome).join(',')}`)),
    model: () => model,
    perguntar: vi.fn(async () => resposta),
    aplicar: (c) => {
      aplicados.push(c);
      return recusa;
    },
    avisar: (t) => void avisos.push(t),
  };
  return { d, ordem, aplicados, avisos };
}

describe('gravar o modelo de esquadria', () => {
  it('grava as exclusões, depois as variações existentes, por fim as novas', async () => {
    const g: GravacaoDoGrupo = {
      organizationId: 'o1',
      linhas: [{ id: 'b', dados: dados(B) }, { id: null, dados: dados(B, { nome: 'P1 · 90', widthMm: 900 }) }],
      excluidos: ['a'],
      antes: [A, B],
    };
    const { d, ordem } = deps(null);
    await gravarGrupoDeEsquadria(g, d);
    expect(ordem).toEqual(['excluir a', 'atualizar b', 'criar P1 · 90']);
  });

  it('o par antes → depois sai só das variações que já existiam; porta de correr embutida não leva folhas', () => {
    const C = esq('c', 'PC', 2000, { kind: 'sliding', configuracao: { folhas: [{ mecanismo: 'CORRER', larguraPct: 50 }, { mecanismo: 'FIXA', larguraPct: 50 }] } });
    const g: GravacaoDoGrupo = {
      organizationId: 'o1',
      linhas: [{ id: 'c', dados: dados(C, { embutida: true }) }, { id: null, dados: dados(B) }],
      excluidos: [],
      antes: [C],
    };
    const pares = paresDaGravacao(g);
    expect(pares).toHaveLength(1);
    expect(pares[0].antes.nome).toBe('PC');
    expect(pares[0].depois).toMatchObject({ embutida: true, configuracao: null });
  });

  it('o desenho usa o modelo: pergunta quantas peças; "Atualizar" aplica num lote e avisa a que não coube', async () => {
    const m = desenho();
    const g: GravacaoDoGrupo = { organizationId: 'o1', linhas: [{ id: 'a', dados: dados(A, { widthMm: 950, itemCode: 'ESQ-9' }) }], excluidos: [], antes: [A] };
    const { d, aplicados, avisos } = deps(m);
    await gravarGrupoDeEsquadria(g, d);
    expect(d.perguntar).toHaveBeenCalledWith(3, 'P1');
    expect(aplicados).toHaveLength(1);
    const novo = applyBatch(m, aplicados[0]).model;
    expect(novo.openings.map((o) => [o.widthMm, o.esquadria?.itemCode])).toEqual([[950, 'ESQ-9'], [950, 'ESQ-9'], [700, 'ESQ-9']]);
    expect(avisos.join(' ')).toMatch(/1 peça\(s\) ficaram com as medidas antigas/);
  });

  it('o desenho recusou o lote: avisa, com o motivo, que nada mudou no desenho', async () => {
    const g: GravacaoDoGrupo = { organizationId: 'o1', linhas: [{ id: 'a', dados: dados(A, { itemCode: 'ESQ-9' }) }], excluidos: [], antes: [A] };
    const { d, avisos } = deps(desenho(), true, 'desenho somente leitura');
    await gravarGrupoDeEsquadria(g, d);
    expect(avisos).toEqual(['O modelo foi gravado, mas o desenho recusou a atualização das peças (desenho somente leitura) — elas ficaram como estavam.']);
  });

  it('"Só o modelo" não toca no desenho', async () => {
    const g: GravacaoDoGrupo = { organizationId: 'o1', linhas: [{ id: 'a', dados: dados(A, { widthMm: 750 }) }], excluidos: [], antes: [A] };
    const { d, aplicados } = deps(desenho(), false);
    await gravarGrupoDeEsquadria(g, d);
    expect(d.perguntar).toHaveBeenCalled();
    expect(aplicados).toEqual([]);
  });

  it('nenhuma peça usa o modelo (ou não há desenho aberto): não pergunta', async () => {
    const g: GravacaoDoGrupo = { organizationId: 'o1', linhas: [{ id: 'b', dados: dados(B, { widthMm: 850 }) }], excluidos: [], antes: [B] };
    const semPecas = deps(desenho());
    await gravarGrupoDeEsquadria(g, semPecas.d);
    expect(semPecas.d.perguntar).not.toHaveBeenCalled();
    const semDesenho = deps(null);
    await gravarGrupoDeEsquadria(g, semDesenho.d);
    expect(semDesenho.d.perguntar).not.toHaveBeenCalled();
  });
});
