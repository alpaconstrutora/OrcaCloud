/**
 * TRAZER UNIDADES DO EMPREENDIMENTO (06/12/2026): *"Coluna unidade esta vazia. Ao sincronizar a planta inteligente
 * com empreendimento, trazer as unidades de empreendimento."* Decisão do usuário: escolhendo TORRE e ANDAR — a planta
 * desenhada é de um pavimento; o Empreendimento tem as unidades do prédio inteiro.
 *
 * O painel só escolhe: quem roda o lote (`AddUnidade`) e grava a ligação de volta é a tela Ambientes. As unidades que
 * o estudo já tem (pela chave gravada ou pelo mesmo número) aparecem "já existe" e não se marcam.
 */
import React, { useEffect, useMemo, useState } from 'react';
import type { BlueprintModel } from '../../utils/blueprintKernel';
import type { EmpreendimentoFloor, EmpreendimentoTower } from '../../types/empreendimento';
import { andarSugerido, andaresDaTorre, linhasParaTrazer, torreSugerida, type LinhaParaTrazer } from '../../utils/blueprintTrazerUnidades';
import { StandardTable, type StandardTableColumn } from '../ui/StandardTable';
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetPanel, SheetTitle } from '../ui/sheet';

/** O Empreendimento VINCULADO ao estudo, como a tela Ambientes o recebe do editor. */
export interface EmpreendimentoDaTela {
  nome: string;
  torres: EmpreendimentoTower[];
  pavimentosPorTorre: ReadonlyMap<string, EmpreendimentoFloor[]>;
  carregando: boolean;
  erro: string | null;
  /**
   * Por que não pode trazer/ligar (leitor do estudo; sem permissão das Áreas NBR 12721 — a mesma que a devolução da
   * fração exige para mexer nessa ligação). `null` = pode.
   */
  bloqueio?: string | null;
  /** Grava `empreendimento_units.blueprint_unidade_chave`; devolve quantas falharam (não lança). */
  onLigar: (pares: { unitId: string; chave: string }[]) => Promise<number>;
}

export interface PropsTrazerUnidades {
  aberto: boolean;
  onFechar: () => void;
  empreendimento: EmpreendimentoDaTela;
  model: BlueprintModel;
  /** Nome do pavimento ativo da Planta — sugere o andar. */
  nomeDoPavimento: string | null;
  /** Roda o lote; lança se o kernel recusar (o erro fica à vista aqui). */
  onTrazer: (linhas: LinhaParaTrazer[]) => void;
}

const ROTULO = 'block text-xs font-semibold text-slate-500';
const CAMPO =
  'w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 enabled:hover:border-gray-400 disabled:cursor-not-allowed disabled:bg-gray-50';
const COLUNAS: StandardTableColumn[] = [
  { key: 'nome', label: 'Unidade', width: 160 },
  { key: 'tipologia', label: 'Tipologia', width: 150 },
  { key: 'estudo', label: 'No estudo', width: 200 },
];
/** O andar `null` (unidades sem andar no cadastro) no `<select>`. */
const SEM_ANDAR = 'sem-andar';
const valorDoAndar = (a: number | null | undefined) => (a === null ? SEM_ANDAR : a === undefined ? '' : String(a));
const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));
const unidades = (n: number) => (n === 1 ? '1 unidade' : `${n} unidades`);

