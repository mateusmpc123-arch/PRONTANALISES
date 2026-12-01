import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarCheck, CheckCircle2, Clock, Shield } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { useSite } from '../context/SiteContext';
import type { ExamItem } from '../types';

interface SlotOption {
  time: string;
  available: boolean;
}

export function BookingPage() {
  const { siteData } = useSite();
  const [searchParams] = useSearchParams();
  const [exams, setExams] = useState<ExamItem[]>([]);

  const initialType = (searchParams.get('tipo') as 'Exame Laboratorial' | 'Consulta Médica' | 'Ultrassonografia') || 'Exame Laboratorial';
  const [attendanceType, setAttendanceType] = useState<'Exame Laboratorial' | 'Consulta Médica' | 'Ultrassonografia'>(
    ['Exame Laboratorial', 'Consulta Médica', 'Ultrassonografia'].includes(initialType)
      ? initialType
      : 'Exame Laboratorial',
  );
  const [examOrSpecialty, setExamOrSpecialty] = useState(searchParams.get('exame') || searchParams.get('item') || '');
  const [doctorId, setDoctorId] = useState(searchParams.get('medico') || '');
  const [preferredDate, setPreferredDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    if (d.getDay() === 0) d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [preferredTime, setPreferredTime] = useState('');
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [closedReason, setClosedReason] = useState<string | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);

  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [patientEmail, setPatientEmail] = useState('');
  const [lgpdAccepted, setLgpdAccepted] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ protocolCode: string; message: string } | null>(null);

  useEffect(() => {
    apiFetch<{ exams: ExamItem[] }>('/api/public/exams')
      .then((res) => setExams(res.exams || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!preferredDate) return;
    setLoadingSlots(true);
    setClosedReason(null);
    setPreferredTime('');
    const q = new URLSearchParams({
      date: preferredDate,
      type: attendanceType,
    });
    if (doctorId && attendanceType !== 'Exame Laboratorial') {
      q.set('doctorId', doctorId);
    }
    apiFetch<{ slots: SlotOption[]; closedReason?: string }>(`/api/public/appointments/slots?${q.toString()}`)
      .then((res) => {
        setSlots(res.slots || []);
        setClosedReason(res.closedReason || null);
      })
      .catch(() => {
        setSlots([]);
      })
      .finally(() => setLoadingSlots(false));
  }, [preferredDate, attendanceType, doctorId]);

  const doctors = siteData?.doctors || [];
  const specialties = siteData?.specialties || [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!preferredTime) {
      setError('Selecione um dos horários disponíveis para o dia escolhido.');
      return;
    }
    if (!lgpdAccepted) {
      setError('Confirme a leitura do aviso de privacidade antes de prosseguir.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ protocolCode: string; message: string }>('/api/public/appointments', {
        method: 'POST',
        body: JSON.stringify({
          patientName,
          patientPhone,
          patientEmail,
          attendanceType,
          examOrSpecialty: examOrSpecialty || attendanceType,
          doctorId: attendanceType === 'Exame Laboratorial' ? null : doctorId || null,
          preferredDate,
          preferredTime,
          lgpdAccepted,
        }),
      });
      setSuccess(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível registrar seu agendamento.');
    } finally {
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <div className="bg-[#F8FAFC] py-16">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-center">
          <CheckCircle2 className="w-12 h-12 text-[#15803D] mx-auto mb-4" />
          <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-1">Solicitação Registrada</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0C171A] mb-3">Agendamento recebido com sucesso</h1>
          <p className="text-sm text-[#666B68] leading-relaxed mb-6">{success.message}</p>

          <div className="bg-[#F2F7F5] border border-slate-200 rounded-xl p-5 mb-8">
            <p className="text-xs text-[#666B68]">Código do protocolo</p>
            <p className="text-2xl font-mono font-bold text-[#26256C] mt-1 tabular-nums">{success.protocolCode}</p>
            <p className="text-xs text-[#666B68] mt-2">Status inicial: Aguardando confirmação</p>
          </div>

          <div className="flex flex-wrap justify-center gap-3">
            <Link
              to="/portal-do-paciente"
              className="px-5 py-3 rounded-lg bg-[#26256C] text-white text-sm font-semibold hover:bg-[#1B1A52]"
            >
              Acompanhar no Portal do Paciente
            </Link>
            <button
              type="button"
              onClick={() => {
                setSuccess(null);
                setPreferredTime('');
              }}
              className="px-5 py-3 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-[#0C171A] hover:bg-slate-50"
            >
              Nova solicitação
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#F8FAFC]">
      <section className="bg-[#F2F7F5] border-b border-slate-200 py-12">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-2">Agendamento Online</p>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#0C171A] tracking-tight mb-3">
            Solicite seu horário de exame ou consulta médica
          </h1>
          <p className="text-base text-[#666B68] max-w-3xl">
            Escolha o tipo de atendimento, selecione a data e um horário disponível em nossa agenda. Não solicitamos CPF
            nesta etapa inicial.
          </p>
        </div>
      </section>

      <section className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 space-y-6">
          {error ? (
            <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 font-medium">
              {error}
            </div>
          ) : null}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-sm font-semibold text-[#0C171A] mb-1.5">Tipo de atendimento</label>
              <select
                value={attendanceType}
                onChange={(e) => {
                  const val = e.target.value as 'Exame Laboratorial' | 'Consulta Médica' | 'Ultrassonografia';
                  setAttendanceType(val);
                  setExamOrSpecialty('');
                }}
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:border-[#26256C]"
              >
                <option value="Exame Laboratorial">Exame Laboratorial</option>
                <option value="Consulta Médica">Consulta Médica</option>
                <option value="Ultrassonografia">Ultrassonografia</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#0C171A] mb-1.5">
                {attendanceType === 'Exame Laboratorial' ? 'Exame ou pacote desejado' : 'Especialidade / Procedimento'}
              </label>
              {attendanceType === 'Exame Laboratorial' ? (
                <select
                  required
                  value={examOrSpecialty}
                  onChange={(e) => setExamOrSpecialty(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:border-[#26256C]"
                >
                  <option value="">Selecione um exame ou coleta</option>
                  {exams.map((ex) => (
                    <option key={ex.id} value={ex.name}>
                      {ex.name}
                    </option>
                  ))}
                  <option value="Outros exames conforme pedido médico">Outros exames conforme pedido médico</option>
                  <option value="Coleta domiciliar / empresarial">Coleta domiciliar / empresarial</option>
                </select>
              ) : (
                <select
                  required
                  value={examOrSpecialty}
                  onChange={(e) => setExamOrSpecialty(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:border-[#26256C]"
                >
                  <option value="">Selecione uma especialidade</option>
                  {specialties.map((sp) => (
                    <option key={sp.id} value={sp.name}>
                      {sp.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {attendanceType !== 'Exame Laboratorial' ? (
              <div className="md:col-span-2">
                <label className="block text-sm font-semibold text-[#0C171A] mb-1.5">
                  Profissional de preferência (opcional)
                </label>
                <select
                  value={doctorId}
                  onChange={(e) => setDoctorId(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:border-[#26256C]"
                >
                  <option value="">Qualquer profissional disponível</option>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.full_name} — {d.specialty_label} ({d.council_register})
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div>
              <label className="block text-sm font-semibold text-[#0C171A] mb-1.5">Data preferencial</label>
              <input
                type="date"
                required
                min={new Date().toISOString().slice(0, 10)}
                value={preferredDate}
                onChange={(e) => setPreferredDate(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:border-[#26256C] tabular-nums"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#0C171A] mb-1.5">
                Horário escolhido {preferredTime ? `(${preferredTime})` : ''}
              </label>
              <div className="p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg min-h-[44px] flex items-center text-xs text-[#666B68]">
                <Clock className="w-4 h-4 text-[#26256C] mr-2 shrink-0" />
                {preferredTime ? `Horário selecionado: ${preferredTime}` : 'Selecione um horário abaixo'}
              </div>
            </div>
          </div>

          {/* Slots */}
          <div>
            <p className="text-sm font-semibold text-[#0C171A] mb-2">Horários disponíveis na agenda</p>
            {loadingSlots ? (
              <p className="text-xs text-[#666B68]">Verificando disponibilidade...</p>
            ) : closedReason ? (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">{closedReason}</p>
            ) : slots.length === 0 ? (
              <p className="text-xs text-[#666B68]">Nenhum horário disponível para esta data.</p>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-8 gap-2">
                {slots.map((slot) => (
                  <button
                    key={slot.time}
                    type="button"
                    disabled={!slot.available}
                    onClick={() => setPreferredTime(slot.time)}
                    className={`py-2 px-2 rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                      !slot.available
                        ? 'bg-slate-100 text-slate-400 cursor-not-allowed line-through'
                        : preferredTime === slot.time
                          ? 'bg-[#26256C] text-white'
                          : 'bg-white border border-slate-300 text-[#0C171A] hover:border-[#26256C]'
                    }`}
                  >
                    {slot.time}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-5">
            <div>
              <label className="block text-sm font-semibold text-[#0C171A] mb-1.5">Nome completo</label>
              <input
                type="text"
                required
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="Seu nome completo"
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#26256C]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#0C171A] mb-1.5">Telefone / WhatsApp</label>
              <input
                type="tel"
                required
                value={patientPhone}
                onChange={(e) => setPatientPhone(e.target.value)}
                placeholder="(69) 99999-9999"
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#26256C] tabular-nums"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#0C171A] mb-1.5">E-mail</label>
              <input
                type="email"
                required
                value={patientEmail}
                onChange={(e) => setPatientEmail(e.target.value)}
                placeholder="voce@exemplo.com"
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#26256C]"
              />
            </div>
          </div>

          <label className="flex items-start gap-3 p-4 rounded-xl bg-[#F2F7F5] border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={lgpdAccepted}
              onChange={(e) => setLgpdAccepted(e.target.checked)}
              className="mt-1 w-4 h-4 accent-[#26256C]"
            />
            <span className="text-xs text-[#666B68] leading-relaxed">
              <strong className="text-[#0C171A] inline-flex items-center gap-1">
                <Shield className="w-3.5 h-3.5 text-[#26256C]" />
                Aviso de Privacidade (LGPD):
              </strong>{' '}
              Autorizo a utilização dos meus dados de contato exclusivamente para organização e confirmação do
              agendamento na Prontanálises Medicina Diagnóstica, conforme nossa{' '}
              <Link to="/privacidade" className="text-[#26256C] underline">
                Política de Privacidade
              </Link>
              .
            </span>
          </label>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-7 py-3.5 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center gap-2 transition-colors"
            >
              <CalendarCheck className="w-4 h-4" />
              {submitting ? 'Registrando solicitação...' : 'Confirmar solicitação de agendamento'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
