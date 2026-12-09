/**
 * MODELOS DE COMPONENTES (09/12/2026) — as famílias novas do cadastro: guarda-corpo, muro e vaga. Pedido: "Criar
 * Modelos de componentes … termos cadastrados os modelos de todos os componentes". Até aqui eram enums fixos no código;
 * agora o modelo é tipo da organização (`blueprint_element_types`), com semente, e a peça recebe as propriedades + o
 * NOME do modelo (`modelo`, kernel 0.117.0).
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point } from '../utils/blueprintKernel';
import {
  assinaturaDoTipo,
  camposDoGuardaCorpo,
  camposDaVaga,
  camposDoMuro,
  propriedadesDaVaga,
  propriedadesDoGuardaCorpo,
  propriedadesDoMuro,
  resumoDoTipo,
} from '../utils/blueprintTipos';
import { SEMENTES_DE_TIPOS, faltamSementes, usosPorAssinatura } from '../utils/blueprintCatalogoDeTipos';

function desenho() {
  const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  return applyBatch(m, [
    { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [point(0, 0), point(3000, 0)], material: 'VIDRO', alturaMm: 1100 },
    { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [point(0, 1000), point(3000, 1000)], material: 'VIDRO', alturaMm: 1100 },
    { type: 'AddMuro', levelId: t, pontos: [point(0, 5000), point(9000, 5000)], alturaMm: 2000, espessuraMm: 150 },
    { type: 'AddVaga', levelId: t, at: point(0, 9000), tipo: 'PCD' },
  ]).model;
}

describe('famílias de modelo: guarda-corpo, muro e vaga', () => {
  it('extrair da peça e aplicar de volta dá as mesmas propriedades (o molde)', () => {
    const m = desenho();
    const g = propriedadesDoGuardaCorpo(m.guardaCorpos![0]);
    expect(g).toMatchObject({ familia: 'GUARDA_CORPO', tipo: 'GUARDA_CORPO', material: 'VIDRO', alturaMm: 1100, espessuraMm: 50 });
    expect(camposDoGuardaCorpo(g)).toMatchObject({ tipo: 'GUARDA_CORPO', material: 'VIDRO', alturaMm: 1100, espessuraMm: 50 });
    const mu = propriedadesDoMuro(m.muros![0]);
    expect(mu).toEqual({ familia: 'MURO', tipo: 'ALVENARIA', alturaMm: 2000, espessuraMm: 150 });
    expect(camposDoMuro(mu)).toEqual({ tipo: 'ALVENARIA', alturaMm: 2000, espessuraMm: 150 });
    const v = propriedadesDaVaga(m.vagas![0]);
    expect(v).toEqual({ familia: 'VAGA', tipo: 'PCD', larguraMm: 3700, comprimentoMm: 5000 });
    expect(camposDaVaga(v)).toEqual({ tipo: 'PCD', larguraMm: 3700, comprimentoMm: 5000 });
  });

  it('o mesmo modelo é a mesma assinatura — "no desenho" conta as peças', () => {
    const m = desenho();
    const usos = usosPorAssinatura(m);
    expect(usos.get(assinaturaDoTipo(propriedadesDoGuardaCorpo(m.guardaCorpos![0])))).toBe(2);
    expect(usos.get(assinaturaDoTipo(propriedadesDoMuro(m.muros![0])))).toBe(1);
    expect(usos.get(assinaturaDoTipo(propriedadesDaVaga(m.vagas![0])))).toBe(1);
  });

  it('o resumo mostra o que distingue o modelo', () => {
    expect(resumoDoTipo({ familia: 'GUARDA_CORPO', tipo: 'GUARDA_CORPO', material: 'VIDRO', alturaMm: 1100, espessuraMm: 50, itemCode: '', descricao: '' })).toBe('Guarda-corpo · Vidro · h 1,10 m');
    expect(resumoDoTipo({ familia: 'MURO', tipo: 'MURETA_COM_GRADE', alturaMm: 1800, espessuraMm: 150, alturaDaMuretaMm: 600 })).toBe('Mureta com grade · h 1,80 m · esp. 15 cm · mureta 0,60 m');
    expect(resumoDoTipo({ familia: 'VAGA', tipo: 'COMUM', larguraMm: 2500, comprimentoMm: 5000 })).toBe('Comum · 2,50 × 5,00 m');
  });

  it('a semente traz os modelos combinados', () => {
    const nomes = (familia: string) => SEMENTES_DE_TIPOS.filter((s) => s.propriedades.familia === familia).map((s) => s.nome);
    expect(nomes('GUARDA_CORPO')).toEqual(['Guarda-corpo metálico 1,10 m', 'Guarda-corpo de vidro 1,10 m']);
    expect(nomes('MURO')).toEqual(['Muro de alvenaria 2,00 m · 15 cm']);
    expect(nomes('VAGA')).toEqual(['Vaga comum 2,50 × 5,00 m', 'Vaga PCD 3,70 × 5,00 m', 'Vaga de moto 1,00 × 2,00 m']);
    // Quem já tem o padrão não recebe de novo.
    expect(faltamSementes([{ familia: 'MURO', nome: 'muro de alvenaria 2,00 m · 15 cm' }]).some((s) => s.propriedades.familia === 'MURO')).toBe(false);
  });
});
