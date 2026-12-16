/**
 * EDITOR DE MODELO DE COMPOSIÇÃO — parede, piso, forro, revestimento, estrutura e cobertura (13/12/2026,
 * `docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md`).
 *
 * Pedido: "Preciso criar modelos de paredes, por exemplo, primeira camada blocos cerâmico de 14x29x39, segunda camada,
 * chapisco espessura x, terceira camada e assim por diante … todo o material que se aplica na planta inteligente tem
 * que ser totalmente editável, assim como revit".
 *
 * A casca comum (`EditorDeModeloComVariacoes`) com:
 *   - o COMUM: os campos da família (função e marca da parede; rodapé do piso; rebaixo do forro; altura do revestimento;
 *     tipo, seção e material da estrutura; inclinação da cobertura) e a TABELA DE CAMADAS na ordem da família — cada
 *     linha com função, material da biblioteca (a espessura vem do material), espessura e hachura ("do material" ou
 *     própria); subir, descer, excluir e a soma;
 *   - as VARIAÇÕES: cada uma troca a espessura da camada marcada como "varia" (o bloco 9/14/19 na mesma família);
 *   - a PRÉVIA: o corte da composição em SVG com a cor e a hachura do MATERIAL (`aparenciaDaCamada`, a mesma da planta,
 *     do PDF e do 3D) e a cota de cada camada; na parede e no revestimento, um 3D pequeno de um trecho de parede;
 *   - o RESUMO: espessura, U, kg/m², R$/m² e os avisos de orçamento.
 * C3 de `docs/planos/2026-12-16-materiais-em-composicoes.md` (16/12/2026): cada camada escolhe a COMPOSIÇÃO de orçamento
 * (só composição/serviço do catálogo) e em que a Planta a mede (m², m³ ou m) — guardadas no modelo, não na peça.
 * O Gravar desligado diz o motivo; ao gravar, a tela pergunta se atualiza as peças do desenho.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Search, Trash2, X } from 'lucide-react';
import DatabasePickerModal from '../DatabasePickerModal';
import EditorDeModeloComVariacoes from './EditorDeModeloComVariacoes';
import CampoDeHachura, { camadaComHachura } from './CampoDeHachura';
import SeletorDeMaterial from './SeletorDeMaterial';
import Previa3dDoDesenho from './Previa3dDoDesenho';
import { ROTULO_DA_FUNCAO_DE_CAMADA } from './EditorDeCamadas';
import {
  FUNCOES_DE_CAMADA,
  applyBatch,
  applyCommand,
  emptyModel,
  nomeDoTipoEstrutural,
  point,
  type BlueprintModel,
  type CamadaParede,
  type FuncaoCamada,
  type StructuralKind,
} from '../../utils/blueprintKernel';
import { aparenciaDaCamada } from '../../utils/blueprintAparenciaDaParte';
import { linhasDoPadrao } from '../../utils/blueprintPadroes';
import { camadaDoMaterial, indicePorCodigo, type Material } from '../../utils/blueprintMateriais';
import { resolverUnidadeDaMedida } from '../../utils/blueprintBudget';
import { equivalenciaUnidadesService } from '../../services/equivalenciaUnidadesService';
import type { EquivalenciasPorItem } from '../../utils/equivalenciaUnidades';
import type { TipoDoCatalogo } from '../../utils/blueprintCatalogoDeTipos';
import { FUNCOES_DA_PAREDE, ROTULO_DA_FUNCAO_DA_PAREDE, type ComposicaoDaCamada, type FuncaoDaParede, type MedirCamadaEm, type PropriedadesDoTipo } from '../../utils/blueprintTipos';
import {
  DADOS_DA_FAMILIA_DE_COMPOSICAO,
  MEDIDAS_DA_CAMADA,
  ROTULO_DA_MEDIDA_DA_CAMADA,
  camadasDaVariacao,
  composicoesDoModelo,
  medidaDaUnidade,
  unidadeDiferenteDaComposicao,
  propriedadesDasVariacoesDeComposicao,
  resumoDaComposicao,
  validarGrupoDeComposicao,
  type ComumDaComposicao,
  type FamiliaDeComposicao,
  type GravacaoDeComposicao,
} from '../../utils/blueprintModelosDeComposicao';

interface Props {
  familia: FamiliaDeComposicao;
  tipos: readonly TipoDoCatalogo[];
  /** O modelo clicado; null = novo. `copiaDe` = novo a partir de outro (as camadas dele, sem id nem grupo). */
  inicial: TipoDoCatalogo | null;
  copiaDe?: PropriedadesDoTipo | null;
  usos: (nome: string) => number;
  materiais: readonly Material[];
  onGravar: (g: GravacaoDeComposicao) => Promise<void>;
  onFechar: () => void;
}

interface Linha {
  id: string | null;
  nome: string;
  espessura: string;
  /** O nome segue o modelo e a espessura até a pessoa digitar o dela. */
  automatico: boolean;
}

