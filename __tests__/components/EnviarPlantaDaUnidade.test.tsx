// @vitest-environment jsdom
/**
 * ENVIAR A PLANTA DA UNIDADE AO ESPELHO (P1 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md), do lado da
 * Tela Unidades: a coluna "Planta no Espelho" com a situação pela assinatura da PLANTA (que, além do corte, leva os
 * nomes dos cômodos) e o diálogo que gera os três PNGs e grava. O canvas não existe aqui: `pngDaPlanta` é simulado; o
 * desenho (`plantaParaOEspelho`) é o de verdade.
 */
import React from 'react';
import { configure, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  gravar: vi.fn(async () => ({ id: 'p1' })),
  confirmar: vi.fn(async () => true),
  toast: vi.fn(),
  png: vi.fn(async (d: { estilo: string }) => new Blob([d.estilo], { type: 'image/png' })),
}));
vi.mock('../../services/empreendimentoTipologiaPlantasService', () => ({
  empreendimentoTipologiaPlantasService: { gravarPlantaDaPlanta: m.gravar },
  TAMANHO_MAXIMO_DA_PLANTA: 5 * 1024 * 1024,
  TIPOS_DE_IMAGEM_DA_PLANTA: ['image/jpeg', 'image/png', 'image/webp'],
}));
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => m.confirmar }));
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ showToast: m.toast }) }));
vi.mock('../../components/blueprint/plantaEmPng', () => ({ pngDaPlanta: m.png }));
// O diálogo do corte carrega o 3D; aqui não interessa.
vi.mock('../../components/blueprint/EnviarCorteDaUnidade', () => ({ default: () => null }));

import TelaUnidades, { type EspelhoNaTelaUnidades } from '../../components/blueprint/TelaUnidades';
import { EnviarPlantaDaUnidade } from '../../components/blueprint/EnviarPlantaDaUnidade';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../../utils/blueprintKernel';
import { quadroDeUnidades } from '../../utils/blueprintUnidades';
import { assinaturaDoDecorado } from '../../utils/espelhoDecoradoDaPlanta';
import { CAIXA_DA_IMAGEM_INTEIRA, assinaturaDaPlanta, caixaDaUnidadeNaImagem, pinosNaCaixa, plantaParaOEspelho } from '../../utils/espelhoPlantaDaPlanta';
import type { PlantaDaTipologia } from '../../utils/espelhoPlantaDaTipologia';

/** Dois apartamentos de 6 × 6 m sobre um hall: 101 "Tipo A", 102 "Tipo B", 103 sem ambiente. */
function predio(): BlueprintModel {
  let md = applyCommand(emptyModel(), { type: 'AddLevel', name: '1º', elevationMm: 3000, defaultHeightMm: 3000 }).model;
  const t = md.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number, e: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: e, heightMm: 3000 });
  md = applyBatch(md, [w(0, 0, 12000, 0, 200), w(12000, 0, 12000, 8000, 200), w(12000, 8000, 0, 8000, 200), w(0, 8000, 0, 0, 200), w(0, 6000, 12000, 6000, 150), w(6000, 0, 6000, 6000, 150)]).model;
  const sala = (x: number) => md.spaces.find((s) => s.areaMm2 === 36_000_000 && Math.min(...s.ring.map((p) => p.x)) === x)!.id;
  md = applyBatch(md, [
    { type: 'NameSpace', spaceId: sala(0), name: 'Sala 101' },
    { type: 'NameSpace', spaceId: sala(6000), name: 'Sala 102' },
  ]).model;
  const etiqueta = (nome: string) => md.labels.find((l) => l.name === nome)!.id;
  md = applyCommand(md, { type: 'AddUnidade', numero: '101', tipologia: 'Tipo A', labelIds: [etiqueta('Sala 101')] }).model;
  md = applyCommand(md, { type: 'AddUnidade', numero: '102', tipologia: 'Tipo B', labelIds: [etiqueta('Sala 102')] }).model;
  md = applyCommand(md, { type: 'AddUnidade', numero: '103', tipologia: 'Tipo A' }).model;
  return md;
}

