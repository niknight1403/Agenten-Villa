import "../orbit-secondary.css";
import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { APP_BUILD, APP_VERSION, COOKIE_NAME } from "@shared/const";
import { fetchWithResilience } from "@/lib/cold-start";

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="google-mark">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.39-4.55H24v9.02h12.88c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6C44.36 38.09 46.98 31.85 46.98 24.55Z" />
      <path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.2A23.9 23.9 0 0 0 0 24c0 3.87.93 7.52 2.57 10.78l7.96-6.19Z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.8l-7.73-6c-2.14 1.44-4.88 2.3-8.17 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
    </svg>
  );
}

const errorMessages: Record<string, string> = {
  access_denied: "Anmeldung abgebrochen.",
  token_exchange_failed: "Die Anmeldung bei Google ist fehlgeschlagen. Bitte erneut versuchen.",
  userinfo_failed: "Das Nutzerprofil konnte nicht geladen werden. Bitte erneut versuchen.",
  server_error: "Ein Serverfehler ist aufgetreten. Bitte später erneut versuchen.",
  native_failed: "Die Anmeldung ist fehlgeschlagen. Bitte erneut versuchen.",
  native_config: "Die Google-Anmeldung ist für diese App-Version noch nicht freigeschaltet. Bitte den Support kontaktieren.",
};

/**
 * Single sign-in screen. The account system is Google OAuth 2.0 (see
 * server/_core/googleAuth.ts) — no separate register/reset screens, since
 * there is no password to create or reset. Old /register and
 * /forgot-password links land here too.
 *
 * Web: classic redirect flow (/api/auth/google/start).
 * Native (Capacitor/Android): Google blocks OAuth inside embedded WebViews —
 * instead the @codetrix-studio/capacitor-google-auth plugin uses Google Play
 * Services to obtain an ID token, which we send to /api/auth/google/native.
 * The returned session token is stored in sessionStorage in the format the
 * trpc client already forwards as a Bearer fallback (see client/src/main.tsx),
 * so the session survives even if the WebView drops cross-site cookies.
 */
export default function Auth() {
  const [pending, setPending] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(
    () => new URLSearchParams(window.location.search).get("error")
  );
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const isNative = Capacitor.isNativePlatform();
  const apiBase = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");

  useEffect(() => {
    if (window.location.pathname !== "/login") {
      window.history.replaceState(null, "", "/login" + window.location.search);
    }
  }, []);

  async function nativeSignIn() {
    setPending(true);
    try {
      const { GoogleAuth } = await import("@codetrix-studio/capacitor-google-auth");
      // Der TS-Typ InitOptions.scopes ist string[], GoogleAuth.java liest den
      // Wert aber mit getString("scopes"). Ein Array fuehrt dort zu einer
      // JSONException, der Default "" greift, und daraus entsteht
      // scopeArray = [""]; new Scope("") wirft in Google Play Services
      // IllegalArgumentException, was Capacitor als RuntimeException
      // weiterreicht und den Prozess beendet. Daher der Cast auf string[].
      const scopes = "profile,email" as unknown as string[];
      await GoogleAuth.initialize({
        scopes,
        grantOfflineAccess: false,
      });
      const result = await GoogleAuth.signIn();
      const idToken = result.authentication?.idToken;
      if (!idToken) throw new Error("missing id token");

      // Cold-Start-Resilienz: Der Google-Account-Picker ist durchlaufen,
      // jetzt kann noch der schlafende Render-Server das Login bremsen —
      // 30-60 s Aufwachzeit. Der resiliente Fetch wiederholt transiente
      // Fehler automatisch (2x), bevor er aufgibt.
      const res = await fetchWithResilience(
        `${apiBase}/api/auth/google/native`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken }),
        },
        { retries: 2 },
      );
      if (!res.ok) throw new Error(`native login failed (${res.status})`);
      const data = (await res.json()) as { sessionToken?: string };

      if (data.sessionToken) {
        try {
          sessionStorage.setItem("manus-cookie", `${COOKIE_NAME}=${data.sessionToken}`);
        } catch {
          // sessionStorage nicht verfuegbar — Cookie-Flow greift dann.
        }
      }
      window.location.assign("/");
    } catch (err) {
      console.error("[NativeLogin] failed", err);
      // ApiException-Code 10 = DEVELOPER_ERROR: der SHA-1-Fingerprint der
      // signierenden APK fehlt als Android-Client im Google-Cloud-Projekt.
      const code = (err as { code?: string })?.code;
      setErrorDetail(String(code ?? (err as Error)?.message ?? "unbekannter Fehler"));
      setErrorCode(code === "10" ? "native_config" : "native_failed");
    } finally {
      setPending(false);
    }
  }

  const errorMessage = errorCode
    ? errorMessages[errorCode] ?? "Anmeldung fehlgeschlagen. Bitte erneut versuchen."
    : null;

  return (
    <main className="auth-shell">
      <section className="auth-stack" aria-labelledby="auth-title">
        <header className="auth-heading">
          <img className="brand-icon orbit-app-mark" src="/icons/orbit-skyline.png" width={80} height={80} alt="" />
          <h1 id="auth-title">Willkommen zurück</h1>
          <p>Melde dich mit deinem Google-Konto an</p>
        </header>

        <div className="auth-card">
          {isNative ? (
            <button
              type="button"
              className="google-button"
              onClick={nativeSignIn}
              disabled={pending}
            >
              <GoogleMark />
              <span>{pending ? "Server wird erreicht … (erster Start kann ~1 Minute dauern)" : "Mit Google anmelden"}</span>
            </button>
          ) : (
            <a className="google-button" href="/api/auth/google/start">
              <GoogleMark />
              <span>Mit Google anmelden</span>
            </a>
          )}
          {errorMessage && (
            <p className="form-notice info" role="status">{errorMessage}</p>
          )}
          {errorCode === "native_failed" && errorDetail && (
            <p className="form-notice" role="status">Details: {errorDetail}</p>
          )}
        </div>
        <a href="/demo" className="orbit-auth-demo mt-4 inline-block text-sm underline">Projekt-Demo anfragen</a>
      </section>
      <p className="auth-version">App-Version {APP_VERSION} (Build {APP_BUILD})</p>
      <span className="sr-only">Agenten-Villa Pro</span>
    </main>
  );
}
