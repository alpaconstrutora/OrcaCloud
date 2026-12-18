/**
 * ESQUADRIA CONFIGURÁVEL — a GEOMETRIA das folhas (11/10/2026, kernel 0.98.0 — F8
 * do plano `2026-10-11-planta-recursos-video-synaps.md`).
 *
 * Um lugar só para as três saídas da planta (canvas, PDF, DXF) e um para o 3D:
 * o símbolo sai em SEGMENTOS no mm do modelo, e quem desenha só converte para a
 * sua tela. Com duas cópias da conta, a janela da tela e a do PDF divergem na
 * primeira correção — o defeito que `linhasDoPadrao` (F6) já evitou para a hachura.
 *
 * Só vale para abertura COM `configuracao`. Sem ela, cada saída segue com o
 * desenho de sempre (porta: folha + arco; janela: linha no eixo), byte a byte.
 *
 * ─── A CONVENÇÃO ────────────────────────────────────────────────────────────
 *
 * As folhas vão da ponta da dobradiça para a outra (`hingeAtStart` = começam em
 * `wall.a + offsetMm`); `swingReversed` diz para que lado da parede elas abrem.
 *
 *   FIXA        a linha do vidro no eixo;
 *   ABRIR       folha a 90° + arco de giro, dobradiça na ponta de FORA (folhas da
 *               primeira metade giram na ponta inicial; as da segunda, na final —
 *               duas folhas de abrir fazem a porta dupla que se encontra no meio);
 *   CORRER      a folha num dos dois trilhos (alternados), passando um pouco da
 *               divisão — a sobreposição é o que diz "corre"; na porta de correr de
 *               3+ folhas de correr, um trilho por folha (`trilhosDaPortaDeCorrer`);
 *   PIVOTANTE   a posição fechada tracejada + a folha girada 90° pelo meio;
 *   BASCULANTE  o vidro + a projeção tracejada para OS DOIS lados (gira no meio);
 *   MAXIM_AR    o vidro + a projeção tracejada para o lado em que abre;
 *   CAMARAO     o zigue-zague da folha dobrada.
 *
 * A bandeira fica acima do plano de corte e não aparece na planta (como no
 * papel); aparece no 3D e no quadro de esquadrias.
 */
import { MAX_FOLHAS_DA_ESQUADRIA, MIN_ALTURA_DA_BANDEIRA_MM, MIN_ALTURA_SOB_A_BANDEIRA_MM, MIN_LARGURA_DA_FOLHA_PCT, applyCommand, folhasIguais, modeloDeCorrer, panoDaBandeira, panoDaFolha } from './blueprintKernel';
import type { BandeiraDaEsquadria, BlueprintModel, Command, ConfiguracaoDaEsquadria, FolhaDaEsquadria, ModeloDeCorrer, Opening, PanoDaFolha, ParteDaEsquadria, Point, Wall } from './blueprintKernel';

export interface SegmentoDaFolha {
  a: { x: number; y: number };
  b: { x: number; y: number };
  /** Posição projetada ou escondida — tracejada nas três saídas. */
  tracejado?: boolean;
}

export type AberturaComFolhas = Pick<Opening, 'kind' | 'offsetMm' | 'widthMm' | 'heightMm' | 'sillMm' | 'hingeAtStart' | 'swingReversed'> & {
  configuracao?: ConfiguracaoDaEsquadria;
};
type ParedeDaAbertura = Pick<Wall, 'a' | 'b' | 'thicknessMm'>;

/** Onde cada folha começa e termina, em mm a partir da ponta da dobradiça. */
export function trechosDasFolhas(folhas: readonly FolhaDaEsquadria[], larguraMm: number): { folha: FolhaDaEsquadria; de: number; ate: number }[] {
  let acumulado = 0;
  return folhas.map((folha) => {
    const de = (acumulado * larguraMm) / 100;
    acumulado += folha.larguraPct;
    return { folha, de, ate: (acumulado * larguraMm) / 100 };
  });
}

/**
 * PORTA DE CORRER DE 3+ FOLHAS (05/12/2026 — pedido "Crie portas de correr de 3 e 4 folhas"; decisão do
 * usuário: "3 de correr, 3 trilhos" e "4 de correr, 4 trilhos"). Na `sliding` com TRÊS OU MAIS folhas de
 * correr, cada uma corre no SEU trilho, na ordem a partir da dobradiça (telescópica: empilham num lado).
 * Em dois trilhos alternados, a 1ª e a 3ª caíam no mesmo e não passavam uma pela outra.
 *
 * Devolve o trilho de cada folha (`null` na fixa, que segue no eixo) e quantos são; `null` = os dois
 * trilhos alternados de sempre — porta de 2 folhas, fixa + correr e janela ficam como eram.
 */
export function trilhosDaPortaDeCorrer(o: Pick<AberturaComFolhas, 'kind' | 'configuracao'>): { trilhos: (number | null)[]; n: number } | null {
  const folhas = o.configuracao?.folhas;
  if (o.kind !== 'sliding' || !folhas) return null;
  let n = 0;
  const trilhos = folhas.map((f) => (f.mecanismo === 'CORRER' ? n++ : null));
  return n >= 3 ? { trilhos, n } : null;
}

