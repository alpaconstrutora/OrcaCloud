/**
 * A PLANTA DA PLANTA NO ESPELHO (P0, 11/12/2026 — docs/planos/2026-12-11-planta-inteligente-no-espelho.md): o modelo
 * só da unidade, os três estilos sem carimbo, a caixa da imagem, os pinos dos cômodos e os polígonos das unidades
 * em fração da imagem.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { DesenhistaDeProva, desenharPlanta } from '../utils/blueprintExport';
import {
  DENOMINADOR_DA_PLANTA,
  ESTILOS_DA_PLANTA,
  PX_POR_MM_DA_PLANTA,
  desenharNaCaixa,
  modeloDaUnidade,
  modeloDoPavimentoDeVenda,
  nomesDeVenda,
  pinosDosComodos,
  pinosNaHumanizadaExterna,
  planejarDesenho,
  pontoDaImagemNoDesenho,
  pontoDoDesenhoNaImagem,
  planejarOsTresEstilos,
  tamanhoDaImagem,
  unidadesNoPavimento,
  type DesenhoDaPlanta,
  type EstiloDaPlanta,
} from '../utils/espelhoPlantaDaPlanta';

/** Dois apartamentos lado a lado (6 × 6 m) sobre um hall comum (12 × 2 m); 101 tem sala e quarto. */
function predio(tipologia101: string | null = 'Tipo A'): { m: BlueprintModel; u101: string; u102: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number, e: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: e, heightMm: 2800 });
  m = applyBatch(m, [
    w(0, 0, 12000, 0, 200),
    w(12000, 0, 12000, 8000, 200),
    w(12000, 8000, 0, 8000, 200),
    w(0, 8000, 0, 0, 200),
    w(6000, 0, 6000, 6000, 150),
    w(0, 6000, 12000, 6000, 150),
    w(0, 3000, 6000, 3000, 120),
  ]).model;
  const achar = (x: number, y: number) =>
    m.spaces.find((s) => {
      const xs = s.ring.map((p) => p.x);
      const ys = s.ring.map((p) => p.y);
      return x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys);
    })!.id;
  m = applyBatch(m, [
    { type: 'NameSpace', spaceId: achar(1000, 1000), name: 'Sala' },
    { type: 'NameSpace', spaceId: achar(1000, 4000), name: 'Quarto' },
    { type: 'NameSpace', spaceId: achar(11000, 1000), name: 'Sala 102' },
    { type: 'NameSpace', spaceId: achar(6000, 7000), name: 'Hall' },
  ]).model;
  const etiqueta = (nome: string) => m.labels.find((l) => l.name === nome)!.id;
  m = applyCommand(m, { type: 'AddUnidade', numero: '101', ...(tipologia101 ? { tipologia: tipologia101 } : {}), labelIds: [etiqueta('Sala'), etiqueta('Quarto')] }).model;
  m = applyCommand(m, { type: 'AddUnidade', numero: '102', tipologia: 'Tipo B', labelIds: [etiqueta('Sala 102')] }).model;
  return { m, u101: m.unidades.find((u) => u.numero === '101')!.id, u102: m.unidades.find((u) => u.numero === '102')!.id };
}

const unidade = (m: BlueprintModel, id: string) => {
  const r = modeloDaUnidade(m, id, { mobiliarSugerido: false });
  if (!r.ok) throw new Error(r.motivo);
  return r.unidade;
};
const desenho = (m: BlueprintModel, estilo: EstiloDaPlanta = 'HUMANIZADA'): DesenhoDaPlanta => {
  const d = planejarDesenho(m, estilo);
  if (!d) throw new Error('nada a desenhar');
  return d;
};
const prova = (d: DesenhoDaPlanta) => {
  const p = new DesenhistaDeProva();
  desenharNaCaixa(p, d);
  return p;
};
/** Os textos de cota (a cor do texto de cota é #333333). */
const cotas = (p: DesenhistaDeProva) => p.chamadas.filter((c) => c.tipo === 'texto' && c.args[4] === '#333333');

