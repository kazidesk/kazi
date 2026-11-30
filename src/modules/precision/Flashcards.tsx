import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, RotateCw, Trash2, Upload } from 'lucide-react';
import { db, type FlashcardRecord } from '../../store/db';

/**
 * SuperMemo-2 (SM-2) Spaced Repetition Algorithm
 * quality: 0 = Again, 3 = Hard, 4 = Good, 5 = Easy
 */
function applySm2(card: FlashcardRecord, quality: 0 | 3 | 4 | 5): FlashcardRecord {
  let { repetitions, intervalDays, easeFactor } = card;

  if (quality < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    if (repetitions === 0) intervalDays = 1;
    else if (repetitions === 1) intervalDays = 6;
    else intervalDays = Math.round(intervalDays * easeFactor);
    repetitions += 1;
  }

  easeFactor = Math.max(
    1.3,
    easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)),
  );

  const now = Date.now();
  return {
    ...card,
    repetitions,
    intervalDays,
    easeFactor,
    lastReviewedAt: now,
    nextReviewAt: now + intervalDays * 24 * 60 * 60 * 1000,
  };
}

export const Flashcards: React.FC = () => {
  const decks = useLiveQuery(() => db.flashcardDecks.orderBy('createdAt').toArray(), [], []);
  const cards = useLiveQuery(() => db.flashcards.toArray(), [], []);
  const todayKey = new Date().toISOString().slice(0, 10);
  const todayLog = useLiveQuery(() => db.flashcardDailyLogs.get(todayKey), [todayKey]);

  const [selectedDeckId, setSelectedDeckId] = useState<string | null>(null);
  const [deckName, setDeckName] = useState('');
  const [frontInput, setFrontInput] = useState('');
  const [backInput, setBackInput] = useState('');

  // Study session state
  const [studying, setStudying] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const activeDeckId = selectedDeckId ?? decks[0]?.id ?? null;

  const deckCards = useMemo(
    () => cards.filter((c) => c.deckId === activeDeckId),
    [cards, activeDeckId],
  );

  const dueCards = useMemo(() => {
    const now = Date.now();
    return deckCards
      .filter((c) => c.nextReviewAt <= now)
      .sort((a, b) => a.nextReviewAt - b.nextReviewAt);
  }, [deckCards]);

  const currentCard = dueCards[0] ?? null;

  const createDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deckName.trim()) return;
    const id = crypto.randomUUID();
    await db.flashcardDecks.put({
      id,
      name: deckName.trim(),
      description: '',
      createdAt: Date.now(),
    });
    setSelectedDeckId(id);
    setDeckName('');
  };

  const addCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDeckId || !frontInput.trim() || !backInput.trim()) return;
    await db.flashcards.put({
      id: crypto.randomUUID(),
      deckId: activeDeckId,
      front: frontInput.trim(),
      back: backInput.trim(),
      repetitions: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      nextReviewAt: Date.now(),
      lastReviewedAt: null,
    });
    setFrontInput('');
    setBackInput('');
  };

  const handleGrade = async (quality: 0 | 3 | 4 | 5) => {
    if (!currentCard) return;
    const updated = applySm2(currentCard, quality);
    await db.flashcards.put(updated);
    const prev = await db.flashcardDailyLogs.get(todayKey);
    await db.flashcardDailyLogs.put({
      date: todayKey,
      count: (prev?.count ?? 0) + 1,
    });
    setShowAnswer(false);
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeDeckId) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const newCards: FlashcardRecord[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Support simple CSV "front,back" or quoted CSV
      const match = line.match(/^"([^"]*)","([^"]*)"$/) ?? line.match(/^([^,]+),(.+)$/);
      if (!match) continue;
      const front = match[1].trim();
      const back = match[2].trim();
      if (i === 0 && front.toLowerCase() === 'front' && back.toLowerCase() === 'back') continue;
      newCards.push({
        id: crypto.randomUUID(),
        deckId: activeDeckId,
        front,
        back,
        repetitions: 0,
        intervalDays: 0,
        easeFactor: 2.5,
        nextReviewAt: Date.now(),
        lastReviewedAt: null,
      });
    }
    if (newCards.length > 0) {
      await db.flashcards.bulkPut(newCards);
      setImportStatus(`Imported ${newCards.length} flashcards.`);
    } else {
      setImportStatus('No valid "front,back" rows found in CSV.');
    }
    e.target.value = '';
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Flashcards (SM-2 Spaced Repetition)
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Active recall decks scheduled with the SM-2 algorithm and CSV import.
          </p>
        </div>
        <div className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
          Reviewed today: <strong className="text-slate-900 dark:text-slate-100">{todayLog?.count ?? 0}</strong> cards
        </div>
      </div>

      {studying && activeDeckId ? (
        <div className="mx-auto max-w-2xl space-y-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              {dueCards.length} due in this deck
            </span>
            <button
              type="button"
              onClick={() => {
                setStudying(false);
                setShowAnswer(false);
              }}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
            >
              Exit Study
            </button>
          </div>

          {currentCard ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-6 dark:border-slate-800 dark:bg-slate-900">
              <div>
                <p className="text-xs font-medium text-slate-400">Question / Prompt</p>
                <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">
                  {currentCard.front}
                </p>
              </div>

              {showAnswer ? (
                <div className="border-t border-slate-100 pt-6 space-y-6 dark:border-slate-800">
                  <div>
                    <p className="text-xs font-medium text-slate-400">Answer</p>
                    <p className="mt-2 text-lg text-slate-800 dark:text-slate-200">
                      {currentCard.back}
                    </p>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleGrade(0)}
                      className="rounded-lg border border-red-200 bg-red-50 py-2.5 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
                    >
                      Again (1d)
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleGrade(3)}
                      className="rounded-lg border border-amber-200 bg-amber-50 py-2.5 text-xs font-semibold text-amber-700 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
                    >
                      Hard
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleGrade(4)}
                      className="rounded-lg border border-blue-200 bg-blue-50 py-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300"
                    >
                      Good
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleGrade(5)}
                      className="rounded-lg border border-emerald-200 bg-emerald-50 py-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      Easy
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAnswer(true)}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
                >
                  <RotateCw className="h-4 w-4" />
                  Reveal Answer
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
              <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
                All due cards in this deck are reviewed.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Cards will return automatically when their SM-2 interval elapses.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Decks List */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Decks</h2>
            <form onSubmit={createDeck} className="flex gap-2">
              <input
                type="text"
                value={deckName}
                onChange={(e) => setDeckName(e.target.value)}
                placeholder="New deck name..."
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white dark:bg-slate-100 dark:text-slate-900"
              >
                Add
              </button>
            </form>

            {decks.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">
                Create a deck above to add flashcards.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {decks.map((d) => {
                  const total = cards.filter((c) => c.deckId === d.id).length;
                  const due = cards.filter((c) => c.deckId === d.id && c.nextReviewAt <= Date.now()).length;
                  return (
                    <li key={d.id} className="flex items-center justify-between gap-2 py-2">
                      <button
                        type="button"
                        onClick={() => setSelectedDeckId(d.id)}
                        className={`flex-1 rounded-lg px-3 py-2 text-left ${
                          activeDeckId === d.id
                            ? 'bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <p className="text-sm font-medium">{d.name}</p>
                        <p className="font-mono text-xs text-slate-500 tabular-nums">
                          {total} cards · {due} due
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const ids = cards.filter((c) => c.deckId === d.id).map((c) => c.id);
                          await db.flashcards.bulkDelete(ids);
                          await db.flashcardDecks.delete(d.id);
                        }}
                        className="rounded p-1.5 text-slate-400 hover:text-red-600"
                        aria-label={`Delete deck ${d.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Selected Deck Cards */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
            {activeDeckId ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold">
                    {decks.find((d) => d.id === activeDeckId)?.name} ({deckCards.length} cards)
                  </h2>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                      <Upload className="h-3.5 w-3.5" />
                      Import CSV
                      <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleImportCsv} />
                    </label>
                    <button
                      type="button"
                      disabled={dueCards.length === 0}
                      onClick={() => setStudying(true)}
                      className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40"
                    >
                      Study Due ({dueCards.length})
                    </button>
                  </div>
                </div>

                {importStatus && <p className="text-xs text-blue-600 dark:text-blue-400">{importStatus}</p>}

                <form onSubmit={addCard} className="grid gap-3 sm:grid-cols-12">
                  <input
                    type="text"
                    required
                    value={frontInput}
                    onChange={(e) => setFrontInput(e.target.value)}
                    placeholder="Front (question / term)"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-5 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    required
                    value={backInput}
                    onChange={(e) => setBackInput(e.target.value)}
                    placeholder="Back (answer / definition)"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-5 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white sm:col-span-2 dark:bg-slate-100 dark:text-slate-900"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Card
                  </button>
                </form>

                <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                  {deckCards.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                      <div className="grid flex-1 gap-2 sm:grid-cols-2">
                        <span className="font-medium text-slate-900 dark:text-slate-100">{c.front}</span>
                        <span className="text-slate-600 dark:text-slate-400">{c.back}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void db.flashcards.delete(c.id)}
                        className="rounded p-1 text-slate-400 hover:text-red-600"
                        aria-label="Delete card"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="py-12 text-center text-sm text-slate-500">
                Create or select a deck to manage flashcards.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
