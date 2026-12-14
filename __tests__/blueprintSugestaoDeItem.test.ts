import { describe, expect, it } from 'vitest';
import {
  GRUPO_SEM_EAP,
  etapaNaEap,
  fasesDaEap,
  medidasCobertasPorCodigo,
  medidasSemFamilia,
  sugerirItensDasMedidas,
  type CandidatoDoCatalogo,
  type MedidaSemItem,
} from '../utils/blueprintSugestaoDeItem';
import type { WBSGroup } from '../types';

// Dados sintéticos (repositório público).
const EAP_DO_TEMPLATE: WBSGroup[] = [
  {
    id: 'eap-padrao',
    name: 'EAP Padrão',
    phases: [
      { id: 'eap-1', name: '1 Serviços Preliminares', subPhases: [] },
      { id: 'eap-2', name: '2 Fundações', subPhases: [] },
      { id: 'eap-3', name: '3 Estrutura de Concreto', subPhases: [] },
      { id: 'eap-5', name: '5 Vedações e Alvenaria', subPhases: [] },
      { id: 'eap-6', name: '6 Instalações Hidrossanitárias', subPhases: [] },
      { id: 'eap-9', name: '9 Revestimentos Internos', subPhases: [] },
    ],
  },
];

const PISO: MedidaSemItem = { medidaId: 'AREA_PISO', rotulo: 'Área de piso', dimensao: 'M2', quantidade: 120 };
const CONCRETO: MedidaSemItem = { medidaId: 'VOLUME_CONCRETO_FUNDACAO', rotulo: 'Concreto da fundação', dimensao: 'M3', quantidade: 8 };
const ALVENARIA: MedidaSemItem = { medidaId: 'VOLUME_ALVENARIA', rotulo: 'Volume de alvenaria', dimensao: 'M3', quantidade: 30 };

describe('etapaNaEap', () => {
  it('acha a fase da EAP pela família da medida, ignorando acento e número', () => {
    expect(etapaNaEap('VOLUME_CONCRETO_FUNDACAO', EAP_DO_TEMPLATE)).toEqual({ budget_group: 'EAP Padrão', phase: '2 Fundações', nova: false });
    expect(etapaNaEap('VOLUME_CONCRETO_VIGA', EAP_DO_TEMPLATE)).toEqual({ budget_group: 'EAP Padrão', phase: '3 Estrutura de Concreto', nova: false });
    expect(etapaNaEap('VOLUME_ALVENARIA', EAP_DO_TEMPLATE).phase).toBe('5 Vedações e Alvenaria');
    expect(etapaNaEap('COMPRIMENTO_TUBO_ESGOTO', EAP_DO_TEMPLATE).phase).toBe('6 Instalações Hidrossanitárias');
  });

  it('cai na segunda palavra da família quando a primeira não existe (piso → revestimento)', () => {
    expect(etapaNaEap('AREA_PISO', EAP_DO_TEMPLATE).phase).toBe('9 Revestimentos Internos');
  });

  it('sem fase equivalente: fase NOVA com o nome da família no primeiro grupo — nunca "Geral"', () => {
    const e = etapaNaEap('AREA_TELHADO', EAP_DO_TEMPLATE);
    expect(e).toEqual({ budget_group: 'EAP Padrão', phase: 'Cobertura', nova: true });
    expect(e.phase).not.toMatch(/geral/i);
  });

  it('a palavra no nome do GRUPO vale (primeira fase dele) — caso "06. ALVENARIA E VEDAÇÃO › 06.01. Paredes"', () => {
    const eap: WBSGroup[] = [
      { id: '01', name: '01. SERVIÇOS INICIAIS', phases: [{ id: '01.01', name: '01.01. Serviços Técnicos', subPhases: [] }] },
      { id: '06', name: '06. ALVENARIA E VEDAÇÃO', phases: [{ id: '06.01', name: '06.01. Paredes', subPhases: [] }] },
      { id: '12', name: '12. COBERTURA', phases: [] },
    ];
    expect(etapaNaEap('COMPRIMENTO_PAREDE', eap)).toEqual({ budget_group: '06. ALVENARIA E VEDAÇÃO', phase: '06.01. Paredes', nova: false });
    // Grupo sem fase: o grupo certo, com a fase da família nova dentro dele.
    expect(etapaNaEap('AREA_TELHADO', eap)).toEqual({ budget_group: '12. COBERTURA', phase: 'Cobertura', nova: true });
  });

  it('orçamento sem EAP: grupo "Planta Inteligente", fase da família', () => {
    expect(etapaNaEap('AREA_PISO', [])).toEqual({ budget_group: GRUPO_SEM_EAP, phase: 'Pisos', nova: true });
  });

  it('toda medida do catálogo tem família', () => {
    expect(medidasSemFamilia()).toEqual([]);
  });

  it('fasesDaEap lista grupo › fase na ordem da EAP', () => {
    expect(fasesDaEap(EAP_DO_TEMPLATE).slice(0, 2)).toEqual([
      { budget_group: 'EAP Padrão', phase: '1 Serviços Preliminares' },
      { budget_group: 'EAP Padrão', phase: '2 Fundações' },
    ]);
  });
});

