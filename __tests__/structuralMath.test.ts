import { describe, it, expect } from 'vitest'
import {
  getCobrimentoNominalCm,
  dimensionarViga,
  dimensionarPilar,
  dimensionarLaje,
  dimensionarSapata,
  dimensionarVigaContinua,
  dimensionarVigaBaldrame,
  dimensionarLajeTrelicada,
} from '../utils/structuralMath'

describe('getCobrimentoNominalCm', () => {
  it('Viga CAA I -> 2.5 cm', () => {
    expect(getCobrimentoNominalCm('I', 'viga')).toBe(2.5)
  })
  it('Viga CAA II -> 3.0 cm', () => {
    expect(getCobrimentoNominalCm('II', 'viga')).toBe(3.0)
  })
  it('Laje CAA II -> 2.5 cm', () => {
    expect(getCobrimentoNominalCm('II', 'laje')).toBe(2.5)
  })
  it('Sapata CAA III -> 4.5 cm', () => {
    expect(getCobrimentoNominalCm('III', 'sapata')).toBe(4.5)
  })
})

describe('dimensionarViga', () => {
  it('Viga padrão 15x40 que atende aos esforços (Mk=20kNm, Vk=25kN, fck=25MPa, L=4m)', () => {
    const result = dimensionarViga({
      bCm: 15,
      hCm: 40,
      comprimentoVaoM: 4.0,
      fckMpa: 25,
      caa: 'II',
      mkKnm: 20,
      vkKn: 25,
      bitolaLongitudinalMm: 10,
      bitolaEstriboMm: 5.0,
    })

    expect(result.status).toBe('OK')
    expect(result.armaduraSugerida.longitudinal.quantidade).toBeGreaterThanOrEqual(2)
    expect(result.detalhesTecnicos.volumeConcretoM3).toBeCloseTo(0.24, 2) // 0.15 * 0.40 * 4 = 0.24 m³
    expect(result.diagnosticos.some(d => d.criterio.includes('flexão') && d.status === 'OK')).toBe(true)
    expect(result.diagnosticos.some(d => d.criterio.includes('cisalhamento') && d.status === 'OK')).toBe(true)
  })

  it('Viga subdimensionada à flexão (seção muito pequena para carga alta)', () => {
    const result = dimensionarViga({
      bCm: 12,
      hCm: 20, // altura muito baixa
      comprimentoVaoM: 5.0,
      fckMpa: 20,
      caa: 'II',
      mkKnm: 75, // momento muito alto
      vkKn: 15,
      bitolaLongitudinalMm: 12.5,
      bitolaEstriboMm: 5.0,
    })

    expect(result.status).toBe('REPROVADO')
    expect(result.diagnosticos.some(d => d.criterio.includes('flexão') && d.status === 'REPROVADO')).toBe(true)
  })

  it('Viga que falha por esmagamento da biela (cortante altíssima)', () => {
    const result = dimensionarViga({
      bCm: 12,
      hCm: 30,
      comprimentoVaoM: 3.0,
      fckMpa: 20,
      caa: 'II',
      mkKnm: 10,
      vkKn: 250, // cortante exagerada
      bitolaLongitudinalMm: 10,
      bitolaEstriboMm: 6.3,
    })

    expect(result.status).toBe('REPROVADO')
    expect(result.diagnosticos.some(d => d.criterio.includes('cisalhamento') && d.status === 'REPROVADO')).toBe(true)
  })
})

