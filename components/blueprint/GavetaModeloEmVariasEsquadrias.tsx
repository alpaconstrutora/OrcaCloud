import React, { useCallback, useMemo, useState } from 'react';
import type { TipoDeEsquadria } from '../../services/blueprintOpeningTypeService';
import type { Opening } from '../../utils/blueprintKernel';
import { lerAberturas, medidaDaEsquadria, mudaDeTamanho, separarEsquadrias, type LeituraDaAbertura } from '../../utils/blueprintEsquadriasEmVarias';
import { textoEmCm } from '../../utils/blueprintMedidaCm';
import GavetaAplicarEmVarias, { type PropsDaCasca } from './GavetaAplicarEmVarias';

/** "Aplicar a várias portas/janelas" (18/12/2026): só as do mesmo tipo da peça, escolhidas pela medida. */
interface Props extends PropsDaCasca {
  abertura: Opening;
  /** Os modelos de esquadria; aqui só entram os do mesmo tipo da peça. */
  modelos: readonly TipoDeEsquadria[];
  onAplicar: (aberturas: readonly Opening[], modelo: TipoDeEsquadria) => boolean;
}

const grupoDe = (l: LeituraDaAbertura) => l.grupo;

export default function GavetaModeloEmVariasEsquadrias({ abertura, modelos, onAplicar, ...casca }: Props) {
  const { model, torres } = casca;
  const janela = abertura.kind === 'window';
  const leituras = useMemo(() => lerAberturas(model, abertura.kind, torres?.contexto ?? null), [model, abertura.kind, torres]);
  // A cópia do pavimento tipo segue a origem: quem abre por ela escolhe na origem (a mesma posição na parede de mesma posição).
  const daOrigem = useMemo(() => {
    if (leituras.some((l) => l.id === abertura.id)) return abertura.id;
    const paredes = new Map(model.walls.map((w) => [w.id, w]));
    const w = paredes.get(abertura.wallId);
    const origem = model.levels.find((l) => l.id === w?.levelId)?.tipoDeId;
    return (
      leituras.find((l) => {
        const v = paredes.get(l.abertura.wallId)!;
        return l.levelId === origem && l.abertura.offsetMm === abertura.offsetMm && v.a.x === w!.a.x && v.a.y === w!.a.y && v.b.x === w!.b.x && v.b.y === w!.b.y;
      })?.id ?? abertura.id
    );
  }, [leituras, model.walls, model.levels, abertura]);
  const grupos = useMemo(() => {
    const area = new Map(leituras.map((l) => [l.grupo, l.abertura.widthMm * l.abertura.heightMm]));
    return [...area].sort((a, b) => a[1] - b[1]).map(([valor]) => ({ valor, rotulo: valor }));
  }, [leituras]);

  const doTipo = useMemo(() => modelos.filter((t) => t.kind === abertura.kind), [modelos, abertura.kind]);
  // Pelo id: em "Todas as organizações" dois modelos podem ter o mesmo nome.
  const [modeloId, setModeloId] = useState(() => doTipo.find((t) => t.nome === abertura.esquadria?.nome)?.id ?? '');
  const modelo = doTipo.find((t) => t.id === modeloId);
  const separar = useCallback((alvo: readonly LeituraDaAbertura[]) => (modelo ? separarEsquadrias(model, alvo, modelo) : { prontas: [], comOutra: [], livres: alvo }), [model, modelo]);

  return (
    <GavetaAplicarEmVarias
      {...casca}
      titulo={janela ? 'Aplicar modelo a várias janelas' : 'Aplicar modelo a várias portas'}
      nomes={janela ? ['janela', 'janelas'] : ['porta', 'portas']}
      oQueTem="modelo"
      leituras={leituras}
      pecaId={daOrigem}
      modelo={modeloId}
      nomeDoModelo={modelo?.nome ?? ''}
      opcoesDeModelo={doTipo.map((t) => (
        <option key={t.id} value={t.id}>
          {t.nome} ({medidaDaEsquadria(t)})
        </option>
      ))}
      onModelo={setModeloId}
      rotuloDosGrupos={janela ? 'Quais janelas' : 'Quais portas'}
      grupos={grupos}
      grupoDe={grupoDe}
      separar={separar}
      avisos={(aMudar) => {
        const n = modelo ? aMudar.filter((l) => mudaDeTamanho(l.abertura, modelo)).length : 0;
        return n ? [`${n} ${n === 1 ? 'muda' : 'mudam'} de medida, para ${medidaDaEsquadria(modelo!)}${janela ? ` com peitoril de ${textoEmCm(modelo!.sillMm)} cm` : ''}.`] : [];
      }}
      onAplicar={(alvo) => !!modelo && onAplicar(alvo.map((l) => l.abertura), modelo)}
    />
  );
}
