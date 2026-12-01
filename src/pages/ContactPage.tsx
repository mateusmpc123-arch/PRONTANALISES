import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock, Mail, MapPin, MessageCircle, Phone, Send } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { useSite } from '../context/SiteContext';
import { InteractiveMap } from '../components/InteractiveMap';

export function ContactPage() {
  const { siteData } = useSite();
  const s = siteData?.settings;

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!consentAccepted) {
      setError('Confirme o aviso de privacidade antes de enviar.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/public/contact', {
        method: 'POST',
        body: JSON.stringify({ name, email, phone, subject, message, consentAccepted }),
      });
      setSent(res.message);
      setName('');
      setEmail('');
      setPhone('');
      setSubject('');
      setMessage('');
      setConsentAccepted(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao enviar mensagem.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#F8FAFC]">
      <section className="bg-[#F2F7F5] border-b border-slate-200 py-14">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-2">Fale Conosco</p>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#0C171A] tracking-tight mb-3">
            Canais oficiais de atendimento Prontanálises
          </h1>
          <p className="text-base text-[#666B68] max-w-3xl">
            Tire dúvidas sobre preparo de exames, coletas domiciliares ou horários de atendimento em São Miguel do
            Guaporé – RO.
          </p>
        </div>
      </section>

      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h2 className="text-xl font-bold text-[#0C171A]">Informações diretas</h2>

            <div className="flex items-start gap-3 text-sm">
              <MapPin className="w-5 h-5 text-[#26256C] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#0C171A]">Endereço</p>
                <p className="text-[#666B68]">
                  {s?.address || 'Av. Capitão Silvio, 61 B – Centro'}, {s?.city || 'São Miguel do Guaporé'} –{' '}
                  {s?.state_abbr || 'RO'}, CEP {s?.postal_code || '76932-000'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 text-sm">
              <Phone className="w-5 h-5 text-[#26256C] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#0C171A]">Telefone fixo</p>
                <p className="text-[#666B68] tabular-nums">{s?.phone_primary || '(69) 3642-2029'}</p>
              </div>
            </div>

            <div className="flex items-start gap-3 text-sm">
              <MessageCircle className="w-5 h-5 text-[#15803D] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#0C171A]">WhatsApp</p>
                <a
                  href={s?.whatsapp_url || 'https://wa.me/556936422029'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#26256C] font-semibold hover:underline tabular-nums"
                >
                  {s?.phone_whatsapp || '(69) 99311-0907'}
                </a>
              </div>
            </div>

            <div className="flex items-start gap-3 text-sm">
              <Mail className="w-5 h-5 text-[#26256C] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#0C171A]">E-mail</p>
                <p className="text-[#666B68]">{s?.email || 'prontanalises@gmail.com'}</p>
              </div>
            </div>

            <div className="flex items-start gap-3 text-sm">
              <Clock className="w-5 h-5 text-[#26256C] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#0C171A]">Horário de atendimento</p>
                <p className="text-[#666B68]">{s?.opening_hours || 'Segunda-feira a Sábado, das 06h30 às 17h00'}</p>
                <p className="text-xs text-[#666B68] mt-1">{s?.opening_hours_detail}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
            <h2 className="text-xl font-bold text-[#0C171A]">Enviar mensagem</h2>

            {sent ? (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                <span>{sent}</span>
              </div>
            ) : null}

            {error ? (
              <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
                {error}
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-[#0C171A] mb-1">Nome completo</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#26256C]"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-[#0C171A] mb-1">E-mail</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#26256C]"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-[#0C171A] mb-1">Telefone (opcional)</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#26256C]"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-[#0C171A] mb-1">Assunto</label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Dúvida sobre exame, convênio..."
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#26256C]"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#0C171A] mb-1">Mensagem</label>
              <textarea
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Escreva sua mensagem (evite enviar dados clínicos sensíveis por formulário aberto)"
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#26256C]"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#666B68] cursor-pointer">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#26256C]"
              />
              <span>
                Concordo com o tratamento dos dados de contato para retorno desta mensagem conforme a{' '}
                <Link to="/privacidade" className="text-[#26256C] underline">
                  Política de Privacidade
                </Link>
                .
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-3 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <Send className="w-4 h-4" />
              {submitting ? 'Enviando...' : 'Enviar mensagem'}
            </button>
          </form>
        </div>
      </section>

      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 pb-16">
        <InteractiveMap />
      </section>
    </div>
  );
}
