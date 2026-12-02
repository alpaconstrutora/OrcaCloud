import { describe, it, expect } from 'vitest';
import { computeImovibMath } from '../utils/imovibMotor';
import { auditarEstudo, contagemDaAuditoria, type DadosDaAuditoria } from '../utils/imovibAuditoria';
import { numerosParaComparar } from '../utils/imovibVersaoDesatualizada';
import { baseStudy } from './fixtures/imovibEstudos';

/** Auditoria do estudo (plano docs/planos/2026-12-01-imovib-auditoria-e-alvo.md, Entrega 1). */

const ok = <T,>(dados: T) => ({ ok: true as const, dados });
const falhou = (erro: string) => ({ ok: false as const, erro });

// Comparável no mesmo preço do estudo (R$ 10.000/m²): não dispara nada de mercado.
const comparavel = (over: Record<string, any> = {}) => ({
    id: 'c1', study_id: 'estudo-teste', name: 'Vizinho', price_sqm: 10_000, total_units: 100, sold_units: 40, launch_date: '2026-01-01', ...over,
});
const risco = (over: Record<string, any> = {}): any => ({
    id: 'r1', study_id: 'estudo-teste', category: 'mercado', description: 'Preço acima do mercado', probability: 2, impact: 2,
    status: 'aberto', mitigation: 'Tabela revista a cada 3 meses', sort_order: 0, ...over,
});
const itemDD = (over: Record<string, any> = {}): any => ({
    id: 'd1', study_id: 'estudo-teste', item_key: 'matricula', label: 'Matrícula atualizada', status: 'ok', sort_order: 0, criticidade: 'alta', ...over,
});

function auditar(study: any, listas: Partial<Omit<DadosDaAuditoria, 'study' | 'math' | 'hoje'>> = {}) {
    return auditarEstudo({
        study, math: computeImovibMath(study), hoje: '2026-12-01',
        comparaveis: ok([comparavel()] as any), riscos: ok([risco()]), dueDiligence: ok([itemDD()]), socios: ok([]),
        cub: ok(null), versoesPublicadas: ok([]),
        ...listas,
    });
}
const codigos = (study: any, listas?: Parameters<typeof auditar>[1]) => auditar(study, listas).map(a => a.codigo);

describe('auditoria — avisos do motor', () => {
    it('sem preço de venda: aviso do motor vira achado que impede a decisão, apontando Orçamento › Custo de obra', () => {
        const s = baseStudy();
        s.blocks = [{ ...s.blocks[0], sales_price_sqm: 0 }];
        const a = auditar(s).find(x => x.codigo === 'motor:sem_preco');
        expect(a).toMatchObject({ tipo: 'falta', gravidade: 'trava', onde: { aba: 'capex', subAba: 'obra' } });
        expect(a!.detalhe).toBe(computeImovibMath(s).avisos.find(x => x.codigo === 'sem_preco')!.mensagem);
    });

    it('estudo sem aviso do motor não traz achado do motor', () => {
        expect(codigos(baseStudy()).filter(c => c.startsWith('motor:'))).toEqual([]);
    });
});

describe('auditoria — premissas', () => {
    it('premissa-chave no padrão vira achado próprio, com o lugar que corrige', () => {
        const a = auditar(baseStudy({ land_cost: null })).find(x => x.id === 'premissa_no_padrao:land_cost');
        expect(a).toMatchObject({ tipo: 'falta', gravidade: 'atencao', onde: { aba: 'premises', subAba: 'terreno' } });
        expect(auditar(baseStudy()).some(x => x.id === 'premissa_no_padrao:land_cost')).toBe(false);
    });

    it('premissas sem fonte entram numa linha só, no Memorial', () => {
        const a = auditar(baseStudy()).find(x => x.codigo === 'premissas_sem_fonte');
        expect(a?.onde).toEqual({ aba: 'premises', subAba: 'memorial' });
    });
});

describe('auditoria — mercado e custo', () => {
    it('sem comparáveis: falta', () => {
        expect(codigos(baseStudy(), { comparaveis: ok([]) })).toContain('sem_comparaveis');
    });

    it('preço 25% acima da média dos comparáveis: discrepância; no preço da média, nada', () => {
        expect(codigos(baseStudy())).not.toContain('preco_fora_do_mercado');
        const a = auditar(baseStudy(), { comparaveis: ok([comparavel({ price_sqm: 8_000 })] as any) }).find(x => x.codigo === 'preco_fora_do_mercado');
        expect(a).toMatchObject({ tipo: 'discrepancia', gravidade: 'atencao' });
        expect(a!.titulo).toContain('acima');
    });

    it('VSO da curva acima de 1,5× a referência só vale com curva VSO', () => {
        // Comparável: 40 de 100 em 11 meses ≈ 4,5% a.m. sobre o estoque.
        expect(codigos(baseStudy({ sales_curve_type: 'vso', sales_vso_percent: 10 }))).toContain('vso_acima_da_referencia');
        expect(codigos(baseStudy({ sales_curve_type: 'vso', sales_vso_percent: 5 }))).not.toContain('vso_acima_da_referencia');
        expect(codigos(baseStudy({ sales_curve_type: 'linear', sales_vso_percent: 10 }))).not.toContain('vso_acima_da_referencia');
    });

    it('custo de obra longe do CUB + acréscimo: discrepância por torre; sem CUB, nada', () => {
        expect(codigos(baseStudy(), { cub: ok({ sugerido: 4_500, rotulo: 'CUB R8-N/SP + 25%' }) })).not.toContain('custo_fora_do_cub');
        const a = auditar(baseStudy(), { cub: ok({ sugerido: 3_000, rotulo: 'CUB R8-N/SP + 25%' }) }).find(x => x.codigo === 'custo_fora_do_cub');
        expect(a).toMatchObject({ id: 'custo_fora_do_cub:b1', onde: { aba: 'capex', subAba: 'obra' } });
        expect(codigos(baseStudy())).not.toContain('custo_fora_do_cub');
    });
});

