/**
 * O QUADRO DE COMPONENTES (08/12/2026, Analisar › Quantitativos: *"incluir todos os componentes por exemplo
 * (janelas, portas, varandas etc). Listar todos os detalhes de cada componente (quantidade, tipo, modelo, medidas
 * etc)"*).
 *
 * Uma linha por TIPO igual — o que se confere contra a planta e se cota: "J1 · 2 folhas de correr · 120 × 100 cm ·
 * peitoril 90–110 cm · 3 un · 3,60 m² · Térreo: Sala". O usuário escolheu agrupar POR TIPO (não peça a peça) e os
 * grupos: esquadrias, varandas, guarda-corpos e corrimãos, escadas e rampas, móveis/louças/equipamentos, vagas,
 * muros e portões. Instalações e estrutura continuam nas abas delas.
 *
 * ─── POR QUE FORA DE `computeQuantities` ──────────────────────────────────
 *
 * É LEITURA do que o quantitativo já mediu (o quadro de esquadrias, as escadas, os ambientes) somada a detalhes do
 * modelo (peitoril, vidro, onde a peça está). Dentro do kernel, mudaria o payload versionado (`quant-*`), o hash e o
 * que o orçamento cita — por uma tabela de conferência. Aqui não muda nada disso.
 *
 * Só entra o que é NOVO (o que se compra), como no quadro de esquadrias do kernel; o existente e o demolido seguem
 * no Resumo.
 */
import {
  CATALOGO_DE_COMPONENTES,
  ROTULO_DA_FAMILIA_DE_COMPONENTE,
  ROTULO_DA_PROTECAO_SOLAR,
  ROTULO_DO_MATERIAL_DE_GUARDA_CORPO,
  ROTULO_DO_TIPO_DE_MURO,
  ROTULO_DO_TIPO_DE_PORTAO,
  ROTULO_DO_TIPO_DE_VAGA,
  aberturasDoAmbiente,
  comprimentoDoGuardaCorpo,
  comprimentoDoMuro,
  ehConjunto,
  faseDe,
  unidadeDaEtiqueta,
  ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM,
  type BlueprintModel,
  type GuardaCorpo,
  type MarcaDeEmergencia,
  type Opening,
  type Point,
  type Space,
  type computeQuantities,
} from './blueprintKernel';
import { textoEmCm } from './blueprintMedidaCm';
import { FICHA_DO_USO, usoDoAmbiente } from './blueprintPrograma';
import type { RotuloDoUsoNoDesenho } from './blueprintUsosDaOrganizacao';
import { dentroDoAmbiente } from './blueprintUnidades';

type Quant = ReturnType<typeof computeQuantities>;

/** Os grupos, NA ORDEM do quadro. */
export const GRUPOS_DO_QUADRO_DE_COMPONENTES = [
  'Portas',
  'Portas de correr',
  'Janelas',
  'Vãos livres',
  'Varandas',
  'Guarda-corpos',
  'Corrimãos',
  'Escadas e rampas',
  'Móveis, louças e equipamentos',
  'Vagas',
  'Muros',
  'Portões',
] as const;
export type GrupoDoQuadroDeComponentes = (typeof GRUPOS_DO_QUADRO_DE_COMPONENTES)[number];

export interface LinhaDoQuadroDeComponentes {
  chave: string;
  grupo: GrupoDoQuadroDeComponentes;
  /** "J1", "Porta 800×2100", "Vidro", "Vaso sanitário", "PCD"… */
  tipo: string;
  /** Configuração, item, descrição, vidro, material, rótulos — o que distingue o modelo. `''` = nada declarado. */
  modelo: string;
  /** "120 × 100 cm · peitoril 110 cm", "h 110 cm · esp. 5 cm", "40 × 65 × 40 cm"… */
  medidas: string;
  /** Quantas PEÇAS do tipo (unidades). */
  quantidade: number;
  /** A grandeza que se compra além da contagem: área (m²) ou comprimento (m). `'—'` quando não há. */
  total: string;
  /** "Térreo: Sala, Quarto 1 · Superior: Sala". */
  onde: string;
  /** As peças do tipo, para selecionar no desenho. */
  ids: string[];
}

const ROTULO_DA_EMERGENCIA: Record<MarcaDeEmergencia, string> = { SAIDA: 'saída de emergência', CORTA_FOGO: 'corta-fogo', ANTIPANICO: 'antipânico' };
/** Até quantos ambientes o "onde" de um pavimento lista antes do "+N". */
const MAX_AMBIENTES_NO_ONDE = 4;

