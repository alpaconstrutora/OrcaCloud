// ============================================================
// Dimensionamento das peças do módulo Ferragem Armada — NBR 6118.
// As fórmulas moram em `concretoArmado.ts`; aqui ficam os dados de entrada, os diagnósticos e a armadura sugerida.
// ============================================================

import {
  AREA_MINIMA_PILAR_CM2,
  FYD,
  LADO_MINIMO_ABSOLUTO_PILAR_CM,
  TAXA_MAXIMA_DO_PILAR,
  X_SOBRE_D_MAX,
  armaduraPilarRetangular,
  coeficientesDePlacaApoiada,
  espacamentoDeEstribo,
  fatorDeFlechaDiferida,
  fcd,
  flexaoSimples,
  gamaNDoPilar,
  inerciaEquivalente,
  inerciaFissurada,
  moduloSecanteKnCm2,
  momentoDeFissuracao,
  momentosDoPilar,
  taxaMinimaDeFlexao,
  vrd1,
  vrd2,
} from './concretoArmado'

type Status = 'OK' | 'ATENCAO' | 'REPROVADO'

const areaDaBarraCm2 = (bitolaMm: number) => (Math.PI * (bitolaMm / 10) ** 2) / 4

function statusGeral(diagnosticos: DiagnosticItem[]): Status {
  if (diagnosticos.some(d => d.status === 'REPROVADO')) return 'REPROVADO'
  return diagnosticos.some(d => d.status === 'ATENCAO') ? 'ATENCAO' : 'OK'
}

/** Flexão de uma seção retangular com o juízo da linha neutra (14.6.4.3). `xSobreDMax` desce quando há redistribuição. */
function verificarFlexao(p: { bCm: number; dCm: number; mdKnCm: number; fckMpa: number; xSobreDMax?: number }): { asCm2: number; xCm: number; status: Status; msg: string } {
  const limite = p.xSobreDMax ?? X_SOBRE_D_MAX
  const f = flexaoSimples(p)
  if (!f) return { asCm2: 0, xCm: 0, status: 'REPROVADO', msg: 'Seção subdimensionada. Aumente a largura (b) ou a altura (h).' }
  if (f.xSobreD > limite) {
    return { asCm2: 0, xCm: f.xCm, status: 'REPROVADO', msg: `A linha neutra (x/d = ${f.xSobreD.toFixed(2)}) excedeu o limite de ductilidade (${limite.toFixed(2)}). Aumente a seção de concreto.` }
  }
  if (f.xSobreD > 0.35) return { asCm2: f.asCm2, xCm: f.xCm, status: 'ATENCAO', msg: `Linha neutra (x/d = ${f.xSobreD.toFixed(2)}) próxima do limite de ductilidade.` }
  return { asCm2: f.asCm2, xCm: f.xCm, status: 'OK', msg: 'Seção de concreto adequada à flexão.' }
}

/** Compressão diagonal e estribo vertical (17.4.2.2). */
function verificarCortante(p: { bCm: number; dCm: number; fckMpa: number; vdKn: number; bitolaMm: number }): { diagnostico: DiagnosticItem; espacamentoCm: number } {
  const passa = p.vdKn <= vrd2(p)
  const e = espacamentoDeEstribo(p)
  return {
    espacamentoCm: e.adotadoCm,
    diagnostico: {
      criterio: 'Resistência ao cisalhamento (ELU)',
      status: passa ? 'OK' : 'REPROVADO',
      valorCalculado: passa ? `Estribos de c/${e.adotadoCm} cm` : 'Esmagamento',
      valorLimite: `Máx: c/${e.maximoCm} cm`,
      referenciaNormativa: 'Art. 17.4.2.2',
      mensagem: passa
        ? 'Seção de concreto resistente à compressão diagonal.'
        : 'Esmagamento da biela de compressão. Aumente a largura da viga ou a classe do concreto.',
    },
  }
}

/**
 * Inércia equivalente da seção fissurada em serviço (17.3.2.1.1). O momento é o TOTAL em serviço, não só o quase
 * permanente — as entradas do módulo não separam a carga variável —, então a flecha sai a favor da segurança.
 */
function inerciaEmServico(p: { bCm: number; hCm: number; dCm: number; asCm2: number; fckMpa: number; maKnCm: number }): number {
  const icCm4 = (p.bCm * p.hCm ** 3) / 12
  return inerciaEquivalente({
    icCm4,
    iiiCm4: inerciaFissurada({ bCm: p.bCm, dCm: p.dCm, asCm2: p.asCm2, ecsKnCm2: moduloSecanteKnCm2(p.fckMpa) }),
    mrKnCm: momentoDeFissuracao({ alfa: 1.5, fckMpa: p.fckMpa, icCm4, ytCm: p.hCm / 2 }),
    maKnCm: p.maKnCm,
  })
}

export interface DiagnosticItem {
  criterio: string
  status: 'OK' | 'ATENCAO' | 'REPROVADO'
  valorCalculado: string
  valorLimite: string
  referenciaNormativa: string
  mensagem: string
}

export interface DimensionResult {
  status: 'OK' | 'ATENCAO' | 'REPROVADO'
  diagnosticos: DiagnosticItem[]
  armaduraSugerida: Record<string, any>
  detalhesTecnicos: Record<string, any>
}

/**
 * Retorna o cobrimento nominal c_nom em cm com base na CAA (Classe de Agressividade Ambiental)
 * Conforme a Tabela 7.2 da NBR 6118 (Δc = 10 mm). Em contato com o solo, 5 mm a mais que a tabela.
 */
export function getCobrimentoNominalCm(caa: 'I' | 'II' | 'III' | 'IV', tipoElemento: 'viga' | 'pilar' | 'laje' | 'sapata'): number {
  if (tipoElemento === 'viga' || tipoElemento === 'pilar') {
    switch (caa) {
      case 'I': return 2.5
      case 'II': return 3.0
      case 'III': return 4.0
      case 'IV': return 5.0
    }
  } else if (tipoElemento === 'laje') {
    switch (caa) {
      case 'I': return 2.0
      case 'II': return 2.5
      case 'III': return 3.5
      case 'IV': return 4.5
    }
  } else {
    // Sapata / Fundações (cobrimento mínimo em contato com o solo é de 30mm a 40mm)
    switch (caa) {
      case 'I': return 3.0
      case 'II': return 3.5
      case 'III': return 4.5
      case 'IV': return 5.5
    }
  }
}

/**
 * Dimensionamento de Viga Retangular Biapoiada (ELU flexão, ELU cisalhamento e ELS flecha). Não verifica abertura de fissura.
 */
