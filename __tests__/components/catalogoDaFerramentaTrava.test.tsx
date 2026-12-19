// @vitest-environment jsdom
/**
 * CATÁLOGO DA FERRAMENTA (18/12/2026): os modelos valem para todas as organizações. Quem não tem acesso total vê tudo,
 * mas os botões de criar, editar e apagar ficam desligados e dizem por quê.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TelaCatalogoDeTipos from '../../components/blueprint/TelaCatalogoDeTipos';
import { ConfirmProvider } from '../../components/ui/confirm';
import { EMAILS_ACESSO_TOTAL } from '../../lib/acessoTotal';
import { useStore } from '../../store/useStore';

const nada = vi.fn(async () => {});
function montar(email: string) {
  useStore.setState({ session: { user: { id: 'u', email } } as never });
  render(
    <ConfirmProvider>
      <TelaCatalogoDeTipos
        tipos={[{ id: 'v1', familia: 'VAGA', nome: 'Vaga da garagem', propriedades: { familia: 'VAGA', tipo: 'COMUM', larguraMm: 2400, comprimentoMm: 4800 }, active: true }]}
        familias={['VAGA']} nomeDoItem="modelo" carregando={false} indisponivel={null} usos={new Map()}
        onRenomear={nada} onAtivar={nada} onExcluir={nada} onSemear={nada} onCriar={nada} onEditarPropriedades={nada}
      />
    </ConfirmProvider>,
  );
}
/** Os botões que gravam: criar, semear e os da linha. */
const gravadores = () => [screen.getByRole('button', { name: /novo modelo/i }), screen.getByTestId('semear-tipos'), ...screen.getAllByRole('button', { name: /Vaga da garagem/ })] as HTMLButtonElement[];

afterEach(() => useStore.setState({ session: null }));

describe('catálogo da ferramenta na tela', () => {
  it('sem acesso total: vê o modelo, e cada botão que grava fica desligado com o motivo', () => {
    montar('alguem@exemplo.com.br');
    expect(screen.getByText('Vaga da garagem')).toBeInTheDocument();
    expect(gravadores().length).toBeGreaterThan(3);
    for (const b of gravadores()) {
      expect(b).toBeDisabled();
      expect(b.closest('[title]')!.getAttribute('title')).toMatch(/só o acesso total/);
    }
  });

  it('com acesso total: tudo ligado; não há coluna nem cópia por organização', () => {
    montar(EMAILS_ACESSO_TOTAL[0]);
    for (const b of gravadores()) expect(b).toBeEnabled();
    expect(screen.queryByText(/Organização/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Copiar/ })).toBeNull();
  });
});
