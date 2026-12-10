
import { Link } from "react-router-dom";

export default function Logo({
  to = "/",
  className = "",
  compact = false,
  tone = "light",
}) {
  const onDark = tone === "light";

  return (
    <Link
      to={to}
      aria-label="Expertises Services, accueil"
      className={`logo-brand group flex items-center gap-2 leading-none select-none ${className}`}
    >
      <span className="logo-symbol">
        <img
          src="/img/logo/lt.png"
          alt=""
          width="60"
          height="60"
          className="logo-image"
        />
        <span className="logo-shine" aria-hidden="true" />
      </span>

      {!compact && (
        <>
          <span
            aria-hidden="true"
            className={`hidden h-8 w-px sm:block ${
              onDark ? "bg-white/20" : "bg-night/15"
            }`}
          />

          <span className="logo-typography">
            <span
              className={`logo-title ${
                onDark ? "text-black" : "text-night"
              }`}
            >
              Expertises
            </span>

            <span
              className={`logo-subtitle ${
                onDark ? "text-action" : "text-link"
              }`}
            >
              Services
            </span>
          </span>
        </>
      )}
    </Link>
  );
}
