// @vitest-environment jsdom
/**
 * O catálogo de usos da organização DO ESTUDO na tela (06/12/2026): carrega, resolve, grava e apaga — e sem a
 * tabela (ou com erro de leitura) cai nos 13 usos do app, com o erro à vista.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const servico = vi.hoisted(() => ({
  listar: vi.fn(),
  salvar: vi.fn(),
  excluir: vi.fn(),
  restaurar: vi.fn(),
}));
vi.mock('../services/blueprintUsoDoAmbienteService', () => ({ blueprintUsoDoAmbienteService: servico }));

import { useUsosDoAmbiente } from '../hooks/useUsosDoAmbiente';
import type { AcaoDoHistorico } from '../hooks/useBlueprintEditor';

type Props = { ids: ReadonlySet<string>; acao?: AcaoDoHistorico };
let seq = 0;
// Um histórico de mentira: editar e refazer andam um passo, desfazer volta um; recarregar abre outra geração.
let passo = 0;
let geracao = 1;
const acao = (tipo: AcaoDoHistorico['tipo']): AcaoDoHistorico => {
  passo += tipo === 'DESFAZER' ? -1 : 1;
  return { tipo, seq: ++seq, passo, geracao };
};
const recarregar = (): AcaoDoHistorico => {
  geracao += 1;
  passo = 0;
  return { tipo: 'EDITAR', seq: ++seq, passo, geracao };
};

const HOME = { id: 'u1', base: 'ESCRITORIO', rotulo: 'Home office', cor: '#fde68a', padrao: false, oculto: false, ordem: 0 };

beforeEach(() => {
  passo = 0;
  servico.listar.mockReset();
  servico.salvar.mockReset();
  servico.excluir.mockReset();
  servico.restaurar.mockReset();
});

describe('useUsosDoAmbiente', () => {
  it('carrega os usos da organização do estudo e resolve os criados', async () => {
    servico.listar.mockResolvedValue([HOME]);
    const { result } = renderHook(() => useUsosDoAmbiente('org_1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect(servico.listar).toHaveBeenCalledWith('org_1');
    expect(result.current.catalogo.resolver('ESCRITORIO', 'u1').opcao?.rotulo).toBe('Home office');
  });

  it('leitura com erro: os 13 usos do app valem e o erro fica à vista', async () => {
    servico.listar.mockRejectedValue(new Error('relation does not exist'));
    const { result } = renderHook(() => useUsosDoAmbiente('org_1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect(result.current.catalogo.opcoes).toHaveLength(13);
    expect(result.current.erro).toMatch(/relation does not exist/);
    // Sem o catálogo lido, o ambiente com uso criado segue a base — não vira "uso excluído" (revisão de 06/12/2026).
    expect(result.current.catalogo.resolver('ESCRITORIO', 'u1')).toMatchObject({ excluido: false, opcao: { chave: 'ESCRITORIO' } });
  });

  it('enquanto carrega, também não acusa "uso excluído"', () => {
    servico.listar.mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useUsosDoAmbiente('org_1'));
    expect(result.current.carregando).toBe(true);
    expect(result.current.catalogo.resolver('ESCRITORIO', 'u1').excluido).toBe(false);
  });

  it('salvar põe a linha no catálogo; excluir tira', async () => {
    servico.listar.mockResolvedValue([]);
    servico.salvar.mockResolvedValue(HOME);
    servico.excluir.mockResolvedValue(undefined);
    const { result } = renderHook(() => useUsosDoAmbiente('org_1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    await act(async () => {
      await result.current.salvar({ base: 'ESCRITORIO', rotulo: 'Home office', cor: '#fde68a', padrao: false, oculto: false });
    });
    expect(servico.salvar).toHaveBeenCalledWith('org_1', expect.objectContaining({ rotulo: 'Home office' }));
    expect(result.current.catalogo.opcoes.map((o) => o.rotulo)).toContain('Home office');
    await act(async () => {
      await result.current.excluir('u1');
    });
    expect(result.current.catalogo.opcoes.map((o) => o.rotulo)).not.toContain('Home office');
  });
});

/**
 * CTRL+Z DEPOIS DE EXCLUIR UM USO (07/12/2026): excluir tira a classificação dos ambientes (um lote no desenho) e apaga
 * a linha do banco; o Ctrl+Z devolvia os ambientes apontando para um uso que não existe mais — "uso excluído". O hook
 * guarda o excluído nesta sessão e, quando os ambientes voltam a apontar para ele, recria a linha com o MESMO id.
 */