describe('dimensionarPilar', () => {
  it('Pilar curto 20x20 que atende (Nk=300kN, L=2.0m, fck=30MPa)', () => {
    const result = dimensionarPilar({
      bCm: 20,
      hCm: 20,
      comprimentoLivreM: 2.0,
      fckMpa: 30,
      caa: 'II',
      nkKn: 300,
      bitolaLongitudinalMm: 10,
    })

    expect(result.status).toBe('OK')
    expect(result.diagnosticos.some(d => d.criterio.includes('Esbeltez') && d.status === 'OK')).toBe(true)
    expect(result.diagnosticos.some(d => d.criterio.includes('compressão') && d.status === 'OK')).toBe(true)
    expect(result.armaduraSugerida.longitudinal.quantidade).toBeGreaterThanOrEqual(4)
  })

  it('Pilar que falha por esbeltez excessiva (menor lado muito pequeno)', () => {
    const result = dimensionarPilar({
      bCm: 8, // extremamente fino
      hCm: 20,
      comprimentoLivreM: 4.5,
      fckMpa: 25,
      caa: 'II',
      nkKn: 100,
      bitolaLongitudinalMm: 10,
    })

    expect(result.status).toBe('REPROVADO')
    expect(result.diagnosticos.some(d => d.criterio.includes('Esbeltez') && d.status === 'REPROVADO')).toBe(true)
  })

  it('Pilar médio (35 <= lambda <= 90) que calcula efeitos de 2ª ordem locais (15x25, Nk=120kN, L=2.5m)', () => {
    const result = dimensionarPilar({
      bCm: 15,
      hCm: 25,
      comprimentoLivreM: 2.5,
      fckMpa: 25,
      caa: 'II',
      nkKn: 120,
      bitolaLongitudinalMm: 10,
    })

    expect(result.status).toBe('ATENCAO')
    expect(result.detalhesTecnicos.esforcos.lambda).toBeGreaterThanOrEqual(35)
    expect(result.detalhesTecnicos.esforcos.e2Cm).toBeGreaterThan(0) // excentricidade de 2ª ordem calculada
    expect(result.detalhesTecnicos.esforcos.mSdTotKnm).toBeGreaterThan(0)
    expect(result.diagnosticos.some(d => d.criterio.includes('Esbeltez') && d.status === 'ATENCAO')).toBe(true)
    expect(result.diagnosticos.some(d => d.criterio.includes('flexo-compressão') && d.status === 'OK')).toBe(true)
  })
})

describe('dimensionarLaje', () => {
  it('Laje maciça 3.5m x 4.0m, h=12cm, revestimento=1kN/m², variável=1.5kN/m²', () => {
    const result = dimensionarLaje({
      lxM: 3.5,
      lyM: 4.0,
      hCm: 12,
      fckMpa: 25,
      caa: 'II',
      cargaRevestimentoKnm2: 1.0,
      cargaVariavelKnm2: 1.5,
    })

    expect(result.status).toBe('OK')
    expect(result.diagnosticos.some(d => d.criterio.includes('Espessura') && d.status === 'OK')).toBe(true)
    expect(result.diagnosticos.some(d => d.criterio.includes('flexão') && d.status === 'OK')).toBe(true)
    expect(result.armaduraSugerida.flexao.espaçamentoCm).toBeGreaterThan(0)
  })
})

describe('dimensionarSapata', () => {
  it('Sapata isolada rígida para Nk=450kN, pilar 20x20, solo=0.2MPa', () => {
    const result = dimensionarSapata({
      fckMpa: 25,
      caa: 'II',
      nkKn: 450,
      sigmaSoloMpa: 0.2,
      aPilarCm: 20,
      bPilarCm: 20,
    })

    expect(result.status).toBe('OK')
    expect(result.detalhesTecnicos.dimensaoACm).toBeGreaterThan(50)
    expect(result.detalhesTecnicos.dimensaoBCm).toBeGreaterThan(50)
    expect(result.detalhesTecnicos.volumeConcretoM3).toBeGreaterThan(0)
    expect(result.armaduraSugerida.direcaoA.quantidade).toBeGreaterThan(0)
  })

  it('Sapata sob Flexão Composta (Nk=400kN, MkA=20kNm, MkB=10kNm) que atende tensões', () => {
    const result = dimensionarSapata({
      fckMpa: 25,
      caa: 'II',
      nkKn: 400,
      sigmaSoloMpa: 0.2,
      aPilarCm: 20,
      bPilarCm: 20,
      mkAKnm: 20,
      mkBKnm: 10,
    })

    expect(result.status).toBe('OK')
    expect(result.detalhesTecnicos.esforcos.sigmaMaxKnc2).toBeLessThanOrEqual(0.02) // menor que 0.2 MPa = 0.02 kN/cm²
    expect(result.armaduraSugerida.direcaoA.quantidade).toBeGreaterThanOrEqual(2)
    expect(result.armaduraSugerida.direcaoB.quantidade).toBeGreaterThanOrEqual(2)
    expect(result.diagnosticos.some(d => d.criterio.includes('Tensão máxima') && d.status === 'OK')).toBe(true)
  })

  it('Sapata sob flexão composta severa que gera aviso de descolamento de base', () => {
    const result = dimensionarSapata({
      fckMpa: 25,
      caa: 'II',
      nkKn: 200,
      sigmaSoloMpa: 0.2,
      aPilarCm: 20,
      bPilarCm: 20,
      mkAKnm: 80, // Momento muito alto para normal relativamente baixa
      mkBKnm: 0,
    })

    // Deve reportar ATENCAO ou REPROVADO no descolamento de base
    expect(result.status === 'ATENCAO' || result.status === 'REPROVADO').toBe(true)
    expect(result.diagnosticos.some(d => d.criterio.includes('Descolamento') && d.status === 'ATENCAO')).toBe(true)
  })
})

