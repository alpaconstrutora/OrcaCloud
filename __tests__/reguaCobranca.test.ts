/**
 * Regras puras das réguas de cobrança e do aviso de tarefa pelo WhatsApp (OpenWA).
 * Plano: docs/planos/2026-11-29-reguas-cobranca.md — entrega 1 (aviso da Diretoria).
 */
import { describe, expect, it } from 'vitest';
import { comandoIdAvisoDeTarefa, telefoneDaPessoa, textoWhatsappDaTarefa } from '../supabase/functions/_shared/reguaCobranca';

describe('telefoneDaPessoa — membro da org, depois perfil, depois colaborador', () => {
    it('usa o telefone do membro da organização quando existe', () => {
        expect(telefoneDaPessoa({ membro: '(35) 99700-3003', perfil: '11 98888-7777', colaborador: '21 97777-6666' })).toBe('(35) 99700-3003');
    });
    it('sem o do membro, usa o do perfil; sem os dois, o do colaborador', () => {
        expect(telefoneDaPessoa({ membro: '  ', perfil: '11 98888-7777', colaborador: '21 97777-6666' })).toBe('11 98888-7777');
        expect(telefoneDaPessoa({ membro: null, perfil: undefined, colaborador: '21 97777-6666' })).toBe('21 97777-6666');
    });
    it('sem nenhum, devolve null (a mensagem não entra na fila)', () => {
        expect(telefoneDaPessoa({ membro: null, perfil: '', colaborador: null })).toBeNull();
    });
});

describe('comandoIdAvisoDeTarefa — uma mensagem por aviso', () => {
    it('é a mesma para a mesma tarefa e o mesmo horário de aviso (retentativa não duplica)', () => {
        const a = comandoIdAvisoDeTarefa('t1', '2026-11-29T12:00:00.123Z');
        expect(a).toBe(comandoIdAvisoDeTarefa('t1', '2026-11-29T12:00:00.123Z'));
        expect(a).toBe('tarefa:t1:2026-11-29T12:00:00.123Z');
    });
    it('muda quando o aviso é marcado de novo (nova cobrança)', () => {
        expect(comandoIdAvisoDeTarefa('t1', '2026-11-29T12:00:00Z')).not.toBe(comandoIdAvisoDeTarefa('t1', '2026-11-30T12:00:00Z'));
    });
    it('cabe nos 200 caracteres do comando da fila', () => {
        expect(comandoIdAvisoDeTarefa('x'.repeat(36), '2026-11-29T12:00:00.000000+00:00').length).toBeLessThanOrEqual(200);
    });
});

describe('textoWhatsappDaTarefa', () => {
    it('abre com a empresa (o número é da plataforma) e traz título, descrição e prazo', () => {
        const t = textoWhatsappDaTarefa({
            empresa: 'Alpa Construtora', titulo: 'Cobrança da diretoria: 3 tarefas de equipe vencidas',
            descricao: 'A diretoria pediu providência sobre: 3 tarefas de equipe vencidas.', prazo: '2026-12-01T21:00:00Z',
        });
        expect(t.split('\n')[0]).toBe('*Alpa Construtora* — Cobrança da diretoria: 3 tarefas de equipe vencidas');
        expect(t).toContain('A diretoria pediu providência sobre: 3 tarefas de equipe vencidas.');
        expect(t).toContain('Prazo: 01/12/2026');   // data de Brasília
    });
    it('sem descrição nem prazo, não deixa linha vazia sobrando nem "undefined"', () => {
        const t = textoWhatsappDaTarefa({ empresa: '', titulo: 'Revisar orçamento', descricao: null, prazo: null });
        expect(t).toBe('*ÒPURA* — Revisar orçamento');
    });
});
