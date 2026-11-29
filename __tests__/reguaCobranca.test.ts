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

// ── Entrega 2: o motor das réguas ───────────────────────────────────────────────
import {
    VARIAVEIS, diasDoVencimento, emAberto, etapaVence, planoDeEnvios, renderizar, variaveisDoItem,
    type EtapaRegua, type ItemRegua,
} from '../supabase/functions/_shared/reguaCobranca';

const etapa = (p: Partial<EtapaRegua>): EtapaRegua => ({
    id: 'e', days_offset: 0, repetir_a_cada_dias: null, repetir_vezes: null, ...p,
});

describe('diasDoVencimento — hoje − vencimento, em dias de calendário', () => {
    it('positivo depois do vencimento, negativo antes, zero no dia', () => {
        expect(diasDoVencimento('2026-11-29', '2026-11-27')).toBe(2);
        expect(diasDoVencimento('2026-11-29', '2026-12-04')).toBe(-5);
        expect(diasDoVencimento('2026-11-29', '2026-11-29')).toBe(0);
    });
    it('atravessa mês e ano sem erro de fuso', () => {
        expect(diasDoVencimento('2027-01-01', '2026-12-31')).toBe(1);
        expect(diasDoVencimento('2026-03-01', '2026-02-28')).toBe(1);
    });
});

describe('etapaVence — o exemplo do pedido: −5, −2, −1 e +2 dias', () => {
    const regua = [-5, -2, -1, 2].map(d => etapa({ id: `d${d}`, days_offset: d }));
    it('cada etapa sai só no seu dia (ocorrência 0)', () => {
        for (const e of regua) {
            expect(etapaVence(e, e.days_offset)).toBe(0);
            expect(etapaVence(e, e.days_offset - 1)).toBeNull();
            expect(etapaVence(e, e.days_offset + 1)).toBeNull();
        }
    });
});

describe('etapaVence — repetição', () => {
    const e = etapa({ days_offset: 3, repetir_a_cada_dias: 7 });
    it('+3 dias e repete a cada 7 enquanto estiver em aberto', () => {
        expect(etapaVence(e, 3)).toBe(0);
        expect(etapaVence(e, 10)).toBe(1);
        expect(etapaVence(e, 17)).toBe(2);
        expect(etapaVence(e, 4)).toBeNull();
        expect(etapaVence(e, 2)).toBeNull();
    });
    it('com limite: "mais 1 vez" para depois da 1ª repetição', () => {
        const limitada = etapa({ days_offset: 3, repetir_a_cada_dias: 7, repetir_vezes: 1 });
        expect(etapaVence(limitada, 10)).toBe(1);
        expect(etapaVence(limitada, 17)).toBeNull();
    });
    it('repetição antes do vencimento também funciona (a cada 2 dias a partir de −6)', () => {
        const antes = etapa({ days_offset: -6, repetir_a_cada_dias: 2, repetir_vezes: 2 });
        expect([-6, -4, -2, 0].map(d => etapaVence(antes, d))).toEqual([0, 1, 2, null]);
    });
});

describe('emAberto — item pago, recebido ou concluído não recebe mais aviso', () => {
    it('título a receber', () => {
        expect(emAberto('titulo_receber', { status: 'PENDING', business_status: 'EMITIDO' })).toBe(true);
        for (const b of ['RECEBIDO', 'CANCELADO', 'RENEGOCIADO']) expect(emAberto('titulo_receber', { status: 'PENDING', business_status: b })).toBe(false);
        expect(emAberto('titulo_receber', { status: 'CANCELLED', business_status: 'EMITIDO' })).toBe(false);
    });
    it('tarefa de equipe', () => {
        expect(emAberto('tarefa_equipe', { status: 'open' })).toBe(true);
        expect(emAberto('tarefa_equipe', { status: 'done' })).toBe(false);
        expect(emAberto('tarefa_equipe', { status: 'snoozed' })).toBe(false);
    });
    it('conta a pagar', () => {
        expect(emAberto('conta_pagar', { status: 'PENDING' })).toBe(true);
        expect(emAberto('conta_pagar', { status: 'CONCILIATED' })).toBe(false);
        expect(emAberto('conta_pagar', { status: 'PENDING', business_status: 'PAGO' })).toBe(false);
    });
});

describe('planoDeEnvios — item × etapa devida hoje', () => {
    const item = (id: string, vencimento: string, p: Partial<ItemRegua> = {}): ItemRegua =>
        ({ id, vencimento, status: 'PENDING', business_status: 'EMITIDO', ...p });
    it('só os pares que vencem hoje, com a ocorrência', () => {
        const etapas = [etapa({ id: 'menos2', days_offset: -2 }), etapa({ id: 'mais3', days_offset: 3, repetir_a_cada_dias: 7 })];
        const itens = [item('a', '2026-12-01'), item('b', '2026-11-19'), item('c', '2026-11-28'), item('pago', '2026-12-01', { business_status: 'RECEBIDO' })];
        const plano = planoDeEnvios('titulo_receber', etapas, itens, '2026-11-29');
        expect(plano.map(p => `${p.item.id}:${p.etapa.id}:${p.ocorrencia}`).sort()).toEqual(['a:menos2:0', 'b:mais3:1']);
    });
    it('item sem vencimento fica fora', () => {
        expect(planoDeEnvios('tarefa_equipe', [etapa({ days_offset: 0 })], [item('x', '', { status: 'open' })], '2026-11-29')).toEqual([]);
    });
});

describe('renderizar e variáveis', () => {
    it('troca as variáveis e escapa só o VALOR (o HTML do texto continua valendo)', () => {
        const esc = (s: string) => s.replace(/</g, '&lt;');
        expect(renderizar('<b>Olá {{nome}}</b>, {{nada}}fim', { nome: '<script>' }, esc)).toBe('<b>Olá &lt;script></b>, fim');
    });
    it('cada alvo tem as suas variáveis, todas preenchidas pelo item', () => {
        expect(VARIAVEIS.titulo_receber.map(v => v.chave)).toEqual(
            ['nome', 'valor', 'vencimento', 'descricao', 'projeto', 'dias_atraso', 'dias_para_vencer', 'empresa']);
        expect(VARIAVEIS.tarefa_equipe.map(v => v.chave)).toContain('responsavel');
        expect(VARIAVEIS.conta_pagar.map(v => v.chave)).toContain('fornecedor');
        const vars = variaveisDoItem('titulo_receber', {
            nome: 'Ana', valor: 1234.5, vencimento: '2026-12-04', descricao: 'Parcela 3', projeto: 'Garden', empresa: 'Alpa',
        }, -5);
        expect(vars).toMatchObject({ nome: 'Ana', vencimento: '04/12/2026', dias_atraso: '0', dias_para_vencer: '5', empresa: 'Alpa' });
        expect(vars.valor).toMatch(/R\$\s?1\.234,50/);
        for (const v of VARIAVEIS.titulo_receber) expect(vars[v.chave]).toBeDefined();
    });
});