describe('medidasCobertasPorCodigo', () => {
  const s = 'std-1';
  it('lê camadas, esquadrias, tubos (por disciplina, calha à parte) e peças das linhas geradas', () => {
    const c = medidasCobertasPorCodigo(
      [
        { id: `bp:${s}:camada:par-1:87503` },
        { id: `bp:${s}:esquadria:P1:91341` },
        { id: `bp:${s}:instalacao:tubo:ESGOTO:PVC::100:89714` },
        { id: `bp:${s}:instalacao:tubo:PLUVIAL:PVC:300x200:150:94228` },
        { id: `bp:${s}:instalacao:peca:ELETRICA:TOMADA:91996` },
        { id: `bp:${s}:instalacao:composicao:AGUA_FRIA:LAVATORIO:86906` },
      ],
      s,
    );
    expect([...c.keys()].sort()).toEqual(
      [
        'AREA_ESQUADRIAS', 'AREA_PAREDE_DUAS_FACES', 'AREA_PAREDE_UMA_FACE', 'COMPRIMENTO_CALHA', 'COMPRIMENTO_TUBO_ESGOTO',
        'CONTAGEM_JANELAS', 'CONTAGEM_PONTOS_ELETRICOS', 'CONTAGEM_PONTOS_HIDRAULICOS', 'CONTAGEM_PORTAS', 'VOLUME_ALVENARIA',
      ].sort(),
    );
    expect(c.get('VOLUME_ALVENARIA')).toMatch(/camadas/);
  });

  it('linha do de-para (`bp:{estudo}:{medida}:total`) e de outro estudo não cobrem nada', () => {
    expect(medidasCobertasPorCodigo([{ id: `bp:${s}:VOLUME_ALVENARIA:total` }, { id: 'bp:outro:camada:x:1' }], s).size).toBe(0);
  });
});

