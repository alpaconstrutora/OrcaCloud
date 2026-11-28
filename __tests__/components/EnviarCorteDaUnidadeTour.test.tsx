// @vitest-environment jsdom
/**
 * TOUR VIRTUAL NO DIÁLOGO DA F9 (T4 de docs/planos/2026-11-28-tour-virtual.md): pedir o tour da tipologia pela unidade
 * desenhada. O 3D fica de fora (sem WebGL aqui) — de propósito, a seção do tour não depende dele: quem gera é o PC do
 * tour, a partir do desenho salvo. A cena e o serviço são simulados.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const servico = vi.hoisted(() => ({ ultimoPedido: vi.fn(), pedir: vi.fn() }));
vi.mock('../../services/tourVirtualService', () => ({ tourVirtualService: servico }));
vi.mock('../../components/espelho3d/webglDisponivel', () => ({ webglDisponivel: () => false }));
const cena = vi.hoisted(() => ({ moveis: 17 }));
vi.mock('../../utils/espelhoDecoradoDaPlanta', async (original) => ({
  ...(await original<typeof import('../../utils/espelhoDecoradoDaPlanta')>()),
  cenaDoDecorado: () => ({
    ok: true,
    cena: { tipologia: 'Tipo 1', numero: '004', assinatura: 'ASS-1', moveisDoEstudo: cena.moveis, moveisSugeridos: 0, levelId: 'l3', modelo: {}, ocultos: [], caixa: null, pontoDeVista: { focalMm: 24 } },
  }),
}));

import { EnviarCorteDaUnidade } from '../../components/blueprint/EnviarCorteDaUnidade';
import { ConfirmProvider } from '../../components/ui/confirm';
import type { PedidoDoTour } from '../../utils/tourVirtual';

const pedido = (over: Partial<PedidoDoTour>): PedidoDoTour => ({
  id: 'p1', status: 'NA_FILA', mensagem: null, unidade_numero: '004', planta_assinatura: 'ASS-1',
  created_at: '2026-11-28T18:14:00Z', iniciado_em: null, concluido_em: null, ...over,
});

const montar = (estudoId: string | null = 'estudo-1') => render(
  <ConfirmProvider>
    <EnviarCorteDaUnidade
      model={{} as never}
      unidadeId="u-004"
      empreendimento={{ id: 'emp-1', nome: 'Garden', organizationId: 'org-1' }}
      estudoId={estudoId}
      corteAtual={null}
      situacao={{ tipo: 'SEM_CORTE' } as never}
      onFechar={() => {}}
      onEnviado={() => {}}
    />
  </ConfirmProvider>,
);

describe('tour virtual no diálogo do corte', () => {
  beforeEach(() => {
    servico.ultimoPedido.mockReset();
    servico.pedir.mockReset();
    cena.moveis = 17;
  });

  it('sem tour: diz isso e pede com a unidade, a tipologia, o estudo e a assinatura do desenho', async () => {
    servico.ultimoPedido.mockResolvedValue(null);
    servico.pedir.mockResolvedValue(pedido({}));
    montar();
    expect((await screen.findByTestId('tour-situacao')).textContent).toBe('Esta tipologia ainda não tem tour virtual.');
    fireEvent.click(screen.getByTestId('tour-pedir'));
    await waitFor(() => expect(servico.pedir).toHaveBeenCalledWith({
      organizationId: 'org-1', empreendimentoId: 'emp-1', tipologia: 'Tipo 1', estudoId: 'estudo-1', unidadeNumero: '004', assinatura: 'ASS-1',
    }));
    expect((await screen.findByTestId('tour-situacao')).textContent).toContain('Na fila desde');
    expect(screen.getByTestId('tour-pedir')).toBeDisabled();
  });

  it('na fila ou gerando: botão desligado dizendo por quê', async () => {
    servico.ultimoPedido.mockResolvedValue(pedido({ status: 'GERANDO', iniciado_em: '2026-11-28T18:15:00Z' }));
    montar();
    expect((await screen.findByTestId('tour-situacao')).textContent).toContain('Gerando desde');
    expect(screen.getByTestId('tour-pedir')).toBeDisabled();
    expect(screen.getByTestId('tour-motivo').textContent).toBe('Já há um tour desta tipologia na fila ou sendo gerado.');
  });

  it('estudo sem móvel gravado: desligado — o kit que só aparece na imagem não chega ao PC do tour', async () => {
    cena.moveis = 0;
    servico.ultimoPedido.mockResolvedValue(null);
    montar();
    await screen.findByTestId('tour-situacao');
    expect(screen.getByTestId('tour-pedir')).toBeDisabled();
    expect(screen.getByTestId('tour-motivo').textContent).toContain('Nenhum móvel gravado no estudo');
  });

  it('estudo não salvo: desligado com o motivo', async () => {
    servico.ultimoPedido.mockResolvedValue(null);
    montar(null);
    await screen.findByTestId('tour-situacao');
    expect(screen.getByTestId('tour-motivo').textContent).toBe('Salve o estudo antes: o tour é gerado do desenho salvo.');
  });

  it('pronto, mas o desenho mudou: avisa e "Gerar de novo" pede confirmação antes de substituir', async () => {
    servico.ultimoPedido.mockResolvedValue(pedido({ status: 'PRONTO', planta_assinatura: 'ASS-ANTIGA', concluido_em: '2026-11-28T18:25:00Z' }));
    servico.pedir.mockResolvedValue(pedido({}));
    montar();
    expect((await screen.findByTestId('tour-situacao')).textContent).toContain('O desenho mudou desde então');
    fireEvent.click(screen.getByTestId('tour-pedir'));
    // A pergunta aparece ANTES de pedir: nada sai sem a confirmação.
    expect(await screen.findByText('Gerar de novo o tour da tipologia Tipo 1?')).toBeTruthy();
    expect(servico.pedir).not.toHaveBeenCalled();
    const doConfirmar = screen.getAllByRole('button', { name: 'Gerar de novo' }).find((b) => b !== screen.getByTestId('tour-pedir'))!;
    fireEvent.click(doConfirmar);
    await waitFor(() => expect(servico.pedir).toHaveBeenCalledTimes(1));
  });

  it('erro do trabalhador aparece com a mensagem dele', async () => {
    servico.ultimoPedido.mockResolvedValue(pedido({ status: 'ERRO', mensagem: 'RuntimeError: a unidade 004 não existe no desenho do estudo' }));
    montar();
    expect((await screen.findByTestId('tour-situacao')).textContent).toBe('Não foi gerado: RuntimeError: a unidade 004 não existe no desenho do estudo');
  });

  it('banco sem a fila (migration ausente): a seção não aparece e o corte segue igual', async () => {
    servico.ultimoPedido.mockResolvedValue(undefined);
    montar();
    await waitFor(() => expect(servico.ultimoPedido).toHaveBeenCalled());
    expect(screen.queryByTestId('tour-secao')).toBeNull();
  });
});
