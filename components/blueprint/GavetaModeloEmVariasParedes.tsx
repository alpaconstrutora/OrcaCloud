import React, { useCallback, useMemo, useState } from 'react';
import type { TipoDeElemento } from '../../services/blueprintElementTypeService';
import { somaDasCamadas, wallLength, type Wall } from '../../utils/blueprintKernel';
import { camadasDoModelo } from '../../utils/blueprintModelosDeComposicao';
import { lerParedes, ROTULO_DO_TIPO_PELO_LADO, separarPeloModelo, TIPOS_PELO_LADO, type LeituraDaParede } from '../../utils/blueprintParedesDoModelo';
import GavetaAplicarEmVarias, { type PropsDaCasca } from './GavetaAplicarEmVarias';
import OpcoesDeModeloDeParede from './OpcoesDeModeloDeParede';

/** "Aplicar a várias paredes" (18/12/2026): as paredes pelo que há dos dois lados, e a espessura atual. */
interface Props extends PropsDaCasca {
  parede: Wall;
  modelos: readonly TipoDeElemento[];
  onAplicar: (paredes: readonly Wall[], nome: string) => boolean;
}

const GRUPOS = TIPOS_PELO_LADO.map((t) => ({ valor: t, rotulo: ROTULO_DO_TIPO_PELO_LADO[t] }));
const grupoDe = (l: LeituraDaParede) => l.tipo;
const ESPESSURA = { rotulo: 'Espessura atual', valorDe: (l: LeituraDaParede) => l.wall.thicknessMm, texto: (v: number) => `${v} mm` };
const metros = (alvo: readonly LeituraDaParede[]) => `${(alvo.reduce((s, l) => s + wallLength(l.wall), 0) / 1000).toFixed(2).replace('.', ',')} m`;

export default function GavetaModeloEmVariasParedes({ parede, modelos, onAplicar, ...casca }: Props) {
  const { model, torres } = casca;
  const leituras = useMemo(() => lerParedes(model, torres?.contexto ?? null), [model, torres]);
  // A cópia do pavimento tipo segue a origem: quem abre por ela escolhe na origem.
  const daOrigem = useMemo(() => {
    if (leituras.some((l) => l.id === parede.id)) return parede.id;
    const origem = model.levels.find((l) => l.id === parede.levelId)?.tipoDeId;
    return leituras.find((l) => l.levelId === origem && l.wall.a.x === parede.a.x && l.wall.a.y === parede.a.y && l.wall.b.x === parede.b.x && l.wall.b.y === parede.b.y)?.id ?? parede.id;
  }, [leituras, model.levels, parede]);
  const [nome, setNome] = useState(() => (modelos.some((t) => t.nome === parede.modelo) ? parede.modelo! : ''));
  const modelo = modelos.find((t) => t.nome === nome);
  const camadas = useMemo(() => (modelo ? camadasDoModelo(modelo.propriedades) : []), [modelo]);
  const separar = useCallback((alvo: readonly LeituraDaParede[]) => separarPeloModelo(alvo, nome, camadas), [nome, camadas]);
  const espessuraNova = somaDasCamadas(camadas);

  return (
    <GavetaAplicarEmVarias
      {...casca}
      titulo="Aplicar modelo a várias paredes"
      nomes={['parede', 'paredes']}
      oQueTem="composição"
      leituras={leituras}
      pecaId={daOrigem}
      modelo={nome}
      nomeDoModelo={nome}
      opcoesDeModelo={<OpcoesDeModeloDeParede modelos={modelos} />}
      onModelo={setNome}
      rotuloDosGrupos="Quais paredes"
      grupos={GRUPOS}
      grupoDe={grupoDe}
      filtro={ESPESSURA}
      separar={separar}
      detalhe={metros}
      avisos={(aMudar) => {
        const n = aMudar.filter((l) => l.wall.thicknessMm !== espessuraNova).length;
        return n ? [`${n} ${n === 1 ? 'muda' : 'mudam'} de espessura, para ${espessuraNova} mm.`] : [];
      }}
      onAplicar={(alvo) => onAplicar(alvo.map((l) => l.wall), nome)}
    />
  );
}