const decimal = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const m2 = (v: number) => `${decimal(v)} m²`;
const metros = (v: number) => `${decimal(v)} m`;
const cm = (mm: number) => textoEmCm(Math.round(mm));
const juntar = (partes: readonly (string | null | undefined | false)[]) => partes.filter(Boolean).join(' · ');

/** "Térreo: Sala, Quarto · Superior" — pavimentos na ordem do modelo, ambientes sem repetir. */
function textoDoOnde(model: BlueprintModel, onde: Map<string, Set<string>>): string {
  return model.levels
    .filter((l) => onde.has(l.id))
    .map((l) => {
      const nomes = [...onde.get(l.id)!].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
      if (nomes.length === 0) return l.name;
      const mostrados = nomes.slice(0, MAX_AMBIENTES_NO_ONDE).join(', ');
      return `${l.name}: ${mostrados}${nomes.length > MAX_AMBIENTES_NO_ONDE ? ` +${nomes.length - MAX_AMBIENTES_NO_ONDE}` : ''}`;
    })
    .join(' · ');
}

/** Uma linha em montagem: as peças do tipo e onde cada uma está. */
interface Acumulado {
  linha: Omit<LinhaDoQuadroDeComponentes, 'onde' | 'quantidade' | 'total' | 'ids'>;
  ids: string[];
  soma: number;
  formatarTotal: ((soma: number) => string) | null;
  onde: Map<string, Set<string>>;
}

/**
 * @param rotuloDoUso o nome do uso no catálogo da organização (o editor passa o seu); sem editor, o do app.
 */
