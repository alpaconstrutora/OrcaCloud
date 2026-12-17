/**
 * .skp → COLLADA, para o MESMO reconhecimento do .dae (`prepararCollada`) — F1 de
 * docs/planos/2026-12-16-skp-direto-no-importar.md.
 *
 * ─── POR QUE PASSAR PELO COLLADA ────────────────────────────────────────────
 *
 * O OpenSKP (MIT, leitura do .skp feita por engenharia reversa, sem o SDK da Trimble) já escreve COLLADA. Medido em
 * 16/12/2026 no TERRAÇO r8 real: o .skp lido assim dá 35 paredes / 144,3 m, as mesmas do .dae que o próprio SketchUp
 * exporta. Ler os triângulos direto, com o nome de cada grupo, deu 37 / 172,5 m por uma causa não achada — e o
 * usuário escolheu o caminho que bate com a referência.
 *
 * ⚠️ O preço: o `toDAE` junta a malha por MATERIAL, então o nome dos grupos não chega. Com .skp, "ignorar móvel pelo
 * nome" e "lote por grupo" não funcionam; o .dae exportado do SketchUp continua tendo os dois.
 *
 * ─── TAG OCULTA ─────────────────────────────────────────────────────────────
 *
 * O OpenSKP tira o que foi escondido com "Ocultar", mas NÃO aplica a visibilidade das tags: ela vem à parte, em
 * `layerHidden`. Sem o filtro, o estudo antigo que o arquiteto deixou numa tag desligada viraria parede. O SketchUp,
 * ao exportar COLLADA, também deixa de fora o que está oculto.
 *
 * O filtro vale por GRUPO/COMPONENTE (a tag da instância, herdada pelos de dentro) — que é como o SketchUp é usado.
 * E vale para o que está DENTRO de um grupo de tag oculta mesmo com tag visível própria (17/12/2026): no SketchUp o
 * grupo esconde tudo o que tem dentro, mas a malha do OpenSKP só diz a tag mais próxima. Ver `sobTagOculta`.
 * ⚠️ Face SOLTA marcada direto com uma tag oculta passa: o OpenSKP 1.11 não expõe a tag por face na cena (só
 * resume por definição) nem tem opção de visibilidade de tag no `buildScene`. Medido no teste.
 */
import { buildScene, toDAE } from 'openskp';

type Cena = ReturnType<typeof buildScene>;
type No = Cena['sceneHierarchy'];
type Malha = Cena['meshIndex'][string];

/**
 * As malhas com um grupo/componente ACIMA numa tag oculta. A malha não diz quem está acima dela; a árvore
 * (`sceneHierarchy`) diz, com a tag de cada nó. As duas saem da mesma matriz: a colocação é reconhecida por definição,
 * posição no mundo e profundidade. Se duas colocações coincidem e uma está sob tag oculta e a outra não, a malha FICA
 * (não some com o que está à vista).
 */
function sobTagOculta(cena: Cena, ocultas: Record<string, boolean>): (malha: Malha) => boolean {
  const chave = (definicao: string, posicao: readonly number[], profundidade: number) => `${definicao}|${posicao.join(',')}|${profundidade}`;
  const contagem = new Map<string, { oculta: number; visivel: number }>();
  const visitar = (no: No, profundidade: number, acimaOculta: boolean) => {
    for (const filho of no.children) {
      const k = chave(filho.definitionName, filho.positionMm, profundidade + 1);
      const c = contagem.get(k) ?? { oculta: 0, visivel: 0 };
      if (acimaOculta) c.oculta++;
      else c.visivel++;
      contagem.set(k, c);
      visitar(filho, profundidade + 1, acimaOculta || !!ocultas[filho.layer]);
    }
  };
  visitar(cena.sceneHierarchy, 0, false);
  return (malha) => {
    const c = contagem.get(chave(malha.definitionName, malha.positionMm, malha.path.split(' / ').length - 1));
    return !!c && c.oculta > 0 && c.visivel === 0;
  };
}

export interface SkpLido {
  /** O COLLADA, para `prepararCollada`. */
  xml: string;
  /** Tags desligadas no arquivo, cuja geometria ficou de fora — a tela diz quais. */
  tagsOcultas: string[];
}

export function skpParaCollada(bytes: Uint8Array): SkpLido {
  let cena: ReturnType<typeof buildScene>;
  try {
    cena = buildScene(bytes);
  } catch (e) {
    throw new Error(`Não foi possível ler o arquivo como .skp do SketchUp (${e instanceof Error ? e.message : String(e)}).`);
  }
  const ocultas = cena.layerHidden ?? {};
  const tagsOcultas = Object.keys(ocultas).filter((t) => ocultas[t]).sort();
  const debaixoDeOculta = tagsOcultas.length > 0 ? sobTagOculta(cena, ocultas) : () => false;
  let xml: string;
  try {
    ({ xml } = toDAE(cena, { include: (_p, meta) => !(meta && (ocultas[meta.layer] || debaixoDeOculta(meta))) }));
  } catch (e) {
    // O COLLADA é um texto só, e o JavaScript não aceita texto acima de ~512 MB (o TERRAÇO real, 106 MB de .skp, dá 384).
    if (!(e instanceof RangeError)) throw e;
    throw new Error('O modelo é grande demais para o navegador ler de uma vez. Numa cópia no SketchUp, apague o que não é parede (mobiliário, vegetação, entorno), ou exporte só a seleção em COLLADA (.dae).');
  }
  return { xml, tagsOcultas };
}
