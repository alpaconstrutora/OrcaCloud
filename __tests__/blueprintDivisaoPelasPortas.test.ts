/**
 * DIVISÃO DAS UNIDADES PELAS PORTAS (07/12/2026): *"Divisão automática das unidades pelas portas"*. Decisões do
 * usuário: a ÁREA COMUM ele marca na planta, com o app sugerindo (uso Circulação, corredor pela forma, nome ou uso com
 * corredor/hall/escada/elevador); o resto se agrupa pelas portas e passagens, e ele escolhe a unidade de cada grupo
 * num resumo antes de aplicar.
 */
import { describe, expect, it } from 'vitest';
import { applyCommand } from '../utils/blueprintKernel';
import { catalogoDeUsos, CATALOGO_PADRAO } from '../utils/blueprintUsosDaOrganizacao';
import { comandosDaDivisao, gruposPelasPortas, sugestaoDeAreaComum } from '../utils/blueprintDivisaoPelasPortas';
import { andarComDoisAptos } from './fixtures/andarComDoisAptos';

describe('sugestaoDeAreaComum', () => {
  it('corredor pelo nome; salas e dormitórios não', () => {
    const { m, levelId, id } = andarComDoisAptos();
    expect([...sugestaoDeAreaComum(m, levelId, CATALOGO_PADRAO)]).toEqual([id('Corredor')]);
  });
  it('uso criado pela organização com nome de área comum ("Elevador", base Outro) também é sugerido', () => {
    const { m: m0, levelId, id } = andarComDoisAptos();
    const etq = m0.labels.find((l) => l.uid === m0.spaces.find((s) => s.id === id('Dorm B'))!.labelUid)!;
    const m = applyCommand(m0, { type: 'SetSpaceLabelProps', labelId: etq.id, uso: 'OUTRO', usoDoCatalogo: 'el' }).model;
    const c = catalogoDeUsos([{ id: 'el', base: 'OUTRO', rotulo: 'Elevador', cor: '#ccc', padrao: false, oculto: false, ordem: 0 }]);
    expect(sugestaoDeAreaComum(m, levelId, c).has(id('Dorm B'))).toBe(true);
  });
});

// Revisão de 07/12/2026: a sugestão não pode levar cômodo do apartamento para a área comum.
describe('sugestaoDeAreaComum — o que NÃO é área comum', () => {
  it('circulação interna (só dá para cômodos do apartamento) não é sugerida', () => {
    const { m: m0, levelId, id } = andarComDoisAptos();
    const m = applyCommand(m0, { type: 'NameSpace', spaceId: id('Dorm A'), name: 'Circulação' }).model;
    const s = sugestaoDeAreaComum(m, levelId, CATALOGO_PADRAO);
    expect(s.has(m.spaces.find((x) => x.name === 'Circulação')!.id)).toBe(false);
    expect(s.has(id('Corredor'))).toBe(true);
  });
  it('corredor sem saída nem escada/elevador ao lado não é sugerido; com elevador ao lado, é', () => {
    const { m: m0, levelId, id } = andarComDoisAptos();
    const porta = m0.openings.find((o) => m0.walls.find((w) => w.id === o.wallId)!.a.x === 0 && m0.walls.find((w) => w.id === o.wallId)!.b.x === 0)!;
    const semRua = applyCommand(m0, { type: 'DeleteOpening', openingId: porta.id }).model;
    expect(sugestaoDeAreaComum(semRua, levelId, CATALOGO_PADRAO).has(id('Corredor'))).toBe(false);
    const comElevador = applyCommand(semRua, { type: 'NameSpace', spaceId: id('Sala B'), name: 'Elevador' }).model;
    const s = sugestaoDeAreaComum(comElevador, levelId, CATALOGO_PADRAO);
    expect(s.has(id('Sala B'))).toBe(true);
    expect(s.has(id('Corredor'))).toBe(true);
  });
  it('"Hall de entrada" e "Hall íntimo" são do apartamento', () => {
    const { m: m0, levelId, id } = andarComDoisAptos();
    const m = applyCommand(m0, { type: 'NameSpace', spaceId: id('Sala A'), name: 'Hall de entrada' }).model;
    expect(sugestaoDeAreaComum(m, levelId, CATALOGO_PADRAO).has(id('Sala A'))).toBe(false);
  });
  it('cômodo que já é de uma unidade não é sugerido (Aplicar tiraria a unidade dele)', () => {
    const { m: m0, levelId, id } = andarComDoisAptos();
    let m = applyCommand(m0, { type: 'AddUnidade', numero: '101' }).model;
    m = applyCommand(m, { type: 'SetUnidadeDoAmbiente', spaceId: id('Corredor'), unidadeId: m.unidades[0].id }).model;
    expect(sugestaoDeAreaComum(m, levelId, CATALOGO_PADRAO).has(id('Corredor'))).toBe(false);
  });
  it('a forma de corredor não vale para cômodo com uso (área de serviço comprida)', () => {
    const { m: m0, levelId, id } = andarComDoisAptos();
    const m1 = applyCommand(m0, { type: 'NameSpace', spaceId: id('Corredor'), name: 'Ambiente 9' }).model;
    const etq = m1.labels.find((l) => l.uid === m1.spaces.find((s) => s.id === id('Corredor'))!.labelUid)!;
    const m = applyCommand(m1, { type: 'SetSpaceLabelProps', labelId: etq.id, uso: 'AREA_DE_SERVICO' }).model;
    expect(sugestaoDeAreaComum(m, levelId, CATALOGO_PADRAO).has(id('Corredor'))).toBe(false);
  });
});

