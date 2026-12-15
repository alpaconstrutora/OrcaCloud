import React, { useMemo, useState } from 'react';
import { volumeDoAmbienteM3 } from '../../utils/blueprintNumeracao';
import { Calculator, Send } from 'lucide-react';
import { ROTULO_DA_CONEXAO, medidaDaBitola, nomeDoTipoEstrutural, type BlueprintModel, type DisciplinaDeRede, type MaterialDeTubo, type TipoDePontoEletrico, type TipoDePontoHidraulico, type computeQuantities } from '../../utils/blueprintKernel';
import { FICHA_DO_MATERIAL } from '../../utils/blueprintHidraulicaPressao';
import { totaisPorModeloDeParede } from '../../utils/blueprintModelosDeComposicao';
import { ROTULO_DA_DISCIPLINA, ROTULO_DO_PONTO_ELETRICO } from '../../utils/blueprintRede';
import { ROTULO_DO_CONDUTOR } from '../../utils/blueprintKernel';
import { ROTULO_DO_PONTO_HIDRAULICO } from '../../utils/blueprintHidraulica';
import { nomeDaCalha } from '../../utils/blueprintCalhas';
import type { ArmaduraQuantificada } from '../../utils/blueprintArmadura';
import {
  nomeDoPavimento,
  pavimentoDasEntidades,
  quantitativosPorPavimento,
  familiaDoPonto,
  redeDoPavimento,
  reservatoriosPorVolume,
  type QuantitativoDoPavimento,
} from '../../utils/blueprintQuantitativosPorPavimento';
import type { BlueprintQuantitySnapshot } from '../../types/blueprint';
import { custoDe, massaKg, type Material } from '../../utils/blueprintMateriais';
import { StandardTable, type StandardTableColumn } from '../ui/StandardTable';
import { TabsBar, type TabsBarItem } from '../ui/TabsBar';
import { usePersistedState } from '../ui/TableUtils';
import { CartaoDaAvaliacao } from './TelaAvaliacao';
import { quadroDeComponentes, type LinhaDoQuadroDeComponentes } from '../../utils/blueprintQuadroDeComponentes';
import type { RotuloDoUsoNoDesenho } from '../../utils/blueprintUsosDaOrganizacao';
import type { Avaliacao } from '../../utils/blueprintAvaliacao';

/**
 * TELA de Quantitativos (17/09/2026: *"Analisar < quantitativos: criar nova
 * tela também em vez de drawer"*).
 *
 * Era um drawer (`PainelQuantitativos`) com `<dl>` e cartões; virou tela em
 * fluxo, como a Armadura e o Quadro de cargas: cabeçalho com voltar (no
 * editor), a faixa OFICIAL × AO VIVO, `TabsBar` §19.1 + `StandardTable` §5.2.
 * Abas: **Resumo** (os totais, uma grandeza por linha, com a decomposição por
 * material e o aço esquemático), **Por ambiente**, **Por peça estrutural**
 * (clique seleciona no desenho), **Por pavimento** (17/09/2026, *"incluir
 * pavimentos em quantitativos"*: os mesmos totais, um nível por linha, mais a
 * coluna Pavimento e um filtro nas abas de ambiente e de peça) e
 * **Sobreposições** (o volume que duas peças dividem — a linha "contado duas
 * vezes" é a razão da aba existir).
 *
 * O CONTEÚDO não mudou de sentido: cada regra de "só aparece se houver" do
 * painel antigo virou uma linha condicional aqui — quatro zeros empilhados
 * continuam sendo ruído numa planta sem estrutura.
 */

type Quant = ReturnType<typeof computeQuantities>;
type AbaDosQuantitativos = 'resumo' | 'componentes' | 'ambientes' | 'estruturas' | 'pavimentos' | 'instalacoes' | 'sobreposicoes';

/** Uma linha de compra das instalações: tubo por DN, ponto por classificação, conexão por tipo × DN. */
interface LinhaDeInstalacao {
  chave: string;
  familia: 'Tubo' | 'Duto' | 'Calha' | 'Ponto' | 'Conexão' | 'Reservatório' | 'Equipamento' | 'Caixa' | 'Condutor' | 'Quadro' | 'Disjuntor' | 'DR';
  disciplina: DisciplinaDeRede;
  item: string;
  dnMm: number | null;
  quantidade: number;
  unidade: 'm' | 'un';
  detalhe: string;
}

interface LinhaDoResumo {
  chave: string;
  grupo: 'Arquitetura' | 'Modelo de parede' | 'Estrutura' | 'Aço' | 'Material' | 'Acabamento' | 'Instalações' | 'Demolição';
  item: string;
  valor: number;
  unidade: string;
  detalhe: string;
  forte?: boolean;
}

const COLUNAS_RESUMO: StandardTableColumn[] = [
  { key: 'grupo', label: 'Grupo', width: 120 },
  { key: 'item', label: 'Item', width: 260 },
  { key: 'valor', label: 'Quantidade', width: 130, align: 'right' },
  { key: 'unidade', label: 'Unidade', width: 90 },
  { key: 'detalhe', label: 'Detalhe', width: 360, sortable: false },
];
/** COMPONENTES (08/12/2026): o quadro por tipo — janelas, portas, varandas, guarda-corpos, móveis… */
const COLUNAS_COMPONENTES: StandardTableColumn[] = [
  { key: 'tipo', label: 'Tipo', width: 180 },
  { key: 'modelo', label: 'Modelo / descrição', width: 300, sortable: false },
  { key: 'medidas', label: 'Medidas', width: 260, sortable: false },
  { key: 'quantidade', label: 'Quantidade', width: 110, align: 'right' },
  { key: 'total', label: 'Total', width: 110, align: 'right' },
  { key: 'onde', label: 'Onde', width: 320, sortable: false },
];
/** O texto de uma linha do quadro de componentes na coluna — o mesmo que a célula mostra; é a chave do agrupamento. */
function textoDoComponenteNaColuna(campo: string, l: LinhaDoQuadroDeComponentes): string {
  switch (campo) {
    case 'grupo':
      return l.grupo;
    case 'quantidade':
      return `${l.quantidade.toLocaleString('pt-BR')} un`;
    case 'total':
      return l.total === '—' ? '' : l.total;
    case 'tipo':
    case 'modelo':
    case 'medidas':
    case 'onde':
      return l[campo];
    default:
      return '';
  }
}
const SEM_ROTULO_DO_COMPONENTE: Record<string, string> = { grupo: 'Sem grupo', tipo: 'Sem tipo', modelo: 'Sem modelo', medidas: 'Sem medidas', total: 'Sem total', onde: 'Sem local' };
const COLUNAS_AMBIENTE: StandardTableColumn[] = [
  { key: 'nome', label: 'Ambiente', width: 200 },
  { key: 'pavimento', label: 'Pavimento', width: 130 },
  { key: 'areaPisoM2', label: 'Piso (m²)', width: 110, align: 'right' },
  { key: 'areaEixoM2', label: 'Eixo (m²)', width: 110, align: 'right' },
  { key: 'areaEstruturaM2', label: 'Pilares (− m²)', width: 120, align: 'right' },
  { key: 'comprimentoRodapeM', label: 'Rodapé (m)', width: 110, align: 'right' },
  // ACABAMENTOS DECLARADOS (E7.2): o que a etiqueta do ambiente diz; "—" sem declaração.
  { key: 'piso', label: 'Piso', width: 170, sortable: false },
  { key: 'forro', label: 'Forro', width: 170, sortable: false },
  { key: 'rodapeDeclarado', label: 'Rodapé (material)', width: 150, sortable: false },
  // Pé-direito do PAVIMENTO e volume = piso × pé-direito (E0.2). O ambiente não
  // tem altura própria no modelo; a coluna diz de onde o número veio.
  { key: 'peDireitoM', label: 'Pé-direito (m)', width: 120, align: 'right' },
  { key: 'volumeM3', label: 'Volume (m³)', width: 110, align: 'right' },
  { key: 'formulaAreaPiso', label: 'Fórmula da área de piso', width: 380, sortable: false },
];
const COLUNAS_ESTRUTURA: StandardTableColumn[] = [
  { key: 'rotulo', label: 'Peça', width: 120 },
  { key: 'tipo', label: 'Tipo', width: 150 },
  { key: 'pavimento', label: 'Pavimento', width: 130 },
  { key: 'volumeConcretoM3', label: 'Concreto (m³)', width: 120, align: 'right' },
  { key: 'areaFormaM2', label: 'Fôrma (m²)', width: 110, align: 'right' },
  { key: 'kg', label: 'Aço (kg)', width: 100, align: 'right' },
  { key: 'aco', label: 'Esquema do aço', width: 260, sortable: false },
  { key: 'formula', label: 'Fórmula', width: 360, sortable: false },
];
const COLUNAS_PAVIMENTO: StandardTableColumn[] = [
  { key: 'nome', label: 'Pavimento', width: 160 },
  { key: 'elevationMm', label: 'Cota (m)', width: 90, align: 'right' },
  { key: 'ambientes', label: 'Ambientes', width: 100, align: 'right' },
  { key: 'areaConstruidaM2', label: 'Construída (m²)', width: 130, align: 'right' },
  { key: 'areaPisoM2', label: 'Piso (m²)', width: 110, align: 'right' },
  { key: 'areaParedeDuasFacesM2', label: 'Parede 2 faces (m²)', width: 150, align: 'right' },
  { key: 'volumeAlvenariaM3', label: 'Alvenaria (m³)', width: 130, align: 'right' },
  { key: 'comprimentoRodapeM', label: 'Rodapé (m)', width: 110, align: 'right' },
  { key: 'aberturas', label: 'Aberturas', width: 170, align: 'right' },
  { key: 'pecas', label: 'Peças estr.', width: 100, align: 'right' },
  { key: 'volumeConcretoM3', label: 'Concreto (m³)', width: 120, align: 'right' },
  { key: 'areaFormaM2', label: 'Fôrma (m²)', width: 110, align: 'right' },
  { key: 'acoKg', label: 'Aço (kg)', width: 100, align: 'right' },
  { key: 'instalacoes', label: 'Instalações', width: 230, align: 'right' },
  // C16 (10/10/2026): a climatização do pavimento em coluna própria.
  { key: 'climatizacao', label: 'Climatização', width: 230, align: 'right' },
];
const COLUNAS_INSTALACAO: StandardTableColumn[] = [
  { key: 'familia', label: 'Família', width: 100 },
  { key: 'disciplina', label: 'Disciplina', width: 120 },
  { key: 'item', label: 'Item', width: 240 },
  { key: 'dnMm', label: 'DN (mm)', width: 90, align: 'right' },
  { key: 'quantidade', label: 'Quantidade', width: 120, align: 'right' },
  { key: 'unidade', label: 'Unidade', width: 80 },
  { key: 'detalhe', label: 'Detalhe', width: 300, sortable: false },
];
const COLUNAS_SOBREPOSICAO: StandardTableColumn[] = [
  { key: 'volumeM3', label: 'Volume (m³)', width: 120, align: 'right' },
  { key: 'situacao', label: 'Situação', width: 220 },
  { key: 'explicacao', label: 'O que fazer', width: 520, sortable: false },
];

