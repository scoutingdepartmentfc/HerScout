"use client";

import React, { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { LoginBackground } from "@/components/login/ScoutingBackground";

export default function AuthCallbackPage() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        if (!url || !anon) throw new Error("Supabase is not configured");

        const search = new URLSearchParams(window.location.search);
        const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
        const errDesc = hash.get("error_description") || search.get("error_description");
        if (errDesc) throw new Error(errDesc);

        const type = hash.get("type") || search.get("type") || "";
        const next = search.get("next") || "/hub";
        let accessToken = hash.get("access_token") || "";

        if (!accessToken) {
          const client = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
          const tokenHash = search.get("token_hash");
          const code = search.get("code");
          if (tokenHash && type) {
            const { data, error: vErr } = await client.auth.verifyOtp({ token_hash: tokenHash, type: type as any });
            if (vErr) throw vErr;
            accessToken = data.session?.access_token || "";
          } else if (code) {
            const { data, error: cErr } = await client.auth.exchangeCodeForSession(code);
            if (cErr) throw cErr;
            accessToken = data.session?.access_token || "";
          }
        }

        if (!accessToken) throw new Error("Invalid or expired authentication link");

        if (type === "invite" || type === "recovery" || next.startsWith("/onboarding")) {
          sessionStorage.setItem("hs_invite_token", accessToken);
          sessionStorage.setItem("hs_invite_type", type || "invite");
          window.location.replace("/onboarding");
          return;
        }

        const res = await fetch("/api/auth/scout-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accessToken, event: "magic_link" }),
        });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error || "Could not sign in");
        window.location.replace(next.startsWith("/") && !next.startsWith("//") ? next : "/hub");
      } catch (e: any) {
        if (active) setError(e?.message || "Authentication failed");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="relative min-h-screen">
      <LoginBackground />
      <div className="relative z-10 flex min-h-screen items-center justify-center px-4">
        <div className="w-full max-w-sm rounded-2xl border border-white/20 bg-black/30 p-7 text-center backdrop-blur-md">
          <img src="/logo1.png" alt="SPONDA" className="mx-auto mb-3 h-12 w-12 object-contain" />
          {error ? (
            <>
              <h1 className="text-base font-bold text-white">Link expired or invalid</h1>
              <p className="mt-2 text-xs text-red-300">{error}</p>
              <a
                href="/login"
                className="mt-5 inline-block rounded-lg border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
              >
                Back to sign in
              </a>
            </>
          ) : (
            <>
              <h1 className="text-base font-bold text-white">Verifying access…</h1>
              <p className="mt-2 text-xs text-white/70">Preparing your Sponda workspace</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
