/**
 * Réguas de cobrança — regras puras, usadas pelas Edge Functions (`task-alert-notifier`,
 * `dunning-notifier`) e testadas pelo Vitest (__tests__/reguaCobranca.test.ts).
 * Plano: docs/planos/2026-11-29-reguas-cobranca.md
 *
 * Sem dependência de Deno nem de navegador: só texto e datas.
 */

/** Uma linha só, sem espaços sobrando (quebra no meio criaria linha falsa na mensagem). */
function linha(valor: string | null | undefined): string {
    return (valor ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Telefone de uma PESSOA (usuário do app), na ordem: o do membro da organização, o do perfil,
 * o do cadastro de colaborador. `null` = não tem — a mensagem não entra na fila do WhatsApp.
 */
export function telefoneDaPessoa(t: {
    membro?: string | null; perfil?: string | null; colaborador?: string | null;
}): string | null {
    for (const v of [t.membro, t.perfil, t.colaborador]) {
        const s = (v ?? '').trim();
        if (s) return s;
    }
    return null;
}

/**
 * Chave de idempotência da fila (`wa_mensagens.comando_id`) do aviso de uma tarefa: uma por
 * (tarefa, horário do aviso). O notificador roda a cada minuto e repete enquanto o e-mail falha
 * — a mesma chave não duplica a mensagem; um aviso marcado de novo (nova cobrança) gera outra.
 */
export function comandoIdAvisoDeTarefa(tarefaId: string, alertAt: string): string {
    return `tarefa:${tarefaId}:${alertAt}`.slice(0, 200);
}

/** dd/mm/aaaa na data de Brasília. */
export function dataBrasilia(instante: string): string {
    const d = new Date(instante);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
}

/**
 * Texto do WhatsApp do aviso de tarefa. Abre com a empresa: o número do ÒPURA é da plataforma e
 * serve várias organizações (como o envio de pedido).
 */
export function textoWhatsappDaTarefa(d: {
    empresa: string | null; titulo: string | null; descricao: string | null; prazo: string | null;
}): string {
    const partes = [`*${linha(d.empresa) || 'ÒPURA'}* — ${linha(d.titulo) || 'Tarefa'}`];
    const descricao = linha(d.descricao);
    const prazo = d.prazo ? dataBrasilia(d.prazo) : '';
    if (descricao || prazo) partes.push('');
    if (descricao) partes.push(descricao);
    if (prazo) partes.push(`Prazo: ${prazo}`);
    return partes.join('\n');
}