interface Props {
  /** O modelo — é nele que se lê o pavimento de cada entidade (o quantitativo não o carrega). */
  model: BlueprintModel;
  quant: Quant;
  /** O aço esquemático — mesma conta do orçamento; opcional para quem lê só o concreto. */
  armadura?: ArmaduraQuantificada;
  revisao: number;
  oficial: BlueprintQuantitySnapshot | null;
  gerando: boolean;
  onGerar: () => void;
  dirty: boolean;
  /** Selecionar a peça no desenho a partir da linha. */
  onSelecionarPeca?: (id: string) => void;
  /** SCORE (E5.2): o cartão no Resumo, com o atalho para a tela Avaliação. */
  avaliacao?: Avaliacao | null;
  onAbrirAvaliacao?: () => void;
  /** BIBLIOTECA (E7.4): resolve o código → nome, massa (densidade) e custo. */
  porCodigoDeMaterial?: Map<string, Material>;
  /** O nome do uso do ambiente no catálogo da organização — o "onde" da aba Componentes. Ausente = o do app. */
  rotuloDoUso?: RotuloDoUsoNoDesenho;
  /**
   * A porta para Engenharia › Orçamentos (F2, 13/12/2026): abre o drawer Orçamento da Planta (destino, de-para e, desde a
   * F3b dos 5 níveis, "Abrir no orçamento" — as linhas vão pela tela do levantamento, dentro do orçamento).
   * É o MESMO drawer do item Orçamento do menu Quantidades — um lugar só para enviar (§18.1).
   */
  onEnviarAoOrcamento?: () => void;
}

type Fmt = (v: number) => string;
const num = (fmt: Fmt, v: number) => <span className="block text-right text-sm tabular-nums text-gray-700">{fmt(v)}</span>;

/** " · PVC soldável" no nome do tubo (E1.1); vazio fora de água. */
const nomeDoMaterial = (material: string | null | undefined) =>
  material && material in FICHA_DO_MATERIAL ? ` · ${FICHA_DO_MATERIAL[material as MaterialDeTubo].rotulo}` : '';