describe('dimensionarVigaContinua', () => {
  it('Viga contínua simétrica 15x45 que atende (Vão1=4.0m, Vão2=4.0m, q1=q2=15kN/m, fck=25MPa)', () => {
    const result = dimensionarVigaContinua({
      bCm: 15,
      hCm: 45,
      L1M: 4.0,
      L2M: 4.0,
      fckMpa: 25,
      caa: 'II',
      q1Knm: 15.0,
      q2Knm: 15.0,
      bitolaLongitudinalMm: 10,
      bitolaEstriboMm: 5.0,
      deltaRed: 0.90, // redistribuição de 10%
    })

    expect(result.status).toBe('OK')
    expect(result.detalhesTecnicos.volumeConcretoM3).toBeCloseTo(0.54, 2)
    expect(result.detalhesTecnicos.esforcos.MB).toBeLessThan(0)
    expect(result.armaduraSugerida.longitudinalVao1.quantidade).toBeGreaterThanOrEqual(2)
    expect(result.armaduraSugerida.longitudinalVao2.quantidade).toBeGreaterThanOrEqual(2)
    expect(result.armaduraSugerida.longitudinalApoio.quantidade).toBeGreaterThanOrEqual(2)
    expect(result.diagnosticos.some(d => d.criterio.includes('flexão') && d.status === 'OK')).toBe(true)
    expect(result.diagnosticos.some(d => d.criterio.includes('cisalhamento') && d.status === 'OK')).toBe(true)
  })

  it('Viga contínua assimétrica que falha por excesso de carga no apoio central', () => {
    const result = dimensionarVigaContinua({
      bCm: 12,
      hCm: 25, // Seção muito baixa
      L1M: 3.5,
      L2M: 5.5,
      fckMpa: 20,
      caa: 'II',
      q1Knm: 40.0, // Cargas altíssimas
      q2Knm: 50.0,
      bitolaLongitudinalMm: 12.5,
      bitolaEstriboMm: 6.3,
      deltaRed: 0.90,
    })

    expect(result.status).toBe('REPROVADO')
    expect(result.diagnosticos.some(d => d.criterio.includes('flexão') && d.status === 'REPROVADO')).toBe(true)
  })
})

describe('dimensionarVigaBaldrame', () => {
  it('Viga baldrame 15x40 com lastro magro que atende (Vão=3.0m, cargaParede=12kN/m, fck=25MPa)', () => {
    const result = dimensionarVigaBaldrame({
      bCm: 15,
      hCm: 40,
      comprimentoVaoM: 3.0,
      fckMpa: 25,
      caa: 'II',
      cargaParedeKnm: 12.0,
      bitolaLongitudinalMm: 10,
      bitolaEstriboMm: 5.0,
      presencaConcretoMagro: true,
    })

    expect(result.status).toBe('OK')
    expect(result.detalhesTecnicos.cobrimentoNominalCm).toBe(3.0) // CAA II viga = 3.0cm
    expect(result.armaduraSugerida.longitudinal.quantidade).toBeGreaterThanOrEqual(2)
    expect(result.armaduraSugerida.longitudinalSuperior.quantidade).toBeGreaterThanOrEqual(2)
    expect(result.diagnosticos.some(d => d.criterio.includes('Cobrimento') && d.status === 'OK')).toBe(true)
    expect(result.diagnosticos.some(d => d.criterio.includes('superior') && d.status === 'OK')).toBe(true)
  })

  it('Viga baldrame 15x40 SEM lastro magro que força cobrimento de 50mm e recalque superior', () => {
    const result = dimensionarVigaBaldrame({
      bCm: 15,
      hCm: 40,
      comprimentoVaoM: 3.0,
      fckMpa: 25,
      caa: 'II',
      cargaParedeKnm: 12.0,
      bitolaLongitudinalMm: 10,
      bitolaEstriboMm: 5.0,
      presencaConcretoMagro: false, // sem lastro
    })

    expect(result.status).toBe('OK')
    expect(result.detalhesTecnicos.cobrimentoNominalCm).toBe(5.0) // NBR 6118 exige 50mm
    expect(result.armaduraSugerida.longitudinal.quantidade).toBeGreaterThanOrEqual(2)
    expect(result.armaduraSugerida.longitudinalSuperior.quantidade).toBeGreaterThanOrEqual(2)
  })
})