describe('modeloDaUnidade — só a unidade', () => {
  it('leva as paredes que cercam e dividem a unidade, os cômodos dela e nada do vizinho nem do hall', () => {
    const { m, u101 } = predio();
    const u = unidade(m, u101);
    expect(u.ambientes.map((s) => s.name).sort()).toEqual(['Quarto', 'Sala']);
    expect(u.modelo.spaces).toHaveLength(2);
    // A parede do meio do 102 (x = 12000) não cerca o 101.
    expect(u.modelo.walls.some((w) => w.a.x === 12000 && w.b.x === 12000)).toBe(false);
    expect(u.modelo.walls.some((w) => w.a.y === 3000 && w.b.y === 3000)).toBe(true);
    expect(u.modelo.eixos).toEqual([]);
    expect(u.modelo.levels).toHaveLength(1);
  });

  it('a fachada que atravessa o prédio é aparada junto da unidade, e o vão de fora sai junto', () => {
    const { m, u101 } = predio();
    const t = m.levels[0].id;
    // Uma janela na fachada de baixo, no trecho do 102 (x 8000–9200): não é da 101.
    const fachada = m.walls.find((w) => w.a.y === 0 && w.b.y === 0)!;
    const comJanela = applyCommand(m, { type: 'AddOpening', wallId: fachada.id, kind: 'window', offsetMm: 8000, widthMm: 1200, heightMm: 1200, sillMm: 1000 } as Command).model;
    const u = unidade(comJanela, u101);
    const naFachada = u.modelo.walls.filter((w) => w.levelId === t && Math.abs(w.a.y) < 1 && Math.abs(w.b.y) < 1);
    expect(naFachada.length).toBeGreaterThan(0);
    for (const w of naFachada) expect(Math.max(w.a.x, w.b.x)).toBeLessThanOrEqual(6000 + 300 + 1);
    expect(u.modelo.openings.some((o) => o.kind === 'window')).toBe(false);
    // O estudo não muda.
    expect(comJanela.walls.find((w) => w.id === fachada.id)!.b.x).toBe(12000);
  });

  it('recusa com o motivo do corte: sem tipologia não há planta da tipologia', () => {
    const { m, u101 } = predio(null);
    const r = modeloDaUnidade(m, u101);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/não tem tipologia/);
  });

  it('unidade sem móvel recebe o kit sugerido numa cópia; o estudo não muda', () => {
    const { m, u101 } = predio();
    const antes = (m.componentes ?? []).length;
    const r = modeloDaUnidade(m, u101);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.unidade.moveisSugeridos).toBeGreaterThan(0);
      expect(r.unidade.modelo.componentes.length).toBe(r.unidade.moveisSugeridos);
    }
    expect((m.componentes ?? []).length).toBe(antes);
  });
});

describe('nomesDeVenda — quem compra não lê "Ambiente 73"', () => {
  const s = (id: string, name: string | undefined, labelUid: string) => ({ id, name, labelUid, levelId: 'L', ring: [], holes: [], areaMm2: 0, perimeterMm: 0 }) as never;
  const usos: Record<string, string> = { e1: 'DORMITORIO', e2: 'DORMITORIO', e3: 'BANHEIRO', e4: 'OUTRO', e5: 'SALA', e6: 'DORMITORIO' };
  const etiqueta = (uid: string | undefined) => (uid ? ({ uso: usos[uid] } as never) : undefined);

  it('genérico vira o uso, repetido ganha número; nome dado fica; Outro genérico fica sem nome', () => {
    const nomes = nomesDeVenda([s('a', 'Ambiente 73', 'e1'), s('b', 'Ambiente', 'e2'), s('c', 'Ambiente 65', 'e3'), s('d', 'Ambiente 9', 'e4'), s('e', 'Living integrado', 'e5'), s('f', undefined, 'e6')], etiqueta);
    expect(nomes.get('a')).toBe('Dormitório 1');
    expect(nomes.get('b')).toBe('Dormitório 2');
    expect(nomes.get('f')).toBe('Dormitório 3');
    expect(nomes.get('c')).toBe('Banheiro');
    expect(nomes.get('d')).toBe('');
    expect(nomes.get('e')).toBe('Living integrado');
  });

  it('o rótulo da organização vence o do app', () => {
    const nomes = nomesDeVenda([s('a', 'Ambiente 1', 'e3')], etiqueta, () => 'WC social');
    expect(nomes.get('a')).toBe('WC social');
  });
});

