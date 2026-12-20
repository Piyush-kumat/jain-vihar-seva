import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api/client';
import { snapshotKey } from '../api/keys';
import { credentialsSchema } from '../api/schemas';
import { useSession } from '../session';
import { Brand } from './Brand';
import { AlertIcon, LockIcon } from './icons';

type FieldErrors = Partial<Record<'mobile' | 'password', string>>;

function normalizeMobile(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 10);
}

export default function LoginView({ onPrefetchConsole }: { onPrefetchConsole?: () => void }) {
  const { start } = useSession();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ mobile: '', password: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [showPassword, setShowPassword] = useState(false);
  const mobileRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const prefetchedRef = useRef(false);

  const prefetchOnce = () => {
    if (prefetchedRef.current) return;
    prefetchedRef.current = true;
    onPrefetchConsole?.();
  };

  const mutation = useMutation({
    mutationFn: api.login,
    onSuccess: data => {
      const { token, ...snapshot } = data;
      queryClient.setQueryData(snapshotKey, snapshot);
      start(token, snapshot);
    },
  });

  const update = (field: 'mobile' | 'password', value: string) => {
    setForm(current => ({ ...current, [field]: value }));
    setErrors(current => ({ ...current, [field]: undefined }));
    if (mutation.isError) mutation.reset();
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    prefetchOnce();
    const result = credentialsSchema.safeParse(form);
    if (!result.success) {
      const next: FieldErrors = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0];
        if ((field === 'mobile' || field === 'password') && !next[field]) next[field] = issue.message;
      }
      setErrors(next);
      if (next.mobile) mobileRef.current?.focus();
      else if (next.password) passwordRef.current?.focus();
      return;
    }
    setErrors({});
    mutation.mutate(result.data);
  };

  const apiError = mutation.error instanceof ApiError
    ? mutation.error.message
    : mutation.error
      ? 'Could not sign in. Try again.'
      : null;

  return (
    <div className="flex min-h-[calc(100dvh-6px)] flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-5 sm:px-5">
        <Brand />
        <span className="shrink-0 rounded-full border border-line bg-white/70 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-brand-deep">
          Browser console
        </span>
      </header>

      <main id="main-content" className="flex flex-1 items-start justify-center px-4 pb-14 pt-4 sm:items-center sm:pb-20 sm:pt-0">
        <div className="w-full max-w-[420px]">
          <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-[0_30px_70px_-40px_rgba(31,31,31,0.55)]">
            <div className="h-1 bg-sunset" />
            <div className="p-5 sm:p-6">
              <p className="eyebrow">Admin sign in</p>
              <h1 className="mt-1.5 text-balance font-display text-[26px] leading-tight tracking-tight text-ink">
                Run the Vihar list from your browser.
              </h1>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">
                Use the same mobile number and password as the Vihar Hub app. Only a Super Admin can
                delete a Vihar.
              </p>

              <form onSubmit={submit} noValidate className="mt-5 space-y-3.5">
                <div>
                  <label htmlFor="mobile" className="field-label">
                    Mobile number
                  </label>
                  <div className="relative mt-1.5">
                    <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-[13px] font-semibold text-faint">
                      +91
                    </span>
                    <input
                      ref={mobileRef}
                      id="mobile"
                      name="mobile"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      maxLength={16}
                      value={form.mobile}
                      onFocus={prefetchOnce}
                      onChange={event => update('mobile', normalizeMobile(event.target.value))}
                      aria-invalid={Boolean(errors.mobile)}
                      aria-describedby={errors.mobile ? 'mobile-error' : undefined}
                      className="field-input min-h-11 pl-12 sm:min-h-10"
                      placeholder="98765 43210"
                    />
                  </div>
                  {errors.mobile && (
                    <p id="mobile-error" className="mt-1.5 text-[12px] font-medium text-red">
                      {errors.mobile}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="password" className="field-label">
                    Password
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      ref={passwordRef}
                      id="password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={form.password}
                      onFocus={prefetchOnce}
                      onChange={event => update('password', event.target.value)}
                      aria-invalid={Boolean(errors.password)}
                      aria-describedby={errors.password ? 'password-error' : undefined}
                      className="field-input min-h-11 pr-16 sm:min-h-10"
                      placeholder="Your password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(current => !current)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      className="btn-press absolute inset-y-0 right-1 my-auto inline-flex min-h-10 min-w-11 items-center justify-center rounded-lg px-2.5 text-[11px] font-bold uppercase tracking-wider text-brand-deep hover:bg-cream-deep sm:min-h-8"
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  {errors.password && (
                    <p id="password-error" className="mt-1.5 text-[12px] font-medium text-red">
                      {errors.password}
                    </p>
                  )}
                </div>

                {apiError && (
                  <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-bg px-3 py-2.5 text-[12.5px] font-medium leading-snug text-red">
                    <AlertIcon className="mt-px size-3.5 shrink-0" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{apiError}</span>
                  </p>
                )}

                <button
                  type="submit"
                  disabled={mutation.isPending}
                  onPointerEnter={prefetchOnce}
                  className="btn-press mt-1 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-deep px-4 py-2.5 text-sm font-semibold text-white shadow-[0_12px_26px_-14px_rgba(204,58,5,0.9)] hover:bg-ink disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {mutation.isPending ? 'Signing in…' : 'Sign in'}
                </button>
              </form>

              <div className="mt-5 flex items-start gap-2 rounded-xl bg-cream-light px-3 py-2.5 text-[11.5px] leading-relaxed text-muted">
                <LockIcon className="mt-0.5 size-3.5 shrink-0 text-brand-deep" />
                <p>
                  Your session token stays in this tab&apos;s memory only. Reloading or closing the tab
                  signs you out.
                </p>
              </div>
            </div>
          </div>

          <p className="mt-4 text-center text-[11px] text-faint">
            Same Vihar Hub API as the mobile app · no separate account
          </p>
        </div>
      </main>
    </div>
  );
}
