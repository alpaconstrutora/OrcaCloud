// @vitest-environment jsdom
/**
 * "Enviar entorno ao Espelho 3D" na gaveta de Insolação da Planta (E4 de
 * docs/planos/2026-12-02-espelho-publico-do-comprador.md): a situação (nunca enviado / em dia / o desenho mudou), o
 * botão desligado com o motivo, e o resultado do envio (o texto de quem gravou, ou o erro como está).
 */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PainelInsolacao, { HIPOTESES_DE_INSOLACAO_PADRAO, type EntornoNoEspelho } from '../../components/blueprint/PainelInsolacao';

const espelho = (over: Partial<EntornoNoEspelho> = {}): EntornoNoEspelho => ({
    empreendimento: 'Garden Cambuhy',
    motivo: null,
    situacao: 'NUNCA',
    enviadoEm: null,
    vizinhos: 2,
    onEnviar: vi.fn(async () => 'Entorno enviado.'),
    ...over,
});

const montar = (e: EntornoNoEspelho) =>
    render(
        <PainelInsolacao
            hipoteses={HIPOTESES_DE_INSOLACAO_PADRAO}
            onHipoteses={() => {}}
            latitudeDoEstudo={-22.9}
            norteGraus={0}
            analise={[]}
            insolacaoMinimaH={null}
            temLote
            nomeDoPavimento="Térreo"
            onSelecionar={() => {}}
            espelho={e}
        />,
    );

describe('Enviar entorno ao Espelho 3D', () => {
    it('nunca enviado: diz isso e o botão liga; o envio mostra o texto de quem gravou', async () => {
        const e = espelho();
        montar(e);
        expect(screen.getByTestId('entorno-no-espelho').textContent).toContain('o entorno nunca foi enviado ao "Garden Cambuhy"');
        fireEvent.click(screen.getByTestId('enviar-entorno'));
        expect(await screen.findByText('Entorno enviado.')).toBeTruthy();
        expect(e.onEnviar).toHaveBeenCalledTimes(1);
    });

    it('sem norte: desligado, com o motivo escrito', () => {
        montar(espelho({ motivo: 'Defina o norte do desenho (georreferência do estudo): sem ele o sol do espelho sairia do lado errado.' }));
        expect(screen.getByTestId('enviar-entorno')).toBeDisabled();
        expect(screen.getByTestId('enviar-entorno-motivo').textContent).toContain('Defina o norte do desenho');
    });

    it('em dia: desligado, e o title diz que não há nada a enviar', () => {
        montar(espelho({ situacao: 'EM_DIA', enviadoEm: '2026-12-04T17:32:00Z' }));
        const b = screen.getByTestId('enviar-entorno');
        expect(b).toBeDisabled();
        expect(b.getAttribute('title')).toBe('O Espelho 3D já tem o entorno deste desenho — nada a enviar.');
        expect(screen.getByTestId('entorno-no-espelho').textContent).toContain('tem o sol e os 2 vizinho(s) deste desenho (enviado em 04/12/2026');
    });

    it('o desenho mudou: liga; erro do servidor aparece como está', async () => {
        montar(espelho({ situacao: 'MUDOU', enviadoEm: '2026-12-01T10:00:00Z', onEnviar: vi.fn(async () => { throw new Error('O entorno não foi gravado — você não tem permissão para alterar este empreendimento.'); }) }));
        expect(screen.getByTestId('entorno-no-espelho').textContent).toContain('o desenho mudou desde o último envio');
        fireEvent.click(screen.getByTestId('enviar-entorno'));
        expect((await screen.findByRole('alert')).textContent).toBe('O entorno não foi gravado — você não tem permissão para alterar este empreendimento.');
    });

    it('estudo sem Empreendimento ligado: a situação diz', () => {
        montar(espelho({ empreendimento: null, motivo: 'Ligue o estudo a um Empreendimento (Estudo de massa) para enviar o entorno.' }));
        expect(screen.getByTestId('entorno-no-espelho').textContent).toContain('o estudo não está ligado a um Empreendimento.');
        expect(screen.getByTestId('enviar-entorno')).toBeDisabled();
    });
});