/** O referencial do vão: origem na ponta da dobradiça, `dir` ao longo do vão, `n` atravessando a parede. */
function referencial(w: ParedeDaAbertura, o: AberturaComFolhas, offsetMm: number) {
  const comp = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
  if (comp <= 0) return null;
  const ux = (w.b.x - w.a.x) / comp;
  const uy = (w.b.y - w.a.y) / comp;
  const inicio = offsetMm + (o.hingeAtStart ? 0 : o.widthMm);
  const origem = { x: w.a.x + ux * inicio, y: w.a.y + uy * inicio };
  const dir = o.hingeAtStart ? { x: ux, y: uy } : { x: -ux, y: -uy };
  const n = { x: -uy, y: ux };
  const lado = o.swingReversed ? -1 : 1;
  /** Ponto a `s` mm ao longo do vão e `c` mm através da parede (no sentido de `n`). */
  const P = (s: number, c: number) => ({ x: origem.x + dir.x * s + n.x * c, y: origem.y + dir.y * s + n.y * c });
  return { P, dir, n, lado, meia: w.thicknessMm / 2, giro: -Math.atan2(uy, ux) };
}

/** O SÍMBOLO de planta das folhas, em segmentos no mm do modelo. `[]` sem configuração. */
export function simboloDasFolhas(o: AberturaComFolhas, w: ParedeDaAbertura, offsetMm = o.offsetMm): SegmentoDaFolha[] {
  const c = o.configuracao;
  // Porta, janela e — desde 0.110.0 — a porta de correr de folhas (as duas no vão, em trilhos).
  if (!c || o.kind === 'passage') return [];
  const r = referencial(w, o, offsetMm);
  if (!r) return [];
  const { P, lado, meia } = r;
  const W = o.widthMm;
  const saida: SegmentoDaFolha[] = [];
  const seg = (a: { x: number; y: number }, b: { x: number; y: number }, tracejado = false) => saida.push(tracejado ? { a, b, tracejado } : { a, b });
  const trechos = trechosDasFolhas(c.folhas, W);
  const N = trechos.length;
  const telescopica = trilhosDaPortaDeCorrer(o);

  // Os montantes entre folhas: um traço curto atravessando o eixo.
  for (let i = 1; i < N; i++) seg(P(trechos[i].de, -meia * 0.6), P(trechos[i].de, meia * 0.6));

  trechos.forEach(({ folha, de, ate }, i) => {
    const largura = ate - de;
    switch (folha.mecanismo) {
      case 'FIXA':
        seg(P(de, 0), P(ate, 0));
        break;
      case 'ABRIR': {
        // Dobradiça na ponta de FORA: primeira metade na inicial, segunda na final.
        const naInicial = i < N / 2;
        const h = naInicial ? de : ate;
        const sentido = naInicial ? 1 : -1; // de `h` para a outra ponta, ao longo do vão
        const piv = P(h, meia * lado);
        const aberta = P(h, meia * lado + largura * lado);
        seg(piv, aberta);
        const K = 12;
        let anterior = P(h + sentido * largura, meia * lado);
        for (let k = 1; k <= K; k++) {
          const t = (k / K) * (Math.PI / 2);
          const p = P(h + sentido * largura * Math.cos(t), meia * lado + largura * lado * Math.sin(t));
          seg(anterior, p);
          anterior = p;
        }
        break;
      }
      case 'CORRER': {
        // Dois trilhos alternados; a folha passa um pouco da divisão (o "corre"). Com 3+ folhas de correr
        // na porta, um trilho por folha, espalhados por ±meia × min(0,6; 0,15 × n) — com 2, seria o 0,3 de sempre.
        const k = telescopica?.trilhos[i];
        const espalho = telescopica ? meia * Math.min(0.6, 0.15 * telescopica.n) : 0;
        const trilho = telescopica && k != null ? espalho - (2 * espalho * k) / (telescopica.n - 1) : (i % 2 === 0 ? 1 : -1) * meia * 0.3;
        const passa = Math.min(largura * 0.08, 60);
        seg(P(Math.max(0, de - passa), trilho), P(Math.min(W, ate + passa), trilho));
        break;
      }
      case 'PIVOTANTE': {
        const meio = (de + ate) / 2;
        seg(P(de, 0), P(ate, 0), true);
        seg(P(meio, -largura / 2), P(meio, largura / 2));
        break;
      }
      case 'BASCULANTE':
      case 'MAXIM_AR': {
        seg(P(de, 0), P(ate, 0));
        const projecao = Math.min(largura * 0.35, 300);
        const lados = folha.mecanismo === 'BASCULANTE' ? [1, -1] : [lado];
        for (const l of lados) {
          const face = meia * l;
          const longe = (meia + projecao) * l;
          seg(P(de, face), P(de, longe), true);
          seg(P(de, longe), P(ate, longe), true);
          seg(P(ate, longe), P(ate, face), true);
        }
        break;
      }
      case 'CAMARAO': {
        const amplitude = Math.min(largura / 4, 250) * lado;
        const pts = [P(de, 0), P(de + largura / 4, amplitude), P(de + largura / 2, 0), P(de + (3 * largura) / 4, amplitude), P(ate, 0)];
        for (let k = 1; k < pts.length; k++) seg(pts[k - 1], pts[k]);
        break;
      }
    }
  });
  return saida;
}

/**
 * `TRAVESSA` (pendência 3 da F8): a barra da bandeira tem material PRÓPRIO — mais escura, mais alta e
 * saliente das duas faces — porque, da mesma cor e espessura do caixilho, de longe ela sumia no quadro.
 */
export type MaterialDaPecaDaEsquadria = ParteDaEsquadria;
/** Uma caixa do 3D: centro em planta (mm do modelo), altura do centro a partir do PISO do pavimento, medidas e giro (o da parede). */
export interface PecaDaEsquadria3D {
  centro: Point;
  centroAlturaMm: number;
  comprimentoMm: number;
  alturaMm: number;
  espessuraMm: number;
  /** Giro em Y no mundo do 3D (`-atan2` da parede — a convenção de `blueprint3dPecas`). */
  giro: number;
  material: MaterialDaPecaDaEsquadria;
}

