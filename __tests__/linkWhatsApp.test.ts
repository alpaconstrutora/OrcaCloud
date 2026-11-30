import { describe, it, expect } from 'vitest';
import { linkWhatsApp, numeroDoWhatsApp } from '../utils/linkWhatsApp';
import { linkWhatsApp as linkDoPro } from '../utils/proPainelResumo';
import { linkWhatsApp as linkDoOficio, telefoneWhatsApp } from '../services/docGen/envio';
import { numeroDoWhatsApp as numeroDaOportunidade } from '../utils/contatoEPrazoDaOportunidade';

describe('utils/linkWhatsApp — fonte única do wa.me', () => {
    it('celular com máscara ganha o DDI 55', () => {
        expect(numeroDoWhatsApp('(11) 98765-4321')).toBe('5511987654321');
    });
    it('fixo com DDD (10 dígitos) ganha o DDI 55', () => {
        expect(numeroDoWhatsApp('11 3456-7890')).toBe('551134567890');
    });
    it('número que já tem DDI fica como está', () => {
        expect(numeroDoWhatsApp('+55 11 98765-4321')).toBe('5511987654321');
        expect(numeroDoWhatsApp('+351 912 345 678')).toBe('351912345678');
    });
    it('vazio, nulo e sem dígito = sem número', () => {
        expect(numeroDoWhatsApp('')).toBe('');
        expect(numeroDoWhatsApp(null)).toBe('');
        expect(numeroDoWhatsApp(undefined)).toBe('');
        expect(numeroDoWhatsApp('sem telefone')).toBe('');
    });
    it('link leva o número e o texto codificado', () => {
        expect(linkWhatsApp('11987654321', 'Olá! a&b')).toBe('https://wa.me/5511987654321?text=Ol%C3%A1!%20a%26b');
    });
    it('sem número, o WhatsApp abre pedindo o contato', () => {
        expect(linkWhatsApp(null, 'oi')).toBe('https://wa.me/?text=oi');
    });
    it('as três cópias antigas delegam a esta (mesma função, não outra conta)', () => {
        expect(linkDoPro).toBe(linkWhatsApp);
        expect(linkDoOficio).toBe(linkWhatsApp);
        expect(telefoneWhatsApp).toBe(numeroDoWhatsApp);
        expect(numeroDaOportunidade).toBe(numeroDoWhatsApp);
    });
});
