import React, { useEffect, useMemo, useState } from 'react';
import { Layers } from 'lucide-react';
import type { TipoDeElemento } from '../../services/blueprintElementTypeService';
import { somaDasCamadas, wallLength, type BlueprintModel, type Wall } from '../../utils/blueprintKernel';
import { camadasDoModelo } from '../../utils/blueprintModelosDeComposicao';
import {
  lerParedes,
  paredesDoLugar,
  ROTULO_DO_TIPO_PELO_LADO,
  separarPeloModelo,
  TIPOS_PELO_LADO,
  type LugarDasParedes,
  type TipoPeloLado,
} from '../../utils/blueprintParedesDoModelo';
import type { ContextoDasTorres } from '../../utils/blueprintTorreDaPeca';
import { compararNumeros, rotuloDaUnidade } from '../../utils/blueprintUnidades';
import { useEscolha } from '../ui/confirm';
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetPanel, SheetTitle } from '../ui/sheet';
import OpcoesDeModeloDeParede from './OpcoesDeModeloDeParede';

/**
 * APLICAR O MODELO A VÁRIAS PAREDES (18/12/2026, `docs/planos/2026-12-18-modelo-em-varias-paredes.md`).
 *
 * Sem véu: as paredes escolhidas do pavimento aberto ficam destacadas na planta (`onDestacar`). Destacar não é
 * selecionar — o Delete não as apaga. Parede que já tem composição: o app pergunta antes de trocar (pedido do usuário).
 */
interface Props {
  model: BlueprintModel;
  /** A parede de onde se abriu: dá o lugar, o tipo e o modelo iniciais. */
  parede: Wall;
  /** O pavimento à vista: só as paredes dele aparecem destacadas. */
  levelId: string | null;
  modelos: readonly TipoDeElemento[];
  /** Com duas torres ou mais no empreendimento. */
  torres?: { lista: readonly { id: string; nome: string }[]; contexto: ContextoDasTorres } | null;
  /** As paredes da outra torre, travadas no pavimento (uid do pavimento não importa: só o dado). */
  travadasNoPavimento: (levelId: string) => ReadonlySet<string> | null;
  onDestacar: (ids: ReadonlySet<string> | null) => void;
  /** Aplica e diz se o desenho aceitou. */
  onAplicar: (paredes: readonly Wall[], nome: string) => boolean;
  onClose: () => void;
  topPx?: number;
}

const CAMPO =
  'h-9 w-full rounded-[6px] border border-gray-300 bg-white px-2 text-sm font-normal text-slate-800 outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 disabled:text-slate-500 enabled:hover:border-gray-400';

const chaveDoLugar = (l: LugarDasParedes): string =>
  l.tipo === 'PAVIMENTO' ? `PAVIMENTO:${l.levelId}` : l.tipo === 'UNIDADE' ? `UNIDADE:${l.unidadeId}` : l.tipo === 'TORRE' ? `TORRE:${l.torreId}` : 'PROJETO';

function lugarDaChave(chave: string): LugarDasParedes {
  const i = chave.indexOf(':');
  const id = chave.slice(i + 1);
  if (chave.startsWith('PAVIMENTO')) return { tipo: 'PAVIMENTO', levelId: id };
  if (chave.startsWith('UNIDADE')) return { tipo: 'UNIDADE', unidadeId: id };
  if (chave.startsWith('TORRE')) return { tipo: 'TORRE', torreId: id };
  return { tipo: 'PROJETO' };
}

const paredesTexto = (n: number) => `${n} ${n === 1 ? 'parede' : 'paredes'}`;

