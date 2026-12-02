// @vitest-environment jsdom
/**
 * Auditoria › atalhos para o "Calcular pelo alvo" (plano docs/planos/2026-12-01-imovib-auditoria-e-alvo.md).
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect } from 'vitest';
import ImovibAuditoriaTab from '../../components/ImovibAuditoriaTab';
import type { AchadoDaAuditoria } from '../../utils/imovibAuditoria';

const achado = (over: Partial<AchadoDaAuditoria>): AchadoDaAuditoria => ({
    id: over.codigo ?? 'x', codigo: 'x', tipo: 'resultado', gravidade: 'info', titulo: 'Achado', onde: { aba: 'executive_summary' }, ...over,
});

describe('Auditoria — Calcular pelo alvo', () => {
    it('botão do topo abre vazio; critério com alvo abre preenchido; sem alvo, sem atalho', async () => {
        const onCalcularPeloAlvo = vi.fn();
        const user = userEvent.setup();
        render(<ImovibAuditoriaTab carregando={false} onRecarregar={vi.fn()} onIrPara={vi.fn()} onCalcularPeloAlvo={onCalcularPeloAlvo} achados={[
            achado({ id: 'm', codigo: 'criterio_nao_atendido', titulo: 'Margem líquida sobre o VGV: não atende', alvo: { indicador: 'margem', valor: 15 } }),
            achado({ id: 'e', codigo: 'criterio_nao_atendido', titulo: 'Exposição máxima de caixa: não atende' }),
        ]} />);
        await user.click(screen.getByRole('button', { name: 'Calcular pelo alvo' }));
        expect(onCalcularPeloAlvo).toHaveBeenLastCalledWith();
        const atalhos = screen.getAllByRole('button', { name: /Calcular o que mudar/ });
        expect(atalhos).toHaveLength(1);
        await user.click(atalhos[0]);
        expect(onCalcularPeloAlvo).toHaveBeenLastCalledWith({ indicador: 'margem', valor: 15 });
    });
});
