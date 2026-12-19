/**
 * PROJETO EXECUTIVO ELÉTRICO com ART — F7 do pré-dimensionamento (13/09/2026).
 *
 * ─── O QUE O SOFTWARE FAZ, E O QUE NÃO FAZ ──────────────────────────────────
 *
 * O mesmo molde da topografia (`blueprintTopografiaExecutivo.ts`): nenhum
 * programa emite projeto — quem emite é o responsável técnico, com registro
 * no conselho e ART/RRT recolhida. O que mora aqui é o FLUXO:
 *
 * 1. o responsável se identifica;
 * 2. as VERIFICAÇÕES são reunidas: cada regra da Conferência NBR 5410 sem
 *    falta, o pré-dimensionamento de cada circuito e de cada quadro sem
 *    falta, nenhum ponto sem potência, nenhum circuito sem tensão;
 * 3. só com tudo atendido o projeto é EMITIDO: o registro fica imutável,
 *    amarrado ao hash do DESENHO (o canônico do kernel) e ao hash das
 *    HIPÓTESES — mudou uma tomada ou o método de instalação, a emissão deixa
 *    de valer e a tela diz.
 *
 * Puro: modelo, hipóteses e conferência entram; verificações e texto saem.
 */
import { sha256, snapshotHash, stableStringify, type BlueprintModel } from './blueprintKernel';
import { drsDoQuadro as drsDoQuadroKernel, rotuloDoDPS, rotuloDoDR } from './blueprintKernel';
import { TIPOS_DE_INFRAESTRUTURA_ELETRICA } from './blueprintKernel';
import { entradaDoQuadro, rotuloDaEntrada } from './blueprintEntradaDeEnergia';
import { KERNEL_VERSION } from './blueprintKernel';
import type { ConferenciaNbr5410 } from './blueprintNbr5410';
import type { ResponsavelTecnico } from './blueprintTopografiaExecutivo';
import {
  preDimensionarQuadroCompleto,
  type HipotesesEletricas,
  type PreDimensionamentoDoQuadro,
} from './blueprintEletricaDimensionamento';
import { ROTULO_DA_EXPOSICAO, fatorDeDiversidade, limiteQuedaTotalEfetivoPct } from './blueprintEletricaDimensionamento';

export interface VerificacaoEletrica {
  /** Grupo para a tela agrupar. */
  grupo: 'RESPONSAVEL' | 'DADOS' | 'NORMA' | 'CIRCUITOS' | 'QUADROS';
  item: string;
  norma: string;
  exigido: string;
  obtido: string;
  atende: boolean;
}

export interface ResultadoEletricoExecutivo {
  verificacoes: VerificacaoEletrica[];
  quadros: PreDimensionamentoDoQuadro[];
  podeEmitir: boolean;
  pendencias: string[];
}

const n1 = (v: number) => v.toFixed(1).replace('.', ',');
/** Seção como se lê: "2,5 mm²" — vírgula; `—` quando não há. */
const mm2 = (v: number | null | undefined) => (v == null ? '—' : String(v).replace('.', ','));

