/**
 * "Área do Desenvolvedor" só para ACESSO TOTAL (28/11/2026).
 *
 * Antes a porta aceitava qualquer membro de organização, e a tela dava a quem entrava
 * por ela o mesmo poder do superadmin (`group === 'DESENVOLVEDOR'` em ~20 travas) —
 * botões que o banco recusava, como o link do celular em Minha organização › Usuários.
 * Regra agora: o grupo de login decide só o PORTAL; poder total = `temAcessoTotal(email)`.
 *
 * Trava:
 *  1. membro de organização SEM acesso total escolhendo a Área do Desenvolvedor → recusa,
 *     dizendo por onde entrar (e nem consulta a tabela);
 *  2. a mesma pessoa pelo Portal do Colaborador → entra;
 *  3. conta de acesso total pela Área do Desenvolvedor → entra.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest';

const consultas: string[] = [];
vi.mock('../lib/supabase', () => {
    const cadeia = {
        select: () => cadeia, ilike: () => cadeia, limit: () => cadeia,
        maybeSingle: async () => ({ data: { id: 'm1' }, error: null }),
    };
    return { supabase: { from: (t: string) => { consultas.push(t); return cadeia; }, rpc: vi.fn() } };
});

import { profileService, MENSAGEM_AREA_DO_DESENVOLVEDOR_SO_ACESSO_TOTAL } from '../services/profileService';
import { ProfileGroup } from '../types';

describe('Área do Desenvolvedor — só acesso total', () => {
    beforeEach(() => { consultas.length = 0; });

    it('1. membro sem acesso total é recusado e orientado ao Portal do Colaborador', async () => {
        const r = await profileService.validateAccess('claudinei@exemplo.com.br', ProfileGroup.DEVELOPER);
        expect(r).toEqual({ isValid: false, error: MENSAGEM_AREA_DO_DESENVOLVEDOR_SO_ACESSO_TOTAL });
        expect(r.error).toMatch(/Portal do Colaborador/);
        expect(consultas).toEqual([]);
    });

    it('2. a mesma pessoa entra pelo Portal do Colaborador', async () => {
        expect(await profileService.validateAccess('claudinei@exemplo.com.br', ProfileGroup.USER)).toEqual({ isValid: true });
    });

    it('3. conta de acesso total entra pela Área do Desenvolvedor', async () => {
        expect(await profileService.validateAccess('Desenvolvedor@alpaconstrutora.com.br', ProfileGroup.DEVELOPER)).toEqual({ isValid: true });
    });
});

// ── Catraca: o grupo de login não volta a ser trava de poder ────────────────────
// Só estes arquivos podem citar o grupo DESENVOLVEDOR — todos para escolher PORTAL,
// rótulo ou a própria porta de entrada, nunca para liberar botão/rota/edição.
// Arquivo novo que precise de "acesso total" usa `temAcessoTotal(email)` (lib/acessoTotal.ts).
import fs from 'node:fs';
import path from 'node:path';

const PERMITIDOS = new Set([
    'components/Auth.tsx',                 // texto da porta escolhida
    'components/LoginGateway.tsx',         // cartão da porta
    'components/Layout.tsx',               // rótulo "Desenvolvedor", menu interno, painel de avisos
    'components/NotificationsCenter.tsx',  // usuário interno vê os avisos da org
    'components/OpuraDocsModule.tsx',      // só comentário
    'hooks/useAuthSync.ts',                // porta → perfil
    'services/profileService.ts',          // a própria porta
    'types/users.ts',                      // o enum
    'utils/acessoAoMarket.ts',             // portal interno
]);
const RAIZ = path.resolve(__dirname, '..');
const PADRAO = /'DESENVOLVEDOR'|ProfileGroup\.DEVELOPER|UserProfile\.DEVELOPER/;

function arquivos(dir: string): string[] {
    return fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true }).flatMap(e => {
        const rel = `${dir}/${e.name}`;
        if (e.isDirectory()) return arquivos(rel);
        return /\.(ts|tsx)$/.test(e.name) ? [rel] : [];
    });
}

describe('catraca — grupo de login não dá poder', () => {
    it('só os arquivos de portal/porta citam o grupo DESENVOLVEDOR', () => {
        const citam = ['components', 'hooks', 'services', 'utils', 'lib', 'types']
            .flatMap(arquivos)
            .concat(['App.tsx'])
            .filter(f => PADRAO.test(fs.readFileSync(path.join(RAIZ, f), 'utf8')));
        expect(citam.filter(f => !PERMITIDOS.has(f))).toEqual([]);
    });
});
