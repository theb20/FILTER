import { create } from "zustand";
import { request } from "../lib/api.js";

let refreshPromise = null;
let refreshGeneration = 0;

function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = request("/auth/refresh", { method: "POST" }).finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

// Session du client. `status` : "unknown" (avant la première vérification) | "anonymous" | "authenticated".
// Le jeton d'accès n'est conservé qu'en mémoire : un rechargement de page le récupère via le cookie de rafraîchissement.
export const useAuth = create((set, get) => ({
  status: "unknown",
  user: null,
  accessToken: null,

  /** Restaure la session au chargement (cookie de rafraîchissement) — silencieux si aucune session. */
  async init() {
    if (get().status !== "unknown") return;
    const r = await refreshSession();
    if (!r.ok) return set({ status: "anonymous", user: null, accessToken: null });
    refreshGeneration += 1;
    await get().loadMe(r.data.accessToken);
  },

  async loadMe(token) {
    const me = await request("/me", { token });
    if (!me.ok) return set({ status: "anonymous", user: null, accessToken: null });
    set({ status: "authenticated", user: me.data, accessToken: token });
  },

  /** @returns {Promise<{ok: true} | {ok: false, error: string, retryAfter?: number}>} */
  async login(email, password) {
    const r = await request("/auth/login", { method: "POST", body: { email, password } });
    if (!r.ok) return { ok: false, error: errorKey(r), retryAfter: r.retryAfter };
    set({ status: "authenticated", user: r.data.user, accessToken: r.data.tokens.accessToken });
    return { ok: true };
  },

  /** Inscription : réponse uniforme (202), que l'adresse existe déjà ou non. */
  async register(payload) {
    const r = await request("/auth/register", { method: "POST", body: payload });
    return r.ok ? { ok: true } : { ok: false, error: errorKey(r), retryAfter: r.retryAfter };
  },

  /** Connexion Google, étape 2 : le site reçoit un code à usage unique (60 s) et l'échange contre une session. */
  async exchangeOAuth(code) {
    const r = await request("/auth/oauth/exchange", { method: "POST", body: { code } });
    if (!r.ok) return { ok: false, error: errorKey(r) };
    set({ status: "authenticated", user: r.data.user, accessToken: r.data.tokens.accessToken });
    return { ok: true };
  },

  /** Remplace le compte affiché (après une modification du profil ou d'une image). */
  setUser(user) {
    set({ user });
  },

  /**
   * Appel authentifié : en cas de 401 (jeton d'accès expiré, durée de vie courte), renouvelle UNE fois la session via
   * le cookie de rafraîchissement puis rejoue la requête. Si le renouvellement échoue, la session est terminée.
   * @param {string} path @param {{method?: string, body?: any}} [opts]
   */
  async call(path, opts = {}) {
    const accessToken = get().accessToken;
    const generation = refreshGeneration;
    const r = await request(path, { ...opts, token: accessToken });
    if (r.status !== 401) return r;
    const latestToken = get().accessToken;
    if (latestToken !== accessToken) {
      if (latestToken && refreshGeneration !== generation) {
        return request(path, { ...opts, token: latestToken });
      }
      return r;
    }
    const ref = await refreshSession();
    if (!ref.ok) {
      if (ref.status === 401) set({ status: "anonymous", user: null, accessToken: null });
      return r;
    }
    set({ accessToken: ref.data.accessToken });
    refreshGeneration += 1;
    return request(path, { ...opts, token: ref.data.accessToken });
  },

  async logout() {
    await request("/auth/logout", { method: "POST" });
    set({ status: "anonymous", user: null, accessToken: null });
  },
}));

function errorKey(r) {
  if (r.status === 429) return "auth.err.throttle";
  if (r.status === 0 || r.status >= 500) return "auth.err.unavailable";
  if (r.code === "INVALID_CREDENTIALS") return "auth.err.invalid";
  if (r.fields?.some((f) => f.code === "PASSWORD_COMPROMISED")) return "auth.err.compromised";
  if (r.status === 422 || r.status === 400) return "auth.err.rejected";
  return "auth.err.generic";
}

/** Adresse de la page qui reçoit le retour de Google (doit figurer dans la liste blanche du serveur). */
export const oauthReturnUrl = () => `${window.location.origin}/oauth/callback`;

/**
 * Fournisseurs de connexion que CE déploiement sait réellement utiliser (contrat : GET /auth/oauth/providers).
 * Le site n'affiche un bouton que pour ceux-ci : plus besoin de sonder `/start`, qui tire un secret à chaque appel.
 * En cas de panne réseau on renvoie une liste vide : mieux vaut masquer le bouton que proposer un flux impossible.
 * @returns {Promise<string[]>}
 */
export async function fetchOAuthProviders() {
  const r = await request("/auth/oauth/providers");
  return r.ok && Array.isArray(r.data?.providers) ? r.data.providers : [];
}

/**
 * Connexion Google : on quitte le site vers Google, en UN SEUL appel.
 *
 * Chaque appel à `/start` tire un nouveau secret (state, vérificateur PKCE, nonce) et pose le cookie `ff_oauth` :
 * il n'en faut donc qu'un par clic. Comme le serveur répond 302 et que `fetch` ne peut pas lire l'en-tête `Location`
 * d'une réponse « opaque », la navigation doit partir du navigateur : on y va directement, sans rien sonder.
 * La disponibilité du fournisseur est connue d'avance par `fetchOAuthProviders` : le bouton n'existe pas sinon.
 */
export function startGoogle() {
  // Préfixe de l'API comme `request` : vide en dev (Vite relaie /v1), domaine de l'API en production (Firebase ne
  // sert que le site : un /v1 relatif y tomberait sur la page de l'application).
  const base = import.meta.env.VITE_API_URL ?? "";
  window.location.assign(`${base}/v1/auth/oauth/google/start?redirectUri=${encodeURIComponent(oauthReturnUrl())}`);
}
