/**
 * AS TRÊS PLANTAS REAIS DO IMPORTADOR DXF — régua de regressão (02/12/2026).
 *
 * Cada correção do importador nasceu de uma destas plantas (plano
 * `docs/planos/2026-12-01-dxf-varias-camadas-de-parede.md`, itens 1–12). Este teste prende os números
 * medidos nelas, com folga pequena: uma mudança que PIORE uma planta real falha aqui, mesmo que todos
 * os testes sintéticos continuem verdes.
 *
 * ⚠️ RODA SÓ NA MÁQUINA DO DESENVOLVEDOR. O repositório é público e as plantas não são publicadas
 * (decisão do usuário, 02/12/2026): os arquivos ficam em `C:\D\ORÇACLOUD\referencias-dxf` e
 * `C:\D\ALPA\...`; sem eles (o CI) o teste é pulado. Rodar antes de publicar mudança no importador:
 *
 *     npx vitest run __tests__/dxfPlantasReais.test.ts
 *
 * Números subiram por uma melhoria medida? Atualize a régua AQUI, no mesmo PR, dizendo o porquê.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lerDxf } from '../utils/dxfLeitor';
import {
  aberturasDoDxf,
  camadaTemNomeDeJanela,
  camadaTemNomeDePorta,
  HIPOTESES_ESQUADRIAS_PADRAO,
  modeloDaCorrerImportada,
  paredesDasCamadas,
  tirarDuplicadas,
  type ParedeComAberturas,
} from '../utils/dxfParaKernel';

const PASTA = process.env.DXF_REFERENCIAS ?? 'C:/D/ORÇACLOUD/referencias-dxf';
const PREFEITURA = `${PASTA}/prefeitura-r15-comunicado09.dxf`;
const TIPO = `${PASTA}/tipo-limpa.dxf`;
/** O mesmo tipo depois que o usuário criou a camada "PORTA DE CORRER" e moveu para ela as portas de correr. */
const TIPO_V2 = `${PASTA}/tipo-limpa-v2-camadas-renomeadas.dxf`;
/** O arquivo que o usuário importou em 04/12/2026 (baixado do storage: rótulos da tela = ordem da importação). */
const TIPO_V3 = `${PASTA}/tipo-limpa-v3-portas-de-correr.dxf`;
const EMPRESA =
  process.env.DXF_REAL ??
  'C:/D/ALPA/0 - PROJETOS/1 - PROJETOS/1 - PROJETO ARQUITETÔNICO/APROVADO/EMITIDO/projeto_de_Altair_Prefeitura_e_retificado_para_plotar - 20-02-17 - Cópia.dxf';

/** Como o painel gera: os papéis de janela e de porta pré-preenchidos pelo nome da camada (item 17). */
function gerar(arquivo: string, camadas: string[]) {
  const leitura = lerDxf(readFileSync(arquivo, 'utf8'));
  const paredes = tirarDuplicadas(paredesDasCamadas(leitura.segmentos, camadas, 1000)).paredes;
  const outras = leitura.porCamada.map((c) => c.camada).filter((c) => !camadas.includes(c) && !/guarda.?corpo|parapeito|corrim/i.test(c));
  const papeis = { janela: outras.filter(camadaTemNomeDeJanela), porta: outras.filter((c) => !camadaTemNomeDeJanela(c) && camadaTemNomeDePorta(c)) };
  const r = aberturasDoDxf(paredes, leitura, 1000, camadas, 2800, HIPOTESES_ESQUADRIAS_PADRAO, papeis);
  const conta = (kind: string) => r.paredes.reduce((s, p) => s + p.aberturas.filter((a) => a.kind === kind).length, 0);
  const correr = r.paredes.reduce((s, p) => s + p.aberturas.filter((a) => (a as { correr?: boolean }).correr).length, 0);
  const metros = r.paredes.reduce((s, p) => s + Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y), 0) / 1000;
  return { paredes: r.paredes, resumo: r.resumo, portas: conta('door') - correr, correr, janelas: conta('window'), vaos: conta('passage'), metros };
}

