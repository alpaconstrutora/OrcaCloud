/**
 * Serialização canônica e hash do snapshot (PRD §9.2, §15.3).
 *
 * O critério de saída do Spike A é "igualdade bit a bit do payload canônico entre
 * navegador e servidor". Isso exige duas garantias:
 *
 *  1. ORDEM TOTAL. Nada é escrito na ordem em que está no array; tudo é ordenado por
 *     chave explícita antes. Chaves de objeto também são emitidas em ordem fixa —
 *     `JSON.stringify` preserva ordem de inserção, que difere entre caminhos de
 *     código que constroem o mesmo objeto de formas diferentes.
 *
 *  2. SHA-256 PRÓPRIO (ver `hash.ts`): idêntico nos dois lados por construção.
 *
 * ─── GEOMETRIA × IDENTIDADE (04/09/2026) ────────────────────────────────────
 *
 * O payload tem DUAS partes, e só uma entra no hash:
 *
 *   • a GEOMETRIA — tudo o que define o desenho, exatamente a forma que o payload
 *     sempre teve. `snapshotHash` é o SHA-256 dela e de mais nada.
 *   • a IDENTIDADE — a chave de topo `identity`, com um array por família,
 *     PARALELO ao array geométrico correspondente (mesma ordem canônica), trazendo
 *     o `uid` de cada elemento. Fica FORA do hash.
 *
 * Por que separado, e não um `uid` dentro de cada elemento com um filtro na hora
 * de hashear: porque assim a neutralidade é POR CONSTRUÇÃO. O objeto hasheado é o
 * mesmo objeto de antes — quem esquecer de filtrar uma família nova não vaza uid
 * para o hash, porque não há o que filtrar. A prova está nos goldens
 * (`blueprintKernelGoldens.test.ts`): a entrada da identidade não recapturou
 * hash nenhum, e por isso `KERNEL_VERSION` NÃO subiu — ela versiona a forma
 * hasheada, e a forma hasheada não mudou. O sidecar tem a própria marca
 * (`identity.v`).
 *
 * Consequência que precisa estar escrita: republicar geometria idêntica com uids
 * diferentes NÃO cria versão nova — a publicação é idempotente por hash, e
 * identidade não é conteúdo. É coerente com o que `uid` significa (ver
 * `identity.ts`), mas surpreende quem esperava que "trocar o uid" fosse edição.
 *
 * ─── O UID NÃO PODE DECIDIR A ORDEM ─────────────────────────────────────────
 *
 * Se o uid influenciasse a ordem dos arrays, dois desenhos idênticos com uids
 * diferentes produziriam geometrias em ordens diferentes — e hashes diferentes.
 * Por isso todo `sort` daqui desempata primeiro pela SERIALIZAÇÃO COMPLETA do
 * elemento geométrico (dois elementos só chegam ao uid se forem byte a byte
 * iguais) e só então pelo uid, que nesse ponto não pode mais mudar a geometria
 * emitida — os dois objetos são idênticos, tanto faz qual vem antes.
 */

import {
  type PadraoDeMaterial,
  type PlanoDaAnotacao,
  type PainelDeCortina,
  type OrientacaoDeBrise,
  type MaterialDeSubRegiao,
  type TipoDeLote,
  type TipoDeLimite,
  type TipoDeAreaPublica,
  type RiscoDeSprinkler,
  type UsoDoBloco,
  type ObjectId,
  type BlueprintModel,
  type BoundaryKind,
  type BoundaryPapel,
  type CamadaParede,
  type DisciplinaDeRede,
  type TipoDePontoEletrico,
  type TipoDeInterruptor,
  type TipoDePontoHidraulico,
  type MaterialDeTubo,
  type SecaoDeCalha,
  type PapelDoReservatorio,
  type FormaDoReservatorio,
  type PosicaoDoSprinkler,
  type AgenteExtintor,
  type LigacaoDoCircuito,
  type FaseDoCircuito,
  type TipoDeAmbiente,
  type UsoDoAmbiente,
  type FuncaoCamada,
  type StructuralKind,
  type Parametros,
  type TipoDeRestricao,
  type FamiliaRestringivel,
  type RotacaoDoGrupo,
  type EspelhoDoGrupo,
  type TipoDeNucleo,
  type TipoDeVaga,
  type TipoDeComponente,
  normalizarMateriaisDaPeca,
  type FamiliaDeComponente,
  type TipoDeGuardaCorpo,
  type MaterialDeGuardaCorpo,
  type PecaDoGuardaCorpo,
  normalizarPecasDoGuardaCorpo,
  type TipoDeMuro,
  type TipoDePortao,
  type MotorDeLancamento,
  type RegistroDeLancamento,
  type ValorDeEscolha,
  ehMotorDeLancamento,
  problemaDasEscolhas,
  type TipoDeAnotacao,
  type VistaDaAnotacao,
  type TracoDaAnotacao,
  type PadraoDeHachura,
  type TipoDeRestricaoDoLote,
  assinaturaDasCamadas,
  emptyModel,
  nextId,
  type ProtecaoSolar,
  type MecanismoDeFolha,
  type BandeiraDaEsquadria,
  type PanoDaFolha,
  type MateriaisDaEsquadria,
  PARTES_DA_ESQUADRIA,
  type AcessorioDaUnidade,
  type ClassificacaoNbr12721,
  PARTES_DA_ESCADA,
  PARTES_DO_COMPONENTE,
  type MateriaisDaPeca,
  type ParteDaEscada,
  type ParteDoComponente,
} from './model';
import { recomputeSpaces } from './arrangement';
import { type AlinhamentoParede } from './geom';
import { KERNEL_VERSION, DEFAULT_TOLERANCE_MM } from './units';
import { sha256, stableStringify } from './hash';

/** NBR 12721 (0.100.0) no canônico: só as chaves declaradas, em forma fixa. Ausente = `undefined` (chave some). */
type Nbr12721Canonica = { cobertura: string; coeficiente?: number; natureza?: string; divisao?: string; escopo?: string };
function nbr12721Canonica(c: ClassificacaoNbr12721 | undefined): Nbr12721Canonica | undefined {
  if (!c) return undefined;
  return {
    cobertura: c.cobertura,
    ...(c.coeficiente != null ? { coeficiente: c.coeficiente } : {}),
    ...(c.natureza ? { natureza: c.natureza } : {}),
    ...(c.divisao ? { divisao: c.divisao } : {}),
    ...(c.escopo ? { escopo: c.escopo } : {}),
  };
}
/** Acessório da unidade no canônico: a família diz em qual lista está o índice. */
type AcessorioCanonico = ({ vaga: number } | { etiqueta: number } | { declarado: number }) & { privativa: boolean; coeficiente: boolean; pavimento?: number };
const nbr12721DoCanonico = (c: Nbr12721Canonica | undefined): ClassificacaoNbr12721 | undefined =>
  c ? (nbr12721Canonica(c as ClassificacaoNbr12721) as ClassificacaoNbr12721) : undefined;

/**
 * A CAMADA no payload canônico — uma forma só para parede, laje, cobertura, piso e forro.
 * `hachura` (0.96.0, F6 do plano recursos-video-synaps) SÓ quando declarada: camada sem
 * padrão sai byte a byte como antes, e o hash de desenho antigo só muda pela versão.
 */
type CamadaCanonica = {
  espessuraMm: number;
  itemCode: string;
  descricao: string;
  funcao: string;
  hachura?: { padrao: string; escalaPct: number; rotacaoGraus: number };
};
function camadaCanonica(c: CamadaParede): CamadaCanonica {
  return {
    espessuraMm: c.espessuraMm,
    itemCode: c.itemCode,
    descricao: c.descricao,
    funcao: c.funcao,
    ...(c.hachura ? { hachura: { padrao: c.hachura.padrao, escalaPct: c.hachura.escalaPct, rotacaoGraus: c.hachura.rotacaoGraus } } : {}),
  };
}
function camadaDoCanonico(c: CamadaCanonica): CamadaParede {
  return {
    espessuraMm: c.espessuraMm,
    itemCode: c.itemCode,
    descricao: c.descricao,
    funcao: c.funcao as FuncaoCamada,
    ...(c.hachura ? { hachura: { padrao: c.hachura.padrao as PadraoDeMaterial, escalaPct: c.hachura.escalaPct, rotacaoGraus: c.hachura.rotacaoGraus } } : {}),
  };
}
import { type ElementUid, uidDeterministico } from './identity';

// A superfície pública continuou exportando `sha256` daqui depois que ele foi
// para `hash.ts`; quem importa de `canonical` não precisou mudar.
export { sha256 } from './hash';

// ─────────────────────────────────────────────────────────────────────────────
// Payload canônico
// ─────────────────────────────────────────────────────────────────────────────

function cmpStr(x: string, y: string): number {
  return x < y ? -1 : x > y ? 1 : 0;
}

/** REGISTRO DO LANÇAMENTO (0.105.0): global antes de pavimento antes de quadro; dentro de cada um, por índice. */
function ordemDoAlvo(r: { quadro?: number; level?: number }): number {
  if (r.quadro !== undefined) return 2_000_000 + r.quadro;
  if (r.level !== undefined) return 1_000_000 + r.level;
  return 0;
}

/** As escolhas de um registro do lançamento, sem chave `undefined` (o `stableStringify` já a tiraria; a volta também). */
function escolhasCanonicas(r: RegistroDeLancamento): Record<string, ValorDeEscolha> {
  const out: Record<string, ValorDeEscolha> = {};
  for (const [k, v] of Object.entries(r.escolhas ?? {})) if (v !== undefined) out[k] = v;
  return out;
}

/**
 * Ordena elementos já projetados: primeiro pelo comparador explícito da
 * família, depois pela serialização da projeção geométrica, por último pelo
 * uid. Ver o cabeçalho ("o uid não pode decidir a ordem").
 */
function ordenar<T extends { uid?: ElementUid }, G>(
  itens: T[],
  projetar: (t: T) => G,
  chave: (x: T, y: T) => number,
): { item: T; geom: G; serial: string }[] {
  return itens
    .map((item) => {
      const geom = projetar(item);
      return { item, geom, serial: stableStringify(geom) };
    })
    .sort(
      (x, y) =>
        chave(x.item, y.item) ||
        cmpStr(x.serial, y.serial) ||
        cmpStr(x.item.uid ?? '', y.item.uid ?? ''),
    );
}

/**
 * Projeta o modelo nas duas partes do payload: a geometria (hasheada) e a
 * identidade (fora do hash). É a única função que conhece a forma canônica;
 * `canonicalPayload`, `payloadDoHash` e `snapshotHash` são vistas dela.
 *
 * `seq` fica de fora de propósito. Ele é estado do alocador de IDs, não conteúdo:
 * dois modelos com a mesma geometria construída por caminhos diferentes têm
 * contadores diferentes e mesmo assim são o mesmo desenho.
 */
/**
 * Parâmetros personalizados (0.33.0): a chave só sai quando há ao menos um;
 * `stableStringify` ordena as chaves internas. Cópia, para o payload não
 * apontar para o objeto do modelo.
 */
/** MATERIAL POR PARTE (0.118.0): as partes com código, na ordem de `PARTES_DA_ESQUADRIA` (o hash não depende da ordem de digitação). */
function materiaisCanonicos(m: MateriaisDaEsquadria): MateriaisDaEsquadria {
  const saida: MateriaisDaEsquadria = {};
  for (const p of PARTES_DA_ESQUADRIA) if (m[p]) saida[p] = m[p];
  return saida;
}

/** MATERIAL POR PARTE NO COMPONENTE E NA ESCADA (0.121.0): na ordem das partes; vazio = ausente (o hash de antes). */
function materiaisDaPecaCanonicos(m: Readonly<Record<string, string>> | undefined, partes: readonly string[]): Record<string, string> | undefined {
  if (!m) return undefined;
  const saida: Record<string, string> = {};
  for (const p of partes) if (m[p]) saida[p] = m[p];
  return Object.keys(saida).length > 0 ? saida : undefined;
}

/**
 * Os materiais da peça RELIDOS do payload, na forma normal do kernel (ordem das partes, aparados). O payload volta do
 * banco como JSONB, que reordena as chaves por (comprimento, bytes) — sem isto a bancada com tampo e cuba reabria fora
 * da forma normal e o invariante recusava qualquer comando (revisão final da 3c, entrega 2).
 */
function comMateriaisRelidos<P extends string>(m: Readonly<Record<string, string>> | undefined, partes: readonly P[], onde: string, erro: 'BAD_COMPONENT' | 'BAD_STAIR'): { materiais?: MateriaisDaPeca<P> } {
  const n = normalizarMateriaisDaPeca(m, partes, onde, erro);
  return n ? { materiais: n } : {};
}

/** Peça do guarda-corpo com as chaves em ordem fixa e os opcionais só quando presentes (0.119.0). */
function pecaCanonica(p: PecaDoGuardaCorpo): PecaDoGuardaCorpo {
  return {
    id: p.id,
    nome: p.nome,
    arranjo: p.arranjo,
    de: { ref: p.de.ref, mm: p.de.mm },
    ate: { ref: p.ate.ref, mm: p.ate.mm },
    larguraMm: p.larguraMm,
    ...(p.comprimentoMm !== undefined ? { comprimentoMm: p.comprimentoMm } : {}),
    ...(p.espacamentoMm !== undefined ? { espacamentoMm: p.espacamentoMm } : {}),
    ...(p.material ? { material: p.material } : {}),
  };
}

function parametrosCanonicos(p: Parametros | undefined): Parametros | undefined {
  return p && Object.keys(p).length > 0 ? { ...p } : undefined;
}

