import type { LocalDaOportunidade } from '../services/investorPortalService';

/**
 * Nome da oportunidade que o investidor lê (item 25 do plano docs/planos/2026-11-28-portal-investidor-captacao.md).
 * Decisão do usuário (29/11/2026): "título em Oportunidades é nome interno; título do empreendimento vem do
 * Empreendimento ("Garden Cambuhy"). Deve mostrar automaticamente."
 *
 * Vale o nome do Empreendimento ligado ao estudo (`local.empreendimento_nome`), sem o código interno na frente
 * ("011 - Garden Cambuhy" → "Garden Cambuhy"). Sem empreendimento ligado, o título da oportunidade.
 * Só nas telas do investidor (e no "Ver" do gestor, que é a mesma tela); a gestão em Oportunidades segue o título.
 */
export function nomeParaOInvestidor(o: { title: string; local?: Pick<LocalDaOportunidade, 'empreendimento_nome' | 'empreendimento_codigo'> | null }): string {
    const nome = o.local?.empreendimento_nome?.trim();
    if (!nome) return o.title;
    const codigo = o.local?.empreendimento_codigo?.trim();
    if (!codigo || !nome.startsWith(codigo)) return nome;
    const semCodigo = nome.slice(codigo.length).replace(/^\s*[-–—:.]\s*/, '').trim();
    return semCodigo || nome;
}
