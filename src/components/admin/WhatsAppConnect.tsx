"use client";

import { CheckCircle2, LoaderCircle, MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  connectWhatsAppAction,
  disconnectWhatsAppAction,
  submitTemplatesAction,
} from "@/app/[locale]/admin/(protected)/whatsapp-actions";
import { buttonClasses } from "@/components/ui/button-styles";

type FB = {
  init(o: { appId: string; autoLogAppEvents: boolean; xfbml: boolean; version: string }): void;
  login(cb: (r: { authResponse?: { code?: string } | null }) => void, o: Record<string, unknown>): void;
};
declare global {
  interface Window {
    FB?: FB;
    fbAsyncInit?: () => void;
  }
}

function loadFacebookSdk(appId: string, version: string): Promise<FB> {
  return new Promise((resolve, reject) => {
    if (window.FB) return resolve(window.FB);
    window.fbAsyncInit = () => {
      window.FB!.init({ appId, autoLogAppEvents: true, xfbml: false, version });
      resolve(window.FB!);
    };
    const s = document.createElement("script");
    s.src = "https://connect.facebook.net/en_US/sdk.js";
    s.async = true;
    s.defer = true;
    s.crossOrigin = "anonymous";
    s.onerror = () => reject(new Error("sdk"));
    document.body.appendChild(s);
  });
}

export type WhatsAppPanelProps = {
  isAdmin: boolean;
  signup: { appId: string; configId: string; graphVersion: string } | null;
  connection: {
    displayPhone: string | null;
    verifiedName: string | null;
    wabaId: string;
    onboardingType: "business_app" | "cloud_api";
  } | null;
  envOnly: boolean;
  templates: { name: string; language: string; status: string }[] | null;
  templatesError: string | null;
  templateCount: number;
};

const statusTone = (s: string) =>
  s === "APPROVED"
    ? "text-green-700"
    : s === "REJECTED" || s === "DISABLED"
      ? "text-danger"
      : "text-marigold-600";

/**
 * Connects Sarita's WhatsApp Business number through the Codeskate Meta app (Embedded Signup),
 * then submits the message templates to Meta. Same flow as the DSP Neuro Center portal.
 */