describe('useUsosDoAmbiente · desfazer a exclusão', () => {
  const montar = async () => {
    servico.listar.mockResolvedValue([HOME]);
    servico.excluir.mockResolvedValue(undefined);
    const r = renderHook(({ ids, acao }: Props) => useUsosDoAmbiente('org_1', ids, acao), { initialProps: { ids: new Set(['u1']) as ReadonlySet<string> } as Props });
    await waitFor(() => expect(r.result.current.carregando).toBe(false));
    // Excluir: o lote tira o uso dos ambientes (o desenho deixa de apontar para ele), depois a linha sai do banco.
    r.rerender({ ids: new Set(), acao: acao('EDITAR') });
    await act(async () => {
      await r.result.current.excluir('u1');
    });
    return r;
  };

  it('o desenho volta a apontar para o uso excluído (Ctrl+Z): a linha é recriada com o mesmo id', async () => {
    servico.restaurar.mockResolvedValue(HOME);
    const { result, rerender } = await montar();
    expect(result.current.catalogo.resolver('ESCRITORIO', 'u1').excluido).toBe(true);
    rerender({ ids: new Set(['u1']), acao: acao('DESFAZER') });
    await waitFor(() => expect(servico.restaurar).toHaveBeenCalledWith('org_1', HOME));
    await waitFor(() => expect(result.current.catalogo.resolver('ESCRITORIO', 'u1').opcao?.rotulo).toBe('Home office'));
    expect(servico.restaurar).toHaveBeenCalledTimes(1);
  });

  it('não recria sozinho: o desenho que ainda aponta para o uso na hora de excluir não conta como Ctrl+Z', async () => {
    servico.listar.mockResolvedValue([HOME]);
    servico.excluir.mockResolvedValue(undefined);
    const { result, rerender } = renderHook(({ ids, acao }: Props) => useUsosDoAmbiente('org_1', ids, acao), { initialProps: { ids: new Set(['u1']) as ReadonlySet<string> } as Props });
    await waitFor(() => expect(result.current.carregando).toBe(false));
    await act(async () => {
      await result.current.excluir('u1');
    });
    rerender({ ids: new Set(['u1']), acao: acao('DESFAZER') });
    await new Promise((r) => setTimeout(r, 20));
    expect(servico.restaurar).not.toHaveBeenCalled();
  });

  it('recriar falhou (o nome já foi usado de novo): aviso à vista, sem tentar outra vez', async () => {
    servico.restaurar.mockRejectedValue(new Error('Já existe um uso com o nome "Home office" nesta organização'));
    const { result, rerender } = await montar();
    rerender({ ids: new Set(['u1']), acao: acao('DESFAZER') });
    await waitFor(() => expect(result.current.aviso).toMatch(/Home office/));
    rerender({ ids: new Set(), acao: acao('REFAZER') });
    rerender({ ids: new Set(['u1']), acao: acao('DESFAZER') });
    await new Promise((r) => setTimeout(r, 20));
    expect(servico.restaurar).toHaveBeenCalledTimes(1);
  });

  // Pedido de 07/12/2026: o aviso não tinha como fechar.
  it('dispensarAviso fecha o aviso', async () => {
    servico.restaurar.mockRejectedValue(new Error('nome repetido'));
    const { result, rerender } = await montar();
    rerender({ ids: new Set(['u1']), acao: acao('DESFAZER') });
    await waitFor(() => expect(result.current.aviso).not.toBeNull());
    act(() => result.current.dispensarAviso());
    expect(result.current.aviso).toBeNull();
  });
});

