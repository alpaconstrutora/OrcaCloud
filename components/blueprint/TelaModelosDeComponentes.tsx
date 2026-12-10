/**
 * MODELOS DE COMPONENTES (09/12/2026) — o lugar único de criar, editar e excluir o MODELO de cada componente.
 *
 * Pedido: "Criar Modelos de componentes … termos cadastrados os modelos de todos os componentes e também estar
 * disponíveis na importação e podermos parear camadas e modelos". Uma aba por categoria:
 *   Portas e Janelas      — `blueprint_opening_types` (`TabelaDeModelosDeEsquadria`);
 *   Guarda-corpos, Muros e portões, Vagas, Móveis e louças, Escadas — `blueprint_element_types`, a tela do catálogo
 *   filtrada pela família (`TelaCatalogoDeTipos familias=…`).
 * A tela Tipos deixa de listar essas famílias (uma operação, um lugar) e aponta para cá.
 */
import React, { useState } from 'react';
import { TabsBar, type TabsBarItem } from '../ui/TabsBar';
import TelaCatalogoDeTipos from './TelaCatalogoDeTipos';
import TabelaDeModelosDeEsquadria from './TabelaDeModelosDeEsquadria';
import PecasDoGuardaCorpo from './PecasDoGuardaCorpo';
import type { Material } from '../../utils/blueprintMateriais';
import type { PropriedadesDoTipo } from '../../utils/blueprintTipos';
import type { FamiliaDeTipo } from '../../utils/blueprintTipos';
import type { TipoDeEsquadria } from '../../services/blueprintOpeningTypeService';

type Aba = 'portas' | 'janelas' | 'guarda-corpos' | 'muros' | 'vagas' | 'moveis' | 'escadas';

/** As famílias do catálogo de tipos que são MODELO de componente — moram nesta tela, não na tela Tipos. */
export const FAMILIAS_DE_MODELO: readonly FamiliaDeTipo[] = ['GUARDA_CORPO', 'MURO', 'VAGA', 'COMPONENTE', 'ESCADA'];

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
  /** Guarda-corpo por peças: a biblioteca de materiais, para o material de cada peça do modelo. */
  materiais?: readonly Material[];
}

const SEM_MATERIAIS: readonly Material[] = [];

/** A seção "Peças" no drawer do modelo de guarda-corpo (10/12/2026); nas outras famílias, nada. */
function secaoDePecas(materiais: readonly Material[]) {
  return (p: PropriedadesDoTipo, mudar: (p: PropriedadesDoTipo) => void) =>
    p.familia === 'GUARDA_CORPO' ? (
      <PecasDoGuardaCorpo
        pecas={p.pecas}
        tipo={p.tipo}
        vedacao={p.material}
        alturaMm={p.alturaMm}
        espessuraMm={p.espessuraMm}
        materiais={materiais}
        onMudar={(pecas) => {
          const { pecas: _antes, ...resto } = p;
          mudar(pecas ? { ...resto, pecas } : resto);
        }}
      />
    ) : null;
}

export default function TelaModelosDeComponentes({ catalogo, esquadrias, materiais = SEM_MATERIAIS }: Props) {
  const [aba, setAba] = useState<Aba>('portas');
  const atual = ABAS.find((a) => a.id === aba)!;
  const contagem = (a: (typeof ABAS)[number]) =>
    a.kinds ? esquadrias.tipos.filter((t) => a.kinds!.includes(t.kind)).length : catalogo.tipos.filter((t) => t.familia === a.familia).length;

  return (
    <div data-testid="tela-modelos-de-componentes">
      <TabsBar
        tabs={ABAS.map((a) => ({ id: a.id, label: a.label, badge: contagem(a), badgeTitulo: 'Modelos cadastrados' }))}
        value={aba}
        onChange={setAba}
        rotulo="Categorias de componente"
      />
      {atual.kinds ? (
        <TabelaDeModelosDeEsquadria key={aba} {...esquadrias} kinds={atual.kinds} />
      ) : (
        <TelaCatalogoDeTipos key={aba} {...catalogo} familias={[atual.familia!]} nomeDoItem="modelo" secaoExtra={atual.familia === 'GUARDA_CORPO' ? secaoDePecas(materiais) : undefined} />
      )}
    </div>
  );
}
