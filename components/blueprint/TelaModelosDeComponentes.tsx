/**
 * MODELOS DE COMPONENTES (09/12/2026) — o lugar único de criar, editar e excluir o MODELO de cada componente.
 *
 * Pedido: "Criar Modelos de componentes … termos cadastrados os modelos de todos os componentes e também estar
 * disponíveis na importação e podermos parear camadas e modelos". Uma aba por categoria:
 *   Portas e Janelas      — `blueprint_opening_types` (`TabelaDeModelosDeEsquadria`);
 *   Guarda-corpos, Muros e portões, Vagas, Móveis e louças, Escadas — `blueprint_element_types`, a tela do catálogo
 *   filtrada pela família (`TelaCatalogoDeTipos familias=…`).
 * A tela Tipos deixa de listar essas famílias (uma operação, um lugar) e aponta para cá.
 *
 * As cinco famílias do catálogo abrem o MESMO editor com variações e prévia (caminho 1): móveis, louças e escadas desde a
 * frente 3c (11/12/2026); guarda-corpo, muro e vaga desde 12/12/2026
 * (`docs/planos/2026-12-12-guarda-corpo-muro-vaga-no-editor-comum.md`). O drawer de propriedades e o "Novo" por padrão
 * não aparecem mais nestas abas — a seção Peças do guarda-corpo foi para o editor dele.
 *
 * CONSTRUÇÃO (13/12/2026, `docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md`): "me refiro a modelo de parede
 * como a familia do revit". Duas faixas de abas — Construção (Paredes, Pisos, Forros, Revestimentos, Estrutura,
 * Coberturas: as composições em camadas, `EditorDeModeloDeComposicao`) e Componentes (as sete de antes). Pisos, forros,
 * estrutura e coberturas saíram da tela Tipos, que ficou só com os pontos de instalação.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { TabsBar, type TabsBarItem } from '../ui/TabsBar';
import TelaCatalogoDeTipos from './TelaCatalogoDeTipos';
import TabelaDeModelosDeEsquadria from './TabelaDeModelosDeEsquadria';
import EditorDeModeloDeComponente from './EditorDeModeloDeComponente';
import EditorDeModeloDeEscada from './EditorDeModeloDeEscada';
import EditorDeModeloDeGuardaCorpo from './EditorDeModeloDeGuardaCorpo';
import EditorDeModeloDeMuro from './EditorDeModeloDeMuro';
import EditorDeModeloDeVaga from './EditorDeModeloDeVaga';
import EditorDeModeloDeComposicao from './EditorDeModeloDeComposicao';
import type { FamiliaDeComposicao, GravacaoDeComposicao } from '../../utils/blueprintModelosDeComposicao';
import type { TipoDoCatalogo } from '../../utils/blueprintCatalogoDeTipos';
import type { GravacaoDoCatalogo } from '../../utils/blueprintGravarModeloDoCatalogo';
import type { FamiliaComVariacoes } from '../../utils/blueprintVariacoesDoCatalogo';
import type { Material } from '../../utils/blueprintMateriais';
import type { FamiliaDeTipo, PropriedadesDoTipo } from '../../utils/blueprintTipos';
import type { FamiliaDoModelo } from './abrirModeloContexto';
import type { TipoDeEsquadria } from '../../services/blueprintOpeningTypeService';

type Aba = 'portas' | 'janelas' | 'guarda-corpos' | 'muros' | 'vagas' | 'moveis' | 'escadas' | 'paredes' | 'pisos' | 'forros' | 'revestimentos' | 'estrutura' | 'coberturas';
type Faixa = 'construcao' | 'componentes';

/** As famílias do catálogo de tipos que são MODELO — moram nesta tela, não na tela Tipos (que fica com os pontos). */
export const FAMILIAS_DE_MODELO: readonly FamiliaDeTipo[] = ['GUARDA_CORPO', 'MURO', 'VAGA', 'COMPONENTE', 'ESCADA', 'PAREDE', 'PISO', 'FORRO', 'REVESTIMENTO', 'ESTRUTURA', 'TELHADO'];

const ABAS_DE_CONSTRUCAO: (TabsBarItem<Aba> & { familia: FamiliaDeComposicao })[] = [
  { id: 'paredes', label: 'Paredes', familia: 'PAREDE' },
  { id: 'pisos', label: 'Pisos', familia: 'PISO' },
  { id: 'forros', label: 'Forros', familia: 'FORRO' },
  { id: 'revestimentos', label: 'Revestimentos', familia: 'REVESTIMENTO' },
  { id: 'estrutura', label: 'Estrutura', familia: 'ESTRUTURA' },
  { id: 'coberturas', label: 'Coberturas', familia: 'TELHADO' },
];