const campo = 'h-9 w-full rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800 enabled:hover:border-gray-400';
const campoCurto = 'h-9 w-20 rounded-[6px] border border-gray-300 bg-white px-2 text-right text-sm tabular-nums text-slate-800 enabled:hover:border-gray-400';
const rotulo = 'mb-1 block text-sm text-slate-700';
const KINDS: readonly StructuralKind[] = ['LAJE', 'PILAR', 'VIGA', 'ESTACA', 'BLOCO_COROAMENTO', 'VIGA_FUNDACAO'];
const numero = (t: string) => (t.trim() === '' ? NaN : Number(t.replace(',', '.')));
const fmt = (v: number, casas = 2) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

/** O comum de um modelo gravado (ou de um padrão para copiar). */
function comumDe(familia: FamiliaDeComposicao, p: PropriedadesDoTipo | null | undefined): ComumDaComposicao {
  const base: ComumDaComposicao = { camadas: [], camadaQueVaria: null };
  if (!p || p.familia !== familia) {
    if (familia === 'PAREDE') return { ...base, funcaoDaParede: 'INTERNA' };
    if (familia === 'FORRO') return { ...base, rebaixoMm: 0 };
    if (familia === 'REVESTIMENTO') return { ...base, alturaMm: null };
    if (familia === 'TELHADO') return { ...base, inclinacaoPct: 30, baseMm: 0 };
    if (familia === 'ESTRUTURA') return { ...base, kind: 'LAJE', larguraMm: 0, profundidadeMm: 0, alturaDaPecaMm: 120, baseMm: 0 };
    return base;
  }
  const camadas = 'camadas' in p && p.camadas ? p.camadas.map((c) => ({ ...c })) : [];
  const comum = comumDasCamadasDe(p, camadas);
  return { ...comum, composicoes: composicoesDoModelo(p, comum.camadas.length) };
}

function comumDasCamadasDe(p: PropriedadesDoTipo, camadas: CamadaParede[]): ComumDaComposicao {
  const base: ComumDaComposicao = { camadas: [], camadaQueVaria: null };
  switch (p.familia) {
    case 'PAREDE':
      return { camadas, camadaQueVaria: p.camadaQueVaria ?? null, funcaoDaParede: p.funcaoDaParede, marca: p.marca ?? '' };
    case 'PISO':
      return { camadas, camadaQueVaria: null, ...(p.rodape !== undefined ? { rodape: p.rodape } : {}) };
    case 'FORRO':
      return { camadas, camadaQueVaria: null, rebaixoMm: p.rebaixoMm };
    case 'REVESTIMENTO':
      return { camadas, camadaQueVaria: null, alturaMm: p.alturaMm };
    case 'TELHADO':
      return { camadas, camadaQueVaria: null, inclinacaoPct: p.inclinacaoPct, baseMm: p.baseMm };
    case 'ESTRUTURA':
      return { camadas, camadaQueVaria: null, kind: p.kind, larguraMm: p.larguraMm, profundidadeMm: p.profundidadeMm, alturaDaPecaMm: p.alturaMm, baseMm: p.baseMm, circular: p.circular, itemCode: p.itemCode ?? '', descricao: p.descricao ?? '' };
    default:
      return base;
  }
}

function nomeAutomatico(grupo: string, comum: ComumDaComposicao, espessura: string, i: number): string {
  const g = grupo.trim();
  if (!g) return '';
  const mm = numero(espessura);
  if (comum.camadaQueVaria !== null && Number.isFinite(mm)) return `${g} · ${fmt(mm / 10, mm % 10 === 0 ? 0 : 1)}`;
  return i === 0 ? g : `${g} · ${i + 1}`;
}

/** O desenho sintético da prévia 3D: um trecho de parede de 2 m com as camadas (externa à esquerda de a → b). */
function modeloDaPrevia(camadas: CamadaParede[]): BlueprintModel | null {
  if (camadas.length === 0 || camadas.some((c) => !(Number.isInteger(c.espessuraMm) && c.espessuraMm > 0))) return null;
  try {
    const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Prévia', elevationMm: 0, defaultHeightMm: 2800 }).model;
    return applyBatch(m, [{ type: 'AddWall', levelId: m.levels[0].id, a: point(0, 0), b: point(2000, 0), thicknessMm: 100, heightMm: 2800, camadas }]).model;
  } catch {
    return null;
  }
}