/** Perfil do caixilho e do montante, e as espessuras de vidro e folha, em mm. */
export const MEDIDAS_DO_CAIXILHO = { perfilMm: 50, montanteMm: 40, travessaMm: 70, salienciaDaTravessaMm: 15, profundidadeMm: 70, vidroMm: 8, folhaMm: 35 } as const;

/**
 * Um retângulo de uma PARTE da esquadria, no referencial da abertura: `u` ao longo do vão (mm, da ponta da
 * dobradiça), `v` na altura a partir do piso do pavimento, `atravessaMm` o deslocamento na espessura da parede.
 * Frente 3a (09/12/2026): o 3D (`pecas3dDasFolhas`) e a medida do orçamento (`medidasDasPartes`) saem DAQUI —
 * duas contas da mesma peça divergem na primeira correção.
 */
export interface RetanguloDaParte {
  parte: ParteDaEsquadria;
  u0: number;
  u1: number;
  v0: number;
  v1: number;
  espessuraMm: number;
  atravessaMm: number;
}

/**
 * Uma parte da esquadria já POSTA numa vista (fachada ou corte): `u` ao longo da vista e `v` na cota absoluta, em mm.
 * Frente 3a, aparência (10/12/2026): é o que `pinturasDasPartes` (`blueprintAparenciaDaParte`) pinta.
 */
export interface ParteNaVista {
  parte: ParteDaEsquadria;
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
}

const parteDoPano = (pano: PanoDaFolha): ParteDaEsquadria => (pano === 'VIDRO' ? 'VIDRO' : 'FOLHA');

/**
 * As PARTES da esquadria: caixilho (batentes, verga e — na janela — o peitoril do quadro), montantes entre
 * folhas, a travessa da bandeira, e o pano de cada folha e da bandeira — vidro ou folha cega pelo PANO declarado
 * no modelo (`panoDaFolha`/`panoDaBandeira`; sem declaração, correr, fixa e janela são vidro e a porta de abrir é
 * cega). A folha de correr anda num dos dois trilhos, como na planta. Sem `configuracao`, nada.
 */
export function retangulosDasPartes(o: AberturaComFolhas, espessuraDaParedeMm: number): RetanguloDaParte[] {
  const c = o.configuracao;
  if (!c || o.kind === 'passage') return [];
  const M = MEDIDAS_DO_CAIXILHO;
  const W = o.widthMm;
  // 3+ folhas de correr na porta: um trilho por folha — o caixilho fundo o bastante para elas (até a parede),
  // e a folha mais fina se a parede não comporta as de 35 mm.
  const telescopica = trilhosDaPortaDeCorrer(o);
  const prof = telescopica ? Math.min(telescopica.n * M.folhaMm, espessuraDaParedeMm) : Math.min(M.profundidadeMm, espessuraDaParedeMm);
  const folhaTelescopica = telescopica ? Math.min(M.folhaMm, prof / telescopica.n) : 0;
  const y0 = o.sillMm;
  const y1 = o.sillMm + o.heightMm;
  const janela = o.kind === 'window';
  const saida: RetanguloDaParte[] = [];
  const caixa = (u0: number, u1: number, v0: number, v1: number, espessuraMm: number, parte: ParteDaEsquadria, atravessaMm = 0) => {
    if (u1 - u0 <= 0 || v1 - v0 <= 0) return;
    saida.push({ parte, u0, u1, v0, v1, espessuraMm, atravessaMm });
  };
  // Caixilho.
  caixa(0, M.perfilMm, y0, y1, prof, 'CAIXILHO');
  caixa(W - M.perfilMm, W, y0, y1, prof, 'CAIXILHO');
  caixa(M.perfilMm, W - M.perfilMm, y1 - M.perfilMm, y1, prof, 'CAIXILHO');
  if (janela) caixa(M.perfilMm, W - M.perfilMm, y0, y0 + M.perfilMm, prof, 'CAIXILHO');
  // Bandeira.
  const yBandeira = c.bandeira ? y1 - c.bandeira.alturaMm : null;
  if (yBandeira != null) {
    caixa(0, W, yBandeira - M.travessaMm / 2, yBandeira + M.travessaMm / 2, prof + 2 * M.salienciaDaTravessaMm, 'TRAVESSA');
    const parte = parteDoPano(panoDaBandeira(c.bandeira!));
    caixa(M.perfilMm, W - M.perfilMm, yBandeira + M.travessaMm / 2, y1 - M.perfilMm, parte === 'VIDRO' ? M.vidroMm : M.folhaMm, parte);
  }
  // Folhas.
  const f0 = janela ? y0 + M.perfilMm : y0;
  const f1 = yBandeira != null ? yBandeira - M.travessaMm / 2 : y1 - M.perfilMm;
  const trechos = trechosDasFolhas(c.folhas, W);
  trechos.forEach(({ folha, de, ate }, i) => {
    if (i > 0) caixa(de - M.montanteMm / 2, de + M.montanteMm / 2, f0, f1, prof, 'CAIXILHO');
    const ini = i === 0 ? M.perfilMm : de + M.montanteMm / 2;
    const fim = i === trechos.length - 1 ? W - M.perfilMm : ate - M.montanteMm / 2;
    const parte = parteDoPano(panoDaFolha(o.kind, folha));
    const k = telescopica?.trilhos[i];
    if (telescopica && k != null) {
      caixa(ini, fim, f0, f1, folhaTelescopica, parte, ((telescopica.n - 1) / 2 - k) * folhaTelescopica);
      return;
    }
    const trilho = folha.mecanismo === 'CORRER' ? (i % 2 === 0 ? 1 : -1) * (prof / 4) : 0;
    caixa(ini, fim, f0, f1, parte === 'VIDRO' ? M.vidroMm : M.folhaMm, parte, trilho);
  });
  return saida;
}

