import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  WORLD_CURRENCIES,
  convertCurrency,
  formatMoney,
  getCachedOrDefaultRates,
  refreshLiveFxRates,
} from '../../lib/currencies';

type CalcTab = 'scientific' | 'loan' | 'percentage' | 'currency' | 'gpa';

/**
 * Deterministic shunting-yard mathematical expression evaluator (no eval/Function).
 */
function evaluateMathExpression(expr: string, useDegrees: boolean): number {
  const cleaned = expr.replace(/\s+/g, '').replace(/π/g, String(Math.PI)).replace(/e(?![0-9+-])/g, String(Math.E));
  if (!cleaned) return 0;

  const tokens: string[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (/[0-9.]/.test(ch)) {
      let num = '';
      while (i < cleaned.length && /[0-9.]/.test(cleaned[i])) {
        num += cleaned[i++];
      }
      tokens.push(num);
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let fn = '';
      while (i < cleaned.length && /[a-zA-Z]/.test(cleaned[i])) {
        fn += cleaned[i++];
      }
      tokens.push(fn.toLowerCase());
      continue;
    }
    if ('+-*/^()%'.includes(ch)) {
      // Handle unary minus
      if (
        ch === '-' &&
        (tokens.length === 0 || '+-*/^('.includes(tokens[tokens.length - 1]))
      ) {
        tokens.push('u-');
      } else {
        tokens.push(ch);
      }
      i++;
      continue;
    }
    throw new Error(`Unexpected symbol "${ch}"`);
  }

  const prec: Record<string, number> = {
    '+': 1,
    '-': 1,
    '*': 2,
    '/': 2,
    '%': 2,
    '^': 3,
    'u-': 4,
  };
  const rightAssoc = new Set(['^', 'u-']);
  const funcs = new Set(['sin', 'cos', 'tan', 'sqrt', 'ln', 'log', 'abs']);

  const output: string[] = [];
  const ops: string[] = [];

  for (const tok of tokens) {
    if (/^[0-9.]+$/.test(tok)) {
      output.push(tok);
    } else if (funcs.has(tok)) {
      ops.push(tok);
    } else if (tok === '(') {
      ops.push(tok);
    } else if (tok === ')') {
      while (ops.length > 0 && ops[ops.length - 1] !== '(') {
        output.push(ops.pop()!);
      }
      if (ops.pop() !== '(') throw new Error('Mismatched parentheses');
      if (ops.length > 0 && funcs.has(ops[ops.length - 1])) {
        output.push(ops.pop()!);
      }
    } else if (tok in prec) {
      while (
        ops.length > 0 &&
        ops[ops.length - 1] !== '(' &&
        (prec[ops[ops.length - 1]] > prec[tok] ||
          (prec[ops[ops.length - 1]] === prec[tok] && !rightAssoc.has(tok)))
      ) {
        output.push(ops.pop()!);
      }
      ops.push(tok);
    } else {
      throw new Error(`Unknown token "${tok}"`);
    }
  }

  while (ops.length > 0) {
    const op = ops.pop()!;
    if (op === '(') throw new Error('Mismatched parentheses');
    output.push(op);
  }

  const stack: number[] = [];
  for (const tok of output) {
    if (/^[0-9.]+$/.test(tok)) {
      stack.push(Number(tok));
    } else if (tok === 'u-') {
      const a = stack.pop();
      if (a === undefined) throw new Error('Invalid expression');
      stack.push(-a);
    } else if (funcs.has(tok)) {
      const a = stack.pop();
      if (a === undefined) throw new Error('Invalid function argument');
      const rad = useDegrees ? (a * Math.PI) / 180 : a;
      if (tok === 'sin') stack.push(Math.sin(rad));
      else if (tok === 'cos') stack.push(Math.cos(rad));
      else if (tok === 'tan') stack.push(Math.tan(rad));
      else if (tok === 'sqrt') stack.push(Math.sqrt(a));
      else if (tok === 'ln') stack.push(Math.log(a));
      else if (tok === 'log') stack.push(Math.log10(a));
      else if (tok === 'abs') stack.push(Math.abs(a));
    } else {
      const b = stack.pop();
      const a = stack.pop();
      if (a === undefined || b === undefined) throw new Error('Invalid syntax');
      if (tok === '+') stack.push(a + b);
      else if (tok === '-') stack.push(a - b);
      else if (tok === '*') stack.push(a * b);
      else if (tok === '/') {
        if (b === 0) throw new Error('Division by zero');
        stack.push(a / b);
      } else if (tok === '%') stack.push(a % b);
      else if (tok === '^') stack.push(Math.pow(a, b));
    }
  }

  if (stack.length !== 1 || !Number.isFinite(stack[0])) {
    throw new Error('Invalid expression');
  }
  return stack[0];
}

