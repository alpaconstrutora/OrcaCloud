import { useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { canetaEncostou, modoCanetaAtual } from './useModoCaneta';

/**
 * O DEDO sobre um canvas de desenho (Planta Inteligente — planta baixa, elevações e cortes).
 *
 * ─── O DEFEITO QUE ISTO CORRIGE (11/12/2026, medição em tablet) ─────────────
 *
 * No tablet o desenho não respondia ao dedo. Medido com toque real (CDP) em 1024×768:
 *   - arrastar com 1 dedo (laço, Mover a vista) virava `pointercancel` depois de 2
 *     movimentos — o NAVEGADOR tomava o gesto para rolar a página, porque o canvas
 *     não tinha `touch-action: none`;
 *   - a pinça dava zoom de 4× na PÁGINA inteira, não no desenho;
 *   - não havia como mover a vista sem botão direito/roda (que o dedo não tem).
 *
 * ─── O QUE O DEDO FAZ AQUI ──────────────────────────────────────────────────
 *
 *   - UM dedo é o mouse da ferramenta ativa: tocar = clicar, arrastar = arrastar.
 *   - DOIS dedos são a vista: afastar/aproximar = zoom em volta do meio dos dedos;
 *     andar juntos = mover a vista. É o gesto de qualquer mapa no celular.
 *
 * ─── ⚠️ POR QUE O PRIMEIRO DEDO ESPERA ──────────────────────────────────────
 *
 * Dois dedos nunca encostam no mesmo milissegundo. Se o 1º dedo fosse entregue à
 * ferramenta na hora, uma pinça com a ferramenta Parede ativa deixaria um vértice
 * onde o 1º dedo pousou. Então o toque fica PENDENTE até decidir o que é:
 *   - o dedo andou ≥ LIMIAR_DO_ARRASTE_PX sozinho → é arraste: entrega o apertão
 *     (no ponto onde o dedo pousou) e daí em diante os movimentos;
 *   - o dedo levantou antes → é toque: entrega apertão + soltura;
 *   - um 2º dedo chegou antes → é a vista: a ferramenta nunca soube do 1º.
 * Depois que um arraste de 1 dedo começou, um 2º dedo é ignorado até soltar — trocar
 * de gesto no meio cancelaria o laço/arraste pela metade, sem jeito de desfazer.
 *
 * ─── ⚠️ POR QUE `flushSync` ─────────────────────────────────────────────────
 *
 * Os tratadores do canvas leem estado do React (o laço começou? qual parede está
 * sendo movida?). Entregar apertão e soltura no MESMO evento faria a soltura ler o
 * estado de antes do apertão — e o gesto ficaria preso aberto. `flushSync` aplica
 * o apertão, o componente re-renderiza, e a soltura (ou o 1º movimento) vai para o
 * tratador NOVO, lido de `ultimo.current`. Tudo dentro do mesmo evento, com o
 * ponteiro ainda ativo — `setPointerCapture` e `releasePointerCapture` continuam
 * válidos (depois do evento, com o dedo já fora, eles LANÇAM `NotFoundError`).
 *
 * Mouse e caneta passam direto, como sempre passaram.
 *
 * ─── A CANETA (11/12/2026) ──────────────────────────────────────────────────
 *
 * Quem desenha com caneta apoia a mão na tela. Sem cuidado, a palma era um 2º "mouse" da
 * ferramenta junto com a caneta (laçava, movia peça). Agora:
 *   - com a caneta ENCOSTADA ou por perto (último sinal dela há menos de
 *     JANELA_DA_CANETA_MS — canetas que apontam sem encostar mandam movimento o tempo
 *     todo), um dedo NOVO é ignorado — nos dois modos;
 *   - a caneta encostando tira do caminho o gesto de dedo em andamento;
 *   - MODO CANETA ligado (`useModoCaneta` — liga sozinho na 1ª vez que a caneta encosta;
 *     o botão "Caneta" do editor liga/desliga): o dedo NUNCA vai para a ferramenta —
 *     1 dedo move a vista, 2 dedos continuam sendo a pinça.
 */

export interface VistaPlana {
  escala: number;
  dx: number;
  dy: number;
}
interface PontoTela {
  x: number;
  y: number;
}

/** Quanto o dedo anda sozinho antes de o toque virar arraste (no mouse, qualquer movimento já é). */
export const LIMIAR_DO_ARRASTE_PX = 8;
/** Dois toques dentro disto, e perto um do outro, são um duplo clique. */
export const JANELA_DO_DUPLO_TOQUE_MS = 350;
const RAIO_DO_DUPLO_TOQUE_PX = 24;
/** Depois do último sinal da caneta, por quanto tempo um dedo novo ainda é tomado por mão apoiada. */
export const JANELA_DA_CANETA_MS = 500;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * A vista durante a pinça. O ponto do MUNDO que estava sob o meio dos dois dedos no
 * começo fica sob o meio dos dedos agora (zoom "para onde se olha" + mover junto), e
 * a escala cresce na razão das distâncias entre os dedos.
 *
 * Mesma convenção de `paraTela` dos canvases: tela = (x·escala + dx, −y·escala + dy).
 * Pontos em px RELATIVOS ao canvas.
 */
export function vistaDaPinca(
  v0: VistaPlana,
  a0: PontoTela,
  b0: PontoTela,
  a: PontoTela,
  b: PontoTela,
  escalaMin: number,
  escalaMax: number,
): VistaPlana {
  const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y);
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const escala = clamp(v0.escala * (d0 > 0 ? d / d0 : 1), escalaMin, escalaMax);
  const mundoX = (m0.x - v0.dx) / v0.escala;
  const mundoY = -(m0.y - v0.dy) / v0.escala;
  return { escala, dx: m.x - mundoX * escala, dy: m.y + mundoY * escala };
}

