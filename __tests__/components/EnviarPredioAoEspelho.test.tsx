// @vitest-environment jsdom
/**
 * ENVIAR O PRÉDIO AO ESPELHO (P2 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md), do lado da Planta: o
 * diálogo diz quantas unidades estão sem ligação ANTES de enviar, desenha a prévia de cada pavimento (o canvas é
 * simulado; o plano e o desenho são os de verdade), e grava uma torre por vez com a assinatura e os arquivos do envio
 * anterior. E o trecho do painel do bloco: a situação ("desatualizada") e o botão. Sintético.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  gravar: vi.fn(async () => undefined),
  toast: vi.fn(),
  png: vi.fn(async (d: { estilo: string }) => new Blob([d.estilo], { type: 'image/png' })),
}));
vi.mock('../../services/espelhoDeVendasService', () => ({ espelhoDeVendasService: { gravarPlantaDoPredio: m.gravar } }));
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ showToast: m.toast }) }));
vi.mock('../../components/blueprint/plantaEmPng', () => ({ pngDaPlanta: m.png }));

import { EnviarPredioAoEspelho } from '../../components/blueprint/EnviarPredioAoEspelho';
import PainelBlocoSelecionado from '../../components/blueprint/PainelBlocoSelecionado';
import { applyBatch, emptyModel, point, type BlueprintModel, type Command } from '../../utils/blueprintKernel';
import { unidadesDoPredio } from '../../utils/blueprintUnidadesDoPredio';
import { planoDoPredioNoEspelho, situacaoDoPredioNoEspelho, type LigacaoDaUnidade } from '../../utils/espelhoPlantaDaPlanta';

/** Térreo vazio + pavimento tipo "1º" com 2 apartamentos e 1 cópia ("2º"). */
function predio(): BlueprintModel {
  let md = applyBatch(emptyModel(), [
    { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 },
    { type: 'AddLevel', name: '1º', elevationMm: 3000, defaultHeightMm: 3000 },
  ]).model;
  const t = md.levels.find((l) => l.name === '1º')!.id;
  const w = (ax: number, ay: number, bx: number, by: number, e: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: e, heightMm: 3000 });
  md = applyBatch(md, [w(0, 0, 12000, 0, 200), w(12000, 0, 12000, 8000, 200), w(12000, 8000, 0, 8000, 200), w(0, 8000, 0, 0, 200), w(0, 6000, 12000, 6000, 150), w(6000, 0, 6000, 6000, 150)]).model;
  const sala = (x: number) => md.spaces.find((s) => s.levelId === t && s.areaMm2 === 36_000_000 && Math.min(...s.ring.map((p) => p.x)) === x)!.id;
  md = applyBatch(md, [{ type: 'NameSpace', spaceId: sala(0), name: 'Sala 101' }, { type: 'NameSpace', spaceId: sala(6000), name: 'Sala 102' }]).model;
  const etiqueta = (nome: string) => md.labels.find((l) => l.name === nome)!.id;
  md = applyBatch(md, [
    { type: 'AddUnidade', numero: '101', tipologia: 'Tipo A', labelIds: [etiqueta('Sala 101')] },
    { type: 'AddUnidade', numero: '102', tipologia: 'Tipo B', labelIds: [etiqueta('Sala 102')] },
    { type: 'AddLevel', name: '2º', elevationMm: 6000, defaultHeightMm: 3000, tipoDeId: t },
  ]).model;
  return md;
}

const EMP = { id: 'e1', nome: 'Residencial Teste', organizationId: 'o1' };
const TORRES = [{ id: 'tA', nome: 'Torre A' }];
const ligar = (md: BlueprintModel, so: (n: string) => boolean = () => true) =>
  new Map<string, LigacaoDaUnidade>(
    unidadesDoPredio(md).unidades.filter((u) => so(u.numero)).map((u) => [u.chave, { unitId: `e-${u.numero}`, torreId: 'tA', andar: Number(u.numero.slice(0, -2)) }]),
  );

