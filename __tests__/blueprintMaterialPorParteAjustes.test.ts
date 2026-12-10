/**
 * MATERIAL POR PARTE — os ajustes menores da revisão final da frente 3a (09/12/2026, pedido: "corrigir os problemas
 * menores"). Dados sintéticos (repositório público).
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command, type ConfiguracaoDaEsquadria } from '../utils/blueprintKernel';
import { comandosDasFolhasDeCorrer, semPanoPadrao } from '../utils/blueprintFolhas';
import { validarGrupo, dadosDasVariacoes, type ComumDoGrupo } from '../utils/blueprintVariacoesDeEsquadria';
import { gerarLancamentosDasPartesDeEsquadria, type ContextoGeracao } from '../utils/blueprintBudget';
import { SinapiType, type SinapiItem } from '../types/budget';

const CORRER_CEGA: ConfiguracaoDaEsquadria = { folhas: [{ mecanismo: 'CORRER', larguraPct: 50, pano: 'CEGO' }, { mecanismo: 'CORRER', larguraPct: 50, pano: 'CEGO' }] };

describe('"N folhas" da porta de correr guarda o pano declarado', () => {
  it('de 2 para 3 folhas: as três continuam cegas (a nova copia a última)', () => {
    const [cmd] = comandosDasFolhasDeCorrer({ id: 'o1', widthMm: 2400, configuracao: CORRER_CEGA }, 3, { comLargura: false });
    expect(cmd.type === 'SetOpeningConfiguracao' && cmd.configuracao?.folhas.map((f) => f.pano)).toEqual(['CEGO', 'CEGO', 'CEGO']);
  });

  it('sem pano declarado, nada é inventado', () => {
    const [cmd] = comandosDasFolhasDeCorrer({ id: 'o1', widthMm: 2400, configuracao: { folhas: [{ mecanismo: 'CORRER', larguraPct: 100 }] } }, 2, { comLargura: false });
    expect(cmd.type === 'SetOpeningConfiguracao' && cmd.configuracao?.folhas.every((f) => !('pano' in f))).toBe(true);
  });
});

describe('pano igual ao padrão não fica declarado', () => {
  it('porta de abrir cega e correr de vidro somem; o que difere do padrão fica', () => {
    const c = semPanoPadrao('door', {
      folhas: [{ mecanismo: 'ABRIR', larguraPct: 50, pano: 'CEGO' }, { mecanismo: 'CORRER', larguraPct: 50, pano: 'CEGO' }],
      bandeira: { alturaMm: 400, mecanismo: 'FIXA', pano: 'VIDRO' },
    });
    expect(c).toEqual({ folhas: [{ mecanismo: 'ABRIR', larguraPct: 50 }, { mecanismo: 'CORRER', larguraPct: 50, pano: 'CEGO' }], bandeira: { alturaMm: 400, mecanismo: 'FIXA' } });
  });

  it('o modelo gravado não leva o pano igual ao padrão (a assinatura não se divide)', () => {
    const comum: ComumDoGrupo = { kind: 'sliding', sillMm: 0, embutida: false, itemCode: '', descricao: '', vidro: null, configuracao: { folhas: [{ mecanismo: 'CORRER', larguraPct: 50, pano: 'VIDRO' }, { mecanismo: 'CORRER', larguraPct: 50 }] }, materiais: {} };
    expect(dadosDasVariacoes('PC', comum, [{ id: null, nome: 'PC · 200', widthMm: 2000, heightMm: 2100 }])[0].configuracao).toEqual({ folhas: [{ mecanismo: 'CORRER', larguraPct: 50 }, { mecanismo: 'CORRER', larguraPct: 50 }] });
  });
});

describe('porta de correr embutida com material por parte', () => {
  it('o Gravar diz que a embutida não tem folhas — mesmo com folhas guardadas de antes no estado', () => {
    const comum: ComumDoGrupo = { kind: 'sliding', sillMm: 0, embutida: true, itemCode: '', descricao: '', vidro: null, configuracao: CORRER_CEGA, materiais: { VIDRO: 'VID-6' } };
    expect(validarGrupo('PE', comum, [{ id: null, nome: 'PE · 90', widthMm: 900, heightMm: 2100 }], [])).toBe('Porta de correr embutida não tem folhas desenhadas — tire os materiais por parte');
  });
});

describe('orçamento das partes: P1 porta e P1 janela não se misturam', () => {
  const CTX: ContextoGeracao = { studyId: 'st1', studyName: 'Casa teste', snapshotId: 'sn1', snapshotHash: 'abcdef0123456789', revision: 1 };
  const item: SinapiItem = { code: 'VID-6', description: 'Vidro', unit: 'm²', price: 10, type: SinapiType.COMPOSITION, category: 'Material' };
  function desenho(comFolhas: boolean): BlueprintModel {
    const n = applyCommand(emptyModel(), { type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const w = applyCommand(n, { type: 'AddWall', levelId: n.levels[0].id, a: point(0, 0), b: point(8000, 0), thicknessMm: 150, heightMm: 2800 }).model;
    const esq = { nome: 'P1', itemCode: '', descricao: '', materiais: { VIDRO: 'VID-6' } };
    const abertura = (kind: 'door' | 'window', offsetMm: number, sillMm: number, heightMm: number): Command => ({
      type: 'AddOpening', wallId: w.walls[0].id, kind, offsetMm, widthMm: 800, heightMm, sillMm, esquadria: esq,
      ...(comFolhas ? { configuracao: { folhas: [{ mecanismo: 'ABRIR' as const, larguraPct: 100, pano: 'VIDRO' as const }] } } : {}),
    });
    return applyBatch(w, [abertura('door', 500, 0, 2100), abertura('door', 2000, 0, 2100), abertura('window', 4000, 1000, 1200)]).model;
  }

  it('a memória diz cada um com o seu tipo', () => {
    const [linha] = gerarLancamentosDasPartesDeEsquadria(desenho(true), new Map([['VID-6', item]]), CTX).entries;
    expect(linha.notes).toMatch(/P1 \(porta\) × 2/);
    expect(linha.notes).toMatch(/P1 \(janela\) × 1/);
  });

  it('a divergência "sem folhas" também separa os dois', () => {
    const d = gerarLancamentosDasPartesDeEsquadria(desenho(false), new Map([['VID-6', item]]), CTX).divergencias.map((x) => x.motivo);
    expect(d.some((m) => /^2 × P1 \(porta\)/.test(m))).toBe(true);
    expect(d.some((m) => /^1 × P1 \(janela\)/.test(m))).toBe(true);
  });
});
