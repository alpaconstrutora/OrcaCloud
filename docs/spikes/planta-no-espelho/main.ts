/**
 * Harness da P0 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md — desenha, NO NAVEGADOR (canvas de
 * verdade, o mesmo `DesenhistaCanvas` do PNG), a planta de cada unidade e a de cada pavimento com unidade, nos três
 * estilos, com os pinos e os polígonos por cima. Sem dado nenhum no repositório: o payload do estudo entra por
 * `window.desenharPlantas(payload)` (o `gerar.mjs` lê de um arquivo local e chama).
 */
import { modelFromCanonicalPayload, parseCanonicalPayload } from '../../../utils/blueprintKernel';
import { DesenhistaCanvas } from '../../../services/blueprintExportService';
import {
  ESTILOS_DA_PLANTA,
  PX_POR_MM_DA_PLANTA,
  ROTULO_DO_ESTILO,
  desenharNaCaixa,
  modeloDaUnidade,
  modeloDoPavimentoDeVenda,
  pinosDosComodos,
  planejarDesenho,
  planejarOsTresEstilos,
  tamanhoDaImagem,
  unidadesNoPavimento,
  type DesenhoDaPlanta,
} from '../../../utils/espelhoPlantaDaPlanta';

const raiz = document.getElementById('raiz')!;

function imagem(desenho: DesenhoDaPlanta): HTMLCanvasElement {
  const { largura, altura } = tamanhoDaImagem(desenho);
  const canvas = document.createElement('canvas');
  canvas.width = largura;
  canvas.height = altura;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, largura, altura);
  desenharNaCaixa(new DesenhistaCanvas(ctx, PX_POR_MM_DA_PLANTA * 25.4), desenho);
  canvas.style.width = '100%';
  canvas.style.height = 'auto';
  canvas.style.display = 'block';
  return canvas;
}

function figura(id: string, titulo: string, desenho: DesenhoDaPlanta, sobre: (caixa: HTMLDivElement) => void): void {
  const fig = document.createElement('figure');
  fig.dataset.testid = id;
  fig.className = 'inline-block align-top m-2 bg-white border border-gray-200 rounded-[10px] p-2';
  const { largura } = tamanhoDaImagem(desenho);
  fig.style.width = `${Math.min(largura, 900)}px`;
  const legenda = document.createElement('figcaption');
  legenda.className = 'text-sm text-gray-700 mb-1';
  legenda.textContent = titulo;
  const caixa = document.createElement('div');
  caixa.style.position = 'relative';
  caixa.appendChild(imagem(desenho));
  sobre(caixa);
  fig.append(legenda, caixa);
  raiz.appendChild(fig);
}

function pino(caixa: HTMLDivElement, x: number, y: number, n: number, rotulo: string): void {
  const b = document.createElement('span');
  b.title = rotulo;
  b.textContent = String(n);
  b.className = 'absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-amber-600 text-white text-xs font-semibold flex items-center justify-center ring-2 ring-white shadow';
  b.style.left = `${x * 100}%`;
  b.style.top = `${y * 100}%`;
  caixa.appendChild(b);
}

function poligonos(caixa: HTMLDivElement, unidades: ReturnType<typeof unidadesNoPavimento>): void {
  const cores = ['#16a34a', '#f59e0b', '#dc2626'];
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 1 1');
  svg.setAttribute('preserveAspectRatio', 'none');
  Object.assign(svg.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
  unidades.forEach((u, i) => {
    for (const anel of u.poligonos) {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      p.setAttribute('points', anel.map((q) => `${q.x},${q.y}`).join(' '));
      p.setAttribute('fill', cores[i % 3]);
      p.setAttribute('fill-opacity', '0.35');
      svg.appendChild(p);
    }
  });
  caixa.appendChild(svg);
}

(window as unknown as { desenharPlantas: (payload: unknown) => string[] }).desenharPlantas = (payload: unknown) => {
  const log: string[] = [];
  const model = modelFromCanonicalPayload(parseCanonicalPayload(JSON.stringify(payload)));
  raiz.innerHTML = '';
  // Uma unidade por tipologia (a 1ª): é o que o Espelho mostra.
  const vistas = new Set<string>();
  for (const u of model.unidades ?? []) {
    const tip = (u.tipologia ?? '').trim();
    if (vistas.has(tip)) continue;
    const r = modeloDaUnidade(model, u.id);
    if (!r.ok) {
      log.push(`unidade ${u.numero}: ${r.motivo}`);
      continue;
    }
    vistas.add(tip);
    // O mesmo enquadramento nos três (o que o envio grava): os pinos valem para todos.
    const tres = planejarOsTresEstilos(r.unidade.modelo, `${u.numero}`);
    if (!tres) continue;
    for (const estilo of ESTILOS_DA_PLANTA) {
      const d = tres[estilo];
      const pinos = pinosDosComodos(d, r.unidade.ambientes);
      figura(`unidade-${u.numero}-${estilo}`, `${tip} (unidade ${u.numero}) · ${ROTULO_DO_ESTILO[estilo]} · ${pinos.length} pinos · ${r.unidade.moveisSugeridos} móveis sugeridos`, d, (c) => pinos.forEach((p, i) => pino(c, p.x, p.y, i + 1, `${p.nome} ${p.area_m2} m²`)));
      const t = tamanhoDaImagem(d);
      log.push(`unidade ${u.numero} ${estilo}: ${t.largura}×${t.altura}px, ${pinos.length} pinos`);
    }
  }
  // Os pavimentos com unidade.
  for (const nivel of model.levels) {
    const pav = modeloDoPavimentoDeVenda(model, nivel.id);
    if (pav.walls.length === 0) continue;
    for (const estilo of ESTILOS_DA_PLANTA) {
      const d = planejarDesenho(pav, estilo, nivel.name);
      if (!d) continue;
      const us = unidadesNoPavimento(model, nivel.id, d);
      if (us.length === 0) continue;
      figura(`pavimento-${nivel.name}-${estilo}`, `${nivel.name} · ${ROTULO_DO_ESTILO[estilo]} · ${us.length} unidades`, d, (c) => poligonos(c, us));
      const t = tamanhoDaImagem(d);
      log.push(`pavimento ${nivel.name} ${estilo}: ${t.largura}×${t.altura}px, ${us.length} unidades (${us.map((u) => u.numero).join(', ')})`);
    }
  }
  return log;
};
