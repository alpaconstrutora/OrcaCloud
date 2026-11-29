// components/empreendimento/SeletorDeTorre.tsx
//
// Uma torre por vez (Torres & Unidades): o seletor que as sub-abas Torres, Unidades, Áreas comuns e Vista da janela
// usam para escolher a torre exibida (29/11/2026, docs/planos/2026-11-29-torres-e-areas-comuns-uma-torre-por-vez.md).
// É o `SeletorDeEscopo` (components/ui) com o rótulo "Torre" — generalizado ao levar o padrão ao app.

import React from 'react';
import { SeletorDeEscopo, type OpcaoDeEscopo } from '../ui/SeletorDeEscopo';

export type OpcaoDeTorre = OpcaoDeEscopo<string>;

export const SeletorDeTorre: React.FC<{ opcoes: OpcaoDeTorre[]; valor: string; onTrocar: (id: string) => void }> = ({ opcoes, valor, onTrocar }) => (
  <SeletorDeEscopo data-testid="seletor-de-torre" rotulo="Torre" rotuloDoGrupo="Torre exibida" opcoes={opcoes} valor={valor} onTrocar={onTrocar} />
);

export default SeletorDeTorre;
