/**
 * Status das unidades: Comercial › Venda de Ativos → Empreendimento → espelho do Imovib (30/11/2026, decisão do
 * usuário). A migration traduz os 4 status (só o acento muda), dispara no status E no vínculo, e alinha as já ligadas.
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';

const sql = fs.readFileSync('supabase/migrations/aplicar_20271130950000_imovib_status_vem_do_empreendimento.sql', 'utf-8');

describe('migration do status do empreendimento para o Imovib', () => {
    it('traduz os 4 status do empreendimento para o vocabulário do espelho', () => {
        expect(sql).toMatch(/WHEN 'DISPONIVEL' THEN U&'DISPON\\00CDVEL'/);
        for (const s of ['RESERVADO', 'VENDIDO', 'PERMUTADO']) expect(sql).toContain(`WHEN '${s}' THEN '${s}'`);
    });
    it('dispara quando muda o status ou o vínculo da unidade, e não age sem vínculo', () => {
        expect(sql).toMatch(/AFTER INSERT OR UPDATE OF status, imovib_instance_id ON public\.empreendimento_units/);
        expect(sql).toMatch(/IF NEW\.imovib_instance_id IS NULL OR v_status IS NULL THEN\s+RETURN NEW;/);
    });
    it('função DEFINER com REVOKE e alinhamento inicial das já ligadas', () => {
        expect(sql).toMatch(/SECURITY DEFINER/);
        expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.fn_propagate_unit_status_to_imovib() FROM PUBLIC, anon, authenticated;');
        expect(sql).toMatch(/UPDATE public\.imovib_unit_instances ui\s+SET status = CASE u\.status/);
    });
});
