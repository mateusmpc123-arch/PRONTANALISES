import { Clock, Mail, MapPin, Navigation, Phone } from 'lucide-react';
import { useSite } from '../context/SiteContext';

export function InteractiveMap() {
  const { siteData } = useSite();
  const s = siteData?.settings;

  const addressFull = `${s?.address || 'Av. Capitão Silvio, 61 B – Centro'}, ${s?.city || 'São Miguel do Guaporé'} – ${s?.state_abbr || 'RO'}, CEP ${s?.postal_code || '76932-000'}`;
  const lat = Number(s?.map_lat || -11.6939);
  const lng = Number(s?.map_lng || -62.7192);
  const routeUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(addressFull)}`;
  const osmUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${lng - 0.008},${lat - 0.006},${lng + 0.008},${lat + 0.006}&layer=mapnik&marker=${lat},${lng}`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-between">
        <div>
          <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-2">Localização e Atendimento</p>
          <h3 className="text-2xl font-bold text-[#0C171A] mb-6">Prontanálises em São Miguel do Guaporé</h3>

          <div className="space-y-5 text-sm">
            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-[#26256C] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#0C171A]">Endereço</p>
                <p className="text-[#666B68] leading-relaxed">{addressFull}</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Phone className="w-5 h-5 text-[#26256C] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#0C171A]">Telefone e WhatsApp</p>
                <p className="text-[#666B68] tabular-nums">
                  {s?.phone_primary || '(69) 3642-2029'} · {s?.phone_whatsapp || '(69) 99311-0907'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Mail className="w-5 h-5 text-[#26256C] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#0C171A]">E-mail institucional</p>
                <p className="text-[#666B68]">{s?.email || 'prontanalises@gmail.com'}</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Clock className="w-5 h-5 text-[#26256C] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#0C171A]">Horário de funcionamento</p>
                <p className="text-[#666B68]">{s?.opening_hours || 'Segunda-feira a Sábado, das 06h30 às 17h00'}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-slate-100 flex flex-wrap gap-3">
          <a
            href={routeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#26256C] text-white text-sm font-semibold hover:bg-[#1B1A52] transition-colors whitespace-nowrap"
          >
            <Navigation className="w-4 h-4" />
            Traçar rota
          </a>
          <a
            href={s?.whatsapp_url || 'https://wa.me/556936422029'}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#F2F7F5] text-[#0C171A] text-sm font-semibold hover:bg-slate-200 transition-colors whitespace-nowrap"
          >
            Falar no WhatsApp
          </a>
        </div>
      </div>

      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden min-h-[360px] flex flex-col">
        <iframe
          title="Mapa interativo Prontanálises Medicina Diagnóstica — São Miguel do Guaporé"
          src={osmUrl}
          className="w-full h-full min-h-[360px] border-0"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
      </div>
    </div>
  );
}
