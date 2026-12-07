import React, { useState, useEffect, useCallback } from 'react';
import {
  Lock,
  KeyRound,
  ShieldCheck,
  AlertCircle,
  Eye,
  EyeOff,
  CheckCircle2,
  Sun,
  Moon,
  Languages,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { setAuthToken } from '../utils/apiClient.ts';

interface AuthModalProps {
  isOpen?: boolean;
  setupRequired?: boolean;
  onClose?: () => void;
  onAuthenticated?: (username: string, token: string) => void;
  isPageBarrier?: boolean;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen = true,
  setupRequired: initialSetupRequired = false,
  onClose,
  onAuthenticated,
  isPageBarrier = false,
}) => {
  const { lang, toggleLang, theme, toggleTheme, dict, tr } = useApp();
  const [setupMode, setSetupMode] = useState(initialSetupRequired);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attemptsLeft, setAttemptsLeft] = useState<number | null>(null);
  const [lockoutSec, setLockoutSec] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    setSetupMode(initialSetupRequired);
  }, [initialSetupRequired]);

  useEffect(() => {
    if (lockoutSec <= 0) return;
    const timer = setInterval(() => {
      setLockoutSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSec]);

  const checkPasswordValid = useCallback((pw: string) => {
    return (
      pw.length >= 10 &&
      pw.length <= 128 &&
      /[a-z]/.test(pw) &&
      /[A-Z]/.test(pw) &&
      /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?~`]/.test(pw)
    );
  }, []);

  if (!isOpen) return null;

  const notifySuccess = (token: string, user: string) => {
    setAuthToken(token);
    if (typeof onAuthenticated === 'function') {
      onAuthenticated(user, token);
    }
    if (typeof onClose === 'function' && !isPageBarrier) {
      onClose();
    }
  };

  const handleInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setError(dict.auth.fillAllFields);
      return;
    }
    if (password !== confirmPassword) {
      setError(dict.auth.passwordsMismatch);
      return;
    }
    if (!checkPasswordValid(password)) {
      setError(dict.auth.passwordRulesHint);
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch('/api/vps/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.token) {
        notifySuccess(data.token, data.username || cleanUser);
      } else {
        setError(data.error || dict.auth.networkError);
      }
    } catch {
      setError(dict.auth.networkError);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutSec > 0) return;

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setError(dict.auth.fillAllFields);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      // Step 1: Request single-use IP-bound challenge nonce
      const chRes = await fetch('/api/vps/auth/challenge');
      const chData = await chRes.json();

      if (chRes.status === 429) {
        setLockoutSec(Number(chData.retryAfterSec) || 60);
        setError(chData.error || dict.auth.lockoutWarning);
        return;
      }

      if (!chRes.ok || !chData.challengeId || !chData.nonce) {
        setError(chData.error || dict.auth.networkError);
        return;
      }

      // Step 2: Submit credentials bound to fresh challenge
      const res = await fetch('/api/vps/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cleanUser,
          password,
          challengeId: chData.challengeId,
          nonce: chData.nonce,
        }),
      });
      const data = await res.json();

      if (res.ok && data.success && data.token) {
        setAttemptsLeft(null);
        notifySuccess(data.token, data.username || cleanUser);
      } else if (data.setupRequired) {
        setSetupMode(true);
        setError(null);
      } else if (res.status === 429) {
        setLockoutSec(Number(data.retryAfterSec) || 900);
        setAttemptsLeft(0);
        setError(data.error || dict.auth.lockoutWarning);
      } else {
        if (typeof data.attemptsRemaining === 'number') {
          setAttemptsLeft(data.attemptsRemaining);
        }
        setError(data.error || tr('Неверный логин или пароль', 'Invalid username or password'));
      }
    } catch {
      setError(dict.auth.networkError);
    } finally {
      setIsLoading(false);
    }
  };

  const pwStrengthOk = checkPasswordValid(password);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-50 dark:bg-[#0B0F17] p-4 transition-colors">
      {/* Top-right compact theme & language controls */}
      <div className="fixed top-4 right-4 flex items-center gap-2">
        <button
          type="button"
          onClick={toggleLang}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <Languages className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <span>{lang === 'ru' ? 'RU' : 'EN'}</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle theme"
          className="p-2 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-amber-400" />}
        </button>
      </div>

      {/* Main Card */}
      <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-6 pt-6 pb-5 border-b border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200/70 dark:border-blue-500/20 flex items-center justify-center text-blue-600 dark:text-blue-400">
              {setupMode ? <UserPlus className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                {dict.brand.name}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {dict.brand.subtitle}
              </p>
            </div>
          </div>

          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            {setupMode ? dict.auth.titleSetup : dict.auth.titleSignIn}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
            {setupMode ? dict.auth.subtitleSetup : dict.auth.subtitleSignIn}
          </p>
        </div>

        <div className="p-6 space-y-4">
          {lockoutSec > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">{dict.auth.lockoutWarning}</p>
                <p className="mt-1 tabular-nums font-mono">
                  {dict.auth.retryIn} {lockoutSec} {dict.auth.sec}
                </p>
              </div>
            </div>
          )}

          {error && lockoutSec <= 0 && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p>{error}</p>
                {attemptsLeft !== null && attemptsLeft > 0 && (
                  <p className="text-[11px] opacity-85">
                    {dict.auth.attemptsLeft} <span className="font-semibold tabular-nums">{attemptsLeft}</span>
                  </p>
                )}
              </div>
            </div>
          )}

          <form onSubmit={setupMode ? handleInitialSetup : handlePasswordLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {dict.auth.usernameLabel}
              </label>
              <input
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={lockoutSec > 0 || isLoading}
                className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-mono"
                placeholder={dict.auth.usernamePlaceholder}
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {dict.auth.passwordLabel}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={setupMode ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={lockoutSec > 0 || isLoading}
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-mono"
                  placeholder="••••••••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {setupMode && (
                <p className={`mt-1.5 text-[11px] flex items-center gap-1.5 ${pwStrengthOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                  {pwStrengthOk && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                  <span>{dict.auth.passwordRulesHint}</span>
                </p>
              )}
            </div>

            {setupMode && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {dict.auth.confirmPasswordLabel}
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={isLoading}
                  className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-mono"
                  placeholder="••••••••••••"
                  required
                />
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading || lockoutSec > 0}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
            >
              {setupMode ? <UserPlus className="w-4 h-4" /> : <KeyRound className="w-4 h-4" />}
              <span>
                {isLoading
                  ? setupMode
                    ? dict.auth.creatingAdmin
                    : dict.auth.authenticating
                  : setupMode
                  ? dict.auth.createAdminButton
                  : dict.auth.signInButton}
              </span>
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>{dict.auth.securityNote}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