/** As PEÇAS do 3D: as partes de `retangulosDasPartes`, postas na parede. */
export function pecas3dDasFolhas(o: AberturaComFolhas, w: ParedeDaAbertura): PecaDaEsquadria3D[] {
  const r = referencial(w, o, o.offsetMm);
  if (!r) return [];
  const { P, giro } = r;
  return retangulosDasPartes(o, w.thicknessMm).map((q) => ({
    centro: P((q.u0 + q.u1) / 2, q.atravessaMm) as Point,
    centroAlturaMm: (q.v0 + q.v1) / 2,
    comprimentoMm: q.u1 - q.u0,
    alturaMm: q.v1 - q.v0,
    espessuraMm: q.espessuraMm,
    giro,
    material: q.parte,
  }));
}

/**
 * Frente 3a, aparência (10/12/2026): o PERFIL CORTADO da esquadria — as partes de `retangulosDasPartes` (a geometria
 * do 3D) que o plano de corte atravessa, postas no plano do corte: largura = espessura da parte centrada no seu
 * `atravessaMm` (o deslocamento na espessura da parede, no sentido da normal `n` de `referencial`), altura = `v0…v1`
 * + cota do pavimento.
 *
 * `sNoEixo` é onde o plano cruza o EIXO da parede; `trecho` é a faixa cortada da parede no `u` do corte; `uDoCorte`,
 * a direção `u` do corte no plano. Corte OBLÍQUO: as partes saem do ponto no eixo e o perfil é ESTICADO na largura do
 * trecho — a mesma simplificação do vão de sempre, que ocupa o trecho inteiro (decisão do spec).
 */
export function perfilDaEsquadriaNoCorte(
  o: AberturaComFolhas,
  parede: ParedeDaAbertura,
  sNoEixo: number,
  trecho: { uMin: number; uMax: number },
  uDoCorte: Point,
  elevacaoDoNivelMm: number,
): ParteNaVista[] {
  if (!o.configuracao || o.kind === 'passage' || !(parede.thicknessMm > 0)) return [];
  const uLocal = o.hingeAtStart ? sNoEixo - o.offsetMm : o.offsetMm + o.widthMm - sNoEixo;
  if (uLocal < 0 || uLocal > o.widthMm) return [];
  const comp = Math.hypot(parede.b.x - parede.a.x, parede.b.y - parede.a.y);
  if (comp <= 0) return [];
  const n = { x: -(parede.b.y - parede.a.y) / comp, y: (parede.b.x - parede.a.x) / comp };
  const sinal = n.x * uDoCorte.x + n.y * uDoCorte.y < 0 ? -1 : 1;
  const k = (trecho.uMax - trecho.uMin) / parede.thicknessMm;
  const centroDoTrecho = (trecho.uMin + trecho.uMax) / 2;
  return retangulosDasPartes(o, parede.thicknessMm)
    .filter((r) => r.u0 <= uLocal && uLocal <= r.u1)
    .map((r) => {
      const c = centroDoTrecho + sinal * k * r.atravessaMm;
      const meia = (k * r.espessuraMm) / 2;
      return { parte: r.parte, uMin: c - meia, uMax: c + meia, vMin: elevacaoDoNivelMm + r.v0, vMax: elevacaoDoNivelMm + r.v1 };
    });
}

// ─── EDIÇÃO (o painel só chama isto) ─────────────────────────────────────────

/** A configuração com que "Configurar folhas" começa: porta de 1 folha de abrir; janela e porta de correr de 2 de correr. */
export function configuracaoPadrao(kind: Opening['kind']): ConfiguracaoDaEsquadria | null {
  if (kind === 'door') return { folhas: folhasIguais(1, 'ABRIR') };
  if (kind === 'window' || kind === 'sliding') return { folhas: folhasIguais(2, 'CORRER') };
  return null;
}

/**
 * A esquadria como o 3D a monta (18/12/2026): janela e porta de abrir SEM folhas declaradas ganham o padrão de
 * `configuracaoPadrao` — antes ficava só o furo, e a janela nasce sem folhas. É só desenho: nada se grava, e planta,
 * fachada e quantitativo seguem lendo a abertura. Porta de correr sem folhas é o modelo de deslizar ou o embutido: segue igual.
 */
export function comFolhasParaO3d<T extends AberturaComFolhas>(o: T): T {
  if (o.configuracao || (o.kind !== 'window' && o.kind !== 'door')) return o;
  return { ...o, configuracao: configuracaoPadrao(o.kind)! };
}

/**
 * Com que campos cada MODELO de porta de correr nasce (0.110.0) — a barra ao inserir e a importação do
 * DXF. De correr: `folhas` folhas de correr no vão (2, ou 3 e 4 desde 05/12/2026 — cada uma no seu
 * trilho, ver `trilhosDaPortaDeCorrer`); de deslizar: por fora, sem folhas; embutida: no bolso.
 */
export function camposDoModeloDeCorrer(modelo: ModeloDeCorrer, folhas = 2): { embutida: boolean; configuracao?: ConfiguracaoDaEsquadria } {
  if (modelo === 'embutida') return { embutida: true };
  if (modelo === 'deslizar') return { embutida: false };
  return { embutida: false, configuracao: { folhas: folhasIguais(folhas, 'CORRER') } };
}

