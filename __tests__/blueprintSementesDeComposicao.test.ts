/**
 * MODELOS DE PAREDE (13/12/2026, `docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md`), Sementes: "Semear
 * padrões" cria os modelos de parede, piso, forro, revestimento, estrutura e cobertura e, se faltarem, os materiais
 * da biblioteca que eles usam (código interno, unidade de área ou volume) — só os que faltam, então semear duas vezes
 * não duplica nada.
 */
import { describe, expect, it } from 'vitest';
import { SEMENTES_DE_TIPOS, faltamSementes } from '../utils/blueprintCatalogoDeTipos';
import { MATERIAIS_SEMENTE } from '../utils/blueprintMateriais';
import { SEMENTES_DE_COMPOSICAO, codigosDasSementes, materiaisQueFaltamParaAsSementes } from '../utils/blueprintSementesDeComposicao';
import type { CamadaParede } from '../utils/blueprintKernel';

const camadasDe = (p: Record<string, unknown>) => (p.camadas as CamadaParede[] | undefined) ?? [];
const daFamilia = (f: string) => SEMENTES_DE_COMPOSICAO.filter((s) => s.propriedades.familia === f);

describe('sementes dos modelos de composição', () => {
  it('as famílias e os modelos do plano', () => {
    const nomes = (f: string) => daFamilia(f).map((s) => s.nome);
    expect(nomes('PAREDE')).toEqual(
      expect.arrayContaining([
        'Alvenaria cerâmica 9 — externa',
        'Alvenaria cerâmica 14 — externa',
        'Alvenaria cerâmica 19 — externa',
        'Alvenaria cerâmica 9 — interna',
        'Alvenaria cerâmica 14 — interna',
        'Alvenaria cerâmica 19 — interna',
        'Bloco de concreto 14',
        'Bloco de concreto 19',
        'Drywall 95 — placa ST',
        'Drywall 120 — placa RU',
        'Parede de concreto 10',
        'Parede de concreto 12',
      ]),
    );
    expect(daFamilia('PISO')).toHaveLength(3);
    expect(daFamilia('FORRO')).toHaveLength(3);
    expect(daFamilia('REVESTIMENTO')).toHaveLength(3);
    expect(daFamilia('TELHADO')).toHaveLength(3);
    expect(daFamilia('ESTRUTURA').map((s) => (s.propriedades as { itemCode?: string }).itemCode)).toEqual(['INT-CONCRETO-C25', 'INT-CONCRETO-C30']);
    // Entram no catálogo de sementes de sempre — o botão "Semear padrões" de cada aba já as oferece.
    for (const s of SEMENTES_DE_COMPOSICAO) expect(SEMENTES_DE_TIPOS).toContain(s);
  });

  it('camadas em milímetro inteiro; a cerâmica 14 externa vai do reboco ao reboco (bloco + chapisco 5), a externa mais grossa', () => {
    for (const s of SEMENTES_DE_COMPOSICAO) {
      for (const c of camadasDe(s.propriedades as unknown as Record<string, unknown>)) {
        expect(Number.isInteger(c.espessuraMm) && c.espessuraMm >= 1, `${s.nome}: ${c.descricao}`).toBe(true);
        expect(c.itemCode, `${s.nome}: ${c.descricao}`).not.toBe('');
      }
    }
    const ext = daFamilia('PAREDE').find((s) => s.nome === 'Alvenaria cerâmica 14 — externa')!.propriedades as { camadas: CamadaParede[]; camadaQueVaria?: number; funcaoDaParede: string };
    expect(ext.funcaoDaParede).toBe('EXTERNA');
    expect(ext.camadas.map((c) => c.itemCode)).toEqual(['INT-REBOCO', 'INT-CHAPISCO', 'INT-BLOCO-CER-14', 'INT-CHAPISCO', 'INT-REBOCO']);
    expect(ext.camadas[ext.camadaQueVaria!].itemCode).toBe('INT-BLOCO-CER-14');
    expect(ext.camadas[0].espessuraMm).toBeGreaterThan(ext.camadas[4].espessuraMm);
    // Resposta do usuário (13/12): o modelo de parede vai do bloco ao reboco — o acabamento (pintura, cerâmica) é do
    // AMBIENTE; pintura na semente de parede contaria em dobro com o revestimento.
    for (const s of daFamilia('PAREDE')) expect(camadasDe(s.propriedades as unknown as Record<string, unknown>).some((c) => c.funcao === 'ACABAMENTO' && c.itemCode === 'INT-PINTURA-ACRILICA'), s.nome).toBe(false);
    // Cobertura: a espessura é a soma das camadas.
    for (const s of daFamilia('TELHADO')) {
      const p = s.propriedades as { espessuraMm: number; camadas: CamadaParede[] };
      expect(p.espessuraMm).toBe(p.camadas.reduce((t, c) => t + c.espessuraMm, 0));
    }
  });

  it('todo código usado pelas sementes existe entre os materiais semente', () => {
    const semente = new Set(MATERIAIS_SEMENTE.map((m) => m.codigo));
    for (const c of codigosDasSementes(SEMENTES_DE_COMPOSICAO)) expect(semente.has(c), c).toBe(true);
  });

  it('semear cria só os materiais que faltam — e, com todos lá, nenhum (idempotente)', () => {
    const lista = faltamSementes([]).filter((s) => s.propriedades.familia === 'PAREDE');
    const faltam = materiaisQueFaltamParaAsSementes(lista, new Set(['INT-REBOCO', 'INT-BLOCO-CER-14']));
    const codigos = faltam.map((m) => m.codigo);
    expect(codigos).toContain('INT-CHAPISCO');
    expect(codigos).not.toContain('INT-REBOCO');
    expect(codigos).not.toContain('INT-BLOCO-CER-14');
    expect(new Set(codigos).size).toBe(codigos.length);
    expect(materiaisQueFaltamParaAsSementes(lista, new Set(MATERIAIS_SEMENTE.map((m) => m.codigo)))).toEqual([]);
    // Sementes sem composição (pilar, ponto elétrico) não pedem material nenhum.
    expect(materiaisQueFaltamParaAsSementes(faltamSementes([]).filter((s) => s.propriedades.familia === 'TERMINAL'), new Set())).toEqual([]);
  });
});