/**
 * O evento `base` com alguns campos trocados. É o MESMO evento por baixo (protótipo):
 * `currentTarget`, `nativeEvent`, `preventDefault`, teclas modificadoras continuam
 * os dele — só o que se passa em `campos` muda (o ponto onde o dedo POUSOU, o botão
 * de um apertão, o deslocamento medido por nós).
 */
function comCampos<T extends object>(base: T, campos: Record<string, unknown>): T {
  const props: PropertyDescriptorMap = {};
  for (const [k, v] of Object.entries(campos)) props[k] = { value: v };
  return Object.create(base, props) as T;
}

type EventoDePonteiro<E extends Element> = React.PointerEvent<E>;

export interface OpcoesDoToque<E extends Element> {
  vista: VistaPlana;
  setVista: (v: VistaPlana) => void;
  escalaMin: number;
  escalaMax: number;
  aoApertar: (e: EventoDePonteiro<E>) => void;
  aoMover: (e: EventoDePonteiro<E>) => void;
  aoSoltar: (e: EventoDePonteiro<E>) => void;
  aoDuploClique?: (e: React.MouseEvent<E>) => void;
}

interface Estado {
  /** Dedos na tela, em px de CLIENTE. */
  dedos: Map<number, PontoTela>;
  /** O dedo que ainda não decidiu se é toque, arraste ou o 1º de uma pinça. */
  pendente: { id: number; x: number; y: number } | null;
  /** O dedo cujo gesto já foi entregue à ferramenta. */
  entregue: number | null;
  pinca: { v0: VistaPlana; ids: [number, number]; a0: PontoTela; b0: PontoTela } | null;
  ultimoToque: { em: number; x: number; y: number } | null;
  /** O último ponteiro foi dedo — o `dblclick` nativo que o navegador gera do toque é ignorado (o nosso já valeu). */
  ultimoFoiDedo: boolean;
  /** A caneta encostada (pointerId), ou `null`. */
  caneta: number | null;
  /** Quando chegou o último sinal da caneta (encostada ou apontando de perto). */
  canetaVistaEm: number;
  /** Modo caneta: o dedo que está movendo a vista, de onde partiu e a vista de então. */
  arrasteDaVista: { id: number; inicio: PontoTela; v0: VistaPlana } | null;
}

/**
 * Os tratadores de ponteiro do canvas, com o dedo traduzido. Ligar no `<canvas>` junto
 * com a classe `touch-none` (sem ela o navegador continua tomando o gesto).
 */
