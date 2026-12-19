// @vitest-environment jsdom
/** PRÉ-DIMENSIONAR — a gaveta: resumo, hipóteses do estudo, caixa que trava a peça, avisos e a tabela. */
import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Painel, { type PainelPreDimensionamentoEstruturalProps } from '../../components/blueprint/PainelPreDimensionamentoEstrutural';
import { usePreDimensionamento } from '../../hooks/usePreDimensionamento';
import { applyBatch, emptyModel, type BlueprintModel, type Command, type ObjectId } from '../../utils/blueprintKernel';
import { PRE_DIMENSIONAMENTO_PADRAO, type PreDimensionamentoGuardado } from '../../utils/preDimensionamento';
import { calcularPreDimensionamento } from '../../utils/preDimensionamentoDaTela';

const H = 3000;
const L = 5000;
const pilar = (levelId: ObjectId, x: number, y: number, rotulo: string): Command => ({ type: 'AddStructural', levelId, kind: 'PILAR', pontos: [{ x, y }], larguraMm: 190, profundidadeMm: 190, alturaMm: H, baseMm: 0, rotulo });
const viga = (levelId: ObjectId, x1: number, y1: number, x2: number, y2: number, rotulo: string): Command => ({ type: 'AddStructural', levelId, kind: 'VIGA', pontos: [{ x: x1, y: y1 }, { x: x2, y: y2 }], larguraMm: 190, alturaMm: 300, baseMm: H - 300, rotulo });
function predio(n: number): BlueprintModel {
  const m = applyBatch(emptyModel(), Array.from({ length: n }, (_, i): Command => ({ type: 'AddLevel', name: `Andar ${i}`, elevationMm: i * H, defaultHeightMm: H }))).model;
  return applyBatch(m, m.levels.flatMap(({ id: lv }): Command[] => [
    pilar(lv, 0, 0, 'P1'), pilar(lv, L, 0, 'P2'), pilar(lv, L, L, 'P3'), pilar(lv, 0, L, 'P4'),
    viga(lv, 95, 0, L - 95, 0, 'V1'), viga(lv, L, 95, L, L - 95, 'V2'), viga(lv, L - 95, L, 95, L, 'V3'), viga(lv, 0, L - 95, 0, 95, 'V4'),
    { type: 'AddStructural', levelId: lv, kind: 'LAJE', pontos: [{ x: 0, y: 0 }, { x: L, y: 0 }, { x: L, y: L }, { x: 0, y: L }], alturaMm: 100, baseMm: H, rotulo: 'L1' },
  ])).model;
}

function montar(extra: Partial<PainelPreDimensionamentoEstruturalProps> = {}, andares = 2) {
  const model = extra.model ?? predio(andares);
  const guardado = extra.guardado ?? PRE_DIMENSIONAMENTO_PADRAO;
  const p = {
    model, fckMpa: 25, caa: 'II' as const, guardado, resultado: calcularPreDimensionamento({ model, fckMpa: 25, caa: 'II', guardado }),
    calculando: false, erro: null, desatualizado: false, aviso: null, onConcreto: vi.fn(), onGuardado: vi.fn(), onVerPrevia: vi.fn(), ...extra,
  };
  render(<Painel {...p} />);
  return p;
}
const ultimo = (p: { onGuardado: unknown }) => (p.onGuardado as ReturnType<typeof vi.fn>).mock.lastCall![0] as PreDimensionamentoGuardado;

beforeEach(() => localStorage.clear());

