import React, { useState, useEffect } from 'react';
import {
  Wallet,
  Lock,
  Mail,
  User as UserIcon,
  ArrowRight,
  ArrowLeft,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { isFirebaseActive, firebaseAuth } from '../lib/firebase';
import { sendPasswordResetEmail } from 'firebase/auth';

export const AuthModal: React.FC = () => {
  const { login, register, quickDemoLogin } = useAuth();

  const [mode, setMode] = useState<'login' | 'register' | 'forgot_password'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const handlePopState = () => {
      if (mode === 'forgot_password') {
        setMode('login');
        setError('');
        setSuccessMsg('');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [mode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (mode === 'forgot_password') {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        setError('Please enter a valid email address.');
        return;
      }
      setIsSubmitting(true);
      try {
        let resetSent = false;
        if (isFirebaseActive() && firebaseAuth) {
          try {
            await sendPasswordResetEmail(firebaseAuth, cleanEmail);
            resetSent = true;
          } catch (fbErr: any) {
            console.warn('Firebase password reset failed or user not in Firebase auth, trying server API:', fbErr);
          }
        }

        if (!resetSent) {
          try {
            await api.forgotPassword(cleanEmail);
            resetSent = true;
          } catch (apiErr: any) {
            console.warn('Server password reset API failed:', apiErr);
          }
        }

        setSuccessMsg(
          `Password reset instructions have been sent to ${cleanEmail}. Please check your inbox or spam folder.`
        );
      } catch (err: any) {
        setError(
          err?.message || 'Failed to send password reset email. Please ensure the email address is registered.'
        );
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!email || !password) {
      setError('Please enter both your email address and password.');
      return;
    }

    if (mode === 'register' && !name.trim()) {
      setError('Please enter your full name.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else {
        await register(email.trim(), password, name.trim());
      }
    } catch (err: any) {
      const msg = err?.message || '';
      if (
        msg.includes('Invalid email or password') ||
        msg.includes('not found') ||
        msg.includes('Authentication failed') ||
        msg.includes('invalid-credential') ||
        msg.includes('wrong-password') ||
        msg.includes('user-not-found')
      ) {
        setError(
          'Invalid email or password. Please check your credentials or register a new account.'
        );
      } else if (msg.includes('email-already-in-use')) {
        setError('This email is already registered. Please sign in instead.');
      } else if (msg.includes('weak-password')) {
        setError('Password is too short. Please use at least 6 characters.');
      } else {
        setError(msg || 'Authentication failed. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickDemo = async () => {
    setError('');
    setSuccessMsg('');
    setIsSubmitting(true);
    try {
      await quickDemoLogin();
    } catch (err: any) {
      setError(err?.message || 'Failed to start demo session.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const switchMode = (targetMode: 'login' | 'register' | 'forgot_password') => {
    if (targetMode === 'forgot_password') {
      window.history.pushState({ authView: 'forgot_password' }, '');
    }
    setMode(targetMode);
    setError('');
    setSuccessMsg('');
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 bg-paper text-ink relative overflow-hidden transition-colors duration-200">
      <div className="w-full max-w-[420px] bg-sheet border border-rule rounded-panel overflow-hidden z-10 animate-in fade-in zoom-in-95 duration-200 shadow-lg">
        {/* Top Brand Header */}
        <div className="px-6 pt-8 pb-6 text-center">
          <div className="inline-flex w-12 h-12 rounded-panel bg-accent/10 border border-accent/30 items-center justify-center mb-4">
            {mode === 'forgot_password' ? (
              <KeyRound className="w-6 h-6 text-ink stroke-[2.2]" />
            ) : (
              <Wallet className="w-6 h-6 text-ink stroke-[2.2]" />
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold text-ink">
            {mode === 'login'
              ? 'Welcome back'
              : mode === 'register'
              ? 'Create your account'
              : 'Reset your password'}
          </h1>
          <p className="text-xs sm:text-sm text-ink-soft mt-1.5 leading-relaxed">
            {mode === 'login'
              ? 'Sign in to manage your portfolio, cash flow, and budgets.'
              : mode === 'register'
              ? 'Get started with unified personal finance and investment tracking.'
              : 'Enter your registered email address and we will send you a password reset link.'}
          </p>
        </div>

        {/* Main Form Body */}
        <div className="px-6 pb-7">
          {/* Segmented Mode Switcher (Only for Login / Register) */}
          {mode !== 'forgot_password' && (
            <div className="grid grid-cols-2 p-1 bg-ink/[0.04] rounded-panel border border-rule text-xs font-semibold mb-6">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`py-2 rounded-control transition-all cursor-pointer ${
                  mode === 'login'
                    ? 'bg-sheet text-ink font-semibold'
                    : 'text-ink-soft hover:text-ink '
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`py-2 rounded-control transition-all cursor-pointer ${
                  mode === 'register'
                    ? 'bg-sheet text-ink font-semibold'
                    : 'text-ink-soft hover:text-ink '
                }`}
              >
                Register
              </button>
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="flex items-start gap-2.5 p-3.5 mb-5 rounded-panel bg-expense/10 border border-rule text-expense text-xs leading-relaxed animate-in fade-in duration-150">
              <AlertCircle className="w-4 h-4 shrink-0 text-expense mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Success Banner */}
          {successMsg && (
            <div className="flex items-start gap-2.5 p-3.5 mb-5 rounded-panel bg-income/10 border border-rule text-income text-xs leading-relaxed animate-in fade-in duration-150">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-income mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-ink-soft absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Alex Morgan"
                    autoComplete="name"
                    className="w-full bg-ink/[0.04] border border-rule focus:bg-sheet focus:border-accent focus:ring-2 focus:ring-accent rounded-panel pl-10 pr-3.5 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:outline-none transition-all"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-ink mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-ink-soft absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  autoComplete="email"
                  autoFocus={mode === 'forgot_password'}
                  className="w-full bg-ink/[0.04] border border-rule focus:bg-sheet focus:border-accent focus:ring-2 focus:ring-accent rounded-panel pl-10 pr-3.5 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:outline-none transition-all"
                  required
                />
              </div>
            </div>

            {mode !== 'forgot_password' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-ink">
                    Password
                  </label>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-ink-soft absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    className="w-full bg-ink/[0.04] border border-rule focus:bg-sheet focus:border-accent focus:ring-2 focus:ring-accent rounded-panel pl-10 pr-10 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:outline-none transition-all"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    tabIndex={-1}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-control text-ink-soft hover:text-ink-soft transition-colors cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-panel font-semibold text-sm bg-accent hover:opacity-90 active:bg-accent text-on-accent transition-all cursor-pointer disabled:opacity-60 mt-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {mode === 'forgot_password' ? 'Sending Reset Link...' : 'Authenticating...'}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {mode === 'login'
                      ? 'Sign In'
                      : mode === 'register'
                      ? 'Create Account'
                      : 'Send Reset Link'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Bottom Footer Links */}
          {mode === 'forgot_password' ? (
            <div className="mt-6 pt-5 border-t border-rule text-center">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-ink-soft hover:text-ink transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Sign In</span>
              </button>
            </div>
          ) : (
            <div className="mt-6 pt-5 border-t border-rule text-center space-y-2.5">
              {mode === 'login' && (
                <div>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot_password')}
                    className="text-xs font-semibold text-ink hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
              )}

              <p className="text-xs text-ink-soft">
                {mode === 'login' ? "Don't have an account?" : 'Already have an account?'}{' '}
                <button
                  type="button"
                  onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
                  className="font-semibold text-ink hover:underline cursor-pointer ml-1"
                >
                  {mode === 'login' ? 'Create one' : 'Sign in'}
                </button>
              </p>

              <div className="flex items-center justify-center gap-1.5 text-xs text-ink-soft">
                <span>Just exploring?</span>
                <button
                  type="button"
                  onClick={handleQuickDemo}
                  disabled={isSubmitting}
                  className="font-medium text-ink-soft hover:text-ink underline underline-offset-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Try Demo Account
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