/**
 * TROCAR O MODELO da porta de correr (0.110.0) — a barra e o painel rodam isto num lote só (um Ctrl+Z).
 * De correr: as folhas que ela já tem, ou 2 de correr; de deslizar: sem folhas, por fora; embutida: no
 * bolso (o `SetOpeningKind` com `embutida` já tira as folhas). A abertura pode vir de outro tipo.
 */
/** Com que largura MÍNIMA fica a de correr de 3 e 4 folhas (05/12/2026) — 80 cm por folha. Nunca encolhe. */
export const LARGURA_DA_CORRER_DE_FOLHAS: Readonly<Record<number, number>> = { 3: 2400, 4: 3200 };

/** Quantas folhas tem a de correr quando TODAS são de correr; `null` com folha fixa ou sem folhas (personalizada). */
export function folhasDaPortaDeCorrer(o: { configuracao?: ConfiguracaoDaEsquadria }): number | null {
  const folhas = o.configuracao?.folhas;
  if (!folhas || folhas.length === 0 || folhas.some((f) => f.mecanismo !== 'CORRER')) return null;
  return folhas.length;
}

/**
 * QUANTAS FOLHAS pela gaveta (07/12/2026 — *"na gaveta propriedades não consigo alterar uma porta de duas folhas
 * para 3 / 4 folhas"*). A mesma regra da criação pela barra: `n` folhas de correr por igual (cada uma no seu trilho
 * a partir de 3), a bandeira fica, e — com `comLargura` — a largura sobe para 80 cm por folha se estiver menor.
 * Um lote, um Ctrl+Z. Quem chama tenta com a largura e, se a parede não comportar, sem ela.
 */
export function comandosDasFolhasDeCorrer(
  o: Pick<Opening, 'id' | 'widthMm'> & { configuracao?: ConfiguracaoDaEsquadria },
  n: number,
  { comLargura }: { comLargura: boolean },
): Command[] {
  const bandeira = o.configuracao?.bandeira;
  // O pano declarado fica (frente 3a): cada folha guarda o da que estava na posição; a nova copia o da última.
  const antes = o.configuracao?.folhas ?? [];
  const folhas = folhasIguais(n, 'CORRER').map((f, k) => {
    const pano = (antes[k] ?? antes[antes.length - 1])?.pano;
    return pano ? { ...f, pano } : f;
  });
  const comandos: Command[] = [
    { type: 'SetOpeningConfiguracao', openingId: o.id, configuracao: { folhas, ...(bandeira ? { bandeira: { ...bandeira } } : {}) } },
  ];
  const minima = LARGURA_DA_CORRER_DE_FOLHAS[n];
  if (comLargura && minima && o.widthMm < minima) comandos.push({ type: 'SetOpeningSize', openingId: o.id, widthMm: minima });
  return comandos;
}

export function comandosDoModeloDeCorrer(
  o: Pick<Opening, 'id' | 'kind' | 'embutida'> & { configuracao?: ConfiguracaoDaEsquadria },
  modelo: ModeloDeCorrer,
): Command[] {
  const comandos: Command[] = [{ type: 'SetOpeningKind', openingId: o.id, kind: 'sliding', embutida: modelo === 'embutida' }];
  const jaEDeCorrer = o.kind === 'sliding' && modeloDeCorrer(o) === 'correr';
  if (modelo === 'correr' && !jaEDeCorrer) comandos.push({ type: 'SetOpeningConfiguracao', openingId: o.id, configuracao: configuracaoPadrao('sliding') });
  // Da janela de correr para a de deslizar, as folhas que couberam no SetOpeningKind têm de sair.
  if (modelo === 'deslizar' && o.configuracao) comandos.push({ type: 'SetOpeningConfiguracao', openingId: o.id, configuracao: null });
  return comandos;
}

/**
 * Muda a largura da folha `i` tirando (ou dando) a diferença da VIZINHA — a da
 * direita, ou a da esquerda quando `i` é a última. Devolve o MOTIVO quando não dá
 * (a soma tem de continuar 100 e nenhuma folha fica abaixo do mínimo).
 */
export function mudarLarguraDaFolha(folhas: readonly FolhaDaEsquadria[], i: number, pct: number): FolhaDaEsquadria[] | string {
  if (folhas.length < 2) return 'Com uma folha só, ela ocupa o vão inteiro (100 %)';
  if (!Number.isInteger(pct)) return 'A largura é em % inteiro';
  const j = i === folhas.length - 1 ? i - 1 : i + 1;
  const vizinha = folhas[j].larguraPct - (pct - folhas[i].larguraPct);
  if (pct < MIN_LARGURA_DA_FOLHA_PCT || vizinha < MIN_LARGURA_DA_FOLHA_PCT) {
    const max = folhas[i].larguraPct + folhas[j].larguraPct - MIN_LARGURA_DA_FOLHA_PCT;
    return `Cabe de ${MIN_LARGURA_DA_FOLHA_PCT} a ${max} % (a folha ${j + 1} cede a diferença)`;
  }
  return folhas.map((f, k) => (k === i ? { ...f, larguraPct: pct } : k === j ? { ...f, larguraPct: vizinha } : { ...f }));
}

/** Mais uma folha (com o mecanismo e o pano da última), todas redivididas por igual. `null` no máximo. */
export function acrescentarFolha(folhas: readonly FolhaDaEsquadria[]): FolhaDaEsquadria[] | null {
  if (folhas.length >= MAX_FOLHAS_DA_ESQUADRIA) return null;
  const base: FolhaDaEsquadria[] = [...folhas, folhas[folhas.length - 1] ?? { mecanismo: 'FIXA', larguraPct: 100 }];
  return redividirPorIgual(base);
}