export function dimensionarViga(params: {
  bCm: number
  hCm: number
  comprimentoVaoM: number
  fckMpa: number
  caa: 'I' | 'II' | 'III' | 'IV'
  mkKnm: number
  vkKn: number
  bitolaLongitudinalMm: number
  bitolaEstriboMm: number
}): DimensionResult {
  const { bCm, hCm, comprimentoVaoM, fckMpa, caa, mkKnm, vkKn, bitolaLongitudinalMm, bitolaEstriboMm } = params
  const diagnosticos: DiagnosticItem[] = []

  // 1. Durabilidade e Coeficientes
  const cNomCm = getCobrimentoNominalCm(caa, 'viga')

  // Altura útil d (estimativa)
  const dCm = hCm - cNomCm - (bitolaEstriboMm / 10) - (bitolaLongitudinalMm / 20)
  
  diagnosticos.push({
    criterio: 'Cobrimento nominal',
    status: 'OK',
    valorCalculado: `${cNomCm * 10} mm`,
    valorLimite: `${cNomCm * 10} mm`,
    referenciaNormativa: 'Art. 7.2',
    mensagem: `Cobrimento adequado para CAA ${caa}.`
  })

  // 2. ELU - Flexão Simples (Equação de 2º Grau para x)
  const flexao = verificarFlexao({ bCm, dCm, mdKnCm: 1.4 * mkKnm * 100, fckMpa })
  const asMin = taxaMinimaDeFlexao(fckMpa) * bCm * hCm
  const asFinal = Math.max(flexao.asCm2, asMin)

  diagnosticos.push({
    criterio: 'Resistência à flexão (ELU)',
    status: flexao.status,
    valorCalculado: flexao.status === 'REPROVADO' ? 'Ruptura' : `${asFinal.toFixed(2)} cm²`,
    valorLimite: `Mín: ${asMin.toFixed(2)} cm²`,
    referenciaNormativa: 'Art. 17.2 / 14.6.4.3',
    mensagem: flexao.msg
  })

  // Barras longitudinal sugerida
  const numBarras = flexao.status === 'REPROVADO' ? 0 : Math.max(2, Math.ceil(asFinal / areaDaBarraCm2(bitolaLongitudinalMm)))

  // 3. ELU - Cisalhamento
  const cortante = verificarCortante({ bCm, dCm, fckMpa, vdKn: 1.4 * vkKn, bitolaMm: bitolaEstriboMm })
  diagnosticos.push(cortante.diagnostico)

  // 4. ELS - Flecha
  // Carga fictícia em kN/cm de serviço (Mk correspondente à viga biapoiada)
  // Mk = q * L² / 8 -> q = 8 * Mk / L²
  const qServicoKnm = (8 * mkKnm) / Math.pow(comprimentoVaoM, 2)
  const qServicoKncm = qServicoKnm / 100 // kN/cm
  const vaoCm = comprimentoVaoM * 100

  const ieq = inerciaEmServico({ bCm, hCm, dCm, asCm2: asFinal, fckMpa, maKnCm: mkKnm * 100 })
  const flechaImediata = (5 * qServicoKncm * Math.pow(vaoCm, 4)) / (384 * moduloSecanteKnCm2(fckMpa) * ieq)
  const flechaLongaDuracao = flechaImediata * (1 + fatorDeFlechaDiferida())

  const flechaLimite = vaoCm / 250 // NBR limite de conforto
  const flechaStatus = flechaLongaDuracao <= flechaLimite ? 'OK' : 'REPROVADO'

  diagnosticos.push({
    criterio: 'Deformação excessiva (ELS)',
    status: flechaStatus,
    valorCalculado: `${flechaLongaDuracao.toFixed(2)} cm`,
    valorLimite: `${flechaLimite.toFixed(2)} cm (L/250)`,
    referenciaNormativa: 'Tabela 13.3',
    mensagem: flechaStatus === 'OK' ? 'Flecha dentro dos limites normativos.' : 'Flecha excessiva! Aumente a altura (h) da viga.'
  })

  // Volume de concreto
  const volumeConcretoM3 = (bCm / 100) * (hCm / 100) * comprimentoVaoM
  const pesoAcoKg = asFinal * 100 * 0.00785 * comprimentoVaoM // Estimativa simplificada

  return {
    status: statusGeral(diagnosticos),
    diagnosticos,
    armaduraSugerida: {
      longitudinal: {
        bitolaMm: bitolaLongitudinalMm,
        quantidade: numBarras,
        areaCalculadaCm2: asFinal
      },
      transversal: {
        bitolaMm: bitolaEstriboMm,
        espaçamentoCm: cortante.espacamentoCm
      }
    },
    detalhesTecnicos: {
      cobrimentoNominalCm: cNomCm,
      alturaUtilCm: dCm,
      flechaImediataCm: flechaImediata,
      flechaLongaDuracaoCm: flechaLongaDuracao,
      volumeConcretoM3,
      pesoAcoKg,
      areaFormaM2: (bCm + 2 * hCm) / 100 * comprimentoVaoM
    }
  }
}

/**
 * Pilar retangular biapoiado com carga centrada: momento mínimo e 2ª ordem nas duas direções, por interação normal × momento
 */
