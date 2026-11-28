import { describe, it, expect } from 'vitest';
import {
    bloqueiosDoDisparo, bloqueiosDoSaqueProprio, inicioDoDiaBrasilia, quarentenaDaChave,
    type DestinoDoSaque, type FatosDoDisparo, type FatosDoSaqueProprio,
} from '../utils/asaasGovernanca';

const ok: FatosDoDisparo = {
    temConta: true, ehGestor: true,
    status: 'PENDING', businessStatus: 'APROVADO', approvalStatus: 'APROVADO',
    orgDeCondominio: false, agrupadoEmDarf: false,
    valor: 300,
    tetos: { porPagamento: 500, porDia: 2000, avulso: 200 },
    somaDoDia: 0, avulso: false, piloto: true,
    orgDoTitulo: 'A', orgDaConta: 'A',
    competenciaFechada: null, pagamentoEmCurso: null,
};

describe('bloqueiosDoDisparo', () => {
    it('tudo em ordem → nenhum bloqueio', () => {
        expect(bloqueiosDoDisparo(ok)).toEqual([]);
    });

    it('sem conta Asaas e sem papel de gestor', () => {
        const b = bloqueiosDoDisparo({ ...ok, temConta: false, ehGestor: false });
        expect(b).toHaveLength(2);
        expect(b[0]).toMatch(/conta Asaas/);
        expect(b[1]).toMatch(/proprietário ou administrador/);
    });

    it('status fora da lista (só PENDING sai): recusa e diz a situação', () => {
        expect(bloqueiosDoDisparo({ ...ok, status: 'pending' })).toEqual(['O título não está em aberto (situação pending).']);
        expect(bloqueiosDoDisparo({ ...ok, status: 'ABERTO' })).toEqual(['O título não está em aberto (situação ABERTO).']);
        expect(bloqueiosDoDisparo({ ...ok, status: null })).toEqual(['O título não está em aberto (situação vazia).']);
    });

    it('divergências do aprovado vêm do servidor e bloqueiam, uma frase cada', () => {
        expect(bloqueiosDoDisparo({ ...ok, divergenciasDaAprovacao: ['O título está em outra organização, não na em que foi aprovado.'] }))
            .toEqual(['O título mudou depois de aprovado: O título está em outra organização, não na em que foi aprovado.']);
        expect(bloqueiosDoDisparo({ ...ok, divergenciasDaAprovacao: [] })).toEqual([]);
    });

    it('título pago ou cancelado', () => {
        expect(bloqueiosDoDisparo({ ...ok, status: 'CONCILIATED' })[0]).toMatch(/já está pago/);
        expect(bloqueiosDoDisparo({ ...ok, businessStatus: 'CANCELADO' })[0]).toMatch(/cancelado/);
    });

    it('alçada: pendente e rejeitado bloqueiam; aprovado passa', () => {
        expect(bloqueiosDoDisparo({ ...ok, approvalStatus: 'PENDENTE' })[0]).toMatch(/aguardando a alçada/);
        expect(bloqueiosDoDisparo({ ...ok, approvalStatus: 'REJEITADO' })[0]).toMatch(/rejeitado/);
        expect(bloqueiosDoDisparo({ ...ok, approvalStatus: 'APROVADO' })).toEqual([]);
    });

    // F59 (18/11/2026): antes RASCUNHO abaixo do piso da alçada passava — e um membro tirava o
    // título da fila marcando-o "isento" (RETIDO, ASAAS_FEE, CONTRA, origem DARF: campos que ele
    // mesmo edita). Agora RASCUNHO só passa em condomínio de verdade, que o servidor recalcula.
    it('rascunho fora de condomínio bloqueia, de qualquer valor', () => {
        expect(bloqueiosDoDisparo({ ...ok, approvalStatus: 'RASCUNHO', valor: 10 })[0]).toMatch(/não passou pela alçada/);
        expect(bloqueiosDoDisparo({ ...ok, approvalStatus: null, valor: 10 })[0]).toMatch(/não passou pela alçada/);
    });

    it('membro marca o título como RETIDO (isento da fila) — continua bloqueado', () => {
        const b = bloqueiosDoDisparo({ ...ok, approvalStatus: 'RASCUNHO', businessStatus: 'RETIDO', valor: 10 });
        expect(b).toHaveLength(2);
        expect(b.join(' ')).toMatch(/retido não se paga/);
        expect(b.join(' ')).toMatch(/não passou pela alçada/);
    });

    // 28/11/2026 (decisão do usuário "Sim, bloquear"): APROVADO com marca de isenção não sai.
    it('APROVADO marcado RETIDO, CANCELADO, CONTRA, ASAAS_FEE ou origem DARF: recusa e diz o motivo', () => {
        expect(bloqueiosDoDisparo({ ...ok, businessStatus: 'RETIDO' })).toEqual(['O título está marcado como retido — título retido não se paga pela Asaas.']);
        expect(bloqueiosDoDisparo({ ...ok, businessStatus: 'CANCELADO' })).toEqual(['O título está cancelado.']);
        expect(bloqueiosDoDisparo({ ...ok, entryType: 'CONTRA' })).toEqual(['O lançamento é uma contrapartida (CONTRA) — não se paga pela Asaas.']);
        expect(bloqueiosDoDisparo({ ...ok, sourceSystem: 'ASAAS_FEE' })).toEqual(['O lançamento é uma tarifa da Asaas — não se paga pela Asaas.']);
        expect(bloqueiosDoDisparo({ ...ok, sourceSystem: 'DARF' })).toEqual(['O lançamento é de origem DARF (multa/juros da guia) — não se paga pela Asaas.']);
        expect(bloqueiosDoDisparo({ ...ok, entryType: 'PRINCIPAL', sourceSystem: 'MANUAL' })).toEqual([]);
    });

    it('rascunho em condomínio de verdade passa (lá não há alçada)', () => {
        expect(bloqueiosDoDisparo({ ...ok, approvalStatus: 'RASCUNHO', orgDeCondominio: true })).toEqual([]);
        expect(bloqueiosDoDisparo({ ...ok, approvalStatus: null, orgDeCondominio: true })).toEqual([]);
        // condomínio não fura pendente/rejeitado
        expect(bloqueiosDoDisparo({ ...ok, approvalStatus: 'PENDENTE', orgDeCondominio: true })[0]).toMatch(/aguardando a alçada/);
    });

    // 28/11/2026: "sobre o darf deve ser paga inteiro" — nada agrupado em DARF sai pela Asaas.
    it('título agrupado em DARF (principal APROVADO, rascunho, multa/juros): recusa — a guia se paga pelo código de barras', () => {
        const motivo = 'O tributo está agrupado num DARF — DARF se paga pelo código de barras da guia.';
        expect(bloqueiosDoDisparo({ ...ok, approvalStatus: 'APROVADO', agrupadoEmDarf: true })).toEqual([motivo]);
        expect(bloqueiosDoDisparo({ ...ok, approvalStatus: 'RASCUNHO', agrupadoEmDarf: true })).toEqual([motivo]);
        expect(bloqueiosDoDisparo({ ...ok, approvalStatus: 'APROVADO', agrupadoEmDarf: true, sourceSystem: 'DARF' })).toEqual([motivo]);
    });

    it('tetos: por pagamento, avulso e diário (com quanto resta)', () => {
        expect(bloqueiosDoDisparo({ ...ok, valor: 600 }).join(' ')).toMatch(/teto por pagamento da conta Asaas \(R\$ 500,00\)/);
        expect(bloqueiosDoDisparo({ ...ok, valor: 250, avulso: true })[0]).toMatch(/PIX avulso \(R\$ 200,00\)/);
        expect(bloqueiosDoDisparo({ ...ok, avulso: false, valor: 250 })).toEqual([]);
        const d = bloqueiosDoDisparo({ ...ok, somaDoDia: 1900, valor: 300 });
        expect(d[0]).toMatch(/teto diário .*R\$ 2\.000,00.*resta R\$ 100,00/);
    });

    it('sem tetos (conta sem configuração) não inventa teto', () => {
        expect(bloqueiosDoDisparo({ ...ok, tetos: null, valor: 999999 })).toEqual([]);
    });

    it('piloto só paga título da org dona', () => {
        expect(bloqueiosDoDisparo({ ...ok, orgDoTitulo: 'B' })[0]).toMatch(/modo piloto/);
        expect(bloqueiosDoDisparo({ ...ok, orgDoTitulo: 'B', piloto: false })).toEqual([]);
    });

    it('competência fechada e pagamento em curso', () => {
        expect(bloqueiosDoDisparo({ ...ok, competenciaFechada: '09/2026' })[0]).toMatch(/09\/2026 está fechada/);
        expect(bloqueiosDoDisparo({ ...ok, pagamentoEmCurso: 'PENDING' })[0]).toMatch(/em andamento \(PENDING\)/);
        expect(bloqueiosDoDisparo({ ...ok, pagamentoEmCurso: 'DONE' })[0]).toMatch(/já foi pago pela Asaas/);
    });

    it('valor zero', () => {
        expect(bloqueiosDoDisparo({ ...ok, valor: 0 })[0]).toMatch(/não tem valor/);
    });
});

