// @vitest-environment jsdom
/**
 * A PERGUNTA DO ESQUADRO na tela de importação (09/12/2026). Decisão do usuário: "Na tela de importação, incluir essa
 * pergunta e o usuário decide" — nenhuma das opções vem marcada; quem importa escolhe.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PerguntaDoEsquadro, { grausDoEsquadro, MOTIVO_SEM_ESCOLHA_DO_ESQUADRO } from '../../components/blueprint/PerguntaDoEsquadro';

describe('PerguntaDoEsquadro', () => {
  it('nenhuma opção vem marcada', () => {
    render(<PerguntaDoEsquadro escolha={null} onEscolha={() => {}} limiteGraus={3} onLimiteGraus={() => {}} />);
    const grupo = screen.getByRole('radiogroup', { name: 'Ângulos das paredes' });
    expect(grupo).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Manter como no arquivo' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('radio', { name: 'Esquadrejar' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByLabelText('Limite do esquadro em graus')).toBeNull();
  });

  it('escolher devolve a opção; com Esquadrejar aparecem o limite e o aviso da planta de fundo', () => {
    const onEscolha = vi.fn();
    const onLimite = vi.fn();
    const { rerender } = render(<PerguntaDoEsquadro escolha={null} onEscolha={onEscolha} limiteGraus={3} onLimiteGraus={onLimite} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Esquadrejar' }));
    expect(onEscolha).toHaveBeenCalledWith('ESQUADREJAR');
    rerender(<PerguntaDoEsquadro escolha="ESQUADREJAR" onEscolha={onEscolha} limiteGraus={3} onLimiteGraus={onLimite} resultado={{ esquadrejadas: 4, foraDoLimite: 1 }} />);
    const campo = screen.getByLabelText('Limite do esquadro em graus') as HTMLInputElement;
    expect(campo.value).toBe('3');
    fireEvent.change(campo, { target: { value: '5' } });
    expect(onLimite).toHaveBeenCalledWith(5);
    expect(screen.getByText(/4 parede\(s\) postas no esquadro/)).toBeTruthy();
    expect(screen.getByText(/1 ficou como no arquivo \(mais de 3°\)/)).toBeTruthy();
    expect(screen.getByText(/planta de fundo continua no ângulo original/)).toBeTruthy();
  });

  it('grausDoEsquadro: só com Esquadrejar há ângulo; o motivo do botão desligado é explícito', () => {
    expect(grausDoEsquadro('ESQUADREJAR', 3)).toBe(3);
    expect(grausDoEsquadro('MANTER', 3)).toBeNull();
    expect(grausDoEsquadro(null, 3)).toBeNull();
    expect(MOTIVO_SEM_ESCOLHA_DO_ESQUADRO).toBe('Escolha como tratar os ângulos das paredes');
  });
});
