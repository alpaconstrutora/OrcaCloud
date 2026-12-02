import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { computeImovibMath } from '../utils/imovibMotor';
import { calcularIndicadores } from '../utils/imovibIndicadores';
import { auditarEstudo } from '../utils/imovibAuditoria';
import { assinaturaDaEntrada, entradaDoParecer } from '../utils/imovibParecerIa';
import { versaoPublicadaDoSnapshot } from '../utils/imovibVersoes';
import { baseStudy } from './fixtures/imovibEstudos';

/** Parecer da IA sobre a Auditoria (plano docs/planos/2026-12-01-imovib-auditoria-e-alvo.md, Entrega 2). */

const ok = <T,>(dados: T) => ({ ok: true as const, dados });
const entrada = (study: any) => {
    const math = computeImovibMath(study);
    const achados = auditarEstudo({ study, math, hoje: '2026-12-01', comparaveis: ok([]), riscos: ok([]), dueDiligence: ok([]), socios: ok([]), cub: ok(null), versoesPublicadas: ok([]) });
    return entradaDoParecer(study, math, achados);
};

describe('entrada do parecer: o que a IA lê', () => {
    it('leva indicadores, premissas-chave e os achados — sem id nem lugar da tela', () => {
        const e = entrada(baseStudy());
        expect(e.estudo.nome).toBe('Estudo teste');
        expect(e.indicadores.vgv).toBe(computeImovibMath(baseStudy()).vgvTotal);
        expect(e.indicadores.tma_anual_pct).toBe(12);
        // ROI (sobre o custo) e retorno sobre o capital vão com nomes que não se confundem.
        const ind = calcularIndicadores(computeImovibMath(baseStudy()), 12);
        expect(e.indicadores.roi_lucro_sobre_custo_total_pct).toBeCloseTo((ind.margemSobreCusto ?? NaN) * 100, 1);
        expect(e.indicadores.custo_total).toBe(Math.round(ind.custoTotal));
        expect(e.indicadores).toHaveProperty('retorno_sobre_capital_pct');
        expect(e.indicadores).toHaveProperty('indice_de_lucratividade');
        expect(e.premissas.some(p => p.premissa === 'Custo do terreno' && !p.padrao)).toBe(true);
        expect(e.achados.length).toBeGreaterThan(0);
        for (const a of e.achados) {
            expect(a).not.toHaveProperty('id');
            expect(a).not.toHaveProperty('onde');
            expect(a.gravidade).toMatch(/Impede a decisão|Conferir|Para saber/);
        }
    });

    it('premissa no padrão vai marcada (a IA não trata como número do estudo)', () => {
        expect(entrada(baseStudy({ land_cost: null })).premissas.find(p => p.premissa === 'Custo do terreno')?.padrao).toBe(true);
    });
});

describe('assinatura: a tela e a Edge chegam ao mesmo hash', () => {
    it('é o SHA-256 do JSON da entrada (a conta da Edge)', async () => {
        const e = entrada(baseStudy());
        expect(await assinaturaDaEntrada(e)).toBe(createHash('sha256').update(JSON.stringify(e)).digest('hex'));
    });

    it('sobrevive à ida e volta pelo JSON (o corpo que a Edge recebe)', async () => {
        const e = entrada(baseStudy());
        expect(await assinaturaDaEntrada(JSON.parse(JSON.stringify(e)))).toBe(await assinaturaDaEntrada(e));
    });

    it('muda quando o estudo muda (a tela avisa que o parecer ficou para trás)', async () => {
        expect(await assinaturaDaEntrada(entrada(baseStudy({ land_cost: 6_000_000 })))).not.toBe(await assinaturaDaEntrada(entrada(baseStudy())));
    });
});

describe('o parecer da IA é interno', () => {
    it('a versão publicada para o investidor não leva auditoria_ia', () => {
        const snapshot = { ...baseStudy(), auditoria_ia: { texto: 'interno' } } as any;
        const v = versaoPublicadaDoSnapshot(snapshot, { id: 'v', label: 'V', created_at: '' }, { name: null, logo_url: null });
        expect(v.study).not.toHaveProperty('auditoria_ia');
    });
});
