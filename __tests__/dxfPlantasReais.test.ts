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
import { aberturasDoDxf, HIPOTESES_ESQUADRIAS_PADRAO, paredesDasCamadas, tirarDuplicadas, type ParedeComAberturas } from '../utils/dxfParaKernel';

const PASTA = process.env.DXF_REFERENCIAS ?? 'C:/D/ORÇACLOUD/referencias-dxf';
const PREFEITURA = `${PASTA}/prefeitura-r15-comunicado09.dxf`;
const TIPO = `${PASTA}/tipo-limpa.dxf`;
const EMPRESA =
  process.env.DXF_REAL ??
  'C:/D/ALPA/0 - PROJETOS/1 - PROJETOS/1 - PROJETO ARQUITETÔNICO/APROVADO/EMITIDO/projeto_de_Altair_Prefeitura_e_retificado_para_plotar - 20-02-17 - Cópia.dxf';

function gerar(arquivo: string, camadas: string[]) {
  const leitura = lerDxf(readFileSync(arquivo, 'utf8'));
  const paredes = tirarDuplicadas(paredesDasCamadas(leitura.segmentos, camadas, 1000)).paredes;
  const r = aberturasDoDxf(paredes, leitura, 1000, camadas, 2800, HIPOTESES_ESQUADRIAS_PADRAO);
  const conta = (kind: string) => r.paredes.reduce((s, p) => s + p.aberturas.filter((a) => a.kind === kind).length, 0);
  const metros = r.paredes.reduce((s, p) => s + Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y), 0) / 1000;
  return { paredes: r.paredes, resumo: r.resumo, portas: conta('door'), janelas: conta('window'), vaos: conta('passage'), metros };
}

/** Paredes com uma ponta a até 5 mm do ponto. */
const pontasEm = (paredes: ParedeComAberturas[], x: number, y: number) =>
  paredes.filter((p) => [p.a, p.b].some((q) => Math.hypot(q.x - x, q.y - y) <= 5));

describe.skipIf(!existsSync(PREFEITURA))('planta real · prefeitura (metro, a 1,6 km da origem, sem porta desenhada)', () => {
  const g = existsSync(PREFEITURA) ? gerar(PREFEITURA, ['Parede 20cm', 'Parede 15cm', '0']) : null;

  it('régua de 02/12/2026: 422 paredes, 1.604 m, 146 janelas, 121 vãos, 132 pontas soltas', () => {
    const r = g!;
    expect(r.paredes.length).toBeGreaterThanOrEqual(400);
    expect(r.paredes.length).toBeLessThanOrEqual(440);
    expect(r.metros).toBeGreaterThan(1570);
    expect(r.janelas).toBeGreaterThanOrEqual(143);
    expect(r.vaos).toBeGreaterThanOrEqual(115);
    expect(r.resumo.pontasSoltas).toBeLessThanOrEqual(140);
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

  it('régua de 02/12/2026: 176 paredes, 46 portas, 68 janelas, 20 pontas soltas, 8 arcos sem vão', () => {
    const r = g!;
    expect(r.paredes.length).toBeGreaterThanOrEqual(165);
    expect(r.paredes.length).toBeLessThanOrEqual(185);
    expect(r.portas).toBeGreaterThanOrEqual(44);
    expect(r.janelas).toBeGreaterThanOrEqual(66);
    expect(r.resumo.pontasSoltas).toBeLessThanOrEqual(24);
    expect(r.resumo.arcosSemVao).toBeLessThanOrEqual(9);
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

  it('régua de 02/12/2026: 339 paredes, 34 portas, 42 janelas, 80 vãos', () => {
    const r = g!;
    expect(r.paredes.length).toBeGreaterThanOrEqual(325);
    expect(r.paredes.length).toBeLessThanOrEqual(355);
    expect(r.portas).toBeGreaterThanOrEqual(34);
    expect(r.janelas).toBeGreaterThanOrEqual(42);
    expect(r.vaos).toBeGreaterThanOrEqual(75);
    expect(r.vaos).toBeLessThanOrEqual(90);
  });
});
