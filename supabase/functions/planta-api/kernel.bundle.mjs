// GERADO por scripts/build-planta-api-kernel.mjs — não editar. Reexporta o kernel da Planta Inteligente para a Edge Function planta-api.

// utils/blueprintKernel/units.ts
var KERNEL_VERSION = "blueprint-kernel-ts-0.138.0";
var DEFAULT_TOLERANCE_MM = 5;
var MAX_COORD_MM = 1e6;
var KernelError = class extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "KernelError";
  }
};
function roundToMm(value) {
  if (!Number.isFinite(value)) {
    throw new KernelError("NON_FINITE", `Coordenada n\xE3o finita: ${value}`);
  }
  return (value < 0 ? -Math.round(-value) : Math.round(value)) + 0;
}
function isIntegerMm(value) {
  return Number.isInteger(value) && Math.abs(value) <= MAX_COORD_MM;
}
function assertIntegerMm(value, field) {
  if (!isIntegerMm(value)) {
    throw new KernelError(
      "NOT_INTEGER_MM",
      `${field} deve ser mil\xEDmetro inteiro dentro de \xB1${MAX_COORD_MM}; recebido ${value}`
    );
  }
  return value + 0;
}

// utils/blueprintKernel/geom.ts
function point(x, y) {
  return { x: assertIntegerMm(x, "x"), y: assertIntegerMm(y, "y") };
}
function pointsEqual(p, q) {
  return p.x === q.x && p.y === q.y;
}
function pointKey(p) {
  return `${p.x},${p.y}`;
}
function cross(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}
function orientation(a, b, c) {
  const v = cross(a, b, c);
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}
function areCollinear(a, b, c) {
  return cross(a, b, c) === 0;
}
function distanceSq(p, q) {
  const dx = p.x - q.x;
  const dy = p.y - q.y;
  return dx * dx + dy * dy;
}
function isBetween(a, b, c) {
  return Math.min(a.x, b.x) <= c.x && c.x <= Math.max(a.x, b.x) && Math.min(a.y, b.y) <= c.y && c.y <= Math.max(a.y, b.y);
}
function isInteriorCut(a, b, c) {
  if (pointsEqual(a, c) || pointsEqual(b, c)) return false;
  return isBetween(a, b, c);
}
function isDegenerate(s2) {
  return pointsEqual(s2.a, s2.b);
}
function intersectSegments(s2, t) {
  if (isDegenerate(s2) || isDegenerate(t)) return { kind: "none" };
  const d1 = orientation(s2.a, s2.b, t.a);
  const d2 = orientation(s2.a, s2.b, t.b);
  const d3 = orientation(t.a, t.b, s2.a);
  const d4 = orientation(t.a, t.b, s2.b);
  if (d1 === 0 && d2 === 0 && d3 === 0 && d4 === 0) {
    const horizontal = Math.abs(s2.b.x - s2.a.x) >= Math.abs(s2.b.y - s2.a.y);
    const key = (p) => horizontal ? p.x : p.y;
    const sLo = key(s2.a) <= key(s2.b) ? s2.a : s2.b;
    const sHi = key(s2.a) <= key(s2.b) ? s2.b : s2.a;
    const tLo = key(t.a) <= key(t.b) ? t.a : t.b;
    const tHi = key(t.a) <= key(t.b) ? t.b : t.a;
    const lo = key(sLo) >= key(tLo) ? sLo : tLo;
    const hi = key(sHi) <= key(tHi) ? sHi : tHi;
    if (key(lo) > key(hi)) return { kind: "none" };
    if (pointsEqual(lo, hi)) return { kind: "point", at: lo };
    return { kind: "overlap", overlap: { a: lo, b: hi } };
  }
  const proper = d1 !== d2 && d3 !== d4;
  const touches = d1 === 0 && isBetween(s2.a, s2.b, t.a) || d2 === 0 && isBetween(s2.a, s2.b, t.b) || d3 === 0 && isBetween(t.a, t.b, s2.a) || d4 === 0 && isBetween(t.a, t.b, s2.b);
  if (!proper && !touches) return { kind: "none" };
  if (d1 === 0 && isBetween(s2.a, s2.b, t.a)) return { kind: "point", at: t.a };
  if (d2 === 0 && isBetween(s2.a, s2.b, t.b)) return { kind: "point", at: t.b };
  if (d3 === 0 && isBetween(t.a, t.b, s2.a)) return { kind: "point", at: s2.a };
  if (d4 === 0 && isBetween(t.a, t.b, s2.b)) return { kind: "point", at: s2.b };
  const r1x = s2.b.x - s2.a.x;
  const r1y = s2.b.y - s2.a.y;
  const r2x = t.b.x - t.a.x;
  const r2y = t.b.y - t.a.y;
  const denom = r1x * r2y - r1y * r2x;
  if (denom === 0) return { kind: "none" };
  const num = (t.a.x - s2.a.x) * r2y - (t.a.y - s2.a.y) * r2x;
  const u = num / denom;
  return {
    kind: "point",
    at: { x: roundToMm(s2.a.x + u * r1x), y: roundToMm(s2.a.y + u * r1y) }
  };
}
var SENO_MINIMO_CANTO = 0.17;
function signedArea(ring) {
  if (ring.length < 3) return 0;
  let twice = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    twice += p.x * q.y - q.x * p.y;
  }
  return twice / 2;
}
function polygonArea(ring) {
  return Math.abs(signedArea(ring));
}
function polygonPerimeter(ring) {
  if (ring.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    total += Math.sqrt(distanceSq(p, q));
  }
  return roundToMm(total);
}
function isCounterClockwise(ring) {
  return signedArea(ring) > 0;
}
function pointInPolygon(ring, p) {
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if (areCollinear(a, b, p) && isBetween(a, b, p)) return true;
  }
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    const straddles = a.y > p.y !== b.y > p.y;
    if (!straddles) continue;
    const xCross = (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x;
    if (p.x < xCross) inside = !inside;
  }
  return inside;
}
function cantosDaParede(a, b, espessuraMm, avancoAMm = 0, avancoBMm = 0) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const comp = Math.hypot(dx, dy);
  if (comp === 0) return [];
  const ux = dx / comp;
  const uy = dy / comp;
  const nx = -uy;
  const ny = ux;
  const meia = espessuraMm / 2;
  const pa = { x: a.x - ux * avancoAMm, y: a.y - uy * avancoAMm };
  const pb = { x: b.x + ux * avancoBMm, y: b.y + uy * avancoBMm };
  return [
    point(roundToMm(pa.x + nx * meia), roundToMm(pa.y + ny * meia)),
    point(roundToMm(pb.x + nx * meia), roundToMm(pb.y + ny * meia)),
    point(roundToMm(pb.x - nx * meia), roundToMm(pb.y - ny * meia)),
    point(roundToMm(pa.x - nx * meia), roundToMm(pa.y - ny * meia))
  ];
}
function interiorPoint(ring, holes = [], porFolga = false) {
  const dentro = (p) => pointInPolygon(ring, p) && !holes.some((h) => pointInPolygon(h, p));
  let duasVezes = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const f = a.x * b.y - b.x * a.y;
    duasVezes += f;
    cx += (a.x + b.x) * f;
    cy += (a.y + b.y) * f;
  }
  if (duasVezes !== 0) {
    const centroide = point(Math.round(cx / (3 * duasVezes)), Math.round(cy / (3 * duasVezes)));
    if (dentro(centroide)) return centroide;
  }
  const ys = [...new Set([...ring, ...holes.flat()].map((p) => p.y))].sort((a, b) => a - b);
  let melhor = null;
  let maiorVao = -1;
  let maiorFolga = -1;
  const folgaAteABorda = (p) => {
    let d = Infinity;
    for (const anel of [ring, ...holes]) {
      for (let j = 0; j < anel.length; j++) {
        const a = anel[j];
        const b = anel[(j + 1) % anel.length];
        const L2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
        const t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / L2)) : 0;
        d = Math.min(d, Math.hypot(p.x - (a.x + t * (b.x - a.x)), p.y - (a.y + t * (b.y - a.y))));
      }
    }
    return d;
  };
  for (let i = 0; i + 1 < ys.length; i++) {
    const y = Math.round((ys[i] + ys[i + 1]) / 2);
    const xs = [];
    for (const anel of [ring, ...holes]) {
      for (let j = 0; j < anel.length; j++) {
        const a = anel[j];
        const b = anel[(j + 1) % anel.length];
        if (a.y > y === b.y > y) continue;
        xs.push((b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x);
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const vao = xs[k + 1] - xs[k];
      const candidato = point(Math.round((xs[k] + xs[k + 1]) / 2), y);
      if (!dentro(candidato)) continue;
      const f = porFolga ? folgaAteABorda(candidato) : 0;
      if (f < maiorFolga || f === maiorFolga && vao <= maiorVao) continue;
      maiorFolga = f;
      maiorVao = vao;
      melhor = candidato;
    }
  }
  return melhor ?? ring[0] ?? point(0, 0);
}
function canonicalizeRing(ring) {
  if (ring.length === 0) return [];
  let start = 0;
  for (let i = 1; i < ring.length; i++) {
    const p = ring[i];
    const best = ring[start];
    if (p.x < best.x || p.x === best.x && p.y < best.y) start = i;
  }
  const rotated = [...ring.slice(start), ...ring.slice(0, start)];
  if (!isCounterClockwise(rotated)) {
    return [rotated[0], ...rotated.slice(1).reverse()];
  }
  return rotated;
}

// utils/blueprintKernel/hash.ts
var K = [
  1116352408,
  1899447441,
  3049323471,
  3921009573,
  961987163,
  1508970993,
  2453635748,
  2870763221,
  3624381080,
  310598401,
  607225278,
  1426881987,
  1925078388,
  2162078206,
  2614888103,
  3248222580,
  3835390401,
  4022224774,
  264347078,
  604807628,
  770255983,
  1249150122,
  1555081692,
  1996064986,
  2554220882,
  2821834349,
  2952996808,
  3210313671,
  3336571891,
  3584528711,
  113926993,
  338241895,
  666307205,
  773529912,
  1294757372,
  1396182291,
  1695183700,
  1986661051,
  2177026350,
  2456956037,
  2730485921,
  2820302411,
  3259730800,
  3345764771,
  3516065817,
  3600352804,
  4094571909,
  275423344,
  430227734,
  506948616,
  659060556,
  883997877,
  958139571,
  1322822218,
  1537002063,
  1747873779,
  1955562222,
  2024104815,
  2227730452,
  2361852424,
  2428436474,
  2756734187,
  3204031479,
  3329325298
];
function rotr(x, n4) {
  return (x >>> n4 | x << 32 - n4) >>> 0;
}
function sha256(message) {
  const bytes = [];
  for (const char of message) {
    const cp = char.codePointAt(0);
    if (cp < 128) bytes.push(cp);
    else if (cp < 2048) bytes.push(192 | cp >> 6, 128 | cp & 63);
    else if (cp < 65536) bytes.push(224 | cp >> 12, 128 | cp >> 6 & 63, 128 | cp & 63);
    else
      bytes.push(
        240 | cp >> 18,
        128 | cp >> 12 & 63,
        128 | cp >> 6 & 63,
        128 | cp & 63
      );
  }
  const bitLength = bytes.length * 8;
  bytes.push(128);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push((i < 4 ? bitLength / 2 ** (8 * i) : 0) & 255);
  const h = [
    1779033703,
    3144134277,
    1013904242,
    2773480762,
    1359893119,
    2600822924,
    528734635,
    1541459225
  ];
  const w = new Array(64);
  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = (bytes[offset + i * 4] << 24 | bytes[offset + i * 4 + 1] << 16 | bytes[offset + i * 4 + 2] << 8 | bytes[offset + i * 4 + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ w[i - 15] >>> 3;
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ w[i - 2] >>> 10;
      w[i] = w[i - 16] + s0 + w[i - 7] + s1 >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = e & f ^ ~e & g;
      const temp1 = hh + S1 + ch + K[i] + w[i] >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = a & b ^ a & c ^ b & c;
      const temp2 = S0 + maj >>> 0;
      hh = g;
      g = f;
      f = e;
      e = d + temp1 >>> 0;
      d = c;
      c = b;
      b = a;
      a = temp1 + temp2 >>> 0;
    }
    h[0] = h[0] + a >>> 0;
    h[1] = h[1] + b >>> 0;
    h[2] = h[2] + c >>> 0;
    h[3] = h[3] + d >>> 0;
    h[4] = h[4] + e >>> 0;
    h[5] = h[5] + f >>> 0;
    h[6] = h[6] + g >>> 0;
    h[7] = h[7] + hh >>> 0;
  }
  return h.map((x) => x.toString(16).padStart(8, "0")).join("");
}
function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value).filter(([, v]) => v !== void 0).sort(([x], [y]) => x < y ? -1 : x > y ? 1 : 0);
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}

// utils/blueprintKernel/identity.ts
function uidDeterministico(semente) {
  const ja = UIDS_JA_CALCULADOS.get(semente);
  if (ja !== void 0) return ja;
  const hex = sha256(semente);
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  const uid = formatarUuid(bytes, 8);
  if (UIDS_JA_CALCULADOS.size >= MAX_UIDS_GUARDADOS) UIDS_JA_CALCULADOS.clear();
  UIDS_JA_CALCULADOS.set(semente, uid);
  return uid;
}
var UIDS_JA_CALCULADOS = /* @__PURE__ */ new Map();
var MAX_UIDS_GUARDADOS = 5e5;
function formatarUuid(b, versao) {
  b[6] = b[6] & 15 | (versao & 15) << 4;
  b[8] = b[8] & 63 | 128;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
var PREFIXO_ROTULO_UID = {
  level: "N",
  wall: "P",
  opening: "V",
  boundary: "L",
  structural: "C",
  /** Água de telhado — T de telhado; `A` colidiria com a leitura de "abertura". */
  roof: "T",
  /** Corte — S de seção; `C` já é o concreto. */
  section: "S",
  /** Eixo da malha — X de eixo; `E` já é a escada. */
  eixo: "X",
  /** Restrição — K (constraint); `R` já é a etiqueta de ambiente. */
  restricao: "K",
  /** Unidade autônoma — U. */
  unidade: "U",
  /** Grupo com origem — G. */
  grupo: "G",
  /** Núcleo vertical (shaft, elevador) — H (hollow). */
  nucleo: "H",
  /** Vaga de garagem — W; `V` já é o vão. */
  vaga: "W",
  /** Componente (mobiliário, louça…) — M de mobiliário. */
  componente: "M",
  /** Guarda-corpo e corrimão — B de balaustrada (G já é o grupo). */
  guardaCorpo: "B",
  /** Muro (0.104.0) — MU: as 26 letras já têm dono, e "M" sozinho é o componente. */
  muro: "MU",
  /** Anotação — A. */
  anotacao: "A",
  /** Vista dependente — D (recorte nomeado de planta). */
  vistaDependente: "D",
  /** Sub-região do terreno — J (jardim; S é o corte, R a etiqueta). */
  subRegiao: "J",
  /** Trecho de rodapé — F (friso; R já é a etiqueta). */
  rodape: "F",
  /** Etapa de obra — Y (linha do tempo). */
  etapa: "Y",
  /** Bloco de massa (Estudo de Massa) — Z, a última livre; M já é o componente. */
  bloco: "Z",
  stair: "E",
  label: "R",
  /**
   * Trecho de instalação — I de instalação.
   *
   * ⚠️ NÃO `T`: já é o telhado. E não `R`, que já é o rótulo de ambiente. Um
   * prefixo repetido faria dois elementos diferentes se chamarem igual na tela,
   * e o rótulo curto existe justamente para alguém dizer "olha o P-3AF5" em voz
   * alta sem ambiguidade.
   */
  trecho: "I",
  /** Terminal de instalação — o ponto. */
  terminal: "O",
  /** Quadro de distribuição — Q. */
  quadro: "Q",
  /** Circuito — X, porque C é o concreto e S é a seção de corte. */
  circuito: "X"
};
function rotuloCurto(uid, familia) {
  return `${PREFIXO_ROTULO_UID[familia]}-${uid.slice(0, 4).toUpperCase()}`;
}

// utils/blueprintKernel/telhado.ts
var AGUA_INCLINACAO_MAX_PCT = 300;
function planoDaAgua(agua) {
  const n4 = agua.pontos.length;
  const i = agua.beiralIndex;
  const a = agua.pontos[i];
  const b = agua.pontos[(i + 1) % n4];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const comp = Math.hypot(dx, dy);
  if (comp === 0) {
    throw new KernelError("DEGENERATE_ROOF", "Beiral de comprimento zero");
  }
  const e = { x: dx / comp, y: dy / comp };
  const antiHorario = signedArea(agua.pontos) > 0;
  const normal = antiHorario ? { x: -e.y, y: e.x } : { x: e.y, y: -e.x };
  const tg = agua.inclinacaoPct / 100;
  return {
    origem: a,
    e,
    n: normal,
    eixoX: { x: normal.y, y: -normal.x },
    tg,
    fator: Math.sqrt(1 + tg * tg)
  };
}
function distanciaAoBeiralMm(agua, p) {
  const plano = planoDaAgua(agua);
  return (p.x - plano.origem.x) * plano.n.x + (p.y - plano.origem.y) * plano.n.y;
}
function alturaNaAgua(agua, p) {
  return agua.baseMm + distanciaAoBeiralMm(agua, p) * (agua.inclinacaoPct / 100);
}
function perfilDaAguaNoPlano(agua) {
  const plano = planoDaAgua(agua);
  return agua.pontos.map((p) => {
    const dx = p.x - plano.origem.x;
    const dy = p.y - plano.origem.y;
    return {
      x: dx * plano.eixoX.x + dy * plano.eixoX.y,
      y: (dx * plano.n.x + dy * plano.n.y) * plano.fator
    };
  });
}
function normalDaAgua(agua) {
  const plano = planoDaAgua(agua);
  return {
    x: -plano.tg * plano.n.x / plano.fator,
    y: -plano.tg * plano.n.y / plano.fator,
    z: 1 / plano.fator
  };
}
var MM2 = 1e6;
function medirAgua(agua) {
  const plano = planoDaAgua(agua);
  const areaProjetadaMm2 = polygonArea(agua.pontos);
  const areaProjetadaM2 = areaProjetadaMm2 / MM2;
  const areaRealM2 = areaProjetadaM2 * plano.fator;
  const n4 = agua.pontos.length;
  const a = agua.pontos[agua.beiralIndex];
  const b = agua.pontos[(agua.beiralIndex + 1) % n4];
  const alturas = agua.pontos.map((p) => alturaNaAgua(agua, p));
  return {
    areaProjetadaM2,
    areaRealM2,
    inclinacaoGraus: Math.atan(plano.tg) * 180 / Math.PI,
    comprimentoBeiralM: Math.hypot(b.x - a.x, b.y - a.y) / 1e3,
    alturaMaximaMm: roundToMm(Math.max(...alturas)),
    formula: `\xE1rea real = \xE1rea projetada \xD7 \u221A(1 + (${agua.inclinacaoPct}/100)\xB2) = ${areaProjetadaM2.toFixed(2)} \xD7 ${plano.fator.toFixed(4)}`
  };
}

// utils/blueprintKernel/model.ts
function faseDe(p) {
  return p.fase ?? "NOVO";
}
function assinaturaDasCamadas(camadas) {
  if (!camadas || camadas.length === 0) return "";
  return camadas.map((c) => `${c.espessuraMm}|${c.itemCode}|${c.funcao}`).join(";");
}
var PARTES_DA_ESQUADRIA = ["CAIXILHO", "FOLHA", "VIDRO", "TRAVESSA"];
var ROTULO_DA_PROTECAO_SOLAR = {
  SEM: "Sem prote\xE7\xE3o",
  PELICULA: "Pel\xEDcula simples",
  PELICULA_CORTINA: "Pel\xEDcula + cortina",
  REFLETIVA_CORTINA: "Pel\xEDcula refletiva + cortina",
  PERSONALIZADA: "Fator de sombreamento declarado"
};
var ROTULO_DO_MECANISMO = {
  FIXA: "Fixa",
  ABRIR: "De abrir",
  CORRER: "De correr",
  BASCULANTE: "Basculante",
  MAXIM_AR: "Maxim-ar",
  PIVOTANTE: "Pivotante",
  CAMARAO: "Camar\xE3o"
};
function modeloDeCorrer(o) {
  if (o.embutida) return "embutida";
  return o.configuracao ? "correr" : "deslizar";
}
function descricaoDaConfiguracao(c) {
  if (!c) return "";
  const folhas = c.folhas.map((f) => ROTULO_DO_MECANISMO[f.mecanismo].toLowerCase()).join(" \xB7 ");
  const n4 = c.folhas.length;
  return `${n4} folha${n4 > 1 ? "s" : ""}: ${folhas}${c.bandeira ? ` + bandeira ${ROTULO_DO_MECANISMO[c.bandeira.mecanismo].toLowerCase()}` : ""}`;
}
function escaparNaChave(valor) {
  return valor.replace(/[\\\|]/g, (c) => "\\" + c);
}
function assinaturaDaEsquadria(o) {
  const nome = escaparNaChave(o.esquadria?.nome ?? "");
  const item = escaparNaChave(o.esquadria?.itemCode ?? "");
  const c = o.configuracao;
  const pano = (p) => p ? `:${p === "CEGO" ? "C" : "V"}` : "";
  const cfg = c ? `|cfg:${c.folhas.map((f) => `${f.mecanismo}${f.larguraPct}${pano(f.pano)}`).join("+")}${c.bandeira ? `/B${c.bandeira.alturaMm}${c.bandeira.mecanismo}${pano(c.bandeira.pano)}` : ""}` : "";
  const emb = o.kind === "sliding" && o.embutida ? "|emb" : "";
  const mats = o.esquadria?.materiais;
  const mat = mats && Object.keys(mats).length > 0 ? `|mat:${PARTES_DA_ESQUADRIA.filter((p) => mats[p]).map((p) => `${p}=${escaparNaChave(mats[p])}`).join(";")}` : "";
  return `${o.kind}|${o.widthMm}|${o.heightMm}|${nome}|${item}${cfg}${emb}${mat}`;
}
function nomeDaEsquadria(o) {
  const cm2 = (mm) => (mm / 10).toFixed(Math.round(mm) % 10 === 0 ? 0 : 1).replace(".", ",");
  return o.esquadria?.nome || `${nomeDaAbertura(o)} ${cm2(o.widthMm)}\xD7${cm2(o.heightMm)}`;
}
function nomeDoTipoDeAbertura(kind, modelo) {
  if (kind === "door") return "Porta";
  if (kind === "window") return "Janela";
  if (kind === "sliding") return modelo === "deslizar" ? "Porta de deslizar" : modelo === "embutida" ? "Porta de correr embutida" : "Porta de correr";
  return "V\xE3o livre";
}
function nomeDaAbertura(o) {
  return nomeDoTipoDeAbertura(o.kind, o.kind === "sliding" ? modeloDeCorrer(o) : void 0);
}
var USOS_DO_AMBIENTE = [
  "SALA",
  "COZINHA",
  "DORMITORIO",
  "SUITE",
  "BANHEIRO",
  "LAVABO",
  "AREA_DE_SERVICO",
  "VARANDA",
  "CIRCULACAO",
  "GARAGEM",
  "ESCRITORIO",
  "DEPOSITO",
  "OUTRO"
];
var TIPO_NBR5410_DO_USO = {
  SALA: "SALA_DORMITORIO",
  COZINHA: "COZINHA_SERVICO",
  DORMITORIO: "SALA_DORMITORIO",
  SUITE: "SALA_DORMITORIO",
  BANHEIRO: "BANHEIRO",
  LAVABO: "BANHEIRO",
  AREA_DE_SERVICO: "COZINHA_SERVICO",
  VARANDA: "VARANDA",
  CIRCULACAO: "OUTRO",
  GARAGEM: "OUTRO",
  ESCRITORIO: "SALA_DORMITORIO",
  DEPOSITO: "OUTRO",
  OUTRO: "OUTRO"
};
function acabamentosDoAmbiente(model, space) {
  if (!space.labelUid) return void 0;
  const etiqueta = (model.labels ?? []).find((l) => l.uid === space.labelUid);
  if (!etiqueta?.semPiso) return etiqueta?.acabamentos;
  return { ...etiqueta.acabamentos?.parede ? { parede: etiqueta.acabamentos.parede } : {}, rodape: null };
}
var FORMA_ESTRUTURAL = {
  PILAR: "PONTO",
  ESTACA: "PONTO",
  BLOCO_COROAMENTO: "PONTO",
  VIGA: "LINHA",
  VIGA_FUNDACAO: "LINHA",
  LAJE: "AREA"
};
function nomeDoTipoEstrutural(kind) {
  if (kind === "PILAR") return "Pilar";
  if (kind === "VIGA") return "Viga";
  if (kind === "LAJE") return "Laje";
  if (kind === "ESTACA") return "Estaca";
  if (kind === "BLOCO_COROAMENTO") return "Bloco de coroamento";
  return "Viga de funda\xE7\xE3o";
}
function contornoEmPlanta(s2) {
  const forma = FORMA_ESTRUTURAL[s2.kind];
  if (forma === "AREA") return s2.pontos.map((p) => ({ ...p }));
  if (forma === "LINHA") return cantosDaParede(s2.pontos[0], s2.pontos[1], s2.larguraMm);
  const c = s2.pontos[0];
  const meiaL = s2.larguraMm / 2;
  const meiaP = (s2.circular ? s2.larguraMm : s2.profundidadeMm) / 2;
  const rad = s2.rotacaoDeg * Math.PI / 180;
  const cos = Math.cos(rad);
  const sen = Math.sin(rad);
  return [
    { dx: -meiaL, dy: -meiaP },
    { dx: meiaL, dy: -meiaP },
    { dx: meiaL, dy: meiaP },
    { dx: -meiaL, dy: meiaP }
  ].map(({ dx, dy }) => ({
    x: roundToMm(c.x + dx * cos - dy * sen),
    y: roundToMm(c.y + dx * sen + dy * cos)
  }));
}
var ROTULO_DO_TIPO_DE_VAGA = { COMUM: "Comum", PCD: "PCD", IDOSO: "Idoso", MOTO: "Moto" };
var ROTULO_DA_FAMILIA_DE_COMPONENTE = { MOBILIARIO: "Mobili\xE1rio", LOUCA: "Lou\xE7a", BANCADA: "Bancada", ARMARIO: "Arm\xE1rio", EQUIPAMENTO: "Equipamento", CLIMATIZACAO: "Climatiza\xE7\xE3o" };
var TIPOS_DE_COMPONENTE = [
  "CAMA_CASAL",
  "CAMA_SOLTEIRO",
  "CRIADO",
  "ARMARIO",
  "ESTANTE",
  "SOFA",
  "POLTRONA",
  "MESA_JANTAR",
  "CADEIRA",
  "RACK",
  "ESCRIVANINHA",
  "BANCADA",
  "BANCADA_SECA",
  "GELADEIRA",
  "FOGAO",
  // TIPOS NOVOS (0.122.0, 12/12/2026): saíram do "Outro" — desenho em planta, modelo 3D procedural e partes próprias.
  "CHURRASQUEIRA",
  "TANQUE",
  "MAQUINA",
  "VASO",
  "LAVATORIO",
  "BOX",
  "BANHEIRA",
  "BIDE",
  "CUBA_APOIO",
  // HVAC MÍNIMO (E11.1): reserva de espaço para equipamento — não é o equipamento
  // dimensionado, é o LUGAR dele, com folga, para o clash pegar cedo.
  "CONDENSADORA",
  "EVAPORADORA",
  "CASA_DE_MAQUINAS",
  "EXAUSTOR",
  // OUTRO (0.120.0, frente 3c): a peça GENÉRICA — caixa com o nome do modelo dentro — para o que ainda não tem tipo
  // próprio. O ponto que ela pede é declarado na PEÇA (`ligaAoPonto*`), só nela.
  // Tipo novo = uma entrada aqui e no catálogo (+ `PARTES_EXTRAS` se tiver parte além do corpo), o desenho em
  // `blueprintSimbolosMobiliario` e o 3D em `MODELOS_3D` (glTF) ou `MODELOS_PROCEDURAIS` (código). Ver os 4 de 0.122.0.
  "OUTRO",
  // FAMÍLIAS ANINHADAS (0.52.0, backlog P2 — P2.18): o CONJUNTO é um componente
  // que contém outros (os filhos levam `paiUid`). Ver `CONJUNTOS_DE_COMPONENTES`.
  "CONJUNTO_BANHEIRO",
  "CONJUNTO_JANTAR",
  "CONJUNTO_DORMITORIO",
  "CONJUNTO_COZINHA"
];
var CATALOGO_DE_COMPONENTES = {
  CAMA_CASAL: { rotulo: "Cama de casal", familia: "MOBILIARIO", larguraMm: 1400, profundidadeMm: 1900, alturaMm: 500, simbolo: "CAMA" },
  CAMA_SOLTEIRO: { rotulo: "Cama de solteiro", familia: "MOBILIARIO", larguraMm: 900, profundidadeMm: 1900, alturaMm: 500, simbolo: "CAMA" },
  CRIADO: { rotulo: "Criado-mudo", familia: "MOBILIARIO", larguraMm: 500, profundidadeMm: 400, alturaMm: 550, simbolo: "CAIXA" },
  ARMARIO: { rotulo: "Arm\xE1rio", familia: "ARMARIO", larguraMm: 1800, profundidadeMm: 600, alturaMm: 2200, simbolo: "ARMARIO" },
  ESTANTE: { rotulo: "Estante", familia: "ARMARIO", larguraMm: 900, profundidadeMm: 400, alturaMm: 1800, simbolo: "ARMARIO" },
  SOFA: { rotulo: "Sof\xE1", familia: "MOBILIARIO", larguraMm: 2e3, profundidadeMm: 900, alturaMm: 850, simbolo: "SOFA" },
  POLTRONA: { rotulo: "Poltrona", familia: "MOBILIARIO", larguraMm: 800, profundidadeMm: 850, alturaMm: 850, simbolo: "SOFA" },
  MESA_JANTAR: { rotulo: "Mesa de jantar", familia: "MOBILIARIO", larguraMm: 1400, profundidadeMm: 900, alturaMm: 750, simbolo: "MESA" },
  CADEIRA: { rotulo: "Cadeira", familia: "MOBILIARIO", larguraMm: 450, profundidadeMm: 450, alturaMm: 900, simbolo: "CADEIRA" },
  RACK: { rotulo: "Rack/TV", familia: "MOBILIARIO", larguraMm: 1600, profundidadeMm: 450, alturaMm: 600, simbolo: "CAIXA" },
  ESCRIVANINHA: { rotulo: "Escrivaninha", familia: "MOBILIARIO", larguraMm: 1200, profundidadeMm: 600, alturaMm: 750, simbolo: "MESA" },
  BANCADA: { rotulo: "Bancada com pia", familia: "BANCADA", larguraMm: 1800, profundidadeMm: 600, alturaMm: 900, simbolo: "PIA", ligaAoPonto: "PIA_COZINHA" },
  BANCADA_SECA: { rotulo: "Bancada", familia: "BANCADA", larguraMm: 1200, profundidadeMm: 600, alturaMm: 900, simbolo: "CAIXA" },
  GELADEIRA: { rotulo: "Geladeira", familia: "EQUIPAMENTO", larguraMm: 700, profundidadeMm: 700, alturaMm: 1800, simbolo: "GELADEIRA" },
  FOGAO: { rotulo: "Fog\xE3o", familia: "EQUIPAMENTO", larguraMm: 600, profundidadeMm: 600, alturaMm: 900, simbolo: "FOGAO" },
  TANQUE: { rotulo: "Tanque", familia: "LOUCA", larguraMm: 600, profundidadeMm: 600, alturaMm: 900, simbolo: "TANQUE", ligaAoPonto: "TANQUE" },
  MAQUINA: { rotulo: "M\xE1quina de lavar", familia: "EQUIPAMENTO", larguraMm: 600, profundidadeMm: 650, alturaMm: 900, simbolo: "MAQUINA", ligaAoPonto: "MAQUINA_LAVAR" },
  VASO: { rotulo: "Vaso sanit\xE1rio", familia: "LOUCA", larguraMm: 400, profundidadeMm: 650, alturaMm: 400, simbolo: "VASO", ligaAoPonto: "VASO_SANITARIO" },
  LAVATORIO: { rotulo: "Lavat\xF3rio", familia: "LOUCA", larguraMm: 500, profundidadeMm: 450, alturaMm: 850, simbolo: "LAVATORIO", ligaAoPonto: "LAVATORIO" },
  BOX: { rotulo: "Box", familia: "LOUCA", larguraMm: 900, profundidadeMm: 900, alturaMm: 2e3, simbolo: "BOX", ligaAoPonto: "CHUVEIRO" },
  // Tipos novos (0.122.0, `docs/planos/2026-12-12-tipos-novos-de-componente.md`). A banheira e o bidê pedem os pontos
  // próprios (E0.4); a cuba de apoio é um lavatório em cima da bancada — nasce a 0,90 m, o tampo da bancada seca.
  BANHEIRA: { rotulo: "Banheira", familia: "LOUCA", larguraMm: 1700, profundidadeMm: 750, alturaMm: 550, simbolo: "BANHEIRA", ligaAoPonto: "BANHEIRA" },
  BIDE: { rotulo: "Bid\xEA", familia: "LOUCA", larguraMm: 360, profundidadeMm: 560, alturaMm: 400, simbolo: "BIDE", ligaAoPonto: "BIDE" },
  CUBA_APOIO: { rotulo: "Cuba de apoio", familia: "LOUCA", larguraMm: 450, profundidadeMm: 350, alturaMm: 150, simbolo: "CUBA", ligaAoPonto: "LAVATORIO", cotaMm: 900 },
  // A churrasqueira a carvão não pede ponto: base, boca, coifa e o arranque da chaminé (o duto até o telhado é obra).
  CHURRASQUEIRA: { rotulo: "Churrasqueira", familia: "EQUIPAMENTO", larguraMm: 900, profundidadeMm: 600, alturaMm: 2e3, simbolo: "CHURRASQUEIRA" },
  // Climatização (E11.1). Medidas de referência de split residencial 9–24 kBTU
  // e de casa de máquinas mínima; a folga é a de manutenção/insuflamento usual
  // dos manuais de instalação (condensadora ≥ 300 mm nas laterais/atrás).
  CONDENSADORA: { rotulo: "Condensadora (split)", familia: "CLIMATIZACAO", larguraMm: 850, profundidadeMm: 330, alturaMm: 700, simbolo: "CONDENSADORA", folgaMm: 300 },
  EVAPORADORA: { rotulo: "Evaporadora hi-wall", familia: "CLIMATIZACAO", larguraMm: 900, profundidadeMm: 220, alturaMm: 300, simbolo: "EVAPORADORA", cotaMm: 2200, folgaMm: 150, ligaAoPontoEletrico: "AR_CONDICIONADO" },
  CASA_DE_MAQUINAS: { rotulo: "Casa de m\xE1quinas (reserva)", familia: "CLIMATIZACAO", larguraMm: 2e3, profundidadeMm: 1500, alturaMm: 2500, simbolo: "RESERVA", folgaMm: 600 },
  EXAUSTOR: { rotulo: "Exaustor / ventila\xE7\xE3o", familia: "CLIMATIZACAO", larguraMm: 400, profundidadeMm: 400, alturaMm: 400, simbolo: "EXAUSTOR", cotaMm: 2300, folgaMm: 100, ligaAoPontoEletrico: "VENTILADOR_EXAUSTOR" },
  OUTRO: { rotulo: "Outro", familia: "MOBILIARIO", larguraMm: 600, profundidadeMm: 600, alturaMm: 900, simbolo: "CAIXA" },
  // Conjuntos (P2.18): as medidas são a caixa envolvente dos filhos (recalculada ao inserir).
  CONJUNTO_BANHEIRO: { rotulo: "Conjunto de banheiro (vaso, lavat\xF3rio, box)", familia: "LOUCA", larguraMm: 2400, profundidadeMm: 1500, alturaMm: 2e3, simbolo: "CONJUNTO" },
  CONJUNTO_JANTAR: { rotulo: "Conjunto de jantar (mesa + 4 cadeiras)", familia: "MOBILIARIO", larguraMm: 1900, profundidadeMm: 1900, alturaMm: 900, simbolo: "CONJUNTO" },
  CONJUNTO_DORMITORIO: { rotulo: "Conjunto de dormit\xF3rio (cama + 2 criados)", familia: "MOBILIARIO", larguraMm: 2500, profundidadeMm: 1900, alturaMm: 550, simbolo: "CONJUNTO" },
  CONJUNTO_COZINHA: { rotulo: "Conjunto de cozinha (bancada, fog\xE3o, geladeira)", familia: "EQUIPAMENTO", larguraMm: 3200, profundidadeMm: 700, alturaMm: 1800, simbolo: "CONJUNTO" }
};
var CONJUNTOS_DE_COMPONENTES = {
  CONJUNTO_BANHEIRO: [
    { tipoId: "VASO", dxMm: -900, dyMm: 350, rotacaoGraus: 0 },
    { tipoId: "LAVATORIO", dxMm: -150, dyMm: 450, rotacaoGraus: 0 },
    { tipoId: "BOX", dxMm: 750, dyMm: -300, rotacaoGraus: 0 }
  ],
  // F16 (12/10/2026): as cadeiras de FRENTE para a mesa. O encosto da peça fica no fundo local (+y com giro 0):
  // a cadeira ao norte (dy > 0) gira 0 e a ao sul 180. Antes estava trocado e as 4 nasciam de costas para a mesa
  // (no 2D e no 3D). Vale para conjuntos novos; os já colocados guardam a rotação que tinham.
  CONJUNTO_JANTAR: [
    { tipoId: "MESA_JANTAR", dxMm: 0, dyMm: 0, rotacaoGraus: 0 },
    { tipoId: "CADEIRA", dxMm: -350, dyMm: 700, rotacaoGraus: 0 },
    { tipoId: "CADEIRA", dxMm: 350, dyMm: 700, rotacaoGraus: 0 },
    { tipoId: "CADEIRA", dxMm: -350, dyMm: -700, rotacaoGraus: 180 },
    { tipoId: "CADEIRA", dxMm: 350, dyMm: -700, rotacaoGraus: 180 }
  ],
  CONJUNTO_DORMITORIO: [
    { tipoId: "CAMA_CASAL", dxMm: 0, dyMm: 0, rotacaoGraus: 0 },
    { tipoId: "CRIADO", dxMm: -1e3, dyMm: 750, rotacaoGraus: 0 },
    { tipoId: "CRIADO", dxMm: 1e3, dyMm: 750, rotacaoGraus: 0 }
  ],
  CONJUNTO_COZINHA: [
    { tipoId: "BANCADA", dxMm: -700, dyMm: 0, rotacaoGraus: 0 },
    { tipoId: "FOGAO", dxMm: 500, dyMm: 0, rotacaoGraus: 0 },
    { tipoId: "GELADEIRA", dxMm: 1200, dyMm: 0, rotacaoGraus: 0 }
  ]
};
var PARTES_EXTRAS = {
  VASO: ["ASSENTO"],
  BANCADA: ["FRENTE", "TAMPO", "CUBA"],
  BANCADA_SECA: ["FRENTE"],
  ARMARIO: ["FRENTE"],
  CRIADO: ["FRENTE"],
  ESCRIVANINHA: ["FRENTE"],
  GELADEIRA: ["FRENTE"],
  FOGAO: ["FRENTE"],
  MAQUINA: ["FRENTE"],
  BOX: ["FRENTE"],
  // 0.122.0: a frente da base da churrasqueira (o revestimento) — o corpo é a estrutura, a boca, a coifa e a chaminé.
  CHURRASQUEIRA: ["FRENTE"]
};
var PARTES_DO_COMPONENTE = Object.fromEntries(
  TIPOS_DE_COMPONENTE.map((t) => [t, CONJUNTOS_DE_COMPONENTES[t] ? [] : ["CORPO", ...PARTES_EXTRAS[t] ?? []]])
);
var PARTES_DA_ESCADA = ["DEGRAU", "ESPELHO"];
function normalizarMateriaisDaPeca(m, partes, onde, erro) {
  if (m == null) return void 0;
  if (typeof m !== "object" || Array.isArray(m)) throw new KernelError(erro, `Materiais em ${onde} n\xE3o s\xE3o um objeto`);
  const saida = {};
  for (const [parte, valor] of Object.entries(m)) {
    if (!partes.includes(parte)) throw new KernelError(erro, `Parte sem material em ${onde}: ${parte} (o tipo tem ${partes.join(", ") || "nenhuma"})`);
    if (valor == null) continue;
    if (typeof valor !== "string") throw new KernelError(erro, `C\xF3digo do material de ${parte} em ${onde} n\xE3o \xE9 texto`);
    const codigo = valor.trim();
    if (!codigo) continue;
    if (/\s/.test(codigo)) throw new KernelError(erro, `C\xF3digo do material de ${parte} em ${onde} n\xE3o pode ter espa\xE7o: "${codigo}"`);
    saida[parte] = codigo;
  }
  const ordenado = {};
  for (const p of partes) if (saida[p]) ordenado[p] = saida[p];
  return Object.keys(ordenado).length > 0 ? ordenado : void 0;
}
var ehConjunto = (tipoId) => CONJUNTOS_DE_COMPONENTES[tipoId] !== void 0;
var ROTULO_DO_MATERIAL_DE_GUARDA_CORPO = { METALICO: "Met\xE1lico (gradil)", VIDRO: "Vidro", ALVENARIA: "Alvenaria (mureta)", MADEIRA: "Madeira", INOX: "A\xE7o inox" };
var ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM = 50;
var ARRANJOS_DE_PECA = ["CONTINUA", "REPETIDA", "PAINEL"];
var MAX_PECAS_DO_GUARDA_CORPO = 12;
var MAX_NOME_DA_PECA = 40;
var ESPACAMENTO_MINIMO_DA_PECA_MM = 50;
function normalizarPecasDoGuardaCorpo(p, onde) {
  if (p == null) return void 0;
  const erro = (msg) => new KernelError("BAD_GUARD_PART", `Pe\xE7as do guarda-corpo em ${onde}: ${msg}`);
  if (!Array.isArray(p)) throw erro("n\xE3o s\xE3o uma lista");
  if (p.length > MAX_PECAS_DO_GUARDA_CORPO) throw erro(`no m\xE1ximo ${MAX_PECAS_DO_GUARDA_CORPO} pe\xE7as; recebeu ${p.length}`);
  const inteiro = (v, nome, min) => {
    if (typeof v !== "number" || !Number.isInteger(v) || v < min) throw erro(`${nome} tem de ser inteiro \u2265 ${min} mm`);
    return v;
  };
  const altura = (a, nome) => {
    const x = a;
    if (!x || typeof x !== "object" || x.ref !== "PISO" && x.ref !== "TOPO") throw erro(`${nome} precisa de ref PISO ou TOPO`);
    return { ref: x.ref, mm: inteiro(x.mm, nome, 0) };
  };
  const ids = /* @__PURE__ */ new Set();
  const saida = p.map((bruta, i) => {
    const x = bruta ?? {};
    const id = typeof x.id === "string" ? x.id.trim() : "";
    if (!id) throw erro(`a pe\xE7a ${i + 1} n\xE3o tem id`);
    if (ids.has(id)) throw erro(`id repetido: ${id}`);
    ids.add(id);
    const nome = typeof x.nome === "string" ? x.nome.trim() : "";
    if (!nome || nome.length > MAX_NOME_DA_PECA) throw erro(`o nome da pe\xE7a ${id} tem de ter de 1 a ${MAX_NOME_DA_PECA} caracteres`);
    if (!ARRANJOS_DE_PECA.includes(x.arranjo)) throw erro(`arranjo desconhecido na pe\xE7a ${id}: ${String(x.arranjo)}`);
    const arranjo = x.arranjo;
    const repetida = arranjo === "REPETIDA";
    if (!repetida && (x.comprimentoMm !== void 0 || x.espacamentoMm !== void 0)) throw erro(`comprimento e espa\xE7amento s\xE3o s\xF3 da pe\xE7a repetida (${id})`);
    let material;
    if (x.material != null) {
      if (typeof x.material !== "string") throw erro(`o material da pe\xE7a ${id} n\xE3o \xE9 texto`);
      material = x.material.trim() || void 0;
      if (material && /\s/.test(material)) throw erro(`o c\xF3digo do material da pe\xE7a ${id} n\xE3o pode ter espa\xE7o: "${material}"`);
    }
    return {
      id,
      nome,
      arranjo,
      de: altura(x.de, `de (${id})`),
      ate: altura(x.ate, `ate (${id})`),
      larguraMm: inteiro(x.larguraMm, `largura (${id})`, 1),
      ...repetida ? { comprimentoMm: inteiro(x.comprimentoMm, `comprimento (${id})`, 1), espacamentoMm: inteiro(x.espacamentoMm, `espa\xE7amento (${id})`, ESPACAMENTO_MINIMO_DA_PECA_MM) } : {},
      ...material ? { material } : {}
    };
  });
  return saida.length > 0 ? saida : void 0;
}
var ROTULO_DO_TIPO_DE_MURO = { ALVENARIA: "Muro de alvenaria", GRADE: "Grade", MURETA_COM_GRADE: "Mureta com grade" };
var ROTULO_DO_TIPO_DE_PORTAO = { PEDESTRE: "Port\xE3o de pedestre", GARAGEM: "Port\xE3o de garagem" };
function comprimentoDoMuro(m) {
  let s2 = 0;
  for (let i = 1; i < m.pontos.length; i++) s2 += Math.hypot(m.pontos[i].x - m.pontos[i - 1].x, m.pontos[i].y - m.pontos[i - 1].y);
  return s2;
}
function comprimentoDoGuardaCorpo(g) {
  let s2 = 0;
  for (let i = 1; i < g.pontos.length; i++) s2 += Math.hypot(g.pontos[i].x - g.pontos[i - 1].x, g.pontos[i].y - g.pontos[i - 1].y);
  return s2;
}
var TIPOS_DE_AREA_DO_LOTEAMENTO = ["VERDE", "INSTITUCIONAL", "VIARIO", "RESERVA"];
var TIPOS_AMBIENTAIS = ["APP", "RESERVA_LEGAL", "VEGETACAO_NATIVA", "AREA_CONSOLIDADA", "SERVIDAO", "HIDROGRAFIA"];
var TIPOS_DE_AREA_PUBLICA = [...TIPOS_DE_AREA_DO_LOTEAMENTO, ...TIPOS_AMBIENTAIS];
function materialPadraoDaDisciplina(d) {
  return d === "AGUA_FRIA" ? "PVC_SOLDAVEL" : d === "AGUA_QUENTE" ? "CPVC" : d === "INCENDIO" ? "ACO_GALVANIZADO" : d === "FRIGORIGENA" ? "COBRE" : d === "DRENO_AC" ? "PVC_SOLDAVEL" : null;
}
function materialDoTrecho(t) {
  return t.material ?? materialPadraoDaDisciplina(t.disciplina);
}
var TIPOS_DE_PONTO_HIDRAULICO = [
  "TORNEIRA",
  "TORNEIRA_JARDIM",
  "CHUVEIRO",
  "LAVATORIO",
  "PIA_COZINHA",
  "TANQUE",
  "MAQUINA_LAVAR",
  "VASO_SANITARIO",
  "DUCHA_HIGIENICA",
  // 28/09/2026 (E0.4 do roadmap hidrossanitário): o que o benchmark AltoQi achou faltando.
  "BIDE",
  "BANHEIRA",
  "MICTORIO",
  "VALVULA_DESCARGA",
  "PONTO_ESPERA",
  "RESERVATORIO",
  "BOMBA",
  "AQUECEDOR",
  "TORNEIRA_BOIA",
  "RALO_SECO",
  "RALO_SIFONADO",
  "RALO_LINEAR",
  "CAIXA_SIFONADA",
  "CAIXA_INSPECAO",
  "CAIXA_GORDURA",
  // 29/09/2026 (E5.3): a ligação do coletor predial à rede pública, no limite do lote.
  "LIGACAO_ESGOTO",
  // 29/09/2026 (E6.1): as águas pluviais — ralo (de piso ou o bocal da calha),
  // caixa de areia e a saída para a sarjeta ou a rede pluvial.
  "RALO_PLUVIAL",
  "CAIXA_AREIA",
  "LIGACAO_PLUVIAL",
  // 29/09/2026 (E7.1): o tratamento individual (NBR 7229/13969) — onde não há
  // rede pública de esgoto, o coletor vai ao tanque, ao filtro e ao sumidouro.
  "TANQUE_SEPTICO",
  "FILTRO_ANAEROBIO",
  "SUMIDOURO",
  // 15/11/2026 (0.109.0, PA8c do prédio automático): a drenagem da garagem no subsolo — a caixa separadora de água e
  // óleo (o piso da garagem leva óleo; a NBR 8160 a pede antes da rede) e o poço de recalque com as bombas (o piso abaixo
  // da rede pública não escoa por gravidade).
  "CAIXA_SEPARADORA",
  "POCO_DE_RECALQUE",
  "REGISTRO_GAVETA",
  "REGISTRO_PRESSAO",
  "VALVULA_RETENCAO",
  "REGISTRO_ESFERA",
  "VRP",
  "HIDROMETRO",
  "CONEXAO_JOELHO_90",
  "CONEXAO_JOELHO_45",
  "CONEXAO_TE",
  "CONEXAO_LUVA",
  "CONEXAO_REDUCAO",
  // 30/09/2026 (incêndio E1.1): a rede de combate a incêndio. Os PREVENTIVOS
  // (extintor, placa, luminária de emergência, detector, alarme) não são pontos
  // hidráulicos e nascem na E7, com o comportamento deles.
  "HIDRANTE_SIMPLES",
  "HIDRANTE_DUPLO",
  "MANGOTINHO",
  "HIDRANTE_RECALQUE",
  "SPRINKLER",
  "VGA",
  "CHAVE_FLUXO",
  "BOMBA_INCENDIO",
  "BOMBA_JOCKEY",
  "PRESSOSTATO",
  // 01/10/2026 (incêndio E7.1, 0.85.0): os PREVENTIVOS entram na mesma lista
  // porque são terminais da disciplina INCENDIO (menu, numeração, símbolo,
  // quantitativo e IFC já sabem tratar um tipo daqui) — mas NÃO ligam em tubo:
  // o cálculo da rede só olha os tipos que conhece.
  "EXTINTOR",
  // 01/10/2026 (incêndio E7.2, 0.86.0): a placa de sinalização — de equipamento
  // (aponta para ele) ou de rota de fuga (a direção é a rotação da peça).
  "PLACA",
  // 01/10/2026 (incêndio E7.3, 0.87.0): a luminária de emergência (bloco autônomo).
  "LUMINARIA_EMERGENCIA",
  // 01/10/2026 (incêndio E7.4, 0.88.0): detecção e alarme — os do laço apontam
  // a CENTRAL deles (`centralAlarmeId`) — e o preventivo personalizado
  // (ventilador de pressurização, motor, o que o cadastro trouxer).
  "DETECTOR_FUMACA",
  "DETECTOR_TEMPERATURA",
  "ACIONADOR_MANUAL",
  "AVISADOR",
  "CENTRAL_ALARME",
  "PREVENTIVO_PERSONALIZADO",
  // 01/10/2026 (incêndio pós-roadmap, Fase F, 0.89.0): o MANÔMETRO (o kit da VGA e da casa de
  // bombas — sobre o trecho) e o DETECTOR DE CHAMA (do laço, cobertura por cone).
  "MANOMETRO",
  "DETECTOR_CHAMA",
  // 04/10/2026 (climatização E3.1, 0.92.0): o EQUIPAMENTO como peça da REDE — e não
  // mais só reserva de espaço (achado 1 do benchmark). Evaporadoras por tipo,
  // condensadoras split e VRF, o derivador do VRF, o exaustor, a bomba e o ponto
  // de dreno, a caixa de distribuição e os TERMINAIS DE AR com taxonomia (E3.3),
  // mais o equipamento personalizado (o cadastro de tipos dá nome e item).
  "EVAPORADORA_HI_WALL",
  "EVAPORADORA_PISO_TETO",
  "EVAPORADORA_CASSETE",
  "EVAPORADORA_DUTADA",
  "CONDENSADORA_SPLIT",
  "CONDENSADORA_VRF",
  "DERIVADOR_VRF",
  "EXAUSTOR_AR",
  "BOMBA_DRENO",
  "PONTO_DRENO",
  "CAIXA_DISTRIBUICAO_AR",
  "DIFUSOR",
  "GRELHA_INSUFLAMENTO",
  "GRELHA_RETORNO",
  "BOCAL_AR",
  "TOMADA_AR_EXTERIOR",
  "VENEZIANA_AR",
  "CAIXA_PLENUM",
  "DAMPER",
  "EQUIPAMENTO_CLIMATIZACAO",
  // 10/10/2026 (climatização, pendências C4/C6, 0.94.0): o COLETOR do VRF (header —
  // a divisão em 3 ou mais ramais num ponto só, onde o derivador "Y" não serve) e o
  // SIFÃO do dreno de condensado (a peça que o quantitativo conta).
  "COLETOR_VRF",
  "SIFAO_DRENO"
];
var TIPOS_DE_EVAPORADORA = ["EVAPORADORA_HI_WALL", "EVAPORADORA_PISO_TETO", "EVAPORADORA_CASSETE", "EVAPORADORA_DUTADA"];
var TIPOS_DE_CONDENSADORA = ["CONDENSADORA_SPLIT", "CONDENSADORA_VRF"];
var TIPOS_DE_TERMINAL_DE_AR = ["DIFUSOR", "GRELHA_INSUFLAMENTO", "GRELHA_RETORNO", "BOCAL_AR", "TOMADA_AR_EXTERIOR", "VENEZIANA_AR", "CAIXA_PLENUM", "DAMPER"];
var TIPOS_COM_CAPACIDADE = [...TIPOS_DE_EVAPORADORA, ...TIPOS_DE_CONDENSADORA, "EQUIPAMENTO_CLIMATIZACAO"];
var TIPOS_DE_CLIMATIZACAO = [...TIPOS_DE_EVAPORADORA, ...TIPOS_DE_CONDENSADORA, "DERIVADOR_VRF", "COLETOR_VRF", "EXAUSTOR_AR", "BOMBA_DRENO", "PONTO_DRENO", "SIFAO_DRENO", "CAIXA_DISTRIBUICAO_AR", ...TIPOS_DE_TERMINAL_DE_AR, "EQUIPAMENTO_CLIMATIZACAO"];
var TIPOS_DE_DIVISAO_DO_VRF = ["DERIVADOR_VRF", "COLETOR_VRF"];
var TIPOS_QUE_LIGAM_NA_CONDENSADORA = [...TIPOS_DE_EVAPORADORA, ...TIPOS_DE_DIVISAO_DO_VRF];
var AF_AQ = ["AGUA_FRIA", "AGUA_QUENTE"];
var AF_AQ_ESG = ["AGUA_FRIA", "AGUA_QUENTE", "ESGOTO"];
var ESG = ["ESGOTO"];
var PLU = ["PLUVIAL"];
var TUBOS = ["AGUA_FRIA", "AGUA_QUENTE", "ESGOTO", "PLUVIAL", "INCENDIO"];
var INC = ["INCENDIO"];
var AF_AQ_INC = ["AGUA_FRIA", "AGUA_QUENTE", "INCENDIO"];
var DISCIPLINAS_DO_PONTO_HIDRAULICO = {
  TORNEIRA: AF_AQ,
  TORNEIRA_JARDIM: ["AGUA_FRIA"],
  CHUVEIRO: AF_AQ_ESG,
  LAVATORIO: AF_AQ_ESG,
  PIA_COZINHA: AF_AQ_ESG,
  TANQUE: AF_AQ_ESG,
  MAQUINA_LAVAR: AF_AQ_ESG,
  VASO_SANITARIO: ["AGUA_FRIA", "ESGOTO"],
  DUCHA_HIGIENICA: AF_AQ,
  BIDE: AF_AQ_ESG,
  BANHEIRA: AF_AQ_ESG,
  MICTORIO: ["AGUA_FRIA", "ESGOTO"],
  // A válvula de descarga alimenta a bacia SEM caixa acoplada — só água fria.
  VALVULA_DESCARGA: ["AGUA_FRIA"],
  // A espera é ponto para o futuro, em qualquer rede.
  PONTO_ESPERA: TUBOS,
  // Incêndio E3.2: também a caixa SÓ de incêndio (a RTI exclusiva, fonte por gravidade).
  RESERVATORIO: ["AGUA_FRIA", "INCENDIO"],
  BOMBA: ["AGUA_FRIA"],
  // O aquecedor é ALIMENTADO pela água fria e é a ORIGEM da rede quente.
  AQUECEDOR: AF_AQ,
  // A boia é a ENTRADA da caixa d'água: fica na água fria.
  TORNEIRA_BOIA: ["AGUA_FRIA"],
  RALO_SECO: ESG,
  RALO_SIFONADO: ESG,
  RALO_LINEAR: ESG,
  CAIXA_SIFONADA: ESG,
  CAIXA_INSPECAO: ESG,
  LIGACAO_ESGOTO: ESG,
  RALO_PLUVIAL: PLU,
  CAIXA_AREIA: PLU,
  LIGACAO_PLUVIAL: PLU,
  TANQUE_SEPTICO: ESG,
  CAIXA_SEPARADORA: ESG,
  POCO_DE_RECALQUE: ESG,
  FILTRO_ANAEROBIO: ESG,
  SUMIDOURO: ESG,
  CAIXA_GORDURA: ESG,
  REGISTRO_GAVETA: AF_AQ_INC,
  REGISTRO_PRESSAO: AF_AQ,
  VALVULA_RETENCAO: AF_AQ_INC,
  REGISTRO_ESFERA: AF_AQ,
  VRP: AF_AQ,
  HIDROMETRO: ["AGUA_FRIA"],
  CONEXAO_JOELHO_90: TUBOS,
  CONEXAO_JOELHO_45: TUBOS,
  CONEXAO_TE: TUBOS,
  CONEXAO_LUVA: TUBOS,
  CONEXAO_REDUCAO: TUBOS,
  HIDRANTE_SIMPLES: INC,
  HIDRANTE_DUPLO: INC,
  MANGOTINHO: INC,
  HIDRANTE_RECALQUE: INC,
  SPRINKLER: INC,
  VGA: INC,
  CHAVE_FLUXO: INC,
  BOMBA_INCENDIO: INC,
  BOMBA_JOCKEY: INC,
  PRESSOSTATO: INC,
  EXTINTOR: INC,
  PLACA: INC,
  LUMINARIA_EMERGENCIA: INC,
  DETECTOR_FUMACA: INC,
  DETECTOR_TEMPERATURA: INC,
  MANOMETRO: INC,
  DETECTOR_CHAMA: INC,
  ACIONADOR_MANUAL: INC,
  AVISADOR: INC,
  CENTRAL_ALARME: INC,
  PREVENTIVO_PERSONALIZADO: INC,
  // Climatização E3.1/E3.3 (0.92.0): o equipamento liga na LINHA; o dreno no DRENO; o ar na MECANICA.
  EVAPORADORA_HI_WALL: ["FRIGORIGENA"],
  EVAPORADORA_PISO_TETO: ["FRIGORIGENA"],
  EVAPORADORA_CASSETE: ["FRIGORIGENA"],
  // E7 (05/10/2026): a dutada também SOPRA NO DUTO — a rede de ar (MECANICA) parte dela.
  EVAPORADORA_DUTADA: ["FRIGORIGENA", "MECANICA"],
  CONDENSADORA_SPLIT: ["FRIGORIGENA"],
  CONDENSADORA_VRF: ["FRIGORIGENA"],
  DERIVADOR_VRF: ["FRIGORIGENA"],
  COLETOR_VRF: ["FRIGORIGENA"],
  EXAUSTOR_AR: ["MECANICA"],
  BOMBA_DRENO: ["DRENO_AC"],
  PONTO_DRENO: ["DRENO_AC"],
  SIFAO_DRENO: ["DRENO_AC"],
  CAIXA_DISTRIBUICAO_AR: ["MECANICA"],
  DIFUSOR: ["MECANICA"],
  GRELHA_INSUFLAMENTO: ["MECANICA"],
  GRELHA_RETORNO: ["MECANICA"],
  BOCAL_AR: ["MECANICA"],
  TOMADA_AR_EXTERIOR: ["MECANICA"],
  VENEZIANA_AR: ["MECANICA"],
  CAIXA_PLENUM: ["MECANICA"],
  DAMPER: ["MECANICA"],
  EQUIPAMENTO_CLIMATIZACAO: ["FRIGORIGENA", "DRENO_AC", "MECANICA"]
};
function cadeiaDeQuadros(model, quadroId) {
  const porId = new Map((model.quadros ?? []).map((q) => [q.id, q]));
  const saida = [];
  const vistos = /* @__PURE__ */ new Set([quadroId]);
  let atual = porId.get(quadroId)?.quadroPaiId ?? null;
  while (atual && !vistos.has(atual)) {
    const q = porId.get(atual);
    if (!q) break;
    saida.push(q);
    vistos.add(atual);
    atual = q.quadroPaiId ?? null;
  }
  return saida;
}
var FASES_DO_CIRCUITO = ["R", "S", "T"];
var MOTORES_DE_LANCAMENTO = ["ELETRODUTOS", "AGUA", "ESGOTO", "PLUVIAL", "CIRCUITOS"];
function ehMotorDeLancamento(m) {
  return typeof m === "string" && MOTORES_DE_LANCAMENTO.includes(m);
}
function problemaDasEscolhas(escolhas) {
  if (escolhas === null || typeof escolhas !== "object" || Array.isArray(escolhas)) return "as escolhas n\xE3o s\xE3o um objeto";
  for (const [chave, valor] of Object.entries(escolhas)) {
    if (valor === void 0 || valor === null || typeof valor === "string" || typeof valor === "boolean") continue;
    if (typeof valor === "number") {
      if (Number.isFinite(valor)) continue;
      return `a escolha "${chave}" n\xE3o \xE9 um n\xFAmero finito`;
    }
    return `a escolha "${chave}" n\xE3o \xE9 texto, n\xFAmero, sim/n\xE3o ou nulo`;
  }
  return null;
}
function emptyModel() {
  return {
    levels: [],
    walls: [],
    openings: [],
    boundaries: [],
    structures: [],
    roofs: [],
    sections: [],
    eixos: [],
    restricoes: [],
    unidades: [],
    grupos: [],
    nucleos: [],
    vagas: [],
    componentes: [],
    guardaCorpos: [],
    anotacoes: [],
    vistasDependentes: [],
    subRegioes: [],
    ambientesDeclarados: [],
    rodapes: [],
    revestimentos: [],
    etapas: [],
    verticesDoTerreno: [],
    quadras: [],
    lotes: [],
    vias: [],
    areasPublicas: [],
    areasDeOperacao: [],
    blocos: [],
    cameras: [],
    muros: [],
    registrosDeLancamento: [],
    stairs: [],
    trechos: [],
    terminais: [],
    quadros: [],
    circuitos: [],
    labels: [],
    spaces: [],
    areaEscrituraMm2: null,
    georreferencia: null,
    origemDoProjeto: null,
    seq: {}
  };
}
function nextId(model, prefix) {
  const n4 = (model.seq[prefix] ?? 0) + 1;
  model.seq[prefix] = n4;
  return `${prefix}_${String(n4).padStart(4, "0")}`;
}
function unidadeDaEtiqueta(model, labelUid) {
  return (model.unidades ?? []).find((u) => u.etiquetaUids.includes(labelUid)) ?? null;
}
function pavimentoMaisAlto(model) {
  let melhor = null;
  for (const l of model.levels) if (!melhor || l.elevationMm > melhor.elevationMm) melhor = l;
  return melhor;
}
function pavimentosDoNucleo(model, n4) {
  const partida = model.levels.find((l) => l.id === n4.levelId);
  if (!partida) return [];
  const chegada = n4.ateLevelId && model.levels.find((l) => l.id === n4.ateLevelId) || pavimentoMaisAlto(model) || partida;
  const topo = Math.max(partida.elevationMm, chegada.elevationMm);
  return model.levels.filter((l) => l.elevationMm >= partida.elevationMm && l.elevationMm <= topo).sort((a, b) => a.elevationMm - b.elevationMm);
}
function wallLength(wall) {
  const dx = wall.b.x - wall.a.x;
  const dy = wall.b.y - wall.a.y;
  return Math.round(Math.sqrt(dx * dx + dy * dy));
}
function isFreeWallEnd(walls, p, exceptId) {
  let encontros = 0;
  for (const w of walls) {
    if (w.a.x === p.x && w.a.y === p.y) encontros++;
    if (w.b.x === p.x && w.b.y === p.y) encontros++;
  }
  if (encontros > 1) return false;
  for (const o of walls) {
    if (o.id === exceptId) continue;
    const dx = o.b.x - o.a.x;
    const dy = o.b.y - o.a.y;
    const comp2 = dx * dx + dy * dy;
    if (comp2 === 0) continue;
    let t = ((p.x - o.a.x) * dx + (p.y - o.a.y) * dy) / comp2;
    t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(o.a.x + t * dx - p.x, o.a.y + t * dy - p.y);
    if (d <= o.thicknessMm / 2) return false;
  }
  return true;
}
var AVANCO_MAX = 4;
function ateAPontaDaContinuacao(walls, wall, end) {
  const p = wall[end];
  const longe = end === "a" ? wall.b : wall.a;
  const comp = Math.hypot(p.x - longe.x, p.y - longe.y);
  if (comp === 0) return 0;
  const fora = { x: (p.x - longe.x) / comp, y: (p.y - longe.y) / comp };
  let maior = 0;
  for (const o of walls) {
    if (o.id === wall.id) continue;
    const dx = o.b.x - o.a.x;
    const dy = o.b.y - o.a.y;
    const comp2 = dx * dx + dy * dy;
    if (comp2 === 0) continue;
    const t = ((p.x - o.a.x) * dx + (p.y - o.a.y) * dy) / comp2;
    if (t > 0 && t < 1) continue;
    const q = t <= 0 ? o.a : o.b;
    if (Math.hypot(q.x - p.x, q.y - p.y) > o.thicknessMm / 2) continue;
    const avanco = (q.x - p.x) * fora.x + (q.y - p.y) * fora.y;
    if (avanco > maior) maior = avanco;
  }
  return Math.min(maior, wall.thicknessMm / 2);
}
function extensaoDeCanto(walls, wall, end) {
  const p = wall[end];
  if (isFreeWallEnd(walls, p, wall.id)) return 0;
  const meia = wall.thicknessMm / 2;
  const vizinhas = walls.filter(
    (o) => o.id !== wall.id && (o.a.x === p.x && o.a.y === p.y || o.b.x === p.x && o.b.y === p.y)
  );
  if (vizinhas.length === 0) {
    const ateAFace = recuoAteFace(walls, wall, end);
    return ateAFace > 0 ? Math.min(meia, ateAFace) : ateAPontaDaContinuacao(walls, wall, end);
  }
  if (vizinhas.length !== 1) return meia;
  const versor = (w) => {
    const longe = w.a.x === p.x && w.a.y === p.y ? w.b : w.a;
    const dx = longe.x - p.x;
    const dy = longe.y - p.y;
    const comp = Math.hypot(dx, dy);
    return comp === 0 ? null : { x: dx / comp, y: dy / comp };
  };
  const u1 = versor(wall);
  const u2 = versor(vizinhas[0]);
  if (!u1 || !u2) return meia;
  const cos = Math.max(-1, Math.min(1, u1.x * u2.x + u1.y * u2.y));
  const meiaVizinha = vizinhas[0].thicknessMm / 2;
  const teto = Math.max(meia, meiaVizinha) * AVANCO_MAX;
  if (meiaVizinha === meia) {
    const tg = Math.tan(Math.acos(cos) / 2);
    if (!Number.isFinite(tg) || tg <= 1e-9) return teto;
    return Math.min(meia / tg, teto);
  }
  const sen = Math.sqrt(Math.max(0, 1 - cos * cos));
  if (sen <= 1e-9) return cos > 0 ? teto : 0;
  return Math.min(Math.max(0, (meiaVizinha + meia * cos) / sen), teto);
}
var SENO_MINIMO_MITRA = 0.14;
function recuoAteFace(walls, wall, end) {
  const p = wall[end];
  if (isFreeWallEnd(walls, p, wall.id)) return 0;
  const longe = end === "a" ? wall.b : wall.a;
  const dx = longe.x - p.x;
  const dy = longe.y - p.y;
  const comp = Math.hypot(dx, dy);
  if (comp === 0) return 0;
  const ux = dx / comp;
  const uy = dy / comp;
  let maior = 0;
  for (const o of walls) {
    if (o.id === wall.id) continue;
    const compartilhaVertice = o.a.x === p.x && o.a.y === p.y || o.b.x === p.x && o.b.y === p.y;
    const odx = o.b.x - o.a.x;
    const ody = o.b.y - o.a.y;
    const ocomp2 = odx * odx + ody * ody;
    if (ocomp2 === 0) continue;
    let t = ((p.x - o.a.x) * odx + (p.y - o.a.y) * ody) / ocomp2;
    t = Math.max(0, Math.min(1, t));
    const dist = Math.hypot(o.a.x + t * odx - p.x, o.a.y + t * ody - p.y);
    const noCorpo = dist <= o.thicknessMm / 2;
    if (!compartilhaVertice && !noCorpo) continue;
    const ocomp = Math.sqrt(ocomp2);
    const sen = Math.abs(ux * (ody / ocomp) - uy * (odx / ocomp));
    if (sen < SENO_MINIMO_MITRA) continue;
    const recuo = o.thicknessMm / 2 / sen;
    if (recuo > maior) maior = recuo;
  }
  return maior;
}

// utils/blueprintKernel/muro.ts
function pisoDoMuro(model, muro) {
  return model.levels.find((l) => l.id === muro.levelId)?.elevationMm ?? 0;
}
function acumulados(muro) {
  const s2 = [0];
  for (let i = 1; i < muro.pontos.length; i++) s2.push(s2[i - 1] + Math.hypot(muro.pontos[i].x - muro.pontos[i - 1].x, muro.pontos[i].y - muro.pontos[i - 1].y));
  return s2;
}
function noPercursoDoMuro(model, muro, d) {
  const s2 = acumulados(muro);
  const piso = pisoDoMuro(model, muro);
  const base = (i2) => muro.cotasDaBaseMm?.[i2] ?? piso;
  const L = s2[s2.length - 1];
  const t = Math.max(0, Math.min(L, d));
  let i = 1;
  while (i < s2.length - 1 && s2[i] < t) i++;
  const seg = s2[i] - s2[i - 1] || 1;
  const f = (t - s2[i - 1]) / seg;
  const a = muro.pontos[i - 1];
  const b = muro.pontos[i];
  return { p: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }, baseMm: base(i - 1) + (base(i) - base(i - 1)) * f };
}
function pedacos(model, muro, d0, d1) {
  if (d1 - d0 < 1e-6) return [];
  const s2 = acumulados(muro);
  const cortes = [d0, ...s2.filter((x) => x > d0 + 1e-6 && x < d1 - 1e-6), d1];
  const saida = [];
  for (let k = 1; k < cortes.length; k++) {
    const A = noPercursoDoMuro(model, muro, cortes[k - 1]);
    const B = noPercursoDoMuro(model, muro, cortes[k]);
    saida.push({ a: A.p, b: B.p, baseAMm: A.baseMm, baseBMm: B.baseMm, comprimentoMm: cortes[k] - cortes[k - 1] });
  }
  return saida;
}
function trechosDoMuro(model, muro) {
  const L = comprimentoDoMuro(muro);
  const saida = [];
  let d = 0;
  for (const g of muro.portoes) {
    saida.push(...pedacos(model, muro, d, Math.min(L, g.offsetMm)));
    d = Math.max(d, g.offsetMm + g.larguraMm);
  }
  saida.push(...pedacos(model, muro, d, L));
  return saida;
}
function areasDoMuro(model, muro) {
  const cheio = trechosDoMuro(model, muro).reduce((s2, t) => s2 + t.comprimentoMm, 0) / 1e3;
  const h = muro.alturaMm / 1e3;
  const mureta = (muro.alturaDaMuretaMm ?? 0) / 1e3;
  const r = (v) => Math.round(v * 100) / 100;
  if (muro.tipo === "ALVENARIA") return { alvenariaM2: r(cheio * h), gradeM2: 0, comprimentoCheioM: r(cheio) };
  if (muro.tipo === "GRADE") return { alvenariaM2: 0, gradeM2: r(cheio * h), comprimentoCheioM: r(cheio) };
  return { alvenariaM2: r(cheio * mureta), gradeM2: r(cheio * (h - mureta)), comprimentoCheioM: r(cheio) };
}

// utils/blueprintKernel/exterior.ts
function paredeEhExterna(model, wall, tolerance = DEFAULT_TOLERANCE_MM) {
  const comp = wallLength(wall);
  if (comp <= 0) return null;
  const ux = (wall.b.x - wall.a.x) / comp;
  const uy = (wall.b.y - wall.a.y) / comp;
  const nx = -uy;
  const ny = ux;
  const mx = (wall.a.x + wall.b.x) / 2;
  const my = (wall.a.y + wall.b.y) / 2;
  const d = wall.thicknessMm / 2 + 2 * tolerance + 1;
  const dentro = (p) => model.spaces.some(
    (s2) => s2.levelId === wall.levelId && pointInPolygon(s2.ring, p) && !s2.holes.some((h) => pointInPolygon(h, p))
  );
  const esquerda = dentro({ x: mx + nx * d, y: my + ny * d });
  const direita = dentro({ x: mx - nx * d, y: my - ny * d });
  if (esquerda && direita) return false;
  if (esquerda || direita) return true;
  return null;
}

// utils/blueprintKernel/coberturaExtrusao.ts
var MENSAGEM_DO_ERRO_DE_PERFIL = {
  PERFIL_CURTO: "O perfil precisa de pelo menos dois pontos",
  PERFIL_VOLTA: "O perfil volta sobre si mesmo (s decrescente)",
  PERFIL_INGREME: `Trecho do perfil mais \xEDngreme que ${AGUA_INCLINACAO_MAX_PCT} % \u2014 n\xE3o \xE9 \xE1gua, \xE9 parede`,
  EIXO_DEGENERADO: "O eixo da extrus\xE3o tem comprimento zero",
  PERFIL_SEM_AGUA: "O perfil s\xF3 tem trechos verticais \u2014 nenhuma \xE1gua"
};

// utils/blueprintKernel/sobreposicao.ts
function faixaVertical(x) {
  if ("thicknessMm" in x) return { base: 0, topo: x.heightMm };
  return { base: x.baseMm, topo: x.baseMm + x.alturaMm };
}
function pegadaEmPlanta(x) {
  if ("thicknessMm" in x) return cantosDaParede(x.a, x.b, x.thicknessMm);
  if (x.circular && FORMA_ESTRUTURAL[x.kind] === "PONTO") {
    const c = x.pontos[0];
    const r = x.larguraMm / 2;
    return Array.from({ length: 24 }, (_, i) => {
      const t = i / 24 * Math.PI * 2;
      return { x: c.x + r * Math.cos(t), y: c.y + r * Math.sin(t) };
    });
  }
  return contornoEmPlanta(x);
}
function ehConvexo(anel) {
  if (anel.length < 3) return false;
  let sinal = 0;
  for (let i = 0; i < anel.length; i++) {
    const a = anel[i];
    const b = anel[(i + 1) % anel.length];
    const c = anel[(i + 2) % anel.length];
    const z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (z === 0) continue;
    const s2 = z > 0 ? 1 : -1;
    if (sinal === 0) sinal = s2;
    else if (s2 !== sinal) return false;
  }
  return sinal !== 0;
}
function recortar(sujeito, faca) {
  const horario = signedArea(faca) < 0;
  let saida = sujeito;
  for (let i = 0; i < faca.length && saida.length > 0; i++) {
    const a = faca[i];
    const b = faca[(i + 1) % faca.length];
    const dentro = (p) => {
      const z = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
      return horario ? z <= 0 : z >= 0;
    };
    const corta = (p, q) => {
      const d1 = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
      const d2 = (b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x);
      const t = d1 / (d1 - d2);
      return { x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) };
    };
    const entrada = saida;
    saida = [];
    for (let k = 0; k < entrada.length; k++) {
      const atual = entrada[k];
      const anterior = entrada[(k + entrada.length - 1) % entrada.length];
      if (dentro(atual)) {
        if (!dentro(anterior)) saida.push(corta(anterior, atual));
        saida.push(atual);
      } else if (dentro(anterior)) {
        saida.push(corta(anterior, atual));
      }
    }
  }
  return saida;
}
function recorteComum(um, outro) {
  if (um.length < 3 || outro.length < 3) return [];
  const faca = ehConvexo(outro) ? outro : ehConvexo(um) ? um : null;
  if (!faca) return [];
  const sujeito = faca === outro ? um : outro;
  return recortar(sujeito, faca);
}
function areaComum(um, outro) {
  if (um.length < 3 || outro.length < 3) return 0;
  const faca = ehConvexo(outro) ? outro : ehConvexo(um) ? um : null;
  if (!faca) return 0;
  const sujeito = faca === outro ? um : outro;
  return polygonArea(recortar(sujeito, faca));
}
function sobreposicoesDe(model, id) {
  const alvo = model.walls.find((w) => w.id === id) ?? (model.structures ?? []).find((s2) => s2.id === id) ?? null;
  if (!alvo) return [];
  const nivel = alvo.levelId;
  const candidatos = [
    // Parede só entra como candidata quando o alvo NÃO é parede.
    ..."thicknessMm" in alvo ? [] : model.walls.filter((w) => w.levelId === nivel),
    ...(model.structures ?? []).filter((s2) => s2.levelId === nivel && s2.id !== id)
  ];
  const meu = pegadaEmPlanta(alvo);
  const minha = faixaVertical(alvo);
  const achadas = [];
  for (const outro of candidatos) {
    const dele = faixaVertical(outro);
    const alturaMm = Math.min(minha.topo, dele.topo) - Math.max(minha.base, dele.base);
    if (alturaMm <= 0) continue;
    const areaPlantaMm2 = areaComum(meu, pegadaEmPlanta(outro));
    if (areaPlantaMm2 <= 0) continue;
    achadas.push({
      aId: "thicknessMm" in outro ? outro.id : alvo.id,
      bId: "thicknessMm" in outro ? alvo.id : outro.id,
      areaPlantaMm2,
      alturaMm,
      volumeMm3: areaPlantaMm2 * alturaMm
    });
  }
  return achadas;
}
function sobreposicoesDoModelo(model) {
  const vistas = /* @__PURE__ */ new Set();
  const todas = [];
  for (const s2 of model.structures ?? []) {
    for (const so of sobreposicoesDe(model, s2.id)) {
      const chave = [so.aId, so.bId].sort().join("|");
      if (vistas.has(chave)) continue;
      vistas.add(chave);
      todas.push(so);
    }
  }
  return todas;
}

// utils/blueprintKernel/escada.ts
function nivelDeChegada(model, escada) {
  const partida = model.levels.find((l) => l.id === escada.levelId);
  if (!partida) return null;
  if (ehEscadaDeAcesso(escada)) return partida;
  if (escada.ateLevelId) {
    const declarada = model.levels.find((l) => l.id === escada.ateLevelId);
    if (declarada && declarada.elevationMm > partida.elevationMm) return declarada;
  }
  let melhor = null;
  for (const l of model.levels) {
    if (l.elevationMm <= partida.elevationMm) continue;
    if (!melhor || l.elevationMm < melhor.elevationMm) melhor = l;
  }
  return melhor ? naCotaSobreAEscada(model, melhor, escada) : null;
}
function naCotaSobreAEscada(model, primeiro, escada) {
  const empatados = model.levels.filter((l) => l.elevationMm === primeiro.elevationMm);
  if (empatados.length < 2) return primeiro;
  const fim = escada.pontos[escada.pontos.length - 1];
  const cobre = (l) => (model.spaces ?? []).some((s2) => s2.levelId === l.id && pointInPolygon(s2.ring, fim)) || model.structures.some((s2) => s2.levelId === l.id && s2.kind === "LAJE" && pointInPolygon(contornoEmPlanta(s2), fim));
  return empatados.find(cobre) ?? primeiro;
}
function pisoAcabadoEm(model, levelId, p) {
  const space = (model.spaces ?? []).find((s2) => s2.levelId === levelId && pointInPolygon(s2.ring, p) && !s2.holes.some((h) => pointInPolygon(h, p)));
  if (!space) return null;
  const camadas = acabamentosDoAmbiente(model, space)?.piso;
  if (!camadas || camadas.length === 0) return null;
  return camadas.reduce((t, c) => t + c.espessuraMm, 0);
}
function pisosAcabadosDaEscada(model, escada) {
  if (escada.pontos.length === 0) return { partidaMm: null, chegadaMm: null };
  if (ehEscadaDeAcesso(escada)) {
    const a = acessoNoPredio(model, escada);
    if (!a) return { partidaMm: null, chegadaMm: null };
    return a.calcadaAbaixo ? { partidaMm: null, chegadaMm: a.pisoMm } : { partidaMm: a.pisoMm, chegadaMm: null };
  }
  const chegada = nivelDeChegada(model, escada);
  return {
    partidaMm: pisoAcabadoEm(model, escada.levelId, escada.pontos[0]),
    chegadaMm: chegada ? pisoAcabadoEm(model, chegada.id, escada.pontos[escada.pontos.length - 1]) : null
  };
}
function desnivelDaEscada(model, escada) {
  const partida = model.levels.find((l) => l.id === escada.levelId);
  if (!partida) return 0;
  if (ehEscadaDeAcesso(escada)) return Math.abs(partida.elevationMm + (acessoNoPredio(model, escada)?.pisoMm ?? 0) - escada.desdeCotaMm);
  const chegada = nivelDeChegada(model, escada);
  const pisos = pisosAcabadosDaEscada(model, escada);
  const naPartida = pisos.partidaMm ?? 0;
  if (!chegada) return partida.defaultHeightMm - naPartida;
  return chegada.elevationMm + (pisos.chegadaMm ?? 0) - (partida.elevationMm + naPartida);
}
var ALCANCE_DO_ACESSO_NO_PREDIO_MM = 1e3;
function acessoNoPredio(model, escada) {
  const piso = model.levels.find((l) => l.id === escada.levelId);
  const pts = escada.pontos;
  if (!piso || pts.length < 2 || !ehEscadaDeAcesso(escada)) return null;
  const pisoAdiante = (ponta, antes) => {
    const dx = ponta.x - antes.x;
    const dy = ponta.y - antes.y;
    const len = Math.hypot(dx, dy);
    if (len === 0) return null;
    for (let d = 0; d <= ALCANCE_DO_ACESSO_NO_PREDIO_MM; d += 25) {
      const p = point(ponta.x + dx / len * d, ponta.y + dy / len * d);
      const temAmbiente = (model.spaces ?? []).some((s2) => s2.levelId === piso.id && pointInPolygon(s2.ring, p) && !s2.holes.some((h) => pointInPolygon(h, p)));
      if (temAmbiente) return pisoAcabadoEm(model, piso.id, p);
    }
    return null;
  };
  const noFim = pisoAdiante(pts[pts.length - 1], pts[pts.length - 2]);
  if (escada.desdeCotaMm < piso.elevationMm + (noFim ?? 0)) return { calcadaAbaixo: true, pisoMm: noFim };
  return { calcadaAbaixo: false, pisoMm: pisoAdiante(pts[0], pts[1]) };
}
function ehEscadaDeAcesso(escada) {
  return escada.desdeCotaMm !== void 0 && escada.desdeCotaMm !== null;
}
function baseDaEscadaMm(model, escada) {
  if (!ehEscadaDeAcesso(escada)) return pisosAcabadosDaEscada(model, escada).partidaMm ?? 0;
  const piso = model.levels.find((l) => l.id === escada.levelId);
  if (!piso) return 0;
  const a = acessoNoPredio(model, escada);
  if (!a) return Math.min(0, escada.desdeCotaMm - piso.elevationMm);
  return a.calcadaAbaixo ? escada.desdeCotaMm - piso.elevationMm : a.pisoMm ?? 0;
}
function comprimentoDoPercurso(pontos) {
  let total = 0;
  for (let i = 0; i + 1 < pontos.length; i++) {
    total += Math.hypot(pontos[i + 1].x - pontos[i].x, pontos[i + 1].y - pontos[i].y);
  }
  return total;
}
function noPercurso(pontos, u) {
  let restante = Math.max(0, u);
  for (let i = 0; i + 1 < pontos.length; i++) {
    const dx = pontos[i + 1].x - pontos[i].x;
    const dy = pontos[i + 1].y - pontos[i].y;
    const comp = Math.hypot(dx, dy);
    if (comp === 0) continue;
    const dir = { x: dx / comp, y: dy / comp };
    if (restante <= comp || i + 2 === pontos.length) {
      return { p: { x: pontos[i].x + dir.x * restante, y: pontos[i].y + dir.y * restante }, dir };
    }
    restante -= comp;
  }
  return { p: pontos[0], dir: { x: 1, y: 0 } };
}
function cruzamento(p, u, q, v) {
  const den = u.x * v.y - u.y * v.x;
  if (Math.abs(den) < 0.05) return null;
  const t = ((q.x - p.x) * v.y - (q.y - p.y) * v.x) / den;
  return { x: p.x + t * u.x, y: p.y + t * u.y };
}
function contornoDaEscada(escada) {
  const { esquerda, direita } = bordasDaEscada(escada);
  if (esquerda.length === 0) return [];
  return [...esquerda, ...direita.slice().reverse()];
}
function bordasDaEscada(escada) {
  const pts = escada.pontos;
  const meia = escada.larguraMm / 2;
  const trechos = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    const dy = pts[i + 1].y - pts[i].y;
    const comp = Math.hypot(dx, dy);
    if (comp === 0) continue;
    const dir = { x: dx / comp, y: dy / comp };
    trechos.push({ p: pts[i], dir, n: { x: -dir.y, y: dir.x } });
  }
  if (trechos.length === 0) return { esquerda: [], direita: [] };
  const borda = (lado) => {
    const saida = [];
    const desloca = (p, n4) => ({ x: p.x + n4.x * meia * lado, y: p.y + n4.y * meia * lado });
    saida.push(desloca(trechos[0].p, trechos[0].n));
    for (let i = 0; i + 1 < trechos.length; i++) {
      const a = trechos[i];
      const b = trechos[i + 1];
      const pa = desloca(a.p, a.n);
      const pb = desloca(b.p, b.n);
      saida.push(cruzamento(pa, a.dir, pb, b.dir) ?? pb);
    }
    const ultimo = trechos[trechos.length - 1];
    saida.push(desloca(pts[pts.length - 1], ultimo.n));
    return saida.map((p) => point(roundToMm(p.x), roundToMm(p.y)));
  };
  return { esquerda: borda(1), direita: borda(-1) };
}
function degrausDaEscada(model, escada) {
  if (escada.tipo === "RAMPA") return [];
  const m = medirEscada(model, escada);
  if (m.degraus < 2) return [];
  const meia = escada.larguraMm / 2;
  const saida = [];
  for (const lance of m.lances) {
    for (let j = 0; j < lance.degraus; j++) {
      const i = saida.length;
      const u = lance.inicioMm + j * lance.pisoMm;
      const { p, dir } = noPercurso(escada.pontos, u);
      const n4 = { x: -dir.y, y: dir.x };
      saida.push({
        indice: i,
        uMm: u,
        cotaMm: (i + 1) * m.espelhoMm,
        a: { x: p.x + n4.x * meia, y: p.y + n4.y * meia },
        b: { x: p.x - n4.x * meia, y: p.y - n4.y * meia }
      });
    }
  }
  return saida;
}
function trechosDePatamar(escada) {
  if (!escada.comPatamares) return [];
  const pts = escada.pontos;
  const total = comprimentoDoPercurso(pts);
  const brutos = [];
  let u = 0;
  for (let k = 1; k + 1 < pts.length; k++) {
    u += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
    const c1 = Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
    const c2 = Math.hypot(pts[k + 1].x - pts[k].x, pts[k + 1].y - pts[k].y);
    if (c1 === 0 || c2 === 0) continue;
    const d1 = { x: (pts[k].x - pts[k - 1].x) / c1, y: (pts[k].y - pts[k - 1].y) / c1 };
    const d2 = { x: (pts[k + 1].x - pts[k].x) / c2, y: (pts[k + 1].y - pts[k].y) / c2 };
    const alinhado = Math.abs(d1.x * d2.y - d1.y * d2.x) < 0.05 && d1.x * d2.x + d1.y * d2.y > 0;
    const meio = (alinhado ? escada.patamarMm ?? escada.larguraMm : escada.larguraMm) / 2;
    const giro = alinhado ? 0 : Math.sign(d1.x * d2.y - d1.y * d2.x);
    brutos.push({ inicioMm: Math.max(0, u - meio), fimMm: Math.min(total, u + meio), giro });
  }
  const juntos = [];
  for (const t of brutos) {
    const ultimo = juntos[juntos.length - 1];
    const voltaDoU = escada.tipo === "ESCADA" && !!ultimo && t.giro !== 0 && ultimo.giro === t.giro;
    if (ultimo && (voltaDoU || t.inicioMm - ultimo.fimMm < escada.larguraMm / 2)) {
      ultimo.fimMm = Math.max(ultimo.fimMm, t.fimMm);
      ultimo.giro = t.giro;
    } else juntos.push({ ...t });
  }
  return juntos.map(({ inicioMm, fimMm }) => ({ inicioMm, fimMm }));
}
function repartirEspelhos(comprimentos, n4) {
  if (comprimentos.length === 1) return [n4];
  const pisadas = n4 - comprimentos.length;
  const soma = comprimentos.reduce((t, x) => t + x, 0);
  if (pisadas <= 0 || soma <= 0) {
    const k2 = comprimentos.map(() => Math.max(1, Math.floor(n4 / comprimentos.length)));
    k2[0] += n4 - k2.reduce((t, x) => t + x, 0);
    return k2;
  }
  const P = soma / pisadas;
  const pedidos = comprimentos.map((L) => L / P + 1);
  const k = pedidos.map((x) => Math.max(1, Math.floor(x + 1e-9)));
  let sobra = n4 - k.reduce((t, x) => t + x, 0);
  const ordem = pedidos.map((x, i) => ({ i, resto: x - Math.floor(x + 1e-9) })).sort((a, b) => b.resto - a.resto || a.i - b.i);
  for (let j = 0; sobra > 0; j = (j + 1) % ordem.length, sobra--) k[ordem[j].i]++;
  for (let j = ordem.length - 1; sobra < 0; j = (j - 1 + ordem.length) % ordem.length) {
    if (k[ordem[j].i] > 1) {
      k[ordem[j].i]--;
      sobra++;
    }
  }
  return k;
}
function pelaFormulaDeBlondel(escada, limites, degraus, espelhoMm) {
  if (escada.alvoBlondelMm === void 0) return null;
  const P = escada.alvoBlondelMm - 2 * espelhoMm;
  if (!(P > 0)) return null;
  const comprimentos = limites.map((l) => l.fimMm - l.inicioMm);
  const capacidades = comprimentos.map((L) => Math.floor(L / P + 1e-6) + 1);
  if (capacidades.reduce((t, c) => t + c, 0) < degraus) return null;
  const k = repartirEspelhos(comprimentos, degraus).map((x, i) => Math.min(x, capacidades[i]));
  for (let falta = degraus - k.reduce((t, x) => t + x, 0); falta > 0; falta--) {
    let melhor = -1;
    k.forEach((x, i) => {
      if (x < capacidades[i] && (melhor < 0 || capacidades[i] - x > capacidades[melhor] - k[melhor])) melhor = i;
    });
    k[melhor]++;
  }
  const ultimo = limites.length - 1;
  const lances = limites.map((l, i) => {
    const ocupa = Math.max(0, k[i] - 1) * P;
    if (limites.length === 1 || i === ultimo) return { inicioMm: l.inicioMm, fimMm: l.inicioMm + ocupa };
    if (i === 0) return { inicioMm: l.fimMm - ocupa, fimMm: l.fimMm };
    const folga = (l.fimMm - l.inicioMm - ocupa) / 2;
    return { inicioMm: l.inicioMm + folga, fimMm: l.inicioMm + folga + ocupa };
  });
  return { pisoMm: P, contagens: k, lances };
}
function fechoHorario(pontos) {
  const ps = [...new Map(pontos.map((p) => [`${p.x},${p.y}`, p])).values()].sort((a, b) => a.x - b.x || a.y - b.y);
  if (ps.length < 3) return ps;
  const cruz2 = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const baixo = [];
  for (const p of ps) {
    while (baixo.length >= 2 && cruz2(baixo[baixo.length - 2], baixo[baixo.length - 1], p) <= 0) baixo.pop();
    baixo.push(p);
  }
  const cima = [];
  for (const p of [...ps].reverse()) {
    while (cima.length >= 2 && cruz2(cima[cima.length - 2], cima[cima.length - 1], p) <= 0) cima.pop();
    cima.push(p);
  }
  return [...baixo.slice(0, -1), ...cima.slice(0, -1)].reverse();
}
function medirEscada(model, escada) {
  const desnivelMm = desnivelDaEscada(model, escada);
  const comprimentoMm2 = comprimentoDoPercurso(escada.pontos);
  const contorno = contornoDaEscada(escada);
  const chegada = nivelDeChegada(model, escada);
  const inclinacaoPct = comprimentoMm2 > 0 ? desnivelMm / comprimentoMm2 * 100 : 0;
  const comprimentoInclinadoMm = Math.hypot(comprimentoMm2, desnivelMm);
  const pisos = pisosAcabadosDaEscada(model, escada);
  const pisoNaPartidaMm = pisos.partidaMm;
  const pisoNaChegadaMm = pisos.chegadaMm;
  const trechos = trechosDePatamar(escada);
  const limites = [];
  let de = 0;
  for (const t of trechos) {
    limites.push({ inicioMm: de, fimMm: Math.max(de, t.inicioMm) });
    de = t.fimMm;
  }
  limites.push({ inicioMm: de, fimMm: Math.max(de, comprimentoMm2) });
  if (escada.tipo === "RAMPA" && trechos.length > 0) {
    const somaDosLances2 = limites.reduce((t, l) => t + (l.fimMm - l.inicioMm), 0);
    const alturaDe = (l) => somaDosLances2 > 0 ? desnivelMm * (l.fimMm - l.inicioMm) / somaDosLances2 : 0;
    const lances2 = limites.map((l) => ({ ...l, degraus: 0, pisoMm: 0, alturaMm: alturaDe(l) }));
    let acumulado2 = 0;
    const patamares2 = trechos.map((t, i) => {
      acumulado2 += lances2[i].alturaMm;
      return { ...t, cotaMm: acumulado2 };
    });
    return {
      desnivelMm,
      pisoNaPartidaMm,
      pisoNaChegadaMm,
      lances: lances2,
      patamares: patamares2,
      nivelDeChegada: chegada,
      degraus: 0,
      espelhoMm: 0,
      pisoMm: 0,
      comprimentoMm: comprimentoMm2,
      comprimentoInclinadoMm: Math.hypot(somaDosLances2, desnivelMm) + trechos.reduce((t, p) => t + (p.fimMm - p.inicioMm), 0),
      inclinacaoPct: somaDosLances2 > 0 ? desnivelMm / somaDosLances2 * 100 : 0,
      blondelMm: 0,
      contorno,
      areaPlantaMm2: contorno.length >= 3 ? Math.round(polygonArea(contorno)) : 0
    };
  }
  if (escada.tipo === "RAMPA") {
    return {
      desnivelMm,
      pisoNaPartidaMm,
      pisoNaChegadaMm,
      lances: [],
      patamares: [],
      nivelDeChegada: chegada,
      degraus: 0,
      espelhoMm: 0,
      pisoMm: 0,
      comprimentoMm: comprimentoMm2,
      comprimentoInclinadoMm,
      inclinacaoPct,
      blondelMm: 0,
      contorno,
      areaPlantaMm2: contorno.length >= 3 ? Math.round(polygonArea(contorno)) : 0
    };
  }
  const degraus = Math.max(2, Math.round(desnivelMm / escada.alvoEspelhoMm) || 2);
  const espelhoMm = desnivelMm / degraus;
  const porBlondel = pelaFormulaDeBlondel(escada, limites, degraus, espelhoMm);
  const contagens = porBlondel?.contagens ?? repartirEspelhos(limites.map((l) => l.fimMm - l.inicioMm), degraus);
  const lances = porBlondel ? porBlondel.lances.map((l, i) => ({ ...l, degraus: contagens[i], pisoMm: contagens[i] > 1 ? porBlondel.pisoMm : 0, alturaMm: contagens[i] * espelhoMm })) : limites.map((l, i) => ({
    ...l,
    degraus: contagens[i],
    pisoMm: contagens[i] > 1 ? (l.fimMm - l.inicioMm) / (contagens[i] - 1) : 0,
    alturaMm: contagens[i] * espelhoMm
  }));
  let acumulado = 0;
  const patamares = trechos.map((t, i) => {
    acumulado += contagens[i];
    const entre = porBlondel ? { inicioMm: lances[i].fimMm, fimMm: lances[i + 1].inicioMm } : t;
    return { ...entre, cotaMm: acumulado * espelhoMm };
  });
  const somaDosLances = lances.reduce((t, l) => t + (l.fimMm - l.inicioMm), 0);
  const pisoMm = porBlondel ? porBlondel.pisoMm : degraus > lances.length ? somaDosLances / (degraus - lances.length) : 0;
  const blondelMm = 2 * espelhoMm + pisoMm;
  return {
    desnivelMm,
    pisoNaPartidaMm,
    pisoNaChegadaMm,
    lances,
    patamares,
    nivelDeChegada: chegada,
    degraus,
    espelhoMm,
    pisoMm,
    comprimentoMm: comprimentoMm2,
    comprimentoInclinadoMm,
    inclinacaoPct,
    blondelMm,
    contorno,
    areaPlantaMm2: contorno.length >= 3 ? Math.round(polygonArea(contorno)) : 0
  };
}
function furosDaEscada(model) {
  const lajes = (model.structures ?? []).filter((s2) => s2.kind === "LAJE");
  if (lajes.length === 0) return [];
  const cotaDoNivel = (levelId) => model.levels.find((l) => l.id === levelId)?.elevationMm ?? null;
  const saida = [];
  for (const escada of model.stairs ?? []) {
    const trecho = trechoVerticalDaEscada(model, escada);
    if (!trecho) continue;
    const { partida, chegada } = trecho;
    const pegada = contornoDaEscada(escada);
    if (pegada.length < 3) continue;
    for (const laje of lajes) {
      const base = cotaDoNivel(laje.levelId);
      if (base === null) continue;
      const cotaDaLaje = base + laje.baseMm;
      if (cotaDaLaje <= partida || cotaDaLaje > chegada) continue;
      const contorno = recorteComum(pegada, contornoEmPlanta(laje));
      if (contorno.length < 3) continue;
      const areaMm2 = Math.round(polygonArea(contorno));
      if (areaMm2 <= 0) continue;
      saida.push({ escadaId: escada.id, structuralId: laje.id, areaMm2, contorno });
    }
  }
  return saida;
}
function trechoVerticalDaEscada(model, escada) {
  if (ehEscadaDeAcesso(escada)) return null;
  const partida = model.levels.find((l) => l.id === escada.levelId)?.elevationMm;
  if (partida === void 0) return null;
  return { partida, chegada: partida + baseDaEscadaMm(model, escada) + desnivelDaEscada(model, escada) };
}
function cotaNoPercurso(desnivelMm, comprimentoMm2, u) {
  if (comprimentoMm2 <= 0) return 0;
  return desnivelMm * Math.max(0, Math.min(comprimentoMm2, u)) / comprimentoMm2;
}
function fatiasDaEscada(model, escada) {
  const m = medirEscada(model, escada);
  if (escada.tipo === "RAMPA" && m.patamares.length > 0) {
    const saida2 = [];
    let cota = 0;
    m.lances.forEach((l, i) => {
      if (l.fimMm > l.inicioMm) {
        const [a0, b0] = ladosNoEixo(escada, l.inicioMm);
        const [a1, b1] = ladosNoEixo(escada, l.fimMm);
        saida2.push({ indice: saida2.length, cantos: [a0, a1, b1, b0], cotasMm: [cota, cota + l.alturaMm, cota + l.alturaMm, cota] });
      }
      cota += l.alturaMm;
      const p = m.patamares[i];
      if (p) {
        const cantos = fechoHorario(bordasEntre(escada, p.inicioMm, p.fimMm));
        saida2.push({ indice: saida2.length, cantos, cotasMm: cantos.map(() => p.cotaMm) });
      }
    });
    return saida2;
  }
  if (escada.tipo === "RAMPA") {
    const { esquerda, direita } = bordasDaEscada(escada);
    if (esquerda.length < 2) return [];
    const saida2 = [];
    let u = 0;
    for (let k = 0; k + 1 < escada.pontos.length; k++) {
      const trecho = Math.hypot(
        escada.pontos[k + 1].x - escada.pontos[k].x,
        escada.pontos[k + 1].y - escada.pontos[k].y
      );
      const cotaA = cotaNoPercurso(m.desnivelMm, m.comprimentoMm, u);
      const cotaB = cotaNoPercurso(m.desnivelMm, m.comprimentoMm, u + trecho);
      saida2.push({
        indice: k,
        cantos: [esquerda[k], esquerda[k + 1], direita[k + 1], direita[k]],
        cotasMm: [cotaA, cotaB, cotaB, cotaA]
      });
      u += trecho;
    }
    return saida2;
  }
  const degraus = degrausDaEscada(model, escada);
  let ultimoDoLance = -1;
  const fimDoLance = /* @__PURE__ */ new Set();
  for (const l of m.lances) {
    ultimoDoLance += l.degraus;
    fimDoLance.add(ultimoDoLance);
  }
  const saida = [];
  for (let i = 0; i + 1 < degraus.length; i++) {
    const de = degraus[i];
    const ate = degraus[i + 1];
    if (fimDoLance.has(i) && m.patamares.length > 0) {
      const cantos = fechoHorario(bordasEntre(escada, de.uMm, ate.uMm));
      saida.push({ indice: i, cantos, cotasMm: cantos.map(() => de.cotaMm) });
      continue;
    }
    saida.push({
      indice: i,
      cantos: [de.a, ate.a, ate.b, de.b],
      cotasMm: [de.cotaMm, de.cotaMm, de.cotaMm, de.cotaMm]
    });
  }
  const ultimo = degraus[degraus.length - 1];
  if (ultimo && m.comprimentoMm - ultimo.uMm > 1) {
    const cantos = fechoHorario(bordasEntre(escada, ultimo.uMm, m.comprimentoMm));
    saida.push({ indice: saida.length, cantos, cotasMm: cantos.map(() => ultimo.cotaMm) });
  }
  return saida;
}
function bordasEntre(escada, u0, u1) {
  const saida = [...ladosNoEixo(escada, u0), ...ladosNoEixo(escada, u1)];
  const { esquerda, direita } = bordasDaEscada(escada);
  if (esquerda.length === escada.pontos.length) {
    let u = 0;
    for (let k = 1; k + 1 < escada.pontos.length; k++) {
      u += Math.hypot(escada.pontos[k].x - escada.pontos[k - 1].x, escada.pontos[k].y - escada.pontos[k - 1].y);
      if (u > u0 && u < u1) saida.push(esquerda[k], direita[k]);
    }
  }
  return saida;
}
function ladosNoEixo(escada, u) {
  const meia = escada.larguraMm / 2;
  const { p, dir } = noPercurso(escada.pontos, u);
  const n4 = { x: -dir.y, y: dir.x };
  return [point(roundToMm(p.x + n4.x * meia), roundToMm(p.y + n4.y * meia)), point(roundToMm(p.x - n4.x * meia), roundToMm(p.y - n4.y * meia))];
}

// utils/blueprintKernel/juncoes.ts
var MITRA_MAX = 4;
var cruz = (a, b) => a.x * b.y - a.y * b.x;
var rot90 = (v) => ({ x: -v.y, y: v.x });
var escala = (v, k) => ({ x: v.x * k, y: v.y * k });
function versorDoEixo(de, para) {
  const dx = para.x - de.x;
  const dy = para.y - de.y;
  const comp = Math.hypot(dx, dy);
  return comp === 0 ? null : { x: dx / comp, y: dy / comp };
}
function pontasNaJuncao(walls, p, toleranciaMm = DEFAULT_TOLERANCE_MM) {
  const pontas = [];
  for (const w of walls) {
    for (const end of ["a", "b"]) {
      if (Math.hypot(w[end].x - p.x, w[end].y - p.y) > toleranciaMm) continue;
      const d = versorDoEixo(w[end], end === "a" ? w.b : w.a);
      if (!d) continue;
      pontas.push({
        wallId: w.id,
        end,
        d,
        anguloRad: Math.atan2(d.y, d.x),
        meiaMm: w.thicknessMm / 2,
        origem: w[end]
      });
    }
  }
  pontas.sort((a, b) => a.anguloRad - b.anguloRad || a.wallId.localeCompare(b.wallId));
  return pontas;
}
function avancoAteAReta(V, off, d, Q, w) {
  const den = cruz(d, w);
  if (Math.abs(den) < SENO_MINIMO_MITRA) return null;
  const r = { x: V.x + off.x - Q.x, y: V.y + off.y - Q.y };
  return cruz(r, w) / den;
}
function encostoEm(o, p, meiaPropria) {
  const dx = o.b.x - o.a.x;
  const dy = o.b.y - o.a.y;
  const comp2 = dx * dx + dy * dy;
  if (comp2 === 0) return null;
  const comp = Math.sqrt(comp2);
  const s2 = ((p.x - o.a.x) * dx + (p.y - o.a.y) * dy) / comp;
  const sPreso = Math.max(0, Math.min(comp, s2));
  const dist = Math.hypot(o.a.x + sPreso / comp * dx - p.x, o.a.y + sPreso / comp * dy - p.y);
  if (dist > o.thicknessMm / 2) return null;
  const margem = o.thicknessMm / 2 + meiaPropria;
  if (s2 >= margem && s2 <= comp - margem) return { tipo: "MEIO", wall: o };
  const naPontaA = s2 < comp / 2;
  return {
    tipo: "QUINA",
    wall: o,
    origem: naPontaA ? o.a : o.b,
    d: naPontaA ? { x: dx / comp, y: dy / comp } : { x: -dx / comp, y: -dy / comp }
  };
}
function faceDaVizinha(vizinha, lado) {
  const off = escala(rot90(vizinha.d), lado * vizinha.meiaMm);
  return { x: vizinha.origem.x + off.x, y: vizinha.origem.y + off.y };
}
function lequeNoVertice(walls, p, meiaRef) {
  const leque = pontasNaJuncao(walls, p);
  const jaTem = new Set(leque.map((x) => x.wallId));
  for (const o of walls) {
    if (jaTem.has(o.id)) continue;
    const e = encostoEm(o, p, meiaRef);
    if (e?.tipo !== "QUINA") continue;
    leque.push({
      wallId: o.id,
      // A quina é a ponta DELA que está mais perto; qual das duas, `encostoEm`
      // já decidiu ao devolver a origem.
      end: e.origem === o.a ? "a" : "b",
      d: e.d,
      anguloRad: Math.atan2(e.d.y, e.d.x),
      meiaMm: o.thicknessMm / 2,
      origem: e.origem
    });
  }
  leque.sort((a, b) => a.anguloRad - b.anguloRad || a.wallId.localeCompare(b.wallId));
  return leque;
}
function mitraDaPonta(walls, wall, end) {
  const V = wall[end];
  const meia = wall.thicknessMm / 2;
  const u = versorDoEixo(wall.a, wall.b);
  if (!u) return { esquerdaMm: 0, direitaMm: 0 };
  const n4 = rot90(u);
  const d = end === "a" ? u : { x: -u.x, y: -u.y };
  const antiHorariaEhEsquerda = end === "a";
  const offAntiHoraria = escala(rot90(d), meia);
  const offHoraria = escala(rot90(d), -meia);
  const limite = (m, meiaOutra) => {
    const teto = MITRA_MAX * Math.max(meia, meiaOutra);
    return Math.max(-teto, Math.min(teto, m));
  };
  let antiHoraria = 0;
  let horaria = 0;
  const leque = lequeNoVertice(walls, V, meia);
  const iEu = leque.findIndex((x) => x.wallId === wall.id && x.end === end);
  const hosp = [];
  for (const o of walls) {
    if (o.id === wall.id) continue;
    if (leque.some((x) => x.wallId === o.id)) continue;
    const e = encostoEm(o, V, meia);
    if (e?.tipo === "MEIO") hosp.push(o);
  }
  if (leque.length >= 2 && iEu >= 0) {
    const proxima = leque[(iEu + 1) % leque.length];
    const anterior = leque[(iEu - 1 + leque.length) % leque.length];
    const aAnti = avancoAteAReta(V, offAntiHoraria, d, faceDaVizinha(proxima, -1), proxima.d);
    if (aAnti !== null) antiHoraria = limite(aAnti, proxima.meiaMm);
    const aHor = avancoAteAReta(V, offHoraria, d, faceDaVizinha(anterior, 1), anterior.d);
    if (aHor !== null) horaria = limite(aHor, anterior.meiaMm);
  }
  if (leque.length < 2 && hosp.length === 0) {
    if (isFreeWallEnd(walls, V, wall.id)) return { esquerdaMm: 0, direitaMm: 0 };
    const e = extensaoDeCanto(walls, wall, end);
    return { esquerdaMm: e, direitaMm: e };
  }
  for (const o of hosp) {
    const w = versorDoEixo(o.a, o.b);
    if (!w) continue;
    const m = rot90(w);
    const longe = end === "a" ? wall.b : wall.a;
    const lado = Math.sign((longe.x - V.x) * m.x + (longe.y - V.y) * m.y) || 1;
    const Q = {
      x: o.a.x + m.x * lado * (o.thicknessMm / 2),
      y: o.a.y + m.y * lado * (o.thicknessMm / 2)
    };
    const meiaO = o.thicknessMm / 2;
    const aAnti = avancoAteAReta(V, offAntiHoraria, d, Q, w);
    if (aAnti !== null) antiHoraria = Math.min(antiHoraria, limite(aAnti, meiaO));
    const aHor = avancoAteAReta(V, offHoraria, d, Q, w);
    if (aHor !== null) horaria = Math.min(horaria, limite(aHor, meiaO));
  }
  return antiHorariaEhEsquerda ? { esquerdaMm: antiHoraria, direitaMm: horaria } : { esquerdaMm: horaria, direitaMm: antiHoraria };
}
function poligonoDaJuncao(walls, p) {
  const naPonta = pontasNaJuncao(walls, p);
  if (!naPonta.length) return null;
  const pontas = lequeNoVertice(walls, p, Math.max(...naPonta.map((x) => x.meiaMm)));
  if (pontas.length < 3) return null;
  const anel = [];
  for (let i = 0; i < pontas.length; i++) {
    const eu = pontas[i];
    const proxima = pontas[(i + 1) % pontas.length];
    const anterior = pontas[(i - 1 + pontas.length) % pontas.length];
    const offAnti = escala(rot90(eu.d), eu.meiaMm);
    const offHor = escala(rot90(eu.d), -eu.meiaMm);
    const aHor = avancoAteAReta(eu.origem, offHor, eu.d, faceDaVizinha(anterior, 1), anterior.d) ?? 0;
    const aAnti = avancoAteAReta(eu.origem, offAnti, eu.d, faceDaVizinha(proxima, -1), proxima.d) ?? 0;
    anel.push({
      x: eu.origem.x + offHor.x - eu.d.x * aHor,
      y: eu.origem.y + offHor.y - eu.d.y * aHor
    });
    anel.push({
      x: eu.origem.x + offAnti.x - eu.d.x * aAnti,
      y: eu.origem.y + offAnti.y - eu.d.y * aAnti
    });
  }
  const limpo = [];
  for (const q of anel) {
    const r = { x: roundToMm(q.x), y: roundToMm(q.y) };
    const ultimo = limpo[limpo.length - 1];
    if (ultimo && ultimo.x === r.x && ultimo.y === r.y) continue;
    limpo.push(r);
  }
  while (limpo.length > 1) {
    const primeiro = limpo[0];
    const ultimo = limpo[limpo.length - 1];
    if (primeiro.x === ultimo.x && primeiro.y === ultimo.y) limpo.pop();
    else break;
  }
  if (limpo.length < 3) return null;
  if (Math.abs(signedArea(limpo)) < 100) return null;
  return limpo;
}

// utils/blueprintKernel/corpoDaParede.ts
function parteDoMiolo(walls, wall, p) {
  const anel = poligonoDaJuncao(walls, p);
  if (!anel) return 0;
  const pontas = pontasNaJuncao(walls, p);
  if (!pontas.length) return 0;
  const maior = Math.max(...pontas.map((x) => x.meiaMm));
  const donas = new Set(pontas.filter((x) => x.meiaMm === maior).map((x) => x.wallId));
  if (!donas.has(wall.id)) return 0;
  return Math.abs(polygonArea(anel)) / donas.size;
}
function cedidoNosCruzamentos(walls, wall) {
  const ax = wall.a.x, ay = wall.a.y;
  const ux = wall.b.x - ax, uy = wall.b.y - ay;
  const L1 = Math.hypot(ux, uy);
  if (L1 === 0) return 0;
  let cedido = 0;
  for (const o of walls) {
    if (o.id === wall.id) continue;
    const vx = o.b.x - o.a.x, vy = o.b.y - o.a.y;
    const L2 = Math.hypot(vx, vy);
    if (L2 === 0) continue;
    const den = ux * vy - uy * vx;
    const sen = Math.abs(den) / (L1 * L2);
    if (sen < 1e-6) continue;
    const wx = o.a.x - ax, wy = o.a.y - ay;
    const s2 = (wx * vy - wy * vx) / den;
    const r = (wx * uy - wy * ux) / den;
    const folgaEmMim = o.thicknessMm / 2 / sen + DEFAULT_TOLERANCE_MM;
    const folgaNela = wall.thicknessMm / 2 / sen + DEFAULT_TOLERANCE_MM;
    if (s2 * L1 <= folgaEmMim || (1 - s2) * L1 <= folgaEmMim) continue;
    if (r * L2 <= folgaNela || (1 - r) * L2 <= folgaNela) continue;
    const faixa = o.thicknessMm / sen;
    if (Math.abs(wall.thicknessMm - o.thicknessMm) < 0.5) cedido += faixa / 2;
    else if (wall.thicknessMm < o.thicknessMm) cedido += faixa;
  }
  return cedido;
}
function corpoDaParede(walls, wall) {
  const dx = wall.b.x - wall.a.x;
  const dy = wall.b.y - wall.a.y;
  const L = Math.hypot(dx, dy);
  const t = wall.thicknessMm;
  const h = t / 2;
  const vazio = { wallId: wall.id, poligono: [], areaPlantaMm2: 0, comprimentoMm: 0, faceEsquerdaMm: 0, faceDireitaMm: 0, mioloMm2: 0 };
  if (L === 0 || t <= 0) return vazio;
  const u = { x: dx / L, y: dy / L };
  const n4 = { x: -u.y, y: u.x };
  const em = (x, y) => ({ x: wall.a.x + u.x * x + n4.x * y, y: wall.a.y + u.y * x + n4.y * y });
  const semRecorte = !!wall.arco || !!wall.cortina;
  const mA = semRecorte ? { esquerdaMm: 0, direitaMm: 0 } : mitraDaPonta(walls, wall, "a");
  const mB = semRecorte ? { esquerdaMm: 0, direitaMm: 0 } : mitraDaPonta(walls, wall, "b");
  const face = (ini, fim) => fim >= ini ? [ini, fim] : [(ini + fim) / 2, (ini + fim) / 2];
  const [eIni, eFim] = face(-mA.esquerdaMm, L + mB.esquerdaMm);
  const [dIni, dFim] = face(-mA.direitaMm, L + mB.direitaMm);
  const poligono = [em(dIni, -h), em(dFim, -h), em(eFim, h), em(eIni, h)];
  const cortado = semRecorte ? 0 : cedidoNosCruzamentos(walls, wall);
  const faceEsquerdaMm = Math.max(0, eFim - eIni - cortado);
  const faceDireitaMm = Math.max(0, dFim - dIni - cortado);
  const areaPlantaMm2 = (faceEsquerdaMm + faceDireitaMm) / 2 * t;
  const mioloMm2 = semRecorte ? 0 : parteDoMiolo(walls, wall, wall.a) + parteDoMiolo(walls, wall, wall.b);
  return { wallId: wall.id, poligono, areaPlantaMm2, comprimentoMm: areaPlantaMm2 / t, faceEsquerdaMm, faceDireitaMm, mioloMm2 };
}
function corposDoNivel(model, levelId) {
  const doNivel = model.walls.filter((w) => w.levelId === levelId);
  return new Map(doNivel.map((w) => [w.id, corpoDaParede(doNivel, w)]));
}
function faceDaCamadaMm(corpo, wall, indice) {
  const camadas = wall.camadas ?? [];
  const t = wall.thicknessMm;
  if (!camadas.length || indice < 0 || indice >= camadas.length || t <= 0) {
    return (corpo.faceEsquerdaMm + corpo.faceDireitaMm) / 2;
  }
  let s2 = camadas[indice].espessuraMm / 2;
  for (let j = 0; j < indice; j++) s2 += camadas[j].espessuraMm;
  const f = (t - s2) / t;
  return corpo.faceDireitaMm + (corpo.faceEsquerdaMm - corpo.faceDireitaMm) * f;
}
function pecasDasParedes(doNivel) {
  const CELULA = 2e3;
  const grade = /* @__PURE__ */ new Map();
  doNivel.forEach((w, i) => {
    const r = Math.max(w.thicknessMm / 2, DEFAULT_TOLERANCE_MM) + 1;
    for (let cx = Math.floor((Math.min(w.a.x, w.b.x) - r) / CELULA); cx <= Math.floor((Math.max(w.a.x, w.b.x) + r) / CELULA); cx++) {
      for (let cy = Math.floor((Math.min(w.a.y, w.b.y) - r) / CELULA); cy <= Math.floor((Math.max(w.a.y, w.b.y) + r) / CELULA); cy++) {
        const k = `${cx},${cy}`;
        const lista = grade.get(k);
        if (lista) lista.push(i);
        else grade.set(k, [i]);
      }
    }
  });
  const perto = (p) => grade.get(`${Math.floor(p.x / CELULA)},${Math.floor(p.y / CELULA)}`) ?? [];
  const vizinhas = (...pontos) => [...new Set(pontos.flatMap(perto))].sort((x, y) => x - y).map((i) => doNivel[i]);
  const polis = [];
  for (const w of doNivel) {
    const c = corpoDaParede(vizinhas(w.a, w.b), w);
    if (c.poligono.length >= 3 && Math.abs(polygonArea(c.poligono)) > 1) polis.push({ poligono: c.poligono, eixo: { a: w.a, b: w.b }, dono: { tipo: "PAREDE", id: w.id } });
  }
  const vistos = /* @__PURE__ */ new Set();
  for (const w of doNivel) {
    for (const p of [w.a, w.b]) {
      const chave = `${Math.round(p.x)}|${Math.round(p.y)}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      const anel = poligonoDaJuncao(vizinhas(p), p);
      if (anel && anel.length >= 3 && Math.abs(polygonArea(anel)) > 1) polis.push({ poligono: anel, eixo: null, dono: { tipo: "PAREDE", id: null } });
    }
  }
  return polis;
}
function silhuetaDosPoligonos(polis) {
  const TOL = 0.5;
  const LADO = 1;
  const caixas = polis.map((pl) => ({
    x0: Math.min(...pl.map((p) => p.x)) - LADO,
    x1: Math.max(...pl.map((p) => p.x)) + LADO,
    y0: Math.min(...pl.map((p) => p.y)) - LADO,
    y1: Math.max(...pl.map((p) => p.y)) + LADO
  }));
  const CELULA = 2e3;
  const grade = /* @__PURE__ */ new Map();
  caixas.forEach((c, k) => {
    for (let cx = Math.floor(c.x0 / CELULA); cx <= Math.floor(c.x1 / CELULA); cx++) {
      for (let cy = Math.floor(c.y0 / CELULA); cy <= Math.floor(c.y1 / CELULA); cy++) {
        const chave = `${cx},${cy}`;
        const lista = grade.get(chave);
        if (lista) lista.push(k);
        else grade.set(chave, [k]);
      }
    }
  });
  const candidatos = (x0, y0, x1, y1) => {
    const achados = /* @__PURE__ */ new Set();
    for (let cx = Math.floor(x0 / CELULA); cx <= Math.floor(x1 / CELULA); cx++) {
      for (let cy = Math.floor(y0 / CELULA); cy <= Math.floor(y1 / CELULA); cy++) {
        for (const k of grade.get(`${cx},${cy}`) ?? []) achados.add(k);
      }
    }
    return [...achados].sort((x, y) => x - y);
  };
  const dentroDeAlguma = (p) => candidatos(p.x, p.y, p.x, p.y).some((k) => p.x >= caixas[k].x0 && p.x <= caixas[k].x1 && p.y >= caixas[k].y0 && p.y <= caixas[k].y1 && pointInPolygon(polis[k], p));
  const saida = [];
  polis.forEach((pl, i) => {
    for (let e = 0; e < pl.length; e++) {
      const p = pl[e];
      const q = pl[(e + 1) % pl.length];
      const L = Math.hypot(q.x - p.x, q.y - p.y);
      if (L < TOL) continue;
      const ux = (q.x - p.x) / L;
      const uy = (q.y - p.y) / L;
      const lateral = (r) => (r.x - p.x) * uy - (r.y - p.y) * ux;
      const aoLongo = (r) => (r.x - p.x) * ux + (r.y - p.y) * uy;
      const cortes = [0, L];
      const jaDesenhado = [];
      for (const j of candidatos(Math.min(p.x, q.x), Math.min(p.y, q.y), Math.max(p.x, q.x), Math.max(p.y, q.y))) {
        const outro = polis[j];
        if (j === i) continue;
        const c = caixas[j];
        if (Math.max(p.x, q.x) < c.x0 || Math.min(p.x, q.x) > c.x1 || Math.max(p.y, q.y) < c.y0 || Math.min(p.y, q.y) > c.y1) continue;
        for (let f = 0; f < outro.length; f++) {
          const r = outro[f];
          const s2 = outro[(f + 1) % outro.length];
          const d1 = lateral(r);
          const d2 = lateral(s2);
          if (Math.abs(d1) < TOL && Math.abs(d2) < TOL) {
            const t1 = aoLongo(r);
            const t2 = aoLongo(s2);
            cortes.push(t1, t2);
            if (j < i) jaDesenhado.push([Math.min(t1, t2), Math.max(t1, t2)]);
          } else if (d1 * d2 <= 0) {
            const k = d1 / (d1 - d2);
            const x = { x: r.x + (s2.x - r.x) * k, y: r.y + (s2.y - r.y) * k };
            cortes.push(aoLongo(x));
          }
        }
      }
      const ts = cortes.filter((t) => t >= 0 && t <= L).sort((x, y) => x - y);
      let aberto = null;
      let fim = 0;
      const fechar = () => {
        if (aberto !== null && fim - aberto > TOL) {
          saida.push({ a: { x: p.x + ux * aberto, y: p.y + uy * aberto }, b: { x: p.x + ux * fim, y: p.y + uy * fim } });
        }
        aberto = null;
      };
      for (let k = 1; k < ts.length; k++) {
        const t0 = ts[k - 1];
        const t1 = ts[k];
        if (t1 - t0 <= TOL / 10) continue;
        const tm = (t0 + t1) / 2;
        const m = { x: p.x + ux * tm, y: p.y + uy * tm };
        const esquerda = dentroDeAlguma({ x: m.x - uy * LADO, y: m.y + ux * LADO });
        const direita = dentroDeAlguma({ x: m.x + uy * LADO, y: m.y - ux * LADO });
        const contorno = esquerda !== direita && !jaDesenhado.some(([x0, x1]) => tm > x0 && tm < x1);
        if (contorno) {
          if (aberto === null) aberto = t0;
          fim = t1;
        } else fechar();
      }
      fechar();
    }
  });
  return saida;
}

// utils/blueprintKernel/arrangement.ts
function snapVertices(raw, tolerance) {
  const sorted = [...raw].sort((p, q) => p.x !== q.x ? p.x - q.x : p.y - q.y);
  const vertices = [];
  const assignment = /* @__PURE__ */ new Map();
  const cells = /* @__PURE__ */ new Map();
  const cellOf = (v) => Math.floor(v / tolerance);
  const cellKey = (cx, cy) => (cx + 25e4) * 500001 + (cy + 25e4);
  const findNear = (p) => {
    const cx = cellOf(p.x);
    const cy = cellOf(p.y);
    let best = -1;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = cells.get(cellKey(cx + dx, cy + dy));
        if (!bucket) continue;
        for (const index of bucket) {
          if (best !== -1 && index >= best) continue;
          if (distanceSq(vertices[index], p) <= tolerance * tolerance) best = index;
        }
      }
    }
    return best;
  };
  for (const p of sorted) {
    const key = pointKey(p);
    if (assignment.has(key)) continue;
    let found = findNear(p);
    if (found === -1) {
      vertices.push({ x: p.x, y: p.y });
      found = vertices.length - 1;
      const k = cellKey(cellOf(p.x), cellOf(p.y));
      const bucket = cells.get(k);
      if (bucket) bucket.push(found);
      else cells.set(k, [found]);
    }
    assignment.set(key, found);
  }
  const indexOf = (p) => {
    const direct = assignment.get(pointKey(p));
    if (direct !== void 0) return direct;
    return findNear(p);
  };
  return { vertices, indexOf };
}
function connectedComponents(vertexCount, edges) {
  const parent = Array.from({ length: vertexCount }, (_, i) => i);
  const find = (x) => {
    let root = x;
    while (parent[root] !== root) root = parent[root];
    while (parent[x] !== root) {
      const next = parent[x];
      parent[x] = root;
      x = next;
    }
    return root;
  };
  for (const e of edges) {
    const a = find(e.from);
    const b = find(e.to);
    if (a !== b) parent[a] = b;
  }
  return parent.map((_, i) => find(i));
}
function splitAtIntersections(segments) {
  const n4 = segments.length;
  const cutPoints = segments.map(() => []);
  const boxes = segments.map((s2) => ({
    minX: Math.min(s2.a.x, s2.b.x),
    minY: Math.min(s2.a.y, s2.b.y),
    maxX: Math.max(s2.a.x, s2.b.x),
    maxY: Math.max(s2.a.y, s2.b.y)
  }));
  let extentSum = 0;
  for (const b of boxes) extentSum += Math.max(b.maxX - b.minX, b.maxY - b.minY);
  const cell = Math.max(1, Math.ceil(extentSum / Math.max(1, n4)));
  const buckets = /* @__PURE__ */ new Map();
  const cellKey = (cx, cy) => (cx + 2e6) * 4000003 + (cy + 2e6);
  const candidates = /* @__PURE__ */ new Set();
  for (let i = 0; i < n4; i++) {
    const b = boxes[i];
    const x0 = Math.floor(b.minX / cell);
    const x1 = Math.floor(b.maxX / cell);
    const y0 = Math.floor(b.minY / cell);
    const y1 = Math.floor(b.maxY / cell);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const k = cellKey(cx, cy);
        const bucket = buckets.get(k);
        if (bucket) {
          for (const j of bucket) candidates.add(j * n4 + i);
          bucket.push(i);
        } else {
          buckets.set(k, [i]);
        }
      }
    }
  }
  for (const encoded of candidates) {
    const lo = Math.floor(encoded / n4);
    const hi = encoded % n4;
    const blo = boxes[lo];
    const bhi = boxes[hi];
    if (blo.maxX < bhi.minX || bhi.maxX < blo.minX || blo.maxY < bhi.minY || bhi.maxY < blo.minY) {
      continue;
    }
    const hit = intersectSegments(segments[lo], segments[hi]);
    if (hit.kind === "point" && hit.at) {
      if (isInteriorCut(segments[lo].a, segments[lo].b, hit.at)) cutPoints[lo].push(hit.at);
      if (isInteriorCut(segments[hi].a, segments[hi].b, hit.at)) cutPoints[hi].push(hit.at);
    } else if (hit.kind === "overlap" && hit.overlap) {
      for (const end of [hit.overlap.a, hit.overlap.b]) {
        if (isInteriorCut(segments[lo].a, segments[lo].b, end)) cutPoints[lo].push(end);
        if (isInteriorCut(segments[hi].a, segments[hi].b, end)) cutPoints[hi].push(end);
      }
    }
  }
  const out = [];
  for (let i = 0; i < n4; i++) {
    const s2 = segments[i];
    const deduped = [];
    const seen = /* @__PURE__ */ new Set();
    for (const p of cutPoints[i]) {
      const key = pointKey(p);
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(p);
    }
    const cuts = deduped.sort((p, q) => {
      const d = distanceSq(s2.a, p) - distanceSq(s2.a, q);
      if (d !== 0) return d;
      return p.x !== q.x ? p.x - q.x : p.y - q.y;
    });
    let cursor = s2.a;
    for (const cut of cuts) {
      if (!pointsEqual(cursor, cut)) out.push({ a: cursor, b: cut });
      cursor = cut;
    }
    if (!pointsEqual(cursor, s2.b)) out.push({ a: cursor, b: s2.b });
  }
  return out;
}
function extractFaces(vertices, edges) {
  const halfEdges = [];
  const outgoing = /* @__PURE__ */ new Map();
  const addHalf = (from, to) => {
    const dx = vertices[to].x - vertices[from].x;
    const dy = vertices[to].y - vertices[from].y;
    const index = halfEdges.length;
    halfEdges.push({ from, to, angle: Math.atan2(dy, dx), visited: false });
    const list = outgoing.get(from) ?? [];
    list.push(index);
    outgoing.set(from, list);
  };
  for (const e of edges) {
    addHalf(e.from, e.to);
    addHalf(e.to, e.from);
  }
  for (const [vertex, list] of outgoing) {
    list.sort((x, y) => {
      const d = halfEdges[x].angle - halfEdges[y].angle;
      return d !== 0 ? d : halfEdges[x].to - halfEdges[y].to;
    });
    outgoing.set(vertex, list);
  }
  const faces = [];
  for (let start = 0; start < halfEdges.length; start++) {
    if (halfEdges[start].visited) continue;
    const cycle = [];
    let current = start;
    let guard = 0;
    while (!halfEdges[current].visited) {
      if (guard++ > halfEdges.length * 2) break;
      halfEdges[current].visited = true;
      cycle.push(halfEdges[current].from);
      const arrivedAt = halfEdges[current].to;
      const twin = current % 2 === 0 ? current + 1 : current - 1;
      const fan = outgoing.get(arrivedAt) ?? [];
      const pos = fan.indexOf(twin);
      if (pos === -1) break;
      current = fan[(pos - 1 + fan.length) % fan.length];
    }
    if (cycle.length >= 3) faces.push(cycle);
  }
  return faces;
}
function pontesEstruturais(model, level) {
  const estruturas = (model.structures ?? []).filter((s2) => s2.levelId === level.id);
  if (estruturas.length === 0) return [];
  const paredes = model.walls.filter((w) => w.levelId === level.id);
  if (paredes.length === 0) return [];
  const CELULA = 1e3;
  const grade = /* @__PURE__ */ new Map();
  paredes.forEach((w, i) => {
    for (const [k, p] of [[0, w.a], [1, w.b]]) {
      const chave = `${Math.floor(p.x / CELULA)},${Math.floor(p.y / CELULA)}`;
      const lista = grade.get(chave);
      if (lista) lista.push(i * 2 + k);
      else grade.set(chave, [i * 2 + k]);
    }
  });
  const pontes = [];
  for (const s2 of estruturas) {
    if (FORMA_ESTRUTURAL[s2.kind] !== "PONTO") continue;
    if (!(s2.baseMm <= 0 && s2.baseMm + s2.alturaMm > 0)) continue;
    const pegada = contornoEmPlanta(s2);
    if (pegada.length < 3) continue;
    const centro = s2.pontos[0];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pegada) {
      if (p.x < x0) x0 = p.x;
      if (p.x > x1) x1 = p.x;
      if (p.y < y0) y0 = p.y;
      if (p.y > y1) y1 = p.y;
    }
    const candidatas = [];
    for (let cx = Math.floor(x0 / CELULA); cx <= Math.floor(x1 / CELULA); cx++) {
      for (let cy = Math.floor(y0 / CELULA); cy <= Math.floor(y1 / CELULA); cy++) {
        const lista = grade.get(`${cx},${cy}`);
        if (lista) candidatas.push(...lista);
      }
    }
    candidatas.sort((a, b) => a - b);
    for (const c of candidatas) {
      const w = paredes[c >> 1];
      const ponta = (c & 1) === 0 ? w.a : w.b;
      if (ponta.x < x0 || ponta.x > x1 || ponta.y < y0 || ponta.y > y1) continue;
      if (!pointInPolygon(pegada, ponta)) continue;
      if (ponta.x === centro.x && ponta.y === centro.y) continue;
      pontes.push({ a: { ...ponta }, b: { ...centro }, espessuraMm: w.thicknessMm, dono: { tipo: "PAREDE", id: w.id } });
    }
  }
  return pontes;
}
var FOLGA_DO_GUARDA_CORPO_NA_PAREDE_MM = 50;
var SENO_DO_GUARDA_CORPO_PARALELO = Math.sin(15 * Math.PI / 180);
function trechosDoGuardaCorpo(model, level) {
  const gcs = (model.guardaCorpos ?? []).filter((g) => g.levelId === level.id && g.tipo === "GUARDA_CORPO");
  if (gcs.length === 0) return [];
  const paredes = model.walls.filter((w) => w.levelId === level.id);
  const referencial = (w) => {
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    return { L, ux: (w.b.x - w.a.x) / L, uy: (w.b.y - w.a.y) / L, alcance: w.thicknessMm / 2 + FOLGA_DO_GUARDA_CORPO_NA_PAREDE_MM };
  };
  const refs = paredes.filter((w) => w.a.x !== w.b.x || w.a.y !== w.b.y).map((w) => ({ w, ...referencial(w) }));
  const dentroDeParede = (a, b) => {
    const Lg = Math.hypot(b.x - a.x, b.y - a.y);
    if (Lg === 0) return true;
    return refs.some(({ w, L, ux, uy, alcance }) => {
      if (Math.abs(((b.x - a.x) * -uy + (b.y - a.y) * ux) / Lg) >= SENO_DO_GUARDA_CORPO_PARALELO) return false;
      const lado = (q) => Math.abs((q.x - w.a.x) * -uy + (q.y - w.a.y) * ux);
      if (Math.max(lado(a), lado(b)) > alcance) return false;
      const t = (q) => (q.x - w.a.x) * ux + (q.y - w.a.y) * uy;
      return Math.min(Math.max(t(a), t(b)), L) - Math.max(Math.min(t(a), t(b)), 0) >= 0.5 * Lg;
    });
  };
  const naParede = (p, de) => {
    const Lg = Math.hypot(p.x - de.x, p.y - de.y) || 1;
    let melhor = null;
    for (const { w, L, ux, uy, alcance } of refs) {
      const t = (p.x - w.a.x) * ux + (p.y - w.a.y) * uy;
      const paralelo = Math.abs(((p.x - de.x) * -uy + (p.y - de.y) * ux) / Lg) < SENO_DO_GUARDA_CORPO_PARALELO;
      let q;
      if (paralelo) {
        q = t <= L / 2 ? w.a : w.b;
      } else {
        if (t < -alcance || t > L + alcance) continue;
        const tc = Math.max(0, Math.min(L, t));
        q = { x: Math.round(w.a.x + ux * tc), y: Math.round(w.a.y + uy * tc) };
      }
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d > (paralelo ? alcance : Math.hypot(alcance, Math.max(0, -t, t - L)))) continue;
      if (!melhor || d < melhor.d) melhor = { q, d };
    }
    return melhor;
  };
  const noutro = (p, proprio, vivos2) => {
    let melhor = null;
    for (const k of vivos2) {
      if (k === proprio) continue;
      const pts = gcs[k].pontos;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const L2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
        const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / L2));
        const q = { x: Math.round(a.x + (b.x - a.x) * t), y: Math.round(a.y + (b.y - a.y) * t) };
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        if (d <= FOLGA_DO_GUARDA_CORPO_NA_PAREDE_MM && (!melhor || d < melhor.d)) melhor = { q, d };
      }
    }
    return melhor;
  };
  const pontas = gcs.map((g) => {
    const n4 = g.pontos.length;
    return n4 < 2 ? null : [[g.pontos[0], g.pontos[1]], [g.pontos[n4 - 1], g.pontos[n4 - 2]]];
  });
  const naParedeDe = pontas.map((pp) => pp ? pp.map(([p, de]) => naParede(p, de)) : null);
  const vivos = new Set(gcs.map((_, k) => k).filter((k) => pontas[k] !== null));
  for (let mudou = true; mudou; ) {
    mudou = false;
    for (const k of [...vivos]) {
      const presa = pontas[k].every(([p], e) => naParedeDe[k][e] !== null || noutro(p, k, vivos) !== null);
      if (!presa) {
        vivos.delete(k);
        mudou = true;
      }
    }
  }
  const saida = [];
  for (const k of [...vivos].sort((x, y) => x - y)) {
    const pts = gcs[k].pontos;
    const espessuraMm = gcs[k].espessuraMm ?? ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM;
    const dono = { tipo: "GUARDA_CORPO", id: gcs[k].id };
    for (let i = 1; i < pts.length; i++) if (!dentroDeParede(pts[i - 1], pts[i])) saida.push({ a: pts[i - 1], b: pts[i], espessuraMm, dono });
    pontas[k].forEach(([p], e) => {
      const alvo = naParedeDe[k][e] ?? noutro(p, k, vivos);
      if (alvo && alvo.d > 0) saida.push({ a: p, b: alvo.q, espessuraMm, dono });
    });
  }
  return saida;
}
function encostaEmLinha(w, p, longeW, o, q, longeO, tolerance) {
  const ux = p.x - longeW.x;
  const uy = p.y - longeW.y;
  const cw = Math.hypot(ux, uy);
  const vx = longeO.x - q.x;
  const vy = longeO.y - q.y;
  const co = Math.hypot(vx, vy);
  if (cw === 0 || co === 0) return false;
  if (Math.abs(ux * vy - uy * vx) / (cw * co) >= SENO_MINIMO_CANTO) return false;
  if (ux * vx + uy * vy <= 0) return false;
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const aoLongo = (dx * ux + dy * uy) / cw;
  if (aoLongo > tolerance || aoLongo < -Math.max(w.thicknessMm, o.thicknessMm)) return false;
  const lateral = Math.abs((dx * uy - dy * ux) / cw);
  const folgaLateral = Math.abs(w.thicknessMm - o.thicknessMm) / 2 + tolerance;
  return lateral > tolerance && lateral <= folgaLateral;
}
var MEMORIA_DAS_PONTES = /* @__PURE__ */ new Map();
var MAX_MEMORIA_DAS_PONTES = 64;
function pontesEmLinha(paredes, tolerance) {
  let chave = `${tolerance}|`;
  for (const w of paredes) chave += `${w.a.x},${w.a.y},${w.b.x},${w.b.y},${w.thicknessMm};`;
  let pontes = MEMORIA_DAS_PONTES.get(chave);
  if (!pontes) {
    pontes = calcularPontesEmLinha(paredes, tolerance);
    if (MEMORIA_DAS_PONTES.size >= MAX_MEMORIA_DAS_PONTES) MEMORIA_DAS_PONTES.delete(MEMORIA_DAS_PONTES.keys().next().value);
    MEMORIA_DAS_PONTES.set(chave, pontes);
  }
  return pontes.map((g) => ({ a: { ...g.a }, b: { ...g.b }, espessuraMm: g.espessuraMm, dono: g.dono }));
}
function calcularPontesEmLinha(paredes, tolerance) {
  const pontes = [];
  for (let i = 0; i < paredes.length; i++) {
    const w = paredes[i];
    for (const [p, longeW] of [[w.a, w.b], [w.b, w.a]]) {
      for (let j = i + 1; j < paredes.length; j++) {
        const o = paredes[j];
        const raio = 2 * (Math.max(w.thicknessMm, o.thicknessMm) + tolerance);
        for (const [q, longeO] of [[o.a, o.b], [o.b, o.a]]) {
          if (Math.abs(q.x - p.x) > raio || Math.abs(q.y - p.y) > raio) continue;
          if (encostaEmLinha(w, p, longeW, o, q, longeO, tolerance)) pontes.push({ a: { ...p }, b: { ...q }, espessuraMm: Math.min(w.thicknessMm, o.thicknessMm), dono: { tipo: "PAREDE", id: w.id } });
        }
      }
    }
  }
  return pontes;
}
function separadorSobreParede(s2, paredes, tolerance) {
  const L = Math.hypot(s2.b.x - s2.a.x, s2.b.y - s2.a.y);
  if (L === 0) return false;
  const u = { x: (s2.b.x - s2.a.x) / L, y: (s2.b.y - s2.a.y) / L };
  const cobertos = [];
  for (const w of paredes) {
    if (w.arco) continue;
    const Lw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    if (Lw === 0) continue;
    const v = { x: (w.b.x - w.a.x) / Lw, y: (w.b.y - w.a.y) / Lw };
    if (Math.abs(u.x * v.y - u.y * v.x) > SENO_DE_PARALELO_NO_ANEL) continue;
    const afastamento = (p) => Math.abs((p.x - w.a.x) * v.y - (p.y - w.a.y) * v.x);
    if (Math.max(afastamento(s2.a), afastamento(s2.b)) > w.thicknessMm / 2 + tolerance) continue;
    const alemDeA = sobraNoCanto(w, w.a, { x: -v.x, y: -v.y }, paredes, tolerance);
    const alemDeB = sobraNoCanto(w, w.b, v, paredes, tolerance);
    const ta = (w.a.x - v.x * alemDeA - s2.a.x) * u.x + (w.a.y - v.y * alemDeA - s2.a.y) * u.y;
    const tb = (w.b.x + v.x * alemDeB - s2.a.x) * u.x + (w.b.y + v.y * alemDeB - s2.a.y) * u.y;
    cobertos.push([Math.min(ta, tb), Math.max(ta, tb)]);
  }
  let ate = 0;
  for (const [de, fim] of cobertos.sort((x, y) => x[0] - y[0])) {
    if (de > ate + tolerance) return false;
    ate = Math.max(ate, fim);
  }
  return ate >= L - tolerance;
}
function sobraNoCanto(w, p, fora, paredes, tolerance) {
  let sobra = 0;
  for (const o of paredes) {
    if (o.id === w.id || o.arco) continue;
    const Lo = Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y);
    if (Lo === 0) continue;
    const q = { x: (o.b.x - o.a.x) / Lo, y: (o.b.y - o.a.y) / Lo };
    const seno = fora.x * q.y - fora.y * q.x;
    if (Math.abs(seno) < 0.5) continue;
    const t = (p.x - o.a.x) * q.x + (p.y - o.a.y) * q.y;
    const folga = w.thicknessMm / 2 + tolerance;
    if (t < -folga || t > Lo + folga) continue;
    const d = ((p.x - o.a.x) * q.y - (p.y - o.a.y) * q.x) * Math.sign(seno);
    if (Math.abs(d) > o.thicknessMm / 2 + tolerance) continue;
    sobra = Math.max(sobra, (o.thicknessMm / 2 - d) / Math.abs(seno));
  }
  return sobra;
}
function entradaDoNivel(model, level, tolerance) {
  const paredes = model.walls.filter((w) => w.levelId === level.id);
  return {
    paredes,
    emLinha: pontesEmLinha(paredes, tolerance),
    limites: model.boundaries.filter((b) => b.levelId === level.id && b.kind !== "TERRENO" && b.kind !== "RESTRICAO" && !separadorSobreParede(b, paredes, tolerance)).map((b) => ({ a: b.a, b: b.b })),
    estruturais: pontesEstruturais(model, level),
    guardaCorpo: trechosDoGuardaCorpo(model, level)
  };
}
function segmentosDaEntrada(e) {
  return [...e.paredes.map((w) => ({ a: w.a, b: w.b })), ...e.emLinha, ...e.limites, ...e.estruturais, ...e.guardaCorpo];
}
function segmentosDoNivel(model, level, tolerance = DEFAULT_TOLERANCE_MM) {
  return segmentosDaEntrada(entradaDoNivel(model, level, tolerance));
}
var MEMORIA_DO_ARRANJO = /* @__PURE__ */ new Map();
var MAX_MEMORIA_DO_ARRANJO = 256;
function assinaturaDosSegmentos(segmentos, tolerance) {
  let s2 = `${tolerance}|`;
  for (const g of segmentos) s2 += `${g.a.x},${g.a.y},${g.b.x},${g.b.y};`;
  return s2;
}
var copiaDoAnel = (r) => r.map((p) => ({ x: p.x, y: p.y }));
function espacosDaMemoria(m, level) {
  return {
    spaces: m.spaces.map((sp, i) => ({
      id: `spc_${level.id}_${String(i + 1).padStart(4, "0")}`,
      levelId: level.id,
      ring: copiaDoAnel(sp.ring),
      holes: sp.holes.map(copiaDoAnel),
      areaMm2: sp.areaMm2,
      perimeterMm: sp.perimeterMm,
      ...sp.vazio ? { vazio: { ring: copiaDoAnel(sp.vazio.ring), holes: sp.vazio.holes.map(copiaDoAnel), origens: sp.vazio.origens.map((o) => ({ ...o })) } } : {}
    })),
    danglingVertices: m.danglingVertices.map((p) => ({ x: p.x, y: p.y }))
  };
}
function buildArrangement(model, level, tolerance = DEFAULT_TOLERANCE_MM) {
  const entrada = entradaDoNivel(model, level, tolerance);
  const rawSegments = segmentosDaEntrada(entrada);
  if (rawSegments.length === 0) return { spaces: [], danglingVertices: [] };
  const chave = `${assinaturaDosSegmentos(rawSegments, tolerance)}#${assinaturaDosCorpos(entrada)}`;
  const lembrado = MEMORIA_DO_ARRANJO.get(chave);
  if (lembrado) return espacosDaMemoria(lembrado, level);
  const eixo = arranjoDosSegmentos(rawSegments, level, tolerance);
  const espacos = ambientesPeloVazio(eixo.spaces, entrada, level, tolerance);
  const memoria = { spaces: espacos, danglingVertices: eixo.danglingVertices };
  MEMORIA_DO_ARRANJO.set(chave, espacosDaMemoria(memoria, level));
  if (MEMORIA_DO_ARRANJO.size > MAX_MEMORIA_DO_ARRANJO) MEMORIA_DO_ARRANJO.delete(MEMORIA_DO_ARRANJO.keys().next().value);
  return espacosDaMemoria(memoria, level);
}
function assinaturaDosCorpos(e) {
  let s2 = "";
  for (const w of e.paredes) s2 += `${w.thicknessMm}${w.arco ? "a" : ""}${w.cortina ? "c" : ""},`;
  for (const p of e.emLinha) s2 += `${p.espessuraMm},`;
  for (const p of e.estruturais) s2 += `${p.espessuraMm},`;
  for (const p of e.guardaCorpo) s2 += `${p.espessuraMm},`;
  return s2;
}
function ambientesPeloVazio(eixo, e, level, tolerance) {
  const corpos = pecasDasParedes(e.paredes);
  for (const p of [...e.emLinha, ...e.estruturais, ...e.guardaCorpo]) {
    const r = retanguloDoTrecho(p.a, p.b, Math.max(1, p.espessuraMm));
    if (r) corpos.push({ poligono: r, eixo: { a: p.a, b: p.b }, dono: p.dono });
  }
  const semVazio = eixo.map(({ id: _id, levelId: _l, ...resto }) => resto);
  if (corpos.length === 0) return semVazio;
  const provas = [
    ...corpos.map((c) => c.poligono),
    ...e.paredes.map((w) => retanguloDoTrecho(w.a, w.b, w.thicknessMm)).filter((r) => !!r)
  ];
  const caixas = provas.map(caixaDe);
  const dentroDeCorpo = (p) => provas.some((r, k) => naCaixa(caixas[k], p) && pointInPolygon(r, p));
  const corpoAtras = indiceDosCorpos(corpos);
  const vazios = vaziosEntreOsCorpos(corpos, e.limites, level, tolerance).filter((v) => !dentroDeCorpo(interiorPoint(v.ring, v.holes))).map((v) => ({
    ring: v.ring,
    holes: v.holes,
    origens: [...origensDoAnel(v.ring, 1, corpoAtras), ...v.holes.flatMap((h) => origensDoAnel(h, -1, corpoAtras))]
  }));
  const fresta = vazios.map((v) => !cabeCirculo(v.ring, v.holes, LARGURA_MINIMA_DO_AMBIENTE_MM / 2));
  const caixasDoEixo = eixo.map((s2) => caixaDe(s2.ring));
  const porAmbiente = /* @__PURE__ */ new Map();
  const comFresta = /* @__PURE__ */ new Set();
  const soltos = [];
  vazios.forEach((v, k) => {
    const p = interiorPoint(v.ring, v.holes);
    let dono = -1;
    eixo.forEach((s2, i) => {
      if (!naCaixa(caixasDoEixo[i], p) || !pointInPolygon(s2.ring, p) || s2.holes.some((h) => pointInPolygon(h, p))) return;
      if (dono === -1 || s2.areaMm2 < eixo[dono].areaMm2) dono = i;
    });
    if (fresta[k]) {
      if (dono !== -1) comFresta.add(dono);
    } else if (dono === -1) soltos.push(k);
    else porAmbiente.set(dono, [...porAmbiente.get(dono) ?? [], k]);
  });
  const saida = [];
  semVazio.forEach((s2, i) => {
    const meus = porAmbiente.get(i) ?? [];
    if (meus.length === 1) saida.push({ ...s2, vazio: vazios[meus[0]] });
    else if (meus.length === 0 && comFresta.has(i)) {
    } else if (meus.length === 0) {
      if (!(ladoSobreSeparador(s2.ring, e.limites, tolerance) && dentroDeCorpo(interiorPoint(s2.ring, s2.holes)))) saida.push(s2);
    } else soltos.push(...meus);
  });
  for (const k of soltos) {
    const derivado = ambienteDerivadoDoVazio(vazios[k], corpos);
    if (derivado) saida.push(derivado);
  }
  return saida.sort((a, b) => a.ring[0].x !== b.ring[0].x ? a.ring[0].x - b.ring[0].x : a.ring[0].y - b.ring[0].y);
}
var LARGURA_MINIMA_DO_AMBIENTE_MM = 50;
function cabeCirculo(anel, furos, raio) {
  const xs = anel.map((p) => p.x);
  const ys = anel.map((p) => p.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const largura = Math.max(...xs) - x0;
  const altura = Math.max(...ys) - y0;
  if (Math.min(largura, altura) < 2 * raio) return false;
  const bordas = [anel, ...furos];
  const distanciaComSinal = (p) => {
    let d = Infinity;
    for (const b of bordas) {
      for (let i = 0; i < b.length; i++) {
        const q = projecaoNoTrecho(p, b[i], b[(i + 1) % b.length]);
        d = Math.min(d, Math.hypot(p.x - q.x, p.y - q.y));
      }
    }
    const dentro = pointInPolygon(anel, p) && !furos.some((h) => pointInPolygon(h, p));
    return dentro ? d : -d;
  };
  const alvo = raio - 0.01;
  const lado = Math.min(largura, altura);
  const pilha = [];
  for (let x = x0; x < x0 + largura; x += lado) for (let y = y0; y < y0 + altura; y += lado) pilha.push({ x: x + lado / 2, y: y + lado / 2, h: lado / 2 });
  while (pilha.length > 0) {
    const c = pilha.pop();
    const d = distanciaComSinal(c);
    if (d >= alvo) return true;
    if (d + c.h * Math.SQRT2 < alvo) continue;
    const h = c.h / 2;
    pilha.push({ x: c.x - h, y: c.y - h, h }, { x: c.x + h, y: c.y - h, h }, { x: c.x - h, y: c.y + h, h }, { x: c.x + h, y: c.y + h, h });
  }
  return false;
}
function ladoSobreSeparador(anel, limites, tolerance) {
  if (limites.length === 0) return false;
  for (let i = 0; i < anel.length; i++) {
    const p = anel[i];
    const q = anel[(i + 1) % anel.length];
    const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    for (const l of limites) {
      const r = projecaoNoTrecho(m, l.a, l.b);
      if (Math.hypot(m.x - r.x, m.y - r.y) <= tolerance) return true;
    }
  }
  return false;
}
function vaziosEntreOsCorpos(corpos, limites, level, tolerance) {
  const silhueta = silhuetaDosPoligonos(corpos.map((c) => c.poligono));
  const naFace = (p) => {
    let melhor = p;
    let dMin = Infinity;
    for (const s2 of silhueta) {
      const q = projecaoNoTrecho(p, s2.a, s2.b);
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d < dMin) {
        dMin = d;
        melhor = q;
      }
    }
    return dMin > 0 && dMin <= tolerance ? melhor : p;
  };
  const segmentos = [...silhueta, ...limites.map((l) => ({ a: naFace(l.a), b: naFace(l.b) }))];
  return arranjoDosSegmentos(segmentos, level, tolerance).spaces.map((s2) => ({ ring: s2.ring, holes: s2.holes }));
}
function ambienteDerivadoDoVazio(v, corpos) {
  const anel = anelDeEixoDoVazio(v.ring, corpos, 1);
  if (!anel) return null;
  const ring = canonicalizeRing(anel);
  const holes = v.holes.map((h) => anelDeEixoDoVazio(h, corpos, -1)).filter((h) => !!h && polygonArea(h) > 1).map(canonicalizeRing);
  const grossArea = polygonArea(ring);
  return {
    ring,
    holes,
    areaMm2: grossArea - holes.reduce((t, h) => t + polygonArea(h), 0),
    perimeterMm: polygonPerimeter(ring),
    vazio: v
  };
}
var SENO_DE_PARALELO_NO_ANEL = 0.01;
function anelDeEixoDoVazio(anel, corpos, sinal) {
  const caixas = corpos.map((c) => caixaDe(c.poligono));
  const lados = [];
  for (let i = 0; i < anel.length; i++) {
    const p = anel[i];
    const q = anel[(i + 1) % anel.length];
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    if (L < 1e-9) continue;
    const u = { x: (q.x - p.x) / L, y: (q.y - p.y) / L };
    const fora = { x: sinal * u.y, y: -sinal * u.x };
    const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    const sonda = { x: m.x + fora.x, y: m.y + fora.y };
    let d = 0;
    for (let k = 0; k < corpos.length; k++) {
      const c = corpos[k];
      if (!c.eixo || !naCaixa(caixas[k], sonda) || !pointInPolygon(c.poligono, sonda)) continue;
      const ex = c.eixo.b.x - c.eixo.a.x;
      const ey = c.eixo.b.y - c.eixo.a.y;
      const Le = Math.hypot(ex, ey);
      if (Le === 0) continue;
      d = Math.abs(((m.x - c.eixo.a.x) * ey - (m.y - c.eixo.a.y) * ex) / Le);
      break;
    }
    lados.push({ p, o: { x: p.x + fora.x * d, y: p.y + fora.y * d }, u, fora, d });
  }
  const saida = [];
  for (let i = 0; i < lados.length; i++) {
    const A = lados[(i + lados.length - 1) % lados.length];
    const B = lados[i];
    const den = A.u.x * B.u.y - A.u.y * B.u.x;
    if (Math.abs(den) < SENO_DE_PARALELO_NO_ANEL) {
      const entre = Math.abs((B.o.x - A.o.x) * A.u.y - (B.o.y - A.o.y) * A.u.x);
      if (entre < 0.01) continue;
      saida.push({ x: B.p.x + A.fora.x * A.d, y: B.p.y + A.fora.y * A.d }, B.o);
    } else {
      const t = ((B.o.x - A.o.x) * B.u.y - (B.o.y - A.o.y) * B.u.x) / den;
      saida.push({ x: A.o.x + A.u.x * t, y: A.o.y + A.u.y * t });
    }
  }
  const inteiro = (x) => Math.abs(x - Math.round(x)) < 1e-6 ? Math.round(x) : x;
  const limpo = [];
  for (const p of saida) {
    const r = { x: inteiro(p.x), y: inteiro(p.y) };
    const ultimo = limpo[limpo.length - 1];
    if (!ultimo || Math.hypot(r.x - ultimo.x, r.y - ultimo.y) >= 0.01) limpo.push(r);
  }
  while (limpo.length > 1 && Math.hypot(limpo[0].x - limpo[limpo.length - 1].x, limpo[0].y - limpo[limpo.length - 1].y) < 0.01) limpo.pop();
  return limpo.length >= 3 ? limpo : null;
}
function indiceDosCorpos(corpos) {
  const CELULA = 2e3;
  const caixas = corpos.map((c) => caixaDe(c.poligono));
  const grade = /* @__PURE__ */ new Map();
  caixas.forEach((c, k) => {
    for (let cx = Math.floor(c.x0 / CELULA); cx <= Math.floor(c.x1 / CELULA); cx++) {
      for (let cy = Math.floor(c.y0 / CELULA); cy <= Math.floor(c.y1 / CELULA); cy++) {
        const chave = `${cx},${cy}`;
        const lista = grade.get(chave);
        if (lista) lista.push(k);
        else grade.set(chave, [k]);
      }
    }
  });
  const peso = (c) => c.dono.tipo === "PAREDE" && c.dono.id ? 0 : c.dono.tipo === "GUARDA_CORPO" ? 1 : 2;
  return (p) => {
    let melhor = null;
    for (const k of grade.get(`${Math.floor(p.x / CELULA)},${Math.floor(p.y / CELULA)}`) ?? []) {
      const c = corpos[k];
      if (!naCaixa(caixas[k], p) || !pointInPolygon(c.poligono, p)) continue;
      if (!melhor || peso(c) < peso(melhor)) melhor = c;
    }
    return melhor;
  };
}
function origensDoAnel(anel, sinal, corpoAtras) {
  return anel.map((p, i) => {
    const q = anel[(i + 1) % anel.length];
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    if (L < 1e-9) return { tipo: "LIMITE" };
    const sonda = { x: (p.x + q.x) / 2 + sinal * (q.y - p.y) / L, y: (p.y + q.y) / 2 - sinal * (q.x - p.x) / L };
    const c = corpoAtras(sonda);
    return c ? { ...c.dono } : { tipo: "LIMITE" };
  });
}
function retanguloDoTrecho(a, b, espessuraMm) {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  if (L === 0) return null;
  const h = espessuraMm / 2;
  const nx = -(b.y - a.y) / L * h;
  const ny = (b.x - a.x) / L * h;
  return [
    { x: a.x - nx, y: a.y - ny },
    { x: b.x - nx, y: b.y - ny },
    { x: b.x + nx, y: b.y + ny },
    { x: a.x + nx, y: a.y + ny }
  ];
}
function projecaoNoTrecho(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2));
  return { x: a.x + dx * t, y: a.y + dy * t };
}
function caixaDe(r) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of r) {
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.y > y1) y1 = p.y;
  }
  return { x0, y0, x1, y1 };
}
var naCaixa = (c, p) => p.x >= c.x0 && p.x <= c.x1 && p.y >= c.y0 && p.y <= c.y1;
function arranjoDosSegmentos(rawSegments, level, tolerance) {
  const split = splitAtIntersections(rawSegments);
  const endpoints = split.flatMap((s2) => [s2.a, s2.b]);
  const { vertices, indexOf } = snapVertices(endpoints, tolerance);
  const edgeSet = /* @__PURE__ */ new Map();
  for (const s2 of split) {
    const from = indexOf(s2.a);
    const to = indexOf(s2.b);
    if (from === -1 || to === -1 || from === to) continue;
    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    edgeSet.set(`${lo}-${hi}`, { from: lo, to: hi });
  }
  const edges = [...edgeSet.values()].sort(
    (x, y) => x.from !== y.from ? x.from - y.from : x.to - y.to
  );
  const degree = /* @__PURE__ */ new Map();
  for (const e of edges) {
    degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
    degree.set(e.to, (degree.get(e.to) ?? 0) + 1);
  }
  const danglingVertices = [...degree.entries()].filter(([, d]) => d === 1).map(([v]) => vertices[v]).sort((p, q) => p.x !== q.x ? p.x - q.x : p.y - q.y);
  const cycles = extractFaces(vertices, edges);
  const component = connectedComponents(vertices.length, edges);
  const boundedCycles = cycles.filter(
    (cycle) => cycle.length >= 3 && signedArea(cycle.map((i) => vertices[i])) > 0
  );
  const unique = [];
  const uniqueComponent = [];
  const seen = /* @__PURE__ */ new Set();
  for (const cycle of boundedCycles) {
    const ring = canonicalizeRing(cycle.map((i) => vertices[i]));
    const key = ring.map(pointKey).join("|");
    if (seen.has(key)) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of ring) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    if (polygonArea(ring) > (maxX - minX) * (maxY - minY) + 1) continue;
    seen.add(key);
    unique.push(ring);
    uniqueComponent.push(component[cycle[0]]);
  }
  const boxes = unique.map((ring) => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of ring) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY };
  });
  const areas = unique.map(polygonArea);
  const holesOf = /* @__PURE__ */ new Map();
  for (let i = 0; i < unique.length; i++) {
    let container = -1;
    for (let j = 0; j < unique.length; j++) {
      if (i === j) continue;
      if (uniqueComponent[i] === uniqueComponent[j]) continue;
      if (areas[j] <= areas[i]) continue;
      if (container !== -1 && areas[j] >= areas[container]) continue;
      const bi = boxes[i];
      const bj = boxes[j];
      if (bi.minX < bj.minX || bi.minY < bj.minY || bi.maxX > bj.maxX || bi.maxY > bj.maxY) {
        continue;
      }
      if (!pointInPolygon(unique[j], unique[i][0])) continue;
      container = j;
    }
    if (container !== -1) {
      const list = holesOf.get(container) ?? [];
      list.push(unique[i]);
      holesOf.set(container, list);
    }
  }
  const spaces = [];
  let ordinal = 0;
  const ordered = unique.map((ring, index) => ({ ring, index })).sort((a, b) => {
    const pa = a.ring[0];
    const pb = b.ring[0];
    return pa.x !== pb.x ? pa.x - pb.x : pa.y - pb.y;
  });
  for (const { ring, index } of ordered) {
    const holes = (holesOf.get(index) ?? []).sort((a, b) => {
      const pa = a[0];
      const pb = b[0];
      return pa.x !== pb.x ? pa.x - pb.x : pa.y - pb.y;
    });
    const grossArea = polygonArea(ring);
    const holeArea = holes.reduce((sum, h) => sum + polygonArea(h), 0);
    ordinal += 1;
    spaces.push({
      id: `spc_${level.id}_${String(ordinal).padStart(4, "0")}`,
      levelId: level.id,
      ring,
      holes,
      areaMm2: grossArea - holeArea,
      perimeterMm: polygonPerimeter(ring)
    });
  }
  return { spaces, danglingVertices };
}
function contornoExternoDoNivel(model, level, tolerance = DEFAULT_TOLERANCE_MM) {
  const rawSegments = segmentosDoNivel(model, level, tolerance);
  if (rawSegments.length === 0) return [];
  const split = splitAtIntersections(rawSegments);
  const endpoints = split.flatMap((s2) => [s2.a, s2.b]);
  const { vertices, indexOf } = snapVertices(endpoints, tolerance);
  const edgeSet = /* @__PURE__ */ new Map();
  for (const s2 of split) {
    const from = indexOf(s2.a);
    const to = indexOf(s2.b);
    if (from === -1 || to === -1 || from === to) continue;
    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    edgeSet.set(`${lo}-${hi}`, { from: lo, to: hi });
  }
  const edges = [...edgeSet.values()].sort(
    (x, y) => x.from !== y.from ? x.from - y.from : x.to - y.to
  );
  if (edges.length === 0) return [];
  const cycles = extractFaces(vertices, edges);
  const component = connectedComponents(vertices.length, edges);
  const porComponente = /* @__PURE__ */ new Map();
  for (const cycle of cycles) {
    if (cycle.length < 3) continue;
    const anel = cycle.map((i) => vertices[i]);
    const area = signedArea(anel);
    if (area >= 0) continue;
    const comp = component[cycle[0]];
    const atual = porComponente.get(comp);
    if (!atual || Math.abs(area) > atual.area) {
      porComponente.set(comp, { anel: canonicalizeRing(anel), area: Math.abs(area) });
    }
  }
  return [...porComponente.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v.anel);
}
function recomputeSpaces(model, tolerance = DEFAULT_TOLERANCE_MM) {
  const levels = [...model.levels].sort((a, b) => a.id.localeCompare(b.id));
  const spaces = [];
  for (const level of levels) {
    spaces.push(...buildArrangement(model, level, tolerance).spaces);
  }
  model.spaces = spaces;
  aplicarEtiquetas(model);
  return model;
}
function aplicarEtiquetas(model) {
  const labels = [...model.labels ?? []].sort((a, b) => a.id.localeCompare(b.id));
  if (labels.length === 0) return;
  for (const space of model.spaces) {
    for (const label of labels) {
      if (label.levelId !== space.levelId) continue;
      if (!pointInPolygon(space.ring, label.at)) continue;
      if (space.holes.some((h) => pointInPolygon(h, label.at))) continue;
      space.name = label.name;
      space.labelUid = label.uid;
      break;
    }
  }
}
var SENO_DE_CRUZAR = Math.sin(15 * Math.PI / 180);

// utils/blueprintKernel/canonical.ts
function nbr12721Canonica(c) {
  if (!c) return void 0;
  return {
    cobertura: c.cobertura,
    ...c.coeficiente != null ? { coeficiente: c.coeficiente } : {},
    ...c.natureza ? { natureza: c.natureza } : {},
    ...c.divisao ? { divisao: c.divisao } : {},
    ...c.escopo ? { escopo: c.escopo } : {}
  };
}
var nbr12721DoCanonico = (c) => c ? nbr12721Canonica(c) : void 0;
function camadaCanonica(c) {
  return {
    espessuraMm: c.espessuraMm,
    itemCode: c.itemCode,
    descricao: c.descricao,
    funcao: c.funcao,
    ...c.hachura ? { hachura: { padrao: c.hachura.padrao, escalaPct: c.hachura.escalaPct, rotacaoGraus: c.hachura.rotacaoGraus } } : {}
  };
}
function camadaDoCanonico(c) {
  return {
    espessuraMm: c.espessuraMm,
    itemCode: c.itemCode,
    descricao: c.descricao,
    funcao: c.funcao,
    ...c.hachura ? { hachura: { padrao: c.hachura.padrao, escalaPct: c.hachura.escalaPct, rotacaoGraus: c.hachura.rotacaoGraus } } : {}
  };
}
function cmpStr(x, y) {
  return x < y ? -1 : x > y ? 1 : 0;
}
function ordemDoAlvo(r) {
  if (r.quadro !== void 0) return 2e6 + r.quadro;
  if (r.level !== void 0) return 1e6 + r.level;
  return 0;
}
function escolhasCanonicas(r) {
  const out = {};
  for (const [k, v] of Object.entries(r.escolhas ?? {})) if (v !== void 0) out[k] = v;
  return out;
}
function ordenar(itens, projetar2, chave) {
  return itens.map((item) => {
    const geom = projetar2(item);
    return { item, geom, serial: stableStringify(geom) };
  }).sort(
    (x, y) => chave(x.item, y.item) || cmpStr(x.serial, y.serial) || cmpStr(x.item.uid ?? "", y.item.uid ?? "")
  );
}
function materiaisCanonicos(m) {
  const saida = {};
  for (const p of PARTES_DA_ESQUADRIA) if (m[p]) saida[p] = m[p];
  return saida;
}
function materiaisDaPecaCanonicos(m, partes) {
  if (!m) return void 0;
  const saida = {};
  for (const p of partes) if (m[p]) saida[p] = m[p];
  return Object.keys(saida).length > 0 ? saida : void 0;
}
function comMateriaisRelidos(m, partes, onde, erro) {
  const n4 = normalizarMateriaisDaPeca(m, partes, onde, erro);
  return n4 ? { materiais: n4 } : {};
}
function pecaCanonica(p) {
  return {
    id: p.id,
    nome: p.nome,
    arranjo: p.arranjo,
    de: { ref: p.de.ref, mm: p.de.mm },
    ate: { ref: p.ate.ref, mm: p.ate.mm },
    larguraMm: p.larguraMm,
    ...p.comprimentoMm !== void 0 ? { comprimentoMm: p.comprimentoMm } : {},
    ...p.espacamentoMm !== void 0 ? { espacamentoMm: p.espacamentoMm } : {},
    ...p.material ? { material: p.material } : {}
  };
}
function parametrosCanonicos(p) {
  return p && Object.keys(p).length > 0 ? { ...p } : void 0;
}
function projetar(model) {
  const ordemDosNiveis = ordenar(
    model.levels,
    (l) => ({ name: l.name, elevationMm: l.elevationMm, defaultHeightMm: l.defaultHeightMm }),
    (a, b) => a.elevationMm - b.elevationMm || a.name.localeCompare(b.name)
  );
  const levelIndex = new Map(ordemDosNiveis.map((l, i) => [l.item.id, i]));
  const nivel = (levelId) => levelIndex.get(levelId) ?? 0;
  const levels = ordemDosNiveis.map((l) => ({
    ...l,
    geom: { ...l.geom, tipoDe: l.item.tipoDeId !== void 0 ? nivel(l.item.tipoDeId) : void 0, copiaInstalacoes: l.item.copiaInstalacoes ? true : void 0 }
  }));
  const etapas = ordenar(
    model.etapas ?? [],
    (e) => ({ nome: e.nome, ordem: e.ordem }),
    (a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome)
  );
  const indiceDaEtapa = new Map(etapas.map((e, i) => [e.item.id, i]));
  const etapa = (id) => id != null ? indiceDaEtapa.get(id) : void 0;
  const walls = ordenar(
    model.walls,
    (w) => ({
      level: nivel(w.levelId),
      a: { x: w.a.x, y: w.a.y },
      b: { x: w.b.x, y: w.b.y },
      thicknessMm: w.thicknessMm,
      heightMm: w.heightMm,
      // ⚠️ `undefined` no alinhamento `EIXO`, e não `'EIXO'` explícito —
      // `stableStringify` filtra undefined, então a chave SOME. É a mesma
      // decisão de `areaEscrituraMm2` e pela mesma razão: emitir a chave em toda
      // parede mudaria a forma canônica de TODO desenho do acervo, inclusive os
      // que nunca souberam o que é traçar pela face. Na volta, ausente e
      // `'EIXO'` são a mesma coisa.
      //
      // É conteúdo, não parâmetro de tela: ele muda o que uma troca de espessura
      // FAZ com o desenho, então tem de entrar no hash — mesmo motivo de
      // `labels`.
      alinhamento: w.alinhamento && w.alinhamento !== "EIXO" ? w.alinhamento : void 0,
      // Mesma disciplina: emitida SÓ quando `true`. É conteúdo — decide quanto
      // de alvenaria o orçamento compra —, então entra no hash; mas `false` e
      // ausente significam o mesmo, e emitir `false` mudaria a forma canônica
      // de todo desenho que nunca teve um pilar embutido.
      cedeSobreposicao: w.cedeSobreposicao ? true : void 0,
      // FASE DE REFORMA (0.46.0): só quando EXISTENTE ou DEMOLIR — NOVO é o padrão e a ausência.
      fase: w.fase && w.fase !== "NOVO" ? w.fase : void 0,
      // ETAPAS (0.57.0): índices em `etapas`, só quando declarados.
      etapa: etapa(w.etapaId),
      demolidaEm: etapa(w.demolidaEmEtapaId),
      // PAREDE CURVA (0.48.0): o círculo da faceta, só quando existe — parede
      // reta não ganha chave. É conteúdo (o canvas desenha o arco e o painel o
      // reconhece), então entra no hash.
      arco: w.arco ? { centro: { x: w.arco.centro.x, y: w.arco.centro.y }, raioMm: w.arco.raioMm } : void 0,
      // CORTINA DE VIDRO e BRISE (0.54.0): só quando existem.
      cortina: w.cortina ? { moduloMm: w.cortina.moduloMm, montanteMm: w.cortina.montanteMm, painel: w.cortina.painel } : void 0,
      brise: w.brise ? { orientacao: w.brise.orientacao, laminaMm: w.brise.laminaMm, passoMm: w.brise.passoMm, afastamentoMm: w.brise.afastamentoMm, lado: w.brise.lado } : void 0,
      parametros: parametrosCanonicos(w.parametros),
      // A COMPOSIÇÃO. Mesma disciplina das três chaves acima: emitida só quando
      // existe, para não acrescentar `camadas` a toda parede homogênea do
      // acervo e mudar a forma canônica de desenhos que não têm composição
      // nenhuma. Ausente = homogênea, que é o que todos eles significavam.
      //
      // Os campos são reescritos um a um, e não por `{ ...c }`, pela razão de
      // sempre no canônico: um spread carregaria para o payload qualquer campo
      // que alguém acrescente ao objeto em memória, e o hash mudaria por um dado
      // que ninguém decidiu persistir.
      //
      // `descricao` ENTRA, apesar de ser cache de rótulo: ela é o que o usuário
      // lê ao reabrir um estudo antigo, e o payload é o único lugar onde ela
      // sobrevive — o kernel não consulta catálogo. O preço é conhecido e
      // aceito: recadastrar o item com outra grafia muda o hash sem a geometria
      // ter mudado. É por isso que ela fica FORA de `assinaturaDasCamadas`, que
      // é quem responde "é a mesma composição?" para unir parede e para o diff.
      camadas: w.camadas?.length ? w.camadas.map(camadaCanonica) : void 0,
      // MODELO (0.125.0): nome do modelo de parede de onde as camadas vieram —
      // só quando há camadas e o modelo foi declarado; ausente não muda o hash.
      modelo: w.camadas?.length && w.modelo ? w.modelo : void 0
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.a.x - y.a.x || x.a.y - y.a.y || x.b.x - y.b.x || x.b.y - y.b.y || x.thicknessMm - y.thicknessMm || // Desempate pela COMPOSIÇÃO (0.11.0). Sem ele, duas paredes com a mesma
    // geometria e a mesma espessura total mas camadas diferentes (25+140+25
    // contra 190 de concreto) ficavam em ordem indefinida — a do array vinha
    // da ordem de criação —, e o payload saía diferente a cada sessão. O hash
    // mudaria sem a geometria ter mudado, que é exatamente o que a ordenação
    // canônica existe para impedir. (Hoje `ordenar` fecha o resto por
    // serialização, mas este critério continua explícito porque é o que o
    // leitor procura primeiro.)
    assinaturaDasCamadas(x.camadas).localeCompare(assinaturaDasCamadas(y.camadas))
  );
  const wallIndex = new Map(walls.map((w, i) => [w.item.id, i]));
  const parede = (wallId) => wallIndex.get(wallId) ?? 0;
  const openings = ordenar(
    model.openings,
    (o) => ({
      wall: parede(o.wallId),
      kind: o.kind,
      offsetMm: o.offsetMm,
      widthMm: o.widthMm,
      heightMm: o.heightMm,
      sillMm: o.sillMm,
      hingeAtStart: o.hingeAtStart,
      swingReversed: o.swingReversed,
      // SÓ em abertura de correr. Emitir sempre daria chave nova a todo
      // desenho que não tem porta de correr, e o hash de todos eles mudaria
      // por um campo que não os descreve — o mesmo cuidado que a área de
      // escritura teve em 0.6.0.
      embutida: o.kind === "sliding" ? o.embutida : void 0,
      fase: o.fase && o.fase !== "NOVO" ? o.fase : void 0,
      etapa: etapa(o.etapaId),
      demolidaEm: etapa(o.demolidaEmEtapaId),
      // O TIPO, só quando declarado — a disciplina de `camadas`: emitir sempre
      // acrescentaria a chave a toda abertura do acervo. Campos reescritos um
      // a um, e `descricao` ENTRA pela razão escrita nas camadas: é o que o
      // usuário lê ao reabrir, e o payload é o único lugar onde ela sobrevive.
      esquadria: o.esquadria ? {
        nome: o.esquadria.nome,
        itemCode: o.esquadria.itemCode,
        descricao: o.esquadria.descricao,
        // 0.118.0: só quando há — a disciplina do resto. Chaves na ordem de PARTES_DA_ESQUADRIA.
        ...o.esquadria.materiais && Object.keys(o.esquadria.materiais).length > 0 ? { materiais: materiaisCanonicos(o.esquadria.materiais) } : {}
      } : void 0,
      // INCÊNDIO (0.84.0): só quando há — a disciplina de `esquadria`.
      emergencia: o.emergencia?.length ? [...o.emergencia] : void 0,
      // VIDRO (0.91.0): só quando declarado — mesma disciplina. Campos reescritos um a um.
      vidro: o.vidro ? { fatorSolar: o.vidro.fatorSolar, uWm2K: o.vidro.uWm2K, protecao: o.vidro.protecao, fatorSombreamento: o.vidro.fatorSombreamento } : void 0,
      // ESQUADRIA CONFIGURÁVEL (0.98.0): só quando declarada — mesma disciplina. Campos reescritos um a um.
      configuracao: o.configuracao ? {
        // PANO (0.118.0): só quando declarado.
        folhas: o.configuracao.folhas.map((f) => ({ mecanismo: f.mecanismo, larguraPct: f.larguraPct, ...f.pano ? { pano: f.pano } : {} })),
        ...o.configuracao.bandeira ? { bandeira: { alturaMm: o.configuracao.bandeira.alturaMm, mecanismo: o.configuracao.bandeira.mecanismo, ...o.configuracao.bandeira.pano ? { pano: o.configuracao.bandeira.pano } : {} } } : {}
      } : void 0,
      parametros: parametrosCanonicos(o.parametros)
    }),
    (x, y) => parede(x.wallId) - parede(y.wallId) || x.offsetMm - y.offsetMm
  );
  const boundaries = ordenar(
    model.boundaries,
    (b) => ({
      level: nivel(b.levelId),
      kind: b.kind,
      papel: b.papel ?? null,
      // A escritura é ATRIBUTO, não critério de ordem: a ordenação continua por
      // nível e coordenada. Ordenar por confrontante faria dois desenhos
      // idênticos com o mesmo lote produzirem payloads diferentes porque alguém
      // digitou o nome da rua com outra grafia.
      medidaEscrituraMm: b.medidaEscrituraMm ?? null,
      confrontante: b.confrontante ?? null,
      // SIGEF (0.60.0): só quando informados — limite sem eles não ganha chave nova.
      tipoDeLimite: b.tipoDeLimite ?? void 0,
      confrontanteCns: b.confrontanteCns ?? void 0,
      confrontanteMatricula: b.confrontanteMatricula ?? void 0,
      confrontanteDocumento: b.confrontanteDocumento ?? void 0,
      // Restrição (0.41.0): só na RESTRICAO; ausente nas demais — a chave some.
      restricao: b.restricao ? { tipo: b.restricao.tipo, faixaMm: b.restricao.faixaMm } : void 0,
      a: { x: b.a.x, y: b.a.y },
      b: { x: b.b.x, y: b.b.y }
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.a.x - y.a.x || x.a.y - y.a.y || x.b.x - y.b.x || x.b.y - y.b.y
  );
  const structures = ordenar(
    model.structures ?? [],
    (s2) => ({
      level: nivel(s2.levelId),
      kind: s2.kind,
      pontos: s2.pontos.map((p) => ({ x: p.x, y: p.y })),
      larguraMm: s2.larguraMm,
      profundidadeMm: s2.profundidadeMm,
      alturaMm: s2.alturaMm,
      baseMm: s2.baseMm,
      circular: s2.circular,
      // CAMADAS DA LAJE (0.91.0): só quando declaradas.
      camadas: s2.camadas?.length ? s2.camadas.map(camadaCanonica) : void 0,
      // MODELO / MATERIAL (0.125.0): só quando declarados.
      modelo: s2.modelo || void 0,
      itemCode: s2.itemCode || void 0,
      descricao: s2.descricao || void 0,
      rotacaoDeg: s2.rotacaoDeg,
      // `null` explícito, como em `boundaries.papel`: aqui a chave só existe
      // dentro de uma peça estrutural, que por definição é desenho novo — não
      // há acervo para proteger, e `null` deixa a ausência legível no payload
      // em vez de sumir.
      rotulo: s2.rotulo ?? null,
      // Ausente quando `false`, ao contrário do `rotulo` acima: aqui a ausência
      // já é o padrão de toda peça, e a chave só aparece na que recebeu a
      // decisão do usuário.
      cedeSobreposicao: s2.cedeSobreposicao ? true : void 0,
      fase: s2.fase && s2.fase !== "NOVO" ? s2.fase : void 0,
      etapa: etapa(s2.etapaId),
      demolidaEm: etapa(s2.demolidaEmEtapaId),
      parametros: parametrosCanonicos(s2.parametros),
      // Seção T: mesma regra da linha acima, e pela mesma razão. Toda peça do
      // acervo é de seção cheia, então a chave ausente mantém o payload —
      // e o hash — byte a byte como estava.
      secaoT: s2.secaoT ? { mesaAlturaMm: s2.secaoT.mesaAlturaMm, almaLarguraMm: s2.secaoT.almaLarguraMm } : void 0,
      // SEÇÃO POR ANDAR (0.138.0): só quando declarada; o andar entra pelo índice, como em toda referência a pavimento.
      porAndar: s2.porAndar?.length ? s2.porAndar.map((a) => ({ level: nivel(a.levelId), larguraMm: a.larguraMm, profundidadeMm: a.profundidadeMm, dx: a.dx, dy: a.dy })).sort((a, b) => a.level - b.level) : void 0
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.kind, y.kind)
  );
  const roofs = ordenar(
    model.roofs ?? [],
    (r) => ({
      level: nivel(r.levelId),
      pontos: r.pontos.map((p) => ({ x: p.x, y: p.y })),
      beiralIndex: r.beiralIndex,
      inclinacaoPct: r.inclinacaoPct,
      baseMm: r.baseMm,
      espessuraMm: r.espessuraMm,
      // CAMADAS (0.91.0): só quando declaradas — a disciplina das camadas da parede.
      camadas: r.camadas?.length ? r.camadas.map(camadaCanonica) : void 0,
      // MODELO (0.125.0): nome do modelo de cobertura, só quando declarado.
      modelo: r.modelo || void 0,
      // COBERTURA POR EXTRUSÃO (0.49.0): o eixo, só quando a água nasceu dele.
      extrusao: r.extrusao ? { a: { x: r.extrusao.a.x, y: r.extrusao.a.y }, b: { x: r.extrusao.b.x, y: r.extrusao.b.y } } : void 0,
      parametros: parametrosCanonicos(r.parametros)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y
  );
  const sections = ordenar(
    model.sections ?? [],
    (c) => ({
      a: { x: c.a.x, y: c.a.y },
      b: { x: c.b.x, y: c.b.y },
      olharPara: c.olharPara,
      rotulo: c.rotulo
    }),
    // Sem nível: o corte atravessa a edificação inteira. Ordena por posição,
    // como todo o resto.
    (x, y) => x.a.x - y.a.x || x.a.y - y.a.y || x.b.x - y.b.x || x.b.y - y.b.y
  );
  const eixos = ordenar(
    model.eixos ?? [],
    (e) => ({
      nome: e.nome,
      a: { x: e.a.x, y: e.a.y },
      b: { x: e.b.x, y: e.b.y }
    }),
    (x, y) => x.a.x - y.a.x || x.a.y - y.a.y || x.b.x - y.b.x || x.b.y - y.b.y
  );
  const indiceDaParede = new Map(walls.map((w, i) => [w.item.uid, i]));
  const indiceDaEstrutura = new Map(structures.map((s2, i) => [s2.item.uid, i]));
  const indiceDoEixo = new Map(eixos.map((e, i) => [e.item.uid, i]));
  const indiceDe = (familia, uid) => (familia === "wall" ? indiceDaParede : familia === "structural" ? indiceDaEstrutura : indiceDoEixo).get(uid ?? "") ?? -1;
  const restricoes = ordenar(
    (model.restricoes ?? []).filter(
      (r) => indiceDe(r.alvo.familia, r.alvo.uid) >= 0 && (!r.referencia || indiceDe(r.referencia.familia, r.referencia.uid) >= 0)
    ),
    (r) => ({
      tipo: r.tipo,
      alvo: { familia: r.alvo.familia, indice: indiceDe(r.alvo.familia, r.alvo.uid) },
      referencia: r.referencia ? { familia: r.referencia.familia, indice: indiceDe(r.referencia.familia, r.referencia.uid) } : void 0,
      valorMm: r.valorMm
    }),
    (x, y) => cmpStr(x.tipo, y.tipo) || cmpStr(x.alvo.familia, y.alvo.familia) || indiceDe(x.alvo.familia, x.alvo.uid) - indiceDe(y.alvo.familia, y.alvo.uid) || cmpStr(x.referencia?.familia ?? "", y.referencia?.familia ?? "") || (x.referencia ? indiceDe(x.referencia.familia, x.referencia.uid) : -1) - (y.referencia ? indiceDe(y.referencia.familia, y.referencia.uid) : -1) || (x.valorMm ?? -1) - (y.valorMm ?? -1)
  );
  const stairs = ordenar(
    model.stairs ?? [],
    (e) => ({
      level: nivel(e.levelId),
      tipo: e.tipo,
      pontos: e.pontos.map((p) => ({ x: p.x, y: p.y })),
      larguraMm: e.larguraMm,
      alvoEspelhoMm: e.alvoEspelhoMm,
      rotulo: e.rotulo ?? null,
      parametros: parametrosCanonicos(e.parametros),
      // Escada multiandares (0.39.0): chegada por índice; ausente = próximo acima.
      ate: e.ateLevelId && model.levels.some((l) => l.id === e.ateLevelId) ? nivel(e.ateLevelId) : void 0,
      // INCÊNDIO (0.84.0): a proteção, só quando declarada.
      protecao: e.protecao,
      // ESCADA DE ACESSO (0.103.0): a cota da calçada, só na escada de acesso (ausente não muda o hash de antes).
      desdeCotaMm: e.desdeCotaMm,
      // RAMPA DE VEÍCULOS (0.104.0): só quando marcada.
      veicular: e.veicular ? true : void 0,
      // PATAMAR REAL (0.128.0): só quando marcados.
      comPatamares: e.comPatamares ? true : void 0,
      patamarMm: e.patamarMm,
      // PISO POR BLONDEL (0.135.0): só quando há (ausente não muda o hash de antes).
      alvoBlondelMm: e.alvoBlondelMm,
      // MODELO (0.120.0): só quando há.
      modelo: e.modelo,
      // MATERIAL POR PARTE (0.121.0): só quando há.
      materiais: materiaisDaPecaCanonicos(e.materiais, PARTES_DA_ESCADA)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y
  );
  const nucleos = ordenar(
    model.nucleos ?? [],
    (n4) => ({
      level: nivel(n4.levelId),
      ate: n4.ateLevelId && model.levels.some((l) => l.id === n4.ateLevelId) ? nivel(n4.ateLevelId) : void 0,
      tipo: n4.tipo,
      ring: n4.ring.map((p) => ({ x: p.x, y: p.y })),
      rotulo: n4.rotulo ?? null,
      disciplina: n4.disciplina ?? void 0,
      pocoMm: n4.pocoMm ?? void 0,
      casaDeMaquinasMm: n4.casaDeMaquinasMm ?? void 0,
      capacidade: n4.capacidade ?? void 0,
      parametros: parametrosCanonicos(n4.parametros)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.ring[0].x - y.ring[0].x || x.ring[0].y - y.ring[0].y || cmpStr(x.tipo, y.tipo)
  );
  const vagas = ordenar(
    model.vagas ?? [],
    (v) => ({
      level: nivel(v.levelId),
      at: { x: v.at.x, y: v.at.y },
      larguraMm: v.larguraMm,
      comprimentoMm: v.comprimentoMm,
      rotacaoGraus: v.rotacaoGraus,
      tipo: v.tipo,
      numero: v.numero ?? null,
      sugerida: v.sugerida ? true : void 0,
      modelo: v.modelo,
      parametros: parametrosCanonicos(v.parametros)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.at.x - y.at.x || x.at.y - y.at.y || cmpStr(x.tipo, y.tipo)
  );
  const componentes = ordenar(
    model.componentes ?? [],
    (c) => ({
      level: nivel(c.levelId),
      at: { x: c.at.x, y: c.at.y },
      larguraMm: c.larguraMm,
      profundidadeMm: c.profundidadeMm,
      alturaMm: c.alturaMm,
      rotacaoGraus: c.rotacaoGraus,
      cotaMm: c.cotaMm ? c.cotaMm : void 0,
      tipoId: c.tipoId,
      familia: c.familia,
      rotulo: c.rotulo ?? null,
      sugerido: c.sugerido ? true : void 0,
      fase: c.fase && c.fase !== "NOVO" ? c.fase : void 0,
      etapa: etapa(c.etapaId),
      demolidaEm: etapa(c.demolidaEmEtapaId),
      parametros: parametrosCanonicos(c.parametros),
      // MODELO (0.120.0): nome, item e o ponto do OUTRO — só quando há (o hash de antes).
      modelo: c.modelo,
      itemCode: c.itemCode,
      descricao: c.descricao,
      ligaAoPonto: c.ligaAoPonto,
      ligaAoPontoEletrico: c.ligaAoPontoEletrico,
      // MATERIAL POR PARTE (0.121.0): só quando há.
      materiais: materiaisDaPecaCanonicos(c.materiais, PARTES_DO_COMPONENTE[c.tipoId] ?? []),
      // ÁGUA QUENTE (0.123.0): a escolha da peça, só quando há.
      aguaQuente: typeof c.aguaQuente === "boolean" ? c.aguaQuente : void 0
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.at.x - y.at.x || x.at.y - y.at.y || cmpStr(x.tipoId, y.tipoId)
  );
  {
    const indiceDeComponente = new Map(componentes.map((c, i) => [c.item.uid, i]));
    for (const c of componentes) {
      const pai = c.item.paiUid !== void 0 ? indiceDeComponente.get(c.item.paiUid) : void 0;
      c.geom.pai = pai;
    }
  }
  const guardaCorpos = ordenar(
    model.guardaCorpos ?? [],
    (g) => ({
      level: nivel(g.levelId),
      pontos: g.pontos.map((p) => ({ x: p.x, y: p.y })),
      alturaMm: g.alturaMm,
      tipo: g.tipo,
      material: g.material,
      itemCode: g.itemCode,
      descricao: g.descricao,
      rotulo: g.rotulo ?? null,
      sugerido: g.sugerido ? true : void 0,
      espessuraMm: g.espessuraMm,
      modelo: g.modelo,
      // PEÇAS (0.119.0): só quando há lista — desenho sem peças tem o hash de sempre. A ordem é a do usuário.
      pecas: g.pecas?.length ? g.pecas.map(pecaCanonica) : void 0,
      parametros: parametrosCanonicos(g.parametros)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.tipo, y.tipo)
  );
  const subRegioes = ordenar(
    model.subRegioes ?? [],
    (s2) => ({
      level: nivel(s2.levelId),
      material: s2.material,
      pontos: s2.pontos.map((p) => ({ x: p.x, y: p.y })),
      nome: s2.nome ?? null,
      parametros: parametrosCanonicos(s2.parametros)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.material, y.material)
  );
  const numeroDaUnidadePorUid = new Map((model.unidades ?? []).map((u) => [u.uid, u.numero]));
  const ambientesDeclarados = ordenar(
    model.ambientesDeclarados ?? [],
    (a) => ({
      level: nivel(a.levelId),
      nome: a.nome,
      areaMm2: a.areaMm2,
      nbr12721: nbr12721Canonica(a.nbr12721)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || cmpStr(x.nome, y.nome) || x.areaMm2 - y.areaMm2 || cmpStr(numeroDaUnidadePorUid.get(x.unidadeUid ?? "") ?? "", numeroDaUnidadePorUid.get(y.unidadeUid ?? "") ?? "") || cmpStr(JSON.stringify(x.nbr12721 ?? null), JSON.stringify(y.nbr12721 ?? null))
  );
  const verticesDoTerreno = ordenar(
    model.verticesDoTerreno ?? [],
    (v) => ({
      ponto: { x: v.ponto.x, y: v.ponto.y },
      nome: v.nome,
      tipo: v.tipo ?? void 0,
      sigmaMm: v.sigmaMm ?? void 0,
      metodo: v.metodo ?? void 0,
      // SIGEF (0.60.0): omitidos quando ausentes.
      sigmaEMm: v.sigmaEMm ?? void 0,
      sigmaNMm: v.sigmaNMm ?? void 0,
      sigmaHMm: v.sigmaHMm ?? void 0,
      altitudeM: v.altitudeM ?? void 0,
      // 0.127.0: cota do levantamento; omitida quando ausente.
      cotaM: v.cotaM ?? void 0
    }),
    (x, y) => x.ponto.x - y.ponto.x || x.ponto.y - y.ponto.y || cmpStr(x.nome, y.nome)
  );
  const quadras = ordenar(
    model.quadras ?? [],
    (q) => ({
      level: nivel(q.levelId),
      nome: q.nome,
      pontos: q.pontos.map((p) => ({ x: p.x, y: p.y })),
      parametros: parametrosCanonicos(q.parametros)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.nome, y.nome)
  );
  const indiceDaQuadra = /* @__PURE__ */ new Map();
  quadras.forEach((q, i) => indiceDaQuadra.set(q.item.id, i));
  const lotes = ordenar(
    model.lotes ?? [],
    (l) => ({
      level: nivel(l.levelId),
      quadra: l.quadraId != null && indiceDaQuadra.has(l.quadraId) ? indiceDaQuadra.get(l.quadraId) : null,
      numero: l.numero,
      pontos: l.pontos.map((p) => ({ x: p.x, y: p.y })),
      testadaIndex: l.testadaIndex,
      tipo: l.tipo,
      parametros: parametrosCanonicos(l.parametros)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.numero, y.numero)
  );
  const vias = ordenar(
    model.vias ?? [],
    (v) => ({
      level: nivel(v.levelId),
      nome: v.nome,
      eixo: v.eixo.map((p) => ({ x: p.x, y: p.y })),
      larguraMm: v.larguraMm,
      calcadaMm: v.calcadaMm,
      parametros: parametrosCanonicos(v.parametros)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.eixo[0].x - y.eixo[0].x || x.eixo[0].y - y.eixo[0].y || cmpStr(x.nome, y.nome)
  );
  const areasPublicas = ordenar(
    model.areasPublicas ?? [],
    (a) => ({
      level: nivel(a.levelId),
      tipo: a.tipo,
      nome: a.nome ?? null,
      pontos: a.pontos.map((p) => ({ x: p.x, y: p.y })),
      parametros: parametrosCanonicos(a.parametros)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.tipo, y.tipo)
  );
  const areasDeOperacao = ordenar(
    model.areasDeOperacao ?? [],
    (a) => ({
      level: nivel(a.levelId),
      pontos: a.pontos.map((p) => ({ x: p.x, y: p.y })),
      ...a.risco !== void 0 ? { risco: a.risco } : {},
      ...a.nome !== void 0 ? { nome: a.nome } : {},
      parametros: parametrosCanonicos(a.parametros)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.nome ?? "", y.nome ?? "")
  );
  const blocos = ordenar(
    model.blocos ?? [],
    (b) => ({
      level: nivel(b.levelId),
      nome: b.nome,
      pontos: b.pontos.map((p) => ({ x: p.x, y: p.y })),
      cotaBaseMm: b.cotaBaseMm,
      pavimentos: b.pavimentos,
      peDireitoMm: b.peDireitoMm,
      uso: b.uso,
      parametros: parametrosCanonicos(b.parametros)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.cotaBaseMm - y.cotaBaseMm || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.nome, y.nome)
  );
  const cameras = ordenar(
    model.cameras ?? [],
    (c) => ({
      level: nivel(c.levelId),
      posicao: { x: c.posicao.x, y: c.posicao.y },
      alvo: { x: c.alvo.x, y: c.alvo.y },
      alturaOlhoMm: c.alturaOlhoMm,
      focalMm: c.focalMm,
      nome: c.nome
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.posicao.x - y.posicao.x || x.posicao.y - y.posicao.y || x.alvo.x - y.alvo.x || x.alvo.y - y.alvo.y || cmpStr(x.nome, y.nome)
  );
  const muros = ordenar(
    model.muros ?? [],
    (m) => ({
      level: nivel(m.levelId),
      tipo: m.tipo,
      pontos: m.pontos.map((p) => ({ x: p.x, y: p.y })),
      alturaMm: m.alturaMm,
      espessuraMm: m.espessuraMm,
      alturaDaMuretaMm: m.alturaDaMuretaMm,
      cotasDaBaseMm: m.cotasDaBaseMm ? [...m.cotasDaBaseMm] : void 0,
      portoes: m.portoes.map((g) => ({ tipo: g.tipo, offsetMm: g.offsetMm, larguraMm: g.larguraMm })),
      rotulo: m.rotulo ?? null,
      modelo: m.modelo,
      parametros: parametrosCanonicos(m.parametros)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.tipo, y.tipo)
  );
  const vistasDependentes = ordenar(
    model.vistasDependentes ?? [],
    (v) => ({
      level: nivel(v.levelId),
      nome: v.nome,
      recorte: { minX: v.recorte.minX, minY: v.recorte.minY, maxX: v.recorte.maxX, maxY: v.recorte.maxY },
      denominador: v.denominador
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.recorte.minX - y.recorte.minX || x.recorte.minY - y.recorte.minY || cmpStr(x.nome, y.nome)
  );
  const indiceDoCorte = new Map(sections.map((c, i) => [c.item.id, i]));
  const anotacoes = ordenar(
    (model.anotacoes ?? []).filter((a) => a.vista.tipo !== "CORTE" || indiceDoCorte.has(a.vista.corteId)),
    (a) => ({
      vista: a.vista.tipo === "PLANTA" ? { tipo: "PLANTA", level: nivel(a.vista.levelId) } : a.vista.tipo === "CORTE" ? { tipo: "CORTE", corte: indiceDoCorte.get(a.vista.corteId) ?? -1 } : { tipo: "ELEVACAO", direcao: a.vista.direcao },
      pontos: a.pontos.map((p) => ({ x: p.x, y: p.y })),
      tipo: a.tipo,
      texto: a.texto ?? null,
      alturaMm: a.alturaMm,
      traco: a.traco,
      hachura: a.hachura ?? null,
      rotacaoGraus: a.rotacaoGraus,
      cor: a.cor ?? null,
      // NUVEM DE REVISÃO (0.50.0): só a nuvem tem; as demais não ganham chave.
      revisao: a.revisao ? { numero: a.revisao.numero, data: a.revisao.data } : void 0,
      // F7 (0.97.0): só quando declarados — anotação antiga sai byte a byte como antes.
      material: a.material ? { padrao: a.material.padrao, escalaPct: a.material.escalaPct, rotacaoGraus: a.material.rotacaoGraus } : void 0,
      fundo: a.fundo ?? void 0,
      tracejadoMm: a.tracejadoMm ? [a.tracejadoMm[0], a.tracejadoMm[1]] : void 0,
      plano: a.plano ?? void 0,
      ordem: a.ordem ?? void 0,
      parametros: parametrosCanonicos(a.parametros)
    }),
    (x, y) => {
      const kx = x.vista.tipo === "PLANTA" ? `0:${String(nivel(x.vista.levelId)).padStart(4, "0")}` : x.vista.tipo === "CORTE" ? `1:${String(indiceDoCorte.get(x.vista.corteId) ?? 0).padStart(4, "0")}` : `2:${x.vista.direcao}`;
      const ky = y.vista.tipo === "PLANTA" ? `0:${String(nivel(y.vista.levelId)).padStart(4, "0")}` : y.vista.tipo === "CORTE" ? `1:${String(indiceDoCorte.get(y.vista.corteId) ?? 0).padStart(4, "0")}` : `2:${y.vista.direcao}`;
      return cmpStr(kx, ky) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.tipo, y.tipo) || cmpStr(x.texto ?? "", y.texto ?? "");
    }
  );
  const quadros = ordenar(
    model.quadros ?? [],
    (q) => ({
      level: nivel(q.levelId),
      nome: q.nome,
      at: { x: q.at.x, y: q.at.y },
      cotaMm: q.cotaMm,
      // ⚠️ `undefined` quando não declarado, e não o PADRÃO: gravar 400 aqui
      // mudaria a forma canônica — e o hash — de todo desenho anterior às
      // medidas, e o acervo inteiro apareceria como alterado sem que ninguém
      // tivesse mexido nele. É a mesma decisão do `circuito` no terminal.
      larguraMm: q.larguraMm ?? void 0,
      alturaMm: q.alturaMm ?? void 0,
      profundidadeMm: q.profundidadeMm ?? void 0,
      rotacaoGraus: q.rotacaoGraus ?? void 0,
      // A alimentação (13/09/2026): omitida quando não declarada.
      ligacao: q.ligacao ?? void 0,
      tensaoV: q.tensaoV ?? void 0,
      alimentadorM: q.alimentadorM ?? void 0,
      // Icn (E3.3, 0.75.0) e DPS (E3.2, 0.74.0): omitidos quando não há — hash do acervo intacto.
      icnKa: q.icnKa ?? void 0,
      // Hierarquia (E4.1, 0.76.0): tipo omitido quando ausente (= QD); o pai entra
      // por índice canônico num segundo passo, depois da ordenação (abaixo).
      tipo: q.tipo ?? void 0,
      dps: q.dps ? { classe: q.dps.classe, upKv: q.dps.upKv ?? null, inKa: q.dps.inKa ?? null, disjuntorDesconexaoA: q.dps.disjuntorDesconexaoA ?? null } : void 0,
      parametros: parametrosCanonicos(q.parametros)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.at.x - y.at.x || x.at.y - y.at.y
  );
  const indiceDoQuadro = new Map(quadros.map((q, i) => [q.item.id, i]));
  for (const q of quadros) {
    if (q.item.quadroPaiId != null && indiceDoQuadro.has(q.item.quadroPaiId)) {
      q.geom.pai = indiceDoQuadro.get(q.item.quadroPaiId);
    }
  }
  const registrosDeLancamento = (model.registrosDeLancamento ?? []).flatMap((r) => {
    const escolhas = escolhasCanonicas(r);
    if (r.alvoId === null) return [{ motor: r.motor, escolhas }];
    const q = indiceDoQuadro.get(r.alvoId);
    if (q !== void 0) return [{ motor: r.motor, quadro: q, escolhas }];
    const l = levelIndex.get(r.alvoId);
    if (l !== void 0) return [{ motor: r.motor, level: l, escolhas }];
    return [];
  }).sort((x, y) => cmpStr(x.motor, y.motor) || ordemDoAlvo(x) - ordemDoAlvo(y) || cmpStr(stableStringify(x), stableStringify(y)));
  const circuitos = ordenar(
    model.circuitos ?? [],
    (c) => ({
      quadro: indiceDoQuadro.get(c.quadroId) ?? 0,
      nome: c.nome,
      tipo: c.tipo ?? null,
      tensaoV: c.tensaoV ?? null,
      disjuntorA: c.disjuntorA ?? null,
      secaoMm2: c.secaoMm2 ?? null,
      // E2.3: omitidas quando ausentes — o acervo não muda de hash.
      secaoNeutroMm2: c.secaoNeutroMm2 ?? void 0,
      secaoPeMm2: c.secaoPeMm2 ?? void 0,
      // Os três são omitidos quando ausentes — todo circuito anterior a
      // 13/09/2026 está assim, e o hash dele não muda por isto.
      ligacao: c.ligacao ?? void 0,
      protecaoDR: c.protecaoDR ?? void 0,
      fase: c.fase ?? void 0,
      // E3.3: curva do disjuntor, omitida quando não declarada.
      curva: c.curva ?? void 0,
      // E4.1: reserva só quando marcada.
      reserva: c.reserva ? true : void 0
    }),
    (x, y) => (indiceDoQuadro.get(x.quadroId) ?? 0) - (indiceDoQuadro.get(y.quadroId) ?? 0) || cmpStr(x.nome, y.nome)
  );
  const indiceDoCircuito = new Map(circuitos.map((c, i) => [c.item.id, i]));
  const drs = (model.quadros ?? []).flatMap(
    (q) => (q.drs ?? []).map((d) => ({
      quadro: indiceDoQuadro.get(q.id) ?? 0,
      inA: d.inA ?? null,
      idnMa: d.idnMa,
      polos: d.polos ?? null,
      geral: d.geral,
      circuitos: [...new Set(d.circuitoIds.map((cid) => indiceDoCircuito.get(cid) ?? 0))].sort((p, r) => p - r)
    }))
  ).sort((a, b) => a.quadro - b.quadro || Number(b.geral) - Number(a.geral) || a.idnMa - b.idnMa || (a.inA ?? 0) - (b.inA ?? 0) || cmpStr(a.circuitos.join(","), b.circuitos.join(",")));
  const trechos = ordenar(
    model.trechos ?? [],
    (t) => ({
      level: nivel(t.levelId),
      disciplina: t.disciplina,
      a: { x: t.a.x, y: t.a.y },
      b: { x: t.b.x, y: t.b.y },
      cotaAMm: t.cotaAMm,
      cotaBMm: t.cotaBMm,
      bitolaMm: t.bitolaMm,
      itemCode: t.itemCode ?? null,
      rotulo: t.rotulo ?? null,
      // ⚠️ `undefined` quando não há: emitir a chave em todo trecho mudaria a
      // forma canônica — e o hash — dos desenhos anteriores. Vários circuitos
      // (0.31): índices em ordem crescente, sem repetição.
      circuitos: t.circuitoIds && t.circuitoIds.length > 0 ? [...new Set(t.circuitoIds.map((cid) => indiceDoCircuito.get(cid) ?? 0))].sort((p, q) => p - q) : void 0,
      condutores: t.condutores ?? void 0,
      // E1.1 (0.63.0): só quando declarado — o padrão da disciplina não se grava.
      material: t.material ?? void 0,
      // E6.2 (0.67.0): a calha, só quando o trecho é calha.
      secaoCalha: t.secaoCalha ?? void 0,
      alturaCalhaMm: t.alturaCalhaMm ?? void 0,
      // Climatização E3.2 (0.92.0): só quando declarados.
      bitolaSuccaoMm: t.bitolaSuccaoMm ?? void 0,
      isolamentoMm: t.isolamentoMm ?? void 0,
      // Climatização E7.1 (0.93.0): só quando o duto é retangular.
      alturaDutoMm: t.alturaDutoMm ?? void 0,
      // `true` ou AUSENTE — nunca `false`, pela razão do `sugerida` do terminal.
      sugerido: t.sugerido ? true : void 0,
      parametros: parametrosCanonicos(t.parametros)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.a.x - y.a.x || x.a.y - y.a.y || x.cotaAMm - y.cotaAMm
  );
  const terminais = ordenar(
    model.terminais ?? [],
    (t) => ({
      level: nivel(t.levelId),
      disciplina: t.disciplina,
      tipo: t.tipo,
      at: { x: t.at.x, y: t.at.y },
      cotaMm: t.cotaMm,
      itemCode: t.itemCode ?? null,
      rotulo: t.rotulo ?? null,
      // ⚠️ `undefined` quando não há, e não `null`: o `stableStringify` filtra
      // `undefined`, então a CHAVE SOME. Emitir `null` em todo terminal mudaria
      // a forma canônica dos desenhos que nunca souberam o que é circuito — e o
      // hash deles junto. É a mesma decisão de `alinhamento` na parede.
      circuito: t.circuitoId != null ? indiceDoCircuito.get(t.circuitoId) ?? 0 : void 0,
      // E4.3: o quadro da entrada/medidor, por índice — omitido quando ausente.
      quadro: t.quadroId != null && indiceDoQuadro.has(t.quadroId) ? indiceDoQuadro.get(t.quadroId) : void 0,
      // 0.107.0: o pavimento da unidade medida, por índice — omitido quando ausente.
      nivelDaUnidade: t.unidadeLevelId != null ? nivel(t.unidadeLevelId) : void 0,
      potenciaW: t.potenciaW ?? void 0,
      tipoEletrico: t.tipoEletrico ?? void 0,
      comando: t.comando ?? void 0,
      // E2.1: `true` ou AUSENTE, pela mesma razão de `sugerida`.
      comandoGlobal: t.comandoGlobal ? true : void 0,
      // ⚠️ `true` ou AUSENTE — nunca `false`. "Não sugerida" é o estado de todo
      // ponto anterior a 10/09/2026, e emitir `false` neles mudaria o hash do
      // acervo inteiro.
      sugerida: t.sugerida ? true : void 0,
      interruptor: t.interruptor ?? void 0,
      tipoHidraulico: t.tipoHidraulico ?? void 0,
      volumeL: t.volumeL ?? void 0,
      // E4.2 (0.64.0): só quando declarados — SUPERIOR e PRISMA não se gravam.
      papelReservatorio: t.papelReservatorio ?? void 0,
      formaReservatorio: t.formaReservatorio ?? void 0,
      // Incêndio E1.1 (0.79.0): só quando declarados — o K e a posição da ficha não se gravam.
      fatorK: t.fatorK ?? void 0,
      posicaoSprinkler: t.posicaoSprinkler ?? void 0,
      // Incêndio E7.1 (0.85.0): o extintor, só quando declarado.
      agenteExtintor: t.agenteExtintor ?? void 0,
      cargaExtintorKg: t.cargaExtintorKg ?? void 0,
      capacidadeExtintora: t.capacidadeExtintora ?? void 0,
      // Incêndio E7.2 (0.86.0): o código da placa, só quando declarado; o alvo vai por índice (segundo passo).
      codigoPlaca: t.codigoPlaca ?? void 0,
      // Incêndio E7.3 (0.87.0): a autonomia da luminária de emergência, só quando declarada.
      autonomiaMin: t.autonomiaMin ?? void 0,
      // Climatização E3.1 (0.92.0): a capacidade, só quando declarada; a condensadora vai por índice (segundo passo).
      capacidadeBtuH: t.capacidadeBtuH ?? void 0,
      // Climatização E7.2 (0.93.0): a vazão de ar, só quando declarada.
      vazaoM3h: t.vazaoM3h ?? void 0,
      // Incêndio E3.2 (0.81.0): só quando declarada.
      volumeRtiL: t.volumeRtiL ?? void 0,
      // Incêndio E4.1 (0.82.0): a curva como pares [vazão, altura]; o NPSH; só quando declarados.
      curvaBomba: t.curvaBomba ? t.curvaBomba.map((p) => [p.vazaoLmin, p.alturaMm]) : void 0,
      npshrMm: t.npshrMm ?? void 0,
      larguraMm: t.larguraMm ?? void 0,
      alturaMm: t.alturaMm ?? void 0,
      profundidadeMm: t.profundidadeMm ?? void 0,
      rotacaoGraus: t.rotacaoGraus ?? void 0,
      parametros: parametrosCanonicos(t.parametros)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.at.x - y.at.x || x.at.y - y.at.y || x.cotaMm - y.cotaMm
  );
  const labels = ordenar(
    model.labels ?? [],
    (l) => ({
      level: nivel(l.levelId),
      at: { x: l.at.x, y: l.at.y },
      name: l.name,
      // `undefined` quando ausente: a chave some, e o hash dos desenhos que
      // nunca souberam de tipo de ambiente não muda.
      tipoDeAmbiente: l.tipoDeAmbiente ?? void 0,
      // USO (0.102.0): só quando declarado — o desenho que só tem tipo não muda de hash.
      uso: l.uso ?? void 0,
      // USO DA ORGANIZAÇÃO (0.112.0): só quando declarado.
      usoDoCatalogo: l.usoDoCatalogo ?? void 0,
      // DEPARTAMENTO (0.56.0, P2.22): só quando declarado.
      departamento: l.departamento ?? void 0,
      // NBR 12721 (0.100.0): só quando classificada.
      nbr12721: nbr12721Canonica(l.nbr12721),
      // VAZIO — SEM PISO (0.132.0): só quando ligado.
      semPiso: l.semPiso ? true : void 0,
      // PAREDES INTEIRAS (0.134.0): só quando ligada.
      paredesInteiras: l.paredesInteiras ? true : void 0,
      // ACABAMENTOS (0.43.0): só quando declarados, campo a campo na ordem
      // fixa — o `stableStringify` ordena chaves, mas a forma tem de ser a
      // mesma na ida e na volta.
      acabamentos: l.acabamentos ? {
        piso: l.acabamentos.piso?.map(camadaCanonica),
        forro: l.acabamentos.forro ? { camadas: l.acabamentos.forro.camadas.map(camadaCanonica), rebaixoMm: l.acabamentos.forro.rebaixoMm } : void 0,
        rodape: l.acabamentos.rodape === void 0 ? void 0 : l.acabamentos.rodape === null ? null : { alturaMm: l.acabamentos.rodape.alturaMm, itemCode: l.acabamentos.rodape.itemCode, descricao: l.acabamentos.rodape.descricao },
        // MODELOS E REVESTIMENTO DE PAREDE (0.125.0): só quando declarados.
        modeloDoPiso: l.acabamentos.modeloDoPiso || void 0,
        modeloDoForro: l.acabamentos.modeloDoForro || void 0,
        parede: l.acabamentos.parede ? {
          camadas: l.acabamentos.parede.camadas.map(camadaCanonica),
          baseMm: l.acabamentos.parede.baseMm,
          topoMm: l.acabamentos.parede.topoMm,
          modelo: l.acabamentos.parede.modelo || void 0
        } : void 0
      } : void 0
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.at.x - y.at.x || x.at.y - y.at.y || cmpStr(x.name, y.name)
  );
  const spaces = ordenar(
    model.spaces.map((s2) => ({ ...s2, uid: s2.labelUid })),
    (s2) => ({
      level: nivel(s2.levelId),
      ring: s2.ring.map((p) => ({ x: p.x, y: p.y })),
      holes: s2.holes.map((h) => h.map((p) => ({ x: p.x, y: p.y }))),
      areaMm2: s2.areaMm2,
      perimeterMm: s2.perimeterMm
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.areaMm2 - y.areaMm2 || x.ring[0].x - y.ring[0].x || x.ring[0].y - y.ring[0].y
  );
  const indiceDaEtiquetaR = new Map(labels.map((l, i) => [l.item.uid, i]));
  const rodapes = ordenar(
    model.rodapes ?? [],
    (r) => ({
      level: nivel(r.levelId),
      pontos: r.pontos.map((p) => ({ x: p.x, y: p.y })),
      alturaMm: r.alturaMm,
      itemCode: r.itemCode,
      descricao: r.descricao,
      sugerido: r.sugerido ? true : void 0,
      etiqueta: r.spaceUid ? indiceDaEtiquetaR.get(r.spaceUid) : void 0,
      parametros: parametrosCanonicos(r.parametros)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.itemCode, y.itemCode)
  );
  const revestimentos = ordenar(
    model.revestimentos ?? [],
    (r) => ({
      level: nivel(r.levelId),
      pontos: r.pontos.map((p) => ({ x: p.x, y: p.y })),
      baseMm: r.baseMm,
      topoMm: r.topoMm,
      camadas: r.camadas.map(camadaCanonica),
      modelo: r.modelo || void 0,
      sugerido: r.sugerido ? true : void 0,
      etiqueta: r.spaceUid ? indiceDaEtiquetaR.get(r.spaceUid) : void 0,
      parametros: parametrosCanonicos(r.parametros)
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || x.baseMm - y.baseMm || cmpStr(assinaturaDasCamadas(x.camadas), assinaturaDasCamadas(y.camadas))
  );
  const indiceDaEtiqueta = new Map(labels.map((l, i) => [l.item.uid, i]));
  const indiceDaVaga = new Map(vagas.map((v, i) => [v.item.uid, i]));
  const indiceDoDeclarado = new Map(ambientesDeclarados.map((a, i) => [a.item.uid, i]));
  const acessoriosCanonicos = (lista) => {
    const out = (lista ?? []).map((a) => {
      const alvo = indiceDaVaga.has(a.uid) ? { vaga: indiceDaVaga.get(a.uid) } : indiceDaEtiqueta.has(a.uid) ? { etiqueta: indiceDaEtiqueta.get(a.uid) } : indiceDoDeclarado.has(a.uid) ? { declarado: indiceDoDeclarado.get(a.uid) } : null;
      const andar = a.levelUid !== void 0 ? model.levels.find((l) => l.uid === a.levelUid) : void 0;
      return alvo ? { ...alvo, privativa: a.afetaPrivativa, coeficiente: a.afetaCoeficiente, ...andar ? { pavimento: nivel(andar.id) } : {} } : null;
    }).filter((x) => x !== null);
    const chave = (x) => ("vaga" in x ? 0 : "etiqueta" in x ? 1 : 2) * 1e9 + (x.vaga ?? x.etiqueta ?? x.declarado ?? 0);
    out.sort((x, y) => chave(x) - chave(y) || (x.pavimento ?? -1) - (y.pavimento ?? -1));
    return out.length ? out : void 0;
  };
  const unidades = ordenar(
    model.unidades ?? [],
    (u) => ({
      numero: u.numero,
      tipologia: u.tipologia ?? void 0,
      pcd: u.pcd,
      etiquetas: u.etiquetaUids.map((uid) => indiceDaEtiqueta.get(uid)).filter((i) => i !== void 0).sort((x, y) => x - y),
      acessorios: acessoriosCanonicos(u.acessorios)
    }),
    (x, y) => cmpStr(x.numero, y.numero)
  );
  const indiceDaUnidadePorUid = new Map(unidades.map((u, i) => [u.item.uid, i]));
  for (const a of ambientesDeclarados) {
    if (a.item.unidadeUid != null && indiceDaUnidadePorUid.has(a.item.unidadeUid)) a.geom.unidade = indiceDaUnidadePorUid.get(a.item.unidadeUid);
  }
  const indiceDaUnidade = new Map(unidades.map((u, i) => [u.item.id, i]));
  for (const q of quadros) {
    if (q.item.unidadeId != null && indiceDaUnidade.has(q.item.unidadeId)) q.geom.unidade = indiceDaUnidade.get(q.item.unidadeId);
  }
  for (const t of terminais) {
    if (t.item.unidadeId != null && indiceDaUnidade.has(t.item.unidadeId)) t.geom.unidade = indiceDaUnidade.get(t.item.unidadeId);
  }
  const indiceDoTerminal = new Map(terminais.map((t, i) => [t.item.id, i]));
  for (const t of terminais) {
    if (t.item.bombaPrincipalId != null && indiceDoTerminal.has(t.item.bombaPrincipalId)) t.geom.principal = indiceDoTerminal.get(t.item.bombaPrincipalId);
    if (t.item.alvoId != null && indiceDoTerminal.has(t.item.alvoId)) t.geom.alvo = indiceDoTerminal.get(t.item.alvoId);
    if (t.item.centralAlarmeId != null && indiceDoTerminal.has(t.item.centralAlarmeId)) t.geom.central = indiceDoTerminal.get(t.item.centralAlarmeId);
    if (t.item.condensadoraId != null && indiceDoTerminal.has(t.item.condensadoraId)) t.geom.condensadora = indiceDoTerminal.get(t.item.condensadoraId);
  }
  const indiceDeParede = new Map(walls.map((w, i) => [w.item.uid, i]));
  const indiceDeEstruturaG = new Map(structures.map((s2, i) => [s2.item.uid, i]));
  const indiceDeEtiquetaG = new Map(labels.map((l, i) => [l.item.uid, i]));
  const indices = (uids, m) => uids.map((u) => m.get(u)).filter((i) => i !== void 0).sort((x, y) => x - y);
  const grupos = ordenar(
    (model.grupos ?? []).filter((g) => model.levels.some((l) => l.id === g.levelId)),
    (g) => ({
      nome: g.nome,
      level: nivel(g.levelId),
      pivo: { x: g.pivo.x, y: g.pivo.y },
      origem: { walls: indices(g.origem.walls, indiceDeParede), structures: indices(g.origem.structures, indiceDeEstruturaG), labels: indices(g.origem.labels, indiceDeEtiquetaG) },
      instancias: [...g.instancias].filter((i) => model.levels.some((l) => l.id === i.levelId)).sort((x, y) => nivel(x.levelId) - nivel(y.levelId) || x.translacao.x - y.translacao.x || x.translacao.y - y.translacao.y || x.rotacaoGraus - y.rotacaoGraus || cmpStr(x.espelho, y.espelho)).map((i) => ({ level: nivel(i.levelId), translacao: { x: i.translacao.x, y: i.translacao.y }, rotacaoGraus: i.rotacaoGraus, espelho: i.espelho }))
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pivo.x - y.pivo.x || x.pivo.y - y.pivo.y || cmpStr(x.nome, y.nome)
  );
  const instanciasOrdenadas = grupos.flatMap(
    (g) => [...g.item.instancias].filter((i) => model.levels.some((l) => l.id === i.levelId)).sort((x, y) => nivel(x.levelId) - nivel(y.levelId) || x.translacao.x - y.translacao.x || x.translacao.y - y.translacao.y || x.rotacaoGraus - y.rotacaoGraus || cmpStr(x.espelho, y.espelho))
  );
  const geometria = {
    kernel: KERNEL_VERSION,
    toleranceMm: DEFAULT_TOLERANCE_MM,
    // Área do lote na escritura. Chave de topo porque é do LOTE, não de um lado —
    // e conteúdo, não parâmetro de tela: mudá-la muda o que o desenho afirma e
    // tem que mudar o hash, pelo mesmo motivo que `labels` entra aqui.
    //
    // ⚠️ `undefined` quando não informada, e não `null` — `stableStringify` filtra
    // undefined, então a chave SOME do payload. É diferente da convenção usada
    // dentro de `boundaries` (que emite `papel: null` explícito) e a diferença é
    // deliberada: aqui a chave entraria em TODO payload do acervo, inclusive nos
    // desenhos que não têm lote nenhum, mudando a forma canônica de plantas que
    // não têm nada a ver com terreno. Sem lote informado, o payload continua
    // exatamente o que era. Na volta, ausente e `null` são a mesma coisa.
    areaEscrituraMm2: model.areaEscrituraMm2 ?? void 0,
    // Mesma regra, pela mesma razão: sem coordenada informada, o payload de
    // TODO desenho do acervo continua exatamente o que era. E os campos de
    // dentro seguem a regra também — `elevacaoM` ausente não vira `null`, senão
    // dois desenhos iguais teriam formas canônicas diferentes conforme por qual
    // caminho a georreferência foi gravada.
    georreferencia: model.georreferencia ? {
      latitude: model.georreferencia.latitude,
      longitude: model.georreferencia.longitude,
      ...model.georreferencia.elevacaoM === null || model.georreferencia.elevacaoM === void 0 ? {} : { elevacaoM: model.georreferencia.elevacaoM },
      ...model.georreferencia.rotacaoNorteDeg === null || model.georreferencia.rotacaoNorteDeg === void 0 ? {} : { rotacaoNorteDeg: model.georreferencia.rotacaoNorteDeg },
      ...model.georreferencia.projetada ? {
        projetada: {
          lesteM: model.georreferencia.projetada.lesteM,
          norteM: model.georreferencia.projetada.norteM,
          crs: model.georreferencia.projetada.crs
        }
      } : {}
    } : void 0,
    // PONTO DE ORIGEM (0.127.0): mesma regra da georreferência — ausente não muda o payload de nenhum desenho do
    // acervo, e campo de dentro ausente não vira `null`.
    origemDoProjeto: model.origemDoProjeto ? {
      ...model.origemDoProjeto.noArquivo ? {
        noArquivo: {
          xM: model.origemDoProjeto.noArquivo.xM,
          yM: model.origemDoProjeto.noArquivo.yM,
          sistema: model.origemDoProjeto.noArquivo.sistema,
          ...model.origemDoProjeto.noArquivo.crs ? { crs: model.origemDoProjeto.noArquivo.crs } : {}
        }
      } : {},
      ...model.origemDoProjeto.cotaM == null ? {} : { cotaM: model.origemDoProjeto.cotaM },
      ...model.origemDoProjeto.definidaPor ? { definidaPor: model.origemDoProjeto.definidaPor } : {}
    } : void 0,
    levels: levels.map((l) => l.geom),
    etapas: etapas.length ? etapas.map((e) => e.geom) : void 0,
    walls: walls.map((w) => w.geom),
    openings: openings.map((o) => o.geom),
    boundaries: boundaries.map((b) => b.geom),
    structures: structures.length ? structures.map((s2) => s2.geom) : void 0,
    roofs: roofs.length ? roofs.map((r) => r.geom) : void 0,
    sections: sections.length ? sections.map((c) => c.geom) : void 0,
    eixos: eixos.length ? eixos.map((e) => e.geom) : void 0,
    restricoes: restricoes.length ? restricoes.map((r) => r.geom) : void 0,
    stairs: stairs.length ? stairs.map((e) => e.geom) : void 0,
    nucleos: nucleos.length ? nucleos.map((n4) => n4.geom) : void 0,
    vagas: vagas.length ? vagas.map((v) => v.geom) : void 0,
    componentes: componentes.length ? componentes.map((c) => c.geom) : void 0,
    guardaCorpos: guardaCorpos.length ? guardaCorpos.map((g) => g.geom) : void 0,
    anotacoes: anotacoes.length ? anotacoes.map((a) => a.geom) : void 0,
    vistasDependentes: vistasDependentes.length ? vistasDependentes.map((v) => v.geom) : void 0,
    subRegioes: subRegioes.length ? subRegioes.map((s2) => s2.geom) : void 0,
    ambientesDeclarados: ambientesDeclarados.length ? ambientesDeclarados.map((a) => a.geom) : void 0,
    verticesDoTerreno: verticesDoTerreno.length ? verticesDoTerreno.map((v) => v.geom) : void 0,
    quadras: quadras.length ? quadras.map((q) => q.geom) : void 0,
    lotes: lotes.length ? lotes.map((l) => l.geom) : void 0,
    vias: vias.length ? vias.map((v) => v.geom) : void 0,
    areasPublicas: areasPublicas.length ? areasPublicas.map((a) => a.geom) : void 0,
    areasDeOperacao: areasDeOperacao.length ? areasDeOperacao.map((a) => a.geom) : void 0,
    blocos: blocos.length ? blocos.map((b) => b.geom) : void 0,
    cameras: cameras.length ? cameras.map((c) => c.geom) : void 0,
    muros: muros.length ? muros.map((m) => m.geom) : void 0,
    registrosDeLancamento: registrosDeLancamento.length ? registrosDeLancamento : void 0,
    rodapes: rodapes.length ? rodapes.map((r) => r.geom) : void 0,
    revestimentos: revestimentos.length ? revestimentos.map((r) => r.geom) : void 0,
    trechos: trechos.length ? trechos.map((t) => t.geom) : void 0,
    terminais: terminais.length ? terminais.map((t) => t.geom) : void 0,
    quadros: quadros.length ? quadros.map((q) => q.geom) : void 0,
    circuitos: circuitos.length ? circuitos.map((c) => c.geom) : void 0,
    drs: drs.length ? drs : void 0,
    labels: labels.map((l) => l.geom),
    unidades: unidades.length ? unidades.map((u) => u.geom) : void 0,
    grupos: grupos.length ? grupos.map((g) => g.geom) : void 0,
    spaces: spaces.map((s2) => s2.geom)
  };
  const identidade = {
    v: 1,
    levels: levels.map((l) => l.item.uid ?? null),
    etapas: etapas.map((e) => e.item.uid ?? null),
    walls: walls.map((w) => w.item.uid ?? null),
    openings: openings.map((o) => o.item.uid ?? null),
    boundaries: boundaries.map((b) => b.item.uid ?? null),
    structures: structures.map((s2) => s2.item.uid ?? null),
    roofs: roofs.map((r) => r.item.uid ?? null),
    sections: sections.map((c) => c.item.uid ?? null),
    eixos: eixos.map((e) => e.item.uid ?? null),
    restricoes: restricoes.map((r) => r.item.uid ?? null),
    stairs: stairs.map((e) => e.item.uid ?? null),
    nucleos: nucleos.map((n4) => n4.item.uid ?? null),
    vagas: vagas.map((v) => v.item.uid ?? null),
    componentes: componentes.map((c) => c.item.uid ?? null),
    guardaCorpos: guardaCorpos.map((g) => g.item.uid ?? null),
    anotacoes: anotacoes.map((a) => a.item.uid ?? null),
    vistasDependentes: vistasDependentes.map((v) => v.item.uid ?? null),
    subRegioes: subRegioes.map((s2) => s2.item.uid ?? null),
    ...ambientesDeclarados.length ? { ambientesDeclarados: ambientesDeclarados.map((a) => a.item.uid ?? null) } : {},
    verticesDoTerreno: verticesDoTerreno.map((v) => v.item.uid ?? null),
    quadras: quadras.map((q) => q.item.uid ?? null),
    lotes: lotes.map((l) => l.item.uid ?? null),
    vias: vias.map((v) => v.item.uid ?? null),
    areasPublicas: areasPublicas.map((a) => a.item.uid ?? null),
    ...areasDeOperacao.length ? { areasDeOperacao: areasDeOperacao.map((a) => a.item.uid ?? null) } : {},
    ...blocos.length ? { blocos: blocos.map((b) => b.item.uid ?? null) } : {},
    ...cameras.length ? { cameras: cameras.map((c) => c.item.uid ?? null) } : {},
    ...muros.length ? { muros: muros.map((m) => m.item.uid ?? null) } : {},
    rodapes: rodapes.map((r) => r.item.uid ?? null),
    ...revestimentos.length ? { revestimentos: revestimentos.map((r) => r.item.uid ?? null) } : {},
    trechos: trechos.map((t) => t.item.uid ?? null),
    terminais: terminais.map((t) => t.item.uid ?? null),
    quadros: quadros.map((q) => q.item.uid ?? null),
    circuitos: circuitos.map((c) => c.item.uid ?? null),
    labels: labels.map((l) => l.item.uid ?? null),
    unidades: unidades.map((u) => u.item.uid ?? null),
    grupos: grupos.map((g) => g.item.uid ?? null),
    instanciasDeGrupo: instanciasOrdenadas.map((i) => i.uid ?? null),
    spaces: spaces.map((s2) => s2.item.uid ?? null)
  };
  return { geometria, identidade };
}
function payloadDoHash(model) {
  return stableStringify(projetar(model).geometria);
}
function snapshotHash(model) {
  return sha256(payloadDoHash(model));
}
function hashDePayload(payload) {
  const { identity: _ignorada, ...geometria } = payload;
  return sha256(stableStringify(geometria));
}
function parseCanonicalPayload(json) {
  return JSON.parse(json);
}
function modelFromCanonicalPayload(payload) {
  const model = emptyModel();
  model.areaEscrituraMm2 = payload.areaEscrituraMm2 ?? null;
  model.georreferencia = payload.georreferencia ? {
    latitude: payload.georreferencia.latitude,
    longitude: payload.georreferencia.longitude,
    elevacaoM: payload.georreferencia.elevacaoM ?? null,
    rotacaoNorteDeg: payload.georreferencia.rotacaoNorteDeg ?? null,
    projetada: payload.georreferencia.projetada ? { ...payload.georreferencia.projetada } : null
  } : null;
  model.origemDoProjeto = payload.origemDoProjeto ? {
    noArquivo: payload.origemDoProjeto.noArquivo ? { ...payload.origemDoProjeto.noArquivo } : null,
    cotaM: payload.origemDoProjeto.cotaM ?? null,
    definidaPor: payload.origemDoProjeto.definidaPor ?? null
  } : null;
  let hashGeom = null;
  const uidDe = (familia, i, esperados) => {
    const lista = payload.identity?.[familia];
    const u = Array.isArray(lista) && lista.length === esperados ? lista[i] : null;
    if (typeof u === "string" && u) return u;
    hashGeom ??= hashDePayload(payload);
    return uidDeterministico(`${hashGeom}:${familia}:${i}`);
  };
  const levelIds = payload.levels.map((l, i) => {
    const id = nextId(model, "lvl");
    model.levels.push({
      id,
      uid: uidDe("levels", i, payload.levels.length),
      name: l.name,
      elevationMm: l.elevationMm,
      defaultHeightMm: l.defaultHeightMm
    });
    return id;
  });
  const etapasLidas = payload.etapas ?? [];
  const etapaIds = etapasLidas.map((e, i) => {
    const id = nextId(model, "etp");
    model.etapas.push({ id, uid: uidDe("etapas", i, etapasLidas.length), nome: e.nome, ordem: e.ordem });
    return id;
  });
  const refDeEtapa = (idx) => idx !== void 0 && etapaIds[idx] ? { etapaId: etapaIds[idx] } : {};
  const refDeDemolicao = (idx) => idx !== void 0 && etapaIds[idx] ? { demolidaEmEtapaId: etapaIds[idx] } : {};
  payload.levels.forEach((l, i) => {
    if (l.tipoDe !== void 0 && levelIds[l.tipoDe] && l.tipoDe !== i) model.levels[i].tipoDeId = levelIds[l.tipoDe];
    if (l.copiaInstalacoes) model.levels[i].copiaInstalacoes = true;
  });
  const wallIds = payload.walls.map((w, i) => {
    const id = nextId(model, "wal");
    model.walls.push({
      id,
      uid: uidDe("walls", i, payload.walls.length),
      levelId: levelIds[w.level],
      // CONSERTO NA LEITURA (14/12/2026): rascunho gravado antes do arredondamento do `AddWall` pode trazer ponta
      // fracionada (Importar "pela prancha"). Arredonda aqui — o invariante agora a recusa, e o estudo não abriria.
      a: { x: Math.round(w.a.x), y: Math.round(w.a.y) },
      b: { x: Math.round(w.b.x), y: Math.round(w.b.y) },
      thicknessMm: w.thicknessMm,
      heightMm: w.heightMm,
      // Ausente = `'EIXO'`, e `'EIXO'` não volta ao modelo como campo: assim o
      // modelo relido de um payload antigo é IDÊNTICO ao que o gravou, e o
      // round-trip continua fechando byte a byte.
      ...w.alinhamento && w.alinhamento !== "EIXO" ? { alinhamento: w.alinhamento } : {},
      // Mesma regra do alinhamento: ausente não volta como `false`, volta como
      // nada — é o que mantém o round-trip fechando byte a byte.
      ...w.cedeSobreposicao ? { cedeSobreposicao: true } : {},
      ...w.fase ? { fase: w.fase } : {},
      ...refDeEtapa(w.etapa),
      ...refDeDemolicao(w.demolidaEm),
      ...w.arco ? { arco: { centro: { x: w.arco.centro.x, y: w.arco.centro.y }, raioMm: w.arco.raioMm } } : {},
      ...w.cortina ? { cortina: { moduloMm: w.cortina.moduloMm, montanteMm: w.cortina.montanteMm, painel: w.cortina.painel } } : {},
      ...w.brise ? { brise: { orientacao: w.brise.orientacao, laminaMm: w.brise.laminaMm, passoMm: w.brise.passoMm, afastamentoMm: w.brise.afastamentoMm, lado: w.brise.lado } } : {},
      ...w.parametros && Object.keys(w.parametros).length > 0 ? { parametros: { ...w.parametros } } : {},
      // Idem: ausente (e `[]`, que payload nenhum deveria ter) não volta como
      // lista vazia, volta como nada — parede homogênea, que é o que um payload
      // de antes de 0.11.0 significa.
      ...w.camadas?.length ? {
        camadas: w.camadas.map(camadaDoCanonico),
        ...w.modelo ? { modelo: w.modelo } : {}
      } : {}
    });
    return id;
  });
  payload.openings.forEach((o, i) => {
    model.openings.push({
      id: nextId(model, "opn"),
      uid: uidDe("openings", i, payload.openings.length),
      wallId: wallIds[o.wall],
      kind: o.kind,
      offsetMm: o.offsetMm,
      widthMm: o.widthMm,
      heightMm: o.heightMm,
      sillMm: o.sillMm,
      // `?? true`/`?? false`: payload gravado sob kernel < 0.4.0 não tem os
      // campos. São os mesmos valores que `AddOpening` já usava como padrão
      // antes deles existirem — reabrir um snapshot antigo não pode fazer as
      // portas dele "virarem" sozinhas.
      hingeAtStart: o.hingeAtStart ?? true,
      swingReversed: o.swingReversed ?? false,
      embutida: o.embutida ?? false,
      ...o.fase ? { fase: o.fase } : {},
      ...refDeEtapa(o.etapa),
      ...refDeDemolicao(o.demolidaEm),
      ...o.esquadria ? { esquadria: { nome: o.esquadria.nome, itemCode: o.esquadria.itemCode, descricao: o.esquadria.descricao, ...o.esquadria.materiais ? { materiais: { ...o.esquadria.materiais } } : {} } } : {},
      ...o.emergencia?.length ? { emergencia: [...o.emergencia] } : {},
      ...o.vidro ? { vidro: { fatorSolar: o.vidro.fatorSolar ?? null, uWm2K: o.vidro.uWm2K ?? null, protecao: o.vidro.protecao, fatorSombreamento: o.vidro.fatorSombreamento ?? null } } : {},
      ...o.configuracao ? {
        configuracao: {
          folhas: o.configuracao.folhas.map((f) => ({ mecanismo: f.mecanismo, larguraPct: f.larguraPct, ...f.pano ? { pano: f.pano } : {} })),
          ...o.configuracao.bandeira ? { bandeira: { alturaMm: o.configuracao.bandeira.alturaMm, mecanismo: o.configuracao.bandeira.mecanismo, ...o.configuracao.bandeira.pano ? { pano: o.configuracao.bandeira.pano } : {} } } : {}
        }
      } : {},
      ...o.parametros && Object.keys(o.parametros).length > 0 ? { parametros: { ...o.parametros } } : {}
    });
  });
  payload.boundaries.forEach((b, i) => {
    model.boundaries.push({
      id: nextId(model, "bnd"),
      uid: uidDe("boundaries", i, payload.boundaries.length),
      levelId: levelIds[b.level],
      a: { x: b.a.x, y: b.a.y },
      b: { x: b.b.x, y: b.b.y },
      // Payload de antes do terreno existir não tem `kind`. `DIVISA` é o que
      // aquele desenho significava: um limite solto, que divide ambiente e não
      // participa de anel de lote nenhum. Ler como TERRENO inventaria um lote
      // que ninguém desenhou, com área e recuos saindo do nada.
      kind: b.kind ?? "DIVISA",
      papel: b.papel ?? null,
      // Payload de antes da escritura existir não tem os campos. `null` é
      // "ninguém informou" — e é o que impede o quadro de acusar divergência
      // contra uma medida que nunca foi digitada.
      medidaEscrituraMm: b.medidaEscrituraMm ?? null,
      confrontante: b.confrontante ?? null,
      ...b.tipoDeLimite != null ? { tipoDeLimite: b.tipoDeLimite } : {},
      ...b.confrontanteCns != null ? { confrontanteCns: b.confrontanteCns } : {},
      ...b.confrontanteMatricula != null ? { confrontanteMatricula: b.confrontanteMatricula } : {},
      ...b.confrontanteDocumento != null ? { confrontanteDocumento: b.confrontanteDocumento } : {},
      ...b.restricao ? { restricao: { tipo: b.restricao.tipo, faixaMm: b.restricao.faixaMm } } : {}
    });
  });
  const structures = payload.structures ?? [];
  structures.forEach((s2, i) => {
    model.structures.push({
      id: nextId(model, "str"),
      uid: uidDe("structures", i, structures.length),
      levelId: levelIds[s2.level],
      kind: s2.kind,
      pontos: s2.pontos.map((p) => ({ x: p.x, y: p.y })),
      larguraMm: s2.larguraMm,
      profundidadeMm: s2.profundidadeMm,
      alturaMm: s2.alturaMm,
      baseMm: s2.baseMm,
      circular: s2.circular,
      ...s2.camadas?.length ? { camadas: s2.camadas.map(camadaDoCanonico) } : {},
      ...s2.modelo ? { modelo: s2.modelo } : {},
      ...s2.itemCode ? { itemCode: s2.itemCode } : {},
      ...s2.descricao ? { descricao: s2.descricao } : {},
      rotacaoDeg: s2.rotacaoDeg,
      rotulo: s2.rotulo ?? null,
      ...s2.cedeSobreposicao ? { cedeSobreposicao: true } : {},
      ...s2.fase ? { fase: s2.fase } : {},
      ...refDeEtapa(s2.etapa),
      ...refDeDemolicao(s2.demolidaEm),
      ...s2.parametros && Object.keys(s2.parametros).length > 0 ? { parametros: { ...s2.parametros } } : {},
      ...s2.secaoT ? { secaoT: s2.secaoT } : {},
      ...s2.porAndar?.length ? { porAndar: s2.porAndar.map(({ level, ...a }) => ({ levelId: levelIds[level], ...a })) } : {}
    });
  });
  const roofs = payload.roofs ?? [];
  roofs.forEach((r, i) => {
    model.roofs.push({
      id: nextId(model, "agu"),
      uid: uidDe("roofs", i, roofs.length),
      levelId: levelIds[r.level],
      pontos: r.pontos.map((p) => ({ x: p.x, y: p.y })),
      beiralIndex: r.beiralIndex,
      inclinacaoPct: r.inclinacaoPct,
      baseMm: r.baseMm,
      espessuraMm: r.espessuraMm,
      ...r.camadas?.length ? { camadas: r.camadas.map(camadaDoCanonico) } : {},
      ...r.modelo ? { modelo: r.modelo } : {},
      ...r.extrusao ? { extrusao: { a: { x: r.extrusao.a.x, y: r.extrusao.a.y }, b: { x: r.extrusao.b.x, y: r.extrusao.b.y } } } : {},
      ...r.parametros && Object.keys(r.parametros).length > 0 ? { parametros: { ...r.parametros } } : {}
    });
  });
  const sections = payload.sections ?? [];
  sections.forEach((c, i) => {
    model.sections.push({
      id: nextId(model, "cor"),
      uid: uidDe("sections", i, sections.length),
      a: { x: c.a.x, y: c.a.y },
      b: { x: c.b.x, y: c.b.y },
      olharPara: c.olharPara,
      rotulo: c.rotulo
    });
  });
  const eixos = payload.eixos ?? [];
  eixos.forEach((e, i) => {
    model.eixos.push({
      id: nextId(model, "eix"),
      uid: uidDe("eixos", i, eixos.length),
      nome: e.nome,
      a: { x: e.a.x, y: e.a.y },
      b: { x: e.b.x, y: e.b.y }
    });
  });
  const restricoesLidas = payload.restricoes ?? [];
  const uidPorIndice = (familia, i) => (familia === "wall" ? model.walls[i] : familia === "structural" ? model.structures[i] : model.eixos[i])?.uid ?? null;
  restricoesLidas.forEach((r, i) => {
    const alvoUid = uidPorIndice(r.alvo.familia, r.alvo.indice);
    const refUid = r.referencia ? uidPorIndice(r.referencia.familia, r.referencia.indice) : null;
    if (!alvoUid || r.referencia && !refUid) return;
    model.restricoes.push({
      id: nextId(model, "rst"),
      uid: uidDe("restricoes", i, restricoesLidas.length),
      tipo: r.tipo,
      alvo: { familia: r.alvo.familia, uid: alvoUid },
      ...r.referencia && refUid ? { referencia: { familia: r.referencia.familia, uid: refUid } } : {},
      ...r.valorMm !== void 0 ? { valorMm: r.valorMm } : {}
    });
  });
  const stairs = payload.stairs ?? [];
  stairs.forEach((e, i) => {
    model.stairs.push({
      id: nextId(model, "esc"),
      uid: uidDe("stairs", i, stairs.length),
      levelId: levelIds[e.level],
      tipo: e.tipo,
      pontos: e.pontos.map((p) => ({ x: p.x, y: p.y })),
      larguraMm: e.larguraMm,
      alvoEspelhoMm: e.alvoEspelhoMm,
      rotulo: e.rotulo,
      ...e.parametros && Object.keys(e.parametros).length > 0 ? { parametros: { ...e.parametros } } : {},
      ...e.ate !== void 0 && levelIds[e.ate] ? { ateLevelId: levelIds[e.ate] } : {},
      ...e.protecao ? { protecao: e.protecao } : {},
      ...typeof e.desdeCotaMm === "number" ? { desdeCotaMm: e.desdeCotaMm } : {},
      ...e.veicular === true && e.tipo === "RAMPA" ? { veicular: true } : {},
      ...e.comPatamares === true ? { comPatamares: true } : {},
      ...typeof e.patamarMm === "number" ? { patamarMm: e.patamarMm } : {},
      ...typeof e.alvoBlondelMm === "number" ? { alvoBlondelMm: e.alvoBlondelMm } : {},
      ...e.modelo ? { modelo: e.modelo } : {},
      // ⚠️ Relido do JSONB, as chaves vêm na ordem do Postgres (comprimento, bytes): volta à ordem das partes.
      ...comMateriaisRelidos(e.materiais, PARTES_DA_ESCADA, "a escada", "BAD_STAIR")
    });
  });
  const vagas = payload.vagas ?? [];
  vagas.forEach((v, i) => {
    model.vagas.push({
      id: nextId(model, "vag"),
      uid: uidDe("vagas", i, vagas.length),
      levelId: levelIds[v.level],
      at: { x: v.at.x, y: v.at.y },
      larguraMm: v.larguraMm,
      comprimentoMm: v.comprimentoMm,
      rotacaoGraus: v.rotacaoGraus,
      tipo: v.tipo,
      numero: v.numero,
      ...v.sugerida ? { sugerida: true } : {},
      ...v.modelo ? { modelo: v.modelo } : {},
      ...v.parametros && Object.keys(v.parametros).length > 0 ? { parametros: { ...v.parametros } } : {}
    });
  });
  const componentes = payload.componentes ?? [];
  componentes.forEach((c, i) => {
    model.componentes.push({
      id: nextId(model, "cmp"),
      uid: uidDe("componentes", i, componentes.length),
      levelId: levelIds[c.level],
      at: { x: c.at.x, y: c.at.y },
      larguraMm: c.larguraMm,
      profundidadeMm: c.profundidadeMm,
      alturaMm: c.alturaMm,
      rotacaoGraus: c.rotacaoGraus,
      ...c.cotaMm ? { cotaMm: c.cotaMm } : {},
      tipoId: c.tipoId,
      familia: c.familia,
      rotulo: c.rotulo,
      ...c.sugerido ? { sugerido: true } : {},
      ...c.fase ? { fase: c.fase } : {},
      ...refDeEtapa(c.etapa),
      ...refDeDemolicao(c.demolidaEm),
      ...c.parametros && Object.keys(c.parametros).length > 0 ? { parametros: { ...c.parametros } } : {},
      ...c.modelo ? { modelo: c.modelo } : {},
      ...c.itemCode ? { itemCode: c.itemCode } : {},
      ...c.descricao ? { descricao: c.descricao } : {},
      ...c.ligaAoPonto ? { ligaAoPonto: c.ligaAoPonto } : {},
      ...c.ligaAoPontoEletrico ? { ligaAoPontoEletrico: c.ligaAoPontoEletrico } : {},
      ...comMateriaisRelidos(c.materiais, PARTES_DO_COMPONENTE[c.tipoId] ?? [], "o componente", "BAD_COMPONENT"),
      ...typeof c.aguaQuente === "boolean" ? { aguaQuente: c.aguaQuente } : {}
    });
  });
  componentes.forEach((c, i) => {
    if (c.pai === void 0 || c.pai === i) return;
    const pai = model.componentes[c.pai];
    if (pai) model.componentes[i].paiUid = pai.uid;
  });
  const guardaCorpos = payload.guardaCorpos ?? [];
  guardaCorpos.forEach((g, i) => {
    model.guardaCorpos.push({
      id: nextId(model, "grc"),
      uid: uidDe("guardaCorpos", i, guardaCorpos.length),
      levelId: levelIds[g.level],
      pontos: g.pontos.map((p) => ({ x: p.x, y: p.y })),
      alturaMm: g.alturaMm,
      tipo: g.tipo,
      material: g.material,
      itemCode: g.itemCode,
      descricao: g.descricao,
      rotulo: g.rotulo,
      ...g.sugerido ? { sugerido: true } : {},
      ...g.espessuraMm !== void 0 ? { espessuraMm: g.espessuraMm } : {},
      ...g.pecas?.length ? { pecas: normalizarPecasDoGuardaCorpo(g.pecas, `guardaCorpos[${i}]`) } : {},
      ...g.modelo ? { modelo: g.modelo } : {},
      ...g.parametros && Object.keys(g.parametros).length > 0 ? { parametros: { ...g.parametros } } : {}
    });
  });
  const subRegioes = payload.subRegioes ?? [];
  subRegioes.forEach((s2, i) => {
    if (!levelIds[s2.level]) return;
    model.subRegioes.push({
      id: nextId(model, "sub"),
      uid: uidDe("subRegioes", i, subRegioes.length),
      levelId: levelIds[s2.level],
      material: s2.material,
      pontos: s2.pontos.map((p) => ({ x: p.x, y: p.y })),
      nome: s2.nome,
      ...s2.parametros && Object.keys(s2.parametros).length > 0 ? { parametros: { ...s2.parametros } } : {}
    });
  });
  const verticesPayload = payload.verticesDoTerreno ?? [];
  verticesPayload.forEach((v, i) => {
    model.verticesDoTerreno.push({
      uid: uidDe("verticesDoTerreno", i, verticesPayload.length),
      ponto: { x: v.ponto.x, y: v.ponto.y },
      nome: v.nome,
      ...v.tipo != null ? { tipo: v.tipo } : {},
      ...v.sigmaMm != null ? { sigmaMm: v.sigmaMm } : {},
      ...v.metodo != null ? { metodo: v.metodo } : {},
      ...v.sigmaEMm != null ? { sigmaEMm: v.sigmaEMm } : {},
      ...v.sigmaNMm != null ? { sigmaNMm: v.sigmaNMm } : {},
      ...v.sigmaHMm != null ? { sigmaHMm: v.sigmaHMm } : {},
      ...v.altitudeM != null ? { altitudeM: v.altitudeM } : {},
      ...v.cotaM != null ? { cotaM: v.cotaM } : {}
    });
  });
  const quadrasPayload = payload.quadras ?? [];
  const idsDeQuadra = [];
  quadrasPayload.forEach((q, i) => {
    if (!levelIds[q.level]) return;
    const id = nextId(model, "qdr");
    idsDeQuadra[i] = id;
    model.quadras.push({
      id,
      uid: uidDe("quadras", i, quadrasPayload.length),
      levelId: levelIds[q.level],
      nome: q.nome,
      pontos: q.pontos.map((p) => ({ x: p.x, y: p.y })),
      ...q.parametros && Object.keys(q.parametros).length > 0 ? { parametros: { ...q.parametros } } : {}
    });
  });
  const lotesPayload = payload.lotes ?? [];
  lotesPayload.forEach((l, i) => {
    if (!levelIds[l.level]) return;
    const quadraId = l.quadra != null && idsDeQuadra[l.quadra] ? idsDeQuadra[l.quadra] : null;
    model.lotes.push({
      id: nextId(model, "lot"),
      uid: uidDe("lotes", i, lotesPayload.length),
      levelId: levelIds[l.level],
      quadraId,
      numero: l.numero,
      pontos: l.pontos.map((p) => ({ x: p.x, y: p.y })),
      testadaIndex: l.testadaIndex,
      tipo: l.tipo,
      ...l.parametros && Object.keys(l.parametros).length > 0 ? { parametros: { ...l.parametros } } : {}
    });
  });
  const viasPayload = payload.vias ?? [];
  viasPayload.forEach((v, i) => {
    if (!levelIds[v.level]) return;
    model.vias.push({
      id: nextId(model, "via"),
      uid: uidDe("vias", i, viasPayload.length),
      levelId: levelIds[v.level],
      nome: v.nome,
      eixo: v.eixo.map((p) => ({ x: p.x, y: p.y })),
      larguraMm: v.larguraMm,
      calcadaMm: v.calcadaMm,
      ...v.parametros && Object.keys(v.parametros).length > 0 ? { parametros: { ...v.parametros } } : {}
    });
  });
  const areasPayload = payload.areasPublicas ?? [];
  areasPayload.forEach((a, i) => {
    if (!levelIds[a.level]) return;
    model.areasPublicas.push({
      id: nextId(model, "apb"),
      uid: uidDe("areasPublicas", i, areasPayload.length),
      levelId: levelIds[a.level],
      tipo: a.tipo,
      nome: a.nome,
      pontos: a.pontos.map((p) => ({ x: p.x, y: p.y })),
      ...a.parametros && Object.keys(a.parametros).length > 0 ? { parametros: { ...a.parametros } } : {}
    });
  });
  const operacaoPayload = payload.areasDeOperacao ?? [];
  operacaoPayload.forEach((a, i) => {
    if (!levelIds[a.level]) return;
    (model.areasDeOperacao ??= []).push({
      id: nextId(model, "aop"),
      uid: uidDe("areasDeOperacao", i, operacaoPayload.length),
      levelId: levelIds[a.level],
      pontos: a.pontos.map((p) => ({ x: p.x, y: p.y })),
      ...a.risco !== void 0 ? { risco: a.risco } : {},
      ...a.nome !== void 0 ? { nome: a.nome } : {},
      ...a.parametros && Object.keys(a.parametros).length > 0 ? { parametros: { ...a.parametros } } : {}
    });
  });
  const blocosPayload = payload.blocos ?? [];
  blocosPayload.forEach((b, i) => {
    if (!levelIds[b.level]) return;
    (model.blocos ??= []).push({
      id: nextId(model, "blc"),
      uid: uidDe("blocos", i, blocosPayload.length),
      levelId: levelIds[b.level],
      nome: b.nome,
      pontos: b.pontos.map((p) => ({ x: p.x, y: p.y })),
      cotaBaseMm: b.cotaBaseMm,
      pavimentos: b.pavimentos,
      peDireitoMm: b.peDireitoMm,
      uso: b.uso,
      ...b.parametros && Object.keys(b.parametros).length > 0 ? { parametros: { ...b.parametros } } : {}
    });
  });
  const camerasPayload = payload.cameras ?? [];
  camerasPayload.forEach((c, i) => {
    if (!levelIds[c.level]) return;
    (model.cameras ??= []).push({
      id: nextId(model, "cam"),
      uid: uidDe("cameras", i, camerasPayload.length),
      levelId: levelIds[c.level],
      posicao: { x: c.posicao.x, y: c.posicao.y },
      alvo: { x: c.alvo.x, y: c.alvo.y },
      alturaOlhoMm: c.alturaOlhoMm,
      focalMm: c.focalMm,
      nome: c.nome
    });
  });
  const murosPayload = payload.muros ?? [];
  murosPayload.forEach((m, i) => {
    if (!levelIds[m.level]) return;
    (model.muros ??= []).push({
      id: nextId(model, "mur"),
      uid: uidDe("muros", i, murosPayload.length),
      levelId: levelIds[m.level],
      tipo: m.tipo,
      pontos: m.pontos.map((p) => ({ x: p.x, y: p.y })),
      alturaMm: m.alturaMm,
      espessuraMm: m.espessuraMm,
      ...typeof m.alturaDaMuretaMm === "number" ? { alturaDaMuretaMm: m.alturaDaMuretaMm } : {},
      ...Array.isArray(m.cotasDaBaseMm) ? { cotasDaBaseMm: [...m.cotasDaBaseMm] } : {},
      portoes: (m.portoes ?? []).map((g) => ({ tipo: g.tipo, offsetMm: g.offsetMm, larguraMm: g.larguraMm })),
      rotulo: m.rotulo ?? null,
      ...m.modelo ? { modelo: m.modelo } : {},
      ...m.parametros && Object.keys(m.parametros).length > 0 ? { parametros: { ...m.parametros } } : {}
    });
  });
  const vistasDependentes = payload.vistasDependentes ?? [];
  vistasDependentes.forEach((v, i) => {
    if (!levelIds[v.level]) return;
    model.vistasDependentes.push({
      id: nextId(model, "vdp"),
      uid: uidDe("vistasDependentes", i, vistasDependentes.length),
      levelId: levelIds[v.level],
      nome: v.nome,
      recorte: { minX: v.recorte.minX, minY: v.recorte.minY, maxX: v.recorte.maxX, maxY: v.recorte.maxY },
      denominador: v.denominador
    });
  });
  const anotacoes = payload.anotacoes ?? [];
  anotacoes.forEach((a, i) => {
    let vista = null;
    if (a.vista.tipo === "PLANTA") vista = levelIds[a.vista.level] ? { tipo: "PLANTA", levelId: levelIds[a.vista.level] } : null;
    else if (a.vista.tipo === "CORTE") vista = model.sections[a.vista.corte] ? { tipo: "CORTE", corteId: model.sections[a.vista.corte].id } : null;
    else vista = { tipo: "ELEVACAO", direcao: a.vista.direcao };
    if (!vista) return;
    model.anotacoes.push({
      id: nextId(model, "ant"),
      uid: uidDe("anotacoes", i, anotacoes.length),
      vista,
      tipo: a.tipo,
      pontos: a.pontos.map((p) => ({ x: p.x, y: p.y })),
      texto: a.texto,
      alturaMm: a.alturaMm,
      traco: a.traco,
      hachura: a.hachura,
      rotacaoGraus: a.rotacaoGraus,
      cor: a.cor,
      ...a.revisao ? { revisao: { numero: a.revisao.numero, data: a.revisao.data } } : {},
      // F7 (0.97.0)
      ...a.material ? { material: { padrao: a.material.padrao, escalaPct: a.material.escalaPct, rotacaoGraus: a.material.rotacaoGraus } } : {},
      ...a.fundo ? { fundo: a.fundo } : {},
      ...a.tracejadoMm ? { tracejadoMm: [a.tracejadoMm[0], a.tracejadoMm[1]] } : {},
      ...a.plano ? { plano: a.plano } : {},
      ...a.ordem !== void 0 && a.ordem !== null ? { ordem: a.ordem } : {},
      ...a.parametros && Object.keys(a.parametros).length > 0 ? { parametros: { ...a.parametros } } : {}
    });
  });
  const nucleos = payload.nucleos ?? [];
  nucleos.forEach((n4, i) => {
    model.nucleos.push({
      id: nextId(model, "nuc"),
      uid: uidDe("nucleos", i, nucleos.length),
      levelId: levelIds[n4.level],
      ...n4.ate !== void 0 && levelIds[n4.ate] ? { ateLevelId: levelIds[n4.ate] } : {},
      tipo: n4.tipo,
      ring: n4.ring.map((p) => ({ x: p.x, y: p.y })),
      rotulo: n4.rotulo,
      ...n4.disciplina ? { disciplina: n4.disciplina } : {},
      ...n4.pocoMm !== void 0 ? { pocoMm: n4.pocoMm } : {},
      ...n4.casaDeMaquinasMm !== void 0 ? { casaDeMaquinasMm: n4.casaDeMaquinasMm } : {},
      ...n4.capacidade !== void 0 ? { capacidade: n4.capacidade } : {},
      ...n4.parametros && Object.keys(n4.parametros).length > 0 ? { parametros: { ...n4.parametros } } : {}
    });
  });
  const quadros = payload.quadros ?? [];
  const idsDeQuadro = [];
  quadros.forEach((q, i) => {
    const id = nextId(model, "qdr");
    idsDeQuadro.push(id);
    model.quadros.push({
      id,
      uid: uidDe("quadros", i, quadros.length),
      levelId: levelIds[q.level],
      nome: q.nome,
      at: { x: q.at.x, y: q.at.y },
      cotaMm: q.cotaMm,
      // `?? null` na volta: ausente e nulo são a mesma coisa — "use o padrão".
      larguraMm: q.larguraMm ?? null,
      alturaMm: q.alturaMm ?? null,
      profundidadeMm: q.profundidadeMm ?? null,
      rotacaoGraus: q.rotacaoGraus ?? null,
      ligacao: q.ligacao ?? null,
      tensaoV: q.tensaoV ?? null,
      alimentadorM: q.alimentadorM ?? null,
      icnKa: q.icnKa ?? null,
      tipo: q.tipo ?? null,
      dps: q.dps ? { classe: q.dps.classe, upKv: q.dps.upKv ?? null, inKa: q.dps.inKa ?? null, disjuntorDesconexaoA: q.dps.disjuntorDesconexaoA ?? null } : null,
      ...q.parametros && Object.keys(q.parametros).length > 0 ? { parametros: { ...q.parametros } } : {}
    });
  });
  quadros.forEach((q, i) => {
    if (q.pai == null) return;
    const filho = model.quadros.find((x) => x.id === idsDeQuadro[i]);
    const paiId = idsDeQuadro[q.pai];
    if (filho && paiId && paiId !== filho.id) filho.quadroPaiId = paiId;
  });
  const circuitos = payload.circuitos ?? [];
  const idsDeCircuito = [];
  circuitos.forEach((c, i) => {
    const id = nextId(model, "cir");
    idsDeCircuito.push(id);
    model.circuitos.push({
      id,
      uid: uidDe("circuitos", i, circuitos.length),
      quadroId: idsDeQuadro[c.quadro],
      nome: c.nome,
      tipo: c.tipo,
      tensaoV: c.tensaoV,
      disjuntorA: c.disjuntorA,
      secaoMm2: c.secaoMm2,
      secaoNeutroMm2: c.secaoNeutroMm2 ?? null,
      secaoPeMm2: c.secaoPeMm2 ?? null,
      ligacao: c.ligacao ?? null,
      protecaoDR: c.protecaoDR ?? null,
      fase: c.fase ?? null,
      curva: c.curva ?? null,
      reserva: c.reserva ?? null
    });
  });
  for (const d of payload.drs ?? []) {
    const q = model.quadros.find((x) => x.id === idsDeQuadro[d.quadro]);
    if (!q) continue;
    q.drs = [
      ...q.drs ?? [],
      {
        id: nextId(model, "dif"),
        inA: d.inA ?? null,
        idnMa: d.idnMa,
        polos: d.polos ?? null,
        geral: d.geral,
        circuitoIds: d.circuitos.map((i) => idsDeCircuito[i]).filter((x) => !!x)
      }
    ];
  }
  const trechos = payload.trechos ?? [];
  trechos.forEach((t, i) => {
    model.trechos.push({
      id: nextId(model, "trc"),
      uid: uidDe("trechos", i, trechos.length),
      levelId: levelIds[t.level],
      disciplina: t.disciplina,
      a: { x: t.a.x, y: t.a.y },
      b: { x: t.b.x, y: t.b.y },
      cotaAMm: t.cotaAMm,
      cotaBMm: t.cotaBMm,
      bitolaMm: t.bitolaMm,
      itemCode: t.itemCode,
      rotulo: t.rotulo,
      // `circuitos` (0.31) ou o `circuito` escalar antigo como lista de um.
      circuitoIds: t.circuitos && t.circuitos.length > 0 ? t.circuitos.map((k2) => idsDeCircuito[k2]) : t.circuito != null ? [idsDeCircuito[t.circuito]] : null,
      condutores: t.condutores ?? null,
      material: t.material ?? null,
      ...t.secaoCalha ? { secaoCalha: t.secaoCalha, alturaCalhaMm: t.alturaCalhaMm ?? null } : {},
      ...t.bitolaSuccaoMm != null ? { bitolaSuccaoMm: t.bitolaSuccaoMm } : {},
      ...t.isolamentoMm != null ? { isolamentoMm: t.isolamentoMm } : {},
      ...t.alturaDutoMm != null ? { alturaDutoMm: t.alturaDutoMm } : {},
      sugerido: t.sugerido ? true : null,
      ...t.parametros && Object.keys(t.parametros).length > 0 ? { parametros: { ...t.parametros } } : {}
    });
  });
  const terminais = payload.terminais ?? [];
  terminais.forEach((t, i) => {
    model.terminais.push({
      id: nextId(model, "trm"),
      uid: uidDe("terminais", i, terminais.length),
      levelId: levelIds[t.level],
      disciplina: t.disciplina,
      tipo: t.tipo,
      at: { x: t.at.x, y: t.at.y },
      cotaMm: t.cotaMm,
      itemCode: t.itemCode,
      rotulo: t.rotulo,
      // Ausente e `null` são a mesma coisa na volta — ver a projeção.
      circuitoId: t.circuito != null ? idsDeCircuito[t.circuito] : null,
      quadroId: t.quadro != null ? idsDeQuadro[t.quadro] ?? null : null,
      potenciaW: t.potenciaW ?? null,
      tipoEletrico: t.tipoEletrico ?? null,
      comando: t.comando ?? null,
      comandoGlobal: t.comandoGlobal ? true : null,
      sugerida: t.sugerida ? true : null,
      interruptor: t.interruptor ?? null,
      tipoHidraulico: t.tipoHidraulico ?? null,
      volumeL: t.volumeL ?? null,
      papelReservatorio: t.papelReservatorio ?? null,
      formaReservatorio: t.formaReservatorio ?? null,
      fatorK: t.fatorK ?? null,
      posicaoSprinkler: t.posicaoSprinkler ?? null,
      agenteExtintor: t.agenteExtintor ?? null,
      cargaExtintorKg: t.cargaExtintorKg ?? null,
      capacidadeExtintora: t.capacidadeExtintora ?? null,
      codigoPlaca: t.codigoPlaca ?? null,
      autonomiaMin: t.autonomiaMin ?? null,
      capacidadeBtuH: t.capacidadeBtuH ?? null,
      vazaoM3h: t.vazaoM3h ?? null,
      volumeRtiL: t.volumeRtiL ?? null,
      curvaBomba: t.curvaBomba ? t.curvaBomba.map(([q, h]) => ({ vazaoLmin: q, alturaMm: h })) : null,
      npshrMm: t.npshrMm ?? null,
      larguraMm: t.larguraMm ?? null,
      alturaMm: t.alturaMm ?? null,
      profundidadeMm: t.profundidadeMm ?? null,
      rotacaoGraus: t.rotacaoGraus ?? null,
      ...t.parametros && Object.keys(t.parametros).length > 0 ? { parametros: { ...t.parametros } } : {}
    });
  });
  const labels = payload.labels ?? [];
  labels.forEach((l, i) => {
    model.labels.push({
      id: nextId(model, "lbl"),
      uid: uidDe("labels", i, labels.length),
      levelId: levelIds[l.level],
      at: { x: l.at.x, y: l.at.y },
      name: l.name,
      tipoDeAmbiente: l.tipoDeAmbiente ?? null,
      ...l.uso ? { uso: l.uso } : {},
      ...l.usoDoCatalogo ? { usoDoCatalogo: l.usoDoCatalogo } : {},
      ...l.departamento ? { departamento: l.departamento } : {},
      ...l.nbr12721 ? { nbr12721: nbr12721DoCanonico(l.nbr12721) } : {},
      ...l.semPiso === true ? { semPiso: true } : {},
      ...l.paredesInteiras === true ? { paredesInteiras: true } : {},
      ...l.acabamentos ? {
        acabamentos: {
          ...l.acabamentos.piso ? { piso: l.acabamentos.piso.map(camadaDoCanonico) } : {},
          ...l.acabamentos.forro ? { forro: { camadas: l.acabamentos.forro.camadas.map(camadaDoCanonico), rebaixoMm: l.acabamentos.forro.rebaixoMm } } : {},
          ...l.acabamentos.rodape !== void 0 ? { rodape: l.acabamentos.rodape === null ? null : { alturaMm: l.acabamentos.rodape.alturaMm, itemCode: l.acabamentos.rodape.itemCode, descricao: l.acabamentos.rodape.descricao } } : {},
          ...l.acabamentos.modeloDoPiso ? { modeloDoPiso: l.acabamentos.modeloDoPiso } : {},
          ...l.acabamentos.modeloDoForro ? { modeloDoForro: l.acabamentos.modeloDoForro } : {},
          ...l.acabamentos.parede ? {
            parede: {
              camadas: l.acabamentos.parede.camadas.map(camadaDoCanonico),
              baseMm: l.acabamentos.parede.baseMm,
              topoMm: l.acabamentos.parede.topoMm ?? null,
              ...l.acabamentos.parede.modelo ? { modelo: l.acabamentos.parede.modelo } : {}
            }
          } : {}
        }
      } : {}
    });
  });
  const rodapes = payload.rodapes ?? [];
  rodapes.forEach((r, i) => {
    if (!levelIds[r.level]) return;
    const etiqueta = r.etiqueta !== void 0 ? model.labels[r.etiqueta] : void 0;
    model.rodapes.push({
      id: nextId(model, "rod"),
      uid: uidDe("rodapes", i, rodapes.length),
      levelId: levelIds[r.level],
      pontos: r.pontos.map((p) => ({ x: p.x, y: p.y })),
      alturaMm: r.alturaMm,
      itemCode: r.itemCode,
      descricao: r.descricao,
      ...r.sugerido ? { sugerido: true } : {},
      ...etiqueta ? { spaceUid: etiqueta.uid } : {},
      ...r.parametros && Object.keys(r.parametros).length > 0 ? { parametros: { ...r.parametros } } : {}
    });
  });
  const revestimentosLidos = payload.revestimentos ?? [];
  revestimentosLidos.forEach((r, i) => {
    if (!levelIds[r.level]) return;
    const etiqueta = r.etiqueta !== void 0 ? model.labels[r.etiqueta] : void 0;
    model.revestimentos.push({
      id: nextId(model, "rev"),
      uid: uidDe("revestimentos", i, revestimentosLidos.length),
      levelId: levelIds[r.level],
      pontos: r.pontos.map((p) => ({ x: p.x, y: p.y })),
      baseMm: r.baseMm,
      topoMm: r.topoMm ?? null,
      camadas: r.camadas.map(camadaDoCanonico),
      ...r.modelo ? { modelo: r.modelo } : {},
      ...r.sugerido ? { sugerido: true } : {},
      ...etiqueta ? { spaceUid: etiqueta.uid } : {},
      ...r.parametros && Object.keys(r.parametros).length > 0 ? { parametros: { ...r.parametros } } : {}
    });
  });
  const declaradosLidos = payload.ambientesDeclarados ?? [];
  const idsDeDeclarado = declaradosLidos.map((a, i) => {
    if (!levelIds[a.level]) return null;
    const id = nextId(model, "dcl");
    const c = nbr12721DoCanonico(a.nbr12721);
    model.ambientesDeclarados.push({
      id,
      uid: uidDe("ambientesDeclarados", i, declaradosLidos.length),
      levelId: levelIds[a.level],
      nome: a.nome,
      areaMm2: a.areaMm2,
      ...c ? { nbr12721: c } : {}
    });
    return id;
  });
  const unidadesLidas = payload.unidades ?? [];
  unidadesLidas.forEach((u, i) => {
    const acessorios = (u.acessorios ?? []).map((a) => {
      const r = a;
      const uid = r.vaga !== void 0 ? model.vagas[r.vaga]?.uid : r.etiqueta !== void 0 ? model.labels[r.etiqueta]?.uid : r.declarado !== void 0 ? model.ambientesDeclarados.find((x) => x.id === idsDeDeclarado[r.declarado])?.uid : void 0;
      const andar = r.pavimento !== void 0 ? model.levels.find((l) => l.id === levelIds[r.pavimento]) : void 0;
      return uid ? { uid, afetaPrivativa: r.privativa !== false, afetaCoeficiente: r.coeficiente !== false, ...andar ? { levelUid: andar.uid } : {} } : null;
    }).filter((x) => x !== null);
    model.unidades.push({
      id: nextId(model, "und"),
      uid: uidDe("unidades", i, unidadesLidas.length),
      numero: u.numero,
      tipologia: u.tipologia ?? null,
      pcd: u.pcd,
      etiquetaUids: u.etiquetas.map((k2) => model.labels[k2]?.uid).filter((x) => typeof x === "string"),
      ...acessorios.length ? { acessorios } : {}
    });
  });
  declaradosLidos.forEach((a, i) => {
    if (a.unidade == null || !idsDeDeclarado[i]) return;
    const alvo = model.ambientesDeclarados.find((x) => x.id === idsDeDeclarado[i]);
    const u = model.unidades[a.unidade];
    if (alvo && u) alvo.unidadeUid = u.uid;
  });
  quadros.forEach((q, i) => {
    if (q.unidade == null) return;
    const alvo = model.quadros.find((x) => x.id === idsDeQuadro[i]);
    const u = model.unidades[q.unidade];
    if (alvo && u) alvo.unidadeId = u.id;
  });
  (payload.terminais ?? []).forEach((t, i) => {
    if (t.unidade == null) return;
    const alvo = model.terminais[i];
    const u = model.unidades[t.unidade];
    if (alvo && u) alvo.unidadeId = u.id;
    if (alvo && u && t.nivelDaUnidade != null && levelIds[t.nivelDaUnidade]) alvo.unidadeLevelId = levelIds[t.nivelDaUnidade];
  });
  (payload.terminais ?? []).forEach((t, i) => {
    if (t.principal == null) return;
    const alvo = model.terminais[i];
    const p = model.terminais[t.principal];
    if (alvo && p && p.id !== alvo.id) alvo.bombaPrincipalId = p.id;
  });
  (payload.terminais ?? []).forEach((t, i) => {
    if (t.central == null) return;
    const d = model.terminais[i];
    const c = model.terminais[t.central];
    if (d && c && c.id !== d.id) d.centralAlarmeId = c.id;
  });
  (payload.terminais ?? []).forEach((t, i) => {
    if (t.condensadora == null) return;
    const e = model.terminais[i];
    const c = model.terminais[t.condensadora];
    if (e && c && c.id !== e.id) e.condensadoraId = c.id;
  });
  (payload.terminais ?? []).forEach((t, i) => {
    if (t.alvo == null) return;
    const placa = model.terminais[i];
    const e = model.terminais[t.alvo];
    if (placa && e && e.id !== placa.id) placa.alvoId = e.id;
  });
  const gruposLidos = payload.grupos ?? [];
  let k = 0;
  const totalDeInstancias = gruposLidos.reduce((s2, g) => s2 + g.instancias.length, 0);
  gruposLidos.forEach((g, i) => {
    const uidsDe = (idx, lista) => idx.map((j) => lista[j]?.uid).filter((x) => typeof x === "string");
    model.grupos.push({
      id: nextId(model, "grp"),
      uid: uidDe("grupos", i, gruposLidos.length),
      nome: g.nome,
      levelId: levelIds[g.level],
      pivo: { x: g.pivo.x, y: g.pivo.y },
      origem: { walls: uidsDe(g.origem.walls, model.walls), structures: uidsDe(g.origem.structures, model.structures), labels: uidsDe(g.origem.labels, model.labels) },
      instancias: g.instancias.map((inst) => ({
        uid: uidDe("instanciasDeGrupo", k++, totalDeInstancias),
        levelId: levelIds[inst.level],
        translacao: { x: inst.translacao.x, y: inst.translacao.y },
        rotacaoGraus: inst.rotacaoGraus,
        espelho: inst.espelho
      }))
    });
  });
  for (const r of Array.isArray(payload.registrosDeLancamento) ? payload.registrosDeLancamento : []) {
    if (!r || !ehMotorDeLancamento(r.motor) || problemaDasEscolhas(r.escolhas) !== null) continue;
    let alvoId = null;
    if (typeof r.quadro === "number") {
      if (!idsDeQuadro[r.quadro]) continue;
      alvoId = idsDeQuadro[r.quadro];
    } else if (typeof r.level === "number") {
      if (!levelIds[r.level]) continue;
      alvoId = levelIds[r.level];
    }
    if ((model.registrosDeLancamento ?? []).some((x) => x.motor === r.motor && x.alvoId === alvoId)) continue;
    const escolhas = {};
    for (const [k2, v] of Object.entries(r.escolhas)) if (v !== void 0) escolhas[k2] = v;
    (model.registrosDeLancamento ??= []).push({ motor: r.motor, alvoId, escolhas });
  }
  return recomputeSpaces(model);
}

// utils/blueprintKernel/secaoT.ts
function secaoTValida(s2) {
  const t = s2.secaoT;
  if (!t) return null;
  if (!(t.mesaAlturaMm > 0) || !(t.almaLarguraMm > 0)) return null;
  if (t.mesaAlturaMm >= s2.alturaMm) return null;
  if (t.almaLarguraMm >= s2.larguraMm) return null;
  return t;
}
function areaDaSecaoT(larguraMm, alturaMm, t) {
  return larguraMm * t.mesaAlturaMm + t.almaLarguraMm * (alturaMm - t.mesaAlturaMm);
}
function perimetroDeFormaDaSecaoT(larguraMm, alturaMm, t) {
  const abas = larguraMm - t.almaLarguraMm;
  return 2 * t.mesaAlturaMm + // os dois lados da mesa
  abas + // as faces de baixo das abas
  2 * (alturaMm - t.mesaAlturaMm) + // os dois lados da alma
  t.almaLarguraMm;
}
function contornoDaSecaoT(larguraMm, alturaMm, t) {
  const meiaL = larguraMm / 2;
  const meiaA = t.almaLarguraMm / 2;
  const base = -alturaMm / 2;
  const topo = alturaMm / 2;
  const sobMesa = topo - t.mesaAlturaMm;
  return [
    { x: -meiaA, y: base },
    { x: meiaA, y: base },
    { x: meiaA, y: sobMesa },
    { x: meiaL, y: sobMesa },
    { x: meiaL, y: topo },
    { x: -meiaL, y: topo },
    { x: -meiaL, y: sobMesa },
    { x: -meiaA, y: sobMesa }
  ];
}

// utils/blueprintKernel/nucleo.ts
function furosDoNucleo(model) {
  const lajes = (model.structures ?? []).filter((s2) => s2.kind === "LAJE");
  if (lajes.length === 0) return [];
  const cotaDoNivel = (levelId) => model.levels.find((l) => l.id === levelId)?.elevationMm ?? null;
  const saida = [];
  for (const n4 of model.nucleos ?? []) {
    const pavimentos = pavimentosDoNucleo(model, n4);
    if (pavimentos.length === 0) continue;
    const partida = pavimentos[0].elevationMm;
    const topoDoUltimo = pavimentos[pavimentos.length - 1];
    const chegada = topoDoUltimo.elevationMm + topoDoUltimo.defaultHeightMm;
    for (const laje of lajes) {
      const base = cotaDoNivel(laje.levelId);
      if (base === null) continue;
      const cotaDaLaje = base + laje.baseMm;
      if (cotaDaLaje <= partida || cotaDaLaje > chegada) continue;
      const contorno = recorteComum(n4.ring, contornoEmPlanta(laje));
      if (contorno.length < 3) continue;
      const areaMm2 = Math.round(Math.abs(polygonArea(contorno)));
      if (areaMm2 <= 0) continue;
      saida.push({ nucleoId: n4.id, structuralId: laje.id, areaMm2, contorno });
    }
  }
  return saida;
}

// utils/blueprintKernel/ambienteSemPiso.ts
var FAIXA_DO_PISO_SEM_PAVIMENTO_ABAIXO_MM = 1e3;
function furosDosAmbientesSemPiso(model) {
  const lajes = (model.structures ?? []).filter((s2) => s2.kind === "LAJE");
  if (lajes.length === 0) return [];
  const vazias = new Set((model.labels ?? []).filter((l) => l.semPiso).map((l) => l.uid));
  if (vazias.size === 0) return [];
  const cotaDoNivel = new Map(model.levels.map((l) => [l.id, l.elevationMm]));
  const cotas = [...new Set(model.levels.map((l) => l.elevationMm))].sort((a, b) => a - b);
  const saida = [];
  for (const s2 of model.spaces) {
    if (!s2.labelUid || !vazias.has(s2.labelUid) || s2.ring.length < 3) continue;
    const cota = cotaDoNivel.get(s2.levelId);
    if (cota === void 0) continue;
    const abaixo = cotas.filter((c) => c < cota).pop();
    const desde = abaixo ?? cota - FAIXA_DO_PISO_SEM_PAVIMENTO_ABAIXO_MM;
    for (const laje of lajes) {
      const base = cotaDoNivel.get(laje.levelId);
      if (base === void 0) continue;
      const cotaDaLaje = base + laje.baseMm;
      if (cotaDaLaje <= desde || cotaDaLaje > cota) continue;
      const contorno = recorteComum(s2.ring, contornoEmPlanta(laje));
      if (contorno.length < 3) continue;
      const areaMm2 = Math.round(Math.abs(polygonArea(contorno)));
      if (areaMm2 <= 0) continue;
      saida.push({ spaceId: s2.id, structuralId: laje.id, areaMm2, contorno });
    }
  }
  return saida;
}

// utils/blueprintKernel/grafoDeRede.ts
function pegadasDosPavimentos(model) {
  const p = /* @__PURE__ */ new Map();
  for (const w of model.walls) {
    const r = p.get(w.levelId) ?? { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    p.set(w.levelId, { x0: Math.min(r.x0, w.a.x, w.b.x), y0: Math.min(r.y0, w.a.y, w.b.y), x1: Math.max(r.x1, w.a.x, w.b.x), y1: Math.max(r.y1, w.a.y, w.b.y) });
  }
  return p;
}
var TOLERANCIA_DA_PEGADA_MM = 100;
function descerPelaCota(niveis, pegadas) {
  const ordenados = [...niveis].sort((a, b) => a.elevationMm - b.elevationMm);
  const abaixoDe = /* @__PURE__ */ new Map();
  const acimaDe = /* @__PURE__ */ new Map();
  const porId = new Map(ordenados.map((l) => [l.id, l]));
  const vizinhosDeBaixo = /* @__PURE__ */ new Map();
  const vizinhosDeCima = /* @__PURE__ */ new Map();
  ordenados.forEach((l) => {
    let abaixo = null;
    for (const x of ordenados) if (x.elevationMm < l.elevationMm) abaixo = x;
    abaixoDe.set(l.id, abaixo);
    acimaDe.set(l.id, ordenados.find((x) => x.elevationMm > l.elevationMm) ?? null);
    vizinhosDeBaixo.set(l.id, ordenados.filter((x) => x.elevationMm < l.elevationMm && x.elevationMm + x.defaultHeightMm >= l.elevationMm));
    vizinhosDeCima.set(l.id, ordenados.filter((x) => x.elevationMm > l.elevationMm && x.elevationMm <= l.elevationMm + l.defaultHeightMm));
  });
  const contem = (id, x, y) => {
    const r = pegadas?.get(id);
    return !!r && x >= r.x0 - TOLERANCIA_DA_PEGADA_MM && x <= r.x1 + TOLERANCIA_DA_PEGADA_MM && y >= r.y0 - TOLERANCIA_DA_PEGADA_MM && y <= r.y1 + TOLERANCIA_DA_PEGADA_MM;
  };
  const deBaixo = (id, x, y) => {
    if (pegadas && x !== void 0 && y !== void 0) {
      const daTorre = (vizinhosDeBaixo.get(id) ?? []).filter((v) => contem(v.id, x, y));
      if (daTorre.length) return daTorre[daTorre.length - 1];
    }
    return abaixoDe.get(id) ?? null;
  };
  const deCima = (id, x, y) => {
    if (pegadas && x !== void 0 && y !== void 0) {
      const daTorre = (vizinhosDeCima.get(id) ?? []).filter((v) => contem(v.id, x, y));
      if (daTorre.length) return daTorre[0];
    }
    return acimaDe.get(id) ?? null;
  };
  return (levelId, cota, x, y) => {
    let nivelId = levelId;
    let c = cota;
    for (let abaixo = deBaixo(nivelId, x, y); c <= 0 && abaixo; abaixo = deBaixo(nivelId, x, y)) {
      c += abaixo.defaultHeightMm;
      nivelId = abaixo.id;
    }
    for (let acima = deCima(nivelId, x, y); acima && c > (porId.get(nivelId)?.defaultHeightMm ?? Infinity); acima = deCima(nivelId, x, y)) {
      c -= porId.get(nivelId).defaultHeightMm;
      nivelId = acima.id;
    }
    return { levelId: nivelId, cotaMm: c };
  };
}
function chaveDoLugar(niveis) {
  const cota = new Map(niveis.map((l) => [l.id, l.elevationMm]));
  return (levelId, x, y, cotaMm) => `${cota.get(levelId) ?? levelId}|${x},${y}|${cotaMm}`;
}
function fazerChave(niveis, pegadas) {
  const descer = descerPelaCota(niveis, pegadas);
  const lugar = chaveDoLugar(niveis);
  return (levelId, x, y, cota) => {
    const d = descer(levelId, cota, x, y);
    return lugar(d.levelId, x, y, d.cotaMm);
  };
}
var comprimentoMm = (t) => Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y, t.cotaBMm - t.cotaAMm);
function distanciasDesde(origem, arestas) {
  const viz = /* @__PURE__ */ new Map();
  for (const a of arestas) {
    viz.set(a.de, [...viz.get(a.de) ?? [], { para: a.para, mm: a.mm }]);
    viz.set(a.para, [...viz.get(a.para) ?? [], { para: a.de, mm: a.mm }]);
  }
  const dist = /* @__PURE__ */ new Map([[origem, 0]]);
  const abertos = /* @__PURE__ */ new Set([origem]);
  while (abertos.size > 0) {
    let atual = null;
    for (const n4 of abertos) if (atual == null || (dist.get(n4) ?? Infinity) < (dist.get(atual) ?? Infinity)) atual = n4;
    if (atual == null) break;
    abertos.delete(atual);
    const dAtual = dist.get(atual) ?? Infinity;
    for (const v of viz.get(atual) ?? []) {
      const nova = dAtual + v.mm;
      if (nova < (dist.get(v.para) ?? Infinity)) {
        dist.set(v.para, nova);
        abertos.add(v.para);
      }
    }
  }
  return dist;
}
var VIZINHOS_DAS_ARESTAS = /* @__PURE__ */ new WeakMap();
function vizinhosDasArestas(arestas) {
  const guardado = VIZINHOS_DAS_ARESTAS.get(arestas);
  if (guardado && guardado.tamanho === arestas.length) return guardado.vizinhos;
  const vizinhos = /* @__PURE__ */ new Map();
  const em = (n4) => {
    let l = vizinhos.get(n4);
    if (!l) vizinhos.set(n4, l = []);
    return l;
  };
  arestas.forEach((ar, i) => {
    em(ar.de).push({ para: ar.para, aresta: i });
    em(ar.para).push({ para: ar.de, aresta: i });
  });
  VIZINHOS_DAS_ARESTAS.set(arestas, { tamanho: arestas.length, vizinhos });
  return vizinhos;
}
function caminhoEntre(origem, destino, arestas) {
  const vizinhos = vizinhosDasArestas(arestas);
  const anterior = /* @__PURE__ */ new Map([[origem, null]]);
  const fila = [origem];
  for (let k = 0; k < fila.length; k++) {
    const n4 = fila[k];
    if (n4 === destino) {
      const caminho = [];
      let atual = n4;
      for (let passo = anterior.get(atual); passo; passo = anterior.get(atual)) {
        caminho.push(passo.aresta);
        atual = passo.de;
      }
      return caminho;
    }
    for (const v of vizinhos.get(n4) ?? []) {
      if (anterior.has(v.para)) continue;
      anterior.set(v.para, { de: n4, aresta: v.aresta });
      fila.push(v.para);
    }
  }
  return null;
}

// utils/blueprintKernel/conexoes.ts
var ROTULO_DA_CONEXAO = {
  JOELHO_90: "Joelho 90\xB0",
  JOELHO_45: "Joelho 45\xB0",
  TE: "T\xEA",
  JUNCAO_45: "Jun\xE7\xE3o 45\xB0",
  CRUZETA: "Cruzeta",
  LUVA: "Luva",
  REDUCAO: "Redu\xE7\xE3o",
  TRANSICAO: "Transi\xE7\xE3o redondo/retangular",
  COLARINHO: "Colarinho"
};
function tipoDeConexaoManual(tipoHidraulico) {
  switch (tipoHidraulico) {
    case "CONEXAO_JOELHO_90":
      return "JOELHO_90";
    case "CONEXAO_JOELHO_45":
      return "JOELHO_45";
    case "CONEXAO_TE":
      return "TE";
    case "CONEXAO_LUVA":
      return "LUVA";
    case "CONEXAO_REDUCAO":
      return "REDUCAO";
    default:
      return null;
  }
}
function conexaoViraPeca(c) {
  return !(c.disciplina === "FRIGORIGENA" && (c.tipo === "JOELHO_90" || c.tipo === "JOELHO_45"));
}
var CAIXAS_DE_ESGOTO = {
  CAIXA_INSPECAO: { cotaE: "FUNDO", alturaPadraoMm: 600, larguraPadraoMm: 600 },
  CAIXA_GORDURA: { cotaE: "FUNDO", alturaPadraoMm: 500, larguraPadraoMm: 400 },
  CAIXA_SIFONADA: { cotaE: "TOPO", alturaPadraoMm: 200, larguraPadraoMm: 150 },
  RALO_SIFONADO: { cotaE: "TOPO", alturaPadraoMm: 150, larguraPadraoMm: 100 },
  // E6.1: a caixa de areia da rede pluvial — enterrada, cota do fundo, como a CI.
  CAIXA_AREIA: { cotaE: "FUNDO", alturaPadraoMm: 600, larguraPadraoMm: 600 },
  // E7.1: o tanque, o filtro e o sumidouro — a cota é a do tubo, 40 cm abaixo da tampa.
  TANQUE_SEPTICO: { cotaE: "TUBO", alturaPadraoMm: 1800, larguraPadraoMm: 1200, acimaDoTuboMm: 400 },
  FILTRO_ANAEROBIO: { cotaE: "TUBO", alturaPadraoMm: 1800, larguraPadraoMm: 1500, acimaDoTuboMm: 400 },
  SUMIDOURO: { cotaE: "TUBO", alturaPadraoMm: 3e3, larguraPadraoMm: 1500, acimaDoTuboMm: 400 },
  // 0.109.0 (PA8c): a separadora de água e óleo — cota do tubo, como o tanque; o poço de recalque — cota do fundo.
  CAIXA_SEPARADORA: { cotaE: "TUBO", alturaPadraoMm: 1e3, larguraPadraoMm: 800, acimaDoTuboMm: 300 },
  POCO_DE_RECALQUE: { cotaE: "FUNDO", alturaPadraoMm: 1500, larguraPadraoMm: 1200 }
};
function extensaoVerticalDaCaixa(t) {
  const c = t.tipoHidraulico ? CAIXAS_DE_ESGOTO[t.tipoHidraulico] : void 0;
  if (!c) return null;
  const altura = t.alturaMm ?? c.alturaPadraoMm;
  if (c.cotaE === "TUBO") {
    const topo = t.cotaMm + (c.acimaDoTuboMm ?? 0);
    return { fundoMm: topo - altura, topoMm: topo };
  }
  return c.cotaE === "FUNDO" ? { fundoMm: t.cotaMm, topoMm: t.cotaMm + altura } : { fundoMm: t.cotaMm - altura, topoMm: t.cotaMm };
}
var HIDRAULICAS = ["AGUA_FRIA", "AGUA_QUENTE", "ESGOTO", "PLUVIAL", "INCENDIO", "FRIGORIGENA", "DRENO_AC", "MECANICA"];
var POR_GRAVIDADE = ["ESGOTO", "PLUVIAL"];
function fazerChave2(niveis, pegadas) {
  const descer = descerPelaCota(niveis, pegadas);
  const lugar = chaveDoLugar(niveis);
  return (levelId, disciplina, x, y, cota) => {
    const d = descer(levelId, cota, x, y);
    return { chave: `${disciplina}|${lugar(d.levelId, x, y, d.cotaMm)}`, levelId: d.levelId, cotaMm: d.cotaMm };
  };
}
function unitario(de, para) {
  const dx = para.x - de.x;
  const dy = para.y - de.y;
  const dz = para.cota - de.cota;
  const n4 = Math.hypot(dx, dy, dz);
  return n4 === 0 ? null : [dx / n4, dy / n4, dz / n4];
}
function anguloGraus(a, b) {
  const cos = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  return Math.acos(cos) * 180 / Math.PI;
}
function conexoesDerivadas(model) {
  const chave = fazerChave2(model.levels, pegadasDosPavimentos(model));
  const nos = /* @__PURE__ */ new Map();
  const trechos = [...model.trechos ?? []].filter((t) => HIDRAULICAS.includes(t.disciplina)).sort((x, y) => x.id.localeCompare(y.id));
  for (const t of trechos) {
    const pontas = [
      [{ ...t.a, cota: t.cotaAMm }, { ...t.b, cota: t.cotaBMm }],
      [{ ...t.b, cota: t.cotaBMm }, { ...t.a, cota: t.cotaAMm }]
    ];
    for (const [de, para] of pontas) {
      const u = unitario(de, para);
      if (!u) continue;
      const k = chave(t.levelId, t.disciplina, de.x, de.y, de.cota);
      const no = nos.get(k.chave) ?? { levelId: k.levelId, no: { x: de.x, y: de.y }, cotaMm: k.cotaMm, disciplina: t.disciplina, incidencias: [] };
      no.incidencias.push({ trecho: t, u });
      nos.set(k.chave, no);
    }
  }
  const terminaisPorChave = /* @__PURE__ */ new Map();
  for (const term of model.terminais ?? []) {
    if (!HIDRAULICAS.includes(term.disciplina)) continue;
    const disciplinas = /* @__PURE__ */ new Set([term.disciplina]);
    if (term.tipoHidraulico && TIPOS_DE_CLIMATIZACAO.includes(term.tipoHidraulico)) {
      for (const d of DISCIPLINAS_DO_PONTO_HIDRAULICO[term.tipoHidraulico]) disciplinas.add(d);
      if (TIPOS_DE_EVAPORADORA.includes(term.tipoHidraulico)) disciplinas.add("DRENO_AC");
    }
    for (const d of disciplinas) {
      const k = chave(term.levelId, d, term.at.x, term.at.y, term.cotaMm).chave;
      const lista = terminaisPorChave.get(k) ?? [];
      lista.push(term);
      terminaisPorChave.set(k, lista);
    }
  }
  const caixas = (model.terminais ?? []).flatMap((term) => {
    if (!POR_GRAVIDADE.includes(term.disciplina)) return [];
    const ext = extensaoVerticalDaCaixa(term);
    if (!ext) return [];
    const k = chave(term.levelId, term.disciplina, term.at.x, term.at.y, term.cotaMm);
    const desloc = k.cotaMm - term.cotaMm;
    return [{ levelId: k.levelId, disciplina: term.disciplina, x: term.at.x, y: term.at.y, fundo: ext.fundoMm + desloc, topo: ext.topoMm + desloc }];
  });
  const dentroDeCaixa = (no) => POR_GRAVIDADE.includes(no.disciplina) && caixas.some((c) => c.disciplina === no.disciplina && c.levelId === no.levelId && c.x === no.no.x && c.y === no.no.y && no.cotaMm >= c.fundo - 1 && no.cotaMm <= c.topo + 1);
  const conexoes = [];
  const pontasAbertas = [];
  const chavesOrdenadas = [...nos.keys()].sort();
  for (const k of chavesOrdenadas) {
    const no = nos.get(k);
    const terminais = terminaisPorChave.get(k) ?? [];
    const manual = terminais.map((t) => tipoDeConexaoManual(t.tipoHidraulico)).find((x) => !!x) ?? null;
    const temPeca = terminais.some((t) => !tipoDeConexaoManual(t.tipoHidraulico));
    const inc = no.incidencias;
    const trechoIds = [...new Set(inc.map((i) => i.trecho.id))].sort();
    const bitolas = inc.map((i) => i.trecho.bitolaMm);
    const maior = Math.max(...bitolas);
    const menor = Math.min(...bitolas);
    const ramais = [...inc].sort((x, y) => x.trecho.id.localeCompare(y.trecho.id)).map((i) => ({ trechoId: i.trecho.id, u: i.u, bitolaMm: i.trecho.bitolaMm, ...i.trecho.alturaDutoMm != null ? { alturaDutoMm: i.trecho.alturaDutoMm } : {} }));
    const base = { levelId: no.levelId, no: no.no, cotaMm: no.cotaMm, disciplina: no.disciplina, trechoIds, bitolaMm: maior, ramais };
    if (!manual && dentroDeCaixa(no)) continue;
    if (!manual && terminais.some((t) => t.tipoHidraulico === "DERIVADOR_VRF" || t.tipoHidraulico === "COLETOR_VRF" || t.tipoHidraulico === "SIFAO_DRENO")) continue;
    if (manual) {
      conexoes.push({ ...base, tipo: manual, origem: "MANUAL", ...menor !== maior ? { paraMm: menor } : {} });
      continue;
    }
    if (inc.length === 1) {
      if (!temPeca) pontasAbertas.push({ levelId: no.levelId, no: no.no, cotaMm: no.cotaMm, disciplina: no.disciplina, trechoId: inc[0].trecho.id });
      continue;
    }
    const retangular = (i) => i.trecho.alturaDutoMm != null;
    if (inc.length === 2 && no.disciplina === "MECANICA" && retangular(inc[0]) !== retangular(inc[1])) {
      if (temPeca) continue;
      conexoes.push({ ...base, tipo: "TRANSICAO", origem: "DERIVADA", ...menor !== maior ? { paraMm: menor } : {} });
      continue;
    }
    if (inc.length === 2) {
      const ang = anguloGraus(inc[0].u, inc[1].u);
      if (ang >= 170) {
        if (temPeca) continue;
        if (maior === menor) conexoes.push({ ...base, tipo: "LUVA", origem: "DERIVADA" });
        else conexoes.push({ ...base, tipo: "REDUCAO", origem: "DERIVADA", paraMm: menor });
        continue;
      }
      const perto = (alvo) => Math.abs(ang - alvo) <= 10;
      if (perto(90)) conexoes.push({ ...base, tipo: "JOELHO_90", origem: "DERIVADA", ...menor !== maior ? { paraMm: menor } : {} });
      else if (perto(45) || perto(135)) conexoes.push({ ...base, tipo: "JOELHO_45", origem: "DERIVADA", ...menor !== maior ? { paraMm: menor } : {} });
      else conexoes.push({ ...base, tipo: "JOELHO_90", origem: "DERIVADA", aviso: `\xE2ngulo de ${Math.round(ang)}\xB0 \u2014 fora de 45/90`, ...menor !== maior ? { paraMm: menor } : {} });
      continue;
    }
    if (inc.length === 3) {
      let tipo = "TE";
      for (const [i, j, k2] of [[0, 1, 2], [0, 2, 1], [1, 2, 0]]) {
        if (anguloGraus(inc[i].u, inc[j].u) < 170) continue;
        const ang = anguloGraus(inc[k2].u, inc[i].u);
        if (Math.abs(ang - 45) <= 10 || Math.abs(ang - 135) <= 10) tipo = "JUNCAO_45";
        else if (no.disciplina === "MECANICA" && retangular(inc[i]) && retangular(inc[j]) && !retangular(inc[k2])) tipo = "COLARINHO";
        break;
      }
      conexoes.push({ ...base, tipo, origem: "DERIVADA", ...menor !== maior ? { paraMm: menor } : {} });
      continue;
    }
    conexoes.push({ ...base, tipo: "CRUZETA", origem: "DERIVADA", aviso: `${inc.length} trechos no mesmo n\xF3`, ...menor !== maior ? { paraMm: menor } : {} });
  }
  const sobreOTrecho = (t) => {
    for (const tr of trechos) {
      if (tr.disciplina !== t.disciplina || tr.levelId !== t.levelId) continue;
      const dx = tr.b.x - tr.a.x;
      const dy = tr.b.y - tr.a.y;
      const c2 = dx * dx + dy * dy;
      const u = c2 === 0 ? 0 : Math.max(0, Math.min(1, ((t.at.x - tr.a.x) * dx + (t.at.y - tr.a.y) * dy) / c2));
      const px = tr.a.x + u * dx;
      const py = tr.a.y + u * dy;
      if (Math.hypot(t.at.x - px, t.at.y - py) <= 1.5) return tr;
    }
    return null;
  };
  for (const [k, terminais] of terminaisPorChave) {
    if (nos.has(k)) continue;
    for (const t of terminais) {
      const tipo = tipoDeConexaoManual(t.tipoHidraulico);
      if (!tipo) continue;
      const tr = sobreOTrecho(t);
      conexoes.push({
        levelId: t.levelId,
        no: { x: t.at.x, y: t.at.y },
        cotaMm: t.cotaMm,
        disciplina: t.disciplina,
        tipo,
        bitolaMm: tr?.bitolaMm ?? 0,
        trechoIds: tr ? [tr.id] : [],
        origem: "MANUAL",
        ...tr ? {} : { aviso: "conex\xE3o sem trecho no ponto" }
      });
    }
  }
  return { conexoes, pontasAbertas };
}

// utils/blueprintKernel/comandos.ts
var letrasDe = (t) => (t.comando ?? "").trim().toLowerCase().split("").filter((c) => c !== " ");
var ehLuz = (t) => t.tipoEletrico?.startsWith("ILUMINACAO") ?? false;
function comandosDoModelo(model) {
  const mapa = /* @__PURE__ */ new Map();
  const ordem = new Map(model.levels.map((l, i) => [l.id, i]));
  for (const t of model.terminais ?? []) {
    if (t.disciplina !== "ELETRICA") continue;
    const interruptor = t.tipoEletrico === "INTERRUPTOR";
    if (!interruptor && !ehLuz(t)) continue;
    for (const letra of letrasDe(t)) {
      const global = t.comandoGlobal === true;
      const chave = global ? `global:${letra}` : `${t.levelId}:${letra}`;
      const c = mapa.get(chave) ?? { chave, letra, global, levelIds: [], interruptorIds: [], luzIds: [], variantes: [] };
      if (!c.levelIds.includes(t.levelId)) c.levelIds.push(t.levelId);
      if (interruptor) {
        c.interruptorIds.push(t.id);
        const v = t.interruptor ?? "UMA_SECAO";
        if (!c.variantes.includes(v)) c.variantes.push(v);
      } else c.luzIds.push(t.id);
      mapa.set(chave, c);
    }
  }
  return [...mapa.values()].sort((a, b) => {
    if (a.global !== b.global) return a.global ? -1 : 1;
    const la = Math.min(...a.levelIds.map((id) => ordem.get(id) ?? 0));
    const lb = Math.min(...b.levelIds.map((id) => ordem.get(id) ?? 0));
    return la - lb || a.letra.localeCompare(b.letra);
  });
}

// utils/blueprintKernel/ligacaoDaPeca.ts
var ALCANCE_DA_CAIXA_DA_LUZ_MM = 600;
function cotasDeLigacao(model) {
  const pontas = /* @__PURE__ */ new Map();
  const anotar = (levelId, x, y, cota) => {
    const k = `${levelId}|${x},${y}`;
    const lista = pontas.get(k);
    if (lista) lista.push(cota);
    else pontas.set(k, [cota]);
  };
  for (const t of model.trechos ?? []) {
    if (t.disciplina !== "ELETRICA") continue;
    anotar(t.levelId, t.a.x, t.a.y, t.cotaAMm);
    anotar(t.levelId, t.b.x, t.b.y, t.cotaBMm);
  }
  return (t) => {
    if (t.disciplina !== "ELETRICA" || t.tipoEletrico !== "ILUMINACAO_TETO") return t.cotaMm;
    const cotas = pontas.get(`${t.levelId}|${t.at.x},${t.at.y}`);
    if (!cotas || cotas.includes(t.cotaMm)) return t.cotaMm;
    const acima = cotas.filter((c) => c > t.cotaMm && c - t.cotaMm <= ALCANCE_DA_CAIXA_DA_LUZ_MM);
    return acima.length > 0 ? Math.min(...acima) : t.cotaMm;
  };
}

// utils/blueprintKernel/condutores.ts
var ROTULO_DO_CONDUTOR = {
  FASE: "fase",
  NEUTRO: "neutro",
  RETORNO: "retorno",
  TERRA: "terra"
};
var BASE_POR_LIGACAO = {
  FN: ["FASE", "NEUTRO", "TERRA"],
  FF: ["FASE", "FASE", "TERRA"],
  FFF: ["FASE", "FASE", "FASE", "TERRA"]
};
function condutoresDoTrecho(trecho, circuito) {
  const n4 = Math.max(0, Math.floor(trecho.condutores ?? 0));
  if (n4 === 0) return [];
  const base = BASE_POR_LIGACAO[circuito?.ligacao ?? "FN"];
  if (n4 <= base.length) return base.slice(0, n4);
  const semTerra = base.slice(0, -1);
  const retornos = Array.from({ length: n4 - base.length }, () => "RETORNO");
  return [...semTerra, ...retornos, "TERRA"];
}
function condutoresDoEletroduto(trecho, circuitos) {
  if (circuitos.length <= 1) {
    const c = circuitos[0] ?? null;
    return condutoresDoTrecho(trecho, c).map((tipo) => ({ tipo, circuitoId: c?.id ?? null }));
  }
  const n4 = Math.max(0, Math.floor(trecho.condutores ?? 0));
  const bases = circuitos.map((c) => BASE_POR_LIGACAO[c.ligacao ?? "FN"].map((tipo) => ({ tipo, circuitoId: c.id })));
  const soma = bases.reduce((t, b) => t + b.length, 0);
  const lista = bases.flat();
  if (n4 === 0) return lista;
  if (n4 <= soma) return lista.slice(0, n4);
  const retornos = Array.from({ length: n4 - soma }, () => ({ tipo: "RETORNO", circuitoId: null }));
  return [...lista, ...retornos];
}
var SECOES_NOMINAIS_DE_CONDUTOR_MM2 = [0.5, 0.75, 1, 1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240, 300, 400, 500];
function secaoDoNeutroMm2(faseMm2, _ligacao) {
  return faseMm2;
}
function secaoDoPeMm2(faseMm2) {
  if (faseMm2 <= 16) return faseMm2;
  if (faseMm2 <= 35) return 16;
  const metade = faseMm2 / 2;
  return SECOES_NOMINAIS_DE_CONDUTOR_MM2.find((s2) => s2 >= metade) ?? metade;
}
function secoesDosCondutores(circuito, faseMm2) {
  const fase = faseMm2 ?? null;
  const neutro = circuito.secaoNeutroMm2 ?? (fase != null ? secaoDoNeutroMm2(fase, circuito.ligacao) : null);
  const pe = circuito.secaoPeMm2 ?? (fase != null ? secaoDoPeMm2(fase) : null);
  return { faseMm2: fase, neutroMm2: neutro, peMm2: pe, neutroDerivado: circuito.secaoNeutroMm2 == null, peDerivado: circuito.secaoPeMm2 == null };
}

// utils/blueprintKernel/fiacao.ts
var fasesDa = (lig) => lig === "FFF" ? 3 : lig === "FF" ? 2 : 1;
var ehLuz2 = (t) => t.tipoEletrico?.startsWith("ILUMINACAO") ?? false;
var SEM_FIO = /* @__PURE__ */ new Set(["ATERRAMENTO", "CAIXA_PASSAGEM", "ENTRADA_SERVICO", "MEDIDOR"]);
function exigenciaDoPonto(t, lig, luzComComando, interruptorPrecisaDeFase) {
  if (t.tipoEletrico && SEM_FIO.has(t.tipoEletrico)) return null;
  if (t.tipoEletrico === "INTERRUPTOR") return interruptorPrecisaDeFase ? { fases: 1, neutro: false, terra: false } : null;
  if (ehLuz2(t) && luzComComando) return { fases: 0, neutro: true, terra: true };
  return { fases: fasesDa(lig), neutro: lig === "FN", terra: true };
}
var composicoesGuardadas = /* @__PURE__ */ new WeakMap();
function composicaoDaRede(model) {
  let c = composicoesGuardadas.get(model);
  if (!c) composicoesGuardadas.set(model, c = comporARede(model));
  return c;
}
function comporARede(model) {
  const saida = /* @__PURE__ */ new Map();
  const trechos = (model.trechos ?? []).filter((t) => t.disciplina === "ELETRICA");
  const circuitos = new Map((model.circuitos ?? []).map((c) => [c.id, c]));
  const quadros = new Map((model.quadros ?? []).map((q) => [q.id, q]));
  const chave = fazerChave(model.levels);
  const arestas = trechos.map((t) => ({
    ref: { existente: t.id },
    de: chave(t.levelId, t.a.x, t.a.y, t.cotaAMm),
    para: chave(t.levelId, t.b.x, t.b.y, t.cotaBMm),
    mm: comprimentoMm(t)
  }));
  const indiceDoTrecho = new Map(trechos.map((t, i) => [t.id, i]));
  const ligacao = cotasDeLigacao(model);
  const noDoPonto = (t) => chave(t.levelId, t.at.x, t.at.y, ligacao(t));
  const acum = /* @__PURE__ */ new Map();
  const acumDe = (trechoId, circuitoId) => {
    const porCircuito = acum.get(trechoId) ?? /* @__PURE__ */ new Map();
    acum.set(trechoId, porCircuito);
    const a = porCircuito.get(circuitoId) ?? { fases: 0, neutro: false, terra: false, retornos: [] };
    porCircuito.set(circuitoId, a);
    return a;
  };
  const arestasPorCircuito = /* @__PURE__ */ new Map();
  let arestasDoCircuito = null;
  const arestasDo = (c) => {
    const guardada = arestasPorCircuito.get(c.id);
    if (guardada) return guardada;
    if (!arestasDoCircuito) {
      arestasDoCircuito = /* @__PURE__ */ new Map();
      for (const a of arestas) {
        const t = trechos[indiceDoTrecho.get(a.ref.existente)];
        for (const cid of new Set(t.circuitoIds ?? [])) {
          const l = arestasDoCircuito.get(cid);
          if (l) l.push(a);
          else arestasDoCircuito.set(cid, [a]);
        }
      }
    }
    const proprias = arestasDoCircuito.get(c.id) ?? [];
    const lista = proprias.length > 0 ? proprias : arestas;
    arestasPorCircuito.set(c.id, lista);
    return lista;
  };
  const caminho = (de, para, c) => {
    const tentar = (lista) => {
      const idx = caminhoEntre(de, para, lista);
      return idx ? idx.map((i) => lista[i].ref.existente) : null;
    };
    const proprias = arestasDo(c);
    return tentar(proprias) ?? (proprias === arestas ? null : tentar(arestas));
  };
  const noDoQuadro = (c) => {
    const q = quadros.get(c.quadroId);
    return q ? chave(q.levelId, q.at.x, q.at.y, q.cotaMm) : null;
  };
  const terminais = new Map((model.terminais ?? []).map((t) => [t.id, t]));
  const comandos = comandosDoModelo(model);
  const luzesComComando = /* @__PURE__ */ new Set();
  const interruptoresComFase = /* @__PURE__ */ new Set();
  const retornos = [];
  for (const cmd of comandos) {
    const luzes = cmd.luzIds.map((id) => terminais.get(id)).filter((t) => !!t);
    const ints = cmd.interruptorIds.map((id) => terminais.get(id)).filter((t) => !!t);
    if (ints.length === 0) continue;
    const circuitoId = luzes.find((l) => l.circuitoId)?.circuitoId ?? ints.find((i) => i.circuitoId)?.circuitoId ?? null;
    const c = circuitoId ? circuitos.get(circuitoId) : void 0;
    if (!c) continue;
    for (const l of luzes) luzesComComando.add(l.id);
    const raiz = noDoQuadro(c);
    const dist = raiz ? distanciasDesde(raiz, arestasDo(c)) : /* @__PURE__ */ new Map();
    const ordenados = [...ints].sort((a, b) => (dist.get(noDoPonto(a)) ?? Infinity) - (dist.get(noDoPonto(b)) ?? Infinity));
    interruptoresComFase.add(ordenados[0].id);
    const ehPar = (t) => t.interruptor === "PARALELO" || t.interruptor === "INTERMEDIARIO";
    const cadeia = ordenados.some(ehPar);
    if (cadeia) {
      for (let k = 0; k + 1 < ordenados.length; k++) retornos.push({ de: ordenados[k], para: ordenados[k + 1], quantos: 2, letra: cmd.letra, circuito: c });
      const ultimo = ordenados[ordenados.length - 1];
      for (const l of luzes) retornos.push({ de: ultimo, para: l, quantos: 1, letra: cmd.letra, circuito: c });
    } else {
      for (const i of ordenados) for (const l of luzes) retornos.push({ de: i, para: l, quantos: 1, letra: cmd.letra, circuito: c });
    }
  }
  for (const t of model.terminais ?? []) {
    if (t.disciplina !== "ELETRICA" || !t.circuitoId) continue;
    const c = circuitos.get(t.circuitoId);
    if (!c) continue;
    const ex = exigenciaDoPonto(t, c.ligacao ?? "FN", luzesComComando.has(t.id), interruptoresComFase.has(t.id) || !comandos.some((k) => k.interruptorIds.includes(t.id)));
    if (!ex) continue;
    const raiz = noDoQuadro(c);
    if (!raiz) continue;
    const trilha = caminho(noDoPonto(t), raiz, c);
    if (!trilha) continue;
    for (const id of trilha) {
      const a = acumDe(id, c.id);
      a.fases = Math.max(a.fases, ex.fases);
      a.neutro = a.neutro || ex.neutro;
      a.terra = a.terra || ex.terra;
    }
  }
  for (const r of retornos) {
    const trilha = caminho(noDoPonto(r.de), noDoPonto(r.para), r.circuito);
    if (!trilha) continue;
    for (const id of trilha) {
      const a = acumDe(id, r.circuito.id);
      for (let k = 0; k < r.quantos; k++) a.retornos.push({ comando: r.letra });
    }
  }
  for (const t of trechos) {
    const porCircuito = acum.get(t.id) ?? /* @__PURE__ */ new Map();
    const ordem = [...t.circuitoIds ?? [], ...[...porCircuito.keys()].filter((id) => !(t.circuitoIds ?? []).includes(id))];
    const derivados = [];
    for (const cid of ordem) {
      const a = porCircuito.get(cid);
      if (!a) continue;
      for (let k = 0; k < a.fases; k++) derivados.push({ tipo: "FASE", circuitoId: cid });
      if (a.neutro) derivados.push({ tipo: "NEUTRO", circuitoId: cid });
      for (const r of a.retornos) derivados.push({ tipo: "RETORNO", circuitoId: cid, comando: r.comando });
      if (a.terra) derivados.push({ tipo: "TERRA", circuitoId: cid });
    }
    const declarados = t.condutores ?? null;
    const circuitosDoTrecho2 = (t.circuitoIds ?? []).map((id) => circuitos.get(id)).filter((c) => !!c);
    const base = () => declarados != null ? condutoresDoEletroduto(t, circuitosDoTrecho2.map((c) => ({ id: c.id, ligacao: c.ligacao ?? null }))).map((c) => ({ tipo: c.tipo, circuitoId: c.circuitoId })) : circuitosDoTrecho2.flatMap((c) => {
      const lig = c.ligacao ?? "FN";
      const fases = Array.from({ length: fasesDa(lig) }, () => ({ tipo: "FASE", circuitoId: c.id }));
      return [...fases, ...lig === "FN" ? [{ tipo: "NEUTRO", circuitoId: c.id }] : [], { tipo: "TERRA", circuitoId: c.id }];
    });
    if (derivados.length === 0) {
      saida.set(t.id, { trechoId: t.id, lista: base(), derivados, declarados, origem: "BASE", divergente: false });
      continue;
    }
    if (declarados != null && declarados !== derivados.length) {
      saida.set(t.id, { trechoId: t.id, lista: base(), derivados, declarados, origem: "DECLARADO", divergente: true });
      continue;
    }
    saida.set(t.id, { trechoId: t.id, lista: derivados, derivados, declarados, origem: "DERIVADO", divergente: false });
  }
  return saida;
}
function condutoresDoCircuito(circuito, faseMm2, fiacao) {
  const lig = circuito.ligacao ?? "FN";
  const saida = lig === "FFF" ? "3F+T" : lig === "FF" ? "2F+T" : "F+N+T";
  const sec = secoesDosCondutores(circuito, faseMm2);
  const partes = [saida];
  if (sec.faseMm2 != null) partes.push(`${mm2(sec.faseMm2)} mm\xB2`);
  const extras = [];
  if (lig === "FN" && sec.neutroMm2 != null && sec.neutroMm2 !== sec.faseMm2) extras.push(`N ${mm2(sec.neutroMm2)}`);
  if (sec.peMm2 != null && sec.peMm2 !== sec.faseMm2) extras.push(`PE ${mm2(sec.peMm2)}`);
  if (extras.length) partes.push(`(${extras.join(" \xB7 ")})`);
  const letras = /* @__PURE__ */ new Set();
  if (fiacao) {
    for (const comp of fiacao.values()) for (const c of comp.lista) if (c.circuitoId === circuito.id && c.tipo === "RETORNO" && c.comando) letras.add(c.comando);
  }
  const comandos = letras.size;
  if (comandos > 0) partes.push(`\xB7 ${comandos} comando${comandos > 1 ? "s" : ""}`);
  return { texto: partes.join(" "), comandos };
}
function mm2(v) {
  return String(v).replace(".", ",");
}

// utils/blueprintKernel/protecaoDr.ts
var PREFIXO_DO_DR_LEGADO = "legado:";
function rotuloDoDR(d) {
  const partes = [d.inA != null ? `${String(d.inA).replace(".", ",")} A / ${d.idnMa} mA` : `${d.idnMa} mA`];
  if (d.polos) partes.push(`${d.polos}P`);
  return partes.join(" \xB7 ");
}
function drsDoQuadro(model, quadroId) {
  const q = (model.quadros ?? []).find((x) => x.id === quadroId);
  if (!q) return [];
  const declarados = (q.drs ?? []).map((d) => ({ ...d, circuitoIds: [...d.circuitoIds], quadroId, legado: false }));
  const temGeral = declarados.some((d) => d.geral);
  const cobertos = new Set(declarados.flatMap((d) => d.circuitoIds));
  const legados = (model.circuitos ?? []).filter((c) => c.quadroId === quadroId && c.protecaoDR === true && !temGeral && !cobertos.has(c.id)).map((c) => ({ id: `${PREFIXO_DO_DR_LEGADO}${c.id}`, quadroId, inA: null, idnMa: 30, polos: null, geral: false, circuitoIds: [c.id], legado: true }));
  return [...declarados, ...legados];
}
function drsDoModelo(model) {
  return (model.quadros ?? []).flatMap((q) => drsDoQuadro(model, q.id));
}
function drDoCircuito(model, circuito) {
  const drs = drsDoQuadro(model, circuito.quadroId);
  return drs.find((d) => !d.geral && d.circuitoIds.includes(circuito.id)) ?? drs.find((d) => d.geral) ?? null;
}
function rotuloDoDPS(d) {
  const f = (v) => String(v).replace(".", ",");
  const partes = [`DPS classe ${d.classe}`];
  if (d.inKa != null) partes.push(`${f(d.inKa)} kA`);
  if (d.upKv != null) partes.push(`Up ${f(d.upKv)} kV`);
  if (d.disjuntorDesconexaoA != null) partes.push(`desconex\xE3o ${f(d.disjuntorDesconexaoA)} A`);
  return partes.join(" \xB7 ");
}

// utils/blueprintKernel/quantities.ts
var POLITICA_PADRAO = {
  // quant-1.17.0 (28/09/2026, E1.1 do roadmap hidrossanitário): o trecho e a
  // linha de compra do tubo ganharam `material` (o declarado ou o padrão da
  // disciplina) — PVC DN 25 e PPR DN 25 são compras diferentes.
  // quant-1.18.0 (29/09/2026, E6.2 do roadmap hidrossanitário): o trecho e a
  // linha de compra ganharam `secaoCalha` — a calha de 150 não é o tubo de 150.
  // quant-1.19.0 (29/09/2026, E0.3 do roadmap elétrico): o eletroduto ganhou
  // `condutores`/`condutorM`/`condutoresPorSecao`; os totais ganharam
  // `porCondutor` (metro de fio por seção), `porQuadro`, `porDisjuntor` e `drs`.
  // Até aqui NENHUM fio, quadro, disjuntor ou DR era quantificado.
  // quant-1.20.0 (29/09/2026, E2.3 do roadmap elétrico): o fio passa a sair da
  // FIAÇÃO DERIVADA (`fiacao.ts`) — fase, neutro, RETORNO e terra por tipo e
  // seção, com o neutro pela 6.2.6.2 e o PE pela Tabela 58. Antes era contagem
  // × comprimento numa seção só, sem retorno.
  // quant-1.21.0 (29/09/2026, E3.1): o DR é PEÇA — `porDR` (In / IΔn / polos)
  // no total e no quadro; `drs` passa a contar dispositivos (declarados +
  // legados), não circuitos marcados.
  // quant-1.22.0 (29/09/2026, E3.2): o DPS do quadro — `dps` (rótulo) no
  // quadro; `dps` (contagem) e `porDPS` (classe / In / Up) no total.
  // quant-1.23.0 (29/09/2026, E3.3): o disjuntor se compra por In, CURVA e
  // Icn — `porDisjuntor` ganhou `curva` (declarada) e `icnKa` (do quadro).
  // quant-1.24.0 (01/10/2026, E9.1 do roadmap de incêndio): a peça se compra
  // pela ESPECIFICAÇÃO — `porTerminal` ganhou `especificacao` (extintor por
  // agente × carga × capacidade, placa pelo código, sprinkler por K × posição,
  // luminária de emergência pela autonomia) e ela entra na chave do grupo. Antes
  // o extintor de pó ABC 4 kg e o de CO₂ 6 kg somavam numa linha só.
  // quant-1.25.0 (07/10/2026, E9.1 do roadmap de climatização): a linha
  // frigorígena se compra pelos DOIS diâmetros e o isolamento — `trechos` e
  // `porBitola` ganharam `bitolaSuccaoMm` e `isolamentoMm` (omitidos quando o
  // trecho não declara; entram na chave do grupo); a especificação da peça
  // ganhou a CAPACIDADE (BTU/h), a VAZÃO (m³/h) e, no terminal de ar, a MEDIDA
  // declarada. Antes a evaporadora de 9.000 e a de 12.000 BTU/h somavam numa
  // linha, e o par 6/10 com o 6/13.
  // quant-1.26.0 (10/10/2026, F2 da climatização): duas conexões derivadas novas
  // no DUTO — `TRANSICAO` (redondo ↔ retangular) e `COLARINHO` (ramal redondo
  // saindo do duto retangular, no lugar do tê). `porConexao` passa a contá-las;
  // antes o encontro do flexível com o tronco saía como luva/joelho/tê.
  // quant-1.27.0 (11/10/2026, F3 do plano recursos-video-synaps): o rodapé
  // derivado do ambiente desconta os lados sobre SEPARADOR de ambiente
  // (`Boundary` DIVISA sem parede) — antes saía rodapé ao longo da linha que
  // divide a entrada da sala, onde não há parede. Planta sem separador não muda.
  // quant-1.28.0 (11/10/2026, F8 do plano recursos-video-synaps): ESQUADRIA
  // CONFIGURÁVEL — a abertura e a linha do quadro ganham `configuracao` ("3 folhas:
  // fixa · de abrir · de correr + bandeira basculante"), e duas janelas de mesma
  // medida com folhas diferentes viram DUAS linhas (a configuração entra na
  // assinatura). Esquadria sem folhas declaradas: linha e chave de antes.
  // quant-1.29.0 (18/10/2026, F26 da casa automática, kernel 0.104.0): os MUROS — `muros` (um por muro: comprimento,
  // alvenaria e grade em m² de face nos trechos cheios, portões por tipo) e os totais `comprimentoMuroM`,
  // `areaMuroAlvenariaM2`, `areaMuroGradeM2`, `portoesDePedestre`, `portoesDeGaragem`. Desenho sem muro: tudo zero.
  // quant-1.30.0 (08/12/2026, "guarda corpo e área do guarda corpo sempre alinhado à parede"): o GUARDA-CORPO conta
  // como parede na área (`paredesDaArea`) — o piso da varanda vai até a face de dentro dele (espessura declarada ou
  // a nominal de 50 mm), e a construída até a face de fora. Desenho sem guarda-corpo fechando ambiente não muda.
  // quant-1.31.0 (13/12/2026, modelos de parede): também o `modelo` da parede e o `itemCode`/`descricao` da peça
  // estrutural com material (só quando existem — o payload de quem não os usa não muda).
  // quant-1.31.0 (13/12/2026, modelos de parede): REVESTIMENTO DE PAREDE — o ambiente declara a composição e a faixa
  // (`acabamentos.parede`), medida por (perímetro − lado sem parede) × faixa − vãos na faixa; o trecho desenhado
  // (`revestimentos`) mede comprimento × faixa − vãos das paredes sob ele, e o ambiente com trecho deixa o derivado.
  // Escopo novo `REVESTIMENTO` em `porAcabamento`. Desenho sem revestimento não muda.
  // quant-1.32.0 (17/12/2026, "Fisicamente uma parede termina na face externa na parede que se liga. Da forma que
  // está hoje todas as medidas das paredes ficam erradas"): a PAREDE é medida pelo CORPO recortado nas junções
  // (`corpoDaParede`, a mesma mitra do 3D) — `comprimentoM` = (corpo + parte do miolo) ÷ espessura (o ramo de um T
  // perde meia espessura da hospedeira; canto em L de espessuras iguais fica igual ao eixo; cruzamento em X: a mais
  // fina é interrompida), volume sem contagem dupla, cada CAMADA pela reta no meio dela; campos novos
  // `comprimentoEixoM`, `faceEsquerdaM`/`faceDireitaM` e as duas áreas de face líquidas. Rodapé e revestimento
  // derivados do ambiente andam pela FACE INTERNA, aresta a aresta (`comprimentoComParedeInternoMm`), só os lados com parede. Plano
  // `docs/planos/2026-12-17-paredes-bim-medidas-e-ligacao.md`. Muda número de estudo existente (planta real de 06/12:
  // −2,13 m² de planta de alvenaria contada em dobro).
  // quant-1.33.0 (17/12/2026, Tarefa 3 do mesmo plano): `totais.areaParedeDuasFacesM2` = Σ(face esquerda + face
  // direita líquidas), não 2 × "uma face" — "uma face" é a área de alvenaria (leva o miolo das junções, que não tem
  // face). O orçamento `AREA_PAREDE_DUAS_FACES` e o IFC (`Length` = comprimento real) mudam junto.
  // quant-1.34.0 (17/12/2026, F2-2 do mesmo plano — opção B, o ambiente é o VAZIO entre os corpos): quem tem vazio
  // (`Space.vazio`, kernel 0.131.0) é medido por ele — área útil e de piso = vazio − furos (a parede solta no meio da
  // sala e o núcleo saem pela face de verdade); rodapé e revestimento derivados andam pelos lados do vazio que têm
  // material atrás (os do núcleo também); as portas do ambiente são as das paredes atrás dele, e só as que caem no
  // trecho que dá para ele (a parede comprida que passa por dois cômodos não leva a porta do vizinho). Sem vazio,
  // o caminho de sempre (recuo de meia espessura a partir do eixo).
  // quant-1.35.0 (17/12/2026, kernel 0.132.0): AMBIENTE VAZIO — a etiqueta com `semPiso` (shaft, poço) sai da área de
  // piso (do ambiente e do total) para `areaVazioM2`/`totais.areaVaziosM2`, sem piso, forro nem rodapé, e fura a laje
  // do piso dele (`furosDosAmbientesSemPiso`).
  version: "quant-1.35.0",
  alturaRodapeMm: 100,
  perdaRevestimento: 0.1,
  casas: 2
};
var ORDEM_DO_TIPO = { FASE: 0, NEUTRO: 1, RETORNO: 2, TERRA: 3 };
function agruparPorCondutor(trechos) {
  const mapa = /* @__PURE__ */ new Map();
  for (const t of trechos) {
    if (t.disciplina !== "ELETRICA" || t.condutoresPorSecao.length === 0) continue;
    const vistas = /* @__PURE__ */ new Set();
    for (const c of t.condutoresPorSecao) {
      const k = `${c.tipo}|${c.secaoMm2 ?? ""}`;
      const atual = mapa.get(k) ?? { tipo: c.tipo, secaoMm2: c.secaoMm2, comprimentoM: 0, trechos: 0 };
      atual.comprimentoM += c.quantidade * t.comprimentoM;
      if (!vistas.has(k)) {
        atual.trechos += 1;
        vistas.add(k);
      }
      mapa.set(k, atual);
    }
  }
  return [...mapa.values()].sort(
    (a, b) => (a.secaoMm2 ?? Number.POSITIVE_INFINITY) - (b.secaoMm2 ?? Number.POSITIVE_INFINITY) || ORDEM_DO_TIPO[a.tipo] - ORDEM_DO_TIPO[b.tipo]
  );
}
function agruparPorDisjuntor(circuitos, quadros = []) {
  const icnPorQuadro = new Map(quadros.map((q) => [q.id, q.icnKa ?? null]));
  const mapa = /* @__PURE__ */ new Map();
  for (const c of circuitos) {
    const icnKa = icnPorQuadro.get(c.quadroId) ?? null;
    const k = `${c.disjuntorA ?? ""}|${c.curva ?? ""}|${icnKa ?? ""}`;
    const atual = mapa.get(k) ?? { inA: c.disjuntorA ?? null, curva: c.curva ?? null, icnKa, quantidade: 0 };
    atual.quantidade += 1;
    mapa.set(k, atual);
  }
  return [...mapa.values()].sort(
    (a, b) => (a.inA ?? Number.POSITIVE_INFINITY) - (b.inA ?? Number.POSITIVE_INFINITY) || (a.curva ?? "").localeCompare(b.curva ?? "") || (a.icnKa ?? 0) - (b.icnKa ?? 0)
  );
}
function agruparPorDR(drs) {
  const mapa = /* @__PURE__ */ new Map();
  for (const d of drs) {
    const k = `${d.inA ?? ""}|${d.idnMa}|${d.polos ?? ""}`;
    const atual = mapa.get(k) ?? { inA: d.inA, idnMa: d.idnMa, polos: d.polos, quantidade: 0 };
    atual.quantidade += 1;
    mapa.set(k, atual);
  }
  return [...mapa.values()].sort((a, b) => (a.inA ?? Number.POSITIVE_INFINITY) - (b.inA ?? Number.POSITIVE_INFINITY) || a.idnMa - b.idnMa || (a.polos ?? 0) - (b.polos ?? 0));
}
function agruparPorDPS(dps) {
  const mapa = /* @__PURE__ */ new Map();
  for (const d of dps) {
    const k = `${d.classe}|${d.inKa ?? ""}|${d.upKv ?? ""}`;
    const atual = mapa.get(k) ?? { classe: d.classe, inKa: d.inKa, upKv: d.upKv, quantidade: 0 };
    atual.quantidade += 1;
    mapa.set(k, atual);
  }
  return [...mapa.values()].sort((a, b) => a.classe.localeCompare(b.classe) || (a.inKa ?? 0) - (b.inKa ?? 0));
}
function quadrosQuantificados(model, trechos) {
  const trechoPorId = new Map(trechos.map((t) => [t.trechoId, t]));
  return (model.quadros ?? []).map((q) => {
    const circuitos = (model.circuitos ?? []).filter((c) => c.quadroId === q.id);
    const ids = new Set(circuitos.map((c) => c.id));
    const pontos = (model.terminais ?? []).filter((t) => t.circuitoId && ids.has(t.circuitoId)).length;
    const eletrodutos = (model.trechos ?? []).filter((t) => t.disciplina === "ELETRICA" && (t.circuitoIds ?? []).some((id) => ids.has(id)));
    const doQuadro = eletrodutos.map((t) => trechoPorId.get(t.id)).filter((t) => !!t);
    const soDoQuadro = doQuadro.map((t) => ({ ...t, condutoresPorSecao: t.condutoresPorSecao.filter((c) => c.circuitoId != null && ids.has(c.circuitoId)) }));
    const porCondutor = agruparPorCondutor(soDoQuadro);
    return {
      quadroId: q.id,
      uid: q.uid,
      levelId: q.levelId,
      nome: q.nome,
      circuitos: circuitos.length,
      pontos,
      porDisjuntor: agruparPorDisjuntor(circuitos, [q]),
      drs: drsDoQuadro(model, q.id).length,
      porDR: agruparPorDR(drsDoQuadro(model, q.id)),
      dps: q.dps ? rotuloDoDPS(q.dps) : null,
      eletrodutoM: doQuadro.reduce((s2, t) => s2 + t.comprimentoM, 0),
      condutorM: porCondutor.reduce((s2, c) => s2 + c.comprimentoM, 0),
      porCondutor
    };
  });
}
var MM2_PARA_M2 = 1e6;
var MM3_PARA_M3 = 1e9;
function paredesDaArea(model) {
  const saida = [...model.walls];
  for (const g of model.guardaCorpos ?? []) {
    if (g.tipo !== "GUARDA_CORPO") continue;
    const thicknessMm = g.espessuraMm ?? ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM;
    for (let i = 1; i < g.pontos.length; i++) saida.push({ id: g.id, a: g.pontos[i - 1], b: g.pontos[i], thicknessMm, levelId: g.levelId });
  }
  return saida;
}
function espessuraDoTrecho(walls, a, b) {
  for (const w of walls) {
    if (!areCollinear(w.a, w.b, a) || !areCollinear(w.a, w.b, b)) continue;
    if (!isBetween(w.a, w.b, a) || !isBetween(w.a, w.b, b)) continue;
    return w.thicknessMm;
  }
  return 0;
}
function areaRecuada(ring, walls, sentido = 1) {
  const n4 = ring.length;
  if (n4 < 3) return { areaMm2: 0, formula: "contorno degenerado" };
  let duasVezes = 0;
  for (let i = 0; i < n4; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % n4];
    duasVezes += p.x * q.y - q.x * p.y;
  }
  const areaEixo = Math.abs(duasVezes / 2);
  let termoLinear = 0;
  let termoCanto = 0;
  const espessuras = [];
  for (let i = 0; i < n4; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n4];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const d = espessuraDoTrecho(walls, a, b) / 2 * sentido;
    espessuras.push(d);
    termoLinear += d * L;
  }
  for (let i = 0; i < n4; i++) {
    const p = ring[(i - 1 + n4) % n4];
    const c = ring[i];
    const q = ring[(i + 1) % n4];
    const ux = c.x - p.x;
    const uy = c.y - p.y;
    const vx = q.x - c.x;
    const vy = q.y - c.y;
    const giro = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    const d = (espessuras[(i - 1 + n4) % n4] + espessuras[i]) / 2;
    const GIRO_MAXIMO = 160 * Math.PI / 180;
    const giroLimitado = Math.max(-GIRO_MAXIMO, Math.min(GIRO_MAXIMO, giro));
    termoCanto += d * d * Math.tan(giroLimitado / 2);
  }
  return {
    areaMm2: Math.max(0, areaEixo - termoLinear + termoCanto),
    formula: "A_eixo \u2212 \u03A3(espessura/2 \xD7 comprimento) + \u03A3(recuo\xB2 \xD7 tan(giro/2))"
  };
}
function ladosRecuados(ring, walls, sentido = 1) {
  const n4 = ring.length;
  if (n4 < 3) return ring.map((p, i) => ({ a: p, b: ring[(i + 1) % n4], comprimentoMm: 0 }));
  const d = [];
  for (let i = 0; i < n4; i++) d.push(espessuraDoTrecho(walls, ring[i], ring[(i + 1) % n4]) / 2 * sentido);
  let duasVezes = 0;
  for (let i = 0; i < n4; i++) duasVezes += ring[i].x * ring[(i + 1) % n4].y - ring[(i + 1) % n4].x * ring[i].y;
  const orientacao = duasVezes >= 0 ? 1 : -1;
  const GIRO_MAXIMO = 160 * Math.PI / 180;
  const QUASE_ALINHADO = 10 * Math.PI / 180;
  const giro = (i) => {
    const p = ring[(i - 1 + n4) % n4];
    const c = ring[i];
    const q = ring[(i + 1) % n4];
    const ux = c.x - p.x;
    const uy = c.y - p.y;
    const vx = q.x - c.x;
    const vy = q.y - c.y;
    const g = orientacao * Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return Math.max(-GIRO_MAXIMO, Math.min(GIRO_MAXIMO, g));
  };
  const perde = (minha, outra, g) => Math.abs(g) < QUASE_ALINHADO ? (minha + outra) / 2 * Math.tan(g / 2) : (outra - minha * Math.cos(g)) / Math.sin(g);
  const saida = [];
  for (let i = 0; i < n4; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n4];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1e-9) {
      saida.push({ a, b, comprimentoMm: 0 });
      continue;
    }
    const ux = (b.x - a.x) / L;
    const uy = (b.y - a.y) / L;
    const nx = -uy * orientacao * d[i];
    const ny = ux * orientacao * d[i];
    let ini = perde(d[i], d[(i - 1 + n4) % n4], giro(i));
    let fim = L - perde(d[i], d[(i + 1) % n4], giro((i + 1) % n4));
    if (fim < ini) ini = fim = (ini + fim) / 2;
    saida.push({
      a: { x: a.x + nx + ux * ini, y: a.y + ny + uy * ini },
      b: { x: a.x + nx + ux * fim, y: a.y + ny + uy * fim },
      comprimentoMm: fim - ini
    });
  }
  return saida;
}
function areaConstruidaMm2(model, level) {
  const contornos = contornoExternoDoNivel(model, level);
  const paredes = paredesDaArea(model).filter((w) => w.levelId === level.id);
  return contornos.reduce(
    (soma, anel) => soma + areaRecuada(anel, paredes, -1).areaMm2,
    0
  );
}
function alturaDoVaoNaFaixa(o, baseMm, topoMm) {
  return Math.max(0, Math.min(o.sillMm + o.heightMm, topoMm) - Math.max(o.sillMm, baseMm));
}
function camadasNaArea(camadas, areaMm2) {
  return camadas.map((c, indice) => ({
    indice,
    itemCode: c.itemCode,
    descricao: c.descricao,
    funcao: c.funcao,
    espessuraM: c.espessuraMm / 1e3,
    areaM2: areaMm2 / MM2_PARA_M2,
    volumeM3: areaMm2 * c.espessuraMm / 1e9
  }));
}
function medirTrechoDeRevestimento(model, r) {
  const nivel = model.levels.find((l) => l.id === r.levelId);
  const etiqueta = r.spaceUid ? model.labels.find((l) => l.uid === r.spaceUid) : void 0;
  const rebaixoMm = etiqueta?.acabamentos?.forro?.rebaixoMm ?? 0;
  const topoDe = (alturaMm) => Math.max(r.baseMm, r.topoMm ?? Math.max(0, alturaMm - rebaixoMm));
  const paredes = model.walls.filter((w) => w.levelId === r.levelId);
  let comprimentoMm2 = 0;
  let areaMm2 = 0;
  let topoResolvido = topoDe(nivel?.defaultHeightMm ?? 0);
  for (let i = 1; i < r.pontos.length; i++) {
    const p = r.pontos[i - 1];
    const q = r.pontos[i];
    const lenMm = Math.hypot(q.x - p.x, q.y - p.y);
    if (lenMm === 0) continue;
    comprimentoMm2 += lenMm;
    let cobertoMm = 0;
    for (const w of paredes) {
      const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
      if (L === 0 || w.arco) continue;
      const ux = (w.b.x - w.a.x) / L;
      const uy = (w.b.y - w.a.y) / L;
      const perpLado = Math.abs((q.x - p.x) * uy - (q.y - p.y) * ux);
      if (perpLado > 1) continue;
      const dist = Math.abs((p.x - w.a.x) * uy - (p.y - w.a.y) * ux);
      if (dist > w.thicknessMm / 2 + 1) continue;
      const tp = (p.x - w.a.x) * ux + (p.y - w.a.y) * uy;
      const tq = (q.x - w.a.x) * ux + (q.y - w.a.y) * uy;
      const ini = Math.max(0, Math.min(tp, tq));
      const fim = Math.min(L, Math.max(tp, tq));
      if (fim <= ini) continue;
      const topoMm = topoDe(w.heightMm);
      topoResolvido = topoMm;
      cobertoMm += fim - ini;
      areaMm2 += (fim - ini) * (topoMm - r.baseMm);
      for (const o of model.openings) {
        if (o.wallId !== w.id) continue;
        const sobreposto = Math.min(fim, o.offsetMm + o.widthMm) - Math.max(ini, o.offsetMm);
        if (sobreposto > 0) areaMm2 -= sobreposto * alturaDoVaoNaFaixa(o, r.baseMm, topoMm);
      }
    }
    const soltoMm = Math.max(0, lenMm - cobertoMm);
    if (soltoMm > 0) areaMm2 += soltoMm * (topoDe(nivel?.defaultHeightMm ?? 0) - r.baseMm);
  }
  areaMm2 = Math.max(0, areaMm2);
  return {
    revestimentoId: r.id,
    uid: r.uid,
    comprimentoM: comprimentoMm2 / 1e3,
    baseMm: r.baseMm,
    topoMm: topoResolvido,
    areaM2: areaMm2 / MM2_PARA_M2,
    modelo: r.modelo ?? null,
    sugerido: !!r.sugerido,
    camadas: camadasNaArea(r.camadas, areaMm2)
  };
}
function ladosDoVazio(v) {
  const saida = [];
  let k = 0;
  for (const anel of [v.ring, ...v.holes]) {
    for (let i = 0; i < anel.length; i++) {
      const a = anel[i];
      const b = anel[(i + 1) % anel.length];
      saida.push({ a, b, comprimentoMm: Math.hypot(b.x - a.x, b.y - a.y), origem: v.origens[k++] ?? { tipo: "LIMITE" } });
    }
  }
  return saida;
}
var ladoComMaterial = (l) => l.origem.tipo !== "LIMITE";
function vaosNoLadoDoVazio(lado, walls, openings) {
  if (lado.origem.tipo !== "PAREDE" || lado.comprimentoMm < 1) return [];
  const L = lado.comprimentoMm;
  const ux = (lado.b.x - lado.a.x) / L;
  const uy = (lado.b.y - lado.a.y) / L;
  const atras = /* @__PURE__ */ new Map();
  for (const w of walls) {
    const cw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    if (cw === 0 || w.arco) continue;
    const wx = (w.b.x - w.a.x) / cw;
    const wy = (w.b.y - w.a.y) / cw;
    if (Math.abs(wx * uy - wy * ux) > 1e-3) continue;
    const meia = w.thicknessMm / 2;
    const d = (p) => Math.abs((p.x - w.a.x) * wy - (p.y - w.a.y) * wx);
    if (Math.abs(d(lado.a) - meia) <= 2 && Math.abs(d(lado.b) - meia) <= 2) atras.set(w.id, w);
  }
  if (!atras.size) return [];
  const saida = [];
  for (const o of openings) {
    const w = atras.get(o.wallId);
    if (!w) continue;
    const cw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    const wx = (w.b.x - w.a.x) / cw;
    const wy = (w.b.y - w.a.y) / cw;
    const aoLongo = (t) => (w.a.x + wx * t - lado.a.x) * ux + (w.a.y + wy * t - lado.a.y) * uy;
    const t0 = aoLongo(o.offsetMm);
    const t1 = aoLongo(o.offsetMm + o.widthMm);
    const ini = Math.max(0, Math.min(t0, t1));
    const fim = Math.min(L, Math.max(t0, t1));
    if (fim - ini > 1) saida.push({ abertura: o, ini, fim });
  }
  return saida.sort((x, y) => x.ini - y.ini);
}
function vaosDoVazio(space, walls, openings) {
  const doNivel = walls.filter((w) => w.levelId === space.levelId);
  const largura = /* @__PURE__ */ new Map();
  for (const lado of ladosDoVazio(space.vazio)) {
    for (const v of vaosNoLadoDoVazio(lado, doNivel, openings)) largura.set(v.abertura, (largura.get(v.abertura) ?? 0) + (v.fim - v.ini));
  }
  return openings.filter((o) => largura.has(o)).map((o) => ({ abertura: o, larguraMm: largura.get(o) }));
}
function aberturasDoAmbiente(space, walls, openings) {
  if (space.vazio) return vaosDoVazio({ levelId: space.levelId, vazio: space.vazio }, walls, openings).map((v) => v.abertura);
  const idsNoContorno = /* @__PURE__ */ new Set();
  const n4 = space.ring.length;
  for (let i = 0; i < n4; i++) {
    const a = space.ring[i];
    const b = space.ring[(i + 1) % n4];
    for (const w of walls) {
      if (w.levelId !== space.levelId) continue;
      if (!areCollinear(w.a, w.b, a) || !areCollinear(w.a, w.b, b)) continue;
      if (!isBetween(w.a, w.b, a) || !isBetween(w.a, w.b, b)) continue;
      idsNoContorno.add(w.id);
    }
  }
  return openings.filter((o) => idsNoContorno.has(o.wallId));
}
function ladoSemParede(a, b, levelId, walls, boundaries) {
  const sobre = (p, q) => areCollinear(p, q, a) && areCollinear(p, q, b) && isBetween(p, q, a) && isBetween(p, q, b);
  const noSeparador = boundaries.some((l) => l.levelId === levelId && l.kind === "DIVISA" && sobre(l.a, l.b));
  if (!noSeparador) return false;
  return !walls.some((w) => w.levelId === levelId && sobre(w.a, w.b));
}
function comprimentoComParedeInternoMm(space, paredesDoNivel, walls, boundaries) {
  if (space.vazio) return ladosDoVazio(space.vazio).filter(ladoComMaterial).reduce((t, l) => t + l.comprimentoMm, 0);
  const lados = ladosRecuados(space.ring, paredesDoNivel);
  const n4 = space.ring.length;
  let soma = 0;
  for (let i = 0; i < n4; i++) {
    if (!ladoSemParede(space.ring[i], space.ring[(i + 1) % n4], space.levelId, walls, boundaries)) soma += lados[i].comprimentoMm;
  }
  return soma;
}
function medirEstrutura(s2) {
  const forma = FORMA_ESTRUTURAL[s2.kind];
  if (forma === "AREA") {
    const area = polygonArea(s2.pontos);
    return {
      comprimentoMm: 0,
      areaPlantaMm2: area,
      volumeMm3: area * s2.alturaMm,
      areaFormaMm2: area,
      formula: "\xE1rea do contorno \xD7 espessura"
    };
  }
  if (forma === "LINHA") {
    const [a, b] = s2.pontos;
    const comp = Math.hypot(b.x - a.x, b.y - a.y);
    const t = secaoTValida(s2);
    if (t) {
      return {
        comprimentoMm: comp,
        areaPlantaMm2: comp * s2.larguraMm,
        volumeMm3: comp * areaDaSecaoT(s2.larguraMm, s2.alturaMm, t),
        areaFormaMm2: comp * perimetroDeFormaDaSecaoT(s2.larguraMm, s2.alturaMm, t),
        formula: "comprimento \xD7 \xE1rea da se\xE7\xE3o T (mesa + alma)"
      };
    }
    return {
      comprimentoMm: comp,
      areaPlantaMm2: comp * s2.larguraMm,
      volumeMm3: comp * s2.larguraMm * s2.alturaMm,
      areaFormaMm2: comp * (2 * s2.alturaMm + s2.larguraMm),
      formula: "comprimento do eixo \xD7 base \xD7 altura da se\xE7\xE3o"
    };
  }
  if (s2.circular) {
    const raio = s2.larguraMm / 2;
    const areaSecao2 = Math.PI * raio * raio;
    return {
      comprimentoMm: s2.alturaMm,
      areaPlantaMm2: areaSecao2,
      volumeMm3: areaSecao2 * s2.alturaMm,
      areaFormaMm2: Math.PI * s2.larguraMm * s2.alturaMm,
      formula: "\u03C0 \xD7 (di\xE2metro/2)\xB2 \xD7 altura"
    };
  }
  const areaSecao = s2.larguraMm * s2.profundidadeMm;
  return {
    comprimentoMm: s2.alturaMm,
    areaPlantaMm2: areaSecao,
    volumeMm3: areaSecao * s2.alturaMm,
    areaFormaMm2: 2 * (s2.larguraMm + s2.profundidadeMm) * s2.alturaMm,
    formula: "largura \xD7 profundidade \xD7 altura"
  };
}
function ocupaPiso(s2) {
  if (FORMA_ESTRUTURAL[s2.kind] !== "PONTO") return false;
  return s2.baseMm <= 0 && s2.baseMm + s2.alturaMm > 0;
}
function areaOcupadaNoAmbiente(s2, ring) {
  const cantos = contornoEmPlanta(s2);
  if (cantos.length === 0) return 0;
  if (!cantos.every((c) => pointInPolygon(ring, c))) return 0;
  if (s2.circular) {
    const raio = s2.larguraMm / 2;
    return Math.PI * raio * raio;
  }
  return s2.larguraMm * s2.profundidadeMm;
}
function medidaDaBitola(b) {
  const base = b.alturaDutoMm != null ? `${b.bitolaMm}\xD7${b.alturaDutoMm}` : b.bitolaSuccaoMm != null ? `\xD8${b.bitolaMm}/${b.bitolaSuccaoMm}` : `DN ${b.bitolaMm}`;
  return b.isolamentoMm ? `${base} \xB7 isol. ${b.isolamentoMm} mm` : base;
}
function agruparPorBitola(trechos) {
  const porBitolaMapa = /* @__PURE__ */ new Map();
  for (const t of trechos) {
    const chave = `${t.disciplina}
${t.material ?? ""}
${t.secaoCalha ?? ""}
${t.bitolaMm}
${t.alturaDutoMm ?? ""}
${t.bitolaSuccaoMm ?? ""}
${t.isolamentoMm ?? ""}
${t.itemCode ?? ""}`;
    const atual = porBitolaMapa.get(chave);
    if (atual) {
      atual.comprimentoM += t.comprimentoM;
      atual.trechos += 1;
    } else {
      porBitolaMapa.set(chave, {
        disciplina: t.disciplina,
        material: t.material ?? null,
        secaoCalha: t.secaoCalha ?? null,
        bitolaMm: t.bitolaMm,
        ...t.alturaDutoMm != null ? { alturaDutoMm: t.alturaDutoMm } : {},
        ...t.bitolaSuccaoMm != null ? { bitolaSuccaoMm: t.bitolaSuccaoMm } : {},
        ...t.isolamentoMm != null ? { isolamentoMm: t.isolamentoMm } : {},
        itemCode: t.itemCode,
        comprimentoM: t.comprimentoM,
        trechos: 1
      });
    }
  }
  return [...porBitolaMapa.values()].sort(
    (x, y) => x.disciplina.localeCompare(y.disciplina) || (x.material ?? "").localeCompare(y.material ?? "") || (x.secaoCalha ?? "").localeCompare(y.secaoCalha ?? "") || x.bitolaMm - y.bitolaMm || (x.alturaDutoMm ?? 0) - (y.alturaDutoMm ?? 0) || (x.bitolaSuccaoMm ?? 0) - (y.bitolaSuccaoMm ?? 0) || (x.isolamentoMm ?? 0) - (y.isolamentoMm ?? 0)
  );
}
function especificacaoDoTerminal(t) {
  const partes = [];
  if (t.agenteExtintor) partes.push(t.agenteExtintor);
  if (t.cargaExtintorKg != null) partes.push(`${String(t.cargaExtintorKg).replace(".", ",")} kg`);
  if (t.capacidadeExtintora) partes.push(t.capacidadeExtintora);
  if (t.codigoPlaca) partes.push(t.codigoPlaca);
  if (t.fatorK != null) partes.push(`K${t.fatorK}`);
  if (t.posicaoSprinkler) partes.push(t.posicaoSprinkler);
  if (t.autonomiaMin != null) partes.push(`${t.autonomiaMin} min`);
  if (t.capacidadeBtuH != null) partes.push(`${milhar(t.capacidadeBtuH)} BTU/h`);
  if (t.vazaoM3h != null) partes.push(`${milhar(t.vazaoM3h)} m\xB3/h`);
  if (t.tipoHidraulico && TIPOS_DE_TERMINAL_DE_AR.includes(t.tipoHidraulico) && t.larguraMm != null) {
    partes.push(t.profundidadeMm != null ? `${t.larguraMm}\xD7${t.profundidadeMm} mm` : `${t.larguraMm} mm`);
  }
  return partes.length ? partes.join(" \xB7 ") : null;
}
var milhar = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
function agruparPorTerminal(terminais) {
  const porTerminalMapa = /* @__PURE__ */ new Map();
  for (const t of terminais) {
    const classificacao = t.tipoHidraulico ?? t.tipoEletrico ?? null;
    const especificacao = especificacaoDoTerminal(t);
    const chave = `${t.disciplina}
${classificacao ?? t.tipo}
${especificacao ?? ""}
${t.itemCode ?? ""}`;
    const atual = porTerminalMapa.get(chave);
    if (atual) atual.quantidade += 1;
    else {
      porTerminalMapa.set(chave, {
        disciplina: t.disciplina,
        tipo: t.tipo,
        classificacao,
        especificacao,
        itemCode: t.itemCode ?? null,
        quantidade: 1
      });
    }
  }
  return [...porTerminalMapa.values()].sort(
    (x, y) => x.disciplina.localeCompare(y.disciplina) || x.tipo.localeCompare(y.tipo) || (x.especificacao ?? "").localeCompare(y.especificacao ?? "")
  );
}
function agruparPorConexao(conexoes) {
  const porConexaoMapa = /* @__PURE__ */ new Map();
  for (const c of conexoes) {
    const k = `${c.disciplina}|${c.tipo}|${c.bitolaMm}|${c.paraMm ?? ""}`;
    const atual = porConexaoMapa.get(k) ?? { disciplina: c.disciplina, tipo: c.tipo, bitolaMm: c.bitolaMm, paraMm: c.paraMm ?? null, quantidade: 0, derivadas: 0, manuais: 0 };
    atual.quantidade += 1;
    if (c.origem === "MANUAL") atual.manuais += 1;
    else atual.derivadas += 1;
    porConexaoMapa.set(k, atual);
  }
  return [...porConexaoMapa.values()].sort(
    (x, y) => x.disciplina.localeCompare(y.disciplina) || x.tipo.localeCompare(y.tipo) || x.bitolaMm - y.bitolaMm
  );
}
function computeQuantities(model, policy = POLITICA_PADRAO, kernelVersion = "") {
  const disputas = sobreposicoesDoModelo(model);
  const cedeMm3 = /* @__PURE__ */ new Map();
  const sobreposicoes = disputas.map((d) => {
    const parede = model.walls.find((w) => w.id === d.aId) ?? null;
    const peca = (model.structures ?? []).find((s2) => s2.id === d.bId) ?? null;
    const outroA = parede ?? (model.structures ?? []).find((s2) => s2.id === d.aId) ?? null;
    const aCede = (parede ?? outroA)?.cedeSobreposicao === true;
    const bCede = peca?.cedeSobreposicao === true;
    const quemCedeId = aCede && bCede ? d.aId : aCede ? d.aId : bCede ? d.bId : null;
    if (quemCedeId) {
      cedeMm3.set(quemCedeId, (cedeMm3.get(quemCedeId) ?? 0) + d.volumeMm3);
    }
    return {
      aId: d.aId,
      bId: d.bId,
      volumeM3: d.volumeMm3 / MM3_PARA_M3,
      quemCede: !quemCedeId ? "NINGUEM" : quemCedeId === d.aId && parede ? "PAREDE" : "CONCRETO"
    };
  });
  const corpos = /* @__PURE__ */ new Map();
  for (const l of model.levels) for (const [id, c] of corposDoNivel(model, l.id)) corpos.set(id, c);
  const paredesTodas = model.walls.map((w) => {
    const corpo = corpos.get(w.id);
    const eixoMm = wallLength(w);
    const mioloComoComprimentoMm = corpo && w.thicknessMm > 0 ? corpo.mioloMm2 / w.thicknessMm : 0;
    const compMm = corpo && w.thicknessMm > 0 ? corpo.comprimentoMm + mioloComoComprimentoMm : eixoMm;
    const faceEsqMm = corpo ? corpo.faceEsquerdaMm : eixoMm;
    const faceDirMm = corpo ? corpo.faceDireitaMm : eixoMm;
    const aberturas2 = model.openings.filter((o) => o.wallId === w.id);
    const areaAberturasMm2 = aberturas2.reduce((s2, o) => s2 + o.widthMm * o.heightMm, 0);
    const bruta = compMm * w.heightMm;
    const cedidoMm3 = Math.min(
      cedeMm3.get(w.id) ?? 0,
      (bruta - areaAberturasMm2) * w.thicknessMm
    );
    const cedidoFaceMm2 = w.thicknessMm > 0 ? cedidoMm3 / w.thicknessMm : 0;
    const liquidaMm2 = Math.max(0, bruta - areaAberturasMm2 - cedidoFaceMm2);
    const liquidaDaCamadaMm2 = (i) => Math.max(0, ((corpo ? faceDaCamadaMm(corpo, w, i) : eixoMm) + mioloComoComprimentoMm) * w.heightMm - areaAberturasMm2 - cedidoFaceMm2);
    const camadas = (w.camadas ?? []).map((c, i) => ({
      indice: i,
      itemCode: c.itemCode,
      descricao: c.descricao,
      funcao: c.funcao,
      espessuraM: c.espessuraMm / 1e3,
      areaFaceM2: liquidaDaCamadaMm2(i) / MM2_PARA_M2,
      volumeM3: liquidaDaCamadaMm2(i) * c.espessuraMm / MM3_PARA_M3,
      formula: cedidoMm3 > 0 ? "(comprimento \xD7 altura \u2212 aberturas \u2212 estrutura) \xD7 espessura da camada" : "(comprimento \xD7 altura \u2212 aberturas) \xD7 espessura da camada"
    }));
    return {
      wallId: w.id,
      fase: faseDe(w),
      uid: w.uid,
      comprimentoM: compMm / 1e3,
      comprimentoEixoM: eixoMm / 1e3,
      faceEsquerdaM: faceEsqMm / 1e3,
      faceDireitaM: faceDirMm / 1e3,
      areaFaceEsquerdaLiquidaM2: Math.max(0, faceEsqMm * w.heightMm - areaAberturasMm2 - cedidoFaceMm2) / MM2_PARA_M2,
      areaFaceDireitaLiquidaM2: Math.max(0, faceDirMm * w.heightMm - areaAberturasMm2 - cedidoFaceMm2) / MM2_PARA_M2,
      alturaM: w.heightMm / 1e3,
      espessuraM: w.thicknessMm / 1e3,
      areaFaceBrutaM2: bruta / MM2_PARA_M2,
      areaAberturasM2: areaAberturasMm2 / MM2_PARA_M2,
      areaFaceLiquidaM2: liquidaMm2 / MM2_PARA_M2,
      // CORTINA (P2.20): pele de vidro não tem alvenaria.
      volumeM3: w.cortina ? 0 : liquidaMm2 * w.thicknessMm / MM3_PARA_M3,
      volumeCedidoM3: cedidoMm3 / MM3_PARA_M3,
      camadas: w.cortina ? [] : camadas,
      ...w.cortina ? (() => {
        const paineis = Math.max(1, Math.ceil(compMm / w.cortina.moduloMm));
        const montantesM = ((paineis + 1) * w.heightMm + 2 * compMm) / 1e3;
        return { cortina: { painel: w.cortina.painel, areaM2: liquidaMm2 / MM2_PARA_M2, paineis, montantesM: Math.round(montantesM * 100) / 100 } };
      })() : {},
      ...w.brise ? (() => {
        const b = w.brise;
        const laminas = b.orientacao === "HORIZONTAL" ? Math.max(1, Math.floor(w.heightMm / b.passoMm)) : Math.max(1, Math.floor(compMm / b.passoMm));
        const compLaminaMm = b.orientacao === "HORIZONTAL" ? compMm : w.heightMm;
        return { brise: { orientacao: b.orientacao, areaM2: bruta / MM2_PARA_M2, laminas, comprimentoLaminasM: Math.round(laminas * compLaminaMm / 1e3 * 100) / 100 } };
      })() : {},
      ...w.modelo ? { modelo: w.modelo } : {}
    };
  });
  const paredes = paredesTodas.filter((q) => q.fase === "NOVO");
  const materiais = /* @__PURE__ */ new Map();
  for (const p of paredes) {
    for (const c of p.camadas) {
      const chave = `${c.itemCode}
${c.funcao}`;
      const atual = materiais.get(chave);
      if (atual) {
        atual.volumeM3 += c.volumeM3;
        atual.areaFaceM2 += c.areaFaceM2;
      } else {
        materiais.set(chave, {
          itemCode: c.itemCode,
          descricao: c.descricao,
          funcao: c.funcao,
          volumeM3: c.volumeM3,
          areaFaceM2: c.areaFaceM2
        });
      }
    }
  }
  const porMaterial = [...materiais.values()].sort(
    (a, b) => a.itemCode.localeCompare(b.itemCode) || a.funcao.localeCompare(b.funcao)
  );
  const aberturasTodas = model.openings.map((o) => ({
    openingId: o.id,
    fase: faseDe(o),
    uid: o.uid,
    tipo: o.kind,
    larguraM: o.widthMm / 1e3,
    alturaM: o.heightMm / 1e3,
    areaM2: o.widthMm * o.heightMm / MM2_PARA_M2,
    nome: nomeDaEsquadria(o),
    assinatura: assinaturaDaEsquadria(o),
    declarada: !!o.esquadria?.nome,
    itemCode: o.esquadria?.itemCode ?? "",
    descricao: o.esquadria?.descricao ?? "",
    configuracao: descricaoDaConfiguracao(o.configuracao),
    ...o.esquadria?.materiais ? { materiais: { ...o.esquadria.materiais } } : {}
  }));
  const aberturas = aberturasTodas.filter((q) => q.fase === "NOVO");
  const grupos = /* @__PURE__ */ new Map();
  for (const q of aberturas) {
    if (q.tipo === "passage") continue;
    const g = grupos.get(q.assinatura);
    if (g) {
      g.quantidade += 1;
      g.areaM2 += q.areaM2;
      g.openingIds.push(q.openingId);
    } else {
      grupos.set(q.assinatura, {
        assinatura: q.assinatura,
        declarada: q.declarada,
        nome: q.nome,
        tipo: q.tipo,
        larguraM: q.larguraM,
        alturaM: q.alturaM,
        itemCode: q.itemCode,
        descricao: q.descricao,
        configuracao: q.configuracao,
        ...q.materiais ? { materiais: { ...q.materiais } } : {},
        quantidade: 1,
        areaM2: q.areaM2,
        openingIds: [q.openingId]
      });
    }
  }
  const porEsquadria = [...grupos.values()].sort(
    (a, b) => a.nome.localeCompare(b.nome) || a.assinatura.localeCompare(b.assinatura)
  );
  const telhados = (model.roofs ?? []).map((r) => {
    const m = medirAgua(r);
    return {
      aguaId: r.id,
      uid: r.uid,
      areaProjetadaM2: m.areaProjetadaM2,
      areaRealM2: m.areaRealM2,
      inclinacaoPct: r.inclinacaoPct,
      inclinacaoGraus: m.inclinacaoGraus,
      comprimentoBeiralM: m.comprimentoBeiralM,
      alturaMaximaM: m.alturaMaximaMm / 1e3,
      formula: m.formula
    };
  });
  const furos = furosDaEscada(model);
  const furoMm2PorLaje = /* @__PURE__ */ new Map();
  const furoMm2PorEscada = /* @__PURE__ */ new Map();
  for (const f of furos) {
    furoMm2PorLaje.set(f.structuralId, (furoMm2PorLaje.get(f.structuralId) ?? 0) + f.areaMm2);
    furoMm2PorEscada.set(f.escadaId, (furoMm2PorEscada.get(f.escadaId) ?? 0) + f.areaMm2);
  }
  for (const f of furosDoNucleo(model)) {
    furoMm2PorLaje.set(f.structuralId, (furoMm2PorLaje.get(f.structuralId) ?? 0) + f.areaMm2);
  }
  for (const f of furosDosAmbientesSemPiso(model)) {
    furoMm2PorLaje.set(f.structuralId, (furoMm2PorLaje.get(f.structuralId) ?? 0) + f.areaMm2);
  }
  const escadas = (model.stairs ?? []).map((e) => {
    const m = medirEscada(model, e);
    return {
      escadaId: e.id,
      uid: e.uid,
      tipo: e.tipo,
      rotulo: e.rotulo ?? "",
      areaPlantaM2: m.areaPlantaMm2 / MM2_PARA_M2,
      larguraM: e.larguraMm / 1e3,
      comprimentoM: m.comprimentoMm / 1e3,
      comprimentoInclinadoM: m.comprimentoInclinadoMm / 1e3,
      desnivelM: m.desnivelMm / 1e3,
      degraus: m.degraus,
      espelhoM: m.espelhoMm / 1e3,
      pisoM: m.pisoMm / 1e3,
      inclinacaoPct: m.inclinacaoPct,
      areaFuroLajeM2: (furoMm2PorEscada.get(e.id) ?? 0) / MM2_PARA_M2,
      formula: e.tipo === "RAMPA" ? `inclina\xE7\xE3o = desn\xEDvel ${m.desnivelMm} / comprimento ${m.comprimentoMm}` : `degraus = round(${m.desnivelMm} / ${e.alvoEspelhoMm}) = ${m.degraus}; espelho = ${m.desnivelMm} / ${m.degraus}`
    };
  });
  const estruturasTodas = (model.structures ?? []).map((s2) => {
    const m = medirEstrutura(s2);
    const cedidoMm3 = Math.min(cedeMm3.get(s2.id) ?? 0, m.volumeMm3);
    return {
      structuralId: s2.id,
      fase: faseDe(s2),
      uid: s2.uid,
      kind: s2.kind,
      rotulo: s2.rotulo ?? "",
      comprimentoM: m.comprimentoMm / 1e3,
      // A LAJE perde o furo da escada — em área e em volume. Derivado a cada
      // leitura: mover a escada corrige o desconto sozinho.
      areaPlantaM2: (m.areaPlantaMm2 - (furoMm2PorLaje.get(s2.id) ?? 0)) / MM2_PARA_M2,
      volumeConcretoM3: (m.volumeMm3 - cedidoMm3 - (furoMm2PorLaje.get(s2.id) ?? 0) * s2.alturaMm) / MM3_PARA_M3,
      // A FÔRMA não muda. Ela é a superfície que se cofra, e o pilar embutido
      // continua precisando de fôrma nas faces que ficam contra a alvenaria —
      // é o que segura o concreto até a cura. Descontar aqui tiraria material
      // que a obra usa de verdade.
      areaFormaM2: m.areaFormaMm2 / MM2_PARA_M2,
      volumeCedidoM3: cedidoMm3 / MM3_PARA_M3,
      formula: cedidoMm3 > 0 ? `${m.formula} \u2212 volume cedido \xE0 alvenaria` : m.formula,
      ...s2.itemCode ? { itemCode: s2.itemCode, descricao: s2.descricao ?? "" } : {}
    };
  });
  const estruturas = estruturasTodas.filter((q) => q.fase === "NOVO");
  const resumoDaFase = (fase) => {
    const ps = paredesTodas.filter((q) => q.fase === fase);
    const as = aberturasTodas.filter((q) => q.fase === fase);
    const es = estruturasTodas.filter((q) => q.fase === fase);
    return {
      paredes: ps.length,
      areaParedeM2: ps.reduce((soma, q) => soma + q.areaFaceLiquidaM2, 0),
      volumeAlvenariaM3: ps.reduce((soma, q) => soma + q.volumeM3, 0),
      comprimentoParedeM: ps.reduce((soma, q) => soma + q.comprimentoM, 0),
      aberturas: as.length,
      areaAberturasM2: as.reduce((soma, q) => soma + q.areaM2, 0),
      estruturas: es.length,
      volumeConcretoM3: es.reduce((soma, q) => soma + q.volumeConcretoM3, 0)
    };
  };
  const somaEstrutural = (tipos, campo) => estruturas.filter((e) => tipos.includes(e.kind)).reduce((s2, e) => s2 + e[campo], 0);
  const FUNDACAO = ["ESTACA", "BLOCO_COROAMENTO", "VIGA_FUNDACAO"];
  const paredesParaArea = paredesDaArea(model);
  const paredesDaAreaPorNivel = /* @__PURE__ */ new Map();
  for (const w of paredesParaArea) {
    const lista = paredesDaAreaPorNivel.get(w.levelId);
    if (lista) lista.push(w);
    else paredesDaAreaPorNivel.set(w.levelId, [w]);
  }
  const ambientesComTrecho = new Set((model.revestimentos ?? []).map((r) => r.spaceUid).filter((u) => !!u));
  const etiquetasVazias = new Set((model.labels ?? []).filter((l) => l.semPiso).map((l) => l.uid));
  const ambientes = model.spaces.map((s2) => {
    const { areaMm2: pisoMm2, formula } = s2.vazio ? { areaMm2: polygonArea(s2.vazio.ring), formula: "A_vazio entre os corpos (face a face) \u2212 furos" } : areaRecuada(s2.ring, paredesParaArea);
    const buracosMm2 = s2.vazio ? s2.vazio.holes.reduce((soma, h) => soma + polygonArea(h), 0) : s2.holes.reduce((soma, h) => {
      const { areaMm2 } = areaRecuada(h, paredesParaArea);
      return soma + areaMm2;
    }, 0);
    const estruturaMm2 = (model.structures ?? []).filter((e) => e.levelId === s2.levelId && ocupaPiso(e)).reduce((soma, e) => soma + areaOcupadaNoAmbiente(e, s2.ring), 0);
    const pisoLiquidoMm2 = Math.max(0, pisoMm2 - buracosMm2 - estruturaMm2);
    const vaosDoAmbiente = s2.vazio ? vaosDoVazio({ levelId: s2.levelId, vazio: s2.vazio }, model.walls, model.openings) : aberturasDoAmbiente(s2, model.walls, model.openings).map((o) => ({ abertura: o, larguraMm: o.widthMm }));
    const vaoPortasMm = vaosDoAmbiente.filter((v) => v.abertura.sillMm === 0).reduce((soma, v) => soma + v.larguraMm, 0);
    const comParedeMm = comprimentoComParedeInternoMm(s2, paredesDaAreaPorNivel.get(s2.levelId) ?? [], model.walls, model.boundaries);
    const rodapeDerivadoMm = Math.max(0, comParedeMm - vaoPortasMm);
    const acab = acabamentosDoAmbiente(model, s2);
    const rodapeMm = acab?.rodape === null ? 0 : rodapeDerivadoMm;
    const alturaRodapeMm = acab?.rodape ? acab.rodape.alturaMm : policy.alturaRodapeMm;
    const medirCamadas = (camadas) => camadas.map((c, indice) => ({
      indice,
      itemCode: c.itemCode,
      descricao: c.descricao,
      funcao: c.funcao,
      espessuraM: c.espessuraMm / 1e3,
      areaM2: pisoLiquidoMm2 / MM2_PARA_M2,
      volumeM3: pisoLiquidoMm2 * c.espessuraMm / 1e9
    }));
    const nivelDoAmbiente = model.levels.find((l) => l.id === s2.levelId);
    const peDireitoUtilMm = Math.max(0, (nivelDoAmbiente?.defaultHeightMm ?? 0) - (acab?.forro?.rebaixoMm ?? 0));
    let revestimento;
    if (acab?.parede && !ambientesComTrecho.has(s2.labelUid ?? "")) {
      const baseMm = acab.parede.baseMm;
      const topoMm = Math.max(baseMm, acab.parede.topoMm ?? peDireitoUtilMm);
      const vaosMm2 = vaosDoAmbiente.reduce((soma, v) => soma + v.larguraMm * alturaDoVaoNaFaixa(v.abertura, baseMm, topoMm), 0);
      const areaMm2 = Math.max(0, comParedeMm * (topoMm - baseMm) - vaosMm2);
      revestimento = {
        baseM: baseMm / 1e3,
        topoM: topoMm / 1e3,
        areaM2: areaMm2 / MM2_PARA_M2,
        modelo: acab.parede.modelo ?? null,
        camadas: camadasNaArea(acab.parede.camadas, areaMm2)
      };
    }
    return {
      ...revestimento ? { revestimento } : {},
      ...acab?.piso ? { piso: { camadas: medirCamadas(acab.piso) } } : {},
      ...acab?.forro ? { forro: { rebaixoM: acab.forro.rebaixoMm / 1e3, camadas: medirCamadas(acab.forro.camadas) } } : {},
      ...acab && acab.rodape !== void 0 ? { rodapeDeclarado: acab.rodape ? { ...acab.rodape } : null } : {},
      spaceId: s2.id,
      uid: s2.labelUid ?? null,
      nome: s2.name,
      areaEixoM2: s2.areaMm2 / MM2_PARA_M2,
      ...s2.labelUid && etiquetasVazias.has(s2.labelUid) ? { semPiso: true, areaVazioM2: pisoLiquidoMm2 / MM2_PARA_M2, areaPisoM2: 0, areaPisoComPerdaM2: 0 } : { areaPisoM2: pisoLiquidoMm2 / MM2_PARA_M2, areaPisoComPerdaM2: pisoLiquidoMm2 * (1 + policy.perdaRevestimento) / MM2_PARA_M2 },
      perimetroEixoM: s2.perimeterMm / 1e3,
      comprimentoRodapeM: rodapeMm / 1e3,
      areaRodapeM2: rodapeMm * alturaRodapeMm / MM2_PARA_M2,
      peDireitoM: peDireitoUtilMm / 1e3,
      volumeM3: Math.round(pisoLiquidoMm2 / MM2_PARA_M2 * (peDireitoUtilMm / 1e3) * 100) / 100,
      areaEstruturaM2: estruturaMm2 / MM2_PARA_M2,
      formulaAreaPiso: estruturaMm2 > 0 ? `${formula} \u2212 se\xE7\xE3o dos pilares no ambiente` : formula
    };
  });
  const acabamentos = /* @__PURE__ */ new Map();
  const somarAcabamento = (escopo, itemCode, descricao, funcao, areaM2, volumeM3, comprimentoM) => {
    const chave = `${escopo} ${itemCode} ${funcao ?? ""}`;
    const atual = acabamentos.get(chave);
    if (atual) {
      atual.areaM2 += areaM2;
      atual.volumeM3 += volumeM3;
      atual.comprimentoM += comprimentoM;
      atual.ambientes += 1;
    } else {
      acabamentos.set(chave, { escopo, itemCode, descricao, funcao, areaM2, volumeM3, comprimentoM, ambientes: 1 });
    }
  };
  for (const a of ambientes) {
    for (const c of a.piso?.camadas ?? []) somarAcabamento("PISO", c.itemCode, c.descricao, c.funcao, c.areaM2, c.volumeM3, 0);
    for (const c of a.forro?.camadas ?? []) somarAcabamento("FORRO", c.itemCode, c.descricao, c.funcao, c.areaM2, c.volumeM3, 0);
    if (a.rodapeDeclarado) somarAcabamento("RODAPE", a.rodapeDeclarado.itemCode, a.rodapeDeclarado.descricao, null, a.areaRodapeM2, 0, a.comprimentoRodapeM);
    for (const c of a.revestimento?.camadas ?? []) somarAcabamento("REVESTIMENTO", c.itemCode, c.descricao, c.funcao, c.areaM2, c.volumeM3, 0);
  }
  const revestimentos = (model.revestimentos ?? []).map((r) => medirTrechoDeRevestimento(model, r));
  for (const r of revestimentos) {
    for (const c of r.camadas) somarAcabamento("REVESTIMENTO", c.itemCode, c.descricao, c.funcao, c.areaM2, c.volumeM3, r.comprimentoM);
  }
  const ORDEM_ESCOPO = { PISO: 0, FORRO: 1, RODAPE: 2, REVESTIMENTO: 3 };
  const porAcabamento = [...acabamentos.values()].sort(
    (a, b) => ORDEM_ESCOPO[a.escopo] - ORDEM_ESCOPO[b.escopo] || a.itemCode.localeCompare(b.itemCode) || (a.funcao ?? "").localeCompare(b.funcao ?? "")
  );
  const guardaCorpos = (model.guardaCorpos ?? []).map((g) => {
    const comprimentoM = comprimentoDoGuardaCorpo(g) / 1e3;
    return {
      guardaCorpoId: g.id,
      uid: g.uid,
      tipo: g.tipo,
      material: g.material,
      itemCode: g.itemCode,
      descricao: g.descricao,
      rotulo: g.rotulo ?? null,
      comprimentoM,
      alturaM: g.alturaMm / 1e3,
      areaM2: comprimentoM * g.alturaMm / 1e3,
      trechos: g.pontos.length - 1,
      sugerido: !!g.sugerido
    };
  });
  const r2 = (v) => Math.round(v * 100) / 100;
  const muros = (model.muros ?? []).map((m) => {
    const a = areasDoMuro(model, m);
    return {
      muroId: m.id,
      uid: m.uid,
      tipo: m.tipo,
      rotulo: m.rotulo ?? null,
      comprimentoM: r2(comprimentoDoMuro(m) / 1e3),
      comprimentoCheioM: a.comprimentoCheioM,
      alturaM: m.alturaMm / 1e3,
      areaAlvenariaM2: a.alvenariaM2,
      areaGradeM2: a.gradeM2,
      portoesDePedestre: m.portoes.filter((g) => g.tipo === "PEDESTRE").length,
      portoesDeGaragem: m.portoes.filter((g) => g.tipo === "GARAGEM").length,
      larguraDosPortoesM: r2(m.portoes.reduce((s2, g) => s2 + g.larguraMm, 0) / 1e3),
      portoes: m.portoes.map((g) => ({ tipo: g.tipo, larguraM: g.larguraMm / 1e3 }))
    };
  });
  const rodapes = (model.rodapes ?? []).map((r) => {
    let compMm = 0;
    for (let i = 1; i < r.pontos.length; i++) compMm += Math.hypot(r.pontos[i].x - r.pontos[i - 1].x, r.pontos[i].y - r.pontos[i - 1].y);
    return { rodapeId: r.id, uid: r.uid, comprimentoM: compMm / 1e3, alturaMm: r.alturaMm, areaM2: compMm * r.alturaMm / MM2_PARA_M2, itemCode: r.itemCode, descricao: r.descricao, sugerido: !!r.sugerido };
  });
  const gruposDeRodape = /* @__PURE__ */ new Map();
  for (const r of rodapes) {
    const chave = `${r.itemCode}|${r.alturaMm}`;
    const atual = gruposDeRodape.get(chave);
    if (atual) {
      atual.comprimentoM += r.comprimentoM;
      atual.areaM2 += r.areaM2;
      atual.trechos += 1;
    } else gruposDeRodape.set(chave, { itemCode: r.itemCode, descricao: r.descricao, alturaMm: r.alturaMm, comprimentoM: r.comprimentoM, areaM2: r.areaM2, trechos: 1 });
  }
  const porRodape = [...gruposDeRodape.values()].sort((a, b) => a.itemCode.localeCompare(b.itemCode) || a.alturaMm - b.alturaMm);
  const gruposDeGuardaCorpo = /* @__PURE__ */ new Map();
  for (const g of guardaCorpos) {
    const chave = `${g.tipo} ${g.material} ${g.itemCode}`;
    const atual = gruposDeGuardaCorpo.get(chave);
    if (atual) {
      atual.comprimentoM += g.comprimentoM;
      atual.areaM2 += g.areaM2;
      atual.pecas += 1;
    } else {
      gruposDeGuardaCorpo.set(chave, { tipo: g.tipo, material: g.material, itemCode: g.itemCode, descricao: g.descricao, comprimentoM: g.comprimentoM, areaM2: g.areaM2, pecas: 1 });
    }
  }
  const porGuardaCorpo = [...gruposDeGuardaCorpo.values()].sort((a, b) => a.tipo.localeCompare(b.tipo) || a.material.localeCompare(b.material) || a.itemCode.localeCompare(b.itemCode));
  const fiacao = (model.trechos ?? []).some((t) => t.disciplina === "ELETRICA") ? composicaoDaRede(model) : null;
  const circuitoPorId = new Map((model.circuitos ?? []).map((c) => [c.id, c]));
  const trechos = (model.trechos ?? []).map((t) => {
    const dx = t.b.x - t.a.x;
    const dy = t.b.y - t.a.y;
    const planta = Math.hypot(dx, dy);
    const desnivel = t.cotaBMm - t.cotaAMm;
    const emL = t.disciplina === "ELETRICA";
    const real = emL ? planta + Math.abs(desnivel) : Math.hypot(planta, desnivel);
    const composicao = emL ? fiacao?.get(t.id) ?? null : null;
    const lista = composicao?.lista ?? [];
    const porChave = /* @__PURE__ */ new Map();
    for (const cd of lista) {
      const c = cd.circuitoId ? circuitoPorId.get(cd.circuitoId) : void 0;
      const secoes = c ? secoesDosCondutores(c, c.secaoMm2 ?? null) : null;
      const secaoMm2 = !secoes ? null : cd.tipo === "NEUTRO" ? secoes.neutroMm2 : cd.tipo === "TERRA" ? secoes.peMm2 : secoes.faseMm2;
      const k = `${cd.circuitoId ?? ""}|${cd.tipo}|${secaoMm2 ?? ""}`;
      const atual = porChave.get(k) ?? { circuitoId: cd.circuitoId, tipo: cd.tipo, secaoMm2, quantidade: 0 };
      atual.quantidade += 1;
      porChave.set(k, atual);
    }
    const condutoresPorSecao = [...porChave.values()];
    const condutores = emL ? lista.length > 0 ? lista.length : null : null;
    return {
      trechoId: t.id,
      condutores,
      condutoresAssumidos: composicao?.origem === "BASE",
      origemDaFiacao: composicao?.origem ?? null,
      condutorM: (condutores ?? 0) * real / 1e3,
      condutoresPorSecao,
      material: materialDoTrecho(t),
      secaoCalha: t.secaoCalha ?? null,
      // E7.1 (05/10/2026): o duto retangular — omitido no redondo (a saída dos desenhos antigos não muda).
      ...t.alturaDutoMm != null ? { alturaDutoMm: t.alturaDutoMm } : {},
      // quant-1.25.0: a sucção e o isolamento — omitidos quando o trecho não declara.
      ...t.bitolaSuccaoMm != null ? { bitolaSuccaoMm: t.bitolaSuccaoMm } : {},
      ...t.isolamentoMm != null ? { isolamentoMm: t.isolamentoMm } : {},
      uid: t.uid,
      disciplina: t.disciplina,
      rotulo: t.rotulo ?? "",
      bitolaMm: t.bitolaMm,
      itemCode: t.itemCode ?? null,
      comprimentoPlantaM: planta / 1e3,
      comprimentoM: real / 1e3,
      desnivelM: desnivel / 1e3,
      formula: desnivel === 0 ? `${(planta / 1e3).toFixed(3)} m em planta` : planta === 0 ? `${(Math.abs(desnivel) / 1e3).toFixed(3)} m de prumada` : emL ? `${(planta / 1e3).toFixed(3)} m em planta + ${(Math.abs(desnivel) / 1e3).toFixed(3)} m de prumada` : `\u221A(${(planta / 1e3).toFixed(3)}\xB2 + ${(Math.abs(desnivel) / 1e3).toFixed(3)}\xB2) m`
    };
  });
  const porBitola = agruparPorBitola(trechos);
  const porTerminal = agruparPorTerminal(model.terminais ?? []);
  const { conexoes } = conexoesDerivadas(model);
  const porConexao = agruparPorConexao(conexoes);
  const porCondutor = agruparPorCondutor(trechos);
  const porQuadro = quadrosQuantificados(model, trechos);
  const somaPiso = ambientes.reduce((s2, a) => s2 + a.areaPisoM2, 0);
  const somaConstruida = model.levels.reduce(
    (soma, nivel) => soma + areaConstruidaMm2(model, nivel) / MM2_PARA_M2,
    0
  );
  return {
    policy,
    kernelVersion,
    ambientes,
    paredes: paredesTodas,
    aberturas: aberturasTodas,
    estruturas: estruturasTodas,
    telhados,
    escadas,
    guardaCorpos,
    muros,
    rodapes,
    revestimentos,
    trechos,
    sobreposicoes,
    conexoes,
    totais: {
      // FASES DE REFORMA (E10.2): o que se DEMOLE e o que FICA, à parte do que se constrói.
      demolicao: resumoDaFase("DEMOLIR"),
      existente: resumoDaFase("EXISTENTE"),
      areaPisoM2: somaPiso,
      areaVaziosM2: ambientes.reduce((soma, a) => soma + (a.areaVazioM2 ?? 0), 0),
      areaConstruidaM2: somaConstruida,
      areaPisoComPerdaM2: somaPiso * (1 + policy.perdaRevestimento),
      // Duas faces: é o que se reveste e se pinta dos dois lados. quant-1.33.0: a soma das DUAS faces medidas, não
      // 2 × "uma face" — o miolo das junções é alvenaria (entra em "uma face" e no volume), mas não tem face.
      areaParedeDuasFacesM2: paredes.reduce((s2, p) => s2 + p.areaFaceEsquerdaLiquidaM2 + p.areaFaceDireitaLiquidaM2, 0),
      volumeAlvenariaM3: paredes.reduce((s2, p) => s2 + p.volumeM3, 0),
      areaCortinaM2: paredes.reduce((s2, p) => s2 + (p.cortina?.areaM2 ?? 0), 0),
      comprimentoMontantesM: paredes.reduce((s2, p) => s2 + (p.cortina?.montantesM ?? 0), 0),
      porCortina: ["VIDRO", "ACM", "POLICARBONATO"].map((painel) => {
        const ps = paredes.filter((p) => p.cortina?.painel === painel);
        return { painel, areaM2: ps.reduce((s2, p) => s2 + p.cortina.areaM2, 0), paineis: ps.reduce((s2, p) => s2 + p.cortina.paineis, 0), montantesM: ps.reduce((s2, p) => s2 + p.cortina.montantesM, 0), paredes: ps.length };
      }).filter((x) => x.paredes > 0),
      areaBriseM2: paredes.reduce((s2, p) => s2 + (p.brise?.areaM2 ?? 0), 0),
      laminasDeBrise: paredes.reduce((s2, p) => s2 + (p.brise?.laminas ?? 0), 0),
      porMaterial,
      porAcabamento,
      comprimentoGuardaCorpoM: guardaCorpos.filter((g) => g.tipo === "GUARDA_CORPO").reduce((s2, g) => s2 + g.comprimentoM, 0),
      comprimentoCorrimaoM: guardaCorpos.filter((g) => g.tipo === "CORRIMAO").reduce((s2, g) => s2 + g.comprimentoM, 0),
      porGuardaCorpo,
      comprimentoMuroM: r2(muros.reduce((s2, m) => s2 + m.comprimentoM, 0)),
      areaMuroAlvenariaM2: r2(muros.reduce((s2, m) => s2 + m.areaAlvenariaM2, 0)),
      areaMuroGradeM2: r2(muros.reduce((s2, m) => s2 + m.areaGradeM2, 0)),
      portoesDePedestre: muros.reduce((s2, m) => s2 + m.portoesDePedestre, 0),
      portoesDeGaragem: muros.reduce((s2, m) => s2 + m.portoesDeGaragem, 0),
      // P2.21: os trechos mandam quando existem; senão, o derivado de sempre.
      comprimentoRodapeM: rodapes.length > 0 ? rodapes.reduce((s2, r) => s2 + r.comprimentoM, 0) : ambientes.reduce((s2, a) => s2 + a.comprimentoRodapeM, 0),
      origemDoRodape: rodapes.length > 0 ? "TRECHOS" : "DERIVADO",
      porRodape,
      portas: aberturas.filter((o) => o.tipo === "door").length,
      janelas: aberturas.filter((o) => o.tipo === "window").length,
      vaosLivres: aberturas.filter((o) => o.tipo === "passage").length,
      // Contada à PARTE de `portas`: correr e abrir têm preço e detalhe
      // diferentes, e somá-las devolveria um número que não serve para
      // comprar nada.
      portasDeCorrer: aberturas.filter((o) => o.tipo === "sliding").length,
      areaAberturasM2: aberturas.reduce((s2, o) => s2 + o.areaM2, 0),
      porEsquadria,
      volumeConcretoPilarM3: somaEstrutural(["PILAR"], "volumeConcretoM3"),
      volumeConcretoVigaM3: somaEstrutural(["VIGA"], "volumeConcretoM3"),
      volumeConcretoLajeM3: somaEstrutural(["LAJE"], "volumeConcretoM3"),
      volumeConcretoFundacaoM3: somaEstrutural(FUNDACAO, "volumeConcretoM3"),
      areaFormaPilarM2: somaEstrutural(["PILAR"], "areaFormaM2"),
      areaFormaVigaM2: somaEstrutural(["VIGA"], "areaFormaM2"),
      areaFormaLajeM2: somaEstrutural(["LAJE"], "areaFormaM2"),
      areaFormaFundacaoM2: somaEstrutural(FUNDACAO, "areaFormaM2"),
      comprimentoEstacasM: somaEstrutural(["ESTACA"], "comprimentoM"),
      comprimentoVigasM: somaEstrutural(["VIGA", "VIGA_FUNDACAO"], "comprimentoM"),
      areaLajeM2: somaEstrutural(["LAJE"], "areaPlantaM2"),
      pilares: estruturas.filter((e) => e.kind === "PILAR").length,
      estacas: estruturas.filter((e) => e.kind === "ESTACA").length,
      blocosCoroamento: estruturas.filter((e) => e.kind === "BLOCO_COROAMENTO").length,
      areaTelhadoM2: telhados.reduce((t, a) => t + a.areaRealM2, 0),
      areaTelhadoProjetadaM2: telhados.reduce((t, a) => t + a.areaProjetadaM2, 0),
      aguas: telhados.length,
      areaEscadasM2: escadas.reduce((t, e) => t + e.areaPlantaM2, 0),
      degraus: escadas.reduce((t, e) => t + e.degraus, 0),
      escadas: escadas.length,
      porBitola,
      porTerminal,
      porConexao,
      comprimentoRedeM: trechos.reduce((soma, t) => soma + t.comprimentoM, 0),
      terminais: (model.terminais ?? []).length,
      porCondutor,
      comprimentoCondutorM: porCondutor.reduce((s2, c) => s2 + c.comprimentoM, 0),
      porQuadro,
      quadros: porQuadro.length,
      porDisjuntor: agruparPorDisjuntor(model.circuitos ?? [], model.quadros ?? []),
      drs: drsDoModelo(model).length,
      porDR: agruparPorDR(drsDoModelo(model)),
      dps: (model.quadros ?? []).filter((q) => q.dps).length,
      porDPS: agruparPorDPS((model.quadros ?? []).map((q) => q.dps).filter((d) => !!d))
    }
  };
}

// utils/blueprintKernel/caminhoDoEletroduto.ts
function segmentosDoEletroduto(t, peDireitoMm) {
  const reto = [{ a: t.a, b: t.b, cotaAMm: t.cotaAMm, cotaBMm: t.cotaBMm }];
  if (t.disciplina !== "ELETRICA") return reto;
  const prumada = t.a.x === t.b.x && t.a.y === t.b.y;
  const horizontal = t.cotaAMm === t.cotaBMm;
  if (prumada || horizontal) return reto;
  const distanciaALaje = (cota) => Math.min(Math.abs(cota), Math.abs(peDireitoMm - cota));
  const horizontalEmA = distanciaALaje(t.cotaAMm) <= distanciaALaje(t.cotaBMm);
  return horizontalEmA ? [
    // Corre na cota de A até o ponto B, e sobe/desce em B.
    { a: t.a, b: t.b, cotaAMm: t.cotaAMm, cotaBMm: t.cotaAMm },
    { a: t.b, b: t.b, cotaAMm: t.cotaAMm, cotaBMm: t.cotaBMm }
  ] : [
    // Sobe/desce em A, e corre na cota de B até o ponto B.
    { a: t.a, b: t.a, cotaAMm: t.cotaAMm, cotaBMm: t.cotaBMm },
    { a: t.a, b: t.b, cotaAMm: t.cotaBMm, cotaBMm: t.cotaBMm }
  ];
}

// utils/blueprintRevisao.ts
function rotuloDaRevisao(revisao) {
  return revisao === null ? "desenho atual (n\xE3o publicado)" : `vers\xE3o ${revisao}`;
}
function sufixoDaRevisao(revisao) {
  return revisao === null ? "desenho-atual" : `v${revisao}`;
}

// utils/blueprintNumeracaoDerivada.ts
function numeracaoDerivada(model, prefixoDe) {
  const elevacao = new Map(model.levels.map((l) => [l.id, l.elevationMm]));
  const porPrefixo = /* @__PURE__ */ new Map();
  for (const t of model.terminais ?? []) {
    const p = prefixoDe(t);
    if (!p) continue;
    porPrefixo.set(p, [...porPrefixo.get(p) ?? [], t]);
  }
  const resultado = /* @__PURE__ */ new Map();
  for (const [prefixo, pecas] of porPrefixo) {
    const doPrefixo = new RegExp(`^${prefixo}-(\\d+)$`, "i");
    const reservados = /* @__PURE__ */ new Set();
    for (const t of pecas) {
      const r = t.rotulo?.trim();
      if (!r) continue;
      resultado.set(t.id, { numero: r, origem: "DECLARADO" });
      const m = doPrefixo.exec(r);
      if (m) reservados.add(Number(m[1]));
    }
    const ordenadas = pecas.filter((t) => !t.rotulo?.trim()).sort(
      (a, b) => (elevacao.get(a.levelId) ?? 0) - (elevacao.get(b.levelId) ?? 0) || b.at.y - a.at.y || a.at.x - b.at.x || a.id.localeCompare(b.id)
    );
    let n4 = 1;
    for (const t of ordenadas) {
      while (reservados.has(n4)) n4++;
      resultado.set(t.id, { numero: `${prefixo}-${n4}`, origem: "DERIVADO" });
      n4++;
    }
  }
  return resultado;
}

// utils/blueprintNumeracaoIncendio.ts
var PREFIXO_DA_NUMERACAO = {
  HIDRANTE_SIMPLES: "H",
  HIDRANTE_DUPLO: "H",
  MANGOTINHO: "MG",
  HIDRANTE_RECALQUE: "RR",
  SPRINKLER: "SPK",
  VGA: "VGA",
  CHAVE_FLUXO: "CF",
  BOMBA_INCENDIO: "BI",
  BOMBA_JOCKEY: "BJ",
  PRESSOSTATO: "PS",
  EXTINTOR: "EXT",
  PLACA: "PL",
  LUMINARIA_EMERGENCIA: "LE",
  DETECTOR_FUMACA: "DF",
  DETECTOR_TEMPERATURA: "DT",
  DETECTOR_CHAMA: "DC",
  MANOMETRO: "MN",
  ACIONADOR_MANUAL: "AM",
  AVISADOR: "AV",
  CENTRAL_ALARME: "CA",
  PREVENTIVO_PERSONALIZADO: "PP"
};
function numeracaoDeIncendio(model) {
  return numeracaoDerivada(model, (t) => t.disciplina === "INCENDIO" && t.tipoHidraulico ? PREFIXO_DA_NUMERACAO[t.tipoHidraulico] : null);
}

// utils/blueprintNumeracaoClimatizacao.ts
var PREFIXO_DA_NUMERACAO_CLIMATIZACAO = {
  EVAPORADORA_HI_WALL: "EV",
  EVAPORADORA_PISO_TETO: "EV",
  EVAPORADORA_CASSETE: "EV",
  EVAPORADORA_DUTADA: "EV",
  CONDENSADORA_SPLIT: "CD",
  CONDENSADORA_VRF: "CD",
  DERIVADOR_VRF: "DV",
  COLETOR_VRF: "CV",
  EXAUSTOR_AR: "EX",
  BOMBA_DRENO: "BD",
  PONTO_DRENO: "PD",
  SIFAO_DRENO: "SF",
  CAIXA_DISTRIBUICAO_AR: "CX",
  DIFUSOR: "DF",
  GRELHA_INSUFLAMENTO: "GI",
  GRELHA_RETORNO: "GR",
  BOCAL_AR: "BC",
  TOMADA_AR_EXTERIOR: "TA",
  VENEZIANA_AR: "VN",
  CAIXA_PLENUM: "PL",
  DAMPER: "DP",
  EQUIPAMENTO_CLIMATIZACAO: "EQ"
};
var ehDeClimatizacao = (t) => !!t.tipoHidraulico && TIPOS_DE_CLIMATIZACAO.includes(t.tipoHidraulico);
function numeracaoDeClimatizacao(model) {
  return numeracaoDerivada(model, (t) => ehDeClimatizacao(t) ? PREFIXO_DA_NUMERACAO_CLIMATIZACAO[t.tipoHidraulico] : null);
}

// utils/blueprintRede.ts
var MEDIDAS_PADRAO_QUADRO = {
  larguraMm: 400,
  alturaMm: 300,
  profundidadeMm: 200
};
var MEDIDAS_PADRAO_TERMINAL = {
  larguraMm: 100,
  alturaMm: 100,
  profundidadeMm: 100
};
function medidasDaPeca(peca, padrao) {
  return {
    larguraMm: peca.larguraMm ?? padrao.larguraMm,
    alturaMm: peca.alturaMm ?? padrao.alturaMm,
    profundidadeMm: peca.profundidadeMm ?? padrao.profundidadeMm
  };
}
var medidasDoQuadro = (q) => medidasDaPeca(q, MEDIDAS_PADRAO_QUADRO);
var medidasDoTerminal = (t) => medidasDaPeca(t, MEDIDAS_PADRAO_TERMINAL);
var giroDaPeca = (p) => p.rotacaoGraus ?? 0;
var ROTULO_DA_DISCIPLINA = {
  ELETRICA: "El\xE9trica",
  AGUA_FRIA: "\xC1gua fria",
  AGUA_QUENTE: "\xC1gua quente",
  ESGOTO: "Esgoto",
  MECANICA: "Mec\xE2nica",
  PLUVIAL: "\xC1guas pluviais",
  INCENDIO: "Inc\xEAndio",
  FRIGORIGENA: "Linha frigor\xEDgena",
  DRENO_AC: "Dreno (ar-condicionado)"
};
function comprimentoDoTrecho(t) {
  const planta = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y);
  const desnivel = Math.abs(t.cotaBMm - t.cotaAMm);
  return t.disciplina === "ELETRICA" ? planta + desnivel : Math.hypot(planta, desnivel);
}
function parDaLinha(liquidoMm, succaoMm, isolamentoMm) {
  const raios = [liquidoMm / 2 + isolamentoMm, succaoMm / 2 + isolamentoMm];
  const d = Math.max(...raios) + 5;
  return { raios, deslocamentos: [-d, d] };
}
function ladoDoEixo(eixo) {
  const h = Math.hypot(eixo[0], eixo[1]);
  return h < 1e-6 ? [1, 0, 0] : [-eixo[1] / h, eixo[0] / h, 0];
}
var ROTULO_DO_PONTO_ELETRICO = {
  ILUMINACAO_TETO: "Luz de teto",
  ILUMINACAO_PAREDE: "Arandela",
  ILUMINACAO_PISO: "Luz de piso/jardim",
  TUG: "TUG \u2014 tomada de uso geral",
  TUE: "TUE \u2014 tomada de uso espec\xEDfico",
  DADOS_TELEFONE: "Telefone",
  DADOS_TV: "Antena de TV",
  DADOS_REDE: "Rede (internet)",
  DADOS_USB: "USB",
  LIGACAO_DIRETA: "Liga\xE7\xE3o direta (chuveiro, aquecedor)",
  INTERRUPTOR: "Interruptor",
  AR_CONDICIONADO: "Ar-condicionado (ponto de for\xE7a)",
  MOTOR_BOMBA: "Motor / bomba",
  VENTILADOR_EXAUSTOR: "Ventilador / exaustor",
  PORTAO: "Port\xE3o motorizado",
  CARREGADOR_VE: "Carregador de ve\xEDculo el\xE9trico",
  CAMPAINHA: "Campainha",
  PONTO_ESPERA: "Ponto de espera (equipamento a definir)",
  ATERRAMENTO: "Ponto de aterramento",
  CAIXA_PASSAGEM: "Caixa de passagem (4\xD74 / octogonal)",
  ENTRADA_SERVICO: "Entrada de servi\xE7o (poste / mureta)",
  MEDIDOR: "Medidor de energia"
};

// utils/blueprintUnidades.ts
function dentroDoAmbiente(s2, p) {
  return pointInPolygon(s2.ring, p) && !s2.holes.some((h) => pointInPolygon(h, p));
}

// utils/blueprintZonaUrbanistica.ts
function ordinalDoPavimento(levels, levelId) {
  if (!levelId) return 0;
  const l = levels.find((x) => x.id === levelId);
  if (!l || l.elevationMm < 0) return 0;
  return new Set(levels.filter((x) => x.elevationMm >= 0 && x.elevationMm <= l.elevationMm).map((x) => x.elevationMm)).size;
}

// utils/blueprintUnidadesDoPredio.ts
function andarDoPavimento(levels, levelId) {
  const l = levelId ? levels.find((x) => x.id === levelId) : void 0;
  if (!l) return 0;
  if (l.elevationMm >= 0) return ordinalDoPavimento(levels, l.id) - 1;
  return -new Set(levels.filter((x) => x.elevationMm < 0 && x.elevationMm >= l.elevationMm).map((x) => x.elevationMm)).size;
}
var prefixoPeloAndar = (andar, terreo = "T") => andar < 0 ? `SS${-andar}` : andar === 0 ? terreo : String(andar);
function numeroPeloAndar(numeroDaOrigem, andarDaOrigem, andarDaCopia) {
  const estilo = andarDaOrigem === 0 && numeroDaOrigem.startsWith("TR") ? "TR" : "T";
  const p = prefixoPeloAndar(andarDaOrigem, estilo);
  if (!numeroDaOrigem.startsWith(p)) return null;
  const posicao = numeroDaOrigem.slice(p.length);
  if (!/^\d{2,}$/.test(posicao)) return null;
  return `${prefixoPeloAndar(andarDaCopia, estilo)}${posicao}`;
}
function unidadeNoPavimento(model, unidadeId, levelId) {
  const u = (model.unidades ?? []).find((x) => x.id === unidadeId);
  if (!u) return null;
  const nivel = levelId ? model.levels.find((l) => l.id === levelId) : void 0;
  if (!nivel || nivel.tipoDeId === void 0 || !pavimentosDaUnidade(model, u).has(nivel.tipoDeId)) return { chave: u.uid, numero: u.numero };
  const numero = numeroPeloAndar(u.numero, andarDoPavimento(model.levels, nivel.tipoDeId), andarDoPavimento(model.levels, nivel.id)) ?? `${nivel.name} \xB7 ${u.numero}`;
  return { chave: `${u.uid}:${nivel.uid}`, numero };
}
function pavimentosDaUnidade(model, u) {
  const etiquetas = new Set(u.etiquetaUids);
  const niveis = /* @__PURE__ */ new Set();
  for (const l of model.labels ?? []) if (etiquetas.has(l.uid)) niveis.add(l.levelId);
  for (const a of model.ambientesDeclarados ?? []) if (a.unidadeUid === u.uid) niveis.add(a.levelId);
  return niveis;
}

// utils/blueprintFasesEletricas.ts
var SEGUINTE = { R: "S", S: "T", T: "R" };
function fasesOcupadas(ligacao, fase) {
  const lig = ligacao ?? "FN";
  if (lig === "FFF") return [...FASES_DO_CIRCUITO];
  if (!fase) return [];
  return lig === "FF" ? [fase, SEGUINTE[fase]] : [fase];
}
function rotuloDaFase(ligacao, fase) {
  const f = fasesOcupadas(ligacao, fase);
  if (f.length === 3) return "RST";
  return f.length ? f.join("-") : null;
}
function somarPorFase(itens) {
  const fases = { R: 0, S: 0, T: 0 };
  const semFase = [];
  for (const it of itens) {
    const ocupadas = fasesOcupadas(it.ligacao, it.fase);
    if (ocupadas.length === 0) {
      semFase.push((it.ligacao ?? "FN") === "FF" ? `${it.nome} (F-F)` : it.nome);
      continue;
    }
    for (const f of ocupadas) fases[f] += it.sVA / ocupadas.length;
  }
  return { fases, semFase };
}
function desequilibrioDasFases(fases) {
  const valores = [fases.R, fases.S, fases.T];
  const max = Math.max(...valores);
  return max > 0 ? (max - Math.min(...valores)) / max * 100 : null;
}

// utils/blueprintEletricaDimensionamento.ts
var METODOS_DE_INSTALACAO = ["A1", "A2", "B1", "B2", "C", "D"];
var TABELA_36_COBRE_PVC = [
  [0.5, 7, 7, 7, 7, 9, 8, 9, 8, 10, 9, 12, 10],
  [0.75, 9, 9, 9, 9, 11, 10, 11, 10, 13, 11, 15, 12],
  [1, 11, 10, 11, 10, 14, 12, 13, 12, 15, 14, 18, 15],
  [1.5, 14.5, 13.5, 14, 13, 17.5, 15.5, 16.5, 15, 19.5, 17.5, 22, 18],
  [2.5, 19.5, 18, 18.5, 17.5, 24, 21, 23, 20, 27, 24, 29, 24],
  [4, 26, 24, 25, 23, 32, 28, 30, 27, 36, 32, 38, 31],
  [6, 34, 31, 32, 29, 41, 36, 38, 34, 46, 41, 47, 39],
  [10, 46, 42, 43, 39, 57, 50, 52, 46, 63, 57, 63, 52],
  [16, 61, 56, 57, 52, 76, 68, 69, 62, 85, 76, 81, 67],
  [25, 80, 73, 75, 68, 101, 89, 90, 80, 112, 96, 104, 86],
  [35, 99, 89, 92, 83, 125, 110, 111, 99, 138, 119, 125, 103],
  [50, 119, 108, 110, 99, 151, 134, 133, 118, 168, 144, 148, 122],
  [70, 151, 136, 139, 125, 192, 171, 168, 149, 213, 184, 183, 151],
  [95, 182, 164, 167, 150, 232, 207, 201, 179, 258, 223, 216, 179],
  [120, 210, 188, 192, 172, 269, 239, 232, 206, 299, 259, 246, 203],
  [150, 240, 216, 219, 196, 309, 275, 265, 236, 344, 299, 278, 230],
  [185, 273, 245, 248, 223, 353, 314, 300, 268, 392, 341, 312, 258],
  [240, 321, 286, 291, 261, 415, 370, 351, 313, 461, 403, 361, 297],
  [300, 367, 328, 334, 298, 477, 426, 401, 358, 530, 464, 408, 336],
  [400, 438, 390, 398, 355, 571, 510, 477, 425, 634, 557, 478, 394],
  [500, 502, 447, 456, 406, 656, 587, 545, 486, 729, 642, 540, 445],
  [630, 578, 514, 526, 467, 758, 678, 626, 559, 843, 743, 614, 506],
  [800, 669, 593, 609, 540, 881, 788, 723, 645, 978, 865, 700, 577],
  [1e3, 767, 679, 698, 618, 1012, 906, 827, 738, 1125, 996, 792, 652]
];
var SECOES_NOMINAIS_MM2 = TABELA_36_COBRE_PVC.map((l) => l[0]);
function colunaDaTabela36(metodo, condutoresCarregados2) {
  return 1 + METODOS_DE_INSTALACAO.indexOf(metodo) * 2 + (condutoresCarregados2 === 3 ? 1 : 0);
}
function izDeTabelaA(secaoMm2, metodo, condutoresCarregados2) {
  const linha = TABELA_36_COBRE_PVC.find((l) => l[0] === secaoMm2);
  return linha ? linha[colunaDaTabela36(metodo, condutoresCarregados2)] : null;
}
var TABELA_40_PVC_AMBIENTE = [
  [10, 1.22],
  [15, 1.17],
  [20, 1.12],
  [25, 1.06],
  [30, 1],
  [35, 0.94],
  [40, 0.87],
  [45, 0.79],
  [50, 0.71],
  [55, 0.61],
  [60, 0.5]
];
var TABELA_40_PVC_SOLO = [
  [10, 1.1],
  [15, 1.05],
  [20, 1],
  [25, 0.95],
  [30, 0.89],
  [35, 0.84],
  [40, 0.77],
  [45, 0.71],
  [50, 0.63],
  [55, 0.55],
  [60, 0.45]
];
function fatorDeTemperatura(temperaturaC, metodo) {
  const tabela = metodo === "D" ? TABELA_40_PVC_SOLO : TABELA_40_PVC_AMBIENTE;
  for (const [t, f] of tabela) if (temperaturaC <= t) return f;
  return null;
}
function fatorDeAgrupamento(numeroDeCircuitos) {
  const n4 = Math.max(1, Math.floor(numeroDeCircuitos));
  if (n4 <= 8) return [1, 0.8, 0.7, 0.65, 0.6, 0.57, 0.54, 0.52][n4 - 1];
  if (n4 <= 11) return 0.5;
  if (n4 <= 15) return 0.45;
  if (n4 <= 19) return 0.41;
  return 0.38;
}
var SECAO_MINIMA_POR_USO_MM2 = {
  ILUMINACAO: 1.5,
  FORCA: 2.5
};
function secaoMinimaPorUsoMm2(uso, hip) {
  return uso === "TUE" ? Math.max(SECAO_MINIMA_POR_USO_MM2.FORCA, hip.secaoMinimaTueMm2) : SECAO_MINIMA_POR_USO_MM2[uso];
}
function secaoMinimaDaNormaMm2(uso) {
  return uso === "ILUMINACAO" ? SECAO_MINIMA_POR_USO_MM2.ILUMINACAO : SECAO_MINIMA_POR_USO_MM2.FORCA;
}
var ROTULO_DO_USO = {
  ILUMINACAO: "ilumina\xE7\xE3o",
  FORCA: "for\xE7a (tomadas)",
  TUE: "TUE / liga\xE7\xE3o direta"
};
var TIPOS_DE_USO_ESPECIFICO = /* @__PURE__ */ new Set([
  "TUE",
  "LIGACAO_DIRETA",
  "AR_CONDICIONADO",
  "MOTOR_BOMBA",
  "VENTILADOR_EXAUSTOR",
  "PORTAO",
  "CARREGADOR_VE",
  "PONTO_ESPERA"
]);
var TIPOS_SEM_CARGA = /* @__PURE__ */ new Set(["INTERRUPTOR", "ATERRAMENTO", "CAIXA_PASSAGEM", "ENTRADA_SERVICO", "MEDIDOR"]);
function usoDoCircuito(pontos) {
  if (pontos.length === 0) return null;
  if (pontos.some((p) => p.tipoEletrico && TIPOS_DE_USO_ESPECIFICO.has(p.tipoEletrico))) return "TUE";
  const ehForca = pontos.some(
    (p) => p.tipoEletrico && !p.tipoEletrico.startsWith("ILUMINACAO") && !TIPOS_SEM_CARGA.has(p.tipoEletrico)
  );
  return ehForca ? "FORCA" : "ILUMINACAO";
}
function sugerirCurva(pontos) {
  const motor = /* @__PURE__ */ new Set(["MOTOR_BOMBA", "AR_CONDICIONADO", "VENTILADOR_EXAUSTOR", "PORTAO"]);
  return pontos.some((p) => p.tipoEletrico && motor.has(p.tipoEletrico)) ? "D" : "C";
}
var DPS_PADRAO = { classe: "II", upKv: 1.5, inKa: 20, disjuntorDesconexaoA: 20 };
var SERIE_COMERCIAL_DE_DR_A = [25, 40, 63, 80, 100, 125];
var DIAMETRO_EXTERNO_CONDUTOR_MM = [
  [1.5, 3],
  [2.5, 3.6],
  [4, 4.2],
  [6, 4.8],
  [10, 6],
  [16, 7.2],
  [25, 9],
  [35, 10.2],
  [50, 12],
  [70, 13.8],
  [95, 16]
];
var DIAMETRO_INTERNO_ELETRODUTO_MM = [
  [16, 13.3],
  [20, 17.4],
  [25, 22.4],
  [32, 29.4],
  [40, 36.4],
  [50, 46.3],
  [60, 55.7],
  [75, 71],
  [85, 80.9]
];
var SERIE_COMERCIAL_DE_DISJUNTORES_A = [10, 16, 20, 25, 32, 40, 50, 63, 73, 80, 100, 125, 160, 200];
var HIPOTESES_PADRAO = {
  metodoDeInstalacao: "B1",
  temperaturaAmbienteC: 30,
  circuitosAgrupados: 1,
  rhoOhmMm2PorM: 0.0206,
  limiteQuedaTerminalPct: 4,
  catalogoDeDisjuntoresA: SERIE_COMERCIAL_DE_DISJUNTORES_A,
  secaoMinimaTueMm2: 4,
  demanda: { nome: "sem demanda (1,00)", ILUMINACAO: 1, TUG: 1, FORCA: 1, MOTOR: 1 },
  limiteQuedaTotalPct: 5,
  desequilibrioMaxPct: 10,
  diametroExternoCondutorMm: DIAMETRO_EXTERNO_CONDUTOR_MM,
  diametroInternoEletrodutoMm: DIAMETRO_INTERNO_ELETRODUTO_MM,
  catalogoDeDrA: SERIE_COMERCIAL_DE_DR_A,
  maxCircuitosPorDR: 5,
  exposicaoARaios: "NAO_AVALIADA",
  dpsPadrao: DPS_PADRAO,
  ikEntradaKa: 4.5,
  origemComTransformador: false,
  padraoDeEntrada: "GENERICO",
  diversidade: "SEM",
  textosDoMemorial: {}
};
var FATORES_DE_DIVERSIDADE = [
  { id: "SEM", nome: "sem diversidade (1,00)", fonte: null, conferir: "demanda do condom\xEDnio = soma das unidades; conservador", fator: () => 1 },
  {
    id: "GENERICO",
    nome: "gen\xE9rico \u2014 hip\xF3tese de projeto",
    fonte: null,
    // Fórmula usual de projeto para residências (cai de 1,00 em 1 unidade para ~0,55 em 100): HIPÓTESE.
    conferir: "f\xF3rmula 0,5 + 0,5/\u221An, sem fonte normativa \u2014 CONFERIR na norma da concession\xE1ria (CODI/NT)",
    fator: (n4) => n4 <= 1 ? 1 : Math.round((0.5 + 0.5 / Math.sqrt(n4)) * 1e3) / 1e3
  }
];
function fatorDeDiversidade(id) {
  return FATORES_DE_DIVERSIDADE.find((f) => f.id === id) ?? FATORES_DE_DIVERSIDADE[0];
}
function condutoresCarregados(ligacao) {
  return ligacao === "FFF" ? 3 : 2;
}
function correnteDeProjetoA(sVA, tensaoV, ligacao) {
  if (tensaoV <= 0) return 0;
  return ligacao === "FFF" ? sVA / (Math.sqrt(3) * tensaoV) : sVA / tensaoV;
}
function capacidadeCorrigidaA(secaoMm2, hip, ligacao) {
  const tabela = izDeTabelaA(secaoMm2, hip.metodoDeInstalacao, condutoresCarregados(ligacao));
  const ft = fatorDeTemperatura(hip.temperaturaAmbienteC, hip.metodoDeInstalacao);
  if (tabela == null || ft == null) return null;
  return tabela * ft * fatorDeAgrupamento(hip.circuitosAgrupados);
}
function secaoMinima(ibA, hip, ligacao, uso) {
  const minimoPorUso = uso ? secaoMinimaPorUsoMm2(uso, hip) : 0;
  const menorDisjuntor = [...hip.catalogoDeDisjuntoresA].sort((a, b) => a - b).find((inA) => inA >= ibA) ?? null;
  const izNecessaria = Math.max(ibA, menorDisjuntor ?? 0);
  for (const secao of SECOES_NOMINAIS_MM2) {
    if (secao < minimoPorUso) continue;
    const iz = capacidadeCorrigidaA(secao, hip, ligacao);
    if (iz == null) return null;
    if (iz >= izNecessaria) {
      const menores = SECOES_NOMINAIS_MM2.filter((s2) => s2 < secao).reverse();
      const izDa = (s2) => capacidadeCorrigidaA(s2, hip, ligacao) ?? 0;
      const atendeTudoMenor = menores.find((s2) => izDa(s2) >= izNecessaria);
      const atendeIbMenor = menores.find((s2) => izDa(s2) >= ibA);
      const criterio = atendeTudoMenor != null ? "USO" : atendeIbMenor != null ? "DISJUNTOR" : "CORRENTE";
      return { secaoMm2: secao, izA: iz, criterio };
    }
  }
  return null;
}
function disjuntorSugeridoA(ibA, izA, catalogo) {
  const ordenado = [...catalogo].sort((a, b) => a - b);
  return ordenado.find((inA) => inA >= ibA && inA <= izA) ?? null;
}
function quedaDeTensaoPct(ibA, comprimentoM, secaoMm2, tensaoV, ligacao, rhoOhmMm2PorM) {
  if (secaoMm2 <= 0 || tensaoV <= 0) return 0;
  const k = ligacao === "FFF" ? Math.sqrt(3) : 2;
  return k * rhoOhmMm2PorM * comprimentoM * ibA / (secaoMm2 * tensaoV) * 100;
}
var chaveDePonta = (x, y, cota) => `${x},${y},${cota}`;
function comprimentoDoCircuito(model, circuito) {
  const quadro = (model.quadros ?? []).find((q) => q.id === circuito.quadroId);
  if (!quadro) return null;
  const trechos = (model.trechos ?? []).filter((t) => (t.circuitoIds ?? []).includes(circuito.id));
  const pontos = (model.terminais ?? []).filter((t) => t.circuitoId === circuito.id);
  const arestas = /* @__PURE__ */ new Map();
  const ligar = (de, para, metros3) => {
    arestas.set(de, [...arestas.get(de) ?? [], { para, metros: metros3 }]);
  };
  for (const t of trechos) {
    const a = chaveDePonta(t.a.x, t.a.y, t.cotaAMm);
    const b = chaveDePonta(t.b.x, t.b.y, t.cotaBMm);
    const metros3 = comprimentoDoTrecho(t) / 1e3;
    ligar(a, b, metros3);
    ligar(b, a, metros3);
  }
  const partidas = [...arestas.keys()].filter((k) => k.startsWith(`${quadro.at.x},${quadro.at.y},`));
  if (partidas.length > 0) {
    let maior = 0;
    const visitar = (no, acumulado, visitados) => {
      maior = Math.max(maior, acumulado);
      for (const { para, metros: metros3 } of arestas.get(no) ?? []) {
        if (visitados.has(para)) continue;
        visitados.add(para);
        visitar(para, acumulado + metros3, visitados);
        visitados.delete(para);
      }
    };
    for (const p of partidas) visitar(p, 0, /* @__PURE__ */ new Set([p]));
    return { metros: maior, origem: "ELETRODUTOS" };
  }
  if (pontos.length === 0) return null;
  const metros2 = Math.max(
    ...pontos.map(
      (p) => (Math.hypot(p.at.x - quadro.at.x, p.at.y - quadro.at.y) + Math.abs(p.cotaMm - quadro.cotaMm)) / 1e3
    )
  );
  return { metros: metros2, origem: "ESTIMADO" };
}
var n1 = (v) => v.toFixed(1).replace(".", ",");
var mm22 = (v) => String(v).replace(".", ",");
var CIRCUITO_GUARDADO = null;
function preDimensionarCircuito(model, circuito, hipDeclaradas = HIPOTESES_PADRAO) {
  if (!CIRCUITO_GUARDADO) return preDimensionarCircuitoSemGuardar(model, circuito, hipDeclaradas);
  let porHip = CIRCUITO_GUARDADO.get(model);
  if (!porHip) CIRCUITO_GUARDADO.set(model, porHip = /* @__PURE__ */ new WeakMap());
  let porCircuito = porHip.get(hipDeclaradas);
  if (!porCircuito) porHip.set(hipDeclaradas, porCircuito = /* @__PURE__ */ new WeakMap());
  let r = porCircuito.get(circuito);
  if (!r) porCircuito.set(circuito, r = preDimensionarCircuitoSemGuardar(model, circuito, hipDeclaradas));
  return r;
}
function preDimensionarCircuitoSemGuardar(model, circuito, hipDeclaradas) {
  const hip = { ...hipDeclaradas, circuitosAgrupados: agrupamentoDoCircuito(model, circuito.id, hipDeclaradas) };
  const pontos = (model.terminais ?? []).filter((t) => t.circuitoId === circuito.id && t.tipoEletrico !== "INTERRUPTOR");
  const comPotencia = pontos.filter((t) => t.potenciaW != null);
  const sVA = comPotencia.reduce((s2, t) => s2 + t.potenciaW, 0);
  const ligacao = circuito.ligacao ?? "FN";
  const tensaoV = circuito.tensaoV ?? null;
  const uso = usoDoCircuito(pontos);
  const achados = [];
  const naoAvaliado = [];
  const secaoDeclaradaMm2 = circuito.secaoMm2 ?? null;
  const disjuntorDeclaradoA = circuito.disjuntorA ?? null;
  const base = {
    circuitoId: circuito.id,
    nome: circuito.nome,
    ligacao,
    tensaoV,
    sVA,
    pontos: pontos.length,
    pontosSemPotencia: pontos.length - comPotencia.length,
    uso,
    ibA: null,
    secaoCalculada: null,
    secaoDeclaradaMm2,
    ...(() => {
      const sec = secoesDosCondutores(circuito, secaoDeclaradaMm2 ?? null);
      return { secaoNeutroMm2: sec.neutroMm2, secaoPeMm2: sec.peMm2, neutroDerivado: sec.neutroDerivado, peDerivado: sec.peDerivado };
    })(),
    izDeclaradaA: null,
    disjuntorSugeridoA: null,
    disjuntorDeclaradoA,
    curvaDeclarada: circuito.curva ?? null,
    curvaSugerida: sugerirCurva(pontos),
    reserva: circuito.reserva === true,
    comprimento: comprimentoDoCircuito(model, circuito),
    quedaPct: null,
    secaoParaQuedaMm2: null,
    achados,
    naoAvaliado
  };
  if (pontos.length - comPotencia.length > 0) {
    naoAvaliado.push(`${pontos.length - comPotencia.length} ponto(s) sem pot\xEAncia \u2014 IB \xE9 um piso, n\xE3o o valor`);
  }
  if (tensaoV == null) {
    naoAvaliado.push("sem tens\xE3o declarada \u2014 nada se calcula");
    return base;
  }
  if (pontos.length === 0) {
    naoAvaliado.push(circuito.reserva ? "circuito de reserva (sem pontos, por desenho)" : "circuito sem pontos");
    return base;
  }
  const ibA = correnteDeProjetoA(sVA, tensaoV, ligacao);
  base.ibA = ibA;
  const calc = secaoMinima(ibA, hip, ligacao, uso);
  base.secaoCalculada = calc;
  if (secaoDeclaradaMm2 == null && calc) {
    const sec = secoesDosCondutores(circuito, calc.secaoMm2);
    base.secaoNeutroMm2 = sec.neutroMm2;
    base.secaoPeMm2 = sec.peMm2;
  }
  if (!calc) {
    naoAvaliado.push("IB acima da maior se\xE7\xE3o da Tabela 36 ou temperatura sem fator");
  }
  if (secaoDeclaradaMm2 != null) {
    const izDecl = capacidadeCorrigidaA(secaoDeclaradaMm2, hip, ligacao);
    base.izDeclaradaA = izDecl;
    if (izDecl == null) {
      naoAvaliado.push(`se\xE7\xE3o declarada ${mm22(secaoDeclaradaMm2)} mm\xB2 n\xE3o \xE9 nominal da Tabela 36`);
    } else {
      if (izDecl < ibA) {
        achados.push({
          nivel: "FALTA",
          referencia: "6.2.6.1.2 a) / Tab. 36",
          mensagem: `se\xE7\xE3o ${mm22(secaoDeclaradaMm2)} mm\xB2 conduz ${n1(izDecl)} A, abaixo de IB ${n1(ibA)} A${calc ? ` \u2014 m\xEDnimo ${mm22(calc.secaoMm2)} mm\xB2` : ""}`
        });
      }
      if (uso) {
        const minimoNorma = secaoMinimaDaNormaMm2(uso);
        const minimoUso = secaoMinimaPorUsoMm2(uso, hip);
        if (secaoDeclaradaMm2 < minimoUso) {
          const abaixoDaNorma = secaoDeclaradaMm2 < minimoNorma;
          achados.push({
            nivel: abaixoDaNorma ? "FALTA" : "AVISO",
            referencia: abaixoDaNorma ? "6.2.6.1.1 / Tab. 47" : "hip\xF3tese \xB7 TUE",
            mensagem: `circuito de ${ROTULO_DO_USO[uso]} pede no m\xEDnimo ${mm22(minimoUso)} mm\xB2${abaixoDaNorma ? "" : " (hip\xF3tese)"}; declarado ${mm22(secaoDeclaradaMm2)}`
          });
        }
      }
    }
  }
  const izReferencia = base.izDeclaradaA ?? calc?.izA ?? null;
  if (izReferencia != null) {
    base.disjuntorSugeridoA = disjuntorSugeridoA(ibA, izReferencia, hip.catalogoDeDisjuntoresA);
    if (base.disjuntorSugeridoA == null && calc && calc.izA !== izReferencia) {
      base.disjuntorSugeridoA = disjuntorSugeridoA(ibA, calc.izA, hip.catalogoDeDisjuntoresA);
    }
    if (disjuntorDeclaradoA != null) {
      if (disjuntorDeclaradoA < ibA) {
        achados.push({
          nivel: "FALTA",
          referencia: "5.3.4.1",
          mensagem: `disjuntor ${disjuntorDeclaradoA} A abaixo de IB ${n1(ibA)} A \u2014 desarma em uso normal`
        });
      } else if (disjuntorDeclaradoA > izReferencia) {
        achados.push({
          nivel: "FALTA",
          referencia: "5.3.4.1",
          mensagem: `disjuntor ${disjuntorDeclaradoA} A acima da capacidade do condutor (${n1(izReferencia)} A) \u2014 n\xE3o protege contra sobrecarga`
        });
      }
    }
  }
  const secaoParaQueda = secaoDeclaradaMm2 ?? calc?.secaoMm2 ?? null;
  if (base.comprimento && secaoParaQueda != null) {
    const queda = quedaDeTensaoPct(ibA, base.comprimento.metros, secaoParaQueda, tensaoV, ligacao, hip.rhoOhmMm2PorM);
    base.quedaPct = queda;
    if (queda > hip.limiteQuedaTerminalPct) {
      const atende = SECOES_NOMINAIS_MM2.find(
        (s2) => s2 > secaoParaQueda && quedaDeTensaoPct(ibA, base.comprimento.metros, s2, tensaoV, ligacao, hip.rhoOhmMm2PorM) <= hip.limiteQuedaTerminalPct
      );
      base.secaoParaQuedaMm2 = atende ?? null;
      achados.push({
        nivel: "FALTA",
        referencia: "6.2.7",
        mensagem: `queda de ${n1(queda)} % em ${n1(base.comprimento.metros)} m (${base.comprimento.origem === "ESTIMADO" ? "estimado sem eletroduto" : "pelos eletrodutos"}), limite ${hip.limiteQuedaTerminalPct} %${atende ? ` \u2014 ${mm22(atende)} mm\xB2 atenderia` : ""}`
      });
    }
    if (base.comprimento.origem === "ESTIMADO") {
      naoAvaliado.push("comprimento estimado em planta \u2014 a rede do circuito n\xE3o chega ao quadro");
    }
  } else if (!base.comprimento) {
    naoAvaliado.push("sem comprimento \u2014 nem eletroduto nem ponto para estimar");
  }
  return base;
}
function preDimensionarQuadro(model, quadroId, hip = HIPOTESES_PADRAO) {
  return (model.circuitos ?? []).filter((c) => c.quadroId === quadroId).sort((a, b) => a.nome.localeCompare(b.nome)).map((c) => preDimensionarCircuito(model, c, hip));
}
var TIPOS_COM_MOTOR = /* @__PURE__ */ new Set(["AR_CONDICIONADO", "MOTOR_BOMBA", "VENTILADOR_EXAUSTOR", "PORTAO"]);
function grupoDeCarga(tipoEletrico) {
  if (!tipoEletrico || TIPOS_SEM_CARGA.has(tipoEletrico)) return null;
  if (tipoEletrico.startsWith("ILUMINACAO")) return "ILUMINACAO";
  if (TIPOS_COM_MOTOR.has(tipoEletrico)) return "MOTOR";
  if (tipoEletrico === "TUE" || tipoEletrico === "LIGACAO_DIRETA" || tipoEletrico === "CARREGADOR_VE" || tipoEletrico === "PONTO_ESPERA") return "FORCA";
  return "TUG";
}
function limiteQuedaTotalEfetivoPct(hip) {
  return hip.origemComTransformador ? Math.max(7, hip.limiteQuedaTotalPct) : hip.limiteQuedaTotalPct;
}
function comprimentoEntreQuadros(model, de, para) {
  const arestas = /* @__PURE__ */ new Map();
  const ligar = (a, b, metros2) => arestas.set(a, [...arestas.get(a) ?? [], { para: b, metros: metros2 }]);
  for (const t of (model.trechos ?? []).filter((x) => x.disciplina === "ELETRICA")) {
    const a = chaveDePonta(t.a.x, t.a.y, t.cotaAMm);
    const b = chaveDePonta(t.b.x, t.b.y, t.cotaBMm);
    const metros2 = comprimentoDoTrecho(t) / 1e3;
    ligar(a, b, metros2);
    ligar(b, a, metros2);
  }
  const pontasEm = (q) => {
    const noXY = [...arestas.keys()].filter((k) => k.startsWith(`${q.at.x},${q.at.y},`));
    const naCota = noXY.filter((k) => k === chaveDePonta(q.at.x, q.at.y, q.cotaMm));
    return naCota.length ? naCota : noXY;
  };
  const partidas = pontasEm(de);
  const chegadas = new Set(pontasEm(para));
  if (partidas.length === 0 || chegadas.size === 0) return null;
  const dist = new Map(partidas.map((p) => [p, 0]));
  const fila = [...partidas];
  while (fila.length) {
    fila.sort((x, y) => (dist.get(x) ?? Infinity) - (dist.get(y) ?? Infinity));
    const no = fila.shift();
    const d = dist.get(no) ?? Infinity;
    for (const { para: viz, metros: metros2 } of arestas.get(no) ?? []) {
      const nd = d + metros2;
      if (nd < (dist.get(viz) ?? Infinity)) {
        dist.set(viz, nd);
        if (!fila.includes(viz)) fila.push(viz);
      }
    }
  }
  const melhores = [...chegadas].map((c) => dist.get(c)).filter((v) => v != null && Number.isFinite(v));
  return melhores.length ? Math.min(...melhores) : null;
}
function ligacaoDoQuadro(quadro, circuitos) {
  if (quadro.ligacao) return { ligacao: quadro.ligacao, deduzida: false };
  if (circuitos.some((c) => c.ligacao === "FFF")) return { ligacao: "FFF", deduzida: true };
  if (circuitos.some((c) => c.ligacao === "FF")) return { ligacao: "FF", deduzida: true };
  return { ligacao: "FN", deduzida: true };
}
function tensaoDoQuadro(quadro, circuitos) {
  if (quadro.tensaoV) return quadro.tensaoV;
  const contagem = /* @__PURE__ */ new Map();
  for (const c of circuitos) if (c.tensaoV) contagem.set(c.tensaoV, (contagem.get(c.tensaoV) ?? 0) + 1);
  let melhor = null;
  let n4 = 0;
  for (const [v, k] of contagem) if (k > n4) melhor = v, n4 = k;
  return melhor;
}
var PRE_DIM_GUARDADO = null;
function preDimensionarQuadroCompleto(model, quadroId, hip = HIPOTESES_PADRAO, visitados = /* @__PURE__ */ new Set(), comCadeia = true) {
  if (!PRE_DIM_GUARDADO) return preDimensionarQuadroCompletoSemGuardar(model, quadroId, hip, visitados, comCadeia);
  let porHip = PRE_DIM_GUARDADO.get(model);
  if (!porHip) PRE_DIM_GUARDADO.set(model, porHip = /* @__PURE__ */ new WeakMap());
  let porQuadro = porHip.get(hip);
  if (!porQuadro) porHip.set(hip, porQuadro = /* @__PURE__ */ new Map());
  const chave = `${quadroId}|${comCadeia ? 1 : 0}`;
  if (!porQuadro.has(chave)) porQuadro.set(chave, preDimensionarQuadroCompletoSemGuardar(model, quadroId, hip, visitados, comCadeia));
  return porQuadro.get(chave);
}
function preDimensionarQuadroCompletoSemGuardar(model, quadroId, hip, visitados, comCadeia) {
  const quadro = (model.quadros ?? []).find((q) => q.id === quadroId);
  if (!quadro) return null;
  const pai = quadro.quadroPaiId ? (model.quadros ?? []).find((q) => q.id === quadro.quadroPaiId) ?? null : null;
  const circuitosDoQuadro = (model.circuitos ?? []).filter((c) => c.quadroId === quadroId);
  const circuitos = preDimensionarQuadro(model, quadroId, hip);
  const achados = [];
  const naoAvaliado = [];
  const porGrupoVA = { ILUMINACAO: 0, TUG: 0, FORCA: 0, MOTOR: 0 };
  let semPotencia = 0;
  for (const t of model.terminais ?? []) {
    if (t.disciplina !== "ELETRICA" || !t.circuitoId) continue;
    if (!circuitosDoQuadro.some((c) => c.id === t.circuitoId)) continue;
    const g = grupoDeCarga(t.tipoEletrico);
    if (!g) continue;
    if (t.potenciaW == null) {
      semPotencia++;
      continue;
    }
    porGrupoVA[g] += t.potenciaW;
  }
  if (semPotencia > 0) naoAvaliado.push(`${semPotencia} ponto(s) sem pot\xEAncia fora da soma do quadro`);
  const sInstaladaPropriaVA = porGrupoVA.ILUMINACAO + porGrupoVA.TUG + porGrupoVA.FORCA + porGrupoVA.MOTOR;
  const demanda = hip.demanda;
  const sDemandadaPropriaVA = porGrupoVA.ILUMINACAO * demanda.ILUMINACAO + porGrupoVA.TUG * demanda.TUG + porGrupoVA.FORCA * demanda.FORCA + porGrupoVA.MOTOR * (demanda.MOTOR ?? 1);
  const proximos = /* @__PURE__ */ new Set([...visitados, quadroId]);
  const filhos = (model.quadros ?? []).filter((f) => f.quadroPaiId === quadroId && !proximos.has(f.id)).map((f) => {
    const r = preDimensionarQuadroCompleto(model, f.id, hip, proximos, false);
    if (!r) return null;
    return {
      quadroId: f.id,
      nome: f.nome,
      tipo: r.tipo,
      ligacao: r.ligacao,
      tensaoV: r.tensaoV,
      sInstaladaVA: r.sInstaladaVA,
      sDemandadaVA: r.sDemandadaVA,
      ibA: r.ibA,
      secaoMm2: r.secaoCalculada?.secaoMm2 ?? null,
      disjuntorGeralA: r.disjuntorGeralA,
      circuitos: r.circuitos.length,
      faltas: r.achados.filter((a) => a.nivel === "FALTA").length + r.circuitos.reduce((s2, c) => s2 + c.achados.filter((a) => a.nivel === "FALTA").length, 0),
      unidade: r.unidade
    };
  }).filter((f) => !!f);
  const sInstaladaVA = sInstaladaPropriaVA + filhos.reduce((s2, f) => s2 + f.sInstaladaVA, 0);
  const filhosDeUnidade = filhos.filter((f) => f.unidade != null);
  const unidadesAtendidas = new Set(filhosDeUnidade.map((f) => f.unidade)).size;
  const fator = unidadesAtendidas > 0 ? fatorDeDiversidade(hip.diversidade).fator(unidadesAtendidas) : 1;
  const sDemandadaUnidadesVA = filhosDeUnidade.reduce((s2, f) => s2 + f.sDemandadaVA, 0) * fator;
  const sDemandadaServicoVA = sDemandadaPropriaVA + filhos.filter((f) => f.unidade == null).reduce((s2, f) => s2 + f.sDemandadaVA, 0);
  const sDemandadaVA = sDemandadaUnidadesVA + sDemandadaServicoVA;
  const alimentadorDerivadoM = pai ? comprimentoEntreQuadros(model, pai, quadro) : null;
  const alimentadorM = quadro.alimentadorM != null && quadro.alimentadorM > 0 ? quadro.alimentadorM : alimentadorDerivadoM;
  const alimentadorOrigem = quadro.alimentadorM != null && quadro.alimentadorM > 0 ? "DECLARADO" : alimentadorDerivadoM != null ? "ELETRODUTOS" : null;
  const { ligacao, deduzida } = ligacaoDoQuadro(quadro, circuitosDoQuadro);
  const tensaoV = tensaoDoQuadro(quadro, circuitosDoQuadro);
  if (deduzida) naoAvaliado.push(`liga\xE7\xE3o do quadro n\xE3o declarada \u2014 assumida ${ligacao} pelos circuitos`);
  const base = {
    quadroId,
    nome: quadro.nome,
    circuitos,
    porGrupoVA,
    sInstaladaVA,
    sDemandadaVA,
    demanda,
    ligacao,
    tensaoV,
    ligacaoDeduzida: deduzida,
    ibA: null,
    secaoCalculada: null,
    disjuntorGeralA: null,
    quedaAlimentadorPct: null,
    quedaTotalMaxPct: null,
    fases: null,
    desequilibrioPct: null,
    achados,
    naoAvaliado,
    tipo: quadro.tipo ?? "QD",
    paiNome: pai?.nome ?? null,
    filhos,
    sDemandadaPropriaVA,
    alimentadorM,
    alimentadorOrigem,
    cadeia: [],
    quedaAcumuladaPct: null,
    limiteQuedaEfetivoPct: limiteQuedaTotalEfetivoPct(hip),
    // 0.106.0: o número da unidade NO ANDAR do quadro (a cópia do 5º é a "501", não a "101" da origem).
    unidade: quadro.unidadeId ? unidadeNoPavimento(model, quadro.unidadeId, quadro.levelId)?.numero ?? null : null,
    unidadesAtendidas,
    fatorDeDiversidade: fator,
    sDemandadaUnidadesVA,
    sDemandadaServicoVA
  };
  if (tensaoV == null) {
    naoAvaliado.push("sem tens\xE3o no quadro nem nos circuitos \u2014 alimentador n\xE3o calculado");
  } else if (sDemandadaVA > 0) {
    const ibA = correnteDeProjetoA(sDemandadaVA, tensaoV, ligacao);
    base.ibA = ibA;
    base.secaoCalculada = secaoMinima(ibA, hip, ligacao, "FORCA");
    if (base.secaoCalculada) {
      base.disjuntorGeralA = disjuntorSugeridoA(ibA, base.secaoCalculada.izA, hip.catalogoDeDisjuntoresA);
      if (alimentadorM != null && alimentadorM > 0) {
        const queda = quedaDeTensaoPct(ibA, alimentadorM, base.secaoCalculada.secaoMm2, tensaoV, ligacao, hip.rhoOhmMm2PorM);
        base.quedaAlimentadorPct = queda;
        const piorTerminal = Math.max(0, ...circuitos.map((c) => c.quedaPct ?? 0));
        const acima = comCadeia ? cadeiaDeQuadros(model, quadroId).reverse() : [];
        const cadeia = acima.map((p) => {
          const r = preDimensionarQuadroCompleto(model, p.id, hip, /* @__PURE__ */ new Set(), false);
          return { quadroId: p.id, nome: p.nome, quedaAlimentadorPct: r?.quedaAlimentadorPct ?? null };
        });
        cadeia.push({ quadroId, nome: quadro.nome, quedaAlimentadorPct: queda });
        base.cadeia = cadeia;
        const eloSemQueda = cadeia.find((e) => e.quedaAlimentadorPct == null);
        base.quedaAcumuladaPct = eloSemQueda ? null : cadeia.reduce((s2, e) => s2 + (e.quedaAlimentadorPct ?? 0), 0);
        const limite = base.limiteQuedaEfetivoPct;
        if (eloSemQueda) {
          base.quedaTotalMaxPct = queda + piorTerminal;
          naoAvaliado.push(`queda at\xE9 a origem incompleta \u2014 ${eloSemQueda.nome} sem comprimento de alimentador; avaliado s\xF3 deste quadro para baixo`);
          if (base.quedaTotalMaxPct > limite) {
            achados.push({ nivel: "FALTA", referencia: "6.2.7.1", mensagem: `queda deste quadro ao pior ponto ${n1(base.quedaTotalMaxPct)} % (alimentador ${n1(queda)} % + terminal ${n1(piorTerminal)} %) j\xE1 passa do limite ${n1(limite)} %` });
          }
        } else {
          base.quedaTotalMaxPct = (base.quedaAcumuladaPct ?? 0) + piorTerminal;
          if (base.quedaTotalMaxPct > limite) {
            const elos = cadeia.map((e) => `${e.nome} ${n1(e.quedaAlimentadorPct ?? 0)} %`).join(" + ");
            achados.push({
              nivel: "FALTA",
              referencia: "6.2.7.1",
              mensagem: `queda da origem ao pior ponto ${n1(base.quedaTotalMaxPct)} % (${elos} + terminal ${n1(piorTerminal)} %), limite ${n1(limite)} %${hip.origemComTransformador ? " (transformador pr\xF3prio)" : ""}`
            });
          }
        }
      } else {
        naoAvaliado.push(pai ? `comprimento do alimentador n\xE3o declarado e sem eletroduto entre ${pai.nome} e este quadro \u2014 queda da origem n\xE3o calculada` : "comprimento do alimentador n\xE3o declarado \u2014 queda da origem n\xE3o calculada");
      }
    } else {
      naoAvaliado.push("IB do alimentador acima da Tabela 36 ou temperatura sem fator");
    }
  }
  if (ligacao === "FFF") {
    const { fases, semFase } = somarPorFase(
      circuitosDoQuadro.map((c) => ({ nome: c.nome, ligacao: c.ligacao, fase: c.fase, sVA: circuitos.find((x) => x.circuitoId === c.id)?.sVA ?? 0 }))
    );
    base.fases = fases;
    if (semFase.length > 0) naoAvaliado.push(`fora do balanceamento (sem fase): ${semFase.join(", ")}`);
    const deseq = desequilibrioDasFases(fases);
    if (deseq != null) {
      base.desequilibrioPct = deseq;
      if (base.desequilibrioPct > hip.desequilibrioMaxPct) {
        achados.push({
          nivel: "AVISO",
          referencia: "balanceamento",
          mensagem: `fases desequilibradas em ${n1(base.desequilibrioPct)} % (R ${Math.round(fases.R)} \xB7 S ${Math.round(fases.S)} \xB7 T ${Math.round(fases.T)} VA), limite ${hip.desequilibrioMaxPct} %`
        });
      }
    }
  }
  return base;
}
function agrupamentoDoCircuito(model, circuitoId, hip) {
  const trechos = (model.trechos ?? []).filter((t) => (t.circuitoIds ?? []).includes(circuitoId));
  if (trechos.length === 0) return hip.circuitosAgrupados;
  return Math.max(1, ...trechos.map((t) => (t.circuitoIds ?? []).length));
}

// utils/blueprintDistribuicao.ts
var ROTULO_DO_TIPO_DE_AMBIENTE = {
  BANHEIRO: "Banheiro",
  COZINHA_SERVICO: "Cozinha / copa / \xE1rea de servi\xE7o",
  VARANDA: "Varanda",
  SALA_DORMITORIO: "Sala / dormit\xF3rio",
  OUTRO: "Outro (hall, corredor, dep\xF3sito\u2026)"
};

// utils/blueprintIfc.ts
var COBERTURA_IFC = [
  "CONT\xC9M: pavimentos (IfcBuildingStorey), paredes (IfcWall \u2014 eixo, espessura e altura; com IfcMaterialLayerSetUsage quando a composi\xE7\xE3o em camadas foi declarada; IfcCurtainWall quando marcada como cortina de vidro) e ambientes (IfcSpace \u2014 contorno e \xE1rea).",
  "N\xC3O CONT\xC9M brises (P2.20): ficam no quantitativo e no or\xE7amento, n\xE3o no modelo IFC.",
  "CONT\xC9M portas e janelas: IfcDoor e IfcWindow, cada uma com o pr\xF3prio IfcOpeningElement (IfcRelVoidsElement na parede, IfcRelFillsElement no v\xE3o). V\xE3o livre sai s\xF3 como IfcOpeningElement, sem preenchimento. A folha \xE9 uma caixa simples na espessura da parede.",
  "CONT\xC9M estrutura de concreto: IfcColumn (pilar), IfcBeam (viga), IfcSlab (laje), IfcPile (estaca), IfcFooting (bloco de coroamento e viga de funda\xE7\xE3o).",
  "CONT\xC9M propriedades e quantidades: Pset_*Common s\xF3 com o que o desenho sabe derivar (IsExternal, LoadBearing), Pset_OpuraPlanta com a identidade e a proced\xEAncia de cada elemento, e Qto_*BaseQuantities calculadas pelo mesmo motor da aba Quantitativos.",
  'CUSTO: s\xF3 quando a exporta\xE7\xE3o foi marcada para inclu\xED-lo. Vem como Pset_OpuraPlanta.Cost (IfcMonetaryMeasure, moeda BRL declarada em IfcMonetaryUnit) e s\xF3 nos elementos com custo apurado \u2014 elemento sem linha de or\xE7amento N\xC3O ganha a propriedade, porque "n\xE3o or\xE7ado" e "custa zero" s\xE3o coisas diferentes. Sem a marca\xE7\xE3o, o arquivo n\xE3o menciona dinheiro em lugar nenhum.',
  'PISO e FORRO: saem como IfcCovering (.FLOORING. e .CEILING.) por ambiente, ligados a ele por IfcRelCoversSpaces, com a \xC1REA em Qto_CoveringBaseQuantities. SEM GEOMETRIA, de prop\xF3sito: o desenho sabe a \xE1rea e, sem declara\xE7\xE3o, N\xC3O sabe a espessura \u2014 inventar uma poria volume de argamassa num arquivo de coordena\xE7\xE3o. Quando o ambiente DECLAROU as camadas (piso de baixo para cima, forro de cima para baixo), elas saem como IfcMaterialLayerSet associado ao IfcCovering, a espessura total em Qto_CoveringBaseQuantities.Width e o rebaixo do forro em Pset_OpuraAcabamento; o RODAP\xC9 declarado sai como IfcCovering .SKIRTINGBOARD. com Length (per\xEDmetro menos os v\xE3os que chegam ao piso) e Height, e o material associado. Ambiente que declarou "sem rodap\xE9" n\xE3o emite rodap\xE9. Continua sem s\xF3lido: a \xE1rea e a espessura est\xE3o l\xE1 para quem quiser extrudar, e o arquivo n\xE3o afirma uma laje de acabamento que ningu\xE9m modelou. N\xC3O CONT\xC9M revestimento de parede (CLADDING): dizer quais faces recebem acabamento exigiria uma informa\xE7\xE3o que o desenho n\xE3o tem.',
  "O GlobalId de cada elemento \xE9 EST\xC1VEL entre vers\xF5es publicadas do mesmo estudo: a mesma parede tem o mesmo GUID na revis\xE3o seguinte.",
  "CONT\xC9M telhado: um IfcRoof por pavimento agregando uma IfcSlab .ROOF. por \xE1gua \u2014 s\xF3lido inclinado extrudado ao longo da normal do plano \u2014, com Pset_RoofCommon (ProjectedArea e TotalArea), Pset_SlabCommon.PitchAngle e Qto_Roof/SlabBaseQuantities. A \xE1rea TOTAL \xE9 a da superf\xEDcie inclinada, n\xE3o a proje\xE7\xE3o.",
  "CONT\xC9M escada e rampa: IfcStair e IfcRamp (PredefinedType STRAIGHT_RUN / QUARTER_TURN / HALF_TURN pela contagem de v\xE9rtices do eixo), com um s\xF3lido por degrau (ou por trecho de rampa) \u2014 o perfil lateral extrudado pela largura \u2014, Pset_StairCommon (NumberOfRiser, NumberOfTreads, RiserHeight, TreadLength), Pset_RampCommon.RequiredSlope e Qto_Stair/RampBaseQuantities. O n\xFAmero de degraus \xE9 o DERIVADO do desn\xEDvel, o mesmo do desenho. O furo na laje N\xC3O \xE9 IfcOpeningElement: a laje sai inteira e o desconto fica no Qto.",
  "CONT\xC9M a CLASSIFICA\xC7\xC3O do cat\xE1logo: IfcClassification nomeando a fonte (SINAPI, salvo indica\xE7\xE3o), IfcClassificationReference por c\xF3digo distinto e IfcRelAssociatesClassification ligando os elementos que o carregam. Elemento sem c\xF3digo N\xC3O ganha refer\xEAncia vazia, e a parede com v\xE1rias camadas aparece na refer\xEAncia de CADA c\xF3digo, porque eleger uma camada principal exigiria um crit\xE9rio que ningu\xE9m informou.",
  "GEORREFER\xCANCIA: quando o desenho tem lugar informado, saem IfcSite.RefLatitude/RefLongitude/RefElevation e o norte verdadeiro no contexto geom\xE9trico. IfcMapConversion + IfcProjectedCRS s\xF3 saem quando algu\xE9m informou a coordenada PROJETADA (leste, norte e o c\xF3digo do CRS) \u2014 ela NUNCA \xE9 calculada a partir de latitude e longitude, porque a conta depende do fuso e errar o fuso p\xF5e o modelo a centenas de quil\xF4metros do lugar com a forma perfeita.",
  "PAR\xC2METROS PERSONALIZADOS: a pe\xE7a que os carrega ganha Pset_OpuraPersonalizado com a chave de programa como nome da propriedade (n\xFAmero \u2192 IfcReal, sim/n\xE3o \u2192 IfcBoolean, texto \u2192 IfcLabel). O nome leg\xEDvel e a unidade s\xE3o da defini\xE7\xE3o na organiza\xE7\xE3o e N\xC3O viajam.",
  'APROVA\xC7\xC3O: quando a revis\xE3o foi aprovada no sistema, Pset_OpuraPlanta traz ApprovalStatus, ApprovedBy e ApprovedAt em cada elemento, ao lado do SnapshotHash \u2014 \xE9 o par (o que foi aprovado, quem aprovou) que vale. Revis\xE3o que n\xE3o passou por aprova\xE7\xE3o N\xC3O menciona o assunto: dizer "n\xE3o aprovado" afirmaria que algu\xE9m olhou e recusou.',
  "CONT\xC9M instala\xE7\xF5es: cada trecho sai na classe da sua rede (28/09/2026) \u2014 IfcPipeSegment .RIGIDSEGMENT. em \xE1gua fria, \xE1gua quente e esgoto, IfcCableCarrierSegment .CONDUITSEGMENT. no eletroduto e IfcDuctSegment .RIGIDSEGMENT. no duto \u2014, um cilindro na bitola declarada, ao longo do eixo, com as DUAS COTAS que o desenho tem (\xE9 o que distingue a prumada do trecho horizontal e o esgoto com caimento do sem) \u2014 e cada ponto como IfcFlowTerminal \u2014 e o ponto EL\xC9TRICO CLASSIFICADO sai na entidade que lhe cabe: IfcLightFixture para ilumina\xE7\xE3o (.USERDEFINED. com o ObjectType dizendo se \xE9 teto, arandela ou piso, porque o enum da norma fala de fotometria e o desenho n\xE3o a sabe) e IfcOutlet para tomadas e dados (.POWEROUTLET. para TUG e TUE, .TELEPHONEOUTLET., .AUDIOVISUALOUTLET. e .DATAOUTLET. para telefone, TV e rede). TUG e TUE s\xE3o distin\xE7\xE3o da NBR 5410 e N\xC3O do enum: a diferen\xE7a vive no ObjectType. Ponto sem classifica\xE7\xE3o, e ponto de outra disciplina, seguem como IfcFlowTerminal. Um IfcDistributionSystem por disciplina PRESENTE (el\xE9trica, \xE1gua fria, \xE1gua quente, esgoto, pluvial, inc\xEAndio, mec\xE2nica, linha frigor\xEDgena, dreno do ar-condicionado) agrupa a rede, e ele atravessa pavimentos: a coluna que desce tr\xEAs andares \xE9 UMA rede. As CONEX\xD5ES DERIVADAS dos encontros de trechos (joelho, t\xEA, jun\xE7\xE3o 45\xB0, cruzeta, luva, redu\xE7\xE3o \u2014 as mesmas do quantitativo) saem como IfcPipeFitting (.BEND., .JUNCTION., .CONNECTOR., .TRANSITION.) com uma bolsa por boca \u2014 no DUTO, IfcDuctFitting com a bolsa retangular do duto retangular; na linha frigor\xEDgena a curva N\xC3O sai (o cobre \xE9 curvado, n\xE3o leva joelho) \u2014, no pavimento do trecho e no sistema da rede; a conex\xE3o lan\xE7ada \xE0 m\xE3o continua saindo pelo ponto que a representa, e n\xE3o em dobro. Pset_OpuraInstalacao traz as duas cotas e, no esgoto, a declividade. O comprimento em Qto_PipeSegmentBaseQuantities (Qto_CableCarrierSegment\u2026/Qto_DuctSegment\u2026 nas outras redes) \xE9 o REAL do caminho em L: o eletroduto com desn\xEDvel SOBE pela parede e CORRE pela laje (um segmento com dois s\xF3lidos), e o comprimento \xE9 planta + prumada \u2014 nunca a diagonal, que eletroduto embutido n\xE3o faz. A prumada mede a altura que vence, n\xE3o zero. As MEDIDAS de quadro e de terminal s\xE3o as DECLARADAS no desenho. A pe\xE7a que ningu\xE9m mediu sai no padr\xE3o \u2014 quadro 400 \xD7 300 \xD7 200 mm, terminal 100 mm c\xFAbicos \u2014 e ali a caixa \xE9 MARCA DE LUGAR, n\xE3o forma: o desenho sabe onde a pe\xE7a est\xE1 e n\xE3o sabe o modelo dela. Em nenhum dos dois casos ela vira grandeza: quadro e terminal se contam por unidade. A COTA \xE9 o CENTRO da pe\xE7a, n\xE3o a base, e o quadro N\xC3O tem rota\xE7\xE3o \u2014 a caixa \xE9 girada pelo \xE2ngulo declarado (IfcAxis2Placement3D.RefDirection); sem giro declarado ela sai alinhada aos eixos e o arquivo N\xC3O menciona dire\xE7\xE3o nenhuma. CONT\xC9M o QUADRO de distribui\xE7\xE3o, tamb\xE9m como marca de lugar: no esquema IFC4 (o padr\xE3o) sai IfcFlowController \u2014 IfcDistributionBoard, o exato, n\xE3o existe no IFC4 e os leitores n\xE3o o leem \u2014; exportado em IFC4X3 (IFC 4.3 ADD2), sai IfcDistributionBoard (.DISTRIBUTIONBOARD., QGBT .SWITCHBOARD.). E os CIRCUITOS (IfcDistributionCircuit), com o quadro, os pontos e os ELETRODUTOS de cada circuito agrupados nele \u2014 \xE9 o que liga o disjuntor ao que ele protege \u2014, e os CABOS: um IfcCableSegment .CONDUCTORSEGMENT. por tipo (fase, neutro, retorno, terra) e se\xE7\xE3o de condutor do circuito, SEM geometria (o cabo corre dentro do eletroduto), com o comprimento total em Qto_CableSegmentBaseQuantities \u2014 o mesmo do quantitativo. Pset_OpuraEletrica separa pelo SUFIXO: _Declarado/_Declarada \xE9 o que o projetista escolheu (tens\xE3o, liga\xE7\xE3o, fase, disjuntor, curva, se\xE7\xE3o, DPS, Icn); _Calculada \xE9 conta do pr\xE9-dimensionamento com as hip\xF3teses do estudo (IB, demanda do quadro); _Derivados \xE9 o que o motor de fia\xE7\xE3o deriva (a composi\xE7\xE3o dos condutores). Nenhum deles sai em Pset normativo. Pset_ElectricalDeviceCommon (normativo) s\xF3 leva FATO: RatedVoltage = a tens\xE3o declarada do circuito, e HasProtectiveEarth nas tomadas de uso geral e espec\xEDfico. N\xC3O CONT\xC9M registro, nem dimensionamento hidr\xE1ulico: bitola e cota das redes de \xE1gua e esgoto s\xE3o o que algu\xE9m desenhou, e n\xE3o resultado de c\xE1lculo de perda de carga.",
  "CONT\xC9M os muros (kernel 0.104.0): a alvenaria (o muro inteiro, ou a mureta no misto) como IfcWall e a grade como IfcRailing .BALUSTRADE., um s\xF3lido por trecho CHEIO (os port\xF5es s\xE3o v\xE3os), na espessura e na altura declaradas, a base na m\xE9dia do terreno das duas pontas do trecho; Qto_WallBaseQuantities.Length/NetSideArea e Pset_OpuraMuro (tipo, altura, mureta, port\xF5es). O port\xE3o n\xE3o \xE9 pe\xE7a no arquivo: \xE9 o v\xE3o.",
  "CONT\xC9M guarda-corpos e corrim\xE3os (IfcRailing .GUARDRAIL. / .HANDRAIL.): um s\xF3lido por trecho da polilinha \u2014 50 mm de espessura, na altura declarada, apoiado no piso do pavimento \u2014, Qto_RailingBaseQuantities.Length (comprimento da polilinha) e Pset_OpuraGuardaCorpo (material, altura, item). A espessura \xE9 MARCA DE LUGAR, n\xE3o perfil: o desenho sabe onde a prote\xE7\xE3o est\xE1 e quanto mede, n\xE3o o desenho do gradil.",
  // ⚠️ E9.3 (01/10/2026): esta linha dizia "NÃO CONTÉM os preventivos" desde a E1 — falsa desde a
  // E7, que passou a emitir extintor, placa, luminária, detecção e alarme (achado 5 do roadmap).
  "CONT\xC9M a seguran\xE7a contra inc\xEAndio desenhada, no sistema .FIREPROTECTION.: tubula\xE7\xE3o como IfcPipeSegment; hidrante, mangotinho, registro de recalque e sprinkler como IfcFireSuppressionTerminal (.FIREHYDRANT., .HOSEREEL., .BREECHINGINLET., .SPRINKLER.); extintor e preventivo personalizado como IfcFireSuppressionTerminal .USERDEFINED.; placa de sinaliza\xE7\xE3o como IfcFireSuppressionTerminal .USERDEFINED. no IFC4 e IfcSign .PICTORAL. no IFC4X3; lumin\xE1ria de emerg\xEAncia como IfcLightFixture .SECURITYLIGHTING.; detectores como IfcSensor (.SMOKESENSOR., .HEATSENSOR.), chave de fluxo e pressostato como IfcSensor; acionador e avisador como IfcAlarm; central como IfcController; VGA como IfcValve; bombas como IfcPump. O ObjectType leva o tipo do sistema (\xE9 por ele que a importa\xE7\xE3o reconhece a pe\xE7a). Pset_OpuraIncendio separa pelo SUFIXO: _Declarado/_Declarada \xE9 o que o projetista informou (fator K, posi\xE7\xE3o do sprinkler, agente, carga e capacidade do extintor, c\xF3digo da placa, autonomia da lumin\xE1ria); _Derivado \xE9 a numera\xE7\xE3o do desenho (H-1, SPK-3); _Calculada \xE9 o resultado do c\xE1lculo hidr\xE1ulico com as premissas do estudo (vaz\xE3o e press\xE3o no bico das pe\xE7as abertas no cen\xE1rio de projeto) \u2014 s\xF3 quando o arquivo \xE9 gerado com elas. N\xC3O CONT\xC9M a planilha de press\xF5es nem a curva da bomba (est\xE3o no PDF e no XLSX).",
  // ⚠️ E0.4 do roadmap de climatização (04/10/2026): esta linha dizia "NÃO CONTÉM ar-condicionado nem
  // gás" — falsa desde 20/09 (E11.1/P2.2), quando o duto virou IfcDuctSegment e a condensadora,
  // a evaporadora e o exaustor passaram a sair como equipamento. O teste que a fixava foi corrigido junto.
  // ⚠️ E10.1 do roadmap de climatização (07/10/2026): esta linha dizia "NÃO CONTÉM linha frigorígena, dreno,
  // duto retangular, conexões de duto, terminal de ar classificado" — falsa desde a E3/E7. Corrigida no
  // mesmo commit que passou a emitir as conexões de duto e o Pset da climatização (e o teste que a fixava).
  "CONT\xC9M a climatiza\xE7\xE3o desenhada: o DUTO como IfcDuctSegment .RIGIDSEGMENT. no sistema .AIRCONDITIONING. (a rede S\xD3 de exaust\xE3o \u2014 exaustor e nenhum insuflamento \u2014 em sistema pr\xF3prio .VENTILATION.) \u2014 redondo (IfcCircleProfileDef) ou RETANGULAR (IfcRectangleProfileDef, a largura deitada) \u2014, e as conex\xF5es de duto como IfcDuctFitting; a LINHA FRIGOR\xCDGENA como IfcPipeSegment no sistema .REFRIGERATION. com DOIS s\xF3lidos lado a lado (l\xEDquido e suc\xE7\xE3o) e o DRENO como IfcPipeSegment no sistema .DRAINAGE. \u2014 o s\xF3lido \xE9 o ENVELOPE com o isolamento declarado (\xE9 o que ocupa lugar), e os di\xE2metros reais e a espessura v\xE3o no Pset; o isolamento declarado tamb\xE9m sai como IfcCovering .WRAPPING. ligado ao tubo (IfcRelCoversBldgElements, a espessura em Pset_OpuraIsolamento, sem geometria pr\xF3pria \u2014 o envelope j\xE1 a ocupa); evaporadora e condensadora como IfcUnitaryEquipment (.SPLITSYSTEM., .AIRCONDITIONINGUNIT. na do VRF), derivador do VRF como IfcPipeFitting .JUNCTION., exaustor como IfcFan, bomba de dreno como IfcPump, ponto de dreno como IfcWasteTerminal, terminal de ar como IfcAirTerminal (.DIFFUSER., .GRILLE., .REGISTER., .LOUVRE.), damper como IfcDamper e plenum/caixa como IfcDuctFitting \u2014 o ObjectType leva o tipo do sistema (\xE9 por ele que a importa\xE7\xE3o reconhece a pe\xE7a). Pset_OpuraClimatizacao separa pelo SUFIXO: _Declarado/_Declarada \xE9 o que o projetista informou (capacidade, vaz\xE3o, a condensadora do sistema; no trecho, suc\xE7\xE3o, isolamento e altura do duto); _Derivado \xE9 a numera\xE7\xE3o do desenho (EV-1, CD-2, DF-3); _Calculada \xE9 a carga do ambiente e o atende/n\xE3o atende da evaporadora e a vaz\xE3o derivada do terminal de ar, com as premissas do estudo \u2014 s\xF3 quando o arquivo \xE9 gerado com elas. A reserva de lugar antiga (condensadora/evaporadora/exaustor/casa de m\xE1quinas como componente) continua saindo como antes. N\xC3O CONT\xC9M g\xE1s nem a mem\xF3ria da carga t\xE9rmica (est\xE3o no memorial).",
  "N\xC3O CONT\xC9M ARMADURA. Nenhuma barra de a\xE7o, estribo ou cobrimento \u2014 a estrutura aqui \xE9 s\xF3 a forma do concreto.",
  'CONT\xC9M tipos de porta e janela: um IfcDoorType/IfcWindowType por ASSINATURA (kind, largura, altura, nome de projeto e item de cat\xE1logo), com IfcRelDefinesByType ligando as inst\xE2ncias \u2014 inclusive as SEM nome, agrupadas por medida, como o Revit pensa uma fam\xEDlia. O nome do tipo \xE9 o de projeto ("P1"); o item de cat\xE1logo vai em Pset_OpuraPlanta.ItemCode do tipo.',
  // ⚠️ Esta linha dizia também "nem classificação (IfcClassificationReference)",
  // e passou a MENTIR quando a classificação do catálogo entrou (linha acima).
  // A cobertura é requisito do arquivo: uma negativa falsa aqui vale menos que
  // nenhuma cobertura, porque quem lê confia nela para saber o que NÃO procurar.
  "CONT\xC9M tipos de parede e de laje (IfcWallType, IfcSlabType): um por MODELO aplicado (13/12/2026), com o nome do modelo e IfcRelDefinesByType ligando as pe\xE7as dele \u2014 como o Revit pensa uma fam\xEDlia; o IfcMaterialLayerSet dessas paredes leva o nome do modelo. Pe\xE7a sem modelo n\xE3o ganha tipo: agrupar por medida inventaria uma fam\xEDlia que ningu\xE9m declarou.",
  "Ambientes: o contorno do IfcSpace \xE9 o VAZIO entre as faces das paredes (o limite do ambiente, como o Revit exporta o room), com o n\xFAcleo e a parede solta como vazios do perfil; a GrossFloorArea \xE9 pelo EIXO das paredes; a NetFloorArea \xE9 a \xE1rea \xFAtil (a do vazio, ~9% menor). O TIPO do ambiente (BANHEIRO, COZINHA_SERVICO, VARANDA, SALA_DORMITORIO, OUTRO \u2014 as classes da NBR 5410) vai no ObjectType do IfcSpace, em Pset_SpaceCommon.Reference e em Pset_OpuraPlanta.SpaceKind/SpaceKindLabel; ambiente sem tipo n\xE3o recebe nenhum dos tr\xEAs.",
  "Geometria por extrus\xE3o simples; canto de parede fechado por avan\xE7o, mas pe\xE7as estruturais se INTERPENETRAM no encontro. O corpo da parede \xE9 s\xF3lido: o v\xE3o vem da rela\xE7\xE3o IfcRelVoidsElement.",
  "Uso pretendido: COORDENA\xC7\xC3O geom\xE9trica e de identidade. As quantidades s\xE3o as do estudo preliminar e n\xE3o substituem projeto executivo."
];
var CLASSE_IFC = {
  PILAR: { entidade: "IFCCOLUMN", tipo: ".COLUMN.", qto: "Qto_ColumnBaseQuantities", superficie: "OuterSurfaceArea", loadBearing: true },
  VIGA: { entidade: "IFCBEAM", tipo: ".BEAM.", qto: "Qto_BeamBaseQuantities", superficie: "OuterSurfaceArea", loadBearing: true },
  LAJE: { entidade: "IFCSLAB", tipo: ".FLOOR.", qto: "Qto_SlabBaseQuantities", superficie: "GrossArea", loadBearing: true },
  // BORED = escavada, que é a estaca comum na obra brasileira de porte médio.
  ESTACA: { entidade: "IFCPILE", tipo: ".BORED.", extra: "$", qto: "Qto_PileBaseQuantities", superficie: "GrossSurfaceArea", loadBearing: false },
  BLOCO_COROAMENTO: { entidade: "IFCFOOTING", tipo: ".PILE_CAP.", qto: "Qto_FootingBaseQuantities", superficie: "OuterSurfaceArea", loadBearing: false },
  VIGA_FUNDACAO: { entidade: "IFCFOOTING", tipo: ".FOOTING_BEAM.", qto: "Qto_FootingBaseQuantities", superficie: "OuterSurfaceArea", loadBearing: false }
};
var PSET_COMMON_ESTRUTURA = {
  PILAR: "Pset_ColumnCommon",
  VIGA: "Pset_BeamCommon",
  LAJE: "Pset_SlabCommon"
};
var FOLGA_VAO_MM = 10;
var B64 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";
function ifcGuid(semente) {
  let h1 = 2166136261;
  let h2 = 16777619;
  for (let i = 0; i < semente.length; i++) {
    h1 = Math.imul(h1 ^ semente.charCodeAt(i), 16777619) >>> 0;
    h2 = Math.imul(h2 + semente.charCodeAt(i) + i, 2246822507) >>> 0;
  }
  let saida = "";
  for (let i = 0; i < 22; i++) {
    const misto = (h1 ^ Math.imul(h2, i + 1)) >>> 0;
    saida += B64[(misto >>> i % 24) % 64];
    h1 = Math.imul(h1 ^ misto + i, 668265263) >>> 0;
  }
  return saida;
}
function ifcGuidDeUid(uid) {
  const hex = uid.replace(/-/g, "");
  if (!/^[0-9a-fA-F]{32}$/.test(hex)) {
    throw new Error(`uid fora do formato UUID: ${uid}`);
  }
  let n4 = BigInt(`0x${hex}`);
  const saida = new Array(22);
  for (let i = 21; i >= 1; i--) {
    saida[i] = B64[Number(n4 & 63n)];
    n4 >>= 6n;
  }
  saida[0] = B64[Number(n4 & 3n)];
  return saida.join("");
}
function operacaoIfcDaAbertura(o) {
  if (o.kind === "sliding" && (o.configuracao?.folhas.filter((f) => f.mecanismo === "CORRER").length ?? 0) >= 2) return ".DOUBLE_DOOR_SLIDING.";
  if (o.kind === "sliding") return o.hingeAtStart ? ".SLIDING_TO_LEFT." : ".SLIDING_TO_RIGHT.";
  return o.hingeAtStart !== o.swingReversed ? ".SINGLE_SWING_LEFT." : ".SINGLE_SWING_RIGHT.";
}
function s(texto) {
  return `'${escaparParaStep(texto)}'`;
}
function escaparParaStep(texto) {
  let saida = "";
  let dentroDeEscape = false;
  for (let i = 0; i < texto.length; i++) {
    const codigo = texto.charCodeAt(i);
    if (codigo >= 32 && codigo <= 126) {
      if (dentroDeEscape) {
        saida += "\\X0\\";
        dentroDeEscape = false;
      }
      const caractere = texto[i];
      if (caractere === "'") saida += "''";
      else if (caractere === "\\") saida += "\\\\";
      else saida += caractere;
    } else {
      if (!dentroDeEscape) {
        saida += "\\X2\\";
        dentroDeEscape = true;
      }
      saida += codigo.toString(16).toUpperCase().padStart(4, "0");
    }
  }
  if (dentroDeEscape) saida += "\\X0\\";
  return saida;
}
function grausCompostos(grausDecimais) {
  const sinal = grausDecimais < 0 ? -1 : 1;
  const abs = Math.abs(grausDecimais);
  const grau = Math.floor(abs);
  const minutoDecimal = (abs - grau) * 60;
  const minuto = Math.floor(minutoDecimal);
  const segundoDecimal = (minutoDecimal - minuto) * 60;
  const segundo = Math.floor(segundoDecimal);
  const milionesimos = Math.round((segundoDecimal - segundo) * 1e6);
  return [sinal * grau || 0, sinal * minuto || 0, sinal * segundo || 0, sinal * milionesimos || 0];
}
function n(v) {
  return Number.isInteger(v) ? `${v}.` : v.toFixed(6);
}
function gerarIfc(model, o) {
  const linhas = [];
  const numerosDeIncendio = numeracaoDeIncendio(model);
  const numerosDeClimatizacao = numeracaoDeClimatizacao(model);
  let proximo = 1;
  const emitir = (corpo) => {
    const id = `#${proximo++}`;
    linhas.push(`${id}= ${corpo};`);
    return id;
  };
  const guid = (semente) => s(ifcGuid(`${o.hash}:${semente}`));
  const guidDe = (uid, semente) => uid ? s(ifcGuidDeUid(uid)) : guid(semente);
  const guidFilho = (uidPai, papel, semente) => uidPai ? s(ifcGuidDeUid(uidDeterministico(`${uidPai}:${papel}`))) : guid(`${papel}:${semente}`);
  const guidDoEstudo = (papel) => o.studyId ? s(ifcGuidDeUid(uidDeterministico(`${o.studyId}:${papel}`))) : guid(papel);
  const data = o.data ?? /* @__PURE__ */ new Date();
  const kernelVersion = o.kernelVersion ?? KERNEL_VERSION;
  const quant = computeQuantities(model, POLITICA_PADRAO, kernelVersion);
  const hipEl = o.hipotesesEletricas ?? HIPOTESES_PADRAO;
  const qParede = new Map(quant.paredes.map((q) => [q.wallId, q]));
  const qAbertura = new Map(quant.aberturas.map((q) => [q.openingId, q]));
  const qEstrutura = new Map(quant.estruturas.map((q) => [q.structuralId, q]));
  const qAmbiente = new Map(quant.ambientes.map((q) => [q.spaceId, q]));
  const qAgua = new Map(quant.telhados.map((q) => [q.aguaId, q]));
  const qTrecho = new Map(quant.trechos.map((q) => [q.trechoId, q]));
  const conexoesIfc = quant.conexoes.filter((c) => c.origem === "DERIVADA" && (c.ramais?.length ?? 0) > 0 && conexaoViraPeca(c));
  const nivelDoTrecho = new Map((model.trechos ?? []).map((t) => [t.id, t.levelId]));
  const daExaustao = idsDaRedeDeExaustao(model);
  const sistemaDe = (id, disciplina) => daExaustao.has(id) ? "MECANICA_VENTILACAO" : disciplina;
  const porSistema = /* @__PURE__ */ new Map();
  const porQuadro = /* @__PURE__ */ new Map();
  const porCircuito = /* @__PURE__ */ new Map();
  const aberturasEmitidas = [];
  const dirZ = emitir("IFCDIRECTION((0.,0.,1.))");
  const dirX = emitir("IFCDIRECTION((1.,0.,0.))");
  const origem = emitir("IFCCARTESIANPOINT((0.,0.,0.))");
  const eixos = emitir(`IFCAXIS2PLACEMENT3D(${origem},${dirZ},${dirX})`);
  const geo = model.georreferencia ?? null;
  const thetaRad = (geo?.rotacaoNorteDeg ?? 0) * Math.PI / 180;
  const norte = geo && geo.rotacaoNorteDeg != null ? emitir(`IFCDIRECTION((${n(Math.sin(thetaRad))},${n(Math.cos(thetaRad))}))`) : "$";
  const contexto = emitir(
    `IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${eixos},${norte})`
  );
  const subContexto = emitir(
    `IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${contexto},$,.MODEL_VIEW.,$)`
  );
  const subContextoEixo = emitir(
    `IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Axis','Model',*,*,*,*,${contexto},$,.GRAPH_VIEW.,$)`
  );
  const comprimento = emitir("IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)");
  const area = emitir("IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)");
  const volume = emitir("IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)");
  const angulo = emitir("IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)");
  const temEletrica = (model.circuitos ?? []).length > 0 || (model.terminais ?? []).some((x) => x.disciplina === "ELETRICA");
  const volt = temEletrica ? emitir("IFCSIUNIT(*,.ELECTRICVOLTAGEUNIT.,$,.VOLT.)") : null;
  const moeda = o.custoPorUid?.size ? emitir("IFCMONETARYUNIT('BRL')") : null;
  const unidades = emitir(
    `IFCUNITASSIGNMENT((${[comprimento, area, volume, angulo, moeda, volt].filter(Boolean).join(",")}))`
  );
  const pessoa = emitir(`IFCPERSON($,${s(o.autor ?? "ORCACLOUD")},$,$,$,$,$,$)`);
  const organizacao = emitir(`IFCORGANIZATION($,${s("ORCACLOUD")},$,$,$)`);
  const pessoaOrg = emitir(`IFCPERSONANDORGANIZATION(${pessoa},${organizacao},$)`);
  const aplicacao = emitir(
    `IFCAPPLICATION(${organizacao},${s("2.0")},${s("OPURA Planta Inteligente")},${s("OPURA-PLANTA")})`
  );
  const historico = emitir(
    `IFCOWNERHISTORY(${pessoaOrg},${aplicacao},$,.ADDED.,$,$,$,${Math.floor(data.getTime() / 1e3)})`
  );
  const origem2d = emitir(`IFCAXIS2PLACEMENT2D(${emitir("IFCCARTESIANPOINT((0.,0.))")},$)`);
  const ctx = {
    emitir,
    guid,
    guidDe,
    guidFilho,
    historico,
    dirZ,
    dirX,
    subContexto,
    subContextoEixo,
    origem2d,
    esquema: o.esquema ?? "IFC4"
  };
  const projeto = emitir(
    `IFCPROJECT(${guidDoEstudo("projeto")},${historico},${s(`${o.titulo} \u2014 ${rotuloDaRevisao(o.revisao)}`)},${s(COBERTURA_IFC.join(" "))},$,$,$,(${contexto}),${unidades})`
  );
  const local = emitir(`IFCLOCALPLACEMENT($,${eixos})`);
  const refLat = geo ? `(${grausCompostos(geo.latitude).join(",")})` : "$";
  const refLon = geo ? `(${grausCompostos(geo.longitude).join(",")})` : "$";
  const refElev = geo && geo.elevacaoM != null ? n(geo.elevacaoM * 1e3) : "$";
  const terreno = emitir(
    `IFCSITE(${guidDoEstudo("terreno")},${historico},${s("Terreno")},$,$,${local},$,$,.ELEMENT.,${refLat},${refLon},${refElev},$,$)`
  );
  const localEdificio = emitir(`IFCLOCALPLACEMENT(${local},${eixos})`);
  const edificio = emitir(
    `IFCBUILDING(${guidDoEstudo("edificio")},${historico},${s(o.titulo)},$,$,${localEdificio},$,$,.ELEMENT.,$,$,$)`
  );
  emitir(`IFCRELAGGREGATES(${guid("agg-projeto")},${historico},$,$,${projeto},(${terreno}))`);
  emitir(`IFCRELAGGREGATES(${guid("agg-terreno")},${historico},$,$,${terreno},(${edificio}))`);
  const produtosPorCodigo = /* @__PURE__ */ new Map();
  const parametrosPorUid = /* @__PURE__ */ new Map();
  for (const lista of [model.walls, model.openings, model.structures ?? [], model.roofs ?? [], model.stairs ?? [], model.trechos ?? [], model.terminais ?? [], model.quadros ?? []]) {
    for (const x of lista) {
      if (x.uid && x.parametros && Object.keys(x.parametros).length > 0) parametrosPorUid.set(x.uid, { ...x.parametros });
    }
  }
  for (const [uid, calc] of o.parametrosCalculadosPorUid ?? []) {
    parametrosPorUid.set(uid, { ...parametrosPorUid.get(uid) ?? {}, ...calc });
  }
  if (o.chavesPrivadas && o.chavesPrivadas.size > 0) {
    for (const [uid, p] of [...parametrosPorUid]) {
      const filtrado = {};
      for (const k of Object.keys(p)) if (!o.chavesPrivadas.has(k)) filtrado[k] = p[k];
      if (Object.keys(filtrado).length > 0) parametrosPorUid.set(uid, filtrado);
      else parametrosPorUid.delete(uid);
    }
  }
  const psetPersonalizado = (produto, uid) => {
    const p = uid ? parametrosPorUid.get(uid) : void 0;
    if (!p) return;
    const props = Object.keys(p).sort().map((k) => {
      const v = p[k];
      if (typeof v === "number") return [k, { tipo: "IFCREAL", v }];
      if (typeof v === "boolean") return [k, { tipo: "IFCBOOLEAN", v }];
      return [k, { tipo: "IFCLABEL", v: String(v) }];
    });
    emitirPset(ctx, produto, uid, "Pset_OpuraPersonalizado", props);
  };
  const psetOpura = (produto, uid, rotulo, itemCodes = [], extras = []) => {
    const props = [...extras];
    if (uid) props.push(["ElementUid", { tipo: "IFCIDENTIFIER", v: uid }]);
    if (rotulo) props.push(["ElementLabel", { tipo: "IFCLABEL", v: rotulo }]);
    if (o.studyId) props.push(["StudyId", { tipo: "IFCIDENTIFIER", v: o.studyId }]);
    props.push(["SnapshotHash", { tipo: "IFCIDENTIFIER", v: o.hash }]);
    if (o.revisao !== null) props.push(["SnapshotRevision", { tipo: "IFCINTEGER", v: o.revisao }]);
    props.push(["KernelVersion", { tipo: "IFCLABEL", v: kernelVersion }]);
    props.push(["QuantitiesVersion", { tipo: "IFCLABEL", v: POLITICA_PADRAO.version }]);
    if (o.aprovacao) {
      props.push(["ApprovalStatus", { tipo: "IFCLABEL", v: o.aprovacao.status }]);
      if (o.aprovacao.aprovadoPor) {
        props.push(["ApprovedBy", { tipo: "IFCLABEL", v: o.aprovacao.aprovadoPor }]);
      }
      if (o.aprovacao.aprovadoEm) {
        props.push(["ApprovedAt", { tipo: "IFCLABEL", v: o.aprovacao.aprovadoEm }]);
      }
    }
    const codigos = [...new Set(itemCodes.map((c) => c.trim()).filter(Boolean))];
    if (codigos.length) props.push(["ItemCode", { tipo: "IFCLABEL", v: codigos.join(";") }]);
    for (const codigo of codigos) {
      const lista = produtosPorCodigo.get(codigo);
      if (lista) lista.push(produto);
      else produtosPorCodigo.set(codigo, [produto]);
    }
    if (uid) {
      const custo = o.custoPorUid?.get(uid);
      if (custo !== void 0) props.push(["Cost", { tipo: "IFCMONETARYMEASURE", v: custo }]);
      const lod = o.lodPorUid?.get(uid);
      if (lod !== void 0) props.push(["LevelOfDevelopment", { tipo: "IFCINTEGER", v: lod }]);
    }
    emitirPset(ctx, produto, uid, "Pset_OpuraPlanta", props);
    psetPersonalizado(produto, uid);
  };
  const pavimentos = [];
  const pavimentoDoNivel = /* @__PURE__ */ new Map();
  const pecasComModelo = [];
  const produtosPorPavimento = /* @__PURE__ */ new Map();
  for (const nivel of model.levels) {
    const pontoNivel = emitir(`IFCCARTESIANPOINT((0.,0.,${n(nivel.elevationMm)}))`);
    const eixoNivel = emitir(`IFCAXIS2PLACEMENT3D(${pontoNivel},${dirZ},${dirX})`);
    const localNivel = emitir(`IFCLOCALPLACEMENT(${localEdificio},${eixoNivel})`);
    const pavimento = emitir(
      `IFCBUILDINGSTOREY(${guidDe(nivel.uid, `pav-${nivel.id}`)},${historico},${s(nivel.name)},$,$,${localNivel},$,$,.ELEMENT.,${n(nivel.elevationMm)})`
    );
    pavimentos.push(pavimento);
    pavimentoDoNivel.set(nivel.id, pavimento);
    const produtos = [];
    produtosPorPavimento.set(nivel.id, produtos);
    const paredesDoNivel = model.walls.filter((x) => x.levelId === nivel.id);
    for (const w of paredesDoNivel) {
      const { produto, localParede, avA, comp } = emitirParede(w, ctx, localNivel, paredesDoNivel);
      produtos.push(produto);
      emitirMaterialDaParede(w, produto, ctx);
      if (w.modelo) pecasComModelo.push({ entidade: "IFCWALLTYPE", predefinido: ".STANDARD.", nome: w.modelo, produto });
      const externa = paredeEhExterna(model, w);
      const props = [];
      if (externa !== null) props.push(["IsExternal", { tipo: "IFCBOOLEAN", v: externa }]);
      if (w.camadas?.length) {
        props.push([
          "LoadBearing",
          { tipo: "IFCBOOLEAN", v: w.camadas.some((c) => c.funcao === "ESTRUTURAL") }
        ]);
      }
      emitirPset(ctx, produto, w.uid, "Pset_WallCommon", props);
      psetOpura(produto, w.uid, w.uid ? rotuloCurto(w.uid, "wall") : void 0, (w.camadas ?? []).map((c) => c.itemCode));
      emitirQtoParede(ctx, produto, w, qParede.get(w.id));
      for (const abertura of model.openings.filter((x) => x.wallId === w.id)) {
        const preenchimento = emitirAbertura(abertura, w, { produto, localParede, avA, comp }, ctx, {
          externa,
          quant: qAbertura.get(abertura.id),
          psetOpura
        });
        if (preenchimento) {
          produtos.push(preenchimento);
          aberturasEmitidas.push({ produto: preenchimento, o: abertura });
        }
      }
    }
    for (const peca of (model.structures ?? []).filter((x) => x.levelId === nivel.id)) {
      const produto = emitirEstrutura(peca, ctx, localNivel);
      produtos.push(produto);
      if (peca.kind === "LAJE" && peca.modelo) pecasComModelo.push({ entidade: "IFCSLABTYPE", predefinido: ".FLOOR.", nome: peca.modelo, produto });
      const classe = CLASSE_IFC[peca.kind];
      const pset = PSET_COMMON_ESTRUTURA[peca.kind];
      if (pset) emitirPset(ctx, produto, peca.uid, pset, [["LoadBearing", { tipo: "IFCBOOLEAN", v: classe.loadBearing }]]);
      psetOpura(produto, peca.uid, peca.uid ? rotuloCurto(peca.uid, "structural") : void 0);
      emitirQtoEstrutura(ctx, produto, peca, qEstrutura.get(peca.id));
    }
    for (const espaco of model.spaces.filter((x) => x.levelId === nivel.id)) {
      const tipoDeAmbiente = espaco.labelUid && model.labels.find((l) => l.uid === espaco.labelUid)?.tipoDeAmbiente || null;
      const produto = emitirAmbiente(espaco, nivel.defaultHeightMm, ctx, localNivel, tipoDeAmbiente);
      produtos.push(produto);
      emitirPset(ctx, produto, espaco.labelUid, "Pset_SpaceCommon", [
        ["IsExternal", { tipo: "IFCBOOLEAN", v: false }],
        // `Reference` é "a referência do tipo deste espaço no projeto" — é
        // exatamente o que a classe da NBR 5410 é. Só quando declarada.
        ...tipoDeAmbiente ? [["Reference", { tipo: "IFCIDENTIFIER", v: tipoDeAmbiente }]] : []
      ]);
      psetOpura(
        produto,
        espaco.labelUid,
        espaco.labelUid ? rotuloCurto(espaco.labelUid, "label") : void 0,
        [],
        tipoDeAmbiente ? [
          ["SpaceKind", { tipo: "IFCLABEL", v: tipoDeAmbiente }],
          ["SpaceKindLabel", { tipo: "IFCLABEL", v: ROTULO_DO_TIPO_DE_AMBIENTE[tipoDeAmbiente] }]
        ] : []
      );
      emitirQtoAmbiente(ctx, produto, espaco, nivel.defaultHeightMm, qAmbiente.get(espaco.id));
      emitirRevestimentos(ctx, produto, espaco, qAmbiente.get(espaco.id), psetOpura);
    }
    for (const escada of (model.stairs ?? []).filter((x) => x.levelId === nivel.id)) {
      const produto = emitirEscada(model, escada, ctx, localNivel);
      if (!produto) continue;
      produtos.push(produto);
      psetOpura(produto, escada.uid, escada.uid ? rotuloCurto(escada.uid, "stair") : void 0);
    }
    const aguasDoNivel = (model.roofs ?? []).filter((r) => r.levelId === nivel.id);
    if (aguasDoNivel.length > 0) {
      produtos.push(emitirTelhado(aguasDoNivel, nivel, ctx, localNivel, { qAgua, psetOpura }));
    }
    for (const t of (model.trechos ?? []).filter((x) => x.levelId === nivel.id)) {
      const produto = emitirTrecho(t, ctx, localNivel, nivel.defaultHeightMm);
      produtos.push(produto);
      const sistemaDoTrecho = sistemaDe(t.id, t.disciplina);
      porSistema.set(sistemaDoTrecho, [...porSistema.get(sistemaDoTrecho) ?? [], produto]);
      psetOpura(produto, t.uid, rotuloCurto(t.uid, "trecho"));
      const emPlanta = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y);
      emitirPset(ctx, produto, t.uid, "Pset_OpuraInstalacao", [
        ["Disciplina", { tipo: "IFCLABEL", v: t.disciplina }],
        ["BitolaMm", { tipo: "IFCINTEGER", v: t.bitolaMm }],
        ...materialDoTrecho(t) ? [["Material", { tipo: "IFCLABEL", v: materialDoTrecho(t) }]] : [],
        ["CotaAMm", { tipo: "IFCINTEGER", v: t.cotaAMm }],
        ["CotaBMm", { tipo: "IFCINTEGER", v: t.cotaBMm }],
        ...t.disciplina === "ESGOTO" && emPlanta > 0 ? [["DeclividadePct", { tipo: "IFCREAL", v: Math.round(Math.abs(t.cotaBMm - t.cotaAMm) / emPlanta * 1e4) / 100 }]] : [],
        ["Sugerido", { tipo: "IFCBOOLEAN", v: !!t.sugerido }]
      ]);
      if (t.disciplina === "FRIGORIGENA" || t.disciplina === "DRENO_AC" || t.disciplina === "MECANICA") psetDoTrechoDeClimatizacao(ctx, produto, t);
      if ((t.isolamentoMm ?? 0) > 0) {
        const cobertura = emitir(
          `IFCCOVERING(${guid(`isol-${t.id}`)},${historico},${s(`Isolamento ${t.isolamentoMm} mm`)},$,${s("ISOLAMENTO_TERMICO")},$,$,$,.WRAPPING.)`
        );
        emitir(`IFCRELCOVERSBLDGELEMENTS(${guid(`rel-isol-${t.id}`)},${historico},$,$,${produto},(${cobertura}))`);
        emitirPset(ctx, cobertura, void 0, "Pset_OpuraIsolamento", [
          ["EspessuraMm", { tipo: "IFCINTEGER", v: t.isolamentoMm }],
          ["Disciplina", { tipo: "IFCLABEL", v: t.disciplina }]
        ]);
        produtos.push(cobertura);
      }
      if (t.disciplina === "ELETRICA") {
        for (const cid of t.circuitoIds ?? []) porCircuito.set(cid, [...porCircuito.get(cid) ?? [], produto]);
      }
      const qt = qTrecho.get(t.id);
      if (qt) {
        emitirQto(ctx, produto, t.uid, classeDoTrecho(t.disciplina).qto, [
          {
            classe: "IFCQUANTITYLENGTH",
            nome: "Length",
            valor: qt.comprimentoM * M,
            formula: qt.formula
          }
        ]);
      }
      if (t.itemCode) {
        produtosPorCodigo.set(t.itemCode, [...produtosPorCodigo.get(t.itemCode) ?? [], produto]);
      }
    }
    for (const c of conexoesIfc.filter((x) => (x.trechoIds.length > 0 ? nivelDoTrecho.get(x.trechoIds[0]) : x.levelId) === nivel.id)) {
      const elevDaChave = model.levels.find((l) => l.id === c.levelId)?.elevationMm ?? nivel.elevationMm;
      const produto = emitirConexao(c, ctx, localNivel, c.cotaMm + elevDaChave - nivel.elevationMm);
      produtos.push(produto);
      const sistemaDaConexao = c.trechoIds.length > 0 ? sistemaDe(c.trechoIds[0], c.disciplina) : c.disciplina;
      porSistema.set(sistemaDaConexao, [...porSistema.get(sistemaDaConexao) ?? [], produto]);
      emitirPset(ctx, produto, void 0, "Pset_OpuraConexao", [
        ["Tipo", { tipo: "IFCLABEL", v: c.tipo }],
        ["Disciplina", { tipo: "IFCLABEL", v: c.disciplina }],
        ["BitolaMm", { tipo: "IFCINTEGER", v: c.bitolaMm }],
        ...c.paraMm != null ? [["ParaMm", { tipo: "IFCINTEGER", v: c.paraMm }]] : [],
        ["Derivada", { tipo: "IFCBOOLEAN", v: true }]
      ]);
    }
    for (const c of (model.componentes ?? []).filter((x) => x.levelId === nivel.id && !ehConjunto(x.tipoId))) {
      const produto = emitirComponente(c, ctx, localNivel);
      produtos.push(produto);
      psetOpura(produto, c.uid, rotuloCurto(c.uid, "componente"));
      emitirPset(ctx, produto, c.uid, "Pset_OpuraComponente", [
        ["TipoId", { tipo: "IFCLABEL", v: c.tipoId }],
        ["Familia", { tipo: "IFCLABEL", v: c.familia }],
        ["Sugerido", { tipo: "IFCBOOLEAN", v: !!c.sugerido }]
      ]);
    }
    for (const g of (model.guardaCorpos ?? []).filter((x) => x.levelId === nivel.id)) {
      const produto = emitirGuardaCorpo(g, ctx, localNivel);
      produtos.push(produto);
      psetOpura(produto, g.uid, rotuloCurto(g.uid, "guardaCorpo"));
      emitirQto(ctx, produto, g.uid, "Qto_RailingBaseQuantities", [
        { classe: "IFCQUANTITYLENGTH", nome: "Length", valor: comprimentoDoGuardaCorpo(g), formula: "\u03A3 comprimento dos trechos da polilinha" }
      ]);
      emitirPset(ctx, produto, g.uid, "Pset_OpuraGuardaCorpo", [
        ["Tipo", { tipo: "IFCLABEL", v: g.tipo }],
        ["Material", { tipo: "IFCLABEL", v: g.material }],
        ["AlturaMm", { tipo: "IFCREAL", v: g.alturaMm }],
        ["ItemCode", { tipo: "IFCLABEL", v: g.itemCode }],
        ["Sugerido", { tipo: "IFCBOOLEAN", v: !!g.sugerido }]
      ]);
      if (g.itemCode) produtosPorCodigo.set(g.itemCode, [...produtosPorCodigo.get(g.itemCode) ?? [], produto]);
    }
    for (const m of (model.muros ?? []).filter((x) => x.levelId === nivel.id)) {
      const areas = areasDoMuro(model, m);
      for (const { produto, parte, uid } of emitirMuro(model, m, nivel.elevationMm, ctx, localNivel)) {
        produtos.push(produto);
        psetOpura(produto, uid, rotuloCurto(m.uid, "muro"));
        emitirQto(ctx, produto, uid, parte === "ALVENARIA" ? "Qto_WallBaseQuantities" : "Qto_RailingBaseQuantities", [
          { classe: "IFCQUANTITYLENGTH", nome: "Length", valor: areas.comprimentoCheioM * 1e3, formula: "\u03A3 trechos cheios do percurso (sem os port\xF5es)" },
          ...parte === "ALVENARIA" ? [{ classe: "IFCQUANTITYAREA", nome: "NetSideArea", valor: areas.alvenariaM2, formula: "\u03A3 trechos cheios \xD7 altura da alvenaria" }] : []
        ]);
        emitirPset(ctx, produto, uid, "Pset_OpuraMuro", [
          ["Tipo", { tipo: "IFCLABEL", v: m.tipo }],
          ["AlturaMm", { tipo: "IFCREAL", v: m.alturaMm }],
          ["EspessuraMm", { tipo: "IFCREAL", v: m.espessuraMm }],
          ["AlturaDaMuretaMm", { tipo: "IFCREAL", v: m.alturaDaMuretaMm ?? 0 }],
          ["ComprimentoMm", { tipo: "IFCREAL", v: Math.round(comprimentoDoMuro(m)) }],
          ["PortoesDePedestre", { tipo: "IFCINTEGER", v: m.portoes.filter((g) => g.tipo === "PEDESTRE").length }],
          ["PortoesDeGaragem", { tipo: "IFCINTEGER", v: m.portoes.filter((g) => g.tipo === "GARAGEM").length }]
        ]);
      }
    }
    for (const t of (model.terminais ?? []).filter((x) => x.levelId === nivel.id)) {
      const produto = emitirTerminal(t, ctx, localNivel);
      if (t.disciplina === "INCENDIO") psetDeIncendio(ctx, produto, t, numerosDeIncendio.get(t.id)?.numero ?? null, o.resultadosDeIncendio?.get(t.id) ?? null);
      if (t.tipoHidraulico && TIPOS_DE_CLIMATIZACAO.includes(t.tipoHidraulico)) {
        psetDeClimatizacao(ctx, produto, t, numerosDeClimatizacao.get(t.id)?.numero ?? null, t.condensadoraId ? numerosDeClimatizacao.get(t.condensadoraId)?.numero ?? null : null, o.resultadosDeClimatizacao?.get(t.id) ?? null);
      }
      produtos.push(produto);
      const sistemaDoTerminal = sistemaDe(t.id, t.disciplina);
      porSistema.set(sistemaDoTerminal, [...porSistema.get(sistemaDoTerminal) ?? [], produto]);
      psetOpura(produto, t.uid, rotuloCurto(t.uid, "terminal"));
      emitirPset(ctx, produto, t.uid, "Pset_OpuraInstalacao", [
        ["Disciplina", { tipo: "IFCLABEL", v: t.disciplina }],
        ["Tipo", { tipo: "IFCLABEL", v: t.tipo }],
        // A carga DECLARADA. Ausente quando ninguém informou — e ausente é
        // diferente de zero, então a propriedade simplesmente não sai.
        ...t.potenciaW != null ? [["PotenciaW", { tipo: "IFCINTEGER", v: t.potenciaW }]] : []
      ]);
      if (t.circuitoId) {
        porCircuito.set(t.circuitoId, [...porCircuito.get(t.circuitoId) ?? [], produto]);
      }
      if (t.disciplina === "ELETRICA") {
        const cir = t.circuitoId ? (model.circuitos ?? []).find((c) => c.id === t.circuitoId) : void 0;
        const tensao = cir?.tensaoV ?? (cir ? (model.quadros ?? []).find((q) => q.id === cir.quadroId)?.tensaoV : null) ?? null;
        const comTerra = t.tipoEletrico === "TUG" || t.tipoEletrico === "TUE";
        emitirPset(ctx, produto, t.uid, "Pset_ElectricalDeviceCommon", [
          ...tensao != null ? [["RatedVoltage", { tipo: "IFCELECTRICVOLTAGEMEASURE", v: tensao }]] : [],
          ...comTerra ? [["HasProtectiveEarth", { tipo: "IFCBOOLEAN", v: true }]] : []
        ]);
      }
      if (t.itemCode) {
        produtosPorCodigo.set(t.itemCode, [...produtosPorCodigo.get(t.itemCode) ?? [], produto]);
      }
    }
    for (const q of (model.quadros ?? []).filter((x) => x.levelId === nivel.id)) {
      const produto = emitirQuadro(q, ctx, localNivel);
      produtos.push(produto);
      porQuadro.set(q.id, produto);
      porSistema.set("ELETRICA", [...porSistema.get("ELETRICA") ?? [], produto]);
      psetOpura(produto, q.uid, rotuloCurto(q.uid, "quadro"));
      const pq = preDimensionarQuadroCompleto(model, q.id, hipEl);
      const pai = q.quadroPaiId ? (model.quadros ?? []).find((x) => x.id === q.quadroPaiId) : void 0;
      emitirPset(ctx, produto, q.uid, "Pset_OpuraEletrica", [
        ["TipoDeQuadro", { tipo: "IFCLABEL", v: q.tipo ?? "QD" }],
        ...q.ligacao ? [["Ligacao_Declarada", { tipo: "IFCLABEL", v: q.ligacao }]] : [],
        ...q.tensaoV != null ? [["TensaoV_Declarada", { tipo: "IFCINTEGER", v: q.tensaoV }]] : [],
        ...pai ? [["QuadroPai", { tipo: "IFCLABEL", v: pai.nome }]] : [],
        ...q.dps ? [["DPS_Declarado", { tipo: "IFCLABEL", v: rotuloDoDPS(q.dps) }]] : [],
        ...q.icnKa != null ? [["Icn_kA_Declarada", { tipo: "IFCREAL", v: q.icnKa }]] : [],
        ...pq && pq.sDemandadaVA > 0 ? [["DemandaVA_Calculada", { tipo: "IFCREAL", v: Math.round(pq.sDemandadaVA) }]] : [],
        ...pq?.ibA != null ? [["IB_A_Calculada", { tipo: "IFCREAL", v: Math.round(pq.ibA * 10) / 10 }]] : []
      ]);
    }
    if (produtos.length > 0) {
      emitir(
        `IFCRELCONTAINEDINSPATIALSTRUCTURE(${guid(`cont-${nivel.id}`)},${historico},$,$,(${produtos.join(",")}),${pavimento})`
      );
    }
  }
  if (pavimentos.length > 0) {
    emitir(
      `IFCRELAGGREGATES(${guid("agg-edificio")},${historico},$,$,${edificio},(${pavimentos.join(",")}))`
    );
  }
  for (const [disciplina, membros] of porSistema) {
    if (membros.length === 0) continue;
    const sistema = emitir(
      `IFCDISTRIBUTIONSYSTEM(${guid(`sist-${disciplina}`)},${historico},${s(disciplina === "MECANICA_VENTILACAO" ? "MECANICA (exaust\xE3o)" : disciplina)},$,$,$,${SISTEMA_IFC[disciplina] ?? "$"})`
    );
    emitir(
      `IFCRELASSIGNSTOGROUP(${guid(`rel-sist-${disciplina}`)},${historico},$,$,(${membros.join(",")}),$,${sistema})`
    );
  }
  const fiacao = (model.circuitos ?? []).length > 0 ? composicaoDaRede(model) : null;
  const membrosCabo = [];
  const cabosPorPavimento = /* @__PURE__ */ new Map();
  for (const c of model.circuitos ?? []) {
    const membros = [...porCircuito.get(c.id) ?? []];
    const quadro = porQuadro.get(c.quadroId);
    if (quadro) membros.push(quadro);
    if (membros.length === 0) continue;
    const circuito = emitir(
      `IFCDISTRIBUTIONCIRCUIT(${guidDe(c.uid, `circuito-${c.id}`)},${historico},${s(c.nome)},$,$,$,.ELECTRICAL.)`
    );
    emitir(
      `IFCRELASSIGNSTOGROUP(${guidDe(uidDeterministico(`${c.uid}:rel`), `rel-cir-${c.id}`)},${historico},$,$,(${membros.join(",")}),$,${circuito})`
    );
    emitirPset(ctx, circuito, c.uid, "Pset_OpuraEletrica", [
      ...c.tipo ? [["Tipo", { tipo: "IFCLABEL", v: c.tipo }]] : [],
      ...c.tensaoV != null ? [["TensaoV", { tipo: "IFCINTEGER", v: c.tensaoV }]] : [],
      ...c.disjuntorA != null ? [["DisjuntorA_Declarado", { tipo: "IFCINTEGER", v: c.disjuntorA }]] : [],
      ...c.secaoMm2 != null ? [["SecaoMm2_Declarada", { tipo: "IFCREAL", v: c.secaoMm2 }]] : [],
      // E7.1 — o resto do que o circuito É. Declarado com sufixo; o que o motor
      // deriva, com "_Calculado"/"_Derivado" — quem recebe sabe quem decidiu.
      ...c.ligacao ? [["Ligacao_Declarada", { tipo: "IFCLABEL", v: c.ligacao }]] : [],
      ...rotuloDaFase(c.ligacao, c.fase) && c.ligacao !== "FFF" ? [["Fase_Declarada", { tipo: "IFCLABEL", v: rotuloDaFase(c.ligacao, c.fase) }]] : [],
      ...c.curva ? [["Curva_Declarada", { tipo: "IFCLABEL", v: c.curva }]] : [],
      ...c.reserva ? [["Reserva", { tipo: "IFCBOOLEAN", v: true }]] : [],
      ...(() => {
        const dr = drDoCircuito(model, c);
        return dr ? [["DR", { tipo: "IFCLABEL", v: `${rotuloDoDR(dr)}${dr.geral ? " (geral)" : dr.circuitoIds.length > 1 ? " (grupo)" : ""}` }]] : [];
      })(),
      ...(() => {
        const pd = preDimensionarCircuito(model, c, hipEl);
        const secao = c.secaoMm2 ?? pd.secaoCalculada?.secaoMm2 ?? null;
        return [
          ...pd.ibA != null && pd.sVA > 0 ? [["IB_A_Calculada", { tipo: "IFCREAL", v: Math.round(pd.ibA * 10) / 10 }]] : [],
          ["Condutores_Derivados", { tipo: "IFCLABEL", v: condutoresDoCircuito(c, secao, fiacao).texto }]
        ];
      })()
    ]);
    const soDesteCircuito = quant.trechos.map((qt) => ({ ...qt, condutoresPorSecao: qt.condutoresPorSecao.filter((x) => x.circuitoId === c.id) }));
    const quadroDoCircuito = (model.quadros ?? []).find((q) => q.id === c.quadroId);
    for (const cabo of agruparPorCondutor(soDesteCircuito)) {
      if (!(cabo.comprimentoM > 0)) continue;
      const sec = cabo.secaoMm2 != null ? `${String(cabo.secaoMm2).replace(".", ",")} mm\xB2` : "sem se\xE7\xE3o";
      const semente = `${c.uid}:cabo:${cabo.tipo}:${cabo.secaoMm2 ?? "x"}`;
      const produtoCabo = emitir(
        `IFCCABLESEGMENT(${guidDe(uidDeterministico(semente), `cabo-${c.id}-${cabo.tipo}-${cabo.secaoMm2 ?? "x"}`)},${historico},${s(`${c.nome} \xB7 ${ROTULO_DO_CONDUTOR[cabo.tipo]} ${sec}`)},$,$,$,$,$,.CONDUCTORSEGMENT.)`
      );
      emitirPset(ctx, produtoCabo, uidDeterministico(semente), "Pset_OpuraEletrica", [
        ["Circuito", { tipo: "IFCLABEL", v: c.nome }],
        ["TipoDeCondutor", { tipo: "IFCLABEL", v: ROTULO_DO_CONDUTOR[cabo.tipo] }],
        ...cabo.secaoMm2 != null ? [["SecaoMm2", { tipo: "IFCREAL", v: cabo.secaoMm2 }]] : []
      ]);
      emitirQto(ctx, produtoCabo, uidDeterministico(semente), "Qto_CableSegmentBaseQuantities", [
        { classe: "IFCQUANTITYLENGTH", nome: "Length", valor: cabo.comprimentoM * M, formula: "\u03A3 comprimento do eletroduto \xD7 condutores deste tipo e se\xE7\xE3o do circuito" }
      ]);
      membrosCabo.push(produtoCabo);
      const pav = quadroDoCircuito ? pavimentoDoNivel.get(quadroDoCircuito.levelId) : void 0;
      if (pav) cabosPorPavimento.set(pav, [...cabosPorPavimento.get(pav) ?? [], produtoCabo]);
    }
    if (membrosCabo.length > 0) {
      emitir(
        `IFCRELASSIGNSTOGROUP(${guidDe(uidDeterministico(`${c.uid}:rel-cabos`), `rel-cabos-${c.id}`)},${historico},$,$,(${membrosCabo.join(",")}),$,${circuito})`
      );
      membrosCabo.length = 0;
    }
  }
  for (const [pav, cabos] of cabosPorPavimento) {
    emitir(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${guid(`cont-cabos-${pav}`)},${historico},${s("Cabos")},$,(${cabos.join(",")}),${pav})`);
  }
  emitirTiposDeEsquadria(aberturasEmitidas, ctx, psetOpura);
  emitirTiposPorModelo(pecasComModelo, ctx);
  emitirClassificacao(ctx, produtosPorCodigo, o.fonteDaClassificacao ?? "SINAPI");
  if (geo?.projetada) {
    const crs = emitir(
      `IFCPROJECTEDCRS(${s(geo.projetada.crs)},$,$,$,$,$,${comprimento})`
    );
    emitir(
      `IFCMAPCONVERSION(${contexto},${crs},${n(geo.projetada.lesteM)},${n(geo.projetada.norteM)},${geo.elevacaoM != null ? n(geo.elevacaoM) : "0."},${n(Math.cos(thetaRad))},${n(Math.sin(thetaRad))},0.001)`
    );
  }
  const carimbo = data.toISOString().replace(/\.\d{3}Z$/, "");
  const cabecalho = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((${s("ViewDefinition [CoordinationView]")},${s(`COBERTURA PARCIAL: ${COBERTURA_IFC.join(" | ")}`)}),${s("2;1")});
FILE_NAME(${s(`${o.titulo} ${sufixoDaRevisao(o.revisao)}`)},${s(carimbo)},(${s(o.autor ?? "ORCACLOUD")}),(${s("ORCACLOUD")}),${s("OPURA Planta Inteligente")},${s("OPURA")},${s(o.hash)});
FILE_SCHEMA((${s(o.esquema ?? "IFC4")}));
ENDSEC;
DATA;
`;
  return `${cabecalho}${linhas.join("\n")}
ENDSEC;
END-ISO-10303-21;
`;
}
function emitirClassificacao(ctx, produtosPorCodigo, fonte) {
  if (produtosPorCodigo.size === 0) return;
  const { emitir, guid, historico } = ctx;
  const classificacao = emitir(
    `IFCCLASSIFICATION(${s("ORCACLOUD")},$,$,${s(fonte)},$,$,$)`
  );
  for (const codigo of [...produtosPorCodigo.keys()].sort()) {
    const produtos = [...new Set(produtosPorCodigo.get(codigo))];
    const referencia = emitir(
      `IFCCLASSIFICATIONREFERENCE($,${s(codigo)},${s(codigo)},${classificacao},$,$)`
    );
    emitir(
      `IFCRELASSOCIATESCLASSIFICATION(${guid(`class-${fonte}-${codigo}`)},${historico},$,$,(${produtos.join(",")}),${referencia})`
    );
  }
}
function valorIfc(v) {
  switch (v.tipo) {
    case "IFCBOOLEAN":
      return `IFCBOOLEAN(${v.v ? ".T." : ".F."})`;
    case "IFCINTEGER":
      return `IFCINTEGER(${Math.trunc(v.v)})`;
    case "IFCAREAMEASURE":
    case "IFCPLANEANGLEMEASURE":
    case "IFCREAL":
    case "IFCPOSITIVELENGTHMEASURE":
    case "IFCMONETARYMEASURE":
    case "IFCELECTRICVOLTAGEMEASURE":
      return `${v.tipo}(${n(v.v)})`;
    default:
      return `${v.tipo}(${s(v.v)})`;
  }
}
function psetDeIncendio(ctx, produto, t, numero, calc) {
  const p = [];
  if (numero) p.push(["Numero_Derivado", { tipo: "IFCLABEL", v: numero }]);
  if (t.fatorK != null) p.push(["FatorK_Declarado", { tipo: "IFCREAL", v: t.fatorK }]);
  if (t.posicaoSprinkler) p.push(["PosicaoSprinkler_Declarada", { tipo: "IFCLABEL", v: t.posicaoSprinkler }]);
  if (t.agenteExtintor) p.push(["AgenteExtintor_Declarado", { tipo: "IFCLABEL", v: t.agenteExtintor }]);
  if (t.cargaExtintorKg != null) p.push(["CargaExtintorKg_Declarada", { tipo: "IFCREAL", v: t.cargaExtintorKg }]);
  if (t.capacidadeExtintora) p.push(["CapacidadeExtintora_Declarada", { tipo: "IFCLABEL", v: t.capacidadeExtintora }]);
  if (t.codigoPlaca) p.push(["CodigoPlaca_Declarado", { tipo: "IFCLABEL", v: t.codigoPlaca }]);
  if (t.autonomiaMin != null) p.push(["AutonomiaMin_Declarada", { tipo: "IFCREAL", v: t.autonomiaMin }]);
  if (calc) {
    p.push(["VazaoLmin_Calculada", { tipo: "IFCREAL", v: Math.round(calc.vazaoLmin * 10) / 10 }]);
    p.push(["PressaoNoBicoKpa_Calculada", { tipo: "IFCREAL", v: Math.round(calc.pressaoNoBicoKpa * 10) / 10 }]);
    p.push(["Atende_Calculada", { tipo: "IFCBOOLEAN", v: calc.atende }]);
  }
  emitirPset(ctx, produto, t.uid, "Pset_OpuraIncendio", p);
}
function psetDeClimatizacao(ctx, produto, t, numero, numeroDaCondensadora, calc) {
  const p = [];
  if (numero) p.push(["Numero_Derivado", { tipo: "IFCLABEL", v: numero }]);
  if (t.capacidadeBtuH != null) p.push(["CapacidadeBtuH_Declarada", { tipo: "IFCINTEGER", v: t.capacidadeBtuH }]);
  if (t.vazaoM3h != null) p.push(["VazaoM3h_Declarada", { tipo: "IFCREAL", v: t.vazaoM3h }]);
  if (numeroDaCondensadora) p.push(["Condensadora_Declarada", { tipo: "IFCLABEL", v: numeroDaCondensadora }]);
  if (calc?.cargaDoAmbienteBtuH != null) p.push(["CargaDoAmbienteBtuH_Calculada", { tipo: "IFCINTEGER", v: Math.round(calc.cargaDoAmbienteBtuH) }]);
  if (calc?.atende != null) p.push(["Atende_Calculada", { tipo: "IFCBOOLEAN", v: calc.atende }]);
  if (calc?.vazaoM3h != null) p.push(["VazaoM3h_Calculada", { tipo: "IFCREAL", v: Math.round(calc.vazaoM3h) }]);
  emitirPset(ctx, produto, t.uid, "Pset_OpuraClimatizacao", p);
}
function psetDoTrechoDeClimatizacao(ctx, produto, t) {
  const p = [];
  if (t.bitolaSuccaoMm != null) p.push(["BitolaSuccaoMm_Declarada", { tipo: "IFCINTEGER", v: t.bitolaSuccaoMm }]);
  if (t.isolamentoMm != null) p.push(["IsolamentoMm_Declarado", { tipo: "IFCINTEGER", v: t.isolamentoMm }]);
  if (t.alturaDutoMm != null) p.push(["AlturaDutoMm_Declarada", { tipo: "IFCINTEGER", v: t.alturaDutoMm }]);
  emitirPset(ctx, produto, t.uid, "Pset_OpuraClimatizacao", p);
}
function emitirPset(ctx, produto, uidPai, nome, props) {
  if (props.length === 0) return;
  const { emitir, guidFilho, historico } = ctx;
  const refs = props.map(
    ([nomeProp, v]) => emitir(`IFCPROPERTYSINGLEVALUE(${s(nomeProp)},$,${valorIfc(v)},$)`)
  );
  const pset = emitir(
    `IFCPROPERTYSET(${guidFilho(uidPai, nome, produto)},${historico},${s(nome)},$,(${refs.join(",")}))`
  );
  emitir(
    `IFCRELDEFINESBYPROPERTIES(${guidFilho(uidPai, `rel-${nome}`, produto)},${historico},$,$,(${produto}),${pset})`
  );
}
function emitirQto(ctx, produto, uidPai, nome, grandezas) {
  const validas = grandezas.filter((g) => Number.isFinite(g.valor));
  if (validas.length === 0) return;
  const { emitir, guidFilho, historico } = ctx;
  const refs = validas.map(
    (g) => emitir(`${g.classe}(${s(g.nome)},$,$,${n(g.valor)},${g.formula ? s(g.formula) : "$"})`)
  );
  const qto = emitir(
    `IFCELEMENTQUANTITY(${guidFilho(uidPai, nome, produto)},${historico},${s(nome)},$,$,(${refs.join(",")}))`
  );
  emitir(
    `IFCRELDEFINESBYPROPERTIES(${guidFilho(uidPai, `rel-${nome}`, produto)},${historico},$,$,(${produto}),${qto})`
  );
}
var M = 1e3;
function emitirQtoParede(ctx, produto, w, q) {
  if (!q) return;
  emitirQto(ctx, produto, w.uid, "Qto_WallBaseQuantities", [
    // quant-1.33.0: o comprimento REAL (corpo recortado nas junções) — o ramo de um T termina na face da hospedeira.
    // O eixo de ponta a ponta continua no desenho (a geometria do IfcWall), não na quantidade.
    { classe: "IFCQUANTITYLENGTH", nome: "Length", valor: q.comprimentoM * M },
    { classe: "IFCQUANTITYLENGTH", nome: "Width", valor: w.thicknessMm },
    { classe: "IFCQUANTITYLENGTH", nome: "Height", valor: w.heightMm },
    { classe: "IFCQUANTITYAREA", nome: "GrossSideArea", valor: q.areaFaceBrutaM2 },
    { classe: "IFCQUANTITYAREA", nome: "NetSideArea", valor: q.areaFaceLiquidaM2 },
    { classe: "IFCQUANTITYVOLUME", nome: "GrossVolume", valor: q.areaFaceBrutaM2 * q.espessuraM },
    { classe: "IFCQUANTITYVOLUME", nome: "NetVolume", valor: q.volumeM3 }
  ]);
}
function emitirQtoAbertura(ctx, produto, o, q) {
  emitirQto(ctx, produto, o.uid, o.kind === "window" ? "Qto_WindowBaseQuantities" : "Qto_DoorBaseQuantities", [
    { classe: "IFCQUANTITYLENGTH", nome: "Width", valor: o.widthMm },
    { classe: "IFCQUANTITYLENGTH", nome: "Height", valor: o.heightMm },
    { classe: "IFCQUANTITYAREA", nome: "Area", valor: q?.areaM2 ?? o.widthMm * o.heightMm / (M * M) }
  ]);
}
function emitirQtoEstrutura(ctx, produto, peca, q) {
  if (!q) return;
  const classe = CLASSE_IFC[peca.kind];
  const forma = FORMA_ESTRUTURAL[peca.kind];
  const grandezas = [];
  if (forma === "AREA") {
    grandezas.push({ classe: "IFCQUANTITYLENGTH", nome: "Depth", valor: peca.alturaMm });
    grandezas.push({ classe: "IFCQUANTITYAREA", nome: "GrossArea", valor: q.areaPlantaM2 });
  } else {
    grandezas.push({
      classe: "IFCQUANTITYLENGTH",
      nome: "Length",
      valor: forma === "LINHA" ? q.comprimentoM * M : peca.alturaMm
    });
    grandezas.push({ classe: "IFCQUANTITYAREA", nome: classe.superficie, valor: q.areaFormaM2 });
  }
  grandezas.push(
    { classe: "IFCQUANTITYVOLUME", nome: "GrossVolume", valor: q.volumeConcretoM3 + q.volumeCedidoM3, formula: q.formula },
    { classe: "IFCQUANTITYVOLUME", nome: "NetVolume", valor: q.volumeConcretoM3, formula: q.formula }
  );
  emitirQto(ctx, produto, peca.uid, classe.qto, grandezas);
}
function emitirQtoAmbiente(ctx, produto, espaco, peDireitoMm, q) {
  if (!q) return;
  emitirQto(ctx, produto, espaco.labelUid, "Qto_SpaceBaseQuantities", [
    { classe: "IFCQUANTITYLENGTH", nome: "Height", valor: peDireitoMm },
    { classe: "IFCQUANTITYLENGTH", nome: "GrossPerimeter", valor: q.perimetroEixoM * M },
    // EIXO × PISO — a distinção que decide o orçamento (ver `quantities.ts`).
    { classe: "IFCQUANTITYAREA", nome: "GrossFloorArea", valor: q.areaEixoM2 },
    { classe: "IFCQUANTITYAREA", nome: "NetFloorArea", valor: q.areaPisoM2, formula: q.formulaAreaPiso }
  ]);
}
function emitirEscada(model, e, ctx, localNivel) {
  const { emitir, guidDe, historico, dirZ, dirX, subContexto } = ctx;
  const fatias = fatiasDaEscada(model, e);
  if (fatias.length === 0) return null;
  const med = medirEscada(model, e);
  const rampa = e.tipo === "RAMPA";
  const solidos = [];
  let volumeMm3 = 0;
  for (const f of fatias) {
    const p0 = f.cantos[0];
    const p1 = f.cantos[1];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const comp = Math.hypot(dx, dy);
    if (comp === 0) continue;
    const dir = { x: dx / comp, y: dy / comp };
    const nrm = { x: dir.y, y: -dir.x };
    const largura = Math.hypot(f.cantos[3].x - p0.x, f.cantos[3].y - p0.y);
    if (largura === 0) continue;
    const xs = f.cantos.map((c) => (c.x - p0.x) * dir.x + (c.y - p0.y) * dir.y);
    const xMin = Math.min(...xs);
    const xMax = Math.max(...xs);
    const cotaA = f.cotasMm[0];
    const cotaB = f.cotasMm[1];
    if (xMax - xMin <= 0) continue;
    const perfil = [
      { x: xMin, y: 0 },
      { x: xMax, y: 0 },
      { x: xMax, y: cotaB },
      { x: xMin, y: cotaA }
    ];
    volumeMm3 += (xMax - xMin) * (cotaA + cotaB) / 2 * largura;
    const pontos = perfil.map((q) => emitir(`IFCCARTESIANPOINT((${n(q.x)},${n(q.y)}))`));
    const contorno = emitir(`IFCPOLYLINE((${pontos.join(",")},${pontos[0]}))`);
    const perfilDef = emitir(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${contorno})`);
    const origem = emitir(`IFCCARTESIANPOINT((${n(p0.x)},${n(p0.y)},${n(baseDaEscadaMm(model, e))}))`);
    const eixoZ = emitir(`IFCDIRECTION((${n(nrm.x)},${n(nrm.y)},0.))`);
    const eixoX = emitir(`IFCDIRECTION((${n(dir.x)},${n(dir.y)},0.))`);
    const placement = emitir(`IFCAXIS2PLACEMENT3D(${origem},${eixoZ},${eixoX})`);
    const solido = emitir(`IFCEXTRUDEDAREASOLID(${perfilDef},${placement},${dirZ},${n(largura)})`);
    solidos.push(solido);
  }
  if (solidos.length === 0) return null;
  const forma = emitir(`IFCSHAPEREPRESENTATION(${subContexto},'Body','SweptSolid',(${solidos.join(",")}))`);
  const pds = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);
  const eixo = emitir(`IFCAXIS2PLACEMENT3D(${emitir("IFCCARTESIANPOINT((0.,0.,0.))")},${dirZ},${dirX})`);
  const local = emitir(`IFCLOCALPLACEMENT(${localNivel},${eixo})`);
  const voltas = e.pontos.length - 2;
  const tipo = voltas <= 0 ? rampa ? ".STRAIGHT_RUN_RAMP." : ".STRAIGHT_RUN_STAIR." : voltas === 1 ? rampa ? ".QUARTER_TURN_RAMP." : ".QUARTER_TURN_STAIR." : voltas === 2 ? rampa ? ".HALF_TURN_RAMP." : ".HALF_TURN_STAIR." : ".NOTDEFINED.";
  const nome = e.rotulo || (rampa ? "Rampa" : `Escada ${med.degraus} degraus`);
  const rotulo = e.uid ? rotuloCurto(e.uid, "stair") : void 0;
  const produto = emitir(
    `${rampa ? "IFCRAMP" : "IFCSTAIR"}(${guidDe(e.uid, `escada-${e.id}`)},${historico},${s(nome)},$,$,${local},${pds},${rotulo ? s(rotulo) : "$"},${tipo})`
  );
  if (rampa) {
    emitirPset(ctx, produto, e.uid, "Pset_RampCommon", [
      ["IsExternal", { tipo: "IFCBOOLEAN", v: false }],
      ["RequiredSlope", { tipo: "IFCPLANEANGLEMEASURE", v: Math.atan(med.inclinacaoPct / 100) }]
    ]);
    emitirQto(ctx, produto, e.uid, "Qto_RampBaseQuantities", [
      { classe: "IFCQUANTITYLENGTH", nome: "Length", valor: med.comprimentoInclinadoMm },
      { classe: "IFCQUANTITYLENGTH", nome: "Width", valor: e.larguraMm },
      { classe: "IFCQUANTITYAREA", nome: "GrossArea", valor: med.areaPlantaMm2 / 1e6 },
      { classe: "IFCQUANTITYAREA", nome: "NetArea", valor: med.areaPlantaMm2 / 1e6 },
      { classe: "IFCQUANTITYVOLUME", nome: "GrossVolume", valor: volumeMm3 / 1e9 },
      { classe: "IFCQUANTITYVOLUME", nome: "NetVolume", valor: volumeMm3 / 1e9 }
    ]);
  } else {
    emitirPset(ctx, produto, e.uid, "Pset_StairCommon", [
      ["IsExternal", { tipo: "IFCBOOLEAN", v: false }],
      ["NumberOfRiser", { tipo: "IFCINTEGER", v: med.degraus }],
      ["NumberOfTreads", { tipo: "IFCINTEGER", v: Math.max(0, med.degraus - 1) }],
      ["RiserHeight", { tipo: "IFCPOSITIVELENGTHMEASURE", v: med.espelhoMm }],
      ["TreadLength", { tipo: "IFCPOSITIVELENGTHMEASURE", v: med.pisoMm }]
    ]);
    emitirQto(ctx, produto, e.uid, "Qto_StairBaseQuantities", [
      { classe: "IFCQUANTITYLENGTH", nome: "Length", valor: med.comprimentoInclinadoMm },
      { classe: "IFCQUANTITYVOLUME", nome: "GrossVolume", valor: volumeMm3 / 1e9 },
      { classe: "IFCQUANTITYVOLUME", nome: "NetVolume", valor: volumeMm3 / 1e9 }
    ]);
  }
  return produto;
}
function emitirTelhado(aguas, nivel, ctx, localNivel, extras) {
  const { emitir, guid, guidDe, guidFilho, historico, dirZ, dirX, subContexto } = ctx;
  const lajes = [];
  let projetadaM2 = 0;
  let realM2 = 0;
  for (const r of aguas) {
    const plano = planoDaAgua(r);
    const nrm = normalDaAgua(r);
    const med = extras.qAgua.get(r.id) ?? medirAgua(r);
    projetadaM2 += med.areaProjetadaM2;
    realM2 += med.areaRealM2;
    const perfil = perfilDaAguaNoPlano(r);
    const pontos = perfil.map((p) => emitir(`IFCCARTESIANPOINT((${n(p.x)},${n(p.y)}))`));
    const contorno = emitir(`IFCPOLYLINE((${pontos.join(",")},${pontos[0]}))`);
    const perfilDef = emitir(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${contorno})`);
    const o = plano.origem;
    const origem = emitir(
      `IFCCARTESIANPOINT((${n(o.x - nrm.x * r.espessuraMm)},${n(o.y - nrm.y * r.espessuraMm)},${n(r.baseMm - nrm.z * r.espessuraMm)}))`
    );
    const eixoZ = emitir(`IFCDIRECTION((${n(nrm.x)},${n(nrm.y)},${n(nrm.z)}))`);
    const eixoX = emitir(`IFCDIRECTION((${n(plano.eixoX.x)},${n(plano.eixoX.y)},0.))`);
    const placement = emitir(`IFCAXIS2PLACEMENT3D(${origem},${eixoZ},${eixoX})`);
    const eixoPerfil = emitir(
      `IFCAXIS2PLACEMENT3D(${emitir("IFCCARTESIANPOINT((0.,0.,0.))")},${dirZ},${dirX})`
    );
    const solido = emitir(`IFCEXTRUDEDAREASOLID(${perfilDef},${eixoPerfil},${dirZ},${n(r.espessuraMm)})`);
    const forma = emitir(`IFCSHAPEREPRESENTATION(${subContexto},'Body','SweptSolid',(${solido}))`);
    const pds = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);
    const local = emitir(`IFCLOCALPLACEMENT(${localNivel},${placement})`);
    const rotulo = r.uid ? rotuloCurto(r.uid, "roof") : void 0;
    const laje = emitir(
      `IFCSLAB(${guidDe(r.uid, `agua-${r.id}`)},${historico},${s(`\xC1gua ${r.inclinacaoPct}%`)},$,$,${local},${pds},${rotulo ? s(rotulo) : "$"},.ROOF.)`
    );
    lajes.push(laje);
    emitirPset(ctx, laje, r.uid, "Pset_SlabCommon", [
      ["IsExternal", { tipo: "IFCBOOLEAN", v: true }],
      ["PitchAngle", { tipo: "IFCPLANEANGLEMEASURE", v: Math.atan(plano.tg) }]
    ]);
    extras.psetOpura(laje, r.uid, rotulo);
    emitirQto(ctx, laje, r.uid, "Qto_SlabBaseQuantities", [
      { classe: "IFCQUANTITYLENGTH", nome: "Depth", valor: r.espessuraMm },
      { classe: "IFCQUANTITYLENGTH", nome: "Perimeter", valor: med.comprimentoBeiralM * 1e3 * 0 + perimetroMm(r) },
      // ÁREA REAL, não projetada: é a superfície da laje inclinada.
      { classe: "IFCQUANTITYAREA", nome: "GrossArea", valor: med.areaRealM2, formula: med.formula },
      { classe: "IFCQUANTITYAREA", nome: "NetArea", valor: med.areaRealM2 },
      { classe: "IFCQUANTITYVOLUME", nome: "GrossVolume", valor: med.areaRealM2 * r.espessuraMm / 1e3 },
      { classe: "IFCQUANTITYVOLUME", nome: "NetVolume", valor: med.areaRealM2 * r.espessuraMm / 1e3 }
    ]);
  }
  const tipo = aguas.length === 1 ? aguas[0].inclinacaoPct === 0 ? ".FLAT_ROOF." : ".SHED_ROOF." : ".NOTDEFINED.";
  const eixoTelhado = emitir(
    `IFCAXIS2PLACEMENT3D(${emitir("IFCCARTESIANPOINT((0.,0.,0.))")},${dirZ},${dirX})`
  );
  const localTelhado = emitir(`IFCLOCALPLACEMENT(${localNivel},${eixoTelhado})`);
  const telhado = emitir(
    `IFCROOF(${guidFilho(nivel.uid, "telhado", `telhado-${nivel.id}`)},${historico},${s(`Telhado \u2014 ${nivel.name}`)},$,$,${localTelhado},$,$,${tipo})`
  );
  emitir(`IFCRELAGGREGATES(${guid(`agg-telhado-${nivel.id}`)},${historico},$,$,${telhado},(${lajes.join(",")}))`);
  emitirPset(ctx, telhado, void 0, "Pset_RoofCommon", [
    ["IsExternal", { tipo: "IFCBOOLEAN", v: true }],
    ["ProjectedArea", { tipo: "IFCAREAMEASURE", v: projetadaM2 }],
    ["TotalArea", { tipo: "IFCAREAMEASURE", v: realM2 }]
  ]);
  emitirQto(ctx, telhado, void 0, "Qto_RoofBaseQuantities", [
    { classe: "IFCQUANTITYAREA", nome: "GrossArea", valor: realM2 },
    { classe: "IFCQUANTITYAREA", nome: "NetArea", valor: realM2 },
    { classe: "IFCQUANTITYAREA", nome: "ProjectedArea", valor: projetadaM2 }
  ]);
  return telhado;
}
function perimetroMm(r) {
  let total = 0;
  for (let i = 0; i < r.pontos.length; i++) {
    const a = r.pontos[i];
    const b = r.pontos[(i + 1) % r.pontos.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}
function emitirParede(w, ctx, localNivel, paredesDoNivel) {
  const { emitir, guidDe, historico, dirZ, dirX, subContexto } = ctx;
  const avA = extensaoDeCanto(paredesDoNivel, w, "a");
  const avB = extensaoDeCanto(paredesDoNivel, w, "b");
  const comp = wallLength(w) + avA + avB;
  const perfil = emitir(
    `IFCRECTANGLEPROFILEDEF(.AREA.,$,${ctx.origem2d},${n(comp)},${n(w.thicknessMm)})`
  );
  const angulo = Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x);
  const desloc = (avB - avA) / 2;
  const meioX = (w.a.x + w.b.x) / 2 + Math.cos(angulo) * desloc;
  const meioY = (w.a.y + w.b.y) / 2 + Math.sin(angulo) * desloc;
  const direcao = emitir(
    `IFCDIRECTION((${n(Math.cos(angulo))},${n(Math.sin(angulo))},0.))`
  );
  const centro = emitir(`IFCCARTESIANPOINT((${n(meioX)},${n(meioY)},0.))`);
  const eixoParede = emitir(`IFCAXIS2PLACEMENT3D(${centro},${dirZ},${direcao})`);
  const eixoPerfil = emitir(
    `IFCAXIS2PLACEMENT3D(${emitir("IFCCARTESIANPOINT((0.,0.,0.))")},${dirZ},${dirX})`
  );
  const solido = emitir(
    `IFCEXTRUDEDAREASOLID(${perfil},${eixoPerfil},${dirZ},${n(w.heightMm)})`
  );
  const forma = emitir(`IFCSHAPEREPRESENTATION(${subContexto},'Body','SweptSolid',(${solido}))`);
  const eixoA = emitir(`IFCCARTESIANPOINT((${n(-comp / 2 + avA)},0.))`);
  const eixoB = emitir(`IFCCARTESIANPOINT((${n(comp / 2 - avB)},0.))`);
  const linhaDoEixo = emitir(`IFCPOLYLINE((${eixoA},${eixoB}))`);
  const formaEixo = emitir(
    `IFCSHAPEREPRESENTATION(${ctx.subContextoEixo},'Axis','Curve2D',(${linhaDoEixo}))`
  );
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${formaEixo},${forma}))`);
  const localParede = emitir(`IFCLOCALPLACEMENT(${localNivel},${eixoParede})`);
  const tag = w.uid ? s(rotuloCurto(w.uid, "wall")) : "$";
  const produto = emitir(
    // CORTINA DE VIDRO (P2.20): a pele de vidro é IfcCurtainWall, com a mesma
    // geometria (o volume é o do plano dos montantes). O brise não sai no IFC.
    (w.cortina ? `IFCCURTAINWALL(` : `IFCWALL(`) + `${guidDe(w.uid, `par-${w.id}`)},${historico},${s(
      w.cortina ? `Cortina de ${w.cortina.painel.toLowerCase()} \xB7 m\xF3dulo ${w.cortina.moduloMm} mm` : w.camadas?.length ? `Parede ${w.thicknessMm} mm (${w.camadas.length} camadas)` : `Parede ${w.thicknessMm} mm`
    )},$,$,${localParede},${produtoForma},${tag},.NOTDEFINED.)`
  );
  return { produto, localParede, avA, comp };
}
function emitirAbertura(o, w, parede, ctx, extras) {
  const { emitir, guid, guidDe, historico, dirZ, dirX, subContexto } = ctx;
  const nome = nomeDaAbertura(o);
  const rotulo = o.uid ? rotuloCurto(o.uid, "opening") : void 0;
  const xVao = -parede.comp / 2 + parede.avA + o.offsetMm + o.widthMm / 2;
  const pontoVao = emitir(`IFCCARTESIANPOINT((${n(xVao)},0.,${n(o.sillMm)}))`);
  const eixoVao = emitir(`IFCAXIS2PLACEMENT3D(${pontoVao},${dirZ},${dirX})`);
  const localVao = emitir(`IFCLOCALPLACEMENT(${parede.localParede},${eixoVao})`);
  const perfilVao = emitir(
    `IFCRECTANGLEPROFILEDEF(.AREA.,$,${ctx.origem2d},${n(o.widthMm)},${n(w.thicknessMm + 2 * FOLGA_VAO_MM)})`
  );
  const eixoPerfilVao = emitir(
    `IFCAXIS2PLACEMENT3D(${emitir("IFCCARTESIANPOINT((0.,0.,0.))")},${dirZ},${dirX})`
  );
  const solidoVao = emitir(`IFCEXTRUDEDAREASOLID(${perfilVao},${eixoPerfilVao},${dirZ},${n(o.heightMm)})`);
  const formaVao = emitir(`IFCSHAPEREPRESENTATION(${subContexto},'Body','SweptSolid',(${solidoVao}))`);
  const pdsVao = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${formaVao}))`);
  const vao = emitir(
    `IFCOPENINGELEMENT(${ctx.guidFilho(o.uid, "vao", `vao-${o.id}`)},${historico},${s(`V\xE3o \u2014 ${nome}`)},$,$,${localVao},${pdsVao},$,.OPENING.)`
  );
  emitir(`IFCRELVOIDSELEMENT(${guid(`voids-${o.uid ?? o.id}`)},${historico},$,$,${parede.produto},${vao})`);
  if (o.kind === "passage") return null;
  const gira = o.kind !== "sliding" && o.swingReversed;
  const dirFolha = gira ? emitir("IFCDIRECTION((-1.,0.,0.))") : dirX;
  const eixoFolha = emitir(
    `IFCAXIS2PLACEMENT3D(${emitir("IFCCARTESIANPOINT((0.,0.,0.))")},${dirZ},${dirFolha})`
  );
  const localFolha = emitir(`IFCLOCALPLACEMENT(${localVao},${eixoFolha})`);
  const perfilFolha = emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${ctx.origem2d},${n(o.widthMm)},${n(w.thicknessMm)})`);
  const eixoPerfilFolha = emitir(
    `IFCAXIS2PLACEMENT3D(${emitir("IFCCARTESIANPOINT((0.,0.,0.))")},${dirZ},${dirX})`
  );
  const solidoFolha = emitir(
    `IFCEXTRUDEDAREASOLID(${perfilFolha},${eixoPerfilFolha},${dirZ},${n(o.heightMm)})`
  );
  const formaFolha = emitir(`IFCSHAPEREPRESENTATION(${subContexto},'Body','SweptSolid',(${solidoFolha}))`);
  const pdsFolha = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${formaFolha}))`);
  const tag = rotulo ? s(rotulo) : "$";
  const produto = o.kind === "window" ? emitir(
    `IFCWINDOW(${guidDe(o.uid, `abr-${o.id}`)},${historico},${s(`${nome} ${o.widthMm}\xD7${o.heightMm}`)},$,$,${localFolha},${pdsFolha},${tag},${n(o.heightMm)},${n(o.widthMm)},.WINDOW.,.NOTDEFINED.,$)`
  ) : emitir(
    `IFCDOOR(${guidDe(o.uid, `abr-${o.id}`)},${historico},${s(`${nome} ${o.widthMm}\xD7${o.heightMm}`)},$,$,${localFolha},${pdsFolha},${tag},${n(o.heightMm)},${n(o.widthMm)},.DOOR.,${operacaoIfcDaAbertura(o)},$)`
  );
  emitir(`IFCRELFILLSELEMENT(${guid(`fills-${o.uid ?? o.id}`)},${historico},$,$,${vao},${produto})`);
  if (extras.externa !== null) {
    emitirPset(ctx, produto, o.uid, o.kind === "window" ? "Pset_WindowCommon" : "Pset_DoorCommon", [
      ["IsExternal", { tipo: "IFCBOOLEAN", v: extras.externa }]
    ]);
  }
  extras.psetOpura(produto, o.uid, rotulo);
  emitirQtoAbertura(ctx, produto, o, extras.quant);
  return produto;
}
function emitirTiposDeEsquadria(aberturas, ctx, psetOpura) {
  const { emitir, guid, historico } = ctx;
  const grupos = /* @__PURE__ */ new Map();
  for (const { produto, o } of aberturas) {
    const chave = assinaturaDaEsquadria(o);
    const g = grupos.get(chave);
    if (g) g.produtos.push(produto);
    else grupos.set(chave, { o, produtos: [produto] });
  }
  for (const [chave, g] of [...grupos.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const o = g.o;
    const nome = nomeDaEsquadria(o);
    const janela = o.kind === "window";
    const item = o.esquadria?.itemCode ?? "";
    const tipo = emitir(
      `${janela ? "IFCWINDOWTYPE" : "IFCDOORTYPE"}(${guid(`tipo-esquadria:${chave}`)},${historico},${s(nome)},${o.esquadria?.descricao ? s(o.esquadria.descricao) : "$"},$,$,$,${item ? s(item) : "$"},$,${janela ? ".WINDOW." : ".DOOR."},.NOTDEFINED.,.F.,$)`
    );
    emitir(
      `IFCRELDEFINESBYTYPE(${guid(`deftipo:${chave}`)},${historico},$,$,(${g.produtos.join(",")}),${tipo})`
    );
    psetOpura(tipo, void 0, nome, item ? [item] : []);
  }
}
function emitirTiposPorModelo(pecas, ctx) {
  const { emitir, guid, historico } = ctx;
  const grupos = /* @__PURE__ */ new Map();
  for (const p of pecas) {
    const chave = `${p.entidade}:${p.nome}`;
    const g = grupos.get(chave);
    if (g) g.produtos.push(p.produto);
    else grupos.set(chave, { p, produtos: [p.produto] });
  }
  for (const [chave, { p, produtos }] of [...grupos.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const tipo = emitir(`${p.entidade}(${guid(`tipo-modelo:${chave}`)},${historico},${s(p.nome)},$,$,$,$,$,$,${p.predefinido})`);
    emitir(`IFCRELDEFINESBYTYPE(${guid(`deftipo-modelo:${chave}`)},${historico},$,$,(${produtos.join(",")}),${tipo})`);
  }
}
var SISTEMA_IFC = {
  ELETRICA: ".ELECTRICAL.",
  AGUA_FRIA: ".DOMESTICCOLDWATER.",
  AGUA_QUENTE: ".DOMESTICHOTWATER.",
  ESGOTO: ".SEWAGE.",
  PLUVIAL: ".STORMWATER.",
  INCENDIO: ".FIREPROTECTION.",
  // E0.4 do roadmap de climatização (04/10/2026): sem esta entrada o sistema do duto saía com
  // PredefinedType `$`. É .AIRCONDITIONING. (e não .VENTILATION.) porque a disciplina mecânica
  // de hoje nasce dos equipamentos de ar-condicionado; a rede só de ventilação/exaustão ganha o
  // seu tipo quando existir como tal (E7).
  MECANICA: ".AIRCONDITIONING.",
  // C14 (10/10/2026): a rede de duto SÓ de exaustão (exaustor e nenhum insuflamento) é ventilação.
  MECANICA_VENTILACAO: ".VENTILATION.",
  // Climatização E3.2 (0.92.0): a linha é refrigeração; o dreno é drenagem.
  FRIGORIGENA: ".REFRIGERATION.",
  DRENO_AC: ".DRAINAGE."
};
var INSUFLAM_AR = /* @__PURE__ */ new Set(["DIFUSOR", "GRELHA_INSUFLAMENTO", "BOCAL_AR", "EVAPORADORA_DUTADA", "CAIXA_DISTRIBUICAO_AR"]);
function idsDaRedeDeExaustao(model) {
  const trechos = (model.trechos ?? []).filter((t) => t.disciplina === "MECANICA");
  const terminais = (model.terminais ?? []).filter((t) => t.disciplina === "MECANICA");
  if (!terminais.some((t) => t.tipoHidraulico === "EXAUSTOR_AR")) return /* @__PURE__ */ new Set();
  const pai = /* @__PURE__ */ new Map();
  const raiz = (k) => {
    let r = k;
    while (pai.get(r) !== r) r = pai.get(r);
    pai.set(k, r);
    return r;
  };
  const no = (k) => {
    if (!pai.has(k)) pai.set(k, k);
    return k;
  };
  const unir = (a, b) => pai.set(raiz(no(a)), raiz(no(b)));
  const chave = (levelId, p) => `${levelId}|${p.x},${p.y}`;
  for (const t of trechos) {
    unir(`trc:${t.id}`, chave(t.levelId, t.a));
    unir(`trc:${t.id}`, chave(t.levelId, t.b));
  }
  for (const t of terminais) unir(`trm:${t.id}`, chave(t.levelId, t.at));
  const grupos = /* @__PURE__ */ new Map();
  const grupo = (k) => {
    const r = raiz(k);
    let g = grupos.get(r);
    if (!g) grupos.set(r, g = { exaustor: false, insufla: false, ids: [] });
    return g;
  };
  for (const t of trechos) grupo(`trc:${t.id}`).ids.push(t.id);
  for (const t of terminais) {
    const g = grupo(`trm:${t.id}`);
    g.ids.push(t.id);
    if (t.tipoHidraulico === "EXAUSTOR_AR") g.exaustor = true;
    if (t.tipoHidraulico && INSUFLAM_AR.has(t.tipoHidraulico)) g.insufla = true;
  }
  const saida = /* @__PURE__ */ new Set();
  for (const g of grupos.values()) if (g.exaustor && !g.insufla && g.ids.length > 1) g.ids.forEach((id) => saida.add(id));
  return saida;
}
var CLASSE_DO_TRECHO = {
  AGUA_FRIA: { entidade: "IFCPIPESEGMENT", predefinido: ".RIGIDSEGMENT.", qto: "Qto_PipeSegmentBaseQuantities" },
  AGUA_QUENTE: { entidade: "IFCPIPESEGMENT", predefinido: ".RIGIDSEGMENT.", qto: "Qto_PipeSegmentBaseQuantities" },
  ESGOTO: { entidade: "IFCPIPESEGMENT", predefinido: ".RIGIDSEGMENT.", qto: "Qto_PipeSegmentBaseQuantities" },
  PLUVIAL: { entidade: "IFCPIPESEGMENT", predefinido: ".RIGIDSEGMENT.", qto: "Qto_PipeSegmentBaseQuantities" },
  INCENDIO: { entidade: "IFCPIPESEGMENT", predefinido: ".RIGIDSEGMENT.", qto: "Qto_PipeSegmentBaseQuantities" },
  ELETRICA: { entidade: "IFCCABLECARRIERSEGMENT", predefinido: ".CONDUITSEGMENT.", qto: "Qto_CableCarrierSegmentBaseQuantities" },
  MECANICA: { entidade: "IFCDUCTSEGMENT", predefinido: ".RIGIDSEGMENT.", qto: "Qto_DuctSegmentBaseQuantities" },
  FRIGORIGENA: { entidade: "IFCPIPESEGMENT", predefinido: ".RIGIDSEGMENT.", qto: "Qto_PipeSegmentBaseQuantities" },
  DRENO_AC: { entidade: "IFCPIPESEGMENT", predefinido: ".RIGIDSEGMENT.", qto: "Qto_PipeSegmentBaseQuantities" }
};
var classeDoTrecho = (disciplina) => CLASSE_DO_TRECHO[disciplina] ?? { entidade: "IFCPIPESEGMENT", predefinido: ".RIGIDSEGMENT.", qto: "Qto_PipeSegmentBaseQuantities" };
function solidoAoLongo(ctx, perfil, inicio, eixo, comprimento) {
  const { emitir } = ctx;
  const auxiliar = Math.abs(eixo[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const perp = [
    eixo[1] * auxiliar[2] - eixo[2] * auxiliar[1],
    eixo[2] * auxiliar[0] - eixo[0] * auxiliar[2],
    eixo[0] * auxiliar[1] - eixo[1] * auxiliar[0]
  ];
  const normaPerp = Math.hypot(perp[0], perp[1], perp[2]);
  const pInicio = emitir(`IFCCARTESIANPOINT((${n(inicio[0])},${n(inicio[1])},${n(inicio[2])}))`);
  const dirEixo = emitir(`IFCDIRECTION((${n(eixo[0])},${n(eixo[1])},${n(eixo[2])}))`);
  const dirRef = emitir(
    `IFCDIRECTION((${n(perp[0] / normaPerp)},${n(perp[1] / normaPerp)},${n(perp[2] / normaPerp)}))`
  );
  const posicao = emitir(`IFCAXIS2PLACEMENT3D(${pInicio},${dirEixo},${dirRef})`);
  return emitir(`IFCEXTRUDEDAREASOLID(${perfil},${posicao},${ctx.dirZ},${n(comprimento)})`);
}
function emitirTrecho(t, ctx, localNivel, peDireitoMm) {
  const { emitir, guidDe, historico } = ctx;
  const origem = emitir(`IFCCARTESIANPOINT((${n(t.a.x)},${n(t.a.y)},${n(t.cotaAMm)}))`);
  const local = emitir(
    `IFCLOCALPLACEMENT(${localNivel},${emitir(`IFCAXIS2PLACEMENT3D(${origem},$,$)`)})`
  );
  const centroPerfil = emitir("IFCCARTESIANPOINT((0.,0.))");
  const posPerfil = emitir(`IFCAXIS2PLACEMENT2D(${centroPerfil},$)`);
  const iso = t.isolamentoMm ?? 0;
  const perfil = t.alturaDutoMm != null ? emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${posPerfil},${n(t.bitolaMm + 2 * iso)},${n(t.alturaDutoMm + 2 * iso)})`) : emitir(`IFCCIRCLEPROFILEDEF(.AREA.,$,${posPerfil},${n(t.bitolaMm / 2 + iso)})`);
  const par = t.disciplina === "FRIGORIGENA" && t.bitolaSuccaoMm != null ? parDaLinha(t.bitolaMm, t.bitolaSuccaoMm, iso) : null;
  const perfisDoPar = par ? par.raios.map((r) => emitir(`IFCCIRCLEPROFILEDEF(.AREA.,$,${posPerfil},${n(r)})`)) : [];
  const solidos = segmentosDoEletroduto(t, peDireitoMm).flatMap((seg) => {
    const dx = seg.b.x - seg.a.x;
    const dy = seg.b.y - seg.a.y;
    const dz = seg.cotaBMm - seg.cotaAMm;
    const comprimento = Math.hypot(dx, dy, dz);
    const eixo = [dx / comprimento, dy / comprimento, dz / comprimento];
    const inicio = [seg.a.x - t.a.x, seg.a.y - t.a.y, seg.cotaAMm - t.cotaAMm];
    if (!par) return [solidoAoLongo(ctx, perfil, inicio, eixo, comprimento)];
    const lado = ladoDoEixo(eixo);
    return par.deslocamentos.map((d, i) => solidoAoLongo(ctx, perfisDoPar[i], [inicio[0] + lado[0] * d, inicio[1] + lado[1] * d, inicio[2] + lado[2] * d], eixo, comprimento));
  });
  const forma = emitir(
    `IFCSHAPEREPRESENTATION(${ctx.subContexto},'Body','SweptSolid',(${solidos.join(",")}))`
  );
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);
  const classe = classeDoTrecho(t.disciplina);
  return emitir(
    `${classe.entidade}(${guidDe(t.uid, `trecho-${t.id}`)},${historico},${s(t.rotulo || `Trecho ${t.disciplina}`)},$,$,${local},${produtoForma},${s(rotuloCurto(t.uid, "trecho"))},${classe.predefinido})`
  );
}
var PREDEFINIDO_DA_CONEXAO = {
  JOELHO_90: ".BEND.",
  JOELHO_45: ".BEND.",
  TE: ".JUNCTION.",
  JUNCAO_45: ".JUNCTION.",
  CRUZETA: ".JUNCTION.",
  LUVA: ".CONNECTOR.",
  REDUCAO: ".TRANSITION.",
  // F2 (10/10/2026): a transição de seção do duto e o colarinho do ramal.
  TRANSICAO: ".TRANSITION.",
  COLARINHO: ".JUNCTION."
};
function emitirConexao(c, ctx, localNivel, cotaNoNivelMm) {
  const { emitir, guid, historico } = ctx;
  const semente = `conexao-${c.disciplina}-${c.levelId}-${c.no.x}-${c.no.y}-${c.cotaMm}`;
  const origem = emitir(`IFCCARTESIANPOINT((${n(c.no.x)},${n(c.no.y)},${n(cotaNoNivelMm)}))`);
  const local = emitir(`IFCLOCALPLACEMENT(${localNivel},${emitir(`IFCAXIS2PLACEMENT3D(${origem},$,$)`)})`);
  const centroPerfil = emitir("IFCCARTESIANPOINT((0.,0.))");
  const posPerfil = emitir(`IFCAXIS2PLACEMENT2D(${centroPerfil},$)`);
  const duto = c.disciplina === "MECANICA";
  const solidos = (c.ramais ?? []).map((r) => {
    const perfil = r.alturaDutoMm != null ? emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${posPerfil},${n(Math.round(r.bitolaMm * 11) / 10)},${n(Math.round(r.alturaDutoMm * 11) / 10)})`) : emitir(`IFCCIRCLEPROFILEDEF(.AREA.,$,${posPerfil},${n(r.bitolaMm / 2 * (duto ? 1.1 : 1.3))})`);
    return solidoAoLongo(ctx, perfil, [0, 0, 0], r.u, Math.max(duto ? Math.min(r.alturaDutoMm ?? r.bitolaMm, 300) : r.bitolaMm, 50));
  });
  const forma = emitir(`IFCSHAPEREPRESENTATION(${ctx.subContexto},'Body','SweptSolid',(${solidos.join(",")}))`);
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);
  const ramal = (c.ramais ?? []).find((r) => r.bitolaMm === c.bitolaMm && r.alturaDutoMm != null);
  const medida = duto && ramal ? `${ramal.bitolaMm}\xD7${ramal.alturaDutoMm}` : `DN ${c.bitolaMm}`;
  const nome = `${ROTULO_DA_CONEXAO[c.tipo]} ${medida}${c.paraMm != null ? `\u2192${c.paraMm}` : ""}`;
  return emitir(
    `${duto ? "IFCDUCTFITTING" : "IFCPIPEFITTING"}(${guid(semente)},${historico},${s(nome)},$,$,${local},${produtoForma},$,${PREDEFINIDO_DA_CONEXAO[c.tipo] ?? ".NOTDEFINED."})`
  );
}
function direcaoDaPeca(graus, ctx) {
  if (graus === 0) return "$";
  const a = graus * Math.PI / 180;
  const limpo = (v) => Math.round(v * 1e9) / 1e9;
  return ctx.emitir(`IFCDIRECTION((${n(limpo(Math.cos(a)))},${n(limpo(Math.sin(a)))},0.))`);
}
function entidadeDoPontoEletrico(tipo) {
  const OUTLET = (predefinido, objectType) => ({
    entidade: "IFCOUTLET",
    predefinido,
    objectType
  });
  switch (tipo) {
    case "ILUMINACAO_TETO":
    case "ILUMINACAO_PAREDE":
    case "ILUMINACAO_PISO":
      return { entidade: "IFCLIGHTFIXTURE", predefinido: ".USERDEFINED.", objectType: tipo };
    case "TUG":
    case "TUE":
      return OUTLET(".POWEROUTLET.", tipo);
    case "DADOS_TELEFONE":
      return OUTLET(".TELEPHONEOUTLET.", tipo);
    case "DADOS_TV":
      return OUTLET(".AUDIOVISUALOUTLET.", tipo);
    case "DADOS_REDE":
      return OUTLET(".DATAOUTLET.", tipo);
    case "DADOS_USB":
      return OUTLET(".USERDEFINED.", tipo);
    case "LIGACAO_DIRETA":
      return { entidade: "IFCJUNCTIONBOX", predefinido: ".POWER.", objectType: tipo };
    case "INTERRUPTOR":
      return { entidade: "IFCSWITCHINGDEVICE", predefinido: ".TOGGLESWITCH.", objectType: tipo };
    // E1.1 (29/09/2026) — os EQUIPAMENTOS. O que está na parede é o PONTO de
    // ligação do equipamento, não o equipamento (a evaporadora é um
    // IfcUnitaryEquipment, já emitido pelo Componente). Ar-condicionado e
    // carregador de veículo se ligam por tomada dedicada → IfcOutlet; motor,
    // bomba, ventilador, portão e espera se ligam em caixa → IfcJunctionBox;
    // campainha é sinalização sonora → IfcAudioVisualAppliance (IFC4, nove
    // atributos, mesmo formato). Nenhum enum do IFC4 nomeia VE, espera ou
    // aterramento: `.USERDEFINED.` com o `ObjectType` dizendo o tipo do kernel.
    case "AR_CONDICIONADO":
      return OUTLET(".POWEROUTLET.", tipo);
    case "CARREGADOR_VE":
      return OUTLET(".USERDEFINED.", tipo);
    case "MOTOR_BOMBA":
    case "VENTILADOR_EXAUSTOR":
    case "PORTAO":
      return { entidade: "IFCJUNCTIONBOX", predefinido: ".POWER.", objectType: tipo };
    case "PONTO_ESPERA":
    case "ATERRAMENTO":
      return { entidade: "IFCJUNCTIONBOX", predefinido: ".USERDEFINED.", objectType: tipo };
    case "CAMPAINHA":
      return { entidade: "IFCAUDIOVISUALAPPLIANCE", predefinido: ".USERDEFINED.", objectType: tipo };
    case "CAIXA_PASSAGEM":
      return { entidade: "IFCJUNCTIONBOX", predefinido: ".POWER.", objectType: tipo };
    // E4.3 — a ENTRADA de energia: o medidor É um IfcFlowMeter.ENERGYMETER (IFC4,
    // mesmos nove atributos); a entrada de serviço não tem enum — caixa
    // .USERDEFINED. com o tipo do kernel.
    case "MEDIDOR":
      return { entidade: "IFCFLOWMETER", predefinido: ".ENERGYMETER.", objectType: tipo };
    case "ENTRADA_SERVICO":
      return { entidade: "IFCJUNCTIONBOX", predefinido: ".USERDEFINED.", objectType: tipo };
  }
}
var PREDEFINIDO_DA_LOUCA = {
  VASO: ".TOILETPAN.",
  LAVATORIO: ".WASHHANDBASIN.",
  BOX: ".SHOWER.",
  TANQUE: ".SINK.",
  // 0.122.0: os tipos novos.
  BANHEIRA: ".BATH.",
  BIDE: ".BIDET.",
  CUBA_APOIO: ".WASHHANDBASIN."
};
function entidadeDoPontoHidraulico(tipo) {
  switch (tipo) {
    case "LAVATORIO":
      return { entidade: "IFCSANITARYTERMINAL", predefinido: ".WASHHANDBASIN." };
    case "PIA_COZINHA":
    case "TANQUE":
      return { entidade: "IFCSANITARYTERMINAL", predefinido: ".SINK." };
    case "CHUVEIRO":
      return { entidade: "IFCSANITARYTERMINAL", predefinido: ".SHOWER." };
    case "VASO_SANITARIO":
      return { entidade: "IFCSANITARYTERMINAL", predefinido: ".TOILETPAN." };
    // 28/09/2026 (E0.4): as peças novas, cada uma no enum da norma.
    case "BIDE":
      return { entidade: "IFCSANITARYTERMINAL", predefinido: ".BIDET." };
    case "BANHEIRA":
      return { entidade: "IFCSANITARYTERMINAL", predefinido: ".BATH." };
    case "MICTORIO":
      return { entidade: "IFCSANITARYTERMINAL", predefinido: ".URINAL." };
    case "VALVULA_DESCARGA":
      return { entidade: "IFCVALVE", predefinido: ".FLUSHING." };
    case "PONTO_ESPERA":
      return { entidade: "IFCSANITARYTERMINAL", predefinido: ".USERDEFINED." };
    case "TORNEIRA_BOIA":
      return { entidade: "IFCVALVE", predefinido: ".USERDEFINED." };
    case "RALO_LINEAR":
      return { entidade: "IFCWASTETERMINAL", predefinido: ".FLOORTRAP." };
    case "REGISTRO_ESFERA":
      return { entidade: "IFCVALVE", predefinido: ".ISOLATING." };
    case "VRP":
      return { entidade: "IFCVALVE", predefinido: ".PRESSUREREDUCING." };
    case "DUCHA_HIGIENICA":
    case "MAQUINA_LAVAR":
      return { entidade: "IFCSANITARYTERMINAL", predefinido: ".USERDEFINED." };
    case "TORNEIRA":
    case "TORNEIRA_JARDIM":
      return { entidade: "IFCVALVE", predefinido: ".FAUCET." };
    case "RESERVATORIO":
      return { entidade: "IFCTANK", predefinido: ".STORAGE." };
    case "BOMBA":
      return { entidade: "IFCPUMP", predefinido: ".USERDEFINED." };
    // Incêndio E1.1 (30/09/2026): IfcFireSuppressionTerminal é IFC4 de origem (nove
    // atributos, como os demais terminais) e o enum tem os quatro: hidrante,
    // carretel (o mangotinho), registro de recalque (BREECHINGINLET) e sprinkler.
    case "HIDRANTE_SIMPLES":
    case "HIDRANTE_DUPLO":
      return { entidade: "IFCFIRESUPPRESSIONTERMINAL", predefinido: ".FIREHYDRANT." };
    case "MANGOTINHO":
      return { entidade: "IFCFIRESUPPRESSIONTERMINAL", predefinido: ".HOSEREEL." };
    case "HIDRANTE_RECALQUE":
      return { entidade: "IFCFIRESUPPRESSIONTERMINAL", predefinido: ".BREECHINGINLET." };
    case "SPRINKLER":
      return { entidade: "IFCFIRESUPPRESSIONTERMINAL", predefinido: ".SPRINKLER." };
    // A VGA não tem valor no IfcValveTypeEnum; a chave de fluxo e o pressostato são sensores.
    case "VGA":
      return { entidade: "IFCVALVE", predefinido: ".USERDEFINED." };
    case "CHAVE_FLUXO":
      return { entidade: "IFCSENSOR", predefinido: ".FLOWSENSOR." };
    case "PRESSOSTATO":
      return { entidade: "IFCSENSOR", predefinido: ".PRESSURESENSOR." };
    // E7.1: o enum de IfcFireSuppressionTerminal não tem extintor — USERDEFINED, e o ObjectType diz.
    case "EXTINTOR":
      return { entidade: "IFCFIRESUPPRESSIONTERMINAL", predefinido: ".USERDEFINED." };
    // E7.2: o IFC4 não tem placa com tipo predefinido (IfcSign é IFC4X3 — fica para a E9.3); USERDEFINED.
    case "PLACA":
      return { entidade: "IFCFIRESUPPRESSIONTERMINAL", predefinido: ".USERDEFINED." };
    // E7.3: IfcLightFixture tem o valor de iluminação de segurança no enum do IFC4.
    case "LUMINARIA_EMERGENCIA":
      return { entidade: "IFCLIGHTFIXTURE", predefinido: ".SECURITYLIGHTING." };
    // E7.4: detecção e alarme — os enums do IFC4 têm os quatro.
    case "DETECTOR_FUMACA":
      return { entidade: "IFCSENSOR", predefinido: ".SMOKESENSOR." };
    case "DETECTOR_TEMPERATURA":
      return { entidade: "IFCSENSOR", predefinido: ".HEATSENSOR." };
    // Fase F (0.89.0): o enum do IFC4 não tem "chama" — FIRESENSOR é o detector de fogo;
    // o manômetro é instrumento de vazão/pressão.
    case "DETECTOR_CHAMA":
      return { entidade: "IFCSENSOR", predefinido: ".FIRESENSOR." };
    case "MANOMETRO":
      return { entidade: "IFCFLOWINSTRUMENT", predefinido: ".PRESSUREGAUGE." };
    case "ACIONADOR_MANUAL":
      return { entidade: "IFCALARM", predefinido: ".MANUALPULLBOX." };
    case "AVISADOR":
      return { entidade: "IFCALARM", predefinido: ".SIREN." };
    case "CENTRAL_ALARME":
      return { entidade: "IFCCONTROLLER", predefinido: ".USERDEFINED." };
    case "PREVENTIVO_PERSONALIZADO":
      return { entidade: "IFCFIRESUPPRESSIONTERMINAL", predefinido: ".USERDEFINED." };
    case "BOMBA_INCENDIO":
    case "BOMBA_JOCKEY":
      return { entidade: "IFCPUMP", predefinido: ".USERDEFINED." };
    case "AQUECEDOR":
      return { entidade: "IFCBOILER", predefinido: ".WATER." };
    case "RALO_SECO":
    case "RALO_SIFONADO":
      return { entidade: "IFCWASTETERMINAL", predefinido: ".FLOORTRAP." };
    case "CAIXA_SIFONADA":
      return { entidade: "IFCWASTETERMINAL", predefinido: ".FLOORWASTE." };
    case "CAIXA_INSPECAO":
      return { entidade: "IFCDISTRIBUTIONCHAMBERELEMENT", predefinido: ".INSPECTIONCHAMBER." };
    case "CAIXA_GORDURA":
      return { entidade: "IFCINTERCEPTOR", predefinido: ".GREASE." };
    case "LIGACAO_ESGOTO":
      return { entidade: "IFCWASTETERMINAL", predefinido: ".USERDEFINED." };
    case "RALO_PLUVIAL":
      return { entidade: "IFCWASTETERMINAL", predefinido: ".ROOFDRAIN." };
    case "CAIXA_AREIA":
      return { entidade: "IFCINTERCEPTOR", predefinido: ".USERDEFINED." };
    case "LIGACAO_PLUVIAL":
      return { entidade: "IFCWASTETERMINAL", predefinido: ".USERDEFINED." };
    case "TANQUE_SEPTICO":
    case "FILTRO_ANAEROBIO":
      return { entidade: "IFCTANK", predefinido: ".USERDEFINED." };
    case "SUMIDOURO":
    case "POCO_DE_RECALQUE":
      return { entidade: "IFCDISTRIBUTIONCHAMBERELEMENT", predefinido: ".SUMP." };
    case "CAIXA_SEPARADORA":
      return { entidade: "IFCINTERCEPTOR", predefinido: ".OIL." };
    case "REGISTRO_GAVETA":
      return { entidade: "IFCVALVE", predefinido: ".ISOLATING." };
    case "REGISTRO_PRESSAO":
      return { entidade: "IFCVALVE", predefinido: ".REGULATING." };
    case "VALVULA_RETENCAO":
      return { entidade: "IFCVALVE", predefinido: ".CHECK." };
    case "HIDROMETRO":
      return { entidade: "IFCFLOWMETER", predefinido: ".WATERMETER." };
    // 04/10/2026 (climatização E3.1/E3.3, kernel 0.92.0): o equipamento como peça da
    // rede. Evaporadora/condensadora = IfcUnitaryEquipment (como a reserva já saía);
    // exaustor = IfcFan; terminais de ar = IfcAirTerminal; damper = IfcDamper.
    case "EVAPORADORA_HI_WALL":
    case "EVAPORADORA_PISO_TETO":
    case "EVAPORADORA_CASSETE":
    case "EVAPORADORA_DUTADA":
    case "CONDENSADORA_SPLIT":
      return { entidade: "IFCUNITARYEQUIPMENT", predefinido: ".SPLITSYSTEM." };
    case "CONDENSADORA_VRF":
      return { entidade: "IFCUNITARYEQUIPMENT", predefinido: ".AIRCONDITIONINGUNIT." };
    case "DERIVADOR_VRF":
    case "COLETOR_VRF":
      return { entidade: "IFCPIPEFITTING", predefinido: ".JUNCTION." };
    case "EXAUSTOR_AR":
      return { entidade: "IFCFAN", predefinido: ".CENTRIFUGALFORWARDCURVED." };
    case "BOMBA_DRENO":
      return { entidade: "IFCPUMP", predefinido: ".SUBMERSIBLEPUMP." };
    case "PONTO_DRENO":
      return { entidade: "IFCWASTETERMINAL", predefinido: ".USERDEFINED." };
    // 0.94.0: o sifão é o WASTETRAP da norma.
    case "SIFAO_DRENO":
      return { entidade: "IFCWASTETERMINAL", predefinido: ".WASTETRAP." };
    case "CAIXA_DISTRIBUICAO_AR":
    case "CAIXA_PLENUM":
      return { entidade: "IFCDUCTFITTING", predefinido: ".JUNCTION." };
    case "DIFUSOR":
      return { entidade: "IFCAIRTERMINAL", predefinido: ".DIFFUSER." };
    case "GRELHA_INSUFLAMENTO":
    case "GRELHA_RETORNO":
      return { entidade: "IFCAIRTERMINAL", predefinido: ".GRILLE." };
    case "BOCAL_AR":
      return { entidade: "IFCAIRTERMINAL", predefinido: ".REGISTER." };
    case "TOMADA_AR_EXTERIOR":
    case "VENEZIANA_AR":
      return { entidade: "IFCAIRTERMINAL", predefinido: ".LOUVRE." };
    case "DAMPER":
      return { entidade: "IFCDAMPER", predefinido: ".USERDEFINED." };
    case "EQUIPAMENTO_CLIMATIZACAO":
      return { entidade: "IFCUNITARYEQUIPMENT", predefinido: ".USERDEFINED." };
    case "CONEXAO_JOELHO_90":
    case "CONEXAO_JOELHO_45":
      return { entidade: "IFCPIPEFITTING", predefinido: ".BEND." };
    case "CONEXAO_TE":
      return { entidade: "IFCPIPEFITTING", predefinido: ".JUNCTION." };
    case "CONEXAO_LUVA":
      return { entidade: "IFCPIPEFITTING", predefinido: ".CONNECTOR." };
    case "CONEXAO_REDUCAO":
      return { entidade: "IFCPIPEFITTING", predefinido: ".TRANSITION." };
  }
}
function emitirGuardaCorpo(g, ctx, localNivel) {
  const { emitir, guidDe, historico } = ctx;
  const ESPESSURA = 50;
  const solidos = [];
  for (let i = 1; i < g.pontos.length; i++) {
    const a = g.pontos[i - 1];
    const b = g.pontos[i];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1) continue;
    const graus = Math.round(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI * 1e6) / 1e6;
    const centro = emitir(`IFCCARTESIANPOINT((${n((a.x + b.x) / 2)},${n((a.y + b.y) / 2)},0.))`);
    const posPerfil = emitir(`IFCAXIS2PLACEMENT2D(${emitir("IFCCARTESIANPOINT((0.,0.))")},$)`);
    const perfil = emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${posPerfil},${n(L)},${n(ESPESSURA)})`);
    const posicao = emitir(`IFCAXIS2PLACEMENT3D(${centro},$,${direcaoDaPeca(graus, ctx)})`);
    solidos.push(emitir(`IFCEXTRUDEDAREASOLID(${perfil},${posicao},${ctx.dirZ},${n(g.alturaMm)})`));
  }
  const origem = emitir("IFCCARTESIANPOINT((0.,0.,0.))");
  const local = emitir(`IFCLOCALPLACEMENT(${localNivel},${emitir(`IFCAXIS2PLACEMENT3D(${origem},$,$)`)})`);
  const forma = emitir(`IFCSHAPEREPRESENTATION(${ctx.subContexto},'Body','SweptSolid',(${solidos.join(",")}))`);
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);
  const nome = g.rotulo || (g.tipo === "CORRIMAO" ? "Corrim\xE3o" : "Guarda-corpo");
  const predefinido = g.tipo === "CORRIMAO" ? ".HANDRAIL." : ".GUARDRAIL.";
  return emitir(`IFCRAILING(${guidDe(g.uid, `guarda-corpo-${g.id}`)},${historico},${s(nome)},$,${s(g.material)},${local},${produtoForma},${s(rotuloCurto(g.uid, "guardaCorpo"))},${predefinido})`);
}
function emitirMuro(model, m, pisoMm, ctx, localNivel) {
  const { emitir, guidDe, historico } = ctx;
  const trechos = trechosDoMuro(model, m).filter((t) => t.comprimentoMm >= 1);
  const solidosDe = (z0, altura) => trechos.map((t) => {
    const graus = Math.round(Math.atan2(t.b.y - t.a.y, t.b.x - t.a.x) * 180 / Math.PI * 1e6) / 1e6;
    const centro = emitir(`IFCCARTESIANPOINT((${n((t.a.x + t.b.x) / 2)},${n((t.a.y + t.b.y) / 2)},${n(z0(t))}))`);
    const posPerfil = emitir(`IFCAXIS2PLACEMENT2D(${emitir("IFCCARTESIANPOINT((0.,0.))")},$)`);
    const perfil = emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${posPerfil},${n(t.comprimentoMm)},${n(m.espessuraMm)})`);
    const posicao = emitir(`IFCAXIS2PLACEMENT3D(${centro},$,${direcaoDaPeca(graus, ctx)})`);
    return emitir(`IFCEXTRUDEDAREASOLID(${perfil},${posicao},${ctx.dirZ},${n(altura)})`);
  });
  const base = (t) => (t.baseAMm + t.baseBMm) / 2 - pisoMm;
  const produto = (solidos, entidade, uid, nome2) => {
    const origem = emitir("IFCCARTESIANPOINT((0.,0.,0.))");
    const local = emitir(`IFCLOCALPLACEMENT(${localNivel},${emitir(`IFCAXIS2PLACEMENT3D(${origem},$,$)`)})`);
    const forma = emitir(`IFCSHAPEREPRESENTATION(${ctx.subContexto},'Body','SweptSolid',(${solidos.join(",")}))`);
    const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);
    const predefinido = entidade === "IFCWALL" ? ".SOLIDWALL." : ".BALUSTRADE.";
    return emitir(`${entidade}(${guidDe(uid, `muro-${m.id}-${entidade}`)},${historico},${s(nome2)},$,${s(m.tipo)},${local},${produtoForma},${s(rotuloCurto(m.uid, "muro"))},${predefinido})`);
  };
  if (!trechos.length) return [];
  const nome = m.rotulo || "Muro";
  if (m.tipo === "ALVENARIA") return [{ produto: produto(solidosDe(base, m.alturaMm), "IFCWALL", m.uid, nome), parte: "ALVENARIA", uid: m.uid }];
  if (m.tipo === "GRADE") return [{ produto: produto(solidosDe(base, m.alturaMm), "IFCRAILING", m.uid, nome), parte: "GRADE", uid: m.uid }];
  const mureta = m.alturaDaMuretaMm ?? 0;
  const uidDaGrade = uidDeterministico(`${m.uid}:grade`);
  return [
    { produto: produto(solidosDe(base, mureta), "IFCWALL", m.uid, `${nome} - mureta`), parte: "ALVENARIA", uid: m.uid },
    { produto: produto(solidosDe((t) => base(t) + mureta, m.alturaMm - mureta), "IFCRAILING", uidDaGrade, `${nome} - grade`), parte: "GRADE", uid: uidDaGrade }
  ];
}
function emitirComponente(c, ctx, localNivel) {
  const { emitir, guidDe, historico } = ctx;
  const L = c.larguraMm;
  const P = c.profundidadeMm;
  const A = c.alturaMm;
  const origem = emitir(`IFCCARTESIANPOINT((${n(c.at.x)},${n(c.at.y)},${c.cotaMm ? n(c.cotaMm) : "0."}))`);
  const local = emitir(`IFCLOCALPLACEMENT(${localNivel},${emitir(`IFCAXIS2PLACEMENT3D(${origem},$,${direcaoDaPeca(c.rotacaoGraus, ctx)})`)})`);
  const posPerfil = emitir(`IFCAXIS2PLACEMENT2D(${emitir("IFCCARTESIANPOINT((0.,0.))")},$)`);
  const perfil = emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${posPerfil},${n(L)},${n(P)})`);
  const solido = emitir(`IFCEXTRUDEDAREASOLID(${perfil},${emitir(`IFCAXIS2PLACEMENT3D(${emitir("IFCCARTESIANPOINT((0.,0.,0.))")},$,$)`)},${ctx.dirZ},${n(A)})`);
  const forma = emitir(`IFCSHAPEREPRESENTATION(${ctx.subContexto},'Body','SweptSolid',(${solido}))`);
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);
  const nome = c.rotulo || CATALOGO_DE_COMPONENTES[c.tipoId]?.rotulo || c.tipoId;
  const tag = rotuloCurto(c.uid, "componente");
  if (c.familia === "LOUCA") {
    const predefinido2 = PREDEFINIDO_DA_LOUCA[c.tipoId] ?? ".USERDEFINED.";
    return emitir(`IFCSANITARYTERMINAL(${guidDe(c.uid, `componente-${c.id}`)},${historico},${s(nome)},$,${s(c.tipoId)},${local},${produtoForma},${s(tag)},${predefinido2})`);
  }
  if (c.familia === "CLIMATIZACAO") {
    const guid = guidDe(c.uid, `componente-${c.id}`);
    if (c.tipoId === "EXAUSTOR") return emitir(`IFCFAN(${guid},${historico},${s(nome)},$,${s(c.tipoId)},${local},${produtoForma},${s(tag)},.PROPELLORAXIAL.)`);
    if (c.tipoId === "CASA_DE_MAQUINAS") return emitir(`IFCBUILDINGELEMENTPROXY(${guid},${historico},${s(nome)},$,${s(c.tipoId)},${local},${produtoForma},${s(tag)},.PROVISIONFORSPACE.)`);
    return emitir(`IFCUNITARYEQUIPMENT(${guid},${historico},${s(nome)},$,${s(c.tipoId)},${local},${produtoForma},${s(tag)},.SPLITSYSTEM.)`);
  }
  const predefinido = c.familia === "ARMARIO" ? ".SHELF." : c.tipoId.startsWith("CAMA") ? ".BED." : c.tipoId === "MESA_JANTAR" || c.tipoId === "ESCRIVANINHA" ? ".TABLE." : c.tipoId === "CADEIRA" || c.tipoId === "SOFA" || c.tipoId === "POLTRONA" ? ".CHAIR." : ".USERDEFINED.";
  return emitir(`IFCFURNITURE(${guidDe(c.uid, `componente-${c.id}`)},${historico},${s(nome)},$,${s(c.tipoId)},${local},${produtoForma},${s(tag)},${predefinido})`);
}
function emitirTerminal(t, ctx, localNivel) {
  const { emitir, guidDe, historico } = ctx;
  const medidas = medidasDoTerminal(t);
  const giro = giroDaPeca(t);
  const L = medidas.larguraMm;
  const P = medidas.profundidadeMm;
  const A = medidas.alturaMm;
  const origem = emitir(
    `IFCCARTESIANPOINT((${n(t.at.x)},${n(t.at.y)},${n(t.cotaMm - A / 2)}))`
  );
  const local = emitir(
    `IFCLOCALPLACEMENT(${localNivel},${emitir(`IFCAXIS2PLACEMENT3D(${origem},$,${direcaoDaPeca(giro, ctx)})`)})`
  );
  const posPerfil = emitir(
    `IFCAXIS2PLACEMENT2D(${emitir("IFCCARTESIANPOINT((0.,0.))")},$)`
  );
  const perfil = emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${posPerfil},${n(L)},${n(P)})`);
  const solido = emitir(
    `IFCEXTRUDEDAREASOLID(${perfil},${emitir(`IFCAXIS2PLACEMENT3D(${emitir("IFCCARTESIANPOINT((0.,0.,0.))")},$,$)`)},${ctx.dirZ},${n(A)})`
  );
  const forma = emitir(
    `IFCSHAPEREPRESENTATION(${ctx.subContexto},'Body','SweptSolid',(${solido}))`
  );
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);
  const eletrico = t.disciplina === "ELETRICA" && t.tipoEletrico ? t.tipoEletrico : null;
  if (!eletrico && t.tipoHidraulico) {
    const { entidade: entidade2, predefinido: predefinido2 } = t.tipoHidraulico === "PLACA" && ctx.esquema === "IFC4X3" ? { entidade: "IFCSIGN", predefinido: ".PICTORAL." } : entidadeDoPontoHidraulico(t.tipoHidraulico);
    const objectType2 = t.tipoHidraulico === "RESERVATORIO" && t.volumeL != null ? `${t.tipoHidraulico}:${t.volumeL}L` : t.tipoHidraulico;
    return emitir(
      `${entidade2}(${guidDe(t.uid, `terminal-${t.id}`)},${historico},${s(t.tipo)},$,${s(objectType2)},${local},${produtoForma},${s(rotuloCurto(t.uid, "terminal"))},${predefinido2})`
    );
  }
  if (!eletrico) {
    return emitir(
      `IFCFLOWTERMINAL(${guidDe(t.uid, `terminal-${t.id}`)},${historico},${s(t.tipo)},$,$,${local},${produtoForma},${s(rotuloCurto(t.uid, "terminal"))})`
    );
  }
  const { entidade, predefinido, objectType: tipoBase } = entidadeDoPontoEletrico(eletrico);
  const objectType = t.interruptor ? `${tipoBase}:${t.interruptor}` : tipoBase;
  return emitir(
    `${entidade}(${guidDe(t.uid, `terminal-${t.id}`)},${historico},${s(t.tipo)},$,${s(objectType)},${local},${produtoForma},${s(rotuloCurto(t.uid, "terminal"))},${predefinido})`
  );
}
function emitirQuadro(q, ctx, localNivel) {
  const { emitir, guidDe, historico } = ctx;
  const medidas = medidasDoQuadro(q);
  const giro = giroDaPeca(q);
  const L = medidas.larguraMm;
  const P = medidas.profundidadeMm;
  const A = medidas.alturaMm;
  const origem = emitir(
    `IFCCARTESIANPOINT((${n(q.at.x)},${n(q.at.y)},${n(q.cotaMm - A / 2)}))`
  );
  const local = emitir(
    `IFCLOCALPLACEMENT(${localNivel},${emitir(`IFCAXIS2PLACEMENT3D(${origem},$,${direcaoDaPeca(giro, ctx)})`)})`
  );
  const posPerfil = emitir(
    `IFCAXIS2PLACEMENT2D(${emitir("IFCCARTESIANPOINT((0.,0.))")},$)`
  );
  const perfil = emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${posPerfil},${n(L)},${n(P)})`);
  const solido = emitir(
    `IFCEXTRUDEDAREASOLID(${perfil},${emitir(`IFCAXIS2PLACEMENT3D(${emitir("IFCCARTESIANPOINT((0.,0.,0.))")},$,$)`)},${ctx.dirZ},${n(A)})`
  );
  const forma = emitir(
    `IFCSHAPEREPRESENTATION(${ctx.subContexto},'Body','SweptSolid',(${solido}))`
  );
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);
  if (ctx.esquema === "IFC4X3") {
    const tipo = q.tipo ?? "QD";
    const predef = tipo === "QGBT" ? ".SWITCHBOARD." : tipo === "MEDICAO" ? ".USERDEFINED." : ".DISTRIBUTIONBOARD.";
    const objectType = tipo === "MEDICAO" ? s("CENTRO DE MEDICAO") : "$";
    return emitir(
      `IFCDISTRIBUTIONBOARD(${guidDe(q.uid, `quadro-${q.id}`)},${historico},${s(q.nome)},$,${objectType},${local},${produtoForma},${s(rotuloCurto(q.uid, "quadro"))},${predef})`
    );
  }
  return emitir(
    `IFCFLOWCONTROLLER(${guidDe(q.uid, `quadro-${q.id}`)},${historico},${s(q.nome)},$,$,${local},${produtoForma},${s(rotuloCurto(q.uid, "quadro"))})`
  );
}
function emitirMaterialDaParede(w, produtoParede, ctx) {
  const { emitir, guid, historico } = ctx;
  const declaradas = w.camadas && w.camadas.length > 0 ? w.camadas : [{ espessuraMm: w.thicknessMm, descricao: void 0, itemCode: void 0 }];
  const camadas = declaradas.map((c) => {
    const nome = c.descricao || c.itemCode || "Material n\xE3o especificado";
    const material = emitir(`IFCMATERIAL(${s(nome)},$,$)`);
    return emitir(`IFCMATERIALLAYER(${material},${n(c.espessuraMm)},$,${s(nome)},$,$,$)`);
  });
  const conjunto = emitir(
    // Com modelo (13/12/2026): o nome do conjunto é o do modelo — é o que Revit e ArchiCAD mostram como "tipo".
    `IFCMATERIALLAYERSET((${camadas.join(",")}),${s(w.modelo || `Parede ${w.thicknessMm} mm`)},$)`
  );
  const uso = emitir(
    `IFCMATERIALLAYERSETUSAGE(${conjunto},.AXIS2.,.POSITIVE.,${n(-w.thicknessMm / 2)},$)`
  );
  emitir(
    `IFCRELASSOCIATESMATERIAL(${guid(`mat-${w.uid ?? w.id}`)},${historico},$,$,(${produtoParede}),${uso})`
  );
}
function emitirRevestimentos(ctx, espacoProduto, espaco, q, psetOpura) {
  const { emitir, guidDe, guid, historico } = ctx;
  const areaM2 = q?.areaPisoM2;
  if (!areaM2 || areaM2 <= 0) return;
  const associarCamadas = (produto, camadas, rotulo, semente) => {
    if (camadas.length === 0) return 0;
    const layers = camadas.map((c) => {
      const nome = c.descricao || c.itemCode || "Material n\xE3o especificado";
      const material = emitir(`IFCMATERIAL(${s(nome)},$,$)`);
      return emitir(`IFCMATERIALLAYER(${material},${n(Math.round(c.espessuraM * 1e3))},$,${s(nome)},$,$,$)`);
    });
    const total = camadas.reduce((acc, c) => acc + Math.round(c.espessuraM * 1e3), 0);
    const conjunto = emitir(`IFCMATERIALLAYERSET((${layers.join(",")}),${s(`${rotulo} ${total} mm`)},$)`);
    emitir(`IFCRELASSOCIATESMATERIAL(${guid(semente)},${historico},$,$,(${produto}),${conjunto})`);
    return total;
  };
  for (const [tipo, sufixo, nome] of [
    [".FLOORING.", "piso", "Piso"],
    [".CEILING.", "forro", "Forro"]
  ]) {
    const uidDoRevestimento = espaco.labelUid ? uidDeterministico(`${espaco.labelUid}:${sufixo}`) : void 0;
    const produto = emitir(
      `IFCCOVERING(${guidDe(uidDoRevestimento, `cov-${sufixo}-${espaco.id}`)},${historico},${s(`${nome} \u2014 ${espaco.name ?? "Ambiente"}`)},$,$,$,$,$,${tipo})`
    );
    const camadas = sufixo === "piso" ? q?.piso?.camadas ?? [] : q?.forro?.camadas ?? [];
    const espessuraMm = associarCamadas(produto, camadas, nome, `mat-${sufixo}-${espaco.labelUid ?? espaco.id}`);
    emitirQto(ctx, produto, void 0, "Qto_CoveringBaseQuantities", [
      { classe: "IFCQUANTITYAREA", nome: "GrossArea", valor: areaM2, formula: "\xE1rea do ambiente" },
      { classe: "IFCQUANTITYAREA", nome: "NetArea", valor: areaM2, formula: "\xE1rea do ambiente" },
      ...espessuraMm > 0 ? [{ classe: "IFCQUANTITYLENGTH", nome: "Width", valor: espessuraMm, formula: "soma das camadas declaradas" }] : []
    ]);
    psetOpura(produto, void 0, void 0);
    if (sufixo === "forro" && q?.forro) {
      emitirPset(ctx, produto, void 0, "Pset_OpuraAcabamento", [
        ["RebaixoMm", { tipo: "IFCREAL", v: Math.round(q.forro.rebaixoM * 1e3) }],
        ["Camadas", { tipo: "IFCLABEL", v: q.forro.camadas.map((c) => `${c.descricao || c.funcao} ${Math.round(c.espessuraM * 1e3)}`).join(" + ") }]
      ]);
    }
    emitir(
      `IFCRELCOVERSSPACES(${guidDe(void 0, `cobre-${sufixo}-${espaco.id}`)},${historico},$,$,${espacoProduto},(${produto}))`
    );
  }
  const r = q?.rodapeDeclarado;
  if (r && (q?.comprimentoRodapeM ?? 0) > 0) {
    const uidDoRodape = espaco.labelUid ? uidDeterministico(`${espaco.labelUid}:rodape`) : void 0;
    const produto = emitir(
      `IFCCOVERING(${guidDe(uidDoRodape, `cov-rodape-${espaco.id}`)},${historico},${s(`Rodap\xE9 \u2014 ${espaco.name ?? "Ambiente"}`)},$,${s(r.descricao || r.itemCode || "Rodap\xE9")},$,$,$,.SKIRTINGBOARD.)`
    );
    emitirQto(ctx, produto, void 0, "Qto_CoveringBaseQuantities", [
      { classe: "IFCQUANTITYLENGTH", nome: "Length", valor: (q?.comprimentoRodapeM ?? 0) * 1e3, formula: "per\xEDmetro \u2212 v\xE3os que chegam ao piso" },
      { classe: "IFCQUANTITYLENGTH", nome: "Height", valor: r.alturaMm, formula: "altura declarada" },
      { classe: "IFCQUANTITYAREA", nome: "NetArea", valor: q?.areaRodapeM2 ?? 0, formula: "comprimento \xD7 altura" }
    ]);
    const material = emitir(`IFCMATERIAL(${s(r.descricao || r.itemCode || "Rodap\xE9")},$,$)`);
    emitir(`IFCRELASSOCIATESMATERIAL(${guid(`mat-rodape-${espaco.labelUid ?? espaco.id}`)},${historico},$,$,(${produto}),${material})`);
    psetOpura(produto, void 0, void 0);
    emitir(
      `IFCRELCOVERSSPACES(${guidDe(void 0, `cobre-rodape-${espaco.id}`)},${historico},$,$,${espacoProduto},(${produto}))`
    );
  }
}
function emitirAmbiente(espaco, peDireitoMm, ctx, localNivel, tipoDeAmbiente = null) {
  const { emitir, guidDe, historico, dirZ, dirX, subContexto } = ctx;
  const polilinha = (anel) => {
    const pontos = anel.map((p) => emitir(`IFCCARTESIANPOINT((${n(p.x)},${n(p.y)}))`));
    return emitir(`IFCPOLYLINE((${pontos.join(",")},${pontos[0]}))`);
  };
  const contorno = polilinha(espaco.vazio?.ring ?? espaco.ring);
  const furos = (espaco.vazio?.holes ?? []).filter((h) => h.length >= 3).map(polilinha);
  const perfil = furos.length ? emitir(`IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,${contorno},(${furos.join(",")}))`) : emitir(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${contorno})`);
  const pontoBase = emitir("IFCCARTESIANPOINT((0.,0.,0.))");
  const eixoBase = emitir(`IFCAXIS2PLACEMENT3D(${pontoBase},${dirZ},${dirX})`);
  const solido = emitir(`IFCEXTRUDEDAREASOLID(${perfil},${eixoBase},${dirZ},${n(peDireitoMm)})`);
  const forma = emitir(`IFCSHAPEREPRESENTATION(${subContexto},'Body','SweptSolid',(${solido}))`);
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);
  const localEspaco = emitir(`IFCLOCALPLACEMENT(${localNivel},${eixoBase})`);
  return emitir(
    `IFCSPACE(${guidDe(espaco.labelUid, `esp-${espaco.id}`)},${historico},${s(espaco.name ?? "Ambiente")},$,${tipoDeAmbiente ? s(tipoDeAmbiente) : "$"},${localEspaco},${produtoForma},$,.ELEMENT.,.INTERNAL.,$)`
  );
}
function emitirVigaT(peca, ctx, localNivel, t, eixo) {
  const { emitir, guidDe, historico, dirZ, dirX, subContexto } = ctx;
  const classe = CLASSE_IFC[peca.kind];
  const c = contornoDaSecaoT(peca.larguraMm, peca.alturaMm, t);
  const pts = c.map((q) => emitir(`IFCCARTESIANPOINT((${n(q.x)},${n(q.y)}))`));
  const anel = emitir(`IFCPOLYLINE((${pts.join(",")},${pts[0]}))`);
  const perfil = emitir(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${anel})`);
  const rad = eixo.anguloDeg * Math.PI / 180;
  const direcao = emitir(`IFCDIRECTION((${n(Math.cos(rad))},${n(Math.sin(rad))},0.))`);
  const centro = emitir(
    `IFCCARTESIANPOINT((${n(eixo.cx)},${n(eixo.cy)},${n(peca.baseMm + peca.alturaMm / 2)}))`
  );
  const eixoPeca = emitir(`IFCAXIS2PLACEMENT3D(${centro},${dirZ},${direcao})`);
  const origem = emitir(`IFCCARTESIANPOINT((${n(-eixo.comp / 2)},0.,0.))`);
  const eixoPerfil = emitir(
    `IFCAXIS2PLACEMENT3D(${origem},${dirX},${emitir("IFCDIRECTION((0.,1.,0.))")})`
  );
  const solido = emitir(
    `IFCEXTRUDEDAREASOLID(${perfil},${eixoPerfil},${dirZ},${n(eixo.comp)})`
  );
  const forma3d = emitir(`IFCSHAPEREPRESENTATION(${subContexto},'Body','SweptSolid',(${solido}))`);
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma3d}))`);
  const local = emitir(`IFCLOCALPLACEMENT(${localNivel},${eixoPeca})`);
  const nome = peca.rotulo ? `${peca.rotulo} \u2014 ${nomeDoTipoEstrutural(peca.kind)}` : nomeDoTipoEstrutural(peca.kind);
  const tag = peca.rotulo ? s(peca.rotulo) : peca.uid ? s(rotuloCurto(peca.uid, "structural")) : "$";
  const extra = classe.extra ? `,${classe.extra}` : "";
  return emitir(
    `${classe.entidade}(${guidDe(peca.uid, `est-${peca.id}`)},${historico},${s(nome)},$,$,${local},${produtoForma},${tag},${classe.tipo}${extra})`
  );
}
function emitirEstrutura(peca, ctx, localNivel) {
  const { emitir, guidDe, historico, dirZ, dirX, subContexto } = ctx;
  const forma = FORMA_ESTRUTURAL[peca.kind];
  const classe = CLASSE_IFC[peca.kind];
  let perfil;
  let cx = 0;
  let cy = 0;
  let anguloDeg = 0;
  if (forma === "AREA") {
    const pontos = peca.pontos.map((p) => emitir(`IFCCARTESIANPOINT((${n(p.x)},${n(p.y)}))`));
    const contorno = emitir(`IFCPOLYLINE((${pontos.join(",")},${pontos[0]}))`);
    perfil = emitir(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${contorno})`);
  } else if (forma === "LINHA") {
    const [a, b] = peca.pontos;
    const comp = Math.hypot(b.x - a.x, b.y - a.y);
    cx = (a.x + b.x) / 2;
    cy = (a.y + b.y) / 2;
    anguloDeg = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    const t = secaoTValida(peca);
    if (t) return emitirVigaT(peca, ctx, localNivel, t, { cx, cy, comp, anguloDeg });
    perfil = emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${ctx.origem2d},${n(comp)},${n(peca.larguraMm)})`);
  } else if (peca.circular) {
    perfil = emitir(`IFCCIRCLEPROFILEDEF(.AREA.,$,$,${n(peca.larguraMm / 2)})`);
    cx = peca.pontos[0].x;
    cy = peca.pontos[0].y;
  } else {
    perfil = emitir(
      `IFCRECTANGLEPROFILEDEF(.AREA.,$,${ctx.origem2d},${n(peca.larguraMm)},${n(peca.profundidadeMm)})`
    );
    cx = peca.pontos[0].x;
    cy = peca.pontos[0].y;
    anguloDeg = peca.rotacaoDeg;
  }
  const rad = anguloDeg * Math.PI / 180;
  const direcao = emitir(`IFCDIRECTION((${n(Math.cos(rad))},${n(Math.sin(rad))},0.))`);
  const centro = emitir(`IFCCARTESIANPOINT((${n(cx)},${n(cy)},${n(peca.baseMm)}))`);
  const eixoPeca = emitir(`IFCAXIS2PLACEMENT3D(${centro},${dirZ},${direcao})`);
  const eixoPerfil = emitir(
    `IFCAXIS2PLACEMENT3D(${emitir("IFCCARTESIANPOINT((0.,0.,0.))")},${dirZ},${dirX})`
  );
  const solido = emitir(
    `IFCEXTRUDEDAREASOLID(${perfil},${eixoPerfil},${dirZ},${n(peca.alturaMm)})`
  );
  const forma3d = emitir(`IFCSHAPEREPRESENTATION(${subContexto},'Body','SweptSolid',(${solido}))`);
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma3d}))`);
  const local = emitir(`IFCLOCALPLACEMENT(${localNivel},${eixoPeca})`);
  const nome = peca.rotulo ? `${peca.rotulo} \u2014 ${nomeDoTipoEstrutural(peca.kind)}` : nomeDoTipoEstrutural(peca.kind);
  const tag = peca.rotulo ? s(peca.rotulo) : peca.uid ? s(rotuloCurto(peca.uid, "structural")) : "$";
  const extra = classe.extra ? `,${classe.extra}` : "";
  return emitir(
    `${classe.entidade}(${guidDe(peca.uid, `est-${peca.id}`)},${historico},${s(nome)},$,$,${local},${produtoForma},${tag},${classe.tipo}${extra})`
  );
}

// utils/concretoArmado.ts
var EDICAO_NBR_6118 = "2014";
var NBR_6118 = `NBR 6118:${EDICAO_NBR_6118}`;
var FYD = 50 / 1.15;

// utils/blueprintPrograma.ts
var FICHA_SEM_TIPO = {
  SALA: { rotulo: "Sala", privacidade: "SOCIAL", areaMinM2: 12, areaIdealM2: 18, areaMaxM2: 35, larguraMinMm: 2700, peDireitoMinMm: 2500, exigeIluminacao: true, exigeVentilacao: true, exigeFachada: true, nomes: /\b(sala|estar|jantar|living|home)\b/i },
  COZINHA: { rotulo: "Cozinha", privacidade: "SERVICO", areaMinM2: 6, areaIdealM2: 9, areaMaxM2: 16, larguraMinMm: 1800, peDireitoMinMm: 2500, exigeIluminacao: true, exigeVentilacao: true, exigeFachada: false, nomes: /\b(coz(inha)?|copa|gourmet)\b/i },
  DORMITORIO: { rotulo: "Dormit\xF3rio", privacidade: "INTIMO", areaMinM2: 9, areaIdealM2: 11, areaMaxM2: 16, larguraMinMm: 2500, peDireitoMinMm: 2500, exigeIluminacao: true, exigeVentilacao: true, exigeFachada: true, nomes: /\b(dorm(it[oó]rio)?|quarto|q\d)\b/i },
  SUITE: { rotulo: "Su\xEDte", privacidade: "INTIMO", areaMinM2: 12, areaIdealM2: 15, areaMaxM2: 24, larguraMinMm: 2800, peDireitoMinMm: 2500, exigeIluminacao: true, exigeVentilacao: true, exigeFachada: true, nomes: /\bsu[ií]te\b/i },
  BANHEIRO: { rotulo: "Banheiro", privacidade: "INTIMO", areaMinM2: 3, areaIdealM2: 4, areaMaxM2: 8, larguraMinMm: 1200, peDireitoMinMm: 2300, exigeIluminacao: false, exigeVentilacao: true, exigeFachada: false, nomes: /\b(banh(o|eiro)?|wc|bwc|sanit[aá]rio)\b/i },
  LAVABO: { rotulo: "Lavabo", privacidade: "SOCIAL", areaMinM2: 1.5, areaIdealM2: 2.2, areaMaxM2: 4, larguraMinMm: 900, peDireitoMinMm: 2300, exigeIluminacao: false, exigeVentilacao: true, exigeFachada: false, nomes: /\blavabo\b/i },
  AREA_DE_SERVICO: { rotulo: "\xC1rea de servi\xE7o", privacidade: "SERVICO", areaMinM2: 3, areaIdealM2: 4.5, areaMaxM2: 8, larguraMinMm: 1200, peDireitoMinMm: 2300, exigeIluminacao: false, exigeVentilacao: true, exigeFachada: false, nomes: /\b(serv(i[cç]o)?|lavand(eria)?|a\.?\s*s\.?)\b/i },
  VARANDA: { rotulo: "Varanda", privacidade: "SOCIAL", areaMinM2: 3, areaIdealM2: 6, areaMaxM2: 15, larguraMinMm: 1200, peDireitoMinMm: 2300, exigeIluminacao: false, exigeVentilacao: false, exigeFachada: true, nomes: /\b(varanda|sacada|terra[cç]o)\b/i },
  CIRCULACAO: { rotulo: "Circula\xE7\xE3o", privacidade: "INTIMO", areaMinM2: 0, areaIdealM2: 2, areaMaxM2: null, larguraMinMm: 900, peDireitoMinMm: 2300, exigeIluminacao: false, exigeVentilacao: false, exigeFachada: false, nomes: /\b(circ(ula[cç][aã]o)?|corredor|hall)\b/i },
  GARAGEM: { rotulo: "Garagem", privacidade: "SERVICO", areaMinM2: 12.5, areaIdealM2: 15, areaMaxM2: null, larguraMinMm: 2500, peDireitoMinMm: 2200, exigeIluminacao: false, exigeVentilacao: true, exigeFachada: false, nomes: /\b(garag(em)?|vaga|abrigo)\b/i },
  ESCRITORIO: { rotulo: "Escrit\xF3rio", privacidade: "SOCIAL", areaMinM2: 6, areaIdealM2: 8, areaMaxM2: 14, larguraMinMm: 2200, peDireitoMinMm: 2500, exigeIluminacao: true, exigeVentilacao: true, exigeFachada: true, nomes: /\b(escrit[oó]rio|office|estudo)\b/i },
  DEPOSITO: { rotulo: "Dep\xF3sito", privacidade: "SERVICO", areaMinM2: 1.5, areaIdealM2: 2.5, areaMaxM2: 6, larguraMinMm: 900, peDireitoMinMm: 2200, exigeIluminacao: false, exigeVentilacao: false, exigeFachada: false, nomes: /\b(dep[oó]sito|despensa|closet|rouparia)\b/i },
  OUTRO: { rotulo: "Outro", privacidade: "SOCIAL", areaMinM2: 0, areaIdealM2: 6, areaMaxM2: null, larguraMinMm: 900, peDireitoMinMm: 2300, exigeIluminacao: false, exigeVentilacao: false, exigeFachada: false, nomes: /$^/ }
};
var FICHA_DO_USO = Object.fromEntries(
  USOS_DO_AMBIENTE.map((u) => [u, { ...FICHA_SEM_TIPO[u], tipoNbr5410: TIPO_NBR5410_DO_USO[u] }])
);
var USO_DO_TIPO_DE_AMBIENTE = {
  SALA_DORMITORIO: "SALA",
  COZINHA_SERVICO: "COZINHA",
  BANHEIRO: "BANHEIRO",
  VARANDA: "VARANDA",
  OUTRO: null
};
function usoDoAmbiente(nome, tipoDeAmbiente, declarado) {
  return declarado ?? usoDoNome(nome) ?? (tipoDeAmbiente ? USO_DO_TIPO_DE_AMBIENTE[tipoDeAmbiente] : null);
}
function usoDoNome(nome) {
  const n4 = (nome ?? "").trim();
  if (!n4) return null;
  const ordem = ["SUITE", "LAVABO", "AREA_DE_SERVICO", "COZINHA", "BANHEIRO", "DORMITORIO", "SALA", "VARANDA", "CIRCULACAO", "GARAGEM", "ESCRITORIO", "DEPOSITO"];
  let melhor = null;
  for (const uso of ordem) {
    const m = FICHA_DO_USO[uso].nomes.exec(n4);
    if (m && (!melhor || m.index < melhor.pos)) melhor = { uso, pos: m.index };
  }
  return melhor?.uso ?? null;
}

// utils/blueprintArmadura.ts
var ROTULO_DA_ORIGEM = {
  ESQUEMA: "esquema m\xEDnimo",
  TAXA: "taxa de refer\xEAncia",
  MANUAL: "manual"
};

// utils/blueprintHidraulicaPressao.ts
var SCH40 = [
  { dn: 15, internoMm: 15.8 },
  { dn: 20, internoMm: 20.9 },
  { dn: 25, internoMm: 26.6 },
  { dn: 32, internoMm: 35.1 },
  { dn: 40, internoMm: 40.9 },
  { dn: 50, internoMm: 52.5 },
  { dn: 65, internoMm: 62.7 },
  { dn: 80, internoMm: 77.9 },
  { dn: 100, internoMm: 102.3 },
  { dn: 125, internoMm: 128.2 },
  { dn: 150, internoMm: 154.1 }
];
var FICHA_DO_MATERIAL = {
  PVC_SOLDAVEL: {
    rotulo: "PVC sold\xE1vel",
    rugosidadeMm: 0.01,
    diametros: [
      { dn: 20, internoMm: 17 },
      { dn: 25, internoMm: 21.6 },
      { dn: 32, internoMm: 27.8 },
      { dn: 40, internoMm: 35.2 },
      { dn: 50, internoMm: 44 },
      { dn: 60, internoMm: 53.4 },
      { dn: 75, internoMm: 66.6 },
      { dn: 85, internoMm: 75.6 },
      { dn: 110, internoMm: 97.8 }
    ],
    cHazenWilliams: 150,
    fonte: "NBR 5648 (tubo PVC sold\xE1vel para \xE1gua fria); \u03B5 de tubo pl\xE1stico liso"
  },
  CPVC: {
    rotulo: "CPVC",
    rugosidadeMm: 0.01,
    diametros: [
      { dn: 15, internoMm: 12.6 },
      { dn: 22, internoMm: 18.4 },
      { dn: 28, internoMm: 23.8 },
      { dn: 35, internoMm: 29.8 },
      { dn: 42, internoMm: 35.6 },
      { dn: 54, internoMm: 46 },
      { dn: 73, internoMm: 62 },
      { dn: 89, internoMm: 76 }
    ],
    cHazenWilliams: 150,
    fonte: "NBR 15884 (CPVC para \xE1gua quente); \u03B5 de tubo pl\xE1stico liso"
  },
  PPR: {
    rotulo: "PPR (PN 20)",
    rugosidadeMm: 0.01,
    diametros: [
      { dn: 20, internoMm: 13.2 },
      { dn: 25, internoMm: 16.6 },
      { dn: 32, internoMm: 21.2 },
      { dn: 40, internoMm: 26.6 },
      { dn: 50, internoMm: 33.4 },
      { dn: 63, internoMm: 42 },
      { dn: 75, internoMm: 50 }
    ],
    cHazenWilliams: 150,
    fonte: "NBR 15813 / DIN 8077 PN 20 (SDR 6); \u03B5 de tubo pl\xE1stico liso"
  },
  COBRE: {
    rotulo: "Cobre (classe E)",
    rugosidadeMm: 15e-4,
    diametros: [
      { dn: 15, internoMm: 14 },
      { dn: 22, internoMm: 20.8 },
      { dn: 28, internoMm: 26.8 },
      { dn: 35, internoMm: 33.6 },
      { dn: 42, internoMm: 40.4 },
      { dn: 54, internoMm: 52.2 },
      { dn: 66, internoMm: 64.7 }
    ],
    cHazenWilliams: 150,
    fonte: "NBR 13206 classe E; \u03B5 de cobre trefilado"
  },
  // ─── Incêndio E1.2 (30/09/2026) ─────────────────────────────────────────
  ACO_GALVANIZADO: {
    rotulo: "A\xE7o galvanizado",
    // ε de aço galvanizado (tabela de Moody): 0,15 mm.
    rugosidadeMm: 0.15,
    diametros: SCH40,
    cHazenWilliams: 120,
    fonte: "NBR 5580/5590 (interno SCH 40, a favor da seguran\xE7a); \u03B5 de a\xE7o galvanizado; C 120 \u2014 CONFERIR NA NORMA"
  },
  ACO_CARBONO: {
    rotulo: "A\xE7o carbono SCH 40",
    // ε de aço comercial (tabela de Moody): 0,046 mm; em serviço molhado usa-se C 120.
    rugosidadeMm: 0.046,
    diametros: SCH40,
    cHazenWilliams: 120,
    fonte: "NBR 5590 SCH 40; \u03B5 de a\xE7o comercial; C 120 \u2014 CONFERIR NA NORMA"
  },
  CPVC_INCENDIO: {
    rotulo: "CPVC para sprinkler (SDR 13,5)",
    rugosidadeMm: 15e-4,
    diametros: [
      { dn: 20, internoMm: 22.7 },
      { dn: 25, internoMm: 28.4 },
      { dn: 32, internoMm: 36 },
      { dn: 40, internoMm: 41.1 },
      { dn: 50, internoMm: 51.4 },
      { dn: 65, internoMm: 62.2 },
      { dn: 80, internoMm: 75.7 }
    ],
    cHazenWilliams: 150,
    fonte: "ASTM F442 SDR 13,5 (CPVC de sprinkler, s\xF3 em risco leve); \u03B5 de pl\xE1stico liso \u2014 CONFERIR NA NORMA"
  },
  // Climatização E7.1 (05/10/2026): os DUTOS (ar). O "DN" do duto redondo é o diâmetro;
  // a rugosidade é a do ar em duto (ASHRAE, típica) — HIPÓTESE, CONFERIR. O coeficiente
  // de Hazen-Williams não se aplica a ar (fica por obrigação do tipo, não é usado).
  CHAPA_GALVANIZADA: {
    rotulo: "Chapa galvanizada",
    rugosidadeMm: 0.15,
    diametros: [{ dn: 100, internoMm: 100 }, { dn: 125, internoMm: 125 }, { dn: 150, internoMm: 150 }, { dn: 200, internoMm: 200 }, { dn: 250, internoMm: 250 }, { dn: 300, internoMm: 300 }, { dn: 350, internoMm: 350 }, { dn: 400, internoMm: 400 }, { dn: 450, internoMm: 450 }, { dn: 500, internoMm: 500 }, { dn: 600, internoMm: 600 }, { dn: 700, internoMm: 700 }, { dn: 800, internoMm: 800 }, { dn: 900, internoMm: 900 }, { dn: 1e3, internoMm: 1e3 }],
    cHazenWilliams: 120,
    fonte: "Rugosidade t\xEDpica de duto de chapa galvanizada (ASHRAE Fundamentals) \u2014 HIP\xD3TESE, CONFERIR."
  },
  PAINEL_PREISOLADO: {
    rotulo: "Painel pr\xE9-isolado",
    rugosidadeMm: 0.9,
    diametros: [{ dn: 200, internoMm: 200 }, { dn: 250, internoMm: 250 }, { dn: 300, internoMm: 300 }, { dn: 350, internoMm: 350 }, { dn: 400, internoMm: 400 }, { dn: 450, internoMm: 450 }, { dn: 500, internoMm: 500 }, { dn: 600, internoMm: 600 }, { dn: 700, internoMm: 700 }, { dn: 800, internoMm: 800 }, { dn: 900, internoMm: 900 }, { dn: 1e3, internoMm: 1e3 }],
    cHazenWilliams: 120,
    fonte: "Rugosidade t\xEDpica de painel de duto pr\xE9-isolado \u2014 HIP\xD3TESE, CONFERIR com o fabricante."
  },
  DUTO_FLEXIVEL: {
    rotulo: "Duto flex\xEDvel",
    rugosidadeMm: 3,
    diametros: [{ dn: 100, internoMm: 100 }, { dn: 125, internoMm: 125 }, { dn: 150, internoMm: 150 }, { dn: 160, internoMm: 160 }, { dn: 200, internoMm: 200 }, { dn: 250, internoMm: 250 }, { dn: 300, internoMm: 300 }, { dn: 350, internoMm: 350 }, { dn: 400, internoMm: 400 }],
    cHazenWilliams: 120,
    fonte: "Rugosidade t\xEDpica de duto flex\xEDvel esticado \u2014 HIP\xD3TESE, CONFERIR (frouxo perde bem mais)."
  }
};
var PES = 0.3048;
var COMPRIMENTO_EQUIVALENTE_ACO_M = {
  JOELHO_90: [2, 2, 3, 4, 5, 6, 7, 10, 12, 14].map((p) => p * PES),
  JOELHO_45: [1, 1, 1, 2, 2, 3, 3, 4, 5, 7].map((p) => p * PES),
  TE_PASSAGEM: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  TE_LATERAL: [4, 5, 6, 8, 10, 12, 15, 20, 25, 30].map((p) => p * PES),
  LUVA: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  REDUCAO: [1, 1, 1, 2, 2, 3, 3, 4, 5, 7].map((p) => p * PES),
  REGISTRO_GAVETA: [1, 1, 1, 1, 1, 1, 1, 2, 2, 3].map((p) => p * PES),
  REGISTRO_PRESSAO: [1, 1, 1, 1, 1, 1, 1, 2, 2, 3].map((p) => p * PES),
  REGISTRO_ESFERA: [1, 1, 1, 1, 1, 1, 1, 2, 2, 3].map((p) => p * PES),
  VALVULA_RETENCAO: [4, 5, 7, 9, 11, 14, 16, 22, 27, 32].map((p) => p * PES),
  ENTRADA: [1, 1, 2, 2, 3, 3, 4, 5, 6, 7].map((p) => p * PES),
  SAIDA: [2, 2, 3, 4, 5, 6, 7, 10, 12, 14].map((p) => p * PES)
};

// utils/blueprintHidraulica.ts
var CONSUMO = "Hidr\xE1ulica \u2014 pontos de consumo";
var RESERVA = "Hidr\xE1ulica \u2014 reserva\xE7\xE3o";
var ESGOTO = "Hidr\xE1ulica \u2014 esgoto";
var PLUVIAL = "Hidr\xE1ulica \u2014 \xE1guas pluviais";
var REGISTROS = "Hidr\xE1ulica \u2014 registros e v\xE1lvulas";
var CONEXOES = "Hidr\xE1ulica \u2014 conex\xF5es";
var COMBATE = "Inc\xEAndio \u2014 hidrantes e chuveiros";
var CASA_DE_BOMBAS = "Inc\xEAndio \u2014 bombas e v\xE1lvulas";
var PREVENTIVOS = "Inc\xEAndio \u2014 preventivos";
var CLIMA_EQUIP = "Climatiza\xE7\xE3o \u2014 equipamentos";
var CLIMA_DRENO = "Climatiza\xE7\xE3o \u2014 dreno";
var CLIMA_AR = "Climatiza\xE7\xE3o \u2014 terminais de ar";
var FICHA_DO_PONTO_HIDRAULICO = {
  TORNEIRA: {
    rotulo: "Torneira",
    sigla: "TR",
    grupo: CONSUMO,
    cotaMm: { AGUA_FRIA: 1100, AGUA_QUENTE: 1100 },
    dnMinimoMm: { AGUA_FRIA: 20, AGUA_QUENTE: 15 },
    pesoNbr5626: 0.4,
    ajuda: "Torneira de uso geral (\xE1rea de servi\xE7o, garagem). Peso 0,4 na NBR 5626."
  },
  TORNEIRA_JARDIM: {
    rotulo: "Torneira de jardim",
    sigla: "TJ",
    grupo: CONSUMO,
    cotaMm: { AGUA_FRIA: 600 },
    dnMinimoMm: { AGUA_FRIA: 20 },
    pesoNbr5626: 0.4,
    ajuda: "Torneira externa, s\xF3 \xE1gua fria. Peso 0,4."
  },
  CHUVEIRO: {
    rotulo: "Chuveiro",
    sigla: "CH",
    grupo: CONSUMO,
    cotaMm: { AGUA_FRIA: 2100, AGUA_QUENTE: 2100, ESGOTO: 0 },
    dnMinimoMm: { AGUA_FRIA: 20, AGUA_QUENTE: 15, ESGOTO: 40, PLUVIAL: 75 },
    pesoNbr5626: 0.4,
    uhcNbr8160: 2,
    ajuda: "Ponto de \xE1gua a 2,10 m; o esgoto do box vai por ralo/caixa sifonada. Peso 0,4 \xB7 2 UHC."
  },
  LAVATORIO: {
    rotulo: "Lavat\xF3rio",
    sigla: "LV",
    grupo: CONSUMO,
    cotaMm: { AGUA_FRIA: 600, AGUA_QUENTE: 600, ESGOTO: 500 },
    dnMinimoMm: { AGUA_FRIA: 20, AGUA_QUENTE: 15, ESGOTO: 40, PLUVIAL: 75 },
    pesoNbr5626: 0.3,
    uhcNbr8160: 1,
    ajuda: "\xC1gua a 0,60 m, esgoto a 0,50 m (sif\xE3o). Peso 0,3 \xB7 1 UHC."
  },
  PIA_COZINHA: {
    rotulo: "Pia de cozinha",
    sigla: "PIA",
    grupo: CONSUMO,
    cotaMm: { AGUA_FRIA: 1100, AGUA_QUENTE: 1100, ESGOTO: 500 },
    dnMinimoMm: { AGUA_FRIA: 20, AGUA_QUENTE: 15, ESGOTO: 50 },
    pesoNbr5626: 0.7,
    uhcNbr8160: 3,
    ajuda: "\xC1gua a 1,10 m, esgoto a 0,50 m \u2014 passa pela caixa de gordura. Peso 0,7 \xB7 3 UHC."
  },
  TANQUE: {
    rotulo: "Tanque",
    sigla: "TQ",
    grupo: CONSUMO,
    cotaMm: { AGUA_FRIA: 1100, AGUA_QUENTE: 1100, ESGOTO: 500 },
    dnMinimoMm: { AGUA_FRIA: 20, AGUA_QUENTE: 15, ESGOTO: 50 },
    pesoNbr5626: 0.7,
    uhcNbr8160: 3,
    ajuda: "Tanque da \xE1rea de servi\xE7o. Peso 0,7 \xB7 3 UHC."
  },
  MAQUINA_LAVAR: {
    rotulo: "M\xE1quina de lavar",
    sigla: "ML",
    grupo: CONSUMO,
    cotaMm: { AGUA_FRIA: 1100, AGUA_QUENTE: 1100, ESGOTO: 700 },
    dnMinimoMm: { AGUA_FRIA: 20, AGUA_QUENTE: 15, ESGOTO: 50 },
    pesoNbr5626: 1,
    uhcNbr8160: 3,
    ajuda: "Ponto de m\xE1quina de lavar roupa/lou\xE7a. Peso 1,0 \xB7 3 UHC."
  },
  VASO_SANITARIO: {
    rotulo: "Vaso sanit\xE1rio",
    sigla: "VS",
    grupo: CONSUMO,
    cotaMm: { AGUA_FRIA: 300, ESGOTO: 0 },
    dnMinimoMm: { AGUA_FRIA: 20, ESGOTO: 100 },
    pesoNbr5626: 0.3,
    uhcNbr8160: 6,
    ajuda: "Com caixa acoplada: \xE1gua a 0,30 m, sa\xEDda de esgoto DN 100 no piso. Peso 0,3 \xB7 6 UHC."
  },
  DUCHA_HIGIENICA: {
    rotulo: "Ducha higi\xEAnica",
    sigla: "DH",
    grupo: CONSUMO,
    cotaMm: { AGUA_FRIA: 500, AGUA_QUENTE: 500 },
    dnMinimoMm: { AGUA_FRIA: 20, AGUA_QUENTE: 15 },
    pesoNbr5626: 0.1,
    ajuda: "Ao lado do vaso, a 0,50 m. Peso 0,1."
  },
  // ── 28/09/2026 (E0.4): as peças que o benchmark AltoQi achou faltando ─────
  // Pesos: NBR 5626 (tabela de pesos relativos). UHC e DN de descarga: NBR 8160
  // (tabela de UHC por aparelho). Cotas: as usuais de projeto, editáveis.
  BIDE: {
    rotulo: "Bid\xEA",
    sigla: "BD",
    grupo: CONSUMO,
    cotaMm: { AGUA_FRIA: 250, AGUA_QUENTE: 250, ESGOTO: 0 },
    dnMinimoMm: { AGUA_FRIA: 20, AGUA_QUENTE: 15, ESGOTO: 40, PLUVIAL: 75 },
    pesoNbr5626: 0.1,
    uhcNbr8160: 1,
    ajuda: "Bid\xEA: \xE1gua fria e quente a 0,25 m, descarga DN 40 no piso. Peso 0,1 \xB7 1 UHC."
  },
  BANHEIRA: {
    rotulo: "Banheira",
    sigla: "BH",
    grupo: CONSUMO,
    cotaMm: { AGUA_FRIA: 550, AGUA_QUENTE: 550, ESGOTO: 0 },
    dnMinimoMm: { AGUA_FRIA: 20, AGUA_QUENTE: 15, ESGOTO: 40, PLUVIAL: 75 },
    pesoNbr5626: 1,
    uhcNbr8160: 2,
    ajuda: "Banheira: misturador a 0,55 m, descarga DN 40. Peso 1,0 \xB7 2 UHC."
  },
  MICTORIO: {
    rotulo: "Mict\xF3rio",
    sigla: "MC",
    grupo: CONSUMO,
    cotaMm: { AGUA_FRIA: 1100, ESGOTO: 500 },
    dnMinimoMm: { AGUA_FRIA: 20, ESGOTO: 40 },
    pesoNbr5626: 0.5,
    uhcNbr8160: 2,
    ajuda: "Mict\xF3rio com registro/descarga autom\xE1tica: \xE1gua a 1,10 m, descarga DN 40 a 0,50 m. Peso 0,5 \xB7 2 UHC (com v\xE1lvula de descarga a NBR 8160 d\xE1 6 \u2014 troque se for o caso)."
  },
  VALVULA_DESCARGA: {
    rotulo: "V\xE1lvula de descarga",
    sigla: "VD",
    grupo: CONSUMO,
    cotaMm: { AGUA_FRIA: 1100 },
    dnMinimoMm: { AGUA_FRIA: 32 },
    pesoNbr5626: 32,
    // A válvula de descarga precisa de mais pressão que a regra geral: 20 kPa
    // (2 mca) é o mínimo usual dos fabricantes para a válvula de baixa pressão.
    pressaoMinimaKpa: 20,
    ajuda: "V\xE1lvula de descarga da bacia SEM caixa acoplada: a 1,10 m, sub-ramal DN 32. Peso 32 na NBR 5626 \u2014 \xE9 ela que costuma mandar no di\xE2metro do ramal. O esgoto \xE9 o da bacia (vaso sanit\xE1rio)."
  },
  PONTO_ESPERA: {
    rotulo: "Ponto de espera",
    sigla: "PE",
    grupo: CONSUMO,
    cotaMm: { AGUA_FRIA: 600, AGUA_QUENTE: 600, ESGOTO: 0, PLUVIAL: 0, INCENDIO: 1300 },
    dnMinimoMm: { AGUA_FRIA: 20, AGUA_QUENTE: 15, ESGOTO: 40, PLUVIAL: 75, INCENDIO: 65 },
    pesoNbr5626: 0.3,
    uhcNbr8160: 1,
    ajuda: "Ponto tampado para uso futuro (filtro, aparelho a definir). Entra na rede com a hip\xF3tese de um lavat\xF3rio \u2014 peso 0,3 e 1 UHC \u2014 at\xE9 se saber o aparelho."
  },
  RESERVATORIO: {
    rotulo: "Caixa d'\xE1gua",
    sigla: "CX",
    grupo: RESERVA,
    // A cota é a do FUNDO da caixa: é de onde a rede sai.
    // Incêndio E3.2: a caixa SÓ de incêndio também — o fundo dela é a fonte por gravidade.
    cotaMm: { AGUA_FRIA: 2800, INCENDIO: 2800 },
    dnMinimoMm: { AGUA_FRIA: 25, INCENDIO: 65 },
    medidasMm: { larguraMm: 1200, profundidadeMm: 1200, alturaMm: 800 },
    volumeL: 1e3,
    ajuda: "Reservat\xF3rio superior. A cota \xE9 a do fundo; o volume, em litros, \xE9 o da caixa comercial. \xC9 de onde a \xE1gua fria autom\xE1tica parte."
  },
  BOMBA: {
    rotulo: "Bomba / pressurizador",
    sigla: "BB",
    grupo: RESERVA,
    cotaMm: { AGUA_FRIA: 300 },
    dnMinimoMm: { AGUA_FRIA: 25 },
    medidasMm: { larguraMm: 300, profundidadeMm: 200, alturaMm: 250 },
    ajuda: "Bomba de recalque ou pressurizador. N\xE3o \xE9 dimensionada pelo lan\xE7amento autom\xE1tico."
  },
  AQUECEDOR: {
    rotulo: "Aquecedor",
    sigla: "AQ",
    grupo: RESERVA,
    cotaMm: { AGUA_FRIA: 1600, AGUA_QUENTE: 1600 },
    dnMinimoMm: { AGUA_FRIA: 20, AGUA_QUENTE: 22 },
    medidasMm: { larguraMm: 400, profundidadeMm: 200, alturaMm: 600 },
    ajuda: "Aquecedor de passagem ou acumula\xE7\xE3o: recebe \xE1gua fria e \xE9 a origem da rede de \xE1gua quente."
  },
  TORNEIRA_BOIA: {
    rotulo: "Torneira de boia",
    sigla: "TB",
    grupo: RESERVA,
    cotaMm: { AGUA_FRIA: 3500 },
    dnMinimoMm: { AGUA_FRIA: 25 },
    ajuda: "Entrada da caixa d'\xE1gua: fecha quando o n\xEDvel sobe. Fica no alto da caixa (a cota usual sup\xF5e a caixa de 800 mm apoiada na laje a 2,80 m)."
  },
  RALO_SECO: {
    rotulo: "Ralo seco",
    sigla: "RS",
    grupo: ESGOTO,
    cotaMm: { ESGOTO: 0 },
    dnMinimoMm: { ESGOTO: 40 },
    uhcNbr8160: 1,
    medidasMm: { larguraMm: 100, profundidadeMm: 100, alturaMm: 60 },
    ajuda: "Ralo sem fecho h\xEDdrico (\xE1rea de servi\xE7o, varanda). 1 UHC."
  },
  RALO_SIFONADO: {
    rotulo: "Ralo sifonado",
    sigla: "RSf",
    grupo: ESGOTO,
    cotaMm: { ESGOTO: 0 },
    dnMinimoMm: { ESGOTO: 50 },
    uhcNbr8160: 1,
    medidasMm: { larguraMm: 100, profundidadeMm: 100, alturaMm: 150 },
    ajuda: "Ralo com fecho h\xEDdrico \u2014 recebe o chuveiro. 1 UHC."
  },
  RALO_LINEAR: {
    rotulo: "Ralo linear",
    sigla: "RL",
    grupo: ESGOTO,
    cotaMm: { ESGOTO: 0 },
    dnMinimoMm: { ESGOTO: 50 },
    uhcNbr8160: 1,
    medidasMm: { larguraMm: 700, profundidadeMm: 70, alturaMm: 100 },
    ajuda: "Ralo linear (com sif\xE3o) no box: recebe o chuveiro como a caixa sifonada. 1 UHC."
  },
  CAIXA_SIFONADA: {
    rotulo: "Caixa sifonada",
    sigla: "CS",
    grupo: ESGOTO,
    cotaMm: { ESGOTO: 0 },
    dnMinimoMm: { ESGOTO: 50 },
    uhcNbr8160: 1,
    medidasMm: { larguraMm: 150, profundidadeMm: 150, alturaMm: 200 },
    ajuda: "Coletor do banheiro: recebe lavat\xF3rio, chuveiro e ralo e sai em DN 50 (o vaso vai direto). 1 UHC pr\xF3pria."
  },
  CAIXA_INSPECAO: {
    rotulo: "Caixa de inspe\xE7\xE3o",
    sigla: "CI",
    grupo: ESGOTO,
    cotaMm: { ESGOTO: -600 },
    dnMinimoMm: { ESGOTO: 100 },
    medidasMm: { larguraMm: 600, profundidadeMm: 600, alturaMm: 600 },
    ajuda: "Caixa enterrada onde os ramais se juntam antes do coletor. A cota \xE9 a do fundo. \xC9 o destino do esgoto autom\xE1tico."
  },
  LIGACAO_ESGOTO: {
    rotulo: "Liga\xE7\xE3o \xE0 rede p\xFAblica",
    sigla: "LR",
    grupo: ESGOTO,
    // A cota é a da GERATRIZ INFERIOR do coletor público no ponto de ligação.
    cotaMm: { ESGOTO: -1500 },
    dnMinimoMm: { ESGOTO: 100 },
    medidasMm: { larguraMm: 300, profundidadeMm: 300, alturaMm: 300 },
    ajuda: "Onde o coletor predial encontra a rede p\xFAblica, no limite do lote. A cota \xE9 a da rede (geratriz inferior): \xE9 ela que diz se o esgoto chega por gravidade."
  },
  RALO_PLUVIAL: {
    rotulo: "Ralo pluvial",
    sigla: "RP",
    grupo: PLUVIAL,
    cotaMm: { PLUVIAL: 0 },
    dnMinimoMm: { PLUVIAL: 75 },
    medidasMm: { larguraMm: 150, profundidadeMm: 150, alturaMm: 150 },
    ajuda: "Ralo de \xE1guas pluviais \u2014 no piso descoberto (grelha) ou no fundo da calha (bocal com ralo hemisf\xE9rico). Rede independente do esgoto (NBR 10844)."
  },
  CAIXA_AREIA: {
    rotulo: "Caixa de areia",
    sigla: "CA",
    grupo: PLUVIAL,
    cotaMm: { PLUVIAL: -600 },
    dnMinimoMm: { PLUVIAL: 100 },
    medidasMm: { larguraMm: 600, profundidadeMm: 600, alturaMm: 600 },
    ajuda: "Caixa enterrada da rede pluvial: junta os condutores e ret\xE9m a areia antes da sa\xEDda. A cota \xE9 a do fundo."
  },
  LIGACAO_PLUVIAL: {
    rotulo: "Sa\xEDda pluvial (sarjeta ou rede)",
    sigla: "SP",
    grupo: PLUVIAL,
    // A cota é a da saída: sob a calçada para a sarjeta, ou a geratriz da galeria pluvial.
    cotaMm: { PLUVIAL: -300 },
    dnMinimoMm: { PLUVIAL: 100 },
    medidasMm: { larguraMm: 300, profundidadeMm: 300, alturaMm: 300 },
    ajuda: "Onde a \xE1gua da chuva deixa o lote \u2014 na sarjeta, sob a cal\xE7ada, ou na galeria pluvial. Nunca na rede de esgoto."
  },
  TANQUE_SEPTICO: {
    rotulo: "Tanque s\xE9ptico",
    sigla: "TS",
    grupo: ESGOTO,
    // A cota é a do TUBO (entrada e saída); a tampa fica 40 cm acima dela.
    cotaMm: { ESGOTO: -800 },
    dnMinimoMm: { ESGOTO: 100 },
    medidasMm: { larguraMm: 1200, profundidadeMm: 2400, alturaMm: 1800 },
    ajuda: "Tratamento prim\xE1rio do esgoto onde n\xE3o h\xE1 rede p\xFAblica (NBR 7229). A cota \xE9 a do tubo de entrada e de sa\xEDda. Volume pela NBR 7229 na gaveta de esgoto."
  },
  FILTRO_ANAEROBIO: {
    rotulo: "Filtro anaer\xF3bio",
    sigla: "FA",
    grupo: ESGOTO,
    cotaMm: { ESGOTO: -900 },
    dnMinimoMm: { ESGOTO: 100 },
    medidasMm: { larguraMm: 1500, profundidadeMm: 1500, alturaMm: 1800 },
    ajuda: "Tratamento complementar do efluente do tanque s\xE9ptico (NBR 13969), antes do sumidouro. A cota \xE9 a do tubo."
  },
  SUMIDOURO: {
    rotulo: "Sumidouro",
    sigla: "SU",
    grupo: ESGOTO,
    cotaMm: { ESGOTO: -1e3 },
    dnMinimoMm: { ESGOTO: 100 },
    medidasMm: { larguraMm: 1500, profundidadeMm: 1500, alturaMm: 3e3 },
    ajuda: "Infiltra\xE7\xE3o do efluente tratado no solo (NBR 13969) \u2014 o destino final do esgoto sem rede p\xFAblica. A cota \xE9 a do tubo de entrada."
  },
  CAIXA_SEPARADORA: {
    rotulo: "Caixa separadora de \xE1gua e \xF3leo",
    sigla: "CSAO",
    grupo: ESGOTO,
    // A cota é a do TUBO (entrada e saída), como no tanque séptico; a tampa fica 30 cm acima dela.
    cotaMm: { ESGOTO: -400 },
    dnMinimoMm: { ESGOTO: 100 },
    medidasMm: { larguraMm: 800, profundidadeMm: 1500, alturaMm: 1e3 },
    ajuda: "Recebe a lavagem do piso da garagem (com \xF3leo e combust\xEDvel) e s\xF3 deixa passar a \xE1gua para a rede \u2014 o \xF3leo fica retido para a limpeza. A cota \xE9 a do tubo de entrada."
  },
  POCO_DE_RECALQUE: {
    rotulo: "Po\xE7o de recalque (bombas de drenagem)",
    sigla: "PR",
    grupo: ESGOTO,
    cotaMm: { ESGOTO: -1500 },
    dnMinimoMm: { ESGOTO: 100 },
    medidasMm: { larguraMm: 1200, profundidadeMm: 1200, alturaMm: 1500 },
    ajuda: "Onde a drenagem do subsolo se junta quando o piso fica abaixo da rede p\xFAblica: as bombas (uma reserva) a levam at\xE9 a caixa de inspe\xE7\xE3o do t\xE9rreo. A cota \xE9 a do fundo."
  },
  CAIXA_GORDURA: {
    rotulo: "Caixa de gordura",
    sigla: "CG",
    grupo: ESGOTO,
    cotaMm: { ESGOTO: -400 },
    dnMinimoMm: { ESGOTO: 75 },
    medidasMm: { larguraMm: 400, profundidadeMm: 400, alturaMm: 500 },
    ajuda: "Recebe o esgoto da pia de cozinha antes da caixa de inspe\xE7\xE3o. A cota \xE9 a do fundo."
  },
  REGISTRO_GAVETA: {
    rotulo: "Registro de gaveta",
    sigla: "RG",
    grupo: REGISTROS,
    cotaMm: { AGUA_FRIA: 1800, AGUA_QUENTE: 1800, INCENDIO: 2600 },
    dnMinimoMm: { AGUA_FRIA: 20, AGUA_QUENTE: 15, INCENDIO: 65 },
    sobreOTrecho: true,
    ajuda: "Fecha o ramal do ambiente. Insere-se SOBRE um trecho de \xE1gua \u2014 clique perto dele."
  },
  REGISTRO_PRESSAO: {
    rotulo: "Registro de press\xE3o",
    sigla: "RP",
    grupo: REGISTROS,
    cotaMm: { AGUA_FRIA: 1100, AGUA_QUENTE: 1100 },
    dnMinimoMm: { AGUA_FRIA: 20, AGUA_QUENTE: 15 },
    sobreOTrecho: true,
    ajuda: "O registro do chuveiro. Insere-se sobre um trecho de \xE1gua."
  },
  VALVULA_RETENCAO: {
    rotulo: "V\xE1lvula de reten\xE7\xE3o",
    sigla: "VR",
    grupo: REGISTROS,
    cotaMm: { AGUA_FRIA: 1800, AGUA_QUENTE: 1800, INCENDIO: 2600 },
    dnMinimoMm: { AGUA_FRIA: 20, AGUA_QUENTE: 15, INCENDIO: 65 },
    sobreOTrecho: true,
    ajuda: "Impede o retorno. Insere-se sobre um trecho de \xE1gua."
  },
  REGISTRO_ESFERA: {
    rotulo: "Registro de esfera",
    sigla: "RE",
    grupo: REGISTROS,
    cotaMm: { AGUA_FRIA: 2200, AGUA_QUENTE: 2200 },
    dnMinimoMm: {},
    sobreOTrecho: true,
    ajuda: "Registro de esfera (abre/fecha em \xBC de volta) sobre o trecho \u2014 fica no DN dele."
  },
  VRP: {
    rotulo: "V\xE1lvula redutora de press\xE3o",
    sigla: "VRP",
    grupo: REGISTROS,
    cotaMm: { AGUA_FRIA: 2200, AGUA_QUENTE: 2200 },
    dnMinimoMm: {},
    sobreOTrecho: true,
    ajuda: "VRP sobre o trecho: limita a press\xE3o a jusante (NBR 5626: est\xE1tica m\xE1xima 400 kPa). O c\xE1lculo de press\xE3o entra na Etapa 1 do roadmap."
  },
  HIDROMETRO: {
    rotulo: "Hidr\xF4metro",
    sigla: "H",
    grupo: REGISTROS,
    cotaMm: { AGUA_FRIA: 600 },
    dnMinimoMm: { AGUA_FRIA: 20 },
    sobreOTrecho: true,
    medidasMm: { larguraMm: 200, profundidadeMm: 100, alturaMm: 100 },
    ajuda: "Medidor na entrada. Insere-se sobre o trecho de alimenta\xE7\xE3o."
  },
  CONEXAO_JOELHO_90: {
    rotulo: "Joelho 90\xB0",
    sigla: "J90",
    grupo: CONEXOES,
    cotaMm: { AGUA_FRIA: 2200, AGUA_QUENTE: 2200, ESGOTO: -150, PLUVIAL: -300, INCENDIO: 2600 },
    dnMinimoMm: {},
    sobreOTrecho: true,
    ajuda: "For\xE7a um joelho de 90\xB0 neste n\xF3. As conex\xF5es dos encontros de trechos s\xE3o contadas sozinhas \u2014 s\xF3 lance \xE0 m\xE3o o que o desenho n\xE3o deduz."
  },
  CONEXAO_JOELHO_45: {
    rotulo: "Joelho 45\xB0",
    sigla: "J45",
    grupo: CONEXOES,
    cotaMm: { AGUA_FRIA: 2200, AGUA_QUENTE: 2200, ESGOTO: -150, PLUVIAL: -300, INCENDIO: 2600 },
    dnMinimoMm: {},
    sobreOTrecho: true,
    ajuda: "For\xE7a um joelho de 45\xB0 neste n\xF3."
  },
  CONEXAO_TE: {
    rotulo: "T\xEA",
    sigla: "T",
    grupo: CONEXOES,
    cotaMm: { AGUA_FRIA: 2200, AGUA_QUENTE: 2200, ESGOTO: -150, PLUVIAL: -300, INCENDIO: 2600 },
    dnMinimoMm: {},
    sobreOTrecho: true,
    ajuda: "For\xE7a um t\xEA neste n\xF3."
  },
  CONEXAO_LUVA: {
    rotulo: "Luva",
    sigla: "L",
    grupo: CONEXOES,
    cotaMm: { AGUA_FRIA: 2200, AGUA_QUENTE: 2200, ESGOTO: -150, PLUVIAL: -300, INCENDIO: 2600 },
    dnMinimoMm: {},
    sobreOTrecho: true,
    ajuda: "For\xE7a uma luva (emenda reta) neste ponto."
  },
  CONEXAO_REDUCAO: {
    rotulo: "Redu\xE7\xE3o",
    sigla: "R",
    grupo: CONEXOES,
    cotaMm: { AGUA_FRIA: 2200, AGUA_QUENTE: 2200, ESGOTO: -150, PLUVIAL: -300, INCENDIO: 2600 },
    dnMinimoMm: {},
    sobreOTrecho: true,
    ajuda: "For\xE7a uma redu\xE7\xE3o (mudan\xE7a de di\xE2metro) neste ponto."
  },
  // ─── INCÊNDIO (30/09/2026, E1.1 do roadmap de incêndio) ───────────────────
  // Cotas, DN e medidas são PONTOS DE PARTIDA usuais (abrigo comercial, válvula
  // na altura de manobra), não norma: os limites da NBR 13714/10897 e da IT do
  // CBMMG entram na E2/E3/E5 com a fonte — CONFERIR NA NORMA.
  HIDRANTE_SIMPLES: {
    rotulo: "Hidrante simples",
    sigla: "H",
    grupo: COMBATE,
    cotaMm: { INCENDIO: 1300 },
    dnMinimoMm: { INCENDIO: 65 },
    medidasMm: { larguraMm: 900, profundidadeMm: 170, alturaMm: 600 },
    ajuda: "Abrigo com uma v\xE1lvula angular, mangueira e esguicho. A cota \xE9 a da v\xE1lvula (altura de manobra); as medidas s\xE3o as do abrigo."
  },
  HIDRANTE_DUPLO: {
    rotulo: "Hidrante duplo",
    sigla: "HD",
    grupo: COMBATE,
    cotaMm: { INCENDIO: 1300 },
    dnMinimoMm: { INCENDIO: 65 },
    medidasMm: { larguraMm: 900, profundidadeMm: 250, alturaMm: 900 },
    ajuda: "Abrigo com duas sa\xEDdas (duas v\xE1lvulas e duas linhas de mangueira)."
  },
  MANGOTINHO: {
    rotulo: "Mangotinho",
    sigla: "MG",
    grupo: COMBATE,
    cotaMm: { INCENDIO: 1300 },
    dnMinimoMm: { INCENDIO: 25 },
    medidasMm: { larguraMm: 700, profundidadeMm: 250, alturaMm: 700 },
    ajuda: "Mangueira semirr\xEDgida em carretel, sempre conectada \xE0 rede \u2014 oper\xE1vel por uma pessoa."
  },
  HIDRANTE_RECALQUE: {
    rotulo: "Registro de recalque (passeio)",
    sigla: "RR",
    grupo: COMBATE,
    // Caixa no passeio, com a tampa no nível do piso; a cota é a da conexão.
    cotaMm: { INCENDIO: -300 },
    dnMinimoMm: { INCENDIO: 65 },
    medidasMm: { larguraMm: 400, profundidadeMm: 600, alturaMm: 400 },
    ajuda: "Por onde o caminh\xE3o do Corpo de Bombeiros alimenta a rede: caixa no passeio ou registro na fachada."
  },
  SPRINKLER: {
    rotulo: "Chuveiro autom\xE1tico (sprinkler)",
    sigla: "SPK",
    grupo: COMBATE,
    cotaMm: { INCENDIO: 2700 },
    dnMinimoMm: { INCENDIO: 15 },
    medidasMm: { larguraMm: 80, profundidadeMm: 80, alturaMm: 80 },
    fatorK: 80,
    ajuda: 'Chuveiro autom\xE1tico: abre sozinho no calor do fogo. O fator K (padr\xE3o 80 L/min/bar^\xBD, rosca \xBD") liga vaz\xE3o e press\xE3o \u2014 Q = K\xB7\u221AP; a posi\xE7\xE3o padr\xE3o \xE9 pendente.'
  },
  VGA: {
    rotulo: "V\xE1lvula de governo e alarme (VGA)",
    sigla: "VGA",
    grupo: CASA_DE_BOMBAS,
    cotaMm: { INCENDIO: 1200 },
    dnMinimoMm: { INCENDIO: 100 },
    medidasMm: { larguraMm: 400, profundidadeMm: 400, alturaMm: 800 },
    ajuda: "Controla e anuncia a abertura da rede de sprinklers: todo sprinkler a jusante dela pertence a ela."
  },
  CHAVE_FLUXO: {
    rotulo: "Chave de fluxo",
    sigla: "CF",
    grupo: CASA_DE_BOMBAS,
    cotaMm: { INCENDIO: 2600 },
    dnMinimoMm: { INCENDIO: 50 },
    sobreOTrecho: true,
    ajuda: "Sinaliza \xE1gua correndo no trecho (setor de sprinklers aberto). Insere-se sobre um trecho de inc\xEAndio."
  },
  BOMBA_INCENDIO: {
    rotulo: "Bomba de inc\xEAndio (principal)",
    sigla: "BI",
    grupo: CASA_DE_BOMBAS,
    cotaMm: { INCENDIO: 300 },
    dnMinimoMm: { INCENDIO: 65 },
    medidasMm: { larguraMm: 1e3, profundidadeMm: 500, alturaMm: 600 },
    ajuda: "A bomba principal da rede de inc\xEAndio. A escolha pela curva (vaz\xE3o \xD7 altura manom\xE9trica) vem na E4 do roadmap."
  },
  BOMBA_JOCKEY: {
    rotulo: "Bomba jockey",
    sigla: "BJ",
    grupo: CASA_DE_BOMBAS,
    cotaMm: { INCENDIO: 300 },
    dnMinimoMm: { INCENDIO: 25 },
    medidasMm: { larguraMm: 500, profundidadeMm: 300, alturaMm: 400 },
    ajuda: "Bomba pequena que mant\xE9m a rede pressurizada e evita a partida da principal por vazamento."
  },
  PRESSOSTATO: {
    rotulo: "Pressostato",
    sigla: "PS",
    grupo: CASA_DE_BOMBAS,
    cotaMm: { INCENDIO: 300 },
    dnMinimoMm: { INCENDIO: 15 },
    sobreOTrecho: true,
    ajuda: "Liga a bomba quando a press\xE3o da rede cai. Insere-se sobre um trecho de inc\xEAndio, junto \xE0s bombas."
  },
  EXTINTOR: {
    rotulo: "Extintor",
    sigla: "EXT",
    grupo: PREVENTIVOS,
    // A cota é a da ALÇA — até 1,60 m do piso (CONFERIR NA IT).
    cotaMm: { INCENDIO: 1600 },
    dnMinimoMm: {},
    medidasMm: { larguraMm: 200, profundidadeMm: 200, alturaMm: 600 },
    ajuda: "Extintor port\xE1til: o agente (\xE1gua, espuma, p\xF3 BC/ABC, CO\u2082), a carga e a capacidade extintora ficam no painel da pe\xE7a. N\xE3o liga em tubo; a dist\xE2ncia a percorrer at\xE9 ele \xE9 conferida na tarefa Inc\xEAndio."
  },
  PLACA: {
    rotulo: "Placa de sinaliza\xE7\xE3o",
    sigla: "PL",
    grupo: PREVENTIVOS,
    // A base da placa a 1,80 m do piso (CONFERIR NA IT de sinalização).
    cotaMm: { INCENDIO: 1800 },
    dnMinimoMm: {},
    medidasMm: { larguraMm: 300, profundidadeMm: 20, alturaMm: 200 },
    ajuda: "Placa de sinaliza\xE7\xE3o (NBR 13434): de equipamento (aponta para o extintor ou o hidrante dela) ou de rota de fuga (a dire\xE7\xE3o \xE9 a rota\xE7\xE3o da pe\xE7a). O c\xF3digo fica no painel da pe\xE7a."
  },
  LUMINARIA_EMERGENCIA: {
    rotulo: "Lumin\xE1ria de emerg\xEAncia",
    sigla: "LE",
    grupo: PREVENTIVOS,
    // Acima das portas e ao longo da rota — CONFERIR NA NBR 10898.
    cotaMm: { INCENDIO: 2200 },
    dnMinimoMm: {},
    medidasMm: { larguraMm: 300, profundidadeMm: 60, alturaMm: 100 },
    ajuda: "Bloco aut\xF4nomo de ilumina\xE7\xE3o de emerg\xEAncia (NBR 10898): ao longo da rota de fuga, nas mudan\xE7as de dire\xE7\xE3o, escadas e sa\xEDdas. A autonomia (padr\xE3o 60 min) fica no painel da pe\xE7a."
  },
  // E7.4 (01/10/2026): detecção e alarme — alturas CONFERIR NA NBR 17240.
  DETECTOR_FUMACA: {
    rotulo: "Detector de fuma\xE7a",
    sigla: "DF",
    grupo: PREVENTIVOS,
    cotaMm: { INCENDIO: 2700 },
    dnMinimoMm: {},
    medidasMm: { larguraMm: 100, profundidadeMm: 100, alturaMm: 60 },
    ajuda: "Detector pontual de fuma\xE7a, no teto. Entra no la\xE7o de uma central (painel da pe\xE7a); a cobertura \xE9 conferida na tarefa Inc\xEAndio."
  },
  // Fase F (pós-roadmap, 0.89.0): o detector de chama — óptico, na parede, olhando para o risco.
  DETECTOR_CHAMA: {
    rotulo: "Detector de chama",
    sigla: "DC",
    grupo: PREVENTIVOS,
    cotaMm: { INCENDIO: 2500 },
    dnMinimoMm: {},
    medidasMm: { larguraMm: 120, profundidadeMm: 100, alturaMm: 120 },
    ajuda: "Detector \xF3ptico de chama (dep\xF3sito de inflam\xE1veis, gerador, casa de m\xE1quinas com combust\xEDvel): v\xEA um CONE \xE0 frente \u2014 a rota\xE7\xE3o da pe\xE7a \xE9 a dire\xE7\xE3o. Alcance e abertura CONFERIR NA NBR 17240 / fabricante."
  },
  // Fase F (pós-roadmap, 0.89.0): o manômetro — no kit da VGA (montante e jusante) e na casa de bombas.
  MANOMETRO: {
    rotulo: "Man\xF4metro",
    sigla: "MN",
    grupo: CASA_DE_BOMBAS,
    cotaMm: { INCENDIO: 1500 },
    dnMinimoMm: { INCENDIO: 15 },
    sobreOTrecho: true,
    ajuda: "Mostra a press\xE3o no trecho (antes e depois da VGA, no barrilete das bombas). Insere-se sobre um trecho de inc\xEAndio."
  },
  DETECTOR_TEMPERATURA: {
    rotulo: "Detector de temperatura",
    sigla: "DT",
    grupo: PREVENTIVOS,
    cotaMm: { INCENDIO: 2700 },
    dnMinimoMm: {},
    medidasMm: { larguraMm: 100, profundidadeMm: 100, alturaMm: 60 },
    ajuda: "Detector pontual de temperatura (cozinha, garagem \u2014 onde a fuma\xE7a normal dispararia o de fuma\xE7a). Cobre menos \xE1rea que o de fuma\xE7a."
  },
  ACIONADOR_MANUAL: {
    rotulo: "Acionador manual",
    sigla: "AM",
    grupo: PREVENTIVOS,
    cotaMm: { INCENDIO: 1200 },
    dnMinimoMm: {},
    medidasMm: { larguraMm: 100, profundidadeMm: 50, alturaMm: 100 },
    ajuda: "Botoeira de alarme, \xE0 altura da m\xE3o, junto \xE0s sa\xEDdas e ao longo da rota. A dist\xE2ncia a percorrer at\xE9 um \xE9 conferida na tarefa Inc\xEAndio."
  },
  AVISADOR: {
    rotulo: "Avisador sonoro e visual",
    sigla: "AV",
    grupo: PREVENTIVOS,
    cotaMm: { INCENDIO: 2200 },
    dnMinimoMm: {},
    medidasMm: { larguraMm: 120, profundidadeMm: 60, alturaMm: 120 },
    ajuda: "Sirene com flash: ao menos um por pavimento, no la\xE7o da central."
  },
  CENTRAL_ALARME: {
    rotulo: "Central de alarme",
    sigla: "CA",
    grupo: PREVENTIVOS,
    cotaMm: { INCENDIO: 1500 },
    dnMinimoMm: {},
    medidasMm: { larguraMm: 400, profundidadeMm: 120, alturaMm: 400 },
    ajuda: "A central do sistema de detec\xE7\xE3o e alarme: os detectores, acionadores e avisadores apontam para ela (o la\xE7o)."
  },
  PREVENTIVO_PERSONALIZADO: {
    rotulo: "Preventivo personalizado",
    sigla: "PP",
    grupo: PREVENTIVOS,
    cotaMm: { INCENDIO: 1500 },
    dnMinimoMm: {},
    medidasMm: { larguraMm: 400, profundidadeMm: 400, alturaMm: 400 },
    ajuda: "Equipamento de inc\xEAndio fora da lista (ventilador de pressuriza\xE7\xE3o da escada, motor, damper\u2026). Nome e item comercial v\xEAm do cadastro de tipos."
  },
  // ─── CLIMATIZAÇÃO (04/10/2026, E3.1/E3.3 do roadmap, kernel 0.92.0) ─────────
  // Medidas e cotas são as da reserva de espaço da E11.1 (a peça herda o lugar);
  // a CAPACIDADE é declarada por instância (`Terminal.capacidadeBtuH`) — a E4 a
  // sugere pela carga térmica. DN mínimo da linha = líquido 6 mm (1/4").
  EVAPORADORA_HI_WALL: { rotulo: "Evaporadora hi-wall", sigla: "EV", grupo: CLIMA_EQUIP, cotaMm: { FRIGORIGENA: 2200 }, dnMinimoMm: { FRIGORIGENA: 6 }, medidasMm: { larguraMm: 900, profundidadeMm: 220, alturaMm: 300 }, faixaDeCapacidadeBtuH: [7e3, 36e3], ajuda: "Unidade interna de parede, a 2,20 m; liga \xE0 condensadora pela linha frigor\xEDgena e ao dreno. A capacidade (BTU/h) se declara no painel ou vem da carga t\xE9rmica (E4)." },
  EVAPORADORA_PISO_TETO: { rotulo: "Evaporadora piso-teto", sigla: "EV", grupo: CLIMA_EQUIP, cotaMm: { FRIGORIGENA: 2300 }, dnMinimoMm: { FRIGORIGENA: 6 }, medidasMm: { larguraMm: 1200, profundidadeMm: 650, alturaMm: 240 }, faixaDeCapacidadeBtuH: [18e3, 8e4], ajuda: "Unidade interna junto ao teto ou ao piso, para sal\xF5es maiores." },
  EVAPORADORA_CASSETE: { rotulo: "Evaporadora cassete", sigla: "EV", grupo: CLIMA_EQUIP, cotaMm: { FRIGORIGENA: 2600 }, dnMinimoMm: { FRIGORIGENA: 6 }, medidasMm: { larguraMm: 840, profundidadeMm: 840, alturaMm: 250 }, faixaDeCapacidadeBtuH: [18e3, 6e4], ajuda: "Unidade interna embutida no forro, com insuflamento em quatro vias." },
  EVAPORADORA_DUTADA: { rotulo: "Evaporadora dutada", sigla: "EV", grupo: CLIMA_EQUIP, cotaMm: { FRIGORIGENA: 2600, MECANICA: 2600 }, dnMinimoMm: { FRIGORIGENA: 6, MECANICA: 200 }, medidasMm: { larguraMm: 1100, profundidadeMm: 700, alturaMm: 280 }, faixaDeCapacidadeBtuH: [12e3, 12e4], ajuda: "Unidade interna no forro, que insufla por dutos e difusores (E7)." },
  CONDENSADORA_SPLIT: { rotulo: "Condensadora (split)", sigla: "CD", grupo: CLIMA_EQUIP, cotaMm: { FRIGORIGENA: 0 }, dnMinimoMm: { FRIGORIGENA: 6 }, medidasMm: { larguraMm: 850, profundidadeMm: 330, alturaMm: 700 }, faixaDeCapacidadeBtuH: [7e3, 8e4], ajuda: "Unidade externa de um split; fica na fachada ou na \xE1rea t\xE9cnica, com folga de ar. Capacidade = a da evaporadora que serve." },
  CONDENSADORA_VRF: { rotulo: "Condensadora VRF", sigla: "CD", grupo: CLIMA_EQUIP, cotaMm: { FRIGORIGENA: 0 }, dnMinimoMm: { FRIGORIGENA: 10 }, medidasMm: { larguraMm: 1240, profundidadeMm: 760, alturaMm: 1700 }, faixaDeCapacidadeBtuH: [3e4, 7e5], ajuda: "Unidade externa de fluxo de refrigerante vari\xE1vel, que serve v\xE1rias evaporadoras pelos derivadores (E6)." },
  DERIVADOR_VRF: { rotulo: "Derivador VRF", sigla: "DV", grupo: CLIMA_EQUIP, cotaMm: { FRIGORIGENA: 2500 }, dnMinimoMm: { FRIGORIGENA: 6 }, sobreOTrecho: true, ajuda: "A deriva\xE7\xE3o (refnet) da linha do VRF para um ramo; sobre o trecho." },
  // 0.94.0 (10/10/2026, C4): o coletor (header) — 3 ou mais ramais num ponto só.
  COLETOR_VRF: { rotulo: "Coletor VRF", sigla: "CV", grupo: CLIMA_EQUIP, cotaMm: { FRIGORIGENA: 2500 }, dnMinimoMm: { FRIGORIGENA: 10 }, sobreOTrecho: true, ajuda: 'O coletor (header) do VRF: divide a linha em 3 ou mais ramais num ponto s\xF3, onde o derivador "Y" (dois ramais) n\xE3o serve; sobre o trecho.' },
  EXAUSTOR_AR: { rotulo: "Exaustor", sigla: "EX", grupo: CLIMA_AR, cotaMm: { MECANICA: 2300 }, dnMinimoMm: { MECANICA: 100 }, medidasMm: { larguraMm: 400, profundidadeMm: 400, alturaMm: 400 }, ajuda: "Exaustor de banheiro, cozinha ou garagem; a vaz\xE3o e a renova\xE7\xE3o de ar entram na E7." },
  BOMBA_DRENO: { rotulo: "Bomba de dreno", sigla: "BD", grupo: CLIMA_DRENO, cotaMm: { DRENO_AC: 2100 }, dnMinimoMm: { DRENO_AC: 20 }, medidasMm: { larguraMm: 200, profundidadeMm: 100, alturaMm: 100 }, ajuda: "Quando o condensado n\xE3o escoa por gravidade: a bomba junto da evaporadora, recalcando ao ponto de descarte (E5.4)." },
  PONTO_DRENO: { rotulo: "Ponto de dreno", sigla: "PD", grupo: CLIMA_DRENO, cotaMm: { DRENO_AC: 0 }, dnMinimoMm: { DRENO_AC: 25 }, ajuda: "Onde o condensado \xE9 descartado: ralo, caixa sifonada, esgoto ou a fachada." },
  // 0.94.0 (10/10/2026, C6): o sifão do dreno — peça que o quantitativo conta.
  SIFAO_DRENO: { rotulo: "Sif\xE3o do dreno", sigla: "SF", grupo: CLIMA_DRENO, cotaMm: { DRENO_AC: 2100 }, dnMinimoMm: { DRENO_AC: 20 }, sobreOTrecho: true, ajuda: "O sif\xE3o do dreno de condensado (o fecho h\xEDdrico contra o retorno de odor e a suc\xE7\xE3o da evaporadora); sobre o trecho de dreno, logo depois da sa\xEDda da pe\xE7a." },
  CAIXA_DISTRIBUICAO_AR: { rotulo: "Caixa de distribui\xE7\xE3o de ar", sigla: "CX", grupo: CLIMA_AR, cotaMm: { MECANICA: 2600 }, dnMinimoMm: { MECANICA: 200 }, medidasMm: { larguraMm: 600, profundidadeMm: 600, alturaMm: 300 }, ajuda: "A caixa que recebe o duto principal e distribui aos ramais." },
  DIFUSOR: { rotulo: "Difusor", sigla: "DF", grupo: CLIMA_AR, cotaMm: { MECANICA: 2600 }, dnMinimoMm: { MECANICA: 150 }, medidasMm: { larguraMm: 300, profundidadeMm: 300, alturaMm: 50 }, ajuda: "Insuflamento no forro (quadrado, de 1 a 4 vias). A vaz\xE3o por terminal entra na E7." },
  GRELHA_INSUFLAMENTO: { rotulo: "Grelha de insuflamento", sigla: "GI", grupo: CLIMA_AR, cotaMm: { MECANICA: 2400 }, dnMinimoMm: { MECANICA: 150 }, medidasMm: { larguraMm: 400, profundidadeMm: 50, alturaMm: 200 }, ajuda: "Insuflamento na parede, com aletas." },
  GRELHA_RETORNO: { rotulo: "Grelha de retorno", sigla: "GR", grupo: CLIMA_AR, cotaMm: { MECANICA: 2400 }, dnMinimoMm: { MECANICA: 200 }, medidasMm: { larguraMm: 500, profundidadeMm: 50, alturaMm: 300 }, ajuda: "O ar que volta ao equipamento." },
  BOCAL_AR: { rotulo: "Bocal de insuflamento", sigla: "BC", grupo: CLIMA_AR, cotaMm: { MECANICA: 2600 }, dnMinimoMm: { MECANICA: 150 }, medidasMm: { larguraMm: 200, profundidadeMm: 200, alturaMm: 100 }, ajuda: "Jato de longo alcance, para p\xE9-direito alto." },
  TOMADA_AR_EXTERIOR: { rotulo: "Tomada de ar exterior", sigla: "TA", grupo: CLIMA_AR, cotaMm: { MECANICA: 2400 }, dnMinimoMm: { MECANICA: 150 }, medidasMm: { larguraMm: 400, profundidadeMm: 50, alturaMm: 300 }, ajuda: "A renova\xE7\xE3o de ar (NBR 16401-3) entra por aqui \u2014 vaz\xE3o na E7.3." },
  VENEZIANA_AR: { rotulo: "Veneziana", sigla: "VN", grupo: CLIMA_AR, cotaMm: { MECANICA: 2400 }, dnMinimoMm: { MECANICA: 150 }, medidasMm: { larguraMm: 400, profundidadeMm: 50, alturaMm: 300 }, ajuda: "Veneziana de exaust\xE3o ou de tomada de ar na fachada." },
  CAIXA_PLENUM: { rotulo: "Caixa plenum", sigla: "PL", grupo: CLIMA_AR, cotaMm: { MECANICA: 2600 }, dnMinimoMm: { MECANICA: 200 }, medidasMm: { larguraMm: 400, profundidadeMm: 400, alturaMm: 300 }, ajuda: "A caixa atr\xE1s do difusor, onde o duto flex\xEDvel chega." },
  DAMPER: { rotulo: "Damper", sigla: "DP", grupo: CLIMA_AR, cotaMm: { MECANICA: 2600 }, dnMinimoMm: { MECANICA: 150 }, sobreOTrecho: true, ajuda: "Registro de vaz\xE3o ou corta-fogo no duto; sobre o trecho." },
  EQUIPAMENTO_CLIMATIZACAO: { rotulo: "Equipamento de climatiza\xE7\xE3o personalizado", sigla: "EQ", grupo: CLIMA_EQUIP, cotaMm: { FRIGORIGENA: 1500, DRENO_AC: 1500, MECANICA: 1500 }, dnMinimoMm: {}, medidasMm: { larguraMm: 600, profundidadeMm: 600, alturaMm: 600 }, ajuda: "O que a lista n\xE3o tem (cortina de ar, umidificador, trocador\u2026). Nome e item comercial v\xEAm do cadastro de tipos; a capacidade se declara." }
};
var ROTULO_DO_PONTO_HIDRAULICO = Object.fromEntries(
  TIPOS_DE_PONTO_HIDRAULICO.map((t) => [t, FICHA_DO_PONTO_HIDRAULICO[t].rotulo])
);
var SIGLA_DO_PONTO_HIDRAULICO = Object.fromEntries(
  TIPOS_DE_PONTO_HIDRAULICO.map((t) => [t, FICHA_DO_PONTO_HIDRAULICO[t].sigla])
);
var GRUPO_DO_PONTO_HIDRAULICO = Object.fromEntries(
  TIPOS_DE_PONTO_HIDRAULICO.map((t) => [t, FICHA_DO_PONTO_HIDRAULICO[t].grupo])
);

// utils/blueprintCalhas.ts
function nomeDaCalha(secao, larguraMm) {
  return secao === "SEMICIRCULAR" ? `Calha meia-cana \xF8${larguraMm}` : `Calha retangular ${larguraMm} mm de largura`;
}

// utils/blueprintPlanilha.ts
function rotuloDoMaterial(material) {
  return material && material in FICHA_DO_MATERIAL ? ` \xB7 ${FICHA_DO_MATERIAL[material].rotulo}` : "";
}
var COBERTURA_PLANILHA = [
  "CONT\xC9M: ambientes (\xE1rea de eixo e de piso, per\xEDmetro, rodap\xE9), paredes (face, volume de alvenaria), aberturas, estrutura de concreto (volume e f\xF4rma por pe\xE7a), telhado (\xE1rea REAL e projetada por \xE1gua) e escadas/rampas (degraus, espelho, piso, pegada e o furo que abrem na laje).",
  "A LAJE j\xE1 vem DESCONTADA do furo da escada, em \xE1rea e em volume. O desconto \xE9 recalculado a cada leitura \u2014 mover a escada corrige o n\xFAmero sozinho.",
  "QUADRO DE ESQUADRIAS: uma linha por tipo (kind, medidas, nome de projeto e item), com quantidade e \xE1rea total. Portas sem nome aparecem agrupadas por medida. V\xE3o livre fica fora \u2014 n\xE3o h\xE1 caixilho.",
  "\xC1rea de telhado \xE9 a da SUPERF\xCDCIE INCLINADA (\xE1rea projetada \xD7 \u221A(1 + inclina\xE7\xE3o\xB2)) \u2014 a 30% s\xE3o 4,4% a mais que a planta; a 100%, 41%. \xC9 a \xE1rea real que compra telha.",
  "\xC1rea de piso \xE9 o contorno RECUADO em meia espessura de parede \u2014 n\xE3o \xE9 a \xE1rea de eixo, e a diferen\xE7a chega a 9%.",
  'ARMADURA ESQUEM\xC1TICA (aba "Armadura", quando h\xE1 estrutura): kg de a\xE7o por pe\xE7a pelos M\xCDNIMOS da NBR 6118 (barras, estribos ou malha) com um piso por taxa de refer\xEAncia (kg/m\xB3) \u2014 hip\xF3teses do estudo. \xC9 pr\xE9-quantitativo, n\xE3o detalhamento: sem dobras, sem lista de barras, sem esfor\xE7os. A coluna "Origem" diz se valeu o esquema ou a taxa.',
  'INSTALA\xC7\xD5ES (abas "Instala\xE7\xF5es" e "Pontos e conex\xF5es", quando h\xE1 rede, 18/09/2026): tubo por disciplina e DN com o comprimento REAL (prumadas e caimento inclusos), um trecho por linha com caimento em %; pontos hidr\xE1ulicos e el\xE9tricos por classifica\xE7\xE3o; conex\xF5es (joelho, t\xEA, luva, redu\xE7\xE3o) DEDUZIDAS dos encontros de trechos mais as lan\xE7adas \xE0 m\xE3o. Eletroduto entra pela bitola.',
  "N\xC3O CONT\xC9M pre\xE7o. Para virar or\xE7amento, use o de-para da aba Or\xE7amento do editor, que trava a unidade do item.",
  "F\xF4rma de pe\xE7a estrutural segue a pol\xEDtica do m\xF3dulo: pilar pelo per\xEDmetro da se\xE7\xE3o, viga em duas laterais mais o fundo, laje s\xF3 o fundo. A borda da laje n\xE3o entra.",
  "Estudo preliminar assistido; requer valida\xE7\xE3o de profissional habilitado."
];
var cmDeM = (m) => Number((m * 100).toFixed(1));
function n2(v) {
  return Math.round(v * 100) / 100;
}
function n3(v) {
  return Math.round(v * 1e3) / 1e3;
}
function abasDoQuantitativo(quant, ctx, armadura, parametros, componentes) {
  const abas = [];
  const t = quant.totais;
  abas.push({
    nome: "Cobertura",
    linhas: [
      ["QUANTITATIVO DA PLANTA"],
      ["Estudo", ctx.titulo],
      ["Vers\xE3o", ctx.revisao ?? "desenho atual (n\xE3o publicado)"],
      ["Hash do snapshot", ctx.hash],
      ["Kernel", ctx.kernelVersion],
      ["Pol\xEDtica de c\xE1lculo", quant.policy.version],
      [],
      ["O QUE ESTE ARQUIVO REPRESENTA"],
      ...COBERTURA_PLANILHA.map((i) => [i])
    ]
  });
  const totais = [["Medida", "Valor", "Unidade"]];
  if (quant.ambientes.length > 0) {
    totais.push(
      ["\xC1rea de piso", n2(t.areaPisoM2), "m\xB2"],
      [`\xC1rea de piso com perda (${(quant.policy.perdaRevestimento * 100).toFixed(0)}%)`, n2(t.areaPisoComPerdaM2), "m\xB2"],
      ["\xC1rea constru\xEDda", n2(t.areaConstruidaM2), "m\xB2"],
      ["\xC1rea de parede (duas faces)", n2(t.areaParedeDuasFacesM2), "m\xB2"],
      ["Volume de alvenaria", n3(t.volumeAlvenariaM3), "m\xB3"],
      ["Comprimento de rodap\xE9", n2(t.comprimentoRodapeM), "m"],
      ["Portas", t.portas, "un"],
      ["Janelas", t.janelas, "un"],
      ["V\xE3os livres", t.vaosLivres, "un"],
      ["Portas de correr", t.portasDeCorrer, "un"],
      ["\xC1rea de esquadrias", n2(t.areaAberturasM2), "m\xB2"]
    );
  }
  if (quant.estruturas.length > 0) {
    totais.push(
      [],
      ["ESTRUTURA"],
      ["Concreto \u2014 pilares", n3(t.volumeConcretoPilarM3), "m\xB3"],
      ["Concreto \u2014 vigas", n3(t.volumeConcretoVigaM3), "m\xB3"],
      ["Concreto \u2014 lajes", n3(t.volumeConcretoLajeM3), "m\xB3"],
      ["Concreto \u2014 funda\xE7\xE3o", n3(t.volumeConcretoFundacaoM3), "m\xB3"],
      ["F\xF4rma \u2014 pilares", n2(t.areaFormaPilarM2), "m\xB2"],
      ["F\xF4rma \u2014 vigas", n2(t.areaFormaVigaM2), "m\xB2"],
      ["F\xF4rma \u2014 lajes", n2(t.areaFormaLajeM2), "m\xB2"],
      ["F\xF4rma \u2014 funda\xE7\xE3o", n2(t.areaFormaFundacaoM2), "m\xB2"],
      ["Comprimento de vigas", n2(t.comprimentoVigasM), "m"],
      ["\xC1rea de laje", n2(t.areaLajeM2), "m\xB2"],
      ["Estacas", t.estacas, "un"],
      ["Estacas \u2014 metro perfurado", n2(t.comprimentoEstacasM), "m"],
      ["Pilares", t.pilares, "un"],
      ["Blocos de coroamento", t.blocosCoroamento, "un"],
      ...armadura ? [
        ["A\xE7o \u2014 pilares", n2(armadura.totais.pilarKg), "kg"],
        ["A\xE7o \u2014 vigas", n2(armadura.totais.vigaKg), "kg"],
        ["A\xE7o \u2014 lajes", n2(armadura.totais.lajeKg), "kg"],
        ["A\xE7o \u2014 funda\xE7\xE3o", n2(armadura.totais.fundacaoKg), "kg"],
        ["A\xE7o \u2014 total (CA-50)", n2(armadura.totais.ca50Kg), "kg"],
        ["A\xE7o \u2014 total (CA-60)", n2(armadura.totais.ca60Kg), "kg"]
      ] : []
    );
  }
  if (quant.telhados.length > 0) {
    totais.push(
      [],
      ["TELHADO"],
      ["\xC1rea de telhado (real, inclinada)", n2(t.areaTelhadoM2), "m\xB2"],
      ["\xC1rea de telhado (projetada em planta)", n2(t.areaTelhadoProjetadaM2), "m\xB2"],
      ["\xC1guas", t.aguas, "un"]
    );
  }
  if (quant.escadas.length > 0) {
    totais.push(
      [],
      ["ESCADAS E RAMPAS"],
      ["Pegada em planta", n2(t.areaEscadasM2), "m\xB2"],
      ["Degraus (espelhos)", t.degraus, "un"],
      ["Escadas e rampas", t.escadas, "un"]
    );
  }
  const nomeDaDisciplina = (d) => ROTULO_DA_DISCIPLINA[d] ?? d;
  const nomeDoPonto = (p) => p.classificacao ? ROTULO_DO_PONTO_HIDRAULICO[p.classificacao] ?? ROTULO_DO_PONTO_ELETRICO[p.classificacao] ?? p.classificacao : `${p.tipo} (sem tipo)`;
  if ((t.porBitola ?? []).length > 0 || (t.porTerminal ?? []).length > 0) {
    totais.push([], ["INSTALA\xC7\xD5ES"]);
    for (const b of t.porBitola ?? []) totais.push([b.secaoCalha ? `${nomeDaCalha(b.secaoCalha, b.bitolaMm)}${b.itemCode ? ` \xB7 ${b.itemCode}` : ""}` : `${nomeDaDisciplina(b.disciplina)} ${medidaDaBitola(b)}${b.itemCode ? ` \xB7 ${b.itemCode}` : ""}${rotuloDoMaterial(b.material)}`, n2(b.comprimentoM), "m"]);
    for (const p of t.porTerminal ?? []) totais.push([`${nomeDoPonto(p)}${p.especificacao ? ` (${p.especificacao})` : ""} \xB7 ${nomeDaDisciplina(p.disciplina)}`, p.quantidade, "un"]);
    for (const c of t.porConexao ?? []) totais.push([`${ROTULO_DA_CONEXAO[c.tipo]} DN ${c.bitolaMm}${c.paraMm != null ? `\u2192${c.paraMm}` : ""} \xB7 ${nomeDaDisciplina(c.disciplina)}`, c.quantidade, "un"]);
    for (const c of t.porCondutor ?? []) totais.push([`Condutor ${ROTULO_DO_CONDUTOR[c.tipo]}${c.secaoMm2 != null ? ` ${String(c.secaoMm2).replace(".", ",")} mm\xB2` : " (circuito sem se\xE7\xE3o)"} \xB7 El\xE9trica`, n2(c.comprimentoM), "m"]);
    if ((t.quadros ?? 0) > 0) totais.push(["Quadros de distribui\xE7\xE3o", t.quadros, "un"]);
    for (const d of t.porDisjuntor ?? []) totais.push([`Disjuntor ${d.inA != null ? `${d.inA} A` : "(In n\xE3o declarado)"}${d.curva ? ` curva ${d.curva}` : ""}${d.icnKa != null ? ` \xB7 ${String(d.icnKa).replace(".", ",")} kA` : ""}`, d.quantidade, "un"]);
    if ((t.drs ?? 0) > 0) totais.push(["DR 30 mA (por circuito)", t.drs, "un"]);
    totais.push(["Rede \u2014 comprimento total", n2(t.comprimentoRedeM), "m"]);
  }
  abas.push({ nome: "Totais", linhas: totais });
  if (quant.ambientes.length > 0) {
    abas.push({
      nome: "Ambientes",
      linhas: [
        ["Ambiente", "\xC1rea de piso (m\xB2)", "\xC1rea de eixo (m\xB2)", "Piso c/ perda (m\xB2)", "Per\xEDmetro (m)", "Rodap\xE9 (m)", "\xC1rea de rodap\xE9 (m\xB2)", "P\xE9-direito \xFAtil (m)", "Volume (m\xB3)", "F\xF3rmula da \xE1rea de piso"],
        ...quant.ambientes.map((a, i) => [
          a.nome ?? `Ambiente ${i + 1}`,
          n2(a.areaPisoM2),
          n2(a.areaEixoM2),
          n2(a.areaPisoComPerdaM2),
          n2(a.perimetroEixoM),
          n2(a.comprimentoRodapeM),
          n2(a.areaRodapeM2),
          n2(a.peDireitoM ?? 0),
          n2(a.volumeM3 ?? 0),
          a.formulaAreaPiso
        ])
      ]
    });
  }
  if (quant.paredes.length > 0) {
    abas.push({
      nome: "Paredes",
      linhas: [
        ["Parede", "Comprimento (m)", "Altura (m)", "Espessura (m)", "Face bruta (m\xB2)", "Aberturas (m\xB2)", "Face l\xEDquida (m\xB2)", "Volume (m\xB3)"],
        ...quant.paredes.map((p) => [
          p.wallId,
          n2(p.comprimentoM),
          n2(p.alturaM),
          n2(p.espessuraM),
          n2(p.areaFaceBrutaM2),
          n2(p.areaAberturasM2),
          n2(p.areaFaceLiquidaM2),
          n3(p.volumeM3)
        ])
      ]
    });
  }
  if (quant.aberturas.length > 0) {
    abas.push({
      nome: "Aberturas",
      linhas: [
        ["Abertura", "Tipo", "Esquadria", "Item", "Largura (m)", "Altura (m)", "\xC1rea (m\xB2)"],
        ...quant.aberturas.map((o) => [
          o.openingId,
          nomeDoTipoDeAbertura(o.tipo),
          o.tipo === "passage" ? "" : o.nome,
          o.itemCode,
          n2(o.larguraM),
          n2(o.alturaM),
          n2(o.areaM2)
        ])
      ]
    });
  }
  if ((quant.totais.porEsquadria ?? []).length > 0) {
    abas.push({
      nome: "Quadro de esquadrias",
      linhas: [
        // Largura e altura em CENTIMETRO (P2.46): a esquadria se especifica em cm
        // ("porta 80x210"), e o quadro tem de dizer o mesmo que a tela.
        // 'Folhas' (F8, quant-1.28.0) no FIM: mesma medida com folhas diferentes é outra linha, e a coluna
        // diz por quê; no fim para não deslocar as colunas que já se lê por posição.
        ["Esquadria", "Tipo", "Largura (cm)", "Altura (cm)", "Quantidade", "\xC1rea total (m\xB2)", "Item", "Descri\xE7\xE3o", "Folhas"],
        ...quant.totais.porEsquadria.map((e) => [
          e.nome,
          nomeDoTipoDeAbertura(e.tipo),
          cmDeM(e.larguraM),
          cmDeM(e.alturaM),
          e.quantidade,
          n2(e.areaM2),
          e.itemCode,
          e.descricao,
          e.configuracao
        ])
      ]
    });
  }
  if (componentes && componentes.length > 0) {
    abas.push({
      nome: "Componentes",
      linhas: [
        ["Grupo", "Tipo", "Modelo / descri\xE7\xE3o", "Medidas", "Quantidade (un)", "Total", "Onde"],
        ...componentes.map((l) => [l.grupo, l.tipo, l.modelo, l.medidas, l.quantidade, l.total, l.onde])
      ]
    });
  }
  if (quant.estruturas.length > 0) {
    abas.push({
      nome: "Estrutura",
      linhas: [
        ["R\xF3tulo", "Tipo", "Comprimento (m)", "\xC1rea em planta (m\xB2)", "Concreto (m\xB3)", "F\xF4rma (m\xB2)", "F\xF3rmula do volume"],
        ...quant.estruturas.map((e) => [
          // Sem rótulo, o id — é o único identificador que resta, e uma célula
          // vazia deixaria a linha impossível de casar com o desenho.
          e.rotulo || e.structuralId,
          nomeDoTipoEstrutural(e.kind),
          n2(e.comprimentoM),
          n2(e.areaPlantaM2),
          n3(e.volumeConcretoM3),
          n2(e.areaFormaM2),
          e.formula
        ])
      ]
    });
  }
  if (armadura && armadura.pecas.length > 0) {
    abas.push({
      nome: "Armadura",
      linhas: [
        ["R\xF3tulo", "Tipo", "Se\xE7\xE3o", "Concreto (m\xB3)", "A\xE7o (kg)", "Taxa (kg/m\xB3)", "CA-50 (kg)", "CA-60 (kg)", "Barras (m)", "Estribos (m)", "Origem", "Esquema (m\xEDnimos NBR 6118)"],
        ...armadura.pecas.map((p) => [
          p.rotulo || p.structuralId,
          nomeDoTipoEstrutural(p.kind),
          p.secao,
          n3(p.volumeConcretoM3),
          n2(p.kg),
          n2(p.taxaEfetivaKgM3),
          n2(p.kgCa50),
          n2(p.kgCa60),
          n2(p.comprimentoLongitudinalM),
          n2(p.comprimentoTransversalM),
          ROTULO_DA_ORIGEM[p.origem],
          p.descricao
        ])
      ]
    });
  }
  if (quant.trechos.length > 0) {
    abas.push({
      nome: "Instala\xE7\xF5es",
      linhas: [
        ["Trecho", "Disciplina", "DN (mm)", "Item", "Em planta (m)", "Real (m)", "Desn\xEDvel (m)", "Caimento (%)", "F\xF3rmula"],
        ...quant.trechos.map((tr, i) => [
          tr.rotulo || `${nomeDaDisciplina(tr.disciplina)} ${i + 1}`,
          nomeDaDisciplina(tr.disciplina),
          tr.bitolaMm,
          tr.itemCode ?? "",
          n2(tr.comprimentoPlantaM),
          n2(tr.comprimentoM),
          n3(tr.desnivelM),
          tr.comprimentoPlantaM > 0 ? Number((Math.abs(tr.desnivelM) / tr.comprimentoPlantaM * 100).toFixed(1)) : "",
          tr.formula
        ])
      ]
    });
  }
  if ((t.porTerminal ?? []).length > 0 || (t.porConexao ?? []).length > 0) {
    abas.push({
      nome: "Pontos e conex\xF5es",
      linhas: [
        ["PONTOS"],
        ["Classifica\xE7\xE3o", "Disciplina", "Item", "Quantidade"],
        ...(t.porTerminal ?? []).map((p) => [nomeDoPonto(p), nomeDaDisciplina(p.disciplina), p.itemCode ?? "", p.quantidade]),
        [],
        ["CONEX\xD5ES (deduzidas dos encontros de trechos + lan\xE7adas \xE0 m\xE3o)"],
        ["Conex\xE3o", "Disciplina", "DN (mm)", "Reduz para (mm)", "Quantidade", "Deduzidas", "Manuais"],
        ...(t.porConexao ?? []).map((c) => [ROTULO_DA_CONEXAO[c.tipo], nomeDaDisciplina(c.disciplina), c.bitolaMm, c.paraMm ?? "", c.quantidade, c.derivadas, c.manuais])
      ]
    });
  }
  if (quant.telhados.length > 0) {
    abas.push({
      nome: "Telhado",
      linhas: [
        ["\xC1gua", "Inclina\xE7\xE3o (%)", "Inclina\xE7\xE3o (\xB0)", "\xC1rea real (m\xB2)", "\xC1rea projetada (m\xB2)", "Beiral (m)", "Altura m\xE1x. (m)", "F\xF3rmula"],
        ...quant.telhados.map((a, i) => [
          `\xC1gua ${i + 1}`,
          a.inclinacaoPct,
          n2(a.inclinacaoGraus),
          n2(a.areaRealM2),
          n2(a.areaProjetadaM2),
          n2(a.comprimentoBeiralM),
          n2(a.alturaMaximaM),
          a.formula
        ])
      ]
    });
  }
  if (quant.escadas.length > 0) {
    abas.push({
      nome: "Escadas",
      linhas: [
        ["Pe\xE7a", "Tipo", "Degraus", "Espelho (m)", "Piso (m)", "Largura (m)", "Desn\xEDvel (m)", "Comprimento (m)", "Inclinada (m)", "Inclina\xE7\xE3o (%)", "Pegada (m\xB2)", "Furo na laje (m\xB2)", "F\xF3rmula"],
        ...quant.escadas.map((e, i) => [
          e.rotulo || `${e.tipo === "RAMPA" ? "Rampa" : "Escada"} ${i + 1}`,
          e.tipo === "RAMPA" ? "Rampa" : "Escada",
          e.degraus,
          Number(e.espelhoM.toFixed(3)),
          Number(e.pisoM.toFixed(3)),
          n2(e.larguraM),
          n2(e.desnivelM),
          n2(e.comprimentoM),
          n2(e.comprimentoInclinadoM),
          Number(e.inclinacaoPct.toFixed(1)),
          n2(e.areaPlantaM2),
          n2(e.areaFuroLajeM2),
          e.formula
        ])
      ]
    });
  }
  if (parametros && parametros.length > 0) {
    abas.push({
      nome: "Par\xE2metros",
      linhas: [
        ["Pe\xE7a", "Fam\xEDlia", "Chave", "Valor", "Origem"],
        ...parametros.map((l) => [l.peca, l.familia, l.chave, typeof l.valor === "boolean" ? l.valor ? "sim" : "n\xE3o" : l.valor, l.origem === "formula" ? "f\xF3rmula" : "gravado"])
      ]
    });
  }
  return abas;
}

// utils/blueprintMedidaCm.ts
function casasEmCm(mm) {
  return Math.round(mm) % 10 === 0 ? 0 : 1;
}
function mmParaCm(mm) {
  return Math.round(mm) / 10;
}
function textoEmCm(mm) {
  return mmParaCm(mm).toFixed(casasEmCm(mm)).replace(".", ",");
}

// utils/blueprintQuadroDeComponentes.ts
var GRUPOS_DO_QUADRO_DE_COMPONENTES = [
  "Portas",
  "Portas de correr",
  "Janelas",
  "V\xE3os livres",
  "Varandas",
  "Guarda-corpos",
  "Corrim\xE3os",
  "Escadas e rampas",
  "M\xF3veis, lou\xE7as e equipamentos",
  "Vagas",
  "Muros",
  "Port\xF5es"
];
var ROTULO_DA_EMERGENCIA = { SAIDA: "sa\xEDda de emerg\xEAncia", CORTA_FOGO: "corta-fogo", ANTIPANICO: "antip\xE2nico" };
var MAX_AMBIENTES_NO_ONDE = 4;
var decimal = (v) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
var m2 = (v) => `${decimal(v)} m\xB2`;
var metros = (v) => `${decimal(v)} m`;
var cm = (mm) => textoEmCm(Math.round(mm));
var juntar = (partes) => partes.filter(Boolean).join(" \xB7 ");
function textoDoOnde(model, onde) {
  return model.levels.filter((l) => onde.has(l.id)).map((l) => {
    const nomes = [...onde.get(l.id)].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
    if (nomes.length === 0) return l.name;
    const mostrados = nomes.slice(0, MAX_AMBIENTES_NO_ONDE).join(", ");
    return `${l.name}: ${mostrados}${nomes.length > MAX_AMBIENTES_NO_ONDE ? ` +${nomes.length - MAX_AMBIENTES_NO_ONDE}` : ""}`;
  }).join(" \xB7 ");
}
function quadroDeComponentes(model, quant, rotuloDoUso = (_spaceId, uso) => FICHA_DO_USO[uso].rotulo) {
  const nivelDaParede = new Map(model.walls.map((w) => [w.id, w.levelId]));
  const etiqueta = new Map(model.labels.map((l) => [l.uid, l]));
  const nomeDoAmbiente = (s2) => {
    const uso = s2.labelUid ? etiqueta.get(s2.labelUid)?.uso : null;
    return uso ? rotuloDoUso(s2.id, uso) : s2.name?.trim() || null;
  };
  const nomesEm = (s2) => {
    const n4 = s2 ? nomeDoAmbiente(s2) : null;
    return n4 ? [n4] : [];
  };
  const espacosDoNivel = /* @__PURE__ */ new Map();
  for (const s2 of model.spaces) espacosDoNivel.set(s2.levelId, [...espacosDoNivel.get(s2.levelId) ?? [], s2]);
  const ambienteEm = (levelId, p) => (espacosDoNivel.get(levelId) ?? []).find((s2) => dentroDoAmbiente(s2, p)) ?? null;
  const ambientesDaAbertura = /* @__PURE__ */ new Map();
  for (const s2 of model.spaces) {
    const nome = nomeDoAmbiente(s2);
    if (!nome) continue;
    for (const o of aberturasDoAmbiente(s2, model.walls, model.openings)) ambientesDaAbertura.set(o.id, [...ambientesDaAbertura.get(o.id) ?? [], nome]);
  }
  const linhas = /* @__PURE__ */ new Map();
  const somar = (chave, linha, peca, formatarTotal) => {
    let a = linhas.get(chave);
    if (!a) linhas.set(chave, a = { linha: linha(), ids: [], soma: 0, formatarTotal, onde: /* @__PURE__ */ new Map() });
    a.ids.push(peca.id);
    a.soma += peca.soma ?? 0;
    if (peca.levelId) {
      const nomes = a.onde.get(peca.levelId) ?? /* @__PURE__ */ new Set();
      for (const n4 of peca.ambientes) nomes.add(n4);
      a.onde.set(peca.levelId, nomes);
    }
  };
  const abertura = new Map(model.openings.map((o) => [o.id, o]));
  const GRUPO_DA_ESQUADRIA = { door: "Portas", sliding: "Portas de correr", window: "Janelas" };
  for (const e of quant.totais.porEsquadria) {
    const pecas = e.openingIds.map((id) => abertura.get(id)).filter((o) => !!o);
    const peitoris = [...new Set(pecas.map((o) => o.sillMm))].sort((a, b) => a - b);
    const peitoril = e.tipo === "window" && peitoris.length ? `peitoril ${peitoris.length === 1 ? cm(peitoris[0]) : `${cm(peitoris[0])}\u2013${cm(peitoris[peitoris.length - 1])}`} cm` : null;
    const protecoes = [...new Set(pecas.filter((o) => o.vidro).map((o) => ROTULO_DA_PROTECAO_SOLAR[o.vidro.protecao]))];
    const emergencia = [...new Set(pecas.flatMap((o) => o.emergencia ?? []))].map((x) => ROTULO_DA_EMERGENCIA[x]);
    for (const o of pecas) {
      somar(
        `esquadria:${e.assinatura}`,
        () => ({
          chave: `esquadria:${e.assinatura}`,
          grupo: GRUPO_DA_ESQUADRIA[e.tipo],
          tipo: e.nome,
          modelo: juntar([
            e.configuracao,
            e.tipo === "sliding" && pecas.every((p) => p.embutida) && "embutida",
            e.itemCode,
            e.descricao,
            protecoes.length > 0 && `vidro: ${protecoes.join(", ").toLowerCase()}`,
            emergencia.join(", ")
          ]),
          medidas: juntar([`${cm(e.larguraM * 1e3)} \xD7 ${cm(e.alturaM * 1e3)} cm`, peitoril])
        }),
        { id: o.id, levelId: nivelDaParede.get(o.wallId), ambientes: ambientesDaAbertura.get(o.id) ?? [], soma: o.widthMm * o.heightMm / 1e6 },
        m2
      );
    }
  }
  for (const q of quant.aberturas) {
    if (q.tipo !== "passage") continue;
    const o = abertura.get(q.openingId);
    const chave = `vao:${q.larguraM}:${q.alturaM}`;
    somar(
      chave,
      () => ({ chave, grupo: "V\xE3os livres", tipo: "V\xE3o livre", modelo: "", medidas: `${cm(q.larguraM * 1e3)} \xD7 ${cm(q.alturaM * 1e3)} cm` }),
      { id: q.openingId, levelId: o ? nivelDaParede.get(o.wallId) : void 0, ambientes: ambientesDaAbertura.get(q.openingId) ?? [], soma: q.areaM2 },
      m2
    );
  }
  const ambienteMedido = new Map(quant.ambientes.map((a) => [a.spaceId, a]));
  for (const s2 of model.spaces) {
    const et = s2.labelUid ? etiqueta.get(s2.labelUid) : void 0;
    if (usoDoAmbiente(s2.name ?? et?.name, et?.tipoDeAmbiente, et?.uso) !== "VARANDA") continue;
    const medido = ambienteMedido.get(s2.id);
    const fechamento = guardaCorposNoContorno(model.guardaCorpos ?? [], s2);
    const modelo = fechamento.length ? juntar([
      ...new Set(fechamento.map((g) => `${g.tipo === "CORRIMAO" ? "Corrim\xE3o" : "Guarda-corpo"} \xB7 ${ROTULO_DO_MATERIAL_DE_GUARDA_CORPO[g.material]} \xB7 h ${cm(g.alturaMm)} cm`)),
      metros(fechamento.reduce((t, g) => t + comprimentoDoGuardaCorpo(g), 0) / 1e3)
    ]) : "";
    const area = medido?.areaPisoM2 ?? s2.areaMm2 / 1e6;
    const perimetro = medido?.perimetroEixoM ?? s2.perimeterMm / 1e3;
    const nome = nomeDoAmbiente(s2) ?? "Varanda";
    const chave = `varanda:${nome}:${decimal(area)}:${decimal(perimetro)}:${modelo}`;
    const unidade = s2.labelUid ? unidadeDaEtiqueta(model, s2.labelUid)?.numero : void 0;
    somar(
      chave,
      () => ({ chave, grupo: "Varandas", tipo: nome, modelo, medidas: `piso ${m2(area)} \xB7 per\xEDmetro ${metros(perimetro)}` }),
      { id: s2.id, levelId: s2.levelId, ambientes: unidade ? [unidade] : [], soma: area },
      m2
    );
  }
  for (const g of model.guardaCorpos ?? []) {
    const espessura = g.espessuraMm ?? ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM;
    const chave = `guarda:${g.modelo ?? ""}:${g.tipo}:${g.material}:${g.alturaMm}:${espessura}:${g.itemCode}:${g.descricao}`;
    const fechados = (espacosDoNivel.get(g.levelId) ?? []).filter((s2) => guardaCorposNoContorno([g], s2).length > 0);
    somar(
      chave,
      () => ({
        chave,
        grupo: g.tipo === "CORRIMAO" ? "Corrim\xE3os" : "Guarda-corpos",
        // Com modelo do cadastro (0.117.0) o Tipo é o nome dele, como a esquadria; o material vai para o Modelo.
        tipo: g.modelo || ROTULO_DO_MATERIAL_DE_GUARDA_CORPO[g.material],
        modelo: juntar([g.modelo ? ROTULO_DO_MATERIAL_DE_GUARDA_CORPO[g.material] : null, g.itemCode, g.descricao]),
        medidas: `h ${cm(g.alturaMm)} cm \xB7 esp. ${cm(espessura)} cm`
      }),
      { id: g.id, levelId: g.levelId, ambientes: fechados.flatMap(nomesEm), soma: comprimentoDoGuardaCorpo(g) / 1e3 },
      metros
    );
  }
  const escada = new Map((model.stairs ?? []).map((e) => [e.id, e]));
  for (const e of quant.escadas) {
    const rampa = e.tipo === "RAMPA";
    const medidas = rampa ? `largura ${cm(e.larguraM * 1e3)} cm \xB7 inclina\xE7\xE3o ${e.inclinacaoPct.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%` : `largura ${cm(e.larguraM * 1e3)} cm \xB7 ${e.degraus} degraus \xB7 espelho ${cm(e.espelhoM * 1e3)} cm \xB7 piso ${cm(e.pisoM * 1e3)} cm`;
    const modelo = escada.get(e.escadaId)?.modelo ?? "";
    const chave = `escada:${modelo}:${e.tipo}:${medidas}`;
    somar(
      chave,
      () => ({ chave, grupo: "Escadas e rampas", tipo: modelo || (rampa ? "Rampa" : "Escada"), modelo: modelo ? rampa ? "Rampa" : "Escada" : "", medidas }),
      { id: e.escadaId, levelId: escada.get(e.escadaId)?.levelId, ambientes: [], soma: e.comprimentoInclinadoM },
      metros
    );
  }
  for (const c of model.componentes ?? []) {
    if (ehConjunto(c.tipoId) || faseDe(c) !== "NOVO") continue;
    const rotulo = c.rotulo?.trim() || "";
    const doTipo = CATALOGO_DE_COMPONENTES[c.tipoId]?.rotulo ?? c.tipoId;
    const chave = `componente:${c.modelo ?? ""}:${c.tipoId}:${c.larguraMm}:${c.profundidadeMm}:${c.alturaMm}:${rotulo}`;
    somar(
      chave,
      () => ({
        chave,
        grupo: "M\xF3veis, lou\xE7as e equipamentos",
        tipo: c.modelo || doTipo,
        modelo: juntar(c.modelo ? [doTipo, rotulo] : [ROTULO_DA_FAMILIA_DE_COMPONENTE[c.familia], rotulo]),
        medidas: `${cm(c.larguraMm)} \xD7 ${cm(c.profundidadeMm)} \xD7 ${cm(c.alturaMm)} cm`
      }),
      { id: c.id, levelId: c.levelId, ambientes: nomesEm(ambienteEm(c.levelId, c.at)) },
      null
    );
  }
  for (const v of model.vagas ?? []) {
    const chave = `vaga:${v.modelo ?? ""}:${v.tipo}:${v.larguraMm}:${v.comprimentoMm}`;
    somar(
      chave,
      () => ({ chave, grupo: "Vagas", tipo: v.modelo || ROTULO_DO_TIPO_DE_VAGA[v.tipo], modelo: v.modelo ? ROTULO_DO_TIPO_DE_VAGA[v.tipo] : "", medidas: `${cm(v.larguraMm)} \xD7 ${cm(v.comprimentoMm)} cm` }),
      { id: v.id, levelId: v.levelId, ambientes: nomesEm(ambienteEm(v.levelId, v.at)), soma: v.larguraMm * v.comprimentoMm / 1e6 },
      m2
    );
  }
  for (const mu of model.muros ?? []) {
    const mureta = mu.tipo === "MURETA_COM_GRADE" && mu.alturaDaMuretaMm ? `mureta ${cm(mu.alturaDaMuretaMm)} cm` : null;
    const chave = `muro:${mu.modelo ?? ""}:${mu.tipo}:${mu.alturaMm}:${mu.espessuraMm}:${mu.alturaDaMuretaMm ?? ""}`;
    somar(
      chave,
      () => ({ chave, grupo: "Muros", tipo: mu.modelo || ROTULO_DO_TIPO_DE_MURO[mu.tipo], modelo: mu.modelo ? ROTULO_DO_TIPO_DE_MURO[mu.tipo] : "", medidas: juntar([`h ${cm(mu.alturaMm)} cm`, `esp. ${cm(mu.espessuraMm)} cm`, mureta]) }),
      { id: mu.id, levelId: mu.levelId, ambientes: [], soma: comprimentoDoMuro(mu) / 1e3 },
      metros
    );
    for (const p of mu.portoes) {
      const chaveP = `portao:${p.tipo}:${p.larguraMm}:${mu.alturaMm}`;
      somar(
        chaveP,
        () => ({ chave: chaveP, grupo: "Port\xF5es", tipo: ROTULO_DO_TIPO_DE_PORTAO[p.tipo], modelo: "", medidas: `${cm(p.larguraMm)} \xD7 ${cm(mu.alturaMm)} cm` }),
        { id: mu.id, levelId: mu.levelId, ambientes: [], soma: p.larguraMm * mu.alturaMm / 1e6 },
        m2
      );
    }
  }
  const ordem = (g) => GRUPOS_DO_QUADRO_DE_COMPONENTES.indexOf(g);
  return [...linhas.values()].map(({ linha, ids, soma, formatarTotal, onde }) => ({
    ...linha,
    quantidade: ids.length,
    total: formatarTotal ? formatarTotal(soma) : "\u2014",
    onde: textoDoOnde(model, onde),
    ids
  })).sort((a, b) => ordem(a.grupo) - ordem(b.grupo) || a.tipo.localeCompare(b.tipo, "pt-BR", { numeric: true }) || a.medidas.localeCompare(b.medidas, "pt-BR", { numeric: true }));
}
function guardaCorposNoContorno(guardaCorpos, s2) {
  return guardaCorpos.filter((g) => {
    if (g.levelId !== s2.levelId) return false;
    const folga = (g.espessuraMm ?? ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM) / 2 + 50;
    for (let i = 1; i < g.pontos.length; i++) {
      const meio = { x: (g.pontos[i - 1].x + g.pontos[i].x) / 2, y: (g.pontos[i - 1].y + g.pontos[i].y) / 2 };
      for (let k = 0; k < s2.ring.length; k++) if (distAoSegmento(meio, s2.ring[k], s2.ring[(k + 1) % s2.ring.length]) <= folga) return true;
    }
    return false;
  });
}
function distAoSegmento(p, a, b) {
  const L2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / L2));
  return Math.hypot(p.x - (a.x + (b.x - a.x) * t), p.y - (a.y + (b.y - a.y) * t));
}
export {
  KERNEL_VERSION,
  POLITICA_PADRAO,
  abasDoQuantitativo,
  acabamentosDoAmbiente,
  computeQuantities,
  gerarIfc,
  modelFromCanonicalPayload,
  parseCanonicalPayload,
  quadroDeComponentes,
  snapshotHash,
  unidadeDaEtiqueta
};