describe('planejarDesenho — os três estilos, sem carimbo, na caixa', () => {
  it('nenhum estilo leva carimbo; a mesma planta de prancha levaria', () => {
    const { m, u101 } = predio();
    for (const estilo of ESTILOS_DA_PLANTA) {
      const textos = prova(desenho(unidade(m, u101).modelo, estilo)).textos();
      expect(textos.some((t) => /ESTUDO PRELIMINAR|PLANTA HUMANIZADA/.test(t) || t.includes(`1:${DENOMINADOR_DA_PLANTA}`))).toBe(false);
      expect(textos).toContain('Sala');
    }
    const d = desenho(unidade(m, u101).modelo);
    const comCarimbo = new DesenhistaDeProva();
    desenharPlanta(comCarimbo, d.modelo, { ...d.opcoes, semCarimbo: false }, d.enq);
    expect(comCarimbo.textos().some((t) => t.includes(`1:${DENOMINADOR_DA_PLANTA}`))).toBe(true);
  });

  it('humanizada sem cota; técnica e com medidas só com as gerais (as mesmas nas duas)', () => {
    const { m, u101 } = predio();
    const mod = unidade(m, u101).modelo;
    const n = (e: EstiloDaPlanta) => cotas(prova(desenho(mod, e))).length;
    expect(n('HUMANIZADA')).toBe(0);
    expect(n('COM_MEDIDAS')).toBeGreaterThan(0);
    expect(n('TECNICA')).toBe(n('COM_MEDIDAS'));
  });

  it('tudo o que se desenha cai dentro da imagem (0 a largura × 0 a altura)', () => {
    const { m, u101 } = predio();
    for (const estilo of ESTILOS_DA_PLANTA) {
      const d = desenho(unidade(m, u101).modelo, estilo);
      const p = prova(d);
      const pontos = p.chamadas.flatMap((c) =>
        c.tipo === 'linha' ? [{ x: c.args[0] as number, y: c.args[1] as number }, { x: c.args[2] as number, y: c.args[3] as number }] : c.tipo === 'poligono' ? (c.args[0] as { x: number; y: number }[]) : [],
      );
      expect(pontos.length).toBeGreaterThan(0);
      for (const q of pontos) {
        expect(q.x).toBeGreaterThanOrEqual(0);
        expect(q.y).toBeGreaterThanOrEqual(0);
        expect(q.x).toBeLessThanOrEqual(d.caixa.largura);
        expect(q.y).toBeLessThanOrEqual(d.caixa.altura);
      }
      expect(tamanhoDaImagem(d).largura).toBe(Math.round(d.caixa.largura * PX_POR_MM_DA_PLANTA));
    }
  });

  it('noPapel é a conta do desenho: o nome do cômodo sai onde ela diz', () => {
    const { m, u101 } = predio();
    const u = unidade(m, u101);
    const d = desenho(u.modelo);
    const sala = u.ambientes.find((s) => s.name === 'Sala')!;
    const c = { x: sala.ring.reduce((t, p) => t + p.x, 0) / sala.ring.length, y: sala.ring.reduce((t, p) => t + p.y, 0) / sala.ring.length };
    const texto = new DesenhistaDeProva();
    desenharPlanta(texto, d.modelo, d.opcoes, d.enq);
    const chamada = texto.chamadas.find((x) => x.tipo === 'texto' && x.args[2] === 'Sala')!;
    const esperado = d.noPapel(c as never);
    expect(chamada.args[0]).toBeCloseTo(esperado.x, 6);
    expect(chamada.args[1]).toBeCloseTo(esperado.y, 6);
  });
});

