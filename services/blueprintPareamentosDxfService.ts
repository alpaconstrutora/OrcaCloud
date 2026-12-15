// services/blueprintPareamentosDxfService.ts
//
// O "lembrar" do pareador de camadas e blocos da importação DXF (15/12/2026): uma linha por (organização, CAMADA|
// BLOCO, nome comparável) em `blueprint_pareamentos_dxf`. Regras do que entra e sai em `utils/dxfPareamento.ts`.
//
// ─── REGRA OBRIGATÓRIA #5 ──────────────────────────────────────────────────────
// A organização é SEMPRE a dona do estudo importado (`study.organization_id`), passada por quem chama — nunca o
// seletor do topo. Por isso aqui ela é obrigatória, na leitura também.

import { supabase } from '../lib/supabase';
import type { Lembrado, PapelDoPareamento, TipoDoPareamento } from '../utils/dxfPareamento';

const TABELA = 'blueprint_pareamentos_dxf';

function falhou(contexto: string, error: { message: string } | null): never {
  throw new Error(`${contexto}: ${error?.message ?? 'erro desconhecido'}`);
}

export async function listarPareamentos(organizationId: string): Promise<Lembrado[]> {
  const { data, error } = await supabase
    .from(TABELA)
    .select('tipo, nome, nome_original, papel, modelo_id')
    .eq('organization_id', organizationId);
  if (error) falhou('listarPareamentos', error);
  return (data ?? []).map((r) => ({
    tipo: r.tipo as TipoDoPareamento,
    nome: r.nome as string,
    nomeOriginal: r.nome_original as string,
    destino: { papel: r.papel as PapelDoPareamento, modeloId: (r.modelo_id as string | null) ?? null },
  }));
}

export async function gravarPareamentos(
  organizationId: string,
  gravar: readonly Lembrado[],
  apagar: readonly { tipo: TipoDoPareamento; nome: string }[],
): Promise<void> {
  if (gravar.length > 0) {
    const { data: sessao } = await supabase.auth.getSession();
    const agora = new Date().toISOString();
    const { error } = await supabase.from(TABELA).upsert(
      gravar.map((g) => ({
        organization_id: organizationId,
        tipo: g.tipo,
        nome: g.nome,
        nome_original: g.nomeOriginal,
        papel: g.destino.papel,
        modelo_id: g.destino.modeloId,
        updated_by: sessao.session?.user.id ?? null,
        updated_at: agora,
      })),
      { onConflict: 'organization_id,tipo,nome' },
    );
    if (error) falhou('gravarPareamentos', error);
  }
  for (const tipo of ['CAMADA', 'BLOCO'] as const) {
    const nomes = apagar.filter((a) => a.tipo === tipo).map((a) => a.nome);
    if (nomes.length === 0) continue;
    const { error } = await supabase
      .from(TABELA)
      .delete()
      .eq('organization_id', organizationId)
      .eq('tipo', tipo)
      .in('nome', nomes);
    if (error) falhou('gravarPareamentos', error);
  }
}
