/**
 * O MOTOR DO RECONHECIMENTO do Importar do SketchUp (F3 de docs/planos/2026-12-16-skp-direto-no-importar.md,
 * 17/12/2026): tudo o que é pesado no painel — ler o arquivo, reconhecer as paredes, tirar o contorno do lote — mora
 * aqui, para rodar numa Web Worker (`reconhecimentoDoCollada.worker.ts`) ou, sem Worker, no próprio fio
 * (`reconhecimentoEmSegundoPlano.ts`). Medido no TERRAÇO real (111 MB de .skp): o reconhecimento levava ~19 s no fio
 * da tela, e de novo a cada hipótese mudada no painel.
 *
 * O motor GUARDA o arquivo (o texto do .dae, ou a cena do .skp) e os triângulos do último reconhecimento: a tela recebe
 * só o resultado, sem os triângulos — o que ela usava deles (os grupos com superfície e o contorno do lote) sai daqui.
 *
 * E guarda o arquivo JÁ LIDO (triângulos e planos, 17/12/2026): só "ignorar grupos pelo nome" muda a leitura; as
 * outras hipóteses só a busca das paredes. No TERRAÇO real, reler eram 2–3 s a cada hipótese mudada.
 */
import type { Point } from './blueprintKernel';
import { lerParaReconhecer, lidoDosTriangulos, reconhecerNoLido, type ColladaLido, type ColladaPreparado, type OpcoesDeReconhecimento } from './colladaParaKernel';
import { contornoDosTriangulos, medidasDoAnel } from './blueprintLoteDeLinhas';
import type { SkpLido } from './lerSkp';

/**
 * Quem lê o .skp (OpenSKP) vem de fora: a Worker o importa direto (o formato das Workers do projeto, `iife`, não
 * aceita `import()` dentro dela); sem Worker, ele é importado sob demanda, para não pesar no carregamento do editor.
 */
export type LeitorDeSkp = (bytes: Uint8Array) => SkpLido | Promise<SkpLido>;

export interface GrupoComSuperficie {
  nome: string;
  areaM2: number;
}

/** O que a tela recebe do reconhecimento: o resultado sem os triângulos, mais os grupos com superfície. */
export type Reconhecido = Omit<ColladaPreparado, 'triangulos'> & { grupos: GrupoComSuperficie[] };

export type PedidoAoMotor =
  | { tipo: 'abrir'; nome: string; bytes: ArrayBuffer }
  | { tipo: 'reconhecer'; opcoes: OpcoesDeReconhecimento }
  | { tipo: 'contorno'; grupos: string[] };

export type RespostaDoMotor =
  | { ok: true; tipo: 'abrir'; tagsOcultas: string[] }
  | { ok: true; tipo: 'reconhecer'; r: Reconhecido }
  | { ok: true; tipo: 'contorno'; aneis: Point[][] }
  | { ok: false; erro: string };

/**
 * Os GRUPOS COM SUPERFÍCIE (09/12/2026): os que têm faces olhando para cima (ou para baixo, em declive inclusive)
 * somando ao menos 10 m² em planta — o chão do terreno, a laje. O topo de uma parede (6 m × 15 cm) não chega lá, e a
 * lista não vira a lista de todas as paredes.
 */
const AREA_MINIMA_DO_GRUPO_M2 = 10;
export function gruposComSuperficie(tris: ColladaPreparado['triangulos']): GrupoComSuperficie[] {
  const area = new Map<string, number>();
  for (const t of tris) {
    if (!t.origem) continue;
    const [a, b, c] = t.p;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const n = Math.hypot(nx, ny, nz);
    if (n === 0 || Math.abs(nz) / n < 0.2) continue;
    area.set(t.origem, (area.get(t.origem) ?? 0) + Math.abs(nz) / 2 / 1e6);
  }
  return [...area].filter(([, m2]) => m2 >= AREA_MINIMA_DO_GRUPO_M2).map(([nome, areaM2]) => ({ nome, areaM2 })).sort((x, y) => y.areaM2 - x.areaM2);
}

const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Um motor por arquivo aberto. Os pedidos chegam um de cada vez (quem enfileira é `reconhecimentoEmSegundoPlano`). */
export function criarMotorDoCollada(lerSkp: LeitorDeSkp): (pedido: PedidoAoMotor) => Promise<RespostaDoMotor> {
  /** O arquivo aberto, pronto para ler com uma regra de nomes. */
  let fonte: ((ignorarNos: RegExp | null) => ColladaLido) | null = null;
  let triangulos: ColladaPreparado['triangulos'] = [];
  /** A leitura guardada e a regra de nomes com que foi feita (pelo texto: a cópia da Worker cria outro RegExp). */
  let lido: { regra: string; lido: ColladaLido } | null = null;
  return async (pedido) => {
    try {
      if (pedido.tipo === 'abrir') {
        triangulos = [];
        lido = null;
        if (/\.skp$/i.test(pedido.nome)) {
          const skp = await lerSkp(new Uint8Array(pedido.bytes));
          fonte = (ignorarNos) => lidoDosTriangulos(skp.ler(ignorarNos));
          return { ok: true, tipo: 'abrir', tagsOcultas: skp.tagsOcultas };
        }
        const xml = new TextDecoder().decode(pedido.bytes);
        fonte = (ignorarNos) => lerParaReconhecer(xml, ignorarNos);
        return { ok: true, tipo: 'abrir', tagsOcultas: [] };
      }
      if (fonte === null) return { ok: false, erro: 'Nenhum arquivo aberto.' };
      if (pedido.tipo === 'reconhecer') {
        const { ignorarNos } = pedido.opcoes;
        const regra = ignorarNos ? `${ignorarNos.source}/${ignorarNos.flags}` : '';
        if (!lido || lido.regra !== regra) lido = { regra, lido: fonte(ignorarNos) };
        const { triangulos: tris, ...resto } = reconhecerNoLido(lido.lido, pedido.opcoes);
        triangulos = tris;
        return { ok: true, tipo: 'reconhecer', r: { ...resto, grupos: gruposComSuperficie(tris) } };
      }
      const doLote = new Set(pedido.grupos);
      const aneis = contornoDosTriangulos(triangulos.filter((t) => t.origem && doLote.has(t.origem))).sort((x, y) => medidasDoAnel(y).areaM2 - medidasDoAnel(x).areaM2);
      return { ok: true, tipo: 'contorno', aneis };
    } catch (e) {
      return { ok: false, erro: mensagem(e) };
    }
  };
}
