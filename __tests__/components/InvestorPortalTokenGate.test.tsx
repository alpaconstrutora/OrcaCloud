// @vitest-environment jsdom
/**
 * Item 26 do plano docs/planos/2026-11-28-portal-investidor-captacao.md (decisão do usuário em 29/11/2026, "de acordo"):
 * link vencido é recusado com mensagem clara (diz que venceu e quando); revogado ou desconhecido segue a mensagem
 * genérica; o link válido mostra até quando vale (e o login por e-mail, não).
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const rpc = vi.hoisted(() => ({ resposta: null as unknown }));
vi.mock('../../services/investorPortalTokenService', () => ({
    investorPortalTokenService: { getPortalData: () => Promise.resolve(rpc.resposta) },
}));
// A casca do portal não é o assunto aqui: só o que a entrada repassa a ela.
vi.mock('../../components/InvestorDashboard', () => ({
    default: (p: { linkValidoAte?: string | null; onLogout?: () => void }) => (
        <p>{`casca do portal · validade=${p.linkValidoAte ?? 'nenhuma'} · sair=${p.onLogout ? 'sim' : 'não'}`}</p>
    ),
}));

import InvestorPortalTokenGate from '../../components/investor/portal/InvestorPortalTokenGate';

const investidor = { id: 'i1', name: 'Tiago', organization_id: 'org' };
beforeEach(() => { rpc.resposta = null; });

describe('entrada do Portal do Investidor pelo token', () => {
    it('link vencido: diz que venceu e quando', async () => {
        rpc.resposta = { valid: false, reason: 'expired', expires_at: '2026-11-20T15:00:00Z' };
        render(<InvestorPortalTokenGate token="tok" />);
        expect(await screen.findByText('Este link venceu em 20/11/2026')).toBeTruthy();
        expect(screen.getByText('Peça um novo link a quem enviou este.')).toBeTruthy();
        expect(screen.queryByText('Link inválido ou expirado')).toBeNull();
    });

    it('link revogado ou desconhecido: a mensagem genérica, sem data', async () => {
        rpc.resposta = { valid: false };
        render(<InvestorPortalTokenGate token="tok" />);
        expect(await screen.findByText('Link inválido ou expirado')).toBeTruthy();
        expect(screen.queryByText(/venceu em/)).toBeNull();
    });

    it('link válido: a casca recebe até quando o link vale', async () => {
        rpc.resposta = { valid: true, investor: investidor, org_id: 'org', expires_at: '2027-02-08T15:00:00Z' };
        render(<InvestorPortalTokenGate token="tok" />);
        expect(await screen.findByText('casca do portal · validade=2027-02-08T15:00:00Z · sair=não')).toBeTruthy();
    });

    it('login por e-mail: com "Sair" e sem a validade do link', async () => {
        rpc.resposta = { valid: true, investor: investidor, org_id: 'org', expires_at: '2027-02-08T15:00:00Z' };
        render(<InvestorPortalTokenGate token="tok" onLogout={() => {}} />);
        expect(await screen.findByText('casca do portal · validade=nenhuma · sair=sim')).toBeTruthy();
    });
});