describe('pinos e polígonos em fração da imagem', () => {
  it('um pino por cômodo com nome, acima do nome, com a área útil', () => {
    const { m, u101 } = predio();
    const u = unidade(m, u101);
    for (const estilo of ESTILOS_DA_PLANTA) {
      const d = desenho(u.modelo, estilo);
      const pinos = pinosDosComodos(d, u.ambientes);
      expect(pinos.map((p) => p.nome).sort()).toEqual(['Quarto', 'Sala']);
      for (const p of pinos) {
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(1);
        expect(p.y).toBeGreaterThan(0);
        expect(p.y).toBeLessThan(1);
        expect(p.area_m2).toBeGreaterThan(10);
        expect(Number.isInteger(Math.round(p.area_m2 * 100))).toBe(true);
      }
      // Sala embaixo (y do desenho menor) = mais abaixo na imagem.
      const sala = pinos.find((p) => p.nome === 'Sala')!;
      const quarto = pinos.find((p) => p.nome === 'Quarto')!;
      expect(sala.y).toBeGreaterThan(quarto.y);
    }
  });

  it('os três estilos põem o pino no mesmo cômodo (a fração muda só pela faixa das cotas)', () => {
    const { m, u101 } = predio();
    const u = unidade(m, u101);
    const naImagem = (e: EstiloDaPlanta) => {
      const d = desenho(u.modelo, e);
      const p = pinosDosComodos(d, u.ambientes).find((x) => x.nome === 'Sala')!;
      return { x: p.x * d.caixa.largura + d.caixa.x, y: p.y * d.caixa.altura + d.caixa.y, d };
    };
    for (const e of ESTILOS_DA_PLANTA) {
      const { x, y, d } = naImagem(e);
      // De volta ao mundo: dentro da sala (0–6000 × 0–3000).
      const xMundo = (x - d.enq.offsetXMm) * DENOMINADOR_DA_PLANTA;
      const yMundo = (d.enq.offsetYMm + d.enq.desenhoAlturaMm - y) * DENOMINADOR_DA_PLANTA;
      expect(xMundo).toBeGreaterThan(0);
      expect(xMundo).toBeLessThan(6100);
      expect(yMundo).toBeGreaterThan(0);
      expect(yMundo).toBeLessThan(3100);
    }
  });

  it('planejarOsTresEstilos: a mesma caixa e os MESMOS pinos nos três estilos, e tudo de cada um cabe nela', () => {
    const { m, u101 } = predio();
    const u = unidade(m, u101);
    const tres = planejarOsTresEstilos(u.modelo, '101')!;
    const pinos = ESTILOS_DA_PLANTA.map((e) => pinosDosComodos(tres[e], u.ambientes));
    expect(pinos[1]).toEqual(pinos[0]);
    expect(pinos[2]).toEqual(pinos[0]);
    for (const e of ESTILOS_DA_PLANTA) {
      expect(tres[e].caixa).toEqual(tres.HUMANIZADA.caixa);
      const sozinho = desenho(u.modelo, e).caixa;
      expect(tres[e].caixa.x).toBeLessThanOrEqual(sozinho.x);
      expect(tres[e].caixa.y).toBeLessThanOrEqual(sozinho.y);
      expect(tres[e].caixa.x + tres[e].caixa.largura).toBeGreaterThanOrEqual(sozinho.x + sozinho.largura);
      expect(tres[e].caixa.y + tres[e].caixa.altura).toBeGreaterThanOrEqual(sozinho.y + sozinho.altura);
    }
  });

  it('o pavimento: as duas unidades com os cômodos em fração, a 101 à esquerda da 102', () => {
    const { m } = predio();
    const pav = modeloDoPavimentoDeVenda(m, m.levels[0].id);
    const d = desenho(pav);
    const us = unidadesNoPavimento(m, m.levels[0].id, d);
    expect(us.map((u) => u.numero).sort()).toEqual(['101', '102']);
    const u101 = us.find((u) => u.numero === '101')!;
    const u102 = us.find((u) => u.numero === '102')!;
    expect(u101.poligonos).toHaveLength(2);
    expect(u101.chave).toBe(m.unidades.find((u) => u.numero === '101')!.uid);
    const maxX = (u: typeof u101) => Math.max(...u.poligonos.flat().map((p) => p.x));
    const minX = (u: typeof u101) => Math.min(...u.poligonos.flat().map((p) => p.x));
    expect(maxX(u101)).toBeLessThanOrEqual(minX(u102) + 0.05);
    for (const q of us.flatMap((u) => u.poligonos.flat())) {
      expect(q.x).toBeGreaterThanOrEqual(0);
      expect(q.x).toBeLessThanOrEqual(1);
    }
  });
});

