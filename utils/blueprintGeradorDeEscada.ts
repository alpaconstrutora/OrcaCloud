import {
  desnivelDaEscada,
  medirEscada,
  point,
  type BlueprintModel,
  type Command,
  type Escada,
  type ObjectId,
  type Point,
  type ProtecaoDaEscada,
} from './blueprintKernel';
import { avaliarRegrasDaEscada, REGRAS_SEMENTE, type Regra, type ResultadoDeRegra } from './blueprintRegras';
import { larguraExigida } from './blueprintSaidasIncendio';
import { ambienteNoPonto } from './blueprintAmbienteNoPonto';
import { anelInternoDoAmbiente } from './blueprintMobiliario';

/**
 * GERADOR DE ESCADAS (F2 do plano `docs/planos/2026-12-16-gerador-de-escadas.md`, 16/12/2026).
 *
 * Recebe um RETÂNGULO livre (a caixa da escada) e o pavimento; devolve as escadas que cabem nele, ordenadas. Puro:
 * nada é gravado — cada candidato traz o comando `AddEscada` para quem aplicar (a tela, a casa automática, o
 * pavimento tipo: um gerador só).
 *
 * ─── QUEM DECIDE O QUE VALE: AS REGRAS, NÃO ESTE ARQUIVO ────────────────────
 *
 * Nenhuma faixa de norma mora aqui. O gerador VARRE (espelhos de 15 a 20 cm, Blondel de 60 a 68 cm — só a janela da
 * busca) e cada combinação passa pelo MESMO motor da Legislação (`avaliarRegrasDaEscada`): IT 08 do CBMMG e NBR 9050
 * na semente, município e organização em `pedido.regras`. Regra ERRO violada descarta; AVISO só rebaixa. Trocar a
 * regra (o código de obras de Cambuí, F5) muda o que o gerador entrega sem mudar uma linha daqui.
 *
 * ─── A ALTURA E A CONTA QUE FECHA ───────────────────────────────────────────
 *
 * A altura é a do kernel (`desnivelDaEscada`: de piso ACABADO a piso acabado, pelas camadas dos ambientes). O gerador
 * escolhe `n` espelhos e a pisada `P` (mm inteiro); o eixo é montado com cada lance medindo exatamente `(k − 1) × P`,
 * e o alvo de espelho `round(H / n)` faz o kernel chegar ao mesmo `n` — a contagem continua derivada, nunca gravada.
 *
 * ─── FORMAS ─────────────────────────────────────────────────────────────────
 *
 * RETA (um lance, ou dois com patamar alinhado do tamanho da largura), L (patamar quadrado na dobra) e U (patamar que
 * junta os dois lances, com 10 cm entre eles — IT 08 5.7.2.1 c), nas 8 posições da caixa (2 orientações × 2 sentidos
 * × 2 lados). Leque e caracol ficam fora: o degrau deixa de ser retângulo.
 */

/** A caixa livre: canto `origem`, eixo do comprimento girado `anguloGraus` (anti-horário) a partir do x do desenho. */
export interface AreaDaEscada {
  origem: Point;
  anguloGraus: number;
  comprimentoMm: number;
  larguraMm: number;
}

export interface PedidoDeEscada {
  /** O pavimento de partida. Chega ao próximo acima. */
  levelId: ObjectId;
  area: AreaDaEscada;
  /** Largura mínima pedida (a maior entre esta, a das regras e a da população vale). */
  larguraMinMm?: number;
  /** IT 08 5.4: a população que desce por ela e a divisão — a largura em unidades de passagem (`larguraExigida`). */
  populacao?: { pessoas: number; divisao: string | null };
  /** Escada de emergência: a proteção (NE, EP…). Ausente = escada comum (casa, ou privativa dentro de unidade). */
  protecao?: ProtecaoDaEscada;
  /** As regras do LUGAR da planta (`regrasDoLugar`: semente, leis do estado/município, organização). Ausente = só a semente. */
  regras?: readonly Regra[];
  /**
   * A caixa é um AMBIENTE ou um NÚCLEO (F4a, 16/12/2026): reserva dentro dela piso livre da largura da escada antes do
   * 1º degrau e depois do último — sem isso a partida e a chegada encostam na parede. Ausente = a caixa é só a escada
   * (os dois cantos da tela: quem desenha decide onde fica o acesso).
   */
  comAcesso?: boolean;
  /** Só estas formas (F4b: o núcleo da casa é de escada em U). Ausente = reta, L e U. */
  formas?: readonly FormaDaEscada[];
}