describe('gruposPelasPortas', () => {
  it('sem área comum, tudo se liga pelas portas: um grupo só', () => {
    const { m, levelId } = andarComDoisAptos();
    expect(gruposPelasPortas(m, levelId, new Set())).toHaveLength(1);
  });
  it('com o corredor de fora, dois apartamentos', () => {
    const { m, levelId, id } = andarComDoisAptos();
    const g = gruposPelasPortas(m, levelId, new Set([id('Corredor')]));
    expect(g.map((x) => [...x.spaceIds].sort())).toEqual([[id('Sala A'), id('Dorm A')].sort(), [id('Sala B'), id('Dorm B')].sort()]);
    expect(g[0].areaMm2).toBeGreaterThan(0);
  });
  it('grupo cujos cômodos já são de uma unidade sugere essa unidade', () => {
    const { m: m0, levelId, id } = andarComDoisAptos();
    let m = applyCommand(m0, { type: 'AddUnidade', numero: '101' }).model;
    m = applyCommand(m, { type: 'SetUnidadeDoAmbiente', spaceId: id('Sala A'), unidadeId: m.unidades[0].id }).model;
    const g = gruposPelasPortas(m, levelId, new Set([id('Corredor')]));
    expect(g.find((x) => x.spaceIds.includes(id('Sala A')))!.unidadeSugerida).toBe(m.unidades[0].id);
    expect(g.find((x) => x.spaceIds.includes(id('Sala B')))!.unidadeSugerida).toBeNull();
  });
});

describe('comandosDaDivisao', () => {
  it('unidade existente, nova (pelo id criado) e área comum; os marcados como comum saem de unidade', () => {
    const { m: m0, levelId, id } = andarComDoisAptos();
    const m = applyCommand(m0, { type: 'AddUnidade', numero: '101' }).model;
    const u101 = m.unidades[0].id;
    const g = gruposPelasPortas(m, levelId, new Set([id('Corredor')]));
    const cmds = comandosDaDivisao(m, g, [{ tipo: 'UNIDADE', unidadeId: u101 }, { tipo: 'NOVA', unidadeId: 'und_nova' }], new Set([id('Corredor')]));
    const para = (spaceId: string) => cmds.find((c) => c.type === 'SetUnidadeDoAmbiente' && c.spaceId === spaceId);
    expect(para(id('Sala A'))).toMatchObject({ unidadeId: u101, nome: 'Sala A' });
    expect(para(id('Dorm B'))).toMatchObject({ unidadeId: 'und_nova' });
    expect(para(id('Corredor'))).toBeUndefined(); // já está fora de unidade: nada a mudar
  });
});

describe('comandosDaDivisao — o nome da etiqueta criada', () => {
  it('cômodo sem nome recebe o rótulo da lista, não um número do modelo inteiro', () => {
    const { m, levelId, id } = andarComDoisAptos();
    const g = gruposPelasPortas(m, levelId, new Set([id('Corredor')]));
    const semNome = { ...m, spaces: m.spaces.map((s) => (s.id === id('Dorm B') ? { ...s, name: undefined, labelUid: undefined } : s)) } as typeof m;
    const cmds = comandosDaDivisao(semNome, g, [{ tipo: 'COMUM' }, { tipo: 'UNIDADE', unidadeId: 'u' }], new Set(), (spaceId) => (spaceId === id('Dorm B') ? 'Ambiente 7' : 'x'));
    expect(cmds.find((c) => c.type === 'SetUnidadeDoAmbiente' && c.spaceId === id('Dorm B'))).toMatchObject({ nome: 'Ambiente 7' });
  });
});
