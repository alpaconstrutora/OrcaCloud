/**
 * "Cobrança automática · editar" — quem grava régua e etapa.
 * Plano: docs/planos/2026-11-29-reguas-cobranca.md (entrega 3).
 *
 * Tem de dar o MESMO que o banco (`_cobranca_pode_editar`, migration aplicar_20271129981000):
 * superadmin; ou a permissão gravada como true; ou owner/admin sem `false` gravado — que é o
 * efetivo de Minha organização › Usuários (`getDefaultPermissions(role)` + o gravado).
 */
import { describe, expect, it } from 'vitest';
import { podeEditarCobranca, orgsQueEditaCobranca, MOTIVO_SEM_EDICAO_COBRANCA } from '../utils/permissaoCobranca';
import type { Organization } from '../types';

describe('podeEditarCobranca', () => {
    it('owner sem nada gravado pode (padrão do papel)', () => {
        expect(podeEditarCobranca({ papel: 'owner', permissoes: {}, acessoTotal: false })).toBe(true);
        expect(podeEditarCobranca({ papel: 'admin', permissoes: undefined, acessoTotal: false })).toBe(true);
    });
    it('admin com false gravado não pode', () => {
        expect(podeEditarCobranca({ papel: 'admin', permissoes: { canEditDunning: false }, acessoTotal: false })).toBe(false);
    });
    it('member com true gravado pode', () => {
        expect(podeEditarCobranca({ papel: 'member', permissoes: { canEditDunning: true }, acessoTotal: false })).toBe(true);
    });
    it('member e viewer sem nada gravado não podem', () => {
        expect(podeEditarCobranca({ papel: 'member', permissoes: {}, acessoTotal: false })).toBe(false);
        expect(podeEditarCobranca({ papel: 'viewer', permissoes: { canViewDunning: true }, acessoTotal: false })).toBe(false);
    });
    it('superadmin pode, mesmo com false gravado e sem ser membro', () => {
        expect(podeEditarCobranca({ papel: 'member', permissoes: { canEditDunning: false }, acessoTotal: true })).toBe(true);
        expect(podeEditarCobranca({ papel: null, permissoes: null, acessoTotal: true })).toBe(true);
    });
    it('sem vínculo (não é membro) não pode', () => {
        expect(podeEditarCobranca({ papel: null, permissoes: null, acessoTotal: false })).toBe(false);
    });
    it('lê o texto "true"/"false" como o banco (permissions ->> canEditDunning)', () => {
        expect(podeEditarCobranca({ papel: 'member', permissoes: { canEditDunning: 'TRUE' }, acessoTotal: false })).toBe(true);
        expect(podeEditarCobranca({ papel: 'owner', permissoes: { canEditDunning: 'false' }, acessoTotal: false })).toBe(false);
    });
    it('o motivo diz qual permissão pedir', () => {
        expect(MOTIVO_SEM_EDICAO_COBRANCA).toMatch(/Cobrança automática · editar/);
    });
});

describe('orgsQueEditaCobranca', () => {
    const org = (id: string, membros: { email: string; role: string; permissions?: Record<string, unknown> }[]) =>
        ({ id, name: id, members: membros.map((m, i) => ({ id: `${id}-${i}`, name: m.email, joinedAt: '', ...m, permissions: m.permissions ?? {} })) }) as unknown as Organization;
    const orgs = [
        org('a', [{ email: 'ana@x.com', role: 'admin' }]),
        org('b', [{ email: 'ana@x.com', role: 'member' }]),
        org('c', [{ email: 'ana@x.com', role: 'member', permissions: { canEditDunning: true } }]),
        org('d', [{ email: 'outro@x.com', role: 'owner' }]),
    ];
    it('só as organizações em que o usuário é membro e pode editar', () => {
        expect(orgsQueEditaCobranca(orgs, 'Ana@X.com')).toEqual(['a', 'c']);
    });
    it('superadmin edita em todas', () => {
        expect(orgsQueEditaCobranca(orgs, 'desenvolvedor@alpaconstrutora.com.br')).toEqual(['a', 'b', 'c', 'd']);
    });
    it('sem e-mail, nenhuma', () => {
        expect(orgsQueEditaCobranca(orgs, null)).toEqual([]);
    });
});