export type FormaDaEscada = 'RETA' | 'L' | 'U';

export interface CandidatoDeEscada {
  forma: FormaDaEscada;
  /** O que aplicar: um `AddEscada` (com `comPatamares` quando há mais de um lance). */
  comando: Extract<Command, { type: 'AddEscada' }>;
  espelhos: number;
  espelhoMm: number;
  pisoMm: number;
  /** 2 × espelho + piso. */
  blondelMm: number;
  /** Espelhos de cada lance, na ordem de subida. */
  lances: number[];
  patamares: number;
  larguraMm: number;
  /** A caixa ocupada, no sentido do comprimento e da largura da área. */
  ocupacao: { comprimentoMm: number; larguraMm: number };
  /** Nenhuma regra violada (nem aviso). */
  conforme: boolean;
  /** Regras de AVISO violadas — rebaixam, não descartam. */
  avisos: ResultadoDeRegra[];
}

export interface ResultadoDoGerador {
  /** A altura vencida (piso acabado a piso acabado), mm. */
  alturaMm: number;
  candidatos: CandidatoDeEscada[];
  /** Sem candidato: o que falta, em palavras ("faltam 35 cm de comprimento"). `null` com candidato. */
  faltando: string | null;
}

/** IT 08 CBMMG 5.7.2.1 c: 10 cm entre lances paralelos. */
/**
 * O vão entre os lanços do U, na ordem em que se tenta (18/12/2026): primeiro o de 10 cm (IT 08 CBMMG 5.7.2.1 c), e só
 * se nada couber, sem vão — quem aceita ou recusa os 0 cm é a regra do lugar (a IT 08 recusa na escada coletiva de MG;
 * a privativa e a casa aceitam). Assim, o que já cabia com 10 cm não muda.
 */
const VAOS_ENTRE_LANCES_MM = [100, 0];
/** Larguras tentadas, da menor para a maior (a primeira em que alguma escada passa nas regras vence). */
const LARGURAS_DA_BUSCA_MM = [800, 900, 1000, 1100, 1200, 1500];
/** Janela da BUSCA — não é norma: quem aceita ou recusa são as regras. */
const ESPELHO_DA_BUSCA_MM = { min: 150, max: 200 };
const BLONDEL_DA_BUSCA_MM = { min: 600, max: 680 };

interface Desenho {
  forma: FormaDaEscada;
  lances: number[];
  /** Eixo no sistema LOCAL da caixa da forma (canto em 0,0). */
  pontos: Point[];
  bx: number;
  by: number;
}

/**
 * O eixo de cada forma com lances de `(k − 1) × P` — ver o cabeçalho. `w` par: o eixo fica em mm inteiro. `a` = o
 * acesso (piso livre antes da partida e depois da chegada, dentro da caixa); 0 = a caixa é só a escada.
 */
