/**
 * ÁGUA QUENTE DA PEÇA (12/12/2026 — `docs/planos/2026-12-12-agua-quente-e-mobiliario-tipos-novos.md`).
 *
 * "Água quente: a banheira e o bidê hoje pedem só água fria e esgoto. Devem pedir também água quente?" — "Sim, o
 * usuario decide". A banheira e o bidê ganham `aguaQuente` (kernel 0.123.0): a escolha do usuário; ausente = o padrão
 * (a hipótese `aguaQuenteEm`, que liga os dois). A água quente entra pelo caminho de sempre — `pontosDaLouca`, o aviso
 * "sem ponto (…)" e o quantitativo dos terminais. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  canonicalPayload,
  emptyModel,
  modelFromCanonicalPayload,
  parseCanonicalPayload,
  point,
  snapshotHash,
  TIPOS_COM_ESCOLHA_DE_AGUA_QUENTE,
  type BlueprintModel,
  type Command,
  type Componente,
  type TipoDeComponente,
} from '../utils/blueprintKernel';
import { aguaQuenteDaPeca, HIPOTESES_PONTOS_PADRAO, pontosDaLouca } from '../utils/blueprintPontosHidraulicos';
import { marcasDeVerificacao } from '../utils/blueprintVerificacaoRede';

function comPeca(tipoId: TipoDeComponente, extra: Record<string, unknown> = {}): { m: BlueprintModel; c: Componente } {
  const m0 = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }]).model;
  const t = m0.levels[0].id;
  const m = applyBatch(m0, [
    { type: 'AddWall', levelId: t, a: point(0, 0), b: point(4000, 0), thicknessMm: 150, heightMm: 2800 },
    { type: 'AddComponente', levelId: t, tipoId, at: point(1500, 600), ...extra } as Command,
  ]).model;
  return { m, c: m.componentes![0] };
}
const set = (m: BlueprintModel, c: Componente, campos: Record<string, unknown>) =>
  applyBatch(m, [{ type: 'SetComponenteProps', componenteId: c.id, ...campos } as Command]).model;

describe('água quente da peça — o kernel', () => {
  it('só a banheira e o bidê escolhem', () => {
    expect([...TIPOS_COM_ESCOLHA_DE_AGUA_QUENTE]).toEqual(['BANHEIRA', 'BIDE']);
  });

  it('nasce com a escolha; sem ela, a chave não existe', () => {
    expect(comPeca('BANHEIRA', { aguaQuente: false }).c.aguaQuente).toBe(false);
    expect(comPeca('BIDE', { aguaQuente: true }).c.aguaQuente).toBe(true);
    expect('aguaQuente' in comPeca('BANHEIRA').c).toBe(false);
    expect('aguaQuente' in comPeca('BANHEIRA', { aguaQuente: null }).c).toBe(false);
  });

  it('troca e limpa pelo SetComponenteProps', () => {
    const { m, c } = comPeca('BANHEIRA');
    const desligada = set(m, c, { aguaQuente: false });
    expect(desligada.componentes![0].aguaQuente).toBe(false);
    const ligada = set(desligada, c, { aguaQuente: true });
    expect(ligada.componentes![0].aguaQuente).toBe(true);
    const limpa = set(ligada, c, { aguaQuente: null });
    expect('aguaQuente' in limpa.componentes![0]).toBe(false);
  });

  it('noutro tipo o kernel recusa; trocar o tipo sem trazê-la a tira', () => {
    expect(() => comPeca('LAVATORIO', { aguaQuente: true })).toThrow(/água quente/);
    const { m, c } = comPeca('BANHEIRA', { aguaQuente: false });
    expect(() => set(m, c, { tipoId: 'VASO', aguaQuente: false })).toThrow(/água quente/);
    expect('aguaQuente' in set(m, c, { tipoId: 'VASO' }).componentes![0]).toBe(false);
    expect('aguaQuente' in set(m, c, { tipoId: 'BIDE' }).componentes![0]).toBe(false);
    expect(set(m, c, { tipoId: 'BIDE', aguaQuente: false }).componentes![0].aguaQuente).toBe(false);
  });

  it('o payload leva a escolha e volta com ela; sem a escolha, o payload (e o hash) é o de antes', () => {
    const { m } = comPeca('BANHEIRA', { aguaQuente: false });
    expect(canonicalPayload(m)).toContain('"aguaQuente":false');
    const volta = modelFromCanonicalPayload(parseCanonicalPayload(canonicalPayload(m)));
    expect(volta.componentes![0].aguaQuente).toBe(false);
    const sem = comPeca('BANHEIRA').m;
    expect(canonicalPayload(sem)).not.toContain('aguaQuente');
    expect(snapshotHash(sem)).not.toBe(snapshotHash(m));
  });
});

describe('água quente da peça — os pontos (o caminho de sempre)', () => {
  it('o padrão liga a banheira e o bidê (a hipótese de projeto); o chuveiro segue como estava', () => {
    expect(HIPOTESES_PONTOS_PADRAO.aguaQuenteEm).toEqual(expect.arrayContaining(['BANHEIRA', 'BIDE', 'CHUVEIRO', 'LAVATORIO', 'PIA_COZINHA']));
  });

  it('sem escolha: banheira e bidê lançam fria, quente e esgoto; desligada, só fria e esgoto', () => {
    for (const t of ['BANHEIRA', 'BIDE'] as const) {
      const padrao = comPeca(t);
      expect(pontosDaLouca(padrao.m, padrao.c).map((x) => x.disciplina).sort(), t).toEqual(['AGUA_FRIA', 'AGUA_QUENTE', 'ESGOTO']);
      expect(pontosDaLouca(padrao.m, padrao.c).every((x) => x.tipoHidraulico === t), t).toBe(true);
      const sem = comPeca(t, { aguaQuente: false });
      expect(pontosDaLouca(sem.m, sem.c).map((x) => x.disciplina).sort(), t).toEqual(['AGUA_FRIA', 'ESGOTO']);
    }
  });

  it('a escolha da peça vale sobre a hipótese — nos dois sentidos', () => {
    const semAqNoProjeto = { ...HIPOTESES_PONTOS_PADRAO, aguaQuenteEm: [] };
    const padrao = comPeca('BANHEIRA');
    expect(pontosDaLouca(padrao.m, padrao.c, semAqNoProjeto).map((x) => x.disciplina)).not.toContain('AGUA_QUENTE');
    const ligada = comPeca('BANHEIRA', { aguaQuente: true });
    expect(pontosDaLouca(ligada.m, ligada.c, semAqNoProjeto).map((x) => x.disciplina)).toContain('AGUA_QUENTE');
  });

  it('a quente nasce na cota da ficha e ao lado da fria (o par do misturador), como no lavatório', () => {
    const { m, c } = comPeca('BANHEIRA');
    const cmds = pontosDaLouca(m, c, { ...HIPOTESES_PONTOS_PADRAO, afastamentoFriaQuenteMm: 150 });
    const fria = cmds.find((x) => x.disciplina === 'AGUA_FRIA')!;
    const quente = cmds.find((x) => x.disciplina === 'AGUA_QUENTE')!;
    expect(quente.cotaMm).toBe(550);
    expect(Math.round(Math.hypot(quente.at.x - fria.at.x, quente.at.y - fria.at.y))).toBe(150);
  });

  it('aguaQuenteDaPeca: o que a peça pede (escolha, senão o padrão); null em tipo sem escolha', () => {
    expect(aguaQuenteDaPeca(comPeca('BANHEIRA').c)).toBe(true);
    expect(aguaQuenteDaPeca(comPeca('BIDE', { aguaQuente: false }).c)).toBe(false);
    expect(aguaQuenteDaPeca(comPeca('BANHEIRA').c, { ...HIPOTESES_PONTOS_PADRAO, aguaQuenteEm: [] })).toBe(false);
    expect(aguaQuenteDaPeca(comPeca('LAVATORIO').c)).toBeNull();
  });

  it('o aviso da planta: "água fria, água quente, esgoto" ligada; "água fria, esgoto" desligada; some com os pontos lançados', () => {
    const ligada = comPeca('BANHEIRA');
    const aviso = (m: BlueprintModel) => marcasDeVerificacao(m).find((x) => x.tipo === 'LOUCA_SEM_PONTO')?.texto ?? null;
    expect(aviso(ligada.m)).toBe('sem ponto (água fria, água quente, esgoto)');
    expect(aviso(comPeca('BIDE', { aguaQuente: false }).m)).toBe('sem ponto (água fria, esgoto)');
    const lancados = applyBatch(ligada.m, pontosDaLouca(ligada.m, ligada.c)).model;
    expect(aviso(lancados)).toBeNull();
    // Ligar depois de lançar só a fria e o esgoto: o aviso pede só a quente.
    const so = comPeca('BIDE', { aguaQuente: false });
    const semQuente = applyBatch(so.m, pontosDaLouca(so.m, so.c)).model;
    expect(aviso(semQuente)).toBeNull();
    const religada = set(semQuente, so.c, { aguaQuente: true });
    expect(aviso(religada)).toBe('sem ponto (água quente)');
    expect(pontosDaLouca(religada, religada.componentes![0]).map((x) => x.disciplina)).toEqual(['AGUA_QUENTE']);
  });
});

// ─── O modelo do componente carrega a escolha (editor de modelos → peça) ────────
import { camposDoComponente, propriedadesDoComponente, type PropriedadesDeComponente } from '../utils/blueprintTipos';
import { comandoDoModelo } from '../utils/blueprintAplicarModelo';
import { propriedadesDasVariacoes, validarGrupoDoCatalogo } from '../utils/blueprintVariacoesDoCatalogo';
import { comandosParaAtualizarPecasDoCatalogo } from '../utils/blueprintGravarModeloDoCatalogo';

const banheiraModelo = (extra: Partial<PropriedadesDeComponente> = {}): PropriedadesDeComponente => ({
  familia: 'COMPONENTE',
  tipoId: 'BANHEIRA',
  familiaDoComponente: 'LOUCA',
  larguraMm: 1700,
  profundidadeMm: 750,
  alturaMm: 550,
  grupo: 'Banheira R',
  ...extra,
});

describe('água quente da peça — o modelo', () => {
  it('propriedadesDoComponente leva a escolha da peça; camposDoComponente a devolve (sem escolha = null, o padrão)', () => {
    const { c } = comPeca('BANHEIRA', { aguaQuente: false });
    expect(propriedadesDoComponente(c).aguaQuente).toBe(false);
    expect('aguaQuente' in propriedadesDoComponente(comPeca('BANHEIRA').c)).toBe(false);
    expect(camposDoComponente(banheiraModelo({ aguaQuente: false })).aguaQuente).toBe(false);
    expect(camposDoComponente(banheiraModelo()).aguaQuente).toBeNull();
    // Tipo sem a escolha: a chave nem vai (o kernel recusaria).
    expect('aguaQuente' in camposDoComponente({ ...banheiraModelo(), tipoId: 'VASO' })).toBe(false);
  });

  it('aplicar o modelo grava a escolha na peça; o modelo sem escolha devolve a peça ao padrão', () => {
    const { m, c } = comPeca('BANHEIRA');
    const peca = { familia: 'COMPONENTE' as const, id: c.id, tipoId: c.tipoId };
    const comEscolha = applyBatch(m, [comandoDoModelo(peca, 'Banheira R · 170', banheiraModelo({ aguaQuente: false }))]).model;
    expect(comEscolha.componentes![0]).toMatchObject({ aguaQuente: false, modelo: 'Banheira R · 170' });
    const semEscolha = applyBatch(comEscolha, [comandoDoModelo(peca, 'Banheira S · 170', banheiraModelo())]).model;
    expect('aguaQuente' in semEscolha.componentes![0]).toBe(false);
  });

  it('as variações gravam a escolha (só na banheira/bidê); validar recusa noutro tipo', () => {
    const comum = { tipoId: 'BIDE' as const, familiaDoComponente: 'LOUCA' as const, cotaMm: 0, aguaQuente: false };
    const [v] = propriedadesDasVariacoes('COMPONENTE', 'Bidê R', comum, [{ id: null, nome: 'Bidê R · 36', larguraMm: 360, profundidadeMm: 560, alturaMm: 400 }]);
    expect((v.propriedades as PropriedadesDeComponente).aguaQuente).toBe(false);
    const [semEscolha] = propriedadesDasVariacoes('COMPONENTE', 'Bidê R', { ...comum, aguaQuente: undefined }, [{ id: null, nome: 'Bidê R · 36', larguraMm: 360, profundidadeMm: 560, alturaMm: 400 }]);
    expect('aguaQuente' in semEscolha.propriedades).toBe(false);
    const variacoes = [{ id: null, nome: 'Vaso X · 40', larguraMm: 400, profundidadeMm: 650, alturaMm: 400 }];
    expect(validarGrupoDoCatalogo('COMPONENTE', 'Vaso X', { ...comum, tipoId: 'VASO' }, variacoes, [])).toMatch(/banheira e o bidê/);
  });

  it('regravar o modelo: a peça que seguia a escolha antiga segue a nova; a que tinha a sua fica', () => {
    const { m: m0 } = comPeca('BANHEIRA', { aguaQuente: true, modelo: 'Banheira R · 170' });
    const t = m0.levels[0].id;
    const m = applyBatch(m0, [{ type: 'AddComponente', levelId: t, tipoId: 'BANHEIRA', at: point(1500, 2600), aguaQuente: false, modelo: 'Banheira R · 170' } as Command]).model;
    const r = comandosParaAtualizarPecasDoCatalogo(m, 'COMPONENTE', [
      { antes: { nome: 'Banheira R · 170', propriedades: banheiraModelo({ aguaQuente: true }) }, depois: { nome: 'Banheira R · 170', propriedades: banheiraModelo({ aguaQuente: false }) } },
    ]);
    const depois = applyBatch(m, r.comandos).model.componentes!;
    expect(depois.map((c) => c.aguaQuente)).toEqual([false, false]);
    const r2 = comandosParaAtualizarPecasDoCatalogo(m, 'COMPONENTE', [
      { antes: { nome: 'Banheira R · 170', propriedades: banheiraModelo({ aguaQuente: false }) }, depois: { nome: 'Banheira R · 170', propriedades: banheiraModelo() } },
    ]);
    const depois2 = applyBatch(m, r2.comandos).model.componentes!;
    // A 1ª (true) tinha a sua — fica; a 2ª (false) seguia o modelo — volta ao padrão.
    expect(depois2[0].aguaQuente).toBe(true);
    expect('aguaQuente' in depois2[1]).toBe(false);
  });
});
