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

// ── Entrega 2: o motor das réguas ───────────────────────────────────────────────

export type AlvoRegua = 'titulo_receber' | 'tarefa_equipe' | 'conta_pagar';
export type CanalRegua = 'email' | 'whatsapp';

/** O que a régua precisa de uma etapa (dunning_rules) para decidir se sai hoje. */
export interface EtapaRegua {
    id: string;
    /** Negativo = antes do vencimento; 0 = no dia; positivo = depois. */
    days_offset: number;
    /** null = não repete. */
    repetir_a_cada_dias: number | null;
    /** Repetições ALÉM do 1º envio; null = enquanto estiver em aberto. */
    repetir_vezes: number | null;
}

/** Um item que a régua acompanha (título, tarefa ou conta), com o vencimento em data de Brasília. */
export interface ItemRegua {
    id: string;
    /** 'aaaa-mm-dd'; vazio = sem vencimento (fica fora). */
    vencimento: string;
    status?: string | null;
    business_status?: string | null;
}

/** hoje − vencimento, em dias de calendário ('aaaa-mm-dd' dos dois lados; sem fuso). */
export function diasDoVencimento(hoje: string, vencimento: string): number {
    const [a, b] = [hoje, vencimento].map(s => {
        const [y, m, d] = s.split('-').map(Number);
        return Date.UTC(y, m - 1, d);
    });
    return Math.round((a - b) / 86_400_000);
}

/**
 * A ocorrência da etapa que cai HOJE (`delta` = hoje − vencimento), ou null. 0 = o envio da etapa
 * no dia dela; k ≥ 1 = a k-ésima repetição (a cada N dias depois do dia da etapa), até
 * `repetir_vezes` repetições ou, sem limite, enquanto o item estiver em aberto.
 * Dia exato, como a régua sempre foi: dia sem execução (rotina desligada) não é recuperado.
 */
export function etapaVence(e: EtapaRegua, delta: number): number | null {
    if (delta === e.days_offset) return 0;
    const n = e.repetir_a_cada_dias;
    if (!n || n < 1 || delta < e.days_offset) return null;
    const passou = delta - e.days_offset;
    if (passou % n !== 0) return null;
    const k = passou / n;
    return e.repetir_vezes == null || k <= e.repetir_vezes ? k : null;
}

const TITULO_FECHADO = new Set(['RECEBIDO', 'CANCELADO', 'RENEGOCIADO']);
const CONTA_FECHADA = new Set(['PAGO', 'CANCELADO', 'RENEGOCIADO']);

/** Item ainda em aberto — pago, recebido, cancelado ou concluído não recebe mais aviso. */
export function emAberto(alvo: AlvoRegua, i: { status?: string | null; business_status?: string | null }): boolean {
    const s = (i.status ?? '').toUpperCase();
    const b = (i.business_status ?? '').toUpperCase();
    if (alvo === 'tarefa_equipe') return (i.status ?? '') === 'open';
    if (alvo === 'titulo_receber') return s !== 'CANCELLED' && !TITULO_FECHADO.has(b);
    return s === 'PENDING' && !CONTA_FECHADA.has(b);
}

/** Os pares (item, etapa) que saem hoje, com a ocorrência — o que o executor manda. */
export function planoDeEnvios<E extends EtapaRegua, I extends ItemRegua>(
    alvo: AlvoRegua, etapas: readonly E[], itens: readonly I[], hoje: string,
): { etapa: E; item: I; ocorrencia: number }[] {
    const plano: { etapa: E; item: I; ocorrencia: number }[] = [];
    for (const item of itens) {
        if (!item.vencimento || !emAberto(alvo, item)) continue;
        const delta = diasDoVencimento(hoje, item.vencimento);
        for (const etapa of etapas) {
            const ocorrencia = etapaVence(etapa, delta);
            if (ocorrencia != null) plano.push({ etapa, item, ocorrencia });
        }
    }
    return plano;
}