function desenhar(forma: FormaDaEscada, lances: number[], P: number, w: number, a = 0, vao = VAOS_ENTRE_LANCES_MM[0]): Desenho {
  const runs = lances.map((k) => (k - 1) * P);
  const h = w / 2;
  if (forma === 'RETA') {
    const pontos: Point[] = [point(a, h)];
    let x = a;
    runs.forEach((r, i) => {
      x += r;
      if (i < runs.length - 1) {
        // Patamar alinhado do tamanho da largura (o padrão do kernel quando `patamarMm` falta): o vértice no meio dele.
        pontos.push(point(x + h, h));
        x += w;
      }
    });
    pontos.push(point(x, h));
    return { forma, lances, pontos, bx: x + a, by: w };
  }
  const [r1, r2] = runs;
  if (forma === 'L') {
    return { forma, lances, pontos: [point(a, h), point(a + r1 + h, h), point(a + r1 + h, w + r2)], bx: a + r1 + w, by: w + r2 + a };
  }
  // U: o 2º lance volta; se for mais longo que o 1º, a forma inteira anda para caber a partir do 0. Partida e chegada
  // ficam do mesmo lado: uma faixa de acesso serve as duas.
  const desloca = a + Math.max(0, r2 - r1);
  const y2 = h + w + vao;
  return {
    forma,
    lances,
    pontos: [point(desloca, h), point(desloca + r1 + h, h), point(desloca + r1 + h, y2), point(desloca + r1 - r2, y2)],
    bx: a + Math.max(r1, r2) + w,
    by: 2 * w + vao,
  };
}

/** As divisões em lances de cada forma, da mais equilibrada para a menos. */
function divisoes(forma: FormaDaEscada, n: number): number[][] {
  const metade = (): number[][] => {
    const saida: number[][] = [];
    for (let d = 0; d <= n; d++) {
      for (const k1 of d === 0 ? [Math.ceil(n / 2)] : [Math.ceil(n / 2) + d, Math.ceil(n / 2) - d]) {
        const k2 = n - k1;
        if (k1 >= 1 && k2 >= 1 && !saida.some((s) => s[0] === k1)) saida.push([k1, k2]);
      }
    }
    return saida;
  };
  if (forma === 'RETA') return [[n], [Math.ceil(n / 2), Math.floor(n / 2)]];
  return metade();
}

/** As 8 posições: orientação (a forma ao longo do comprimento ou da largura) × espelho no comprimento × na largura. */
const VARIANTES = [0, 1].flatMap((orient) => [0, 1].flatMap((fx) => [0, 1].map((fy) => ({ orient, fx, fy }))));
type Variante = (typeof VARIANTES)[number];

function caixaNaArea(d: Desenho, v: Variante): { c: number; l: number } {
  return v.orient === 0 ? { c: d.bx, l: d.by } : { c: d.by, l: d.bx };
}

function noDesenho(d: Desenho, v: Variante, area: AreaDaEscada): Point[] {
  const a = (area.anguloGraus * Math.PI) / 180;
  const ux = { x: Math.cos(a), y: Math.sin(a) };
  const uy = { x: -Math.sin(a), y: Math.cos(a) };
  return d.pontos.map((p) => {
    let X = v.orient === 0 ? p.x : p.y;
    let Y = v.orient === 0 ? p.y : p.x;
    if (v.fx) X = area.comprimentoMm - X;
    if (v.fy) Y = area.larguraMm - Y;
    return point(Math.round(area.origem.x + X * ux.x + Y * uy.x), Math.round(area.origem.y + X * ux.y + Y * uy.y));
  });
}

const cabe = (d: Desenho, v: Variante, area: AreaDaEscada) => {
  const { c, l } = caixaNaArea(d, v);
  return c <= area.comprimentoMm && l <= area.larguraMm;
};

interface Avaliado {
  escada: Escada;
  avisos: ResultadoDeRegra[];
}

/** A escada VIRTUAL (fora do modelo) pelo motor de regras. `null` = alguma regra ERRO violada, ou o kernel não chegou aos lances pedidos. */
function avaliarEscada(model: BlueprintModel, pedido: PedidoDeEscada, regras: readonly Regra[], d: Desenho, pontos: Point[], w: number, alvo: number): Avaliado | null {
  const escada: Escada = {
    id: '__gerador_de_escada__',
    uid: '__gerador_de_escada__',
    levelId: pedido.levelId,
    tipo: 'ESCADA',
    pontos,
    larguraMm: w,
    alvoEspelhoMm: alvo,
    rotulo: null,
    ...(d.lances.length > 1 ? { comPatamares: true as const } : {}),
    ...(pedido.protecao ? { protecao: pedido.protecao } : {}),
  };
  const med = medirEscada(model, escada);
  if (med.degraus !== d.lances.reduce((t, k) => t + k, 0) || med.lances.map((l) => l.degraus).join() !== d.lances.join()) return null;
  const violadas = avaliarRegrasDaEscada(model, escada, regras).filter((r) => r.estado === 'VIOLADA');
  if (violadas.some((r) => r.regra.severidade === 'ERRO')) return null;
  return { escada, avisos: violadas.filter((r) => r.regra.severidade === 'AVISO') };
}