describe('sugerirItensDasMedidas', () => {
  const candidatos = new Map<string, CandidatoDoCatalogo[]>([
    // O primeiro candidato do piso é cotado em M3: incompatível, pula para o M2.
    ['AREA_PISO', [
      { code: '1001', description: 'CONTRAPISO ARGAMASSA (VOLUME)', unit: 'M3', price: 500 },
      { code: '1002', description: 'CONTRAPISO ARGAMASSA E=4CM', unit: 'M2', price: 40 },
    ]],
    ['VOLUME_CONCRETO_FUNDACAO', [{ code: '2001', description: 'ARMACAO DE BLOCO', unit: 'KG', price: 12 }]],
  ]);

  it('item = primeiro candidato com unidade compatível; incompatível nunca é sugerido', () => {
    const { sugestoes } = sugerirItensDasMedidas([PISO, CONCRETO], candidatos, EAP_DO_TEMPLATE);
    expect(sugestoes[0].item?.code).toBe('1002');
    expect(sugestoes[0].palpite).toBe('FORTE'); // "CONTRAPISO…" começa pelo termo da medida (CONTRAPISO)
    expect(sugestoes[0].etapa.phase).toBe('9 Revestimentos Internos');
    expect(sugestoes[1].item).toBeNull();
    expect(sugestoes[1].semItemPorque).toMatch(/nenhum dos 1 item\(ns\) achados é cotado em m3/);
    expect(sugestoes[1].etapa.phase).toBe('2 Fundações');
  });

  it('prefere serviço (composição) a insumo compatível; insumo só sem serviço — caso "TELA DE AÇO… PARA ALVENARIA"', () => {
    const parede: MedidaSemItem = { medidaId: 'COMPRIMENTO_PAREDE', rotulo: 'Comprimento de parede', dimensao: 'M', quantidade: 36 };
    const c = new Map<string, CandidatoDoCatalogo[]>([
      ['COMPRIMENTO_PAREDE', [
        { code: '34547', description: 'TELA DE ACO SOLDADA PARA ALVENARIA', unit: 'M', price: 3, type: 'INPUT' },
        { code: '93202', description: 'FIXACAO (ENCUNHAMENTO) DE ALVENARIA', unit: 'M', price: 20, type: 'COMPOSITION' },
      ]],
    ]);
    const s1 = sugerirItensDasMedidas([parede], c, EAP_DO_TEMPLATE).sugestoes[0];
    expect(s1.item?.code).toBe('93202');
    // O termo de "comprimento de parede" é ALVENARIA e o nome começa por FIXACAO: serviço, mas palpite FRACO.
    expect(s1.palpite).toBe('FRACO');
    const soInsumo = new Map([['COMPRIMENTO_PAREDE', [c.get('COMPRIMENTO_PAREDE')![0]]]]);
    const s2 = sugerirItensDasMedidas([parede], soInsumo, EAP_DO_TEMPLATE).sugestoes[0];
    expect([s2.item?.code, s2.palpite]).toEqual(['34547', 'FRACO']);
    // Serviço que COMEÇA pelo termo vence o que só o contém, mesmo vindo depois na busca.
    const comForte = new Map([['COMPRIMENTO_PAREDE', [...c.get('COMPRIMENTO_PAREDE')!, { code: '1', description: 'ALVENARIA DE VEDAÇÃO (ML)', unit: 'M', price: 9, type: 'COMPOSITION' }]]]);
    const s3 = sugerirItensDasMedidas([parede], comForte, EAP_DO_TEMPLATE).sugestoes[0];
    expect([s3.item?.code, s3.palpite]).toEqual(['1', 'FORTE']);
    expect(s3.fracoPorque).toBeNull();
    expect(s1.fracoPorque).toBe('o nome não começa pelo que a medida procura');
    expect(s2.fracoPorque).toBe('é insumo, não serviço');
  });

  it('⚠️ item SEM PREÇO na referência nunca é palpite FORTE; um com preço vence, mesmo vindo depois', () => {
    // Caso Garden (13/12/2026): "GUARDA-CORPO DE VIDRO…" com R$ 0,00 em MG/12-2025 vinha marcado e virava linha de
    // R$ 0 que a cobertura contava como "com preço".
    const gc: MedidaSemItem = { medidaId: 'COMPRIMENTO_GUARDA_CORPO', rotulo: 'Guarda-corpo — comprimento', dimensao: 'M', quantidade: 75 };
    const semPreco = { code: '106218', description: 'GUARDA-CORPO DE VIDRO LAMINADO', unit: 'M', price: 0, type: 'COMPOSITION' };
    const s1 = sugerirItensDasMedidas([gc], new Map([[gc.medidaId, [semPreco]]]), EAP_DO_TEMPLATE).sugestoes[0];
    expect([s1.item?.code, s1.palpite, s1.fracoPorque]).toEqual(['106218', 'FRACO', 'o item não tem preço na referência do orçamento']);
    const comPreco = { code: '99', description: 'GUARDA-CORPO DE ACO', unit: 'M', price: 300, type: 'COMPOSITION' };
    const s2 = sugerirItensDasMedidas([gc], new Map([[gc.medidaId, [semPreco, comPreco]]]), EAP_DO_TEMPLATE).sugestoes[0];
    expect([s2.item?.code, s2.palpite]).toEqual(['99', 'FORTE']);
  });

  it('com equivalência de unidade, o item cotado noutra grandeza passa (como na geração)', () => {
    const valida = new Map([['2001', [{ itemCode: '2001', unidadeBase: 'KG', unidade: 'M3', fator: 0.01 }]]]);
    expect(sugerirItensDasMedidas([CONCRETO], candidatos, EAP_DO_TEMPLATE, new Map(), valida).sugestoes[0].item?.code).toBe('2001');
    // Equivalência de OUTRA unidade-base (o item está em KG, a linha fala de UN) não vale: continua sem item.
    const deOutraBase = new Map([['2001', [{ itemCode: '2001', unidadeBase: 'UN', unidade: 'M3', fator: 0.01 }]]]);
    expect(sugerirItensDasMedidas([CONCRETO], candidatos, EAP_DO_TEMPLATE, new Map(), deOutraBase).sugestoes[0].item).toBeNull();
  });

  it('busca vazia diz que não achou; medida coberta por código vai para puladas com o motivo', () => {
    const cobertas = new Map([['VOLUME_ALVENARIA', 'as camadas das paredes já têm código']]);
    const r = sugerirItensDasMedidas([ALVENARIA, { ...PISO, medidaId: 'AREA_TELHADO', rotulo: 'Telhado' }], new Map(), EAP_DO_TEMPLATE, cobertas);
    expect(r.puladas).toEqual([{ medidaId: 'VOLUME_ALVENARIA', rotulo: 'Volume de alvenaria', porque: 'as camadas das paredes já têm código' }]);
    expect(r.sugestoes).toHaveLength(1);
    expect(r.sugestoes[0].semItemPorque).toBe('a busca no catálogo não achou item');
    expect(r.sugestoes[0].etapa).toEqual({ budget_group: 'EAP Padrão', phase: 'Cobertura', nova: true });
  });
});
