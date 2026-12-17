"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Lock, Mail, User, Eye, EyeOff, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { LoginBackground } from "@/components/login/ScoutingBackground";

function RegisterForm() {
  const params = useSearchParams();
  const token = params.get("token") || "";

  const [checking, setChecking] = useState(true);
  const [valid, setValid] = useState(false);
  const [alreadyActive, setAlreadyActive] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) {
      setError("Registration link is missing.");
      setChecking(false);
      return;
    }
    fetch(`/api/auth/register?token=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (ok && j.valid) {
          setValid(true);
          setEmail(j.email || "");
          setName(j.name || "");
        } else {
          setAlreadyActive(Boolean(j.alreadyActive));
          setError(j.error || "Invalid or expired link");
        }
      })
      .catch(() => setError("Could not validate registration link"))
      .finally(() => setChecking(false));
  }, [token]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password, name }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Could not complete registration");
      window.location.replace("/hub");
    } catch (err: any) {
      setError(err.message || "Could not complete registration");
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen">
      <LoginBackground />
      <div className="relative z-10 flex min-h-screen items-center justify-center px-4 py-12">
        <div className="relative w-full max-w-sm">
          <div className="absolute -inset-1 rounded-3xl bg-gradient-to-r from-primary/20 via-sky-500/10 to-transparent blur-2xl opacity-60" />
          <div className="relative overflow-hidden rounded-2xl border border-white/20 bg-black/25 p-7 shadow-[0_8px_32px_0_rgba(0,0,0,0.37)] backdrop-blur-md">
            <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/50 to-transparent" />

            <div className="flex flex-col items-center text-center mb-6">
              <div className="h-14 w-14 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center p-2 mb-3">
                <img src="/logo1.png" alt="SPONDA" className="w-full h-full object-contain" />
              </div>
              <h1 className="text-xl font-black tracking-tight text-white">
                SPONDA <span className="text-sky-300 text-xs font-semibold px-2 py-0.5 rounded-full bg-white/15 border border-white/25 ml-1">SCOUT</span>
              </h1>
              <p className="text-xs text-white/80 mt-1">
                {checking ? "Checking invitation…" : valid ? `Welcome, ${name}. Create your password to enter.` : "Scout Registration"}
              </p>
            </div>

            {checking ? (
              <div className="py-6 text-center text-xs text-white/70">Verifying your link…</div>
            ) : !valid ? (
              <div className="space-y-4 text-center">
                <p className="text-xs text-red-300">{error}</p>
                <a
                  href="/login"
                  className="inline-block rounded-lg border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
                >
                  {alreadyActive ? "Go to Sign In" : "Back to Login"}
                </a>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-3.5">
                <div className="space-y-1 text-left">
                  <label className="text-[11px] font-semibold tracking-wider uppercase text-white/90">
                    Name
                  </label>
                  <Input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    leftIcon={<User className="w-4 h-4 text-sky-300" />}
                    className="bg-black/20 border-white/25 text-white h-10"
                    required
                  />
                </div>

                <div className="space-y-1 text-left">
                  <label className="text-[11px] font-semibold tracking-wider uppercase text-white/90">
                    Email
                  </label>
                  <Input
                    type="email"
                    value={email}
                    readOnly
                    leftIcon={<Mail className="w-4 h-4 text-sky-300" />}
                    className="bg-black/30 border-white/15 text-white/70 h-10 cursor-not-allowed"
                  />
                </div>

                <div className="space-y-1 text-left">
                  <label className="text-[11px] font-semibold tracking-wider uppercase text-white/90">
                    Password (min 8 chars)
                  </label>
                  <Input
                    type={showPw ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="••••••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    leftIcon={<Lock className="w-4 h-4 text-sky-300" />}
                    rightIcon={
                      <button
                        type="button"
                        onClick={() => setShowPw(!showPw)}
                        className="text-white/80 hover:text-white p-1"
                      >
                        {showPw ? <EyeOff className="w-4 h-4 text-sky-300" /> : <Eye className="w-4 h-4 text-sky-300" />}
                      </button>
                    }
                    className="bg-black/20 border-white/25 text-white placeholder:text-white/40 h-10"
                    required
                  />
                </div>

                <div className="space-y-1 text-left">
                  <label className="text-[11px] font-semibold tracking-wider uppercase text-white/90">
                    Confirm Password
                  </label>
                  <Input
                    type={showPw ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="••••••••••••"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    leftIcon={<Lock className="w-4 h-4 text-sky-300" />}
                    error={error || undefined}
                    className="bg-black/20 border-white/25 text-white placeholder:text-white/40 h-10"
                    required
                  />
                </div>

                <Button
                  type="submit"
                  isLoading={loading}
                  className="w-full h-10 mt-2 font-bold tracking-wide"
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                >
                  Create Account &amp; Enter
                </Button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense>
      <RegisterForm />
    </Suspense>
  );
}
