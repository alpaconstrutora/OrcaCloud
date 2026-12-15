/**
 * Dirigir a gaveta "Parear camadas e blocos" do painel de importação DXF nos testes (15/12/2026): o seletor de papel e
 * o de modelo por camada, e a lista de blocos, saíram do painel e moram na gaveta.
 */
import { fireEvent, screen, within } from '@testing-library/react';

const abrir = () => fireEvent.click(screen.getByRole('button', { name: /Parear camadas e blocos/ }));
const marcar = (tipo: 'camada' | 'bloco', nome: string) =>
  fireEvent.click(screen.getByRole('checkbox', { name: `Marcar ${tipo === 'camada' ? 'a camada' : 'o bloco'} ${nome}` }));

/** Pareia a camada (ou o bloco) ao componente da direita e aplica. */
export function parear(tipo: 'camada' | 'bloco', nome: string, componente: RegExp | string) {
  abrir();
  marcar(tipo, nome);
  fireEvent.click(screen.getByRole('button', { name: componente }));
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar e reconhecer' }));
}

/** O que a gaveta mostra na linha da camada/bloco ("Automático: porta · Porta 80", ou o destino pareado). */
export function naGaveta(nome: string): string {
  abrir();
  const texto = within(screen.getByTestId(`entrada-${nome}`)).getAllByText(/./).map((e) => e.textContent).join(' | ');
  fireEvent.click(screen.getByRole('button', { name: 'Fechar painel' }));
  return texto;
}

/** As camadas marcadas como parede, como o painel as lista. */
export const camadasDeParede = () => screen.getByTestId('camadas-de-parede').textContent ?? '';