export function dimensionarPilar(params: {
  bCm: number
  hCm: number
  comprimentoLivreM: number
  fckMpa: number
  caa: 'I' | 'II' | 'III' | 'IV'
  nkKn: number
  bitolaLongitudinalMm: number
}): DimensionResult {
  const { bCm, hCm, comprimentoLivreM, fckMpa, caa, nkKn, bitolaLongitudinalMm } = params
  const diagnosticos: DiagnosticItem[] = []

  const cNomCm = getCobrimentoNominalCm(caa, 'pilar')
  const ac = bCm * hCm // área da seção em cm²
  const menorLado = Math.min(bCm, hCm)
  const maiorLado = Math.max(bCm, hCm)
  const gamaN = gamaNDoPilar(menorLado)
  const nd = gamaN * 1.4 * nkKn // normal de cálculo (kN)
  const naLargura = momentosDoPilar({ ladoCm: menorLado, outroLadoCm: maiorLado, leCm: comprimentoLivreM * 100, fckMpa, ndKn: nd })
  const noComprimento = momentosDoPilar({ ladoCm: maiorLado, outroLadoCm: menorLado, leCm: comprimentoLivreM * 100, fckMpa, ndKn: nd })
  const lambda = naLargura.lambda

  let secaoStatus: Status = 'OK'
  let secaoMsg = 'Seção dentro das dimensões mínimas.'
  if (menorLado < LADO_MINIMO_ABSOLUTO_PILAR_CM || ac < AREA_MINIMA_PILAR_CM2) {
    secaoStatus = 'REPROVADO'
    secaoMsg = `Pilar com lado menor que ${LADO_MINIMO_ABSOLUTO_PILAR_CM} cm ou área menor que ${AREA_MINIMA_PILAR_CM2} cm² não é permitido.`
  } else if (gamaN > 1) {
    secaoStatus = 'ATENCAO'
    secaoMsg = `Lado menor que 19 cm: os esforços foram majorados por γn = ${gamaN.toFixed(2)}.`
  } else if (maiorLado > 5 * menorLado) {
    secaoStatus = 'ATENCAO'
    secaoMsg = 'Lado maior acima de 5 vezes o menor: é pilar-parede, e os efeitos localizados de 2ª ordem (15.9) não estão verificados aqui.'
  }
  diagnosticos.push({
    criterio: 'Dimensões mínimas da seção',
    status: secaoStatus,
    valorCalculado: `${menorLado} × ${maiorLado} cm (${ac.toFixed(0)} cm²)`,
    valorLimite: `≥ 19 cm e ≥ ${AREA_MINIMA_PILAR_CM2} cm²`,
    referenciaNormativa: 'Art. 13.2.3',
    mensagem: secaoMsg
  })

  // 1. Esbeltez e Classificação
  let esbeltezStatus: 'OK' | 'ATENCAO' | 'REPROVADO' = 'OK'
  let esbeltezMsg = 'Pilar curto (efeitos de 2ª ordem locais desprezíveis).'

  if (lambda > 90) {
    esbeltezStatus = 'REPROVADO'
    esbeltezMsg = `Esbeltez crítica (λ = ${lambda.toFixed(1)} > 90). Acima de 90 o método usado não vale (15.8.3.3.2). Aumente as dimensões.`
  } else if (lambda >= 35) {
    esbeltezStatus = 'ATENCAO'
    esbeltezMsg = `Pilar esbelto (35 ≤ λ ≤ 90). Efeitos de 2ª ordem calculados pelo método do pilar-padrão.`
  }

  diagnosticos.push({
    criterio: 'Esbeltez estrutural',
    status: esbeltezStatus,
    valorCalculado: `λ = ${lambda.toFixed(1)}`,
    valorLimite: 'λ ≤ 90',
    referenciaNormativa: 'Art. 15.8.2',
    mensagem: esbeltezMsg
  })

  // 2. Armadura — a pior das duas direções
  const bitolaEstriboMm = bitolaLongitudinalMm > 20 ? 6.3 : 5.0 // ≥ 5 mm e ≥ Ø/4 (18.4.3)
  const dPrime = cNomCm + (bitolaEstriboMm / 10) + (bitolaLongitudinalMm / 20)
  // Barras nas duas faces maiores, a no máximo 2b ou 40 cm uma da outra (18.4.2.2)
  const barrasPorFace = Math.max(2, Math.ceil((maiorLado - 2 * dPrime) / Math.min(40, 2 * menorLado)) + 1)
  const asMin = Math.max((0.15 * nd) / FYD, 0.004 * ac)
  const asDaDirecao = (lado: number, outro: number, camadas: number, mdKnCm: number) =>
    armaduraPilarRetangular({ ladoCm: lado, outroLadoCm: outro, dLinhaCm: dPrime, fckMpa, camadas, ndKn: nd, mdKnCm })
  const asLargura = asDaDirecao(menorLado, maiorLado, 2, naLargura.mdTotKnCm)
  const asComprimento = asDaDirecao(maiorLado, menorLado, barrasPorFace, noComprimento.mdTotKnCm)
  const cabe = asLargura !== null && asComprimento !== null && asMin <= TAXA_MAXIMA_DO_PILAR * ac

  let resistenciaStatus: Status = 'OK'
  let resistenciaMsg = 'Seção de concreto e armadura adequadas para flexo-compressão.'
  if (secaoStatus === 'REPROVADO') {
    resistenciaStatus = 'REPROVADO'
    resistenciaMsg = 'Seção abaixo do mínimo da norma. Aumente a seção do pilar.'
  } else if (esbeltezStatus === 'REPROVADO') {
    resistenciaStatus = 'REPROVADO'
    resistenciaMsg = 'Cálculo inviabilizado pela esbeltez excessiva.'
  } else if (!cabe) {
    resistenciaStatus = 'REPROVADO'
    resistenciaMsg = 'Não passa nem com 4 % de aço (8 % na emenda por traspasse). Aumente a seção do pilar.'
  }
  const asFinal = resistenciaStatus === 'REPROVADO' ? 0 : Math.max(asLargura ?? 0, asComprimento ?? 0, asMin)

  diagnosticos.push({
    criterio: 'Resistência à flexo-compressão (ELU)',
    status: resistenciaStatus,
    valorCalculado: resistenciaStatus === 'REPROVADO' ? 'Inviável' : `${asFinal.toFixed(2)} cm²`,
    valorLimite: `Mín: ${asMin.toFixed(2)} cm² · Máx: ${(TAXA_MAXIMA_DO_PILAR * ac).toFixed(2)} cm²`,
    referenciaNormativa: 'Art. 17.2 / 17.3.5.3',
    mensagem: resistenciaMsg
  })

  const areaBarra = areaDaBarraCm2(bitolaLongitudinalMm)
  const numBarras = resistenciaStatus === 'REPROVADO' ? 0 : Math.max(2 * barrasPorFace, 2 * Math.ceil(asFinal / areaBarra / 2))

  // Estribos do pilar (conforme Art. 18.4.3)
  const espaçamentoEstribo = Math.min(20, menorLado, Math.floor(12 * (bitolaLongitudinalMm / 10)))

  const volumeConcretoM3 = (ac / 10000) * comprimentoLivreM
  const pesoAcoKg = numBarras * areaBarra * 100 * 0.00785 * comprimentoLivreM

  return {
    status: statusGeral(diagnosticos),
    diagnosticos,
    armaduraSugerida: {
      longitudinal: {
        bitolaMm: bitolaLongitudinalMm,
        quantidade: numBarras,
        areaCalculadaCm2: asFinal
      },
      transversal: {
        bitolaMm: bitolaEstriboMm,
        espaçamentoCm: espaçamentoEstribo
      }
    },
    detalhesTecnicos: {
      cobrimentoNominalCm: cNomCm,
      taxaArmadura: (asFinal / ac * 100),
      volumeConcretoM3,
      pesoAcoKg,
      areaFormaM2: (2 * bCm + 2 * hCm) / 100 * comprimentoLivreM,
      esforcos: {
        lambda,
        e1Cm: naLargura.e1Cm,
        e2Cm: naLargura.e2Cm,
        eTotCm: naLargura.e1Cm + naLargura.e2Cm,
        mSdTotKnm: naLargura.mdTotKnCm / 100
      }
    }
  }
}

/**
 * Laje maciça retangular apoiada nos quatro lados: momentos pela teoria das placas (acima de 2:1, armada em uma direção)
 */
export function dimensionarLaje(params: {
  lxM: number
  lyM: number
  hCm: number
  fckMpa: number
  caa: 'I' | 'II' | 'III' | 'IV'
  cargaRevestimentoKnm2: number
  cargaVariavelKnm2: number
}): DimensionResult {
  const { lxM, lyM, hCm, fckMpa, caa, cargaRevestimentoKnm2, cargaVariavelKnm2 } = params
  const diagnosticos: DiagnosticItem[] = []

  const cNomCm = getCobrimentoNominalCm(caa, 'laje')

  // 1. Espessura mínima
  diagnosticos.push({
    criterio: 'Espessura mínima',
    status: hCm < 7 ? 'REPROVADO' : hCm < 8 ? 'ATENCAO' : 'OK',
    valorCalculado: `${hCm} cm`,
    valorLimite: 'Mín: 8 cm em piso, 7 cm em cobertura',
    referenciaNormativa: 'Art. 13.2.4.1',
    mensagem: hCm < 7
      ? 'Espessura abaixo do mínimo da norma.'
      : hCm < 8 ? 'Espessura permitida só em laje de cobertura.' : 'Espessura dentro do mínimo. Com veículos o mínimo é 10 cm (até 30 kN) ou 12 cm.'
  })

  // 2. Cargas
  const pesoProprio = (hCm / 100) * 25 // kN/m²
  const cargaTotalServico = pesoProprio + cargaRevestimentoKnm2 + cargaVariavelKnm2

  // 3. Momentos por metro de laje, no vão menor e no maior
  const vaoMenorM = Math.min(lxM, lyM)
  const lambda = Math.max(lxM, lyM) / vaoMenorM
  const umaDirecao = !(lambda <= 2) // vão zerado na digitação também cai aqui
  const placa = umaDirecao ? { mx: 1 / 8, my: 0, flecha: 5 / 384 } : coeficientesDePlacaApoiada(lambda)
  const mServicoXKnCm = placa.mx * cargaTotalServico * vaoMenorM ** 2 * 100
  const mServicoYKnCm = placa.my * cargaTotalServico * vaoMenorM ** 2 * 100

  const bitolaLajeMm = 8.0
  const dX = hCm - cNomCm - bitolaLajeMm / 20
  const dY = dX - bitolaLajeMm / 10
  const flexaoX = verificarFlexao({ bCm: 100, dCm: dX, mdKnCm: 1.4 * mServicoXKnCm, fckMpa })
  const flexaoY = verificarFlexao({ bCm: 100, dCm: dY, mdKnCm: 1.4 * mServicoYKnCm, fckMpa })
  const pior = flexaoX.status === 'REPROVADO' || flexaoY.status !== 'REPROVADO' ? flexaoX : flexaoY

  const asMin = taxaMinimaDeFlexao(fckMpa) * 100 * hCm
  // A malha sugerida é a mesma nas duas direções: vale a maior.
  const asFinal = Math.max(flexaoX.asCm2, flexaoY.asCm2, asMin)

  diagnosticos.push({
    criterio: 'Resistência à flexão (ELU)',
    status: pior.status,
    valorCalculado: pior.status === 'REPROVADO' ? 'Inviável' : `${asFinal.toFixed(2)} cm²/m`,
    valorLimite: `Mín: ${asMin.toFixed(2)} cm²/m`,
    referenciaNormativa: 'Art. 14.7 / 19.3.3.2',
    mensagem: pior.status === 'OK' ? 'Armadura calculada atende às cargas de projeto.' : pior.msg
  })

  // 4. Flecha no meio do vão, com a rigidez da faixa de 1 m (a placa rende 1 − ν² menos que a viga)
  const ieq = inerciaEmServico({ bCm: 100, hCm, dCm: dX, asCm2: asFinal, fckMpa, maKnCm: mServicoXKnCm })
  const vaoCm = vaoMenorM * 100
  const cargaKnCm = cargaTotalServico / 100 // kN/cm na faixa de 1 m
  const flecha =
    ((placa.flecha * cargaKnCm * vaoCm ** 4 * (umaDirecao ? 1 : 0.96)) / (moduloSecanteKnCm2(fckMpa) * ieq)) * (1 + fatorDeFlechaDiferida())
  const flechaLimite = vaoCm / 250
  diagnosticos.push({
    criterio: 'Deformação excessiva (ELS)',
    status: flecha <= flechaLimite ? 'OK' : 'REPROVADO',
    valorCalculado: `${flecha.toFixed(2)} cm`,
    valorLimite: `${flechaLimite.toFixed(2)} cm (L/250)`,
    referenciaNormativa: 'Tabela 13.3',
    mensagem: flecha <= flechaLimite ? 'Flecha dentro dos limites normativos.' : 'Flecha excessiva! Aumente a espessura da laje.'
  })

  const espaçamentoLaje = Math.floor(Math.min(20, 2 * hCm, (areaDaBarraCm2(bitolaLajeMm) * 100) / asFinal))

  const volumeConcretoM3 = lxM * lyM * (hCm / 100)
  const pesoAcoKg = 2 * asFinal * 100 * 0.00785 * lxM * lyM // a malha corre nas duas direções

  return {
    status: statusGeral(diagnosticos),
    diagnosticos,
    armaduraSugerida: {
      flexao: {
        bitolaMm: bitolaLajeMm,
        espaçamentoCm: espaçamentoLaje,
        areaCalculadaCm2M: asFinal
      }
    },
    detalhesTecnicos: {
      cobrimentoNominalCm: cNomCm,
      cargaTotalServicoKnm2: cargaTotalServico,
      volumeConcretoM3,
      pesoAcoKg,
      areaFormaM2: lxM * lyM
    }
  }
}

