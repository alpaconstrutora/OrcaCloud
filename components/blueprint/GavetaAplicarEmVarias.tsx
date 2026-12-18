import React, { useEffect, useMemo, useState } from 'react';
import { Layers } from 'lucide-react';
import type { BlueprintModel } from '../../utils/blueprintKernel';
import { pecasDoLugar, type LeituraDaPeca, type LugarDasPecas } from '../../utils/blueprintAplicarEmVarias';
import type { ContextoDasTorres } from '../../utils/blueprintTorreDaPeca';
import { compararNumeros, rotuloDaUnidade } from '../../utils/blueprintUnidades';
import { useEscolha } from '../ui/confirm';
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetPanel, SheetTitle } from '../ui/sheet';

/**
 * APLICAR UM MODELO A VÁRIAS PEÇAS (18/12/2026, `docs/planos/2026-12-18-modelo-em-varias-pecas.md`) — a gaveta comum a
 * parede, porta, janela e demais componentes: modelo, onde, quais, resumo e a pergunta sobre as que já têm modelo
 * (pedido do usuário: o app pergunta, nunca decide calado).
 *
 * Sem véu: as peças que vão mudar no pavimento aberto ficam destacadas na planta (`onDestacar`). Destacar não é
 * selecionar — o Delete não as apaga.
 */
export interface TorresDaGaveta {
  lista: readonly { id: string; nome: string }[];
  contexto: ContextoDasTorres;
}

export interface AlvoDaGaveta<T> {
  /** Já seguem o modelo: não mudam. */
  prontas: readonly T[];
  /** Têm outro modelo: o app pergunta. */
  comOutra: readonly T[];
  livres: readonly T[];
  /** O modelo não cabe ali: ficam como estão, sem destaque. */
  naoCabem?: readonly T[];
}

/** O que a casca (parede, esquadria…) recebe do editor e só repassa. */
export interface PropsDaCasca {
  model: BlueprintModel;
  /** O pavimento à vista: só as peças dele aparecem destacadas. */
  levelId: string | null;
  /** Com duas torres ou mais no empreendimento. */
  torres?: TorresDaGaveta | null;
  /** As peças da outra torre, travadas no pavimento. */
  travadasNoPavimento: (levelId: string) => ReadonlySet<string> | null;
  onDestacar: (ids: ReadonlySet<string> | null) => void;
  onClose: () => void;
  topPx?: number;
}

interface Props<T extends LeituraDaPeca> extends PropsDaCasca {
  titulo: string;
  /** Singular e plural, no feminino: "parede/paredes", "janela/janelas", "peça/peças". */
  nomes: readonly [string, string];
  /** Como a pergunta chama o que a peça já tem: "composição" ou "modelo". */
  oQueTem: string;
  leituras: readonly T[];
  /** A peça de onde se abriu: dá o pavimento e o grupo iniciais. */
  pecaId: string;
  /** O modelo escolhido ('' = nenhum), o nome dele, as opções do select e a troca. */
  modelo: string;
  nomeDoModelo: string;
  opcoesDeModelo: React.ReactNode;
  onModelo: (valor: string) => void;
  /** "Quais": as caixas e a que cada peça pertence. */
  rotuloDosGrupos: string;
  grupos: readonly { valor: string; rotulo: string }[];
  grupoDe: (l: T) => string;
  /** Um filtro a mais (a espessura da parede). */
  filtro?: { rotulo: string; valorDe: (l: T) => number; texto: (v: number) => string };
  separar: (alvo: readonly T[]) => AlvoDaGaveta<T>;
  /** O detalhe depois da contagem ("240,65 m") e as linhas de aviso do que vai mudar. */
  detalhe?: (alvo: readonly T[]) => string;
  avisos?: (aMudar: readonly T[]) => string[];
  /** Aplica e diz se o desenho aceitou. */
  onAplicar: (pecas: readonly T[]) => boolean;
}

const CAMPO =
  'h-9 w-full rounded-[6px] border border-gray-300 bg-white px-2 text-sm font-normal text-slate-800 outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 disabled:text-slate-500 enabled:hover:border-gray-400';

function lugarDaChave(chave: string): LugarDasPecas {
  const id = chave.slice(chave.indexOf(':') + 1);
  if (chave.startsWith('PAVIMENTO')) return { tipo: 'PAVIMENTO', levelId: id };
  if (chave.startsWith('UNIDADE')) return { tipo: 'UNIDADE', unidadeId: id };
  if (chave.startsWith('TORRE')) return { tipo: 'TORRE', torreId: id };
  return { tipo: 'PROJETO' };
}

