// @vitest-environment jsdom
/**
 * Configurações › folha "Rotinas automáticas".
 * Plano: docs/planos/2026-11-16-rotinas-automaticas-ligar-desligar.md (Task 5) e, desde 29/11/2026,
 * docs/planos/2026-11-29-reguas-cobranca.md (entrega 3, decisão 3): a folha aparece para superadmin
 * OU para quem pode editar a cobrança automática em alguma organização; a tabela dos jobs continua
 * só do superadmin (quem não é vê só as réguas de cobrança).
 * (O banco recusa as RPCs dos jobs para os demais; aqui é só o menu não oferecer o que não abre.)
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const souSuperadmin = vi.fn();
vi.mock('../../services/rotinasAutomaticasService', () => ({
    rotinasAutomaticasService: { souSuperadmin: (...a: unknown[]) => souSuperadmin(...a) },
}));
// a tela da folha e a folha inicial não interessam aqui
vi.mock('../../components/settings/RotinasAutomaticasSettings', () => ({
    default: ({ superadmin }: { superadmin: boolean }) => <div>{superadmin ? 'tela das rotinas com os jobs' : 'tela das rotinas só com as réguas'}</div>,
}));
vi.mock('../../components/settings/NomenclaturaTable', () => ({ default: () => <div>nomenclatura</div> }));

import Settings from '../../components/Settings';
import { ConfirmProvider } from '../../components/ui/confirm';
import { useStore } from '../../store/useStore';

const montar = () => render(<ConfirmProvider><Settings /></ConfirmProvider>);

function comPapel(role: string, permissions: Record<string, unknown> = {}) {
    useStore.setState({
        organizations: [{ id: 'org-a', name: 'Construtora A', address: {}, members: [{ id: 'm1', name: 'Ana', email: 'ana@x.com', role, joinedAt: '', userId: 'u1', permissions }] }] as never,
        currentProfile: { ...useStore.getState().currentProfile, email: 'ana@x.com' },
        session: null,
    });
}

describe('Settings › Rotinas automáticas', () => {
    beforeEach(() => { souSuperadmin.mockReset(); localStorage.clear(); comPapel('member'); });

    it('superadmin vê a folha e abre a tela com os jobs', async () => {
        souSuperadmin.mockResolvedValue(true);
        const user = userEvent.setup();
        montar();
        await user.click(await screen.findByRole('button', { name: /Rotinas automáticas/ }));
        expect(await screen.findByText('tela das rotinas com os jobs')).toBeTruthy();
    });

    it('quem não é superadmin mas edita a cobrança vê a folha só com as réguas', async () => {
        souSuperadmin.mockResolvedValue(false);
        comPapel('member', { canEditDunning: true });
        const user = userEvent.setup();
        montar();
        await waitFor(() => expect(souSuperadmin).toHaveBeenCalled());
        await user.click(await screen.findByRole('button', { name: /Rotinas automáticas/ }));
        expect(await screen.findByText('tela das rotinas só com as réguas')).toBeTruthy();
    });

    it('owner sem nada gravado edita a cobrança (padrão do papel) e vê a folha', async () => {
        souSuperadmin.mockResolvedValue(false);
        comPapel('owner');
        montar();
        expect(await screen.findByRole('button', { name: /Rotinas automáticas/ })).toBeTruthy();
    });

    it('sem superadmin e sem a permissão de editar a cobrança, não vê a folha', async () => {
        souSuperadmin.mockResolvedValue(false);
        comPapel('admin', { canEditDunning: false });
        montar();
        await waitFor(() => expect(souSuperadmin).toHaveBeenCalled());
        await screen.findByText('nomenclatura');
        expect(screen.queryByRole('button', { name: /Rotinas automáticas/ })).toBeNull();
    });
});