/**
 * Dimensionamento de Sapata Isolada Rígida
 */
export function dimensionarSapata(params: {
  fckMpa: number
  caa: 'I' | 'II' | 'III' | 'IV'
  nkKn: number
  sigmaSoloMpa: number // Tensão admissível do solo em MPa (SPT)
  aPilarCm: number // dimensões do pilar de arranque
  bPilarCm: number
  mkAKnm?: number // Momento em kN.m na direção A
  mkBKnm?: number // Momento em kN.m na direção B
}): DimensionResult {
  const { fckMpa, caa, nkKn, sigmaSoloMpa, aPilarCm, bPilarCm, mkAKnm = 0, mkBKnm = 0 } = params
  const diagnosticos: DiagnosticItem[] = []

  const cNomCm = getCobrimentoNominalCm(caa, 'sapata')
  // Converter tensão do solo de MPa para kN/cm² (1 MPa = 1000 kN/m² = 0.1 kN/cm²)
  const sigmaSoloKnc2 = sigmaSoloMpa * 0.1

  // 1. Dimensionamento em Planta
  // Adiciona 10% para peso próprio da sapata
  const nEstKn = 1.1 * nkKn
  let areaPlantaCm2 = nEstKn / sigmaSoloKnc2

  // Mantendo balanços iguais nas duas direções: aSap - bSap = aPilar - bPilar
  const diffPilar = (aPilarCm - bPilarCm)
  const deltaEquaçao = diffPilar * diffPilar + 4 * areaPlantaCm2
  let aSap = Math.ceil(((diffPilar + Math.sqrt(deltaEquaçao)) / 2) / 5) * 5
  let bSap = aSap - diffPilar

  // Iteração para garantir que a tensão máxima atenda a capacidade do solo e limitar descolamento
  let atendido = false
  let iteracao = 0
  let sigmaMax = 0
  let sigmaMin = 0

  while (!atendido && iteracao < 20) {
    iteracao++
    const A = aSap
    const B = bSap
    const area = A * B

    // W = B * A^2 / 6 (direção A)
    const Wa = (B * Math.pow(A, 2)) / 6
    // W = A * B^2 / 6 (direção B)
    const Wb = (A * Math.pow(B, 2)) / 6

    // Momentos em kN.cm
    const mkA_cm = mkAKnm * 100
    const mkB_cm = mkBKnm * 100

    sigmaMax = (nEstKn / area) + (mkA_cm / Wa) + (mkB_cm / Wb)
    sigmaMin = (nEstKn / area) - (mkA_cm / Wa) - (mkB_cm / Wb)

    // Se a tensão máxima e o descolamento parcial estiverem aceitáveis
    if (sigmaMax <= sigmaSoloKnc2 && sigmaMin >= -0.2 * sigmaMax) {
      atendido = true
    } else {
      aSap += 5
      bSap = aSap - diffPilar
    }
  }

  const statusTensao = sigmaMax <= sigmaSoloKnc2 ? 'OK' : 'REPROVADO'
  const msgTensao = statusTensao === 'OK'
    ? `Tensão máxima no solo (${kgfCm2(sigmaMax).toFixed(2)} kgf/cm²) atende a tensão admissível (${kgfCm2(sigmaSoloKnc2).toFixed(2)} kgf/cm²).`
    : `Tensão máxima no solo (${kgfCm2(sigmaMax).toFixed(2)} kgf/cm²) excede a admissível (${kgfCm2(sigmaSoloKnc2).toFixed(2)} kgf/cm²).`

  diagnosticos.push({
    criterio: 'Tensão máxima no solo',
    status: statusTensao,
    valorCalculado: `${(sigmaMax).toFixed(3)} kN/cm²`,
    valorLimite: `${sigmaSoloKnc2.toFixed(3)} kN/cm²`,
    referenciaNormativa: 'NBR 6122',
    mensagem: msgTensao
  })

  // Verificação de descolamento de base
  let statusDescolamento: 'OK' | 'ATENCAO' | 'REPROVADO' = 'OK'
  let msgDescolamento = 'Sem descolamento de base (toda a sapata está comprimida).'

  if (sigmaMin < 0) {
    const eA = mkAKnm / (nkKn || 1)
    const eB = mkBKnm / (nkKn || 1)
    
    if (eA > aSap / 600 || eB > bSap / 600) {
      statusDescolamento = 'ATENCAO'
      msgDescolamento = `Descolamento de base detectado fora do núcleo central.`
    } else {
      statusDescolamento = 'OK'
      msgDescolamento = `Descolamento leve detectado (${kgfCm2(sigmaMin).toFixed(2)} kgf/cm²), aceitável dentro do núcleo central.`
    }
  }

  diagnosticos.push({
    criterio: 'Descolamento da base da sapata',
    status: statusDescolamento,
    valorCalculado: sigmaMin >= 0 ? '0.00%' : `${Math.abs(sigmaMin / (sigmaMax - sigmaMin) * 100).toFixed(1)}% de descolamento`,
    valorLimite: 'Evitar tração no solo',
    referenciaNormativa: 'NBR 6122 Art. 7.4',
    mensagem: msgDescolamento
  })

  // 2. Altura da sapata rígida: h ≥ (a − ap)/3 nas duas direções
  const hMinimo = Math.max(aSap - aPilarCm, bSap - bPilarCm) / 3
  const hSap = Math.max(20, Math.ceil(hMinimo / 5) * 5)
  const dCm = hSap - cNomCm - 1.0

  diagnosticos.push({
    criterio: 'Condição de sapata rígida',
    status: 'OK',
    valorCalculado: `${hSap} cm`,
    valorLimite: `Mín: ${hMinimo.toFixed(1)} cm`,
    referenciaNormativa: 'Art. 22.6.1',
    mensagem: 'Altura de sapata suficiente para garantir comportamento rígido. Confira também a ancoragem da armadura do pilar.'
  })

  // Compressão diagonal no contorno do pilar
  const tauSd = (1.4 * nkKn) / (2 * (aPilarCm + bPilarCm) * dCm)
  const tauRd2 = 0.27 * (1 - fckMpa / 250) * fcd(fckMpa)
  diagnosticos.push({
    criterio: 'Compressão diagonal no contorno do pilar',
    status: tauSd <= tauRd2 ? 'OK' : 'REPROVADO',
    valorCalculado: `${(tauSd * 10).toFixed(2)} MPa`,
    valorLimite: `${(tauRd2 * 10).toFixed(2)} MPa`,
    referenciaNormativa: 'Art. 19.5.3.1',
    mensagem: tauSd <= tauRd2 ? 'O concreto resiste à compressão diagonal junto ao pilar.' : 'Concreto esmagado junto ao pilar. Aumente a altura da sapata, o pilar ou o fck.'
  })

  // 3. Armaduras de flexão nas duas direções, na seção 0,15 do lado para dentro do pilar (processo do CEB-70).
  // O peso próprio da sapata vai direto ao solo e não a flete.
  const braçoA = (aSap - aPilarCm) / 2 + 0.15 * aPilarCm
  const braçoB = (bSap - bPilarCm) / 2 + 0.15 * bPilarCm
  const pressaoCalculoMax = 1.4 * (nkKn / (aSap * bSap) + (6 * mkAKnm * 100) / (bSap * aSap ** 2) + (6 * mkBKnm * 100) / (aSap * bSap ** 2)) // kN/cm²

  const momentoA = (pressaoCalculoMax * bSap * Math.pow(braçoA, 2)) / 2
  const momentoB = (pressaoCalculoMax * aSap * Math.pow(braçoB, 2)) / 2

  const asMinA = 0.0015 * bSap * dCm
  const asMinB = 0.0015 * aSap * dCm

  const asA = Math.max(asMinA, momentoA / (FYD * 0.85 * dCm))
  const asB = Math.max(asMinB, momentoB / (FYD * 0.85 * dCm))

  const bitolaSapMm = 10.0
  const areaSapBar = (Math.PI * Math.pow(bitolaSapMm / 10, 2)) / 4
  const numBarrasA = Math.ceil(asA / areaSapBar)
  const numBarrasB = Math.ceil(asB / areaSapBar)

  const volumeConcretoM3 = (aSap / 100) * (bSap / 100) * (hSap / 100)
  const pesoAcoKg = (numBarrasA * (aSap / 100) + numBarrasB * (bSap / 100)) * areaSapBar * 100 * 0.00785

  return {
    status: statusGeral(diagnosticos),
    diagnosticos,
    armaduraSugerida: {
      direcaoA: {
        bitolaMm: bitolaSapMm,
        quantidade: numBarrasA,
        areaCalculadaCm2: asA
      },
      direcaoB: {
        bitolaMm: bitolaSapMm,
        quantidade: numBarrasB,
        areaCalculadaCm2: asB
      }
    },
    detalhesTecnicos: {
      cobrimentoNominalCm: cNomCm,
      dimensaoACm: aSap,
      dimensaoBCm: bSap,
      alturaCm: hSap,
      esforcos: {
        nkKn,
        mkAKnm,
        mkBKnm,
        sigmaMaxKnc2: sigmaMax,
        sigmaMinKnc2: sigmaMin,
        mdAKnCm: momentoA,
        mdBKnCm: momentoB
      },
      volumeConcretoM3,
      pesoAcoKg,
      areaFormaM2: (2 * aSap * hSap + 2 * bSap * hSap) / 10000
    }
  }
}

