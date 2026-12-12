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
  CAIXA_DA_IMAGEM_INTEIRA,
  caixaDaUnidadeNaImagem,
  caixaDoConteudo,
  pinosDosComodos,
  pinosNaCaixa,
  planejarDesenho,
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

  it('recusa com o motivo da PLANTA (não o do corte): sem tipologia não há planta da tipologia', () => {
    const { m, u101 } = predio(null);
    const r = modeloDaUnidade(m, u101);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/não tem tipologia/);
    // A recusa é da PLANTA, não do corte (12/12/2026): o texto antigo dizia "o corte vai para o decorado da tipologia".
    if (!r.ok) expect(r.motivo).toMatch(/a planta vai para a tipologia/);
    if (!r.ok) expect(r.motivo).not.toMatch(/corte/);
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

describe('humanizada externa — os pinos postos sozinhos no render (P1b)', () => {
  const montar = () => {
    const { m, u101 } = predio();
    const u = unidade(m, u101);
    const d = planejarOsTresEstilos(u.modelo, '101')!.HUMANIZADA;
    return { d, pinos: pinosDosComodos(d, u.ambientes) };
  };
  /** Um render de mentira: fundo bege e, dentro da caixa (fração), o desenho cinza. */
  const render = (L: number, A: number, dentro: { x0: number; y0: number; x1: number; y1: number } | null, fundo = [240, 235, 225, 255]) => {
    const data = new Uint8ClampedArray(L * A * 4);
    for (let y = 0; y < A; y++) {
      for (let x = 0; x < L; x++) {
        const noDesenho = dentro && x >= dentro.x0 * L && x < dentro.x1 * L && y >= dentro.y0 * A && y < dentro.y1 * A;
        data.set(noDesenho ? [120, 110, 100, 255] : fundo, (y * L + x) * 4);
      }
    }
    return { data, width: L, height: A };
  };

  it('a caixa da unidade na gerada: dentro da imagem, sem as faixas de cota, e com todos os pinos dentro', () => {
    const { d, pinos } = montar();
    const c = caixaDaUnidadeNaImagem(d)!;
    expect(c.x0).toBeGreaterThan(0);
    expect(c.y0).toBeGreaterThan(0);
    expect(c.x1).toBeLessThan(1);
    expect(c.y1).toBeLessThan(1);
    for (const p of pinos) {
      expect(p.x).toBeGreaterThan(c.x0);
      expect(p.x).toBeLessThan(c.x1);
      expect(p.y).toBeGreaterThan(c.y0);
      expect(p.y).toBeLessThan(c.y1);
    }
    // O canto da unidade (face de fora da parede de 200 mm) é a borda da caixa.
    const canto = pontoDoDesenhoNaImagem(d, { x: -100, y: -100 });
    expect([c.x0, c.x1]).toContainEqual(expect.closeTo(canto.x, 6));
  });

  it('acha o desenho dentro do fundo liso; fundo transparente também', () => {
    const c = caixaDoConteudo(render(200, 100, { x0: 0.1, y0: 0.2, x1: 0.9, y1: 0.85 }))!;
    expect(c.x0).toBeCloseTo(0.1, 2);
    expect(c.y0).toBeCloseTo(0.2, 2);
    expect(c.x1).toBeCloseTo(0.9, 2);
    expect(c.y1).toBeCloseTo(0.85, 2);
    const t = caixaDoConteudo(render(200, 100, { x0: 0.25, y0: 0.1, x1: 0.75, y1: 0.9 }, [0, 0, 0, 0]))!;
    expect(t.x0).toBeCloseTo(0.25, 2);
    expect(t.x1).toBeCloseTo(0.75, 2);
  });

  it('a sombra fraca e o ruído de 1 pixel não alargam a caixa; borrão pequeno ou nada = null', () => {
    const r = render(200, 100, { x0: 0.2, y0: 0.2, x1: 0.8, y1: 0.8 });
    // Sombra: diferença pequena do fundo, à esquerda do desenho.
    for (let y = 20; y < 80; y++) for (let x = 25; x < 40; x++) r.data.set([225, 220, 210, 255], (y * 200 + x) * 4);
    // Ruído: um pixel escuro solto perto da borda.
    r.data.set([0, 0, 0, 255], (5 * 200 + 5) * 4);
    const c = caixaDoConteudo(r)!;
    expect(c.x0).toBeCloseTo(0.2, 2);
    expect(c.y0).toBeCloseTo(0.2, 2);
    expect(caixaDoConteudo(render(200, 100, { x0: 0.45, y0: 0.45, x1: 0.55, y1: 0.55 }))).toBeNull();
    expect(caixaDoConteudo(render(200, 100, null))).toBeNull();
    expect(CAIXA_DA_IMAGEM_INTEIRA.x0).toBeGreaterThan(0);
  });

  it('pinosNaCaixa: a caixa da unidade encaixada na do render, eixo a eixo; nome e área seguem', () => {
    const de = { x0: 0.2, y0: 0.2, x1: 0.6, y1: 0.8 };
    const para = { x0: 0.1, y0: 0, x1: 0.9, y1: 1 };
    const pinos = [
      { x: 0.2, y: 0.2, nome: 'Sala', area_m2: 18 },
      { x: 0.4, y: 0.5, nome: 'Quarto', area_m2: 9 },
      { x: 0.6, y: 0.8, nome: 'Banho', area_m2: 3 },
    ];
    expect(pinosNaCaixa(pinos, de, para)).toEqual([
      { x: 0.1, y: 0, nome: 'Sala', area_m2: 18 },
      { x: 0.5, y: 0.5, nome: 'Quarto', area_m2: 9 },
      { x: 0.9, y: 1, nome: 'Banho', area_m2: 3 },
    ]);
    expect(pinosNaCaixa(pinos, de, de)).toEqual(pinos);
  });
});
