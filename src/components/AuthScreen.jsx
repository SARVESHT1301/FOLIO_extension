import React, { useState } from "react";
import { ArrowRight, Lock, Mail, User } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data =
        mode === "signup"
          ? await api.signup({ name, email, password })
          : await api.login({ email, password });
      onAuthenticated(data);
    } catch (err) {
      setError(err.message || "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative z-10 min-h-screen flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md glass-panel rounded-3xl p-8 shadow-xl">
        <div className="mb-7">
          <div className="flex items-baseline justify-between">
            <h1 className="font-serif-editorial text-4xl font-normal tracking-tight text-[#171614]">
              Folio
            </h1>
            <span className="font-mono-code text-[11px] uppercase tracking-widest text-[#5c5952]">
              Spatial Task Ledger
            </span>
          </div>
          <p className="mt-2 text-sm text-[#5c5952]">
            {mode === "login"
              ? "Sign in to access your database-backed tasks and live status notifications."
              : "Create your personal workspace. All tasks and alerts are stored privately in SQLite."}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/5 mb-6">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError("");
            }}
            className={`py-2 text-xs font-medium rounded-lg transition-all cursor-pointer ${
              mode === "login"
                ? "bg-white text-[#171614] shadow-xs"
                : "text-[#5c5952] hover:text-[#171614]"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setError("");
            }}
            className={`py-2 text-xs font-medium rounded-lg transition-all cursor-pointer ${
              mode === "signup"
                ? "bg-white text-[#171614] shadow-xs"
                : "text-[#5c5952] hover:text-[#171614]"
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "signup" && (
            <label className="block">
              <span className="block text-xs font-medium text-[#5c5952] mb-1.5">Full Name</span>
              <div className="relative">
                <User className="w-4 h-4 text-[#8a867d] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  type="text"
                  required
                  placeholder="Alex Mercer"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="pl-10"
                />
              </div>
            </label>
          )}

          <label className="block">
            <span className="block text-xs font-medium text-[#5c5952] mb-1.5">Email Address</span>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#8a867d] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="email"
                required
                placeholder="you@domain.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pl-10"
              />
            </div>
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-[#5c5952] mb-1.5">Password</span>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#8a867d] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="password"
                required
                minLength={6}
                placeholder="Minimum 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pl-10"
              />
            </div>
          </label>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#b91c1c]"
            >
              {error}
            </div>
          )}

          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={loading}>
            {loading
              ? "Please wait…"
              : mode === "login"
              ? "Sign In to Workspace"
              : "Create Account"}
            <ArrowRight className="w-4 h-4" />
          </Button>
        </form>
      </div>
    </div>
  );
}