/**
 * Dimensionamento de Viga Contínua de 2 Vãos (P0 - MVP)
 */
export function dimensionarVigaContinua(params: {
  bCm: number
  hCm: number
  L1M: number
  L2M: number
  fckMpa: number
  caa: 'I' | 'II' | 'III' | 'IV'
  q1Knm: number
  q2Knm: number
  deltaRed: number // Coeficiente de redistribuição (ex: 0.90)
  bitolaLongitudinalMm: number
  bitolaEstriboMm: number
}): DimensionResult {
  const { bCm, hCm, L1M, L2M, fckMpa, caa, q1Knm, q2Knm, deltaRed, bitolaLongitudinalMm, bitolaEstriboMm } = params
  const diagnosticos: DiagnosticItem[] = []

  // 1. Durabilidade e Coeficientes
  const cNomCm = getCobrimentoNominalCm(caa, 'viga')
  const dCm = hCm - cNomCm - (bitolaEstriboMm / 10) - (bitolaLongitudinalMm / 20)

  diagnosticos.push({
    criterio: 'Cobrimento nominal',
    status: 'OK',
    valorCalculado: `${cNomCm * 10} mm`,
    valorLimite: `${cNomCm * 10} mm`,
    referenciaNormativa: 'Art. 7.2',
    mensagem: `Cobrimento adequado para CAA ${caa}.`
  })

  // 2. Equação dos Três Momentos (Apoio Central B)
  // M_B = - (q1 * L1^3 + q2 * L2^3) / (8 * (L1 + L2))
  const MB = - (q1Knm * Math.pow(L1M, 3) + q2Knm * Math.pow(L2M, 3)) / (8 * (L1M + L2M))
  
  // Coeficiente de redistribuição deltaRed (14.6.4.3)
  const MB_red = deltaRed * MB

  // 3. Reações de Apoio e Equilíbrio (Esforços de Serviço)
  const RA = (q1Knm * L1M) / 2 + MB_red / L1M
  const RC = (q2Knm * L2M) / 2 + MB_red / L2M
  const RB = (q1Knm * L1M + q2Knm * L2M) - RA - RC

  // Esforços Cortantes de Cálculo nas Faces (ELU)
  const VSd_A = 1.4 * RA
  const VSd_B_esq = 1.4 * (q1Knm * L1M - RA)
  const VSd_B_dir = 1.4 * (q2Knm * L2M - RC)
  const VSd_C = 1.4 * RC
  const VSd_max = Math.max(Math.abs(VSd_A), Math.abs(VSd_B_esq), Math.abs(VSd_B_dir), Math.abs(VSd_C))

  // Momentos de Cálculo nas Seções Críticas (ELU)
  const MSd_negB = 1.4 * Math.abs(MB_red)

  // Momento positivo: o do equilíbrio, nunca menor que o do engastamento perfeito no apoio interno (14.6.6.1 a)
  const positivoKnm = (reacao: number, q: number, vaoM: number) => (q > 0 && reacao > 0 && reacao / q < vaoM ? reacao ** 2 / (2 * q) : 0)
  const mPos1 = positivoKnm(RA, q1Knm, L1M)
  const mPos2 = positivoKnm(RC, q2Knm, L2M)
  const MSd_pos1 = 1.4 * Math.max(mPos1, (9 * q1Knm * L1M ** 2) / 128)
  const MSd_pos2 = 1.4 * Math.max(mPos2, (9 * q2Knm * L2M ** 2) / 128)

  // 4. Flexão Simples. No apoio, o momento redistribuído pede linha neutra mais alta: x/d ≤ (δ − 0,44)/1,25
  const asMin = taxaMinimaDeFlexao(fckMpa) * bCm * hCm
  const secao = (mdKnm: number, xSobreDMax?: number) => verificarFlexao({ bCm, dCm, mdKnCm: mdKnm * 100, fckMpa, xSobreDMax })
  const resVao1 = secao(MSd_pos1)
  const resApoio = secao(MSd_negB, deltaRed < 1 ? Math.min(X_SOBRE_D_MAX, (deltaRed - 0.44) / 1.25) : undefined)
  const resVao2 = secao(MSd_pos2)
  const asVao1 = Math.max(resVao1.asCm2, asMin)
  const asApoio = Math.max(resApoio.asCm2, asMin)
  const asVao2 = Math.max(resVao2.asCm2, asMin)

  diagnosticos.push({
    criterio: 'Redistribuição de momentos',
    status: deltaRed < 0.75 ? 'REPROVADO' : deltaRed < 0.9 ? 'ATENCAO' : 'OK',
    valorCalculado: `δ = ${deltaRed.toFixed(2)}`,
    valorLimite: '≥ 0,90 (nós móveis) ou ≥ 0,75',
    referenciaNormativa: 'Art. 14.6.4.3',
    mensagem: deltaRed < 0.75
      ? 'Redistribuição acima do permitido.'
      : deltaRed < 0.9 ? 'Só é permitida em estrutura de nós fixos.' : 'Redistribuição dentro do limite.'
  })

  const areaBarra = areaDaBarraCm2(bitolaLongitudinalMm)
  const barrasVao1 = Math.max(2, Math.ceil(asVao1 / areaBarra))
  const barrasApoio = Math.max(2, Math.ceil(asApoio / areaBarra))
  const barrasVao2 = Math.max(2, Math.ceil(asVao2 / areaBarra))

  let flexaoStatus: 'OK' | 'ATENCAO' | 'REPROVADO' = 'OK'
  if (resVao1.status === 'REPROVADO' || resApoio.status === 'REPROVADO' || resVao2.status === 'REPROVADO') {
    flexaoStatus = 'REPROVADO'
  } else if (resVao1.status === 'ATENCAO' || resApoio.status === 'ATENCAO' || resVao2.status === 'ATENCAO') {
    flexaoStatus = 'ATENCAO'
  }

  diagnosticos.push({
    criterio: 'Resistência à flexão (ELU)',
    status: flexaoStatus,
    valorCalculado: `Vão1: ${asVao1.toFixed(2)} cm² | Apoio: ${asApoio.toFixed(2)} cm² | Vão2: ${asVao2.toFixed(2)} cm²`,
    valorLimite: `Mín: ${asMin.toFixed(2)} cm²`,
    referenciaNormativa: 'Art. 17.2 / 14.6.4.3',
    mensagem: flexaoStatus === 'REPROVADO' ? 'Seção com armadura excessiva ou ruptura. Aumente as dimensões da viga.' : 'Dimensionamento à flexão concluído com sucesso.'
  })

  // 5. Cisalhamento (ELU)
  const cortante = verificarCortante({ bCm, dCm, fckMpa, vdKn: VSd_max, bitolaMm: bitolaEstriboMm })
  diagnosticos.push(cortante.diagnostico)

  // 6. ELS - Flechas por Vão
  const EcKnc2 = moduloSecanteKnCm2(fckMpa)
  const Ieq1 = inerciaEmServico({ bCm, hCm, dCm, asCm2: asVao1, fckMpa, maKnCm: mPos1 * 100 })
  const Ieq2 = inerciaEmServico({ bCm, hCm, dCm, asCm2: asVao2, fckMpa, maKnCm: mPos2 * 100 })

  const q1_cm = q1Knm / 100
  const L1_cm = L1M * 100
  const MB_red_cm = Math.abs(MB_red) * 100
  const flechaImediata1 = Math.max(0, (5 * q1_cm * Math.pow(L1_cm, 4)) / (384 * EcKnc2 * Ieq1) - (MB_red_cm * Math.pow(L1_cm, 2)) / (16 * EcKnc2 * Ieq1))
  const flechaLonga1 = flechaImediata1 * (1 + fatorDeFlechaDiferida())

  const q2_cm = q2Knm / 100
  const L2_cm = L2M * 100
  const flechaImediata2 = Math.max(0, (5 * q2_cm * Math.pow(L2_cm, 4)) / (384 * EcKnc2 * Ieq2) - (MB_red_cm * Math.pow(L2_cm, 2)) / (16 * EcKnc2 * Ieq2))
  const flechaLonga2 = flechaImediata2 * (1 + fatorDeFlechaDiferida())

  const limite1 = L1_cm / 250
  const limite2 = L2_cm / 250

  const flechaStatus = (flechaLonga1 <= limite1 && flechaLonga2 <= limite2) ? 'OK' : 'REPROVADO'

  diagnosticos.push({
    criterio: 'Deformação excessiva (ELS)',
    status: flechaStatus,
    valorCalculado: `Vão 1: ${flechaLonga1.toFixed(2)} cm | Vão 2: ${flechaLonga2.toFixed(2)} cm`,
    valorLimite: `Vão 1: ${limite1.toFixed(2)} cm | Vão 2: ${limite2.toFixed(2)} cm`,
    referenciaNormativa: 'Tabela 13.3',
    mensagem: flechaStatus === 'OK' ? 'Flechas dentro dos limites normativos.' : 'Flecha excessiva em pelo menos um dos vãos. Aumente a altura (h).'
  })

  const volumeConcretoM3 = (bCm / 100) * (hCm / 100) * (L1M + L2M)
  const pesoAcoKg = (asVao1 * L1M + asVao2 * L2M + asApoio * ((L1M + L2M) / 4)) * 100 * 0.00785

  return {
    status: statusGeral(diagnosticos),
    diagnosticos,
    armaduraSugerida: {
      longitudinalVao1: {
        bitolaMm: bitolaLongitudinalMm,
        quantidade: barrasVao1,
        areaCalculadaCm2: asVao1
      },
      longitudinalApoio: {
        bitolaMm: bitolaLongitudinalMm,
        quantidade: barrasApoio,
        areaCalculadaCm2: asApoio
      },
      longitudinalVao2: {
        bitolaMm: bitolaLongitudinalMm,
        quantidade: barrasVao2,
        areaCalculadaCm2: asVao2
      },
      transversal: {
        bitolaMm: bitolaEstriboMm,
        espaçamentoCm: cortante.espacamentoCm
      }
    },
    detalhesTecnicos: {
      cobrimentoNominalCm: cNomCm,
      alturaUtilCm: dCm,
      esforcos: {
        MB: MB_red,
        RA,
        RB,
        RC,
        MSd_pos1,
        MSd_pos2,
        MSd_negB,
        VSd_max
      },
      flechas: {
        vao1: { imediata: flechaImediata1, diferida: flechaLonga1, limite: limite1 },
        vao2: { imediata: flechaImediata2, diferida: flechaLonga2, limite: limite2 }
      },
      volumeConcretoM3,
      pesoAcoKg,
      areaFormaM2: (bCm + 2 * hCm) / 100 * (L1M + L2M)
    }
  }
}

