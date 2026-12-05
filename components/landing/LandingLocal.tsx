import React from 'react';
import type { OportunidadeDaLanding } from '../../services/landingDaOportunidadeService';

/** O mapa só carrega o Leaflet quando há coordenada (fora do pacote inicial da página). */
const Mapa: React.FC<{ lat: number; lng: number; rotulo: string }> = ({ lat, lng, rotulo }) => {
    const ref = React.useRef<HTMLDivElement>(null);
    React.useEffect(() => {
        let mapa: { remove: () => void } | null = null;
        let vivo = true;
        Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]).then(([mod]) => {
            const L = mod.default;
            if (!vivo || !ref.current) return;
            const m = L.map(ref.current, { center: [lat, lng], zoom: 15, scrollWheelZoom: false, attributionControl: true });
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                maxZoom: 19,
                attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
            }).addTo(m);
            L.circleMarker([lat, lng], { radius: 9, color: '#0e0d0b', weight: 2, fillColor: '#c8a96a', fillOpacity: 1 }).addTo(m);
            mapa = m;
        }).catch(() => { /* sem mapa: o endereço continua ao lado */ });
        return () => { vivo = false; mapa?.remove(); };
    }, [lat, lng]);
    return <div ref={ref} data-testid="mapa-da-landing" role="img" aria-label={`Mapa: ${rotulo}`} className="h-72 w-full overflow-hidden rounded-sm sm:h-96" />;
};

/** Onde fica: mapa (com coordenada) e endereço. Sem endereço nem cidade, a seção não existe. */
const LandingLocal: React.FC<{ local: OportunidadeDaLanding['local'] }> = ({ local }) => {
    const cidade = [local?.cidade, local?.uf].filter(Boolean).join(', ');
    const endereco = local?.endereco?.trim() || '';
    if (!endereco && !cidade) return null;
    const linhas = [endereco, local?.bairro?.trim(), cidade].filter(Boolean) as string[];
    const temMapa = local?.latitude != null && local?.longitude != null
        && Number.isFinite(local.latitude) && Number.isFinite(local.longitude);

    return (
        <section aria-label="Onde fica" className="mx-auto max-w-6xl px-6 py-24 sm:px-10 sm:py-32">
            <h2 className="landing-serifa text-4xl sm:text-5xl">Onde fica</h2>
            <div className={`mt-10 grid gap-10 ${temMapa ? 'lg:grid-cols-[1fr_2fr] lg:items-end' : ''}`}>
                <address className="not-italic text-lg leading-relaxed text-[color:var(--landing-texto-2)]">
                    {linhas.map((l, i) => <span key={i} className={`block ${i === 0 ? 'text-[color:var(--landing-texto)]' : ''}`}>{l}</span>)}
                </address>
                {temMapa && <Mapa lat={local!.latitude!} lng={local!.longitude!} rotulo={linhas.join(', ')} />}
            </div>
        </section>
    );
};

export default LandingLocal;
