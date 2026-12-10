import { useId, useMemo, useState } from "react";
import { useI18n } from "../../i18n/i18nContext.js";
import { citiesOf, isListedCity } from "../../config/cities.js";
import { COUNTRY_CODES, DEFAULT_COUNTRY, DIAL_CODE } from "../../lib/checkout.js";
import { field, fieldError, label } from "./ui.js";

// Un champ = une ligne du schéma `Address`. Défini au niveau du module : le composant n'est pas recréé
// à chaque frappe (le champ garderait sinon le focus moins d'une touche).
function Field({ id, name, value, type = "text", required = false, autoComplete, placeholder, wide = false, hint, error, disabled, onChange, t, prefix }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <label htmlFor={id} className={label}>
        {t(`checkout.addr.${name}`)}
        {required ? <span className="text-red-500"> *</span> : <span className="text-gray-400"> {t("auth.optional")}</span>}
      </label>
      <div className="flex">
        {prefix && (
          // Indicatif figé : il n'est pas saisissable et n'entre pas dans la valeur du champ.
          <span aria-hidden="true" className="flex shrink-0 items-center rounded-l-[8px] border border-r-0 border-gray-200 bg-gray-100 px-3 text-[14.5px] font-medium text-gray-700">
            {prefix}
          </span>
        )}
        <input
          id={id}
          type={type}
          value={value}
          onChange={(e) => onChange(name, prefix ? e.target.value.replace(/\D/g, "") : e.target.value)}
          disabled={disabled}
          required={required}
          autoComplete={autoComplete}
          inputMode={prefix ? "numeric" : undefined}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
          className={`${field} ${prefix ? "rounded-l-none" : ""} ${error ? fieldError : ""} disabled:cursor-not-allowed disabled:opacity-60`}
        />
      </div>
      {hint && !error && <p id={`${id}-hint`} className="mt-1 text-[12px] text-gray-500">{hint}</p>}
      {error && <p id={`${id}-err`} role="alert" className="mt-1 text-[12.5px] text-red-700">{t(error)}</p>}
    </div>
  );
}

// Champs d'une adresse (schéma `Address` du contrat). `errors` : { champ: clé de traduction }.
// `prefix` distingue livraison et facturation dans les identifiants et les erreurs.
const OTHER = "__autre__";

export default function AddressFields({ prefix, value, errors, onChange, disabled = false }) {
  const { t, lang } = useI18n();
  const base = useId();

  // Un seul pays servi pour l'instant (même règle qu'à la création de compte) ; le nom suit la langue du site.
  const countries = useMemo(() => {
    const names = new Intl.DisplayNames([lang], { type: "region" });
    return COUNTRY_CODES.map((code) => [code, names.of(code) ?? code]);
  }, [lang]);

  const err = (name) => errors[`${prefix}.${name}`];
  /** Props communes à chaque champ (identifiant unique, valeur, erreur traduite). */
  const common = (name) => ({ key: name, id: `${base}-${name}`, name, value: value[name], error: err(name), disabled, onChange, t });

  const cities = citiesOf(value.country || DEFAULT_COUNTRY);
  const cityId = `${base}-city`;
  // « Autre ville » : choisi dans la liste, ou déduit d'une valeur qui n'y figure pas (adresse enregistrée, retour en arrière).
  const [manualCity, setManualCity] = useState(false);
  const otherCity =
    cities.length > 0 && (manualCity || (value.city !== "" && !isListedCity(value.country || DEFAULT_COUNTRY, value.city)));

  const chooseCity = (choice) => {
    setManualCity(choice === OTHER);
    onChange("city", choice === OTHER ? "" : choice);
  };

  const countryId = `${base}-country`;
  const countryError = err("country");

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field {...common("contactName")} autoComplete="name" wide />
      <Field {...common("line1")} required autoComplete="address-line1" wide placeholder={t("checkout.addr.line1.ph")} />
      <Field {...common("line2")} autoComplete="address-line2" wide placeholder={t("checkout.addr.line2.ph")} />
      {cities.length > 0 ? (
        <div>
          <label htmlFor={cityId} className={label}>
            {t("checkout.addr.city")}<span className="text-red-500"> *</span>
          </label>
          <select
            id={cityId}
            value={otherCity ? OTHER : value.city}
            onChange={(e) => chooseCity(e.target.value)}
            disabled={disabled}
            aria-invalid={err("city") ? true : undefined}
            aria-describedby={err("city") ? `${cityId}-err` : undefined}
            className={`${field} ${err("city") ? fieldError : ""} disabled:cursor-not-allowed disabled:opacity-60`}
          >
            <option value="">{t("checkout.addr.city.choose")}</option>
            {cities.map((city) => <option key={city} value={city}>{city}</option>)}
            <option value={OTHER}>{t("checkout.addr.city.other")}</option>
          </select>
          {otherCity && (
            // Ville absente de la liste : saisie libre, pour ne jamais bloquer une commande.
            <input
              value={value.city}
              onChange={(e) => onChange("city", e.target.value)}
              disabled={disabled}
              autoComplete="address-level2"
              placeholder={t("checkout.addr.city.otherPh")}
              aria-label={t("checkout.addr.city.otherLabel")}
              className={`${field} mt-2 ${err("city") ? fieldError : ""}`}
            />
          )}
          {err("city") && <p id={`${cityId}-err`} role="alert" className="mt-1 text-[12.5px] text-red-700">{t(err("city"))}</p>}
        </div>
      ) : (
        <Field {...common("city")} required autoComplete="address-level2" />
      )}
      <Field {...common("region")} autoComplete="address-level1" />
      <Field {...common("postalCode")} autoComplete="postal-code" />

      <div>
        <label htmlFor={countryId} className={label}>
          {t("checkout.addr.country")}
          <span className="text-red-500"> *</span>
        </label>
        <select
          id={countryId}
          value={value.country || DEFAULT_COUNTRY}
          onChange={(e) => onChange("country", e.target.value)}
          disabled={disabled}
          aria-invalid={countryError ? true : undefined}
          className={`${field} ${countryError ? fieldError : ""} disabled:cursor-not-allowed disabled:opacity-60`}
        >
          {countries.map(([code, name]) => (
            <option key={code} value={code}>{name}</option>
          ))}
        </select>
        {countryError && <p role="alert" className="mt-1 text-[12.5px] text-red-700">{t(countryError)}</p>}
      </div>

      <Field {...common("phone")} type="tel" autoComplete="tel-national" prefix={DIAL_CODE} wide placeholder="0701234567" hint={t("auth.phoneHint")} />
    </div>
  );
}
