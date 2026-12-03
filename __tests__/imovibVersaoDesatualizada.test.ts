/** Versão publicada desatualizada (item 5.1 do plano docs/planos/2026-11-21-imovib-oportunidades-consolidacao.md). */
import { describe, it, expect } from 'vitest';
import { diferencasDaVersaoPublicada, numerosParaComparar, textoDasDiferencas } from '../utils/imovibVersaoDesatualizada';
import { computeImovibMath } from '../utils/imovibMotor';
import { resultadosDoEstudo } from '../utils/imovibVersoes';
import { baseStudy } from './fixtures/imovibEstudos';

const v = { vgv: 11_648_000, vpl: 4_021_968, tirAnual: 19, exposicaoMaxima: 6_059_583 };

describe('diferencasDaVersaoPublicada', () => {
    it('estudo igual (ou só arredondamento): nenhuma diferença', () => {
        expect(diferencasDaVersaoPublicada(v, { ...v, vpl: v.vpl + 0.4, tirAnual: 19.004 })).toEqual([]);
    });

    it('lista o que mudou, com antes e agora', () => {
        const d = diferencasDaVersaoPublicada(v, { ...v, vgv: 12_000_000, tirAnual: 21.5 });
        expect(d.map(x => x.rotulo)).toEqual(['VGV', 'TIR']);
        expect(textoDasDiferencas(d)).toMatch(/VGV R\$\s?11\.648\.000 → R\$\s?12\.000\.000; TIR 19% a\.a\. → 21,5% a\.a\./);
    });

    it('TIR que deixou de existir (ou passou a existir) conta como mudança', () => {
        expect(diferencasDaVersaoPublicada(v, { ...v, tirAnual: null }).map(x => x.agora)).toEqual(['sem TIR']);
    });

    it('custo de obra, margem e unidades à venda também (30/11/2026: Garden 41 × 38)', () => {
        const antes = { ...v, custoObra: 4_518_000, margemLiquidaPct: 20.41, unidades: 41 };
        const d = diferencasDaVersaoPublicada(antes, { ...antes, custoObra: 13_976_000, margemLiquidaPct: 1.27, unidades: 38 });
        expect(d.map(x => x.rotulo)).toEqual(['Custo de obra', 'Margem líquida', 'Unidades à venda']);
        expect(textoDasDiferencas(d)).toMatch(/Unidades à venda 41 → 38/);
        // Lado sem o número (versão antiga): não compara.
        expect(diferencasDaVersaoPublicada(v, { ...v, custoObra: 1, unidades: 38 })).toEqual([]);
    });

    it('numerosParaComparar: o motor do estudo, com as unidades à venda', () => {
        const est = baseStudy() as never;
        const r = resultadosDoEstudo(est);
        expect(numerosParaComparar(est)).toEqual({
            vgv: r.vgv, vpl: r.vpl, tirAnual: r.tirAnual, exposicaoMaxima: r.exposicaoMaxima,
            custoObra: r.custoObra, margemLiquidaPct: r.margemLiquidaPct, unidades: computeImovibMath(est).produto.unidadesVendaveis,
        });
    });
});

describe('unidades à venda congeladas na versão (03/12/2026)', () => {
    it('a versão nova guarda as unidades; mudar só a contagem acusa a diferença na aba Versões e na Auditoria', async () => {
        const { resultadosDoEstudo } = await import('../utils/imovibVersoes');
        const { baseStudy } = await import('./fixtures/imovibEstudos');
        const versao = resultadosDoEstudo(baseStudy());
        expect(versao.unidades).toBe(40);
        const dif = diferencasDaVersaoPublicada(versao, { ...versao, unidades: 38 });
        expect(dif).toEqual([{ rotulo: 'Unidades à venda', antes: '40', agora: '38' }]);
        const { unidades: _u, ...antiga } = versao;
        expect(diferencasDaVersaoPublicada(antiga, { ...versao, unidades: 38 })).toEqual([]);
    });
});