// Revisão de 07/12/2026: o Ctrl+Z dado ENQUANTO o DELETE ainda está na rede.
describe('useUsosDoAmbiente · Ctrl+Z antes de o banco terminar de apagar', () => {
  it('recria depois que o DELETE termina — e não antes', async () => {
    servico.listar.mockResolvedValue([HOME]);
    let terminar!: () => void;
    servico.excluir.mockReturnValue(new Promise<void>((r) => (terminar = r)));
    servico.restaurar.mockResolvedValue(HOME);
    const { result, rerender } = renderHook(({ ids, acao }: Props) => useUsosDoAmbiente('org_1', ids, acao), { initialProps: { ids: new Set(['u1']) as ReadonlySet<string> } as Props });
    await waitFor(() => expect(result.current.carregando).toBe(false));
    rerender({ ids: new Set(), acao: acao('EDITAR') }); // o lote tirou o uso dos ambientes
    let excluindo!: Promise<void>;
    act(() => {
      excluindo = result.current.excluir('u1');
    });
    rerender({ ids: new Set(['u1']), acao: acao('DESFAZER') }); // Ctrl+Z com o DELETE ainda pendente
    await new Promise((r) => setTimeout(r, 20));
    expect(servico.restaurar).not.toHaveBeenCalled();
    await act(async () => {
      terminar();
      await excluindo;
    });
    await waitFor(() => expect(servico.restaurar).toHaveBeenCalledWith('org_1', HOME));
    await waitFor(() => expect(result.current.catalogo.resolver('ESCRITORIO', 'u1').opcao?.rotulo).toBe('Home office'));
  });
});

// Pendentes 5.1 e 5.2 de 07/12/2026: recriar SÓ pelo Ctrl+Z, e o Ctrl+Y apaga de novo o que o Ctrl+Z recriou.
describe('useUsosDoAmbiente · só o histórico recria ou reapaga', () => {
  const montar = async () => {
    servico.listar.mockResolvedValue([HOME]);
    servico.excluir.mockResolvedValue(undefined);
    servico.restaurar.mockResolvedValue(HOME);
    const r = renderHook(({ ids, acao }: Props) => useUsosDoAmbiente('org_1', ids, acao), { initialProps: { ids: new Set(['u1']) as ReadonlySet<string> } as Props });
    await waitFor(() => expect(r.result.current.carregando).toBe(false));
    r.rerender({ ids: new Set(), acao: acao('EDITAR') });
    await act(async () => {
      await r.result.current.excluir('u1');
    });
    return r;
  };
  const espera = () => new Promise((r) => setTimeout(r, 20));

  it('colar um cômodo que tinha o uso excluído NÃO recria o uso (nem um Ctrl+Z de outra coisa depois)', async () => {
    const { result, rerender } = await montar();
    rerender({ ids: new Set(['u1']), acao: acao('EDITAR') }); // colou
    await espera();
    rerender({ ids: new Set(['u1']), acao: acao('DESFAZER') }); // desfez outra coisa; o colado continua
    await espera();
    expect(servico.restaurar).not.toHaveBeenCalled();
    expect(result.current.catalogo.resolver('ESCRITORIO', 'u1').excluido).toBe(true);
  });

  it('Ctrl+Y depois do Ctrl+Z apaga o uso de novo — e outro Ctrl+Z recria outra vez', async () => {
    const { result, rerender } = await montar();
    rerender({ ids: new Set(['u1']), acao: acao('DESFAZER') });
    await waitFor(() => expect(result.current.catalogo.resolver('ESCRITORIO', 'u1').opcao?.rotulo).toBe('Home office'));
    rerender({ ids: new Set(), acao: acao('REFAZER') });
    await waitFor(() => expect(servico.excluir).toHaveBeenCalledTimes(2));
    expect(servico.excluir).toHaveBeenLastCalledWith('u1');
    await waitFor(() => expect(result.current.catalogo.resolver('ESCRITORIO', 'u1').excluido).toBe(true));
    rerender({ ids: new Set(['u1']), acao: acao('DESFAZER') });
    await waitFor(() => expect(servico.restaurar).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.catalogo.resolver('ESCRITORIO', 'u1').opcao?.rotulo).toBe('Home office'));
  });

  // Pendente de 07/12/2026: o Ctrl+Z que só desfaz o "apagar o colado" não é o Ctrl+Z da exclusão do uso.
  it('colar, apagar o colado e Ctrl+Z: o colado volta, mas o uso NÃO é recriado', async () => {
    const { result, rerender } = await montar();
    rerender({ ids: new Set(['u1']), acao: acao('EDITAR') }); // colou
    rerender({ ids: new Set(), acao: acao('EDITAR') }); // apagou o colado
    rerender({ ids: new Set(['u1']), acao: acao('DESFAZER') }); // desfez o apagar: o colado volta
    await espera();
    expect(servico.restaurar).not.toHaveBeenCalled();
    expect(result.current.catalogo.resolver('ESCRITORIO', 'u1').excluido).toBe(true);
    // Mais dois Ctrl+Z (desfaz o colar, desfaz a exclusão): AGORA o desenho voltou a antes de o uso sumir.
    rerender({ ids: new Set(), acao: acao('DESFAZER') });
    rerender({ ids: new Set(['u1']), acao: acao('DESFAZER') });
    await waitFor(() => expect(servico.restaurar).toHaveBeenCalledTimes(1));
  });

  it('recarregar o desenho zera a conta: o Ctrl+Z da sessão nova não recria pelo passo da antiga', async () => {
    const { rerender } = await montar(); // sumiu no passo 1 do histórico antigo
    rerender({ ids: new Set(['u1']), acao: recarregar() }); // o servidor ainda tinha o desenho com o uso
    rerender({ ids: new Set(['u1']), acao: acao('EDITAR') });
    rerender({ ids: new Set(['u1']), acao: acao('DESFAZER') }); // passo 0 da geração nova, "antes" do 1 da antiga
    await espera();
    expect(servico.restaurar).not.toHaveBeenCalled();
  });

  it('depois do Ctrl+Z, reclassificar os cômodos à mão NÃO apaga o uso da organização', async () => {
    const { result, rerender } = await montar();
    rerender({ ids: new Set(['u1']), acao: acao('DESFAZER') });
    await waitFor(() => expect(servico.restaurar).toHaveBeenCalledTimes(1));
    rerender({ ids: new Set(), acao: acao('EDITAR') });
    await espera();
    rerender({ ids: new Set(), acao: acao('REFAZER') }); // refez outra coisa
    await espera();
    expect(servico.excluir).toHaveBeenCalledTimes(1);
    expect(result.current.catalogo.resolver('ESCRITORIO', 'u1').opcao?.rotulo).toBe('Home office');
  });
});

