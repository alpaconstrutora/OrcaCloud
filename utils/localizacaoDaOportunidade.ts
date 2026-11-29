import type { LocalDaOportunidade } from '../services/investorPortalService';

/**
 * Localização e "quem constrói" da oportunidade — plano docs/planos/2026-11-29-portal-investidor-produto-e-quem-constroi.md
 * (item 34 do plano da captação), item 3. Lidos do Empreendimento ligado ao estudo (chaves de `local`). Puros.
 */

/** "Praça Coronel Justiniano, 10 — Centro, Cambuí/MG, CEP 37600-000"; null sem rua. */
export function enderecoPorExtenso(l: LocalDaOportunidade | null | undefined): string | null {
    const rua = l?.endereco?.trim();
    if (!rua) return null;
    const cidade = [l?.cidade, l?.uf].filter(Boolean).join('/');
    const fim = [l?.bairro?.trim(), cidade].filter(Boolean).join(', ');
    return [rua, fim].filter(Boolean).join(' — ') + (l?.cep ? `, CEP ${l.cep}` : '');
}

/** Google Maps pela coordenada do terreno quando houver; senão pelo endereço; null sem nenhum dos dois. */
export function linkDoMapa(l: LocalDaOportunidade | null | undefined): string | null {
    const lat = Number(l?.latitude);
    const lng = Number(l?.longitude);
    const base = 'https://www.google.com/maps/search/?api=1&query=';
    if (l?.latitude != null && l?.longitude != null && Number.isFinite(lat) && Number.isFinite(lng)) return `${base}${lat},${lng}`;
    const texto = enderecoPorExtenso(l);
    return texto ? `${base}${encodeURIComponent(texto)}` : null;
}

/** Incorporadora e construtora preenchidas, na ordem; vazio = a seção não aparece. */
export function quemConstroi(l: LocalDaOportunidade | null | undefined): { papel: string; nome: string }[] {
    return [
        { papel: 'Incorporadora', nome: l?.incorporadora?.trim() ?? '' },
        { papel: 'Construtora', nome: l?.construtora?.trim() ?? '' },
    ].filter(x => x.nome);
}