describe('dimensionarLajeTrelicada', () => {
  it('Laje treliçada leve de EPS que atende sem aço adicional de reforço (Vão=2.2m, carga=1.5kN/m², TR12645)', () => {
    const result = dimensionarLajeTrelicada({
      htrCm: 12,
      hcCm: 5,
      bwCm: 12,
      beCm: 30, // EPS 30cm
      tipoEnchimento: 'EPS',
      fckMpa: 25,
      caa: 'II',
      lxM: 2.2, // vão reduzido para passar sem reforço
      cargaRevestimentoKnm2: 1.0,
      cargaVariavelKnm2: 1.5,
      trelicaAdotada: 'TR12645',
    })

    expect(result.status).toBe('OK')
    expect(result.detalhesTecnicos.dimensaoACm).toBeUndefined()
    expect(result.armaduraSugerida.flexao.quantidade).toBe(0)
    expect(result.diagnosticos.some(d => d.criterio.includes('flexão') && d.status === 'OK')).toBe(true)
  })

  it('Laje treliçada pesada de Lajota Cerâmica que exige barras adicionais de reforço', () => {
    const result = dimensionarLajeTrelicada({
      htrCm: 8,
      hcCm: 4,
      bwCm: 12,
      beCm: 20, // cerâmica 20cm
      tipoEnchimento: 'CERAMICA', // mais pesada
      fckMpa: 20,
      caa: 'II',
      lxM: 2.2, // vão adequado para flecha passar e exigir reforço fletor
      cargaRevestimentoKnm2: 1.5,
      cargaVariavelKnm2: 2.0,
      trelicaAdotada: 'TR08644',
    })

    expect(result.status).toBe('OK')
    expect(result.armaduraSugerida.flexao.quantidade).toBeGreaterThan(0) // Precisa de barras adicionais de reforço!
    expect(result.armaduraSugerida.flexao.bitolaReforçoMm).toBe(8.0)
  })
})

/**
 * Auditoria de 18/12/2026 — um teste por defeito corrigido (a tabela está em
 * `docs/planos/2026-12-17-pre-dimensionamento-estrutural.md`). Os gabaritos são das apostilas da UNESP-Bauru.
 */
