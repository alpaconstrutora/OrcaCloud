/**
 * O CATÁLOGO DE USOS DA ORGANIZAÇÃO (06/12/2026) resolvido para a tela: os 13 usos do kernel com o que a
 * organização sobrescreveu (rótulo, cor, escondido), depois os usos que ela criou ("Home office" sobre
 * Escritório). A etiqueta guarda o uso de base e, quando é um criado, o id dele (`usoDoCatalogo`).
 */
import { describe, expect, it } from 'vitest';
import { USOS_DO_AMBIENTE } from '../utils/blueprintKernel';
import { FICHA_DO_USO } from '../utils/blueprintPrograma';
import { COR_DO_USO } from '../utils/blueprintAmbientesEmLote';
import { catalogoDeUsos, opcaoDoUsoDoAmbiente, type UsoDaOrganizacao } from '../utils/blueprintUsosDaOrganizacao';

const linha = (o: Partial<UsoDaOrganizacao> & Pick<UsoDaOrganizacao, 'id' | 'base' | 'rotulo'>): UsoDaOrganizacao => ({
  cor: '#abcdef',
  padrao: false,
  oculto: false,
  ordem: 0,
  ...o,
});

describe('catalogoDeUsos', () => {
  it('sem linhas no cadastro, são os 13 do kernel com o rótulo e a cor de sempre', () => {
    const c = catalogoDeUsos([]);
    expect(c.opcoes.map((o) => o.uso)).toEqual([...USOS_DO_AMBIENTE]);
    for (const o of c.opcoes) {
      expect(o).toMatchObject({ chave: o.uso, usoDoCatalogo: null, rotulo: FICHA_DO_USO[o.uso].rotulo, cor: COR_DO_USO[o.uso], criado: false, oculto: false });
    }
    expect(c.visiveis).toHaveLength(13);
  });

  it('a linha padrão sobrescreve rótulo e cor do uso dela, sem virar opção a mais', () => {
    const c = catalogoDeUsos([linha({ id: 'p1', base: 'ESCRITORIO', rotulo: 'Home office', cor: '#123456', padrao: true })]);
    expect(c.opcoes).toHaveLength(13);
    expect(c.opcoes.find((o) => o.uso === 'ESCRITORIO')).toMatchObject({ chave: 'ESCRITORIO', usoDoCatalogo: null, rotulo: 'Home office', cor: '#123456', linhaId: 'p1' });
  });

  it('os criados vêm depois dos 13, pela ordem e depois pelo rótulo', () => {
    const c = catalogoDeUsos([
      linha({ id: 'b', base: 'SALA', rotulo: 'Sala de TV', ordem: 1 }),
      linha({ id: 'a', base: 'ESCRITORIO', rotulo: 'Estúdio', ordem: 1 }),
      linha({ id: 'c', base: 'OUTRO', rotulo: 'Academia', ordem: 0 }),
    ]);
    expect(c.opcoes.slice(13).map((o) => o.rotulo)).toEqual(['Academia', 'Estúdio', 'Sala de TV']);
    expect(c.opcoes[14]).toMatchObject({ chave: 'a', uso: 'ESCRITORIO', usoDoCatalogo: 'a', criado: true, linhaId: 'a' });
  });

  it('cópia unida (18/12/2026): o id antigo guardado no desenho resolve para a linha que ficou', () => {
    const c = catalogoDeUsos([linha({ id: 'el', base: 'OUTRO', rotulo: 'Elevador', idsUnidos: ['el-alpa'] })]);
    expect(c.opcoes.filter((o) => o.criado)).toHaveLength(1);
    expect(c.resolver('OUTRO', 'el-alpa')).toEqual({ opcao: expect.objectContaining({ chave: 'el' }), excluido: false });
  });

  it('escondido sai dos visíveis (botões e seletor) mas continua nas opções', () => {
    const c = catalogoDeUsos([linha({ id: 'p', base: 'GARAGEM', rotulo: 'Garagem', padrao: true, oculto: true }), linha({ id: 'x', base: 'SALA', rotulo: 'Sala de TV', oculto: true })]);
    expect(c.visiveis.map((o) => o.chave)).not.toContain('GARAGEM');
    expect(c.visiveis.map((o) => o.chave)).not.toContain('x');
    expect(c.opcoes.map((o) => o.chave)).toEqual(expect.arrayContaining(['GARAGEM', 'x']));
  });

  it('resolver: padrão, criado, excluído e a classificar', () => {
    const c = catalogoDeUsos([linha({ id: 'p1', base: 'ESCRITORIO', rotulo: 'Escritório da casa', padrao: true }), linha({ id: 'x', base: 'ESCRITORIO', rotulo: 'Home office' })]);
    expect(c.resolver('SALA', null)).toMatchObject({ excluido: false, opcao: { rotulo: 'Sala' } });
    expect(c.resolver('ESCRITORIO', null)).toMatchObject({ excluido: false, opcao: { rotulo: 'Escritório da casa' } });
    expect(c.resolver('ESCRITORIO', 'x')).toMatchObject({ excluido: false, opcao: { rotulo: 'Home office', chave: 'x' } });
    expect(c.resolver('ESCRITORIO', 'apagado')).toEqual({ excluido: true, opcao: null });
    expect(c.resolver(null, null)).toEqual({ excluido: false, opcao: null });
  });
});

