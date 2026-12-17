import assert from "node:assert/strict";
import type { ClassSession, Student, Teacher } from "../store";
import {
  buildDailyAgendaEntries,
  formatAgendaTime,
  formatDailyAgendaText,
} from "../utils/dailyAgenda";

const date = "2026-12-18";
const teachers = new Map<string, Teacher>([
  ["t1", { id: "t1", name: "Alan Barboza Ferreira", specialties: ["Bateria"] } as Teacher],
  ["t2", { id: "t2", name: "Rafaela Oliveira Cintra", specialties: ["Preparação Vocal"] } as Teacher],
]);
const students = new Map<string, Student>([
  ["s1", { id: "s1", name: "Pedro Faria de Paula", status: "active", not_eligible: false } as Student],
  ["s2", { id: "s2", name: "Ana Beatriz Sarri Ribeiro", status: "active", not_eligible: false } as Student],
  ["s3", { id: "s3", name: "Aluno Inativo", status: "inactive", not_eligible: false } as Student],
]);

const classes = [
  {
    id: "c1", title: "BATERIA", teacher_id: "t1", student_ids: ["s1"],
    date, start_time: "08:00", end_time: "08:50", status: "scheduled",
  },
  {
    id: "c2", title: "AADORE 2", teacher_id: "t2", student_ids: ["s2"],
    date, start_time: "13:00", end_time: "13:50", status: "scheduled",
  },
  {
    id: "c3", title: "BATERIA", teacher_id: "t1", student_ids: ["s3"],
    date, start_time: "14:00", end_time: "14:50", status: "scheduled",
  },
  {
    id: "c4", title: "BATERIA", teacher_id: "t1", student_ids: ["s1"],
    date, start_time: "15:00", end_time: "15:50", status: "cancelled",
  },
] as ClassSession[];

const entries = buildDailyAgendaEntries({
  classes,
  assignments: [
    { class_id: "c1", room_slug: "jerico", activity: "Bateria", status: "scheduled" },
    { class_id: "c2", room_slug: "hosana", activity: "Preparação Vocal", status: "scheduled" },
  ],
  rooms: [
    { slug: "jerico", name: "Sala Jericó" },
    { slug: "hosana", name: "Sala Hosana" },
  ],
  date,
  getStudentsForSession: (session) =>
    (session.student_ids || []).map((id) => students.get(id)).filter((student): student is Student => !!student && student.status === "active" && !student.not_eligible),
  getTeacherForSession: (session) => teachers.get(session.teacher_id),
  isGroupSession: () => false,
});

assert.equal(formatAgendaTime("08:00:00"), "08h");
assert.equal(formatAgendaTime("08:50"), "08h50");
assert.equal(entries.length, 2, "A agenda deve omitir aulas canceladas e sem aluno ativo.");
assert.equal(entries[0].roomName, "Sala Jericó");
assert.equal(entries[1].modality, "Preparação Vocal");
assert.equal(entries[1].activityLabel, "AADORE 2");

const general = formatDailyAgendaText(entries, date);
assert.match(general, /AGENDA GERAL DO INSTITUTO/);
assert.match(general, /BATERIA/);
assert.match(general, /Alan Barboza Ferreira/);
assert.match(general, /08h às 08h50 · Sala Jericó · Pedro Faria de Paula/);
assert.match(general, /AADORE 2 – Ana Beatriz Sarri Ribeiro/);
assert.match(general, /Sala Hosana/);

const individual = formatDailyAgendaText(entries, date, "t2");
assert.match(individual, /AGENDA DE RAFAELA OLIVEIRA CINTRA/);
assert.match(individual, /Ana Beatriz Sarri Ribeiro/);
assert.doesNotMatch(individual, /Pedro Faria de Paula/);

const noRoom = buildDailyAgendaEntries({
  classes: [classes[0]],
  assignments: [],
  rooms: [],
  date,
  getStudentsForSession: () => [students.get("s1") as Student],
  getTeacherForSession: () => teachers.get("t1"),
  isGroupSession: () => false,
});
assert.equal(noRoom[0].roomName, null);
assert.match(formatDailyAgendaText(noRoom, date), /Sala não definida/);

const emptyGroup = buildDailyAgendaEntries({
  classes: [classes[0]],
  assignments: [],
  rooms: [],
  date,
  getStudentsForSession: () => [],
  getTeacherForSession: () => teachers.get("t1"),
  isGroupSession: () => true,
});
assert.equal(emptyGroup.length, 0, "Turmas sem alunos elegíveis não devem entrar na agenda.");

console.log("PASS: agenda geral, agenda individual, salas, reposições e filtros de alunos.");