const EMP = { id: 'e1', nome: 'Garden', organizationId: 'o1' };
const planta = (over: Partial<PlantaDaTipologia>): PlantaDaTipologia => ({
  id: 'p1', tipologia: 'Tipo A', tipologia_chave: 'tipo a', imagem_url: 'https://x/h.png', origem: 'PLANTA', planta_assinatura: null, updated_at: '2026-12-11T12:00:00Z', ...over,
});
const montarTela = (md: BlueprintModel, espelho: Partial<EspelhoNaTelaUnidades>) =>
  render(
    <TelaUnidades
      model={md}
      quadro={quadroDeUnidades(md)}
      onRun={vi.fn()}
      onRunBatch={vi.fn()}
      erro={null}
      espelho={{ empreendimento: EMP, tipologiasDoEmpreendimento: new Set(['tipo a', 'tipo b']), cortes: new Map(), estudoId: 's1', onRecarregar: vi.fn(), ...espelho }}
    />,
  );
const situacao = (numero: string) => screen.getByTestId(`planta-situacao-${numero}`).textContent;
const botao = (numero: string) => screen.getByRole('button', { name: `Enviar a planta da unidade ${numero} ao Espelho de Vendas` });

// Desenhar a unidade e os 3 PNGs passa de 1 s no CI carregado (12/12/2026: "Desenhando a planta…" no prazo padrão).
configure({ asyncUtilTimeout: 5000 });