export const Calculators: React.FC = () => {
  const [tab, setTab] = useState<CalcTab>('scientific');

  // Scientific state
  const [expr, setExpr] = useState('sin(30) + sqrt(144)');
  const [useDegrees, setUseDegrees] = useState(true);
  const sciResult = useMemo(() => {
    try {
      const val = evaluateMathExpression(expr, useDegrees);
      return { value: Number(val.toPrecision(12)).toString(), error: null };
    } catch (err) {
      return { value: '', error: err instanceof Error ? err.message : 'Error' };
    }
  }, [expr, useDegrees]);

  // Loan / Amortisation state
  const [principal, setPrincipal] = useState(10000);
  const [annualRate, setAnnualRate] = useState(8.5);
  const [months, setMonths] = useState(24);
  const loanData = useMemo(() => {
    const p = Math.max(0, principal);
    const n = Math.max(1, Math.round(months));
    const r = Math.max(0, annualRate) / 100 / 12;
    const monthlyPayment =
      r === 0 ? p / n : (p * (r * Math.pow(1 + r, n))) / (Math.pow(1 + r, n) - 1);

    let balance = p;
    const schedule: Array<{
      month: number;
      payment: number;
      principal: number;
      interest: number;
      balance: number;
    }> = [];
    let totalInterest = 0;

    for (let m = 1; m <= Math.min(n, 360); m++) {
      const interest = balance * r;
      const principalPaid = Math.min(balance, monthlyPayment - interest);
      balance = Math.max(0, balance - principalPaid);
      totalInterest += interest;
      schedule.push({
        month: m,
        payment: monthlyPayment,
        principal: principalPaid,
        interest,
        balance,
      });
    }

    return {
      monthlyPayment,
      totalPayment: monthlyPayment * n,
      totalInterest,
      schedule,
    };
  }, [principal, annualRate, months]);

  // Percentage state
  const [pctA, setPctA] = useState(15);
  const [pctB, setPctB] = useState(240);
  const [pctFrom, setPctFrom] = useState(120);
  const [pctTo, setPctTo] = useState(150);

  // Currency converter state
  const [fxAmount, setFxAmount] = useState(100);
  const [fxFrom, setFxFrom] = useState('USD');
  const [fxTo, setFxTo] = useState('RWF');
  const [fxRates, setFxRates] = useState<Record<string, number>>({});
  const [fxUpdatedAt, setFxUpdatedAt] = useState<number | null>(null);
  const [fxMsg, setFxMsg] = useState<string | null>(null);

  // Quick GPA Calculator
  const [gpaRows, setGpaRows] = useState([
    { id: '1', credits: 3, points: 4.0 },
    { id: '2', credits: 4, points: 3.3 },
    { id: '3', credits: 3, points: 3.7 },
  ]);

  useEffect(() => {
    getCachedOrDefaultRates().then((res) => {
      setFxRates(res.rates);
      setFxUpdatedAt(res.updatedAt);
    });
  }, []);

  const refreshRates = async () => {
    setFxMsg(null);
    try {
      const res = await refreshLiveFxRates();
      setFxRates(res.rates);
      setFxUpdatedAt(res.updatedAt);
      setFxMsg('Live rates fetched and cached for offline use.');
    } catch {
      setFxMsg('Offline — using cached rates.');
    }
  };

  const quickGpa = useMemo(() => {
    const cr = gpaRows.reduce((s, r) => s + Math.max(0, r.credits), 0);
    const pts = gpaRows.reduce((s, r) => s + Math.max(0, r.credits) * r.points, 0);
    return { credits: cr, gpa: cr > 0 ? pts / cr : 0 };
  }, [gpaRows]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Calculators
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Scientific, loan amortisation, percentage, GPA, and offline-cached world currency calculators.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1.5 dark:border-slate-800 dark:bg-slate-900">
        {[
          { id: 'scientific' as const, label: 'Scientific' },
          { id: 'loan' as const, label: 'Loan & Interest' },
          { id: 'percentage' as const, label: 'Percentage' },
          { id: 'currency' as const, label: 'Currency Converter' },
          { id: 'gpa' as const, label: 'Quick GPA' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium ${
              tab === t.id
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'scientific' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Expression (supports +, -, *, /, ^, %, sin, cos, tan, sqrt, ln, log, abs, π, e)
            </label>
            <button
              type="button"
              onClick={() => setUseDegrees((d) => !d)}
              className="rounded-lg border border-slate-200 px-3 py-1 font-mono text-xs font-medium dark:border-slate-700"
            >
              Angle: {useDegrees ? 'DEG' : 'RAD'}
            </button>
          </div>
          <input
            type="text"
            value={expr}
            onChange={(e) => setExpr(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-slate-50 px-4 py-3 font-mono text-base dark:border-slate-700 dark:bg-slate-950"
          />
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950">
            <p className="text-xs text-slate-500">Result</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
              {sciResult.error ? (
                <span className="text-sm text-red-600 dark:text-red-400">{sciResult.error}</span>
              ) : (
                sciResult.value
              )}
            </p>
          </div>
          <div className="grid grid-cols-5 gap-2 sm:grid-cols-7">
            {[
              '7', '8', '9', '/', 'sqrt(', 'sin(', 'cos(',
              '4', '5', '6', '*', '^', 'tan(', 'ln(',
              '1', '2', '3', '-', '(', ')', 'log(',
              '0', '.', '%', '+', 'π', 'e', 'C',
            ].map((btn) => (
              <button
                key={btn}
                type="button"
                onClick={() => {
                  if (btn === 'C') setExpr('');
                  else setExpr((prev) => prev + btn);
                }}
                className="rounded-lg border border-slate-200 bg-white py-2 font-mono text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:hover:bg-slate-800"
              >
                {btn}
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === 'loan' && (
        <div className="space-y-5">
          <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Loan Amount
              </label>
              <input
                type="number"
                min={0}
                value={principal}
                onChange={(e) => setPrincipal(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Annual Interest Rate (%)
              </label>
              <input
                type="number"
                step="0.1"
                min={0}
                value={annualRate}
                onChange={(e) => setAnnualRate(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Term (Months)
              </label>
              <input
                type="number"
                min={1}
                max={360}
                value={months}
                onChange={(e) => setMonths(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Monthly Payment</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                {loanData.monthlyPayment.toFixed(2)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Total Interest</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                {loanData.totalInterest.toFixed(2)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Total Repaid</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                {loanData.totalPayment.toFixed(2)}
              </p>
            </div>
          </div>

          <div className="max-h-80 overflow-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-right font-mono text-xs tabular-nums">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                <tr>
                  <th className="px-4 py-2 text-left">Month</th>
                  <th className="px-4 py-2">Payment</th>
                  <th className="px-4 py-2">Principal</th>
                  <th className="px-4 py-2">Interest</th>
                  <th className="px-4 py-2">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loanData.schedule.map((row) => (
                  <tr key={row.month}>
                    <td className="px-4 py-2 text-left">{row.month}</td>
                    <td className="px-4 py-2">{row.payment.toFixed(2)}</td>
                    <td className="px-4 py-2">{row.principal.toFixed(2)}</td>
                    <td className="px-4 py-2">{row.interest.toFixed(2)}</td>
                    <td className="px-4 py-2">{row.balance.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'percentage' && (
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold">What is X% of Y?</h2>
            <div className="flex items-center gap-2">
              <input
                type="number"
                value={pctA}
                onChange={(e) => setPctA(Number(e.target.value))}
                className="w-24 rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <span className="text-sm text-slate-500">% of</span>
              <input
                type="number"
                value={pctB}
                onChange={(e) => setPctB(Number(e.target.value))}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <p className="font-mono text-2xl font-semibold text-blue-600 tabular-nums dark:text-blue-400">
              = {((pctA / 100) * pctB).toFixed(4).replace(/\.?0+$/, '')}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold">Percentage Change</h2>
            <div className="flex items-center gap-2">
              <input
                type="number"
                value={pctFrom}
                onChange={(e) => setPctFrom(Number(e.target.value))}
                className="w-28 rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <span className="text-sm text-slate-500">→</span>
              <input
                type="number"
                value={pctTo}
                onChange={(e) => setPctTo(Number(e.target.value))}
                className="w-28 rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <p className="font-mono text-2xl font-semibold tabular-nums">
              {pctFrom === 0
                ? 'N/A'
                : `${(((pctTo - pctFrom) / Math.abs(pctFrom)) * 100).toFixed(2)}%`}
            </p>
          </div>
        </div>
      )}

      {tab === 'currency' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                World Currency Converter
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {fxUpdatedAt
                  ? `Last updated: ${new Date(fxUpdatedAt).toLocaleString()}`
                  : 'Using built-in baseline rates (click Update Rates when online to cache live rates).'}
              </p>
            </div>
            <button
              type="button"
              onClick={refreshRates}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Update Rates
            </button>
          </div>
          {fxMsg && <p className="text-xs text-blue-600 dark:text-blue-400">{fxMsg}</p>}

          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="number"
              value={fxAmount}
              onChange={(e) => setFxAmount(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              value={fxFrom}
              onChange={(e) => setFxFrom(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {WORLD_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
            <select
              value={fxTo}
              onChange={(e) => setFxTo(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {WORLD_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <p className="text-xs text-slate-500">Converted Amount</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-blue-600 tabular-nums dark:text-blue-400">
              {formatMoney(convertCurrency(fxAmount, fxFrom, fxTo, fxRates), fxTo)}
            </p>
            <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
              1 {fxFrom} = {convertCurrency(1, fxFrom, fxTo, fxRates).toFixed(4)} {fxTo}
            </p>
          </div>
        </div>
      )}

      {tab === 'gpa' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Quick GPA Estimator</h2>
            <span className="font-mono text-lg font-semibold text-blue-600 tabular-nums dark:text-blue-400">
              GPA: {quickGpa.gpa.toFixed(2)} ({quickGpa.credits} credits)
            </span>
          </div>
          <div className="space-y-2">
            {gpaRows.map((r, idx) => (
              <div key={r.id} className="flex items-center gap-3">
                <span className="w-20 text-xs text-slate-500">Course {idx + 1}</span>
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  value={r.credits}
                  onChange={(e) =>
                    setGpaRows((prev) =>
                      prev.map((row) =>
                        row.id === r.id ? { ...row, credits: Number(e.target.value) } : row,
                      ),
                    )
                  }
                  className="w-28 rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                  aria-label="Credits"
                />
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={5}
                  value={r.points}
                  onChange={(e) =>
                    setGpaRows((prev) =>
                      prev.map((row) =>
                        row.id === r.id ? { ...row, points: Number(e.target.value) } : row,
                      ),
                    )
                  }
                  className="w-28 rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                  aria-label="Grade points"
                />
                <button
                  type="button"
                  onClick={() => setGpaRows((prev) => prev.filter((row) => row.id !== r.id))}
                  className="text-xs text-red-600 hover:underline"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              setGpaRows((prev) => [...prev, { id: crypto.randomUUID(), credits: 3, points: 3.5 }])
            }
            className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            + Add Course Row
          </button>
        </div>
      )}
    </div>
  );
};