export function useToqueNoDesenho<E extends Element>(opcoes: OpcoesDoToque<E>) {
  const ultimo = useRef(opcoes);
  // Layout effect, e não effect: roda DENTRO do `flushSync`, antes de ele voltar.
  useLayoutEffect(() => {
    ultimo.current = opcoes;
  });
  const st = useRef<Estado>({
    dedos: new Map(), pendente: null, entregue: null, pinca: null, ultimoToque: null, ultimoFoiDedo: false,
    caneta: null, canetaVistaEm: -Infinity, arrasteDaVista: null,
  });

  const relativo = (e: EventoDePonteiro<E>, p: PontoTela): PontoTela => {
    const r = (e.currentTarget as Element).getBoundingClientRect();
    return { x: p.x - r.left, y: p.y - r.top };
  };
  /** Entrega à ferramenta o apertão do dedo pendente, no ponto onde ele POUSOU. */
  const entregarApertao = (e: EventoDePonteiro<E>, p: { x: number; y: number }) => {
    const apertao = comCampos(e, { type: 'pointerdown', button: 0, buttons: 1, clientX: p.x, clientY: p.y, movementX: 0, movementY: 0 });
    flushSync(() => ultimo.current.aoApertar(apertao));
  };

  /**
   * A caneta encostou: todo gesto de dedo sai do caminho. O que já estava com a ferramenta
   * termina (soltura no último ponto do dedo) — senão ela ficaria com dois apertões abertos.
   */
  const largarOsDedos = (e: EventoDePonteiro<E>) => {
    const s = st.current;
    if (s.entregue !== null) {
      const p = s.dedos.get(s.entregue);
      s.entregue = null;
      ultimo.current.aoSoltar(comCampos(e, { type: 'pointerup', button: 0, buttons: 0, clientX: p?.x ?? e.clientX, clientY: p?.y ?? e.clientY }));
    }
    s.dedos.clear();
    s.pendente = null;
    s.pinca = null;
    s.arrasteDaVista = null;
  };

  return {
    onPointerDown(e: EventoDePonteiro<E>) {
      const s = st.current;
      if (e.pointerType !== 'touch') {
        s.ultimoFoiDedo = false;
        if (e.pointerType === 'pen') {
          s.caneta = e.pointerId;
          s.canetaVistaEm = Date.now();
          largarOsDedos(e);
          canetaEncostou();
        }
        ultimo.current.aoApertar(e);
        return;
      }
      // Mão apoiada: a caneta está encostada ou acabou de passar por perto.
      if (s.caneta !== null || Date.now() - s.canetaVistaEm < JANELA_DA_CANETA_MS) return;
      s.ultimoFoiDedo = true;
      s.dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (s.dedos.size === 1) {
        if (modoCanetaAtual() === true) {
          // Modo caneta: o dedo não é da ferramenta — move a vista.
          s.arrasteDaVista = { id: e.pointerId, inicio: { x: e.clientX, y: e.clientY }, v0: ultimo.current.vista };
          return;
        }
        s.pendente = { id: e.pointerId, x: e.clientX, y: e.clientY };
        return;
      }
      if (s.dedos.size === 2 && s.entregue === null && !s.pinca) {
        s.pendente = null;
        s.arrasteDaVista = null;
        const [[ia, pa], [ib, pb]] = [...s.dedos.entries()];
        s.pinca = { v0: ultimo.current.vista, ids: [ia, ib], a0: relativo(e, pa), b0: relativo(e, pb) };
      }
      // 3º dedo, ou 2º no meio de um arraste de 1 dedo: ignorado.
    },

    onPointerMove(e: EventoDePonteiro<E>) {
      const s = st.current;
      if (e.pointerType !== 'touch') {
        if (e.pointerType === 'pen') s.canetaVistaEm = Date.now();
        ultimo.current.aoMover(e);
        return;
      }
      const antes = s.dedos.get(e.pointerId);
      if (!antes) return;
      const agora = { x: e.clientX, y: e.clientY };
      s.dedos.set(e.pointerId, agora);

      if (s.arrasteDaVista?.id === e.pointerId) {
        // Pelo ponto de PARTIDA, não somando deltas: um movimento que chega antes de o
        // React re-renderizar leria a vista velha e o arraste perderia passos.
        const { inicio, v0 } = s.arrasteDaVista;
        ultimo.current.setVista({ escala: v0.escala, dx: v0.dx + (agora.x - inicio.x), dy: v0.dy + (agora.y - inicio.y) });
        return;
      }

      if (s.pinca) {
        const { v0, ids, a0, b0 } = s.pinca;
        const pa = s.dedos.get(ids[0]);
        const pb = s.dedos.get(ids[1]);
        if (pa && pb) {
          const o = ultimo.current;
          o.setVista(vistaDaPinca(v0, a0, b0, relativo(e, pa), relativo(e, pb), o.escalaMin, o.escalaMax));
        }
        return;
      }
      if (s.pendente?.id === e.pointerId) {
        const p = s.pendente;
        if (Math.hypot(agora.x - p.x, agora.y - p.y) < LIMIAR_DO_ARRASTE_PX) return;
        s.pendente = null;
        s.entregue = e.pointerId;
        entregarApertao(e, p);
        ultimo.current.aoMover(comCampos(e, { movementX: agora.x - p.x, movementY: agora.y - p.y }));
        return;
      }
      if (s.entregue === e.pointerId) {
        // `movementX` medido por nós: no toque ele não é confiável em todo navegador.
        ultimo.current.aoMover(comCampos(e, { movementX: agora.x - antes.x, movementY: agora.y - antes.y }));
      }
    },

    onPointerUp(e: EventoDePonteiro<E>) {
      const s = st.current;
      if (e.pointerType !== 'touch') {
        if (s.caneta === e.pointerId) {
          s.caneta = null;
          s.canetaVistaEm = Date.now();
        }
        ultimo.current.aoSoltar(e);
        return;
      }
      s.dedos.delete(e.pointerId);
      if (s.arrasteDaVista?.id === e.pointerId) {
        s.arrasteDaVista = null;
        return;
      }
      if (s.pinca) {
        // Com menos de dois dedos a pinça acaba; o dedo que fica não vira arraste.
        if (s.dedos.size < 2) s.pinca = null;
        return;
      }
      if (s.pendente?.id === e.pointerId) {
        const p = s.pendente;
        s.pendente = null;
        entregarApertao(e, p);
        ultimo.current.aoSoltar(e);
        const t = s.ultimoToque;
        const agora = Date.now();
        if (t && agora - t.em <= JANELA_DO_DUPLO_TOQUE_MS && Math.hypot(p.x - t.x, p.y - t.y) <= RAIO_DO_DUPLO_TOQUE_PX) {
          s.ultimoToque = null;
          ultimo.current.aoDuploClique?.(comCampos(e, { clientX: p.x, clientY: p.y }));
        } else {
          s.ultimoToque = { em: agora, x: p.x, y: p.y };
        }
        return;
      }
      if (s.entregue === e.pointerId) {
        s.entregue = null;
        ultimo.current.aoSoltar(e);
      }
    },

    /** O sistema tomou o dedo (gesto do aparelho, notificação): o gesto termina como se tivesse soltado. */
    onPointerCancel(e: EventoDePonteiro<E>) {
      const s = st.current;
      if (e.pointerType !== 'touch') {
        if (s.caneta === e.pointerId) s.caneta = null;
        ultimo.current.aoSoltar(e);
        return;
      }
      s.dedos.delete(e.pointerId);
      if (s.pendente?.id === e.pointerId) s.pendente = null;
      if (s.arrasteDaVista?.id === e.pointerId) s.arrasteDaVista = null;
      if (s.pinca && s.dedos.size < 2) s.pinca = null;
      if (s.entregue === e.pointerId) {
        s.entregue = null;
        ultimo.current.aoSoltar(e);
      }
    },

    onDoubleClick(e: React.MouseEvent<E>) {
      if (st.current.ultimoFoiDedo) return;
      ultimo.current.aoDuploClique?.(e);
    },
  };
}
