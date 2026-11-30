import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Settings2, Trash2, X } from 'lucide-react';
import {
  db,
  getSetting,
  setSetting,
  type CourseRecord,
  type GradingScaleEntry,
  type GradingScaleRecord,
  type SemesterRecord,
} from '../../store/db';

export const GpaTracker: React.FC = () => {
  const semesters = useLiveQuery(() => db.semesters.orderBy('order').toArray(), [], []);
  const courses = useLiveQuery(() => db.courses.orderBy('createdAt').toArray(), [], []);
  const scales = useLiveQuery(() => db.gradingScales.toArray(), [], []);

  const [activeSemesterId, setActiveSemesterId] = useState<string | null>(null);
  const [activeScaleId, setActiveScaleId] = useState<string>('scale-4-0');

  // New semester form
  const [newSemesterName, setNewSemesterName] = useState('');

  // New course form
  const [courseCode, setCourseCode] = useState('');
  const [courseName, setCourseName] = useState('');
  const [courseCredits, setCourseCredits] = useState(3);
  const [selectedGradeLabel, setSelectedGradeLabel] = useState('A');
  const [numericScoreInput, setNumericScoreInput] = useState<string>('90');

  // Custom Scale Editor modal
  const [showScaleEditor, setShowScaleEditor] = useState(false);
  const [customScaleName, setCustomScaleName] = useState('My University Scale');
  const [customEntries, setCustomEntries] = useState<GradingScaleEntry[]>([
    { label: 'A', minScore: 80, maxScore: 100, gpaPoint: 4.0 },
    { label: 'B', minScore: 70, maxScore: 79.99, gpaPoint: 3.0 },
    { label: 'C', minScore: 60, maxScore: 69.99, gpaPoint: 2.0 },
    { label: 'D', minScore: 50, maxScore: 59.99, gpaPoint: 1.0 },
    { label: 'F', minScore: 0, maxScore: 49.99, gpaPoint: 0.0 },
  ]);

  useEffect(() => {
    getSetting<string>('activeScaleId', 'scale-4-0').then((id) => {
      if (id) setActiveScaleId(id);
    });
  }, []);

  const activeScale: GradingScaleRecord | undefined = useMemo(
    () => scales.find((s) => s.id === activeScaleId) ?? scales[0],
    [scales, activeScaleId],
  );

  useEffect(() => {
    if (!activeSemesterId && semesters.length > 0) {
      setActiveSemesterId(semesters[0].id);
    }
  }, [semesters, activeSemesterId]);

  useEffect(() => {
    if (activeScale && activeScale.entries.length > 0) {
      setSelectedGradeLabel(activeScale.entries[0].label);
    }
  }, [activeScale?.id]);

  const handleScaleChange = async (scaleId: string) => {
    setActiveScaleId(scaleId);
    await setSetting('activeScaleId', scaleId);
  };

  const addSemester = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSemesterName.trim()) return;
    const sem: SemesterRecord = {
      id: crypto.randomUUID(),
      name: newSemesterName.trim(),
      order: semesters.length,
      createdAt: Date.now(),
    };
    await db.semesters.put(sem);
    setActiveSemesterId(sem.id);
    setNewSemesterName('');
  };

  const deleteSemester = async (semId: string) => {
    const semCourses = courses.filter((c) => c.semesterId === semId).map((c) => c.id);
    await db.transaction('rw', [db.semesters, db.courses], async () => {
      await db.courses.bulkDelete(semCourses);
      await db.semesters.delete(semId);
    });
    if (activeSemesterId === semId) {
      setActiveSemesterId(null);
    }
  };

  const addCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSemesterId || !courseName.trim() || !activeScale) return;

    let gradeLabel = selectedGradeLabel;
    let gpaPoint = 0;
    let numericScore: number | null = null;

    if (activeScale.type === 'percentage') {
      const score = Math.min(100, Math.max(0, Number(numericScoreInput) || 0));
      numericScore = score;
      const match =
        activeScale.entries.find((en) => score >= en.minScore && score <= en.maxScore) ??
        activeScale.entries[activeScale.entries.length - 1];
      gradeLabel = `${score}% (${match?.label ?? ''})`;
      gpaPoint = match?.gpaPoint ?? 0;
    } else {
      const match = activeScale.entries.find((en) => en.label === selectedGradeLabel);
      gpaPoint = match?.gpaPoint ?? 0;
    }

    const record: CourseRecord = {
      id: crypto.randomUUID(),
      semesterId: activeSemesterId,
      code: courseCode.trim().toUpperCase() || 'COURSE',
      name: courseName.trim(),
      credits: Math.max(0.5, Number(courseCredits) || 3),
      gradeLabel,
      numericScore,
      gpaPoint,
      createdAt: Date.now(),
    };

    await db.courses.put(record);
    setCourseCode('');
    setCourseName('');
  };

  const computeStats = (list: CourseRecord[]) => {
    const totalCredits = list.reduce((sum, c) => sum + c.credits, 0);
    const totalPoints = list.reduce((sum, c) => sum + c.gpaPoint * c.credits, 0);
    const gpa = totalCredits > 0 ? totalPoints / totalCredits : 0;
    const scored = list.filter((c) => c.numericScore !== null);
    const avgPercent =
      scored.length > 0
        ? scored.reduce((s, c) => s + (c.numericScore ?? 0) * c.credits, 0) /
          scored.reduce((s, c) => s + c.credits, 0)
        : null;
    return { totalCredits, gpa, avgPercent };
  };

  const cumulative = useMemo(() => computeStats(courses), [courses]);
  const semesterCourses = useMemo(
    () => courses.filter((c) => c.semesterId === activeSemesterId),
    [courses, activeSemesterId],
  );
  const semesterStats = useMemo(() => computeStats(semesterCourses), [semesterCourses]);

  const saveCustomScale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customScaleName.trim() || customEntries.length === 0) return;
    const newScale: GradingScaleRecord = {
      id: `custom-${crypto.randomUUID().slice(0, 8)}`,
      name: customScaleName.trim(),
      type: 'custom',
      isBuiltIn: false,
      entries: customEntries.map((en) => ({
        label: en.label.trim() || 'G',
        minScore: Number(en.minScore),
        maxScore: Number(en.maxScore),
        gpaPoint: Number(en.gpaPoint),
      })),
    };
    await db.gradingScales.put(newScale);
    await handleScaleChange(newScale.id);
    setShowScaleEditor(false);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Grades &amp; GPA Tracker
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage semesters, courses, credits, and cumulative GPA across 4.0, percentage, or custom scales.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeScale?.id ?? ''}
            onChange={(e) => void handleScaleChange(e.target.value)}
            aria-label="Grading scale"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            {scales.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowScaleEditor(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Custom Scale
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Cumulative GPA</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {cumulative.gpa.toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {courses.length} courses · {cumulative.totalCredits} total credits
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Selected Semester GPA
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold text-blue-600 tabular-nums dark:text-blue-400">
            {semesterStats.gpa.toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {semesterCourses.length} courses · {semesterStats.totalCredits} credits
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Scale</p>
          <p className="mt-2 text-lg font-semibold text-slate-900 dark:text-slate-100">
            {activeScale?.name ?? 'Standard 4.0 Scale'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {cumulative.avgPercent !== null
              ? `Weighted average: ${cumulative.avgPercent.toFixed(1)}%`
              : `${activeScale?.entries.length ?? 0} grade tiers configured`}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Semesters Sidebar */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Semesters</h2>

          <form onSubmit={addSemester} className="flex gap-2">
            <input
              type="text"
              value={newSemesterName}
              onChange={(e) => setNewSemesterName(e.target.value)}
              placeholder="e.g. Fall 2026"
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </form>

          {semesters.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
              Add your first semester above to begin logging courses.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {semesters.map((sem) => {
                const list = courses.filter((c) => c.semesterId === sem.id);
                const st = computeStats(list);
                const active = sem.id === activeSemesterId;
                return (
                  <li key={sem.id} className="flex items-center justify-between gap-2 py-2">
                    <button
                      type="button"
                      onClick={() => setActiveSemesterId(sem.id)}
                      className={`flex-1 rounded-lg px-3 py-2 text-left transition-colors ${
                        active
                          ? 'bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <p className="text-sm font-medium">{sem.name}</p>
                      <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        GPA {st.gpa.toFixed(2)} · {st.totalCredits} cr
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteSemester(sem.id)}
                      aria-label={`Delete ${sem.name}`}
                      className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Courses Workspace */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
          {activeSemesterId ? (
            <>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Courses — {semesters.find((s) => s.id === activeSemesterId)?.name}
              </h2>

              <form onSubmit={addCourse} className="grid gap-3 sm:grid-cols-12">
                <input
                  type="text"
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value)}
                  placeholder="Code (CS101)"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm sm:col-span-3 dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  required
                  value={courseName}
                  onChange={(e) => setCourseName(e.target.value)}
                  placeholder="Course name"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-4 dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  max={30}
                  value={courseCredits}
                  onChange={(e) => setCourseCredits(Number(e.target.value))}
                  aria-label="Credits"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
                />

                {activeScale?.type === 'percentage' ? (
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.1"
                    value={numericScoreInput}
                    onChange={(e) => setNumericScoreInput(e.target.value)}
                    aria-label="Percentage score"
                    placeholder="%"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
                  />
                ) : (
                  <select
                    value={selectedGradeLabel}
                    onChange={(e) => setSelectedGradeLabel(e.target.value)}
                    aria-label="Grade"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
                  >
                    {activeScale?.entries.map((en) => (
                      <option key={en.label} value={en.label}>
                        {en.label} ({en.gpaPoint.toFixed(1)})
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="submit"
                  className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 sm:col-span-1"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </form>

              {semesterCourses.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  No courses logged in this semester yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Code</th>
                        <th className="py-2 pr-3 font-medium">Course</th>
                        <th className="py-2 pr-3 text-right font-medium">Credits</th>
                        <th className="py-2 pr-3 text-right font-medium">Grade</th>
                        <th className="py-2 pr-3 text-right font-medium">Points</th>
                        <th className="py-2 text-right font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {semesterCourses.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 pr-3 font-mono text-xs text-slate-500">{c.code}</td>
                          <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                            {c.name}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                            {c.credits}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                            {c.gradeLabel}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                            {c.gpaPoint.toFixed(2)}
                          </td>
                          <td className="py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => void db.courses.delete(c.id)}
                              aria-label={`Delete ${c.name}`}
                              className="rounded p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <div className="flex min-h-[260px] flex-col items-center justify-center text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Create or select a semester on the left
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Your courses and GPA calculations are saved locally in IndexedDB.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Custom Scale Editor Modal */}
      {showScaleEditor && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-scale-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <form
            onSubmit={saveCustomScale}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3
                id="custom-scale-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Create Custom Grading Scale
              </h3>
              <button
                type="button"
                onClick={() => setShowScaleEditor(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Scale Name
              </label>
              <input
                type="text"
                required
                value={customScaleName}
                onChange={(e) => setCustomScaleName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="mt-4 space-y-2">
              <div className="grid grid-cols-12 gap-2 text-xs font-medium text-slate-500">
                <span className="col-span-4">Label</span>
                <span className="col-span-3">Min %</span>
                <span className="col-span-3">GPA Pts</span>
                <span className="col-span-2" />
              </div>
              {customEntries.map((entry, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={entry.label}
                    onChange={(e) =>
                      setCustomEntries((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item)),
                      )
                    }
                    className="col-span-4 rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="number"
                    value={entry.minScore}
                    onChange={(e) =>
                      setCustomEntries((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, minScore: Number(e.target.value) } : item,
                        ),
                      )
                    }
                    className="col-span-3 rounded border border-slate-300 px-2 py-1 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="number"
                    step="0.1"
                    value={entry.gpaPoint}
                    onChange={(e) =>
                      setCustomEntries((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, gpaPoint: Number(e.target.value) } : item,
                        ),
                      )
                    }
                    className="col-span-3 rounded border border-slate-300 px-2 py-1 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setCustomEntries((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="col-span-2 rounded text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setCustomEntries((prev) => [
                    ...prev,
                    { label: 'New', minScore: 0, maxScore: 100, gpaPoint: 0 },
                  ])
                }
                className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                + Add grade row
              </button>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowScaleEditor(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                Save Scale
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
