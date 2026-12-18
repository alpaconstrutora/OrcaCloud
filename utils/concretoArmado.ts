/**
 * Fórmulas de concreto armado da NBR 6118, num lugar só — funções puras, em **kN e cm** (fck em MPa).
 *
 * Nasceu na auditoria de 18/12/2026 (`docs/planos/2026-12-17-pre-dimensionamento-estrutural.md`): as mesmas contas
 * estavam copiadas em quatro funções de `structuralMath.ts`, e o mesmo erro com elas. Cada função cita o item da norma;
 * os testes (`__tests__/concretoArmado.test.ts`) conferem contra exemplos resolvidos publicados.
 *
 * Vale para concretos até C50 (grupo I) e aço CA-50.
 */

/** A edição conferida. PENDÊNCIA: passar a 2023 quando o texto chegar — ver "Pendências" no plano. */
export const EDICAO_NBR_6118 = '2014'
export const NBR_6118 = `NBR 6118:${EDICAO_NBR_6118}`

const GAMA_C = 1.4
/** Aço CA-50: tensão de escoamento de cálculo e módulo de elasticidade, kN/cm². */
export const FYD = 50 / 1.15
const ES = 21000
/** Limite de ductilidade da linha neutra (14.6.4.3 a). */
export const X_SOBRE_D_MAX = 0.45
/** 17.3.5.3.2: 8 % já contando a emenda por traspasse — fora dela, metade. */
export const TAXA_MAXIMA_DO_PILAR = 0.04
/** 13.2.3: menor lado sem majoração, menor lado possível e área mínima do pilar. */
export const LADO_MINIMO_PILAR_CM = 19
export const LADO_MINIMO_ABSOLUTO_PILAR_CM = 14
export const AREA_MINIMA_PILAR_CM2 = 360

/** Resistência de cálculo do concreto, kN/cm². */
export const fcd = (fckMpa: number) => fckMpa / GAMA_C / 10
/** Resistência média à tração (8.2.5), kN/cm². */
export const fctm = (fckMpa: number) => (0.3 * fckMpa ** (2 / 3)) / 10
/** Resistência de cálculo à tração, fctk,inf/γc (8.2.5), kN/cm². */
export const fctd = (fckMpa: number) => (0.7 * fctm(fckMpa)) / GAMA_C

/** Módulo secante Ecs = αi·αE·5600·√fck (8.2.8), kN/cm². αE = 1,0 é granito e gnaisse. */
export function moduloSecanteKnCm2(fckMpa: number, alfaE = 1): number {
  const alfaI = Math.min(1, 0.8 + (0.2 * fckMpa) / 80)
  return (alfaI * alfaE * 5600 * Math.sqrt(fckMpa)) / 10
}

// ── Flexão simples ──────────────────────────────────────────────

const TAXA_MINIMA: readonly (readonly [number, number])[] = [
  [30, 0.0015], [35, 0.00164], [40, 0.00179], [45, 0.00194], [50, 0.00208],
]

/** Taxa mínima de flexão da Tabela 17.3 (seção retangular); entre classes, interpola. */
export function taxaMinimaDeFlexao(fckMpa: number): number {
  if (fckMpa <= 30) return 0.0015
  for (let i = 1; i < TAXA_MINIMA.length; i++) {
    const [f0, r0] = TAXA_MINIMA[i - 1]
    const [f1, r1] = TAXA_MINIMA[i]
    if (fckMpa <= f1) return r0 + ((r1 - r0) * (fckMpa - f0)) / (f1 - f0)
  }
  return TAXA_MINIMA[TAXA_MINIMA.length - 1][1]
}

/**
 * Armadura simples de seção retangular (17.2.2, diagrama retangular de 0,8x com 0,85·fcd). `null` = o concreto não
 * equilibra o momento. Quem chama decide o que fazer com x/d acima de `X_SOBRE_D_MAX`.
 */