beforeEach(() => {
  vi.clearAllMocks();
  // O teste que faz o PNG falhar não pode vazar para os seguintes, mesmo quando ele mesmo falha antes de restaurar.
  m.png.mockReset();
  m.png.mockImplementation(async (d: { estilo: string }) => new Blob([d.estilo], { type: 'image/png' }));
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:${++n}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('TelaUnidades — a planta no Espelho (P1)', () => {
  it('sem as plantas, nem coluna nem botão (como antes)', () => {
    montarTela(predio(), {});
    expect(screen.queryByText('Planta no Espelho')).toBeNull();
    expect(screen.queryByRole('button', { name: /Enviar a planta/ })).toBeNull();
  });

  it('nunca enviada; unidade sem ambiente diz o que falta', () => {
    montarTela(predio(), { plantas: new Map() });
    expect(situacao('101')).toBe('Nunca enviado.');
    expect(botao('101')).not.toBeDisabled();
    expect(botao('103')).toBeDisabled();
    expect(botao('103').parentElement!.getAttribute('title')).toMatch(/para gerar a planta/);
  });

  it('renomear o cômodo desatualiza a PLANTA (o nome vai na imagem), mas não o corte', () => {
    const md = predio();
    const u101 = md.unidades.find((u) => u.numero === '101')!;
    const antes = assinaturaDaPlanta(md, u101.id)!;
    const { unmount } = montarTela(md, { plantas: new Map([['tipo a', planta({ planta_assinatura: antes })]]) });
    expect(situacao('101')).toBe('É o deste desenho (enviado em 11/12/2026).');
    unmount();

    const sala = md.spaces.find((s) => s.name === 'Sala 101')!.id;
    const renomeado = applyCommand(md, { type: 'NameSpace', spaceId: sala, name: 'Living' }).model;
    expect(assinaturaDoDecorado(renomeado, u101.id)).toBe(assinaturaDoDecorado(md, u101.id));
    montarTela(renomeado, { plantas: new Map([['tipo a', planta({ planta_assinatura: antes })]]) });
    expect(situacao('101')).toBe('O desenho mudou desde o envio de 11/12/2026.');
  });

  it('imagem enviada à mão: a coluna diz e o diálogo abre com ela como a atual', async () => {
    const md = predio();
    const atual = planta({ origem: 'ENVIADA' });
    montarTela(md, { plantas: new Map([['tipo a', atual]]) });
    expect(situacao('101')).toBe('A tipologia usa uma imagem enviada em 11/12/2026.');
    fireEvent.click(botao('101'));
    expect(await screen.findByText('Planta da unidade 101 para o Espelho de Vendas')).toBeTruthy();
  });

  it('o desenho parece OUTRA tipologia do cadastro (caso 305/306): aviso na coluna e na janela; o envio grava a área do desenho', async () => {
    const md = predio();
    const area = quadroDeUnidades(md).unidades.find((u) => u.numero === '101')!.areaPrivativaMm2 / 1e6;
    const t = (rotulo: string, a: number) => ({ chave: rotulo.toLowerCase(), rotulo, areaPrivativa: { min: a, max: a } });
    // O 101 é "Tipo A" na Planta, mas o cadastro dá ao Tipo A 5 m² a mais — e ao Tipo B a área exata do desenho.
    montarTela(md, { plantas: new Map(), areasDasTipologias: [t('Tipo A', Math.round(area) + 5), t('Tipo B', Math.round(area * 100) / 100)] });
    expect(screen.getByTestId('planta-aviso-101').textContent).toMatch(/parece o Tipo B .*, não o Tipo A/);
    expect(screen.queryByTestId('planta-aviso-102')).toBeNull();
    fireEvent.click(botao('101'));
    expect((await screen.findByTestId('planta-aviso-tipologia')).textContent).toMatch(/parece o Tipo B/);
    fireEvent.click(await screen.findByRole('button', { name: /Enviar ao Espelho/ }));
    await waitFor(() => expect(m.gravar).toHaveBeenCalledTimes(1));
    expect(((m.gravar.mock.calls[0] as unknown[])[0] as { areaDoDesenhoM2: number }).areaDoDesenhoM2).toBeCloseTo(area, 6);
  });
});

describe('EnviarPlantaDaUnidade', () => {
  const abrir = (situacaoDoCorte: { tipo: string }, plantaAtual: PlantaDaTipologia | null = null, onEnviado = vi.fn()) => {
    const md = predio();
    const u101 = md.unidades.find((u) => u.numero === '101')!;
    render(
      <EnviarPlantaDaUnidade
        model={md}
        unidadeId={u101.id}
        empreendimento={EMP}
        estudoId="s1"
        plantaAtual={plantaAtual}
        situacao={situacaoDoCorte as never}
        onFechar={vi.fn()}
        onEnviado={onEnviado}
      />,
    );
    return { md, u101, onEnviado };
  };

  it('a prévia mostra o estilo escolhido com os pinos; enviar grava os três PNGs, os pinos e a assinatura da planta', async () => {
    const { md, u101, onEnviado } = abrir({ tipo: 'NUNCA_ENVIADO' });
    const previa = await screen.findByTestId('planta-previa');
    await waitFor(() => expect(within(previa).getByRole('img')).toBeTruthy());
    expect(within(previa).getByRole('img').getAttribute('alt')).toBe('Planta da unidade 101 · Humanizada');
    expect(within(previa).getAllByTestId('pino').map((p) => p.getAttribute('title'))).toEqual(['1. Sala 101 · 33,93 m²']);
    fireEvent.click(screen.getByRole('button', { name: 'Técnica' }));
    expect(within(previa).getByRole('img').getAttribute('alt')).toBe('Planta da unidade 101 · Técnica');

    fireEvent.click(screen.getByRole('button', { name: /Enviar ao Espelho/ }));
    await waitFor(() => expect(m.gravar).toHaveBeenCalledTimes(1));
    expect(m.confirmar).not.toHaveBeenCalled();
    const entrada = (m.gravar.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(entrada).toMatchObject({ organizationId: 'o1', empreendimentoId: 'e1', tipologia: 'Tipo A', estudoId: 's1', assinatura: assinaturaDaPlanta(md, u101.id) });
    expect(Object.keys(entrada.imagens as object).sort()).toEqual(['COM_MEDIDAS', 'TECNICA']);
    expect(entrada.humanizada).toMatchObject({ tipo: 'GERADA' });
    expect(entrada.pinosDaHumanizada).toEqual([]);
    expect((entrada.pinos as { nome: string }[]).map((p) => p.nome)).toEqual(['Sala 101']);
    expect(onEnviado).toHaveBeenCalled();
  });

  it('trocar a imagem enviada à mão pela GERADA pede confirmação (a externa é apagada); recusar não grava', async () => {
    m.confirmar.mockResolvedValueOnce(false);
    abrir({ tipo: 'IMAGEM_ENVIADA', em: null }, planta({ origem: 'ENVIADA', imagem_path: 'o1/e1/plantas/render.jpg' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Gerada pela Planta' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Enviar ao Espelho/ })).not.toBeDisabled());
    fireEvent.click(screen.getByRole('button', { name: /Enviar ao Espelho/ }));
    await waitFor(() => expect(m.confirmar).toHaveBeenCalled());
    expect((m.confirmar.mock.calls[0] as unknown[])[0]).toMatchObject({ message: expect.stringMatching(/humanizada de hoje \(a imagem feita fora\) será apagada/) });
    expect(m.gravar).not.toHaveBeenCalled();
  });

  it('o navegador não gerou a imagem: o botão fica desligado com o motivo', async () => {
    // A recusa chega DEPOIS do "Desenhando a planta…", como no CI carregado (12/12/2026).
    m.png.mockImplementation(async () => { await new Promise((r) => setTimeout(r, 50)); throw new Error('Este navegador não desenha em canvas: não há como gerar a imagem da planta.'); });
    abrir({ tipo: 'NUNCA_ENVIADO' });
    await waitFor(() => expect(screen.getByTestId('planta-motivo')).toHaveTextContent(/não desenha em canvas/));
    expect(screen.getByRole('button', { name: /Enviar ao Espelho/ })).toBeDisabled();
  });

  describe('humanizada externa (P1b)', () => {
    const RENDER = 'o1/e1/plantas/render.jpg';
    const externaDeHoje = (over: Partial<PlantaDaTipologia> = {}) => planta({ origem: 'ENVIADA', imagem_url: 'https://x/render.jpg', imagem_path: RENDER, ...over });
    /**
     * O render "carrega", mas o jsdom não lê pixel (sem canvas): os pinos vão para a imagem inteira com folga — o
     * mesmo caminho do navegador que recusa a leitura. Devolve onde a 101 põe o pino da Sala nesse caso.
     */
    const renderSemLeitura = () => {
      class ImagemFalsa {
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        crossOrigin = '';
        naturalWidth = 1600;
        naturalHeight = 900;
        set src(_v: string) {
          queueMicrotask(() => this.onload?.());
        }
      }
      vi.stubGlobal('Image', ImagemFalsa);
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
      const md = predio();
      const r = plantaParaOEspelho(md, md.unidades.find((u) => u.numero === '101')!.id);
      if (!r.ok) throw new Error(r.motivo);
      return pinosNaCaixa(r.planta.pinos, caixaDaUnidadeNaImagem(r.planta.desenhos.HUMANIZADA)!, CAIXA_DA_IMAGEM_INTEIRA)[0];
    };
    const enviar = async () => {
      await waitFor(() => expect(screen.getByRole('button', { name: /Enviar ao Espelho/ })).not.toBeDisabled());
      fireEvent.click(screen.getByRole('button', { name: /Enviar ao Espelho/ }));
      await waitFor(() => expect(m.gravar).toHaveBeenCalledTimes(1));
      return (m.gravar.mock.calls[0] as unknown[])[0] as { humanizada: { tipo: string }; pinosDaHumanizada: { x: number; y: number; nome: string }[] };
    };

    it('a tipologia com imagem feita fora abre com ELA escolhida e os pinos JÁ POSTOS na prévia; envia sem confirmação', async () => {
      const esperado = renderSemLeitura();
      abrir({ tipo: 'IMAGEM_ENVIADA', em: null }, externaDeHoje());
      expect(await screen.findByRole('button', { name: 'Imagem externa' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: 'A atual da tipologia' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('checkbox', { name: 'Pinos na humanizada' })).toBeChecked();
      const previa = screen.getByTestId('planta-previa');
      await waitFor(() => expect(within(previa).getAllByTestId('pino')).toHaveLength(1));
      expect(within(previa).getByRole('img').getAttribute('alt')).toBe('Planta da unidade 101 · Humanizada (imagem externa)');
      const entrada = await enviar();
      expect(m.confirmar).not.toHaveBeenCalled();
      expect(entrada.humanizada).toEqual({ tipo: 'EXTERNA_ATUAL' });
      expect(entrada.pinosDaHumanizada).toEqual([esperado]);
    });

    it('o pino arrastado (aqui pelas setas) fica onde foi posto; "Recolocar automaticamente" desfaz', async () => {
      const esperado = renderSemLeitura();
      abrir({ tipo: 'IMAGEM_ENVIADA', em: null }, externaDeHoje());
      const previa = await screen.findByTestId('planta-previa');
      await waitFor(() => expect(within(previa).getAllByTestId('pino')).toHaveLength(1));
      const recolocar = screen.getByRole('button', { name: /Recolocar automaticamente/ });
      expect(recolocar).toBeDisabled();
      fireEvent.keyDown(within(previa).getByTestId('pino'), { key: 'ArrowRight', shiftKey: true });
      expect(recolocar).not.toBeDisabled();
      const entrada = await enviar();
      expect(entrada.pinosDaHumanizada[0].x).toBeCloseTo(esperado.x + 0.05, 4);
      expect(entrada.pinosDaHumanizada[0].y).toBeCloseTo(esperado.y, 4);
    });

    it('Espelhar ↔ vira a posição automática dentro do desenho do render', async () => {
      const esperado = renderSemLeitura();
      abrir({ tipo: 'IMAGEM_ENVIADA', em: null }, externaDeHoje());
      await waitFor(() => expect(within(screen.getByTestId('planta-previa')).getAllByTestId('pino')).toHaveLength(1));
      fireEvent.click(screen.getByRole('button', { name: /Espelhar ↔/ }));
      expect(screen.getByRole('button', { name: /Espelhar ↔/ })).toHaveAttribute('aria-pressed', 'true');
      const entrada = await enviar();
      const c = CAIXA_DA_IMAGEM_INTEIRA;
      expect(entrada.pinosDaHumanizada[0].x).toBeCloseTo(c.x0 + c.x1 - esperado.x, 4);
      expect(entrada.pinosDaHumanizada[0].y).toBeCloseTo(esperado.y, 4);
    });

    it('o próximo envio, na MESMA imagem, começa de onde os pinos ficaram', async () => {
      renderSemLeitura();
      const ficou = { x: 0.42, y: 0.33, nome: 'Sala 101', area_m2: 33.93 };
      abrir({ tipo: 'EM_DIA', em: null }, externaDeHoje({ origem: 'PLANTA', humanizada_externa: true, pinos_humanizada: [ficou] }));
      const entrada = await enviar();
      expect(entrada.pinosDaHumanizada[0]).toMatchObject({ nome: 'Sala 101', x: 0.42, y: 0.33 });
    });

    it('sem pinos na externa: envia a imagem de hoje sem pinos nela (os da gerada seguem)', async () => {
      renderSemLeitura();
      abrir({ tipo: 'IMAGEM_ENVIADA', em: null }, externaDeHoje());
      fireEvent.click(await screen.findByRole('checkbox', { name: 'Pinos na humanizada' }));
      expect(screen.queryByTestId('ajuste-dos-pinos')).toBeNull();
      const entrada = (await enviar()) as unknown as Record<string, unknown>;
      expect(entrada).toMatchObject({ humanizada: { tipo: 'EXTERNA_ATUAL' }, pinosDaHumanizada: [] });
      expect((entrada.pinos as { nome: string }[]).map((p) => p.nome)).toEqual(['Sala 101']);
    });

    it('"Outra imagem" pede o arquivo antes de enviar', async () => {
      renderSemLeitura();
      abrir({ tipo: 'IMAGEM_ENVIADA', em: null }, externaDeHoje());
      fireEvent.click(await screen.findByRole('button', { name: 'Outra imagem' }));
      expect(screen.getByTestId('planta-motivo')).toHaveTextContent(/Escolha a imagem externa/);
      expect(screen.getByRole('button', { name: /Enviar ao Espelho/ })).toBeDisabled();
    });
  });
});