const FORMAS: FormaDaEscada[] = ['RETA', 'L', 'U'];
const NOME_DA_FORMA: Record<FormaDaEscada, string> = { RETA: 'reta', L: 'em L', U: 'em U' };
const metros = (mm: number) => (mm / 1000).toFixed(2).replace('.', ',');

export function gerarEscadas(model: BlueprintModel, pedido: PedidoDeEscada): ResultadoDoGerador {
  const [vaoPadrao, ...reservas] = VAOS_ENTRE_LANCES_MM;
  const primeiro = gerarComVao(model, pedido, vaoPadrao);
  // Nada coube com o vão de 10 cm: o U sem vão, se as regras do lugar aceitarem (a privativa e a casa aceitam). O
  // "falta" continua o da 1ª tentativa — é a medida que a regra mais exigente pede.
  const formasU = (pedido.formas ?? FORMAS).filter((f) => f === 'U');
  if (primeiro.candidatos.length > 0 || formasU.length === 0) return primeiro;
  for (const vao of reservas) {
    const outro = gerarComVao(model, { ...pedido, formas: formasU }, vao);
    if (outro.candidatos.length > 0) return outro;
  }
  return primeiro;
}

function gerarComVao(model: BlueprintModel, pedido: PedidoDeEscada, vao: number): ResultadoDoGerador {
  const { area } = pedido;
  const regras = pedido.regras ?? REGRAS_SEMENTE;

  // A altura pelo kernel, com a escada provisória no centro da caixa (as camadas de piso dos ambientes de lá).
  const a = (area.anguloGraus * Math.PI) / 180;
  const centro = point(
    Math.round(area.origem.x + (area.comprimentoMm / 2) * Math.cos(a) - (area.larguraMm / 2) * Math.sin(a)),
    Math.round(area.origem.y + (area.comprimentoMm / 2) * Math.sin(a) + (area.larguraMm / 2) * Math.cos(a)),
  );
  const provisoria: Escada = { id: '__gerador_de_escada__', uid: '__gerador_de_escada__', levelId: pedido.levelId, tipo: 'ESCADA', pontos: [centro, point(centro.x + 1, centro.y)], larguraMm: 1000, alvoEspelhoMm: 175, rotulo: null };
  const H = Math.round(desnivelDaEscada(model, provisoria));
  if (H <= 0) return { alturaMm: H, candidatos: [], faltando: 'Não há altura a vencer: não existe pavimento acima deste.' };

  // Larguras: a pedida e a da população são o piso da busca.
  const base = Math.max(pedido.larguraMinMm ?? 0, pedido.populacao ? larguraExigida(pedido.populacao.pessoas, pedido.populacao.divisao, 'escada').larguraMm : 0);
  const larguras = [...new Set([...LARGURAS_DA_BUSCA_MM, base].filter((x) => x > 0 && x >= base).map((x) => x + (x % 2)))].sort((x, y) => x - y);

  const nMin = Math.max(2, Math.ceil(H / ESPELHO_DA_BUSCA_MM.max));
  const nMax = Math.max(nMin, Math.floor(H / ESPELHO_DA_BUSCA_MM.min));

  // Para o "nada cabe": a menor caixa entre as combinações que passam nas regras.
  let menorFalta: { falta: number; caixa: { c: number; l: number }; d: Desenho } | null = null;

  for (const w of larguras) {
    // ── 1. PROPORÇÕES: quais (forma, n, P) as regras aceitam (posição de referência, cabendo ou não) ──────────
    const aceitas = new Map<string, { forma: FormaDaEscada; n: number; lances: number; pisos: number[] }>();
    const blondels: number[] = [];
    for (const forma of pedido.formas ?? FORMAS) {
      for (let n = nMin; n <= nMax; n++) {
        const E = H / n;
        const alvo = Math.round(E);
        // A reta em um lance e em dois (com patamar); L e U pela divisão mais equilibrada.
        const referencias = forma === 'RETA' ? divisoes('RETA', n) : [divisoes(forma, n)[0]];
        for (let P = Math.ceil(BLONDEL_DA_BUSCA_MM.min - 2 * E); P <= Math.floor(BLONDEL_DA_BUSCA_MM.max - 2 * E); P++) {
          for (const ls of referencias) {
            const d = desenhar(forma, ls, P, w, pedido.comAcesso ? w : 0, vao);
            if (!avaliarEscada(model, pedido, regras, d, noDesenho(d, VARIANTES[0], area), w, alvo)) continue;
            const chave = `${forma}|${ls.length}|${n}`;
            const item = aceitas.get(chave) ?? { forma, n, lances: ls.length, pisos: [] };
            item.pisos.push(P);
            aceitas.set(chave, item);
            blondels.push(2 * E + P);
            // As duas orientações (os espelhos não mudam a caixa).
            for (const v of [VARIANTES[0], VARIANTES[4]]) {
              const caixa = caixaNaArea(d, v);
              const falta = Math.max(0, caixa.c - area.comprimentoMm) + Math.max(0, caixa.l - area.larguraMm);
              if (!menorFalta || falta < menorFalta.falta) menorFalta = { falta, caixa, d };
            }
          }
        }
      }
    }
    if (aceitas.size === 0) continue;
    const centroDoBlondel = (Math.min(...blondels) + Math.max(...blondels)) / 2;

    // ── 2. ENCAIXE: a pisada mais perto do centro da faixa aceita QUE CABE; divisões e posições que cabem, conferidas
    // de novo. Só a do centro não basta: com a faixa larga (NBR 9050 sem a IT 08, Blondel 63–65), o centro alonga o lance
    // e a escada deixa de caber numa caixa onde a pisada menor, também aceita, cabe (16/12/2026).
    const melhores = new Map<string, CandidatoDeEscada>();
    for (const { forma, n, lances, pisos } of aceitas.values()) {
      const meio = (Math.min(...pisos) + Math.max(...pisos)) / 2;
      const pisosDoCentroParaFora = [...new Set(pisos)].sort((a, b) => Math.abs(a - meio) - Math.abs(b - meio) || a - b);
      const E = H / n;
      const candidatasDeDivisao = forma === 'RETA' ? [divisoes('RETA', n)[lances - 1]] : divisoes(forma, n);
      for (const v of VARIANTES) {
        posicao: for (const P of pisosDoCentroParaFora) for (const ls of candidatasDeDivisao) {
          const d = desenhar(forma, ls, P, w, pedido.comAcesso ? w : 0, vao);
          if (!cabe(d, v, area)) continue;
          const pontos = noDesenho(d, v, area);
          const av = avaliarEscada(model, pedido, regras, d, pontos, w, Math.round(E));
          if (!av) continue;
          const { c, l } = caixaNaArea(d, v);
          const cand: CandidatoDeEscada = {
            forma,
            comando: {
              type: 'AddEscada',
              levelId: pedido.levelId,
              pontos,
              larguraMm: w,
              alvoEspelhoMm: Math.round(E),
              ...(ls.length > 1 ? { comPatamares: true } : {}),
              ...(pedido.protecao ? { protecao: pedido.protecao } : {}),
            },
            espelhos: n,
            espelhoMm: E,
            pisoMm: P,
            blondelMm: 2 * E + P,
            lances: ls,
            patamares: ls.length - 1,
            larguraMm: w,
            ocupacao: { comprimentoMm: c, larguraMm: l },
            conforme: av.avisos.length === 0,
            avisos: av.avisos,
          };
          // Uma por forma, número de lances e posição: a de melhor ordem (n diferentes competem aqui).
          const chave = `${forma}|${ls.length}|${v.orient}${v.fx}${v.fy}`;
          const atual = melhores.get(chave);
          if (!atual || comparar(cand, atual, centroDoBlondel) < 0) melhores.set(chave, cand);
          break posicao;
        }
      }
    }
    if (melhores.size === 0) continue;

    const vistos = new Set<string>();
    const candidatos = [...melhores.values()]
      .sort((x, y) => comparar(x, y, centroDoBlondel))
      .filter((c) => {
        const k = JSON.stringify(c.comando.pontos);
        if (vistos.has(k)) return false;
        vistos.add(k);
        return true;
      });
    return { alturaMm: H, candidatos, faltando: null };
  }

  if (!menorFalta) {
    return { alturaMm: H, candidatos: [], faltando: `Nenhuma combinação de espelho e piso atende às regras para vencer ${metros(H)} m.` };
  }
  const { caixa, d } = menorFalta;
  const c = Math.max(0, caixa.c - area.comprimentoMm);
  const l = Math.max(0, caixa.l - area.larguraMm);
  const partes = [c > 0 ? `${Math.ceil(c / 10)} cm de comprimento` : null, l > 0 ? `${Math.ceil(l / 10)} cm de largura` : null].filter(Boolean);
  return {
    alturaMm: H,
    candidatos: [],
    faltando: `Nenhuma escada cabe em ${metros(area.comprimentoMm)} × ${metros(area.larguraMm)} m: a menor (${NOME_DA_FORMA[d.forma]}, ${d.lances.join(' + ')} espelhos) pede ${metros(caixa.c)} × ${metros(caixa.l)} m — faltam ${partes.join(' e ')}.`,
  };
}