/**
 * Tira o pano DECLARADO que é igual ao padrão (frente 3a): declarar "vidro" numa folha de correr não muda nada no
 * desenho nem no orçamento, mas mudaria a assinatura — e o mesmo modelo viraria duas linhas no quadro e no orçamento.
 * Escolher o valor do padrão é, assim, "voltar ao padrão".
 */
export function semPanoPadrao(kind: Opening['kind'], c: ConfiguracaoDaEsquadria): ConfiguracaoDaEsquadria {
  const folhas = c.folhas.map((f) => {
    if (!f.pano || f.pano !== panoDaFolha(kind, { mecanismo: f.mecanismo })) return f;
    const { pano: _pano, ...resto } = f;
    return resto;
  });
  if (!c.bandeira) return { ...c, folhas };
  const b = c.bandeira;
  if (!b.pano || b.pano !== panoDaBandeira({})) return { ...c, folhas };
  const { pano: _pano, ...bandeira } = b;
  return { ...c, folhas, bandeira };
}

/** As mesmas folhas (mecanismo e pano de cada uma) com a mesma largura. */
export function redividirPorIgual(folhas: readonly FolhaDaEsquadria[]): FolhaDaEsquadria[] {
  return folhasIguais(folhas.length, 'FIXA').map((f, k) => ({ ...folhas[k], larguraPct: f.larguraPct }));
}

/** Tira a folha `i`; a largura dela vai para a vizinha. `null` quando é a única. */
export function removerFolha(folhas: readonly FolhaDaEsquadria[], i: number): FolhaDaEsquadria[] | null {
  if (folhas.length < 2) return null;
  const j = i === folhas.length - 1 ? i - 1 : i + 1;
  return folhas.flatMap((f, k) => (k === i ? [] : k === j ? [{ ...f, larguraPct: f.larguraPct + folhas[i].larguraPct }] : [{ ...f }]));
}

/** A faixa de altura da bandeira neste vão; `null` quando o vão é baixo demais para ter uma. */
export function faixaDaBandeira(heightMm: number): { min: number; max: number } | null {
  const max = heightMm - MIN_ALTURA_SOB_A_BANDEIRA_MM;
  return max >= MIN_ALTURA_DA_BANDEIRA_MM ? { min: MIN_ALTURA_DA_BANDEIRA_MM, max } : null;
}

/** "Pôr bandeira": 400 mm (ou o que couber), basculante. `null` quando não cabe. */
export function bandeiraPadrao(heightMm: number): BandeiraDaEsquadria | null {
  const faixa = faixaDaBandeira(heightMm);
  return faixa ? { alturaMm: Math.min(400, faixa.max), mecanismo: 'BASCULANTE' } : null;
}

// ─── ELEVAÇÃO E CORTE ───────────────────────────────────────────────────────

/** Segmento no plano da fachada: `u` ao longo, `v` a cota. */
export interface SegmentoDeElevacao {
  a: { u: number; v: number };
  b: { u: number; v: number };
  tracejado?: boolean;
}

type AberturaNaFachada = {
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
  folhas?: { uMin: number; uMax: number; mecanismo: FolhaDaEsquadria['mecanismo']; uDobradica: number }[];
  bandeira?: { v: number; mecanismo: FolhaDaEsquadria['mecanismo'] };
};

/**
 * O SÍMBOLO DE ELEVAÇÃO das folhas (pendência 2 da F8): o que a fachada e o corte mostram por dentro do
 * retângulo do vão. Convenção de desenho de esquadria:
 *
 *   montantes e travessa da bandeira — traço cheio;
 *   DE ABRIR     "V" tracejado com o vértice no lado da DOBRADIÇA;
 *   MAXIM-AR     "V" com o vértice no alto (gira pela travessa de cima);
 *   BASCULANTE   "X" (gira no meio);
 *   PIVOTANTE    o eixo tracejado no meio;
 *   DE CORRER    seta a meia altura para o lado em que corre (para o centro do vão);
 *   CAMARÃO      a dobra no meio + o "V" de cada metade;
 *   FIXA         nada além do quadro.
 *
 * `[]` sem folhas declaradas — o retângulo de sempre.
 */
