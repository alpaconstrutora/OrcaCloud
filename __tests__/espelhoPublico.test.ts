/**
 * ESPELHO PÚBLICO DO COMPRADOR (E2 de docs/planos/2026-12-02-espelho-publico-do-comprador.md): a montagem da cena a
 * partir da RPC pública, o resumo "% vendido · N livres", o endereço do link e a trava de texto da migration (o que o
 * anônimo pode receber).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { celularValido, digitosDoCelular, mascaraDoCelular, mensagemParaOCorretor, montarEspelhoPublico, resumoDoComprador, textoDoConsentimento } from '../utils/espelhoPublico';
import { tokenDoEspelhoPublico, urlDoEspelhoPublico } from '../services/espelhoPublicoService';
import type { ImovelDoEstoque } from '../utils/espelhoDoEstoque';
import type { CondicaoDeTabela } from '../utils/condicaoDeTabela';

const imovel = (id: string, floor: number, status: string, extra: Partial<ImovelDoEstoque> = {}): ImovelDoEstoque => ({
  id, name: id, type: 'APARTMENT', parent_id: 'predio', status: status as never, block: 'A', floor, private_area: 80, ...extra,
});
// 8 unidades: 3 vendidas, 1 reservada, 1 indisponível (UNAVAILABLE do servidor), 3 livres.
const IMOVEIS = [
  imovel('101', 1, 'SOLD'), imovel('102', 1, 'SOLD'), imovel('201', 2, 'SOLD'), imovel('202', 2, 'RESERVED'),
  imovel('301', 3, 'UNAVAILABLE'), imovel('302', 3, 'AVAILABLE', { price: 500_000 }), imovel('401', 4, 'AVAILABLE'), imovel('402', 4, 'AVAILABLE'),
];
const CONDICAO: CondicaoDeTabela = { etapas: [
  { rotulo: 'Sinal', percentual: 20, parcelas: 1, periodicidade: 'ATO' },
  { rotulo: 'Chaves', percentual: 80, parcelas: 1, periodicidade: 'CHAVES' },
] };

describe('montarEspelhoPublico', () => {
  it('desenha pelo estoque, com a situação do servidor; UNAVAILABLE fica neutro', () => {
    const e = montarEspelhoPublico({ imoveis: IMOVEIS, torres: [], plantas: [], decorado: [], condicao: null });
    const status = Object.fromEntries(e.cena.prismas.filter((p) => p.unitId).map((p) => [p.unitId, p.status]));
    expect(status).toMatchObject({ '101': 'sold', '202': 'reserved', '301': 'other', '302': 'available' });
    expect(e.dados.get('302')?.preco).toBe(500_000);
  });

  it('a condição do plano vai para a ficha de toda unidade; sem condição, nada', () => {
    const com = montarEspelhoPublico({ imoveis: IMOVEIS, torres: [], plantas: [], decorado: [], condicao: CONDICAO });
    expect([...com.dados.values()].every((d) => d.condicao === CONDICAO)).toBe(true);
    const sem = montarEspelhoPublico({ imoveis: IMOVEIS, torres: [], plantas: [], decorado: [], condicao: null });
    expect([...sem.dados.values()].some((d) => d.condicao)).toBe(false);
  });

  it('resumo: "% vendido · N livres"', () => {
    const e = montarEspelhoPublico({ imoveis: IMOVEIS, torres: [], plantas: [], decorado: [], condicao: null });
    expect(resumoDoComprador(e.cena)).toBe('37,5% vendido · 3 livres');
    const vazio = montarEspelhoPublico({ imoveis: [], torres: [], plantas: [], decorado: [], condicao: null });
    expect(resumoDoComprador(vazio.cena)).toBe('Nenhuma unidade para mostrar.');
    const tudo = montarEspelhoPublico({ imoveis: [imovel('101', 1, 'SOLD')], torres: [], plantas: [], decorado: [], condicao: null });
    expect(resumoDoComprador(tudo.cena)).toBe('100% vendido · nenhuma livre');
  });
});

describe('endereço do link', () => {
  const TOKEN = 'a'.repeat(64);
  it('só aceita /espelho/ + 64 hexadecimais', () => {
    expect(tokenDoEspelhoPublico(`/espelho/${TOKEN}`)).toBe(TOKEN);
    expect(tokenDoEspelhoPublico(`/espelho/${TOKEN.toUpperCase()}/`)).toBe(TOKEN);
    expect(tokenDoEspelhoPublico('/espelho/1b2c3d4e-0000-0000-0000-000000000000')).toBeNull();
    expect(tokenDoEspelhoPublico(`/espelho/${TOKEN}x`)).toBeNull();
    expect(tokenDoEspelhoPublico(`/proposta/${TOKEN}`)).toBeNull();
  });
  it('monta a URL a partir da origem', () => {
    expect(urlDoEspelhoPublico(TOKEN, 'https://orcacloud.pages.dev')).toBe(`https://orcacloud.pages.dev/espelho/${TOKEN}`);
  });
});

describe('migration do espelho público (trava de texto)', () => {
  const sql = readFileSync(path.join(process.cwd(), 'supabase/migrations/aplicar_20271204154449_espelho_publico.sql'), 'utf8');
  const corpo = (nome: string) => {
    const i = sql.indexOf(`FUNCTION public.${nome}(`);
    return sql.slice(i, sql.indexOf('$F$;', i));
  };

  it('a leitura pública escolhe coluna por coluna — nada de linha inteira nem chave de comprador ou negociação', () => {
    const get = corpo('fn_espelho_publico_get');
    expect(get).not.toMatch(/to_jsonb\s*\(|row_to_json\s*\(/i);
    for (const chave of ['cpf', 'email', 'phone', 'buyer', 'client', 'cliente', 'comprador', 'proposal', 'proposta', 'deal', 'negocio']) {
      expect(get, chave).not.toContain(`'${chave}'`);
    }
    // A visibilidade é a do portal do corretor (mesmas funções), não uma cópia do predicado.
    expect(get).toContain('fn_broker_portal_get_units(v_portal)');
    expect(get).toContain('fn_broker_portal_get_espelho(v_portal)');
    // Preço só da unidade à venda e com "Exibir preço" ligado.
    expect(get).toContain("p.show_price_to_broker AND p.status = 'AVAILABLE'");
  });

  it('token de 32 bytes aleatórios; tabela sem leitura direta; toda função com REVOKE de PUBLIC', () => {
    expect(sql).toContain("encode(extensions.gen_random_bytes(32), 'hex')");
    expect(sql).toContain('REVOKE ALL ON TABLE public.espelho_links_publicos FROM PUBLIC, anon, authenticated;');
    expect(sql).not.toMatch(/CREATE POLICY/i);
    for (const f of ['fn_broker_espelho_link_gerar(text, uuid)', 'fn_broker_espelho_links_listar(text)', 'fn_broker_espelho_link_revogar(text, text)', 'fn_espelho_publico_get(text)']) {
      expect(sql, f).toContain(`REVOKE ALL ON FUNCTION public.${f} FROM PUBLIC;`);
    }
  });

  it('só o dono revoga o próprio link', () => {
    expect(corpo('fn_broker_espelho_link_revogar')).toContain('broker_id = v_tok.broker_id');
  });
});

describe('"Chamar corretor" (E3): celular, consentimento e mensagem', () => {
  it('celular brasileiro: DDD + 9 + 8 dígitos, com ou sem o 55', () => {
    expect(celularValido('(11) 98765-4321')).toBe(true);
    expect(celularValido('+55 11 98765-4321')).toBe(true);
    expect(digitosDoCelular('+55 (11) 98765-4321')).toBe('11987654321');
    expect(celularValido('(11) 3456-7890')).toBe(false); // fixo
    expect(celularValido('(01) 98765-4321')).toBe(false); // DDD inválido
    expect(celularValido('98765-4321')).toBe(false); // sem DDD
  });
  it('máscara enquanto digita', () => {
    expect(mascaraDoCelular('1')).toBe('(1');
    expect(mascaraDoCelular('1198')).toBe('(11) 98');
    expect(mascaraDoCelular('11987654321')).toBe('(11) 98765-4321');
    expect(mascaraDoCelular('119876543219999')).toBe('(11) 98765-4321');
    expect(mascaraDoCelular('')).toBe('');
  });
  it('texto do consentimento e primeira mensagem', () => {
    expect(textoDoConsentimento('Geraldo', 'Garden')).toBe('Autorizo o corretor Geraldo a me contatar por WhatsApp e telefone sobre o Garden, usando o celular que informei só para este atendimento.');
    expect(mensagemParaOCorretor('Garden', '302')).toBe('Olá! Vi a unidade 302 do Garden no espelho 3D e quero saber mais.');
    expect(mensagemParaOCorretor('Garden', null)).toBe('Olá! Vi o Garden no espelho 3D e quero saber mais.');
  });
});

describe('migration do "Chamar corretor" (trava de texto)', () => {
  const sql = readFileSync(path.join(process.cwd(), 'supabase/migrations/aplicar_20271204181711_espelho_publico_contato.sql'), 'utf8');
  const corpo = sql.slice(sql.indexOf('FUNCTION public.fn_espelho_publico_contato('), sql.indexOf('$F$;'));

  it('decisões do usuário: 30 dias de proteção, celular obrigatório, lead do corretor na organização do portal dele', () => {
    expect(corpo).toContain("now() + interval '30 days'");
    expect(corpo).toContain(String.raw`'^[1-9][1-9]9\d{8}$'`);
    expect(corpo).toContain('v_portal.org_id');
    expect(corpo).toContain("'ESPELHO_PUBLICO'");
    expect(sql).toMatch(/broker_portal_leads_origin_check[\s\S]*'ESPELHO_PUBLICO'/);
  });
  it('link vivo pela mesma régua da leitura; limite por link e por celular; prova do consentimento', () => {
    expect(corpo).toContain('public.fn_espelho_publico_get(p_token)');
    expect(corpo).toMatch(/>= 30\s/);
    expect(corpo).toMatch(/>= 3 THEN/);
    expect(corpo).toContain('consentimento_texto');
  });
  it('devolve só o wa.me — nada do lead nem do telefone cru', () => {
    expect(corpo).toContain("jsonb_build_object('ok', TRUE, 'whatsapp', 'https://wa.me/' || v_tel_cor)");
    expect(corpo).not.toMatch(/to_jsonb\s*\(|row_to_json\s*\(/i);
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.fn_espelho_publico_contato(text, text, text, uuid, text) FROM PUBLIC;');
    expect(sql).toContain('REVOKE ALL ON TABLE public.espelho_publico_contatos FROM PUBLIC, anon, authenticated;');
  });
});