/** O CORTE DA COMPOSIÇÃO: faixas na escala, com a cor e a hachura do material e a cota de cada camada. */
export function CorteDaComposicao({ camadas, porCodigo, vertical }: { camadas: readonly CamadaParede[]; porCodigo: ReadonlyMap<string, Material>; vertical: boolean }) {
  // Campo em digitação (vazio = NaN) conta zero: o corte nunca quebra a tela enquanto se edita.
  const esp = (c: CamadaParede) => (Number.isFinite(c.espessuraMm) ? Math.max(0, c.espessuraMm) : 0);
  const total = camadas.reduce((s, c) => s + esp(c), 0);
  if (total <= 0) return <p className="rounded-[6px] border border-gray-200 bg-slate-50 p-3 text-sm text-slate-600">Sem camadas para desenhar.</p>;
  // Faixa com no mínimo 6 px para a camada fina (pintura) aparecer; a cota diz o valor real.
  const W = 240;
  const COMPRIMENTO = 120;
  const larguras = camadas.map((c) => Math.max(6, (esp(c) / total) * W));
  const soma = larguras.reduce((s, l) => s + l, 0);
  const escala = W / soma;
  // Bordas em pixel INTEIRO (arredondando o acumulado): o anel da hachura passa por `point()`, que só aceita inteiro.
  let pos = 0;
  const faixas = camadas.map((c, i) => {
    const ini = Math.round(pos);
    pos += larguras[i] * escala;
    return { c, i, ini, l: Math.max(1, Math.round(pos) - ini), ap: aparenciaDaCamada(c, porCodigo) };
  });
  const largura = vertical ? COMPRIMENTO + 90 : W;
  const altura = vertical ? W : COMPRIMENTO + 90;
  return (
    <svg viewBox={`0 0 ${largura} ${altura}`} className="w-full rounded-[6px] border border-gray-200 bg-white" role="img" aria-label="Corte da composição" data-testid="corte-da-composicao">
      {faixas.map(({ c, i, ini, l, ap }) => {
        // Parede: as camadas lado a lado (da externa à interna); piso, forro, laje e cobertura: empilhadas.
        const r = vertical ? { x: 10, y: ini, w: COMPRIMENTO, h: l } : { x: ini, y: 10, w: l, h: COMPRIMENTO };
        const anel = [point(r.x, r.y), point(r.x + r.w, r.y), point(r.x + r.w, r.y + r.h), point(r.x, r.y + r.h)];
        const linhas = ap.hachura ? linhasDoPadrao({ ...ap.hachura, escalaPct: Math.max(10, ap.hachura.escalaPct / 25) }, anel, [], 0) : [];
        return (
          <g key={i}>
            <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={ap.cor} stroke="#334155" strokeWidth={0.6} />
            {linhas.map((s, k) => (
              <line key={k} x1={s.a.x} y1={s.a.y} x2={s.b.x} y2={s.b.y} stroke="#64748b" strokeWidth={0.5} />
            ))}
            {vertical ? (
              <text x={COMPRIMENTO + 16} y={r.y + r.h / 2 + 3} fontSize={9} fill="#0f172a">{c.espessuraMm} · {c.descricao || ROTULO_DA_FUNCAO_DE_CAMADA[c.funcao]}</text>
            ) : (
              <text x={r.x + r.w / 2} y={COMPRIMENTO + 24 + (i % 2) * 12} fontSize={9} fill="#0f172a" textAnchor="middle">{c.espessuraMm}</text>
            )}
          </g>
        );
      })}
      {!vertical && <text x={W / 2} y={COMPRIMENTO + 62} fontSize={10} fill="#334155" textAnchor="middle">externa ← {total} mm → interna</text>}
    </svg>
  );
}

