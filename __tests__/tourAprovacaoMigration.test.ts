/**
 * Trava do texto da migration da aprovação do tour (T7 de docs/planos/2026-11-28-tour-virtual.md, 28/11/2026).
 * O CI não tem o banco: aqui se prova que o SQL diz o que foi decidido com o usuário — o tour nasce OCULTO, o aprovado
 * fica no ar até o novo ser aprovado, aprovar vale a RLS de quem aprova, e o vídeo próprio é ENVIADA.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SQL = readFileSync(path.join(process.cwd(), 'supabase', 'migrations', 'aplicar_20271128990000_tour_aprovacao.sql'), 'utf8');

function definicao(nome: string): { atributos: string; corpo: string } {
  const ini = SQL.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
  expect(ini, `função ${nome} existe`).toBeGreaterThan(-1);
  const tag = SQL.slice(ini).match(/\bAS\s+(\$[A-Za-z_]*\$)/)![1];
  const abre = SQL.indexOf(tag, ini);
  return { atributos: SQL.slice(ini, abre), corpo: SQL.slice(abre + tag.length, SQL.indexOf(tag, abre + tag.length)) };
}

describe('migration da aprovação do tour', () => {
  it('o que já existe continua no ar (padrão TRUE) e a geração fica gravada na linha', () => {
    expect(SQL).toContain('ADD COLUMN IF NOT EXISTS publicado BOOLEAN NOT NULL DEFAULT TRUE');
    expect(SQL).toMatch(/ADD COLUMN IF NOT EXISTS tour_pedido_id UUID REFERENCES public\.tour_virtual_pedidos\(id\) ON DELETE SET NULL/);
  });

  it('o trabalhador grava o tour OCULTO e só apaga rascunho (o aprovado fica)', () => {
    const { corpo } = definicao('fn_tour_concluir_pedido');
    expect(corpo).toContain('PERFORM public._tour_exige_trabalhador();');
    expect(corpo).toMatch(/AND origem = 'TOUR'\s+AND NOT publicado;/);
    expect(corpo).toMatch(/'TOUR', v_ped\.planta_assinatura, v_ped\.estudo_id, v_ped\.pedido_por, FALSE, v_ped\.id/);
    expect(SQL).toContain('REVOKE EXECUTE ON FUNCTION public.fn_tour_concluir_pedido(UUID, JSONB) FROM PUBLIC, anon;');
  });

  it('publicar é SECURITY INVOKER (vale a RLS de quem aprova), sem anon, e só troca o tour se publicou algo', () => {
    const { atributos, corpo } = definicao('fn_tour_publicar');
    expect(atributos).toContain('SECURITY INVOKER');
    expect(atributos).not.toContain('SECURITY DEFINER');
    expect(SQL).toContain('REVOKE EXECUTE ON FUNCTION public.fn_tour_publicar(UUID, UUID[]) FROM PUBLIC, anon;');
    expect(corpo).toMatch(/IF v_n > 0 THEN\s+DELETE FROM public\.empreendimento_tipologia_decorado/);
    expect(corpo).toContain('tour_pedido_id IS DISTINCT FROM p_pedido');
    // a maquete segue o ambiente de mesma legenda
    expect(corpo).toMatch(/lower\(btrim\(a\.legenda\)\) = lower\(btrim\(m\.legenda\)\)/);
  });

  it('vídeo próprio = PASSEIO ENVIADA, um por tipologia', () => {
    expect(SQL).toMatch(/origem = 'ENVIADA' AND papel IN \('CORTE', 'AMBIENTE', 'PASSEIO'\)/);
    expect(SQL).toMatch(/uq_empreendimento_tipologia_decorado_um_video_proprio[\s\S]*WHERE papel = 'PASSEIO' AND origem = 'ENVIADA'/);
  });

  it('os leitores dos portais filtram publicado, e a conferência embutida recusa função que não filtre', () => {
    expect(definicao('fn_broker_portal_get_espelho').corpo).toContain('WHERE dc.publicado AND e3.commercial_building_id IN (');
    expect(definicao('fn_espelho_de_vendas_das_obras').corpo).toContain('WHERE dc.publicado AND dc.empreendimento_id IN (');
    expect(SQL).toMatch(/p\.prosrc ILIKE '%empreendimento_tipologia_decorado%'\s+AND p\.prosrc NOT ILIKE '%publicado%'/);
  });
});
