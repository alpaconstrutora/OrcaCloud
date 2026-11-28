/**
 * TOUR VIRTUAL (T4 de docs/planos/2026-11-28-tour-virtual.md): o texto da situação do pedido e o motivo de o botão
 * ficar desligado — puros.
 */
import { describe, expect, it } from 'vitest';
import { motivoParaNaoPedirOTour, situacaoDoTour, type PedidoDoTour } from '../utils/tourVirtual';

const p = (over: Partial<PedidoDoTour>): PedidoDoTour => ({
  id: 'p1', status: 'NA_FILA', mensagem: null, unidade_numero: '004', planta_assinatura: 'A',
  created_at: '2026-11-28T18:14:00Z', iniciado_em: null, concluido_em: null, ...over,
});

describe('situacaoDoTour', () => {
  it('cada status tem texto e cor; fila e gerando estão em andamento (a tela relê sozinha)', () => {
    expect(situacaoDoTour(null, 'A')).toMatchObject({ emAndamento: false, cor: 'text-gray-600' });
    expect(situacaoDoTour(p({}), 'A')).toMatchObject({ emAndamento: true, cor: 'text-blue-700' });
    expect(situacaoDoTour(p({ status: 'GERANDO', iniciado_em: '2026-11-28T18:15:00Z' }), 'A').emAndamento).toBe(true);
    expect(situacaoDoTour(p({ status: 'ERRO', mensagem: 'x' }), 'A')).toMatchObject({ texto: 'Não foi gerado: x', cor: 'text-red-600' });
  });

  it('pronto com o desenho igual = verde; com outra assinatura = âmbar e pede para gerar de novo', () => {
    const pronto = p({ status: 'PRONTO', concluido_em: '2026-11-28T18:25:00Z' });
    expect(situacaoDoTour(pronto, 'A')).toMatchObject({ cor: 'text-green-800' });
    expect(situacaoDoTour(pronto, 'A').texto).not.toContain('mudou');
    // T7: pronto não é publicado — o texto diz onde se publica.
    expect(situacaoDoTour(pronto, 'A').texto).toContain('publique no Empreendimento › Torres & Unidades › Tipologias › Decorado por tipologia');
    const mudou = situacaoDoTour(pronto, 'B');
    expect(mudou.cor).toBe('text-amber-800');
    expect(mudou.texto).toContain('O desenho mudou desde então');
  });

  it('sem assinatura de um dos lados não acusa mudança', () => {
    expect(situacaoDoTour(p({ status: 'PRONTO', planta_assinatura: null }), 'B').texto).not.toContain('mudou');
    expect(situacaoDoTour(p({ status: 'PRONTO' }), null).texto).not.toContain('mudou');
  });
});

describe('motivoParaNaoPedirOTour', () => {
  const base = { motivoDoCorte: null, estudoId: 'e1', moveisDoEstudo: 5, pedido: null };
  it('pode pedir quando a unidade gera cena, o estudo está salvo, tem móvel e nada está na fila', () => {
    expect(motivoParaNaoPedirOTour(base)).toBeNull();
    expect(motivoParaNaoPedirOTour({ ...base, pedido: p({ status: 'PRONTO' }) })).toBeNull();
    expect(motivoParaNaoPedirOTour({ ...base, pedido: p({ status: 'ERRO' }) })).toBeNull();
  });
  it('o motivo, na ordem: o do corte, estudo não salvo, sem móvel, já na fila', () => {
    expect(motivoParaNaoPedirOTour({ ...base, motivoDoCorte: 'sem Empreendimento' })).toBe('sem Empreendimento');
    expect(motivoParaNaoPedirOTour({ ...base, estudoId: null })).toContain('Salve o estudo');
    expect(motivoParaNaoPedirOTour({ ...base, moveisDoEstudo: 0 })).toContain('Nenhum móvel gravado');
    expect(motivoParaNaoPedirOTour({ ...base, pedido: p({ status: 'GERANDO' }) })).toContain('na fila ou sendo gerado');
  });
});
