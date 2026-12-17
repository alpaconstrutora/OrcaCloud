// @vitest-environment jsdom
/**
 * Seção "Planta, vistas e 3D" da gaveta Preferências da Planta — plano
 * docs/planos/2026-10-24-preferencias-exibicao-da-planta.md, tarefa 4.
 *
 * Usa o HOOK REAL (`usePreferenciaDaPlanta`) com o `preferenciasService` simulado (como o teste do
 * editor): confere a lista por grupo, o rótulo igual ao do menu Exibir, o controle de cada tipo e que
 * o clique grava `planta.exibir.<item>` no escopo USUARIO.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ITENS_DE_EXIBICAO } from '../../utils/preferencias/catalogoExibir';

// O serviço simulado GUARDA o que foi gravado (valor `null` apaga a linha, como o real; o "Automático" do
// terreno 3D chega como o texto 'AUTOMATICO') e o devolve na
// próxima leitura — sem isso a releitura que o hook faz depois de gravar desfaria a escolha.
const m = vi.hoisted(() => ({
  banco: [] as { escopo: string; chave: string; valor: unknown }[],
  listar: vi.fn(async () => [] as unknown[]),
  gravar: vi.fn(async (..._a: unknown[]) => {}),
}));

vi.mock('../../services/preferenciasService', () => ({
  preferenciasService: {
    listarDoUsuario: (...a: unknown[]) => m.listar(...(a as [])),
    listarDaPrancha: vi.fn(async () => []),
    gravar: (...a: unknown[]) => m.gravar(...a),
    gravarVarios: vi.fn(async () => {}),
    apagarDoEstudo: vi.fn(async () => {}),
  },
}));

import SecaoExibicaoDaPlanta from '../../components/preferencias/SecaoExibicaoDaPlanta';
import { useStore } from '../../store/useStore';

let cliente: QueryClient;

function montar() {
  return render(
    <QueryClientProvider client={cliente}>
      <SecaoExibicaoDaPlanta />
    </QueryClientProvider>,
  );
}

const grupo = (nome: string) => screen.getByRole('group', { name: nome });
const chave = (nome: string) => screen.getByLabelText(nome) as HTMLInputElement;
const seletor = (nome: string) => screen.getByRole('combobox', { name: nome }) as HTMLSelectElement;

beforeEach(() => {
  localStorage.clear();
  cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  m.banco = [];
  m.listar.mockReset().mockImplementation(async () => [...m.banco]);
  m.gravar.mockReset().mockImplementation(async (...a: unknown[]) => {
    const [escopo, , chaveGravada, valor] = a as [string, unknown, string, unknown];
    m.banco = m.banco.filter((l) => !(l.escopo === escopo && l.chave === chaveGravada));
    if (valor !== null) m.banco.push({ escopo, chave: chaveGravada, valor });
  });
  useStore.setState({ session: { user: { id: 'usr_1' } } as never });
});
afterEach(() => {
  cleanup();
  useStore.setState({ session: null as never });
  cliente.clear();
});

describe('SecaoExibicaoDaPlanta', () => {
  it('mostra os quatro grupos, na ordem, com os títulos pedidos', () => {
    montar();
    const titulos = screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'));
    expect(titulos).toEqual(['Planta baixa', 'Vistas', '3D', 'Estilos']);
  });

  it('cada item do catálogo aparece no seu grupo, com o rótulo do menu Exibir (menos "Cor dos ambientes")', () => {
    montar();
    const nomeGrupo = { PLANTA: 'Planta baixa', VISTAS: 'Vistas', '3D': '3D', ESTILOS: 'Estilos' } as const;
    for (const def of ITENS_DE_EXIBICAO) {
      const rotulo = def.item === 'modoDeCor' ? 'Cor dos ambientes' : def.rotulo;
      expect(within(grupo(nomeGrupo[def.grupo])).getByLabelText(rotulo), `${def.item} em ${def.grupo}`).toBeInTheDocument();
    }
    // O catálogo continua com o rótulo do menu; só a aba renomeia.
    expect(screen.queryByLabelText('Uma cor por ambiente')).not.toBeInTheDocument();
  });

  it('chave booleana usa o interruptor do repositório e nasce com o padrão do catálogo', () => {
    montar();
    const grade = chave('Grade');
    expect(grade).toHaveAttribute('type', 'checkbox');
    expect(grade).toBeChecked(); // padrão: true
    expect(chave('Medidas das paredes')).not.toBeChecked(); // padrão: false
    // O estado fica escrito ao lado do interruptor (não só na cor).
    expect(grade.closest('li')).toHaveTextContent('Ligado');
    expect(chave('Medidas das paredes').closest('li')).toHaveTextContent('Desligado');
  });

  it('clicar numa chave grava planta.exibir.<item> no escopo USUARIO e vale na hora', async () => {
    montar();
    fireEvent.click(chave('Grade'));
    await waitFor(() => expect(m.gravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.mostrarGrade', false));
    expect(chave('Grade')).not.toBeChecked();
    // Com sessão a fonte é o banco: o navegador não recebe espelho (outro usuário não herda a escolha).
    expect(localStorage.getItem('blueprint:mostrarGrade')).toBeNull();
  });

  it('o valor já gravado no banco aparece nas chaves', async () => {
    m.banco = [{ escopo: 'USUARIO', chave: 'planta.exibir.mostrarGrade', valor: false }];
    montar();
    await waitFor(() => expect(chave('Grade')).not.toBeChecked());
  });

  it('escolha com opções usa o seletor, com as opções do catálogo, e grava o valor escolhido', async () => {
    montar();
    const estilo = seletor('Estilo da planta');
    expect(estilo.value).toBe('TECNICA');
    expect(within(estilo).getAllByRole('option').map((o) => o.textContent)).toEqual(['Técnica', 'Humanizada']);
    fireEvent.change(estilo, { target: { value: 'HUMANIZADA' } });
    await waitFor(() => expect(m.gravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.estiloPlanta', 'HUMANIZADA'));
    expect(seletor('Estilo da planta').value).toBe('HUMANIZADA');

    expect(within(seletor('Estilo do 3D')).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Sombreado',
      'Linha oculta',
      'Transparente',
      'Concepção',
      'Maquete',
    ]);
  });

  it('"Cor dos ambientes" tem as 8 opções do modo de cor (Torre desde 17/12/2026)', () => {
    montar();
    const cor = seletor('Cor dos ambientes');
    expect(cor.value).toBe('NENHUM');
    expect(within(cor).getAllByRole('option')).toHaveLength(8);
  });

  it('Terreno 3D oferece Automático | Ligado | Desligado, e Automático é o padrão', async () => {
    montar();
    const terreno = seletor('Terreno');
    expect(within(terreno).getAllByRole('option').map((o) => o.textContent)).toEqual(['Automático', 'Ligado', 'Desligado']);
    expect(terreno.value).toBe('automatico');

    fireEvent.change(terreno, { target: { value: 'ligado' } });
    await waitFor(() => expect(m.gravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.vista3dTerreno', true));
    fireEvent.change(seletor('Terreno'), { target: { value: 'desligado' } });
    await waitFor(() => expect(m.gravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.vista3dTerreno', false));
    fireEvent.change(seletor('Terreno'), { target: { value: 'automatico' } });
    // "Automático" é um valor EXPLÍCITO no banco (a coluna é NOT NULL): o texto 'AUTOMATICO', não null.
    await waitFor(() => expect(m.gravar).toHaveBeenLastCalledWith('USUARIO', {}, 'planta.exibir.vista3dTerreno', 'AUTOMATICO'));
    await waitFor(() => expect(seletor('Terreno').value).toBe('automatico'));
  });

  it('Terreno 3D com a linha "AUTOMATICO" no banco mostra Automático', async () => {
    m.banco = [{ escopo: 'USUARIO', chave: 'planta.exibir.vista3dTerreno', valor: 'AUTOMATICO' }];
    localStorage.setItem('blueprint:vista3dTerreno:v2', 'true');
    montar();
    await waitFor(() => expect(m.listar).toHaveBeenCalled());
    await waitFor(() => expect(seletor('Terreno').value).toBe('automatico'));
  });

  it('escolher "Humanizada" com o preenchimento desligado grava também mostrarPreenchimento=true', async () => {
    m.banco = [{ escopo: 'USUARIO', chave: 'planta.exibir.mostrarPreenchimento', valor: false }];
    montar();
    await waitFor(() => expect(chave('Preenchimento dos ambientes')).not.toBeChecked());
    fireEvent.change(seletor('Estilo da planta'), { target: { value: 'HUMANIZADA' } });
    await waitFor(() => expect(m.gravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.estiloPlanta', 'HUMANIZADA'));
    await waitFor(() => expect(m.gravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.mostrarPreenchimento', true));
    await waitFor(() => expect(chave('Preenchimento dos ambientes')).toBeChecked());
  });

  it('escolher uma "Cor dos ambientes" diferente de "Sem cor" liga o preenchimento; "Sem cor" não', async () => {
    m.banco = [{ escopo: 'USUARIO', chave: 'planta.exibir.mostrarPreenchimento', valor: false }];
    montar();
    await waitFor(() => expect(chave('Preenchimento dos ambientes')).not.toBeChecked());
    fireEvent.change(seletor('Cor dos ambientes'), { target: { value: 'USO' } });
    await waitFor(() => expect(m.gravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.mostrarPreenchimento', true));
    m.gravar.mockClear();
    fireEvent.change(seletor('Cor dos ambientes'), { target: { value: 'NENHUM' } });
    await waitFor(() => expect(m.gravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.modoDeCor', 'NENHUM'));
    expect(m.gravar).not.toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.mostrarPreenchimento', expect.anything());
  });

  it('com o preenchimento já ligado, Humanizada e cor NÃO gravam nada extra', async () => {
    montar(); // padrão do preenchimento: ligado
    expect(chave('Preenchimento dos ambientes')).toBeChecked();
    fireEvent.change(seletor('Estilo da planta'), { target: { value: 'HUMANIZADA' } });
    fireEvent.change(seletor('Cor dos ambientes'), { target: { value: 'AMBIENTE' } });
    await waitFor(() => expect(m.gravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.modoDeCor', 'AMBIENTE'));
    expect(m.gravar.mock.calls.map((c) => c[2]).sort()).toEqual(['planta.exibir.estiloPlanta', 'planta.exibir.modoDeCor']);
  });

  it('ligar Declividade com o Hipsométrico ligado DESLIGA o Hipsométrico (e vice-versa), como o menu Exibir', async () => {
    m.banco = [{ escopo: 'USUARIO', chave: 'planta.exibir.mostrarHipsometria', valor: true }];
    montar();
    await waitFor(() => expect(chave('Hipsométrico')).toBeChecked());
    fireEvent.click(chave('Declividade'));
    await waitFor(() => expect(m.gravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.mostrarDeclividade', true));
    await waitFor(() => expect(m.gravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.mostrarHipsometria', false));
    await waitFor(() => expect(chave('Hipsométrico')).not.toBeChecked());
    expect(chave('Declividade')).toBeChecked();

    fireEvent.click(chave('Hipsométrico'));
    await waitFor(() => expect(m.gravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.mostrarHipsometria', true));
    await waitFor(() => expect(m.gravar).toHaveBeenLastCalledWith('USUARIO', {}, 'planta.exibir.mostrarDeclividade', false));
    await waitFor(() => expect(chave('Declividade')).not.toBeChecked());
    expect(chave('Hipsométrico')).toBeChecked();
  });

  it('ligar Declividade com o Hipsométrico desligado não grava nada a mais; desligar também não', async () => {
    montar();
    fireEvent.click(chave('Declividade'));
    await waitFor(() => expect(m.gravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.mostrarDeclividade', true));
    fireEvent.click(chave('Declividade'));
    await waitFor(() => expect(m.gravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.mostrarDeclividade', false));
    expect(m.gravar.mock.calls.map((c) => c[2])).toEqual(['planta.exibir.mostrarDeclividade', 'planta.exibir.mostrarDeclividade']);
  });

  it('sem sessão a escolha vale na tela e no navegador, sem chamar o serviço', () => {
    useStore.setState({ session: null as never });
    montar();
    fireEvent.click(chave('Grade'));
    expect(chave('Grade')).not.toBeChecked();
    expect(JSON.parse(localStorage.getItem('blueprint:mostrarGrade')!)).toBe(false);
    expect(m.gravar).not.toHaveBeenCalled();
  });
});
