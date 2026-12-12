import { describe, it, expect } from 'vitest';
import { situacaoDoLinkDoPortal } from '../utils/linkDoPortal';

const agora = Date.parse('2026-12-11T12:00:00Z');

describe('situacaoDoLinkDoPortal', () => {
    it('ativo e dentro da validade → ativo', () => {
        expect(situacaoDoLinkDoPortal({ is_active: true, expires_at: '2027-01-01T00:00:00Z' }, agora)).toBe('ativo');
    });

    it('ativo mas vencido → vencido (o portal recusa; a tela não pode dizer "ativo")', () => {
        // Caso real: corretor da Alpa, token vencido em 26/10/2026 com is_active = true.
        expect(situacaoDoLinkDoPortal({ is_active: true, expires_at: '2026-10-26T19:38:19.766069+00:00' }, agora)).toBe('vencido');
    });

    it('vence exatamente agora → vencido (RPC usa expires_at > now())', () => {
        expect(situacaoDoLinkDoPortal({ is_active: true, expires_at: new Date(agora).toISOString() }, agora)).toBe('vencido');
    });

    it('revogado ou inexistente → nenhum', () => {
        expect(situacaoDoLinkDoPortal({ is_active: false, expires_at: '2027-01-01T00:00:00Z' }, agora)).toBe('nenhum');
        expect(situacaoDoLinkDoPortal(null, agora)).toBe('nenhum');
        expect(situacaoDoLinkDoPortal(undefined, agora)).toBe('nenhum');
    });
});
