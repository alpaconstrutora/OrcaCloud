/**
 * CAMADAS POR DISCIPLINA (04/10/2026) — a classificação peça → camada e as
 * operações do painel (olho, meio-tom, isolar, mostrar/ocultar todas,
 * contagem) e o filtro de conflitos.
 */
import { describe, expect, it } from 'vitest';
import { emptyModel, type BlueprintModel } from '../utils/blueprintKernel';
import {
  CAMADAS,
  ESTADOS_PADRAO,
  alternarAtenuacao,
  alternarVisibilidade,
  alvoIsolado,
  classificarPecas,
  comTerrenoAVista,
  conflitoVisivel,
  contagemDoGrupo,
  contagemPorCamada,
  definirTodas,
  estadoDaPertenca,
  estadoDoGrupo,
  estadoDoOverlay,
  estadosDasChavesAntigas,
  idsPorEstado,
  isolar,
  sanearEstados,
  type Pertenca,
} from '../utils/blueprintCamadasPorDisciplina';

/** Modelo com uma peça por coleção — só os campos que a classificação lê. */
function modelo(): BlueprintModel {
  const m = emptyModel() as unknown as Record<string, unknown[]>;
  const um = (k: string, extra: Record<string, unknown> = {}) => m[k].push({ id: k, levelId: 'L1', ...extra });
  for (const k of ['walls', 'spaces', 'labels', 'roofs', 'stairs', 'guardaCorpos', 'muros', 'rodapes', 'vagas', 'structures', 'boundaries', 'quadras', 'lotes', 'vias', 'areasPublicas', 'blocos', 'subRegioes', 'areasDeOperacao']) um(k);
  m.openings.push({ id: 'openings', wallId: 'walls' });
  m.componentes.push(
    { id: 'cama', levelId: 'L1', familia: 'MOBILIARIO' },
    { id: 'armario', levelId: 'L1', familia: 'ARMARIO' },
    { id: 'geladeira', levelId: 'L1', familia: 'EQUIPAMENTO' },
    { id: 'vaso', levelId: 'L1', familia: 'LOUCA' },
    { id: 'bancada', levelId: 'L1', familia: 'BANCADA' },
    { id: 'condensadora', levelId: 'L1', familia: 'CLIMATIZACAO' },
  );
  m.nucleos.push(
    { id: 'elevador', levelId: 'L1', tipo: 'ELEVADOR' },
    { id: 'shaftGeral', levelId: 'L1', tipo: 'SHAFT', disciplina: null },
    { id: 'shaftMec', levelId: 'L1', tipo: 'SHAFT', disciplina: 'MECANICA' },
  );
  m.quadros.push({ id: 'qdc', levelId: 'L1' });
  m.circuitos.push({ id: 'cLuz' }, { id: 'cTug' });
  m.terminais.push(
    { id: 'luz', levelId: 'L1', disciplina: 'ELETRICA', tipoEletrico: 'ILUMINACAO_TETO', circuitoId: 'cLuz' },
    { id: 'tug', levelId: 'L2', disciplina: 'ELETRICA', tipoEletrico: 'TUG', circuitoId: 'cTug' },
    { id: 'cp', levelId: 'L1', disciplina: 'ELETRICA', tipoEletrico: 'CAIXA_PASSAGEM' },
    { id: 'lavatorio', levelId: 'L1', disciplina: 'AGUA_FRIA' },
    { id: 'chuveiro', levelId: 'L1', disciplina: 'AGUA_QUENTE' },
    { id: 'ralo', levelId: 'L1', disciplina: 'ESGOTO' },
    { id: 'calha', levelId: 'L1', disciplina: 'PLUVIAL' },
    { id: 'hidrante', levelId: 'L1', disciplina: 'INCENDIO' },
    { id: 'difusor', levelId: 'L1', disciplina: 'MECANICA' },
  );
  m.trechos.push(
    { id: 'tronco', levelId: 'L1', disciplina: 'ELETRICA', circuitoIds: ['cLuz', 'cTug'] },
    { id: 'soLuz', levelId: 'L1', disciplina: 'ELETRICA', circuitoIds: ['cLuz'] },
    { id: 'soTug', levelId: 'L2', disciplina: 'ELETRICA', circuitoIds: ['cTug'] },
    { id: 'tuboAF', levelId: 'L1', disciplina: 'AGUA_FRIA' },
    { id: 'tuboESG', levelId: 'L2', disciplina: 'ESGOTO' },
    { id: 'tuboINC', levelId: 'L1', disciplina: 'INCENDIO' },
    { id: 'duto', levelId: 'L1', disciplina: 'MECANICA' },
  );
  // Referências — ficam sempre à vista, fora da classificação.
  m.levels.push({ id: 'L1' }, { id: 'L2' });
  m.sections.push({ id: 'corte' });
  m.eixos.push({ id: 'eixo' });
  m.anotacoes.push({ id: 'nota', levelId: 'L1' });
  return m as unknown as BlueprintModel;
}