export default function EditorDeModeloDeComposicao({ familia, tipos, inicial, copiaDe, usos, materiais, onGravar, onFechar }: Props) {
  const dados = DADOS_DA_FAMILIA_DE_COMPOSICAO[familia];
  const porCodigo = useMemo(() => indicePorCodigo([...materiais]), [materiais]);
  // A organização do modelo que se edita decide grupo e nomes (pequenos adiados da 3c); modelo novo confere em todas.
  const orgDoModelo = inicial?.organizationId ?? null;
  const daOrg = useMemo(() => (orgDoModelo ? tipos.filter((t) => t.organizationId === orgDoModelo) : [...tipos]), [tipos, orgDoModelo]);
  const [inicio] = useState(() => {
    if (!inicial) return { grupo: '', antes: [] as TipoDoCatalogo[] };
    const g = (inicial.propriedades as { grupo?: string }).grupo;
    const antes = g ? daOrg.filter((t) => t.familia === familia && (t.propriedades as { grupo?: string }).grupo === g) : [inicial];
    return { grupo: g ?? inicial.nome, antes };
  });
  const [grupo, setGrupo] = useState(inicio.grupo);
  const [comum, setComum] = useState<ComumDaComposicao>(() => comumDe(familia, inicial?.propriedades ?? copiaDe));
  const espessuraDe = (p: PropriedadesDoTipo, idx: number | null) => (idx !== null && 'camadas' in p && p.camadas?.[idx] ? String(p.camadas[idx].espessuraMm) : '');
  const [linhas, setLinhas] = useState<Linha[]>(() =>
    inicio.antes.length
      ? inicio.antes.map((t) => ({ id: t.id, nome: t.nome, espessura: espessuraDe(t.propriedades, comum.camadaQueVaria), automatico: false }))
      : [{ id: null, nome: '', espessura: '', automatico: true }],
  );
  const [excluidos, setExcluidos] = useState<string[]>([]);
  const [selecionada, setSelecionada] = useState(() => Math.max(0, linhas.findIndex((l) => l.id === inicial?.id)));
  const [equivalencias, setEquivalencias] = useState<EquivalenciasPorItem>(new Map());

  // As equivalências de unidade dos materiais usados (bloco em `un` com consumo por m² entra no orçamento).
  const codigos = comum.camadas.map((c) => c.itemCode).filter(Boolean).sort().join('|');
  useEffect(() => {
    if (!codigos) return;
    let vivo = true;
    equivalenciaUnidadesService
      .listarPorCodigos(codigos.split('|'))
      .then((m) => vivo && setEquivalencias(m))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [codigos]);
  const temEquivalencia = (codigo: string) => {
    const m = porCodigo.get(codigo);
    return !!m && resolverUnidadeDaMedida({ code: codigo, unit: m.unidade }, ['M2', 'M3'], equivalencias) !== null;
  };

  const renomear = (ls: Linha[], g: string, c: ComumDaComposicao) => ls.map((l, i) => (l.automatico ? { ...l, nome: nomeAutomatico(g, c, l.espessura, i) } : l));
  const mudarGrupo = (g: string) => {
    setGrupo(g);
    setLinhas((ls) => renomear(ls, g, comum));
  };
  const mudarComum = (c: ComumDaComposicao) => {
    setComum(c);
    setLinhas((ls) => renomear(ls, grupo, c));
  };
  const camadas = comum.camadas;
  const composicoes = camadas.map((_x, i) => comum.composicoes?.[i] ?? null);
  const [escolhendoComposicaoDe, setEscolhendoComposicaoDe] = useState<number | null>(null);
  // A composição anda com a camada: subir, descer e excluir levam a dela junto.
  const mudarCamadas = (novas: CamadaParede[], varia = comum.camadaQueVaria, comps = composicoes) =>
    mudarComum({ ...comum, camadas: novas, composicoes: comps.slice(0, novas.length), camadaQueVaria: varia !== null && varia < novas.length ? varia : null });
  const mudarComposicao = (i: number, c: ComposicaoDaCamada | null) => mudarComum({ ...comum, composicoes: composicoes.map((x, k) => (k === i ? c : x)) });
  const trocar = (i: number, parte: Partial<CamadaParede>) => mudarCamadas(camadas.map((c, k) => (k === i ? { ...c, ...parte } : c)));
  const mover = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= camadas.length) return;
    const novas = [...camadas];
    [novas[i], novas[j]] = [novas[j], novas[i]];
    const comps = [...composicoes];
    [comps[i], comps[j]] = [comps[j], comps[i]];
    const varia = comum.camadaQueVaria === i ? j : comum.camadaQueVaria === j ? i : comum.camadaQueVaria;
    mudarCamadas(novas, varia, comps);
  };
  const excluirCamada = (i: number) => {
    const varia = comum.camadaQueVaria === null || comum.camadaQueVaria === i ? null : comum.camadaQueVaria > i ? comum.camadaQueVaria - 1 : comum.camadaQueVaria;
    mudarCamadas(camadas.filter((_x, k) => k !== i), varia, composicoes.filter((_x, k) => k !== i));
  };
  const adicionarCamada = () => mudarCamadas([...camadas, { espessuraMm: 10, itemCode: '', descricao: '', funcao: 'REVESTIMENTO' }]);
  const marcarVaria = (i: number) => {
    const varia = comum.camadaQueVaria === i ? null : i;
    const c = { ...comum, camadaQueVaria: varia };
    setComum(c);
    // A espessura de cada variação começa na da camada marcada.
    setLinhas((ls) => renomear(ls.map((l) => ({ ...l, espessura: varia === null ? '' : l.espessura || String(camadas[varia].espessuraMm) })), grupo, c));
  };

  const variacoes = linhas.map((l) => ({ id: l.id, nome: l.nome, ...(comum.camadaQueVaria !== null ? { espessuraMm: Math.round(numero(l.espessura)) } : {}) }));
  const motivo = validarGrupoDeComposicao(familia, grupo, comum, variacoes, daOrg, excluidos);
  const atual = variacoes[Math.min(selecionada, variacoes.length - 1)];
  const camadasDaAtual = atual ? camadasDaVariacao(comum, atual) : camadas;
  const resumo = resumoDaComposicao(camadasDaAtual, porCodigo, temEquivalencia);
  const comCamadas = familia !== 'ESTRUTURA' || comum.kind === 'LAJE';
  const previa3d = useMemo(() => (familia === 'PAREDE' || familia === 'REVESTIMENTO' ? modeloDaPrevia(camadasDaAtual) : null), [familia, camadasDaAtual]);

  function adicionarVariacao() {
    const esp = comum.camadaQueVaria !== null ? String((Math.max(0, ...variacoes.map((v) => v.espessuraMm ?? 0)) || camadas[comum.camadaQueVaria].espessuraMm) + 50) : '';
    setLinhas((ls) => renomear([...ls, { id: null, nome: '', espessura: esp, automatico: true }], grupo, comum));
    setSelecionada(linhas.length);
  }
  function removerVariacao(i: number) {
    const l = linhas[i];
    if (l.id) setExcluidos((x) => [...x, l.id!]);
    setLinhas((ls) => ls.filter((_x, j) => j !== i));
    setSelecionada((s) => Math.max(0, s >= i ? s - 1 : s));
  }
  function mudarLinha(i: number, chave: string, valor: string) {
    setLinhas((ls) =>
      renomear(
        ls.map((l, j) => (j !== i ? l : chave === 'nome' ? { ...l, nome: valor, automatico: false } : { ...l, espessura: valor })),
        grupo,
        comum,
      ),
    );
  }
  const nomeGravado = (l: Linha) => (l.id ? (inicio.antes.find((t) => t.id === l.id)?.nome ?? l.nome) : l.nome);

  function gravacao(): GravacaoDeComposicao {
    const gravadas = propriedadesDasVariacoesDeComposicao(familia, grupo, comum, variacoes);
    const criar: GravacaoDeComposicao['criar'] = [];
    const atualizar: GravacaoDeComposicao['atualizar'] = [];
    for (const g of gravadas) {
      const antes = g.id ? inicio.antes.find((t) => t.id === g.id) : undefined;
      if (g.id && antes) atualizar.push({ id: g.id, nome: g.nome, propriedades: g.propriedades, antes: { nome: antes.nome, propriedades: antes.propriedades } });
      else criar.push({ nome: g.nome, propriedades: g.propriedades });
    }
    return { familia, organizationId: inicial?.organizationId ?? null, criar, atualizar, excluir: excluidos };
  }

  const tabelaDeCamadas = (
    <div className="space-y-2" data-testid="camadas-do-modelo">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-medium text-slate-800">Camadas ({dados.ordem}) · {resumo.espessuraMm} mm</h4>
        <button type="button" onClick={adicionarCamada} className="inline-flex h-8 items-center gap-1 rounded-[6px] border border-gray-300 bg-white px-2.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50">
          <Plus className="h-3.5 w-3.5" /> Adicionar camada
        </button>
      </div>
      {camadas.length === 0 ? (
        <p className="rounded-[6px] border border-dashed border-gray-300 p-3 text-sm text-slate-600">Nenhuma camada. Adicione a primeira — o material da biblioteca traz a espessura padrão dele.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-[6px] border border-gray-200">
          {camadas.map((c, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 px-2 py-2">
              <span className="w-5 text-right text-xs tabular-nums text-slate-500">{i + 1}</span>
              <select value={c.funcao} onChange={(e) => trocar(i, { funcao: e.target.value as FuncaoCamada })} aria-label={`Função da camada ${i + 1}`} className="h-9 rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800">
                {FUNCOES_DE_CAMADA.map((f) => (
                  <option key={f} value={f}>{ROTULO_DA_FUNCAO_DE_CAMADA[f]}</option>
                ))}
              </select>
              <SeletorDeMaterial
                materiais={materiais}
                atual={c.itemCode}
                // A espessura vem do material escolhido (a usual dele), e a descrição é o nome.
                onEscolher={(m) => trocar(i, { ...camadaDoMaterial(m, m.espessuraPadraoMm ?? c.espessuraMm), ...(c.hachura ? { hachura: c.hachura } : {}) })}
                onLimpar={() => trocar(i, { itemCode: '' })}
                ariaLabel={`Material da camada ${i + 1}`}
              />
              <input
                value={c.descricao}
                onChange={(e) => trocar(i, { descricao: e.target.value })}
                placeholder="Descrição"
                aria-label={`Descrição da camada ${i + 1}`}
                className="h-9 w-44 rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800"
              />
              <label className="flex items-center gap-1 text-sm text-slate-700">
                <input
                  value={Number.isFinite(c.espessuraMm) ? String(c.espessuraMm) : ''}
                  onChange={(e) => trocar(i, { espessuraMm: Math.round(numero(e.target.value)) })}
                  inputMode="decimal"
                  aria-label={`Espessura da camada ${i + 1} (mm)`}
                  className={campoCurto}
                />
                mm
              </label>
              <span title="Hachura própria da camada; sem ela, vale a do material">
                <CampoDeHachura hachura={c.hachura} onMudar={(h) => mudarCamadas(camadas.map((x, k) => (k === i ? camadaComHachura(x, h) : x)))} rotulo={`da camada ${i + 1}`} />
              </span>
              {composicoes[i] ? (
                <span className="flex items-center gap-1" data-testid={`composicao-da-camada-${i + 1}`}>
                  <button
                    type="button"
                    onClick={() => setEscolhendoComposicaoDe(i)}
                    aria-label={`Composição da camada ${i + 1}`}
                    title={`${composicoes[i]!.codigo} — ${composicoes[i]!.descricao} (${composicoes[i]!.unidade}). Clique para trocar.`}
                    className="h-9 max-w-56 truncate rounded-[6px] border border-gray-300 bg-white px-2 text-left text-sm text-slate-800 hover:bg-slate-50"
                  >
                    {composicoes[i]!.codigo} · {composicoes[i]!.descricao}
                  </button>
                  <select
                    value={composicoes[i]!.medirEm}
                    onChange={(e) => mudarComposicao(i, { ...composicoes[i]!, medirEm: e.target.value as MedirCamadaEm })}
                    aria-label={`Medir a camada ${i + 1} em`}
                    title={unidadeDiferenteDaComposicao(composicoes[i]!) ? `A composição está em ${composicoes[i]!.unidade}: ao enviar ao orçamento, você escolhe usar a equivalência ou enviar na unidade da Planta` : undefined}
                    className={`h-9 rounded-[6px] border bg-white px-2 text-sm text-slate-800 ${unidadeDiferenteDaComposicao(composicoes[i]!) ? 'border-amber-400' : 'border-gray-300'}`}
                  >
                    {MEDIDAS_DA_CAMADA.map((m) => (
                      <option key={m} value={m}>{ROTULO_DA_MEDIDA_DA_CAMADA[m]}</option>
                    ))}
                  </select>
                  <button type="button" onClick={() => mudarComposicao(i, null)} title="Tirar a composição" aria-label={`Tirar a composição da camada ${i + 1}`} className="rounded p-1.5 pointer-coarse:p-2 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setEscolhendoComposicaoDe(i)}
                  aria-label={`Composição da camada ${i + 1}`}
                  className="inline-flex h-9 items-center gap-1 rounded-[6px] border border-dashed border-gray-300 bg-white px-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  <Search className="h-3.5 w-3.5" /> Composição
                </button>
              )}
              {familia === 'PAREDE' && (
                <label className="flex items-center gap-1 text-sm text-slate-700" title="A espessura desta camada muda de variação para variação (ex.: bloco 9, 14, 19)">
                  <input type="checkbox" checked={comum.camadaQueVaria === i} onChange={() => marcarVaria(i)} aria-label={`A camada ${i + 1} varia entre as variações`} />
                  varia
                </label>
              )}
              <span className="ml-auto flex items-center gap-0.5">
                <button type="button" onClick={() => mover(i, -1)} disabled={i === 0} title={i === 0 ? 'Já é a primeira camada' : 'Subir'} aria-label={`Subir camada ${i + 1}`} className="rounded p-1.5 pointer-coarse:p-2 text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                <button type="button" onClick={() => mover(i, 1)} disabled={i === camadas.length - 1} title={i === camadas.length - 1 ? 'Já é a última camada' : 'Descer'} aria-label={`Descer camada ${i + 1}`} className="rounded p-1.5 pointer-coarse:p-2 text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                <button type="button" onClick={() => excluirCamada(i)} title="Excluir a camada" aria-label={`Excluir camada ${i + 1}`} className="rounded p-1.5 pointer-coarse:p-2 text-slate-500 hover:bg-red-50 hover:text-red-700"><Trash2 className="h-4 w-4" /></button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <DatabasePickerModal
        isOpen={escolhendoComposicaoDe !== null}
        onClose={() => setEscolhendoComposicaoDe(null)}
        title={`Composição da camada ${(escolhendoComposicaoDe ?? 0) + 1}`}
        subtitle="SINAPI ou base própria"
        somenteServicos
        termoInicial={escolhendoComposicaoDe !== null ? camadas[escolhendoComposicaoDe]?.descricao : undefined}
        onSelect={(item) => {
          if (escolhendoComposicaoDe !== null) {
            mudarComposicao(escolhendoComposicaoDe, { codigo: item.code, descricao: item.description, unidade: item.unit, medirEm: medidaDaUnidade(item.unit) });
          }
          setEscolhendoComposicaoDe(null);
        }}
      />
    </div>
  );

  const camposDaFamilia = (
    <div className="grid grid-cols-2 gap-3">
      {familia === 'PAREDE' && (
        <>
          <label className="block">
            <span className={rotulo}>Função da parede</span>
            <select value={comum.funcaoDaParede ?? 'INTERNA'} onChange={(e) => mudarComum({ ...comum, funcaoDaParede: e.target.value as FuncaoDaParede })} aria-label="Função da parede" className={campo}>
              {FUNCOES_DA_PAREDE.map((f) => (
                <option key={f} value={f}>{ROTULO_DA_FUNCAO_DA_PAREDE[f]}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={rotulo}>Marca</span>
            <input value={comum.marca ?? ''} onChange={(e) => mudarComum({ ...comum, marca: e.target.value })} aria-label="Marca" placeholder="Ex.: PE-01" className={campo} />
          </label>
        </>
      )}
      {familia === 'PISO' && (
        <>
          <label className="block">
            <span className={rotulo}>Rodapé</span>
            <select
              value={comum.rodape === undefined ? 'POLITICA' : comum.rodape === null ? 'SEM' : 'COM'}
              onChange={(e) => mudarComum({ ...comum, rodape: e.target.value === 'POLITICA' ? undefined : e.target.value === 'SEM' ? null : { alturaMm: 70, itemCode: '', descricao: '' } })}
              aria-label="Rodapé"
              className={campo}
            >
              <option value="POLITICA">Pela política do orçamento</option>
              <option value="SEM">Sem rodapé</option>
              <option value="COM">Com rodapé</option>
            </select>
          </label>
          {comum.rodape ? (
            <div className="flex items-end gap-2">
              <label className="block">
                <span className={rotulo}>Altura (mm)</span>
                <input value={String(comum.rodape.alturaMm)} onChange={(e) => mudarComum({ ...comum, rodape: { ...comum.rodape!, alturaMm: Math.round(numero(e.target.value)) } })} inputMode="decimal" aria-label="Altura do rodapé (mm)" className={campoCurto} />
              </label>
              <SeletorDeMaterial materiais={materiais} atual={comum.rodape.itemCode} onEscolher={(m) => mudarComum({ ...comum, rodape: { ...comum.rodape!, itemCode: m.codigo, descricao: m.nome } })} onLimpar={() => mudarComum({ ...comum, rodape: { ...comum.rodape!, itemCode: '', descricao: '' } })} ariaLabel="Material do rodapé" unidades={['m', 'm²']} />
            </div>
          ) : (
            <div />
          )}
        </>
      )}
      {familia === 'FORRO' && (
        <label className="block">
          <span className={rotulo}>Rebaixo (mm)</span>
          <input value={Number.isFinite(comum.rebaixoMm) ? String(comum.rebaixoMm) : ''} onChange={(e) => mudarComum({ ...comum, rebaixoMm: Math.round(numero(e.target.value)) })} inputMode="decimal" aria-label="Rebaixo (mm)" className={campo} />
        </label>
      )}
      {familia === 'REVESTIMENTO' && (
        <>
          <label className="block">
            <span className={rotulo}>Altura</span>
            <select value={comum.alturaMm === null || comum.alturaMm === undefined ? 'TETO' : 'BARRADO'} onChange={(e) => mudarComum({ ...comum, alturaMm: e.target.value === 'TETO' ? null : 1500 })} aria-label="Altura do revestimento" className={campo}>
              <option value="TETO">Até o forro / teto</option>
              <option value="BARRADO">Barrado a partir do piso</option>
            </select>
          </label>
          {comum.alturaMm !== null && comum.alturaMm !== undefined ? (
            <label className="block">
              <span className={rotulo}>Altura do barrado (mm)</span>
              <input value={Number.isFinite(comum.alturaMm) ? String(comum.alturaMm) : ''} onChange={(e) => mudarComum({ ...comum, alturaMm: Math.round(numero(e.target.value)) })} inputMode="decimal" aria-label="Altura do barrado (mm)" className={campo} />
            </label>
          ) : (
            <div />
          )}
        </>
      )}
      {familia === 'TELHADO' && (
        <>
          <label className="block">
            <span className={rotulo}>Inclinação (%)</span>
            <input value={Number.isFinite(comum.inclinacaoPct) ? String(comum.inclinacaoPct) : ''} onChange={(e) => mudarComum({ ...comum, inclinacaoPct: numero(e.target.value) })} inputMode="decimal" aria-label="Inclinação (%)" className={campo} />
          </label>
          <label className="block">
            <span className={rotulo}>Base (mm)</span>
            <input value={Number.isFinite(comum.baseMm) ? String(comum.baseMm) : ''} onChange={(e) => mudarComum({ ...comum, baseMm: Math.round(numero(e.target.value)) })} inputMode="decimal" aria-label="Base (mm)" className={campo} />
          </label>
        </>
      )}
      {familia === 'ESTRUTURA' && (
        <>
          <label className="block">
            <span className={rotulo}>Tipo de peça</span>
            <select value={comum.kind ?? 'LAJE'} onChange={(e) => mudarComum({ ...comum, kind: e.target.value as StructuralKind, ...(e.target.value !== 'LAJE' ? { camadas: [], composicoes: [], camadaQueVaria: null } : {}) })} aria-label="Tipo de peça" className={campo}>
              {KINDS.map((k) => (
                <option key={k} value={k}>{nomeDoTipoEstrutural(k)}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={rotulo}>Material da peça</span>
            <SeletorDeMaterial materiais={materiais} atual={comum.itemCode ?? ''} onEscolher={(m) => mudarComum({ ...comum, itemCode: m.codigo, descricao: m.nome })} onLimpar={() => mudarComum({ ...comum, itemCode: '', descricao: '' })} ariaLabel="Material da peça" />
          </label>
          {comum.kind !== 'LAJE' && (
            <>
              <label className="block">
                <span className={rotulo}>Largura (mm)</span>
                <input value={Number.isFinite(comum.larguraMm) ? String(comum.larguraMm) : ''} onChange={(e) => mudarComum({ ...comum, larguraMm: Math.round(numero(e.target.value)) })} inputMode="decimal" aria-label="Largura (mm)" className={campo} />
              </label>
              <label className="block">
                <span className={rotulo}>Profundidade (mm)</span>
                <input value={Number.isFinite(comum.profundidadeMm) ? String(comum.profundidadeMm) : ''} onChange={(e) => mudarComum({ ...comum, profundidadeMm: Math.round(numero(e.target.value)) })} inputMode="decimal" aria-label="Profundidade (mm)" className={campo} />
              </label>
              <label className="block">
                <span className={rotulo}>Altura (mm)</span>
                <input value={Number.isFinite(comum.alturaDaPecaMm) ? String(comum.alturaDaPecaMm) : ''} onChange={(e) => mudarComum({ ...comum, alturaDaPecaMm: Math.round(numero(e.target.value)) })} inputMode="decimal" aria-label="Altura da peça (mm)" className={campo} />
              </label>
            </>
          )}
        </>
      )}
    </div>
  );

  const formulario = (
    <div className="space-y-4">
      {camposDaFamilia}
      {comCamadas ? tabelaDeCamadas : <p className="text-sm text-slate-600">Pilar, viga e fundação não têm camadas: o modelo é a seção e o material.</p>}
    </div>
  );

  const previa = (
    <div className="space-y-3">
      {comCamadas && <CorteDaComposicao camadas={camadasDaAtual} porCodigo={porCodigo} vertical={familia !== 'PAREDE' && familia !== 'REVESTIMENTO'} />}
      {previa3d && <Previa3dDoDesenho model={previa3d} porCodigo={porCodigo} />}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-[6px] border border-gray-200 bg-white p-3 text-sm" data-testid="resumo-da-composicao">
        <dt className="text-slate-600">Espessura</dt>
        <dd className="text-right tabular-nums text-slate-900">{resumo.espessuraMm} mm</dd>
        <dt className="text-slate-600">U</dt>
        <dd className="text-right tabular-nums text-slate-900" title={resumo.transmitanciaWm2K === null ? 'Alguma camada não tem condutividade (λ) na biblioteca' : undefined}>{resumo.transmitanciaWm2K === null ? '—' : `${fmt(resumo.transmitanciaWm2K)} W/m²K`}</dd>
        <dt className="text-slate-600">Massa</dt>
        <dd className="text-right tabular-nums text-slate-900" title={resumo.massaKgM2 === null ? 'Alguma camada não tem densidade na biblioteca' : undefined}>{resumo.massaKgM2 === null ? '—' : `${fmt(resumo.massaKgM2, 0)} kg/m²`}</dd>
        <dt className="text-slate-600">Custo</dt>
        <dd className="text-right tabular-nums text-slate-900" title={resumo.custoM2 === null ? 'Algum material não tem custo por m² ou m³' : undefined}>{resumo.custoM2 === null ? '—' : `R$ ${fmt(resumo.custoM2)}/m²`}</dd>
      </dl>
      {resumo.avisos.length > 0 && (
        <ul className="space-y-1 rounded-[6px] border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900" data-testid="avisos-da-composicao">
          {resumo.avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
    </div>
  );

  const colunas = comum.camadaQueVaria !== null ? [{ chave: 'espessura', rotulo: `Camada ${comum.camadaQueVaria + 1}`, unidade: 'mm' }] : [];
  const nomeDaPrevia = atual?.nome.trim() || grupo.trim() || dados.singular;
  return (
    <EditorDeModeloComVariacoes
      titulo={inicial ? `Editar o modelo "${inicio.grupo}"` : `Novo modelo de ${dados.singular}`}
      descricao={`As camadas valem para todas as variações (${dados.ordem}); marque a camada que varia para ter variações de espessura. Ao gravar, se o desenho usa o modelo, você escolhe se atualiza as peças.`}
      chave={`de-${familia.toLowerCase()}`}
      nomeDoGrupo={grupo}
      onNomeDoGrupo={mudarGrupo}
      comum={formulario}
      colunas={colunas}
      linhas={linhas.map((l) => ({ id: l.id, nome: l.nome, valores: { espessura: l.espessura }, usos: l.id ? usos(nomeGravado(l)) : 0 }))}
      onMudarLinha={mudarLinha}
      onNovaVariacao={adicionarVariacao}
      onExcluirVariacao={removerVariacao}
      selecionada={selecionada}
      onSelecionar={setSelecionada}
      nomeDaPrevia={nomeDaPrevia}
      previa={previa}
      motivo={motivo}
      onGravar={() => onGravar(gravacao())}
      onFechar={onFechar}
    />
  );
}
