/**
 * PARTES DOS MÓVEIS E LOUÇAS E APARÊNCIA DO MATERIAL (frente 3c, entrega 2, 11/12/2026). Qual fatia do `.glb` é qual
 * parte, o rótulo de cada parte e a aparência (cor, opacidade, hachura) lida do material da biblioteca. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { PARTES_DO_COMPONENTE, TIPOS_DE_COMPONENTE } from '../utils/blueprintKernel';
import type { Material } from '../utils/blueprintMateriais';
import {
  aparenciaDoMaterial,
  parteDaFatia,
  fatiaComCuba,
  parteEmPlanta,
  pinturaEmPlanta,
  rotuloDaParte,
  rotuloDaParteDaEscada,
} from '../utils/blueprintPartesDoComponente';

const material = (codigo: string, cor: string | null, propriedades: Record<string, unknown> = {}): Material => ({
  id: `m-${codigo}`,
  organizationId: 'org-1',
  codigo,
  nome: codigo,
  fonte: 'INTERNA',
  unidade: 'm²',
  custo: 0,
  fabricante: null,
  densidadeKgM3: null,
  condutividadeWmK: null,
  cor,
  funcao: null,
  espessuraPadraoMm: null,
  propriedades,
  active: true,
  createdAt: '2026-12-11',
  updatedAt: '2026-12-11',
});

describe('parteDaFatia', () => {
  it('cama: o corpo é a estrutura de madeira — colchão, edredom e travesseiros ficam; sofá e poltrona: o estofado, os pés ficam (revisão final, achado 3)', () => {
    for (const t of ['CAMA_CASAL', 'CAMA_SOLTEIRO'] as const) {
      expect(parteDaFatia(t, 'bedDouble', 'wood')).toBe('CORPO');
      expect(parteDaFatia(t, 'bedDouble', 'carpetWhite')).toBeNull();
      expect(parteDaFatia(t, 'cover', 'carpet')).toBeNull();
      expect(parteDaFatia(t, 'pillowLeft', 'carpetWhite')).toBeNull();
    }
    for (const t of ['SOFA', 'POLTRONA'] as const) {
      expect(parteDaFatia(t, 'loungeSofa', 'carpet')).toBe('CORPO');
      expect(parteDaFatia(t, 'loungeSofa', 'wood')).toBeNull();
    }
  });

  it('louça: o assento é o cover; o corpo é o _defaultMat/carpetWhite; metal não pinta', () => {
    expect(parteDaFatia('VASO', 'cover', '_defaultMat')).toBe('ASSENTO');
    expect(parteDaFatia('VASO', 'toilet', 'carpetWhite')).toBe('CORPO');
    expect(parteDaFatia('VASO', 'toilet', 'metalLight')).toBeNull();
    expect(parteDaFatia('LAVATORIO', 'bathroomSink', '_defaultMat')).toBe('CORPO');
    expect(parteDaFatia('LAVATORIO', 'bathroomSink', 'metalLight')).toBeNull();
  });

  it('móvel: portas e gavetas são a frente; o puxador (metal) não pinta', () => {
    expect(parteDaFatia('ARMARIO', 'doorLeft', 'wood')).toBe('FRENTE');
    expect(parteDaFatia('ARMARIO', 'doorLeft', 'metal')).toBeNull();
    expect(parteDaFatia('CRIADO', 'drawer', 'wood')).toBe('FRENTE');
    expect(parteDaFatia('ESTANTE', 'bookcaseOpen', 'wood')).toBe('CORPO');
    expect(parteDaFatia('MESA_JANTAR', 'table', 'wood')).toBe('CORPO');
    // O corpo do armário se chama bookcaseClosedDoors: "Doors" no meio do nome não faz dele uma porta.
    expect(parteDaFatia('ARMARIO', 'bookcaseClosedDoors', 'wood')).toBe('CORPO');
  });

  it('eletrodoméstico e box: a fatia de corpo do tipo; vidro do fogão e ferragem não pintam', () => {
    expect(parteDaFatia('GELADEIRA', 'kitchenFridgeLarge', 'metalLight')).toBe('CORPO');
    expect(parteDaFatia('GELADEIRA', 'doorLeft', 'metalLight')).toBe('FRENTE');
    expect(parteDaFatia('GELADEIRA', 'doorLeft', 'metalMedium')).toBeNull();
    expect(parteDaFatia('FOGAO', 'door', 'glass')).toBeNull();
    expect(parteDaFatia('MAQUINA', 'washerDoor', '_defaultMat')).toBe('FRENTE');
    expect(parteDaFatia('BOX', 'doorLeft', 'glass')).toBe('FRENTE');
    expect(parteDaFatia('BOX', 'shower', 'glass')).toBeNull();
    expect(parteDaFatia('BOX', 'shower', 'carpetWhite')).toBe('CORPO');
  });

  it('máquina de lavar: a Frente é o aro de metal da porta (washer.glb: 498 triângulos); o vidro da escotilha não pinta', () => {
    expect(parteDaFatia('MAQUINA', 'washerDoor', 'metal')).toBe('FRENTE');
    expect(parteDaFatia('MAQUINA', 'washerDoor', 'glass')).toBeNull();
    expect(parteDaFatia('MAQUINA', 'washer', 'metal')).toBeNull();
    expect(parteDaFatia('MAQUINA', 'washer', 'metalLight')).toBe('CORPO');
  });

  it('bancada: tampo e cuba dividem a fatia metal (o 3D os separa pela geometria); torneira, ralo e puxador não pintam', () => {
    // Conferência no app (11/12): metalLight é a TORNEIRA (topo a 0,49 m); o tampo (0,42 m) e a cuba (0,32 m) são metal.
    expect(parteDaFatia('BANCADA', 'kitchenSink', 'metalLight')).toBeNull();
    expect(parteDaFatia('BANCADA', 'kitchenSink', 'metal')).toBe('TAMPO');
    expect(fatiaComCuba('BANCADA', 'kitchenSink', 'metal')).toBe(true);
    expect(fatiaComCuba('BANCADA', 'door', 'metal')).toBe(false);
    expect(fatiaComCuba('LAVATORIO', 'bathroomSink', 'metal')).toBe(false);
    expect(parteDaFatia('BANCADA', 'kitchenSink', 'metalDark')).toBeNull();
    expect(parteDaFatia('BANCADA', 'kitchenSink', 'wood')).toBe('CORPO');
    expect(parteDaFatia('BANCADA', 'door', 'metal')).toBeNull();
    expect(parteDaFatia('BANCADA', 'door', 'woodDark')).toBe('FRENTE');
  });

  it('a resposta é sempre uma parte do tipo; conjunto não pinta', () => {
    const pedacos = ['door', 'doorLeft', 'drawer', 'cover', 'corpo', 'washerDoor'];
    const fatias = ['wood', 'woodDark', 'carpet', 'carpetWhite', '_defaultMat', 'metal', 'metalLight', 'glass'];
    for (const tipo of TIPOS_DE_COMPONENTE) {
      for (const p of pedacos) {
        for (const f of fatias) {
          const r = parteDaFatia(tipo, p, f);
          if (r !== null) expect(PARTES_DO_COMPONENTE[tipo]).toContain(r);
        }
      }
    }
    expect(parteDaFatia('CONJUNTO_BANHEIRO', 'toilet', 'carpetWhite')).toBeNull();
  });
});

describe('rótulos e parte da planta', () => {
  it('a bancada pinta a planta pelo tampo; os outros pelo corpo', () => {
    expect(parteEmPlanta('BANCADA')).toBe('TAMPO');
    expect(parteEmPlanta('VASO')).toBe('CORPO');
  });

  it('o corpo do móvel de caixa se chama Caixa; rampa chama o degrau de Piso', () => {
    expect(rotuloDaParte('ARMARIO', 'CORPO')).toBe('Caixa');
    expect(rotuloDaParte('VASO', 'CORPO')).toBe('Corpo');
    expect(rotuloDaParte('VASO', 'ASSENTO')).toBe('Assento');
    expect(rotuloDaParte('BANCADA', 'CUBA')).toBe('Cuba');
    expect(rotuloDaParteDaEscada('ESCADA', 'DEGRAU')).toBe('Degrau');
    expect(rotuloDaParteDaEscada('ESCADA', 'ESPELHO')).toBe('Espelho');
    expect(rotuloDaParteDaEscada('RAMPA', 'DEGRAU')).toBe('Piso');
  });
});

describe('aparenciaDoMaterial', () => {
  it('lê cor, opacidade e hachura do material; sem código ou fora da biblioteca = null', () => {
    const porCodigo = new Map([
      ['GR', material('GR', '#112233', { opacidadePct: 50 })],
      ['SEM-COR', material('SEM-COR', null)],
    ]);
    expect(aparenciaDoMaterial('GR', porCodigo)).toEqual({ cor: '#112233', opacidade: 0.5, hachura: null });
    expect(aparenciaDoMaterial('SEM-COR', porCodigo)).toEqual({ cor: null, opacidade: 1, hachura: null });
    expect(aparenciaDoMaterial(undefined, porCodigo)).toBeNull();
    expect(aparenciaDoMaterial('NAO-HA', porCodigo)).toBeNull();
    expect(aparenciaDoMaterial('GR', undefined)).toBeNull();
  });
});

describe('pinturaEmPlanta', () => {
  const porCodigo = new Map([
    ['GR', material('GR', '#112233')],
    ['MAD', material('MAD', '#aa5500')],
    ['PP', material('PP', '#ff0000')],
    ['TIJ', material('TIJ', null, { hachura: { padrao: 'TIJOLO', escalaPct: 100, rotacaoGraus: 0 } })],
  ]);

  it('a bancada pinta pelo tampo; o vaso só com assento fica como hoje (a parte em planta é o corpo)', () => {
    expect(pinturaEmPlanta({ tipoId: 'BANCADA', materiais: { CORPO: 'MAD', TAMPO: 'GR' } }, porCodigo)).toEqual({ fundo: '#112233', fundoNoPapel: '#112233', hachura: null });
    expect(pinturaEmPlanta({ tipoId: 'VASO', materiais: { ASSENTO: 'PP' } }, porCodigo)).toBeNull();
    expect(pinturaEmPlanta({ tipoId: 'VASO', materiais: { CORPO: 'NAO-HA' } }, porCodigo)).toBeNull();
  });

  it('escada pelo degrau; só hachura = fundo de hoje com a hachura por cima', () => {
    expect(pinturaEmPlanta({ escada: true, materiais: { DEGRAU: 'GR' } }, porCodigo)).toEqual({ fundo: '#112233', fundoNoPapel: '#112233', hachura: null });
    expect(pinturaEmPlanta({ escada: true }, porCodigo)).toBeNull();
    expect(pinturaEmPlanta({ tipoId: 'ARMARIO', materiais: { CORPO: 'TIJ' } }, porCodigo)).toEqual({ fundo: null, fundoNoPapel: null, hachura: { padrao: 'TIJOLO', escalaPct: 100, rotacaoGraus: 0 } });
  });

  it('a opacidade do material vira a transparência do fundo', () => {
    const vidro = new Map([['VD', material('VD', '#336699', { opacidadePct: 50 })]]);
    const p = pinturaEmPlanta({ tipoId: 'MESA_JANTAR', materiais: { CORPO: 'VD' } }, vidro)!;
    expect(p.fundo).toBe('rgba(51, 102, 153, 0.5)');
    // No papel, a mesma cor sobre o branco: (51 + 255) / 2 = 153 → 99; (102 + 255) / 2 ≈ 179 → b3; (153 + 255) / 2 = 204 → cc.
    expect(p.fundoNoPapel).toBe('#99b3cc');
  });
});

describe('parteDaFatia — tipos com modelo procedural (0.122.0)', () => {
  it('a fatia declara a parte: a regra do .glb (pedaço de porta = frente) não vale', () => {
    expect(parteDaFatia('CHURRASQUEIRA', 'frente', 'frente')).toBe('FRENTE');
    expect(parteDaFatia('CHURRASQUEIRA', 'doorLeft', 'corpo')).toBe('CORPO');
    expect(parteDaFatia('CHURRASQUEIRA', 'grelha', 'metal')).toBeNull();
    expect(parteDaFatia('BIDE', 'bacia', 'louca')).toBe('CORPO');
    expect(parteDaFatia('BIDE', 'bacia', '_defaultMat')).toBeNull();
  });
});
