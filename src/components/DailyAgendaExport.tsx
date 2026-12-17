import React, { useState } from "react";
import { CalendarDays, Copy, DoorOpen, X } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAppStore } from "../store";
import type { ClassSession, Student, Teacher } from "../store";
import { iacraFeaturesEnabled } from "../lib/iacraFeatureGate";
import { useIacraFeaturePermissions } from "../hooks/useIacraFeaturePermissions";
import { copyTextToClipboard } from "../utils/clipboard";
import { formatLocalDate } from "../utils/dateUtils";
import {
  buildDailyAgendaEntries,
  formatDailyAgendaText,
  type DailyAgendaAssignment,
  type DailyAgendaRoom,
} from "../utils/dailyAgenda";

type RoomOverview = {
  rooms: DailyAgendaRoom[];
  assignments: DailyAgendaAssignment[];
};

type DailyAgendaExportProps = {
  classes: ClassSession[];
  getStudentsForSession: (session: ClassSession) => Student[];
  getTeacherForSession: (session: ClassSession) => Teacher | undefined;
  isGroupSession: (session: ClassSession) => boolean;
};

export function DailyAgendaExport({
  classes,
  getStudentsForSession,
  getTeacherForSession,
  isGroupSession,
}: DailyAgendaExportProps): React.ReactElement | null {
  const { currentUserProfile } = useAppStore();
  const permissions = useIacraFeaturePermissions(currentUserProfile);
  const [isOpen, setIsOpen] = useState(false);
  const [date, setDate] = useState(() => formatLocalDate(new Date()));
  const [loadedDate, setLoadedDate] = useState("");
  const [overview, setOverview] = useState<RoomOverview | null>(null);
  const [selectedTeacherId, setSelectedTeacherId] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const authorized =
    currentUserProfile?.access_status === "active" &&
    ["super_admin", "admin"].includes(currentUserProfile?.role || "") &&
    permissions.rooms.view &&
    iacraFeaturesEnabled();

  if (!authorized) return null;

  const handleLoad = async () => {
    if (!date || isLoading) return;
    setIsLoading(true);
    setError("");
    setFeedback("");
    setOverview(null);
    setLoadedDate("");
    try {
      const { data, error: rpcError } = await supabase.rpc("eavra_dev_room_overview", {
        p_day: date,
      });
      if (rpcError) throw rpcError;
      if (!data || typeof data !== "object") throw new Error("Resposta inválida da consulta de salas.");
      const result = data as RoomOverview;
      setOverview({
        rooms: Array.isArray(result.rooms) ? result.rooms : [],
        assignments: Array.isArray(result.assignments) ? result.assignments : [],
      });
      setLoadedDate(date);
      setSelectedTeacherId("");
    } catch {
      setError("Não foi possível consultar as salas desta data. Verifique o acesso e tente novamente.");
    } finally {
      setIsLoading(false);
    }
  };

  const entries = overview && loadedDate === date
    ? buildDailyAgendaEntries({
        classes,
        assignments: overview.assignments,
        rooms: overview.rooms,
        date,
        getStudentsForSession,
        getTeacherForSession,
        isGroupSession,
      })
    : [];
  const teachers = entries.reduce((list, entry) => {
    if (!list.some((item) => item.id === entry.teacherId)) {
      list.push({ id: entry.teacherId, name: entry.teacherName });
    }
    return list;
  }, [] as Array<{ id: string; name: string }>);
  const agendaText = overview && loadedDate === date
    ? formatDailyAgendaText(entries, date, selectedTeacherId || undefined)
    : "";
  const missingRooms = entries.filter((entry) => !entry.roomName).length;
  const selectedCount = selectedTeacherId
    ? entries.filter((entry) => entry.teacherId === selectedTeacherId).length
    : entries.length;

  const handleCopy = async () => {
    if (!agendaText) return;
    const copied = await copyTextToClipboard(agendaText);
    setFeedback(copied
      ? "Agenda copiada. Agora é só colar na conversa do WhatsApp."
      : "Não foi possível copiar automaticamente. Selecione o texto e copie manualmente.");
  };

  return (
    <>
      <button
        type="button"
        id="classes-generate-daily-agendas-btn"
        onClick={() => {
          setIsOpen(true);
          setError("");
          setFeedback("");
        }}
        className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-xl hover:bg-indigo-100 transition-colors shadow-sm"
        title="Montar a agenda geral do Instituto e as agendas individuais com as salas"
      >
        <CalendarDays className="w-3.5 h-3.5" />
        Gerar agendas
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="daily-agenda-export-title"
            className="bg-white rounded-2xl shadow-2xl border border-zinc-200 w-full max-w-3xl max-h-[92vh] overflow-y-auto"
          >
            <header className="px-5 sm:px-6 py-4 border-b border-zinc-100 flex items-center justify-between gap-3">
              <div>
                <h2 id="daily-agenda-export-title" className="text-lg font-bold text-zinc-900">
                  Gerar agendas do Instituto
                </h2>
                <p className="text-xs text-zinc-500 mt-1">
                  Consulta as aulas e as reservas de sala sem alterar nenhum registro.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </header>

            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                <div className="flex-1">
                  <label htmlFor="daily-agenda-date" className="block text-sm font-medium text-zinc-700 mb-1.5">
                    Data da agenda
                  </label>
                  <input
                    id="daily-agenda-date"
                    type="date"
                    value={date}
                    onChange={(event) => {
                      setDate(event.target.value);
                      setOverview(null);
                      setLoadedDate("");
                      setSelectedTeacherId("");
                      setFeedback("");
                      setError("");
                    }}
                    className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleLoad()}
                  disabled={!date || isLoading}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-50"
                >
                  <DoorOpen className="w-4 h-4" />
                  {isLoading ? "Consultando..." : "Montar agendas"}
                </button>
              </div>

              {error && (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
                  {error}
                </div>
              )}

              {overview && loadedDate === date && (
                <div className="space-y-4">
                  {missingRooms > 0 && (
                    <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
                      {missingRooms} aula(s) sem sala vinculada. Elas continuarão na agenda identificadas como “Sala não definida”.
                    </div>
                  )}

                  <div>
                    <label htmlFor="daily-agenda-teacher" className="block text-sm font-medium text-zinc-700 mb-1.5">
                      Agenda para visualizar e copiar
                    </label>
                    <select
                      id="daily-agenda-teacher"
                      value={selectedTeacherId}
                      onChange={(event) => {
                        setSelectedTeacherId(event.target.value);
                        setFeedback("");
                      }}
                      className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 border border-zinc-200 rounded-xl"
                    >
                      <option value="">Agenda geral do Instituto</option>
                      {teachers.map((teacher) => (
                        <option key={teacher.id} value={teacher.id}>
                          Agenda individual · {teacher.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <p className="text-xs text-zinc-500">
                      {selectedCount} aula(s) na visualização.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleCopy()}
                      disabled={!agendaText || selectedCount === 0}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 disabled:opacity-40"
                    >
                      <Copy className="w-4 h-4" />
                      Copiar agenda
                    </button>
                  </div>

                  <textarea
                    aria-label="Prévia da agenda que será copiada"
                    readOnly
                    rows={Math.min(22, Math.max(10, agendaText.split("\n").length))}
                    value={agendaText}
                    className="w-full min-h-[260px] px-4 py-3 text-sm leading-relaxed text-zinc-800 bg-zinc-50 border border-zinc-200 rounded-xl font-mono whitespace-pre-wrap"
                  />

                  {feedback && (
                    <p role="status" className="text-sm text-emerald-700">
                      {feedback}
                    </p>
                  )}

                  {entries.length === 0 && (
                    <p className="text-sm text-zinc-500">
                      Nenhuma aula encontrada para essa data.
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
