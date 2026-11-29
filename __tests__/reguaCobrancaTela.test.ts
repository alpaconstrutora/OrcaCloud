/**
 * Réguas de cobrança — as regras puras da TELA (resumo legível, "quando", validação).
 * Plano: docs/planos/2026-11-29-reguas-cobranca.md (entrega 3). As regras do motor ficam em
 * __tests__/reguaCobranca.test.ts.
 */
import { describe, expect, it } from 'vitest';
import {
    resumoDaEtapa, resumoCurtoDasEtapas, quandoDoOffset, offsetDoQuando, validarEtapa, type EtapaParaValidar,
} from '../utils/reguaCobranca';

const etapa = (p: Partial<EtapaParaValidar> = {}): EtapaParaValidar => ({
    name: 'Lembrete', days_offset: -2, trigger_hour: 9, canais: ['email'],
    subject_template: 'Assunto', body_template: 'Corpo', whatsapp_template: null,
    repetir_a_cada_dias: null, repetir_vezes: null, ...p,
});

describe('resumoDaEtapa', () => {
    it('antes, às 09:00, pelos dois canais, repetindo enquanto em aberto', () => {
        expect(resumoDaEtapa(etapa({ canais: ['email', 'whatsapp'], repetir_a_cada_dias: 7 })))
            .toBe('2 dias antes do vencimento, às 09:00, por e-mail e WhatsApp; repete a cada 7 dias enquanto estiver em aberto');
    });
    it('no dia, sem repetição, só WhatsApp', () => {
        expect(resumoDaEtapa(etapa({ days_offset: 0, trigger_hour: 14, canais: ['whatsapp'] })))
            .toBe('No dia do vencimento, às 14:00, por WhatsApp');
    });
    it('depois, singular, com limite de vezes', () => {
        expect(resumoDaEtapa(etapa({ days_offset: 1, trigger_hour: 0, repetir_a_cada_dias: 1, repetir_vezes: 1 })))
            .toBe('1 dia depois do vencimento, às 00:00, por e-mail; repete a cada 1 dia, mais 1 vez');
        expect(resumoDaEtapa(etapa({ days_offset: 3, repetir_a_cada_dias: 2, repetir_vezes: 4 })))
            .toBe('3 dias depois do vencimento, às 09:00, por e-mail; repete a cada 2 dias, mais 4 vezes');
    });
    it('tarefa de equipe fala em prazo', () => {
        expect(resumoDaEtapa(etapa({ days_offset: 3 }), 'tarefa_equipe')).toBe('3 dias depois do prazo, às 09:00, por e-mail');
    });
});

describe('resumoCurtoDasEtapas', () => {
    it('quantidade e os dias em ordem de calendário', () => {
        expect(resumoCurtoDasEtapas([etapa({ days_offset: 3 }), etapa({ days_offset: -3 }), etapa({ days_offset: 0 })]))
            .toBe('3 etapas · 3 dias antes, no dia, 3 dias depois');
        expect(resumoCurtoDasEtapas([etapa({ days_offset: -1 })])).toBe('1 etapa · 1 dia antes');
        expect(resumoCurtoDasEtapas([])).toBe('Nenhuma etapa');
    });
});

describe('quando ↔ days_offset', () => {
    it('antes vira negativo, no dia vira 0, depois vira positivo', () => {
        expect(offsetDoQuando('antes', 5)).toBe(-5);
        expect(offsetDoQuando('no_dia', 5)).toBe(0);
        expect(offsetDoQuando('depois', 2)).toBe(2);
        expect(quandoDoOffset(-5)).toEqual({ tipo: 'antes', dias: 5 });
        expect(quandoDoOffset(0)).toEqual({ tipo: 'no_dia', dias: 1 });
        expect(quandoDoOffset(2)).toEqual({ tipo: 'depois', dias: 2 });
    });
});

describe('validarEtapa — as mesmas fronteiras das CHECKs do banco', () => {
    it('etapa completa passa', () => {
        expect(validarEtapa(etapa())).toBeNull();
    });
    it('nome, canais e textos obrigatórios', () => {
        expect(validarEtapa(etapa({ name: '  ' }))).toMatch(/nome/i);
        expect(validarEtapa(etapa({ canais: [] }))).toMatch(/pelo menos um canal/);
        expect(validarEtapa(etapa({ subject_template: ' ' }))).toMatch(/assunto/);
        expect(validarEtapa(etapa({ body_template: '' }))).toMatch(/texto do e-mail/);
        expect(validarEtapa(etapa({ canais: ['whatsapp'], whatsapp_template: '  ' }))).toMatch(/texto do WhatsApp/);
        // só WhatsApp não exige assunto nem corpo do e-mail
        expect(validarEtapa(etapa({ canais: ['whatsapp'], whatsapp_template: 'Oi', subject_template: '', body_template: '' }))).toBeNull();
    });
    it('dias de −365 a 365, hora de 0 a 23', () => {
        expect(validarEtapa(etapa({ days_offset: -365 }))).toBeNull();
        expect(validarEtapa(etapa({ days_offset: 366 }))).toMatch(/1 a 365/);
        expect(validarEtapa(etapa({ days_offset: Number.NaN }))).toMatch(/1 a 365/);
        expect(validarEtapa(etapa({ trigger_hour: 24 }))).toMatch(/hora/i);
    });
    it('repetição: a cada 1–365 dias; vezes 1–100 e só com o intervalo', () => {
        expect(validarEtapa(etapa({ repetir_a_cada_dias: 0 }))).toMatch(/1 a 365 dias/);
        expect(validarEtapa(etapa({ repetir_a_cada_dias: 7, repetir_vezes: 101 }))).toMatch(/1 a 100/);
        expect(validarEtapa(etapa({ repetir_a_cada_dias: null, repetir_vezes: 3 }))).toMatch(/intervalo/);
        expect(validarEtapa(etapa({ repetir_a_cada_dias: 365, repetir_vezes: 100 }))).toBeNull();
    });
});