describe('auditoria contra a NBR 6118', () => {
  const pilar = (p: Partial<Parameters<typeof dimensionarPilar>[0]>) =>
    dimensionarPilar({ bCm: 20, hCm: 50, comprimentoLivreM: 2.8, fckMpa: 30, caa: 'II', nkKn: 1000, bitolaLongitudinalMm: 10, ...p })
  const laje = (p: Partial<Parameters<typeof dimensionarLaje>[0]>) =>
    dimensionarLaje({ lxM: 4, lyM: 5.6, hCm: 12, fckMpa: 25, caa: 'II', cargaRevestimentoKnm2: 1, cargaVariavelKnm2: 1.5, ...p })
  const item = (r: { diagnosticos: { criterio: string }[] }, criterio: string) =>
    r.diagnosticos.find(d => d.criterio.includes(criterio)) as ReturnType<typeof dimensionarViga>['diagnosticos'][number]

  it('pilar: exemplos 2 e 3 da apostila pedem cerca de 30 cm², não 22 e 18', () => {
    expect(pilar({ comprimentoLivreM: 4.8 }).armaduraSugerida.longitudinal.areaCalculadaCm2).toBeGreaterThan(30)
    expect(pilar({ nkKn: 1400 }).armaduraSugerida.longitudinal.areaCalculadaCm2).toBeGreaterThan(28)
  })
  it('pilar: girar a seção (lado maior em b) não muda nada', () => {
    const a = pilar({})
    const b = pilar({ bCm: 50, hCm: 20 })
    expect(b.armaduraSugerida).toEqual(a.armaduraSugerida)
    expect(b.detalhesTecnicos.esforcos).toEqual(a.detalhesTecnicos.esforcos)
  })
  it('pilar: área menor que 360 cm² reprova; lado de 14 cm passa majorado por 1,25', () => {
    expect(pilar({ bCm: 15, hCm: 20, nkKn: 50 }).status).toBe('REPROVADO')
    const fino = pilar({ bCm: 14, hCm: 30, nkKn: 100, fckMpa: 25 })
    expect(fino.status).toBe('ATENCAO')
    expect(item(fino, 'Dimensões').mensagem).toContain('1.25')
  })
  it('pilar: sem seção que resista, reprova com zero barras em vez de sugerir 8 % de aço', () => {
    const r = pilar({ bCm: 20, hCm: 20, nkKn: 1500 })
    expect(r.status).toBe('REPROVADO')
    expect(r.armaduraSugerida.longitudinal.quantidade).toBe(0)
  })
  it('pilar comprido ganha barras no meio da face (espaçamento até 2b ou 40 cm)', () => {
    expect(pilar({ bCm: 19, hCm: 80, nkKn: 300 }).armaduraSugerida.longitudinal.quantidade).toBeGreaterThanOrEqual(6)
  })

  it('viga: estribo com o 0,9·d (Cortante, exemplo 1: 5,73 cm²/m → Ø 5 c/6)', () => {
    // b 14 e d 46: h = 46 + 2,5 (CAA I) + 0,5 + 0,5
    const r = dimensionarViga({ bCm: 14, hCm: 49.5, comprimentoVaoM: 5, fckMpa: 25, caa: 'I', mkKnm: 60, vkKn: 109.3, bitolaLongitudinalMm: 10, bitolaEstriboMm: 5 })
    expect(r.armaduraSugerida.transversal.espaçamentoCm).toBe(6)
  })
  it('viga sem carga e viga baixa demais devolvem números, não NaN', () => {
    const base = { bCm: 15, comprimentoVaoM: 4, fckMpa: 25, caa: 'II' as const, bitolaLongitudinalMm: 10, bitolaEstriboMm: 5 }
    const semCarga = dimensionarViga({ ...base, hCm: 40, mkKnm: 0, vkKn: 0 })
    expect(semCarga.status).toBe('OK')
    const baixa = dimensionarViga({ ...base, hCm: 4, mkKnm: 5, vkKn: 5 })
    expect(baixa.status).toBe('REPROVADO')
    expect(JSON.stringify([semCarga, baixa])).not.toMatch(/NaN|Infinity/)
  })

  it('viga contínua: o momento positivo nunca fica abaixo do engastamento perfeito (9qℓ²/128)', () => {
    const r = dimensionarVigaContinua({ bCm: 15, hCm: 50, L1M: 3, L2M: 5, fckMpa: 25, caa: 'II', q1Knm: 15, q2Knm: 15, deltaRed: 1, bitolaLongitudinalMm: 10, bitolaEstriboMm: 5 })
    expect(r.detalhesTecnicos.esforcos.MSd_pos1).toBeCloseTo((1.4 * 9 * 15 * 9) / 128, 6)
  })
  it('viga contínua: redistribuir exige linha neutra mais alta, e δ abaixo de 0,75 reprova', () => {
    const p = { bCm: 14, hCm: 35, L1M: 5, L2M: 5, fckMpa: 25, caa: 'II' as const, q1Knm: 14, q2Knm: 14, bitolaLongitudinalMm: 10, bitolaEstriboMm: 5 }
    // δ = 0,80 → x/d ≤ 0,288
    expect(item(dimensionarVigaContinua({ ...p, deltaRed: 0.8 }), 'flexão').status).toBe('REPROVADO')
    expect(item(dimensionarVigaContinua({ ...p, deltaRed: 0.7 }), 'Redistribuição').status).toBe('REPROVADO')
  })

  it('laje: a ordem dos vãos não importa', () => {
    const a = laje({})
    const b = laje({ lxM: 5.6, lyM: 4 })
    expect(b.diagnosticos).toEqual(a.diagnosticos)
    expect(b.detalhesTecnicos.pesoAcoKg).toBeCloseTo(a.detalhesTecnicos.pesoAcoKg, 9)
  })
  it('laje: o kg cobre a malha nas duas direções', () => {
    const r = laje({})
    expect(r.detalhesTecnicos.pesoAcoKg).toBeCloseTo(2 * r.armaduraSugerida.flexao.areaCalculadaCm2M * 0.785 * 4 * 5.6, 9)
  })
  it('laje: menos de 7 cm reprova, 7 só em cobertura, e a flecha é calculada', () => {
    expect(laje({ lxM: 2, lyM: 2, hCm: 6 }).status).toBe('REPROVADO')
    expect(item(laje({ lxM: 2, lyM: 2, hCm: 7 }), 'Espessura').status).toBe('ATENCAO')
    expect(item(laje({ lxM: 6, lyM: 7, hCm: 8 }), 'Deformação').status).toBe('REPROVADO')
  })
  it('laje comprida (mais de 2:1) é armada como viga de 1 m: qℓ²/8', () => {
    const r = laje({ lxM: 3, lyM: 7, hCm: 10 })
    const md = (1.4 * (2.5 + 2.5) * 9) / 8
    // As ≈ Md / (fyd · 0,95 d), d = 10 − 2,5 − 0,4
    expect(r.armaduraSugerida.flexao.areaCalculadaCm2M).toBeCloseTo((md * 100) / (43.48 * 0.957 * 7.1), 1)
  })

  it('treliçada: cortante com k = 1,6 − d, não o do Eurocode', () => {
    const r = dimensionarLajeTrelicada({ htrCm: 12, hcCm: 5, bwCm: 12, beCm: 30, tipoEnchimento: 'EPS', fckMpa: 25, caa: 'II', lxM: 3.5, cargaRevestimentoKnm2: 1, cargaVariavelKnm2: 1.5, trelicaAdotada: 'TR12645' })
    const d = 17 - 2.5 - 0.4
    const as = r.armaduraSugerida.flexao.reforçoCm2 + 2 * (Math.PI * 0.25) / 4
    const esperado = 0.25 * 0.128 * (1.6 - d / 100) * (1.2 + 40 * (as / (12 * d))) * 12 * d
    expect(parseFloat(item(r, 'cisalhamento').valorLimite)).toBeCloseTo(esperado, 1)
  })

  it('sapata: exemplo 1 da apostila — 265×205, h ≥ 61,7 e momentos na seção S1', () => {
    const r = dimensionarSapata({ fckMpa: 25, caa: 'II', nkKn: 1250, sigmaSoloMpa: 0.26, aPilarCm: 80, bPilarCm: 20 })
    expect([r.detalhesTecnicos.dimensaoACm, r.detalhesTecnicos.dimensaoBCm]).toEqual([265, 205])
    expect(r.detalhesTecnicos.alturaCm).toBe(65)
    expect(Math.abs(r.detalhesTecnicos.esforcos.mdAKnCm / 36053 - 1)).toBeLessThan(0.01)
    expect(Math.abs(r.detalhesTecnicos.esforcos.mdBKnCm / 38924 - 1)).toBeLessThan(0.01)
  })
  it('sapata: 0,2 MPa é 2 kgf/cm², e pilar pequeno com carga alta esmaga o concreto', () => {
    const r = dimensionarSapata({ fckMpa: 25, caa: 'II', nkKn: 450, sigmaSoloMpa: 0.2, aPilarCm: 20, bPilarCm: 20 })
    expect(item(r, 'Tensão máxima').mensagem).toContain('2.04 kgf/cm²')
    const esmaga = dimensionarSapata({ fckMpa: 20, caa: 'II', nkKn: 3000, sigmaSoloMpa: 1, aPilarCm: 20, bPilarCm: 20 })
    expect(item(esmaga, 'Compressão diagonal').status).toBe('REPROVADO')
  })
})
