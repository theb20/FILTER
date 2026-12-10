import { Check } from "lucide-react";
import { useI18n } from "../../i18n/i18nContext.js";
import { STEPS } from "../../lib/checkout.js";

// Fil des étapes. Une étape n'est cliquable que si celles qui la précèdent sont complètes (`reachable`).
export default function CheckoutSteps({ current, reachable, done, onGo }) {
  const { t } = useI18n();
  const index = STEPS.indexOf(current);

  return (
    <nav aria-label={t("checkout.steps")} className="rounded-[6px] bg-white px-3 py-3 shadow-card sm:px-5">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-2 text-[13px]">
        {STEPS.map((step, i) => {
          const isCurrent = step === current;
          const complete = done(step);
          const open = reachable(step);
          return (
            <li key={step} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden="true" className="mr-1 h-px w-5 bg-gray-200 sm:w-8" />}
              <button
                type="button"
                onClick={() => open && onGo(step)}
                disabled={!open}
                aria-current={isCurrent ? "step" : undefined}
                className={`flex items-center gap-2 rounded-[6px] px-2 py-1 transition-colors ${
                  isCurrent ? "bg-gray-50 font-semibold text-night" : open ? "text-gray-600 hover:text-night" : "cursor-not-allowed text-gray-400"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] ${
                    complete && !isCurrent ? "bg-green-600 text-white" : isCurrent ? "bg-night text-white" : "bg-gray-100 text-gray-500"
                  }`}
                >
                  {complete && !isCurrent ? <Check size={13} /> : i + 1}
                </span>
                <span className={i === index ? "" : "hidden sm:inline"}>{t(`checkout.step.${step}`)}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