describe('inicioDoDiaBrasilia', () => {
    it('22h de Brasília ainda é o mesmo dia (UTC já virou)', () => {
        expect(inicioDoDiaBrasilia(new Date('2026-10-18T01:00:00Z'))).toBe('2026-10-17T03:00:00.000Z');
        expect(inicioDoDiaBrasilia(new Date('2026-10-17T12:00:00Z'))).toBe('2026-10-17T03:00:00.000Z');
        expect(inicioDoDiaBrasilia(new Date('2026-10-17T02:59:00Z'))).toBe('2026-10-16T03:00:00.000Z');
    });
});


describe('quarentenaDaChave (chave alterada há menos de 24 h)', () => {
    const agora = Date.parse('2026-10-18T15:00:00Z');
    const alt = (horasAtras: number, por = 'ana@alpa.com') => ({ em: new Date(agora - horasAtras * 3600_000).toISOString(), por });

    it('sem alteração recente: nada', () => {
        expect(quarentenaDaChave(null, agora, 'ana@alpa.com')).toBeNull();
        expect(quarentenaDaChave(alt(25), agora, 'ana@alpa.com')).toBeNull();
    });

    it('quem alterou não envia (quatro olhos), e sabe quando libera', () => {
        const q = quarentenaDaChave(alt(2), agora, 'ANA@alpa.com');
        expect(q?.bloqueiaVoce).toBe(true);
        expect(q?.liberaEm).toBe('2026-10-19T13:00:00.000Z');
    });

    it('outro administrador envia (confirma), com aviso', () => {
        const q = quarentenaDaChave(alt(2), agora, 'bruno@alpa.com');
        expect(q).not.toBeNull();
        expect(q?.bloqueiaVoce).toBe(false);
    });

    it("alteração do sistema avisa, mas não bloqueia", () => {
        expect(quarentenaDaChave(alt(1, 'sistema'), agora, 'ana@alpa.com')?.bloqueiaVoce).toBe(false);
    });
});

