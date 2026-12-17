import type { ClassSession, Student, Teacher } from "../store";

export type DailyAgendaRoom = {
  slug: string;
  name: string;
};

export type DailyAgendaAssignment = {
  class_id: string;
  room_slug: string;
  activity: string;
  status?: string;
};

export type DailyAgendaEntry = {
  classId: string;
  teacherId: string;
  teacherName: string;
  modality: string;
  activityLabel: string;
  startTime: string;
  endTime: string;
  roomName: string | null;
  studentNames: string[];
  makeup: boolean;
};

type BuildDailyAgendaInput = {
  classes: ClassSession[];
  assignments: DailyAgendaAssignment[];
  rooms: DailyAgendaRoom[];
  date: string;
  getStudentsForSession: (session: ClassSession) => Student[];
  getTeacherForSession: (session: ClassSession) => Teacher | undefined;
  isGroupSession: (session: ClassSession) => boolean;
};

const normalizeLabel = (value: string): string =>
  String(value || "")
    .trim()
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

export function formatAgendaTime(value: string): string {
  const time = String(value || "").slice(0, 5);
  const parts = time.split(":");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return time;
  const hour = parts[0].padStart(2, "0");
  return parts[1] === "00" ? hour + "h" : hour + "h" + parts[1];
}

export function buildDailyAgendaEntries(input: BuildDailyAgendaInput): DailyAgendaEntry[] {
  const assignmentByClass = new Map<string, DailyAgendaAssignment>();
  input.assignments.forEach((assignment) => {
    if (assignment.status !== "cancelled") assignmentByClass.set(assignment.class_id, assignment);
  });
  const roomBySlug = new Map(input.rooms.map((room) => [room.slug, room.name] as [string, string]));

  return input.classes
    .filter((session) => session.date === input.date && session.status !== "cancelled")
    .sort((a, b) => (a.start_time || "").localeCompare(b.start_time || ""))
    .flatMap((session) => {
      const students = input.getStudentsForSession(session);
      const hasDirectStudents = (session.student_ids || []).length > 0;
      if (students.length === 0 && (hasDirectStudents || input.isGroupSession(session))) return [];

      const teacher = input.getTeacherForSession(session);
      const assignment = assignmentByClass.get(session.id);
      const title = String(session.title || "").trim();
      const activity = String(assignment?.activity || "").trim();
      const specialties = (teacher?.specialties || []).filter((item) => String(item || "").trim());
      const exactModality = specialties.find((specialty) =>
        normalizeLabel(specialty) === normalizeLabel(title) ||
        (activity.length > 0 && normalizeLabel(specialty) === normalizeLabel(activity))
      );
      const modality =
        exactModality ||
        (specialties.length === 1 ? specialties[0] : "") ||
        title ||
        activity ||
        "Aulas";

      const candidateLabels = [title, activity].filter(Boolean);
      const activityLabel =
        candidateLabels.find((label) => normalizeLabel(label) !== normalizeLabel(modality)) || "";

      const containsMakeup = /reposiç|reposic|reagend/i.test(title + " " + activity);
      const makeup = (session.makeup_scheduled === true || containsMakeup) && !containsMakeup;
      const roomName = assignment
        ? (roomBySlug.get(assignment.room_slug) || assignment.room_slug || "Sala não identificada")
        : null;

      return [{
        classId: session.id,
        teacherId: teacher?.id || session.teacher_id || "__sem_professor__",
        teacherName: teacher?.name || "Professor não identificado",
        modality,
        activityLabel,
        startTime: session.start_time || "",
        endTime: session.end_time || "",
        roomName,
        studentNames: students.map((student) => student.name).filter(Boolean),
        makeup,
      }];
    });
}

export function formatDailyAgendaText(
  entries: DailyAgendaEntry[],
  date: string,
  teacherId?: string
): string {
  const selected = teacherId ? entries.filter((entry) => entry.teacherId === teacherId) : entries;
  const teacherName = selected[0]?.teacherName || "Professor";
  const heading = teacherId
    ? "AGENDA DE " + teacherName.toLocaleUpperCase("pt-BR")
    : "AGENDA GERAL DO INSTITUTO";
  const formattedDate = date ? date.split("-").reverse().join("/") : "";
  if (selected.length === 0) return heading + "\nData: " + formattedDate + "\n\nNenhuma aula encontrada para esta data.";

  const modalities = new Map<string, Map<string, DailyAgendaEntry[]>>();
  selected.forEach((entry) => {
    const modality = entry.modality || "Aulas";
    if (!modalities.has(modality)) modalities.set(modality, new Map());
    const teachers = modalities.get(modality)!;
    if (!teachers.has(entry.teacherId)) teachers.set(entry.teacherId, []);
    teachers.get(entry.teacherId)!.push(entry);
  });

  const lines = [heading, "Data: " + formattedDate, ""];
  modalities.forEach((teachers, modality) => {
    lines.push(modality.toLocaleUpperCase("pt-BR"), "");
    teachers.forEach((teacherEntries) => {
      const first = teacherEntries[0];
      lines.push(first.teacherName);
      teacherEntries.forEach((entry) => {
        const time = formatAgendaTime(entry.startTime) + " às " + formatAgendaTime(entry.endTime);
        const room = entry.roomName || "Sala não definida";
        const students = entry.studentNames.length > 0
          ? entry.studentNames.join(" e ")
          : "Aluno não vinculado";
        const activity = entry.activityLabel ? entry.activityLabel + " – " : "";
        lines.push(time + " · " + room + " · " + activity + students + (entry.makeup ? " (reposição)" : ""));
      });
      lines.push("");
    });
    lines.push("");
  });
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
