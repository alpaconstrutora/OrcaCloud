import { describe, it, expect } from 'vitest'
import {
  armaduraPilarRetangular,
  aswPorCm,
  coeficientesDePlacaApoiada,
  fatorDeFlechaDiferida,
  flexaoSimples,
  inerciaEquivalente,
  inerciaFissurada,
  moduloSecanteKnCm2,
  momentoDeFissuracao,
  momentoResistenteComNormal,
  momentosDoPilar,
  taxaMinimaDeFlexao,
  vrd2,
} from '../utils/concretoArmado'

/**
 * Gabarito: exemplos resolvidos das apostilas da UNESP-Bauru (P. S. Bastos): Pilares, Vigas, Cortante e Lajes.
 */
const perto = (valor: number, gabarito: number, pct: number) =>
  expect(Math.abs(valor - gabarito) / gabarito, `${valor} × gabarito ${gabarito}`).toBeLessThanOrEqual(pct / 100)

describe('pilar — momentos totais (15.8.3.3.2 e 11.3.3.4.3)', () => {
  it('Pilares, 13.1.1: 20×50, 280 cm, C30, Nd 1400 → 5.320 kN·cm na largura e 4.200 no comprimento', () => {
    const m = momentosDoPilar({ ladoCm: 20, outroLadoCm: 50, leCm: 280, fckMpa: 30, ndKn: 1400 })
    expect(m.lambda).toBeCloseTo(48.5, 1)
    expect(m.e1Cm).toBeCloseTo(2.1, 6)
    perto(m.mdTotKnCm, 5320, 1)
    expect(momentosDoPilar({ ladoCm: 50, outroLadoCm: 20, leCm: 280, fckMpa: 30, ndKn: 1400 }).mdTotKnCm).toBeCloseTo(4200, 6)
  })
  it('13.1.2 (480 cm) → 9.940 e 13.1.3 (Nd 1960) → 6.841 kN·cm', () => {
    perto(momentosDoPilar({ ladoCm: 20, outroLadoCm: 50, leCm: 480, fckMpa: 30, ndKn: 1400 }).mdTotKnCm, 9940, 1)
    perto(momentosDoPilar({ ladoCm: 20, outroLadoCm: 50, leCm: 280, fckMpa: 30, ndKn: 1960 }).mdTotKnCm, 6841, 1)
  })
})

describe('pilar — interação normal × momento (17.2.2)', () => {
  const secao = { ladoCm: 20, outroLadoCm: 50, dLinhaCm: 4, fckMpa: 30, camadas: 2 }
  const base = 1000 * (3 / 1.4) // Ac·fcd, kN

  it.each([
    // Nd, Md, As da apostila (ábaco lido a duas casas), As de um modelo de fibras independente feito na auditoria
    [1400, 5320, 10.84, 10.38],
    [1400, 9940, 31.03, 31.16],
    [1960, 6841, 29.56, 28.29],
  ])('Nd %s e Md %s → As da apostila %s a ±5 %% e do modelo de fibras %s', (ndKn, mdKnCm, livro, fibras) => {
    const area = armaduraPilarRetangular({ ...secao, ndKn, mdKnCm })!
    perto(area, livro, 5)
    perto(area, fibras, 0.2)
  })

  it('compressão centrada: a conta de mão, com o aço a 2 ‰ (420 MPa)', () => {
    const nd = 0.85 * base + 10 * 42
    perto(armaduraPilarRetangular({ ...secao, ndKn: nd, mdKnCm: 0 })!, 10, 0.5)
  })

  it('normal zero: cai na flexão simples com duas camadas iguais (a menos de 10 %)', () => {
    const md = 4000
    const asSimples = flexaoSimples({ bCm: 50, dCm: 16, mdKnCm: md, fckMpa: 30 })!.asCm2
    const porFace = armaduraPilarRetangular({ ...secao, ndKn: 0, mdKnCm: md })! / 2
    expect(porFace).toBeLessThanOrEqual(asSimples * 1.01)
    expect(porFace).toBeGreaterThan(asSimples * 0.9)
  })

  it('o momento resistente na área achada é o pedido, e mais aço nunca resiste menos', () => {
    const area = armaduraPilarRetangular({ ...secao, ndKn: 0.65 * base, mdKnCm: 0.23 * base * 20 })!
    perto(momentoResistenteComNormal({ ...secao, asCm2: area, ndKn: 0.65 * base })!, 0.23 * base * 20, 0.5)
    let anterior = -1
    for (let a = 0; a <= 40; a += 2) {
      const m = momentoResistenteComNormal({ ...secao, asCm2: a, ndKn: 0.65 * base })!
      expect(m).toBeGreaterThanOrEqual(anterior)
      anterior = m
    }
  })

  it('seção que não passa nem com 4 % de aço devolve null', () => {
    expect(armaduraPilarRetangular({ ...secao, ndKn: 3 * base, mdKnCm: 0 })).toBeNull()
  })
})