const ABAS: (TabsBarItem<Aba> & { familia?: FamiliaDeTipo; kinds?: readonly TipoDeEsquadria['kind'][] })[] = [
  { id: 'portas', label: 'Portas', kinds: ['door', 'sliding'] },
  { id: 'janelas', label: 'Janelas', kinds: ['window'] },
  { id: 'guarda-corpos', label: 'Guarda-corpos', familia: 'GUARDA_CORPO' },
  { id: 'muros', label: 'Muros e portões', familia: 'MURO' },
  { id: 'vagas', label: 'Vagas', familia: 'VAGA' },
  { id: 'moveis', label: 'Móveis e louças', familia: 'COMPONENTE' },
  { id: 'escadas', label: 'Escadas', familia: 'ESCADA' },
];

type PropsDoCatalogo = Omit<React.ComponentProps<typeof TelaCatalogoDeTipos>, 'familias' | 'nomeDoItem'>;
type PropsDasEsquadrias = Omit<React.ComponentProps<typeof TabelaDeModelosDeEsquadria>, 'kinds'>;

interface Props {
  catalogo: PropsDoCatalogo;
  esquadrias: PropsDasEsquadrias;
  /** A biblioteca de materiais: o material de cada peça do guarda-corpo e de cada parte do móvel e da escada. */
  materiais?: readonly Material[];
  /**
   * Frente 3c (e guarda-corpo, muro e vaga desde 12/12/2026): a família abre o editor com variações. `usos` = peças do desenho aberto com este nome de
   * modelo; `onGravar` grava e pergunta pelas peças (`gravarGrupoDoCatalogo`). Ausente = o drawer de propriedades.
   */
  modelosDoCatalogo?: { usos: (familia: FamiliaComVariacoes, nome: string) => number; onGravar: (g: GravacaoDoCatalogo) => Promise<void> };
  /** CONSTRUÇÃO (13/12/2026): as composições em camadas. `usos` = peças do desenho com o nome do modelo. */
  composicoes?: { usos: (familia: FamiliaDeComposicao, nome: string) => number; onGravar: (g: GravacaoDeComposicao) => Promise<void> };
  /** A faixa que abre (o painel da parede abre direto em Construção › Paredes). */
  abaInicial?: Aba;
  /** "Criar modelo a partir desta parede": abre o editor de parede novo com estas camadas. */
  novoAPartirDe?: { familia: FamiliaDeComposicao; propriedades: PropriedadesDoTipo } | null;
  /**
   * "Editar modelo" (14/12/2026, o "Editar tipo" do Revit): abre na família do modelo com o editor dele aberto. Com o
   * cadastro ainda carregando, abre quando o modelo chega — uma vez só (fechado, não reabre). ESQUADRIA = porta ou
   * janela (o cadastro delas é outro; a aba sai do kind do modelo achado). A peça guarda só o NOME: com o topo em
   * "Todas" o cadastro traz várias organizações, e o mesmo nome pode existir em mais de uma — vale o da
   * `organizationId` (a da planta).
   */
  abrirModelo?: { familia: FamiliaDoModelo; nome: string; organizationId?: string } | null;
}

const SEM_MATERIAIS: readonly Material[] = [];

/** A aba de uma família (Construção ou Componentes); undefined = família que não mora nesta tela. */
function abaDaFamilia(familia: FamiliaDoModelo): Aba | undefined {
  if (familia === 'ESQUADRIA') return 'portas';
  return (ABAS_DE_CONSTRUCAO.find((a) => a.familia === familia) ?? ABAS.find((a) => a.familia === familia))?.id;
}

/** O modelo pedido entre os do cadastro: o da organização pedida, senão o primeiro com o nome. */
function modeloPedido<T extends { nome: string; organizationId: string }>(lista: readonly T[], pedido: { nome: string; organizationId?: string }, mesmo: (x: T) => boolean = () => true): T | undefined {
  const candidatos = lista.filter((x) => x.nome === pedido.nome && mesmo(x));
  return candidatos.find((x) => x.organizationId === pedido.organizationId) ?? candidatos[0];
}

const abaDaEsquadria = (t: TipoDeEsquadria): Aba => (t.kind === 'window' ? 'janelas' : 'portas');