// Revisão de 07/12/2026: Ctrl+Y (ou edição) dado ANTES de o banco terminar de recriar o uso.
describe('useUsosDoAmbiente · Ctrl+Y antes de o Ctrl+Z terminar de recriar', () => {
  const montar = async () => {
    servico.listar.mockResolvedValue([HOME]);
    servico.excluir.mockResolvedValue(undefined);
    let terminar!: () => void;
    servico.restaurar.mockReturnValue(new Promise((r) => (terminar = () => r(HOME))));
    const r = renderHook(({ ids, acao }: Props) => useUsosDoAmbiente('org_1', ids, acao), { initialProps: { ids: new Set(['u1']) as ReadonlySet<string> } as Props });
    await waitFor(() => expect(r.result.current.carregando).toBe(false));
    r.rerender({ ids: new Set(), acao: acao('EDITAR') });
    await act(async () => {
      await r.result.current.excluir('u1');
    });
    r.rerender({ ids: new Set(['u1']), acao: acao('DESFAZER') });
    await waitFor(() => expect(servico.restaurar).toHaveBeenCalledTimes(1));
    return { ...r, terminar: () => act(async () => terminar()) };
  };

  it('o Ctrl+Y rápido apaga o uso de novo assim que a recriação termina', async () => {
    const { result, rerender, terminar } = await montar();
    rerender({ ids: new Set(), acao: acao('REFAZER') });
    await terminar();
    await waitFor(() => expect(servico.excluir).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.catalogo.resolver('ESCRITORIO', 'u1').excluido).toBe(true));
  });

  it('reclassificar à mão antes de a recriação terminar: nenhum Ctrl+Z/Ctrl+Y depois apaga o uso', async () => {
    const { result, rerender, terminar } = await montar();
    rerender({ ids: new Set(), acao: acao('EDITAR') }); // reclassificou à mão
    await terminar();
    rerender({ ids: new Set(['u1']), acao: acao('DESFAZER') });
    rerender({ ids: new Set(), acao: acao('REFAZER') });
    await new Promise((r) => setTimeout(r, 20));
    expect(servico.excluir).toHaveBeenCalledTimes(1);
    expect(result.current.catalogo.resolver('ESCRITORIO', 'u1').opcao?.rotulo).toBe('Home office');
  });
});