describe('viga', () => {
  it('Vigas, 16.12: 20×80, d 77, C20, Md 35.000 → 12,27 cm² e x/d 0,35', () => {
    const r = flexaoSimples({ bCm: 20, dCm: 77, mdKnCm: 35000, fckMpa: 20 })!
    perto(r.asCm2, 12.27, 1.5)
    expect(r.xSobreD).toBeCloseTo(0.35, 1)
  })
  it('momento zero não pede aço; momento impossível devolve null', () => {
    expect(flexaoSimples({ bCm: 15, dCm: 36, mdKnCm: 0, fckMpa: 25 })).toEqual({ xCm: 0, xSobreD: 0, asCm2: 0 })
    expect(flexaoSimples({ bCm: 12, dCm: 16, mdKnCm: 20000, fckMpa: 20 })).toBeNull()
  })
  it('Cortante, exemplo 1: 14×46, C25, VSd 153 → VRd2 279,5 kN e 5,73 cm²/m', () => {
    perto(vrd2({ bCm: 14, dCm: 46, fckMpa: 25 }), 279.5, 0.5)
    perto(aswPorCm({ bCm: 14, dCm: 46, fckMpa: 25, vdKn: 153 }).calculada * 100, 5.73, 0.5)
    perto(aswPorCm({ bCm: 14, dCm: 46, fckMpa: 25, vdKn: 10 }).adotada * 100, 1.44, 0.5)
  })
  it('Vigas, 16.12: Ecs, Mr, III, rigidez equivalente e flecha final do exemplo', () => {
    const ecs = moduloSecanteKnCm2(20, 1.2)
    perto(ecs, 2554.5, 0.1)
    const ic = (20 * 80 ** 3) / 12
    const mr = momentoDeFissuracao({ alfa: 1.5, fckMpa: 20, icCm4: ic, ytCm: 40 })
    perto(mr, 7072, 0.5)
    const iii = inerciaFissurada({ bCm: 20, dCm: 77, asCm2: 12.6, ecsKnCm2: ecs })
    perto(iii, 383483, 0.5)
    const ieq = inerciaEquivalente({ icCm4: ic, iiiCm4: iii, mrKnCm: mr, maKnCm: 16250 })
    perto(ecs * ieq, 1_078_538_307, 0.5)
    const imediata = (5 * 0.13 * 1000 ** 4) / (384 * ecs * ieq)
    perto(imediata * (1 + fatorDeFlechaDiferida()), 3.64, 0.5)
  })
  it('inércia fissurada em T: com a linha neutra na mesa é a retangular de largura bf', () => {
    const ecs = moduloSecanteKnCm2(25)
    const t = inerciaFissurada({ bCm: 42, bwCm: 12, hfCm: 5, dCm: 14, asCm2: 0.7, ecsKnCm2: ecs })
    expect(t).toBeCloseTo(inerciaFissurada({ bCm: 42, dCm: 14, asCm2: 0.7, ecsKnCm2: ecs }), 6)
    // Mesa fina e muito aço: a neutra desce para a alma e a inércia fica entre a da alma e a da mesa cheia.
    const naAlma = inerciaFissurada({ bCm: 42, bwCm: 12, hfCm: 3, dCm: 25, asCm2: 8, ecsKnCm2: ecs })
    expect(naAlma).toBeLessThan(inerciaFissurada({ bCm: 42, dCm: 25, asCm2: 8, ecsKnCm2: ecs }))
    expect(naAlma).toBeGreaterThan(inerciaFissurada({ bCm: 12, dCm: 25, asCm2: 8, ecsKnCm2: ecs }))
  })
  it('taxa mínima da Tabela 17.3', () => {
    expect([20, 25, 30, 35, 40, 50].map(taxaMinimaDeFlexao)).toEqual([0.0015, 0.0015, 0.0015, 0.00164, 0.00179, 0.00208])
  })
})

describe('placa apoiada nos quatro lados', () => {
  // Tabela A-8 (Bares/Pinheiro), laje tipo 1: M = μ·p·ℓx²/100. A tabela foi feita com Poisson 0,15.
  it.each([[1, 4.23, 4.23], [1.2, 5.75, 4.22], [1.5, 7.72, 3.89], [1.8, 9.16, 3.47], [2, 9.91, 3.16]])(
    'λ = %s → μx %s e μy %s',
    (lambda, mux, muy) => {
      const c = coeficientesDePlacaApoiada(lambda, 0.15)
      perto(c.mx * 100, mux, 1)
      perto(c.my * 100, muy, 2)
    },
  )
  it('Timoshenko, Poisson 0,3: quadrada 0,0479 e flecha 0,00406', () => {
    const c = coeficientesDePlacaApoiada(1, 0.3)
    perto(c.mx, 0.0479, 0.5)
    perto(c.flecha, 0.00406, 0.5)
  })
  it('o padrão é o Poisson da norma, 0,2 (8.2.9), e a soma das direções não inverte', () => {
    expect(coeficientesDePlacaApoiada(1)).toEqual(coeficientesDePlacaApoiada(1, 0.2))
    expect(coeficientesDePlacaApoiada(1.5).mx).toBeGreaterThan(coeficientesDePlacaApoiada(1.5).my)
  })
})
