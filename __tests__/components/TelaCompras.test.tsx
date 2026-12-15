// @vitest-environment jsdom
/**
 * Tela de compras da Planta (F4b dos 5 níveis): de onde vieram as linhas e o local de entrega.
 * Dados sintéticos.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import TelaCompras from '../../components/blueprint/TelaCompras';
import { ConfirmProvider } from '../../components/ui/confirm';
import type { PreviaDeCompras } from '../../services/blueprintComprasService';
import type { InsumoDatado } from '../../utils/blueprintCompras';

const insumo = (local: string | null, quantidade: number): InsumoDatado => ({
  codigo: '37595', chave: local ? `37595@${local}` : '37595', descricao: 'Bloco cerâmico', unidade: 'UN', quantidade, custoUnitario: 2.5,
  direto: false, local, origens: [{ linhaId: 'bp:e:m:pav~lv1', descricao: 'Alvenaria', quantidade }],
  necessarioEm: '2026-11-10', doCronograma: true, prazoDias: 0, comprarAte: '2026-11-10', emEstoque: 0, aComprar: quantidade,
});

const previa = (over: Partial<PreviaDeCompras>): PreviaDeCompras => ({
  projectId: 'prj_1', organizationId: 'org_1',
  contexto: { studyId: 'e', studyName: 'Planta', snapshotId: 's', snapshotHash: 'h', revision: 1 },
  explosao: { insumos: [], semComposicao: [], soMaoDeObra: 0 },
  insumos: [insumo(null, 10)], linhas: [],
  resumo: { insumos: 1, linhasDaPlanta: 1, datadosPeloCronograma: 1, totalEstimado: 25 },
  noPlano: { pendentes: 0, emAndamento: 0 }, tarefasDatadas: 1, origem: 'ORCAMENTO',
  ...over,
});

const montar = (p: PreviaDeCompras) => render(
  <ConfirmProvider>
    <TelaCompras obra={{ id: 'prj_1', nome: 'Obra' }} temVersaoPublicada dataPadrao="2026-12-01" onDataPadrao={vi.fn()} previa={p}
      ocupado={false} erro={null} onPrever={vi.fn()} onLancar={vi.fn()} onCotar={vi.fn()} lancados={0} />
  </ConfirmProvider>,
);

describe('TelaCompras — origem e local (F4b)', () => {
  it('das linhas do orçamento, sem local: sem aviso de versão e sem coluna Local', () => {
    montar(previa({}));
    expect(screen.queryByTestId('compras-da-versao')).toBeNull();
    expect(screen.queryByRole('columnheader', { name: /^Local/ })).toBeNull();
  });

  it('planta fora do orçamento: diz que as compras saem da versão publicada', () => {
    montar(previa({ origem: 'VERSAO' }));
    expect(screen.getByTestId('compras-da-versao').textContent).toMatch(/ainda não está no orçamento/);
  });

  it('linhas por pavimento: coluna Local com o pavimento, e "Obra toda" para o que não tem local', () => {
    montar(previa({ insumos: [insumo('Torre A / Pavimento 1', 130), insumo(null, 5)] }));
    expect(screen.getByRole('columnheader', { name: /^Local/ })).toBeTruthy();
    const tabela = screen.getByTestId('tela-compras');
    expect(within(tabela).getByText('Torre A / Pavimento 1')).toBeTruthy();
    expect(within(tabela).getByText('Obra toda')).toBeTruthy();
  });
});
