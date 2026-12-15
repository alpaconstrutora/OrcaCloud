/**
 * PAREAR CAMADAS E BLOCOS (15/12/2026, docs/planos/2026-12-15-pareador-de-camadas.md).
 *
 * Pedido: "De um lado listar todas as camadas da planta importada, do outro lado, todos os componentes com campo de
 * busca. Assim nada falha, e se usuário não fizer isso continuaria pela lógica atual."
 *
 * À esquerda, o que veio do arquivo (camadas e blocos); à direita, os componentes (por categoria, com "sem modelo" no
 * topo de cada uma, e "Só fundo"/"Automático" em Outros). Marca-se uma ou várias linhas e clica-se no componente —
 * sem arrastar (funciona no tablet). Nada é gravado aqui: "Aplicar e reconhecer" devolve os destinos, o que foi
 * mexido e a caixa "Lembrar" a quem abriu (o painel de importação).
 */
import { useMemo, useState } from 'react';
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetPanel, SheetTitle } from '../ui/sheet';
import type { ModeloDaImportacao } from '../../utils/dxfModeloDaCamada';
import { chaveDaEntrada, type Destino, type PapelDoPareamento, type TipoDoPareamento } from '../../utils/dxfPareamento';

export interface PareadorDeCamadasProps {
  aberto: boolean;
  onFechar(): void;
  nomeDoArquivo: string;
  nomeDoPavimento: string | null;
  camadas: readonly { nome: string; segmentos: number; arcos: number }[];
  blocos: readonly { nome: string; quantas: number }[];
  /** Os destinos de agora (lembrados + já pareados), chave = `chaveDaEntrada`. */
  destinos: ReadonlyMap<string, Destino>;
  /** O texto do que o reconhecimento faria sem pareamento ("Automático: porta"). */
  automatico: (tipo: TipoDoPareamento, nome: string) => string;
  /** Os modelos da organização DONA DO ESTUDO. */
  modelos: readonly ModeloDaImportacao[];
  avisos: readonly string[];
  onAplicar(r: { destinos: Map<string, Destino>; mexidos: Map<string, Destino | 'AUTOMATICO'>; lembrar: boolean }): void;
}

type Situacao = 'TODAS' | 'PAREADAS' | 'AUTOMATICO';

/** Um componente da coluna da direita. `destino` nulo = "Automático". */
interface Item {
  chave: string;
  nome: string;
  detalhe: string;
  destino: Destino | null;
  /** Quem pode receber: camada, bloco ou os dois. */
  para: 'CAMADA' | 'BLOCO' | 'AMBOS';
}

interface Grupo {
  rotulo: string;
  itens: Item[];
  /** O que dizer quando o grupo não tem nada para oferecer (cadastro vazio). */
  vazio?: string;
}

const QUALQUER: Partial<Record<PapelDoPareamento, string>> = {
  PAREDE: 'Qualquer parede',
  ABRIR: 'Qualquer porta de abrir',
  CORRER: 'Qualquer porta de correr',
  PORTA: 'Qualquer porta (abrir e correr)',
  JANELA: 'Qualquer janela',
  GUARDA_CORPO: 'Qualquer guarda-corpo',
  MURO: 'Qualquer muro',
  TERRENO: 'Lote / terreno',
  COMPONENTE: 'Móvel ou louça',
  FUNDO: 'Só fundo (não vira nada)',
};