export function flexaoSimples(p: { bCm: number; dCm: number; mdKnCm: number; fckMpa: number }): { xCm: number; xSobreD: number; asCm2: number } | null {
  const { bCm, dCm, mdKnCm, fckMpa } = p
  if (dCm <= 0) return null
  if (mdKnCm <= 0) return { xCm: 0, xSobreD: 0, asCm2: 0 }
  const k = 0.68 * bCm * fcd(fckMpa)
  const delta = dCm * dCm - (1.6 * mdKnCm) / k
  if (delta < 0) return null
  const xCm = (dCm - Math.sqrt(delta)) / 0.8
  return { xCm, xSobreD: xCm / dCm, asCm2: mdKnCm / (FYD * (dCm - 0.4 * xCm)) }
}

// ── Força cortante ──────────────────────────────────────────────

/** Compressão diagonal, modelo I (17.4.2.2 a), kN. */
export const vrd2 = (p: { bCm: number; dCm: number; fckMpa: number }) =>
  0.27 * (1 - p.fckMpa / 250) * fcd(p.fckMpa) * p.bCm * p.dCm

/** Estribo vertical, modelo I (17.4.2.2 b e 17.4.1.1.1): área por cm de viga, cm²/cm. */
export function aswPorCm(p: { bCm: number; dCm: number; fckMpa: number; vdKn: number }): { calculada: number; minima: number; adotada: number } {
  const vc = 0.6 * fctd(p.fckMpa) * p.bCm * p.dCm
  const calculada = Math.max(0, p.vdKn - vc) / (0.9 * p.dCm * FYD)
  const minima = (0.2 * fctm(p.fckMpa) * p.bCm) / 50
  return { calculada, minima, adotada: Math.max(calculada, minima) }
}

/** Espaçamento do estribo de dois ramos, cm inteiros para baixo, com o máximo de 18.3.3.2. */
export function espacamentoDeEstribo(p: { bCm: number; dCm: number; fckMpa: number; vdKn: number; bitolaMm: number }): { adotadoCm: number; maximoCm: number } {
  const maximo = p.vdKn <= 0.67 * vrd2(p) ? Math.min(30, 0.6 * p.dCm) : Math.min(20, 0.3 * p.dCm)
  const doisRamos = (Math.PI * (p.bitolaMm / 10) ** 2) / 2
  return { adotadoCm: Math.floor(Math.min(maximo, doisRamos / aswPorCm(p).adotada)), maximoCm: Math.floor(maximo) }
}

/** Força cortante que a laje resiste sem estribo, VRd1 (19.4.1), kN. */
export function vrd1(p: { bwCm: number; dCm: number; asCm2: number; fckMpa: number }): number {
  const k = Math.max(1, 1.6 - p.dCm / 100)
  const rho1 = Math.min(0.02, p.asCm2 / (p.bwCm * p.dCm))
  return 0.25 * fctd(p.fckMpa) * k * (1.2 + 40 * rho1) * p.bwCm * p.dCm
}

// ── Flecha ──────────────────────────────────────────────────────

/** Momento de fissuração para deformação (17.3.1). α = 1,5 em seção retangular, 1,2 em T. */
export const momentoDeFissuracao = (p: { alfa: 1.5 | 1.2; fckMpa: number; icCm4: number; ytCm: number }) =>
  (p.alfa * fctm(p.fckMpa) * p.icCm4) / p.ytCm

/** Inércia no estádio II (17.3.2.1.1), armadura simples. Em T, informar `bwCm` e `hfCm`; `bCm` é a mesa. */
export function inerciaFissurada(p: { bCm: number; dCm: number; asCm2: number; ecsKnCm2: number; bwCm?: number; hfCm?: number }): number {
  const { bCm, dCm } = p
  if (dCm <= 0) return 0
  const nAs = (ES / p.ecsKnCm2) * p.asCm2
  // bw/2·x² + (mesaExtra + n·As)·x − (mesaExtra·hf/2 + n·As·d) = 0
  const neutra = (largura: number, areaExtra: number, momentoExtra: number) => {
    const s = areaExtra + nAs
    return (-s + Math.sqrt(s * s + 2 * largura * (momentoExtra + nAs * dCm))) / largura
  }
  const x = neutra(bCm, 0, 0)
  if (p.bwCm === undefined || p.hfCm === undefined || x <= p.hfCm) return (bCm * x ** 3) / 3 + nAs * (dCm - x) ** 2
  const aba = (bCm - p.bwCm) * p.hfCm
  const xT = neutra(p.bwCm, aba, (aba * p.hfCm) / 2)
  return (p.bwCm * xT ** 3) / 3 + (aba * p.hfCm ** 2) / 12 + aba * (xT - p.hfCm / 2) ** 2 + nAs * (dCm - xT) ** 2
}

