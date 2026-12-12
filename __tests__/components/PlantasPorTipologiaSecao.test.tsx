// @vitest-environment jsdom
/**
 * PLANTA BAIXA POR TIPOLOGIA (Espelho de Vendas 3D, F5 — 10/11/2026): o cadastro, em Torres & Unidades. As tipologias
 * vêm do que já está cadastrado; aqui só se sobe, troca e remove a imagem. Plano:
 * docs/planos/2026-11-09-espelho-de-vendas-3d.md.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { PlantaDaTipologia } from '../../utils/espelhoPlantaDaTipologia';

const servico = vi.hoisted(() => ({
    tipologiasNoCadastro: vi.fn(),
    listar: vi.fn(),
    salvar: vi.fn(),
    remover: vi.fn(),
}));
vi.mock('../../services/empreendimentoTipologiaPlantasService', () => ({ empreendimentoTipologiaPlantasService: servico }));
const confirmar = vi.hoisted(() => vi.fn());
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => confirmar }));
const showToast = vi.hoisted(() => vi.fn());
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ showToast, localToast: null }) }));

import PlantasPorTipologiaSecao, { origemDaPlanta } from '../../components/empreendimento/PlantasPorTipologiaSecao';

const TIPO2: PlantaDaTipologia = { id: 'p2', empreendimento_id: 'e1', tipologia: 'Tipo 2', tipologia_chave: 'tipo 2', imagem_url: 'https://x/tipo2.png', imagem_path: 'o1/e1/plantas/tipo2.png' };
const arquivo = () => new File(['x'], 'planta tipo 1.png', { type: 'image/png' });

const montar = (over: Partial<React.ComponentProps<typeof PlantasPorTipologiaSecao>> = {}) =>
    render(<PlantasPorTipologiaSecao empreendimentoId="e1" organizationId="o1" buildingId="b1" {...over} />);

beforeEach(() => {
    for (const f of Object.values(servico)) f.mockReset();
    confirmar.mockReset();
    showToast.mockReset();
    servico.tipologiasNoCadastro.mockResolvedValue({ unidades: ['Tipo 1', 'Tipo 1', 'Tipo 2'], imoveis: ['Tipo 1', 'Tipo 5'] });
    servico.listar.mockResolvedValue([TIPO2]);
});

describe('PlantasPorTipologiaSecao', () => {
    it('lista as tipologias do cadastro (unidades e imóveis do prédio), com quantas unidades e quantas já têm planta', async () => {
        montar();
        expect(await screen.findByTestId('planta-tipo 1')).toBeTruthy();
        expect(servico.tipologiasNoCadastro).toHaveBeenCalledWith('e1', 'b1');
        expect(within(screen.getByTestId('planta-tipo 1')).getByText('2 unidades')).toBeTruthy();
        expect(within(screen.getByTestId('planta-tipo 5')).getByText('1 unidade')).toBeTruthy();
        expect(within(screen.getByTestId('planta-tipo 2')).getByAltText('Prévia da imagem').getAttribute('src')).toBe('https://x/tipo2.png');
        expect(screen.getByText('1 de 3 tipologia(s) com planta')).toBeTruthy();
    });

    it('subir a imagem grava a planta da tipologia, com o nome como está no cadastro, e a prévia aparece', async () => {
        servico.salvar.mockResolvedValue({ id: 'p1', tipologia: 'Tipo 1', tipologia_chave: 'tipo 1', imagem_url: 'https://x/tipo1.png', imagem_path: 'o1/e1/plantas/a.png' });
        montar();
        const cartao = await screen.findByTestId('planta-tipo 1');
        const f = arquivo();
        fireEvent.change(cartao.querySelector('input[type=file]')!, { target: { files: [f] } });
        await waitFor(() => expect(within(screen.getByTestId('planta-tipo 1')).getByAltText('Prévia da imagem').getAttribute('src')).toBe('https://x/tipo1.png'));
        expect(servico.salvar).toHaveBeenCalledWith({ organizationId: 'o1', empreendimentoId: 'e1', tipologia: 'Tipo 1', arquivo: f, anterior: null });
        expect(showToast).toHaveBeenCalledWith('Planta da tipologia Tipo 1 gravada.');
        expect(screen.getByText('2 de 3 tipologia(s) com planta')).toBeTruthy();
    });

    it('falhou ao gravar: o motivo aparece como erro e a tipologia segue sem planta (não um "gravada" falso)', async () => {
        servico.salvar.mockRejectedValue(new Error('A planta da tipologia Tipo 1 não foi gravada — você não tem permissão para alterar este empreendimento.'));
        montar();
        const cartao = await screen.findByTestId('planta-tipo 1');
        fireEvent.change(cartao.querySelector('input[type=file]')!, { target: { files: [arquivo()] } });
        await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.stringContaining('não foi gravada'), 'error'));
        expect(within(screen.getByTestId('planta-tipo 1')).queryByAltText('Prévia da imagem')).toBeNull();
    });

    it('remover pede confirmação dizendo o efeito nos portais; recusada, nada sai', async () => {
        confirmar.mockResolvedValue(false);
        montar();
        const cartao = await screen.findByTestId('planta-tipo 2');
        fireEvent.click(within(cartao).getByTitle('Remover imagem'));
        await waitFor(() => expect(confirmar).toHaveBeenCalledTimes(1));
        expect(confirmar.mock.calls[0][0]).toMatchObject({ title: 'Remover a planta da tipologia Tipo 2?', variant: 'danger' });
        expect(servico.remover).not.toHaveBeenCalled();
    });

    it('remoção confirmada: a planta sai da lista', async () => {
        confirmar.mockResolvedValue(true);
        servico.remover.mockResolvedValue(undefined);
        montar();
        const cartao = await screen.findByTestId('planta-tipo 2');
        fireEvent.click(within(cartao).getByTitle('Remover imagem'));
        await waitFor(() => expect(servico.remover).toHaveBeenCalledWith(TIPO2));
        await waitFor(() => expect(within(screen.getByTestId('planta-tipo 2')).queryByAltText('Prévia da imagem')).toBeNull());
        expect(screen.getByText('0 de 3 tipologia(s) com planta')).toBeTruthy();
    });

    it('nenhuma unidade com tipologia: diz onde preencher, em vez de uma grade vazia', async () => {
        servico.tipologiasNoCadastro.mockResolvedValue({ unidades: [null], imoveis: [] });
        servico.listar.mockResolvedValue([]);
        montar();
        expect(await screen.findByText(/Nenhuma unidade deste empreendimento tem tipologia/)).toBeTruthy();
    });

    it('banco sem a tabela (migration por aplicar): o motivo aparece na tela', async () => {
        servico.listar.mockRejectedValue(new Error('O banco ainda não tem o cadastro de plantas por tipologia — falta aplicar a migration do Espelho de Vendas 3D (aplicar_20271110500000).'));
        montar();
        expect((await screen.findByRole('alert')).textContent).toMatch(/falta aplicar a migration/);
    });

    it('só leitura: a planta aparece, sem trocar nem remover', async () => {
        montar({ somenteLeitura: 'Sem permissão para editar a viabilidade.' });
        const cartao = await screen.findByTestId('planta-tipo 2');
        expect(within(cartao).getByAltText('Prévia da imagem')).toBeTruthy();
        expect(within(cartao).queryByTitle('Remover imagem')).toBeNull();
        expect(within(cartao).queryByText('Trocar')).toBeNull();
    });

    // P1 da Planta no Espelho (12/12/2026): de onde a planta veio, e trocar a gerada à mão pede confirmação.
    it('a gerada pela Planta diz isso (estilos e cômodos); a enviada à mão diz "Imagem enviada"', async () => {
        servico.listar.mockResolvedValue([
            TIPO2,
            { ...TIPO2, id: 'p1', tipologia: 'Tipo 1', tipologia_chave: 'tipo 1', origem: 'PLANTA', tecnica_url: 'https://x/t.png', com_medidas_url: 'https://x/m.png', updated_at: '2026-12-11T12:00:00Z', pinos: [{ x: 0.1, y: 0.2, nome: 'Sala', area_m2: 18 }, { x: 2, y: 0, nome: 'torto', area_m2: 1 }] },
        ]);
        montar();
        expect((await screen.findByTestId('origem-tipo 1')).textContent).toBe('Gerada pela Planta em 11/12/2026 · 3 estilo(s) · 1 cômodo(s) marcado(s)');
        expect(screen.getByTestId('origem-tipo 2').textContent).toBe('Imagem enviada');
        expect(screen.queryByTestId('origem-tipo 5')).toBeNull();
    });

    it('caso Garden 305/306: o desenho enviado parece OUTRA tipologia — a área do desenho aparece e o cartão avisa', async () => {
        // Cadastro com as áreas trocadas (Tipo 5 = 104, Tipo 6 = 108) em duas torres; o desenho do Tipo 5 tem 107,65.
        servico.tipologiasNoCadastro.mockResolvedValue({
            unidades: ['Tipo 5', 'Tipo 6', 'Tipo 2'],
            areasDasUnidades: [104, 108, 81],
            torresDasUnidades: ['tA', 'tB', 'tA'],
            imoveis: [],
        });
        servico.listar.mockResolvedValue([
            { ...TIPO2, id: 'p5', tipologia: 'Tipo 5', tipologia_chave: 'tipo 5', origem: 'PLANTA', area_desenho_m2: 107.65 },
            { ...TIPO2, origem: 'PLANTA', area_desenho_m2: 70.92 },
        ]);
        montar({ torreId: 'tA' }); // o Tipo 6 é da outra torre: a comparação usa o empreendimento inteiro
        expect((await screen.findByTestId('area-tipo 5')).textContent).toBe('Área privativa 104 m² · desenho da Planta 107,65 m²');
        expect(screen.getByTestId('aviso-tipo 5').textContent).toMatch(/^O desenho tem 107,65 m² e parece o Tipo 6 \(108 m²\), não o Tipo 5 \(104 m²\)/);
        // 70,92 × 81 m² (a 103 do Garden): diferença aceita, nenhuma outra tipologia perto — sem aviso.
        expect(screen.queryByTestId('aviso-tipo 2')).toBeNull();
    });

    it('P1b: a gerada com a humanizada feita fora diz se ela tem pinos', () => {
        const base = { ...TIPO2, origem: 'PLANTA' as const, tecnica_url: 'https://x/t.png', com_medidas_url: 'https://x/m.png', updated_at: '2026-12-12T12:00:00Z', pinos: [{ x: 0.1, y: 0.2, nome: 'Sala', area_m2: 18 }] };
        expect(origemDaPlanta({ ...base, humanizada_externa: true, pinos_humanizada: [{ x: 0.5, y: 0.5, nome: 'Sala', area_m2: 18 }] })).toBe('Gerada pela Planta em 12/12/2026 · 3 estilo(s) · 1 cômodo(s) marcado(s) · humanizada externa, com pinos');
        expect(origemDaPlanta({ ...base, humanizada_externa: true, pinos_humanizada: [] })).toMatch(/humanizada externa, sem pinos$/);
        expect(origemDaPlanta(base)).not.toMatch(/externa/);
    });

    it('trocar à mão a gerada pela Planta pede confirmação; recusar não grava', async () => {
        servico.listar.mockResolvedValue([{ ...TIPO2, origem: 'PLANTA' }]);
        confirmar.mockResolvedValue(false);
        montar();
        const cartao = await screen.findByTestId('planta-tipo 2');
        fireEvent.change(cartao.querySelector('input[type=file]')!, { target: { files: [arquivo()] } });
        await waitFor(() => expect(confirmar).toHaveBeenCalledWith(expect.objectContaining({ title: 'Trocar a planta gerada pela Planta da tipologia Tipo 2?' })));
        expect(servico.salvar).not.toHaveBeenCalled();
    });
});