/** As aberturas (tipo, com "correr" à parte) cujo centro fica a até `raio` do ponto. */
const aberturasEm = (paredes: ParedeComAberturas[], x: number, y: number, raio = 700) =>
  paredes.flatMap((w) => {
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    return w.aberturas
      .filter((a) => {
        const m = a.offsetMm + a.widthMm / 2;
        return Math.hypot(w.a.x + ((w.b.x - w.a.x) / L) * m - x, w.a.y + ((w.b.y - w.a.y) / L) * m - y) < raio;
      })
      .map((a) => ((a as { correr?: boolean }).correr ? 'correr' : a.kind));
  });

/** Larguras das aberturas cujo centro fica a até 100 mm do ponto. */
const larguraEm = (paredes: ParedeComAberturas[], x: number, y: number) =>
  paredes.flatMap((w) => {
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    return w.aberturas.filter((a) => {
      const m = a.offsetMm + a.widthMm / 2;
      return Math.hypot(w.a.x + ((w.b.x - w.a.x) / L) * m - x, w.a.y + ((w.b.y - w.a.y) / L) * m - y) < 100;
    }).map((a) => a.widthMm);
  });

/** Pontas SOLTAS — que não chegam ao EIXO de nenhuma outra parede (parar na face não liga) — a até `raio` do ponto. */
const soltasPerto = (paredes: ParedeComAberturas[], x: number, y: number, raio: number) => {
  const dist = (q: { x: number; y: number }, w: ParedeComAberturas) => {
    const dx = w.b.x - w.a.x;
    const dy = w.b.y - w.a.y;
    const t = Math.max(0, Math.min(1, ((q.x - w.a.x) * dx + (q.y - w.a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(q.x - (w.a.x + t * dx), q.y - (w.a.y + t * dy));
  };
  return paredes.flatMap((p) => [p.a, p.b].filter((q) => Math.hypot(q.x - x, q.y - y) <= raio && paredes.every((o) => o === p || dist(q, o) > 5)));
};

/** Paredes com uma ponta a até 5 mm do ponto. */
const pontasEm = (paredes: ParedeComAberturas[], x: number, y: number) =>
  paredes.filter((p) => [p.a, p.b].some((q) => Math.hypot(q.x - x, q.y - y) <= 5));

describe.skipIf(!existsSync(PREFEITURA))('planta real · prefeitura (metro, a 1,6 km da origem, sem porta desenhada)', () => {
  const g = existsSync(PREFEITURA) ? gerar(PREFEITURA, ['Parede 20cm', 'Parede 15cm', '0']) : null;

  // Item 17 (02/12/2026): 146 → 121 janelas — as que saíram eram linhas de GUARDA-CORPO de varanda (11), de
  // ESCADA (2) e janelas "emprestadas" de blocos vizinhos fora do vão; a esquadria agora vem do nome/camada.
  it('régua de 02/12/2026: 428 paredes, 121 janelas, 123 vãos, 108 pontas soltas', () => {
    const r = g!;
    expect(r.paredes.length).toBeGreaterThanOrEqual(400);
    expect(r.paredes.length).toBeLessThanOrEqual(440);
    // 1.604 → 1.517 m: os trechos de "parede com janela" por cima de vão de varanda/escada/bancada sumiram.
    expect(r.metros).toBeGreaterThan(1490);
    expect(r.janelas).toBeGreaterThanOrEqual(118);
    expect(r.vaos).toBeGreaterThanOrEqual(115);
    expect(r.resumo.pontasSoltas).toBeLessThanOrEqual(115);
  });

  it('04/12/2026: o pilar na ponta da parede (250 × 300) não é bloco de canto — o vão não engole o pilar', () => {
    // Parede de 20 cm interrompida: buraco de 1,26 m e, na ponta de cima, um pilar mais grosso (250) e mais
    // COMPRIDO (300) que a parede. Tirado como "bloco de canto", o vão ia de ponta a ponta com o pilar (1,56 m).
    for (const y of [-678180, -648860]) {
      expect(larguraEm(g!.paredes, 1672400, y).filter((w) => w > 1400), `y=${y}`).toEqual([]);
    }
  });

  it('a porta encostada no canto (o print do item 10) fecha o canto nos três pavimentos', () => {
    const r = g!;
    for (const [x, y] of [[1638416, -712550], [1638014, -651567], [1638014, -680885]]) {
      // O canto: a parede da porta e a perpendicular terminam no mesmo ponto.
      expect(pontasEm(r.paredes, x, y).length, `canto em (${x}, ${y})`).toBeGreaterThanOrEqual(2);
    }
  });
});

describe.skipIf(!existsSync(TIPO))('planta real · pavimento tipo (portas com arco)', () => {
  const g = existsSync(TIPO) ? gerar(TIPO, ['Parede 15cm', 'Parede 20cm']) : null;

  it('régua de 02/12/2026: 180 paredes, 47 portas de abrir, 17 de correr, 49 janelas, 11 pontas soltas', () => {
    const r = g!;
    expect(r.paredes.length).toBeGreaterThanOrEqual(165);
    expect(r.paredes.length).toBeLessThanOrEqual(185);
    expect(r.portas).toBeGreaterThanOrEqual(45);
    expect(r.correr).toBeGreaterThanOrEqual(15);
    expect(r.janelas).toBeGreaterThanOrEqual(47);
    expect(r.resumo.pontasSoltas).toBeLessThanOrEqual(14);
    expect(r.resumo.arcosSemVao).toBeLessThanOrEqual(9);
  });

  it('04/12/2026: a janela J8 com a largura do desenho (1,50 m), não esticada até o canto (1,70 m)', () => {
    // A parede vertical seguia 19,5 cm além da face da horizontal; recuada até o eixo, a janela ganhava o pedaço.
    const [w] = larguraEm(g!.paredes, 2340580, 956570);
    expect(Math.abs(w - 1500)).toBeLessThanOrEqual(5);
    expect(g!.correr).toBeGreaterThanOrEqual(18);
  });

  it('04/12/2026: o toco ao LADO da parede vertical (só encosta na face) não é bloco de canto — a porta segue com 700', () => {
    // Entre a tampa da parede (x −379) e o colunete de 5 cm (x 321) há 700. O toco de 500 × 150 pareado pelas
    // tampas encosta na face da vertical de 15 cm, mas fica FORA da faixa dela: tirá-lo como bloco dava 650.
    const ws = larguraEm(g!.paredes, 2293320, 966790);
    expect(ws.length).toBe(1);
    expect(Math.abs(ws[0] - 700)).toBeLessThanOrEqual(5);
  });

  it('a hierarquia do nome (item 17): o que o usuário apontou nos prints', () => {
    const r = g!;
    // J2 e J3: bloco "P12 - Porta" de 4 m na camada MOBILIARIO → porta de correr, não janela.
    expect(aberturasEm(r.paredes, 2285751, 958481)).toEqual(['correr']);
    expect(aberturasEm(r.paredes, 2285751, 968049)).toEqual(['correr']);
    // "PORTA - P4" (2 m, camada PORTAS) entre a ponta de uma parede e o corpo de outra → porta de correr.
    expect(aberturasEm(r.paredes, 2325285, 969300)).toEqual(['correr']);
    // J16: 4,3 m em cima de uma bancada (mobiliário), sem esquadria nenhuma → nada.
    expect(aberturasEm(r.paredes, 2326068, 968558, 400)).toEqual([]);
    // J63: a parede inteira com a janela, sem as duas "colunetes" de 60 mm do caixilho por cima.
    expect(r.paredes.some((w) => w.espessuraMm < 100)).toBe(false);
  });

  it('duas portas no mesmo buraco (item 16) e as janelas até a parede que passa', () => {
    const r = g!;
    const corredor = r.paredes.find((w) => Math.abs(w.a.y - 959468) <= 5 && Math.abs(w.b.y - 959468) <= 5 && Math.min(w.a.x, w.b.x) < 2338000 && Math.max(w.a.x, w.b.x) > 2338000)!;
    expect(corredor.aberturas.map((a) => a.kind)).toEqual(['door', 'door']);
    for (const [x, y] of [[2339900, 970903]]) {
      const tem = r.paredes.some((w) => w.aberturas.some((a) => {
        if (a.kind !== 'window') return false;
        const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
        const m = a.offsetMm + a.widthMm / 2;
        return Math.hypot(w.a.x + ((w.b.x - w.a.x) / L) * m - x, w.a.y + ((w.b.y - w.a.y) / L) * m - y) < 600;
      }));
      expect(tem, `janela perto de (${x}, ${y})`).toBe(true);
    }
  });

  it('as portas de corredor (o print do item 15) atravessam o corredor, e a faixa de 50 mm não existe', () => {
    const r = g!;
    // 04/12/2026: na linha dos COLUNETES (x = …400), não mais no eixo da dobradiça do arco (…283/…517) — o bloco
    // dessas portas tem o arco 4 cm fora da quina; a porta entre colunetes (pedido "seguir a dimensão do vão") a
    // põe de colunete a colunete, com os 90 cm do vão em vez dos 85,8 do raio.
    for (const x of [2336400, 2340400]) {
      const porta = r.paredes.filter((w) => Math.abs(w.a.x - x) <= 5 && Math.abs(w.b.x - x) <= 5 && w.aberturas.some((a) => a.kind === 'door'));
      expect(porta.length, `porta de corredor em x=${x}`).toBe(2);
    }
    expect(r.paredes.some((w) => w.espessuraMm < 100 && Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) > 3000)).toBe(false);
  });

  it('as duas portas dos lados do pilarete (o print dos itens 11–12) estão numa parede só', () => {
    const r = g!;
    const p = r.paredes.find((w) => Math.abs(w.a.x - 2322086) <= 5 && Math.abs(w.b.x - 2322086) <= 5 && Math.min(w.a.y, w.b.y) < 963000 && Math.max(w.a.y, w.b.y) > 964500);
    expect(p).toBeTruthy();
    expect(p!.aberturas.filter((a) => a.kind === 'door')).toHaveLength(2);
  });
});

describe.skipIf(!existsSync(EMPRESA))('planta real · projeto antigo da empresa (uma camada, portas com arco)', () => {
  const g = existsSync(EMPRESA) ? gerar(EMPRESA, ['PAREDE']) : null;

  // Item 15 (02/12/2026): 80 → 74 vãos — os 7 que saíram eram de faixas de 70 mm coladas na fachada
  // desenhada EM ELEVAÇÃO na camada PAREDE (lixo de qualquer forma), não da planta.
  // Item 17 (02/12/2026): 19 das 42 "janelas" são linhas duplas na camada PORTA/PORTAS, sem bloco — pela
  // hierarquia (decisão do usuário: o nome da camada diz porta), portas de correr.
  it('régua de 02/12/2026: 329 paredes, 34 portas de abrir, 18 de correr, 23 janelas, 76 vãos', () => {
    const r = g!;
    expect(r.paredes.length).toBeGreaterThanOrEqual(325);
    expect(r.paredes.length).toBeLessThanOrEqual(355);
    expect(r.portas).toBeGreaterThanOrEqual(34);
    expect(r.correr).toBeGreaterThanOrEqual(16);
    expect(r.janelas).toBeGreaterThanOrEqual(22);
    expect(r.vaos).toBeGreaterThanOrEqual(70);
    expect(r.vaos).toBeLessThanOrEqual(90);
  });

  // 04/12/2026: os dois montantes 75 × 275 do canteiro, lidos também deitados, não viram "parede de 275" emendada
  // por cima da de 5 cm (o vão de 2,4 m fica na de 5 cm).
  it('nenhuma parede de 275 (montantes do canteiro)', () => {
    expect(g!.paredes.filter((p) => p.espessuraMm === 275)).toEqual([]);
  });
});

describe.skipIf(!existsSync(TIPO_V2))('planta real · tipo v2 (camada "PORTA DE CORRER" criada pelo usuário, item 18)', () => {
  const g = existsSync(TIPO_V2) ? gerar(TIPO_V2, ['Parede 15cm', 'Parede 20cm']) : null;

  it('régua de 02/12/2026: 286 paredes, 66 portas de abrir, 26 de correr, 76 janelas, 29 vãos', () => {
    const r = g!;
    expect(r.paredes.length).toBeGreaterThanOrEqual(275);
    expect(r.paredes.length).toBeLessThanOrEqual(295);
    expect(r.portas).toBeGreaterThanOrEqual(64);
    expect(r.correr).toBeGreaterThanOrEqual(24);
    expect(r.janelas).toBeGreaterThanOrEqual(74);
  });

  it('a lista do usuário (prints de 02/12/2026)', () => {
    const r = g!;
    // PT12 e PT10: o bloco de uma porta VIZINHA encostava na ponta do vão — é vão.
    expect(aberturasEm(r.paredes, 2343325, 967828, 300)).toEqual(['passage']);
    expect(aberturasEm(r.paredes, 2343325, 960618, 300)).toEqual(['passage']);
    // J75 (VL29 na tela de 04/12/2026): o lado ABERTO de um recuo de fachada — decisão do usuário em 04/12:
    // nem vão, nem parede (o "vão" era a emenda de dois blocos de quina pareados como parede).
    expect(aberturasEm(r.paredes, 2339424, 972745, 300)).toEqual([]);
    // Ao lado da PT30: a porta no canto cujo batente é a parede que a PT30 estica (passadas).
    expect(aberturasEm(r.paredes, 2296596, 965100, 700)).toEqual(['door']);
    // Ao lado da J26, J41 e J61: janela que sai de um toco, de um canto em L, e até parede alinhada.
    expect(aberturasEm(r.paredes, 2290915, 956314, 900)).toContain('window');
    expect(aberturasEm(r.paredes, 2340531, 956540, 900)).toContain('window');
    expect(aberturasEm(r.paredes, 2315889, 957716, 900)).toContain('window');
  });

  it('04/12/2026: correr ao lado da PT1, porta de 90 cm entre colunetes, rabicho da quina, e nada de 85,8', () => {
    const r = g!;
    // A folha encostada FORA da face (item 6 do plano de 04/12): a porta de correr nasce.
    expect(aberturasEm(r.paredes, 2332900, 965650, 300)).toContain('correr');
    expect(r.correr).toBeGreaterThanOrEqual(27);
    // A porta que saía com 85,8 cm (raio do arco) na linha da parede de 20 cm: 90 cm, na linha dos colunetes.
    expect(larguraEm(r.paredes, 2387340, 954100)).toEqual([900]);
    // A família de bloco com o arco 42 mm fora da quina: nenhuma porta pelo raio (857/858) sobrou.
    const larguras = r.paredes.flatMap((w) => w.aberturas.filter((a) => a.kind === 'door').map((a) => a.widthMm));
    expect(larguras.filter((l) => l === 857 || l === 858)).toEqual([]);
    // A parede que passa 10 cm da face da vertical termina na ponta desenhada (−4,9 cm do eixo), não no canto.
    expect(pontasEm(r.paredes, 2328671, 962338).length).toBeGreaterThanOrEqual(1);
  });

  it('os modelos de correr (03/12/2026): 13 de duas folhas e 13 de deslizar, todos pela largura', () => {
    // O desenho não escreve o modelo (a camada é só "PORTA DE CORRER"): decide a largura — os vãos de
    // 1,78 a 4,00 m são de duas folhas, os de 67 a 90 cm de deslizar. Quem confirma é o usuário, olhando.
    const correr = g!.paredes.flatMap((p) => p.aberturas.filter((a) => (a as { correr?: boolean }).correr));
    const modelos = correr.map((a) => modeloDaCorrerImportada(a));
    expect(modelos.filter((m) => m === 'correr').length).toBeGreaterThanOrEqual(12);
    expect(modelos.filter((m) => m === 'deslizar').length).toBeGreaterThanOrEqual(12);
    expect(modelos.filter((m) => m === 'embutida')).toEqual([]);
    expect(correr.filter((a) => (a as { modeloEscrito?: string }).modeloEscrito)).toEqual([]);
  });

  it('colunetes da lista do usuário (02/12/2026, item 19)', () => {
    const r = g!;
    // PT54, PT15, PT59, PT41: a parede da porta chega ao EIXO da que passa (o trecho a mais é o colunete).
    expect(pontasEm(r.paredes, 2322086, 964888).length).toBeGreaterThanOrEqual(1);
    expect(pontasEm(r.paredes, 2312196, 957726).length).toBeGreaterThanOrEqual(1);
    expect(pontasEm(r.paredes, 2328847, 963710).length).toBeGreaterThanOrEqual(1);
    expect(pontasEm(r.paredes, 2311046, 957726).length).toBeGreaterThanOrEqual(1);
    // PT51 e PT19: a porta para na tampa do colunete (70 e 80 cm, não 74,6 e 85).
    expect(larguraEm(r.paredes, 2293321, 966786)).toEqual([700]);
    expect(larguraEm(r.paredes, 2292396, 966261)).toEqual([800]);
    // PT9: o colunete pareado de través (toco de 10 × 10 cm) sumiu.
    expect(r.paredes.filter((w) => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) <= 250 && Math.hypot((w.a.x + w.b.x) / 2 - 2296546, (w.a.y + w.b.y) / 2 - 961011) < 200)).toEqual([]);
  });
});

describe.skipIf(!existsSync(TIPO_V3))('planta real · tipo v3 (o arquivo importado pelo usuário em 04/12/2026)', () => {
  const g = existsSync(TIPO_V3) ? gerar(TIPO_V3, ['Parede 15cm', 'Parede 20cm']) : null;

  it('PC17: a correr na ponta da parede para no colunete de 5 cm (700, não 750)', () => {
    expect(larguraEm(g!.paredes, 2332930, 965650)).toEqual([700]);
    expect(aberturasEm(g!.paredes, 2332930, 965650, 100)).toEqual(['correr']);
  });

  it('PC17: a folha recolhe para o lado da parede de 15 cm, não atravessando a de 20 (decisão do usuário)', () => {
    const w = g!.paredes.find((p) => larguraEm([p], 2332930, 965650).length)!;
    const ab = w.aberturas.find((o) => (o as { correr?: boolean }).correr)!;
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    // A folha recolhida ocupa a largura do vão, para a ponta `hingeAtStart` (true = a ponta `a`; padrão).
    const meioDaFolha = ab.hingeAtStart === false ? ab.offsetMm + 1.5 * ab.widthMm : ab.offsetMm - 0.5 * ab.widthMm;
    const x = w.a.x + ((w.b.x - w.a.x) / L) * meioDaFolha;
    // A de 20 cm fica do lado de x menor (o colunete encosta nela): a folha vai para x maior.
    expect(x).toBeGreaterThan(2332930 + 300);
  });

  it('J67/J61: as verticais de 20 e 14 cm fecham na parede da janela que nasce depois das junções', () => {
    expect(soltasPerto(g!.paredes, 2316611, 957701, 300)).toEqual([]);
  });

  it('J15: a janela para na tampa do peitoril (1500), sem o bloco de quina como parede de 246', () => {
    const [w] = larguraEm(g!.paredes, 2340580, 956570);
    expect(Math.abs(w - 1500)).toBeLessThanOrEqual(5);
  });

  it('"Vão 1 · 2,10 m": a parede de 15 cm tampada a 95 cm de cada face da de 20 — dois vãos livres (decisão do usuário)', () => {
    for (const y of [962720, 963870]) {
      expect(aberturasEm(g!.paredes, 2312200, y, 100), `y=${y}`).toEqual(['passage']);
      expect(larguraEm(g!.paredes, 2312200, y), `y=${y}`).toEqual([950]);
    }
    expect(soltasPerto(g!.paredes, 2312200, 963290, 1200)).toEqual([]);
  });

  it('VL29 e os outros lados abertos de recuo de fachada: nem vão, nem parede (decisão do usuário)', () => {
    for (const [x, y] of [[2339424, 972745], [2339425, 955699], [2386370, 958440], [2416560, 948770]]) {
      expect(aberturasEm(g!.paredes, x, y, 300), `(${x}, ${y})`).toEqual([]);
    }
    // Nenhum bloco de quina virou parede de espessura que a planta não tem.
    expect(g!.paredes.filter((p) => p.espessuraMm > 220).map((p) => p.espessuraMm)).toEqual([]);
  });
});