/** Rigidez equivalente de Branson (17.3.2.1.1), em inércia. Nunca passa da inércia bruta. */
export function inerciaEquivalente(p: { icCm4: number; iiiCm4: number; mrKnCm: number; maKnCm: number }): number {
  if (p.maKnCm <= p.mrKnCm) return p.icCm4
  const r = (p.mrKnCm / p.maKnCm) ** 3
  return Math.min(p.icCm4, r * p.icCm4 + (1 - r) * p.iiiCm4)
}

/** αf da flecha diferida (17.3.2.1.2) sem armadura dupla: ξ(∞) = 2 menos ξ(1 mês) = 0,68. A total é imediata × (1 + αf). */
export const fatorDeFlechaDiferida = () => 2 - 0.68

// ── Laje maciça ─────────────────────────────────────────────────

/**
 * Placa retangular apoiada nos quatro lados, carga uniforme — solução de Navier (14.7.4, análise elástica).
 * `lambda` = vão maior ÷ vão menor (≥ 1). Momentos por metro: m = coeficiente · p · ℓx²; flecha = coeficiente · p · ℓx⁴ ÷ D,
 * com D = E·h³ ÷ [12·(1 − ν²)]. ν = 0,2 é o da norma (8.2.9).
 */
export function coeficientesDePlacaApoiada(lambda: number, poisson = 0.2): { mx: number; my: number; flecha: number } {
  let mx = 0
  let my = 0
  let flecha = 0
  for (let m = 1; m <= 59; m += 2) {
    for (let n = 1; n <= 59; n += 2) {
      const a = m * m
      const b = (n * n) / (lambda * lambda)
      const sinal = ((m + n) / 2 - 1) % 2 === 0 ? 1 : -1
      const w = sinal / (m * n * (a + b) ** 2)
      flecha += w
      mx += w * (a + poisson * b)
      my += w * (b + poisson * a)
    }
  }
  return { mx: (16 * mx) / Math.PI ** 4, my: (16 * my) / Math.PI ** 4, flecha: (16 * flecha) / Math.PI ** 6 }
}

// ── Pilar ───────────────────────────────────────────────────────

/** γn de 13.2.3 (Tabela 13.1): majora os esforços do pilar com lado entre 14 e 19 cm. */
export const gamaNDoPilar = (menorLadoCm: number) => Math.max(1, 1.95 - 0.05 * menorLadoCm)

/**
 * Momento total numa direção, pilar biapoiado só com o momento mínimo: 1ª ordem mínima (11.3.3.4.3) mais 2ª ordem pela
 * curvatura aproximada (15.8.3.3.2), dispensada com λ < 35 (15.8.2, e₁ = 0 e αb = 1). Vale até λ = 90.
 * `ladoCm` é o lado na direção do momento.
 */
export function momentosDoPilar(p: { ladoCm: number; outroLadoCm: number; leCm: number; fckMpa: number; ndKn: number }): {
  lambda: number; e1Cm: number; e2Cm: number; mdTotKnCm: number
} {
  const h = p.ladoCm
  const lambda = (p.leCm * Math.sqrt(12)) / h
  const e1Cm = 1.5 + 0.03 * h
  let e2Cm = 0
  if (lambda >= 35) {
    const nu = p.ndKn / (h * p.outroLadoCm * fcd(p.fckMpa))
    e2Cm = ((p.leCm ** 2 / 10) * 0.005) / (h * Math.max(1, nu + 0.5))
  }
  return { lambda, e1Cm, e2Cm, mdTotKnCm: p.ndKn * (e1Cm + e2Cm) }
}

interface SecaoDePilar {
  /** Lado na direção do momento. */
  ladoCm: number
  outroLadoCm: number
  /** Distância da face ao centro da barra. */
  dLinhaCm: number
  fckMpa: number
  /** Camadas de barras ao longo de `ladoCm`, com aço igual em cada uma (≥ 2). */
  camadas: number
}