export default function TelaQuantitativos({ model, quant, armadura, revisao, oficial, gerando, onGerar, dirty, onSelecionarPeca, avaliacao, onAbrirAvaliacao, porCodigoDeMaterial, rotuloDoUso, onEnviarAoOrcamento }: Props) {
  const t = quant.totais;
  // PAVIMENTOS: o mapa entidade → nível, as linhas por pavimento e o filtro
  // das abas de ambiente/peça. O filtro só aparece com dois níveis ou mais —
  // num térreo solto ele seria uma pergunta sem alternativa.
  const mapaDePavimento = useMemo(() => pavimentoDasEntidades(model), [model]);
  const pavimentos = useMemo(() => quantitativosPorPavimento(model, quant, armadura), [model, quant, armadura]);
  const [pavimentoFiltro, setPavimentoFiltro] = useState('');
  const pavimentoDe = (id: string) => nomeDoPavimento(model, mapaDePavimento, id);
  const doPavimento = (id: string) => !pavimentoFiltro || mapaDePavimento.get(id) === pavimentoFiltro;
  const filtroDePavimento =
    model.levels.length > 1 ? (
      <select
        value={pavimentoFiltro}
        onChange={(e) => setPavimentoFiltro(e.target.value)}
        aria-label="Filtrar por pavimento"
        className="h-9 rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-gray-700 enabled:hover:border-gray-400"
      >
        <option value="">Todos os pavimentos</option>
        {pavimentos.map((p) => (
          <option key={p.levelId} value={p.levelId}>
            {p.nome}
          </option>
        ))}
      </select>
    ) : undefined;
  const ambientesVisiveis = useMemo(
    () =>
      quant.ambientes
        .map((a, i) => {
          const nivel = model.levels.find((l) => l.id === mapaDePavimento.get(a.spaceId));
          // P2.8: o quantitativo traz pé-direito ÚTIL e volume (quant-1.14.0); o
          // cache de uma versão anterior cai no pé-direito do pavimento, como antes.
          const peDireitoM = a.peDireitoM ?? (nivel ? nivel.defaultHeightMm / 1000 : 0);
          return { ...a, indice: i + 1, peDireitoM, volumeM3: a.volumeM3 ?? (nivel ? volumeDoAmbienteM3(a.areaPisoM2, nivel.defaultHeightMm) : 0) };
        })
        .filter((a) => doPavimento(a.spaceId)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [quant.ambientes, pavimentoFiltro, mapaDePavimento, model.levels],
  );
  const estruturasVisiveis = useMemo(
    () => quant.estruturas.map((e, i) => ({ ...e, indice: i + 1 })).filter((e) => doPavimento(e.structuralId)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [quant.estruturas, pavimentoFiltro, mapaDePavimento],
  );
  // As casas vêm da POLÍTICA (é ela que define o arredondamento do quantitativo);
  // o separador é o do pt-BR — `formatarQuantidade` do kernel devolve `toFixed`
  // com ponto, que serve ao payload, não à tela.
  const casas = quant.policy.casas;
  const fmt = useMemo<Fmt>(
    () => (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }),
    [casas],
  );
  const [aba, setAba] = usePersistedState<AbaDosQuantitativos>('blueprint:quantitativos:aba', 'resumo');

  const resumo = useMemo<LinhaDoResumo[]>(() => {
    const linhas: LinhaDoResumo[] = [];
    const add = (l: Omit<LinhaDoResumo, 'chave'>) => linhas.push({ ...l, chave: `${l.grupo}:${l.item}` });
    if (quant.ambientes.length > 0) {
      add({ grupo: 'Arquitetura', item: 'Área de piso', valor: t.areaPisoM2, unidade: 'm²', detalhe: 'Pela face interna, já descontada a seção dos pilares', forte: true });
      add({ grupo: 'Arquitetura', item: `Piso + perda ${(quant.policy.perdaRevestimento * 100).toFixed(0)}%`, valor: t.areaPisoComPerdaM2, unidade: 'm²', detalhe: 'Área de revestimento a comprar' });
      add({ grupo: 'Arquitetura', item: 'Parede (2 faces)', valor: t.areaParedeDuasFacesM2, unidade: 'm²', detalhe: 'Área líquida de face, descontadas as aberturas', forte: true });
      add({ grupo: 'Arquitetura', item: 'Alvenaria', valor: t.volumeAlvenariaM3, unidade: 'm³', detalhe: 'Volume das paredes, descontadas aberturas e o que cede à estrutura' });
      // POR MATERIAL: a decomposição da alvenaria — só quando alguma parede tem composição.
      for (const m of t.porMaterial) {
        const mat = porCodigoDeMaterial?.get(m.itemCode);
        const kg = massaKg(m.volumeM3, mat);
        const custo = mat ? custoDe(mat, { areaM2: m.areaFaceM2, volumeM3: m.volumeM3 }) : null;
        add({ grupo: 'Material', item: m.descricao || mat?.nome || m.itemCode || 'Sem material', valor: m.volumeM3, unidade: 'm³', detalhe: `${fmt(m.areaFaceM2)} m² de face · função ${m.funcao}${kg != null ? ` · ≈ ${Math.round(kg).toLocaleString('pt-BR')} kg` : ''}${custo ? ` · R$ ${fmt(custo)}` : ''}${m.itemCode && !mat && porCodigoDeMaterial ? ' · fora da biblioteca' : ''}` });
      }
      // MODELOS DE PAREDE (13/12/2026): m² de uma face por modelo — só quando alguma parede tem modelo.
      for (const g of totaisPorModeloDeParede(quant.paredes)) {
        add({ grupo: 'Modelo de parede', item: g.modelo ?? 'Sem modelo', valor: g.areaFaceM2, unidade: 'm²', detalhe: `${g.paredes} parede(s) · ${fmt(g.comprimentoM)} m · uma face, descontadas as aberturas` });
      }
      add({ grupo: 'Arquitetura', item: 'Rodapé', valor: t.comprimentoRodapeM, unidade: 'm', detalhe: 'Perímetro interno menos os vãos de porta; zero onde o ambiente declarou "sem rodapé"' });
      // ACABAMENTOS DECLARADOS (E7.2): piso e forro por material (m² e m³), rodapé declarado por material (m).
      for (const m of t.porAcabamento ?? []) {
        const escopo = m.escopo === 'PISO' ? 'Piso' : m.escopo === 'FORRO' ? 'Forro' : m.escopo === 'REVESTIMENTO' ? 'Revestimento de parede' : 'Rodapé';
        add({
          grupo: 'Acabamento',
          item: `${escopo} · ${m.descricao || m.itemCode || 'sem material'}`,
          valor: m.escopo === 'RODAPE' ? m.comprimentoM : m.areaM2,
          unidade: m.escopo === 'RODAPE' ? 'm' : 'm²',
          detalhe: (() => {
            const mat = porCodigoDeMaterial?.get(m.itemCode);
            const kg = m.escopo === 'RODAPE' ? null : massaKg(m.volumeM3, mat);
            const custo = mat ? custoDe(mat, { areaM2: m.areaM2, volumeM3: m.volumeM3, comprimentoM: m.comprimentoM }) : null;
            const extra = `${kg != null ? ` · ≈ ${Math.round(kg).toLocaleString('pt-BR')} kg` : ''}${custo ? ` · R$ ${fmt(custo)}` : ''}`;
            return m.escopo === 'RODAPE' ? `${fmt(m.areaM2)} m² (comprimento × altura declarada) · ${m.ambientes} ambiente(s)${extra}` : `${fmt(m.volumeM3)} m³ · função ${m.funcao ?? '—'} · ${m.ambientes} ambiente(s)${extra}`;
          })(),
        });
      }
      add({ grupo: 'Arquitetura', item: 'Aberturas', valor: t.areaAberturasM2, unidade: 'm²', detalhe: `${t.portas} porta(s), ${t.janelas} janela(s)` });
      // FASES DE REFORMA (E10.2): o que se demole e o que fica, à parte — os totais acima são só do que é NOVO.
      if (t.demolicao && t.demolicao.paredes + t.demolicao.aberturas + t.demolicao.estruturas > 0) {
        add({ grupo: 'Demolição', item: 'Alvenaria a demolir', valor: t.demolicao.volumeAlvenariaM3, unidade: 'm³', detalhe: `${t.demolicao.paredes} parede(s) · ${fmt(t.demolicao.areaParedeM2)} m² de face · ${fmt(t.demolicao.comprimentoParedeM)} m` });
        if (t.demolicao.aberturas > 0) add({ grupo: 'Demolição', item: 'Esquadrias a remover', valor: t.demolicao.aberturas, unidade: 'un', detalhe: `${fmt(t.demolicao.areaAberturasM2)} m²` });
        if (t.demolicao.estruturas > 0) add({ grupo: 'Demolição', item: 'Concreto a demolir', valor: t.demolicao.volumeConcretoM3, unidade: 'm³', detalhe: `${t.demolicao.estruturas} peça(s)` });
      }
      if (t.existente && t.existente.paredes + t.existente.aberturas + t.existente.estruturas > 0) {
        add({ grupo: 'Demolição', item: 'Existente que fica (fora do orçamento)', valor: t.existente.comprimentoParedeM, unidade: 'm', detalhe: `${t.existente.paredes} parede(s) · ${t.existente.aberturas} esquadria(s) · ${t.existente.estruturas} peça(s) estrutural(is)` });
      }
      // GUARDA-CORPOS (E7.3): metros por tipo e a lista por material/item.
      if ((t.comprimentoGuardaCorpoM ?? 0) > 0) add({ grupo: 'Arquitetura', item: 'Guarda-corpo', valor: t.comprimentoGuardaCorpoM, unidade: 'm', detalhe: 'Comprimento das polilinhas (NBR 14718: h ≥ 1,10 m)' });
      if ((t.comprimentoCorrimaoM ?? 0) > 0) add({ grupo: 'Arquitetura', item: 'Corrimão', valor: t.comprimentoCorrimaoM, unidade: 'm', detalhe: 'Comprimento das polilinhas (NBR 9050: 0,80–0,92 m)' });
      for (const g of t.porGuardaCorpo ?? []) {
        add({ grupo: 'Acabamento', item: `${g.tipo === 'CORRIMAO' ? 'Corrimão' : 'Guarda-corpo'} · ${g.material.toLowerCase()}${g.descricao || g.itemCode ? ` · ${g.descricao || g.itemCode}` : ''}`, valor: g.comprimentoM, unidade: 'm', detalhe: `${fmt(g.areaM2)} m² (comprimento × altura) · ${g.pecas} peça(s)${g.itemCode ? '' : ' · sem item de catálogo'}` });
      }
    }
    if (quant.estruturas.length > 0) {
      if (t.volumeConcretoPilarM3 > 0) add({ grupo: 'Estrutura', item: 'Concreto — pilares', valor: t.volumeConcretoPilarM3, unidade: 'm³', detalhe: `${fmt(t.areaFormaPilarM2)} m² de fôrma`, forte: true });
      if (t.volumeConcretoVigaM3 > 0) add({ grupo: 'Estrutura', item: 'Concreto — vigas', valor: t.volumeConcretoVigaM3, unidade: 'm³', detalhe: `${fmt(t.areaFormaVigaM2)} m² de fôrma`, forte: true });
      if (t.volumeConcretoLajeM3 > 0) add({ grupo: 'Estrutura', item: 'Concreto — lajes', valor: t.volumeConcretoLajeM3, unidade: 'm³', detalhe: `${fmt(t.areaLajeM2)} m² de laje`, forte: true });
      if (t.volumeConcretoFundacaoM3 > 0) add({ grupo: 'Estrutura', item: 'Concreto — fundação', valor: t.volumeConcretoFundacaoM3, unidade: 'm³', detalhe: `${fmt(t.areaFormaFundacaoM2)} m² de fôrma`, forte: true });
      if (t.estacas > 0) add({ grupo: 'Estrutura', item: 'Estacas', valor: t.comprimentoEstacasM, unidade: 'm', detalhe: `${t.estacas} un · comprimento perfurado` });
      if (t.pilares > 0 || t.blocosCoroamento > 0) add({ grupo: 'Estrutura', item: 'Peças', valor: t.pilares + t.blocosCoroamento, unidade: 'un', detalhe: `${t.pilares} pilar(es), ${t.blocosCoroamento} bloco(s)` });
      if (armadura && armadura.totais.totalKg > 0) {
        const a = armadura.totais;
        if (a.pilarKg > 0) add({ grupo: 'Aço', item: 'Aço — pilares', valor: a.pilarKg, unidade: 'kg', detalhe: `${fmt(a.taxaPilarKgM3)} kg/m³` });
        if (a.vigaKg > 0) add({ grupo: 'Aço', item: 'Aço — vigas', valor: a.vigaKg, unidade: 'kg', detalhe: `${fmt(a.taxaVigaKgM3)} kg/m³` });
        if (a.lajeKg > 0) add({ grupo: 'Aço', item: 'Aço — lajes', valor: a.lajeKg, unidade: 'kg', detalhe: `${fmt(a.taxaLajeKgM3)} kg/m³` });
        if (a.fundacaoKg > 0) add({ grupo: 'Aço', item: 'Aço — fundação', valor: a.fundacaoKg, unidade: 'kg', detalhe: `${fmt(a.taxaFundacaoKgM3)} kg/m³` });
        add({ grupo: 'Aço', item: 'Aço — total (esquemático)', valor: a.totalKg, unidade: 'kg', detalhe: `CA-50 ${fmt(a.ca50Kg)} kg · CA-60 ${fmt(a.ca60Kg)} kg`, forte: true });
      }
    }
    // INSTALAÇÕES (18/09/2026): tubo por disciplina e DN, pontos por classificação,
    // conexões deduzidas dos encontros — as linhas de compra da rede.
    for (const b of t.porBitola ?? []) {
      add({ grupo: 'Instalações', item: b.secaoCalha ? `${nomeDaCalha(b.secaoCalha, b.bitolaMm)} · ${ROTULO_DA_DISCIPLINA.PLUVIAL}` : `${ROTULO_DA_DISCIPLINA[b.disciplina as DisciplinaDeRede] ?? b.disciplina} ${medidaDaBitola(b)}${nomeDoMaterial(b.material)}`, valor: b.comprimentoM, unidade: 'm', detalhe: `${b.trechos} trecho(s), comprimento real` });
    }
    for (const p of t.porTerminal ?? []) {
      // E0.3 (29/09/2026): os pontos ELÉTRICOS entram no Resumo — antes ficavam só na aba Instalações.
      // O terminal MECÂNICO (P2.2) não tem taxonomia: o nome em texto (Difusor, Grelha) É a classificação.
      const mecanico = p.disciplina === 'MECANICA';
      const nome = p.classificacao ? (ROTULO_DO_PONTO_HIDRAULICO[p.classificacao as TipoDePontoHidraulico] ?? ROTULO_DO_PONTO_ELETRICO[p.classificacao as TipoDePontoEletrico] ?? p.tipo) : mecanico ? p.tipo : `${p.tipo} (sem tipo)`;
      add({ grupo: 'Instalações', item: `${nome}${p.especificacao ? ` (${p.especificacao})` : ''} · ${ROTULO_DA_DISCIPLINA[p.disciplina as DisciplinaDeRede] ?? p.disciplina}`, valor: p.quantidade, unidade: 'un', detalhe: p.classificacao ? 'ponto classificado' : mecanico ? 'terminal de ar' : 'a classificar' });
    }
    for (const c of t.porConexao ?? []) {
      add({ grupo: 'Instalações', item: `${ROTULO_DA_CONEXAO[c.tipo]} DN ${c.bitolaMm}${c.paraMm != null ? `→${c.paraMm}` : ''} · ${ROTULO_DA_DISCIPLINA[c.disciplina as DisciplinaDeRede] ?? c.disciplina}`, valor: c.quantidade, unidade: 'un', detalhe: `${c.derivadas} deduzida(s) dos encontros${c.manuais ? ` + ${c.manuais} manual(is)` : ''}` });
    }
    // ELÉTRICA (E0.3, quant-1.19.0): fio por seção, quadros, disjuntores e DR.
    for (const c of t.porCondutor ?? []) {
      add({ grupo: 'Instalações', item: `Condutor ${ROTULO_DO_CONDUTOR[c.tipo]}${c.secaoMm2 != null ? ` ${String(c.secaoMm2).replace('.', ',')} mm²` : ' (circuito sem seção)'} · Elétrica`, valor: c.comprimentoM, unidade: 'm', detalhe: `${c.trechos} eletroduto(s) · fiação derivada × comprimento real` });
    }
    if ((t.quadros ?? 0) > 0) add({ grupo: 'Instalações', item: 'Quadros de distribuição', valor: t.quadros, unidade: 'un', detalhe: (t.porQuadro ?? []).map((q) => `${q.nome}: ${q.circuitos} circ.`).join(' · ') });
    for (const d of t.porDisjuntor ?? []) {
      add({ grupo: 'Instalações', item: `Disjuntor ${d.inA != null ? `${d.inA} A` : '(In não declarado)'}${d.curva ? ` curva ${d.curva}` : ''}${d.icnKa != null ? ` · ${String(d.icnKa).replace('.', ',')} kA` : ''}`, valor: d.quantidade, unidade: 'un', detalhe: 'um por circuito — In e curva declarados, Icn do quadro' });
    }
    if ((t.drs ?? 0) > 0) add({ grupo: 'Instalações', item: 'DR 30 mA', valor: t.drs, unidade: 'un', detalhe: 'circuitos com DR declarado' });
    return linhas;
  }, [quant, armadura, fmt, t]);

  const acoDe = (structuralId: string) => armadura?.pecas.find((p) => p.structuralId === structuralId);

  // INSTALAÇÕES (18/09/2026: *"incluir hidráulica no quantitativo"*): as linhas
  // de compra da rede — tubo por disciplina e DN, ponto por classificação,
  // conexão por tipo × DN —, com filtro por disciplina. É a mesma conta do
  // orçamento (`COMPRIMENTO_TUBO_*`, `CONTAGEM_PONTOS_HIDRAULICOS`, `CONTAGEM_CONEXOES`).
  const [disciplinaFiltro, setDisciplinaFiltro] = useState<'' | DisciplinaDeRede>('');
  // POR PAVIMENTO (28/09/2026, E0.2 do roadmap hidrossanitário): o mesmo filtro
  // das outras abas recorta a rede; sem filtro, o total do quantitativo.
  const redeVisivel = useMemo(() => redeDoPavimento(model, quant, pavimentoFiltro || null), [model, quant, pavimentoFiltro]);
  const instalacoes = useMemo<LinhaDeInstalacao[]>(() => {
    const nomeDaDisciplina = (d: string) => ROTULO_DA_DISCIPLINA[d as DisciplinaDeRede] ?? d;
    const linhas: LinhaDeInstalacao[] = [];
    const t = redeVisivel;
    for (const b of t.porBitola ?? []) {
      // E6.4: a calha é linha própria, pelo nome da seção (quant-1.18.0 já as separa).
      const item = b.secaoCalha ? nomeDaCalha(b.secaoCalha, b.bitolaMm) : `${b.disciplina === 'ELETRICA' ? 'Eletroduto' : `Tubo ${nomeDaDisciplina(b.disciplina).toLowerCase()}`}${nomeDoMaterial(b.material)}`;
      // E9.1 (climatização): a seção (L×A, sucção, isolamento) na chave e no nome — dois dutos 600×300 e 600×400 eram a MESMA chave React.
      const secao = b.alturaDutoMm != null || b.bitolaSuccaoMm != null || b.isolamentoMm ? ` ${medidaDaBitola(b)}` : '';
      linhas.push({ chave: `tubo:${b.disciplina}:${b.material ?? ''}:${b.secaoCalha ?? ''}:${b.bitolaMm}:${b.alturaDutoMm ?? ''}:${b.bitolaSuccaoMm ?? ''}:${b.isolamentoMm ?? ''}:${b.itemCode ?? ''}`, familia: b.secaoCalha ? 'Calha' : b.disciplina === 'MECANICA' ? 'Duto' : 'Tubo', disciplina: b.disciplina as DisciplinaDeRede, item: `${item}${secao}${b.itemCode ? ` · ${b.itemCode}` : ''}`, dnMm: b.bitolaMm, quantidade: b.comprimentoM, unidade: 'm', detalhe: `${b.trechos} trecho(s) · comprimento real${b.secaoCalha ? ', com o caimento' : ', com prumadas e caimento'}` });
    }
    // ELÉTRICA (E0.3): fio por seção do pavimento; quadros, disjuntores e DR do quadro que está no pavimento.
    for (const c of t.porCondutor ?? []) {
      linhas.push({ chave: `condutor:${c.tipo}:${c.secaoMm2 ?? ''}`, familia: 'Condutor', disciplina: 'ELETRICA', item: `Condutor ${ROTULO_DO_CONDUTOR[c.tipo]}${c.secaoMm2 != null ? ` ${String(c.secaoMm2).replace('.', ',')} mm²` : ' (circuito sem seção declarada)'}`, dnMm: null, quantidade: c.comprimentoM, unidade: 'm', detalhe: `${c.trechos} eletroduto(s) · fiação derivada (fase, neutro, retorno, terra) × comprimento real` });
    }
    for (const q of (quant.totais.porQuadro ?? []).filter((x) => !pavimentoFiltro || x.levelId === pavimentoFiltro)) {
      linhas.push({ chave: `quadro:${q.quadroId}`, familia: 'Quadro', disciplina: 'ELETRICA', item: `Quadro ${q.nome}`, dnMm: null, quantidade: 1, unidade: 'un', detalhe: `${q.circuitos} circuito(s) · ${q.pontos} ponto(s) · ${q.eletrodutoM.toFixed(1)} m de eletroduto · ${q.condutorM.toFixed(1)} m de fio` });
      for (const d of q.porDisjuntor) {
        linhas.push({ chave: `disjuntor:${q.quadroId}:${d.inA ?? ''}:${d.curva ?? ''}`, familia: 'Disjuntor', disciplina: 'ELETRICA', item: `Disjuntor ${d.inA != null ? `${d.inA} A` : '(In não declarado)'}${d.curva ? ` curva ${d.curva}` : ''}${d.icnKa != null ? ` · ${String(d.icnKa).replace('.', ',')} kA` : ''} · ${q.nome}`, dnMm: null, quantidade: d.quantidade, unidade: 'un', detalhe: 'um por circuito — In e curva declarados, Icn do quadro' });
      }
      if (q.drs > 0) linhas.push({ chave: `dr:${q.quadroId}`, familia: 'DR', disciplina: 'ELETRICA', item: `DR 30 mA · ${q.nome}`, dnMm: null, quantidade: q.drs, unidade: 'un', detalhe: 'circuitos com DR declarado' });
    }
    // A CAIXA D'ÁGUA por volume (E0.2): é assim que se compra.
    for (const r of reservatoriosPorVolume(model, pavimentoFiltro || null)) {
      linhas.push({ chave: `reservatorio:${r.volumeL ?? ''}`, familia: 'Reservatório', disciplina: 'AGUA_FRIA', item: `Caixa d'água${r.volumeL != null ? ` ${r.volumeL.toLocaleString('pt-BR')} L` : ' (volume não informado)'}`, dnMm: null, quantidade: r.quantidade, unidade: 'un', detalhe: 'reservatório, pelo volume' });
    }
    for (const p of t.porTerminal ?? []) {
      if (p.classificacao === 'RESERVATORIO') continue;
      const nome = p.classificacao
        ? (ROTULO_DO_PONTO_HIDRAULICO[p.classificacao as TipoDePontoHidraulico] ?? ROTULO_DO_PONTO_ELETRICO[p.classificacao as TipoDePontoEletrico] ?? p.classificacao)
        : `${p.tipo} (sem tipo)`;
      // quant-1.24/1.25: a especificação separa compras do mesmo tipo — e a chave também (extintores e evaporadoras repetiam a chave).
      linhas.push({ chave: `ponto:${p.disciplina}:${p.classificacao ?? p.tipo}:${p.especificacao ?? ''}:${p.itemCode ?? ''}`, familia: familiaDoPonto(p.classificacao), disciplina: p.disciplina as DisciplinaDeRede, item: `${nome}${p.especificacao ? ` (${p.especificacao})` : ''}${p.itemCode ? ` · ${p.itemCode}` : ''}`, dnMm: null, quantidade: p.quantidade, unidade: 'un', detalhe: p.classificacao ? 'ponto classificado' : p.disciplina === 'MECANICA' ? 'terminal de ar' : 'a classificar — escolha o tipo no painel do ponto' });
    }
    for (const c of t.porConexao ?? []) {
      linhas.push({ chave: `conexao:${c.disciplina}:${c.tipo}:${c.bitolaMm}:${c.paraMm ?? ''}`, familia: 'Conexão', disciplina: c.disciplina as DisciplinaDeRede, item: `${ROTULO_DA_CONEXAO[c.tipo]}${c.paraMm != null ? ` ${c.bitolaMm}→${c.paraMm}` : ''}`, dnMm: c.bitolaMm, quantidade: c.quantidade, unidade: 'un', detalhe: `${c.derivadas} deduzida(s) dos encontros${c.manuais ? ` + ${c.manuais} manual(is)` : ''}` });
    }
    return linhas;
  }, [redeVisivel, model, pavimentoFiltro]);
  const instalacoesVisiveis = useMemo(
    () => (disciplinaFiltro ? instalacoes.filter((l) => l.disciplina === disciplinaFiltro) : instalacoes),
    [instalacoes, disciplinaFiltro],
  );
  const disciplinasPresentes = [...new Set(instalacoes.map((l) => l.disciplina))];
  const conflitantes = quant.sobreposicoes.filter((s) => s.quemCede === 'NINGUEM').length;

  // COMPONENTES (08/12/2026): leitura do quantitativo + detalhes do modelo — ver `blueprintQuadroDeComponentes`.
  const componentes = useMemo(() => quadroDeComponentes(model, quant, rotuloDoUso), [model, quant, rotuloDoUso]);

  const abas: TabsBarItem<AbaDosQuantitativos>[] = [
    { id: 'resumo', label: 'Resumo', badge: resumo.length },
    { id: 'componentes', label: 'Componentes', badge: componentes.reduce((t, l) => t + l.quantidade, 0) },
    { id: 'ambientes', label: 'Por ambiente', badge: quant.ambientes.length },
    { id: 'estruturas', label: 'Por peça estrutural', badge: quant.estruturas.length },
    { id: 'pavimentos', label: 'Por pavimento', badge: pavimentos.length },
    { id: 'instalacoes', label: 'Instalações', badge: instalacoes.length },
    { id: 'sobreposicoes', label: 'Sobreposições', badge: conflitantes > 0 ? `${conflitantes} !` : quant.sobreposicoes.length },
  ];

  const vazio = quant.ambientes.length === 0 && quant.estruturas.length === 0;

  // ENVIAR AO ORÇAMENTO (F2): só a versão PUBLICADA vira linha — o rascunho que difere dela não.
  const motivoSemEnvio =
    revisao === 0
      ? 'Publique uma versão para enviar — o orçamento não cita rascunho'
      : dirty
        ? `Publique a versão para enviar — o desenho mudou desde a revisão ${revisao}`
        : null;
  // Azul sólido só quando é a única ação do cartão: com "Gerar oficial" na tela, o azul é dele (§17).
  const enviarEhPrimario = revisao > 0 && !!oficial;
  const botaoEnviar = onEnviarAoOrcamento && (
    <span className="shrink-0" title={motivoSemEnvio ?? 'Destino e de-para da planta, e o atalho para a tela do levantamento no orçamento da Engenharia'}>
      <button
        type="button"
        onClick={onEnviarAoOrcamento}
        disabled={!!motivoSemEnvio}
        className={`inline-flex h-9 items-center gap-2 rounded-[6px] px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
          enviarEhPrimario ? 'bg-blue-600 text-white hover:bg-blue-700' : 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
        }`}
      >
        <Send className="h-4 w-4" />
        Enviar ao orçamento
      </button>
    </span>
  );

  return (
    <div className="space-y-4">
      {/* OFICIAL × AO VIVO. A distinção é o ponto: o orçamento cita o oficial. */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-slate-200 bg-white p-4" data-testid="quantitativo-oficial">
        <div className="min-w-0 flex-[1_1_20rem]">
        {revisao === 0 ? (
          <p className="text-sm text-slate-600">
            Do desenho atual (política {quant.policy.version}). Publique uma versão para gerar o quantitativo oficial — o orçamento não cita rascunho.
          </p>
        ) : oficial ? (
          <>
            <p className="text-sm text-emerald-700">
              <strong>Oficial da revisão {revisao}</strong> gerado em {new Date(oficial.computed_at).toLocaleDateString('pt-BR')} · política {quant.policy.version}.
            </p>
            {dirty && (
              <p className="mt-1 text-sm text-amber-700">
                O desenho mudou desde então. Publique de novo para gerar o oficial da próxima revisão.
              </p>
            )}
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              A revisão {revisao} ainda não tem quantitativo oficial · política {quant.policy.version}.
            </p>
            <button
              type="button"
              onClick={onGerar}
              disabled={gerando}
              className="inline-flex h-9 items-center gap-2 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <Calculator className="h-4 w-4" />
              {gerando ? 'Gerando…' : 'Gerar oficial'}
            </button>
          </div>
        )}
        </div>
        {botaoEnviar}
      </div>

      <TabsBar tabs={abas} value={aba} onChange={setAba}>
        <span className="text-xs text-slate-500">
          {vazio
            ? 'Nenhum ambiente fechado — sem contorno fechado não há área para quantificar.'
            : `Piso ${fmt(t.areaPisoM2)} m² · alvenaria ${fmt(t.volumeAlvenariaM3)} m³ · concreto ${fmt(
                t.volumeConcretoPilarM3 + t.volumeConcretoVigaM3 + t.volumeConcretoLajeM3 + t.volumeConcretoFundacaoM3,
              )} m³${armadura && armadura.totais.totalKg > 0 ? ` · aço ${fmt(armadura.totais.totalKg)} kg` : ''}`}
        </span>
      </TabsBar>

      {aba === 'resumo' && avaliacao && onAbrirAvaliacao && <CartaoDaAvaliacao avaliacao={avaliacao} onAbrir={onAbrirAvaliacao} />}
      {aba === 'resumo' && (
        <StandardTable<LinhaDoResumo>
          columns={COLUNAS_RESUMO}
          storageKey="blueprint:quantitativosResumo"
          rows={resumo}
          rowKey={(l) => l.chave}
          renderCell={(key, l) => {
            switch (key) {
              case 'grupo':
                return <span className="text-xs font-medium uppercase tracking-wide text-slate-500">{l.grupo}</span>;
              case 'item':
                return <span className={`text-sm ${l.forte ? 'font-semibold text-gray-900' : 'text-gray-700'} ${l.grupo === 'Material' ? 'pl-4' : ''}`}>{l.grupo === 'Material' ? '↳ ' : ''}{l.item}</span>;
              case 'valor':
                // Contagem em unidades é inteira — "1,00 un" seria precisão que não existe.
                return <span className={`block text-right text-sm tabular-nums ${l.forte ? 'font-semibold text-gray-900' : 'text-gray-700'}`}>{l.unidade === 'un' ? l.valor.toLocaleString('pt-BR') : fmt(l.valor)}</span>;
              case 'unidade':
                return <span className="text-sm text-gray-500">{l.unidade}</span>;
              case 'detalhe':
                return <span className="text-xs text-gray-500">{l.detalhe}</span>;
              default:
                return null;
            }
          }}
          sortValue={(key, l) => (key === 'valor' ? l.valor : (l as unknown as Record<string, string>)[key])}
          searchText={(l) => `${l.grupo} ${l.item} ${l.detalhe}`}
          searchPlaceholder="Buscar grandeza..."
          empty={{
            title: 'Nenhum ambiente fechado',
            subtitle: 'Sem contorno fechado não há área para quantificar. Feche o contorno das paredes ou lance a estrutura.',
          }}
        />
      )}

      {aba === 'componentes' && (
        <StandardTable<LinhaDoQuadroDeComponentes>
          columns={COLUNAS_COMPONENTES}
          storageKey="blueprint:quantitativosComponentes"
          rows={componentes}
          rowKey={(l) => l.chave}
          renderCell={(key, l) => {
            switch (key) {
              case 'tipo':
                return <span className="text-sm font-medium text-gray-800">{l.tipo}</span>;
              case 'modelo':
                return l.modelo ? <span className="text-sm text-gray-700">{l.modelo}</span> : <span className="text-sm text-gray-300">—</span>;
              case 'medidas':
                return <span className="text-sm tabular-nums text-gray-700">{l.medidas}</span>;
              case 'quantidade':
                return <span className="block text-right text-sm font-semibold tabular-nums text-gray-900">{l.quantidade.toLocaleString('pt-BR')} un</span>;
              case 'total':
                return <span className="block text-right text-sm tabular-nums text-gray-700">{l.total}</span>;
              case 'onde':
                return <span className="text-sm text-gray-600">{l.onde || '—'}</span>;
              default:
                return null;
            }
          }}
          sortValue={(key, l) => (key === 'quantidade' ? l.quantidade : (l as unknown as Record<string, string>)[key])}
          searchText={(l) => `${l.grupo} ${l.tipo} ${l.modelo} ${l.medidas} ${l.onde}`}
          searchPlaceholder="Buscar componente..."
          onRowClick={onSelecionarPeca ? (l) => l.ids[0] && onSelecionarPeca(l.ids[0]) : undefined}
          agrupamento={{
            // Qualquer coluna (09/12/2026): a chave é o MESMO texto que a célula mostra.
            opcoes: [{ value: 'grupo', label: 'Grupo' }, ...COLUNAS_COMPONENTES.map((c) => ({ value: c.key, label: c.label }))],
            chave: (campo, l) => {
              const texto = textoDoComponenteNaColuna(campo, l);
              return texto ? { key: texto, label: texto } : null;
            },
            semRotulo: (campo) => SEM_ROTULO_DO_COMPONENTE[campo] ?? 'Sem grupo',
            padrao: 'grupo',
            title: 'Agrupar os componentes',
            valor: (l) => l.quantidade,
            formatarTotal: (n) => `${n.toLocaleString('pt-BR')} un`,
            tituloTotal: 'Soma das peças do grupo',
          }}
          empty={{
            title: 'Nenhum componente novo no desenho',
            subtitle: 'Portas, janelas, varandas, guarda-corpos, escadas, móveis, vagas e muros aparecem aqui assim que forem desenhados (o existente e o demolido ficam no Resumo).',
          }}
        />
      )}

      {aba === 'ambientes' && (
        <StandardTable<Quant['ambientes'][number] & { indice: number; peDireitoM: number; volumeM3: number }>
          columns={COLUNAS_AMBIENTE}
          storageKey="blueprint:quantitativosAmbientes"
          rows={ambientesVisiveis}
          rowKey={(a) => a.spaceId}
          filters={filtroDePavimento}
          renderCell={(key, a) => {
            switch (key) {
              case 'nome':
                return <span className="text-sm font-medium text-gray-800">{a.nome ?? `Ambiente ${a.indice}`}</span>;
              case 'pavimento':
                return <span className="text-sm text-gray-600">{pavimentoDe(a.spaceId)}</span>;
              case 'areaPisoM2':
                return <span className="block text-right text-sm font-semibold tabular-nums text-gray-900">{fmt(a.areaPisoM2)}</span>;
              case 'areaEixoM2':
                return num(fmt, a.areaEixoM2);
              case 'areaEstruturaM2':
                // Só quando há desconto: "− 0,00" em todo ambiente sem pilar ensinaria a ignorar a coluna.
                return a.areaEstruturaM2 > 0 ? <span className="block text-right text-sm tabular-nums text-gray-700">− {fmt(a.areaEstruturaM2)}</span> : <span className="block text-right text-sm text-gray-300">—</span>;
              case 'comprimentoRodapeM':
                return num(fmt, a.comprimentoRodapeM);
              case 'piso': {
                const topo = a.piso?.camadas[a.piso.camadas.length - 1];
                return topo ? <span className="text-xs text-gray-700">{topo.descricao || topo.funcao.toLowerCase()} · {Math.round(a.piso!.camadas.reduce((s, c) => s + c.espessuraM, 0) * 1000)} mm</span> : <span className="text-xs text-gray-300">—</span>;
              }
              case 'forro': {
                const face = a.forro?.camadas[0];
                return face ? <span className="text-xs text-gray-700">{face.descricao || face.funcao.toLowerCase()}{a.forro!.rebaixoM ? ` · rebaixo ${fmt(a.forro!.rebaixoM)} m` : ' · colado'}</span> : <span className="text-xs text-gray-300">—</span>;
              }
              case 'rodapeDeclarado':
                return a.rodapeDeclarado === null ? <span className="text-xs text-gray-700">sem rodapé</span> : a.rodapeDeclarado ? <span className="text-xs text-gray-700">{a.rodapeDeclarado.descricao || a.rodapeDeclarado.itemCode || 'declarado'} · {Math.round(a.rodapeDeclarado.alturaMm / 10)} cm</span> : <span className="text-xs text-gray-300">política</span>;
              case 'peDireitoM':
                return num(fmt, a.peDireitoM);
              case 'volumeM3':
                return num(fmt, a.volumeM3);
              case 'formulaAreaPiso':
                return <span className="text-xs italic text-gray-400">{a.formulaAreaPiso}</span>;
              default:
                return null;
            }
          }}
          sortValue={(key, a) =>
            key === 'nome' ? a.nome ?? `Ambiente ${a.indice}` : key === 'pavimento' ? pavimentoDe(a.spaceId) : (a as unknown as Record<string, number>)[key]
          }
          searchText={(a) => `${a.nome ?? ''} ${pavimentoDe(a.spaceId)} ${a.formulaAreaPiso}`}
          searchPlaceholder="Buscar ambiente..."
          empty={{ title: 'Nenhum ambiente fechado', subtitle: 'Feche o contorno das paredes para o ambiente nascer.' }}
          renderTotals={(n) => (
            <tr className="border-t border-gray-200 bg-white text-sm font-semibold text-gray-700">
              <td colSpan={n} className="px-6 py-2.5">
                <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <span>Total {pavimentoFiltro ? 'do pavimento' : 'dos ambientes'}</span>
                  <span className="tabular-nums">
                    piso {fmt(ambientesVisiveis.reduce((s, a) => s + a.areaPisoM2, 0))} m² · rodapé{' '}
                    {fmt(ambientesVisiveis.reduce((s, a) => s + a.comprimentoRodapeM, 0))} m
                  </span>
                </span>
              </td>
            </tr>
          )}
        />
      )}

      {aba === 'estruturas' && (
        <StandardTable<Quant['estruturas'][number] & { indice: number }>
          columns={COLUNAS_ESTRUTURA}
          storageKey="blueprint:quantitativosEstruturas"
          rows={estruturasVisiveis}
          rowKey={(s) => s.structuralId}
          filters={filtroDePavimento}
          renderCell={(key, s) => {
            const aco = acoDe(s.structuralId);
            switch (key) {
              case 'rotulo':
                return <span className="text-sm font-medium text-gray-800">{s.rotulo || `${nomeDoTipoEstrutural(s.kind)} ${s.indice}`}</span>;
              case 'tipo':
                return <span className="text-sm text-gray-700">{nomeDoTipoEstrutural(s.kind)}</span>;
              case 'pavimento':
                return <span className="text-sm text-gray-600">{pavimentoDe(s.structuralId)}</span>;
              case 'volumeConcretoM3':
                return <span className="block text-right text-sm font-semibold tabular-nums text-gray-900">{fmt(s.volumeConcretoM3)}</span>;
              case 'areaFormaM2':
                return num(fmt, s.areaFormaM2);
              case 'kg':
                return aco ? num(fmt, aco.kg) : <span className="block text-right text-sm text-gray-300">—</span>;
              case 'aco':
                return <span className="text-xs text-gray-500">{aco?.descricao ?? ''}</span>;
              case 'formula':
                // A FÓRMULA junto do número (RF-121): um volume que não diz de onde veio não se confere.
                return <span className="text-xs italic text-gray-400">{s.formula}</span>;
              default:
                return null;
            }
          }}
          sortValue={(key, s) => {
            if (key === 'rotulo') return s.rotulo || s.structuralId;
            if (key === 'tipo') return nomeDoTipoEstrutural(s.kind);
            if (key === 'pavimento') return pavimentoDe(s.structuralId);
            if (key === 'kg') return acoDe(s.structuralId)?.kg ?? 0;
            return (s as unknown as Record<string, number>)[key];
          }}
          searchText={(s) => `${s.rotulo} ${nomeDoTipoEstrutural(s.kind)} ${pavimentoDe(s.structuralId)} ${s.formula}`}
          searchPlaceholder="Buscar peça..."
          onRowClick={onSelecionarPeca ? (s) => onSelecionarPeca(s.structuralId) : undefined}
          empty={{ title: 'Nenhuma peça estrutural na planta', subtitle: 'Lance pilares, vigas, lajes ou fundações (aba Estrutural).' }}
          renderTotals={(n) => (
            <tr className="border-t border-gray-200 bg-white text-sm font-semibold text-gray-700">
              <td colSpan={n} className="px-6 py-2.5">
                <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <span>Total {pavimentoFiltro ? 'do pavimento' : 'da estrutura'}</span>
                  <span className="tabular-nums">
                    {fmt(estruturasVisiveis.reduce((a, s) => a + s.volumeConcretoM3, 0))} m³ · {fmt(estruturasVisiveis.reduce((a, s) => a + s.areaFormaM2, 0))} m² fôrma
                    {armadura ? ` · ${fmt(estruturasVisiveis.reduce((a, s) => a + (acoDe(s.structuralId)?.kg ?? 0), 0))} kg` : ''}
                  </span>
                </span>
              </td>
            </tr>
          )}
        />
      )}

      {aba === 'pavimentos' && (
        <StandardTable<QuantitativoDoPavimento>
          columns={COLUNAS_PAVIMENTO}
          storageKey="blueprint:quantitativosPavimentos"
          rows={pavimentos}
          rowKey={(p) => p.levelId}
          renderCell={(key, p) => {
            switch (key) {
              case 'nome':
                return <span className="text-sm font-medium text-gray-800">{p.nome}</span>;
              case 'elevationMm':
                return <span className="block text-right text-sm tabular-nums text-gray-600">{(p.elevationMm / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>;
              case 'ambientes':
              case 'pecas':
                return <span className="block text-right text-sm tabular-nums text-gray-700">{p[key]}</span>;
              case 'areaPisoM2':
              case 'volumeConcretoM3':
                return <span className="block text-right text-sm font-semibold tabular-nums text-gray-900">{fmt(p[key])}</span>;
              case 'aberturas':
                return <span className="block text-right text-xs tabular-nums text-gray-600">{p.portas} porta(s), {p.janelas} janela(s) · {fmt(p.areaAberturasM2)} m²</span>;
              case 'instalacoes':
                return <span className="block text-right text-xs tabular-nums text-gray-600">{fmt(p.tuboHidraulicoM)} m de tubo · {p.pontosHidraulicos} ponto(s) · {p.conexoesHidraulicas} conexão(ões) · {fmt(p.eletrodutoM)} m de eletroduto · {fmt(p.condutorM)} m de fio · {p.pontosEletricos} ponto(s) elétrico(s)</span>;
              case 'climatizacao':
                return (
                  <span className="block text-right text-xs tabular-nums text-gray-600">
                    {fmt(p.linhaFrigorigenaM)} m de linha · {fmt(p.drenoAcM)} m de dreno · {fmt(p.dutoM)} m de duto · {p.equipamentosClimatizacao} equipamento(s) · {p.terminaisDeAr} terminal(is) de ar
                  </span>
                );
              case 'areaConstruidaM2':
              case 'areaParedeDuasFacesM2':
              case 'volumeAlvenariaM3':
              case 'comprimentoRodapeM':
              case 'areaFormaM2':
              case 'acoKg':
                return num(fmt, p[key]);
              default:
                return null;
            }
          }}
          sortValue={(key, p) => (key === 'nome' ? p.nome : key === 'aberturas' ? p.portas + p.janelas : key === 'instalacoes' ? p.tuboHidraulicoM : key === 'climatizacao' ? p.linhaFrigorigenaM + p.dutoM : (p as unknown as Record<string, number>)[key])}
          searchText={(p) => p.nome}
          searchPlaceholder="Buscar pavimento..."
          empty={{ title: 'Nenhum pavimento', subtitle: 'Adicione um pavimento no painel Pavimentos.' }}
          renderTotals={(n) => (
            <tr className="border-t border-gray-200 bg-white text-sm font-semibold text-gray-700">
              <td colSpan={n} className="px-6 py-2.5">
                <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <span>Total dos pavimentos</span>
                  <span className="tabular-nums">
                    construída {fmt(t.areaConstruidaM2)} m² · piso {fmt(t.areaPisoM2)} m² · alvenaria {fmt(t.volumeAlvenariaM3)} m³ · concreto{' '}
                    {fmt(pavimentos.reduce((s, p) => s + p.volumeConcretoM3, 0))} m³
                    {armadura ? ` · aço ${fmt(pavimentos.reduce((s, p) => s + p.acoKg, 0))} kg` : ''}
                  </span>
                </span>
              </td>
            </tr>
          )}
        />
      )}

      {aba === 'instalacoes' && (
        <StandardTable<LinhaDeInstalacao>
          columns={COLUNAS_INSTALACAO}
          storageKey="blueprint:quantitativosInstalacoes"
          rows={instalacoesVisiveis}
          rowKey={(l) => l.chave}
          renderCell={(key, l) => {
            switch (key) {
              case 'familia':
                return <span className="text-xs font-medium uppercase tracking-wide text-slate-500">{l.familia}</span>;
              case 'disciplina':
                return <span className="text-sm text-gray-700">{ROTULO_DA_DISCIPLINA[l.disciplina] ?? l.disciplina}</span>;
              case 'item':
                return <span className="text-sm font-medium text-gray-800">{l.item}</span>;
              case 'dnMm':
                return <span className="block text-right text-sm tabular-nums text-gray-700">{l.dnMm ?? '—'}</span>;
              case 'quantidade':
                return <span className="block text-right text-sm font-semibold tabular-nums text-gray-900">{l.unidade === 'un' ? l.quantidade.toLocaleString('pt-BR') : fmt(l.quantidade)}</span>;
              case 'unidade':
                return <span className="text-sm text-gray-500">{l.unidade}</span>;
              case 'detalhe':
                return <span className="text-xs text-gray-500">{l.detalhe}</span>;
              default:
                return null;
            }
          }}
          sortValue={(key, l) => (key === 'quantidade' || key === 'dnMm' ? (l as unknown as Record<string, number>)[key] ?? 0 : key === 'disciplina' ? ROTULO_DA_DISCIPLINA[l.disciplina] : (l as unknown as Record<string, string>)[key])}
          searchText={(l) => `${l.familia} ${ROTULO_DA_DISCIPLINA[l.disciplina]} ${l.item} ${l.dnMm ?? ''} ${l.detalhe}`}
          searchPlaceholder="Buscar tubo, ponto ou conexão..."
          filters={
            filtroDePavimento || disciplinasPresentes.length > 1 ? (
              <>
                {filtroDePavimento}
                {disciplinasPresentes.length > 1 && (
                  <select
                    value={disciplinaFiltro}
                    onChange={(e) => setDisciplinaFiltro(e.target.value as '' | DisciplinaDeRede)}
                    aria-label="Filtrar por disciplina"
                    className="h-9 rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-gray-700 enabled:hover:border-gray-400"
                  >
                    <option value="">Todas as disciplinas</option>
                    {disciplinasPresentes.map((d) => (
                      <option key={d} value={d}>
                        {ROTULO_DA_DISCIPLINA[d]}
                      </option>
                    ))}
                  </select>
                )}
              </>
            ) : undefined
          }
          empty={{ title: 'Nenhuma instalação na planta', subtitle: 'Lance pontos e trechos em Elétrica ou Hidráulica — ou use os lançamentos automáticos.' }}
          renderTotals={(n) => (
            <tr className="border-t border-gray-200 bg-white text-sm font-semibold text-gray-700">
              <td colSpan={n} className="px-6 py-2.5">
                <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <span>
                    Total {disciplinaFiltro ? `— ${ROTULO_DA_DISCIPLINA[disciplinaFiltro]}` : 'das instalações'}
                    {pavimentoFiltro ? ` — ${model.levels.find((l) => l.id === pavimentoFiltro)?.name ?? ''}` : ''}
                  </span>
                  <span className="tabular-nums">
                    tubo {fmt(instalacoesVisiveis.filter((l) => l.familia === 'Tubo').reduce((s, l) => s + l.quantidade, 0))} m ·{' '}
                    {instalacoesVisiveis.filter((l) => l.familia === 'Ponto').reduce((s, l) => s + l.quantidade, 0)} ponto(s) ·{' '}
                    {instalacoesVisiveis.filter((l) => l.familia === 'Conexão').reduce((s, l) => s + l.quantidade, 0)} conexão(ões)
                  </span>
                </span>
              </td>
            </tr>
          )}
        />
      )}

      {aba === 'sobreposicoes' && (
        <StandardTable<Quant['sobreposicoes'][number]>
          columns={COLUNAS_SOBREPOSICAO}
          storageKey="blueprint:quantitativosSobreposicoes"
          rows={quant.sobreposicoes}
          rowKey={(s) => `${s.aId}-${s.bId}`}
          rowClassName={(s) => (s.quemCede === 'NINGUEM' ? 'bg-amber-50' : '')}
          renderCell={(key, s) => {
            switch (key) {
              case 'volumeM3':
                return <span className="block text-right text-sm font-semibold tabular-nums text-gray-900">{fmt(s.volumeM3)}</span>;
              case 'situacao':
                return s.quemCede === 'NINGUEM' ? (
                  <span className="inline-flex rounded-[6px] bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Contado duas vezes</span>
                ) : (
                  <span className="text-sm text-gray-700">{s.quemCede === 'PAREDE' ? 'Descontado da alvenaria' : 'Descontado do concreto'}</span>
                );
              case 'explicacao':
                return (
                  <span className="text-xs text-gray-500">
                    {s.quemCede === 'NINGUEM'
                      ? 'Como concreto e como alvenaria. Selecione uma das duas peças e escolha quem cede.'
                      : 'Decisão registrada na peça que cede o volume.'}
                  </span>
                );
              default:
                return null;
            }
          }}
          sortValue={(key, s) => (key === 'volumeM3' ? s.volumeM3 : s.quemCede)}
          empty={{ title: 'Nenhuma sobreposição entre peças', subtitle: 'Quando uma estrutura atravessar uma parede, o volume dividido aparece aqui.' }}
        />
      )}

      <p className="text-[11px] leading-relaxed text-slate-400">
        Estudo preliminar assistido; requer validação de profissional habilitado. Política {quant.policy.version} · kernel {quant.kernelVersion}.
        {quant.ambientes[0] ? ` Área de piso = ${quant.ambientes[0].formulaAreaPiso}` : ''}
      </p>
    </div>
  );
}
