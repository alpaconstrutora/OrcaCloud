// @vitest-environment jsdom
/**
 * Auditoria › Parecer da IA (plano docs/planos/2026-12-01-imovib-auditoria-e-alvo.md, Entrega 2).
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const svc = vi.hoisted(() => ({ gerarParecerDaAuditoria: vi.fn() }));
vi.mock('../../services/imovibService', () => ({
    imovibService: svc,
    ErroDoParecerDaIa: class extends Error { constructor(m: string, public naoConfigurada = false) { super(m); } },
}));
vi.mock('../../lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));

import ImovibParecerDaIaCard from '../../components/ImovibParecerDaIaCard';
import { ImovibEdicaoProvider } from '../../hooks/useImovibEdicao';
import { computeImovibMath } from '../../utils/imovibMotor';
import { auditarEstudo } from '../../utils/imovibAuditoria';
import { assinaturaDaEntrada, entradaDoParecer } from '../../utils/imovibParecerIa';
import { baseStudy } from '../fixtures/imovibEstudos';

const ok = <T,>(dados: T) => ({ ok: true as const, dados });
const estudo = (over: Record<string, unknown> = {}) => ({ ...baseStudy(over), organization_id: 'org', version: '1.0', created_at: '', updated_at: '' }) as any;
const achadosDe = (s: any) => auditarEstudo({ study: s, math: computeImovibMath(s), hoje: '2026-12-01', comparaveis: ok([]), riscos: ok([]), dueDiligence: ok([]), socios: ok([]), cub: ok(null), versoesPublicadas: ok([]) });
const parecer = (assinatura: string) => ({
    texto: 'O estudo ainda não serve de base: faltam comparáveis e riscos.', assinatura,
    pontos: [{ titulo: 'Cadastre os riscos', detalhe: 'Sem riscos o Comitê não decide.', prioridade: 'alta' as const }],
    observacoes: ['70% do preço nas chaves empurra o payback para o fim.'],
    gerado_em: '2026-12-01T15:00:00Z', gerado_por: 'u1', gerado_por_nome: 'Ana', modelo: 'claude-opus-5-5',
});

function tela(s: any, { achados = achadosDe(s) as any, pode = true } = {}) {
    const onGerado = vi.fn();
    render(
        <ImovibEdicaoProvider value={pode ? { pode: true, motivo: '' } : { pode: false, motivo: 'Sem permissão para editar este estudo.' }}>
            <ImovibParecerDaIaCard study={s} math={computeImovibMath(s)} achados={achados} onGerado={onGerado} />
        </ImovibEdicaoProvider>,
    );
    return { onGerado, user: userEvent.setup() };
}
const botao = () => screen.getByRole('button', { name: /Gerar/ }) as HTMLButtonElement;

beforeEach(() => { svc.gerarParecerDaAuditoria = vi.fn(); });

describe('Parecer da IA', () => {
    it('sem parecer: diz que não há e oferece gerar', () => {
        tela(estudo());
        expect(screen.getByText('Ainda sem parecer para este estudo.')).toBeTruthy();
        expect(botao().textContent).toContain('Gerar parecer');
        expect(botao().disabled).toBe(false);
    });

    it('desligado diz o motivo: sem permissão, ou auditoria ainda conferindo', () => {
        tela(estudo(), { pode: false });
        expect(botao().disabled).toBe(true);
        expect(botao().parentElement!.getAttribute('title')).toBe('Sem permissão para editar este estudo.');
    });

    it('auditoria ainda conferindo: desligado com o motivo', () => {
        tela(estudo(), { achados: null });
        expect(botao().parentElement!.getAttribute('title')).toBe('Aguarde a auditoria terminar de conferir o estudo.');
    });

    it('gerar manda a entrada da auditoria e recarrega o estudo quando gravou', async () => {
        const s = estudo();
        svc.gerarParecerDaAuditoria.mockResolvedValue({ parecer: parecer('x'), gravado: true, aviso: null });
        const { onGerado, user } = tela(s);
        await user.click(botao());
        await waitFor(() => expect(onGerado).toHaveBeenCalled());
        const [, entrada] = svc.gerarParecerDaAuditoria.mock.calls[0];
        expect(entrada).toEqual(entradaDoParecer(s, computeImovibMath(s), achadosDe(s)));
    });

    it('falha da IA aparece na tela; chave não configurada vira aviso, não erro', async () => {
        const { ErroDoParecerDaIa } = await import('../../services/imovibService');
        // Função simples, não vi.fn: o Vitest acusava como falha do teste o erro lançado DENTRO do vi.fn, mesmo
        // pego pelo componente (o alerta aparecia e nada ficava sem tratamento).
        svc.gerarParecerDaAuditoria = (async () => { throw new (ErroDoParecerDaIa as any)('IA não configurada: falta a chave.', true); }) as any;
        const { user } = tela(estudo());
        await user.click(botao());
        const alerta = await screen.findByRole('alert');
        expect(alerta.textContent).toContain('IA não configurada');
        expect(alerta.className).toContain('text-amber-700');
    });

    it('parecer guardado: texto, pontos com prioridade, observações da IA; avisa quando o estudo mudou', async () => {
        const s = estudo();
        const atual = await assinaturaDaEntrada(entradaDoParecer(s, computeImovibMath(s), achadosDe(s)));
        const { unmount } = render(
            <ImovibEdicaoProvider value={{ pode: true, motivo: '' }}>
                <ImovibParecerDaIaCard study={{ ...s, auditoria_ia: parecer(atual) }} math={computeImovibMath(s)} achados={achadosDe(s) as any} onGerado={vi.fn()} />
            </ImovibEdicaoProvider>,
        );
        expect(screen.getByText(/O estudo ainda não serve de base/)).toBeTruthy();
        expect(screen.getByText('Cadastre os riscos')).toBeTruthy();
        expect(screen.getByText(/prioridade alta/).className).toContain('text-red-700');
        expect(screen.getByText(/Observações da IA/)).toBeTruthy();
        expect(screen.getByRole('button', { name: /Gerar de novo/ })).toBeTruthy();
        await waitFor(() => expect(screen.queryByText(/o estudo mudou desde este parecer/)).toBeNull());
        unmount();

        render(
            <ImovibEdicaoProvider value={{ pode: true, motivo: '' }}>
                <ImovibParecerDaIaCard study={{ ...s, auditoria_ia: parecer('outra-assinatura') }} math={computeImovibMath(s)} achados={achadosDe(s) as any} onGerado={vi.fn()} />
            </ImovibEdicaoProvider>,
        );
        expect(await screen.findByText(/o estudo mudou desde este parecer/)).toBeTruthy();
    });
});
