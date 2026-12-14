/**
 * O LOTE PELO LEVANTAMENTO TOPOGRÁFICO — contorno E cota exatos (L2, 14/12/2026).
 *
 * Pedido do usuário: *"o primeiro mais importante é o lote criado atraves de topografica, pois alem do contorno exato
 * também traz a elevação exata."* E, na pergunta do plano, a cota: *"Ponto que eu escolher"* — o usuário escolhe um
 * vértice do lote ou uma RN do arquivo; a cota desse ponto é a elevação do pavimento em que o lote entra, e as demais
 * ficam guardadas relativas a ela.
 *
 * O contorno chega de `importarPontos` (`ContornoImportado`) já com nome, código e cota de cada vértice. Daqui saem:
 * - as REFERÊNCIAS que a tela oferece (vértices com cota + RN do arquivo) e a sugerida;
 * - os COMANDOS do lote, num lote só (um Ctrl+Z): o lote antigo (se o usuário escolheu substituir), as divisas, os
 *   vértices com nome/tipo/cota e a cota do zero do desenho (`SetOrigemDoProjeto`).
 *
 * Puro. Plano: `docs/planos/2026-12-14-lote-topografia-e-origem.md` (fase L2).
 */
import type { BlueprintModel, Command, ObjectId } from './blueprintKernel';
import type { ContornoImportado, PontoImportado, VerticeDoContorno } from './blueprintTopografiaImportacao';
import { comandosDoTerreno } from './blueprintLoteDeLinhas';

/** Um ponto cuja cota pode ser a do pavimento: vértice do lote ou RN (referência de nível) do arquivo. */
export interface ReferenciaDeCota {
  /** "M1", "Vértice 3", "RN-1 (RN)". */
  rotulo: string;
  cotaM: number;
  origem: 'VERTICE' | 'RN';
  /** Vértice materializado (tipo M): o que o topógrafo amarra — a sugestão. */
  marco?: boolean;
}

const CODIGO_DE_RN = /^RN\b|^RN[-_ ]?\d/i;

/** A referência de nível do arquivo: o ponto com código ou nome RN. */
function ehRn(p: { nome?: string; codigo?: string }): boolean {
  return CODIGO_DE_RN.test(p.codigo?.trim() ?? '') || CODIGO_DE_RN.test(p.nome?.trim() ?? '');
}

/**
 * GeoINCRA (NTGIR): M = marco, P = ponto, V = virtual — pelo código ou pelo nome no padrão `XXXX-M-0001` / `M1`.
 * Sem padrão reconhecível, sem tipo (não se chuta).
 */
const PADRAO_DE_VERTICE = /(?:^|-)([MPV])-?\d/i;

export function tipoDoVertice(v: { nome?: string; codigo?: string }): 'M' | 'P' | 'V' | null {
  for (const t of [v.codigo, v.nome]) {
    const m = t?.trim().match(PADRAO_DE_VERTICE);
    if (m) return m[1].toUpperCase() as 'M' | 'P' | 'V';
  }
  return null;
}

/**
 * O nome do vértice. No PNEZD da estação total a primeira coluna é o NÚMERO do ponto ("17") e o código traz o marco
 * ("M1"): código com cara de vértice (M1, P-0002, ABCD-M-0001) é o nome; senão, o nome do arquivo.
 */
export function nomeDoVertice(v: { nome?: string; codigo?: string }): string | null {
  const codigo = v.codigo?.trim();
  if (codigo && PADRAO_DE_VERTICE.test(codigo)) return codigo;
  return v.nome?.trim() || codigo || null;
}

const rotuloDoVertice = (v: VerticeDoContorno, i: number) => nomeDoVertice(v) ?? `Vértice ${i + 1}`;

/** As cotas que a tela oferece como referência: os vértices do lote com cota, depois as RN do arquivo. */
export function referenciasDeCota(contorno: ContornoImportado, pontos: readonly PontoImportado[]): ReferenciaDeCota[] {
  const refs: ReferenciaDeCota[] = [];
  contorno.pontos.forEach((v, i) => {
    if (v.cotaM !== undefined && Number.isFinite(v.cotaM)) {
      refs.push({ rotulo: rotuloDoVertice(v, i), cotaM: v.cotaM, origem: 'VERTICE', ...(tipoDoVertice(v) === 'M' ? { marco: true } : {}) });
    }
  });
  for (const p of pontos) {
    if (!ehRn(p) || !Number.isFinite(p.cotaM)) continue;
    // O código "RN-1" diz mais que o número do ponto ("22").
    const codigo = p.codigo?.trim();
    refs.push({ rotulo: `${codigo && CODIGO_DE_RN.test(codigo) ? codigo : p.nome?.trim() || codigo} (RN)`, cotaM: p.cotaM, origem: 'RN' });
  }
  return refs;
}

