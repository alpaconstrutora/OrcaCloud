/**
 * Filtros e templates de vista (19/09/2026, E8.2): paletas por ambiente /
 * tipo / unidade / uso / pavimento com legenda do recorte; configuração de
 * vista (sanitização do JSONB, diff, igualdade, templates de fábrica,
 * validação do nome). Nada aqui toca no modelo nem no hash.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, snapshotHash, type Command } from '../utils/blueprintKernel';
import { corDoAmbiente } from '../utils/blueprintCoresAmbiente';
import { COR_SEM_TORRE, coresDaVista, PALETA_CICLICA, PALETA_DO_TIPO_DE_AMBIENTE } from '../utils/blueprintPaletas';
import { COR_DO_USO } from '../utils/blueprintAmbientesEmLote';
import { catalogoDeUsos } from '../utils/blueprintUsosDaOrganizacao';
import { CONFIGURACAO_PADRAO, configuracaoDaColuna, diferencas, mesmaConfiguracao, TEMPLATES_DE_FABRICA, validarTemplate } from '../utils/blueprintTemplatesDeVista';

function casa() {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  m = applyCommand(m, { type: 'AddLevel', name: 'Superior', elevationMm: 2800, defaultHeightMm: 2800 }).model;
  const [t, sup] = m.levels.map((l) => l.id);
  const w = (lv: string, ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: lv, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  // Térreo: dois ambientes lado a lado; Superior: um.
  m = applyBatch(m, [w(t, 0, 0, 8000, 0), w(t, 8000, 0, 8000, 3000), w(t, 8000, 3000, 0, 3000), w(t, 0, 3000, 0, 0), w(t, 4000, 0, 4000, 3000), w(sup, 0, 0, 4000, 0), w(sup, 4000, 0, 4000, 3000), w(sup, 4000, 3000, 0, 3000), w(sup, 0, 3000, 0, 0)]).model;
  const [a, b] = m.spaces.filter((s) => s.levelId === t).sort((p, q) => p.ring[0].x - q.ring[0].x);
  const c = m.spaces.find((s) => s.levelId === sup)!;
  m = applyBatch(m, [
    { type: 'NameSpace', spaceId: a.id, name: 'Banheiro', tipoDeAmbiente: 'BANHEIRO' },
    { type: 'NameSpace', spaceId: b.id, name: 'Sala de estar', tipoDeAmbiente: 'SALA_DORMITORIO' },
    { type: 'NameSpace', spaceId: c.id, name: 'Dormitório 1', tipoDeAmbiente: 'SALA_DORMITORIO' },
    { type: 'AddUnidade', numero: '101' },
  ]).model;
  const und = m.unidades[0].id;
  m = applyBatch(m, [
    { type: 'SetUnidadeDoAmbiente', spaceId: m.spaces.find((s) => s.name === 'Banheiro')!.id, unidadeId: und, nome: 'Banheiro' },
    { type: 'SetUnidadeDoAmbiente', spaceId: m.spaces.find((s) => s.name === 'Sala de estar')!.id, unidadeId: und, nome: 'Sala de estar' },
  ]).model;
  return { m, t, sup };
}

describe('paletas e templates de vista (E8.2)', () => {
  it('colorir por: NENHUM vazio; AMBIENTE reusa a cor por nome; TIPO pela classe NBR 5410; UNIDADE pela unidade (área comum à parte); USO pelo programa; PAVIMENTO por índice — legenda conta só o recorte', () => {
    const { m, t, sup } = casa();
    const nome = (n: string) => m.spaces.find((s) => s.name === n)!;
    expect(coresDaVista(m, 'NENHUM').porAmbiente.size).toBe(0);
    const amb = coresDaVista(m, 'AMBIENTE', t);
    expect(amb.porAmbiente.get(nome('Banheiro').id)).toBe(corDoAmbiente(nome('Banheiro')));
    expect(amb.legenda).toEqual([]); // uma linha por ambiente não é legenda
    const tipo = coresDaVista(m, 'TIPO_DE_AMBIENTE', t);
    expect(tipo.porAmbiente.get(nome('Banheiro').id)).toBe(PALETA_DO_TIPO_DE_AMBIENTE.BANHEIRO);
    expect(tipo.porAmbiente.get(nome('Dormitório 1').id)).toBe(PALETA_DO_TIPO_DE_AMBIENTE.SALA_DORMITORIO); // colorido mesmo fora do recorte
    expect(tipo.legenda.map((l) => [l.rotulo, l.quantidade])).toEqual([['Banheiro', 1], ['Sala / dormitório', 1]]); // só o térreo conta
    expect(coresDaVista(m, 'TIPO_DE_AMBIENTE').legenda.map((l) => [l.rotulo, l.quantidade])).toEqual([['Banheiro', 1], ['Sala / dormitório', 2]]);
    const und = coresDaVista(m, 'UNIDADE');
    expect(und.porAmbiente.get(nome('Banheiro').id)).toBe(und.porAmbiente.get(nome('Sala de estar').id));
    expect(und.porAmbiente.get(nome('Dormitório 1').id)).not.toBe(und.porAmbiente.get(nome('Banheiro').id));
    expect(und.legenda.map((l) => l.rotulo).sort()).toEqual(['Un. 101', 'Área comum / sem unidade'].sort());
    const uso = coresDaVista(m, 'USO');
    // 07/12/2026: a cor do uso é a MESMA da tela Ambientes (o catálogo; sem nada da organização, a cor padrão).
    expect(uso.porAmbiente.get(nome('Sala de estar').id)).toBe(COR_DO_USO.SALA);
    expect(uso.legenda.map((l) => l.rotulo).sort()).toEqual(['Banheiro', 'Dormitório', 'Sala'].sort());
    const pav = coresDaVista(m, 'PAVIMENTO');
    expect(pav.porAmbiente.get(nome('Banheiro').id)).toBe(pav.porAmbiente.get(nome('Sala de estar').id));
    expect(pav.legenda.map((l) => [l.rotulo, l.quantidade])).toEqual([['Superior', 1], ['Térreo', 2]]);
    expect(coresDaVista(m, 'PAVIMENTO', sup).legenda.map((l) => l.rotulo)).toEqual(['Superior']);
    // A paleta não toca no desenho.
    expect(snapshotHash(m)).toBe(snapshotHash(casa().m));
  });

  it('configuração de vista: JSONB estranho volta ao padrão chave a chave; diff lista o que muda; templates de fábrica são válidos e distintos; nome repetido é recusado', () => {
    const lida = configuracaoDaColuna({ planta: { medidas: true, lixo: 1, grade: 'sim' }, modoDeCor: 'ROXO', vista3d: { arestas: false }, estilo3d: 'TRANSPARENTE' });
    expect(lida.planta.medidas).toBe(true);
    expect(lida.planta.grade).toBe(CONFIGURACAO_PADRAO.planta.grade); // 'sim' não é booleano
    expect((lida.planta as unknown as Record<string, unknown>).lixo).toBeUndefined();
    expect(lida.modoDeCor).toBe('NENHUM');
    expect(lida.vista3d.arestas).toBe(false);
    expect(lida.estilo3d).toBe('TRANSPARENTE');
    expect(lida.estiloPlanta).toBe('TECNICA'); // ausente (template anterior à E8.4) → técnica
    expect(configuracaoDaColuna({ estiloPlanta: 'HUMANIZADA' }).estiloPlanta).toBe('HUMANIZADA');
    expect(configuracaoDaColuna({ estiloPlanta: 'AQUARELA' }).estiloPlanta).toBe('TECNICA');
    expect(diferencas(CONFIGURACAO_PADRAO, configuracaoDaColuna({ estiloPlanta: 'HUMANIZADA' }))).toEqual(['Planta: Humanizada']);
    expect(configuracaoDaColuna(null)).toEqual(CONFIGURACAO_PADRAO);
    expect(diferencas(CONFIGURACAO_PADRAO, lida)).toEqual(['Medidas das paredes: ligar', 'Arestas (3D): desligar', 'Estilo 3D: Transparente']);
    expect(mesmaConfiguracao(CONFIGURACAO_PADRAO, configuracaoDaColuna({}))).toBe(true);
    expect(TEMPLATES_DE_FABRICA).toHaveLength(5); // + Humanizada (venda), E8.4
    for (const tpl of TEMPLATES_DE_FABRICA) expect(configuracaoDaColuna(tpl.config)).toEqual(tpl.config); // já sanitizado
    const assinaturas = TEMPLATES_DE_FABRICA.map((tpl) => JSON.stringify(tpl.config));
    expect(new Set(assinaturas).size).toBe(5);
    expect(TEMPLATES_DE_FABRICA.find((t) => t.id === 'fab:humanizada')?.config.estiloPlanta).toBe('HUMANIZADA');
    expect(validarTemplate('', [])).toEqual(['nome é obrigatório']);
    expect(validarTemplate('Apresentação', TEMPLATES_DE_FABRICA)).toEqual(['já existe um template chamado "Apresentação"']);
    expect(validarTemplate('Minha vista', TEMPLATES_DE_FABRICA)).toEqual([]);
  });
});

/**
 * A COR "USO" DA VISTA COM OS USOS DA ORGANIZAÇÃO (07/12/2026): mostrava o rótulo e a cor do kernel mesmo com o uso
 * renomeado ou criado. Agora: o uso classificado na etiqueta (com o do catálogo), senão o do nome.
 */
