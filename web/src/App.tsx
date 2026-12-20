import { lazy, Suspense } from 'react';
import { Toaster } from 'sonner';
import { Brand } from './components/Brand';
import LoginView from './components/LoginView';
import { useSession } from './session';

const loadConsole = () => import('./components/Console');
const Console = lazy(loadConsole);

function ConsoleFallback() {
  return (
    <div className="min-h-[calc(100dvh-6px)]" aria-busy="true">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-cream-light/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-5">
          <Brand />
          <div className="flex items-center gap-2 sm:gap-3" aria-hidden="true">
            <div className="skeleton hidden h-8 w-28 rounded-lg sm:block" />
            <div className="skeleton size-9 rounded-full" />
            <div className="skeleton h-9 w-20 rounded-lg" />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-14 pt-6 sm:px-5 sm:pt-7" aria-hidden="true">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="skeleton h-3 w-28 rounded" />
            <div className="skeleton mt-2 h-8 w-28 rounded-lg" />
            <div className="skeleton mt-2 h-3.5 w-64 max-w-full rounded" />
          </div>
          <div className="skeleton h-9 w-24 rounded-xl" />
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map(index => (
            <div key={index} className="rounded-2xl border border-line bg-white p-3.5 sm:p-4">
              <div className="skeleton h-3 w-20 rounded" />
              <div className="skeleton mt-2.5 h-[26px] w-14 rounded-md" />
              <div className="skeleton mt-2 h-3 w-28 rounded" />
            </div>
          ))}
        </div>
        <section className="mt-5 overflow-hidden rounded-2xl border border-line bg-white shadow-[0_24px_60px_-46px_rgba(31,31,31,0.6)]">
          <div className="border-b border-line/70 px-4 py-3.5 sm:px-5">
            <div className="skeleton h-5 w-36 rounded" />
          </div>
          <div className="divide-y divide-line/50">
            {[0, 1, 2, 3].map(index => (
              <div key={index} className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="skeleton h-4 w-44 max-w-[70%] rounded" />
                  <div className="skeleton h-3 w-32 max-w-[55%] rounded" />
                </div>
                <div className="skeleton hidden h-6 w-20 rounded-full sm:block" />
                <div className="skeleton h-9 w-11 rounded-lg sm:h-8 sm:w-20" />
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

export default function App() {
  const { session } = useSession();

  return (
    <>
      <div className="min-h-dvh">
        <div className="h-1.5 bg-sunset" />
        {session ? (
          <Suspense fallback={<ConsoleFallback />}>
            <Console session={session} />
          </Suspense>
        ) : (
          <LoginView onPrefetchConsole={() => void loadConsole()} />
        )}
      </div>
      <Toaster position="bottom-right" richColors offset={24} mobileOffset={16} />
    </>
  );
}
