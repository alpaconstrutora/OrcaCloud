// utils/blueprintSinaisDePronto.ts
//
// SINAIS DE "PRONTO" da Planta Inteligente (12/12/2026) — atributos `data-*`
// invisíveis para os roteiros de conferência (Playwright) esperarem o editor em
// vez de dormir 35–51 s em `waitForTimeout` fixo.
//
// Nada aqui muda o que se vê. São só atributos:
//
//   no raiz do editor (`BlueprintEditor`):
//     data-planta-estado = carregando | pronta
//     data-rascunho      = salvo | sujo | salvando | erro
//     data-ferramenta    = a ferramenta ativa (`BlueprintTool`)
//
//   no contêiner de cada 3D (`Blueprint3DViewer`, inclusive as prévias):
//     data-3d-cena   = 1, 2, 3… — sobe a cada troca de modelo
//     data-3d-pronto = nao | sim — "sim" depois de 2 quadros desenhados da cena
//                      atual sem nenhum `.glb` pendente no Suspense
//
// O 3D é escrito direto no DOM (`SinalDo3d`), nunca por estado de React: um
// setState por quadro re-renderizaria a árvore 60 vezes por segundo. E só até
// marcar pronto — depois disso o quadro sai na primeira comparação.

import type { SaveState } from '../hooks/useBlueprintEditor';

export type EstadoDaPlanta = 'carregando' | 'pronta';
export type SinalDoRascunho = 'salvo' | 'sujo' | 'salvando' | 'erro';

/**
 * O rascunho, no vocabulário do roteiro. Sai do MESMO `saveState` que escreve
 * "Sem alterações / Rascunho salvo" na barra — não há segunda fonte.
 *
 * `limpo` (nada editado desde o carregamento) vira `salvo`: para quem espera,
 * os dois dizem a mesma coisa — não há nada por gravar.
 */
export function sinalDoRascunho(estado: SaveState): SinalDoRascunho {
  switch (estado) {
    case 'pendente':
      return 'sujo';
    case 'salvando':
      return 'salvando';
    case 'erro':
      return 'erro';
    case 'limpo':
    case 'salvo':
      return 'salvo';
  }
}

/**
 * Pronta = o rascunho/versão já chegou E, se a vista atual é a planta 2D, o
 * canvas já desenhou uma vez com ele. Nas vistas sem o canvas 2D (3D, fachadas,
 * cortes) não há o que esperar além do carregamento — o 3D tem o próprio sinal.
 */
export function estadoDaPlanta(p: { carregando: boolean; vistaUsaCanvas2d: boolean; canvasDesenhou: boolean }): EstadoDaPlanta {
  if (p.carregando) return 'carregando';
  if (p.vistaUsaCanvas2d && !p.canvasDesenhou) return 'carregando';
  return 'pronta';
}

/** Quantos quadros da cena atual, sem peça pendente, até dizer "sim". O 1º `useFrame` roda ANTES do 1º render. */
export const QUADROS_ATE_PRONTO = 2;

/**
 * O sinal de um 3D. Mora num `ref` do viewer; escreve no contêiner por
 * `setAttribute`, sem passar por React.
 *
 * - `trocarCena()` — o modelo mudou: nova cena, volta a "nao".
 * - `suspender()` / `retomar()` — um `.glb` entrou / saiu do Suspense.
 * - `quadro()` — chamado em todo `useFrame`; conta só enquanto não está pronto.
 */
export class SinalDo3d {
  private el: HTMLElement | null = null;
  private cena = 0;
  private pendentes = 0;
  private quadros = 0;
  private pronto = false;

  /** Liga ao contêiner (ref de callback). Escreve o estado atual nele. */
  ligar(el: HTMLElement | null) {
    this.el = el;
    this.escrever();
  }

  trocarCena() {
    this.cena += 1;
    this.quadros = 0;
    this.pronto = false;
    this.escrever();
  }

  suspender() {
    this.pendentes += 1;
    if (this.pronto) {
      // Peça nova carregando depois do pronto (ex.: trocou o estilo): a cena
      // atual não está desenhada inteira até ela chegar.
      this.pronto = false;
      this.escrever();
    }
    this.quadros = 0;
  }

  retomar() {
    this.pendentes = Math.max(0, this.pendentes - 1);
    this.quadros = 0;
  }

  quadro() {
    if (this.pronto || this.pendentes > 0) return;
    this.quadros += 1;
    if (this.quadros >= QUADROS_ATE_PRONTO) {
      this.pronto = true;
      this.escrever();
    }
  }

  private escrever() {
    if (!this.el) return;
    this.el.setAttribute('data-3d-cena', String(this.cena));
    this.el.setAttribute('data-3d-pronto', this.pronto ? 'sim' : 'nao');
  }
}

/**
 * O `<canvas>` de cada 3D → o sinal dele. Quem está DENTRO do `<Canvas>` do
 * react-three-fiber (o fallback do Suspense dos `.glb`, lá no fundo da `Cena`)
 * acha o sinal pelo `gl.domElement`, sem fiar prop por todos os componentes.
 */
const sinaisPorCanvas = new WeakMap<HTMLCanvasElement, SinalDo3d>();

export function registrarSinalDo3d(canvas: HTMLCanvasElement, sinal: SinalDo3d) {
  sinaisPorCanvas.set(canvas, sinal);
}

export function sinalDo3dDoCanvas(canvas: HTMLCanvasElement | null | undefined): SinalDo3d | null {
  return canvas ? (sinaisPorCanvas.get(canvas) ?? null) : null;
}