/** A ORDEM do plano: conforme primeiro; depois Blondel mais perto do centro da faixa aceita, menos patamares, menor área. */
function comparar(a: CandidatoDeEscada, b: CandidatoDeEscada, centroDoBlondel: number): number {
  return (
    a.avisos.length - b.avisos.length ||
    Math.round(Math.abs(a.blondelMm - centroDoBlondel)) - Math.round(Math.abs(b.blondelMm - centroDoBlondel)) ||
    a.patamares - b.patamares ||
    a.ocupacao.comprimentoMm * a.ocupacao.larguraMm - b.ocupacao.comprimentoMm * b.ocupacao.larguraMm
  );
}

/** A caixa por DOIS CANTOS (a tela, como o shaft): alinhada aos eixos, origem no menor canto. */
export function areaDaCaixa(a: Point, b: Point): AreaDaEscada {
  return {
    origem: point(Math.min(a.x, b.x), Math.min(a.y, b.y)),
    anguloGraus: 0,
    comprimentoMm: Math.abs(b.x - a.x),
    larguraMm: Math.abs(b.y - a.y),
  };
}

/**
 * A caixa pelo AMBIENTE (duplo clique dentro dele): só quando o anel é um retângulo — girado ou não, com vértices no
 * meio dos lados descontados. Outro formato devolve `null` (a escada não cabe "no ambiente" sem saber em que parte).
 */
