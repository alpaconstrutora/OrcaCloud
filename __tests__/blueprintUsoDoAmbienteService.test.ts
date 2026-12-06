/**
 * Serviço do catálogo de usos da organização (06/12/2026): lê e grava `blueprint_usos_de_ambiente` na
 * organização DO ESTUDO; nome repetido vira mensagem que a pessoa entende.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const chamadas: { metodo: string; args: unknown[] }[] = [];
type Resposta = { data: unknown; error: { message: string; code?: string } | null };
let resposta: Resposta = { data: null, error: null };
/** Respostas em ordem, uma por consulta; vazia = `resposta`. */
const fila: Resposta[] = [];
const proxima = () => fila.shift() ?? resposta;

function cadeia() {
  const c: Record<string, (...args: unknown[]) => unknown> = {};
  for (const m of ['select', 'eq', 'order', 'insert', 'update', 'delete']) {
    c[m] = (...args: unknown[]) => {
      chamadas.push({ metodo: m, args });
      return c;
    };
  }
  c.single = () => Promise.resolve(proxima());
  c.then = (ok: (v: unknown) => unknown, erro?: (e: unknown) => unknown) => Promise.resolve(proxima()).then(ok, erro);
  return c;
}

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (tabela: string) => {
      chamadas.push({ metodo: 'from', args: [tabela] });
      return cadeia();
    },
  },
}));

import { blueprintUsoDoAmbienteService as servico } from '../services/blueprintUsoDoAmbienteService';

const LINHA = { id: 'u1', organization_id: 'org_1', base: 'ESCRITORIO', rotulo: 'Home office', cor: '#fde68a', padrao: false, oculto: false, ordem: 0 };

beforeEach(() => {
  chamadas.length = 0;
  fila.length = 0;
  resposta = { data: null, error: null };
});

describe('blueprintUsoDoAmbienteService', () => {
  it('lista os usos da organização do estudo', async () => {
    resposta = { data: [LINHA], error: null };
    const r = await servico.listar('org_1');
    expect(chamadas.find((c) => c.metodo === 'from')!.args).toEqual(['blueprint_usos_de_ambiente']);
    expect(chamadas.find((c) => c.metodo === 'eq')!.args).toEqual(['organization_id', 'org_1']);
    expect(r).toEqual([{ id: 'u1', base: 'ESCRITORIO', rotulo: 'Home office', cor: '#fde68a', padrao: false, oculto: false, ordem: 0 }]);
  });

  it('sem id, cria na organização passada, com o rótulo aparado', async () => {
    resposta = { data: LINHA, error: null };
    await servico.salvar('org_1', { base: 'ESCRITORIO', rotulo: '  Home office ', cor: '#fde68a', padrao: false, oculto: false });
    const ins = chamadas.find((c) => c.metodo === 'insert')!;
    expect(ins.args[0]).toMatchObject({ organization_id: 'org_1', base: 'ESCRITORIO', rotulo: 'Home office', padrao: false });
  });

  it('com id, atualiza só aquela linha (rótulo, cor, escondido) — a base não muda', async () => {
    resposta = { data: LINHA, error: null };
    await servico.salvar('org_1', { id: 'u1', base: 'SALA', rotulo: 'Escritório', cor: '#fde68a', padrao: false, oculto: true });
    const upd = chamadas.find((c) => c.metodo === 'update')!;
    expect(upd.args[0]).toEqual(expect.objectContaining({ rotulo: 'Escritório', cor: '#fde68a', oculto: true }));
    expect(upd.args[0]).not.toHaveProperty('base');
    expect(chamadas.filter((c) => c.metodo === 'eq').map((c) => c.args)).toContainEqual(['id', 'u1']);
  });

  it('nome repetido na organização vira mensagem legível', async () => {
    resposta = { data: null, error: { message: 'duplicate key value violates unique constraint "uq_blueprint_uso_rotulo"', code: '23505' } };
    await expect(servico.salvar('org_1', { base: 'SALA', rotulo: 'Sala', cor: '#fde68a', padrao: false, oculto: false })).rejects.toThrow('Já existe um uso com o nome "Sala" nesta organização');
  });

  it('sobrescrever um uso padrão que outra aba já sobrescreveu: relê a linha e atualiza (revisão de 06/12/2026)', async () => {
    const existente = { ...LINHA, id: 'p1', base: 'SALA', rotulo: 'Living', padrao: true };
    fila.push(
      { data: null, error: { message: 'duplicate key value violates unique constraint "uq_blueprint_uso_padrao"', code: '23505' } },
      { data: existente, error: null },
      { data: { ...existente, rotulo: 'Estar' }, error: null },
    );
    const r = await servico.salvar('org_1', { base: 'SALA', rotulo: 'Estar', cor: '#fde68a', padrao: true, oculto: false });
    expect(r).toMatchObject({ id: 'p1', rotulo: 'Estar', padrao: true });
    expect(chamadas.filter((c) => c.metodo === 'eq').map((c) => c.args)).toEqual(
      expect.arrayContaining([['organization_id', 'org_1'], ['base', 'SALA'], ['padrao', true], ['id', 'p1']]),
    );
    expect(chamadas.find((c) => c.metodo === 'update')!.args[0]).toMatchObject({ rotulo: 'Estar' });
  });

  it('excluir apaga pelo id', async () => {
    await servico.excluir('u1');
    expect(chamadas.find((c) => c.metodo === 'delete')).toBeTruthy();
    expect(chamadas.filter((c) => c.metodo === 'eq').map((c) => c.args)).toContainEqual(['id', 'u1']);
  });

  it('erro do banco sobe com contexto', async () => {
    resposta = { data: null, error: { message: 'permission denied' } };
    await expect(servico.listar('org_1')).rejects.toThrow('blueprintUsoDoAmbiente/listar: permission denied');
  });
});
