// @vitest-environment jsdom
/**
 * A GAVETA DO PAREADOR (15/12/2026): marcar camadas/blocos à esquerda e clicar no componente à direita. Nomes neutros
 * (repositório público).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { PareadorDeCamadas } from '../../components/blueprint/PareadorDeCamadas';
import { ConfirmProvider } from '../../components/ui/confirm';
import { chaveDaEntrada, type Destino } from '../../utils/dxfPareamento';
import type { ModeloDaImportacao } from '../../utils/dxfModeloDaCamada';

const esquadria = (kind: 'door' | 'sliding' | 'window', widthMm: number) => ({
  kind, widthMm, heightMm: 2100, sillMm: 0, embutida: false, itemCode: '', descricao: '', vidro: null, configuracao: null,
});
const MODELOS: ModeloDaImportacao[] = [
  { id: 'pc1', nome: 'PC-01 Correr 2 folhas', categoria: 'PORTA', larguraMm: 1600, esquadria: esquadria('sliding', 1600) },
  { id: 'pa1', nome: 'PA-80 Abrir madeira', categoria: 'PORTA', larguraMm: 800, esquadria: esquadria('door', 800) },
  { id: 'j1', nome: 'J-120 Janela', categoria: 'JANELA', larguraMm: 1200, esquadria: esquadria('window', 1200) },
] as ModeloDaImportacao[];

function abrir(extra: Partial<Parameters<typeof PareadorDeCamadas>[0]> = {}) {
  const onAplicar = vi.fn();
  render(
    <ConfirmProvider>
      <PareadorDeCamadas
        aberto
        onFechar={() => {}}
        nomeDoArquivo="teste.dxf"
        nomeDoPavimento="Pavimento 1"
        camadas={[
          { nome: 'ESQ-PC', segmentos: 32, arcos: 0 },
          { nome: 'ESQ-PX', segmentos: 8, arcos: 0 },
          { nome: 'PAR-15', segmentos: 120, arcos: 0 },
        ]}
        blocos={[{ nome: 'BLC-01', quantas: 3 }]}
        destinos={new Map<string, Destino>([[chaveDaEntrada('CAMADA', 'PAR-15'), { papel: 'PAREDE', modeloId: null }]])}
        automatico={(tipo, nome) => (tipo === 'CAMADA' ? `Automático: ${nome === 'ESQ-PC' ? 'porta' : 'fundo'}` : 'Automático: desenho do bloco')}
        modelos={MODELOS}
        avisos={[]}
        onAplicar={onAplicar}
        {...extra}
      />
    </ConfirmProvider>,
  );
  return onAplicar;
}

const linha = (nome: string) => screen.getByTestId(`entrada-${nome}`);

describe('PareadorDeCamadas', () => {
  it('marcar 2 camadas e clicar num modelo de correr pareia as duas (papel CORRER)', () => {
    const onAplicar = abrir();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar a camada ESQ-PC' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar a camada ESQ-PX' }));
    const item = screen.getByRole('button', { name: /PC-01 Correr 2 folhas/ });
    expect(item).toHaveTextContent('Parear 2');
    fireEvent.click(item);
    expect(within(linha('ESQ-PC')).getByText('PC-01 Correr 2 folhas')).toBeInTheDocument();
    expect(within(linha('ESQ-PX')).getByText('PC-01 Correr 2 folhas')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar e reconhecer' }));
    const r = onAplicar.mock.calls[0][0];
    expect([...r.mexidos.entries()]).toEqual([
      [chaveDaEntrada('CAMADA', 'ESQ-PC'), { papel: 'CORRER', modeloId: 'pc1' }],
      [chaveDaEntrada('CAMADA', 'ESQ-PX'), { papel: 'CORRER', modeloId: 'pc1' }],
    ]);
    expect(r.destinos.get(chaveDaEntrada('CAMADA', 'PAR-15'))).toEqual({ papel: 'PAREDE', modeloId: null });
    expect(r.lembrar).toBe(true);
  });

  it('a porta de abrir mora em "Portas de abrir" e a de correr em "Portas de correr"', () => {
    abrir();
    expect(within(screen.getByRole('group', { name: 'Portas de abrir' })).getByRole('button', { name: /PA-80/ })).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Portas de correr' })).getByRole('button', { name: /PC-01/ })).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Portas de correr' })).getByRole('button', { name: /Qualquer porta de correr/ })).toBeInTheDocument();
  });

  it('o ✕ desfaz para "Automático: …" e vai em mexidos como AUTOMATICO', () => {
    const onAplicar = abrir();
    expect(within(linha('PAR-15')).getByText('Qualquer parede')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer o pareamento da camada PAR-15' }));
    expect(within(linha('PAR-15')).getByText('Automático: fundo')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar e reconhecer' }));
    expect(onAplicar.mock.calls[0][0].mexidos.get(chaveDaEntrada('CAMADA', 'PAR-15'))).toBe('AUTOMATICO');
  });

  it('a busca da direita filtra os componentes pelo nome', () => {
    abrir();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar componente' }), { target: { value: 'janela' } });
    expect(screen.getByRole('button', { name: /J-120 Janela/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /PC-01/ })).not.toBeInTheDocument();
  });

  it('a busca da esquerda e o filtro "Pareadas" recortam a lista', () => {
    abrir();
    fireEvent.change(screen.getByRole('combobox', { name: 'Situação' }), { target: { value: 'PAREADAS' } });
    expect(screen.getByTestId('entrada-PAR-15')).toBeInTheDocument();
    expect(screen.queryByTestId('entrada-ESQ-PC')).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Situação' }), { target: { value: 'TODAS' } });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar camada ou bloco' }), { target: { value: 'px' } });
    expect(screen.getByTestId('entrada-ESQ-PX')).toBeInTheDocument();
    expect(screen.queryByTestId('entrada-ESQ-PC')).not.toBeInTheDocument();
  });

  it('com um bloco marcado, os destinos de camada ficam desligados e dizem por quê', () => {
    abrir();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar o bloco BLC-01' }));
    const parede = screen.getByRole('button', { name: /Qualquer parede/ });
    expect(parede).toBeDisabled();
    expect(parede).toHaveAttribute('title', expect.stringMatching(/bloco/i));
    expect(screen.getByRole('button', { name: /Só fundo/ })).toBeEnabled();
  });

  it('sem nada marcado os componentes ficam desligados e dizem por quê', () => {
    abrir();
    const item = screen.getByRole('button', { name: /PC-01/ });
    expect(item).toBeDisabled();
    expect(item).toHaveAttribute('title', expect.stringMatching(/marque/i));
  });

  it('a caixa "Lembrar" desligada vai em lembrar: false', () => {
    const onAplicar = abrir();
    const caixa = screen.getByRole('checkbox', { name: 'Lembrar estes pareamentos nos próximos arquivos desta organização' });
    expect(caixa).toBeChecked();
    fireEvent.click(caixa);
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar e reconhecer' }));
    expect(onAplicar.mock.calls[0][0].lembrar).toBe(false);
  });

  it('mostra o aviso de modelo lembrado ausente', () => {
    abrir({ avisos: ['o modelo lembrado para "ESQ-PC" não está no cadastro'] });
    expect(screen.getByText('o modelo lembrado para "ESQ-PC" não está no cadastro')).toBeInTheDocument();
  });

  it('o rodapé conta pareados e no automático', () => {
    abrir();
    expect(screen.getByTestId('contagem-do-pareador')).toHaveTextContent('1 pareados · 3 no automático');
  });
  // 15/12/2026 ("sim" do usuário): a camada que mistura portas de abrir e de correr — o desenho decide cada uma.
  it('grupo "Portas de abrir e de correr": a camada mista vai para PORTA, sem modelo ou com um modelo de ABRIR', () => {
    const onAplicar = abrir();
    const grupo = screen.getByRole('group', { name: 'Portas de abrir e de correr' });
    expect(within(grupo).queryByRole('button', { name: /PC-01 Correr/ })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar a camada ESQ-PC' }));
    fireEvent.click(within(grupo).getByRole('button', { name: /PA-80 Abrir madeira/ }));
    expect(within(linha('ESQ-PC')).getByText('PA-80 Abrir madeira (abrir e correr)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar a camada ESQ-PX' }));
    fireEvent.click(within(grupo).getByRole('button', { name: /Qualquer porta \(abrir e correr\)/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar e reconhecer' }));
    expect([...onAplicar.mock.calls[0][0].mexidos.entries()]).toEqual([
      [chaveDaEntrada('CAMADA', 'ESQ-PC'), { papel: 'PORTA', modeloId: 'pa1' }],
      [chaveDaEntrada('CAMADA', 'ESQ-PX'), { papel: 'PORTA', modeloId: null }],
    ]);
  });
});