/** As verificações que a emissão exige — todas têm de atender. */
export function verificacoesEletricas(
  model: BlueprintModel,
  hip: HipotesesEletricas,
  responsavel: ResponsavelTecnico,
  conferencia: ConferenciaNbr5410,
): ResultadoEletricoExecutivo {
  const v: VerificacaoEletrica[] = [];

  // 1. Responsável.
  const temResp = !!responsavel.nome.trim() && !!responsavel.registro.trim();
  v.push({ grupo: 'RESPONSAVEL', item: 'Responsável técnico identificado', norma: 'Lei 5.194 / 12.378', exigido: 'nome e registro', obtido: temResp ? `${responsavel.nome} (${responsavel.conselho} ${responsavel.registro})` : 'incompleto', atende: temResp });
  const temArt = !!responsavel.artNumero.trim() && !!responsavel.artData.trim();
  v.push({ grupo: 'RESPONSAVEL', item: `${responsavel.conselho === 'CAU' ? 'RRT' : 'ART'} recolhida`, norma: 'Res. CONFEA 1.025 / CAU', exigido: 'número e data', obtido: temArt ? `nº ${responsavel.artNumero} em ${responsavel.artData.split('-').reverse().join('/')}` : 'não informada', atende: temArt });

  // 2. Dados completos — sem eles o cálculo é parcial e a emissão mentiria.
  const pontos = (model.terminais ?? []).filter((t) => t.disciplina === 'ELETRICA');
  const semPotencia = pontos.filter((t) => t.potenciaW == null && t.tipoEletrico !== 'INTERRUPTOR').length;
  v.push({ grupo: 'DADOS', item: 'Todo ponto com potência declarada', norma: '9.5.2 (VA por ponto)', exigido: '0 sem potência', obtido: `${semPotencia} sem potência`, atende: semPotencia === 0 });
  // E4.3: infraestrutura (terra, caixa, entrada, medidor) não pede circuito.
  const semCircuito = pontos.filter((t) => !t.circuitoId && t.tipoEletrico !== 'INTERRUPTOR' && !(t.tipoEletrico && TIPOS_DE_INFRAESTRUTURA_ELETRICA.has(t.tipoEletrico))).length;
  v.push({ grupo: 'DADOS', item: 'Todo ponto em circuito', norma: '4.2.5 (divisão)', exigido: '0 fora de circuito', obtido: `${semCircuito} fora de circuito`, atende: semCircuito === 0 });
  const circuitos = model.circuitos ?? [];
  const semTensao = circuitos.filter((c) => !c.tensaoV).length;
  v.push({ grupo: 'DADOS', item: 'Todo circuito com tensão declarada', norma: '—', exigido: '0 sem tensão', obtido: `${semTensao} sem tensão`, atende: circuitos.length > 0 && semTensao === 0 });
  const semDeclaracao = circuitos.filter((c) => c.secaoMm2 == null || c.disjuntorA == null).length;
  v.push({ grupo: 'DADOS', item: 'Todo circuito com seção e disjuntor declarados', norma: '6.2.6 / 5.3.4', exigido: '0 sem declaração', obtido: `${semDeclaracao} sem seção ou disjuntor`, atende: circuitos.length > 0 && semDeclaracao === 0 });

  // 3. As regras da conferência, uma verificação por regra.
  for (const r of conferencia.regras) {
    // PRE-DIM e 6.2.7.1 entram por circuito e por quadro no grupo 4 abaixo —
    // repetir aqui contaria a mesma falta duas vezes.
    if (r.codigo === 'SUGERIDAS' || r.codigo === 'PRE-DIM' || r.codigo === '6.2.7.1') continue;
    const faltas = r.achados.filter((a) => a.nivel === 'FALTA');
    v.push({ grupo: 'NORMA', item: r.titulo, norma: r.codigo === 'ENTRADA' ? 'Padrão de entrada (concessionária — hipótese)' : `NBR 5410 ${r.codigo}`, exigido: 'sem falta', obtido: faltas.length === 0 ? (r.naoAvaliado.length ? 'sem falta (parcial)' : 'sem falta') : `${faltas.length} falta(s)`, atende: faltas.length === 0 });
  }
  const sugeridas = pontos.filter((t) => t.sugerida).length;
  v.push({ grupo: 'DADOS', item: 'Nenhum ponto em posição sugerida', norma: '—', exigido: '0 sugeridos', obtido: `${sugeridas} sugerido(s)`, atende: sugeridas === 0 });

  // 4. Pré-dimensionamento por quadro e por circuito.
  const quadros = (model.quadros ?? [])
    .map((q) => preDimensionarQuadroCompleto(model, q.id, hip))
    .filter((q): q is PreDimensionamentoDoQuadro => !!q);
  for (const q of quadros) {
    for (const c of q.circuitos) {
      const faltas = c.achados.filter((a) => a.nivel === 'FALTA');
      const ok = c.ibA != null && faltas.length === 0;
      v.push({
        grupo: 'CIRCUITOS',
        item: `${q.nome} · ${c.nome}`,
        norma: 'Tab. 36/47 · 5.3.4.1 · 6.2.7',
        exigido: 'seção, disjuntor e queda atendidos',
        obtido: c.ibA == null ? 'não calculado' : faltas.length === 0 ? `IB ${n1(c.ibA)} A · ${mm2(c.secaoDeclaradaMm2 ?? c.secaoCalculada?.secaoMm2)} mm² · ${c.disjuntorDeclaradoA ?? '—'} A${c.quedaPct != null ? ` · ΔV ${n1(c.quedaPct)} %` : ''}` : faltas.map((f) => f.referencia).join(', '),
        atende: ok,
      });
    }
    const faltasQ = q.achados.filter((a) => a.nivel === 'FALTA');
    v.push({
      grupo: 'QUADROS',
      item: `${q.nome} — alimentador`,
      norma: '6.2.7.1 · Tab. 36',
      exigido: 'queda total e alimentador atendidos',
      obtido: q.ibA == null ? 'não calculado' : `${n1(q.sDemandadaVA)} VA (${q.demanda.nome}) · IB ${n1(q.ibA)} A · ${mm2(q.secaoCalculada?.secaoMm2)} mm² · geral ${q.disjuntorGeralA ?? '—'} A${q.quedaTotalMaxPct != null ? ` · ΔV total ${n1(q.quedaTotalMaxPct)} %` : ' · alimentador sem comprimento'}`,
      atende: q.ibA != null && faltasQ.length === 0 && q.quedaTotalMaxPct != null,
    });
    // E3.3: Icn declarada e ≥ Ik presumida — sem Icn a prancha não compra o disjuntor.
    const icn = (model.quadros ?? []).find((x) => x.id === q.quadroId)?.icnKa ?? null;
    v.push({
      grupo: 'QUADROS',
      item: `${q.nome} — capacidade de interrupção`,
      norma: '5.3.5.5',
      exigido: `Icn ≥ Ik presumida ${String(hip.ikEntradaKa).replace('.', ',')} kA (hipótese)`,
      obtido: icn == null ? 'Icn não declarada' : `Icn ${String(icn).replace('.', ',')} kA`,
      atende: icn != null && icn >= hip.ikEntradaKa,
    });
  }

  const pendencias = v.filter((x) => !x.atende).map((x) => `${x.item}: ${x.obtido}`);
  return { verificacoes: v, quadros, podeEmitir: pendencias.length === 0 && quadros.length > 0, pendencias };
}

