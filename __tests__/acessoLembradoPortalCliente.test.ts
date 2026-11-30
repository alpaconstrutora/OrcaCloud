// @vitest-environment jsdom
/** Link lembrado do Portal do Cliente — plano 2026-11-30-portal-cliente-link-whatsapp-qr-instalar, parte 3. */
import { describe, it, expect, beforeEach } from 'vitest';
import {
    CHAVE_ACESSO_LEMBRADO, acessoLembrado, lembrarAcesso, esquecerAcesso, esquecerSeLembrado, tokenDaEntradaDoPortal,
} from '../lib/acessoLembradoPortalCliente';

const A = '11111111-2222-3333-4444-555555555555';
const B = '99999999-8888-7777-6666-555555555555';

beforeEach(() => localStorage.clear());

describe('acessoLembradoPortalCliente', () => {
    it('a chave tem o prefixo orca_ — o "Sair" do app (store/useStore.ts) apaga', () => {
        expect(CHAVE_ACESSO_LEMBRADO.startsWith('orca_')).toBe(true);
    });

    it('lembra, lê e esquece; o que não é UUID não entra nem sai', () => {
        lembrarAcesso('nao-e-token');
        expect(localStorage.getItem(CHAVE_ACESSO_LEMBRADO)).toBeNull();
        lembrarAcesso(A);
        expect(acessoLembrado()).toBe(A);
        localStorage.setItem(CHAVE_ACESSO_LEMBRADO, '<script>');
        expect(acessoLembrado()).toBeNull();
        lembrarAcesso(A);
        esquecerAcesso();
        expect(acessoLembrado()).toBeNull();
    });

    it('entrada: o endereço manda > o lembrado > nenhum (login)', () => {
        expect(tokenDaEntradaDoPortal('/portal-cliente', '')).toBeNull();
        lembrarAcesso(A);
        expect(tokenDaEntradaDoPortal('/portal-cliente', '?utm_source=pwa')).toBe(A);
        expect(tokenDaEntradaDoPortal('/portal-cliente', `?token=${B}`)).toBe(B);
    });

    it('link novo aberto no aparelho substitui o lembrado; sem lembrado, nada é gravado', () => {
        expect(tokenDaEntradaDoPortal('/portal-cliente', `?token=${A}`)).toBe(A);
        expect(localStorage.getItem(CHAVE_ACESSO_LEMBRADO)).toBeNull();
        lembrarAcesso(A);
        tokenDaEntradaDoPortal('/portal-cliente', `?token=${B}`);
        expect(acessoLembrado()).toBe(B);
    });

    it('outra rota nunca usa o lembrado', () => {
        lembrarAcesso(A);
        expect(tokenDaEntradaDoPortal('/', '')).toBeNull();
        expect(tokenDaEntradaDoPortal('/portal-corretor', '')).toBeNull();
    });

    it('token recusado pelo banco: apaga só se era o lembrado', () => {
        lembrarAcesso(A);
        expect(esquecerSeLembrado(B)).toBe(false);
        expect(acessoLembrado()).toBe(A);
        expect(esquecerSeLembrado(A)).toBe(true);
        expect(acessoLembrado()).toBeNull();
    });
});