describe('catálogo incompleto (carregando ou leitura com erro) — revisão de 06/12/2026', () => {
  it('id desconhecido cai no uso de BASE, sem acusar "uso excluído"', () => {
    const r = catalogoDeUsos([], { completo: false }).resolver('ESCRITORIO', 'X1');
    expect(r.excluido).toBe(false);
    expect(r.opcao?.chave).toBe('ESCRITORIO');
  });
  it('com o catálogo completo, o id desconhecido é excluído', () => {
    expect(catalogoDeUsos([]).resolver('ESCRITORIO', 'X1')).toEqual({ opcao: null, excluido: true });
  });
});

/**
 * O USO QUE OS PAINÉIS MOSTRAM (07/12/2026): climatização, mobiliário, grafo, conferência do programa e a cor "Uso"
 * da Vista mostravam o rótulo do kernel ("Escritório") mesmo com o uso renomeado ou criado. O uso que vale para a
 * disciplina pode vir da etiqueta OU do nome do ambiente; o id do catálogo só vale quando o uso é o da etiqueta.
 */
describe('opcaoDoUsoDoAmbiente', () => {
  const c = catalogoDeUsos([linha({ id: 'p1', base: 'ESCRITORIO', rotulo: 'Home office', cor: '#111111', padrao: true }), linha({ id: 'el', base: 'OUTRO', rotulo: 'Elevador', cor: '#222222' })]);

  it('uso padrão renomeado sai com o nome e a cor dela', () => {
    expect(opcaoDoUsoDoAmbiente(c, 'ESCRITORIO', null)).toMatchObject({ rotulo: 'Home office', cor: '#111111' });
  });
  it('uso criado: vem da etiqueta (base + id do catálogo)', () => {
    expect(opcaoDoUsoDoAmbiente(c, 'OUTRO', { uso: 'OUTRO', usoDoCatalogo: 'el' })).toMatchObject({ rotulo: 'Elevador', cor: '#222222' });
  });
  it('uso que veio do NOME (diferente do da etiqueta) ignora o id do catálogo da etiqueta', () => {
    expect(opcaoDoUsoDoAmbiente(c, 'SALA', { uso: 'OUTRO', usoDoCatalogo: 'el' })?.rotulo).toBe('Sala');
  });
  it('uso criado que foi excluído: mostra a base, que é o que a disciplina segue', () => {
    expect(opcaoDoUsoDoAmbiente(c, 'ESCRITORIO', { uso: 'ESCRITORIO', usoDoCatalogo: 'apagado' })?.rotulo).toBe('Home office');
  });
  it('sem uso, nada', () => {
    expect(opcaoDoUsoDoAmbiente(c, null, { uso: null })).toBeNull();
  });
});