/**
 * Dimensionamento de Viga Baldrame (Viga biapoiada em contato contínuo com o solo)
 */
export function dimensionarVigaBaldrame(params: {
  bCm: number
  hCm: number
  comprimentoVaoM: number
  fckMpa: number
  caa: 'I' | 'II' | 'III' | 'IV'
  cargaParedeKnm: number
  bitolaLongitudinalMm: number
  bitolaEstriboMm: number
  presencaConcretoMagro: boolean
}): DimensionResult {
  const {
    bCm, hCm, comprimentoVaoM, fckMpa, caa, cargaParedeKnm,
    bitolaLongitudinalMm, bitolaEstriboMm, presencaConcretoMagro
  } = params
  const diagnosticos: DiagnosticItem[] = []

  // 1. Durabilidade e Cobrimento Nominal Específico (Tabela 7.2; sem lastro, 5 cm por prática)
  const cNomCm = presencaConcretoMagro
    ? Math.max(3.0, getCobrimentoNominalCm(caa, 'viga'))
    : 5.0 // vala direta sem lastro exige cobrimento rígido de 5.0 cm (50 mm)

  const dCm = hCm - cNomCm - (bitolaEstriboMm / 10) - (bitolaLongitudinalMm / 20)

  diagnosticos.push({
    criterio: 'Cobrimento em fundações',
    status: 'OK',
    valorCalculado: `${cNomCm * 10} mm`,
    valorLimite: presencaConcretoMagro ? '≥ 30 mm (com lastro)' : '≥ 50 mm (sem lastro)',
    referenciaNormativa: 'Tabela 7.2',
    mensagem: presencaConcretoMagro
      ? `Cobrimento adequado para viga baldrame com lastro de regularização.`
      : `Cobrimento forçado para 50 mm devido à ausência de lastro de concreto magro.`
  })

  // 2. Cargas e Análise de Esforços
  const pesoProprioKnm = (bCm / 100) * (hCm / 100) * 25 // Concreto armado = 25 kN/m³
  const qKnm = pesoProprioKnm + cargaParedeKnm

  // Esforços críticos na fase de execução (viga suspensa biapoiada)
  const mkPosKnm = (qKnm * Math.pow(comprimentoVaoM, 2)) / 8
  const vkMaxKn = (qKnm * comprimentoVaoM) / 2

  const mdKnm = 1.4 * mkPosKnm
  const vdKn = 1.4 * vkMaxKn

  // 3. Dimensionamento à Flexão Longitudinal (ELU)
  const asMin = taxaMinimaDeFlexao(fckMpa) * bCm * hCm
  const flexao = verificarFlexao({ bCm, dCm, mdKnCm: mdKnm * 100, fckMpa })
  const flexStatus = flexao.status
  const asPosFinal = flexStatus === 'REPROVADO' ? 0 : Math.max(flexao.asCm2, asMin)

  // Armadura superior (negativa) de combate a recalques diferenciais (mínimo 50% da inferior)
  const asNegFinal = flexStatus === 'REPROVADO' ? 0 : Math.max(0.5 * asPosFinal, asMin)

  diagnosticos.push({
    criterio: 'Resistência à flexão inferior (ELU)',
    status: flexStatus,
    valorCalculado: flexStatus === 'REPROVADO' ? 'Inviável' : `${asPosFinal.toFixed(2)} cm²`,
    valorLimite: `Mín: ${asMin.toFixed(2)} cm²`,
    referenciaNormativa: 'Art. 17.2',
    mensagem: flexao.msg
  })

  diagnosticos.push({
    criterio: 'Resistência à flexão superior de recalque',
    status: flexStatus,
    valorCalculado: flexStatus === 'REPROVADO' ? 'Inviável' : `${asNegFinal.toFixed(2)} cm²`,
    valorLimite: `Mín: ${asMin.toFixed(2)} cm²`,
    referenciaNormativa: 'Proteção contra recalques',
    mensagem: 'Armadura superior de proteção dimensionada para cobrir inversões de momentos e recalques de blocos.'
  })

  // Barras sugeridas
  const areaBarra = areaDaBarraCm2(bitolaLongitudinalMm)
  const numBarrasInferior = flexStatus === 'REPROVADO' ? 0 : Math.max(2, Math.ceil(asPosFinal / areaBarra))
  const numBarrasSuperior = flexStatus === 'REPROVADO' ? 0 : Math.max(2, Math.ceil(asNegFinal / areaBarra))

  // 4. Dimensionamento ao Cisalhamento (Estribos)
  const cortante = verificarCortante({ bCm, dCm, fckMpa, vdKn, bitolaMm: bitolaEstriboMm })
  diagnosticos.push(cortante.diagnostico)

  // 5. Flechas ELS
  const ieq = inerciaEmServico({ bCm, hCm, dCm, asCm2: Math.max(asPosFinal, asMin), fckMpa, maKnCm: mkPosKnm * 100 })
  const q_cm = qKnm / 100
  const L_cm = comprimentoVaoM * 100
  const flechaImediata = (5 * q_cm * Math.pow(L_cm, 4)) / (384 * moduloSecanteKnCm2(fckMpa) * ieq)
  const flechaLonga = flechaImediata * (1 + fatorDeFlechaDiferida())
  const flechaLim = L_cm / 250

  const statusFlecha = flechaLonga <= flechaLim ? 'OK' : 'REPROVADO'

  diagnosticos.push({
    criterio: 'Deformação excessiva (ELS)',
    status: statusFlecha,
    valorCalculado: `${flechaLonga.toFixed(2)} cm`,
    valorLimite: `${flechaLim.toFixed(2)} cm (L/250)`,
    referenciaNormativa: 'Tabela 13.3',
    mensagem: statusFlecha === 'OK'
      ? 'Deformação imediata e diferida dentro dos limites.'
      : 'Flecha excessiva! Aumente a altura da viga baldrame.'
  })

  const volumeConcretoM3 = (bCm / 100) * (hCm / 100) * comprimentoVaoM
  const pesoAcoKg = (asPosFinal + asNegFinal) * 100 * 0.00785 * comprimentoVaoM * 1.15

  return {
    status: statusGeral(diagnosticos),
    diagnosticos,
    armaduraSugerida: {
      longitudinal: {
        bitolaMm: bitolaLongitudinalMm,
        quantidade: numBarrasInferior,
        areaCalculadaCm2: asPosFinal
      },
      longitudinalSuperior: {
        bitolaMm: bitolaLongitudinalMm,
        quantidade: numBarrasSuperior,
        areaCalculadaCm2: asNegFinal
      },
      transversal: {
        bitolaMm: bitolaEstriboMm,
        espaçamentoCm: cortante.espacamentoCm
      }
    },
    detalhesTecnicos: {
      cobrimentoNominalCm: cNomCm,
      alturaUtilCm: dCm,
      esforcos: {
        pesoProprioKnm,
        qTotalKnm: qKnm,
        mSdKnm: mdKnm,
        vSdKn: vdKn
      },
      volumeConcretoM3,
      pesoAcoKg,
      areaFormaM2: (bCm + 2 * hCm) / 100 * comprimentoVaoM
    }
  }
}