export function simboloDaElevacao(a: AberturaNaFachada): SegmentoDeElevacao[] {
  if (!a.folhas?.length) return [];
  const saida: SegmentoDeElevacao[] = [];
  const seg = (u0: number, v0: number, u1: number, v1: number, tracejado = false) =>
    saida.push(tracejado ? { a: { u: u0, v: v0 }, b: { u: u1, v: v1 }, tracejado } : { a: { u: u0, v: v0 }, b: { u: u1, v: v1 } });
  const topoDasFolhas = a.bandeira ? a.bandeira.v : a.vMax;
  const centroDoVao = (a.uMin + a.uMax) / 2;

  /** O símbolo de UM painel retangular. */
  const painel = (u0: number, u1: number, v0: number, v1: number, mecanismo: FolhaDaEsquadria['mecanismo'], uDobradica: number) => {
    const meioV = (v0 + v1) / 2;
    const meioU = (u0 + u1) / 2;
    switch (mecanismo) {
      case 'ABRIR': {
        const oposto = Math.abs(uDobradica - u0) < Math.abs(uDobradica - u1) ? u1 : u0;
        seg(oposto, v0, uDobradica, meioV, true);
        seg(oposto, v1, uDobradica, meioV, true);
        break;
      }
      case 'MAXIM_AR':
        seg(u0, v0, meioU, v1, true);
        seg(u1, v0, meioU, v1, true);
        break;
      case 'BASCULANTE':
        seg(u0, v0, u1, v1, true);
        seg(u0, v1, u1, v0, true);
        break;
      case 'PIVOTANTE':
        seg(meioU, v0, meioU, v1, true);
        break;
      case 'CORRER': {
        const para = meioU <= centroDoVao ? 1 : -1;
        const largura = u1 - u0;
        const ini = meioU - (para * largura) / 4;
        const fim = meioU + (para * largura) / 4;
        const ponta = Math.min(largura / 10, 120);
        seg(ini, meioV, fim, meioV);
        seg(fim, meioV, fim - para * ponta, meioV + ponta * 0.6);
        seg(fim, meioV, fim - para * ponta, meioV - ponta * 0.6);
        break;
      }
      case 'CAMARAO':
        seg(meioU, v0, meioU, v1);
        seg(u1, v0, u0, meioV, true);
        seg(u1, v1, u0, meioV, true);
        break;
      case 'FIXA':
        break;
    }
  };

  // As folhas vêm na ordem da DOBRADIÇA, que pode correr contra `u`: os montantes são as divisas
  // internas — todo `uMin` menos o da ponta do vão.
  const uPonta = Math.min(...a.folhas.map((f) => f.uMin));
  for (const f of a.folhas) {
    if (f.uMin > uPonta) seg(f.uMin, a.vMin, f.uMin, topoDasFolhas);
    painel(f.uMin, f.uMax, a.vMin, topoDasFolhas, f.mecanismo, f.uDobradica);
  }
  if (a.bandeira) {
    seg(a.uMin, a.bandeira.v, a.uMax, a.bandeira.v);
    painel(a.uMin, a.uMax, a.bandeira.v, a.vMax, a.bandeira.mecanismo, a.uMin);
  }
  return saida;
}

/** A folha de face fica a meia espessura + isto do eixo — a mesma conta do símbolo no canvas. */
export const AFASTAMENTO_DA_FOLHA_DE_FACE_MM = 45;

/**
 * LADO QUE CABE DA FOLHA RECOLHIDA (04/12/2026, PC17 do tipo v3 — decisão do usuário: "quando a porta cruzar
 * uma parede, a aberta deve ser do outro lado"; vale na importação e no editor). A porta de DESLIZAR e a
 * EMBUTIDA recolhem a folha para fora do vão, ao longo da parede — para a ponta `hingeAtStart` e, a de face,
 * sobre a face `swingReversed` (ver o símbolo no canvas). A folha NÃO CABE quando sai da parede, passa por
 * cima de outra abertura dela, ou passa pelo corpo de outra parede: a encostada na face em que corre (de
 * face) ou chegando ao eixo, no bolso (embutida). Troca só quando o lado atual não cabe e outro cabe — a
 * outra ponta primeiro, depois a outra face; nenhum cabendo, fica como está.
 */
