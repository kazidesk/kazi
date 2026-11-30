import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  WORLD_CURRENCIES,
  convertCurrency,
  formatMoney,
  getCachedOrDefaultRates,
  refreshLiveFxRates,
} from '../../lib/currencies';
import { formatShortDate } from '../../lib/formatters';
import { db, getSetting, type BudgetTransactionRecord } from '../../store/db';

const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Allowance', 'Scholarship', 'Sales', 'Other Income'];
const EXPENSE_CATEGORIES = [
  'Food & Groceries',
  'Rent & Utilities',
  'Transport',
  'Education & Books',
  'Healthcare',
  'Business Supplies',
  'Entertainment',
  'Other Expense',
];

const PIE_COLORS = [
  '#2563EB',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
  '#EC4899',
  '#64748B',
];

export const BudgetTracker: React.FC = () => {
  const transactions = useLiveQuery(
    () => db.budgetTransactions.orderBy('date').reverse().toArray(),
    [],
    [],
  );

  const [defaultCurrency, setDefaultCurrency] = useState('USD');
  const [fxRates, setFxRates] = useState<Record<string, number>>({});
  const [fxUpdatedAt, setFxUpdatedAt] = useState<number | null>(null);
  const [fxStatus, setFxStatus] = useState<string | null>(null);

  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));

  // Entry form
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));

  useEffect(() => {
    getSetting<string>('currency', 'USD').then((c) => {
      setDefaultCurrency(c);
      setCurrency(c);
    });
    getCachedOrDefaultRates().then((res) => {
      setFxRates(res.rates);
      setFxUpdatedAt(res.updatedAt);
    });
  }, []);

  useEffect(() => {
    setCategory(type === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0]);
  }, [type]);

  const handleRefreshRates = async () => {
    setFxStatus(null);
    try {
      const res = await refreshLiveFxRates();
      setFxRates(res.rates);
      setFxUpdatedAt(res.updatedAt);
      setFxStatus('Exchange rates updated and cached for offline totals.');
    } catch {
      setFxStatus('Offline or unreachable — using last cached exchange rates.');
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = parseFloat(amount);
    if (!Number.isFinite(numeric) || numeric <= 0) return;

    const record: BudgetTransactionRecord = {
      id: crypto.randomUUID(),
      type,
      amount: numeric,
      currency,
      category,
      description: description.trim() || category,
      date,
      createdAt: Date.now(),
    };
    await db.budgetTransactions.put(record);
    setAmount('');
    setDescription('');
  };

  const monthRows = useMemo(
    () => transactions.filter((tx) => tx.date.startsWith(selectedMonth)),
    [transactions, selectedMonth],
  );

  const summary = useMemo(() => {
    let totalIncome = 0;
    let totalExpense = 0;
    const byCategory = new Map<string, number>();

    for (const tx of monthRows) {
      const converted = convertCurrency(tx.amount, tx.currency, defaultCurrency, fxRates);
      if (tx.type === 'income') {
        totalIncome += converted;
      } else {
        totalExpense += converted;
        byCategory.set(tx.category, (byCategory.get(tx.category) ?? 0) + converted);
      }
    }

    const categories = Array.from(byCategory.entries())
      .map(([name, value], idx) => ({
        name,
        value,
        pct: totalExpense > 0 ? (value / totalExpense) * 100 : 0,
        color: PIE_COLORS[idx % PIE_COLORS.length],
      }))
      .sort((a, b) => b.value - a.value);

    return {
      totalIncome,
      totalExpense,
      net: totalIncome - totalExpense,
      categories,
    };
  }, [monthRows, defaultCurrency, fxRates]);

  // SVG Pie gradient slices
  const pieSlices = useMemo(() => {
    let cumulative = 0;
    return summary.categories.map((cat) => {
      const start = cumulative;
      const pct = cat.pct;
      cumulative += pct;
      return { ...cat, start, end: cumulative };
    });
  }, [summary.categories]);

  const maxBar = Math.max(1, summary.totalIncome, summary.totalExpense);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Budget &amp; Expense Tracker
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Track income and expenses in any world currency with monthly summaries converted to {defaultCurrency}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            aria-label="Filter month"
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
          />
          <button
            type="button"
            onClick={handleRefreshRates}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync FX Rates
          </button>
        </div>
      </div>

      {(fxStatus || fxUpdatedAt) && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {fxStatus ??
            `FX rates cached locally (${new Date(fxUpdatedAt!).toLocaleDateString()}) · Display currency: ${defaultCurrency}`}
        </p>
      )}

      {/* KPI Totals */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Monthly Income</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
            {formatMoney(summary.totalIncome, defaultCurrency)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Monthly Expenses</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-red-600 tabular-nums dark:text-red-400">
            {formatMoney(summary.totalExpense, defaultCurrency)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Net Balance</p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              summary.net >= 0
                ? 'text-slate-900 dark:text-slate-100'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {formatMoney(summary.net, defaultCurrency)}
          </p>
        </div>
      </div>

      {/* Add Transaction Form */}
      <form
        onSubmit={handleAdd}
        className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-12 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 sm:col-span-2 dark:border-slate-700 dark:bg-slate-950">
          <button
            type="button"
            onClick={() => setType('expense')}
            className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
              type === 'expense'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-500'
            }`}
          >
            Expense
          </button>
          <button
            type="button"
            onClick={() => setType('income')}
            className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
              type === 'income'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-500'
            }`}
          >
            Income
          </button>
        </div>

        <input
          type="number"
          step="any"
          min="0.01"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
        />

        <select
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
          aria-label="Entry currency"
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
        >
          {WORLD_CURRENCIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} — {c.name}
            </option>
          ))}
        </select>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Category"
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
        >
          {(type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Description"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
        />

        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-label="Date"
          className="rounded-lg border border-slate-300 bg-white px-2 py-2 font-mono text-xs sm:col-span-1 dark:border-slate-700 dark:bg-slate-950"
        />

        <button
          type="submit"
          className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 sm:col-span-1"
          aria-label="Add transaction"
        >
          <Plus className="h-4 w-4" />
        </button>
      </form>

      {/* Bar + Pie Charts */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Income vs. Expense ({selectedMonth})
          </h2>
          <div className="mt-6 space-y-5">
            <div>
              <div className="flex justify-between text-xs font-medium">
                <span className="text-slate-600 dark:text-slate-300">Income</span>
                <span className="font-mono text-emerald-600 tabular-nums dark:text-emerald-400">
                  {formatMoney(summary.totalIncome, defaultCurrency)}
                </span>
              </div>
              <div className="mt-1.5 h-4 w-full overflow-hidden rounded-md bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full bg-emerald-600 transition-all"
                  style={{ width: `${Math.round((summary.totalIncome / maxBar) * 100)}%` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs font-medium">
                <span className="text-slate-600 dark:text-slate-300">Expenses</span>
                <span className="font-mono text-red-600 tabular-nums dark:text-red-400">
                  {formatMoney(summary.totalExpense, defaultCurrency)}
                </span>
              </div>
              <div className="mt-1.5 h-4 w-full overflow-hidden rounded-md bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full bg-red-600 transition-all"
                  style={{ width: `${Math.round((summary.totalExpense / maxBar) * 100)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Expenses by Category
          </h2>
          {summary.categories.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No expenses recorded for {selectedMonth}.
            </p>
          ) : (
            <div className="mt-4 flex flex-wrap items-center gap-6">
              <svg viewBox="0 0 120 120" className="h-36 w-36 shrink-0" aria-label="Expense breakdown pie chart">
                {pieSlices.map((s) => {
                  const r = 45;
                  const c = 2 * Math.PI * r;
                  const dash = (s.pct / 100) * c;
                  const offset = -((s.start / 100) * c);
                  return (
                    <circle
                      key={s.name}
                      cx="60"
                      cy="60"
                      r={r}
                      fill="none"
                      stroke={s.color}
                      strokeWidth="20"
                      strokeDasharray={`${dash} ${c - dash}`}
                      strokeDashoffset={offset}
                      transform="rotate(-90 60 60)"
                    />
                  );
                })}
              </svg>

              <ul className="flex-1 space-y-2 text-xs">
                {summary.categories.map((cat) => (
                  <li key={cat.name} className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-xs"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="truncate text-slate-700 dark:text-slate-300">{cat.name}</span>
                    </div>
                    <span className="shrink-0 font-mono text-slate-900 tabular-nums dark:text-slate-100">
                      {formatMoney(cat.value, defaultCurrency)} ({cat.pct.toFixed(1)}%)
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Ledger Table */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Transactions ({monthRows.length})
          </h2>
        </div>

        {monthRows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No transactions logged in {selectedMonth}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 font-medium">Description</th>
                  <th className="px-4 py-2.5 font-medium">Category</th>
                  <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                  <th className="px-4 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {monthRows.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500 tabular-nums">
                      {formatShortDate(tx.date)}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {tx.description}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                      {tx.category}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono font-medium tabular-nums ${
                        tx.type === 'income'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatMoney(tx.amount, tx.currency)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => void db.budgetTransactions.delete(tx.id)}
                        aria-label={`Delete ${tx.description}`}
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
      </div>
    </div>
  );
};
