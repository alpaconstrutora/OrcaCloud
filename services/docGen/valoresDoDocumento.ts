import type { DocGenModelo } from '../../types/docGen';
import { resolverCampos, type ContextoDoc } from './catalogoCampos';
import { chavesDoModelo } from './motorRender';

/**
 * Valores finais das variáveis do modelo. Puro — mora fora de `resolverContexto.ts` (que o
 * reexporta) desde a E5 do edital (docs/planos/2026-11-27-edital-assembleia-modelo.md): o
 * Portal do Síndico monta o edital só com o payload da RPC e não pode carregar os serviços que
 * o `resolverContexto` importa (alguns leem tabela ao carregar o módulo).
 */

// F7: + o que o assistente de IA recebe como contexto, use o modelo ou não essas variáveis.
const CHAVES_DA_TELA = ['empresa.cidade', 'documento.local_e_data', 'empresa.razao_social', 'obra.nome', 'contrato.numero', 'contrato.titulo'];

/**
 * Valores finais das variáveis do modelo: o resolvido do cadastro, com os
 * overrides "só neste documento" por cima (override vazio não apaga o cadastro).
 */
export function valoresDoDocumento(
    modelo: Pick<DocGenModelo, 'conteudo' | 'layout'>,
    ctx: ContextoDoc,
    overrides: Record<string, string>,
): Record<string, string> {
    // + as chaves que a TELA mostra fora do texto (a dica "Cidade (local e data)"),
    // que o modelo pode não usar.
    const chaves = [...new Set([...chavesDoModelo(modelo.conteudo, modelo.layout), ...CHAVES_DA_TELA])];
    const valores = resolverCampos(chaves, ctx);
    for (const [k, v] of Object.entries(overrides)) if (v && v.trim()) valores[k] = v;
    return valores;
}
