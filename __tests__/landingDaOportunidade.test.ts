/**
 * LANDING DA OPORTUNIDADE (E1, docs/planos/2026-12-04-oportunidade-landing-plano.md, Task 2): o endereço do link, as
 * frases, as travas do formulário "Tenho interesse", o WhatsApp e a leitura pela RPC.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('../lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import {
    frasesDaLanding, linkDoWhatsappDaLanding, motivoDasVistas, pontosComArea, vistasDaLanding, mensagemDeInteresse, motivoDoTelefone, motivoDoValorDaLanding, origemDoInteresse, tokenDaLanding,
    urlDaLanding, aberturasDaLinha, partesDasAberturas,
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

describe('vistas da landing (E2)', () => {
    const vista = (o: Record<string, unknown> = {}) => ({ id: 'v1', nome: 'Aérea', imagem_url: 'https://x/a.jpg', pontos: [], ...o });

    it('lê o jsonb com tolerância: só vistas com imagem, na ordem', () => {
        expect(vistasDaLanding({})).toEqual([]);
        expect(vistasDaLanding({ landing: null })).toEqual([]);
        expect(vistasDaLanding({ landing: { vistas: 'x' } })).toEqual([]);
        const r = vistasDaLanding({ landing: { vistas: [vista({ id: 'a' }), 7, vista({ id: 'b', imagem_url: '  ' }), vista({ id: 'c', nome: '' })] } });
        expect(r.map(v => v.id)).toEqual(['a', 'c']);
        expect(r[1].nome).toBe('Vista 2');
    });

    it('pontos: presos a 0–1, sem área ou sem número saem', () => {
        const [v] = vistasDaLanding({ landing: { vistas: [vista({ pontos: [
            { area_id: 'p', x: 1.4, y: -0.2 },
            { area_id: '', x: 0.5, y: 0.5 },
            { area_id: 'q', x: 'a', y: 0.5 },
            { area_id: 'r', x: 0.25, y: 0.4 },
            null,
        ] })] } });
        expect(v.pontos).toEqual([{ area_id: 'p', x: 1, y: 0 }, { area_id: 'r', x: 0.25, y: 0.4 }]);
    });

    it('video_url vazio vira null', () => {
        expect(vistasDaLanding({ landing: { vistas: [vista({ video_url: ' ' })] } })[0].video_url).toBeNull();
        expect(vistasDaLanding({ landing: { vistas: [vista({ video_url: 'https://x/v.mp4' })] } })[0].video_url).toBe('https://x/v.mp4');
    });

    it('pontosComArea: só os pontos cuja área chegou, com a área junto', () => {
        const piscina = { id: 'p', nome: 'Piscina', descricao: null, area: 120 };
        const v = { id: 'v', nome: 'A', imagem_url: 'u', pontos: [{ area_id: 'p', x: 0.1, y: 0.2 }, { area_id: 'sumiu', x: 0.3, y: 0.3 }] };
        expect(pontosComArea(v, [piscina])).toEqual([{ ponto: { area_id: 'p', x: 0.1, y: 0.2 }, area: piscina }]);
    });

    it('motivoDasVistas: imagem e área de cada ponto', () => {
        expect(motivoDasVistas([])).toBeNull();
        expect(motivoDasVistas([vista(), vista({ imagem_url: '' })])).toBe('Escolha a imagem da vista 2.');
        expect(motivoDasVistas([vista({ nome: 'Aérea', pontos: [{ area_id: '', x: 0.1, y: 0.1 }] })]))
            .toBe('Escolha a área de lazer de cada ponto da vista "Aérea".');
        expect(motivoDasVistas([vista({ pontos: [{ area_id: 'p', x: 0.1, y: 0.1 }] })])).toBeNull();
    });
});

describe('fachadas dentro da vista (E3)', () => {
    const QUADRADO = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    const fachada = { id: 'f1', tower_id: 't1', cantos: QUADRADO, andar_de: 1, andar_ate: 1, colunas: 2, celulas: [['u1', null]] };
    const vista = (o: Record<string, unknown> = {}) => ({ id: 'v1', nome: 'Fachada', imagem_url: 'https://x/f.jpg', pontos: [], ...o });

    it('vista sem a chave lê fachadas vazias; a fachada gravada é lida (não se perde ao salvar)', () => {
        expect(vistasDaLanding({ landing: { vistas: [vista()] } })[0].fachadas).toEqual([]);
        expect(vistasDaLanding({ landing: { vistas: [vista({ fachadas: [fachada, 'lixo'] })] } })[0].fachadas).toEqual([fachada]);
    });

    it('motivoDasVistas inclui a fachada incompleta', () => {
        expect(motivoDasVistas(vistasDaLanding({ landing: { vistas: [vista({ fachadas: [{ ...fachada, cantos: [] }] })] } })))
            .toBe('Clique os 4 cantos da fachada 1 da vista "Fachada".');
    });
});

describe('aberturas (E4)', () => {
    it('lê o embed do PostgREST; vazio ou sem count vira 0', () => {
        expect(aberturasDaLinha({ aberturas: [{ count: 36 }], ultimas: [{ aberto_em: '2026-12-05T14:46:00Z' }] }))
            .toEqual({ aberturas: 36, ultima_abertura: '2026-12-05T14:46:00Z' });
        expect(aberturasDaLinha({ aberturas: [{ count: 0 }], ultimas: [] })).toEqual({ aberturas: 0, ultima_abertura: null });
        expect(aberturasDaLinha({})).toEqual({ aberturas: 0, ultima_abertura: null });
    });

    it('duas linhas: nunca, singular e plural; a data sem o ano quando é o ano corrente', () => {
        const agora = new Date(2026, 11, 20, 9, 0);
        expect(partesDasAberturas(0, null, agora)).toEqual({ vezes: 'Ainda não abriu', ultima: null });
        const iso = new Date(2026, 11, 5, 11, 46).toISOString();
        expect(partesDasAberturas(1, iso, agora)).toEqual({ vezes: '1 vez', ultima: 'última 05/12 11:46' });
        expect(partesDasAberturas(36, iso, agora)).toEqual({ vezes: '36 vezes', ultima: 'última 05/12 11:46' });
        expect(partesDasAberturas(2, iso, new Date(2027, 0, 3))).toEqual({ vezes: '2 vezes', ultima: 'última 05/12/2026 11:46' });
    });
});