describe('cor "Uso" da Vista pelo catálogo da organização', () => {
  const catalogo = catalogoDeUsos([
    { id: 'p', base: 'SALA', rotulo: 'Living', cor: '#123456', padrao: true, oculto: false, ordem: 0 },
    { id: 'el', base: 'OUTRO', rotulo: 'Elevador', cor: '#654321', padrao: false, oculto: false, ordem: 0 },
  ]);

  it('uso padrão renomeado: rótulo e cor da organização', () => {
    const { m } = casa();
    const sala = m.spaces.find((s) => s.name === 'Sala de estar')!;
    const r = coresDaVista(m, 'USO', null, catalogo);
    expect(r.porAmbiente.get(sala.id)).toBe('#123456');
    expect(r.legenda.map((l) => l.rotulo)).toContain('Living');
  });

  it('uso criado gravado na etiqueta vence o nome do ambiente', () => {
    const { m: m0 } = casa();
    const banheiro = m0.spaces.find((s) => s.name === 'Banheiro')!;
    const etiqueta = m0.labels.find((l) => l.uid === banheiro.labelUid)!;
    const m = applyCommand(m0, { type: 'SetSpaceLabelProps', labelId: etiqueta.id, uso: 'OUTRO', usoDoCatalogo: 'el' }).model;
    const r = coresDaVista(m, 'USO', null, catalogo);
    expect(r.porAmbiente.get(banheiro.id)).toBe('#654321');
    expect(r.legenda.map((l) => l.rotulo)).toContain('Elevador');
    expect(r.legenda.map((l) => l.rotulo)).not.toContain('Banheiro');
  });
});

