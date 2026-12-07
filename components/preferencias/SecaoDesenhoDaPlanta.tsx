import React from 'react';
import { Combine } from 'lucide-react';
import TableSwitch from '../ui/TableSwitch';
import SecaoTitulo from '../ui/SecaoTitulo';
import { usePreferenciaDaPlanta } from '../../hooks/usePreferenciaDaPlanta';
import { CATALOGO_DE_LANCAMENTO } from '../../utils/preferencias/catalogoLancamento';

const ROTULO = 'Juntar ambientes: manter as pontas de parede do vão';

/**
 * Seção "Desenho" das Preferências da Planta (07/12/2026) — pedido: *"ao escolher juntar ambientes o app está criando
 * colunete. Coloque como opção em preferências e por padrão desabilitado"*.
 *
 * Preferência do USUÁRIO `planta.lancamento.pontasAoJuntar` (`usePreferenciaDaPlanta` com o catálogo do lançamento),
 * padrão desligada: excluir um vão livre e escolher "Juntar os ambientes" tira a parede do lado comum inteira. Ligada,
 * tira só o trecho do vão e as pontas ficam. Vale para quem está logado, em qualquer organização (REGRA #5).
 */
export default function SecaoDesenhoDaPlanta() {
  const [manterPontas, setManterPontas] = usePreferenciaDaPlanta<boolean>('pontasAoJuntar', CATALOGO_DE_LANCAMENTO);
  const ligado = manterPontas === true;

  return (
    <section aria-labelledby="pref-planta-desenho-titulo" className="space-y-8">
      <div>
        <h3 id="pref-planta-desenho-titulo" className="text-sm font-bold text-slate-900">
          Desenho
        </h3>
        <p className="mt-1 text-sm text-slate-500">Como a planta muda o desenho quando você edita. Vale só para você, em qualquer computador.</p>
      </div>

      <div className="space-y-4">
        <SecaoTitulo icon={Combine} titulo="Juntar os ambientes" />
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-normal text-gray-900">{ROTULO}</p>
            <p className="mt-1 text-xs text-gray-500">
              Ao excluir um vão livre e escolher &apos;Juntar os ambientes&apos;: desligado, sai a parede inteira entre os dois
              ambientes; ligado, sai só o trecho do vão e os pedaços de parede dos lados dele ficam (colunetes).
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <TableSwitch checked={ligado} onChange={() => setManterPontas(!ligado)} ariaLabel={ROTULO} />
            <span className="w-[4.5rem] text-sm font-normal text-gray-900">{ligado ? 'Ligado' : 'Desligado'}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