describe('classificação peça → camada', () => {
  const c = classificarPecas(modelo());
  const casos: [string, Pertenca][] = [
    ['walls', 'CONSTRUCAO'],
    ['openings', 'CONSTRUCAO'],
    ['spaces', 'CONSTRUCAO'],
    ['labels', 'CONSTRUCAO'],
    ['roofs', 'CONSTRUCAO'],
    ['stairs', 'CONSTRUCAO'],
    ['guardaCorpos', 'CONSTRUCAO'],
    ['muros', 'CONSTRUCAO'],
    ['rodapes', 'CONSTRUCAO'],
    ['vagas', 'CONSTRUCAO'],
    ['cama', 'MOBILIARIO'],
    ['armario', 'MOBILIARIO'],
    ['geladeira', 'MOBILIARIO'],
    ['vaso', 'LOUCAS'],
    ['bancada', 'LOUCAS'],
    ['elevador', 'CONSTRUCAO'],
    ['shaftGeral', 'CONSTRUCAO'],
    ['structures', 'ESTRUTURA'],
    ['boundaries', 'TERRENO'],
    ['quadras', 'TERRENO'],
    ['lotes', 'TERRENO'],
    ['vias', 'TERRENO'],
    ['areasPublicas', 'TERRENO'],
    ['blocos', 'TERRENO'],
    ['subRegioes', 'TERRENO'],
    ['areasDeOperacao', 'INCENDIO'],
    ['luz', 'ELETRICA_ILUMINACAO'],
    ['soLuz', 'ELETRICA_ILUMINACAO'],
    ['tug', 'ELETRICA_FORCA'],
    ['soTug', 'ELETRICA_FORCA'],
    ['cp', 'ELETRICA_COMUM'],
    ['tronco', 'ELETRICA_COMUM'],
    ['qdc', 'ELETRICA_COMUM'],
    ['lavatorio', 'AGUA_FRIA'],
    ['tuboAF', 'AGUA_FRIA'],
    ['chuveiro', 'AGUA_QUENTE'],
    ['ralo', 'ESGOTO'],
    ['tuboESG', 'ESGOTO'],
    ['calha', 'PLUVIAL'],
    ['hidrante', 'INCENDIO'],
    ['tuboINC', 'INCENDIO'],
    ['difusor', 'MECANICA'],
    ['duto', 'MECANICA'],
    ['shaftMec', 'MECANICA'],
    ['condensadora', 'MECANICA'],
  ];
  it.each(casos)('%s → %s', (id, camada) => expect(c.get(id)).toBe(camada));

  it('referências (pavimento, corte, eixo, anotação) ficam fora — sempre à vista', () => {
    for (const id of ['L1', 'L2', 'corte', 'eixo', 'nota']) expect(c.has(id)).toBe(false);
  });

  it('PORTÃO: coleção nova do modelo precisa ser classificada ou declarada referência', () => {
    // Acrescentou uma coleção desenhável ao `emptyModel`? Classifique-a em
    // `classificarPecas` ou, se for referência, inclua-a aqui com o porquê.
    // `verticesDoTerreno` não tem id (nome de um ponto da divisa — some com ela).
    // `cameras` (F12): ponto de vista salvo, referência como o corte — não é peça de disciplina.
    // `ambientesDeclarados` (NBR 12721, 0.100.0): área digitada SEM geometria — não é desenhada, não tem camada.
    // `registrosDeLancamento` (0.105.0, plano 2026-10-24-relancar-quando-escolha-muda.md): METADADO — com que escolhas
    // cada motor lançou a rede de um quadro/pavimento; sem id nem geometria, não é desenhado e não tem camada.
    const REFERENCIAS = new Set(['levels', 'sections', 'eixos', 'restricoes', 'unidades', 'grupos', 'anotacoes', 'vistasDependentes', 'etapas', 'verticesDoTerreno', 'cameras', 'ambientesDeclarados', 'registrosDeLancamento']);
    const vazio = emptyModel() as unknown as Record<string, unknown>;
    const colecoes = Object.keys(vazio).filter((k) => Array.isArray(vazio[k]) && !REFERENCIAS.has(k));
    for (const k of colecoes) {
      const m = { ...vazio, [k]: [{ id: `x-${k}`, levelId: 'L1', disciplina: 'AGUA_FRIA', tipo: 'SHAFT' }] } as unknown as BlueprintModel;
      expect(classificarPecas(m).has(`x-${k}`), k).toBe(true);
    }
  });
});

