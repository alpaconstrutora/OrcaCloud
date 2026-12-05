/**
 * MAPA DO LAZER NO ESPELHO (E5 de docs/planos/2026-12-02-espelho-publico-do-comprador.md): a leitura que nunca derruba
 * o portal, a posição do clique em fração da imagem, a passagem até a cena (corretor/link público e investidor) e a
 * trava de texto da migration.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fracaoNoRetangulo, mapaDoLazerDaColuna, mapaDoLazerDasTorres, textoDaArea, type MapaDoLazer } from '../utils/espelhoMapaDoLazer';
import { montarCenaDoEspelho } from '../utils/espelhoDeVendas3d';
import { montarEspelhoDoEstoque, type TorreDaEstrutura } from '../utils/espelhoDoEstoque';
import { montarEspelhoDoInvestidor, type ObraDoEspelho } from '../utils/espelhoDoInvestidor';

const MAPA: MapaDoLazer = {
  imagem_url: 'https://x/implantacao.jpg',
  pinos: [
    { x: 0.75, y: 0.1, nome: 'Piscina', descricao: 'Raia de 25 m', area: 146.3447, foto_url: 'https://x/piscina.jpg' },
    { x: 0.25, y: 0.5, nome: 'Playground', descricao: null, area: null, foto_url: null },
  ],
};

describe('formato que chega das RPCs', () => {
  it('mapaDoLazerDaColuna: o mapa como veio; sem imagem = null; pino torto sai sozinho', () => {
    expect(mapaDoLazerDaColuna(JSON.parse(JSON.stringify(MAPA)))).toEqual(MAPA);
    expect(mapaDoLazerDaColuna(null)).toBeNull();
    expect(mapaDoLazerDaColuna({ pinos: MAPA.pinos })).toBeNull();
    expect(mapaDoLazerDaColuna({ imagem_url: '  ', pinos: [] })).toBeNull();
    const torto = mapaDoLazerDaColuna({
      ...MAPA,
      pinos: [...MAPA.pinos, { x: 1.2, y: 0, nome: 'fora' }, { x: 0.1, y: 0.1, nome: '' }, { x: '0.1', y: 0.1, nome: 'texto' }, null],
    });
    expect(torto?.pinos.map((p) => p.nome)).toEqual(['Piscina', 'Playground']);
    expect(mapaDoLazerDaColuna({ imagem_url: 'u', pinos: 'x' })).toEqual({ imagem_url: 'u', pinos: [] });
  });

  it('mapaDoLazerDasTorres: o primeiro válido das linhas de torre', () => {
    expect(mapaDoLazerDasTorres([{ mapa_do_lazer: null }, { mapa_do_lazer: MAPA }])).toEqual(MAPA);
    expect(mapaDoLazerDasTorres([{}])).toBeNull();
    expect(mapaDoLazerDasTorres(undefined)).toBeNull();
  });

  it('área no texto: inteira sem casas, senão uma casa', () => {
    expect(textoDaArea(120)).toBe('120 m²');
    expect(textoDaArea(146.3447)).toBe('146,3 m²');
    expect(textoDaArea(null)).toBeNull();
  });

  it('fracaoNoRetangulo: o clique em fração da imagem inteira, preso a 0–1, 4 casas; sem tamanho = null', () => {
    const r = { left: 100, top: 50, width: 400, height: 200 };
    expect(fracaoNoRetangulo(r, 300, 100)).toEqual({ x: 0.5, y: 0.25 });
    expect(fracaoNoRetangulo(r, 90, 400)).toEqual({ x: 0, y: 1 });
    expect(fracaoNoRetangulo(r, 233.33333, 50)).toEqual({ x: 0.3333, y: 0 });
    expect(fracaoNoRetangulo({ left: 0, top: 0, width: 0, height: 10 }, 1, 1)).toBeNull();
  });
});

describe('o mapa até a cena', () => {
  const TORRE = { id: 'A', name: 'Torre A', sort_order: 0, units: [1, 2].map((n) => ({ id: `u${n}`, name: `${n}01`, floor: n, floor_tipo: null, private_area: 50, status: 'DISPONIVEL' as never, sort_order: 0 })) };

  it('a cena leva o mapa mesmo com a torre esquemática (o lazer não depende da forma do prédio)', () => {
    expect(montarCenaDoEspelho({ torres: [TORRE], mapaDoLazer: MAPA }).mapaDoLazer).toEqual(MAPA);
    expect(montarCenaDoEspelho({ torres: [TORRE] }).mapaDoLazer).toBeNull();
  });

  it('Portal do Corretor e link do comprador: a chave `mapa_do_lazer` da torre chega à cena', () => {
    const imoveis = [{ id: '101', name: 'Apto 101', number: '101', type: 'APARTMENT', parent_id: 'predio', status: 'AVAILABLE', block: 'A', floor: 1, private_area: 80, price: 1 }] as never;
    const estrutura = [{ id: 't1', name: 'Torre A', sort_order: 0, units: [], floors: [], mapa_do_lazer: MAPA }] as unknown as TorreDaEstrutura[];
    expect(montarEspelhoDoEstoque({ imoveis, negocios: [], estrutura }).cena.mapaDoLazer).toEqual(MAPA);
    expect(montarEspelhoDoEstoque({ imoveis, negocios: [] }).cena.mapaDoLazer).toBeNull();
  });

  it('Portal do Investidor: a chave `mapa_do_lazer` da torre chega à cena', () => {
    const obra = {
      project_id: 'p1', project_name: 'Garden', vgv_vendido: 0,
      torres: [{
        id: 't1', name: 'Torre A', sort_order: 0, floors_count: 2, units_per_floor: 2, pe_direito_padrao_m: 3, elevacao_terreo_m: null,
        ordem_das_unidades_na_planta: 'POSICAO', blueprint_quadra_uid: null, distancias_entre_torres: null, floors: [],
        mapa_do_lazer: MAPA,
        units: [1, 2].map((n) => ({ id: `u${n}`, name: `${n}01`, floor: n, floor_tipo: null, typology: null, private_area: 80, bedrooms: null, bathrooms: null, parking_spaces: null, position_type: null, sun_orientation: null, sort_order: 0, vaga_na_planta: null, is_vendavel: true, price: null, status: 'available' })),
      }],
    } as unknown as ObraDoEspelho;
    expect(montarEspelhoDoInvestidor(obra).cena.mapaDoLazer?.pinos).toHaveLength(2);
  });
});

describe('migration do mapa do lazer (trava de texto)', () => {
  const sql = readFileSync(path.join(process.cwd(), 'supabase/migrations/aplicar_20271205200000_espelho_mapa_do_lazer.sql'), 'utf8');
  const corpo = (nome: string) => {
    const i = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
    return sql.slice(i, sql.indexOf('REVOKE ALL ON FUNCTION', i));
  };

  it('as tabelas: RLS pela organização do empreendimento, nada para anon, pino dentro da imagem', () => {
    expect(sql).toContain('ALTER TABLE public.empreendimento_mapas ENABLE ROW LEVEL SECURITY;');
    expect(sql).toContain('ALTER TABLE public.empreendimento_mapa_pinos ENABLE ROW LEVEL SECURITY;');
    expect(sql.match(/e\.organization_id IN \(SELECT public\.empr_user_org_ids\(\)\)/g)).toHaveLength(4);
    expect(sql).toContain('REVOKE ALL ON TABLE public.empreendimento_mapas FROM anon;');
    expect(sql).toContain('REVOKE ALL ON TABLE public.empreendimento_mapa_pinos FROM anon;');
    expect(sql).not.toMatch(/GRANT [^;]* TO [^;]*\banon\b[^;]*ON TABLE|ON TABLE public\.empreendimento_mapa[^;]* TO [^;]*anon/);
    expect(sql).toContain('CHECK (x >= 0 AND x <= 1 AND y >= 0 AND y <= 1)');
    expect(sql).toContain('ON DELETE SET NULL');
  });

  it('o mapa público só leva pino com área LAZER do mesmo empreendimento, e só nome, descrição, área e foto', () => {
    const f = corpo('fn_espelho_mapa_do_lazer');
    expect(f).toContain("a.category = 'LAZER'");
    expect(f).toContain('a.empreendimento_id = m.empreendimento_id');
    const chaves = [...f.matchAll(/'([a-z_]+)',\s*(?:m|pn|a)\./g)].map((m) => m[1]).sort();
    expect(chaves).toEqual(['area', 'descricao', 'foto_url', 'imagem_url', 'nome', 'x', 'y']);
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.fn_espelho_mapa_do_lazer(uuid) FROM PUBLIC, anon, authenticated;');
    expect(f).not.toMatch(/SECURITY\s+DEFINER/i);
  });

  it('as duas funções do espelho entregam a chave em cada torre, sem perder o filtro do decorado publicado nem o entorno', () => {
    expect(corpo('fn_broker_portal_get_espelho')).toContain("'mapa_do_lazer', public.fn_espelho_mapa_do_lazer(e.id)");
    expect(corpo('fn_espelho_de_vendas_das_obras')).toContain("'mapa_do_lazer', public.fn_espelho_mapa_do_lazer(t.empreendimento_id)");
    for (const f of ['fn_broker_portal_get_espelho', 'fn_espelho_de_vendas_das_obras']) {
      expect(corpo(f)).toContain('WHERE dc.publicado');
      expect(corpo(f)).toContain("'espelho_entorno'");
    }
  });

  it('a ACL de hoje, repetida: get_espelho para o link (anon); das_obras só service_role', () => {
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.fn_broker_portal_get_espelho(text) FROM PUBLIC;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.fn_broker_portal_get_espelho(text) TO anon, authenticated, service_role;');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.fn_espelho_de_vendas_das_obras(uuid, uuid[]) FROM PUBLIC, anon, authenticated;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.fn_espelho_de_vendas_das_obras(uuid, uuid[]) TO service_role;');
  });
});