export default function TelaModelosDeComponentes({ catalogo, esquadrias, materiais = SEM_MATERIAIS, modelosDoCatalogo, composicoes, abaInicial, novoAPartirDe, abrirModelo }: Props) {
  const [aba, setAba] = useState<Aba>(() => {
    if (abrirModelo?.familia === 'ESQUADRIA') {
      const t = modeloPedido(esquadrias.tipos, abrirModelo);
      return t ? abaDaEsquadria(t) : 'portas';
    }
    return (abrirModelo && abaDaFamilia(abrirModelo.familia)) ?? abaInicial ?? (composicoes ? 'paredes' : 'portas');
  });
  const construcao = ABAS_DE_CONSTRUCAO.find((a) => a.id === aba) ?? null;
  const faixa: Faixa = construcao ? 'construcao' : 'componentes';
  const atual = ABAS.find((a) => a.id === aba) ?? ABAS[0];
  /** O editor aberto (frente 3c): a família e o modelo clicado; null no modelo = novo. */
  const [editor, setEditor] = useState<{ familia: FamiliaComVariacoes; inicial: TipoDoCatalogo | null } | null>(null);
  /** O editor de composição aberto: a família, o modelo clicado (null = novo) e, no novo, as camadas de partida. */
  const [editorDeComposicao, setEditorDeComposicao] = useState<{ familia: FamiliaDeComposicao; inicial: TipoDoCatalogo | null; copiaDe?: PropriedadesDoTipo | null } | null>(
    novoAPartirDe ? { familia: novoAPartirDe.familia, inicial: null, copiaDe: novoAPartirDe.propriedades } : null,
  );
  // "Editar modelo": o editor do modelo pedido, quando ele está no cadastro — uma vez só.
  const modeloJaAberto = useRef(false);
  /** A porta ou janela a abrir no editor da tabela delas (some quando a tabela a abre). */
  const [esquadriaParaAbrir, setEsquadriaParaAbrir] = useState<TipoDeEsquadria | null>(null);
  useEffect(() => {
    if (!abrirModelo || modeloJaAberto.current) return;
    if (abrirModelo.familia === 'ESQUADRIA') {
      const e = modeloPedido(esquadrias.tipos, abrirModelo);
      if (!e) return;
      setAba(abaDaEsquadria(e));
      setEsquadriaParaAbrir(e);
      modeloJaAberto.current = true;
      return;
    }
    const familia = abrirModelo.familia;
    const t = modeloPedido(catalogo.tipos, abrirModelo, (x) => x.familia === familia);
    if (!t) return;
    const deConstrucao = ABAS_DE_CONSTRUCAO.find((a) => a.familia === t.familia);
    if (deConstrucao && composicoes) setEditorDeComposicao({ familia: deConstrucao.familia, inicial: t });
    else if (modelosDoCatalogo && ABAS.some((a) => a.familia === t.familia)) setEditor({ familia: t.familia as FamiliaComVariacoes, inicial: t });
    else return;
    modeloJaAberto.current = true;
  }, [abrirModelo, catalogo.tipos, esquadrias.tipos, composicoes, modelosDoCatalogo]);
  const limparEsquadriaParaAbrir = useCallback(() => setEsquadriaParaAbrir(null), []);
  const gravarComposicao = async (g: GravacaoDeComposicao) => {
    await composicoes!.onGravar(g);
    setEditorDeComposicao(null);
  };
  // As cinco famílias do catálogo nesta tela têm editor (`FAMILIAS_DE_MODELO`); sem `modelosDoCatalogo`, o drawer de sempre.
  const comEditor = modelosDoCatalogo && atual.familia ? (atual.familia as FamiliaComVariacoes) : null;
  const gravar = async (g: GravacaoDoCatalogo) => {
    await modelosDoCatalogo!.onGravar(g);
    setEditor(null);
  };
  const contagem = (a: (typeof ABAS)[number]) =>
    a.kinds ? esquadrias.tipos.filter((t) => a.kinds!.includes(t.kind)).length : catalogo.tipos.filter((t) => t.familia === a.familia).length;
  const contagemDeConstrucao = (f: FamiliaDeComposicao) => catalogo.tipos.filter((t) => t.familia === f).length;

  return (
    <div data-testid="tela-modelos-de-componentes">
      {composicoes && (
        <TabsBar
          tabs={[
            { id: 'construcao' as Faixa, label: 'Construção', badge: ABAS_DE_CONSTRUCAO.reduce((s, a) => s + contagemDeConstrucao(a.familia), 0), badgeTitulo: 'Modelos cadastrados' },
            { id: 'componentes' as Faixa, label: 'Componentes', badge: ABAS.reduce((s, a) => s + contagem(a), 0), badgeTitulo: 'Modelos cadastrados' },
          ]}
          value={faixa}
          onChange={(f) => setAba(f === 'construcao' ? 'paredes' : 'portas')}
          rotulo="Grupos de modelos"
        />
      )}
      {construcao ? (
        <TabsBar
          tabs={ABAS_DE_CONSTRUCAO.map((a) => ({ id: a.id, label: a.label, badge: contagemDeConstrucao(a.familia), badgeTitulo: 'Modelos cadastrados' }))}
          value={aba}
          onChange={setAba}
          rotulo="Categorias de construção"
          nivel={2}
        />
      ) : (
        <TabsBar
          tabs={ABAS.map((a) => ({ id: a.id, label: a.label, badge: contagem(a), badgeTitulo: 'Modelos cadastrados' }))}
          value={aba}
          onChange={setAba}
          rotulo="Categorias de componente"
          nivel={composicoes ? 2 : 1}
        />
      )}
      {construcao ? (
        <TelaCatalogoDeTipos
          key={aba}
          {...catalogo}
          familias={[construcao.familia]}
          nomeDoItem="modelo"
          {...(composicoes
            ? {
                onAbrirEditor: (t: TipoDoCatalogo | null) => setEditorDeComposicao({ familia: construcao.familia, inicial: t }),
                usoDoTipo: (t: TipoDoCatalogo) => composicoes.usos(construcao.familia, t.nome),
              }
            : {})}
        />
      ) : atual.kinds ? (
        <TabelaDeModelosDeEsquadria
          key={aba}
          {...esquadrias}
          kinds={atual.kinds}
          abrirNoEditor={esquadriaParaAbrir && atual.kinds.includes(esquadriaParaAbrir.kind) ? esquadriaParaAbrir : null}
          onAbriuNoEditor={limparEsquadriaParaAbrir}
        />
      ) : (
        <TelaCatalogoDeTipos
          key={aba}
          {...catalogo}
          familias={[atual.familia!]}
          nomeDoItem="modelo"
          {...(comEditor
            ? { onAbrirEditor: (t: TipoDoCatalogo | null) => setEditor({ familia: comEditor, inicial: t }), usoDoTipo: (t: TipoDoCatalogo) => modelosDoCatalogo!.usos(comEditor, t.nome) }
            : {})}
        />
      )}
      {editor && modelosDoCatalogo && editor.familia === 'COMPONENTE' && (
        <EditorDeModeloDeComponente tipos={catalogo.tipos} inicial={editor.inicial} usos={(nome) => modelosDoCatalogo.usos('COMPONENTE', nome)} materiais={materiais} onGravar={gravar} onFechar={() => setEditor(null)} />
      )}
      {editor && modelosDoCatalogo && editor.familia === 'ESCADA' && (
        <EditorDeModeloDeEscada tipos={catalogo.tipos} inicial={editor.inicial} usos={(nome) => modelosDoCatalogo.usos('ESCADA', nome)} materiais={materiais} onGravar={gravar} onFechar={() => setEditor(null)} />
      )}
      {editor && modelosDoCatalogo && editor.familia === 'GUARDA_CORPO' && (
        <EditorDeModeloDeGuardaCorpo tipos={catalogo.tipos} inicial={editor.inicial} usos={(nome) => modelosDoCatalogo.usos('GUARDA_CORPO', nome)} materiais={materiais} onGravar={gravar} onFechar={() => setEditor(null)} />
      )}
      {editor && modelosDoCatalogo && editor.familia === 'MURO' && (
        <EditorDeModeloDeMuro tipos={catalogo.tipos} inicial={editor.inicial} usos={(nome) => modelosDoCatalogo.usos('MURO', nome)} onGravar={gravar} onFechar={() => setEditor(null)} />
      )}
      {editorDeComposicao && composicoes && (
        <EditorDeModeloDeComposicao
          key={`${editorDeComposicao.familia}-${editorDeComposicao.inicial?.id ?? 'novo'}`}
          familia={editorDeComposicao.familia}
          tipos={catalogo.tipos}
          inicial={editorDeComposicao.inicial}
          copiaDe={editorDeComposicao.copiaDe}
          usos={(nome) => composicoes.usos(editorDeComposicao.familia, nome)}
          materiais={materiais}
          onGravar={gravarComposicao}
          onFechar={() => setEditorDeComposicao(null)}
        />
      )}
      {editor && modelosDoCatalogo && editor.familia === 'VAGA' && (
        <EditorDeModeloDeVaga tipos={catalogo.tipos} inicial={editor.inicial} usos={(nome) => modelosDoCatalogo.usos('VAGA', nome)} onGravar={gravar} onFechar={() => setEditor(null)} />
      )}
    </div>
  );
}