export default function TrazerUnidadesDoEmpreendimento({ aberto, onFechar, empreendimento, model, nomeDoPavimento, onTrazer }: PropsTrazerUnidades) {
  const { torres, pavimentosPorTorre, carregando } = empreendimento;
  const [torreId, setTorreId] = useState<string>('');
  // 07/12/2026: abre na torre das unidades já ligadas ao estudo, ou na citada no pavimento — não sempre na primeira.
  const sugerida = useMemo(() => torreSugerida(torres, nomeDoPavimento, model), [torres, nomeDoPavimento, model]);
  const torre = torres.find((t) => t.id === torreId) ?? torres.find((t) => t.id === sugerida) ?? torres[0] ?? null;
  const andares = useMemo(() => (torre ? andaresDaTorre(torre, pavimentosPorTorre.get(torre.id) ?? []) : []), [torre, pavimentosPorTorre]);
  const [andarEscolhido, setAndarEscolhido] = useState<string | null>(null);
  const andar = andarEscolhido ?? valorDoAndar(andarSugerido(nomeDoPavimento, andares));
  // Todas as torres: o casamento pelo número só vale com nome único no Empreendimento (101 da Torre A × da Torre B).
  const todas = useMemo(() => torres.flatMap((t) => t.units ?? []), [torres]);
  const linhas = useMemo(() => {
    if (!torre) return [];
    const doAndar = (torre.units ?? []).filter((u) => valorDoAndar(u.floor ?? null) === andar);
    return linhasParaTrazer(doAndar, model, todas);
  }, [torre, andar, model, todas]);
  /** Marcável: a nova, e a que já existe mas ainda não está ligada a ela ("será ligada" — pode ser par errado). */
  const marcavel = (l: LinhaParaTrazer) => !l.existente || l.chaveGravada !== l.existente.chave;
  const novas = useMemo(() => linhas.filter(marcavel), [linhas]); // eslint-disable-line react-hooks/exhaustive-deps
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState<string | null>(null);

  // Trocar torre ou andar marca de novo todas as novas daquele andar.
  const chaveDaEscolha = `${torre?.id ?? ''}|${andar}`;
  useEffect(() => {
    setMarcadas(new Set(novas.map((l) => l.unitId)));
    setErro(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao trocar a escolha
  }, [chaveDaEscolha, novas.length]);

  const escolhidas = linhas.filter((l) => marcavel(l) && marcadas.has(l.unitId));
  const nNovas = escolhidas.filter((l) => !l.existente).length;
  const nLigar = escolhidas.length - nNovas;
  const motivo =
    empreendimento.bloqueio ??
    (carregando || !torre ? 'Sem unidades do Empreendimento para trazer' : escolhidas.length === 0 ? (novas.length ? 'Marque uma ou mais unidades' : 'Todas as unidades deste andar já estão no estudo') : null);
  const rotuloDoBotao = nNovas > 0 || nLigar === 0 ? `Trazer ${unidades(nNovas)}` : `Ligar ${unidades(nLigar)} ao Empreendimento`;

  const trazer = () => {
    try {
      onTrazer(escolhidas);
      setErro(null);
    } catch (e) {
      setErro(mensagem(e));
    }
  };

  return (
    <Sheet open={aberto} onClose={onFechar} size="lg">
      <SheetHeader onClose={onFechar}>
        <SheetTitle>Trazer unidades do Empreendimento</SheetTitle>
        <SheetDescription>
          {`${empreendimento.nome}: escolha a torre e o andar. As unidades novas entram no estudo já ligadas ao Empreendimento — é por esse par que a fração ideal volta para lá.`}
        </SheetDescription>
      </SheetHeader>
      <SheetPanel className="space-y-4 p-6">
        {(erro ?? empreendimento.erro) && (
          <p role="alert" className="rounded-[10px] border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
            {erro ?? `Não foi possível ler as unidades do Empreendimento: ${empreendimento.erro}`}
          </p>
        )}
        {carregando ? (
          <p className="text-sm text-gray-700">Lendo as torres e unidades do Empreendimento…</p>
        ) : torres.length === 0 ? (
          <p className="text-sm text-gray-700">O Empreendimento não tem torres nem unidades cadastradas — cadastre-as na aba Torres e Unidades dele.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className={ROTULO} htmlFor="trazer-torre">
                  Torre
                </label>
                <select
                  id="trazer-torre"
                  className={CAMPO}
                  value={torre?.id ?? ''}
                  onChange={(e) => {
                    setTorreId(e.target.value);
                    setAndarEscolhido(null);
                  }}
                >
                  {torres.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name || 'Torre'}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className={ROTULO} htmlFor="trazer-andar">
                  Andar
                </label>
                <select id="trazer-andar" className={CAMPO} value={andar} onChange={(e) => setAndarEscolhido(e.target.value)} disabled={andares.length === 0}>
                  {andares.map((a) => (
                    <option key={valorDoAndar(a.andar)} value={valorDoAndar(a.andar)}>
                      {a.nome}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {/* 14/12/2026 (retorno do usuário: "o app diz que a unidade já existe e o botão de importar fica
                desabilitado"): o motivo ficava só no título do botão. Agora a tela diz, à vista, que não há o que trazer
                e de onde vem a torre. */}
            {!carregando && linhas.length > 0 && novas.length === 0 && (
              <p data-testid="trazer-nada-a-fazer" className="rounded-[8px] border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
                As unidades deste andar já estão no estudo e ligadas ao Empreendimento: não há o que trazer. A torre delas já vem
                dessa ligação — veja a coluna Torre na tela de Ambientes.
              </p>
            )}
            <StandardTable<LinhaParaTrazer>
              columns={COLUNAS}
              storageKey="blueprint:trazer-unidades"
              rows={linhas}
              rowKey={(l) => l.unitId}
              selection={{ selected: marcadas, onChange: setMarcadas, label: (l) => `Selecionar ${l.nome}`, canSelect: marcavel }}
              renderCell={(key, l) => {
                switch (key) {
                  case 'nome':
                    return <span className="text-sm text-gray-800">{l.nome}</span>;
                  case 'tipologia':
                    return <span className="text-sm text-gray-700">{l.tipologia ?? '—'}</span>;
                  case 'estudo':
                    return l.existente ? (
                      <span className="text-sm text-gray-700">
                        {l.chaveGravada !== l.existente.chave ? `já existe (${l.existente.numero}) — será ligada` : `já no estudo e ligada (${l.existente.numero})`}
                      </span>
                    ) : (
                      <span className="text-sm text-gray-800">{l.numero === l.nome ? 'nova' : `nova, como "${l.numero}"`}</span>
                    );
                  default:
                    return null;
                }
              }}
            />
          </>
        )}
      </SheetPanel>
      <SheetFooter>
        <span title={motivo ?? undefined}>
          <button
            type="button"
            onClick={trazer}
            disabled={motivo != null}
            className="h-9 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white enabled:hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {rotuloDoBotao}
          </button>
        </span>
      </SheetFooter>
    </Sheet>
  );
}