/**
 * Diagrama parábola-retângulo (8.2.10.1) com tensão de pico 1 e largura 1: área e momento em torno da linha neutra.
 * Não é o retângulo de 0,8x: com a seção quase toda comprimida — o caso do pilar — o retângulo dá momento a mais.
 */
function concretoComprimido(curvatura: number, x: number, h: number): { area: number; momentoNaNeutra: number } {
  const pico = 0.002
  const area = (e: number) => (e <= pico ? e ** 2 / pico - e ** 3 / (3 * pico ** 2) : (2 * pico) / 3 + e - pico)
  const momento = (e: number) =>
    e <= pico ? (2 * e ** 3) / (3 * pico) - e ** 4 / (4 * pico ** 2) : (5 * pico ** 2) / 12 + (e ** 2 - pico ** 2) / 2
  const topo = curvatura * x
  const base = curvatura * Math.max(0, x - h)
  return { area: (area(topo) - area(base)) / curvatura, momentoNaNeutra: (momento(topo) - momento(base)) / curvatura ** 2 }
}

/** Esforços resistentes com a linha neutra a `x` da face mais comprimida (domínios de 17.2.2). */
function esforcosResistentes(s: SecaoDePilar, asCm2: number, x: number): { n: number; m: number } {
  const h = s.ladoCm
  const d = h - s.dLinhaCm
  // Curvatura por domínio: aço a 10 ‰, concreto a 3,5 ‰ na face, ou 2 ‰ a 3h/7 com a seção toda comprimida.
  const curvatura = x <= (3.5 / 13.5) * d ? 0.01 / (d - x) : x <= h ? 0.0035 / x : 0.002 / (x - (3 * h) / 7)
  const c = concretoComprimido(curvatura, x, h)
  const fc = 0.85 * fcd(s.fckMpa) * s.outroLadoCm
  let n = fc * c.area
  let m = fc * (c.area * (h / 2 - x) + c.momentoNaNeutra)
  for (let i = 0; i < s.camadas; i++) {
    const yi = s.dLinhaCm + ((h - 2 * s.dLinhaCm) * i) / (s.camadas - 1)
    const tensao = Math.max(-FYD, Math.min(FYD, ES * curvatura * (x - yi)))
    const forca = (asCm2 / s.camadas) * tensao
    n += forca
    m += forca * (h / 2 - yi)
  }
  return { n, m }
}

/** Momento resistente (kN·cm) com a normal `ndKn` atuando. `null` = a seção não resiste nem à normal. */
export function momentoResistenteComNormal(p: SecaoDePilar & { asCm2: number; ndKn: number }): number | null {
  let baixo = 1e-6
  let alto = p.ladoCm * 1000
  if (esforcosResistentes(p, p.asCm2, alto).n < p.ndKn) return null
  for (let i = 0; i < 100; i++) {
    const meio = (baixo + alto) / 2
    if (esforcosResistentes(p, p.asCm2, meio).n < p.ndKn) baixo = meio
    else alto = meio
  }
  return Math.max(0, esforcosResistentes(p, p.asCm2, alto).m)
}

/**
 * Armadura total do pilar retangular à flexão composta normal (17.2.2), cm². `null` = não passa nem com a taxa máxima.
 * Não aplica o mínimo (17.3.5.3.1) — isso é de quem chama, que conhece a pior das duas direções.
 */
export function armaduraPilarRetangular(p: SecaoDePilar & { ndKn: number; mdKnCm: number }): number | null {
  const passa = (asCm2: number) => {
    const m = momentoResistenteComNormal({ ...p, asCm2 })
    return m !== null && m >= p.mdKnCm
  }
  if (p.ladoCm <= 2 * p.dLinhaCm) return null
  if (passa(0)) return 0
  let baixo = 0
  let alto = TAXA_MAXIMA_DO_PILAR * p.ladoCm * p.outroLadoCm
  if (!passa(alto)) return null
  for (let i = 0; i < 50; i++) {
    const meio = (baixo + alto) / 2
    if (passa(meio)) alto = meio
    else baixo = meio
  }
  return alto
}