/**
 * Troca {{variavel}} pelo valor. `escape` vale só para o VALOR substituído, nunca para o texto: o
 * HTML do texto é da organização; o dado (nome, descrição…) pode vir de fora e não vira marcação.
 */
export function renderizar(template: string, vars: Record<string, string>, escape: (v: string) => string = v => v): string {
    return (template ?? '').replace(/\{\{(\w+)\}\}/g, (_, chave: string) => escape(vars[chave] ?? ''));
}

export interface VariavelRegua { chave: string; descricao: string }

const V_VENCIMENTO: VariavelRegua = { chave: 'vencimento', descricao: 'data de vencimento (dd/mm/aaaa)' };
const V_ATRASO: VariavelRegua = { chave: 'dias_atraso', descricao: 'dias de atraso (0 antes do vencimento)' };
const V_FALTAM: VariavelRegua = { chave: 'dias_para_vencer', descricao: 'dias que faltam para vencer (0 depois)' };
const V_EMPRESA: VariavelRegua = { chave: 'empresa', descricao: 'nome da organização' };

/** As variáveis de cada alvo, na ordem em que a tela mostra os botões. */
export const VARIAVEIS: Record<AlvoRegua, VariavelRegua[]> = {
    titulo_receber: [
        { chave: 'nome', descricao: 'nome do cliente' },
        { chave: 'valor', descricao: 'valor do título' },
        V_VENCIMENTO,
        { chave: 'descricao', descricao: 'descrição do título' },
        { chave: 'projeto', descricao: 'obra / empreendimento' },
        V_ATRASO, V_FALTAM, V_EMPRESA,
    ],
    tarefa_equipe: [
        { chave: 'responsavel', descricao: 'quem responde pela tarefa' },
        { chave: 'tarefa', descricao: 'título da tarefa' },
        V_VENCIMENTO,
        { chave: 'descricao', descricao: 'descrição da tarefa' },
        V_ATRASO, V_FALTAM, V_EMPRESA,
    ],
    conta_pagar: [
        { chave: 'fornecedor', descricao: 'credor da conta' },
        { chave: 'valor', descricao: 'valor da conta' },
        V_VENCIMENTO,
        { chave: 'descricao', descricao: 'descrição da conta' },
        { chave: 'projeto', descricao: 'obra / centro de custo' },
        V_ATRASO, V_FALTAM, V_EMPRESA,
    ],
};

function brl(n: number | null | undefined): string {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(n) || 0);
}

function dataIsoCurta(iso: string | null | undefined): string {
    if (!iso) return '—';
    const [y, m, d] = iso.slice(0, 10).split('-');
    return y && m && d ? `${d}/${m}/${y}` : '—';
}

/** Os valores das variáveis de um item (`delta` = hoje − vencimento). */
export function variaveisDoItem(alvo: AlvoRegua, d: {
    nome?: string | null; responsavel?: string | null; tarefa?: string | null; fornecedor?: string | null;
    valor?: number | null; vencimento?: string | null; descricao?: string | null; projeto?: string | null;
    empresa?: string | null;
}, delta: number): Record<string, string> {
    const base: Record<string, string> = {
        vencimento: dataIsoCurta(d.vencimento),
        dias_atraso: String(Math.max(0, delta)),
        dias_para_vencer: String(Math.max(0, -delta)),
        empresa: linha(d.empresa),
        descricao: linha(d.descricao),
    };
    if (alvo === 'titulo_receber') {
        return { ...base, nome: linha(d.nome) || 'Cliente', valor: brl(d.valor), projeto: linha(d.projeto) };
    }
    if (alvo === 'tarefa_equipe') {
        return { ...base, responsavel: linha(d.responsavel), tarefa: linha(d.tarefa) || 'Tarefa' };
    }
    return { ...base, fornecedor: linha(d.fornecedor) || 'Fornecedor', valor: brl(d.valor), projeto: linha(d.projeto) };
}

/** Chave da fila do WhatsApp para um envio de régua: uma por evento gravado. */
export function comandoIdDaRegua(eventoId: string): string {
    return `regua:${eventoId}`;
}