beforeEach(() => {
  vi.clearAllMocks();
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:${++n}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

const montar = (md: BlueprintModel, ligacoes: Map<string, LigacaoDaUnidade>, extra: Partial<React.ComponentProps<typeof EnviarPredioAoEspelho>> = {}) => {
  const onEnviado = vi.fn();
  const onFechar = vi.fn();
  const plano = planoDoPredioNoEspelho(md, { ligacoes, torres: TORRES });
  render(<EnviarPredioAoEspelho model={md} plano={plano} empreendimento={EMP} estudoId="s1" gravadas={new Map()} onFechar={onFechar} onEnviado={onEnviado} {...extra} />);
  return { dialogo: screen.getByRole('dialog'), plano, onEnviado, onFechar };
};

describe('EnviarPredioAoEspelho', () => {
  it('diz quantas unidades estão sem ligação ANTES de enviar, com o motivo', async () => {
    const md = predio();
    const { dialogo } = montar(md, ligar(md, (n) => n !== '202'));
    expect(within(dialogo).getByTestId('predio-sem-ligacao').textContent).toMatch(/1 unidade sem ligação/);
    expect(within(dialogo).getByTestId('predio-sem-ligacao').textContent).toMatch(/202/);
    expect(within(dialogo).getByTestId('predio-sem-ligacao').textContent).toMatch(/Trazer unidades do Empreendimento/);
    await waitFor(() => expect(within(dialogo).getByRole('button', { name: /Enviar ao Espelho/ })).not.toBeDisabled());
  });

  it('o pavimento-tipo é UMA prévia (3 imagens) para os dois andares; envia a torre com os andares, as unidades e a assinatura', async () => {
    const md = predio();
    const { dialogo, plano, onEnviado, onFechar } = montar(md, ligar(md), { gravadas: new Map([['tA', { assinatura: 'velha', arquivos: ['o1/e1/predio/tA/velho.png'], em: '2026-12-01T10:00:00Z', pavimentos: 1, andares: 1 }]]) });
    expect(within(dialogo).getByTestId('predio-resumo').textContent).toMatch(/Torre A: 1 pavimento desenhado para 2 andares \(1, 2\), 4 unidades/);
    await waitFor(() => expect(m.png).toHaveBeenCalledTimes(3));
    expect(within(dialogo).getAllByTestId('previa-do-pavimento')).toHaveLength(1);
    fireEvent.click(within(dialogo).getByRole('button', { name: /Enviar ao Espelho/ }));
    await waitFor(() => expect(m.gravar).toHaveBeenCalledTimes(1));
    const arg = (m.gravar.mock.calls[0] as unknown[])[0] as {
      torreId: string; assinatura: string; anteriores: string[]; estudoId: string; organizationId: string; empreendimentoId: string;
      pavimentos: { andares: number[]; nome: string; imagens: Record<string, Blob>; unidades: { unit_id: string; andar: number }[] }[];
    };
    expect(arg).toMatchObject({ torreId: 'tA', assinatura: plano.torres[0].assinatura, anteriores: ['o1/e1/predio/tA/velho.png'], estudoId: 's1', organizationId: 'o1', empreendimentoId: 'e1' });
    expect(arg.pavimentos).toHaveLength(1);
    expect(arg.pavimentos[0].andares).toEqual([1, 2]);
    expect(Object.keys(arg.pavimentos[0].imagens).sort()).toEqual(['COM_MEDIDAS', 'HUMANIZADA', 'TECNICA']);
    expect(arg.pavimentos[0].unidades.map((u) => `${u.unit_id}@${u.andar}`).sort()).toEqual(['e-101@1', 'e-102@1', 'e-201@2', 'e-202@2']);
    await waitFor(() => expect(onEnviado).toHaveBeenCalled());
    expect(onFechar).toHaveBeenCalled();
    expect(m.toast).toHaveBeenCalledWith(expect.stringMatching(/Torre A/));
  });

  it('nada ligado: o botão fica desligado com o motivo, e nada é desenhado', () => {
    const md = predio();
    const { dialogo } = montar(md, new Map());
    const enviar = within(dialogo).getByRole('button', { name: /Enviar ao Espelho/ });
    expect(enviar).toBeDisabled();
    expect(enviar.parentElement!.getAttribute('title')).toMatch(/Nenhuma unidade do desenho está ligada/);
    expect(m.png).not.toHaveBeenCalled();
  });

  it('o banco recusa: o erro aparece e o diálogo fica aberto', async () => {
    m.gravar.mockRejectedValueOnce(new Error('A planta da Torre A não foi gravada — você não tem permissão para alterar esta torre.'));
    const md = predio();
    const { dialogo, onFechar } = montar(md, ligar(md));
    await waitFor(() => expect(within(dialogo).getByRole('button', { name: /Enviar ao Espelho/ })).not.toBeDisabled());
    fireEvent.click(within(dialogo).getByRole('button', { name: /Enviar ao Espelho/ }));
    await waitFor(() => expect(m.toast).toHaveBeenCalledWith(expect.stringMatching(/não tem permissão/), 'error'));
    expect(onFechar).not.toHaveBeenCalled();
  });
});

describe('situacaoDoPredioNoEspelho e o painel do bloco', () => {
  const md = predio();
  const plano = planoDoPredioNoEspelho(md, { ligacoes: ligar(md), torres: TORRES });

  it('nunca enviada, em dia, desatualizada (pela assinatura)', () => {
    expect(situacaoDoPredioNoEspelho(plano, new Map())).toEqual({ tipo: 'NUNCA', enviadoEm: null, desatualizadas: [] });
    const em = '2026-12-12T09:00:00Z';
    expect(situacaoDoPredioNoEspelho(plano, new Map([['tA', { assinatura: plano.torres[0].assinatura, em }]]))).toEqual({ tipo: 'EM_DIA', enviadoEm: em, desatualizadas: [] });
    expect(situacaoDoPredioNoEspelho(plano, new Map([['tA', { assinatura: 'outra', em }]]))).toEqual({ tipo: 'MUDOU', enviadoEm: em, desatualizadas: ['Torre A'] });
  });

  const painel = (predioNoEspelho: React.ComponentProps<typeof PainelBlocoSelecionado>['empreendimento'] extends infer E ? (E extends { predio?: infer P } ? P : never) : never) =>
    render(
      <PainelBlocoSelecionado
        bloco={{ id: 'b1', uid: 'b1', nome: 'Torre A', uso: 'RESIDENCIAL', pontos: [point(0, 0), point(10, 0), point(10, 10)], pavimentos: 2, peDireitoMm: 3000, cotaBaseMm: 0 } as never}
        medida={null}
        onProps={vi.fn()}
        onExcluir={vi.fn()}
        onAbrirEstudo={vi.fn()}
        empreendimento={{ nome: 'Residencial Teste', papel: null, linha: null, avisos: [], pendentes: 0, onAjustar: vi.fn(), predio: predioNoEspelho }}
      />,
    );

  it('no painel: a situação, as sem ligação e o botão "Enviar prédio ao Espelho"', () => {
    const onAbrir = vi.fn();
    painel({ situacao: { tipo: 'MUDOU', enviadoEm: '2026-12-12T09:00:00Z', desatualizadas: ['Torre A'] }, pavimentos: 1, andares: 2, semLigacao: 3, motivo: null, onAbrir });
    const trecho = screen.getByTestId('predio-no-espelho');
    expect(trecho.textContent).toMatch(/desatualizada/);
    expect(trecho.textContent).toMatch(/3 unidades sem ligação/);
    fireEvent.click(within(trecho).getByRole('button', { name: 'Enviar prédio ao Espelho' }));
    expect(onAbrir).toHaveBeenCalled();
  });

  it('sem o que enviar: o botão desligado diz o motivo', () => {
    painel({ situacao: { tipo: 'NUNCA', enviadoEm: null, desatualizadas: [] }, pavimentos: 0, andares: 0, semLigacao: 2, motivo: 'Nenhuma unidade do desenho está ligada a uma unidade das torres.', onAbrir: vi.fn() });
    const botao = within(screen.getByTestId('predio-no-espelho')).getByRole('button', { name: 'Enviar prédio ao Espelho' });
    expect(botao).toBeDisabled();
    expect(botao.getAttribute('title')).toMatch(/Nenhuma unidade do desenho está ligada/);
  });
});