describe('estado de cada peça', () => {
  it('o comum elétrico segue a subcamada MAIS visível', () => {
    const e = { ...ESTADOS_PADRAO, ELETRICA_ILUMINACAO: 'OCULTA' as const, ELETRICA_FORCA: 'ATENUADA' as const };
    expect(estadoDaPertenca('ELETRICA_COMUM', e)).toBe('ATENUADA');
    expect(estadoDaPertenca('ELETRICA_COMUM', { ...e, ELETRICA_FORCA: 'OCULTA' })).toBe('OCULTA');
  });

  it('idsPorEstado separa ocultos e atenuados; tudo visível = conjuntos vazios', () => {
    const c = classificarPecas(modelo());
    expect(idsPorEstado(c, ESTADOS_PADRAO)).toEqual({ ocultos: new Set(), atenuados: new Set() });
    const { ocultos, atenuados } = idsPorEstado(c, { ...ESTADOS_PADRAO, ESGOTO: 'OCULTA', ESTRUTURA: 'ATENUADA' });
    expect([...ocultos].sort()).toEqual(['ralo', 'tuboESG']);
    expect([...atenuados]).toEqual(['structures']);
  });

  it('esconder iluminação deixa quadro, caixa e tronco (como o recorte E5.1)', () => {
    const c = classificarPecas(modelo());
    const { ocultos } = idsPorEstado(c, { ...ESTADOS_PADRAO, ELETRICA_ILUMINACAO: 'OCULTA' });
    expect([...ocultos].sort()).toEqual(['luz', 'soLuz']);
  });
});

describe('grupos e overlays', () => {
  it('grupo com subcamadas discordantes é MISTO; overlay segue a mais visível', () => {
    const e = { ...ESTADOS_PADRAO, ESGOTO: 'OCULTA' as const };
    expect(estadoDoGrupo('HIDRAULICA', e)).toBe('MISTO');
    expect(estadoDoGrupo('HIDRAULICA', ESTADOS_PADRAO)).toBe('VISIVEL');
    expect(estadoDoOverlay('HIDRAULICA', e)).toBe('VISIVEL');
    expect(estadoDoOverlay('HIDRAULICA', { ...definirTodas('OCULTA'), PLUVIAL: 'ATENUADA' })).toBe('ATENUADA');
  });
});

describe('olho e meio-tom', () => {
  it('olho do grupo: misto/visível → tudo oculto; tudo oculto → tudo visível', () => {
    const misto = { ...ESTADOS_PADRAO, ESGOTO: 'OCULTA' as const };
    const oculto = alternarVisibilidade(misto, 'HIDRAULICA');
    expect(estadoDoGrupo('HIDRAULICA', oculto)).toBe('OCULTA');
    expect(oculto.CONSTRUCAO).toBe('VISIVEL');
    expect(estadoDoGrupo('HIDRAULICA', alternarVisibilidade(oculto, 'HIDRAULICA'))).toBe('VISIVEL');
  });

  it('olho da subcamada mexe só nela; atenuada + olho = oculta', () => {
    const e = alternarVisibilidade(ESTADOS_PADRAO, 'ESGOTO');
    expect(e.ESGOTO).toBe('OCULTA');
    expect(e.AGUA_FRIA).toBe('VISIVEL');
    expect(alternarVisibilidade({ ...ESTADOS_PADRAO, ESGOTO: 'ATENUADA' }, 'ESGOTO').ESGOTO).toBe('OCULTA');
  });

  it('meio-tom: liga e desliga; camada oculta volta à tela em meio-tom', () => {
    const a = alternarAtenuacao(ESTADOS_PADRAO, 'ESTRUTURA');
    expect(a.ESTRUTURA).toBe('ATENUADA');
    expect(alternarAtenuacao(a, 'ESTRUTURA').ESTRUTURA).toBe('VISIVEL');
    expect(alternarAtenuacao({ ...ESTADOS_PADRAO, ESTRUTURA: 'OCULTA' }, 'ESTRUTURA').ESTRUTURA).toBe('ATENUADA');
  });
});