export function quadroDeComponentes(
  model: BlueprintModel,
  quant: Quant,
  rotuloDoUso: RotuloDoUsoNoDesenho = (_spaceId, uso) => FICHA_DO_USO[uso].rotulo,
): LinhaDoQuadroDeComponentes[] {
  const nivelDaParede = new Map(model.walls.map((w) => [w.id, w.levelId]));
  const etiqueta = new Map(model.labels.map((l) => [l.uid, l]));
  /**
   * ⚠️ O ambiente pelo USO, como o desenho e a tela Ambientes o escrevem (`primeirasLinhasDoRotulo`): no rascunho
   * real (08/12/2026) as etiquetas se chamam "Ambiente 7" e o que a planta mostra é "Sala". O nome só vale sem uso.
   */
  const nomeDoAmbiente = (s: Space): string | null => {
    const uso = s.labelUid ? etiqueta.get(s.labelUid)?.uso : null;
    return uso ? rotuloDoUso(s.id, uso) : s.name?.trim() || null;
  };
  const nomesEm = (s: Space | null): string[] => {
    const n = s ? nomeDoAmbiente(s) : null;
    return n ? [n] : [];
  };
  const espacosDoNivel = new Map<string, Space[]>();
  for (const s of model.spaces) espacosDoNivel.set(s.levelId, [...(espacosDoNivel.get(s.levelId) ?? []), s]);
  const ambienteEm = (levelId: string, p: Point) => (espacosDoNivel.get(levelId) ?? []).find((s) => dentroDoAmbiente(s, p)) ?? null;

  // Abertura → os ambientes de que ela é contorno (a porta entre a sala e a varanda é das duas).
  const ambientesDaAbertura = new Map<string, string[]>();
  for (const s of model.spaces) {
    const nome = nomeDoAmbiente(s);
    if (!nome) continue;
    for (const o of aberturasDoAmbiente(s, model.walls, model.openings)) ambientesDaAbertura.set(o.id, [...(ambientesDaAbertura.get(o.id) ?? []), nome]);
  }

  const linhas = new Map<string, Acumulado>();
  /** Acrescenta uma peça ao tipo `chave` — a 1ª peça cria a linha. */
  const somar = (
    chave: string,
    linha: () => Acumulado['linha'],
    peca: { id: string; levelId: string | undefined; ambientes: readonly string[]; soma?: number },
    formatarTotal: Acumulado['formatarTotal'],
  ) => {
    let a = linhas.get(chave);
    if (!a) linhas.set(chave, (a = { linha: linha(), ids: [], soma: 0, formatarTotal, onde: new Map() }));
    a.ids.push(peca.id);
    a.soma += peca.soma ?? 0;
    if (peca.levelId) {
      const nomes = a.onde.get(peca.levelId) ?? new Set<string>();
      for (const n of peca.ambientes) nomes.add(n);
      a.onde.set(peca.levelId, nomes);
    }
  };

  // ─── ESQUADRIAS: o quadro do kernel, com o que ele não carrega (peitoril, vidro, emergência, embutida) ───
  const abertura = new Map(model.openings.map((o) => [o.id, o]));
  const GRUPO_DA_ESQUADRIA = { door: 'Portas', sliding: 'Portas de correr', window: 'Janelas' } as const;
  for (const e of quant.totais.porEsquadria) {
    const pecas = e.openingIds.map((id) => abertura.get(id)).filter((o): o is Opening => !!o);
    const peitoris = [...new Set(pecas.map((o) => o.sillMm))].sort((a, b) => a - b);
    const peitoril =
      e.tipo === 'window' && peitoris.length
        ? `peitoril ${peitoris.length === 1 ? cm(peitoris[0]) : `${cm(peitoris[0])}–${cm(peitoris[peitoris.length - 1])}`} cm`
        : null;
    const protecoes = [...new Set(pecas.filter((o) => o.vidro).map((o) => ROTULO_DA_PROTECAO_SOLAR[o.vidro!.protecao]))];
    const emergencia = [...new Set(pecas.flatMap((o) => o.emergencia ?? []))].map((x) => ROTULO_DA_EMERGENCIA[x]);
    for (const o of pecas) {
      somar(
        `esquadria:${e.assinatura}`,
        () => ({
          chave: `esquadria:${e.assinatura}`,
          grupo: GRUPO_DA_ESQUADRIA[e.tipo],
          tipo: e.nome,
          modelo: juntar([
            e.configuracao,
            e.tipo === 'sliding' && pecas.every((p) => p.embutida) && 'embutida',
            e.itemCode,
            e.descricao,
            protecoes.length > 0 && `vidro: ${protecoes.join(', ').toLowerCase()}`,
            emergencia.join(', '),
          ]),
          medidas: juntar([`${cm(e.larguraM * 1000)} × ${cm(e.alturaM * 1000)} cm`, peitoril]),
        }),
        { id: o.id, levelId: nivelDaParede.get(o.wallId), ambientes: ambientesDaAbertura.get(o.id) ?? [], soma: (o.widthMm * o.heightMm) / 1e6 },
        m2,
      );
    }
  }
  // VÃO LIVRE: fora do quadro do kernel (não há caixilho a comprar), mas é componente do desenho.
  for (const q of quant.aberturas) {
    if (q.tipo !== 'passage') continue;
    const o = abertura.get(q.openingId);
    const chave = `vao:${q.larguraM}:${q.alturaM}`;
    somar(
      chave,
      () => ({ chave, grupo: 'Vãos livres', tipo: 'Vão livre', modelo: '', medidas: `${cm(q.larguraM * 1000)} × ${cm(q.alturaM * 1000)} cm` }),
      { id: q.openingId, levelId: o ? nivelDaParede.get(o.wallId) : undefined, ambientes: ambientesDaAbertura.get(q.openingId) ?? [], soma: q.areaM2 },
      m2,
    );
  }

  // ─── VARANDAS: o ambiente de uso varanda, com o guarda-corpo que o fecha ───
  const ambienteMedido = new Map(quant.ambientes.map((a) => [a.spaceId, a]));
  for (const s of model.spaces) {
    const et = s.labelUid ? etiqueta.get(s.labelUid) : undefined;
    if (usoDoAmbiente(s.name ?? et?.name, et?.tipoDeAmbiente, et?.uso) !== 'VARANDA') continue;
    const medido = ambienteMedido.get(s.id);
    const fechamento = guardaCorposNoContorno(model.guardaCorpos ?? [], s);
    const modelo = fechamento.length
      ? juntar([
          ...new Set(fechamento.map((g) => `${g.tipo === 'CORRIMAO' ? 'Corrimão' : 'Guarda-corpo'} · ${ROTULO_DO_MATERIAL_DE_GUARDA_CORPO[g.material]} · h ${cm(g.alturaMm)} cm`)),
          metros(fechamento.reduce((t, g) => t + comprimentoDoGuardaCorpo(g), 0) / 1000),
        ])
      : '';
    const area = medido?.areaPisoM2 ?? s.areaMm2 / 1e6;
    const perimetro = medido?.perimetroEixoM ?? s.perimeterMm / 1000;
    const nome = nomeDoAmbiente(s) ?? 'Varanda';
    const chave = `varanda:${nome}:${decimal(area)}:${decimal(perimetro)}:${modelo}`;
    const unidade = s.labelUid ? unidadeDaEtiqueta(model, s.labelUid)?.numero : undefined;
    somar(
      chave,
      () => ({ chave, grupo: 'Varandas', tipo: nome, modelo, medidas: `piso ${m2(area)} · perímetro ${metros(perimetro)}` }),
      { id: s.id, levelId: s.levelId, ambientes: unidade ? [unidade] : [], soma: area },
      m2,
    );
  }

  // ─── GUARDA-CORPOS E CORRIMÃOS: tipo × material × altura × espessura × item ───
  for (const g of model.guardaCorpos ?? []) {
    const espessura = g.espessuraMm ?? ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM;
    const chave = `guarda:${g.modelo ?? ''}:${g.tipo}:${g.material}:${g.alturaMm}:${espessura}:${g.itemCode}:${g.descricao}`;
    // O guarda-corpo corre SOBRE o contorno (conta como parede): onde está é o ambiente que ele fecha — o ponto
    // do meio cairia na linha entre dois ambientes e acharia qualquer um deles.
    const fechados = (espacosDoNivel.get(g.levelId) ?? []).filter((s) => guardaCorposNoContorno([g], s).length > 0);
    somar(
      chave,
      () => ({
        chave,
        grupo: g.tipo === 'CORRIMAO' ? 'Corrimãos' : 'Guarda-corpos',
        // Com modelo do cadastro (0.117.0) o Tipo é o nome dele, como a esquadria; o material vai para o Modelo.
        tipo: g.modelo || ROTULO_DO_MATERIAL_DE_GUARDA_CORPO[g.material],
        modelo: juntar([g.modelo ? ROTULO_DO_MATERIAL_DE_GUARDA_CORPO[g.material] : null, g.itemCode, g.descricao]),
        medidas: `h ${cm(g.alturaMm)} cm · esp. ${cm(espessura)} cm`,
      }),
      { id: g.id, levelId: g.levelId, ambientes: fechados.flatMap(nomesEm), soma: comprimentoDoGuardaCorpo(g) / 1000 },
      metros,
    );
  }

  // ─── ESCADAS E RAMPAS: as medidas que o kernel usou (degraus, espelho, piso) ───
  const escada = new Map((model.stairs ?? []).map((e) => [e.id, e]));
  for (const e of quant.escadas) {
    const rampa = e.tipo === 'RAMPA';
    const medidas = rampa
      ? `largura ${cm(e.larguraM * 1000)} cm · inclinação ${e.inclinacaoPct.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
      : `largura ${cm(e.larguraM * 1000)} cm · ${e.degraus} degraus · espelho ${cm(e.espelhoM * 1000)} cm · piso ${cm(e.pisoM * 1000)} cm`;
    // Frente 3c: com modelo do cadastro, o Tipo é o nome dele e o tipo (escada/rampa) vai para a coluna Modelo.
    const modelo = escada.get(e.escadaId)?.modelo ?? '';
    const chave = `escada:${modelo}:${e.tipo}:${medidas}`;
    somar(
      chave,
      () => ({ chave, grupo: 'Escadas e rampas', tipo: modelo || (rampa ? 'Rampa' : 'Escada'), modelo: modelo ? (rampa ? 'Rampa' : 'Escada') : '', medidas }),
      { id: e.escadaId, levelId: escada.get(e.escadaId)?.levelId, ambientes: [], soma: e.comprimentoInclinadoM },
      metros,
    );
  }

  // ─── MÓVEIS, LOUÇAS E EQUIPAMENTOS: o conjunto conta pelos filhos — o pai é só o agrupador ───
  for (const c of model.componentes ?? []) {
    if (ehConjunto(c.tipoId) || faseDe(c) !== 'NOVO') continue;
    const rotulo = c.rotulo?.trim() || '';
    const doTipo = CATALOGO_DE_COMPONENTES[c.tipoId]?.rotulo ?? c.tipoId;
    // Frente 3c: com modelo do cadastro, o Tipo é o nome dele e o tipo do catálogo vai para a coluna Modelo.
    const chave = `componente:${c.modelo ?? ''}:${c.tipoId}:${c.larguraMm}:${c.profundidadeMm}:${c.alturaMm}:${rotulo}`;
    somar(
      chave,
      () => ({
        chave,
        grupo: 'Móveis, louças e equipamentos',
        tipo: c.modelo || doTipo,
        modelo: juntar(c.modelo ? [doTipo, rotulo] : [ROTULO_DA_FAMILIA_DE_COMPONENTE[c.familia], rotulo]),
        medidas: `${cm(c.larguraMm)} × ${cm(c.profundidadeMm)} × ${cm(c.alturaMm)} cm`,
      }),
      { id: c.id, levelId: c.levelId, ambientes: nomesEm(ambienteEm(c.levelId, c.at)) },
      null,
    );
  }

  // ─── VAGAS ───
  for (const v of model.vagas ?? []) {
    const chave = `vaga:${v.modelo ?? ''}:${v.tipo}:${v.larguraMm}:${v.comprimentoMm}`;
    somar(
      chave,
      () => ({ chave, grupo: 'Vagas', tipo: v.modelo || ROTULO_DO_TIPO_DE_VAGA[v.tipo], modelo: v.modelo ? ROTULO_DO_TIPO_DE_VAGA[v.tipo] : '', medidas: `${cm(v.larguraMm)} × ${cm(v.comprimentoMm)} cm` }),
      { id: v.id, levelId: v.levelId, ambientes: nomesEm(ambienteEm(v.levelId, v.at)), soma: (v.larguraMm * v.comprimentoMm) / 1e6 },
      m2,
    );
  }

  // ─── MUROS E PORTÕES: o portão tem a altura do muro em que está ───
  for (const mu of model.muros ?? []) {
    const mureta = mu.tipo === 'MURETA_COM_GRADE' && mu.alturaDaMuretaMm ? `mureta ${cm(mu.alturaDaMuretaMm)} cm` : null;
    const chave = `muro:${mu.modelo ?? ''}:${mu.tipo}:${mu.alturaMm}:${mu.espessuraMm}:${mu.alturaDaMuretaMm ?? ''}`;
    somar(
      chave,
      () => ({ chave, grupo: 'Muros', tipo: mu.modelo || ROTULO_DO_TIPO_DE_MURO[mu.tipo], modelo: mu.modelo ? ROTULO_DO_TIPO_DE_MURO[mu.tipo] : '', medidas: juntar([`h ${cm(mu.alturaMm)} cm`, `esp. ${cm(mu.espessuraMm)} cm`, mureta]) }),
      { id: mu.id, levelId: mu.levelId, ambientes: [], soma: comprimentoDoMuro(mu) / 1000 },
      metros,
    );
    for (const p of mu.portoes) {
      const chaveP = `portao:${p.tipo}:${p.larguraMm}:${mu.alturaMm}`;
      somar(
        chaveP,
        () => ({ chave: chaveP, grupo: 'Portões', tipo: ROTULO_DO_TIPO_DE_PORTAO[p.tipo], modelo: '', medidas: `${cm(p.larguraMm)} × ${cm(mu.alturaMm)} cm` }),
        { id: mu.id, levelId: mu.levelId, ambientes: [], soma: (p.larguraMm * mu.alturaMm) / 1e6 },
        m2,
      );
    }
  }

  const ordem = (g: GrupoDoQuadroDeComponentes) => GRUPOS_DO_QUADRO_DE_COMPONENTES.indexOf(g);
  return [...linhas.values()]
    .map(({ linha, ids, soma, formatarTotal, onde }) => ({
      ...linha,
      quantidade: ids.length,
      total: formatarTotal ? formatarTotal(soma) : '—',
      onde: textoDoOnde(model, onde),
      ids,
    }))
    .sort((a, b) => ordem(a.grupo) - ordem(b.grupo) || a.tipo.localeCompare(b.tipo, 'pt-BR', { numeric: true }) || a.medidas.localeCompare(b.medidas, 'pt-BR', { numeric: true }));
}

/** Os guarda-corpos que correm sobre o contorno do ambiente — o meio de algum trecho encosta num lado do anel. */
function guardaCorposNoContorno(guardaCorpos: readonly GuardaCorpo[], s: Space): GuardaCorpo[] {
  return guardaCorpos.filter((g) => {
    if (g.levelId !== s.levelId) return false;
    const folga = (g.espessuraMm ?? ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM) / 2 + 50;
    for (let i = 1; i < g.pontos.length; i++) {
      const meio = { x: (g.pontos[i - 1].x + g.pontos[i].x) / 2, y: (g.pontos[i - 1].y + g.pontos[i].y) / 2 };
      for (let k = 0; k < s.ring.length; k++) if (distAoSegmento(meio, s.ring[k], s.ring[(k + 1) % s.ring.length]) <= folga) return true;
    }
    return false;
  });
}

function distAoSegmento(p: Point, a: Point, b: Point): number {
  const L2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / L2));
  return Math.hypot(p.x - (a.x + (b.x - a.x) * t), p.y - (a.y + (b.y - a.y) * t));
}
