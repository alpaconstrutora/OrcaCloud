/**
 * O .skp em "Importar do SketchUp" (docs/planos/2026-12-16-skp-direto-no-importar.md): os triângulos do modelo, em mm
 * no referencial do kernel, com o NOME do grupo de cada um — o mesmo que `trianguloesDoCollada` dá para o .dae, e daí
 * o mesmo reconhecimento.
 *
 * ─── PELA CENA INSTANCIADA (17/12/2026) ─────────────────────────────────────
 *
 * Até aqui o .skp virava COLLADA (`toDAE` do OpenSKP) e o COLLADA era lido de novo: o `toDAE` junta a malha por
 * MATERIAL, e o nome dos grupos se perdia ("ignorar móvel pelo nome" e "lote por grupo" não valiam para .skp). Lido
 * pela cena instanciada (`buildInstancedScene`), cada colocação tem o seu nó, com nome, tag e matriz — e a geometria
 * de um componente vem uma vez só. No TERRAÇO real (106 MB): abrir em ~metade do tempo, ~3,0 GB contra ~4,8 GB
 * (sem o texto de 384 MB do COLLADA), e as MESMAS paredes nos 7 .skp reais conferidos — o que só valeu depois do
 * reconhecedor estável a ruído (#1198): antes, a diferença de menos de 1 mm entre os dois caminhos mudava paredes.
 *
 * ─── O QUE FICA DE FORA ─────────────────────────────────────────────────────
 *
 * - Colocação OCULTA ("Ocultar" no SketchUp) e o que tem dentro: o OpenSKP a mantém na árvore com `hidden`.
 * - Colocação numa TAG oculta e tudo o que tem dentro — mesmo peça de tag visível dentro de grupo de tag oculta (no
 *   TERRAÇO, as árvores da tag "TREE" no grupo "GARDEN 1"): no SketchUp o grupo esconde tudo o que tem dentro. A tag
 *   do nó já vem com a herança resolvida.
 * - ⚠️ Face SOLTA marcada direto com uma tag oculta passa: a cena não diz a tag por face (pedido aberto no projeto:
 *   openskp#951).
 *
 * ─── NOMES ──────────────────────────────────────────────────────────────────
 *
 * O nome de um nó é o da cópia; sem ele, o da definição (o OpenSKP já faz isso); `nameIsGenerated` marca o que não é
 * nome de verdade ("Component_5") — esse não conta. A ORIGEM do triângulo é o nome mais próximo acima dele. "Ignorar
 * pelo nome" olha a CADEIA inteira: a "Estante" dentro do grupo "Mobiliário" é móvel.
 */
import { buildInstancedScene } from 'openskp';
import type { TrianguloNoMundo, TriangulosLidos } from './colladaParaKernel';

type Cena = ReturnType<typeof buildInstancedScene>;
type No = Cena['sceneHierarchy'];
type V3 = TrianguloNoMundo['p'][number];

export interface SkpLido {
  /** Tags desligadas no arquivo, cuja geometria ficou de fora — a tela diz quais. */
  tagsOcultas: string[];
  /** Os triângulos, com a regra de nomes dada. A cena fica guardada: mudar a regra não relê o arquivo. */
  ler: (ignorarNos: RegExp | null) => TriangulosLidos;
}

const IDENTIDADE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** a·b, matrizes 4×4 em colunas (glTF). */
function compor(a: readonly number[], b: readonly number[]): number[] {
  const r = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let l = 0; l < 4; l++) for (let k = 0; k < 4; k++) r[c * 4 + l] += a[k * 4 + l] * b[c * 4 + k];
  return r;
}

const GRANDE_DEMAIS = 'O modelo é grande demais para o navegador ler de uma vez. Numa cópia no SketchUp, apague o que não é parede (mobiliário, vegetação, entorno), ou exporte só a seleção em COLLADA (.dae).';

export function lerSkp(bytes: Uint8Array): SkpLido {
  let cena: Cena;
  try {
    // Sem as linhas soltas (o reconhecimento não as usa). A cópia do verso das faces pintadas dos dois lados FICA: sem
    // ela (`frontSideOnly`) as paredes andavam 1–2 mm (ela entra na média do plano) — e o caminho do COLLADA a tinha.
    cena = buildInstancedScene(bytes, { includeCurveSets: false });
  } catch (e) {
    if (e instanceof RangeError) throw new Error(GRANDE_DEMAIS);
    throw new Error(`Não foi possível ler o arquivo como .skp do SketchUp (${e instanceof Error ? e.message : String(e)}).`);
  }
  const ocultas = cena.layerHidden ?? {};
  const tagsOcultas = Object.keys(ocultas).filter((t) => ocultas[t]).sort();
  const recursos = new Map(cena.meshResources.map((r) => [r.id, r]));
  const avisos = cena.unreadRootEntities ? [`${cena.unreadRootEntities} objeto(s) do arquivo não puderam ser lidos (formato antigo do SketchUp).`] : [];

  const ler = (ignorarNos: RegExp | null): TriangulosLidos => {
    const triangulos: TrianguloNoMundo[] = [];
    let instancias = 0;
    let ignorados = 0;
    const visitar = (no: No, acumulada: readonly number[], nomes: readonly string[]) => {
      if (no.hidden || ocultas[no.layer]) return;
      const m = compor(acumulada, no.matrix);
      const cadeia = no !== cena.sceneHierarchy && no.name && !no.nameIsGenerated ? [...nomes, no.name] : nomes;
      const recurso = no.meshResourceId ? recursos.get(no.meshResourceId) : undefined;
      if (recurso) {
        instancias++;
        if (ignorarNos && cadeia.some((n) => ignorarNos.test(n))) {
          for (const p of recurso.primitives) ignorados += p.indices.length / 3;
        } else {
          const origem = cadeia.length ? cadeia[cadeia.length - 1] : null;
          // Cópia ESPELHADA (determinante negativo): o triângulo vira do avesso; a ordem dos vértices volta ao direito.
          const espelhada = m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]) < 0;
          for (const p of recurso.primitives) {
            const pos = p.positions, ix = p.indices;
            // Metros, Y para cima (glTF) → mm, Z para cima: (x, y, z) glTF = (x, z, −y) SketchUp → kernel (x, −z, y)·1000
            // — o mesmo que o ramo Z_UP de `trianguloesDoCollada` dá para o SketchUp.
            const ponto = (k: number): V3 => {
              const x = pos[3 * k], y = pos[3 * k + 1], z = pos[3 * k + 2];
              return [(m[0] * x + m[4] * y + m[8] * z + m[12]) * 1000, (m[2] * x + m[6] * y + m[10] * z + m[14]) * 1000, (m[1] * x + m[5] * y + m[9] * z + m[13]) * 1000];
            };
            for (let i = 0; i + 2 < ix.length; i += 3) {
              const a = ponto(ix[i]), b = ponto(ix[i + 1]), c = ponto(ix[i + 2]);
              triangulos.push({ p: espelhada ? [a, c, b] : [a, b, c], origem });
            }
          }
        }
      }
      for (const filho of no.children) visitar(filho, m, cadeia);
    };
    visitar(cena.sceneHierarchy, IDENTIDADE, []);
    return {
      triangulos,
      resumo: { unidadeM: 1, upAxis: 'Z_UP', geometrias: cena.meshResources.length, instancias, triangulos: triangulos.length, triangulosIgnoradosPorNome: ignorados },
      avisos,
    };
  };
  return { tagsOcultas, ler };
}