describe('humanizada externa — os pinos levados pelo alinhamento de 2 pontos (P1b)', () => {
  const montar = () => {
    const { m, u101 } = predio();
    const u = unidade(m, u101);
    const d = planejarOsTresEstilos(u.modelo, '101')!.HUMANIZADA;
    // O tamanho exato da gerada em px (sem o arredondamento do PNG): a conta compara frações.
    const gerada = { largura: d.caixa.largura * PX_POR_MM_DA_PLANTA, altura: d.caixa.altura * PX_POR_MM_DA_PLANTA };
    return { d, pinos: pinosDosComodos(d, u.ambientes), gerada };
  };
  const CANTOS = [{ x: 0, y: 0 }, { x: 6000, y: 6000 }];

  it('o clique na gerada vira mm do desenho e volta ao mesmo lugar', () => {
    const { d } = montar();
    const f = pontoDoDesenhoNaImagem(d, pontoDaImagemNoDesenho(d, { x: 0.3, y: 0.7 }));
    expect(f.x).toBeCloseTo(0.3, 9);
    expect(f.y).toBeCloseTo(0.7, 9);
    const canto = pontoDaImagemNoDesenho(d, pontoDoDesenhoNaImagem(d, { x: 6000, y: 0 }));
    expect(canto.x).toBeCloseTo(6000, 6);
    expect(canto.y).toBeCloseTo(0, 6);
  });

  it('a externa igual à gerada: os pinos ficam onde estavam', () => {
    const { d, pinos, gerada } = montar();
    const r = pinosNaHumanizadaExterna(d, pinos, { desenho: CANTOS, imagem: CANTOS.map((p) => pontoDoDesenhoNaImagem(d, p)) }, gerada);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.fora).toEqual([]);
    expect(r.pinos.map((p) => p.nome)).toEqual(pinos.map((p) => p.nome));
    r.pinos.forEach((p, i) => {
      expect(p.x).toBeCloseTo(pinos[i].x, 3);
      expect(p.y).toBeCloseTo(pinos[i].y, 3);
      expect(p.area_m2).toBe(pinos[i].area_m2);
    });
  });

  it('a externa é a gerada pela metade, girada 90° e com margem: cada pino acompanha', () => {
    const { d, pinos, gerada } = montar();
    const M = 100;
    const externa = { largura: gerada.altura / 2 + 2 * M, altura: gerada.largura / 2 + 2 * M };
    // Gerada (px) → externa (px): meia escala, giro de 90° (x' = H − y), margem M.
    const leva = (f: { x: number; y: number }) => {
      const gx = f.x * gerada.largura;
      const gy = f.y * gerada.altura;
      return { x: ((gerada.altura - gy) / 2 + M) / externa.largura, y: (gx / 2 + M) / externa.altura };
    };
    const r = pinosNaHumanizadaExterna(d, pinos, { desenho: CANTOS, imagem: CANTOS.map((p) => leva(pontoDoDesenhoNaImagem(d, p))) }, externa);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.pinos).toHaveLength(pinos.length);
    r.pinos.forEach((p, i) => {
      const esperado = leva(pinos[i]);
      expect(p.x).toBeCloseTo(esperado.x, 3);
      expect(p.y).toBeCloseTo(esperado.y, 3);
    });
  });

  it('o pino que cai fora da externa sai da lista e é avisado', () => {
    const { d, pinos, gerada } = montar();
    const [f1, f2] = CANTOS.map((p) => pontoDoDesenhoNaImagem(d, p));
    // A externa mostra o desenho com o DOBRO do tamanho a partir do canto 1: parte da unidade fica fora dela.
    const dobra = (f: { x: number; y: number }) => ({ x: f1.x + 2 * (f.x - f1.x), y: f1.y + 2 * (f.y - f1.y) });
    const r = pinosNaHumanizadaExterna(d, pinos, { desenho: CANTOS, imagem: [f1, dobra(f2)] }, gerada);
    if (!r.ok) throw new Error(r.motivo);
    const dentro = (v: number) => v >= -0.005 && v <= 1.005;
    const esperadosFora = pinos.filter((p) => { const e = dobra(p); return !dentro(e.x) || !dentro(e.y); }).map((p) => p.nome);
    expect(esperadosFora.length).toBeGreaterThan(0);
    expect(r.fora).toEqual(esperadosFora);
    expect(r.pinos.map((p) => p.nome)).toEqual(pinos.map((p) => p.nome).filter((n) => !esperadosFora.includes(n)));
  });

  it('recusa com o motivo: ponto faltando, pontos perto demais, imagem sem tamanho', () => {
    const { d, pinos, gerada } = montar();
    const imagem = CANTOS.map((p) => pontoDoDesenhoNaImagem(d, p));
    const motivo = (r: ReturnType<typeof pinosNaHumanizadaExterna>) => (r.ok ? null : r.motivo);
    expect(motivo(pinosNaHumanizadaExterna(d, pinos, { desenho: CANTOS.slice(0, 1), imagem }, gerada))).toMatch(/Marque os 2 pontos/);
    expect(motivo(pinosNaHumanizadaExterna(d, pinos, { desenho: [CANTOS[0], { x: 500, y: 500 }], imagem }, gerada))).toMatch(/planta gerada estão perto demais/);
    expect(motivo(pinosNaHumanizadaExterna(d, pinos, { desenho: CANTOS, imagem: [imagem[0], { x: imagem[0].x + 0.01, y: imagem[0].y }] }, gerada))).toMatch(/imagem externa estão perto demais/);
    expect(motivo(pinosNaHumanizadaExterna(d, pinos, { desenho: CANTOS, imagem }, { largura: 0, altura: 0 }))).toMatch(/não carregou/);
  });
});
