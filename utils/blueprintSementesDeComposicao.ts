/**
 * SEMENTES DOS MODELOS DE COMPOSIÇÃO (13/12/2026, `docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md` §8).
 *
 * "Semear padrões" nas abas de Construção (Paredes, Pisos, Forros, Revestimentos, Estrutura, Coberturas) cria estes
 * modelos e, se faltarem, os MATERIAIS da biblioteca que as camadas citam (código interno `INT-*`, custo zero — a
 * organização preenche). Medidas de pré-projeto residencial, não norma: a externa leva reboco mais grosso que a
 * interna (NBR 13749 pede 20–30 mm fora e 5–20 mm dentro). A PAREDE vai do reboco ao reboco — o acabamento (pintura,
 * cerâmica) é do ambiente (resposta do usuário, 13/12); pintura conta 1 mm onde aparece (milímetro inteiro).
 * Quem tem outro padrão edita o modelo — tudo aqui é ponto de partida.
 */
import type { CamadaParede, FuncaoCamada } from './blueprintKernel';
import { MATERIAIS_SEMENTE } from './blueprintMateriais';
import type { SementeDeTipo } from './blueprintCatalogoDeTipos';

const c = (itemCode: string, descricao: string, espessuraMm: number, funcao: FuncaoCamada): CamadaParede => ({ itemCode, descricao, espessuraMm, funcao });

const PINTURA = c('INT-PINTURA-ACRILICA', 'Pintura acrílica', 1, 'ACABAMENTO');
const CHAPISCO = c('INT-CHAPISCO', 'Chapisco', 5, 'REVESTIMENTO');
const reboco = (mm: number) => c('INT-REBOCO', 'Emboço / reboco', mm, 'REVESTIMENTO');
const blocoCeramico = (cm: number) => c(`INT-BLOCO-CER-${cm}`, `Bloco cerâmico ${cm}×19×39`, cm * 10, 'VEDACAO');
const blocoDeConcreto = (cm: number) => c(`INT-BLOCO-CONC-${cm}`, `Bloco de concreto ${cm}×19×39`, cm * 10, 'VEDACAO');
const PLACA_ST = (mm: number) => c('INT-PLACA-ST', 'Placa de gesso ST', mm, 'ACABAMENTO');
const PLACA_RU = (mm: number) => c('INT-PLACA-RU', 'Placa de gesso RU (resistente à umidade)', mm, 'ACABAMENTO');
const MONTANTE = c('INT-MONTANTE-70', 'Montante de aço 70 mm e câmara', 70, 'CAMARA_AR');
const CONTRAPISO = c('INT-CONTRAPISO', 'Contrapiso', 30, 'REVESTIMENTO');
const ARGAMASSA_COLANTE = c('INT-ARGAMASSA-COLANTE', 'Argamassa colante', 5, 'REVESTIMENTO');
const CERAMICA = c('INT-CERAMICA', 'Cerâmica', 8, 'ACABAMENTO');

/** Alvenaria: as camadas da face EXTERNA para a INTERNA, sem acabamento; a camada que varia (o bloco) é a do meio. */
const alvenaria = (bloco: CamadaParede, reb: number): CamadaParede[] => [reboco(reb), CHAPISCO, bloco, CHAPISCO, reboco(20)];

