/**
 * LANDING DA OPORTUNIDADE (E1, docs/planos/2026-12-04-oportunidade-landing-plano.md, Task 2): o endereço do link, as
 * frases, as travas do formulário "Tenho interesse", o WhatsApp e a leitura pela RPC.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('../lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import {
    frasesDaLanding, linkDoWhatsappDaLanding, mensagemDeInteresse, motivoDoTelefone, motivoDoValorDaLanding, origemDoInteresse, tokenDaLanding,
    urlDaLanding,
} from '../utils/landingDaOportunidade';
import { landingService } from '../services/landingDaOportunidadeService';

const T = 'a'.repeat(64);

describe('endereço da landing', () => {
    it('só /apresentacao/<64 hex> é token', () => {
        expect(tokenDaLanding(`/apresentacao/${T}`)).toBe(T);
        expect(tokenDaLanding(`/apresentacao/${T.toUpperCase()}/`)).toBe(T);
        expect(tokenDaLanding('/apresentacao/abc')).toBeNull();
        expect(tokenDaLanding(`/espelho/${T}`)).toBeNull();
    });
    it('monta o endereço com a origem', () => {
        expect(urlDaLanding(T, 'https://x.dev')).toBe(`https://x.dev/apresentacao/${T}`);
    });
});

describe('frasesDaLanding', () => {
    it('tira vazias; sem frases usa o subtítulo; sem nada, nenhuma', () => {
        expect(frasesDaLanding({ landing: { frases: [' A ', '', 'B'] }, subtitle: 'S' })).toEqual(['A', 'B']);
        expect(frasesDaLanding({ landing: null, subtitle: 'S' })).toEqual(['S']);
        expect(frasesDaLanding({ landing: { frases: ['  '] }, subtitle: '' })).toEqual([]);
        expect(frasesDaLanding({})).toEqual([]);
    });
});

describe('travas do "Tenho interesse"', () => {
    it('valor: obrigatório e acima do ticket mínimo', () => {
        expect(motivoDoValorDaLanding(null, 100000)).toBe('Informe quanto você pretende investir.');
        expect(motivoDoValorDaLanding(0, null)).toBe('Informe quanto você pretende investir.');
        expect(motivoDoValorDaLanding(50000, 100000)?.replace(/\s/g, ' ')).toContain('R$ 100.000');
        expect(motivoDoValorDaLanding(100000, 100000)).toBeNull();
        expect(motivoDoValorDaLanding(1, null)).toBeNull();
    });
    it('telefone: com DDD', () => {
        expect(motivoDoTelefone('(19) 9999')).toBe('Informe um telefone com DDD.');
        expect(motivoDoTelefone('(19) 99999-0000')).toBeNull();
    });
});

describe('WhatsApp', () => {
    it('sem número do contato, sem link', () => {
        expect(linkDoWhatsappDaLanding(null, 'x')).toBeNull();
        expect(linkDoWhatsappDaLanding('', 'x')).toBeNull();
        expect(linkDoWhatsappDaLanding('(19) 99999-0000', 'oi')).toBe('https://wa.me/5519999990000?text=oi');
    });
    it('a mensagem leva nome, título e valor', () => {
        const m = mensagemDeInteresse({ nome: 'Ana', titulo: 'Garden', valor: 150000 }).replace(/\s/g, ' ');
        expect(m).toBe('Olá! Sou Ana e tenho interesse em "Garden", com aporte de R$ 150.000,00.');
    });
});

describe('origemDoInteresse', () => {
    it('só interesse pelo link tem origem; sem o nome (RLS), o genérico', () => {
        expect(origemDoInteresse({})).toBeNull();
        expect(origemDoInteresse({ landing_link_id: 'l', link_da_landing: { nome: 'Maria' } })).toBe('via link de Maria');
        expect(origemDoInteresse({ landing_link_id: 'l', link_da_landing: null })).toBe('via link da apresentação');
    });
});

describe('landingService', () => {
    beforeEach(() => rpc.mockReset());

    it('link que não vale = null', async () => {
        rpc.mockResolvedValue({ data: { valid: false, motivo: 'indisponivel' }, error: null });
        await expect(landingService.ler(T)).resolves.toBeNull();
        expect(rpc).toHaveBeenCalledWith('fn_landing_get', { p_token: T });
    });

    it('encerrada chega só com título e contato', async () => {
        rpc.mockResolvedValue({ data: { valid: true, estado: 'encerrada', oportunidade: { title: 'G', contato_whatsapp: null } }, error: null });
        await expect(landingService.ler(T)).resolves.toEqual({ estado: 'encerrada', oportunidade: { title: 'G', contato_whatsapp: null } });
    });

    it('ativa chega com a oportunidade, a versão e o destinatário', async () => {
        rpc.mockResolvedValue({ data: {
            valid: true, estado: 'ativa', versao: null, destinatario: { nome: 'Ana', telefone: null },
            oportunidade: { id: 'o', organization_id: 'g', title: 'G', indicadores_da_versao: { tir: 0.2 }, landing: { frases: ['F'] } },
        }, error: null });
        const d = await landingService.ler(T);
        expect(d?.estado).toBe('ativa');
        if (d?.estado !== 'ativa') return;
        expect(d.oportunidade.landing).toEqual({ frases: ['F'] });
        expect(d.oportunidade.title).toBe('G');
        expect(d.destinatario).toEqual({ nome: 'Ana', telefone: null });
    });

    it('pelo portal usa o token do portal e a oportunidade', async () => {
        rpc.mockResolvedValue({ data: { valid: false }, error: null });
        await landingService.lerPeloPortal('tok', 'opp');
        expect(rpc).toHaveBeenCalledWith('fn_investor_portal_get_landing', { p_token: 'tok', p_opportunity_id: 'opp' });
    });

    it('interesse recusado devolve o motivo do banco', async () => {
        rpc.mockResolvedValue({ data: { valid: false, motivo: 'Valor abaixo do mínimo' }, error: null });
        await expect(landingService.registrarInteresse(T, { nome: 'A', telefone: '19999990000', valor: 1 }))
            .rejects.toThrow('Valor abaixo do mínimo');
        expect(rpc).toHaveBeenCalledWith('fn_landing_interesse', { p_token: T, p_nome: 'A', p_telefone: '19999990000', p_valor: 1 });
    });
});