const cm = (mm: number) => (mm / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

function detalheDoModelo(m: ModeloDaImportacao): string {
  if (m.categoria === 'PORTA' || m.categoria === 'JANELA') return `modelo · ${cm(m.esquadria.widthMm)} × ${cm(m.esquadria.heightMm)}`;
  if (m.categoria === 'PAREDE') return `modelo · ${cm(m.larguraMm)} cm`;
  return 'modelo';
}

/** O papel de um modelo do cadastro: a porta de correr (`kind = 'sliding'`) é CORRER; a outra, ABRIR. */
function papelDoModelo(m: ModeloDaImportacao): PapelDoPareamento {
  if (m.categoria === 'PORTA') return m.esquadria.kind === 'sliding' ? 'CORRER' : 'ABRIR';
  return m.categoria;
}

function montarGrupos(modelos: readonly ModeloDaImportacao[]): Grupo[] {
  const deCamada = (papel: PapelDoPareamento, rotulo: string, comSemModelo = true, vazio?: string): Grupo => {
    const daCategoria = modelos
      .filter((m) => papelDoModelo(m) === papel)
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    const semModelo: Item[] = comSemModelo
      ? [{ chave: `${papel}:-`, nome: QUALQUER[papel]!, detalhe: papel === 'TERRENO' ? 'a linha do lote' : 'sem modelo · a medida é a do desenho', destino: { papel, modeloId: null }, para: 'CAMADA' }]
      : [];
    return {
      rotulo,
      ...(vazio ? { vazio } : {}),
      itens: [
        ...semModelo,
        ...daCategoria.map((m) => ({ chave: `${papel}:${m.id}`, nome: m.nome, detalhe: detalheDoModelo(m), destino: { papel, modeloId: m.id }, para: papel === 'COMPONENTE' ? ('BLOCO' as const) : ('CAMADA' as const) })),
      ],
    };
  };
  return [
    deCamada('PAREDE', 'Paredes'),
    deCamada('ABRIR', 'Portas de abrir'),
    deCamada('CORRER', 'Portas de correr'),
    // A CAMADA MISTA (15/12/2026): portas de abrir e de correr juntas, o desenho decide cada uma. O modelo só cabe às de
    // abrir — por isso só os modelos de abrir entram aqui; as de correr da camada seguem sem modelo.
    {
      rotulo: 'Portas de abrir e de correr',
      itens: [
        { chave: 'PORTA:-', nome: QUALQUER.PORTA!, detalhe: 'pelo desenho: arco = de abrir, folha = de correr', destino: { papel: 'PORTA', modeloId: null }, para: 'CAMADA' },
        ...modelos
          .filter((m) => papelDoModelo(m) === 'ABRIR')
          .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
          .map((m): Item => ({ chave: `PORTA:${m.id}`, nome: m.nome, detalhe: `${detalheDoModelo(m)} · só nas de abrir`, destino: { papel: 'PORTA', modeloId: m.id }, para: 'CAMADA' })),
      ],
    },
    deCamada('JANELA', 'Janelas'),
    deCamada('GUARDA_CORPO', 'Guarda-corpos'),
    deCamada('MURO', 'Muros'),
    deCamada('TERRENO', 'Lote/terreno'),
    deCamada('COMPONENTE', 'Móveis e louças', false, 'Nenhum modelo de móvel ou louça no cadastro — cadastre em Modelos de componentes › Móveis e louças para parear os blocos.'),
    {
      rotulo: 'Outros',
      itens: [
        { chave: 'FUNDO', nome: QUALQUER.FUNDO!, detalhe: 'fica só como desenho de fundo', destino: { papel: 'FUNDO', modeloId: null }, para: 'AMBOS' },
        { chave: 'AUTOMATICO', nome: 'Automático', detalhe: 'volta ao reconhecimento pelo nome e pelo desenho', destino: null, para: 'AMBOS' },
      ],
    },
  ];
}

const contem = (texto: string, busca: string) => texto.toLocaleLowerCase('pt-BR').includes(busca.trim().toLocaleLowerCase('pt-BR'));

export function PareadorDeCamadas(props: PareadorDeCamadasProps) {
  // Monta só aberta: o estado da gaveta nasce dos destinos de AGORA a cada abertura.
  if (!props.aberto) return null;
  return <Gaveta {...props} />;
}

function Gaveta({ onFechar, nomeDoArquivo, nomeDoPavimento, camadas, blocos, destinos, automatico, modelos, avisos, onAplicar }: PareadorDeCamadasProps) {
  const [atual, setAtual] = useState(() => new Map(destinos));
  const [mexidos, setMexidos] = useState(() => new Map<string, Destino | 'AUTOMATICO'>());
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(() => new Set());
  const [buscaEsq, setBuscaEsq] = useState('');
  const [situacao, setSituacao] = useState<Situacao>('TODAS');
  const [buscaDir, setBuscaDir] = useState('');
  const [categoria, setCategoria] = useState('');
  const [lembrar, setLembrar] = useState(true);

  const grupos = useMemo(() => montarGrupos(modelos), [modelos]);
  const nomeDoModelo = useMemo(() => new Map(modelos.map((m) => [m.id, m.nome])), [modelos]);
  const rotuloDoDestino = (d: Destino) => {
    const modelo = d.modeloId ? nomeDoModelo.get(d.modeloId) : undefined;
    // O mesmo modelo de abrir aparece em dois grupos: na camada mista o chip diz que ela lê as duas.
    if (modelo) return d.papel === 'PORTA' ? `${modelo} (abrir e correr)` : modelo;
    return QUALQUER[d.papel] || d.papel;
  };

  const entradas = useMemo(
    () => [
      ...camadas.map((c) => ({ tipo: 'CAMADA' as const, nome: c.nome, detalhe: `${c.segmentos.toLocaleString('pt-BR')} traços${c.arcos ? ` · ${c.arcos.toLocaleString('pt-BR')} arcos` : ''}` })),
      ...blocos.map((b) => ({ tipo: 'BLOCO' as const, nome: b.nome, detalhe: `bloco · ${b.quantas.toLocaleString('pt-BR')} no desenho` })),
    ],
    [camadas, blocos],
  );
  const pareadas = entradas.filter((e) => atual.has(chaveDaEntrada(e.tipo, e.nome))).length;
  const visiveis = entradas.filter((e) => {
    if (buscaEsq.trim() && !contem(e.nome, buscaEsq)) return false;
    const pareada = atual.has(chaveDaEntrada(e.tipo, e.nome));
    return situacao === 'TODAS' || (situacao === 'PAREADAS') === pareada;
  });

  const tiposMarcados = new Set([...marcadas].map((k) => k.slice(0, k.indexOf(':')) as TipoDoPareamento));
  /** Por que o item não pode receber as marcadas agora; `null` = pode. */
  const motivoDesligado = (item: Item): string | null => {
    if (marcadas.size === 0) return 'Marque à esquerda as camadas ou blocos a parear';
    if (item.para === 'CAMADA' && tiposMarcados.has('BLOCO')) return 'Bloco só pareia com móvel ou louça, Só fundo ou Automático — desmarque os blocos';
    if (item.para === 'BLOCO' && tiposMarcados.has('CAMADA')) return 'Móvel e louça pareiam com bloco, não com camada — desmarque as camadas';
    return null;
  };

  const parear = (item: Item) => {
    const proxAtual = new Map(atual);
    const proxMexidos = new Map(mexidos);
    for (const k of marcadas) {
      if (item.destino) proxAtual.set(k, item.destino);
      else proxAtual.delete(k);
      proxMexidos.set(k, item.destino ?? 'AUTOMATICO');
    }
    setAtual(proxAtual);
    setMexidos(proxMexidos);
    setMarcadas(new Set());
  };

  const desfazer = (k: string) => {
    const proxAtual = new Map(atual);
    proxAtual.delete(k);
    setAtual(proxAtual);
    setMexidos(new Map(mexidos).set(k, 'AUTOMATICO'));
  };

  const alternar = (k: string) => {
    const prox = new Set(marcadas);
    if (prox.has(k)) prox.delete(k);
    else prox.add(k);
    setMarcadas(prox);
  };

  const gruposVisiveis = grupos
    .filter((g) => !categoria || g.rotulo === categoria)
    .map((g) => ({ ...g, itens: g.itens.filter((i) => !buscaDir.trim() || contem(i.nome, buscaDir)) }))
    .filter((g) => g.itens.length > 0 || (g.vazio && !buscaDir.trim()));

  const secao = (tipo: TipoDoPareamento) => {
    const lista = visiveis.filter((e) => e.tipo === tipo);
    const total = entradas.filter((e) => e.tipo === tipo).length;
    if (total === 0) return null;
    return (
      <section aria-label={tipo === 'CAMADA' ? 'Camadas' : 'Blocos'}>
        <h3 className="px-4 pt-3 pb-1 text-xs font-semibold text-gray-500">
          {tipo === 'CAMADA' ? 'Camadas' : 'Blocos'} · {total}
        </h3>
        <ul>
          {lista.map((e) => {
            const k = chaveDaEntrada(e.tipo, e.nome);
            const destino = atual.get(k);
            const marcada = marcadas.has(k);
            const artigo = e.tipo === 'CAMADA' ? 'a camada' : 'o bloco';
            return (
              <li
                key={k}
                data-testid={`entrada-${e.nome}`}
                className={`grid grid-cols-[20px_1fr_auto] items-center gap-3 border-b border-gray-100 px-4 py-2 ${marcada ? 'bg-blue-50' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={marcada}
                  onChange={() => alternar(k)}
                  aria-label={`Marcar ${artigo} ${e.nome}`}
                  className="h-4 w-4 rounded border-gray-300 text-blue-600"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-gray-900" title={e.nome}>{e.nome}</p>
                  <p className="text-xs text-gray-500">{e.detalhe}</p>
                </div>
                {destino ? (
                  <span className="inline-flex max-w-[240px] items-center gap-1 rounded-[6px] bg-blue-100 py-1 pl-2 pr-1 text-xs font-medium text-blue-800">
                    <span className="truncate">{rotuloDoDestino(destino)}</span>
                    <button
                      type="button"
                      onClick={() => desfazer(k)}
                      aria-label={`Desfazer o pareamento ${e.tipo === 'CAMADA' ? 'da camada' : 'do bloco'} ${e.nome}`}
                      title="Desfazer (volta ao automático)"
                      className="rounded px-1 text-blue-600 hover:bg-blue-200"
                    >
                      ✕
                    </button>
                  </span>
                ) : (
                  <span className="max-w-[240px] truncate rounded-[6px] border border-dashed border-gray-300 bg-white px-2 py-1 text-xs text-gray-600">
                    {automatico(e.tipo, e.nome)}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    );
  };

  return (
    <Sheet open onClose={onFechar} size="4xl">
      <SheetHeader onClose={onFechar}>
        <SheetTitle>Parear camadas e blocos</SheetTitle>
        <SheetDescription>
          {nomeDoArquivo}
          {nomeDoPavimento ? ` · ${nomeDoPavimento}` : ''} — diga o que cada camada (ou bloco) vira. O que você não parear
          segue o reconhecimento automático, como hoje.
        </SheetDescription>
      </SheetHeader>
      <SheetPanel className="grid min-h-0 grid-cols-1 sm:grid-cols-[1fr_380px]">
        <div className="flex min-h-0 flex-col">
          <div className="flex items-center gap-2 border-b border-gray-200 px-4 py-3">
            <input
              type="search"
              value={buscaEsq}
              onChange={(ev) => setBuscaEsq(ev.target.value)}
              placeholder="Buscar camada ou bloco…"
              aria-label="Buscar camada ou bloco"
              className="h-9 min-w-0 flex-1 rounded-[6px] border border-gray-300 bg-white px-3 text-sm"
            />
            <select
              value={situacao}
              onChange={(ev) => setSituacao(ev.target.value as Situacao)}
              aria-label="Situação"
              className="h-9 rounded-[6px] border border-gray-300 bg-white px-2 text-sm"
            >
              <option value="TODAS">Todas</option>
              <option value="PAREADAS">Pareadas</option>
              <option value="AUTOMATICO">No automático</option>
            </select>
          </div>
          {avisos.length > 0 && (
            <ul role="status" className="mx-4 mt-3 rounded-[8px] border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {secao('CAMADA')}
            {secao('BLOCO')}
            {visiveis.length === 0 && <p className="px-4 py-6 text-sm text-gray-500">Nada com esse filtro.</p>}
          </div>
        </div>
        <div className="flex min-h-0 flex-col border-t border-gray-200 bg-gray-50 sm:border-l sm:border-t-0">
          <div className="flex items-center gap-2 border-b border-gray-200 px-4 py-3">
            <input
              type="search"
              value={buscaDir}
              onChange={(ev) => setBuscaDir(ev.target.value)}
              placeholder="Buscar componente…"
              aria-label="Buscar componente"
              className="h-9 min-w-0 flex-1 rounded-[6px] border border-gray-300 bg-white px-3 text-sm"
            />
            <select
              value={categoria}
              onChange={(ev) => setCategoria(ev.target.value)}
              aria-label="Categoria"
              className="h-9 w-36 shrink-0 rounded-[6px] border border-gray-300 bg-white px-2 text-sm"
            >
              <option value="">Todas</option>
              {grupos.map((g) => (
                <option key={g.rotulo} value={g.rotulo}>{g.rotulo}</option>
              ))}
            </select>
          </div>
          {marcadas.size > 0 && (
            <p className="mx-3 mt-3 rounded-[8px] bg-blue-50 px-3 py-2 text-xs text-blue-900">
              {marcadas.size === 1 ? '1 marcada' : `${marcadas.size} marcadas`} — clique num componente para parear.
            </p>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto pb-3">
            {gruposVisiveis.map((g) => (
              <div key={g.rotulo} role="group" aria-label={g.rotulo}>
                <h3 className="px-4 pt-3 pb-1 text-xs font-semibold text-gray-500">{g.rotulo}</h3>
                {g.itens.length === 0 && g.vazio && <p className="mx-4 mb-2 text-xs text-gray-500">{g.vazio}</p>}
                {g.itens.map((item) => {
                  const motivo = motivoDesligado(item);
                  return (
                    <button
                      key={item.chave}
                      type="button"
                      disabled={motivo !== null}
                      title={motivo ?? `Parear ${marcadas.size === 1 ? 'a marcada' : `as ${marcadas.size} marcadas`} com "${item.nome}"`}
                      onClick={() => parear(item)}
                      className="mx-3 mb-1.5 flex w-[calc(100%-1.5rem)] items-center gap-2 rounded-[8px] border border-gray-200 bg-white px-3 py-2 text-left hover:border-blue-400 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-gray-200"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-gray-900">{item.nome}</span>
                        <span className="block text-xs text-gray-500">{item.detalhe}</span>
                      </span>
                      {motivo === null && (
                        <span className="shrink-0 rounded-[6px] bg-blue-600 px-2 py-1 text-xs font-medium text-white">Parear {marcadas.size}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
            {gruposVisiveis.length === 0 && <p className="px-4 py-6 text-sm text-gray-500">Nenhum componente com esse nome.</p>}
          </div>
        </div>
      </SheetPanel>
      <SheetFooter className="flex-wrap justify-between gap-3">
        <span data-testid="contagem-do-pareador" className="whitespace-nowrap text-sm text-gray-700">
          <b>{pareadas}</b> pareados · <b>{entradas.length - pareadas}</b> no automático
        </span>
        <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={lembrar} onChange={(ev) => setLembrar(ev.target.checked)} className="h-4 w-4 rounded border-gray-300 text-blue-600" />
          Lembrar estes pareamentos nos próximos arquivos desta organização
        </label>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={onFechar} className="h-9 whitespace-nowrap rounded-[6px] border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50">
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onAplicar({ destinos: atual, mexidos, lembrar })}
            className="h-9 whitespace-nowrap rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700"
          >
            Aplicar e reconhecer
          </button>
        </div>
      </SheetFooter>
    </Sheet>
  );
}