export const SEMENTES_DE_COMPOSICAO: readonly SementeDeTipo[] = [
  // ── Paredes ────────────────────────────────────────────────────────────────
  ...[9, 14, 19].map((cm): SementeDeTipo => ({
    nome: `Alvenaria cerâmica ${cm} — externa`,
    propriedades: { familia: 'PAREDE', funcaoDaParede: 'EXTERNA', camadas: alvenaria(blocoCeramico(cm), 25), camadaQueVaria: 2, grupo: 'Alvenaria cerâmica — externa' },
  })),
  ...[9, 14, 19].map((cm): SementeDeTipo => ({
    nome: `Alvenaria cerâmica ${cm} — interna`,
    propriedades: { familia: 'PAREDE', funcaoDaParede: 'INTERNA', camadas: alvenaria(blocoCeramico(cm), 20), camadaQueVaria: 2, grupo: 'Alvenaria cerâmica — interna' },
  })),
  ...[14, 19].map((cm): SementeDeTipo => ({
    nome: `Bloco de concreto ${cm}`,
    propriedades: { familia: 'PAREDE', funcaoDaParede: 'EXTERNA', camadas: alvenaria(blocoDeConcreto(cm), 20), camadaQueVaria: 2, grupo: 'Bloco de concreto' },
  })),
  // Drywall: a placa de 12,5 mm vira 12 + 13 (milímetro inteiro), a soma é a nominal.
  { nome: 'Drywall 95 — placa ST', propriedades: { familia: 'PAREDE', funcaoDaParede: 'INTERNA', camadas: [PLACA_ST(13), MONTANTE, PLACA_ST(12)], grupo: 'Drywall' } },
  { nome: 'Drywall 120 — placa RU', propriedades: { familia: 'PAREDE', funcaoDaParede: 'INTERNA', camadas: [PLACA_RU(12), PLACA_RU(13), MONTANTE, PLACA_RU(13), PLACA_RU(12)], grupo: 'Drywall' } },
  ...[10, 12].map((cm): SementeDeTipo => ({
    nome: `Parede de concreto ${cm}`,
    propriedades: { familia: 'PAREDE', funcaoDaParede: 'INTERNA', camadas: [c('INT-CONCRETO', 'Concreto armado', cm * 10, 'ESTRUTURAL')], camadaQueVaria: 0, grupo: 'Parede de concreto' },
  })),
  // ── Pisos (de baixo para cima) ─────────────────────────────────────────────
  { nome: 'Piso cerâmico sobre contrapiso', propriedades: { familia: 'PISO', camadas: [CONTRAPISO, ARGAMASSA_COLANTE, CERAMICA] } },
  { nome: 'Porcelanato sobre contrapiso', propriedades: { familia: 'PISO', camadas: [CONTRAPISO, ARGAMASSA_COLANTE, c('INT-PORCELANATO', 'Porcelanato', 10, 'ACABAMENTO')] } },
  { nome: 'Laminado sobre contrapiso', propriedades: { familia: 'PISO', camadas: [CONTRAPISO, c('INT-MANTA-ACUSTICA', 'Manta acústica', 2, 'ISOLAMENTO'), c('INT-LAMINADO', 'Piso laminado', 8, 'ACABAMENTO')] } },
  // ── Forros (de cima para baixo) ────────────────────────────────────────────
  { nome: 'Forro de gesso liso', propriedades: { familia: 'FORRO', camadas: [c('INT-GESSO', 'Placa de gesso', 13, 'ACABAMENTO'), PINTURA], rebaixoMm: 100 } },
  { nome: 'Forro de drywall rebaixado', propriedades: { familia: 'FORRO', camadas: [PLACA_ST(13), PINTURA], rebaixoMm: 200 } },
  { nome: 'Pintura na laje', propriedades: { familia: 'FORRO', camadas: [PINTURA], rebaixoMm: 0 } },
  // ── Revestimentos de parede (da parede para fora) ──────────────────────────
  { nome: 'Pintura acrílica', propriedades: { familia: 'REVESTIMENTO', camadas: [PINTURA], alturaMm: null } },
  { nome: 'Cerâmica até o teto', propriedades: { familia: 'REVESTIMENTO', camadas: [ARGAMASSA_COLANTE, CERAMICA], alturaMm: null } },
  { nome: 'Barrado cerâmico 1,50 m', propriedades: { familia: 'REVESTIMENTO', camadas: [ARGAMASSA_COLANTE, CERAMICA], alturaMm: 1500 } },
  // ── Estrutura com material ─────────────────────────────────────────────────
  { nome: 'Pilar 19×40 · concreto C25', propriedades: { familia: 'ESTRUTURA', kind: 'PILAR', larguraMm: 190, profundidadeMm: 400, alturaMm: 2800, baseMm: 0, circular: false, itemCode: 'INT-CONCRETO-C25', descricao: 'Concreto fck 25 MPa' } },
  { nome: 'Viga 19×50 · concreto C30', propriedades: { familia: 'ESTRUTURA', kind: 'VIGA', larguraMm: 190, profundidadeMm: 500, alturaMm: 500, baseMm: 2300, circular: false, itemCode: 'INT-CONCRETO-C30', descricao: 'Concreto fck 30 MPa' } },
  // ── Coberturas (de cima para baixo; a espessura é a soma) ──────────────────
  {
    nome: 'Cobertura de telha cerâmica 30 %',
    propriedades: { familia: 'TELHADO', inclinacaoPct: 30, baseMm: 2800, espessuraMm: 150, camadas: [c('INT-TELHA-CERAMICA', 'Telha cerâmica', 20, 'REVESTIMENTO'), c('INT-MADEIRAMENTO', 'Madeiramento (ripa, caibro e terça)', 130, 'ESTRUTURAL')] },
  },
  {
    nome: 'Cobertura de fibrocimento 10 %',
    propriedades: { familia: 'TELHADO', inclinacaoPct: 10, baseMm: 2800, espessuraMm: 106, camadas: [c('INT-TELHA-FIBROCIMENTO', 'Telha de fibrocimento', 6, 'REVESTIMENTO'), c('INT-MADEIRAMENTO', 'Madeiramento (ripa, caibro e terça)', 100, 'ESTRUTURAL')] },
  },
  {
    nome: 'Laje impermeabilizada 2 %',
    propriedades: {
      familia: 'TELHADO',
      inclinacaoPct: 2,
      baseMm: 2800,
      espessuraMm: 134,
      camadas: [c('INT-IMPERMEABILIZACAO', 'Manta asfáltica', 4, 'ISOLAMENTO'), c('INT-CONTRAPISO', 'Regularização', 30, 'REVESTIMENTO'), c('INT-CONCRETO', 'Concreto armado', 100, 'ESTRUTURAL')],
    },
  },
];

/** Os códigos de material que as sementes citam (camadas e material da peça), sem repetir, na ordem em que aparecem. */
export function codigosDasSementes(sementes: readonly SementeDeTipo[]): string[] {
  const codigos: string[] = [];
  for (const s of sementes) {
    const p = s.propriedades as { camadas?: readonly CamadaParede[]; itemCode?: string };
    for (const codigo of [...(p.camadas ?? []).map((x) => x.itemCode), p.itemCode ?? '']) {
      if (codigo && !codigos.includes(codigo)) codigos.push(codigo);
    }
  }
  return codigos;
}

/**
 * Os materiais semente que as sementes citam e a organização ainda não tem — é o que "Semear padrões" cria junto com
 * os modelos. Idempotente: com todos lá, lista vazia. Código citado que não é semente (não deveria existir) fica de
 * fora: o modelo nasce com o código e o quantitativo aponta a divergência, como faz com qualquer código desconhecido.
 */
export function materiaisQueFaltamParaAsSementes(sementes: readonly SementeDeTipo[], codigosExistentes: ReadonlySet<string>): (typeof MATERIAIS_SEMENTE)[number][] {
  const citados = new Set(codigosDasSementes(sementes));
  return MATERIAIS_SEMENTE.filter((m) => citados.has(m.codigo) && !codigosExistentes.has(m.codigo));
}