describe('auditoria — due diligence, riscos e sócios', () => {
    it('due diligence que não começou; item crítico pendente impede a decisão', () => {
        expect(codigos(baseStudy(), { dueDiligence: ok([]) })).toContain('due_diligence_nao_comecou');
        const a = auditar(baseStudy(), { dueDiligence: ok([itemDD({ status: 'pendente', criticidade: 'critica' })]) }).find(x => x.codigo === 'due_diligence_trava');
        expect(a?.gravidade).toBe('trava');
        expect(codigos(baseStudy())).not.toContain('due_diligence_trava');
    });

    it('sem riscos: falta; risco alto em aberto impede a decisão; risco aberto sem tratamento: falta', () => {
        expect(codigos(baseStudy(), { riscos: ok([]) })).toContain('sem_riscos');
        expect(auditar(baseStudy(), { riscos: ok([risco({ probability: 5, impact: 5 })]) }).find(x => x.codigo === 'risco_trava')?.gravidade).toBe('trava');
        expect(codigos(baseStudy(), { riscos: ok([risco({ mitigation: '  ' })]) })).toContain('risco_sem_tratamento');
        expect(codigos(baseStudy(), { riscos: ok([risco({ mitigation: null, status: 'mitigado' })]) })).not.toContain('risco_sem_tratamento');
    });

    it('participação dos sócios que não soma 100%', () => {
        const socios = [{ name: 'A', share_percent: 60, capital_percent: 60 }, { name: 'B', share_percent: 30, capital_percent: 40 }] as any;
        expect(auditar(baseStudy(), { socios: ok(socios) }).filter(x => x.codigo === 'socios_nao_somam_100')).toHaveLength(1);
    });
});

describe('auditoria — Comercial e versão publicada', () => {
    it('espelho diferente do Comercial: um achado com as contagens; sem empreendimento, nada', () => {
        const linhas = [{ statusDifere: true, precoDifere: false }, { statusDifere: false, precoDifere: true }, { statusDifere: false, precoDifere: false }] as any;
        const a = auditar(baseStudy(), { estudoXComercial: ok(linhas) }).find(x => x.codigo === 'estudo_x_comercial');
        expect(a?.detalhe).toContain('1 unidade(s) com status diferente e 1 com preço diferente');
        expect(codigos(baseStudy())).not.toContain('estudo_x_comercial');
    });

    it('versão publicada com números diferentes do estudo: discrepância; igual, nada', () => {
        const s = baseStudy();
        const iguais = numerosParaComparar(s);
        expect(codigos(s, { versoesPublicadas: ok([{ titulo: 'Garden', label: 'Versão 8', results: iguais }]) })).not.toContain('versao_publicada_desatualizada');
        const a = auditar(s, { versoesPublicadas: ok([{ titulo: 'Garden', label: 'Versão 8', results: { ...iguais, vgv: iguais.vgv + 1_000_000 } }]) })
            .find(x => x.codigo === 'versao_publicada_desatualizada');
        expect(a?.titulo).toContain('Garden');
        expect(a?.detalhe).toContain('VGV');
    });
});

describe('auditoria — leitura que falha e ordem', () => {
    it('leitura que falhou vira achado ("não deu para conferir"), nunca lista vazia em silêncio', () => {
        const a = auditar(baseStudy(), { riscos: falhou('permission denied') }).find(x => x.codigo === 'leitura:riscos');
        expect(a).toMatchObject({ titulo: 'Não deu para conferir os riscos', detalhe: 'permission denied' });
    });

    it('o que impede a decisão vem primeiro; a contagem soma por gravidade', () => {
        const s = baseStudy({ land_cost: null });
        const lista = auditar(s, { riscos: ok([risco({ probability: 5, impact: 5 })]) });
        expect(lista[0].gravidade).toBe('trava');
        const ordem = { trava: 0, atencao: 1, info: 2 } as const;
        for (let i = 1; i < lista.length; i++) expect(ordem[lista[i].gravidade]).toBeGreaterThanOrEqual(ordem[lista[i - 1].gravidade]);
        const c = contagemDaAuditoria(lista);
        expect(c.trava + c.atencao + c.info).toBe(lista.length);
        expect(new Set(lista.map(a => a.id)).size).toBe(lista.length);
    });
});

describe('auditoria — critério não atendido leva ao "Calcular pelo alvo"', () => {
    it('TIR, margem e VPL carregam o indicador e o mínimo; exposição não é indicador do alvo', () => {
        const s = baseStudy({ hurdle_margin_percent: 99, discount_rate: 500, hurdle_irr_spread: 0, hurdle_max_exposure: 1 });
        const criterios = auditar(s).filter(a => a.codigo === 'criterio_nao_atendido');
        const porId = (fragmento: string) => criterios.find(a => a.titulo.includes(fragmento));
        expect(porId('Margem')?.alvo).toEqual({ indicador: 'margem', valor: 99 });
        expect(porId('TIR')?.alvo).toEqual({ indicador: 'tir', valor: 500 });
        expect(porId('VPL')?.alvo).toEqual({ indicador: 'vpl', valor: 0 });
        expect(porId('Exposição')).toBeDefined();
        expect(porId('Exposição')!.alvo).toBeUndefined();
    });
});
