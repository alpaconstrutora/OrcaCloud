/**
 * TIPOS NOVOS DE COMPONENTE (12/12/2026 — `docs/planos/2026-12-12-tipos-novos-de-componente.md`): banheira, bidê, cuba
 * de apoio e churrasqueira deixam de entrar pelo "Outro". Cada um é UMA entrada na lista do kernel — ficha (rótulo,
 * família, medidas, ponto), partes de material —, e o resto do app lê dela. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  CATALOGO_DE_COMPONENTES,
  emptyModel,
  fichaDaPeca,
  PARTES_DO_COMPONENTE,
  point,
  TIPOS_DE_COMPONENTE,
  type BlueprintModel,
  type Componente,
  type TipoDeComponente,
} from '../utils/blueprintKernel';
import { pontosDaLouca, pontosEletricosDoComponente } from '../utils/blueprintPontosHidraulicos';
import { ITENS_DA_BIBLIOTECA } from '../utils/blueprintBiblioteca';
import { SEMENTES_DE_TIPOS } from '../utils/blueprintCatalogoDeTipos';
import { linhasDeComponentesPorNivel } from '../utils/blueprintComponentes';
import { fichaDoComponente } from '../components/blueprint/MenuComponentes';
import { gerarIfc } from '../utils/blueprintIfc';

export const TIPOS_NOVOS = ['BANHEIRA', 'BIDE', 'CUBA_APOIO', 'CHURRASQUEIRA'] as const satisfies readonly TipoDeComponente[];

function comPeca(tipoId: TipoDeComponente, extra: Record<string, unknown> = {}): { m: BlueprintModel; c: Componente } {
  const m0 = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }]).model;
  const t = m0.levels[0].id;
  const m = applyBatch(m0, [
    { type: 'AddWall', levelId: t, a: point(0, 0), b: point(4000, 0), thicknessMm: 150, heightMm: 2800 },
    { type: 'AddComponente', levelId: t, tipoId, at: point(1500, 600), ...extra } as never,
  ]).model;
  return { m, c: m.componentes![0] };
}

describe('tipos novos — a ficha no kernel', () => {
  it('os quatro estão na lista e no catálogo, com rótulo, família e medidas', () => {
    for (const t of TIPOS_NOVOS) expect(TIPOS_DE_COMPONENTE).toContain(t);
    expect(CATALOGO_DE_COMPONENTES.BANHEIRA).toMatchObject({ rotulo: 'Banheira', familia: 'LOUCA', larguraMm: 1700, profundidadeMm: 750, alturaMm: 550, simbolo: 'BANHEIRA', ligaAoPonto: 'BANHEIRA' });
    expect(CATALOGO_DE_COMPONENTES.BIDE).toMatchObject({ rotulo: 'Bidê', familia: 'LOUCA', larguraMm: 360, profundidadeMm: 560, alturaMm: 400, simbolo: 'BIDE', ligaAoPonto: 'BIDE' });
    expect(CATALOGO_DE_COMPONENTES.CUBA_APOIO).toMatchObject({ rotulo: 'Cuba de apoio', familia: 'LOUCA', larguraMm: 450, profundidadeMm: 350, alturaMm: 150, simbolo: 'CUBA', ligaAoPonto: 'LAVATORIO', cotaMm: 900 });
    expect(CATALOGO_DE_COMPONENTES.CHURRASQUEIRA).toMatchObject({ rotulo: 'Churrasqueira', familia: 'EQUIPAMENTO', larguraMm: 900, profundidadeMm: 600, alturaMm: 2000, simbolo: 'CHURRASQUEIRA' });
    expect(CATALOGO_DE_COMPONENTES.CHURRASQUEIRA.ligaAoPonto).toBeUndefined();
    expect(CATALOGO_DE_COMPONENTES.CHURRASQUEIRA.ligaAoPontoEletrico).toBeUndefined();
  });

  it('inserir nasce com a ficha; a cuba de apoio nasce em cima da bancada (cota 900)', () => {
    for (const t of TIPOS_NOVOS) {
      const { c } = comPeca(t);
      const f = CATALOGO_DE_COMPONENTES[t];
      expect(c, t).toMatchObject({ tipoId: t, familia: f.familia, larguraMm: f.larguraMm, profundidadeMm: f.profundidadeMm, alturaMm: f.alturaMm });
    }
    expect(comPeca('CUBA_APOIO').c.cotaMm).toBe(900);
    expect(comPeca('BANHEIRA').c.cotaMm).toBeUndefined();
  });

  it('o ponto que a peça pede sai da ficha (fichaDaPeca) e a inserção lança os pontos da louça', () => {
    expect(fichaDaPeca(comPeca('BANHEIRA').c).ligaAoPonto).toBe('BANHEIRA');
    expect(fichaDaPeca(comPeca('BIDE').c).ligaAoPonto).toBe('BIDE');
    expect(fichaDaPeca(comPeca('CUBA_APOIO').c).ligaAoPonto).toBe('LAVATORIO');
    for (const [t, ponto] of [['BANHEIRA', 'BANHEIRA'], ['BIDE', 'BIDE'], ['CUBA_APOIO', 'LAVATORIO']] as const) {
      const { m, c } = comPeca(t);
      const cmds = pontosDaLouca(m, c);
      expect(cmds.length, t).toBeGreaterThan(0);
      expect(cmds.every((x) => x.tipoHidraulico === ponto), t).toBe(true);
      expect(cmds.map((x) => x.disciplina), t).toContain('ESGOTO');
    }
    const ch = comPeca('CHURRASQUEIRA');
    expect(pontosDaLouca(ch.m, ch.c)).toEqual([]);
    expect(pontosEletricosDoComponente(ch.m, ch.c)).toEqual([]);
  });

  it('o ponto declarado continua só do OUTRO: na banheira o kernel recusa', () => {
    expect(() => comPeca('BANHEIRA', { ligaAoPonto: 'CHUVEIRO' })).toThrow(/Só o tipo Outro declara o ponto/);
  });

  it('partes: louças só CORPO; churrasqueira CORPO + FRENTE; parte que o tipo não tem é recusada', () => {
    expect(PARTES_DO_COMPONENTE.BANHEIRA).toEqual(['CORPO']);
    expect(PARTES_DO_COMPONENTE.BIDE).toEqual(['CORPO']);
    expect(PARTES_DO_COMPONENTE.CUBA_APOIO).toEqual(['CORPO']);
    expect(PARTES_DO_COMPONENTE.CHURRASQUEIRA).toEqual(['CORPO', 'FRENTE']);
    expect(comPeca('CHURRASQUEIRA', { materiais: { CORPO: 'TIJ-01', FRENTE: 'GRA-01' } }).c.materiais).toEqual({ CORPO: 'TIJ-01', FRENTE: 'GRA-01' });
    expect(() => comPeca('BANHEIRA', { materiais: { FRENTE: 'GRA-01' } })).toThrow(/Parte sem material/);
  });

  it('trocar o tipo de uma peça para um tipo novo traz as medidas e a cota dele', () => {
    const { m, c } = comPeca('LAVATORIO');
    const depois = applyBatch(m, [{ type: 'SetComponenteProps', componenteId: c.id, tipoId: 'CUBA_APOIO' }]).model.componentes![0];
    expect(depois).toMatchObject({ tipoId: 'CUBA_APOIO', larguraMm: 450, profundidadeMm: 350, alturaMm: 150, cotaMm: 900 });
  });
});

describe('tipos novos — quem lê da lista', () => {
  it('a biblioteca de inserir mostra os quatro com o rótulo e as medidas da ficha', () => {
    for (const t of TIPOS_NOVOS) expect(ITENS_DA_BIBLIOTECA.find((it) => it.tipoId === t), t).toMatchObject({ rotulo: CATALOGO_DE_COMPONENTES[t].rotulo, conjunto: false });
  });

  it('o menu Componentes tem TODO tipo do catálogo — o painel de componentes agrupa pela ficha do menu', () => {
    for (const t of TIPOS_DE_COMPONENTE) expect(fichaDoComponente(`COMPONENTE_${t}`), t).not.toBeNull();
    expect(fichaDoComponente('COMPONENTE_BANHEIRA')).toMatchObject({ rotulo: 'Banheira', grupo: 'Mobiliário — cozinha, serviço e banho' });
    expect(fichaDoComponente('COMPONENTE_CHURRASQUEIRA')).toMatchObject({ rotulo: 'Churrasqueira', grupo: 'Mobiliário — cozinha, serviço e banho' });
  });

  it('o quadro de componentes conta cada tipo novo com o rótulo da ficha', () => {
    let m = comPeca('BANHEIRA').m;
    const t = m.levels[0].id;
    m = applyBatch(m, TIPOS_NOVOS.filter((x) => x !== 'BANHEIRA').map((tipoId, i) => ({ type: 'AddComponente', levelId: t, tipoId, at: point(500 + i * 1000, 3000) }) as never)).model;
    const linhas = linhasDeComponentesPorNivel(m).flatMap((n) => n.linhas);
    for (const tipo of TIPOS_NOVOS) {
      const l = linhas.find((x) => x.chave === `COMPONENTE_${tipo}`);
      expect(l, tipo).toBeDefined();
      expect(l!.rotulo, tipo).toContain(CATALOGO_DE_COMPONENTES[tipo].rotulo);
    }
  });

  it('"Semear padrões" de Modelos de componentes traz um modelo de cada tipo novo', () => {
    const tiposSemeados = SEMENTES_DE_TIPOS.filter((s) => s.propriedades.familia === 'COMPONENTE').map((s) => (s.propriedades as { tipoId?: string }).tipoId);
    for (const t of TIPOS_NOVOS) expect(tiposSemeados, t).toContain(t);
  });
});

describe('tipos novos — IFC', () => {
  it('as louças novas saem IfcSanitaryTerminal com o PredefinedType da norma; a churrasqueira, mobiliário', () => {
    let m = comPeca('BANHEIRA').m;
    const t = m.levels[0].id;
    m = applyBatch(m, TIPOS_NOVOS.filter((x) => x !== 'BANHEIRA').map((tipoId, i) => ({ type: 'AddComponente', levelId: t, tipoId, at: point(500 + i * 1000, 3000) }) as never)).model;
    const texto = gerarIfc(m, { titulo: 'Teste', revisao: 1, hash: 'hash-fixo', data: new Date('2026-12-12T12:00:00Z') });
    expect(texto).toMatch(/IFCSANITARYTERMINAL\(.*,'BANHEIRA',.*\.BATH\.\);/);
    expect(texto).toMatch(/IFCSANITARYTERMINAL\(.*,'BIDE',.*\.BIDET\.\);/);
    expect(texto).toMatch(/IFCSANITARYTERMINAL\(.*,'CUBA_APOIO',.*\.WASHHANDBASIN\.\);/);
    expect(texto).toMatch(/IFCFURNITURE\(.*,'CHURRASQUEIRA',.*\.USERDEFINED\.\);/);
  });
});
