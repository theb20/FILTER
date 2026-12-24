import { Building2 } from "lucide-react";

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen bg-page lg:grid-cols-[minmax(0,1.1fr)_minmax(380px,0.9fr)]">
      <section className="hidden flex-col justify-between border-r border-line bg-white p-10 text-night lg:flex xl:p-14">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-md bg-blue-50 text-blue-700"><Building2 className="h-5 w-5" aria-hidden /></span>
          <span className="text-base font-semibold tracking-tight">Expertises Services Holding</span>
        </div>
        <div>
          <p className="max-w-xl text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">
            Pilotez le catalogue,
            <br />
            les commandes et les clients.
          </p>
          <p className="mt-4 max-w-md text-sm leading-6 text-slate">Espace réservé au personnel. Accès protégé par une double authentification.</p>
        </div>
        <p className="text-xs text-slate">Holding Ledan &amp; Associé · Abidjan</p>
      </section>
      <section className="flex items-center justify-center p-5 sm:p-8 lg:bg-page">
        <div className="w-full max-w-sm rounded-lg border border-line bg-white p-6 shadow-card sm:p-8">{children}</div>
      </section>
    </main>
  );
}

export const inputClass =
  "mt-1.5 w-full rounded-md border border-line bg-white px-3 py-2.5 text-night placeholder:text-slate/50 transition-colors focus:border-action focus:outline-none focus:ring-2 focus:ring-action/15";
export const buttonClass =
  "w-full rounded-md bg-action px-4 py-3 font-semibold text-white transition-colors hover:bg-action-dark disabled:cursor-not-allowed disabled:opacity-60";
