import * as XLSX from "xlsx";
import { format } from "date-fns";
import type { Answer, ClassGroup, Participant, Test } from "@parakh/core";
import { computeResults } from "./mockApi";

export function exportResultsToXlsx(test: Test, participants: Participant[], answers: Answer[], classGroup?: ClassGroup) {
  const results = computeResults(test, participants, answers);

  const summarySheet = XLSX.utils.aoa_to_sheet([
    ["Test", test.title],
    ["Mode", test.mode],
    ["Audience", test.audience],
    ["Class", classGroup?.name ?? "—"],
    ["Date", format(test.updatedAt, "yyyy-MM-dd")],
    ["Participants", participants.length],
    ["Questions", test.questions.length],
    ["Average score", Math.round((results.reduce((sum, r) => sum + r.score, 0) / (results.length || 1)) * 100) / 100],
  ]);

  const studentsSheet = XLSX.utils.json_to_sheet(
    results.map((r, index) => ({
      Rank: index + 1,
      Name: r.participant.displayName,
      "Roll / Email": r.participant.rollNumber ?? r.participant.email ?? "Guest",
      Score: r.score,
      Percentage: Math.round((r.correctCount / (test.questions.length || 1)) * 10000) / 100,
      "Time taken (s)": Math.round(r.totalTimeMs / 1000),
      "Questions attempted": r.attempted,
      "Sync status": "SERVER_ACKNOWLEDGED",
    }))
  );

  const questionRows = test.questions.map((q, index) => {
    const questionAnswers = answers.filter((a) => a.questionId === q.id);
    const correct = questionAnswers.filter((a) => a.isCorrect).length;
    const optionCounts: Record<string, number> = {};
    for (const a of questionAnswers) {
      const key = typeof a.value === "string" ? a.value : Array.isArray(a.value) ? a.value.join("+") : String(a.value);
      optionCounts[key] = (optionCounts[key] ?? 0) + 1;
    }
    return {
      "#": index + 1,
      Topic: q.topic,
      Difficulty: q.difficulty,
      "Correct count": correct,
      "Incorrect count": questionAnswers.length - correct,
      "Correct rate %": Math.round((correct / (questionAnswers.length || 1)) * 10000) / 100,
      "Option distribution": Object.entries(optionCounts).map(([k, v]) => `${k}:${v}`).join(", "),
    };
  });
  const questionSheet = XLSX.utils.json_to_sheet(questionRows);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, summarySheet, "Summary");
  XLSX.utils.book_append_sheet(workbook, studentsSheet, "Students");
  XLSX.utils.book_append_sheet(workbook, questionSheet, "Question Analysis");

  const filename = `${test.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${format(Date.now(), "yyyy-MM-dd")}.xlsx`;
  XLSX.writeFile(workbook, filename);
}