/**
 * Dimensionamento de Laje Treliçada Unidirecional (NBR 14859 e NBR 6118)
 */
export function dimensionarLajeTrelicada(params: {
  htrCm: number         // Altura da treliça / bloco de enchimento (ex: 8, 12, 16)
  hcCm: number          // Espessura da capa de concreto (ex: 4, 5)
  bwCm: number          // Largura da vigota na base (ex: 12)
  beCm: number          // Largura do bloco de enchimento (ex: 30 para EPS, 20 para cerâmica)
  tipoEnchimento: 'EPS' | 'CERAMICA'
  fckMpa: number
  caa: 'I' | 'II' | 'III' | 'IV'
  lxM: number           // Vão unidirecional (comprimento da vigota)
  cargaRevestimentoKnm2: number
  cargaVariavelKnm2: number
  trelicaAdotada: 'TR08644' | 'TR12645' | 'TR16745' // Tipo de treliça de catálogo
}): DimensionResult {
  const {
    htrCm, hcCm, bwCm, beCm, tipoEnchimento,
    fckMpa, caa, lxM, cargaRevestimentoKnm2, cargaVariavelKnm2,
    trelicaAdotada
  } = params
  const diagnosticos: DiagnosticItem[] = []

  const cNomCm = getCobrimentoNominalCm(caa, 'laje')
  const H = htrCm + hcCm
  const btCm = bwCm + beCm // Intereixo

  // 1. Banzo inferior da treliça: dois fios, na bitola que a designação traz por último (NBR 14862, 4.5.1)
  const bitolaTrelicaMm = trelicaAdotada === 'TR08644' ? 4.2 : 5.0
  const areaAcoTrelicaCm2 = 2 * areaDaBarraCm2(bitolaTrelicaMm)

  // 2. Peso próprio e análise de cargas
  const volCapam3 = (1.0 * 1.0 * hcCm) / 100
  const volNervuram3 = (bwCm / 100) * (htrCm / 100) * (1.0 / (btCm / 100))
  const volConcretoM3m2 = volCapam3 + volNervuram3

  const volEnchimentoM3m2 = (beCm / 100) * (htrCm / 100) * (1.0 / (btCm / 100))

  const gammaConcreto = 25.0 // kN/m³
  const gammaEnchimento = tipoEnchimento === 'EPS' ? 0.2 : 8.0 // kN/m³

  const ppConcreto = volConcretoM3m2 * gammaConcreto
  const ppEnchimento = volEnchimentoM3m2 * gammaEnchimento
  const ppLajeKnm2 = ppConcreto + ppEnchimento

  const gTotalKnm2 = ppLajeKnm2 + cargaRevestimentoKnm2
  const qKnm2 = cargaVariavelKnm2
  const fdKnm2 = 1.4 * gTotalKnm2 + 1.4 * qKnm2

  const fdNervuraKnm = fdKnm2 * (btCm / 100)
  const fkNervuraKnm = (gTotalKnm2 + qKnm2) * (btCm / 100)

  const mdKnm = (fdNervuraKnm * Math.pow(lxM, 2)) / 8
  const vdKn = (fdNervuraKnm * lxM) / 2

  // 3. Dimensionamento da Seção T (Flexão Simples)
  const bitolaAdotadaMm = 8.0
  const dCm = H - cNomCm - (bitolaAdotadaMm / 20)

  const asMin = taxaMinimaDeFlexao(fckMpa) * bwCm * H
  const flexao = verificarFlexao({ bCm: btCm, dCm, mdKnCm: mdKnm * 100, fckMpa })
  const asPosFinal = Math.max(flexao.asCm2, asMin)
  const neutraNaAlma = flexao.status !== 'REPROVADO' && flexao.xCm > hcCm
  const flexStatus: Status = neutraNaAlma ? 'ATENCAO' : flexao.status
  const flexMsg = neutraNaAlma
    ? `Linha neutra entra na alma da nervura (x = ${flexao.xCm.toFixed(2)} cm > hc = ${hcCm} cm).`
    : flexao.status === 'OK' ? 'Seção T de concreto e treliça adequadas para flexão.' : flexao.msg

  const asReforcoNecessaria = Math.max(0, asPosFinal - areaAcoTrelicaCm2)
  let numBarrasReforço = 0
  let bitolaReforçoMm = 8.0
  let areaReforçoAdotada = 0

  if (asReforcoNecessaria > 0) {
    const areaBarraRef = areaDaBarraCm2(bitolaReforçoMm)
    numBarrasReforço = Math.ceil(asReforcoNecessaria / areaBarraRef)
    areaReforçoAdotada = numBarrasReforço * areaBarraRef
  }

  diagnosticos.push({
    criterio: 'Resistência à flexão na nervura (ELU)',
    status: flexStatus,
    valorCalculado: flexStatus === 'REPROVADO' ? 'Inviável' : `${asPosFinal.toFixed(2)} cm² / vigota`,
    valorLimite: `Banzo treliça: ${areaAcoTrelicaCm2.toFixed(2)} cm²`,
    referenciaNormativa: 'NBR 6118 Art. 17.2',
    mensagem: flexStatus === 'OK' && numBarrasReforço > 0
      ? `Aço da treliça insuficiente. Necessário reforço de ${numBarrasReforço} Ø ${bitolaReforçoMm} mm.`
      : flexMsg
  })

  // 4. Cisalhamento da Nervura (Sem estribo adicional)
  const vrd1Kn = vrd1({ bwCm, dCm, asCm2: asPosFinal, fckMpa })

  let cisStatus: 'OK' | 'REPROVADO' = 'OK'
  let cisMsg = 'A alma da vigota de concreto resiste ao esforço cortante de serviço.'
  if (vdKn > vrd1Kn) {
    cisStatus = 'REPROVADO'
    cisMsg = `Esforço cortante de projeto (Vd = ${vdKn.toFixed(1)} kN) excede a capacidade sem estribos adicionais (Vrd1 = ${vrd1Kn.toFixed(1)} kN).`
  }

  diagnosticos.push({
    criterio: 'Resistência ao cisalhamento na vigota',
    status: cisStatus,
    valorCalculado: `${vdKn.toFixed(2)} kN`,
    valorLimite: `${vrd1Kn.toFixed(2)} kN (Vrd1)`,
    referenciaNormativa: 'Art. 19.4.1',
    mensagem: cisMsg
  })

  // 5. Verificação de Flecha ELS (Branson)
  const EcKnc2 = moduloSecanteKnCm2(fckMpa)
  const areaT = (btCm * hcCm) + bwCm * htrCm
  const ycg = ((btCm * hcCm * (hcCm / 2)) + (bwCm * htrCm * (hcCm + htrCm / 2))) / areaT
  const Ic = ((btCm * Math.pow(hcCm, 3)) / 12) + (btCm * hcCm * Math.pow(ycg - hcCm / 2, 2)) +
             ((bwCm * Math.pow(htrCm, 3)) / 12) + (bwCm * htrCm * Math.pow(ycg - (hcCm + htrCm / 2), 2))

  const Ieq = inerciaEquivalente({
    icCm4: Ic,
    iiiCm4: inerciaFissurada({ bCm: btCm, bwCm, hfCm: hcCm, dCm, asCm2: asPosFinal, ecsKnCm2: EcKnc2 }),
    mrKnCm: momentoDeFissuracao({ alfa: 1.2, fckMpa, icCm4: Ic, ytCm: H - ycg }),
    maKnCm: ((fkNervuraKnm * Math.pow(lxM, 2)) / 8) * 100
  })

  const q_cm = fkNervuraKnm / 100
  const L_cm = lxM * 100
  const flechaImediata = (5 * q_cm * Math.pow(L_cm, 4)) / (384 * EcKnc2 * Ieq)
  const flechaLonga = flechaImediata * (1 + fatorDeFlechaDiferida())
  const flechaLim = L_cm / 250

  const statusFlecha = flechaLonga <= flechaLim ? 'OK' : 'REPROVADO'

  diagnosticos.push({
    criterio: 'Limite de flecha diferida (ELS)',
    status: statusFlecha,
    valorCalculado: `${flechaLonga.toFixed(2)} cm`,
    valorLimite: `${flechaLim.toFixed(2)} cm (L/250)`,
    referenciaNormativa: 'Art. 13.3',
    mensagem: statusFlecha === 'OK'
      ? 'Deformação de longo prazo dentro do limite normativo.'
      : 'Flecha excessiva! Aumente a espessura da capa ou da treliça.'
  })

  const volumeConcretoM3 = volConcretoM3m2
  const pesoAcoTrelicaKg = 0.8 * lxM * (1.0 / (btCm / 100))
  const pesoAcoReforcoKg = lxM * areaReforçoAdotada * 100 * 0.00785 * (1.0 / (btCm / 100))
  const pesoAcoKg = pesoAcoTrelicaKg + pesoAcoReforcoKg

  return {
    status: statusGeral(diagnosticos),
    diagnosticos,
    armaduraSugerida: {
      flexao: {
        bitolaMm: bitolaTrelicaMm,
        espaçamentoCm: btCm,
        quantidade: numBarrasReforço,
        bitolaReforçoMm,
        reforçoCm2: asReforcoNecessaria
      }
    },
    detalhesTecnicos: {
      cobrimentoNominalCm: cNomCm,
      alturaUtilCm: dCm,
      esforcos: {
        ppLajeKnm2,
        fdNervuraKnm,
        mdKnm,
        vdKn
      },
      volumeConcretoM3,
      pesoAcoKg,
      areaFormaM2: 1.0
    }
  }
}

/** kN/cm² → kgf/cm² (1 kN = 101,97 kgf). */
export const kgfCm2 = (knCm2: number) => knCm2 * 101.97