describe('colorir por TORRE (17/12/2026) — torres coladas numa planta só', () => {
  const lista = [
    { id: 'A', nome: 'Torre A' },
    { id: 'B', nome: 'Torre B' },
  ];
  it('uma cor por torre, na ordem do cadastro; ambiente sem torre em cinza neutro, por último na legenda', () => {
    const { m, t } = casa();
    const id = (nome: string) => m.spaces.find((s) => s.name === nome)!.id;
    const torreDe = (spaceId: string) => (spaceId === id('Banheiro') ? 'A' : spaceId === id('Sala de estar') ? 'B' : null);
    const todos = coresDaVista(m, 'TORRE', null, undefined, { lista, torreDe });
    expect(todos.porAmbiente.get(id('Banheiro'))).toBe(PALETA_CICLICA[0]);
    expect(todos.porAmbiente.get(id('Sala de estar'))).toBe(PALETA_CICLICA[1]);
    expect(todos.porAmbiente.get(id('Dormitório 1'))).toBe(COR_SEM_TORRE);
    expect(todos.legenda.map((l) => [l.rotulo, l.quantidade])).toEqual([
      ['Torre A', 1],
      ['Torre B', 1],
      ['Sem torre (área comum)', 1],
    ]);
    // O recorte do pavimento: só o que está nele.
    expect(coresDaVista(m, 'TORRE', t, undefined, { lista, torreDe }).legenda.map((l) => l.rotulo)).toEqual(['Torre A', 'Torre B']);
  });

  it('sem Empreendimento de 2+ torres: tudo neutro, e a legenda diz por quê', () => {
    const { m } = casa();
    const r = coresDaVista(m, 'TORRE', null, undefined, null);
    expect(new Set(r.porAmbiente.values())).toEqual(new Set([COR_SEM_TORRE]));
    expect(r.legenda.map((l) => l.rotulo)).toEqual(['Sem torre (sem Empreendimento de 2+ torres)']);
  });
});