export function areaDoAmbiente(anel: readonly Point[]): AreaDaEscada | null {
  // Tira os vértices alinhados (o ambiente costuma ter um onde uma parede encosta no meio do lado).
  const cantos = anel.filter((p, i) => {
    const a = anel[(i - 1 + anel.length) % anel.length];
    const b = anel[(i + 1) % anel.length];
    const lab = Math.hypot(b.x - a.x, b.y - a.y);
    const desvio = lab > 0 ? Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / lab : 0;
    return desvio > 1;
  });
  if (cantos.length !== 4) return null;
  for (let i = 0; i < 4; i++) {
    const a = cantos[i];
    const b = cantos[(i + 1) % 4];
    const c = cantos[(i + 2) % 4];
    const u = { x: b.x - a.x, y: b.y - a.y };
    const v = { x: c.x - b.x, y: c.y - b.y };
    const lu = Math.hypot(u.x, u.y);
    const lv = Math.hypot(v.x, v.y);
    if (lu < 1 || lv < 1 || Math.abs(u.x * v.x + u.y * v.y) / (lu * lv) > 0.002) return null;
  }
  // Anti-horário: a normal à esquerda do primeiro lado aponta para dentro.
  const dobro = cantos.reduce((t, p, i) => {
    const q = cantos[(i + 1) % 4];
    return t + p.x * q.y - q.x * p.y;
  }, 0);
  const [p0, p1, p2] = dobro > 0 ? cantos : [...cantos].reverse();
  return {
    origem: point(p0.x, p0.y),
    anguloGraus: (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI,
    comprimentoMm: Math.floor(Math.hypot(p1.x - p0.x, p1.y - p0.y)),
    larguraMm: Math.floor(Math.hypot(p2.x - p1.x, p2.y - p1.y)),
  };
}

/**
 * O duplo clique da tela: o ambiente sob o ponto vira a caixa — pela FACE das paredes (o anel do ambiente é o eixo
 * delas; a escada no eixo entraria meia parede), COM ACESSO (piso livre na partida e na chegada). Sem ambiente ou
 * ambiente não retangular: o motivo, para a tela dizer.
 */
export function caixaDoAmbienteNoPonto(model: BlueprintModel, levelId: ObjectId, ponto: Point): { area: AreaDaEscada; titulo: string; comAcesso: true } | { motivo: string } {
  const amb = ambienteNoPonto(model.spaces.filter((s) => s.levelId === levelId), ponto);
  if (!amb) return { motivo: 'Nenhum ambiente nesse ponto. Marque a caixa da escada por dois cantos.' };
  const nome = amb.name || 'O ambiente';
  const area = areaDoAmbiente(anelInternoDoAmbiente(amb, model.walls.filter((w) => w.levelId === levelId)));
  if (!area) return { motivo: `${nome} não é retangular. Marque a caixa da escada por dois cantos.` };
  // O cômodo inteiro: a escada deixa piso livre na partida e na chegada (`comAcesso`).
  return { area, titulo: nome, comAcesso: true };
}

/**
 * A MESMA escada noutro pavimento (F4c-2b, 16/12/2026): o térreo e os subsolos do prédio repetem a escada do tipo. Leva
 * todos os campos do desenho (patamares, proteção, modelo, materiais) — as cópias à mão perdiam `comPatamares` e a
 * proteção. Não leva o destino (`ateLevelId`: quem copia diz onde chega) nem a cota da calçada (`desdeCotaMm`: é do
 * pavimento de origem).
 */
export function copiaDaEscada(e: Escada, levelId: ObjectId): Extract<Command, { type: 'AddEscada' }> {
  return {
    type: 'AddEscada',
    levelId,
    tipo: e.tipo,
    pontos: e.pontos.map((p) => ({ ...p })),
    larguraMm: e.larguraMm,
    alvoEspelhoMm: e.alvoEspelhoMm,
    rotulo: e.rotulo ?? null,
    ...(e.protecao ? { protecao: e.protecao } : {}),
    ...(e.veicular ? { veicular: true } : {}),
    ...(e.comPatamares ? { comPatamares: true } : {}),
    ...(e.patamarMm !== undefined ? { patamarMm: e.patamarMm } : {}),
    ...(e.alvoBlondelMm !== undefined ? { alvoBlondelMm: e.alvoBlondelMm } : {}),
    ...(e.modelo ? { modelo: e.modelo } : {}),
    ...(e.materiais ? { materiais: { ...e.materiais } } : {}),
  };
}

/**
 * A melhor escada do gerador numa caixa de 4 cantos (girada ou não) — o núcleo do prédio (F4c-2b). Com acesso na
 * partida e na chegada (a caixa é o espaço da escada no núcleo, não só a escada). Não cabe: o motivo do gerador.
 */
export function escadaNaCaixa(
  model: BlueprintModel,
  levelId: ObjectId,
  anel: readonly Point[],
  opcoes: { larguraMinMm?: number; rotulo: string; regras?: readonly Regra[] },
): { comando: Extract<Command, { type: 'AddEscada' }> } | { motivo: string } {
  const area = areaDoAmbiente(anel);
  if (!area) return { motivo: 'A caixa da escada não é retangular.' };
  const r = gerarEscadas(model, { levelId, area, comAcesso: true, ...(opcoes.larguraMinMm ? { larguraMinMm: opcoes.larguraMinMm } : {}), ...(opcoes.regras ? { regras: opcoes.regras } : {}) });
  const melhor = r.candidatos[0];
  if (!melhor) return { motivo: r.faltando ?? 'Nenhuma escada coube na caixa.' };
  return { comando: { ...melhor.comando, levelId, rotulo: opcoes.rotulo } };
}

/**
 * O ALVO DE BLONDEL da escada desenhada à mão (18/12/2026): o centro da faixa de `2E + P` que as regras do lugar aceitam
 * para esta escada — partindo do mesmo ponto, com a mesma largura e o mesmo espelho, numa reta longa o bastante para
 * qualquer pisada. Só contam as regras que falam do degrau (`blondel`, `piso`); largura, lance e patamar são do desenho.
 * Se a faixa toda for recusada (regras que se contradizem), vale só Blondel; se nem assim, 640 mm (o meio de 63–65).
 * Quem decide são as regras: a mesma escada dá 635 em MG (IT 08: 63–64) e 640 onde só vale a NBR 9050 (63–65).
 */
export function alvoDeBlondelDaEscada(
  model: BlueprintModel,
  escada: Pick<Escada, 'levelId' | 'pontos' | 'larguraMm' | 'alvoEspelhoMm'> & Partial<Pick<Escada, 'protecao' | 'ateLevelId'>>,
  regras: readonly Regra[],
): number {
  const [p0, p1] = escada.pontos;
  const c = p0 && p1 ? Math.hypot(p1.x - p0.x, p1.y - p0.y) : 0;
  const dir = c > 0 ? { x: (p1.x - p0.x) / c, y: (p1.y - p0.y) / c } : { x: 1, y: 0 };
  const provisoria: Escada = {
    id: '__alvo_de_blondel__',
    uid: '__alvo_de_blondel__',
    levelId: escada.levelId,
    tipo: 'ESCADA',
    pontos: [p0, p0],
    larguraMm: escada.larguraMm,
    alvoEspelhoMm: escada.alvoEspelhoMm,
    rotulo: null,
    ...(escada.protecao ? { protecao: escada.protecao } : {}),
    ...(escada.ateLevelId ? { ateLevelId: escada.ateLevelId } : {}),
  };
  const n = medirEscada(model, { ...provisoria, pontos: [p0, point(p0.x + dir.x, p0.y + dir.y)] }).degraus;
  const comprimento = (n + 2) * 800;
  provisoria.pontos = [p0, point(Math.round(p0.x + dir.x * comprimento), Math.round(p0.y + dir.y * comprimento))];

  const doDegrau = regras.filter((r) => r.escopo === 'ESCADA' && /\b(blondel|blondel_max|piso|piso_max)\b/.test(r.expressao));
  const faixa = (lista: readonly Regra[]) => {
    const aceitos: number[] = [];
    for (let alvo = 550; alvo <= 720; alvo++) {
      // AVISO também recusa: é a faixa de conforto (a da casa só tem aviso) — o alvo é o meio do que nada reclama.
      const violada = avaliarRegrasDaEscada(model, { ...provisoria, alvoBlondelMm: alvo }, lista).some((r) => r.estado === 'VIOLADA');
      if (!violada) aceitos.push(alvo);
    }
    return aceitos;
  };
  let aceitos = faixa(doDegrau);
  if (aceitos.length === 0) aceitos = faixa(doDegrau.filter((r) => /\bblondel/.test(r.expressao)));
  if (aceitos.length === 0) return 640;
  return Math.round((aceitos[0] + aceitos[aceitos.length - 1]) / 2);
}
