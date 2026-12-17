/**
 * GERADOR DE TRECHOS DE REVESTIMENTO DE PAREDE (13/12/2026, `docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md`).
 *
 * O ambiente declara o revestimento das paredes (`acabamentos.parede`: modelo, camadas e a faixa base–topo) e o
 * quantitativo o deriva pelo perímetro. "Gerar trechos" transforma essa declaração em TRECHOS editáveis — um por lado
 * do ambiente que tem parede — no molde de `sugerirRodapes`, para recortar à mão ("azulejo só na parede da pia").
 *
 * O trecho cobre o lado inteiro: o vão dentro da faixa é descontado na medida (`medirTrechoDeRevestimento`), não
 * quebrando o trecho. O ambiente com trecho deixa de ter o derivado (o trecho vale no lugar), então a soma dos trechos
 * gerados é a mesma área que o ambiente media. Idempotente por etiqueta: ambiente que já tem trecho é pulado.
 *
 * Desde quant-1.32.0 (17/12/2026) o trecho corre na FACE INTERNA da parede (`ladosRecuados`), não no eixo — o mesmo
 * comprimento do derivado, que também passou a andar pela face. Desde quant-1.34.0, quem tem vazio anda pelos lados
 * DELE que têm material atrás — os mesmos do derivado.
 */
import { acabamentosDoAmbiente, clonarCamadas, ladoComMaterial, ladoSemParede, ladosDoVazio, ladosRecuados, paredesDaArea, type BlueprintModel, type Command, type ObjectId, type Point } from './blueprintKernel';

export interface ResultadoDaSugestaoDeRevestimento {
  comandos: Command[];
  pulados: { spaceId: ObjectId; nome: string; motivo: string }[];
}

/** Os trechos de revestimento dos ambientes do pavimento (ou só dos `spaceIds` dados) que declaram revestimento. */
export function sugerirRevestimentos(model: BlueprintModel, levelId: ObjectId, spaceIds?: readonly ObjectId[]): ResultadoDaSugestaoDeRevestimento {
  const comandos: Command[] = [];
  const pulados: ResultadoDaSugestaoDeRevestimento['pulados'] = [];
  const pedidos = spaceIds ? new Set(spaceIds) : null;
  const comTrecho = new Set((model.revestimentos ?? []).map((r) => r.spaceUid).filter((u): u is string => !!u));
  const paredesDoNivel = paredesDaArea(model).filter((w) => w.levelId === levelId);
  for (const s of model.spaces) {
    if (s.levelId !== levelId || s.ring.length < 3 || (pedidos && !pedidos.has(s.id))) continue;
    const nome = s.name?.trim() || 'Ambiente';
    const parede = acabamentosDoAmbiente(model, s)?.parede;
    if (!parede) {
      pulados.push({ spaceId: s.id, nome, motivo: 'sem revestimento declarado' });
      continue;
    }
    if (s.labelUid && comTrecho.has(s.labelUid)) {
      pulados.push({ spaceId: s.id, nome, motivo: 'já tem trechos de revestimento' });
      continue;
    }
    const faces: { a: Point; b: Point }[] = [];
    if (s.vazio) {
      for (const lado of ladosDoVazio(s.vazio)) if (ladoComMaterial(lado) && lado.comprimentoMm >= 1) faces.push(lado);
    } else {
      const lados = ladosRecuados(s.ring, paredesDoNivel);
      for (let i = 0; i < s.ring.length; i++) {
        // Lado sobre separador de ambiente (sem parede) não recebe revestimento — a mesma regra do rodapé.
        if (ladoSemParede(s.ring[i], s.ring[(i + 1) % s.ring.length], s.levelId, model.walls, model.boundaries)) continue;
        if (lados[i].comprimentoMm >= 1) faces.push(lados[i]);
      }
    }
    for (const face of faces) {
      comandos.push({
        type: 'AddRevestimento',
        levelId,
        pontos: [{ ...face.a }, { ...face.b }],
        baseMm: parede.baseMm,
        topoMm: parede.topoMm,
        camadas: clonarCamadas(parede.camadas)!,
        ...(parede.modelo ? { modelo: parede.modelo } : {}),
        sugerido: true,
        ...(s.labelUid ? { spaceUid: s.labelUid } : {}),
      });
    }
  }
  return { comandos, pulados };
}
