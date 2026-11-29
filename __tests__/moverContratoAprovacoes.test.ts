import { describe, it, expect } from 'vitest';
import { avisosDeAprovacao } from '../utils/moverContratoAprovacoes';

describe('avisosDeAprovacao — o que recomeça a aprovação ao mover o contrato', () => {
    it('nada a avisar sem os campos (antes da migration) ou com tudo zerado', () => {
        expect(avisosDeAprovacao({})).toEqual([]);
        expect(avisosDeAprovacao({ titulos_reabrem: 0, contrato_reabre: false, etapas_recomecam: 0 })).toEqual([]);
    });

    it('contrato, títulos e etapas, no singular e no plural', () => {
        expect(avisosDeAprovacao({ contrato_reabre: true, titulos_reabrem: 1, etapas_recomecam: 1 })).toEqual([
            'O contrato aprovado volta para aprovação.',
            '1 título aprovado em aberto volta para aprovação (os pagos ficam como estão).',
            '1 etapa de processo com aprovação em curso recomeça do primeiro nível.',
        ]);
        expect(avisosDeAprovacao({ titulos_reabrem: 3, etapas_recomecam: 2 })).toEqual([
            '3 títulos aprovados em aberto voltam para aprovação (os pagos ficam como estão).',
            '2 etapas de processo com aprovação em curso recomeçam do primeiro nível.',
        ]);
    });
});
