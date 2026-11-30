import React, { useState } from 'react';
import { KeyRound, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { formatTimeClock } from '../lib/formatters';
import { useVault } from '../lib/vaultCrypto';

interface VaultGateProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

export const VaultGate: React.FC<VaultGateProps> = ({ title, subtitle, children }) => {
  const {
    hasMasterSetup,
    isUnlocked,
    idleSecondsLeft,
    setupMasterPassword,
    unlockVault,
    lockVault,
  } = useVault();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (!hasMasterSetup) {
        if (password !== confirmPassword) {
          throw new Error('Passwords do not match.');
        }
        await setupMasterPassword(password);
      } else {
        await unlockVault(password);
      }
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unlock vault.');
    } finally {
      setBusy(false);
    }
  };

  if (isUnlocked) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="h-4 w-4" />
            <span className="font-medium">
              Unlocked · AES-GCM 256-bit (PBKDF2 310,000 rounds)
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
              Auto-lock in {formatTimeClock(idleSecondsLeft)}
            </span>
            <button
              type="button"
              onClick={lockVault}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Lock className="h-3.5 w-3.5" />
              Lock Now
            </button>
          </div>
        </div>
        {children}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md py-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-blue-400">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{title}</h1>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {subtitle}
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
          {hasMasterSetup
            ? 'Enter your master password to derive your encryption key in memory. Your master password is never stored.'
            : 'Create a master password (min 8 characters). It encrypts both your Password Vault and Document Safe locally using AES-GCM and PBKDF2.'}
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Master Password
            </label>
            <input
              type="password"
              required
              minLength={hasMasterSetup ? 1 : 8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={hasMasterSetup ? 'Enter master password' : 'Minimum 8 characters'}
              autoComplete="current-password"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          {!hasMasterSetup && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Confirm Master Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter master password"
                autoComplete="new-password"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
          >
            {busy
              ? 'Deriving key (310,000 iterations)...'
              : hasMasterSetup
                ? 'Unlock Local Vault'
                : 'Initialize Encrypted Vault'}
          </button>
        </form>
      </div>
    </div>
  );
};
