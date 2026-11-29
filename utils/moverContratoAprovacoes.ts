import type { PreviaMoverContratoOrganizacao } from '../services/contractService';

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * Aviso da prévia de "Mover contrato de organização": o que tem aprovação volta para aprovação na
 * organização de destino (a aprovação vale na organização em que foi dada — gatilhos da alçada).
 * Uma linha por item; lista vazia = nada a avisar (também antes da migration, sem os campos).
 */
export function avisosDeAprovacao(previa: Pick<PreviaMoverContratoOrganizacao,
    'titulos_reabrem' | 'contrato_reabre' | 'etapas_recomecam'>): string[] {
    const linhas: string[] = [];
    if (previa.contrato_reabre) linhas.push('O contrato aprovado volta para aprovação.');
    const titulos = previa.titulos_reabrem ?? 0;
    if (titulos > 0) {
        linhas.push(`${plural(titulos, 'título aprovado em aberto volta', 'títulos aprovados em aberto voltam')} para aprovação (os pagos ficam como estão).`);
    }
    const etapas = previa.etapas_recomecam ?? 0;
    if (etapas > 0) {
        linhas.push(`${plural(etapas, 'etapa de processo com aprovação em curso recomeça', 'etapas de processo com aprovação em curso recomeçam')} do primeiro nível.`);
    }
    return linhas;
}