export default function GavetaAplicarEmVarias<T extends LeituraDaPeca>({
  model,
  levelId,
  torres,
  travadasNoPavimento,
  onDestacar,
  onClose,
  topPx,
  titulo,
  nomes,
  oQueTem,
  leituras,
  pecaId,
  modelo,
  nomeDoModelo,
  opcoesDeModelo,
  onModelo,
  rotuloDosGrupos,
  grupos,
  grupoDe,
  filtro,
  separar,
  detalhe,
  avisos,
  onAplicar,
}: Props<T>) {
  const escolher = useEscolha();
  const quantas = (n: number) => `${n} ${n === 1 ? nomes[0] : nomes[1]}`;
  const as = (n: number) => `${n === 1 ? 'à' : 'às'} ${quantas(n)}`;
  const [chave, setChave] = useState(() => `PAVIMENTO:${leituras.find((l) => l.id === pecaId)?.levelId ?? levelId ?? ''}`);
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(() => {
    const peca = leituras.find((l) => l.id === pecaId);
    return new Set(peca ? [grupoDe(peca)] : grupos.slice(0, 1).map((g) => g.valor));
  });
  const [valorDoFiltro, setValorDoFiltro] = useState('');

  const doLugar = useMemo(() => {
    const lugar = lugarDaChave(chave);
    return pecasDoLugar(leituras, lugar, lugar.tipo === 'PAVIMENTO' ? travadasNoPavimento(lugar.levelId) : null);
  }, [leituras, chave, travadasNoPavimento]);
  const porGrupo = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of doLugar) m.set(grupoDe(l), (m.get(grupoDe(l)) ?? 0) + 1);
    return m;
  }, [doLugar, grupoDe]);
  const dosGrupos = useMemo(() => doLugar.filter((l) => marcados.has(grupoDe(l))), [doLugar, marcados, grupoDe]);
  const opcoesDoFiltro = useMemo(() => {
    const m = new Map<number, number>();
    if (filtro) for (const l of dosGrupos) m.set(filtro.valorDe(l), (m.get(filtro.valorDe(l)) ?? 0) + 1);
    return [...m].sort((a, b) => a[0] - b[0]);
  }, [dosGrupos, filtro]);
  // O valor escolhido pode não existir no lugar novo: vale "Todas", e o campo mostra isso.
  const filtroValido = opcoesDoFiltro.some(([v]) => String(v) === valorDoFiltro) ? valorDoFiltro : '';
  const alvo = useMemo(() => (filtro && filtroValido ? dosGrupos.filter((l) => String(filtro.valorDe(l)) === filtroValido) : dosGrupos), [dosGrupos, filtro, filtroValido]);

  const partes = useMemo((): AlvoDaGaveta<T> => (modelo ? separar(alvo) : { prontas: [], comOutra: [], livres: alvo }), [modelo, separar, alvo]);
  const aMudar = useMemo(() => [...partes.livres, ...partes.comOutra], [partes]);
  const naoCabem = partes.naoCabem?.length ?? 0;

  useEffect(() => {
    const fora = new Set((partes.naoCabem ?? []).map((l) => l.id));
    onDestacar(new Set(alvo.filter((l) => !fora.has(l.id)).map((l) => l.id)));
  }, [alvo, partes, onDestacar]);
  useEffect(() => () => onDestacar(null), [onDestacar]);

  const nesteAndar = alvo.filter((l) => l.levelId === levelId).length;
  const motivo = !modelo
    ? 'Escolha o modelo'
    : !alvo.length
      ? `Nenhuma ${nomes[0]} com estas escolhas`
      : !aMudar.length
        ? naoCabem
          ? `O modelo não cabe em nenhuma ${nomes[0]} que falta`
          : 'Todas já estão com este modelo'
        : null;

  async function aplicar() {
    if (motivo) return;
    let pecas = aMudar;
    if (partes.comOutra.length) {
      const um = partes.comOutra.length === 1;
      const r = await escolher({
        title: `${quantas(partes.comOutra.length)} já ${um ? 'tem' : 'têm'} ${oQueTem}`,
        message: `Aplicar "${nomeDoModelo}" também ${um ? 'nela' : 'nelas'}? O que ${um ? 'ela tem' : 'elas têm'} hoje é substituído.`,
        opcoes: [
          { valor: 'TROCAR', rotulo: `Sim, aplicar ${as(pecas.length)}`, descricao: `Troca também as que já têm ${oQueTem}.` },
          {
            valor: 'MANTER',
            rotulo: `Não, só ${as(partes.livres.length)} sem ${oQueTem}`,
            descricao: `As que já têm ${oQueTem} ficam como estão.`,
            desligadaPor: partes.livres.length ? undefined : `Não há ${nomes[0]} sem ${oQueTem} nesta escolha`,
          },
        ],
      });
      if (!r) return;
      if (r === 'MANTER') pecas = [...partes.livres];
    }
    if (onAplicar(pecas)) onClose();
  }

  const copias = (id: string) => model.levels.filter((l) => l.tipoDeId === id).length;
  const pavimentos = model.levels.filter((l) => leituras.some((x) => x.levelId === l.id));
  const unidades = [...(model.unidades ?? [])].sort((a, b) => compararNumeros(a.numero, b.numero));

  return (
    <Sheet open onClose={onClose} size="md" modal={false} topPx={topPx}>
      <SheetHeader onClose={onClose}>
        <SheetTitle>
          <span className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-blue-700" />
            {titulo}
          </span>
        </SheetTitle>
        <SheetDescription>As {nomes[1]} escolhidas ficam destacadas na planta.</SheetDescription>
      </SheetHeader>
      <SheetPanel className="p-6">
        <div className="space-y-4" data-testid="aplicar-em-varias">
          <label className="block text-xs font-medium text-slate-600">
            Modelo
            <select value={modelo} onChange={(e) => onModelo(e.target.value)} className={`mt-1 ${CAMPO}`}>
              <option value="">Escolher…</option>
              {opcoesDeModelo}
            </select>
          </label>

          <label className="block text-xs font-medium text-slate-600">
            Onde
            <select value={chave} onChange={(e) => setChave(e.target.value)} className={`mt-1 ${CAMPO}`}>
              <option value="PROJETO">Projeto todo</option>
              {torres && torres.lista.length > 0 && (
                <optgroup label="Torre">
                  {torres.lista.map((t) => (
                    <option key={t.id} value={`TORRE:${t.id}`}>
                      {t.nome}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Pavimento">
                {pavimentos.map((l) => (
                  <option key={l.id} value={`PAVIMENTO:${l.id}`}>
                    {l.name}
                    {copias(l.id) ? ` (e ${copias(l.id)} ${copias(l.id) === 1 ? 'cópia' : 'cópias'})` : ''}
                  </option>
                ))}
              </optgroup>
              {unidades.length > 0 && (
                <optgroup label="Unidade">
                  {unidades.map((u) => (
                    <option key={u.id} value={`UNIDADE:${u.id}`}>
                      {rotuloDaUnidade(u)}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>

          <fieldset>
            <legend className="text-xs font-medium text-slate-600">{rotuloDosGrupos}</legend>
            <div className="mt-1 space-y-1">
              {grupos.map((g) => {
                const n = porGrupo.get(g.valor) ?? 0;
                return (
                  <label key={g.valor} className="flex h-9 items-center gap-2 text-sm text-slate-800" title={n ? undefined : `Nenhuma ${nomes[0]} deste tipo no lugar escolhido`}>
                    <input
                      type="checkbox"
                      checked={marcados.has(g.valor)}
                      disabled={!n && !marcados.has(g.valor)}
                      onChange={(e) => {
                        const novo = new Set(marcados);
                        if (e.target.checked) novo.add(g.valor);
                        else novo.delete(g.valor);
                        setMarcados(novo);
                      }}
                      className="h-4 w-4 cursor-pointer rounded border-gray-300 text-blue-600 focus:ring-blue-500 disabled:opacity-40"
                    />
                    {g.rotulo} ({n})
                  </label>
                );
              })}
            </div>
          </fieldset>

          {filtro && (
            <label className="block text-xs font-medium text-slate-600">
              {filtro.rotulo}
              <select value={filtroValido} onChange={(e) => setValorDoFiltro(e.target.value)} className={`mt-1 ${CAMPO}`}>
                <option value="">Todas</option>
                {opcoesDoFiltro.map(([v, n]) => (
                  <option key={v} value={v}>
                    {filtro.texto(v)} ({n})
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="border-t border-slate-200 pt-3 text-sm text-slate-700" data-testid="resumo-em-varias">
            <p className="font-medium text-slate-800">
              {quantas(alvo.length)}
              {detalhe ? ` · ${detalhe(alvo)}` : ''}
            </p>
            {alvo.length > nesteAndar && <p>{nesteAndar ? `${nesteAndar} neste pavimento, as outras em outros.` : 'Nenhuma no pavimento aberto.'}</p>}
            {modelo && avisos?.(aMudar).map((a) => <p key={a}>{a}</p>)}
            {modelo && partes.comOutra.length > 0 && (
              <p>
                {partes.comOutra.length} já {oQueTem === 'composição' ? 'com outra composição' : `${partes.comOutra.length === 1 ? 'tem' : 'têm'} ${oQueTem}, outro ou este com ajuste`}: o app pergunta antes de trocar.
              </p>
            )}
            {modelo && partes.prontas.length > 0 && <p>{partes.prontas.length} já com este modelo: não mudam.</p>}
            {modelo && naoCabem > 0 && (
              <p className="text-amber-700">
                {naoCabem === 1 ? '1 não comporta' : `${naoCabem} não comportam`} a medida do modelo: {naoCabem === 1 ? 'fica como está' : 'ficam como estão'}, sem destaque.
              </p>
            )}
          </div>
        </div>
      </SheetPanel>
      <SheetFooter>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-9 items-center rounded-[6px] border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 transition-all hover:border-blue-300 hover:text-blue-600 active:scale-95"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => void aplicar()}
          disabled={!!motivo}
          title={motivo ?? undefined}
          className="inline-flex h-9 items-center rounded-[6px] bg-blue-600 px-3.5 text-sm font-medium text-white transition-all hover:bg-blue-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {aMudar.length && modelo ? `Aplicar a ${quantas(aMudar.length)}` : 'Aplicar'}
        </button>
      </SheetFooter>
    </Sheet>
  );
}
