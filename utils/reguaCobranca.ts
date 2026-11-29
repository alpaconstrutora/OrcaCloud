/**
 * Réguas de cobrança — regras puras da TELA (sem React, sem rede).
 * Plano: docs/planos/2026-11-29-reguas-cobranca.md (entrega 3).
 *
 * O motor (que etapa sai hoje, variáveis, texto) mora em supabase/functions/_shared/reguaCobranca.ts,
 * o mesmo que a Edge `dunning-notifier` usa — a tela reexporta daqui (como utils/diretoria.ts).
 * Os limites de `validarEtapa` são os das CHECKs de `dunning_rules` (migration aplicar_20271129981000).
 */
import {
    VARIAVEIS, renderizar, variaveisDoItem,
    type AlvoRegua, type CanalRegua, type VariavelRegua,
} from '../supabase/functions/_shared/reguaCobranca';

export { VARIAVEIS, renderizar, variaveisDoItem };
export type { AlvoRegua, CanalRegua, VariavelRegua };

export const ROTULO_DO_ALVO: Record<AlvoRegua, string> = {
    titulo_receber: 'Clientes (títulos a receber)',
    tarefa_equipe: 'Tarefas de equipe',
    conta_pagar: 'Contas a pagar',
};

export const ROTULO_DO_CANAL: Record<CanalRegua, string> = { email: 'E-mail', whatsapp: 'WhatsApp' };

/** O que a tela precisa de uma etapa para resumir e validar. */
export interface EtapaParaValidar {
    name: string;
    days_offset: number;
    trigger_hour: number;
    canais: CanalRegua[];
    subject_template: string;
    body_template: string;
    whatsapp_template: string | null;
    repetir_a_cada_dias: number | null;
    repetir_vezes: number | null;
}

export type TipoQuando = 'antes' | 'no_dia' | 'depois';

/** days_offset → o que o select "Quando" mostra. No dia, o número fica em 1 (o campo some). */
export function quandoDoOffset(offset: number): { tipo: TipoQuando; dias: number } {
    if (offset < 0) return { tipo: 'antes', dias: -offset };
    if (offset > 0) return { tipo: 'depois', dias: offset };
    return { tipo: 'no_dia', dias: 1 };
}

export function offsetDoQuando(tipo: TipoQuando, dias: number): number {
    if (tipo === 'no_dia') return 0;
    return tipo === 'antes' ? -dias : dias;
}

const dias = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
const hora = (h: number) => `${String(h).padStart(2, '0')}:00`;

function quandoPorExtenso(offset: number, referencia: string): string {
    if (offset === 0) return `no dia do ${referencia}`;
    return `${dias(Math.abs(offset))} ${offset < 0 ? 'antes' : 'depois'} do ${referencia}`;
}

function canaisPorExtenso(canais: readonly CanalRegua[]): string {
    const nomes = (['email', 'whatsapp'] as const).filter(c => canais.includes(c)).map(c => ROTULO_DO_CANAL[c].replace('E-mail', 'e-mail'));
    return nomes.join(' e ');
}

/**
 * Uma frase legível da etapa, ex.: "2 dias antes do vencimento, às 09:00, por e-mail e WhatsApp;
 * repete a cada 7 dias enquanto estiver em aberto". Tarefa de equipe fala em "prazo".
 */
export function resumoDaEtapa(
    e: Pick<EtapaParaValidar, 'days_offset' | 'trigger_hour' | 'canais' | 'repetir_a_cada_dias' | 'repetir_vezes'>,
    alvo?: AlvoRegua,
): string {
    const referencia = alvo === 'tarefa_equipe' ? 'prazo' : 'vencimento';
    const q = quandoPorExtenso(e.days_offset, referencia);
    let frase = `${q.charAt(0).toUpperCase()}${q.slice(1)}, às ${hora(e.trigger_hour)}`;
    const canais = canaisPorExtenso(e.canais ?? []);
    if (canais) frase += `, por ${canais}`;
    if (e.repetir_a_cada_dias) {
        frase += `; repete a cada ${dias(e.repetir_a_cada_dias)}`;
        frase += e.repetir_vezes
            ? `, mais ${e.repetir_vezes} ${e.repetir_vezes === 1 ? 'vez' : 'vezes'}`
            : ' enquanto estiver em aberto';
    }
    return frase;
}

/** "3 etapas · 3 dias antes, no dia, 3 dias depois" — para a coluna Etapas da lista de réguas. */
export function resumoCurtoDasEtapas(etapas: readonly Pick<EtapaParaValidar, 'days_offset'>[]): string {
    if (etapas.length === 0) return 'Nenhuma etapa';
    const ordem = [...etapas].map(e => e.days_offset).sort((a, b) => a - b);
    const lista = ordem.map(o => (o === 0 ? 'no dia' : `${dias(Math.abs(o))} ${o < 0 ? 'antes' : 'depois'}`));
    return `${etapas.length} ${etapas.length === 1 ? 'etapa' : 'etapas'} · ${lista.join(', ')}`;
}

const inteiroEntre = (n: number | null | undefined, min: number, max: number) =>
    typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;

/** A primeira coisa que impede gravar a etapa, em português; null = pode gravar. */
export function validarEtapa(e: EtapaParaValidar): string | null {
    if (!e.name.trim()) return 'Dê um nome à etapa.';
    if (!inteiroEntre(e.days_offset, -365, 365)) return 'O número de dias vai de 1 a 365.';
    if (!inteiroEntre(e.trigger_hour, 0, 23)) return 'Escolha a hora do envio (de 00:00 a 23:00).';
    if (!e.canais.length) return 'Escolha pelo menos um canal: e-mail ou WhatsApp.';
    if (e.canais.includes('email')) {
        if (!e.subject_template.trim()) return 'Escreva o assunto do e-mail.';
        if (!e.body_template.trim()) return 'Escreva o texto do e-mail.';
    }
    if (e.canais.includes('whatsapp') && !(e.whatsapp_template ?? '').trim()) return 'Escreva o texto do WhatsApp.';
    if (e.repetir_a_cada_dias != null && !inteiroEntre(e.repetir_a_cada_dias, 1, 365)) {
        return 'Repetir: o intervalo vai de 1 a 365 dias.';
    }
    if (e.repetir_vezes != null) {
        if (e.repetir_a_cada_dias == null) return 'Repetir: informe o intervalo em dias antes do número de vezes.';
        if (!inteiroEntre(e.repetir_vezes, 1, 100)) return 'Repetir: o número de vezes vai de 1 a 100 (vazio = enquanto estiver em aberto).';
    }
    return null;
}

/** Valores de exemplo das variáveis, para a prévia do texto (nada sai daqui para o banco). */
export function exemploDasVariaveis(alvo: AlvoRegua, offset: number): Record<string, string> {
    return variaveisDoItem(alvo, {
        nome: 'João Silva', responsavel: 'Maria Souza', tarefa: 'Enviar medição', fornecedor: 'Concreto Forte Ltda',
        valor: 5000, vencimento: '2026-12-10', descricao: alvo === 'tarefa_equipe' ? 'Medição de novembro' : 'Parcela 3/6',
        projeto: 'Residencial Alfa', empresa: 'Sua empresa',
    }, offset);
}
