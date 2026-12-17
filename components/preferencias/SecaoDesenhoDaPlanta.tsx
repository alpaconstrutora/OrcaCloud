import React, { useId } from 'react';
import { Combine } from 'lucide-react';
import SecaoTitulo from '../ui/SecaoTitulo';
import { usePreferenciaDaPlanta } from '../../hooks/usePreferenciaDaPlanta';
import { CATALOGO_DE_LANCAMENTO } from '../../utils/preferencias/catalogoLancamento';

/** As duas opções do "Juntar os ambientes" (valor gravado: manter as pontas = true). */
const OPCOES: readonly { valor: boolean; rotulo: string }[] = [
  { valor: true, rotulo: 'Manter a ponta de parede junto de porta (batente); sem porta, não fica ponta' },
  { valor: false, rotulo: 'Tirar a parede inteira entre os dois ambientes' },
];

/**
 * Seção "Desenho" das Preferências da Planta (07/12/2026; duas opções desde 15/12/2026) — pedidos:
 * *"ao escolher juntar ambientes o app está criando colunete. Coloque como opção em preferências"* e, depois que um
 * trecho de 40 cm da Torre B sumiu num Juntar, *"Manter as pontas, mas inserir em preferências as duas opções para o
 * usuário decidir"*.
 *
 * Preferência do USUÁRIO `planta.lancamento.pontasAoJuntar` (`usePreferenciaDaPlanta` com o catálogo do lançamento),
 * padrão = manter as pontas: excluir um vão livre e escolher "Juntar os ambientes" tira só o trecho do vão. A outra
 * opção tira a parede do lado comum inteira. Vale para quem está logado, em qualquer organização (REGRA #5).
 */
export default function SecaoDesenhoDaPlanta() {
  const [manterPontas, setManterPontas] = usePreferenciaDaPlanta<boolean>('pontasAoJuntar', CATALOGO_DE_LANCAMENTO);
  const nome = useId();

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
        <div role="radiogroup" aria-label="Juntar os ambientes" className="space-y-3">
          {OPCOES.map((o) => (
            <label key={String(o.valor)} className="flex cursor-pointer items-start gap-3 text-sm font-normal text-gray-900">
              <input
                type="radio"
                name={nome}
                checked={(manterPontas !== false) === o.valor}
                onChange={() => setManterPontas(o.valor)}
                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer border-gray-300 text-blue-600 focus:ring-2 focus:ring-blue-500/20"
              />
              <span>{o.rotulo}</span>
            </label>
          ))}
        </div>
      </div>
    </section>
  );
}
