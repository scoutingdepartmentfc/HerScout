"use client";

import React, { useEffect, useState } from "react";
import { Lock, User, Eye, EyeOff, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { LoginBackground } from "@/components/login/ScoutingBackground";

export default function OnboardingPage() {
  const [token, setToken] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = sessionStorage.getItem("hs_invite_token");
    if (t) setToken(t);
    else {
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const ht = hash.get("access_token");
      if (ht) setToken(ht);
    }
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token) {
      setError("Invitation token missing or expired. Ask your admin for a new invite.");
      return;
    }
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
      const res = await fetch("/api/auth/scout-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accessToken: token,
          password,
          name: name.trim() || undefined,
          event: "invite_accepted",
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Could not activate account");
      sessionStorage.removeItem("hs_invite_token");
      sessionStorage.removeItem("hs_invite_type");
      window.location.replace("/hub");
    } catch (err: any) {
      setError(err.message || "Could not activate account");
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
                Welcome to SPONDA
              </h1>
              <p className="text-xs text-white/80 mt-1">
                Set your password to activate your scout account.
              </p>
            </div>

            <form onSubmit={submit} className="space-y-4">
              <div className="space-y-1 text-left">
                <label className="text-[11px] font-semibold tracking-wider uppercase text-white/90">
                  Display Name (optional)
                </label>
                <Input
                  type="text"
                  placeholder="Keep invited name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  leftIcon={<User className="w-4 h-4 text-sky-300" />}
                  className="bg-black/20 border-white/25 text-white placeholder:text-white/40 h-10"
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
                disabled={loading || !token}
                className="w-full h-10 mt-2 font-bold tracking-wide"
                rightIcon={<ArrowRight className="w-4 h-4" />}
              >
                {loading ? "Activating..." : "Activate & Enter Sponda"}
              </Button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