/**
 * A referência sugerida (índice em `refs`), ou -1 sem nenhuma. O plano dizia "o meio da frente", mas o lote que está
 * entrando ainda não tem frente marcada (o papel de cada lado vem depois, no Quadro de divisas): fica o primeiro MARCO
 * (M), que é o vértice materializado — o que o topógrafo amarra —, ou o primeiro vértice com cota, ou a primeira RN.
 */
export function referenciaSugerida(refs: readonly ReferenciaDeCota[]): number {
  const marco = refs.findIndex((r) => r.marco);
  return marco >= 0 ? marco : refs.length > 0 ? 0 : -1;
}

/** A cota do zero do desenho com a referência no pavimento: cota escolhida − elevação do pavimento (mm → m), em mm. */
export function cotaDoZeroPelaReferencia(model: BlueprintModel, levelId: ObjectId, referencia: { cotaM: number }): number {
  const elevacaoM = (model.levels.find((l) => l.id === levelId)?.elevationMm ?? 0) / 1000;
  return Math.round((referencia.cotaM - elevacaoM) * 1000) / 1000;
}

/**
 * O zero do desenho já tem cota e a nova é outra (mais de 1 mm): o que a tela pergunta — manter ou trocar. `null` = não
 * há o que perguntar (sem cota anterior, ou a mesma).
 */
export function conflitoDaCotaDoZero(model: BlueprintModel, novaM: number): { atualM: number; novaM: number } | null {
  const atualM = model.origemDoProjeto?.cotaM;
  if (atualM == null || Math.abs(atualM - novaM) < 0.001) return null;
  return { atualM, novaM };
}

/**
 * Os comandos do lote pelo levantamento, num lote só. `cotaDoZeroM`: a cota do zero do desenho a gravar (já decidida
 * — `cotaDoZeroPelaReferencia`, ou `null` para não mexer). `origemNoArquivo` (L3): o levantamento define o ponto de
 * origem do projeto — o ponto do arquivo (m) que foi para o zero do desenho.
 */
export function comandosDoLoteDaTopografia(
  model: BlueprintModel,
  levelId: ObjectId,
  contorno: ContornoImportado,
  opcoes: {
    substituir: boolean;
    apagarMuros?: boolean;
    cotaDoZeroM: number | null;
    referencia?: string | null;
    origemNoArquivo?: { xM: number; yM: number } | null;
  },
): Command[] {
  const cmds = comandosDoTerreno(model, levelId, contorno.pontos, { substituir: opcoes.substituir, apagarMuros: opcoes.apagarMuros });
  contorno.pontos.forEach((v, i) => {
    const temCota = v.cotaM !== undefined && Number.isFinite(v.cotaM);
    const nome = nomeDoVertice(v);
    if (!nome && !temCota) return;
    const tipo = tipoDoVertice(v);
    cmds.push({
      type: 'SetVerticeDoTerreno',
      // A âncora é o canto da divisa, arredondado como `comandosDoTerreno` arredonda.
      ponto: { x: Math.round(v.x), y: Math.round(v.y) },
      nome: nome ?? `P${i + 1}`,
      ...(tipo ? { tipo } : {}),
      ...(temCota ? { cotaM: v.cotaM } : {}),
      metodo: 'levantamento topográfico',
    });
  });
  const noArquivo = opcoes.origemNoArquivo;
  if (opcoes.cotaDoZeroM !== null || noArquivo) {
    cmds.push({
      type: 'SetOrigemDoProjeto',
      origem: {
        ...(model.origemDoProjeto ?? {}),
        ...(opcoes.cotaDoZeroM !== null ? { cotaM: opcoes.cotaDoZeroM } : {}),
        ...(noArquivo ? { noArquivo: { xM: noArquivo.xM, yM: noArquivo.yM, sistema: 'LOCAL' as const } } : {}),
        definidaPor: `Levantamento${opcoes.referencia ? ` — ${opcoes.referencia}` : ''}`,
      },
    });
  }
  return cmds;
}