describe('bloqueiosDoSaqueProprio (saldo da Asaas → conta bancária própria)', () => {
    const CNPJ = '12345678000190';
    const destino: DestinoDoSaque = {
        id: 'sicredi', nome: 'Sicredi', ativa: true, kind: 'banco', mesmaOrganizacao: true,
        chaveValida: true, chaveInvalida: null, documento: CNPJ,
    };
    const ok: FatosDoSaqueProprio = {
        ehGestor: true, temConta: true, saldo: 2138.35, valor: 1000, destino, documentoDaContaAsaas: CNPJ, quarentena: null,
    };

    it('gestor, saldo suficiente, conta própria com chave e mesmo CNPJ: libera', () => {
        expect(bloqueiosDoSaqueProprio(ok)).toEqual([]);
        expect(bloqueiosDoSaqueProprio({ ...ok, valor: 2138.35 })).toEqual([]);
    });
    it('não consome os tetos de terceiros: valor alto passa se couber no saldo', () => {
        expect(bloqueiosDoSaqueProprio({ ...ok, saldo: 500000, valor: 450000 })).toEqual([]);
    });
    it('membro comum não transfere', () => {
        expect(bloqueiosDoSaqueProprio({ ...ok, ehGestor: false }).join()).toMatch(/proprietário ou administrador/);
    });
    it('valor acima do saldo, zero ou saldo ilegível', () => {
        expect(bloqueiosDoSaqueProprio({ ...ok, valor: 2138.36 }).join()).toMatch(/passa do saldo/);
        expect(bloqueiosDoSaqueProprio({ ...ok, valor: 0 }).join()).toMatch(/Informe o valor/);
        expect(bloqueiosDoSaqueProprio({ ...ok, saldo: null }).join()).toMatch(/ler o saldo/);
    });
    it('destino de outra org, desativado, não bancário ou sem chave', () => {
        expect(bloqueiosDoSaqueProprio({ ...ok, destino: { ...destino, mesmaOrganizacao: false } }).join()).toMatch(/outra organização/);
        expect(bloqueiosDoSaqueProprio({ ...ok, destino: { ...destino, ativa: false } }).join()).toMatch(/desativada/);
        expect(bloqueiosDoSaqueProprio({ ...ok, destino: { ...destino, kind: 'gateway' } }).join()).toMatch(/não é uma conta bancária/);
        expect(bloqueiosDoSaqueProprio({ ...ok, destino: { ...destino, chaveValida: false } }).join()).toMatch(/não tem chave PIX/);
        expect(bloqueiosDoSaqueProprio({ ...ok, destino: { ...destino, chaveValida: false, chaveInvalida: 'CNPJ inválido' } }).join()).toMatch(/inválida: CNPJ inválido/);
        expect(bloqueiosDoSaqueProprio({ ...ok, destino: null }).join()).toMatch(/Escolha a conta/);
    });
    it('titular: sem CNPJ no destino ou CNPJ diferente da conta Asaas bloqueia', () => {
        expect(bloqueiosDoSaqueProprio({ ...ok, destino: { ...destino, documento: null } }).join()).toMatch(/sem|não tem empresa com CNPJ/);
        expect(bloqueiosDoSaqueProprio({ ...ok, destino: { ...destino, documento: '98765432000110' } }).join()).toMatch(/outro CNPJ/);
        expect(bloqueiosDoSaqueProprio({ ...ok, destino: { ...destino, documento: '12.345.678/0001-90' } })).toEqual([]);
    });
    it('quem alterou a chave há menos de 24 h não envia (quarentena)', () => {
        const q = quarentenaDaChave({ em: new Date(Date.now() - 3600_000).toISOString(), por: 'ana@alpa.com' }, Date.now(), 'ana@alpa.com');
        expect(bloqueiosDoSaqueProprio({ ...ok, quarentena: q }).join()).toMatch(/há menos de 24 h/);
    });
});