/**
 * O que a emissão fica amarrada: o DESENHO (hash canônico do kernel) e as
 * HIPÓTESES. Mudou qualquer um, a emissão não vale mais para o que está na tela.
 */
export function hashDaBaseEletrica(
  model: BlueprintModel,
  hip: HipotesesEletricas,
  /** A assinatura do MESMO `model`, quando quem chama já a tem (o editor). */
  desenho: string = snapshotHash(model),
): { desenho: string; base: string } {
  // E5.3: os TEXTOS do memorial não são base de cálculo — ficam fora do hash
  // (editar um texto não invalida emissão; e a chave nova não muda o hash de ninguém).
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { textosDoMemorial, ...base } = hip;
  return { desenho, base: sha256(stableStringify({ desenho, hipoteses: base })) };
}

/** O memorial, em linhas (título, seções, itens) — o PDF só quebra e pagina. */
export function memorialEletrico(
  responsavel: ResponsavelTecnico,
  hip: HipotesesEletricas,
  r: ResultadoEletricoExecutivo,
  ctx: { nomeDoEstudo: string; hashDoDesenho: string; hashDaBase: string; emitidoEm: string },
  /** E3.1: o modelo, para listar os DRs do quadro (peça). Sem ele, a linha não sai. */
  model?: BlueprintModel,
): string[] {
  const drsDoQuadro = (m: BlueprintModel | undefined, quadroId: string) => (m ? drsDoQuadroKernel(m, quadroId) : []);
  const L: string[] = [];
  const data = ctx.emitidoEm.slice(0, 10).split('-').reverse().join('/');
  const sigla = responsavel.conselho === 'CAU' ? 'RRT' : 'ART';
  L.push('# Memorial de cálculo — projeto executivo elétrico (NBR 5410:2004)');
  L.push(`${ctx.nomeDoEstudo} · emitido em ${data}`);
  L.push('');
  L.push('## 1. Responsável técnico');
  L.push(`${responsavel.nome}, ${responsavel.titulo} — ${responsavel.conselho} ${responsavel.registro}`);
  L.push(`${sigla} nº ${responsavel.artNumero}, recolhida em ${responsavel.artData.split('-').reverse().join('/')}`);
  L.push('');
  L.push('## 2. Base do projeto');
  L.push(`Desenho: hash ${ctx.hashDoDesenho.slice(0, 16)} (kernel ${KERNEL_VERSION}).`);
  L.push(`Hash da base (desenho + hipóteses): ${ctx.hashDaBase.slice(0, 16)}. Alterada a base, este memorial deixa de valer.`);
  L.push('');
  L.push('## 3. Hipóteses');
  L.push(`Condutores de cobre, isolação PVC 70 °C, método de instalação ${hip.metodoDeInstalacao} (Tabela 36); temperatura ambiente ${hip.temperaturaAmbienteC} °C (Tabela 40); ${hip.circuitosAgrupados} circuito(s) por eletroduto (Tabela 42); seção mínima por uso pela Tabela 47; TUE / ligação direta ≥ ${String(hip.secaoMinimaTueMm2).replace('.', ',')} mm² (hipótese de projeto).`);
  L.push(`ρ do cobre ${String(hip.rhoOhmMm2PorM).replace('.', ',')} Ω·mm²/m; queda máxima ${hip.limiteQuedaTerminalPct} % no circuito terminal e ${hip.limiteQuedaTotalPct} % da origem (6.2.7). Disjuntores: ${hip.catalogoDeDisjuntoresA.join(', ')} A (IB ≤ In ≤ Iz, 5.3.4.1).`);
  L.push(`Demanda: ${hip.demanda.nome} — iluminação ${hip.demanda.ILUMINACAO}, TUG ${hip.demanda.TUG}, força ${hip.demanda.FORCA}, motores/AC ${hip.demanda.MOTOR ?? 1}${hip.demanda.fonte ? `; fonte ${hip.demanda.fonte}${hip.demanda.dataISO ? ` (${hip.demanda.dataISO.split('-').reverse().join('/')})` : ''} — CONFERIR na norma da concessionária` : ''}. Desequilíbrio de fases tolerado ${hip.desequilibrioMaxPct} %.`);
  // E4.2: o limite da origem que valeu, e por quê.
  L.push(`Queda da origem ao pior ponto (6.2.7.1): limite ${String(limiteQuedaTotalEfetivoPct(hip)).replace('.', ',')} % — ${hip.origemComTransformador ? 'instalação com transformador próprio (hipótese de projeto: 7 %)' : 'alimentação pela rede pública (5 %)'}; nos quadros alimentados por outro quadro a queda soma os alimentadores da cadeia.`);
  L.push(`Exposição a descargas atmosféricas (6.3.5.2.1): ${ROTULO_DA_EXPOSICAO[hip.exposicaoARaios]}. DPS sugerido quando falta: classe ${hip.dpsPadrao.classe}, ${hip.dpsPadrao.inKa} kA, Up ${String(hip.dpsPadrao.upKv).replace('.', ',')} kV (hipótese de catálogo).`);
  L.push(`Corrente de curto-circuito presumida na entrada: ${String(hip.ikEntradaKa).replace('.', ',')} kA — hipótese, a confirmar com a concessionária; Icn dos disjuntores ≥ Ik (5.3.5.5). Cálculo por impedância da rede não realizado.`);
  L.push('');
  L.push('## 4. Quadros e circuitos');
  for (const q of r.quadros) {
    L.push(`### ${q.nome}${q.tipo !== 'QD' ? ` (${q.tipo})` : ''}${q.unidade ? ` — unidade ${q.unidade}` : ''} — ${q.ligacao}${q.tensaoV ? ` ${q.tensaoV} V` : ''}${q.ligacaoDeduzida ? ' (ligação deduzida dos circuitos)' : ''}${q.paiNome ? ` — alimentado por ${q.paiNome}${q.alimentadorOrigem === 'ELETRODUTOS' ? ` (alimentador ${n1(q.alimentadorM ?? 0)} m pelo eletroduto)` : ''}` : ' — quadro de entrada'}`);
    L.push(`Carga instalada ${Math.round(q.sInstaladaVA)} VA (iluminação ${Math.round(q.porGrupoVA.ILUMINACAO)}, TUG ${Math.round(q.porGrupoVA.TUG)}, força ${Math.round(q.porGrupoVA.FORCA)}${q.porGrupoVA.MOTOR ? `, motores/AC ${Math.round(q.porGrupoVA.MOTOR)}` : ''}); demandada ${Math.round(q.sDemandadaVA)} VA.`);
    if (q.ibA != null) {
      L.push(`Alimentador: IB ${n1(q.ibA)} A; seção ${mm2(q.secaoCalculada?.secaoMm2)} mm² (Iz ${q.secaoCalculada ? n1(q.secaoCalculada.izA) : '—'} A); disjuntor geral ${q.disjuntorGeralA ?? '—'} A${q.quedaAlimentadorPct != null ? `; queda no alimentador ${n1(q.quedaAlimentadorPct)} %, total até o pior ponto ${n1(q.quedaTotalMaxPct ?? 0)} % (limite ${n1(q.limiteQuedaEfetivoPct)} %)` : ''}.`);
      // E4.2: a cadeia até a origem, elo a elo.
      if (q.cadeia.length > 1) L.push(`Queda até a origem: ${q.cadeia.map((e) => `${e.nome} ${e.quedaAlimentadorPct == null ? '—' : n1(e.quedaAlimentadorPct)} %`).join(' + ')}${q.quedaAcumuladaPct != null ? ` = ${n1(q.quedaAcumuladaPct)} % nos alimentadores` : ' (elo sem comprimento — soma indefinida)'}.`);
    }
    if (q.fases) L.push(`Fases: R ${Math.round(q.fases.R)} · S ${Math.round(q.fases.S)} · T ${Math.round(q.fases.T)} VA${q.desequilibrioPct != null ? ` (desequilíbrio ${n1(q.desequilibrioPct)} %)` : ''}.`);
    // E3.1: a proteção DR do quadro, peça a peça.
    const drs = drsDoQuadro(model, q.quadroId);
    if (drs.length) {
      L.push(`Proteção DR: ${drs.map((d) => `${rotuloDoDR(d)} ${d.geral ? 'geral do quadro' : `nos circuitos ${(model?.circuitos ?? []).filter((c) => d.circuitoIds.includes(c.id)).map((c) => c.nome).join(', ') || '—'}`}${d.legado ? ' (declarado no circuito, sem In)' : ''}`).join('; ')}.`);
    }
    // E3.2: o DPS, ou a ausência dele com a hipótese que valeu.
    {
      const quadroDoModelo = model?.quadros.find((x) => x.id === q.quadroId);
      if (quadroDoModelo?.dps) L.push(`Proteção contra surtos: ${rotuloDoDPS(quadroDoModelo.dps)}.`);
      else if (model) L.push(`Proteção contra surtos: sem DPS declarado — exposição a descargas ${ROTULO_DA_EXPOSICAO[hip.exposicaoARaios]}.`);
      // E4.3: a entrada de energia — só no quadro de entrada.
      if (model) {
        const e = entradaDoQuadro(model, q.quadroId, hip);
        if (e) L.push(`Entrada de energia: ${rotuloDaEntrada(e)} — ${e.padrao.conferir}. ${e.entradasDeServico.length} ponto(s) de entrada de serviço e ${e.medidores.length} medidor(es) no desenho.${e.achados.some((a) => a.nivel === 'FALTA') ? ' NÃO ATENDE.' : ''}`);
      }
      // E3.3: Icn × Ik presumida.
      if (model) {
        const icn = quadroDoModelo?.icnKa ?? null;
        L.push(`Capacidade de interrupção dos disjuntores: ${icn != null ? `Icn ${String(icn).replace('.', ',')} kA` : 'não declarada'}; corrente de curto presumida na entrada ${String(hip.ikEntradaKa).replace('.', ',')} kA (hipótese, a confirmar com a concessionária). ${icn == null ? 'NÃO AVALIADO.' : icn >= hip.ikEntradaKa ? 'ATENDE 5.3.5.5.' : 'NÃO ATENDE 5.3.5.5.'}`);
      }
    }
    for (const c of q.circuitos) {
      L.push(
        `${c.nome} (${c.ligacao}${c.tensaoV ? ` ${c.tensaoV} V` : ''}): ${c.pontos} ponto(s), ${Math.round(c.sVA)} VA, IB ${c.ibA == null ? '—' : n1(c.ibA)} A; seção declarada ${mm2(c.secaoDeclaradaMm2)} mm² (mínima ${mm2(c.secaoCalculada?.secaoMm2)} mm²)${c.secaoPeMm2 != null ? `; PE ${mm2(c.secaoPeMm2)} mm² (${c.peDerivado ? 'Tab. 58' : 'declarado'})` : ''}${c.secaoNeutroMm2 != null && c.secaoNeutroMm2 !== (c.secaoDeclaradaMm2 ?? c.secaoCalculada?.secaoMm2) ? `; neutro ${mm2(c.secaoNeutroMm2)} mm²` : ''}; disjuntor ${c.disjuntorDeclaradoA ?? '—'} A${c.curvaDeclarada ? ` curva ${c.curvaDeclarada}` : ` (curva sugerida ${c.curvaSugerida})`} (sugerido ${c.disjuntorSugeridoA ?? '—'} A)${c.quedaPct != null && c.comprimento ? `; ΔV ${n1(c.quedaPct)} % em ${n1(c.comprimento.metros)} m ${c.comprimento.origem === 'ESTIMADO' ? '(estimado)' : '(eletrodutos)'}` : ''}. ${c.achados.some((a) => a.nivel === 'FALTA') ? 'NÃO ATENDE.' : 'ATENDE.'}`,
      );
    }
    // E4.1: os quadros alimentados por este.
    for (const f of q.filhos) L.push(`Alimenta ${f.nome}${f.tipo !== 'QD' ? ` (${f.tipo})` : ''}: ${Math.round(f.sDemandadaVA)} VA demandados, IB ${f.ibA == null ? '—' : n1(f.ibA)} A, alimentador ${mm2(f.secaoMm2)} mm², geral ${f.disjuntorGeralA ?? '—'} A — ${f.circuitos} circuito(s) próprios.`);
    if (q.filhos.length && q.unidadesAtendidas === 0) L.push(`Demanda própria ${Math.round(q.sDemandadaPropriaVA)} VA + filhos ${Math.round(q.sDemandadaVA - q.sDemandadaPropriaVA)} VA = ${Math.round(q.sDemandadaVA)} VA.`);
    // E4.4: uso coletivo — a conta com o fator de diversidade, e a hipótese dita.
    if (q.unidadesAtendidas > 0) {
      const fd = fatorDeDiversidade(hip.diversidade);
      L.push(`Uso coletivo: ${q.unidadesAtendidas} unidade(s) — Σ demandas das unidades × fator de diversidade ${String(q.fatorDeDiversidade).replace('.', ',')} (${fd.nome}) = ${Math.round(q.sDemandadaUnidadesVA)} VA; serviço/comum ${Math.round(q.sDemandadaServicoVA)} VA; total ${Math.round(q.sDemandadaVA)} VA. ${fd.conferir}.`);
    }
    L.push('');
  }
  L.push('## 5. Verificações');
  for (const x of r.verificacoes) L.push(`${x.atende ? '[✓]' : '[✗]'} ${x.item} — ${x.norma} — exigido ${x.exigido}; obtido ${x.obtido}.`);
  L.push('');
  L.push('## 6. Declaração');
  L.push(
    `As verificações acima foram feitas pela ABNT NBR 5410:2004 sobre o desenho e as hipóteses registradas no estudo. A responsabilidade técnica pelo projeto é do profissional identificado no item 1, nos termos da ${sigla} citada. O programa organiza o cálculo e o registro; não substitui o profissional.`,
  );
  return L;
}
