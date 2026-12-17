/**
 * PÁGINA DE VENDA, F2 (docs/planos/2026-12-15-pagina-de-venda.md): a migration que leva a cena aos dois links.
 * Trava de texto sobre a ÚLTIMA definição de cada função (esta migration): lista explícita de chaves, nada de
 * comprador/negócio, caminho do bucket fora, empreendimento do prédio só da mesma organização, ACL repetida.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ler = (arquivo: string) => readFileSync(path.join(__dirname, '../supabase/migrations', arquivo), 'utf8').replace(/--.*$/gm, '');
const sql = ler('aplicar_20271216700000_pagina_de_venda_nos_links.sql');
// O miolo foi redefinido depois (P1 do "Prédio que gira": formato GIRO_VISTAS) — as travas valem para a ÚLTIMA definição.
const sqlDoMiolo = ler('aplicar_20271217700000_pagina_de_venda_giro_vistas.sql');
const corpo = (nome: string, fonte = sql) => {
  const i = fonte.indexOf(`FUNCTION public.${nome}(`);
  expect(i, nome).toBeGreaterThan(-1);
  const fim = fonte.slice(i).search(/\$(F|function)\$;/);
  return fonte.slice(i, i + fim);
};

describe('fn_pagina_de_venda_resposta (miolo, última definição)', () => {
  const f = corpo('fn_pagina_de_venda_resposta', sqlDoMiolo);

  it('só responde página publicada e escolhe chave por chave', () => {
    expect(f).toContain(`(v_p -> 'publicada') IS DISTINCT FROM 'true'::jsonb`);
    expect(f).not.toMatch(/to_jsonb\s*\(|row_to_json\s*\(/i);
    for (const chave of ['quartos', 'suites', 'vagas', 'situacao', 'preco', 'tipologia_chave', 'imagem_url', 'url_celular', 'vistas', 'fachadas', 'paradas']) {
      expect(f, chave).toContain(`'${chave}'`);
    }
  });

  it('nunca entrega comprador, negócio ou o caminho no bucket', () => {
    for (const chave of ['cpf', 'email', 'phone', 'buyer', 'client', 'cliente', 'comprador', 'deal', 'negocio', 'path', 'path_celular', 'tecnica_url', 'com_medidas_url']) {
      expect(f, chave).not.toContain(`'${chave}'`);
    }
  });

  it('preço só de disponível com "Exibir preço"; unidade que o corretor não vê sai indisponível', () => {
    expect(f).toContain(`CASE WHEN v.situacao = 'disponivel' AND COALESCE(cp.show_price_to_broker, FALSE)`);
    expect(f).toMatch(/p_visiveis IS NOT NULL[\s\S]*THEN 'indisponivel' ELSE s\.situacao END/);
  });

  it('a situação é a mesma regra D13 da landing (cópia fiel do CASE)', () => {
    const caso = (t: string) => t.slice(t.indexOf('WHEN u.is_vendavel IS FALSE'), t.indexOf('END AS situacao')).replace(/\s+/g, ' ');
    expect(caso(f)).toBe(caso(corpo('fn_landing_resposta')));
  });
});

describe('formato GIRO_VISTAS (P1 do "Prédio que gira")', () => {
  const f = corpo('fn_pagina_de_venda_resposta', sqlDoMiolo);

  it('responde os dois formatos e nenhum outro', () => {
    expect(f).toContain(`v_formato NOT IN ('FACHADA_QUE_ACENDE', 'GIRO_VISTAS')`);
    expect(f).toContain(`'formato', 'GIRO_VISTAS'`);
    expect(f).toContain(`'formato', 'FACHADA_QUE_ACENDE'`);
  });

  it('vista: imagem só com url e url_celular; vista sem imagem fica de fora', () => {
    expect(f).toMatch(/'imagem', jsonb_build_object\('url', [^)]*'url_celular', [^)]*\)/);
    expect(f).toContain(`WHERE jsonb_typeof(vi.v -> 'imagem') = 'object'`);
  });

  it('as unidades vêm das células de todas as vistas, pela mesma consulta da fachada', () => {
    expect(f).toMatch(/jsonb_array_elements\(v_vistas\)[\s\S]*jsonb_array_elements\(vi\.v -> 'fachadas'\)/);
    expect(f.match(/FROM public\.empreendimento_units u/g)).toHaveLength(1);
  });

  it('só o miolo muda: os links seguem com a definição da F2; ACL repetida', () => {
    expect(sqlDoMiolo).not.toMatch(/FUNCTION public\.fn_landing_resposta|FUNCTION public\.fn_espelho_publico_get/);
    expect(sqlDoMiolo).toContain('REVOKE ALL ON FUNCTION public.fn_pagina_de_venda_resposta(uuid, uuid[]) FROM PUBLIC, anon, authenticated;');
    expect(sqlDoMiolo).toContain('GRANT EXECUTE ON FUNCTION public.fn_pagina_de_venda_resposta(uuid, uuid[]) TO service_role;');
    expect(sqlDoMiolo).not.toMatch(/CREATE POLICY|GRANT EXECUTE[^;]*\b(anon|authenticated)\b/i);
  });
});

describe('os dois links', () => {
  it('a landing manda a página do empreendimento da oportunidade, sem filtro de visibilidade', () => {
    expect(corpo('fn_landing_resposta')).toContain(`'pagina_de_venda', public.fn_pagina_de_venda_resposta(v_emp, NULL)`);
  });

  it('o espelho do comprador acha o empreendimento do prédio na MESMA organização e passa as unidades do corretor', () => {
    const g = corpo('fn_espelho_publico_get');
    expect(g).toContain('b.organization_id = e.organization_id');
    expect(g).toContain(`'pagina_de_venda', public.fn_pagina_de_venda_resposta(v_emp, v_ids)`);
    // O que já era travado no espelho continua.
    expect(g).toContain('fn_broker_portal_get_units(v_portal)');
    expect(g).toContain("p.show_price_to_broker AND p.status = 'AVAILABLE'");
    expect(g).not.toMatch(/to_jsonb\s*\(|row_to_json\s*\(/i);
  });

  it('ACL repetida: miolos sem anon/authenticated; link do comprador com anon', () => {
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.fn_pagina_de_venda_resposta(uuid, uuid[]) FROM PUBLIC, anon, authenticated;');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.fn_landing_resposta(public.investor_opportunities, text, text) FROM PUBLIC, anon, authenticated;');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.fn_espelho_publico_get(text) FROM PUBLIC;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.fn_espelho_publico_get(text) TO anon, authenticated, service_role;');
    expect(sql).not.toMatch(/CREATE POLICY/i);
  });
});