describe('isolar', () => {
  it('só o alvo; com base atenuada a arquitetura fica em meio-tom', () => {
    const e = isolar('ESGOTO', { baseAtenuada: true });
    expect(CAMADAS.filter((c) => e[c] === 'VISIVEL')).toEqual(['ESGOTO']);
    // A base é o grupo inteiro, como antes do Mobiliário existir.
    expect([e.CONSTRUCAO, e.LOUCAS, e.MOBILIARIO]).toEqual(['ATENUADA', 'ATENUADA', 'ATENUADA']);
    expect(isolar('ESGOTO', { baseAtenuada: false }).CONSTRUCAO).toBe('OCULTA');
  });

  it('isolar a própria arquitetura a deixa visível — as três subcamadas', () => {
    const e = isolar('ARQUITETURA', { baseAtenuada: true });
    expect([e.CONSTRUCAO, e.LOUCAS, e.MOBILIARIO]).toEqual(['VISIVEL', 'VISIVEL', 'VISIVEL']);
  });

  it('isolar o Mobiliário: ele visível e a construção em meio-tom (base); o alvo é reconhecido', () => {
    const op = { baseAtenuada: true };
    const e = isolar('MOBILIARIO', op);
    expect(CAMADAS.filter((c) => e[c] === 'VISIVEL')).toEqual(['MOBILIARIO']);
    expect(e.CONSTRUCAO).toBe('ATENUADA');
    expect(alvoIsolado(e, op)).toBe('MOBILIARIO');
    expect(alvoIsolado(isolar('CONSTRUCAO', op), op)).toBe('CONSTRUCAO');
  });

  it('o olho da subcamada só mexe nela; o do grupo, nas três', () => {
    const soMoveis = alternarVisibilidade(ESTADOS_PADRAO, 'MOBILIARIO');
    expect([soMoveis.CONSTRUCAO, soMoveis.LOUCAS, soMoveis.MOBILIARIO]).toEqual(['VISIVEL', 'VISIVEL', 'OCULTA']);
    // 15/12/2026: *"como ocultar mobiliarios gerados na importacao?"* — louças e bancadas (e o aviso
    // "sem ponto" delas) somem sem levar as paredes junto.
    const soLoucas = alternarVisibilidade(ESTADOS_PADRAO, 'LOUCAS');
    expect([soLoucas.CONSTRUCAO, soLoucas.LOUCAS, soLoucas.MOBILIARIO]).toEqual(['VISIVEL', 'OCULTA', 'VISIVEL']);
    const grupo = alternarVisibilidade(ESTADOS_PADRAO, 'ARQUITETURA');
    expect([grupo.CONSTRUCAO, grupo.LOUCAS, grupo.MOBILIARIO]).toEqual(['OCULTA', 'OCULTA', 'OCULTA']);
  });

  it('isolar um grupo mostra todas as subcamadas dele', () => {
    const e = isolar('HIDRAULICA', { baseAtenuada: false });
    expect(CAMADAS.filter((c) => e[c] === 'VISIVEL')).toEqual(['AGUA_FRIA', 'AGUA_QUENTE', 'ESGOTO', 'PLUVIAL']);
  });

  it('alvoIsolado reconhece o isolamento (grupo e subcamada) e devolve null fora dele', () => {
    const op = { baseAtenuada: true };
    expect(alvoIsolado(isolar('INCENDIO', op), op)).toBe('INCENDIO');
    expect(alvoIsolado(isolar('ESGOTO', op), op)).toBe('ESGOTO');
    expect(alvoIsolado(isolar('ELETRICA', op), op)).toBe('ELETRICA');
    expect(alvoIsolado(ESTADOS_PADRAO, op)).toBeNull();
    expect(alvoIsolado({ ...ESTADOS_PADRAO, ESGOTO: 'OCULTA' }, op)).toBeNull();
  });
});

describe('contagem', () => {
  it('por pavimento; peça sem pavimento conta em todos; esquadria herda o da parede', () => {
    const m = modelo();
    const c = classificarPecas(m);
    const l1 = contagemPorCamada(m, c, ['L1']);
    expect(l1.ESGOTO).toBe(1); // ralo (o tubo é do L2)
    expect(l1.ELETRICA_FORCA).toBe(0); // tug e soTug no L2
    expect(l1.ELETRICA_COMUM).toBe(5); // cp + tronco + qdc + 2 circuitos (sem pavimento)
    expect(l1.CONSTRUCAO).toBe(12); // + o muro (0.104.0); a cama foi para o mobiliário, louça e bancada para Louças
    expect(l1.LOUCAS).toBe(2);
    expect(l1.MOBILIARIO).toBe(3);
    expect(contagemDoGrupo('ARQUITETURA', l1)).toBe(17);
    const tudo = contagemPorCamada(m, c, null);
    expect(tudo.ESGOTO).toBe(2);
    expect(contagemDoGrupo('ELETRICA', tudo)).toBe(9);
    expect(contagemDoGrupo('HIDRAULICA', tudo)).toBe(6);
  });
});