export default function GavetaModeloEmVariasParedes({ model, parede, levelId, modelos, torres, travadasNoPavimento, onDestacar, onAplicar, onClose, topPx }: Props) {
  const escolher = useEscolha();
  const leituras = useMemo(() => lerParedes(model, torres?.contexto ?? null), [model, torres]);
  // A cópia do pavimento tipo segue a origem: quem abre por ela escolhe na origem.
  const origem = model.levels.find((l) => l.id === parede.levelId)?.tipoDeId ?? parede.levelId;
  const [nome, setNome] = useState(() => (modelos.some((t) => t.nome === parede.modelo) ? parede.modelo! : ''));
  const [chave, setChave] = useState(() => chaveDoLugar({ tipo: 'PAVIMENTO', levelId: origem }));
  const [tipos, setTipos] = useState<ReadonlySet<TipoPeloLado>>(() => new Set([leituras.find((l) => l.wall.id === parede.id)?.tipo ?? 'EXTERNA']));
  const [espessura, setEspessura] = useState('');

  const doLugar = useMemo(() => {
    const lugar = lugarDaChave(chave);
    return paredesDoLugar(leituras, lugar, lugar.tipo === 'PAVIMENTO' ? travadasNoPavimento(lugar.levelId) : null);
  }, [leituras, chave, travadasNoPavimento]);
  const porTipo = useMemo(() => new Map(TIPOS_PELO_LADO.map((t) => [t, doLugar.filter((l) => l.tipo === t).length])), [doLugar]);
  const dosTipos = useMemo(() => doLugar.filter((l) => tipos.has(l.tipo)).map((l) => l.wall), [doLugar, tipos]);
  const espessuras = useMemo(() => {
    const m = new Map<number, number>();
    for (const w of dosTipos) m.set(w.thicknessMm, (m.get(w.thicknessMm) ?? 0) + 1);
    return [...m].sort((a, b) => a[0] - b[0]);
  }, [dosTipos]);
  // A espessura escolhida pode não existir no lugar novo: vale "Todas", e o campo mostra isso.
  const espessuraValida = espessuras.some(([mm]) => String(mm) === espessura) ? espessura : '';
  const alvo = useMemo(() => dosTipos.filter((w) => !espessuraValida || String(w.thicknessMm) === espessuraValida), [dosTipos, espessuraValida]);

  const modelo = modelos.find((t) => t.nome === nome);
  const camadas = useMemo(() => (modelo ? camadasDoModelo(modelo.propriedades) : []), [modelo]);
  const partes = useMemo(() => separarPeloModelo(alvo, nome, camadas), [alvo, nome, camadas]);
  const aMudar = partes.livres.length + partes.comOutra.length;
  const espessuraNova = somaDasCamadas(camadas);
  const mudamDeEspessura = [...partes.livres, ...partes.comOutra].filter((w) => w.thicknessMm !== espessuraNova).length;

  useEffect(() => {
    onDestacar(new Set(alvo.map((w) => w.id)));
  }, [alvo, onDestacar]);
  useEffect(() => () => onDestacar(null), [onDestacar]);

  const nesteAndar = alvo.filter((w) => w.levelId === levelId).length;
  const metros = alvo.reduce((s, w) => s + wallLength(w), 0) / 1000;
  const motivo = !modelo ? 'Escolha o modelo' : !alvo.length ? 'Nenhuma parede com estas escolhas' : !aMudar ? 'Todas já estão com este modelo' : null;

  async function aplicar() {
    if (motivo) return;
    let paredes = [...partes.livres, ...partes.comOutra];
    if (partes.comOutra.length) {
      const um = partes.comOutra.length === 1;
      const r = await escolher({
        title: `${paredesTexto(partes.comOutra.length)} já ${um ? 'tem' : 'têm'} composição`,
        message: `Aplicar "${nome}" também ${um ? 'nela' : 'nelas'}? A composição atual é substituída.`,
        opcoes: [
          { valor: 'TROCAR', rotulo: `Sim, aplicar às ${paredesTexto(paredes.length)}`, descricao: 'Troca também as que já têm composição.' },
          {
            valor: 'MANTER',
            rotulo: `Não, só às ${paredesTexto(partes.livres.length)} sem composição`,
            descricao: 'As que já têm composição ficam como estão.',
            desligadaPor: partes.livres.length ? undefined : 'Não há parede sem composição nesta escolha',
          },
        ],
      });
      if (!r) return;
      if (r === 'MANTER') paredes = partes.livres;
    }
    if (onAplicar(paredes, nome)) onClose();
  }

  const copias = (id: string) => model.levels.filter((l) => l.tipoDeId === id).length;
  const pavimentos = model.levels.filter((l) => leituras.some((x) => x.wall.levelId === l.id));
  const unidades = [...(model.unidades ?? [])].sort((a, b) => compararNumeros(a.numero, b.numero));

  return (
    <Sheet open onClose={onClose} size="md" modal={false} topPx={topPx}>
      <SheetHeader onClose={onClose}>
        <SheetTitle>
          <span className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-blue-700" />
            Aplicar modelo a várias paredes
          </span>
        </SheetTitle>
        <SheetDescription>As paredes escolhidas ficam destacadas na planta.</SheetDescription>
      </SheetHeader>
      <SheetPanel className="p-6">
        <div className="space-y-4" data-testid="modelo-varias-paredes">
          <label className="block text-xs font-medium text-slate-600">
            Modelo
            <select value={nome} onChange={(e) => setNome(e.target.value)} className={`mt-1 ${CAMPO}`}>
              <option value="">Escolher…</option>
              <OpcoesDeModeloDeParede modelos={modelos} />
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
            <legend className="text-xs font-medium text-slate-600">Quais paredes</legend>
            <div className="mt-1 space-y-1">
              {TIPOS_PELO_LADO.map((t) => {
                const n = porTipo.get(t) ?? 0;
                return (
                  <label key={t} className="flex h-9 items-center gap-2 text-sm text-slate-800" title={n ? undefined : 'Nenhuma parede deste tipo no lugar escolhido'}>
                    <input
                      type="checkbox"
                      checked={tipos.has(t)}
                      disabled={!n && !tipos.has(t)}
                      onChange={(e) => {
                        const novo = new Set(tipos);
                        if (e.target.checked) novo.add(t);
                        else novo.delete(t);
                        setTipos(novo);
                      }}
                      className="h-4 w-4 cursor-pointer rounded border-gray-300 text-blue-600 focus:ring-blue-500 disabled:opacity-40"
                    />
                    {ROTULO_DO_TIPO_PELO_LADO[t]} ({n})
                  </label>
                );
              })}
            </div>
          </fieldset>

          <label className="block text-xs font-medium text-slate-600">
            Espessura atual
            <select value={espessuraValida} onChange={(e) => setEspessura(e.target.value)} className={`mt-1 ${CAMPO}`}>
              <option value="">Todas</option>
              {espessuras.map(([mm, n]) => (
                <option key={mm} value={mm}>
                  {mm} mm ({n})
                </option>
              ))}
            </select>
          </label>

          <div className="border-t border-slate-200 pt-3 text-sm text-slate-700" data-testid="resumo-varias-paredes">
            <p className="font-medium text-slate-800">
              {paredesTexto(alvo.length)} · {metros.toFixed(2).replace('.', ',')} m
            </p>
            {alvo.length > nesteAndar && <p>{nesteAndar ? `${nesteAndar} neste pavimento, as outras em outros.` : 'Nenhuma no pavimento aberto.'}</p>}
            {modelo && mudamDeEspessura > 0 && (
              <p>
                {mudamDeEspessura} {mudamDeEspessura === 1 ? 'muda' : 'mudam'} de espessura, para {espessuraNova} mm.
              </p>
            )}
            {modelo && partes.comOutra.length > 0 && <p>{partes.comOutra.length} já com outra composição: o app pergunta antes de trocar.</p>}
            {modelo && partes.prontas.length > 0 && <p>{partes.prontas.length} já com este modelo: não mudam.</p>}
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
          {aMudar && modelo ? `Aplicar a ${paredesTexto(aMudar)}` : 'Aplicar'}
        </button>
      </SheetFooter>
    </Sheet>
  );
}
