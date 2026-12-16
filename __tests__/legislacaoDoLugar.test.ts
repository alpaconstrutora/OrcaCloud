/**
 * F5 do gerador de escadas (16/12/2026): a LEI TEM LUGAR. Decisão do usuário: "deve valer para todas as plantas de
 * Cambuí; o mesmo para os bombeiros: deve valer para todas as plantas de Minas". A semente vale em qualquer lugar; a
 * IT 08 só na planta de MG; o Código de Edificações de Cambuí (LC 14/2020) só na planta de Cambuí/MG; o conjunto da
 * organização pelo "Vale para" dele (o texto `municipio` de `blueprint_rule_sets`).
 *
 * Toda lei de `LEGISLACAO` tem a transcrição relida aqui: cada linha "E" tem regra com o mesmo artigo e os números da
 * linha aparecem na expressão (ou na condição) dela — e toda regra da lei vem de uma linha "E".
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyCommand, emptyModel, point, type BlueprintModel } from '../utils/blueprintKernel';
import { avaliarRegras, LEGISLACAO, legislacaoDoLugar, lugarDaPlanta, REGRAS_SEMENTE, regrasDoLugar, textoDoValePara, valeNoLugar, valeParaDoTexto, type Regra } from '../utils/blueprintRegras';

const linhasE = (arquivo: string) =>
  readFileSync(join(__dirname, '..', arquivo), 'utf-8')
    .split(/\r?\n/)
    .filter((l) => l.startsWith('E '))
    .map((l) => l.slice(2).split('|').map((x) => x.trim()));

const CAMBUI = { cidade: 'Cambuí', uf: 'MG' };
const BH = { cidade: 'Belo Horizonte', uf: 'MG' };
const SP = { cidade: 'São Paulo', uf: 'SP' };

describe('LEGISLACAO: cada lei bate com a sua transcrição', () => {
  it.each(LEGISLACAO.map((l) => [l.id, l] as const))('%s', (_id, lei) => {
    const linhas = linhasE(lei.transcricao);
    expect(linhas.length).toBeGreaterThan(0);
    for (const [artigo, numeros] of linhas) {
      const regras = lei.regras.filter((r) => r.artigo === artigo);
      expect(regras.length, artigo).toBeGreaterThan(0);
      const texto = regras.map((r) => `${r.expressao} ${r.quando ?? ''}`).join(' ');
      for (const n of numeros.split(/\s+/)) expect(texto, `${artigo}: ${n}`).toMatch(new RegExp(`(^|[^\\d.])${n.replace('.', '\\.')}([^\\d]|$)`));
    }
    const artigos = new Set(linhas.map((c) => c[0]));
    for (const r of lei.regras) {
      expect(artigos.has(r.artigo ?? ''), r.id).toBe(true);
      expect(r.fonte, r.id).toBeTruthy();
    }
  });

  it('o código de Cambuí tem os quatro itens com número', () => {
    expect(linhasE('docs/normas/cambui/lc14-2020-escadas.txt').map((c) => c[0])).toEqual(['Art. 57, I', 'Anexo VI', 'Anexo III', 'Art. 56']);
  });

  it('nenhuma regra de lei com lugar está na semente (a semente vale em qualquer lugar)', () => {
    const daSemente = new Set(REGRAS_SEMENTE.map((r) => r.id));
    for (const l of LEGISLACAO) for (const r of l.regras) expect(daSemente.has(r.id), r.id).toBe(false);
  });
});

describe('onde a lei vale', () => {
  it('Cambuí: o código de Cambuí e a IT 08; BH: só a IT 08; fora de MG ou sem lugar: nenhuma', () => {
    const ids = (lugar: Parameters<typeof legislacaoDoLugar>[0]) => legislacaoDoLugar(lugar).map((l) => l.id);
    expect(ids(CAMBUI)).toEqual(['it08-cbmmg', 'cambui-lc14-2020']);
    expect(ids(BH)).toEqual(['it08-cbmmg']);
    expect(ids({ cidade: null, uf: 'MG' })).toEqual(['it08-cbmmg']);
    expect(ids(SP)).toEqual([]);
    expect(ids({ cidade: 'Cambuí', uf: null })).toEqual([]);
    expect(ids(null)).toEqual([]);
  });

  it('cidade e UF sem diferença de acento, caixa ou espaço', () => {
    expect(valeNoLugar({ uf: 'MG', cidade: 'Cambuí' }, { cidade: ' CAMBUI ', uf: 'mg' })).toBe(true);
    expect(valeNoLugar({ uf: 'MG', cidade: 'Cambuí' }, { cidade: 'Cambuquira', uf: 'MG' })).toBe(false);
    expect(valeNoLugar(null, null)).toBe(true);
  });

  it('o "Vale para" da organização: vazio = todas, "MG" = o estado, "Cambuí/MG" = o município; texto sem UF não vale', () => {
    expect(valeParaDoTexto(null)).toBeNull();
    expect(valeParaDoTexto('  ')).toBeNull();
    expect(valeParaDoTexto('mg')).toEqual({ uf: 'MG' });
    expect(valeParaDoTexto('Cambuí/MG')).toEqual({ uf: 'MG', cidade: 'Cambuí' });
    expect(valeParaDoTexto('Cambuí')).toBeUndefined();
    expect(valeParaDoTexto('Cambuí/Minas')).toBeUndefined();
    expect(textoDoValePara(null)).toBe('');
    expect(textoDoValePara({ uf: 'MG' })).toBe('MG');
    expect(textoDoValePara({ uf: 'MG', cidade: 'Cambuí' })).toBe('Cambuí/MG');
  });

  it('regrasDoLugar: semente + leis do lugar + conjuntos da organização cujo "Vale para" bate', () => {
    const r = (id: string): Regra => ({ id, nome: id, escopo: 'ESCADA', expressao: 'largura >= 1', severidade: 'ERRO', fonte: 'org' });
    const conjuntos = [
      { municipio: null, regras: [r('org-todas')] },
      { municipio: 'MG', regras: [r('org-mg')] },
      { municipio: 'Cambuí/MG', regras: [r('org-cambui')] },
      { municipio: 'Cambuí', regras: [r('org-sem-uf')] },
    ];
    const ids = (lugar: Parameters<typeof regrasDoLugar>[0]) => regrasDoLugar(lugar, conjuntos).map((x) => x.id).filter((id) => id.startsWith('org-') || id.startsWith('it08-escada-blondel') || id.startsWith('cambui-escada-degrau'));
    expect(ids(CAMBUI)).toEqual(['it08-escada-blondel', 'cambui-escada-degrau', 'org-todas', 'org-mg', 'org-cambui']);
    expect(ids(BH)).toEqual(['it08-escada-blondel', 'org-todas', 'org-mg']);
    expect(ids(null)).toEqual(['org-todas']);
    expect(regrasDoLugar(null).length).toBe(REGRAS_SEMENTE.length);
  });
});

describe('o lugar da planta', () => {
  it('a cidade da zona (Mapa Regulatório) manda; sem ela, a da ficha com a UF do mesmo endereço; sem cidade, a UF', () => {
    const ficha = { cidade: { nome: 'Cambuí', uf: 'MG' }, uf: 'MG' };
    expect(lugarDaPlanta({ name: 'Pouso Alegre', state_code: 'MG' }, ficha)).toEqual({ cidade: 'Pouso Alegre', uf: 'MG' });
    expect(lugarDaPlanta(null, ficha)).toEqual({ cidade: 'Cambuí', uf: 'MG' });
    expect(lugarDaPlanta(null, { cidade: { nome: 'Cambuí', uf: null }, uf: 'SP' })).toEqual({ cidade: 'Cambuí', uf: null });
    expect(lugarDaPlanta(null, { cidade: null, uf: 'MG' })).toEqual({ cidade: null, uf: 'MG' });
    expect(lugarDaPlanta(null, { cidade: null, uf: null })).toBeNull();
    expect(lugarDaPlanta(undefined, undefined)).toBeNull();
  });
});

describe('Cambuí na escada', () => {
  /** Térreo 0 e Pavimento 1 em 2920; escada reta de 4600 mm com a largura dada (proteção NE = coletiva). */
  function coletiva(larguraMm: number): BlueprintModel {
    const a = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const b = applyCommand(a.model, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: 2920, defaultHeightMm: 2800 });
    return applyCommand(b.model, { type: 'AddEscada', levelId: b.model.levels[0].id, pontos: [point(0, 0), point(4600, 0)], larguraMm, protecao: 'NE' }).model;
  }
  const violadas = (m: BlueprintModel, lugar: Parameters<typeof regrasDoLugar>[0]) =>
    avaliarRegras(m, regrasDoLugar(lugar)).filter((x) => x.regra.escopo === 'ESCADA' && x.estado === 'VIOLADA').map((x) => x.regra.id);

  it('escada de uso comum de 1,10 m: a IT 08 aceita, a NBR 9050 (6.8.3) não; em Cambuí também o Anexo VI', () => {
    // 17 espelhos de 171,8 mm, piso 287,5 mm, Blondel 631 mm: dentro de Art. 57 I (≤ 190, ≥ 270, 620–640).
    expect(violadas(coletiva(1100), BH)).toEqual(['nbr9050-escada-largura']);
    expect(violadas(coletiva(1100), CAMBUI).sort()).toEqual(['cambui-escada-comum-largura', 'nbr9050-escada-largura']);
    expect(violadas(coletiva(1200), CAMBUI)).toEqual([]);
  });

  it('sem lugar, a IT 08 não entra: a largura de 1,00 m só é cobrada em MG', () => {
    expect(violadas(coletiva(1000), { cidade: null, uf: 'MG' })).toContain('it08-escada-largura');
    expect(violadas(coletiva(1000), null)).not.toContain('it08-escada-largura');
  });
});