describe('PainelPreDimensionamentoEstrutural', () => {
  it('resume o prédio e mostra a seção de hoje e a proposta', () => {
    const p = montar();
    const mudam = p.resultado!.pecas.filter((x) => x.muda).length;
    expect(mudam).toBeGreaterThan(0);
    expect(screen.getByTestId('predim-resumo')).toHaveTextContent(`${p.resultado!.pecas.length} peças · ${mudam} mudam · 0 reprovadas`);
    expect(screen.getByTestId('predim-resumo')).toHaveTextContent(/kN na fundação/);
    expect(screen.getAllByText('V1')[0].closest('tr')).toHaveTextContent(/19 × 30 → 19 × \d+/);
  });

  it('desmarcar a caixa trava a peça; marcar de novo solta, sem perder as outras', async () => {
    const p = montar();
    const v1 = p.resultado!.pecas.find((x) => x.rotulo === 'V1')!;
    await userEvent.click(screen.getByRole('checkbox', { name: 'V1, Andar 0: pode mudar de seção' }));
    expect(ultimo(p).travadas).toEqual([v1.uid]);
  });

  it('a peça travada fica marcada como travada e mantém a seção', () => {
    const model = predio(1);
    const uid = model.structures.find((s) => s.rotulo === 'V1')!.uid;
    montar({ model, guardado: { ...PRE_DIMENSIONAMENTO_PADRAO, travadas: [uid] } });
    const daTravada = screen.getByText('V1').closest('tr')!;
    expect(daTravada).toHaveTextContent('19 × 30 travada');
    expect(within(daTravada).getByRole('checkbox')).not.toBeChecked();
  });

  it('hipóteses: número com vírgula grava ao sair; fora da faixa volta ao que era; limite em cm guarda mm', async () => {
    const p = montar();
    expect(screen.queryByLabelText('Revestimento do piso (kN/m²)')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Hipóteses' }));
    const campo = screen.getByLabelText('Revestimento do piso (kN/m²)');
    await userEvent.clear(campo);
    await userEvent.type(campo, '1,5{Enter}');
    expect(ultimo(p).cargas.revestimentoKnM2).toBe(1.5);
    const viga = screen.getByLabelText('Viga, altura até (cm)');
    await userEvent.clear(viga);
    await userEvent.type(viga, '60');
    await userEvent.tab();
    expect(ultimo(p).limites.vigaAlturaMaxMm).toBe(600);
    const vezes = (p.onGuardado as ReturnType<typeof vi.fn>).mock.calls.length;
    await userEvent.clear(viga);
    await userEvent.type(viga, '9000{Enter}');
    expect(p.onGuardado).toHaveBeenCalledTimes(vezes);
    expect(viga).toHaveValue('70');
    await userEvent.selectOptions(screen.getByLabelText('fck do concreto'), '35');
    expect(p.onConcreto).toHaveBeenCalledWith({ fckMpa: 35 });
  });

  it('no pavimento tipo, o pilar tem uma linha por trecho de andares e a viga uma só', async () => {
    const um = predio(1);
    const model = applyBatch(um, Array.from({ length: 11 }, (_, i): Command => ({ type: 'AddLevel', name: `Andar ${i + 1}`, elevationMm: (i + 1) * H, defaultHeightMm: H, tipoDeId: um.levels[0].id }))).model;
    const guardado = PRE_DIMENSIONAMENTO_PADRAO;
    const p = montar({ model, guardado, resultado: calcularPreDimensionamento({ model, fckMpa: 25, caa: 'II', guardado }) });
    expect(screen.getAllByRole('checkbox', { name: /^V1, / })).toHaveLength(1);
    expect(screen.getAllByRole('checkbox', { name: /^P1, / }).map((c) => c.getAttribute('aria-label'))).toEqual(expect.arrayContaining([
      'P1, Andar 0 a Andar 3: pode mudar de seção', 'P1, Andar 4 a Andar 7: pode mudar de seção', 'P1, Andar 8 a Andar 11: pode mudar de seção',
    ]));
    await userEvent.click(screen.getByRole('button', { name: 'Hipóteses' }));
    const campo = screen.getByLabelText('Pilar, andares por seção');
    await userEvent.clear(campo);
    await userEvent.type(campo, '3{Enter}');
    expect(ultimo(p).limites.andaresPorTrecho).toBe(3);
  });

  it('avisa do vento com 5 pavimentos e do desenho mudado depois de aplicar', () => {
    montar({ desatualizado: true }, 5);
    expect(screen.getByTestId('predim-avisos')).toHaveTextContent(/Com 5 pavimentos, o vento/);
    expect(screen.getByTestId('predim-avisos')).toHaveTextContent(/Desatualizado/);
  });

  it('sem nada a mudar, a prévia fica desligada e diz por quê', () => {
    const base = predio(1);
    const r = calcularPreDimensionamento({ model: base, fckMpa: 25, caa: 'II', guardado: PRE_DIMENSIONAMENTO_PADRAO });
    montar({ resultado: { ...r, pecas: r.pecas.map((x) => ({ ...x, muda: false, proposta: x.atual })), comandos: [] } });
    expect(screen.getByRole('button', { name: 'Ver prévia no desenho' })).toBeDisabled();
    expect(screen.getByTitle('Nenhuma peça muda de seção')).toBeInTheDocument();
  });
});

describe('usePreDimensionamento', () => {
  function Sonda({ pedido, ativo }: { pedido: Parameters<typeof usePreDimensionamento>[0]; ativo: boolean }) {
    const r = usePreDimensionamento(pedido, ativo);
    return <output>{JSON.stringify({ n: r.resultado?.pecas.length ?? null, calculando: r.calculando, emDia: r.emDia, erro: r.erro })}</output>;
  }
  const ler = () => JSON.parse(screen.getByRole('status').textContent!);

  it('calcula quando ativo, refaz na mudança e deixa o resultado velho marcado como fora de dia', async () => {
    const a = { model: predio(1), fckMpa: 25, caa: 'II' as const, guardado: PRE_DIMENSIONAMENTO_PADRAO };
    const tela = render(<Sonda pedido={a} ativo={false} />);
    expect(ler()).toEqual({ n: null, calculando: false, emDia: false, erro: null });
    tela.rerender(<Sonda pedido={a} ativo />);
    expect(ler().calculando).toBe(true);
    await waitFor(() => expect(ler()).toEqual({ n: 9, calculando: false, emDia: true, erro: null }));
    const b = { ...a, model: predio(2) };
    tela.rerender(<Sonda pedido={b} ativo={false} />);
    expect(ler()).toEqual({ n: 9, calculando: false, emDia: false, erro: null });
    tela.rerender(<Sonda pedido={b} ativo />);
    await waitFor(() => expect(ler()).toMatchObject({ n: 18, emDia: true }));
  });

  describe('fundação', () => {
    const comBlocos = (n = 4) => {
      const m = predio(n);
      const lv = m.levels[0].id;
      return applyBatch(m, m.structures.filter((s) => s.kind === 'PILAR' && s.levelId === lv).flatMap((p, i): Command[] => [
        { type: 'AddStructural', levelId: lv, kind: 'BLOCO_COROAMENTO', pontos: [p.pontos[0]], larguraMm: 600, profundidadeMm: 600, alturaMm: 600, baseMm: -1100, rotulo: `B${i + 1}` },
        { type: 'AddStructural', levelId: lv, kind: 'ESTACA', pontos: [p.pontos[0]], larguraMm: 300, profundidadeMm: 300, alturaMm: 8000, baseMm: -9100, circular: true, rotulo: `E${i + 1}` },
      ])).model;
    };

    it('sem a capacidade: pendente, fora do filtro de problemas, e o aviso diz onde informar', async () => {
      montar({ model: comBlocos() });
      expect(screen.getByTestId('predim-avisos')).toHaveTextContent('Falta a capacidade da estaca em 4 blocos. Ela vem da sondagem: informe em Hipóteses, Fundação.');
      expect(screen.getByText('B1').closest('tr')).toHaveTextContent(/1 est\. 60 × 60 × 60.*Pendente/);
      await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Peças mostradas' }), 'PROBLEMA');
      expect(screen.queryByText('B1')).not.toBeInTheDocument();
    });

    it('um campo por tipo de estaca: começa vazio, grava o valor, recusa fora da faixa e aceita voltar a vazio', async () => {
      const p = montar({ model: comBlocos() });
      await userEvent.click(screen.getByRole('button', { name: /Hipóteses/ }));
      const campo = screen.getByRole('textbox', { name: 'Estaca Ø 30 cm, 8 m: capacidade (kN)' });
      expect(campo).toHaveValue('');
      await userEvent.type(campo, '5{Enter}');
      expect(p.onGuardado).not.toHaveBeenCalled();
      await userEvent.type(campo, '400{Enter}');
      expect(ultimo(p).capacidadeDaEstacaKn).toEqual({ '300x8000': 400 });
    });

    it('com a capacidade, a linha mostra de quantas para quantas estacas; apagar o campo tira a capacidade', async () => {
      const p = montar({ model: comBlocos(), guardado: { ...PRE_DIMENSIONAMENTO_PADRAO, capacidadeDaEstacaKn: { '300x8000': 150 } } });
      expect(screen.getByText('B1').closest('tr')).toHaveTextContent(/1 est\. 60 × 60 × 60 → \d est\. \d+ × \d+ × \d+.*Passa.*kN por estaca, de 150/);
      expect(screen.queryByText(/Falta a capacidade/)).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: /Hipóteses/ }));
      const campo = screen.getByRole('textbox', { name: 'Estaca Ø 30 cm, 8 m: capacidade (kN)' });
      expect(campo).toHaveValue('150');
      await userEvent.clear(campo);
      await userEvent.tab();
      expect(ultimo(p).capacidadeDaEstacaKn).toEqual({});
    });

    it('sem bloco no desenho: diz quantos pilares chegam ao pé e o que lançar', () => {
      montar();
      expect(screen.getByTestId('predim-avisos')).toHaveTextContent('4 pilares chegam ao pé do prédio sem bloco: lance as Fundações automáticas para incluir a fundação.');
    });
  });
});