export function WhatsAppConnect(p: WhatsAppPanelProps) {
  const t = useTranslations("ops.settings.whatsapp");
  const router = useRouter();
  const [coexist, setCoexist] = useState(true);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState<null | "connect" | "templates" | "disconnect">(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [results, setResults] = useState<
    { name: string; language: string; ok: boolean; detail: string }[] | null
  >(null);
  const [, startTransition] = useTransition();
  const session = useRef<{ waba_id?: string; phone_number_id?: string } | null>(null);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!/(^|\.)facebook\.com$/.test(new URL(e.origin).hostname)) return;
      try {
        const data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        if (data?.type === "WA_EMBEDDED_SIGNUP" && data.data?.waba_id) session.current = data.data;
      } catch {
        // Other Facebook SDK messages are not JSON; ignore them.
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const done = (tone: "ok" | "error", text: string) => {
    setMessage({ tone, text });
    setBusy(null);
    startTransition(() => router.refresh());
  };

  async function connect() {
    if (!p.signup) return;
    if (!coexist && !/^\d{6}$/.test(pin)) return setMessage({ tone: "error", text: t("pinNeeded") });
    setBusy("connect");
    setMessage(null);
    session.current = null;
    let fb: FB;
    try {
      fb = await loadFacebookSdk(p.signup.appId, p.signup.graphVersion);
    } catch {
      return done("error", t("sdkFailed"));
    }
    fb.login(
      (response) => {
        const code = response?.authResponse?.code;
        // The session-info message can arrive a moment after the login callback.
        setTimeout(async () => {
          const info = session.current;
          if (!code || !info?.waba_id) return done("error", t("notCompleted"));
          const r = await connectWhatsAppAction({
            code,
            wabaId: info.waba_id,
            phoneNumberId: info.phone_number_id,
            onboardingType: coexist ? "business_app" : "cloud_api",
            pin: coexist ? undefined : pin,
          });
          done(r.ok ? "ok" : "error", r.ok ? t("connectedToast", { phone: r.displayPhone }) : r.error);
        }, 600);
      },
      {
        config_id: p.signup.configId,
        response_type: "code",
        override_default_response_type: true,
        extras: {
          setup: {},
          featureType: coexist ? "whatsapp_business_app_onboarding" : "",
          sessionInfoVersion: "3",
        },
      },
    );
  }

  async function pushTemplates() {
    setBusy("templates");
    setMessage(null);
    const r = await submitTemplatesAction();
    if (!r.ok) return done("error", r.error);
    setResults(r.results);
    const failed = r.results.filter((x) => !x.ok).length;
    done(failed ? "error" : "ok", failed ? t("templatesSomeFailed", { failed }) : t("templatesSent"));
  }

  async function disconnect() {
    if (!confirm(t("disconnectConfirm"))) return;
    setBusy("disconnect");
    const r = await disconnectWhatsAppAction();
    done(r.ok ? "ok" : "error", r.ok ? t("disconnected") : r.error);
  }

  const connected = p.connection || p.envOnly;
  const approved = p.templates?.filter((x) => x.status === "APPROVED").length ?? 0;

  return (
    <div>
      {message && (
        <p
          role="status"
          className={`mb-3 rounded-xl px-3 py-2 text-sm font-medium ${message.tone === "ok" ? "bg-green-50 text-green-700" : "bg-red-50 text-danger"}`}
        >
          {message.text}
        </p>
      )}

      {connected ? (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 size-6 text-green-600" aria-hidden="true" />
            <div>
              <p className="font-semibold">
                {p.connection
                  ? t("connectedAs", { name: p.connection.verifiedName ?? "WhatsApp" })
                  : t("connectedEnv")}
              </p>
              {p.connection && (
                <>
                  <p className="font-mono text-sm text-muted">{p.connection.displayPhone}</p>
                  <p className="text-xs text-muted">
                    WABA {p.connection.wabaId} ·{" "}
                    {p.connection.onboardingType === "business_app" ? t("sharedWithApp") : t("cloudOnly")}
                  </p>
                </>
              )}
            </div>
          </div>
          {p.isAdmin && p.connection && (
            <button
              type="button"
              onClick={disconnect}
              disabled={busy !== null}
              className={buttonClasses({ variant: "ghost", size: "md" })}
            >
              {t("disconnect")}
            </button>
          )}
        </div>
      ) : (
        <div>
          <div className="flex items-start gap-3">
            <MessageCircle className="mt-0.5 size-6 text-green-600" aria-hidden="true" />
            <div>
              <p className="font-semibold">{t("connectTitle")}</p>
              <p className="text-sm text-muted">{t("connectBody")}</p>
            </div>
          </div>
          {!p.signup ? (
            <p className="mt-3 rounded-xl bg-marigold-50 px-3 py-2 text-sm text-marigold-600 ring-1 ring-marigold-100">
              {t("serverMissing")}
            </p>
          ) : !p.isAdmin ? (
            <p className="mt-3 text-sm text-muted">{t("adminOnly")}</p>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="grid gap-2 sm:grid-cols-2">
                {([true, false] as const).map((c) => (
                  <button
                    key={String(c)}
                    type="button"
                    aria-pressed={coexist === c}
                    onClick={() => setCoexist(c)}
                    className={`rounded-xl p-3 text-left ring-1 transition ${coexist === c ? "bg-navy text-white ring-navy" : "ring-line hover:ring-navy/40"}`}
                  >
                    <p className="font-semibold">{c ? t("optionExisting") : t("optionNew")}</p>
                    <p className={`mt-0.5 text-sm ${coexist === c ? "text-white/70" : "text-muted"}`}>
                      {c ? t("optionExistingHint") : t("optionNewHint")}
                    </p>
                  </button>
                ))}
              </div>
              {!coexist && (
                <label className="block text-sm">
                  <span className="font-medium">{t("pinLabel")}</span>
                  <span className="block text-xs text-muted">{t("pinHint")}</span>
                  <input
                    inputMode="numeric"
                    maxLength={6}
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                    className="mt-1 h-10 w-36 rounded-xl border border-line bg-white px-3 font-mono"
                  />
                </label>
              )}
              <button
                type="button"
                onClick={connect}
                disabled={busy !== null}
                className={buttonClasses({ variant: "primary", size: "md" })}
              >
                {busy === "connect" && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
                {busy === "connect" ? t("connecting") : t("connect")}
              </button>
            </div>
          )}
        </div>
      )}

      {connected && (
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold">{t("templatesTitle")}</p>
              <p className="text-sm text-muted">{t("templatesBody", { approved, total: p.templateCount })}</p>
            </div>
            {p.isAdmin && (
              <button
                type="button"
                onClick={pushTemplates}
                disabled={busy !== null}
                className={buttonClasses({ variant: "secondary", size: "md" })}
              >
                {busy === "templates" && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
                {t("submitTemplates")}
              </button>
            )}
          </div>
          {p.templatesError && <p className="mt-2 text-sm text-danger">{p.templatesError}</p>}
          {results && results.some((r) => !r.ok) && (
            <ul className="mt-2 space-y-1 text-xs text-danger">
              {results
                .filter((r) => !r.ok)
                .map((r) => (
                  <li key={`${r.name}:${r.language}`}>
                    <span className="font-mono">
                      {r.name} ({r.language})
                    </span>
                    : {r.detail}
                  </li>
                ))}
            </ul>
          )}
          {p.templates && p.templates.length > 0 && (
            <ul className="mt-2 max-h-64 divide-y divide-line overflow-y-auto text-sm">
              {p.templates.map((x) => (
                <li key={`${x.name}:${x.language}`} className="flex justify-between gap-2 py-1.5">
                  <span className="font-mono text-xs">
                    {x.name} · {x.language}
                  </span>
                  <span className={`text-xs font-semibold ${statusTone(x.status)}`}>{x.status}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