function projetar(model: BlueprintModel): {
  geometria: Omit<CanonicalPayload, 'identity'>;
  identidade: IdentidadeCanonica;
} {
  // Níveis em ordem canônica, e o índice de cada um. Igual às paredes: o payload
  // referencia POSIÇÃO, não identificador.
  // Dois passos: primeiro a ordem (sem o vínculo), depois o vínculo por ÍNDICE
  // nessa ordem — o pavimento tipo (0.36.0) referencia outro pavimento, e a
  // referência canônica é sempre posição, nunca id.
  const ordemDosNiveis = ordenar(
    model.levels,
    (l) => ({ name: l.name, elevationMm: l.elevationMm, defaultHeightMm: l.defaultHeightMm }),
    (a, b) => a.elevationMm - b.elevationMm || a.name.localeCompare(b.name),
  );
  const levelIndex = new Map(ordemDosNiveis.map((l, i) => [l.item.id, i]));
  const nivel = (levelId: string) => levelIndex.get(levelId) ?? 0;
  const levels = ordemDosNiveis.map((l) => ({
    ...l,
    geom: { ...l.geom, tipoDe: l.item.tipoDeId !== undefined ? nivel(l.item.tipoDeId) : undefined, copiaInstalacoes: l.item.copiaInstalacoes ? (true as const) : undefined },
  }));

  // ETAPAS DE OBRA (0.57.0): por ordem e nome; as peças referenciam por ÍNDICE nesta lista.
  const etapas = ordenar(
    model.etapas ?? [],
    (e) => ({ nome: e.nome, ordem: e.ordem }),
    (a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome),
  );
  const indiceDaEtapa = new Map(etapas.map((e, i) => [e.item.id, i]));
  const etapa = (id: string | null | undefined) => (id != null ? indiceDaEtapa.get(id) : undefined);

  // Ordem geométrica, não ordem de criação: duas sessões que desenham as mesmas
  // paredes em ordens diferentes precisam produzir o mesmo payload.
  const walls = ordenar(
    model.walls,
    (w) => ({
      level: nivel(w.levelId),
      a: { x: w.a.x, y: w.a.y },
      b: { x: w.b.x, y: w.b.y },
      thicknessMm: w.thicknessMm,
      heightMm: w.heightMm,
      // ⚠️ `undefined` no alinhamento `EIXO`, e não `'EIXO'` explícito —
      // `stableStringify` filtra undefined, então a chave SOME. É a mesma
      // decisão de `areaEscrituraMm2` e pela mesma razão: emitir a chave em toda
      // parede mudaria a forma canônica de TODO desenho do acervo, inclusive os
      // que nunca souberam o que é traçar pela face. Na volta, ausente e
      // `'EIXO'` são a mesma coisa.
      //
      // É conteúdo, não parâmetro de tela: ele muda o que uma troca de espessura
      // FAZ com o desenho, então tem de entrar no hash — mesmo motivo de
      // `labels`.
      alinhamento: w.alinhamento && w.alinhamento !== 'EIXO' ? w.alinhamento : undefined,
      // Mesma disciplina: emitida SÓ quando `true`. É conteúdo — decide quanto
      // de alvenaria o orçamento compra —, então entra no hash; mas `false` e
      // ausente significam o mesmo, e emitir `false` mudaria a forma canônica
      // de todo desenho que nunca teve um pilar embutido.
      cedeSobreposicao: w.cedeSobreposicao ? true : undefined,
      // FASE DE REFORMA (0.46.0): só quando EXISTENTE ou DEMOLIR — NOVO é o padrão e a ausência.
      fase: w.fase && w.fase !== 'NOVO' ? w.fase : undefined,
      // ETAPAS (0.57.0): índices em `etapas`, só quando declarados.
      etapa: etapa(w.etapaId),
      demolidaEm: etapa(w.demolidaEmEtapaId),
      // PAREDE CURVA (0.48.0): o círculo da faceta, só quando existe — parede
      // reta não ganha chave. É conteúdo (o canvas desenha o arco e o painel o
      // reconhece), então entra no hash.
      arco: w.arco ? { centro: { x: w.arco.centro.x, y: w.arco.centro.y }, raioMm: w.arco.raioMm } : undefined,
      // CORTINA DE VIDRO e BRISE (0.54.0): só quando existem.
      cortina: w.cortina ? { moduloMm: w.cortina.moduloMm, montanteMm: w.cortina.montanteMm, painel: w.cortina.painel } : undefined,
      brise: w.brise ? { orientacao: w.brise.orientacao, laminaMm: w.brise.laminaMm, passoMm: w.brise.passoMm, afastamentoMm: w.brise.afastamentoMm, lado: w.brise.lado } : undefined,
      parametros: parametrosCanonicos(w.parametros),
      // A COMPOSIÇÃO. Mesma disciplina das três chaves acima: emitida só quando
      // existe, para não acrescentar `camadas` a toda parede homogênea do
      // acervo e mudar a forma canônica de desenhos que não têm composição
      // nenhuma. Ausente = homogênea, que é o que todos eles significavam.
      //
      // Os campos são reescritos um a um, e não por `{ ...c }`, pela razão de
      // sempre no canônico: um spread carregaria para o payload qualquer campo
      // que alguém acrescente ao objeto em memória, e o hash mudaria por um dado
      // que ninguém decidiu persistir.
      //
      // `descricao` ENTRA, apesar de ser cache de rótulo: ela é o que o usuário
      // lê ao reabrir um estudo antigo, e o payload é o único lugar onde ela
      // sobrevive — o kernel não consulta catálogo. O preço é conhecido e
      // aceito: recadastrar o item com outra grafia muda o hash sem a geometria
      // ter mudado. É por isso que ela fica FORA de `assinaturaDasCamadas`, que
      // é quem responde "é a mesma composição?" para unir parede e para o diff.
      camadas: w.camadas?.length
        ? w.camadas.map(camadaCanonica)
        : undefined,
      // MODELO (0.125.0): nome do modelo de parede de onde as camadas vieram —
      // só quando há camadas e o modelo foi declarado; ausente não muda o hash.
      modelo: w.camadas?.length && w.modelo ? w.modelo : undefined,
    }),
    (x, y) =>
      nivel(x.levelId) - nivel(y.levelId) ||
      x.a.x - y.a.x ||
      x.a.y - y.a.y ||
      x.b.x - y.b.x ||
      x.b.y - y.b.y ||
      x.thicknessMm - y.thicknessMm ||
      // Desempate pela COMPOSIÇÃO (0.11.0). Sem ele, duas paredes com a mesma
      // geometria e a mesma espessura total mas camadas diferentes (25+140+25
      // contra 190 de concreto) ficavam em ordem indefinida — a do array vinha
      // da ordem de criação —, e o payload saía diferente a cada sessão. O hash
      // mudaria sem a geometria ter mudado, que é exatamente o que a ordenação
      // canônica existe para impedir. (Hoje `ordenar` fecha o resto por
      // serialização, mas este critério continua explícito porque é o que o
      // leitor procura primeiro.)
      assinaturaDasCamadas(x.camadas).localeCompare(assinaturaDasCamadas(y.camadas)),
  );
  const wallIndex = new Map(walls.map((w, i) => [w.item.id, i]));
  const parede = (wallId: string) => wallIndex.get(wallId) ?? 0;

  // `wall` é o ÍNDICE da parede hospedeira na lista acima, nunca o `wallId`.
  //
  // Guardar o id aqui furava o canônico por dois lados: o payload passava a
  // conter um identificador volátil (`wal_0001`), e esse id apontava para uma
  // parede que o próprio payload não identifica — impossível reconstruir o
  // modelo a partir dele. Duas plantas idênticas desenhadas em ordem diferente
  // produziam hashes diferentes assim que tivessem uma porta.
  const openings = ordenar(
    model.openings,
    (o) => ({
      wall: parede(o.wallId),
      kind: o.kind,
      offsetMm: o.offsetMm,
      widthMm: o.widthMm,
      heightMm: o.heightMm,
      sillMm: o.sillMm,
      hingeAtStart: o.hingeAtStart,
      swingReversed: o.swingReversed,
      // SÓ em abertura de correr. Emitir sempre daria chave nova a todo
      // desenho que não tem porta de correr, e o hash de todos eles mudaria
      // por um campo que não os descreve — o mesmo cuidado que a área de
      // escritura teve em 0.6.0.
      embutida: o.kind === 'sliding' ? o.embutida : undefined,
      fase: o.fase && o.fase !== 'NOVO' ? o.fase : undefined,
      etapa: etapa(o.etapaId),
      demolidaEm: etapa(o.demolidaEmEtapaId),
      // O TIPO, só quando declarado — a disciplina de `camadas`: emitir sempre
      // acrescentaria a chave a toda abertura do acervo. Campos reescritos um
      // a um, e `descricao` ENTRA pela razão escrita nas camadas: é o que o
      // usuário lê ao reabrir, e o payload é o único lugar onde ela sobrevive.
      esquadria: o.esquadria
        ? {
            nome: o.esquadria.nome,
            itemCode: o.esquadria.itemCode,
            descricao: o.esquadria.descricao,
            // 0.118.0: só quando há — a disciplina do resto. Chaves na ordem de PARTES_DA_ESQUADRIA.
            ...(o.esquadria.materiais && Object.keys(o.esquadria.materiais).length > 0 ? { materiais: materiaisCanonicos(o.esquadria.materiais) } : {}),
          }
        : undefined,
      // INCÊNDIO (0.84.0): só quando há — a disciplina de `esquadria`.
      emergencia: o.emergencia?.length ? [...o.emergencia] : undefined,
      // VIDRO (0.91.0): só quando declarado — mesma disciplina. Campos reescritos um a um.
      vidro: o.vidro ? { fatorSolar: o.vidro.fatorSolar, uWm2K: o.vidro.uWm2K, protecao: o.vidro.protecao, fatorSombreamento: o.vidro.fatorSombreamento } : undefined,
      // ESQUADRIA CONFIGURÁVEL (0.98.0): só quando declarada — mesma disciplina. Campos reescritos um a um.
      configuracao: o.configuracao
        ? {
            // PANO (0.118.0): só quando declarado.
            folhas: o.configuracao.folhas.map((f) => ({ mecanismo: f.mecanismo, larguraPct: f.larguraPct, ...(f.pano ? { pano: f.pano } : {}) })),
            ...(o.configuracao.bandeira ? { bandeira: { alturaMm: o.configuracao.bandeira.alturaMm, mecanismo: o.configuracao.bandeira.mecanismo, ...(o.configuracao.bandeira.pano ? { pano: o.configuracao.bandeira.pano } : {}) } } : {}),
          }
        : undefined,
      parametros: parametrosCanonicos(o.parametros),
    }),
    (x, y) => parede(x.wallId) - parede(y.wallId) || x.offsetMm - y.offsetMm,
  );

  const boundaries = ordenar(
    model.boundaries,
    (b) => ({
      level: nivel(b.levelId),
      kind: b.kind,
      papel: b.papel ?? null,
      // A escritura é ATRIBUTO, não critério de ordem: a ordenação continua por
      // nível e coordenada. Ordenar por confrontante faria dois desenhos
      // idênticos com o mesmo lote produzirem payloads diferentes porque alguém
      // digitou o nome da rua com outra grafia.
      medidaEscrituraMm: b.medidaEscrituraMm ?? null,
      confrontante: b.confrontante ?? null,
      // SIGEF (0.60.0): só quando informados — limite sem eles não ganha chave nova.
      tipoDeLimite: b.tipoDeLimite ?? undefined,
      confrontanteCns: b.confrontanteCns ?? undefined,
      confrontanteMatricula: b.confrontanteMatricula ?? undefined,
      confrontanteDocumento: b.confrontanteDocumento ?? undefined,
      // Restrição (0.41.0): só na RESTRICAO; ausente nas demais — a chave some.
      restricao: b.restricao ? { tipo: b.restricao.tipo, faixaMm: b.restricao.faixaMm } : undefined,
      a: { x: b.a.x, y: b.a.y },
      b: { x: b.b.x, y: b.b.y },
    }),
    (x, y) =>
      nivel(x.levelId) - nivel(y.levelId) ||
      x.a.x - y.a.x ||
      x.a.y - y.a.y ||
      x.b.x - y.b.x ||
      x.b.y - y.b.y,
  );

  // ESTRUTURA. `undefined` quando não há nenhuma, e não `[]` — a chave SOME do
  // payload, pela mesma decisão de `areaEscrituraMm2` e `alinhamento`
  // (`stableStringify` filtra undefined). Emitir `"structures":[]` sempre
  // acrescentaria a chave a TODO desenho do acervo, mudando a forma canônica
  // de plantas que não têm um pilar sequer. Diferente de `boundaries` e
  // `labels`, que já eram emitidas vazias quando nasceram e por isso não
  // tinham acervo a preservar. Na volta, ausente e `[]` são a mesma coisa.
  const structures = ordenar(
    model.structures ?? [],
    (s) => ({
      level: nivel(s.levelId),
      kind: s.kind,
      pontos: s.pontos.map((p) => ({ x: p.x, y: p.y })),
      larguraMm: s.larguraMm,
      profundidadeMm: s.profundidadeMm,
      alturaMm: s.alturaMm,
      baseMm: s.baseMm,
      circular: s.circular,
      // CAMADAS DA LAJE (0.91.0): só quando declaradas.
      camadas: s.camadas?.length ? s.camadas.map(camadaCanonica) : undefined,
      // MODELO / MATERIAL (0.125.0): só quando declarados.
      modelo: s.modelo || undefined,
      itemCode: s.itemCode || undefined,
      descricao: s.descricao || undefined,
      rotacaoDeg: s.rotacaoDeg,
      // `null` explícito, como em `boundaries.papel`: aqui a chave só existe
      // dentro de uma peça estrutural, que por definição é desenho novo — não
      // há acervo para proteger, e `null` deixa a ausência legível no payload
      // em vez de sumir.
      rotulo: s.rotulo ?? null,
      // Ausente quando `false`, ao contrário do `rotulo` acima: aqui a ausência
      // já é o padrão de toda peça, e a chave só aparece na que recebeu a
      // decisão do usuário.
      cedeSobreposicao: s.cedeSobreposicao ? true : undefined,
      fase: s.fase && s.fase !== 'NOVO' ? s.fase : undefined,
      etapa: etapa(s.etapaId),
      demolidaEm: etapa(s.demolidaEmEtapaId),
      parametros: parametrosCanonicos(s.parametros),
      // Seção T: mesma regra da linha acima, e pela mesma razão. Toda peça do
      // acervo é de seção cheia, então a chave ausente mantém o payload —
      // e o hash — byte a byte como estava.
      secaoT: s.secaoT
        ? { mesaAlturaMm: s.secaoT.mesaAlturaMm, almaLarguraMm: s.secaoT.almaLarguraMm }
        : undefined,
      // SEÇÃO POR ANDAR (0.138.0): só quando declarada; o andar entra pelo índice, como em toda referência a pavimento.
      porAndar: s.porAndar?.length
        ? s.porAndar.map((a) => ({ level: nivel(a.levelId), larguraMm: a.larguraMm, profundidadeMm: a.profundidadeMm, dx: a.dx, dy: a.dy })).sort((a, b) => a.level - b.level)
        : undefined,
    }),
    (x, y) =>
      nivel(x.levelId) - nivel(y.levelId) ||
      x.pontos[0].x - y.pontos[0].x ||
      x.pontos[0].y - y.pontos[0].y ||
      cmpStr(x.kind, y.kind),
  );

  // TELHADO. Mesma disciplina de `structures`: a chave é OMITIDA quando não há
  // nenhuma água, para que o payload — e portanto o hash — de todo desenho sem
  // cobertura continue exatamente o que era. Na volta, ausente e `[]` são a
  // mesma coisa.
  const roofs = ordenar(
    model.roofs ?? [],
    (r) => ({
      level: nivel(r.levelId),
      pontos: r.pontos.map((p) => ({ x: p.x, y: p.y })),
      beiralIndex: r.beiralIndex,
      inclinacaoPct: r.inclinacaoPct,
      baseMm: r.baseMm,
      espessuraMm: r.espessuraMm,
      // CAMADAS (0.91.0): só quando declaradas — a disciplina das camadas da parede.
      camadas: r.camadas?.length ? r.camadas.map(camadaCanonica) : undefined,
      // MODELO (0.125.0): nome do modelo de cobertura, só quando declarado.
      modelo: r.modelo || undefined,
      // COBERTURA POR EXTRUSÃO (0.49.0): o eixo, só quando a água nasceu dele.
      extrusao: r.extrusao ? { a: { x: r.extrusao.a.x, y: r.extrusao.a.y }, b: { x: r.extrusao.b.x, y: r.extrusao.b.y } } : undefined,
      parametros: parametrosCanonicos(r.parametros),
    }),
    (x, y) =>
      nivel(x.levelId) - nivel(y.levelId) ||
      x.pontos[0].x - y.pontos[0].x ||
      x.pontos[0].y - y.pontos[0].y,
  );

  // CORTES. Mesma disciplina de `structures` e `roofs`: a chave é OMITIDA
  // quando não há nenhum, para que o payload — e o hash — de todo desenho sem
  // corte continue exatamente o que era.
  const sections = ordenar(
    model.sections ?? [],
    (c) => ({
      a: { x: c.a.x, y: c.a.y },
      b: { x: c.b.x, y: c.b.y },
      olharPara: c.olharPara,
      rotulo: c.rotulo,
    }),
    // Sem nível: o corte atravessa a edificação inteira. Ordena por posição,
    // como todo o resto.
    (x, y) => x.a.x - y.a.x || x.a.y - y.a.y || x.b.x - y.b.x || x.b.y - y.b.y,
  );

  // EIXOS (0.34.0). Sem nível, como o corte; omitidos quando não há nenhum.
  const eixos = ordenar(
    model.eixos ?? [],
    (e) => ({
      nome: e.nome,
      a: { x: e.a.x, y: e.a.y },
      b: { x: e.b.x, y: e.b.y },
    }),
    (x, y) => x.a.x - y.a.x || x.a.y - y.a.y || x.b.x - y.b.x || x.b.y - y.b.y,
  );

  // RESTRIÇÕES (0.35.0): referências por ÍNDICE na ordem canônica da família —
  // nunca uid nem id. Omitidas quando não há nenhuma. Ordenadas por (tipo,
  // alvo, referência, valor) para o hash não depender da ordem de criação.
  const indiceDaParede = new Map(walls.map((w, i) => [w.item.uid, i]));
  const indiceDaEstrutura = new Map(structures.map((s, i) => [s.item.uid, i]));
  const indiceDoEixo = new Map(eixos.map((e, i) => [e.item.uid, i]));
  const indiceDe = (familia: 'wall' | 'structural' | 'eixo', uid: string | undefined): number =>
    (familia === 'wall' ? indiceDaParede : familia === 'structural' ? indiceDaEstrutura : indiceDoEixo).get(uid ?? '') ?? -1;
  const restricoes = ordenar(
    (model.restricoes ?? []).filter(
      (r) => indiceDe(r.alvo.familia, r.alvo.uid) >= 0 && (!r.referencia || indiceDe(r.referencia.familia, r.referencia.uid) >= 0),
    ),
    (r) => ({
      tipo: r.tipo,
      alvo: { familia: r.alvo.familia, indice: indiceDe(r.alvo.familia, r.alvo.uid) },
      referencia: r.referencia ? { familia: r.referencia.familia, indice: indiceDe(r.referencia.familia, r.referencia.uid) } : undefined,
      valorMm: r.valorMm,
    }),
    (x, y) =>
      cmpStr(x.tipo, y.tipo) ||
      cmpStr(x.alvo.familia, y.alvo.familia) ||
      indiceDe(x.alvo.familia, x.alvo.uid) - indiceDe(y.alvo.familia, y.alvo.uid) ||
      cmpStr(x.referencia?.familia ?? '', y.referencia?.familia ?? '') ||
      (x.referencia ? indiceDe(x.referencia.familia, x.referencia.uid) : -1) - (y.referencia ? indiceDe(y.referencia.familia, y.referencia.uid) : -1) ||
      (x.valorMm ?? -1) - (y.valorMm ?? -1),
  );

  // ESCADAS E RAMPAS. Mesma disciplina de `structures`, `roofs` e `sections`:
  // a chave é OMITIDA quando não há nenhuma, para que o payload — e o hash — de
  // todo desenho sem circulação vertical continue exatamente o que era.
  //
  // ⚠️ O que entra é só o que o USUÁRIO decidiu: percurso, largura, tipo e alvo
  // de espelho. O número de degraus, o espelho real e o piso NÃO entram, porque
  // são derivados do desnível — e gravá-los faria o payload discordar de si
  // mesmo no dia em que alguém mudasse a cota de um pavimento.
  const stairs = ordenar(
    model.stairs ?? [],
    (e) => ({
      level: nivel(e.levelId),
      tipo: e.tipo,
      pontos: e.pontos.map((p) => ({ x: p.x, y: p.y })),
      larguraMm: e.larguraMm,
      alvoEspelhoMm: e.alvoEspelhoMm,
      rotulo: e.rotulo ?? null,
      parametros: parametrosCanonicos(e.parametros),
      // Escada multiandares (0.39.0): chegada por índice; ausente = próximo acima.
      ate: e.ateLevelId && model.levels.some((l) => l.id === e.ateLevelId) ? nivel(e.ateLevelId) : undefined,
      // INCÊNDIO (0.84.0): a proteção, só quando declarada.
      protecao: e.protecao,
      // ESCADA DE ACESSO (0.103.0): a cota da calçada, só na escada de acesso (ausente não muda o hash de antes).
      desdeCotaMm: e.desdeCotaMm,
      // RAMPA DE VEÍCULOS (0.104.0): só quando marcada.
      veicular: e.veicular ? (true as const) : undefined,
      // PATAMAR REAL (0.128.0): só quando marcados.
      comPatamares: e.comPatamares ? (true as const) : undefined,
      patamarMm: e.patamarMm,
      // PISO POR BLONDEL (0.135.0): só quando há (ausente não muda o hash de antes).
      alvoBlondelMm: e.alvoBlondelMm,
      // MODELO (0.120.0): só quando há.
      modelo: e.modelo,
      // MATERIAL POR PARTE (0.121.0): só quando há.
      materiais: materiaisDaPecaCanonicos(e.materiais, PARTES_DA_ESCADA),
    }),
    (x, y) =>
      nivel(x.levelId) - nivel(y.levelId) ||
      x.pontos[0].x - y.pontos[0].x ||
      x.pontos[0].y - y.pontos[0].y,
  );

  // NÚCLEOS VERTICAIS (0.39.0): como as escadas — pavimentos por índice,
  // contorno inteiro, medidas do elevador só quando declaradas. Omitidos
  // quando não há nenhum.
  const nucleos = ordenar(
    model.nucleos ?? [],
    (n) => ({
      level: nivel(n.levelId),
      ate: n.ateLevelId && model.levels.some((l) => l.id === n.ateLevelId) ? nivel(n.ateLevelId) : undefined,
      tipo: n.tipo,
      ring: n.ring.map((p) => ({ x: p.x, y: p.y })),
      rotulo: n.rotulo ?? null,
      disciplina: n.disciplina ?? undefined,
      pocoMm: n.pocoMm ?? undefined,
      casaDeMaquinasMm: n.casaDeMaquinasMm ?? undefined,
      capacidade: n.capacidade ?? undefined,
      parametros: parametrosCanonicos(n.parametros),
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.ring[0].x - y.ring[0].x || x.ring[0].y - y.ring[0].y || cmpStr(x.tipo, y.tipo),
  );

  // VAGAS (0.40.0): centro, medidas, giro, tipo, número; `sugerida` só quando
  // verdadeira. Omitidas quando não há nenhuma.
  const vagas = ordenar(
    model.vagas ?? [],
    (v) => ({
      level: nivel(v.levelId),
      at: { x: v.at.x, y: v.at.y },
      larguraMm: v.larguraMm,
      comprimentoMm: v.comprimentoMm,
      rotacaoGraus: v.rotacaoGraus,
      tipo: v.tipo,
      numero: v.numero ?? null,
      sugerida: v.sugerida ? true : undefined,
      modelo: v.modelo,
      parametros: parametrosCanonicos(v.parametros),
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.at.x - y.at.x || x.at.y - y.at.y || cmpStr(x.tipo, y.tipo),
  );

  // COMPONENTES (0.42.0): centro, medidas, giro, tipo do catálogo, família,
  // rótulo; `sugerido` só quando verdadeiro. Omitidos quando não há nenhum.
  const componentes = ordenar(
    model.componentes ?? [],
    (c) => ({
      level: nivel(c.levelId),
      at: { x: c.at.x, y: c.at.y },
      larguraMm: c.larguraMm,
      profundidadeMm: c.profundidadeMm,
      alturaMm: c.alturaMm,
      rotacaoGraus: c.rotacaoGraus,
      cotaMm: c.cotaMm ? c.cotaMm : undefined,
      tipoId: c.tipoId,
      familia: c.familia,
      rotulo: c.rotulo ?? null,
      sugerido: c.sugerido ? true : undefined,
      fase: c.fase && c.fase !== 'NOVO' ? c.fase : undefined,
      etapa: etapa(c.etapaId),
      demolidaEm: etapa(c.demolidaEmEtapaId),
      parametros: parametrosCanonicos(c.parametros),
      // MODELO (0.120.0): nome, item e o ponto do OUTRO — só quando há (o hash de antes).
      modelo: c.modelo,
      itemCode: c.itemCode,
      descricao: c.descricao,
      ligaAoPonto: c.ligaAoPonto,
      ligaAoPontoEletrico: c.ligaAoPontoEletrico,
      // MATERIAL POR PARTE (0.121.0): só quando há.
      materiais: materiaisDaPecaCanonicos(c.materiais, PARTES_DO_COMPONENTE[c.tipoId] ?? []),
      // ÁGUA QUENTE (0.123.0): a escolha da peça, só quando há.
      aguaQuente: typeof c.aguaQuente === 'boolean' ? c.aguaQuente : undefined,
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.at.x - y.at.x || x.at.y - y.at.y || cmpStr(x.tipoId, y.tipoId),
  );
  // FAMÍLIAS ANINHADAS (0.52.0): o pai por ÍNDICE na lista canônica (uid fica fora do hash). Só nos filhos.
  {
    const indiceDeComponente = new Map(componentes.map((c, i) => [c.item.uid, i]));
    for (const c of componentes) {
      const pai = c.item.paiUid !== undefined ? indiceDeComponente.get(c.item.paiUid) : undefined;
      (c.geom as { pai?: number }).pai = pai;
    }
  }

  // GUARDA-CORPOS (0.44.0): polilinha, altura, tipo, material, código,
  // descrição, rótulo; `sugerido` só quando verdadeiro. Omitidos quando não há.
  const guardaCorpos = ordenar(
    model.guardaCorpos ?? [],
    (g) => ({
      level: nivel(g.levelId),
      pontos: g.pontos.map((p) => ({ x: p.x, y: p.y })),
      alturaMm: g.alturaMm,
      tipo: g.tipo,
      material: g.material,
      itemCode: g.itemCode,
      descricao: g.descricao,
      rotulo: g.rotulo ?? null,
      sugerido: g.sugerido ? true : undefined,
      espessuraMm: g.espessuraMm,
      modelo: g.modelo,
      // PEÇAS (0.119.0): só quando há lista — desenho sem peças tem o hash de sempre. A ordem é a do usuário.
      pecas: g.pecas?.length ? g.pecas.map(pecaCanonica) : undefined,
      parametros: parametrosCanonicos(g.parametros),
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.tipo, y.tipo),
  );

  // SUB-REGIÕES (0.53.0): pavimento por índice, material, contorno, nome. Omitidas quando não há.
  const subRegioes = ordenar(
    model.subRegioes ?? [],
    (s) => ({
      level: nivel(s.levelId),
      material: s.material,
      pontos: s.pontos.map((p) => ({ x: p.x, y: p.y })),
      nome: s.nome ?? null,
      parametros: parametrosCanonicos(s.parametros),
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.material, y.material),
  );

  // AMBIENTES DECLARADOS (0.100.0): pavimento por índice, nome, área em mm²;
  // classificação só quando declarada; a unidade dona entra num 2º passo, por
  // índice, depois de as unidades estarem ordenadas. Omitidos quando não há.
  const numeroDaUnidadePorUid = new Map((model.unidades ?? []).map((u) => [u.uid, u.numero]));
  const ambientesDeclarados = ordenar(
    model.ambientesDeclarados ?? [],
    (a) => ({
      level: nivel(a.levelId),
      nome: a.nome,
      areaMm2: a.areaMm2,
      nbr12721: nbr12721Canonica(a.nbr12721),
    }),
    (x, y) =>
      nivel(x.levelId) - nivel(y.levelId) ||
      cmpStr(x.nome, y.nome) ||
      x.areaMm2 - y.areaMm2 ||
      cmpStr(numeroDaUnidadePorUid.get(x.unidadeUid ?? '') ?? '', numeroDaUnidadePorUid.get(y.unidadeUid ?? '') ?? '') ||
      cmpStr(JSON.stringify(x.nbr12721 ?? null), JSON.stringify(y.nbr12721 ?? null)),
  );

  // VÉRTICES NOMEADOS DO TERRENO (0.59.0): por ponto, depois nome. Omitidos quando não há.
  // Só os campos declarados entram (tipo/sigma/método como `undefined` somem do
  // JSON) — vértice só com nome não ganha chave nova.
  const verticesDoTerreno = ordenar(
    model.verticesDoTerreno ?? [],
    (v) => ({
      ponto: { x: v.ponto.x, y: v.ponto.y },
      nome: v.nome,
      tipo: v.tipo ?? undefined,
      sigmaMm: v.sigmaMm ?? undefined,
      metodo: v.metodo ?? undefined,
      // SIGEF (0.60.0): omitidos quando ausentes.
      sigmaEMm: v.sigmaEMm ?? undefined,
      sigmaNMm: v.sigmaNMm ?? undefined,
      sigmaHMm: v.sigmaHMm ?? undefined,
      altitudeM: v.altitudeM ?? undefined,
      // 0.127.0: cota do levantamento; omitida quando ausente.
      cotaM: v.cotaM ?? undefined,
    }),
    (x, y) => x.ponto.x - y.ponto.x || x.ponto.y - y.ponto.y || cmpStr(x.nome, y.nome),
  );

  // LOTEAMENTO (0.58.0): quadra, lote, via e area publica. Omitidos quando nao ha.
  // A QUADRA do lote sai por INDICE na ordem canonica das quadras, nunca por
  // id: o id e reatribuido ao recarregar o payload, o indice nao.
  const quadras = ordenar(
    model.quadras ?? [],
    (q) => ({
      level: nivel(q.levelId),
      nome: q.nome,
      pontos: q.pontos.map((p) => ({ x: p.x, y: p.y })),
      parametros: parametrosCanonicos(q.parametros),
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.nome, y.nome),
  );
  const indiceDaQuadra = new Map<ObjectId, number>();
  quadras.forEach((q, i) => indiceDaQuadra.set(q.item.id, i));

  const lotes = ordenar(
    model.lotes ?? [],
    (l) => ({
      level: nivel(l.levelId),
      quadra: l.quadraId != null && indiceDaQuadra.has(l.quadraId) ? (indiceDaQuadra.get(l.quadraId) as number) : null,
      numero: l.numero,
      pontos: l.pontos.map((p) => ({ x: p.x, y: p.y })),
      testadaIndex: l.testadaIndex,
      tipo: l.tipo,
      parametros: parametrosCanonicos(l.parametros),
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.numero, y.numero),
  );

  const vias = ordenar(
    model.vias ?? [],
    (v) => ({
      level: nivel(v.levelId),
      nome: v.nome,
      eixo: v.eixo.map((p) => ({ x: p.x, y: p.y })),
      larguraMm: v.larguraMm,
      calcadaMm: v.calcadaMm,
      parametros: parametrosCanonicos(v.parametros),
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.eixo[0].x - y.eixo[0].x || x.eixo[0].y - y.eixo[0].y || cmpStr(x.nome, y.nome),
  );

  const areasPublicas = ordenar(
    model.areasPublicas ?? [],
    (a) => ({
      level: nivel(a.levelId),
      tipo: a.tipo,
      nome: a.nome ?? null,
      pontos: a.pontos.map((p) => ({ x: p.x, y: p.y })),
      parametros: parametrosCanonicos(a.parametros),
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.tipo, y.tipo),
  );

  // ÁREAS DE OPERAÇÃO (0.83.0): pavimento por índice, contorno, risco e nome quando há. Omitidas quando não há.
  const areasDeOperacao = ordenar(
    model.areasDeOperacao ?? [],
    (a) => ({
      level: nivel(a.levelId),
      pontos: a.pontos.map((p) => ({ x: p.x, y: p.y })),
      ...(a.risco !== undefined ? { risco: a.risco } : {}),
      ...(a.nome !== undefined ? { nome: a.nome } : {}),
      parametros: parametrosCanonicos(a.parametros),
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.nome ?? '', y.nome ?? ''),
  );

  // BLOCOS DE MASSA (0.90.0): pavimento por índice, nome, contorno, cota, pavimentos,
  // piso a piso e uso. Omitidos quando não há — desenho sem bloco não ganha chave nova.
  const blocos = ordenar(
    model.blocos ?? [],
    (b) => ({
      level: nivel(b.levelId),
      nome: b.nome,
      pontos: b.pontos.map((p) => ({ x: p.x, y: p.y })),
      cotaBaseMm: b.cotaBaseMm,
      pavimentos: b.pavimentos,
      peDireitoMm: b.peDireitoMm,
      uso: b.uso,
      parametros: parametrosCanonicos(b.parametros),
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.cotaBaseMm - y.cotaBaseMm || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.nome, y.nome),
  );

  // CÂMERAS (0.99.0): pavimento por índice, posição, alvo, altura do olho, focal, nome. Omitidas quando
  // não há — desenho sem câmera não ganha chave nova (o hash dele só muda pela versão).
  const cameras = ordenar(
    model.cameras ?? [],
    (c) => ({
      level: nivel(c.levelId),
      posicao: { x: c.posicao.x, y: c.posicao.y },
      alvo: { x: c.alvo.x, y: c.alvo.y },
      alturaOlhoMm: c.alturaOlhoMm,
      focalMm: c.focalMm,
      nome: c.nome,
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.posicao.x - y.posicao.x || x.posicao.y - y.posicao.y || x.alvo.x - y.alvo.x || x.alvo.y - y.alvo.y || cmpStr(x.nome, y.nome),
  );

  // MUROS (0.104.0): pavimento por índice, percurso, tipo, alturas, espessura, base por vértice, portões. Omitidos
  // quando não há — desenho sem muro não ganha chave nova (o hash dele só muda pela versão).
  const muros = ordenar(
    model.muros ?? [],
    (m) => ({
      level: nivel(m.levelId),
      tipo: m.tipo,
      pontos: m.pontos.map((p) => ({ x: p.x, y: p.y })),
      alturaMm: m.alturaMm,
      espessuraMm: m.espessuraMm,
      alturaDaMuretaMm: m.alturaDaMuretaMm,
      cotasDaBaseMm: m.cotasDaBaseMm ? [...m.cotasDaBaseMm] : undefined,
      portoes: m.portoes.map((g) => ({ tipo: g.tipo, offsetMm: g.offsetMm, larguraMm: g.larguraMm })),
      rotulo: m.rotulo ?? null,
      modelo: m.modelo,
      parametros: parametrosCanonicos(m.parametros),
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.tipo, y.tipo),
  );

  // VISTAS DEPENDENTES (0.51.0): pavimento por índice, nome, recorte, escala. Omitidas quando não há.
  const vistasDependentes = ordenar(
    model.vistasDependentes ?? [],
    (v) => ({
      level: nivel(v.levelId),
      nome: v.nome,
      recorte: { minX: v.recorte.minX, minY: v.recorte.minY, maxX: v.recorte.maxX, maxY: v.recorte.maxY },
      denominador: v.denominador,
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.recorte.minX - y.recorte.minX || x.recorte.minY - y.recorte.minY || cmpStr(x.nome, y.nome),
  );

  // ANOTAÇÕES (0.45.0): a vista por ÍNDICE (pavimento na ordem canônica de
  // `levels`; corte na ordem canônica de `sections`; elevação pela direção),
  // pontos, tipo, texto, altura, traço, hachura, giro, cor. Omitidas quando não há.
  const indiceDoCorte = new Map(sections.map((c, i) => [c.item.id, i]));
  const anotacoes = ordenar(
    (model.anotacoes ?? []).filter((a) => a.vista.tipo !== 'CORTE' || indiceDoCorte.has(a.vista.corteId)),
    (a) => ({
      vista:
        a.vista.tipo === 'PLANTA'
          ? { tipo: 'PLANTA' as const, level: nivel(a.vista.levelId) }
          : a.vista.tipo === 'CORTE'
            ? { tipo: 'CORTE' as const, corte: indiceDoCorte.get(a.vista.corteId) ?? -1 }
            : { tipo: 'ELEVACAO' as const, direcao: a.vista.direcao },
      pontos: a.pontos.map((p) => ({ x: p.x, y: p.y })),
      tipo: a.tipo,
      texto: a.texto ?? null,
      alturaMm: a.alturaMm,
      traco: a.traco,
      hachura: a.hachura ?? null,
      rotacaoGraus: a.rotacaoGraus,
      cor: a.cor ?? null,
      // NUVEM DE REVISÃO (0.50.0): só a nuvem tem; as demais não ganham chave.
      revisao: a.revisao ? { numero: a.revisao.numero, data: a.revisao.data } : undefined,
      // F7 (0.97.0): só quando declarados — anotação antiga sai byte a byte como antes.
      material: a.material ? { padrao: a.material.padrao, escalaPct: a.material.escalaPct, rotacaoGraus: a.material.rotacaoGraus } : undefined,
      fundo: a.fundo ?? undefined,
      tracejadoMm: a.tracejadoMm ? [a.tracejadoMm[0], a.tracejadoMm[1]] : undefined,
      plano: a.plano ?? undefined,
      ordem: a.ordem ?? undefined,
      parametros: parametrosCanonicos(a.parametros),
    }),
    (x, y) => {
      const kx = x.vista.tipo === 'PLANTA' ? `0:${String(nivel(x.vista.levelId)).padStart(4, '0')}` : x.vista.tipo === 'CORTE' ? `1:${String(indiceDoCorte.get(x.vista.corteId) ?? 0).padStart(4, '0')}` : `2:${x.vista.direcao}`;
      const ky = y.vista.tipo === 'PLANTA' ? `0:${String(nivel(y.vista.levelId)).padStart(4, '0')}` : y.vista.tipo === 'CORTE' ? `1:${String(indiceDoCorte.get(y.vista.corteId) ?? 0).padStart(4, '0')}` : `2:${y.vista.direcao}`;
      return cmpStr(kx, ky) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.tipo, y.tipo) || cmpStr(x.texto ?? '', y.texto ?? '');
    },
  );

  // QUADROS e CIRCUITOS, ANTES das instalações.
  //
  // ⚠️ A ordem é OBRIGATÓRIA, não estética: a projeção do terminal referencia
  // `indiceDoCircuito`, e ela roda dentro de `ordenar` — ou seja, na linha em
  // que o terminal é projetado, não depois. Com este bloco embaixo, o kernel
  // estourava "Cannot access before initialization" em todo desenho com ponto
  // elétrico. É o mesmo defeito de TDZ que derrubou a vista 3D em 05/09/2026.
  //
  // Omitidos quando não há nenhum, como as instalações.
  //
  // ⚠️ O circuito referencia o quadro por POSIÇÃO na ordem canônica, e não por
  // id — é a mesma disciplina de `level` em toda família: o payload não carrega
  // identificador de linha, carrega índice. E o terminal referencia o circuito
  // do mesmo jeito.
  const quadros = ordenar(
    model.quadros ?? [],
    (q) => ({
      level: nivel(q.levelId),
      nome: q.nome,
      at: { x: q.at.x, y: q.at.y },
      cotaMm: q.cotaMm,
      // ⚠️ `undefined` quando não declarado, e não o PADRÃO: gravar 400 aqui
      // mudaria a forma canônica — e o hash — de todo desenho anterior às
      // medidas, e o acervo inteiro apareceria como alterado sem que ninguém
      // tivesse mexido nele. É a mesma decisão do `circuito` no terminal.
      larguraMm: q.larguraMm ?? undefined,
      alturaMm: q.alturaMm ?? undefined,
      profundidadeMm: q.profundidadeMm ?? undefined,
      rotacaoGraus: q.rotacaoGraus ?? undefined,
      // A alimentação (13/09/2026): omitida quando não declarada.
      ligacao: q.ligacao ?? undefined,
      tensaoV: q.tensaoV ?? undefined,
      alimentadorM: q.alimentadorM ?? undefined,
      // Icn (E3.3, 0.75.0) e DPS (E3.2, 0.74.0): omitidos quando não há — hash do acervo intacto.
      icnKa: q.icnKa ?? undefined,
      // Hierarquia (E4.1, 0.76.0): tipo omitido quando ausente (= QD); o pai entra
      // por índice canônico num segundo passo, depois da ordenação (abaixo).
      tipo: q.tipo ?? undefined,
      dps: q.dps ? { classe: q.dps.classe, upKv: q.dps.upKv ?? null, inKa: q.dps.inKa ?? null, disjuntorDesconexaoA: q.dps.disjuntorDesconexaoA ?? null } : undefined,
      parametros: parametrosCanonicos(q.parametros),
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.at.x - y.at.x || x.at.y - y.at.y,
  );
  const indiceDoQuadro = new Map(quadros.map((q, i) => [q.item.id, i]));
  // E4.1: `pai` = índice canônico do quadro que alimenta este. Só depois da
  // ordenação o índice existe; a ordem não depende dele (o serial já foi
  // calculado), então o hash continua determinístico. Omitido sem pai.
  for (const q of quadros) {
    if (q.item.quadroPaiId != null && indiceDoQuadro.has(q.item.quadroPaiId)) {
      (q.geom as { pai?: number }).pai = indiceDoQuadro.get(q.item.quadroPaiId);
    }
  }

  // REGISTROS DO LANÇAMENTO (0.105.0): com que escolhas cada motor lançou. O alvo vai por ÍNDICE (`quadro` ou
  // `level`), como toda referência do payload; sem nenhum dos dois = a planta inteira. Registro cujo alvo sumiu (quadro
  // ou pavimento apagado) NÃO vai: não há mais rede dele a relançar, e um índice inventado apontaria para outro alvo.
  // Ordem estável por motor e depois alvo (global, pavimento, quadro; por índice) — a ordem em que os motores rodaram
  // não muda o hash. Omitidos quando não há: planta sem registro não ganha chave (o hash dela só muda pela versão).
  type RegistroCanonico = NonNullable<CanonicalPayload['registrosDeLancamento']>[number];
  const registrosDeLancamento = (model.registrosDeLancamento ?? [])
    .flatMap((r): RegistroCanonico[] => {
      const escolhas = escolhasCanonicas(r);
      if (r.alvoId === null) return [{ motor: r.motor, escolhas }];
      const q = indiceDoQuadro.get(r.alvoId);
      if (q !== undefined) return [{ motor: r.motor, quadro: q, escolhas }];
      const l = levelIndex.get(r.alvoId);
      if (l !== undefined) return [{ motor: r.motor, level: l, escolhas }];
      return [];
    })
    .sort((x, y) => cmpStr(x.motor, y.motor) || ordemDoAlvo(x) - ordemDoAlvo(y) || cmpStr(stableStringify(x), stableStringify(y)));

  const circuitos = ordenar(
    model.circuitos ?? [],
    (c) => ({
      quadro: indiceDoQuadro.get(c.quadroId) ?? 0,
      nome: c.nome,
      tipo: c.tipo ?? null,
      tensaoV: c.tensaoV ?? null,
      disjuntorA: c.disjuntorA ?? null,
      secaoMm2: c.secaoMm2 ?? null,
      // E2.3: omitidas quando ausentes — o acervo não muda de hash.
      secaoNeutroMm2: c.secaoNeutroMm2 ?? undefined,
      secaoPeMm2: c.secaoPeMm2 ?? undefined,
      // Os três são omitidos quando ausentes — todo circuito anterior a
      // 13/09/2026 está assim, e o hash dele não muda por isto.
      ligacao: c.ligacao ?? undefined,
      protecaoDR: c.protecaoDR ?? undefined,
      fase: c.fase ?? undefined,
      // E3.3: curva do disjuntor, omitida quando não declarada.
      curva: c.curva ?? undefined,
      // E4.1: reserva só quando marcada.
      reserva: c.reserva ? (true as const) : undefined,
    }),
    (x, y) =>
      (indiceDoQuadro.get(x.quadroId) ?? 0) - (indiceDoQuadro.get(y.quadroId) ?? 0) ||
      cmpStr(x.nome, y.nome),
  );
  const indiceDoCircuito = new Map(circuitos.map((c, i) => [c.item.id, i]));

  // DRs (E3.1, 0.73.0): peça do QUADRO, com quadro e circuitos por ÍNDICE
  // canônico. Chave OMITIDA quando não há nenhum — o hash do acervo não se move.
  const drs = (model.quadros ?? [])
    .flatMap((q) =>
      (q.drs ?? []).map((d) => ({
        quadro: indiceDoQuadro.get(q.id) ?? 0,
        inA: d.inA ?? null,
        idnMa: d.idnMa,
        polos: d.polos ?? null,
        geral: d.geral,
        circuitos: [...new Set(d.circuitoIds.map((cid) => indiceDoCircuito.get(cid) ?? 0))].sort((p, r) => p - r),
      })),
    )
    .sort((a, b) => a.quadro - b.quadro || Number(b.geral) - Number(a.geral) || a.idnMa - b.idnMa || (a.inA ?? 0) - (b.inA ?? 0) || cmpStr(a.circuitos.join(','), b.circuitos.join(',')));

  // INSTALAÇÕES. Como as escadas, a chave é OMITIDA quando não há nenhuma —
  // assim o payload e o hash de todo desenho sem instalação continuam
  // exatamente o que eram, e as goldens do acervo não se movem.
  //
  // ⚠️ As DUAS COTAS entram. Sem elas o payload não distinguiria uma prumada de
  // um trecho degenerado, nem um esgoto com caimento de um sem — e as duas
  // coisas são o desenho, não derivação dele.
  const trechos = ordenar(
    model.trechos ?? [],
    (t) => ({
      level: nivel(t.levelId),
      disciplina: t.disciplina,
      a: { x: t.a.x, y: t.a.y },
      b: { x: t.b.x, y: t.b.y },
      cotaAMm: t.cotaAMm,
      cotaBMm: t.cotaBMm,
      bitolaMm: t.bitolaMm,
      itemCode: t.itemCode ?? null,
      rotulo: t.rotulo ?? null,
      // ⚠️ `undefined` quando não há: emitir a chave em todo trecho mudaria a
      // forma canônica — e o hash — dos desenhos anteriores. Vários circuitos
      // (0.31): índices em ordem crescente, sem repetição.
      circuitos:
        t.circuitoIds && t.circuitoIds.length > 0
          ? [...new Set(t.circuitoIds.map((cid) => indiceDoCircuito.get(cid) ?? 0))].sort((p, q) => p - q)
          : undefined,
      condutores: t.condutores ?? undefined,
      // E1.1 (0.63.0): só quando declarado — o padrão da disciplina não se grava.
      material: t.material ?? undefined,
      // E6.2 (0.67.0): a calha, só quando o trecho é calha.
      secaoCalha: t.secaoCalha ?? undefined,
      alturaCalhaMm: t.alturaCalhaMm ?? undefined,
      // Climatização E3.2 (0.92.0): só quando declarados.
      bitolaSuccaoMm: t.bitolaSuccaoMm ?? undefined,
      isolamentoMm: t.isolamentoMm ?? undefined,
      // Climatização E7.1 (0.93.0): só quando o duto é retangular.
      alturaDutoMm: t.alturaDutoMm ?? undefined,
      // `true` ou AUSENTE — nunca `false`, pela razão do `sugerida` do terminal.
      sugerido: t.sugerido ? (true as const) : undefined,
      parametros: parametrosCanonicos(t.parametros),
    }),
    (x, y) =>
      nivel(x.levelId) - nivel(y.levelId) ||
      x.a.x - y.a.x ||
      x.a.y - y.a.y ||
      x.cotaAMm - y.cotaAMm,
  );

  const terminais = ordenar(
    model.terminais ?? [],
    (t) => ({
      level: nivel(t.levelId),
      disciplina: t.disciplina,
      tipo: t.tipo,
      at: { x: t.at.x, y: t.at.y },
      cotaMm: t.cotaMm,
      itemCode: t.itemCode ?? null,
      rotulo: t.rotulo ?? null,
      // ⚠️ `undefined` quando não há, e não `null`: o `stableStringify` filtra
      // `undefined`, então a CHAVE SOME. Emitir `null` em todo terminal mudaria
      // a forma canônica dos desenhos que nunca souberam o que é circuito — e o
      // hash deles junto. É a mesma decisão de `alinhamento` na parede.
      circuito: t.circuitoId != null ? (indiceDoCircuito.get(t.circuitoId) ?? 0) : undefined,
      // E4.3: o quadro da entrada/medidor, por índice — omitido quando ausente.
      quadro: t.quadroId != null && indiceDoQuadro.has(t.quadroId) ? indiceDoQuadro.get(t.quadroId) : undefined,
      // 0.107.0: o pavimento da unidade medida, por índice — omitido quando ausente.
      nivelDaUnidade: t.unidadeLevelId != null ? nivel(t.unidadeLevelId) : undefined,
      potenciaW: t.potenciaW ?? undefined,
      tipoEletrico: t.tipoEletrico ?? undefined,
      comando: t.comando ?? undefined,
      // E2.1: `true` ou AUSENTE, pela mesma razão de `sugerida`.
      comandoGlobal: t.comandoGlobal ? (true as const) : undefined,
      // ⚠️ `true` ou AUSENTE — nunca `false`. "Não sugerida" é o estado de todo
      // ponto anterior a 10/09/2026, e emitir `false` neles mudaria o hash do
      // acervo inteiro.
      sugerida: t.sugerida ? (true as const) : undefined,
      interruptor: t.interruptor ?? undefined,
      tipoHidraulico: t.tipoHidraulico ?? undefined,
      volumeL: t.volumeL ?? undefined,
      // E4.2 (0.64.0): só quando declarados — SUPERIOR e PRISMA não se gravam.
      papelReservatorio: t.papelReservatorio ?? undefined,
      formaReservatorio: t.formaReservatorio ?? undefined,
      // Incêndio E1.1 (0.79.0): só quando declarados — o K e a posição da ficha não se gravam.
      fatorK: t.fatorK ?? undefined,
      posicaoSprinkler: t.posicaoSprinkler ?? undefined,
      // Incêndio E7.1 (0.85.0): o extintor, só quando declarado.
      agenteExtintor: t.agenteExtintor ?? undefined,
      cargaExtintorKg: t.cargaExtintorKg ?? undefined,
      capacidadeExtintora: t.capacidadeExtintora ?? undefined,
      // Incêndio E7.2 (0.86.0): o código da placa, só quando declarado; o alvo vai por índice (segundo passo).
      codigoPlaca: t.codigoPlaca ?? undefined,
      // Incêndio E7.3 (0.87.0): a autonomia da luminária de emergência, só quando declarada.
      autonomiaMin: t.autonomiaMin ?? undefined,
      // Climatização E3.1 (0.92.0): a capacidade, só quando declarada; a condensadora vai por índice (segundo passo).
      capacidadeBtuH: t.capacidadeBtuH ?? undefined,
      // Climatização E7.2 (0.93.0): a vazão de ar, só quando declarada.
      vazaoM3h: t.vazaoM3h ?? undefined,
      // Incêndio E3.2 (0.81.0): só quando declarada.
      volumeRtiL: t.volumeRtiL ?? undefined,
      // Incêndio E4.1 (0.82.0): a curva como pares [vazão, altura]; o NPSH; só quando declarados.
      curvaBomba: t.curvaBomba ? t.curvaBomba.map((p) => [p.vazaoLmin, p.alturaMm] as [number, number]) : undefined,
      npshrMm: t.npshrMm ?? undefined,
      larguraMm: t.larguraMm ?? undefined,
      alturaMm: t.alturaMm ?? undefined,
      profundidadeMm: t.profundidadeMm ?? undefined,
      rotacaoGraus: t.rotacaoGraus ?? undefined,
      parametros: parametrosCanonicos(t.parametros),
    }),
    (x, y) =>
      nivel(x.levelId) - nivel(y.levelId) || x.at.x - y.at.x || x.at.y - y.at.y || x.cotaMm - y.cotaMm,
  );

  // Etiquetas de ambiente. Entram no canônico porque são CONTEÚDO: renomear um
  // ambiente muda o desenho de forma observável e tem que mudar o hash — senão
  // publicar depois de renomear seria idempotente e o nome nunca chegaria ao
  // snapshot. Ordenadas por posição, como todo o resto.
  const labels = ordenar(
    model.labels ?? [],
    (l) => ({
      level: nivel(l.levelId),
      at: { x: l.at.x, y: l.at.y },
      name: l.name,
      // `undefined` quando ausente: a chave some, e o hash dos desenhos que
      // nunca souberam de tipo de ambiente não muda.
      tipoDeAmbiente: l.tipoDeAmbiente ?? undefined,
      // USO (0.102.0): só quando declarado — o desenho que só tem tipo não muda de hash.
      uso: l.uso ?? undefined,
      // USO DA ORGANIZAÇÃO (0.112.0): só quando declarado.
      usoDoCatalogo: l.usoDoCatalogo ?? undefined,
      // DEPARTAMENTO (0.56.0, P2.22): só quando declarado.
      departamento: l.departamento ?? undefined,
      // NBR 12721 (0.100.0): só quando classificada.
      nbr12721: nbr12721Canonica(l.nbr12721),
      // VAZIO — SEM PISO (0.132.0): só quando ligado.
      semPiso: l.semPiso ? (true as const) : undefined,
      // PAREDES INTEIRAS (0.134.0): só quando ligada.
      paredesInteiras: l.paredesInteiras ? (true as const) : undefined,
      // ACABAMENTOS (0.43.0): só quando declarados, campo a campo na ordem
      // fixa — o `stableStringify` ordena chaves, mas a forma tem de ser a
      // mesma na ida e na volta.
      acabamentos: l.acabamentos
        ? {
            piso: l.acabamentos.piso?.map(camadaCanonica),
            forro: l.acabamentos.forro
              ? { camadas: l.acabamentos.forro.camadas.map(camadaCanonica), rebaixoMm: l.acabamentos.forro.rebaixoMm }
              : undefined,
            rodape: l.acabamentos.rodape === undefined ? undefined : l.acabamentos.rodape === null ? null : { alturaMm: l.acabamentos.rodape.alturaMm, itemCode: l.acabamentos.rodape.itemCode, descricao: l.acabamentos.rodape.descricao },
            // MODELOS E REVESTIMENTO DE PAREDE (0.125.0): só quando declarados.
            modeloDoPiso: l.acabamentos.modeloDoPiso || undefined,
            modeloDoForro: l.acabamentos.modeloDoForro || undefined,
            parede: l.acabamentos.parede
              ? {
                  camadas: l.acabamentos.parede.camadas.map(camadaCanonica),
                  baseMm: l.acabamentos.parede.baseMm,
                  topoMm: l.acabamentos.parede.topoMm,
                  modelo: l.acabamentos.parede.modelo || undefined,
                }
              : undefined,
          }
        : undefined,
    }),
    (x, y) =>
      nivel(x.levelId) - nivel(y.levelId) ||
      x.at.x - y.at.x ||
      x.at.y - y.at.y ||
      cmpStr(x.name, y.name),
  );

  // Ambiente é DERIVADO e não tem uid próprio: a identidade dele, quando existe,
  // é a da etiqueta que o nomeia (`labelUid`), religada por conter o ponto a
  // cada rederivação. Ambiente sem etiqueta não tem identidade estável entre
  // versões — e isso é honesto, porque ele também não tem nome.
  const spaces = ordenar(
    model.spaces.map((s) => ({ ...s, uid: s.labelUid })),
    (s) => ({
      level: nivel(s.levelId),
      ring: s.ring.map((p) => ({ x: p.x, y: p.y })),
      holes: s.holes.map((h) => h.map((p) => ({ x: p.x, y: p.y }))),
      areaMm2: s.areaMm2,
      perimeterMm: s.perimeterMm,
    }),
    (x, y) =>
      nivel(x.levelId) - nivel(y.levelId) ||
      x.areaMm2 - y.areaMm2 ||
      x.ring[0].x - y.ring[0].x ||
      x.ring[0].y - y.ring[0].y,
  );

  // UNIDADES (0.37.0): etiquetas por ÍNDICE na ordem canônica de `labels`,
  // ordenadas por número (único). Omitidas quando não há nenhuma. Etiqueta
  // fora da lista é descartada — nunca uid nem id no hash.
  // TRECHOS DE RODAPÉ (0.55.0): pavimento por índice, polilinha, altura, item, descrição; `sugerido` só quando verdadeiro; a etiqueta de origem por ÍNDICE em `labels`. Omitidos quando não há.
  const indiceDaEtiquetaR = new Map(labels.map((l, i) => [l.item.uid, i]));
  const rodapes = ordenar(
    model.rodapes ?? [],
    (r) => ({
      level: nivel(r.levelId),
      pontos: r.pontos.map((p) => ({ x: p.x, y: p.y })),
      alturaMm: r.alturaMm,
      itemCode: r.itemCode,
      descricao: r.descricao,
      sugerido: r.sugerido ? true : undefined,
      etiqueta: r.spaceUid ? indiceDaEtiquetaR.get(r.spaceUid) : undefined,
      parametros: parametrosCanonicos(r.parametros),
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pontos[0].x - y.pontos[0].x || x.pontos[0].y - y.pontos[0].y || cmpStr(x.itemCode, y.itemCode),
  );
  // TRECHOS DE REVESTIMENTO (0.125.0): molde dos trechos de rodapé — pavimento
  // por índice, polilinha, faixa de altura, camadas; `sugerido` só quando
  // verdadeiro; o ambiente de origem por ÍNDICE em `labels`. Omitidos quando não há.
  const revestimentos = ordenar(
    model.revestimentos ?? [],
    (r) => ({
      level: nivel(r.levelId),
      pontos: r.pontos.map((p) => ({ x: p.x, y: p.y })),
      baseMm: r.baseMm,
      topoMm: r.topoMm,
      camadas: r.camadas.map(camadaCanonica),
      modelo: r.modelo || undefined,
      sugerido: r.sugerido ? true : undefined,
      etiqueta: r.spaceUid ? indiceDaEtiquetaR.get(r.spaceUid) : undefined,
      parametros: parametrosCanonicos(r.parametros),
    }),
    (x, y) =>
      nivel(x.levelId) - nivel(y.levelId) ||
      x.pontos[0].x - y.pontos[0].x ||
      x.pontos[0].y - y.pontos[0].y ||
      x.baseMm - y.baseMm ||
      cmpStr(assinaturaDasCamadas(x.camadas), assinaturaDasCamadas(y.camadas)),
  );

  const indiceDaEtiqueta = new Map(labels.map((l, i) => [l.item.uid, i]));
  // NBR 12721 (0.100.0): acessório por FAMÍLIA + índice (vaga, etiqueta ou
  // declarado), em ordem fixa; omitido sem acessório.
  const indiceDaVaga = new Map(vagas.map((v, i) => [v.item.uid, i]));
  const indiceDoDeclarado = new Map(ambientesDeclarados.map((a, i) => [a.item.uid, i]));
  const acessoriosCanonicos = (lista: AcessorioDaUnidade[] | undefined) => {
    const out = (lista ?? [])
      .map((a) => {
        const alvo =
          indiceDaVaga.has(a.uid) ? { vaga: indiceDaVaga.get(a.uid)! }
          : indiceDaEtiqueta.has(a.uid) ? { etiqueta: indiceDaEtiqueta.get(a.uid)! }
          : indiceDoDeclarado.has(a.uid) ? { declarado: indiceDoDeclarado.get(a.uid)! }
          : null;
        // 0.101.0: o andar copiado dono do acessório, por índice — só quando há.
        const andar = a.levelUid !== undefined ? model.levels.find((l) => l.uid === a.levelUid) : undefined;
        return alvo ? { ...alvo, privativa: a.afetaPrivativa, coeficiente: a.afetaCoeficiente, ...(andar ? { pavimento: nivel(andar.id) } : {}) } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    const chave = (x: (typeof out)[number]) => ('vaga' in x ? 0 : 'etiqueta' in x ? 1 : 2) * 1e9 + ((x as { vaga?: number; etiqueta?: number; declarado?: number }).vaga ?? (x as { etiqueta?: number }).etiqueta ?? (x as { declarado?: number }).declarado ?? 0);
    out.sort((x, y) => chave(x) - chave(y) || ((x as { pavimento?: number }).pavimento ?? -1) - ((y as { pavimento?: number }).pavimento ?? -1));
    return out.length ? out : undefined;
  };
  const unidades = ordenar(
    model.unidades ?? [],
    (u) => ({
      numero: u.numero,
      tipologia: u.tipologia ?? undefined,
      pcd: u.pcd,
      etiquetas: u.etiquetaUids
        .map((uid) => indiceDaEtiqueta.get(uid))
        .filter((i): i is number => i !== undefined)
        .sort((x, y) => x - y),
      acessorios: acessoriosCanonicos(u.acessorios),
    }),
    (x, y) => cmpStr(x.numero, y.numero),
  );
  // NBR 12721 (0.100.0): a unidade dona do ambiente declarado, por índice — 2º passo.
  const indiceDaUnidadePorUid = new Map(unidades.map((u, i) => [u.item.uid, i]));
  for (const a of ambientesDeclarados) {
    if (a.item.unidadeUid != null && indiceDaUnidadePorUid.has(a.item.unidadeUid)) (a.geom as { unidade?: number }).unidade = indiceDaUnidadePorUid.get(a.item.unidadeUid);
  }
  // E4.4: `unidade` (índice canônico) no QUADRO e no MEDIDOR — segundo passo,
  // como o `pai`: a ordem das unidades não depende disso. Omitido sem vínculo.
  const indiceDaUnidade = new Map(unidades.map((u, i) => [u.item.id, i]));
  for (const q of quadros) {
    if (q.item.unidadeId != null && indiceDaUnidade.has(q.item.unidadeId)) (q.geom as { unidade?: number }).unidade = indiceDaUnidade.get(q.item.unidadeId);
  }
  for (const t of terminais) {
    if (t.item.unidadeId != null && indiceDaUnidade.has(t.item.unidadeId)) (t.geom as { unidade?: number }).unidade = indiceDaUnidade.get(t.item.unidadeId);
  }
  // Incêndio E4.1: a principal da jockey por ÍNDICE na lista de terminais — segundo passo.
  const indiceDoTerminal = new Map(terminais.map((t, i) => [t.item.id, i]));
  for (const t of terminais) {
    if (t.item.bombaPrincipalId != null && indiceDoTerminal.has(t.item.bombaPrincipalId)) (t.geom as { principal?: number }).principal = indiceDoTerminal.get(t.item.bombaPrincipalId);
    // Incêndio E7.2: o equipamento da placa, idem.
    if (t.item.alvoId != null && indiceDoTerminal.has(t.item.alvoId)) (t.geom as { alvo?: number }).alvo = indiceDoTerminal.get(t.item.alvoId);
    // Incêndio E7.4: a central do laço de alarme, idem.
    if (t.item.centralAlarmeId != null && indiceDoTerminal.has(t.item.centralAlarmeId)) (t.geom as { central?: number }).central = indiceDoTerminal.get(t.item.centralAlarmeId);
    // Climatização E3.1: a condensadora da evaporadora, idem.
    if (t.item.condensadoraId != null && indiceDoTerminal.has(t.item.condensadoraId)) (t.geom as { condensadora?: number }).condensadora = indiceDoTerminal.get(t.item.condensadoraId);
  }

  // GRUPOS (0.38.0): origem por ÍNDICE nas famílias ordenadas; instâncias com a
  // transformação. Omitidos quando não há nenhum. Ordenados por (pavimento,
  // pivô, nome); as instâncias por (pavimento, translação, giro, espelho).
  const indiceDeParede = new Map(walls.map((w, i) => [w.item.uid, i]));
  const indiceDeEstruturaG = new Map(structures.map((s, i) => [s.item.uid, i]));
  const indiceDeEtiquetaG = new Map(labels.map((l, i) => [l.item.uid, i]));
  const indices = (uids: string[], m: Map<string | undefined, number>) => uids.map((u) => m.get(u)).filter((i): i is number => i !== undefined).sort((x, y) => x - y);
  const grupos = ordenar(
    (model.grupos ?? []).filter((g) => model.levels.some((l) => l.id === g.levelId)),
    (g) => ({
      nome: g.nome,
      level: nivel(g.levelId),
      pivo: { x: g.pivo.x, y: g.pivo.y },
      origem: { walls: indices(g.origem.walls, indiceDeParede), structures: indices(g.origem.structures, indiceDeEstruturaG), labels: indices(g.origem.labels, indiceDeEtiquetaG) },
      instancias: [...g.instancias]
        .filter((i) => model.levels.some((l) => l.id === i.levelId))
        .sort((x, y) => nivel(x.levelId) - nivel(y.levelId) || x.translacao.x - y.translacao.x || x.translacao.y - y.translacao.y || x.rotacaoGraus - y.rotacaoGraus || cmpStr(x.espelho, y.espelho))
        .map((i) => ({ level: nivel(i.levelId), translacao: { x: i.translacao.x, y: i.translacao.y }, rotacaoGraus: i.rotacaoGraus, espelho: i.espelho })),
    }),
    (x, y) => nivel(x.levelId) - nivel(y.levelId) || x.pivo.x - y.pivo.x || x.pivo.y - y.pivo.y || cmpStr(x.nome, y.nome),
  );
  const instanciasOrdenadas = grupos.flatMap((g) =>
    [...g.item.instancias]
      .filter((i) => model.levels.some((l) => l.id === i.levelId))
      .sort((x, y) => nivel(x.levelId) - nivel(y.levelId) || x.translacao.x - y.translacao.x || x.translacao.y - y.translacao.y || x.rotacaoGraus - y.rotacaoGraus || cmpStr(x.espelho, y.espelho)),
  );

  const geometria: Omit<CanonicalPayload, 'identity'> = {
    kernel: KERNEL_VERSION,
    toleranceMm: DEFAULT_TOLERANCE_MM,
    // Área do lote na escritura. Chave de topo porque é do LOTE, não de um lado —
    // e conteúdo, não parâmetro de tela: mudá-la muda o que o desenho afirma e
    // tem que mudar o hash, pelo mesmo motivo que `labels` entra aqui.
    //
    // ⚠️ `undefined` quando não informada, e não `null` — `stableStringify` filtra
    // undefined, então a chave SOME do payload. É diferente da convenção usada
    // dentro de `boundaries` (que emite `papel: null` explícito) e a diferença é
    // deliberada: aqui a chave entraria em TODO payload do acervo, inclusive nos
    // desenhos que não têm lote nenhum, mudando a forma canônica de plantas que
    // não têm nada a ver com terreno. Sem lote informado, o payload continua
    // exatamente o que era. Na volta, ausente e `null` são a mesma coisa.
    areaEscrituraMm2: model.areaEscrituraMm2 ?? undefined,
    // Mesma regra, pela mesma razão: sem coordenada informada, o payload de
    // TODO desenho do acervo continua exatamente o que era. E os campos de
    // dentro seguem a regra também — `elevacaoM` ausente não vira `null`, senão
    // dois desenhos iguais teriam formas canônicas diferentes conforme por qual
    // caminho a georreferência foi gravada.
    georreferencia: model.georreferencia
      ? {
          latitude: model.georreferencia.latitude,
          longitude: model.georreferencia.longitude,
          ...(model.georreferencia.elevacaoM === null ||
          model.georreferencia.elevacaoM === undefined
            ? {}
            : { elevacaoM: model.georreferencia.elevacaoM }),
          ...(model.georreferencia.rotacaoNorteDeg === null ||
          model.georreferencia.rotacaoNorteDeg === undefined
            ? {}
            : { rotacaoNorteDeg: model.georreferencia.rotacaoNorteDeg }),
          ...(model.georreferencia.projetada
            ? {
                projetada: {
                  lesteM: model.georreferencia.projetada.lesteM,
                  norteM: model.georreferencia.projetada.norteM,
                  crs: model.georreferencia.projetada.crs,
                },
              }
            : {}),
        }
      : undefined,
    // PONTO DE ORIGEM (0.127.0): mesma regra da georreferência — ausente não muda o payload de nenhum desenho do
    // acervo, e campo de dentro ausente não vira `null`.
    origemDoProjeto: model.origemDoProjeto
      ? {
          ...(model.origemDoProjeto.noArquivo
            ? {
                noArquivo: {
                  xM: model.origemDoProjeto.noArquivo.xM,
                  yM: model.origemDoProjeto.noArquivo.yM,
                  sistema: model.origemDoProjeto.noArquivo.sistema,
                  ...(model.origemDoProjeto.noArquivo.crs ? { crs: model.origemDoProjeto.noArquivo.crs } : {}),
                },
              }
            : {}),
          ...(model.origemDoProjeto.cotaM == null ? {} : { cotaM: model.origemDoProjeto.cotaM }),
          ...(model.origemDoProjeto.definidaPor ? { definidaPor: model.origemDoProjeto.definidaPor } : {}),
        }
      : undefined,
    levels: levels.map((l) => l.geom),
    etapas: etapas.length ? etapas.map((e) => e.geom) : undefined,
    walls: walls.map((w) => w.geom),
    openings: openings.map((o) => o.geom),
    boundaries: boundaries.map((b) => b.geom),
    structures: structures.length ? structures.map((s) => s.geom) : undefined,
    roofs: roofs.length ? roofs.map((r) => r.geom) : undefined,
    sections: sections.length ? sections.map((c) => c.geom) : undefined,
    eixos: eixos.length ? eixos.map((e) => e.geom) : undefined,
    restricoes: restricoes.length ? restricoes.map((r) => r.geom) : undefined,
    stairs: stairs.length ? stairs.map((e) => e.geom) : undefined,
    nucleos: nucleos.length ? nucleos.map((n) => n.geom) : undefined,
    vagas: vagas.length ? vagas.map((v) => v.geom) : undefined,
    componentes: componentes.length ? componentes.map((c) => c.geom) : undefined,
    guardaCorpos: guardaCorpos.length ? guardaCorpos.map((g) => g.geom) : undefined,
    anotacoes: anotacoes.length ? anotacoes.map((a) => a.geom) : undefined,
    vistasDependentes: vistasDependentes.length ? vistasDependentes.map((v) => v.geom) : undefined,
    subRegioes: subRegioes.length ? subRegioes.map((s) => s.geom) : undefined,
    ambientesDeclarados: ambientesDeclarados.length ? ambientesDeclarados.map((a) => a.geom) : undefined,
    verticesDoTerreno: verticesDoTerreno.length ? verticesDoTerreno.map((v) => v.geom) : undefined,
    quadras: quadras.length ? quadras.map((q) => q.geom) : undefined,
    lotes: lotes.length ? lotes.map((l) => l.geom) : undefined,
    vias: vias.length ? vias.map((v) => v.geom) : undefined,
    areasPublicas: areasPublicas.length ? areasPublicas.map((a) => a.geom) : undefined,
    areasDeOperacao: areasDeOperacao.length ? areasDeOperacao.map((a) => a.geom) : undefined,
    blocos: blocos.length ? blocos.map((b) => b.geom) : undefined,
    cameras: cameras.length ? cameras.map((c) => c.geom) : undefined,
    muros: muros.length ? muros.map((m) => m.geom) : undefined,
    registrosDeLancamento: registrosDeLancamento.length ? registrosDeLancamento : undefined,
    rodapes: rodapes.length ? rodapes.map((r) => r.geom) : undefined,
    revestimentos: revestimentos.length ? revestimentos.map((r) => r.geom) : undefined,
    trechos: trechos.length ? trechos.map((t) => t.geom) : undefined,
    terminais: terminais.length ? terminais.map((t) => t.geom) : undefined,
    quadros: quadros.length ? quadros.map((q) => q.geom) : undefined,
    circuitos: circuitos.length ? circuitos.map((c) => c.geom) : undefined,
    drs: drs.length ? drs : undefined,
    labels: labels.map((l) => l.geom),
    unidades: unidades.length ? unidades.map((u) => u.geom) : undefined,
    grupos: grupos.length ? grupos.map((g) => g.geom) : undefined,
    spaces: spaces.map((s) => s.geom),
  };

  // `?? null`, e não `undefined`: dentro de ARRAY o `stableStringify` não
  // filtra nada, e um `undefined` viraria a palavra `undefined` no texto — JSON
  // inválido. `null` é "este elemento não tem uid" (modelo construído à mão em
  // teste), e a leitura deriva um.
  const identidade: IdentidadeCanonica = {
    v: 1,
    levels: levels.map((l) => l.item.uid ?? null),
    etapas: etapas.map((e) => e.item.uid ?? null),
    walls: walls.map((w) => w.item.uid ?? null),
    openings: openings.map((o) => o.item.uid ?? null),
    boundaries: boundaries.map((b) => b.item.uid ?? null),
    structures: structures.map((s) => s.item.uid ?? null),
    roofs: roofs.map((r) => r.item.uid ?? null),
    sections: sections.map((c) => c.item.uid ?? null),
    eixos: eixos.map((e) => e.item.uid ?? null),
    restricoes: restricoes.map((r) => r.item.uid ?? null),
    stairs: stairs.map((e) => e.item.uid ?? null),
    nucleos: nucleos.map((n) => n.item.uid ?? null),
    vagas: vagas.map((v) => v.item.uid ?? null),
    componentes: componentes.map((c) => c.item.uid ?? null),
    guardaCorpos: guardaCorpos.map((g) => g.item.uid ?? null),
    anotacoes: anotacoes.map((a) => a.item.uid ?? null),
    vistasDependentes: vistasDependentes.map((v) => v.item.uid ?? null),
    subRegioes: subRegioes.map((s) => s.item.uid ?? null),
    ...(ambientesDeclarados.length ? { ambientesDeclarados: ambientesDeclarados.map((a) => a.item.uid ?? null) } : {}),
    verticesDoTerreno: verticesDoTerreno.map((v) => v.item.uid ?? null),
    quadras: quadras.map((q) => q.item.uid ?? null),
    lotes: lotes.map((l) => l.item.uid ?? null),
    vias: vias.map((v) => v.item.uid ?? null),
    areasPublicas: areasPublicas.map((a) => a.item.uid ?? null),
    ...(areasDeOperacao.length ? { areasDeOperacao: areasDeOperacao.map((a) => a.item.uid ?? null) } : {}),
    ...(blocos.length ? { blocos: blocos.map((b) => b.item.uid ?? null) } : {}),
    ...(cameras.length ? { cameras: cameras.map((c) => c.item.uid ?? null) } : {}),
    ...(muros.length ? { muros: muros.map((m) => m.item.uid ?? null) } : {}),
    rodapes: rodapes.map((r) => r.item.uid ?? null),
    ...(revestimentos.length ? { revestimentos: revestimentos.map((r) => r.item.uid ?? null) } : {}),
    trechos: trechos.map((t) => t.item.uid ?? null),
    terminais: terminais.map((t) => t.item.uid ?? null),
    quadros: quadros.map((q) => q.item.uid ?? null),
    circuitos: circuitos.map((c) => c.item.uid ?? null),
    labels: labels.map((l) => l.item.uid ?? null),
    unidades: unidades.map((u) => u.item.uid ?? null),
    grupos: grupos.map((g) => g.item.uid ?? null),
    instanciasDeGrupo: instanciasOrdenadas.map((i) => i.uid ?? null),
    spaces: spaces.map((s) => s.item.uid ?? null),
  };

  return { geometria, identidade };
}

/** O payload COMPLETO — geometria + identidade. É o que se persiste. */
export function canonicalPayload(model: BlueprintModel): string {
  const { geometria, identidade } = projetar(model);
  return stableStringify({ ...geometria, identity: identidade });
}

/**
 * Só a parte HASHEADA do payload. Byte a byte igual ao que `canonicalPayload`
 * devolvia antes da identidade existir — é isso que mantém o hash do acervo.
 */
export function payloadDoHash(model: BlueprintModel): string {
  return stableStringify(projetar(model).geometria);
}

export function snapshotHash(model: BlueprintModel): string {
  return sha256(payloadDoHash(model));
}

/**
 * Hash de um payload JÁ SERIALIZADO (lido do banco), sem passar pelo modelo.
 *
 * Remove `identity`, re-serializa em ordem canônica e hasheia. Dá o mesmo
 * resultado que `snapshotHash` do modelo reconstruído — e é o que a leitura de
 * um snapshot antigo usa como semente para derivar uids sem reconstruir nada.
 * Funciona sobre payload que passou por JSONB (o Postgres reordena chaves)
 * porque `stableStringify` reordena de volta.
 */
export function hashDePayload(payload: CanonicalPayload): string {
  const { identity: _ignorada, ...geometria } = payload;
  return sha256(stableStringify(geometria));
}

/**
 * A parte do payload que fica FORA do hash: um array por família, paralelo ao
 * array geométrico de mesmo nome (mesma ordem canônica, mesmo comprimento).
 *
 * `null` numa posição = aquele elemento não tinha uid ao ser serializado; a
 * leitura deriva um determinístico. `spaces` traz o uid da ETIQUETA que nomeia
 * o ambiente (ambiente é derivado e não tem uid próprio).
 *
 * `structures` é SEMPRE emitido aqui, mesmo quando a geometria omite a chave por
 * estar vazia: fora do hash não há acervo a proteger, e um array sempre presente
 * é mais simples de ler do lado do SQL.
 */
export interface IdentidadeCanonica {
  v: 1;
  levels: (ElementUid | null)[];
  /** Ausente em payload gravado sob kernel anterior a 0.57.0. */
  etapas?: (ElementUid | null)[];
  walls: (ElementUid | null)[];
  openings: (ElementUid | null)[];
  boundaries: (ElementUid | null)[];
  structures: (ElementUid | null)[];
  /** Ausente em payload gravado sob kernel anterior a 0.12.0. */
  roofs?: (ElementUid | null)[];
  /** Ausente em payload gravado sob kernel anterior a 0.13.0. */
  sections?: (ElementUid | null)[];
  /** Ausente em payload gravado sob kernel anterior a 0.34.0. */
  eixos?: (ElementUid | null)[];
  /** Ausente em payload gravado sob kernel anterior a 0.35.0. */
  restricoes?: (ElementUid | null)[];
  /** Ausente em payload gravado sob kernel anterior a 0.14.0. */
  stairs?: (ElementUid | null)[];
  /** Ausente em payload gravado sob kernel anterior a 0.39.0. */
  nucleos?: (ElementUid | null)[];
  /** Ausente em payload gravado sob kernel anterior a 0.40.0. */
  vagas?: (ElementUid | null)[];
  componentes?: (ElementUid | null)[];
  guardaCorpos?: (ElementUid | null)[];
  anotacoes?: (ElementUid | null)[];
  vistasDependentes?: (ElementUid | null)[];
  subRegioes?: (ElementUid | null)[];
  ambientesDeclarados?: (ElementUid | null)[];
  /** Ausente em payload gravado sob kernel anterior a 0.59.0. */
  verticesDoTerreno?: (ElementUid | null)[];
  /** Ausentes em payload gravado sob kernel anterior a 0.58.0. */
  quadras?: (ElementUid | null)[];
  lotes?: (ElementUid | null)[];
  vias?: (ElementUid | null)[];
  areasPublicas?: (ElementUid | null)[];
  /** Ausente sob kernel < 0.83.0 e em desenho sem nenhuma. */
  areasDeOperacao?: (ElementUid | null)[];
  /** Ausente sob kernel < 0.90.0 e em desenho sem nenhum. */
  blocos?: (ElementUid | null)[];
  /** Ausente sob kernel < 0.99.0 e em desenho sem câmera. */
  cameras?: (ElementUid | null)[];
  /** Ausente sob kernel < 0.104.0 e em desenho sem muro. */
  muros?: (ElementUid | null)[];
  rodapes?: (ElementUid | null)[];
  /** Ausente sob kernel < 0.125.0 e em desenho sem trecho de revestimento. */
  revestimentos?: (ElementUid | null)[];
  trechos?: (ElementUid | null)[];
  terminais?: (ElementUid | null)[];
  quadros?: (ElementUid | null)[];
  circuitos?: (ElementUid | null)[];
  labels: (ElementUid | null)[];
  /** Ausente em payload gravado sob kernel anterior a 0.37.0. */
  unidades?: (ElementUid | null)[];
  /** Ausentes em payload gravado sob kernel anterior a 0.38.0. As instâncias, achatadas na ordem canônica. */
  grupos?: (ElementUid | null)[];
  instanciasDeGrupo?: (ElementUid | null)[];
  spaces: (ElementUid | null)[];
}

/** Forma tipada do payload canônico. É o contrato de persistência do snapshot. */
export interface CanonicalPayload {
  kernel: string;
  toleranceMm: number;
  /** Ausente em payload gravado sob kernel < 0.6.0. */
  areaEscrituraMm2?: number | null;
  /** Ausente em payload gravado sob kernel < 0.17.0, e em todo desenho sem lugar. */
  georreferencia?: {
    latitude: number;
    longitude: number;
    elevacaoM?: number;
    rotacaoNorteDeg?: number;
    projetada?: { lesteM: number; norteM: number; crs: string };
  };
  /** Ausente em payload gravado sob kernel < 0.127.0, e em todo desenho sem ponto de origem. */
  origemDoProjeto?: {
    noArquivo?: { xM: number; yM: number; sistema: 'LOCAL' | 'UTM'; crs?: string };
    cotaM?: number;
    definidaPor?: string;
  };
  levels: { name: string; elevationMm: number; defaultHeightMm: number; /** Índice do pavimento TIPO (0.36.0); ausente = pavimento próprio. */ tipoDe?: number; /** 0.106.0: o tipo copia as instalações; ausente = não. */ copiaInstalacoes?: true }[];
  /** ETAPAS DE OBRA (0.57.0). Ausente quando não há nenhuma. */
  etapas?: { nome: string; ordem: number }[];
  walls: {
    level: number;
    a: { x: number; y: number };
    b: { x: number; y: number };
    thicknessMm: number;
    heightMm: number;
    /**
     * Ausente em payload sob kernel < 0.8.0, e ausente também no alinhamento
     * `'EIXO'` — que é o que uma parede sem o campo sempre significou.
     */
    alinhamento?: AlinhamentoParede;
    /** Ausente sob kernel < 0.10.0 e em toda parede que não cede volume. */
    cedeSobreposicao?: boolean;
    /** Ausente sob kernel < 0.48.0 e em toda parede RETA. Faceta de parede curva: o círculo dela. */
    arco?: { centro: { x: number; y: number }; raioMm: number };
    /** Ausente sob kernel < 0.54.0 e em toda parede opaca. */
    cortina?: { moduloMm: number; montanteMm: number; painel: PainelDeCortina };
    /** Ausente sob kernel < 0.54.0 e em parede sem brise. */
    brise?: { orientacao: OrientacaoDeBrise; laminaMm: number; passoMm: number; afastamentoMm: number; lado: 'ESQUERDA' | 'DIREITA' };
    /**
     * Ausente sob kernel < 0.11.0 e em toda parede HOMOGÊNEA. Nunca `[]` — lista
     * vazia é recusada pelos invariantes, para não haver duas escritas do mesmo
     * estado.
     *
     * Da face ESQUERDA para a DIREITA relativas ao sentido `a → b`. A soma das
     * espessuras é `thicknessMm`, por invariante.
     */
    camadas?: CamadaCanonica[];
    /** MODELO DE PAREDE (0.125.0): nome do modelo das camadas. Ausente = camadas soltas. */
    modelo?: string;
    /** Ausente sob kernel < 0.33.0 e em toda peça sem parâmetro. */
    parametros?: Parametros;
    /** Fase de reforma (0.46.0). Ausente = NOVO. */
    fase?: 'EXISTENTE' | 'DEMOLIR';
    /** ETAPAS (0.57.0): índices em `etapas`. */
    etapa?: number;
    demolidaEm?: number;
  }[];
  openings: {
    wall: number;
    kind: 'door' | 'window' | 'passage' | 'sliding';
    offsetMm: number;
    widthMm: number;
    heightMm: number;
    sillMm: number;
    /** Ausentes em payload gravado sob kernel < 0.4.0. */
    hingeAtStart?: boolean;
    swingReversed?: boolean;
    /** Só em `kind: 'sliding'`, e ausente em payload sob kernel < 0.7.0. */
    embutida?: boolean;
    /** Ausente em payload sob kernel < 0.15.0 e em abertura sem tipo. */
    esquadria?: { nome: string; itemCode: string; descricao: string; materiais?: Record<string, string> };
    /** INCÊNDIO. Ausente sob kernel < 0.84.0 e em porta sem marca. */
    emergencia?: ('SAIDA' | 'CORTA_FOGO' | 'ANTIPANICO')[];
    /** VIDRO. Ausente sob kernel < 0.91.0 e em abertura sem declaração. */
    vidro?: { fatorSolar: number | null; uWm2K: number | null; protecao: string; fatorSombreamento: number | null };
    /** ESQUADRIA CONFIGURÁVEL. Ausente sob kernel < 0.98.0 e em abertura sem folhas declaradas. */
    configuracao?: { folhas: { mecanismo: string; larguraPct: number; pano?: string }[]; bandeira?: { alturaMm: number; mecanismo: string; pano?: string } };
    /** Fase de reforma (0.46.0). Ausente = NOVO. */
    fase?: 'EXISTENTE' | 'DEMOLIR';
    /** ETAPAS (0.57.0): índices em `etapas`. */
    etapa?: number;
    demolidaEm?: number;
    parametros?: Parametros;
  }[];
  boundaries: {
    level: number;
    /** Ausentes em payload gravado sob kernel < 0.5.0. */
    kind?: BoundaryKind;
    papel?: BoundaryPapel | null;
    /** Ausentes em payload gravado sob kernel < 0.6.0. */
    medidaEscrituraMm?: number | null;
    confrontante?: string | null;
    /** SIGEF: ausentes sob kernel < 0.60.0 e quando ninguém informou. */
    tipoDeLimite?: TipoDeLimite;
    confrontanteCns?: string;
    confrontanteMatricula?: string;
    confrontanteDocumento?: string;
    /** Só na RESTRICAO (kernel ≥ 0.41.0). */
    restricao?: { tipo: TipoDeRestricaoDoLote; faixaMm: number };
    a: { x: number; y: number };
    b: { x: number; y: number };
  }[];
  /** Ausente em payload gravado sob kernel < 0.9.0 e em desenho sem estrutura. */
  structures?: {
    level: number;
    kind: StructuralKind;
    pontos: { x: number; y: number }[];
    larguraMm: number;
    profundidadeMm: number;
    alturaMm: number;
    baseMm: number;
    circular: boolean;
    secaoT?: { mesaAlturaMm: number; almaLarguraMm: number };
    /** Ausente sob kernel < 0.138.0 e no pilar igual em todos os andares. `level`: índice em `levels`. */
    porAndar?: { level: number; larguraMm: number; profundidadeMm: number; dx: number; dy: number }[];
    rotacaoDeg: number;
    /** CAMADAS DA LAJE (0.91.0). Ausente em payload anterior e em peça sem declaração. */
    camadas?: CamadaCanonica[];
    /** MODELO (0.125.0): nome do modelo de estrutura. */
    modelo?: string;
    /** MATERIAL DA PEÇA (0.125.0): item do catálogo e descrição (concreto, aço…). */
    itemCode?: string;
    descricao?: string;
    rotulo?: string | null;
    /** Ausente sob kernel < 0.10.0 e em toda peça que não cede volume. */
    cedeSobreposicao?: boolean;
    /** Fase de reforma (0.46.0). Ausente = NOVO. */
    fase?: 'EXISTENTE' | 'DEMOLIR';
    /** ETAPAS (0.57.0): índices em `etapas`. */
    etapa?: number;
    demolidaEm?: number;
    parametros?: Parametros;
  }[];
  /**
   * Águas de telhado. Ausente em payload gravado sob kernel < 0.12.0 e em
   * desenho sem cobertura — a chave só existe quando há o que declarar.
   */
  roofs?: {
    level: number;
    pontos: { x: number; y: number }[];
    beiralIndex: number;
    parametros?: Parametros;
    inclinacaoPct: number;
    baseMm: number;
    espessuraMm: number;
    /** Ausente sob kernel < 0.49.0 e em água desenhada à mão: o eixo da extrusão que a gerou. */
    extrusao?: { a: { x: number; y: number }; b: { x: number; y: number } };
    /** CAMADAS DA COBERTURA (0.91.0). Ausente em payload anterior e em água sem declaração. */
    camadas?: CamadaCanonica[];
    /** MODELO (0.125.0): nome do modelo de cobertura. */
    modelo?: string;
  }[];
  /**
   * Linhas de corte. Ausente sob kernel < 0.13.0 e em desenho sem corte —
   * a chave só existe quando há o que declarar. Sem `level`: o plano
   * atravessa a edificação inteira.
   */
  sections?: {
    a: { x: number; y: number };
    b: { x: number; y: number };
    olharPara: 'ESQUERDA' | 'DIREITA';
    rotulo: string;
  }[];
  /** Eixos da malha. Ausente sob kernel < 0.34.0 e em desenho sem eixo. */
  eixos?: {
    nome: string;
    a: { x: number; y: number };
    b: { x: number; y: number };
  }[];
  /** Restrições. Ausente sob kernel < 0.35.0 e em desenho sem nenhuma. Referências por índice. */
  restricoes?: {
    tipo: TipoDeRestricao;
    alvo: { familia: 'wall' | 'structural'; indice: number };
    referencia?: { familia: FamiliaRestringivel; indice: number };
    valorMm?: number;
  }[];
  /**
   * Escadas e rampas. Ausente sob kernel < 0.14.0 e em desenho sem nenhuma.
   *
   * Sem `degraus`, sem `espelhoMm` e sem `pisoMm`: os três são derivados do
   * desnível entre pavimentos, e gravá-los faria o payload discordar de si
   * mesmo assim que alguém mudasse a cota de um pavimento.
   */
  stairs?: {
    level: number;
    tipo: 'ESCADA' | 'RAMPA';
    pontos: { x: number; y: number }[];
    larguraMm: number;
    alvoEspelhoMm: number;
    rotulo: string | null;
    parametros?: Parametros;
    /** Chegada declarada (índice). Ausente sob kernel < 0.39.0 e quando é o próximo acima. */
    ate?: number;
    /** INCÊNDIO. Ausente sob kernel < 0.84.0 e em escada sem proteção declarada. */
    protecao?: 'NE' | 'EP' | 'PF' | 'PRESSURIZADA';
    /** ESCADA DE ACESSO: a cota da calçada (mm). Ausente sob kernel < 0.103.0 e na escada entre pavimentos. */
    desdeCotaMm?: number;
    /** RAMPA DE VEÍCULOS. Ausente sob kernel < 0.104.0 e na rampa de pedestre. */
    veicular?: true;
    /** PATAMAR REAL. Ausentes sob kernel < 0.128.0 e na escada sem patamar. */
    comPatamares?: true;
    patamarMm?: number;
    /** PISO POR BLONDEL. Ausente sob kernel < 0.135.0 e na escada sem alvo. */
    alvoBlondelMm?: number;
    /** MODELO (0.120.0). */
    modelo?: string;
    /** MATERIAL POR PARTE (0.121.0): DEGRAU/ESPELHO → código. */
    materiais?: Record<string, string>;
  }[];
  /** Vagas de garagem. Ausente sob kernel < 0.40.0 e em desenho sem nenhuma. */
  vagas?: {
    level: number;
    at: { x: number; y: number };
    larguraMm: number;
    comprimentoMm: number;
    rotacaoGraus: number;
    tipo: TipoDeVaga;
    numero: string | null;
    sugerida?: boolean;
    /** MODELO (0.117.0). */
    modelo?: string;
    parametros?: Parametros;
  }[];
  /** Componentes (mobiliário, louças…). Ausente sob kernel < 0.42.0 e em desenho sem nenhum. */
  componentes?: {
    level: number;
    at: { x: number; y: number };
    larguraMm: number;
    profundidadeMm: number;
    alturaMm: number;
    rotacaoGraus: number;
    /** Base acima do piso (0.47.0). Ausente = 0. */
    cotaMm?: number;
    tipoId: TipoDeComponente;
    familia: FamiliaDeComponente;
    rotulo: string | null;
    sugerido?: boolean;
    /** Fase de reforma (0.46.0). Ausente = NOVO. */
    fase?: 'EXISTENTE' | 'DEMOLIR';
    /** ETAPAS (0.57.0): índices em `etapas`. */
    etapa?: number;
    demolidaEm?: number;
    parametros?: Parametros;
    /** FAMÍLIAS ANINHADAS (0.52.0): índice do conjunto-pai nesta lista; ausente = solta. */
    pai?: number;
    /** MODELO (0.120.0): nome do modelo, item de orçamento e, só no OUTRO, o ponto que pede. */
    modelo?: string;
    itemCode?: string;
    descricao?: string;
    ligaAoPonto?: TipoDePontoHidraulico;
    ligaAoPontoEletrico?: TipoDePontoEletrico;
    /** MATERIAL POR PARTE (0.121.0): parte → código. */
    materiais?: Record<string, string>;
    /** ÁGUA QUENTE (0.123.0): a escolha da banheira/bidê; ausente = o padrão. */
    aguaQuente?: boolean;
  }[];
  /** Guarda-corpos e corrimãos. Ausente sob kernel < 0.44.0 e em desenho sem nenhum. */
  guardaCorpos?: {
    level: number;
    pontos: { x: number; y: number }[];
    alturaMm: number;
    tipo: TipoDeGuardaCorpo;
    material: MaterialDeGuardaCorpo;
    itemCode: string;
    descricao: string;
    rotulo: string | null;
    sugerido?: boolean;
    /** 0.114.0: só quando definida. */
    espessuraMm?: number;
    /** 0.119.0: só quando há lista. */
    pecas?: PecaDoGuardaCorpo[];
    /** MODELO (0.117.0). */
    modelo?: string;
    parametros?: Parametros;
  }[];
  /** Trechos de rodapé. Ausente sob kernel < 0.55.0 e em desenho sem nenhum. */
  rodapes?: { level: number; pontos: { x: number; y: number }[]; alturaMm: number; itemCode: string; descricao: string; sugerido?: boolean; etiqueta?: number; parametros?: Parametros }[];
  /** TRECHOS DE REVESTIMENTO (0.125.0). Ausente em payload anterior e em desenho sem trecho. */
  revestimentos?: { level: number; pontos: { x: number; y: number }[]; baseMm: number; topoMm: number | null; camadas: CamadaCanonica[]; modelo?: string; sugerido?: boolean; etiqueta?: number; parametros?: Parametros }[];
  /** Sub-regiões do terreno. Ausente sob kernel < 0.53.0 e em desenho sem nenhuma. */
  subRegioes?: { level: number; material: MaterialDeSubRegiao; pontos: { x: number; y: number }[]; nome: string | null; parametros?: Parametros }[];
  /** Ambientes de área declarada. Ausente sob kernel < 0.100.0 e quando não há. Unidade por índice em `unidades`. */
  ambientesDeclarados?: { level: number; nome: string; areaMm2: number; unidade?: number; nbr12721?: Nbr12721Canonica }[];
  /** VÉRTICES NOMEADOS do terreno. Ausente sob kernel < 0.59.0 e em desenho sem nenhum. */
  verticesDoTerreno?: { ponto: { x: number; y: number }; nome: string; tipo?: 'M' | 'P' | 'V'; sigmaMm?: number; metodo?: string; sigmaEMm?: number; sigmaNMm?: number; sigmaHMm?: number; altitudeM?: number; cotaM?: number }[];
  /** LOTEAMENTO. Ausentes sob kernel < 0.58.0 e em desenho sem nenhum. A quadra do lote vai por ÍNDICE. */
  quadras?: { level: number; nome: string; pontos: { x: number; y: number }[]; parametros?: Parametros }[];
  lotes?: { level: number; quadra: number | null; numero: string; pontos: { x: number; y: number }[]; testadaIndex: number | null; tipo: TipoDeLote; parametros?: Parametros }[];
  vias?: { level: number; nome: string; eixo: { x: number; y: number }[]; larguraMm: number; calcadaMm: number; parametros?: Parametros }[];
  areasPublicas?: { level: number; tipo: TipoDeAreaPublica; nome: string | null; pontos: { x: number; y: number }[]; parametros?: Parametros }[];
  /** INCÊNDIO. Ausente sob kernel < 0.83.0 e em desenho sem nenhuma. */
  areasDeOperacao?: { level: number; pontos: { x: number; y: number }[]; risco?: RiscoDeSprinkler; nome?: string; parametros?: Parametros }[];
  /** ESTUDO DE MASSA. Ausente sob kernel < 0.90.0 e em desenho sem nenhum. */
  blocos?: { level: number; nome: string; pontos: { x: number; y: number }[]; cotaBaseMm: number; pavimentos: number; peDireitoMm: number; uso: UsoDoBloco; parametros?: Parametros }[];
  /** CÂMERAS. Ausente sob kernel < 0.99.0 e em desenho sem câmera. */
  cameras?: { level: number; posicao: { x: number; y: number }; alvo: { x: number; y: number }; alturaOlhoMm: number; focalMm: number; nome: string }[];
  /**
   * REGISTROS DO LANÇAMENTO (com que escolhas cada motor lançou). Ausente sob kernel < 0.105.0 e em planta sem nenhum.
   * O alvo por índice: `quadro` OU `level`; nenhum dos dois = a planta inteira.
   */
  registrosDeLancamento?: { motor: MotorDeLancamento; quadro?: number; level?: number; escolhas: Record<string, ValorDeEscolha> }[];
  /** MUROS. Ausente sob kernel < 0.104.0 e em desenho sem muro. */
  muros?: {
    level: number;
    tipo: TipoDeMuro;
    pontos: { x: number; y: number }[];
    alturaMm: number;
    espessuraMm: number;
    alturaDaMuretaMm?: number;
    cotasDaBaseMm?: number[];
    portoes: { tipo: TipoDePortao; offsetMm: number; larguraMm: number }[];
    rotulo: string | null;
    /** MODELO (0.117.0). */
    modelo?: string;
    parametros?: Parametros;
  }[];
  /** Vistas dependentes (recortes nomeados de planta). Ausente sob kernel < 0.51.0 e em desenho sem nenhuma. */
  vistasDependentes?: { level: number; nome: string; recorte: { minX: number; minY: number; maxX: number; maxY: number }; denominador: number }[];
  /** Anotações por vista. Ausente sob kernel < 0.45.0 e em desenho sem nenhuma. */
  anotacoes?: {
    vista: { tipo: 'PLANTA'; level: number } | { tipo: 'CORTE'; corte: number } | { tipo: 'ELEVACAO'; direcao: BoundaryPapel };
    pontos: { x: number; y: number }[];
    tipo: TipoDeAnotacao;
    texto: string | null;
    alturaMm: number;
    traco: TracoDaAnotacao;
    hachura: PadraoDeHachura | null;
    rotacaoGraus: number;
    cor: string | null;
    /** Só na NUVEM (kernel ≥ 0.50.0): número e data ISO da revisão. */
    revisao?: { numero: number; data: string };
    /** F7 (kernel ≥ 0.97.0): só quando declarados. */
    material?: { padrao: string; escalaPct: number; rotacaoGraus: number };
    fundo?: string;
    tracejadoMm?: number[];
    plano?: string;
    ordem?: number;
    parametros?: Parametros;
  }[];
  /** Núcleos verticais. Ausente sob kernel < 0.39.0 e em desenho sem nenhum. */
  nucleos?: {
    level: number;
    ate?: number;
    tipo: TipoDeNucleo;
    ring: { x: number; y: number }[];
    rotulo: string | null;
    /** Só shaft (0.47.0): a disciplina da prumada. */
    disciplina?: DisciplinaDeRede;
    pocoMm?: number;
    casaDeMaquinasMm?: number;
    capacidade?: number;
    parametros?: Parametros;
  }[];
  /**
   * Trechos de instalação. Ausente sob kernel < 0.18.0 e em desenho sem rede.
   *
   * ⚠️ As DUAS COTAS são gravadas, e não uma altura só. É o que distingue a
   * PRUMADA (mesmo ponto em planta, cotas diferentes) do trecho degenerado, e o
   * esgoto COM caimento do sem — e as duas coisas são o desenho, não derivação
   * dele. Ver o cabeçalho de `Trecho` em `model.ts`.
   */
  trechos?: {
    level: number;
    disciplina: string;
    a: { x: number; y: number };
    b: { x: number; y: number };
    cotaAMm: number;
    cotaBMm: number;
    bitolaMm: number;
    itemCode: string | null;
    rotulo: string | null;
    /** ÍNDICE do circuito na ordem canônica. Ausente = trecho sem circuito. */
    /** Legado (um circuito por trecho, até 0.30). Lido como lista de um. */
    circuito?: number;
    /** Índices dos circuitos que passam pelo eletroduto (0.31+). */
    circuitos?: number[];
    /** Quantos fios passam no eletroduto. Ausente sob kernel < 0.23.0. */
    condutores?: number;
    material?: string;
    /** A calha (0.67.0). Ausentes no tubo e sob kernel < 0.67.0. */
    secaoCalha?: string;
    alturaCalhaMm?: number;
    /** Linha frigorígena: sucção; isolamento. Ausentes sob kernel < 0.92.0 e quando não declarados. */
    bitolaSuccaoMm?: number;
    isolamentoMm?: number;
    /** Duto retangular: a altura (a largura é a bitola). Ausente sob kernel < 0.93.0 e no duto redondo. */
    alturaDutoMm?: number;
    /** Lançado pelo sistema e ainda não confirmado. Ausente sob kernel < 0.30.0 e quando falso. */
    sugerido?: true;
    parametros?: Parametros;
  }[];
  /** Terminais de instalação. Ausente sob kernel < 0.18.0 e em desenho sem rede. */
  terminais?: {
    level: number;
    disciplina: string;
    tipo: string;
    at: { x: number; y: number };
    cotaMm: number;
    itemCode: string | null;
    rotulo: string | null;
    /** ÍNDICE do circuito na ordem canônica. Ausente = ponto sem circuito. */
    circuito?: number;
    /** E4.3: índice do QUADRO a que a entrada/medidor se liga. Ausente sob kernel < 0.77.0 e sem vínculo. */
    quadro?: number;
    /** E4.4: índice da UNIDADE que o medidor mede. Ausente sob kernel < 0.78.0 e sem vínculo. */
    unidade?: number;
    /** 0.107.0: índice do PAVIMENTO da unidade medida (a cópia viva). Ausente sob kernel < 0.107.0 e sem ele. */
    nivelDaUnidade?: number;
    /** Carga DECLARADA. Ausente = ninguém informou — que é diferente de zero. */
    potenciaW?: number;
    /** Letra do comando ("a", "b"). Ausente sob kernel < 0.23.0 e quando não há. */
    comando?: string;
    /** A letra vale no desenho inteiro (E2.1). Ausente sob kernel < 0.71.0 e quando falso. */
    comandoGlobal?: true;
    /** Gerado pelo sistema e ainda não tocado. Ausente sob kernel < 0.24.0 e quando falso. */
    sugerida?: true;
    /** Variante do interruptor. Ausente sob kernel < 0.27.0 e quando não declarada. */
    interruptor?: string;
    /** Classificação do ponto. Ausente sob kernel < 0.22.0 e quando não classificado. */
    tipoEletrico?: string;
    /** Classificação hidráulica. Ausente sob kernel < 0.32.0 e quando não classificado. */
    tipoHidraulico?: string;
    /** Volume do reservatório em litros. Ausente sob kernel < 0.32.0 e fora de RESERVATORIO. */
    volumeL?: number;
    /** Papel e forma do reservatório. Ausentes sob kernel < 0.64.0 e quando não declarados. */
    papelReservatorio?: string;
    formaReservatorio?: string;
    /** Fator K e posição do sprinkler. Ausentes sob kernel < 0.79.0 e quando não declarados. */
    fatorK?: number;
    posicaoSprinkler?: string;
    /** Extintor. Ausentes sob kernel < 0.85.0 e quando não declarados. */
    agenteExtintor?: string;
    cargaExtintorKg?: number;
    capacidadeExtintora?: string;
    /** Placa: o código e o equipamento (índice). Ausentes sob kernel < 0.86.0 e quando não declarados. */
    codigoPlaca?: string;
    alvo?: number;
    /** Luminária de emergência: autonomia, min. Ausente sob kernel < 0.87.0 e quando não declarada. */
    autonomiaMin?: number;
    /** Laço de alarme: a central (índice). Ausente sob kernel < 0.88.0 e fora de laço. */
    central?: number;
    /** Climatização: capacidade (BTU/h) e a condensadora (índice). Ausentes sob kernel < 0.92.0 e quando não declaradas. */
    capacidadeBtuH?: number;
    /** Vazão de ar declarada (m³/h). Ausente sob kernel < 0.93.0 e quando não declarada. */
    vazaoM3h?: number;
    condensadora?: number;
    /** Reserva técnica de incêndio na caixa de água fria. Ausente sob kernel < 0.81.0 e quando não declarada. */
    volumeRtiL?: number;
    /** Curva Q×H [L/min, mm], NPSH requerido e a principal da jockey (índice). Ausentes sob kernel < 0.82.0. */
    curvaBomba?: [number, number][];
    npshrMm?: number;
    principal?: number;
    /** Medidas em mm. Ausentes sob kernel < 0.20.0 e quando não declaradas. */
    larguraMm?: number;
    alturaMm?: number;
    profundidadeMm?: number;
    /** Giro em planta, graus inteiros 0–359. Ausente sob kernel < 0.21.0 e = 0. */
    rotacaoGraus?: number;
    /** Alimentação do quadro. Ausentes sob kernel < 0.29.0 e quando não declarados. */
    ligacao?: string;
    tensaoV?: number;
    alimentadorM?: number;
    parametros?: Parametros;
  }[];
  /** Quadros de distribuição. Ausente sob kernel < 0.19.0 e em desenho sem um. */
  quadros?: {
    level: number;
    nome: string;
    at: { x: number; y: number };
    cotaMm: number;
    /** Medidas em mm. Ausentes sob kernel < 0.20.0 e quando não declaradas. */
    larguraMm?: number;
    alturaMm?: number;
    profundidadeMm?: number;
    /** Giro em planta, graus inteiros 0–359. Ausente sob kernel < 0.21.0 e = 0. */
    rotacaoGraus?: number;
    /** Alimentação do quadro. Ausentes sob kernel < 0.29.0 e quando não declarados. */
    ligacao?: string;
    tensaoV?: number;
    alimentadorM?: number;
    /** Icn dos disjuntores do quadro, kA (E3.3). Ausente sob kernel < 0.75.0 e quando não declarada. */
    icnKa?: number;
    /** Hierarquia (E4.1). `tipo` ausente = QD; `pai` = índice canônico do quadro que alimenta. Ausentes sob kernel < 0.76.0. */
    tipo?: string;
    pai?: number;
    /** Uso coletivo (E4.4): índice canônico da unidade que o quadro atende. Ausente sob kernel < 0.78.0 e sem vínculo. */
    unidade?: number;
    /** DPS do quadro (E3.2). Ausente sob kernel < 0.74.0 e quando não declarado. */
    dps?: { classe: string; upKv: number | null; inKa: number | null; disjuntorDesconexaoA: number | null };
    parametros?: Parametros;
  }[];
  /**
   * Circuitos. Ausente sob kernel < 0.19.0 e em desenho sem nenhum.
   *
   * ⚠️ Sem `level`, e é de propósito: um circuito alimenta pontos de mais de um
   * pavimento. `quadro` é o ÍNDICE do quadro na ordem canônica.
   */
  circuitos?: {
    quadro: number;
    nome: string;
    tipo: string | null;
    tensaoV: number | null;
    disjuntorA: number | null;
    secaoMm2: number | null;
    /** Neutro e PE declarados (E2.3). Ausentes sob kernel < 0.72.0 e quando não declarados. */
    secaoNeutroMm2?: number;
    secaoPeMm2?: number;
    /** Ausentes sob kernel < 0.28.0 e quando não declarados. */
    ligacao?: string;
    protecaoDR?: boolean;
    fase?: string;
    /** Curva do disjuntor (E3.3). Ausente sob kernel < 0.75.0 e quando não declarada. */
    curva?: string;
    /** Circuito de reserva (E4.1). Ausente sob kernel < 0.76.0 e quando não marcado. */
    reserva?: boolean;
  }[];
  /**
   * Dispositivos DR (E3.1). Ausente sob kernel < 0.73.0 e quando nenhum foi
   * declarado como peça. `quadro` e `circuitos` são ÍNDICES canônicos.
   */
  drs?: {
    quadro: number;
    inA: number | null;
    idnMa: number;
    polos: number | null;
    geral: boolean;
    circuitos: number[];
  }[];
  labels: {
    level: number;
    at: { x: number; y: number };
    name: string;
    /** Tipo do ambiente (NBR 5410). Ausente sob kernel < 0.24.0 e quando não classificado. */
    tipoDeAmbiente?: string;
    /** Uso do ambiente (sala, lavabo…). Ausente sob kernel < 0.102.0 e quando não declarado; com ele, o tipo é o do uso. */
    uso?: string;
    /** Id do uso da organização por cima do `uso`. Ausente sob kernel < 0.112.0 e quando não declarado. */
    usoDoCatalogo?: string;
    /** Departamento (setor) do ambiente. Ausente sob kernel < 0.56.0 e quando não declarado. */
    departamento?: string;
    /** Classificação NBR 12721. Ausente sob kernel < 0.100.0 e quando não classificada. */
    nbr12721?: Nbr12721Canonica;
    /** Ambiente vazio (buraco, sem piso). Ausente sob kernel < 0.132.0 e quando o ambiente tem piso. */
    semPiso?: true;
    /** O ambiente fica com as paredes inteiras contra outra área comum. Ausente sob kernel < 0.134.0 e quando desligada. */
    paredesInteiras?: true;
    /** Piso, forro e rodapé (E7.2). Ausente sob kernel < 0.43.0 e quando nada foi declarado. */
    acabamentos?: {
      piso?: CamadaCanonica[];
      forro?: { camadas: CamadaCanonica[]; rebaixoMm: number };
      rodape?: { alturaMm: number; itemCode: string; descricao: string } | null;
      /** 0.125.0: modelos de onde piso e forro vieram, e o revestimento das paredes. */
      modeloDoPiso?: string;
      modeloDoForro?: string;
      parede?: { camadas: CamadaCanonica[]; baseMm: number; topoMm: number | null; modelo?: string };
    };
  }[];
  /** Unidades. Ausente sob kernel < 0.37.0 e em desenho sem nenhuma. Etiquetas por índice em `labels`. */
  unidades?: {
    numero: string;
    tipologia?: string;
    pcd: boolean;
    etiquetas: number[];
    /** Acessórios vinculados (0.100.0): família + índice. Ausente sem acessório. */
    acessorios?: AcessorioCanonico[];
  }[];
  /** Grupos com origem. Ausente sob kernel < 0.38.0 e em desenho sem nenhum. Origem por índice. */
  grupos?: {
    nome: string;
    level: number;
    pivo: { x: number; y: number };
    origem: { walls: number[]; structures: number[]; labels: number[] };
    instancias: { level: number; translacao: { x: number; y: number }; rotacaoGraus: number; espelho: string }[];
  }[];
  spaces: {
    level: number;
    ring: { x: number; y: number }[];
    holes: { x: number; y: number }[][];
    areaMm2: number;
    perimeterMm: number;
  }[];
  /**
   * Ausente em payload gravado antes de 04/09/2026 (identidade de elemento).
   * FORA do hash — ver o cabeçalho deste arquivo. Snapshot antigo é lido com
   * uids derivados; snapshot novo traz os seus.
   */
  identity?: IdentidadeCanonica;
}

export function parseCanonicalPayload(json: string): CanonicalPayload {
  return JSON.parse(json) as CanonicalPayload;
}

/**
 * Reconstrói um modelo editável a partir do payload canônico.
 *
 * É o que fecha o ciclo da persistência: um snapshot é guardado como payload
 * canônico (imutável, com hash), e voltar a editá-lo exige devolver objetos com
 * identidade de sessão. Os `id` são REATRIBUÍDOS pelo contador determinístico na
 * ordem canônica — como a ordem é função só da geometria, o modelo reconstruído
 * re-serializa para exatamente o mesmo payload e o mesmo hash.
 *
 * Os `uid` NÃO são reatribuídos: vêm de `payload.identity` quando existe. Quando
 * não existe (snapshot antigo), ou quando um array de identidade não tem o
 * comprimento do array geométrico (payload adulterado — tratado como ausente
 * para aquela família), cada elemento recebe um uid determinístico derivado do
 * hash geométrico, da família e do índice canônico. Duas leituras do mesmo
 * payload dão os mesmos uids.
 */
export function modelFromCanonicalPayload(payload: CanonicalPayload): BlueprintModel {
  const model = emptyModel();
  model.areaEscrituraMm2 = payload.areaEscrituraMm2 ?? null;
  model.georreferencia = payload.georreferencia
    ? {
        latitude: payload.georreferencia.latitude,
        longitude: payload.georreferencia.longitude,
        elevacaoM: payload.georreferencia.elevacaoM ?? null,
        rotacaoNorteDeg: payload.georreferencia.rotacaoNorteDeg ?? null,
        projetada: payload.georreferencia.projetada
          ? { ...payload.georreferencia.projetada }
          : null,
      }
    : null;
  model.origemDoProjeto = payload.origemDoProjeto
    ? {
        noArquivo: payload.origemDoProjeto.noArquivo ? { ...payload.origemDoProjeto.noArquivo } : null,
        cotaM: payload.origemDoProjeto.cotaM ?? null,
        definidaPor: payload.origemDoProjeto.definidaPor ?? null,
      }
    : null;

  // O hash geométrico só é calculado se algum uid faltar — e uma vez só.
  let hashGeom: string | null = null;
  const uidDe = (
    familia: keyof IdentidadeCanonica,
    i: number,
    esperados: number,
  ): ElementUid => {
    const lista = payload.identity?.[familia];
    const u = Array.isArray(lista) && lista.length === esperados ? lista[i] : null;
    if (typeof u === 'string' && u) return u;
    hashGeom ??= hashDePayload(payload);
    return uidDeterministico(`${hashGeom}:${familia}:${i}`);
  };

  const levelIds = payload.levels.map((l, i) => {
    const id = nextId(model, 'lvl');
    model.levels.push({
      id,
      uid: uidDe('levels', i, payload.levels.length),
      name: l.name,
      elevationMm: l.elevationMm,
      defaultHeightMm: l.defaultHeightMm,
    });
    return id;
  });
  // ETAPAS DE OBRA (0.57.0): antes das peças, que referenciam por índice.
  const etapasLidas = payload.etapas ?? [];
  const etapaIds = etapasLidas.map((e, i) => {
    const id = nextId(model, 'etp');
    model.etapas.push({ id, uid: uidDe('etapas', i, etapasLidas.length), nome: e.nome, ordem: e.ordem });
    return id;
  });
  const refDeEtapa = (idx: number | undefined): { etapaId?: string } => (idx !== undefined && etapaIds[idx] ? { etapaId: etapaIds[idx] } : {});
  const refDeDemolicao = (idx: number | undefined): { demolidaEmEtapaId?: string } => (idx !== undefined && etapaIds[idx] ? { demolidaEmEtapaId: etapaIds[idx] } : {});
  // O vínculo do pavimento tipo, DEPOIS de todos existirem (é índice na lista).
  payload.levels.forEach((l, i) => {
    if (l.tipoDe !== undefined && levelIds[l.tipoDe] && l.tipoDe !== i) model.levels[i].tipoDeId = levelIds[l.tipoDe];
    if (l.copiaInstalacoes) model.levels[i].copiaInstalacoes = true;
  });

  const wallIds = payload.walls.map((w, i) => {
    const id = nextId(model, 'wal');
    model.walls.push({
      id,
      uid: uidDe('walls', i, payload.walls.length),
      levelId: levelIds[w.level],
      // CONSERTO NA LEITURA (14/12/2026): rascunho gravado antes do arredondamento do `AddWall` pode trazer ponta
      // fracionada (Importar "pela prancha"). Arredonda aqui — o invariante agora a recusa, e o estudo não abriria.
      a: { x: Math.round(w.a.x), y: Math.round(w.a.y) },
      b: { x: Math.round(w.b.x), y: Math.round(w.b.y) },
      thicknessMm: w.thicknessMm,
      heightMm: w.heightMm,
      // Ausente = `'EIXO'`, e `'EIXO'` não volta ao modelo como campo: assim o
      // modelo relido de um payload antigo é IDÊNTICO ao que o gravou, e o
      // round-trip continua fechando byte a byte.
      ...(w.alinhamento && w.alinhamento !== 'EIXO' ? { alinhamento: w.alinhamento } : {}),
      // Mesma regra do alinhamento: ausente não volta como `false`, volta como
      // nada — é o que mantém o round-trip fechando byte a byte.
      ...(w.cedeSobreposicao ? { cedeSobreposicao: true } : {}),
      ...(w.fase ? { fase: w.fase } : {}),
      ...refDeEtapa(w.etapa),
      ...refDeDemolicao(w.demolidaEm),
      ...(w.arco ? { arco: { centro: { x: w.arco.centro.x, y: w.arco.centro.y }, raioMm: w.arco.raioMm } } : {}),
      ...(w.cortina ? { cortina: { moduloMm: w.cortina.moduloMm, montanteMm: w.cortina.montanteMm, painel: w.cortina.painel } } : {}),
      ...(w.brise ? { brise: { orientacao: w.brise.orientacao, laminaMm: w.brise.laminaMm, passoMm: w.brise.passoMm, afastamentoMm: w.brise.afastamentoMm, lado: w.brise.lado } } : {}),
      ...(w.parametros && Object.keys(w.parametros).length > 0 ? { parametros: { ...w.parametros } } : {}),
      // Idem: ausente (e `[]`, que payload nenhum deveria ter) não volta como
      // lista vazia, volta como nada — parede homogênea, que é o que um payload
      // de antes de 0.11.0 significa.
      ...(w.camadas?.length
        ? {
            camadas: w.camadas.map(camadaDoCanonico),
            ...(w.modelo ? { modelo: w.modelo } : {}),
          }
        : {}),
    });
    return id;
  });

  payload.openings.forEach((o, i) => {
    model.openings.push({
      id: nextId(model, 'opn'),
      uid: uidDe('openings', i, payload.openings.length),
      wallId: wallIds[o.wall],
      kind: o.kind,
      offsetMm: o.offsetMm,
      widthMm: o.widthMm,
      heightMm: o.heightMm,
      sillMm: o.sillMm,
      // `?? true`/`?? false`: payload gravado sob kernel < 0.4.0 não tem os
      // campos. São os mesmos valores que `AddOpening` já usava como padrão
      // antes deles existirem — reabrir um snapshot antigo não pode fazer as
      // portas dele "virarem" sozinhas.
      hingeAtStart: o.hingeAtStart ?? true,
      swingReversed: o.swingReversed ?? false,
      embutida: o.embutida ?? false,
      ...(o.fase ? { fase: o.fase } : {}),
      ...refDeEtapa(o.etapa),
      ...refDeDemolicao(o.demolidaEm),
      ...(o.esquadria
        ? { esquadria: { nome: o.esquadria.nome, itemCode: o.esquadria.itemCode, descricao: o.esquadria.descricao, ...(o.esquadria.materiais ? { materiais: { ...o.esquadria.materiais } as MateriaisDaEsquadria } : {}) } }
        : {}),
      ...(o.emergencia?.length ? { emergencia: [...o.emergencia] } : {}),
      ...(o.vidro ? { vidro: { fatorSolar: o.vidro.fatorSolar ?? null, uWm2K: o.vidro.uWm2K ?? null, protecao: o.vidro.protecao as ProtecaoSolar, fatorSombreamento: o.vidro.fatorSombreamento ?? null } } : {}),
      ...(o.configuracao
        ? {
            configuracao: {
              folhas: o.configuracao.folhas.map((f) => ({ mecanismo: f.mecanismo as MecanismoDeFolha, larguraPct: f.larguraPct, ...(f.pano ? { pano: f.pano as PanoDaFolha } : {}) })),
              ...(o.configuracao.bandeira ? { bandeira: { alturaMm: o.configuracao.bandeira.alturaMm, mecanismo: o.configuracao.bandeira.mecanismo as BandeiraDaEsquadria['mecanismo'], ...(o.configuracao.bandeira.pano ? { pano: o.configuracao.bandeira.pano as PanoDaFolha } : {}) } } : {}),
            },
          }
        : {}),
      ...(o.parametros && Object.keys(o.parametros).length > 0 ? { parametros: { ...o.parametros } } : {}),
    });
  });

  payload.boundaries.forEach((b, i) => {
    model.boundaries.push({
      id: nextId(model, 'bnd'),
      uid: uidDe('boundaries', i, payload.boundaries.length),
      levelId: levelIds[b.level],
      a: { x: b.a.x, y: b.a.y },
      b: { x: b.b.x, y: b.b.y },
      // Payload de antes do terreno existir não tem `kind`. `DIVISA` é o que
      // aquele desenho significava: um limite solto, que divide ambiente e não
      // participa de anel de lote nenhum. Ler como TERRENO inventaria um lote
      // que ninguém desenhou, com área e recuos saindo do nada.
      kind: b.kind ?? 'DIVISA',
      papel: b.papel ?? null,
      // Payload de antes da escritura existir não tem os campos. `null` é
      // "ninguém informou" — e é o que impede o quadro de acusar divergência
      // contra uma medida que nunca foi digitada.
      medidaEscrituraMm: b.medidaEscrituraMm ?? null,
      confrontante: b.confrontante ?? null,
      ...(b.tipoDeLimite != null ? { tipoDeLimite: b.tipoDeLimite } : {}),
      ...(b.confrontanteCns != null ? { confrontanteCns: b.confrontanteCns } : {}),
      ...(b.confrontanteMatricula != null ? { confrontanteMatricula: b.confrontanteMatricula } : {}),
      ...(b.confrontanteDocumento != null ? { confrontanteDocumento: b.confrontanteDocumento } : {}),
      ...(b.restricao ? { restricao: { tipo: b.restricao.tipo, faixaMm: b.restricao.faixaMm } } : {}),
    });
  });

  // `?? []` cobre dois casos que dão no mesmo: payload de antes de 0.9.0, e
  // payload de um desenho sem nenhuma estrutura (onde a chave é omitida de
  // propósito, para não mudar o hash do acervo — ver `projetar`).
  const structures = payload.structures ?? [];
  structures.forEach((s, i) => {
    model.structures.push({
      id: nextId(model, 'str'),
      uid: uidDe('structures', i, structures.length),
      levelId: levelIds[s.level],
      kind: s.kind,
      pontos: s.pontos.map((p) => ({ x: p.x, y: p.y })),
      larguraMm: s.larguraMm,
      profundidadeMm: s.profundidadeMm,
      alturaMm: s.alturaMm,
      baseMm: s.baseMm,
      circular: s.circular,
      ...(s.camadas?.length ? { camadas: s.camadas.map(camadaDoCanonico) } : {}),
      ...(s.modelo ? { modelo: s.modelo } : {}),
      ...(s.itemCode ? { itemCode: s.itemCode } : {}),
      ...(s.descricao ? { descricao: s.descricao } : {}),
      rotacaoDeg: s.rotacaoDeg,
      rotulo: s.rotulo ?? null,
      ...(s.cedeSobreposicao ? { cedeSobreposicao: true } : {}),
      ...(s.fase ? { fase: s.fase } : {}),
      ...refDeEtapa(s.etapa),
      ...refDeDemolicao(s.demolidaEm),
      ...(s.parametros && Object.keys(s.parametros).length > 0 ? { parametros: { ...s.parametros } } : {}),
      ...(s.secaoT ? { secaoT: s.secaoT } : {}),
      ...(s.porAndar?.length ? { porAndar: s.porAndar.map(({ level, ...a }) => ({ levelId: levelIds[level], ...a })) } : {}),
    });
  });

  // `?? []` cobre os dois casos que dão no mesmo, como em `structures`: payload
  // anterior a 0.12.0, e desenho sem cobertura nenhuma (onde a chave é omitida
  // de propósito, para não mudar o hash do acervo).
  const roofs = payload.roofs ?? [];
  roofs.forEach((r, i) => {
    model.roofs.push({
      id: nextId(model, 'agu'),
      uid: uidDe('roofs', i, roofs.length),
      levelId: levelIds[r.level],
      pontos: r.pontos.map((p) => ({ x: p.x, y: p.y })),
      beiralIndex: r.beiralIndex,
      inclinacaoPct: r.inclinacaoPct,
      baseMm: r.baseMm,
      espessuraMm: r.espessuraMm,
      ...(r.camadas?.length ? { camadas: r.camadas.map(camadaDoCanonico) } : {}),
      ...(r.modelo ? { modelo: r.modelo } : {}),
      ...(r.extrusao ? { extrusao: { a: { x: r.extrusao.a.x, y: r.extrusao.a.y }, b: { x: r.extrusao.b.x, y: r.extrusao.b.y } } } : {}),
      ...(r.parametros && Object.keys(r.parametros).length > 0 ? { parametros: { ...r.parametros } } : {}),
    });
  });

  // `?? []` pela razão de `roofs`: payload anterior a 0.13.0, ou desenho sem
  // corte nenhum (onde a chave é omitida de propósito).
  const sections = payload.sections ?? [];
  sections.forEach((c, i) => {
    model.sections.push({
      id: nextId(model, 'cor'),
      uid: uidDe('sections', i, sections.length),
      a: { x: c.a.x, y: c.a.y },
      b: { x: c.b.x, y: c.b.y },
      olharPara: c.olharPara,
      rotulo: c.rotulo,
    });
  });

  const eixos = payload.eixos ?? [];
  eixos.forEach((e, i) => {
    model.eixos.push({
      id: nextId(model, 'eix'),
      uid: uidDe('eixos', i, eixos.length),
      nome: e.nome,
      a: { x: e.a.x, y: e.a.y },
      b: { x: e.b.x, y: e.b.y },
    });
  });

  // Restrições: DEPOIS de paredes, estruturas e eixos, porque referenciam os
  // três por índice. Referência fora da lista é descartada, não erro — payload
  // editado à mão não pode derrubar a leitura do desenho inteiro.
  const restricoesLidas = payload.restricoes ?? [];
  const uidPorIndice = (familia: 'wall' | 'structural' | 'eixo', i: number): string | null =>
    (familia === 'wall' ? model.walls[i] : familia === 'structural' ? model.structures[i] : model.eixos[i])?.uid ?? null;
  restricoesLidas.forEach((r, i) => {
    const alvoUid = uidPorIndice(r.alvo.familia, r.alvo.indice);
    const refUid = r.referencia ? uidPorIndice(r.referencia.familia, r.referencia.indice) : null;
    if (!alvoUid || (r.referencia && !refUid)) return;
    model.restricoes.push({
      id: nextId(model, 'rst'),
      uid: uidDe('restricoes', i, restricoesLidas.length),
      tipo: r.tipo,
      alvo: { familia: r.alvo.familia, uid: alvoUid },
      ...(r.referencia && refUid ? { referencia: { familia: r.referencia.familia, uid: refUid } } : {}),
      ...(r.valorMm !== undefined ? { valorMm: r.valorMm } : {}),
    });
  });

  // `?? []` pela razão de `roofs` e `sections`: payload anterior a 0.14.0, ou
  // desenho sem escada nenhuma (onde a chave é omitida de propósito).
  const stairs = payload.stairs ?? [];
  stairs.forEach((e, i) => {
    model.stairs.push({
      id: nextId(model, 'esc'),
      uid: uidDe('stairs', i, stairs.length),
      levelId: levelIds[e.level],
      tipo: e.tipo,
      pontos: e.pontos.map((p) => ({ x: p.x, y: p.y })),
      larguraMm: e.larguraMm,
      alvoEspelhoMm: e.alvoEspelhoMm,
      rotulo: e.rotulo,
      ...(e.parametros && Object.keys(e.parametros).length > 0 ? { parametros: { ...e.parametros } } : {}),
      ...(e.ate !== undefined && levelIds[e.ate] ? { ateLevelId: levelIds[e.ate] } : {}),
      ...(e.protecao ? { protecao: e.protecao } : {}),
      ...(typeof e.desdeCotaMm === 'number' ? { desdeCotaMm: e.desdeCotaMm } : {}),
      ...(e.veicular === true && e.tipo === 'RAMPA' ? { veicular: true } : {}),
      ...(e.comPatamares === true ? { comPatamares: true as const } : {}),
      ...(typeof e.patamarMm === 'number' ? { patamarMm: e.patamarMm } : {}),
      ...(typeof e.alvoBlondelMm === 'number' ? { alvoBlondelMm: e.alvoBlondelMm } : {}),
      ...(e.modelo ? { modelo: e.modelo } : {}),
      // ⚠️ Relido do JSONB, as chaves vêm na ordem do Postgres (comprimento, bytes): volta à ordem das partes.
      ...comMateriaisRelidos(e.materiais, PARTES_DA_ESCADA, 'a escada', 'BAD_STAIR'),
    });
  });

  const vagas = payload.vagas ?? [];
  vagas.forEach((v, i) => {
    model.vagas.push({
      id: nextId(model, 'vag'),
      uid: uidDe('vagas', i, vagas.length),
      levelId: levelIds[v.level],
      at: { x: v.at.x, y: v.at.y },
      larguraMm: v.larguraMm,
      comprimentoMm: v.comprimentoMm,
      rotacaoGraus: v.rotacaoGraus,
      tipo: v.tipo,
      numero: v.numero,
      ...(v.sugerida ? { sugerida: true } : {}),
      ...(v.modelo ? { modelo: v.modelo } : {}),
      ...(v.parametros && Object.keys(v.parametros).length > 0 ? { parametros: { ...v.parametros } } : {}),
    });
  });

  const componentes = payload.componentes ?? [];
  componentes.forEach((c, i) => {
    model.componentes.push({
      id: nextId(model, 'cmp'),
      uid: uidDe('componentes', i, componentes.length),
      levelId: levelIds[c.level],
      at: { x: c.at.x, y: c.at.y },
      larguraMm: c.larguraMm,
      profundidadeMm: c.profundidadeMm,
      alturaMm: c.alturaMm,
      rotacaoGraus: c.rotacaoGraus,
      ...(c.cotaMm ? { cotaMm: c.cotaMm } : {}),
      tipoId: c.tipoId,
      familia: c.familia,
      rotulo: c.rotulo,
      ...(c.sugerido ? { sugerido: true } : {}),
      ...(c.fase ? { fase: c.fase } : {}),
      ...refDeEtapa(c.etapa),
      ...refDeDemolicao(c.demolidaEm),
      ...(c.parametros && Object.keys(c.parametros).length > 0 ? { parametros: { ...c.parametros } } : {}),
      ...(c.modelo ? { modelo: c.modelo } : {}),
      ...(c.itemCode ? { itemCode: c.itemCode } : {}),
      ...(c.descricao ? { descricao: c.descricao } : {}),
      ...(c.ligaAoPonto ? { ligaAoPonto: c.ligaAoPonto } : {}),
      ...(c.ligaAoPontoEletrico ? { ligaAoPontoEletrico: c.ligaAoPontoEletrico } : {}),
      ...comMateriaisRelidos(c.materiais, PARTES_DO_COMPONENTE[c.tipoId] ?? [], 'o componente', 'BAD_COMPONENT'),
      ...(typeof c.aguaQuente === 'boolean' ? { aguaQuente: c.aguaQuente } : {}),
    });
  });
  // FAMÍLIAS ANINHADAS: o pai por índice, depois de todos existirem (pai fora da lista = filho solto).
  componentes.forEach((c, i) => {
    if (c.pai === undefined || c.pai === i) return;
    const pai = model.componentes[c.pai];
    if (pai) model.componentes[i].paiUid = pai.uid;
  });

  const guardaCorpos = payload.guardaCorpos ?? [];
  guardaCorpos.forEach((g, i) => {
    model.guardaCorpos.push({
      id: nextId(model, 'grc'),
      uid: uidDe('guardaCorpos', i, guardaCorpos.length),
      levelId: levelIds[g.level],
      pontos: g.pontos.map((p) => ({ x: p.x, y: p.y })),
      alturaMm: g.alturaMm,
      tipo: g.tipo,
      material: g.material,
      itemCode: g.itemCode,
      descricao: g.descricao,
      rotulo: g.rotulo,
      ...(g.sugerido ? { sugerido: true } : {}),
      ...(g.espessuraMm !== undefined ? { espessuraMm: g.espessuraMm } : {}),
      ...(g.pecas?.length ? { pecas: normalizarPecasDoGuardaCorpo(g.pecas, `guardaCorpos[${i}]`) } : {}),
      ...(g.modelo ? { modelo: g.modelo } : {}),
      ...(g.parametros && Object.keys(g.parametros).length > 0 ? { parametros: { ...g.parametros } } : {}),
    });
  });

  // SUB-REGIÕES: depois dos pavimentos.
  const subRegioes = payload.subRegioes ?? [];
  subRegioes.forEach((s, i) => {
    if (!levelIds[s.level]) return;
    model.subRegioes.push({
      id: nextId(model, 'sub'),
      uid: uidDe('subRegioes', i, subRegioes.length),
      levelId: levelIds[s.level],
      material: s.material,
      pontos: s.pontos.map((p) => ({ x: p.x, y: p.y })),
      nome: s.nome,
      ...(s.parametros && Object.keys(s.parametros).length > 0 ? { parametros: { ...s.parametros } } : {}),
    });
  });

  // VÉRTICES NOMEADOS DO TERRENO: não dependem de pavimento nem de divisa (âncora é o ponto).
  const verticesPayload = payload.verticesDoTerreno ?? [];
  verticesPayload.forEach((v, i) => {
    model.verticesDoTerreno.push({
      uid: uidDe('verticesDoTerreno', i, verticesPayload.length),
      ponto: { x: v.ponto.x, y: v.ponto.y },
      nome: v.nome,
      ...(v.tipo != null ? { tipo: v.tipo } : {}),
      ...(v.sigmaMm != null ? { sigmaMm: v.sigmaMm } : {}),
      ...(v.metodo != null ? { metodo: v.metodo } : {}),
      ...(v.sigmaEMm != null ? { sigmaEMm: v.sigmaEMm } : {}),
      ...(v.sigmaNMm != null ? { sigmaNMm: v.sigmaNMm } : {}),
      ...(v.sigmaHMm != null ? { sigmaHMm: v.sigmaHMm } : {}),
      ...(v.altitudeM != null ? { altitudeM: v.altitudeM } : {}),
      ...(v.cotaM != null ? { cotaM: v.cotaM } : {}),
    });
  });

  // LOTEAMENTO: quadras primeiro - o lote aponta a quadra por indice.
  const quadrasPayload = payload.quadras ?? [];
  const idsDeQuadra: ObjectId[] = [];
  quadrasPayload.forEach((q, i) => {
    if (!levelIds[q.level]) return;
    const id = nextId(model, 'qdr');
    idsDeQuadra[i] = id;
    model.quadras.push({
      id,
      uid: uidDe('quadras', i, quadrasPayload.length),
      levelId: levelIds[q.level],
      nome: q.nome,
      pontos: q.pontos.map((p) => ({ x: p.x, y: p.y })),
      ...(q.parametros && Object.keys(q.parametros).length > 0 ? { parametros: { ...q.parametros } } : {}),
    });
  });

  const lotesPayload = payload.lotes ?? [];
  lotesPayload.forEach((l, i) => {
    if (!levelIds[l.level]) return;
    // Quadra que nao entrou (pavimento morto) deixa o lote solto, nao o perde.
    const quadraId = l.quadra != null && idsDeQuadra[l.quadra] ? idsDeQuadra[l.quadra] : null;
    model.lotes.push({
      id: nextId(model, 'lot'),
      uid: uidDe('lotes', i, lotesPayload.length),
      levelId: levelIds[l.level],
      quadraId,
      numero: l.numero,
      pontos: l.pontos.map((p) => ({ x: p.x, y: p.y })),
      testadaIndex: l.testadaIndex,
      tipo: l.tipo,
      ...(l.parametros && Object.keys(l.parametros).length > 0 ? { parametros: { ...l.parametros } } : {}),
    });
  });

  const viasPayload = payload.vias ?? [];
  viasPayload.forEach((v, i) => {
    if (!levelIds[v.level]) return;
    model.vias.push({
      id: nextId(model, 'via'),
      uid: uidDe('vias', i, viasPayload.length),
      levelId: levelIds[v.level],
      nome: v.nome,
      eixo: v.eixo.map((p) => ({ x: p.x, y: p.y })),
      larguraMm: v.larguraMm,
      calcadaMm: v.calcadaMm,
      ...(v.parametros && Object.keys(v.parametros).length > 0 ? { parametros: { ...v.parametros } } : {}),
    });
  });

  const areasPayload = payload.areasPublicas ?? [];
  areasPayload.forEach((a, i) => {
    if (!levelIds[a.level]) return;
    model.areasPublicas.push({
      id: nextId(model, 'apb'),
      uid: uidDe('areasPublicas', i, areasPayload.length),
      levelId: levelIds[a.level],
      tipo: a.tipo,
      nome: a.nome,
      pontos: a.pontos.map((p) => ({ x: p.x, y: p.y })),
      ...(a.parametros && Object.keys(a.parametros).length > 0 ? { parametros: { ...a.parametros } } : {}),
    });
  });

  const operacaoPayload = payload.areasDeOperacao ?? [];
  operacaoPayload.forEach((a, i) => {
    if (!levelIds[a.level]) return;
    (model.areasDeOperacao ??= []).push({
      id: nextId(model, 'aop'),
      uid: uidDe('areasDeOperacao', i, operacaoPayload.length),
      levelId: levelIds[a.level],
      pontos: a.pontos.map((p) => ({ x: p.x, y: p.y })),
      ...(a.risco !== undefined ? { risco: a.risco } : {}),
      ...(a.nome !== undefined ? { nome: a.nome } : {}),
      ...(a.parametros && Object.keys(a.parametros).length > 0 ? { parametros: { ...a.parametros } } : {}),
    });
  });

  // BLOCOS DE MASSA (0.90.0): pavimento por índice; o resto vem como está.
  const blocosPayload = payload.blocos ?? [];
  blocosPayload.forEach((b, i) => {
    if (!levelIds[b.level]) return;
    (model.blocos ??= []).push({
      id: nextId(model, 'blc'),
      uid: uidDe('blocos', i, blocosPayload.length),
      levelId: levelIds[b.level],
      nome: b.nome,
      pontos: b.pontos.map((p) => ({ x: p.x, y: p.y })),
      cotaBaseMm: b.cotaBaseMm,
      pavimentos: b.pavimentos,
      peDireitoMm: b.peDireitoMm,
      uso: b.uso,
      ...(b.parametros && Object.keys(b.parametros).length > 0 ? { parametros: { ...b.parametros } } : {}),
    });
  });

  // CÂMERAS (0.99.0): pavimento por índice.
  const camerasPayload = payload.cameras ?? [];
  camerasPayload.forEach((c, i) => {
    if (!levelIds[c.level]) return;
    (model.cameras ??= []).push({
      id: nextId(model, 'cam'),
      uid: uidDe('cameras', i, camerasPayload.length),
      levelId: levelIds[c.level],
      posicao: { x: c.posicao.x, y: c.posicao.y },
      alvo: { x: c.alvo.x, y: c.alvo.y },
      alturaOlhoMm: c.alturaOlhoMm,
      focalMm: c.focalMm,
      nome: c.nome,
    });
  });

  // MUROS (0.104.0): depois dos pavimentos, que referenciam por índice.
  const murosPayload = payload.muros ?? [];
  murosPayload.forEach((m, i) => {
    if (!levelIds[m.level]) return;
    (model.muros ??= []).push({
      id: nextId(model, 'mur'),
      uid: uidDe('muros', i, murosPayload.length),
      levelId: levelIds[m.level],
      tipo: m.tipo,
      pontos: m.pontos.map((p) => ({ x: p.x, y: p.y })),
      alturaMm: m.alturaMm,
      espessuraMm: m.espessuraMm,
      ...(typeof m.alturaDaMuretaMm === 'number' ? { alturaDaMuretaMm: m.alturaDaMuretaMm } : {}),
      ...(Array.isArray(m.cotasDaBaseMm) ? { cotasDaBaseMm: [...m.cotasDaBaseMm] } : {}),
      portoes: (m.portoes ?? []).map((g) => ({ tipo: g.tipo, offsetMm: g.offsetMm, larguraMm: g.larguraMm })),
      rotulo: m.rotulo ?? null,
      ...(m.modelo ? { modelo: m.modelo } : {}),
      ...(m.parametros && Object.keys(m.parametros).length > 0 ? { parametros: { ...m.parametros } } : {}),
    });
  });

  // VISTAS DEPENDENTES: depois dos pavimentos, que referenciam por índice.
  const vistasDependentes = payload.vistasDependentes ?? [];
  vistasDependentes.forEach((v, i) => {
    if (!levelIds[v.level]) return;
    model.vistasDependentes.push({
      id: nextId(model, 'vdp'),
      uid: uidDe('vistasDependentes', i, vistasDependentes.length),
      levelId: levelIds[v.level],
      nome: v.nome,
      recorte: { minX: v.recorte.minX, minY: v.recorte.minY, maxX: v.recorte.maxX, maxY: v.recorte.maxY },
      denominador: v.denominador,
    });
  });

  // ANOTAÇÕES: depois de pavimentos e cortes, que elas referenciam por índice.
  // Corte por índice fora da lista = anotação descartada (não erro), como as unidades.
  const anotacoes = payload.anotacoes ?? [];
  anotacoes.forEach((a, i) => {
    let vista: VistaDaAnotacao | null = null;
    if (a.vista.tipo === 'PLANTA') vista = levelIds[a.vista.level] ? { tipo: 'PLANTA', levelId: levelIds[a.vista.level] } : null;
    else if (a.vista.tipo === 'CORTE') vista = model.sections[a.vista.corte] ? { tipo: 'CORTE', corteId: model.sections[a.vista.corte].id } : null;
    else vista = { tipo: 'ELEVACAO', direcao: a.vista.direcao };
    if (!vista) return;
    model.anotacoes.push({
      id: nextId(model, 'ant'),
      uid: uidDe('anotacoes', i, anotacoes.length),
      vista,
      tipo: a.tipo,
      pontos: a.pontos.map((p) => ({ x: p.x, y: p.y })),
      texto: a.texto,
      alturaMm: a.alturaMm,
      traco: a.traco,
      hachura: a.hachura,
      rotacaoGraus: a.rotacaoGraus,
      cor: a.cor,
      ...(a.revisao ? { revisao: { numero: a.revisao.numero, data: a.revisao.data } } : {}),
      // F7 (0.97.0)
      ...(a.material ? { material: { padrao: a.material.padrao as PadraoDeMaterial, escalaPct: a.material.escalaPct, rotacaoGraus: a.material.rotacaoGraus } } : {}),
      ...(a.fundo ? { fundo: a.fundo } : {}),
      ...(a.tracejadoMm ? { tracejadoMm: [a.tracejadoMm[0], a.tracejadoMm[1]] as [number, number] } : {}),
      ...(a.plano ? { plano: a.plano as PlanoDaAnotacao } : {}),
      ...(a.ordem !== undefined && a.ordem !== null ? { ordem: a.ordem } : {}),
      ...(a.parametros && Object.keys(a.parametros).length > 0 ? { parametros: { ...a.parametros } } : {}),
    });
  });

  const nucleos = payload.nucleos ?? [];
  nucleos.forEach((n, i) => {
    model.nucleos.push({
      id: nextId(model, 'nuc'),
      uid: uidDe('nucleos', i, nucleos.length),
      levelId: levelIds[n.level],
      ...(n.ate !== undefined && levelIds[n.ate] ? { ateLevelId: levelIds[n.ate] } : {}),
      tipo: n.tipo,
      ring: n.ring.map((p) => ({ x: p.x, y: p.y })),
      rotulo: n.rotulo,
      ...(n.disciplina ? { disciplina: n.disciplina } : {}),
      ...(n.pocoMm !== undefined ? { pocoMm: n.pocoMm } : {}),
      ...(n.casaDeMaquinasMm !== undefined ? { casaDeMaquinasMm: n.casaDeMaquinasMm } : {}),
      ...(n.capacidade !== undefined ? { capacidade: n.capacidade } : {}),
      ...(n.parametros && Object.keys(n.parametros).length > 0 ? { parametros: { ...n.parametros } } : {}),
    });
  });

  // Quadros ANTES dos circuitos, e circuitos antes dos terminais: cada um
  // referencia o anterior por índice, e ler fora de ordem deixaria a referência
  // apontando para um array ainda vazio.
  const quadros = payload.quadros ?? [];
  const idsDeQuadro: string[] = [];
  quadros.forEach((q, i) => {
    const id = nextId(model, 'qdr');
    idsDeQuadro.push(id);
    model.quadros.push({
      id,
      uid: uidDe('quadros', i, quadros.length),
      levelId: levelIds[q.level],
      nome: q.nome,
      at: { x: q.at.x, y: q.at.y },
      cotaMm: q.cotaMm,
      // `?? null` na volta: ausente e nulo são a mesma coisa — "use o padrão".
      larguraMm: q.larguraMm ?? null,
      alturaMm: q.alturaMm ?? null,
      profundidadeMm: q.profundidadeMm ?? null,
      rotacaoGraus: q.rotacaoGraus ?? null,
      ligacao: (q.ligacao as LigacaoDoCircuito | undefined) ?? null,
      tensaoV: q.tensaoV ?? null,
      alimentadorM: q.alimentadorM ?? null,
      icnKa: q.icnKa ?? null,
      tipo: (q.tipo as 'QD' | 'QGBT' | 'MEDICAO' | undefined) ?? null,
      dps: q.dps ? { classe: q.dps.classe as 'I' | 'II' | 'III', upKv: q.dps.upKv ?? null, inKa: q.dps.inKa ?? null, disjuntorDesconexaoA: q.dps.disjuntorDesconexaoA ?? null } : null,
      ...(q.parametros && Object.keys(q.parametros).length > 0 ? { parametros: { ...q.parametros } } : {}),
    });
  });
  // E4.1: o pai por índice — segundo passo, quando todos os quadros já existem.
  quadros.forEach((q, i) => {
    if (q.pai == null) return;
    const filho = model.quadros.find((x) => x.id === idsDeQuadro[i]);
    const paiId = idsDeQuadro[q.pai];
    if (filho && paiId && paiId !== filho.id) filho.quadroPaiId = paiId;
  });

  const circuitos = payload.circuitos ?? [];
  const idsDeCircuito: string[] = [];
  circuitos.forEach((c, i) => {
    const id = nextId(model, 'cir');
    idsDeCircuito.push(id);
    model.circuitos.push({
      id,
      uid: uidDe('circuitos', i, circuitos.length),
      quadroId: idsDeQuadro[c.quadro],
      nome: c.nome,
      tipo: c.tipo,
      tensaoV: c.tensaoV,
      disjuntorA: c.disjuntorA,
      secaoMm2: c.secaoMm2,
      secaoNeutroMm2: c.secaoNeutroMm2 ?? null,
      secaoPeMm2: c.secaoPeMm2 ?? null,
      ligacao: (c.ligacao as LigacaoDoCircuito | undefined) ?? null,
      protecaoDR: c.protecaoDR ?? null,
      fase: (c.fase as FaseDoCircuito | undefined) ?? null,
      curva: (c.curva as 'B' | 'C' | 'D' | undefined) ?? null,
      reserva: c.reserva ?? null,
    });
  });

  // DRs (0.73.0): DEPOIS dos circuitos — citam circuito por índice.
  for (const d of payload.drs ?? []) {
    const q = model.quadros.find((x) => x.id === idsDeQuadro[d.quadro]);
    if (!q) continue;
    q.drs = [
      ...(q.drs ?? []),
      {
        id: nextId(model, 'dif'),
        inA: d.inA ?? null,
        idnMa: d.idnMa as 10 | 30 | 100 | 300 | 500,
        polos: (d.polos as 2 | 4 | null | undefined) ?? null,
        geral: d.geral,
        circuitoIds: d.circuitos.map((i) => idsDeCircuito[i]).filter((x): x is string => !!x),
      },
    ];
  }

  // ⚠️ Os TRECHOS vêm DEPOIS dos circuitos, e a ordem é obrigatória: desde
  // 09/09/2026 o trecho referencia o circuito por índice, e lê-lo antes deixaria
  // a referência apontando para um array ainda vazio. É a mesma armadilha que já
  // derrubou a projeção do terminal — ali como TDZ, aqui como lista vazia, que é
  // pior porque não estoura: o desenho volta com todos os trechos sem circuito.
  const trechos = payload.trechos ?? [];
  trechos.forEach((t, i) => {
    model.trechos.push({
      id: nextId(model, 'trc'),
      uid: uidDe('trechos', i, trechos.length),
      levelId: levelIds[t.level],
      disciplina: t.disciplina as DisciplinaDeRede,
      a: { x: t.a.x, y: t.a.y },
      b: { x: t.b.x, y: t.b.y },
      cotaAMm: t.cotaAMm,
      cotaBMm: t.cotaBMm,
      bitolaMm: t.bitolaMm,
      itemCode: t.itemCode,
      rotulo: t.rotulo,
      // `circuitos` (0.31) ou o `circuito` escalar antigo como lista de um.
      circuitoIds:
        t.circuitos && t.circuitos.length > 0
          ? t.circuitos.map((k) => idsDeCircuito[k])
          : t.circuito != null
            ? [idsDeCircuito[t.circuito]]
            : null,
      condutores: t.condutores ?? null,
      material: (t.material as MaterialDeTubo | undefined) ?? null,
      ...(t.secaoCalha ? { secaoCalha: t.secaoCalha as SecaoDeCalha, alturaCalhaMm: t.alturaCalhaMm ?? null } : {}),
      ...(t.bitolaSuccaoMm != null ? { bitolaSuccaoMm: t.bitolaSuccaoMm } : {}),
      ...(t.isolamentoMm != null ? { isolamentoMm: t.isolamentoMm } : {}),
      ...(t.alturaDutoMm != null ? { alturaDutoMm: t.alturaDutoMm } : {}),
      sugerido: t.sugerido ? true : null,
      ...(t.parametros && Object.keys(t.parametros).length > 0 ? { parametros: { ...t.parametros } } : {}),
    });
  });


  const terminais = payload.terminais ?? [];
  terminais.forEach((t, i) => {
    model.terminais.push({
      id: nextId(model, 'trm'),
      uid: uidDe('terminais', i, terminais.length),
      levelId: levelIds[t.level],
      disciplina: t.disciplina as DisciplinaDeRede,
      tipo: t.tipo,
      at: { x: t.at.x, y: t.at.y },
      cotaMm: t.cotaMm,
      itemCode: t.itemCode,
      rotulo: t.rotulo,
      // Ausente e `null` são a mesma coisa na volta — ver a projeção.
      circuitoId: t.circuito != null ? idsDeCircuito[t.circuito] : null,
      quadroId: t.quadro != null ? (idsDeQuadro[t.quadro] ?? null) : null,
      potenciaW: t.potenciaW ?? null,
      tipoEletrico: (t.tipoEletrico as TipoDePontoEletrico) ?? null,
      comando: t.comando ?? null,
      comandoGlobal: t.comandoGlobal ? true : null,
      sugerida: t.sugerida ? true : null,
      interruptor: (t.interruptor as TipoDeInterruptor | undefined) ?? null,
      tipoHidraulico: (t.tipoHidraulico as TipoDePontoHidraulico | undefined) ?? null,
      volumeL: t.volumeL ?? null,
      papelReservatorio: (t.papelReservatorio as PapelDoReservatorio | undefined) ?? null,
      formaReservatorio: (t.formaReservatorio as FormaDoReservatorio | undefined) ?? null,
      fatorK: t.fatorK ?? null,
      posicaoSprinkler: (t.posicaoSprinkler as PosicaoDoSprinkler | undefined) ?? null,
      agenteExtintor: (t.agenteExtintor as AgenteExtintor | undefined) ?? null,
      cargaExtintorKg: t.cargaExtintorKg ?? null,
      capacidadeExtintora: t.capacidadeExtintora ?? null,
      codigoPlaca: t.codigoPlaca ?? null,
      autonomiaMin: t.autonomiaMin ?? null,
      capacidadeBtuH: t.capacidadeBtuH ?? null,
      vazaoM3h: t.vazaoM3h ?? null,
      volumeRtiL: t.volumeRtiL ?? null,
      curvaBomba: t.curvaBomba ? t.curvaBomba.map(([q, h]) => ({ vazaoLmin: q, alturaMm: h })) : null,
      npshrMm: t.npshrMm ?? null,
      larguraMm: t.larguraMm ?? null,
      alturaMm: t.alturaMm ?? null,
      profundidadeMm: t.profundidadeMm ?? null,
      rotacaoGraus: t.rotacaoGraus ?? null,
      ...(t.parametros && Object.keys(t.parametros).length > 0 ? { parametros: { ...t.parametros } } : {}),
    });
  });

  // `?? []` porque payload gravado antes das etiquetas existirem não tem o campo.
  // Snapshot é imutável: os antigos vão continuar sem ele para sempre, e quebrar
  // ao reabrir uma versão publicada seria perder o acervo por uma vírgula.
  const labels = payload.labels ?? [];
  labels.forEach((l, i) => {
    model.labels.push({
      id: nextId(model, 'lbl'),
      uid: uidDe('labels', i, labels.length),
      levelId: levelIds[l.level],
      at: { x: l.at.x, y: l.at.y },
      name: l.name,
      tipoDeAmbiente: (l.tipoDeAmbiente as TipoDeAmbiente) ?? null,
      ...(l.uso ? { uso: l.uso as UsoDoAmbiente } : {}),
      ...(l.usoDoCatalogo ? { usoDoCatalogo: l.usoDoCatalogo } : {}),
      ...(l.departamento ? { departamento: l.departamento } : {}),
      ...(l.nbr12721 ? { nbr12721: nbr12721DoCanonico(l.nbr12721) } : {}),
      ...(l.semPiso === true ? { semPiso: true as const } : {}),
      ...(l.paredesInteiras === true ? { paredesInteiras: true as const } : {}),
      ...(l.acabamentos
        ? {
            acabamentos: {
              ...(l.acabamentos.piso ? { piso: l.acabamentos.piso.map(camadaDoCanonico) } : {}),
              ...(l.acabamentos.forro ? { forro: { camadas: l.acabamentos.forro.camadas.map(camadaDoCanonico), rebaixoMm: l.acabamentos.forro.rebaixoMm } } : {}),
              ...(l.acabamentos.rodape !== undefined ? { rodape: l.acabamentos.rodape === null ? null : { alturaMm: l.acabamentos.rodape.alturaMm, itemCode: l.acabamentos.rodape.itemCode, descricao: l.acabamentos.rodape.descricao } } : {}),
              ...(l.acabamentos.modeloDoPiso ? { modeloDoPiso: l.acabamentos.modeloDoPiso } : {}),
              ...(l.acabamentos.modeloDoForro ? { modeloDoForro: l.acabamentos.modeloDoForro } : {}),
              ...(l.acabamentos.parede
                ? {
                    parede: {
                      camadas: l.acabamentos.parede.camadas.map(camadaDoCanonico),
                      baseMm: l.acabamentos.parede.baseMm,
                      topoMm: l.acabamentos.parede.topoMm ?? null,
                      ...(l.acabamentos.parede.modelo ? { modelo: l.acabamentos.parede.modelo } : {}),
                    },
                  }
                : {}),
            },
          }
        : {}),
    });
  });

  // TRECHOS DE RODAPÉ: depois dos pavimentos e das etiquetas (a origem é índice em `labels`).
  const rodapes = payload.rodapes ?? [];
  rodapes.forEach((r, i) => {
    if (!levelIds[r.level]) return;
    const etiqueta = r.etiqueta !== undefined ? model.labels[r.etiqueta] : undefined;
    model.rodapes.push({
      id: nextId(model, 'rod'),
      uid: uidDe('rodapes', i, rodapes.length),
      levelId: levelIds[r.level],
      pontos: r.pontos.map((p) => ({ x: p.x, y: p.y })),
      alturaMm: r.alturaMm,
      itemCode: r.itemCode,
      descricao: r.descricao,
      ...(r.sugerido ? { sugerido: true } : {}),
      ...(etiqueta ? { spaceUid: etiqueta.uid } : {}),
      ...(r.parametros && Object.keys(r.parametros).length > 0 ? { parametros: { ...r.parametros } } : {}),
    });
  });

  // TRECHOS DE REVESTIMENTO (0.125.0): mesma ordem e regra dos de rodapé.
  const revestimentosLidos = payload.revestimentos ?? [];
  revestimentosLidos.forEach((r, i) => {
    if (!levelIds[r.level]) return;
    const etiqueta = r.etiqueta !== undefined ? model.labels[r.etiqueta] : undefined;
    model.revestimentos!.push({
      id: nextId(model, 'rev'),
      uid: uidDe('revestimentos', i, revestimentosLidos.length),
      levelId: levelIds[r.level],
      pontos: r.pontos.map((p) => ({ x: p.x, y: p.y })),
      baseMm: r.baseMm,
      topoMm: r.topoMm ?? null,
      camadas: r.camadas.map(camadaDoCanonico),
      ...(r.modelo ? { modelo: r.modelo } : {}),
      ...(r.sugerido ? { sugerido: true } : {}),
      ...(etiqueta ? { spaceUid: etiqueta.uid } : {}),
      ...(r.parametros && Object.keys(r.parametros).length > 0 ? { parametros: { ...r.parametros } } : {}),
    });
  });

  // Unidades: DEPOIS das etiquetas, que referenciam por índice. Índice fora da
  // lista é descartado, não erro.
  // AMBIENTES DECLARADOS (0.100.0): antes das unidades (o acessório os cita por
  // índice); a unidade dona é ligada depois de as unidades existirem.
  const declaradosLidos = payload.ambientesDeclarados ?? [];
  const idsDeDeclarado: (ObjectId | null)[] = declaradosLidos.map((a, i) => {
    if (!levelIds[a.level]) return null;
    const id = nextId(model, 'dcl');
    const c = nbr12721DoCanonico(a.nbr12721);
    model.ambientesDeclarados.push({
      id,
      uid: uidDe('ambientesDeclarados', i, declaradosLidos.length),
      levelId: levelIds[a.level],
      nome: a.nome,
      areaMm2: a.areaMm2,
      ...(c ? { nbr12721: c } : {}),
    });
    return id;
  });
  const unidadesLidas = payload.unidades ?? [];
  unidadesLidas.forEach((u, i) => {
    const acessorios = (u.acessorios ?? [])
      .map((a) => {
        const r = a as Partial<Record<'vaga' | 'etiqueta' | 'declarado' | 'pavimento', number>> & { privativa?: boolean; coeficiente?: boolean };
        const uid =
          r.vaga !== undefined ? model.vagas[r.vaga]?.uid
          : r.etiqueta !== undefined ? model.labels[r.etiqueta]?.uid
          : r.declarado !== undefined ? model.ambientesDeclarados.find((x) => x.id === idsDeDeclarado[r.declarado!])?.uid
          : undefined;
        const andar = r.pavimento !== undefined ? model.levels.find((l) => l.id === levelIds[r.pavimento!]) : undefined;
        return uid ? { uid, afetaPrivativa: r.privativa !== false, afetaCoeficiente: r.coeficiente !== false, ...(andar ? { levelUid: andar.uid } : {}) } : null;
      })
      .filter((x): x is AcessorioDaUnidade => x !== null);
    model.unidades.push({
      id: nextId(model, 'und'),
      uid: uidDe('unidades', i, unidadesLidas.length),
      numero: u.numero,
      tipologia: u.tipologia ?? null,
      pcd: u.pcd,
      etiquetaUids: u.etiquetas.map((k) => model.labels[k]?.uid).filter((x): x is string => typeof x === 'string'),
      ...(acessorios.length ? { acessorios } : {}),
    });
  });
  declaradosLidos.forEach((a, i) => {
    if (a.unidade == null || !idsDeDeclarado[i]) return;
    const alvo = model.ambientesDeclarados.find((x) => x.id === idsDeDeclarado[i]);
    const u = model.unidades[a.unidade];
    if (alvo && u) alvo.unidadeUid = u.uid;
  });

  // E4.4: unidade do quadro e do medidor — depois de existirem as unidades.
  quadros.forEach((q, i) => {
    if (q.unidade == null) return;
    const alvo = model.quadros.find((x) => x.id === idsDeQuadro[i]);
    const u = model.unidades[q.unidade];
    if (alvo && u) alvo.unidadeId = u.id;
  });
  (payload.terminais ?? []).forEach((t, i) => {
    if (t.unidade == null) return;
    const alvo = model.terminais[i];
    const u = model.unidades[t.unidade];
    if (alvo && u) alvo.unidadeId = u.id;
    if (alvo && u && t.nivelDaUnidade != null && levelIds[t.nivelDaUnidade]) alvo.unidadeLevelId = levelIds[t.nivelDaUnidade];
  });
  // Incêndio E4.1: a principal da jockey, por índice — depois de existirem todos os terminais.
  (payload.terminais ?? []).forEach((t, i) => {
    if (t.principal == null) return;
    const alvo = model.terminais[i];
    const p = model.terminais[t.principal];
    if (alvo && p && p.id !== alvo.id) alvo.bombaPrincipalId = p.id;
  });
  // Incêndio E7.4: a central do laço, por índice — idem.
  (payload.terminais ?? []).forEach((t, i) => {
    if (t.central == null) return;
    const d = model.terminais[i];
    const c = model.terminais[t.central];
    if (d && c && c.id !== d.id) d.centralAlarmeId = c.id;
  });
  // Climatização E3.1: a condensadora da evaporadora, por índice — idem.
  (payload.terminais ?? []).forEach((t, i) => {
    if (t.condensadora == null) return;
    const e = model.terminais[i];
    const c = model.terminais[t.condensadora];
    if (e && c && c.id !== e.id) e.condensadoraId = c.id;
  });
  // Incêndio E7.2: o equipamento da placa, por índice — idem.
  (payload.terminais ?? []).forEach((t, i) => {
    if (t.alvo == null) return;
    const placa = model.terminais[i];
    const e = model.terminais[t.alvo];
    if (placa && e && e.id !== placa.id) placa.alvoId = e.id;
  });

  // Grupos: DEPOIS de paredes, estruturas e etiquetas (origem por índice). As
  // cópias já estão materializadas no payload como peças normais; a próxima
  // sincronização as reencontra pelo uid da instância.
  const gruposLidos = payload.grupos ?? [];
  let k = 0;
  const totalDeInstancias = gruposLidos.reduce((s, g) => s + g.instancias.length, 0);
  gruposLidos.forEach((g, i) => {
    const uidsDe = (idx: number[], lista: { uid: string }[]) => idx.map((j) => lista[j]?.uid).filter((x): x is string => typeof x === 'string');
    model.grupos.push({
      id: nextId(model, 'grp'),
      uid: uidDe('grupos', i, gruposLidos.length),
      nome: g.nome,
      levelId: levelIds[g.level],
      pivo: { x: g.pivo.x, y: g.pivo.y },
      origem: { walls: uidsDe(g.origem.walls, model.walls), structures: uidsDe(g.origem.structures, model.structures), labels: uidsDe(g.origem.labels, model.labels) },
      instancias: g.instancias.map((inst) => ({
        uid: uidDe('instanciasDeGrupo', k++, totalDeInstancias),
        levelId: levelIds[inst.level],
        translacao: { x: inst.translacao.x, y: inst.translacao.y },
        rotacaoGraus: inst.rotacaoGraus as RotacaoDoGrupo,
        espelho: inst.espelho as EspelhoDoGrupo,
      })),
    });
  });

  // REGISTROS DO LANÇAMENTO (0.105.0): depois de pavimentos e quadros, que o alvo referencia por índice. A MESMA
  // validação do comando (`ehMotorDeLancamento`, `problemaDasEscolhas`), mas aqui o inválido é DESCARTADO em vez de
  // recusado: payload adulterado não pode impedir a planta de abrir, e sem registro o motor só não sabe com que se
  // lançou (fica a regra A, o botão de relançar). Índice que não existe descarta; (motor, alvo) repetido fica o primeiro.
  for (const r of Array.isArray(payload.registrosDeLancamento) ? payload.registrosDeLancamento : []) {
    if (!r || !ehMotorDeLancamento(r.motor) || problemaDasEscolhas(r.escolhas) !== null) continue;
    let alvoId: string | null = null;
    if (typeof r.quadro === 'number') {
      if (!idsDeQuadro[r.quadro]) continue;
      alvoId = idsDeQuadro[r.quadro];
    } else if (typeof r.level === 'number') {
      if (!levelIds[r.level]) continue;
      alvoId = levelIds[r.level];
    }
    if ((model.registrosDeLancamento ?? []).some((x) => x.motor === r.motor && x.alvoId === alvoId)) continue;
    const escolhas: Record<string, ValorDeEscolha> = {};
    for (const [k, v] of Object.entries(r.escolhas)) if (v !== undefined) escolhas[k] = v;
    (model.registrosDeLancamento ??= []).push({ motor: r.motor, alvoId, escolhas });
  }

  // `spaces` é derivado: recalculado pelo arranjo planar, nunca lido do payload.
  // O payload guarda os ambientes para consulta e auditoria do snapshot, não para
  // realimentar o kernel — se voltassem por aqui, uma divergência entre o gravado e
  // o recalculável passaria despercebida. O mesmo vale para `identity.spaces`:
  // o `labelUid` de cada ambiente volta a ser derivado da etiqueta.
  return recomputeSpaces(model);
}