describe('persistência', () => {
  it('saneia lixo: chave desconhecida cai, valor inválido volta ao padrão', () => {
    expect(sanearEstados(null)).toEqual(ESTADOS_PADRAO);
    expect(sanearEstados([1, 2])).toEqual(ESTADOS_PADRAO);
    const e = sanearEstados({ ESGOTO: 'OCULTA', ESTRUTURA: 'talvez', GAS: 'OCULTA' });
    expect(e.ESGOTO).toBe('OCULTA');
    expect(e.ESTRUTURA).toBe('VISIVEL');
    expect('GAS' in e).toBe(false);
  });

  it('⚠️ estado gravado antes do Mobiliário (chave ARQUITETURA) vale para as duas subcamadas', () => {
    const e = sanearEstados({ ARQUITETURA: 'OCULTA', ESGOTO: 'ATENUADA' });
    expect([e.CONSTRUCAO, e.LOUCAS, e.MOBILIARIO, e.ESGOTO]).toEqual(['OCULTA', 'OCULTA', 'OCULTA', 'ATENUADA']);
    expect('ARQUITETURA' in e).toBe(false);
    // Sem a chave antiga, o Mobiliário que falta abre visível.
    expect(sanearEstados({ CONSTRUCAO: 'ATENUADA' }).MOBILIARIO).toBe('VISIVEL');
  });

  it('⚠️ estado gravado antes de Louças e bancadas: a camada nova segue a Construção (louça morava nela)', () => {
    expect(sanearEstados({ CONSTRUCAO: 'OCULTA' }).LOUCAS).toBe('OCULTA');
    expect(sanearEstados({ CONSTRUCAO: 'ATENUADA', MOBILIARIO: 'OCULTA' }).LOUCAS).toBe('ATENUADA');
    // Gravada, vale a dela; nada gravado, visível.
    expect(sanearEstados({ CONSTRUCAO: 'OCULTA', LOUCAS: 'VISIVEL' }).LOUCAS).toBe('VISIVEL');
    expect(sanearEstados({}).LOUCAS).toBe('VISIVEL');
  });

  it('as três chaves antigas do Exibir viram o estado inicial', () => {
    const e = estadosDasChavesAntigas({ iluminacao: false, forca: true, incendio: false });
    expect(e.ELETRICA_ILUMINACAO).toBe('OCULTA');
    expect(e.ELETRICA_FORCA).toBe('VISIVEL');
    expect(e.INCENDIO).toBe('OCULTA');
    expect(estadosDasChavesAntigas({})).toEqual(ESTADOS_PADRAO);
  });
});

describe('conflitos à vista', () => {
  const c = classificarPecas(modelo());
  it('estrutura × esgoto: aparece com os dois à vista (atenuado conta), some com um oculto', () => {
    expect(conflitoVisivel(['tuboESG', 'structures'], c, ESTADOS_PADRAO)).toBe(true);
    expect(conflitoVisivel(['tuboESG', 'structures'], c, { ...ESTADOS_PADRAO, ESTRUTURA: 'ATENUADA' })).toBe(true);
    expect(conflitoVisivel(['tuboESG', 'structures'], c, { ...ESTADOS_PADRAO, ESGOTO: 'OCULTA' })).toBe(false);
  });
  it('lado não classificado conta como visível', () => {
    expect(conflitoVisivel(['tuboESG', 'inexistente'], c, ESTADOS_PADRAO)).toBe(true);
  });
});

describe('massa com a camada Terreno oculta (27/10/2026)', () => {
  // "cliquei em aplicar neste estudo porém não aparece na planta e nem no 3d": o navegador guardava a Terreno
  // OCULTA (resto de um Isolar) e os blocos de massa moram nela — o dado estava certo e a tela, vazia.
  it('liga a Terreno quando está oculta, sem mexer nas outras', () => {
    const isolado = { ...ESTADOS_PADRAO, TERRENO: 'OCULTA' as const, ESTRUTURA: 'OCULTA' as const };
    expect(comTerrenoAVista(isolado)).toEqual({ ...isolado, TERRENO: 'VISIVEL' });
  });
  it('nada a fazer quando a Terreno já aparece (visível ou em meio-tom)', () => {
    expect(comTerrenoAVista(ESTADOS_PADRAO)).toBeNull();
    expect(comTerrenoAVista({ ...ESTADOS_PADRAO, TERRENO: 'ATENUADA' })).toBeNull();
  });
});
