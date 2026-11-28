// @vitest-environment jsdom
/**
 * E5 do edital (docs/planos/2026-11-27-edital-assembleia-modelo.md) — decisão do usuário
 * (28/11): "Só o dela, e marcado". A validação pública (QR do PDF) mostra "Emitido por:
 * Portal do Síndico — <nome>" quando o banco devolve `doc_gen_validar.emitido_pelo_portal`
 * (r2: calculado do evento EDITAL_EMITIDO, nunca de metadados do GED); sem ele, nada.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sb = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: { rpc: sb.rpc } }));

import { PublicDocumentoChecker } from '../components/public/PublicDocumentoChecker';

const ID = '99999999-8888-4777-8666-555555555555';
const base = { encontrado: true, tipo: 'Edital de assembleia', numero: 'ED-003/2026', situacao: 'EMITIDO', emitente: 'Administradora',
    destinatario: 'Condôminos', data: '2026-11-28', emitido_em: '2026-11-28T15:00:00Z', sha256: 'abc' };

beforeEach(() => {
    vi.clearAllMocks();
    window.history.pushState({}, '', `/publico/validar-documento/${ID}`);
});

describe('validação pública: publicado pelo Portal do Síndico', () => {
    it('com a marca: "Emitido por — Portal do Síndico — <nome>"', async () => {
        sb.rpc.mockResolvedValue({ data: { ...base, emitido_pelo_portal: 'Portal do Síndico — Sara Souza' }, error: null });
        render(<PublicDocumentoChecker />);
        expect(await screen.findByText('Portal do Síndico — Sara Souza')).toBeInTheDocument();
        expect(screen.getByText('Emitido por')).toBeInTheDocument();
        expect(sb.rpc).toHaveBeenCalledWith('doc_gen_validar', { p_documento_id: ID });
    });

    it('sem a marca (administradora): a linha não aparece', async () => {
        // Um metadado "publicado_por" que chegue por outro caminho não vira marca na página.
        sb.rpc.mockResolvedValue({ data: { ...base, emitido_pelo_portal: null, publicado_por: 'Portal do Síndico — Forjado' }, error: null });
        render(<PublicDocumentoChecker />);
        expect(await screen.findByText('Administradora')).toBeInTheDocument();
        expect(screen.queryByText('Emitido por')).not.toBeInTheDocument();
        expect(screen.queryByText(/Forjado/)).not.toBeInTheDocument();
    });
});