export function ladoQueCabeDaFolha(
  parede: ParedeDaAbertura,
  vao: { offsetMm: number; widthMm: number; hingeAtStart: boolean; swingReversed: boolean; embutida: boolean },
  outrasAberturas: readonly { offsetMm: number; widthMm: number }[],
  outrasParedes: readonly ParedeDaAbertura[],
): { hingeAtStart: boolean; swingReversed: boolean } {
  const L = Math.hypot(parede.b.x - parede.a.x, parede.b.y - parede.a.y);
  if (L < 1) return { hingeAtStart: vao.hingeAtStart, swingReversed: vao.swingReversed };
  const ux = (parede.b.x - parede.a.x) / L;
  const uy = (parede.b.y - parede.a.y) / L;
  const meia = parede.thicknessMm / 2;
  const distSeg = (q: Point, w: ParedeDaAbertura) => {
    const dx = w.b.x - w.a.x;
    const dy = w.b.y - w.a.y;
    const t = Math.max(0, Math.min(1, ((q.x - w.a.x) * dx + (q.y - w.a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(q.x - (w.a.x + t * dx), q.y - (w.a.y + t * dy));
  };
  // O CORPO da parede é o retângulo entre as pontas, sem tampa redonda (revisão de 04/12): o T que chega ao eixo
  // pela outra face não passa da face de cá.
  const dentroDoCorpo = (q: Point, w: ParedeDaAbertura) => {
    const Lw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    if (Lw < 1) return false;
    const wx = (w.b.x - w.a.x) / Lw;
    const wy = (w.b.y - w.a.y) / Lw;
    const t = (q.x - w.a.x) * wx + (q.y - w.a.y) * wy;
    return t >= 0 && t <= Lw && Math.abs(-(q.x - w.a.x) * wy + (q.y - w.a.y) * wx) < w.thicknessMm / 2;
  };
  // A parede que CONTINUA na mesma reta (o vão fechado entre duas pontas é uma parede só do tamanho dele): a
  // folha corre nela como na própria.
  const naReta = (w: ParedeDaAbertura) => {
    const Lw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
    const paralela = Math.abs(((w.b.x - w.a.x) * ux + (w.b.y - w.a.y) * uy) / Lw) >= 0.999;
    return paralela && Math.abs(-(w.a.x - parede.a.x) * uy + (w.a.y - parede.a.y) * ux) <= 30;
  };
  const continuacoes = outrasParedes.filter((w) => w !== parede && naReta(w));
  const obstaculos = outrasParedes.filter((w) => w !== parede && !naReta(w));
  const cabe = (hingeAtStart: boolean, swingReversed: boolean) => {
    const de = hingeAtStart ? vao.offsetMm - vao.widthMm : vao.offsetMm + vao.widthMm;
    const ate = de + vao.widthMm;
    if (outrasAberturas.some((o) => o.offsetMm < ate - 5 && de + 5 < o.offsetMm + o.widthMm)) return false;
    // Onde a folha passa: no eixo (bolso) ou no meio da faixa dela, do lado da face.
    const n = vao.embutida ? 0 : (swingReversed ? -1 : 1) * (meia + AFASTAMENTO_DA_FOLHA_DE_FACE_MM / 2);
    const passos = Math.max(2, Math.ceil((ate - de) / 50));
    for (let k = 0; k <= passos; k++) {
      const t = de + 10 + ((ate - de - 20) * k) / passos;
      const eixo = { x: parede.a.x + ux * t, y: parede.a.y + uy * t } as Point;
      // Ao longo de parede: a própria ou a que continua na reta.
      if ((t < -5 || t > L + 5) && !continuacoes.some((w) => distSeg(eixo, w) < w.thicknessMm / 2)) return false;
      const q = { x: eixo.x - uy * n, y: eixo.y + ux * n } as Point;
      if (obstaculos.some((w) => dentroDoCorpo(q, w))) return false;
    }
    return true;
  };
  const tentativas: [boolean, boolean][] = [
    [vao.hingeAtStart, vao.swingReversed],
    [!vao.hingeAtStart, vao.swingReversed],
    ...(vao.embutida ? [] : ([[vao.hingeAtStart, !vao.swingReversed], [!vao.hingeAtStart, !vao.swingReversed]] as [boolean, boolean][])),
  ];
  const [hingeAtStart, swingReversed] = tentativas.find(([h, s]) => cabe(h, s)) ?? tentativas[0];
  return { hingeAtStart, swingReversed };
}

/**
 * O LADO QUE CABE no modelo do editor (04/12/2026, decisão do usuário: a regra vale também no editor): as
 * paredes do MESMO nível e as outras aberturas da parede (menos a própria, pelo `id` — ao mover, ela não está
 * no caminho de si mesma). Só a de deslizar e a embutida recolhem a folha; as outras voltam como vieram.
 * `modelo` vence o que a abertura tem (trocar o modelo pela barra).
 */
export function ladoDaFolhaNoModelo(
  model: {
    walls: readonly (ParedeDaAbertura & Pick<Wall, 'id' | 'levelId'>)[];
    openings: readonly Pick<Opening, 'id' | 'wallId' | 'offsetMm' | 'widthMm'>[];
  },
  wallId: string,
  vao: { id?: string; kind: Opening['kind']; offsetMm: number; widthMm: number; hingeAtStart?: boolean; swingReversed?: boolean; embutida?: boolean; configuracao?: ConfiguracaoDaEsquadria; modelo?: ModeloDeCorrer },
): { hingeAtStart: boolean; swingReversed: boolean } {
  const atual = { hingeAtStart: vao.hingeAtStart ?? true, swingReversed: vao.swingReversed ?? false };
  const modelo = vao.modelo ?? modeloDeCorrer({ embutida: !!vao.embutida, configuracao: vao.configuracao });
  const parede = model.walls.find((w) => w.id === wallId);
  if (vao.kind !== 'sliding' || modelo === 'correr' || !parede) return atual;
  return ladoQueCabeDaFolha(
    parede,
    { offsetMm: vao.offsetMm, widthMm: vao.widthMm, ...atual, embutida: modelo === 'embutida' },
    model.openings.filter((o) => o.wallId === wallId && o.id !== vao.id),
    model.walls.filter((w) => w.levelId === parede.levelId && w.id !== parede.id),
  );
}

/** Os `FlipOpening` que levam a abertura do lado `de` para o lado `para` (um por eixo que muda). */
export function flipsDoLado(
  openingId: string,
  de: { hingeAtStart: boolean; swingReversed: boolean },
  para: { hingeAtStart: boolean; swingReversed: boolean },
): Command[] {
  return [
    ...(de.hingeAtStart !== para.hingeAtStart ? [{ type: 'FlipOpening' as const, openingId, axis: 'hinge' as const }] : []),
    ...(de.swingReversed !== para.swingReversed ? [{ type: 'FlipOpening' as const, openingId, axis: 'swing' as const }] : []),
  ];
}

/**
 * O LOTE DO EDITOR com o lado da folha (04/12/2026): os `cmds` sobre a abertura `openingId` e, no MESMO lote (um
 * Ctrl+Z), os `FlipOpening` que tiram a folha recolhida da de deslizar/embutida de cima de parede ou de outra
 * abertura, quando o outro lado cabe. Simula o lote no modelo; se o kernel recusar, voltam só os `cmds` — a
 * recusa aparece no `run` do editor, como sempre.
 */
export function comandosComLadoDaFolha(model: BlueprintModel, openingId: string, cmds: Command[]): Command[] {
  let m = model;
  try {
    for (const c of cmds) m = applyCommand(m, c).model;
  } catch {
    return cmds;
  }
  const o = m.openings.find((x) => x.id === openingId);
  if (!o) return cmds;
  // O lado de agora com o mesmo padrão de `ladoDaFolhaNoModelo` (rascunho antigo sem os campos: sem giro fantasma).
  const atual = { hingeAtStart: o.hingeAtStart ?? true, swingReversed: o.swingReversed ?? false };
  return [...cmds, ...flipsDoLado(o.id, atual, ladoDaFolhaNoModelo(m, o.wallId, o))];
}
