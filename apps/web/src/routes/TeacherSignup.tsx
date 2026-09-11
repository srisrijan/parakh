import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "../components/ui/button";
import { Input, Label } from "../components/ui/input";
import { useAuthStore } from "../lib/authStore";

export function TeacherSignup() {
  const navigate = useNavigate();
  const login = useAuthStore((s) => s.login);
  const [name, setName] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setTimeout(() => {
      login(name || "Teacher");
      navigate("/teacher");
    }, 400);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-sm rounded-xl border border-border bg-surface p-8">
        <Link to="/" className="font-display text-lg font-bold text-ink-primary">
          Parakh
        </Link>
        <h1 className="mt-6 font-display text-2xl font-semibold text-ink-primary">Create your workspace</h1>
        <p className="mt-1 text-sm text-ink-muted">We'll seed it with a sample course so you have something to explore.</p>
        <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="name">Full name</Label>
            <Input id="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Dr. Meenal Kulkarni" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="institution">Institution</Label>
            <Input id="institution" required placeholder="National Institute of Engineering & Technology" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="subject">Subject you teach</Label>
            <Input id="subject" required placeholder="Computer Science & Engineering" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="signup-email">Email</Label>
            <Input id="signup-email" type="email" required placeholder="you@school.edu" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="signup-password">Password</Label>
            <Input id="signup-password" type="password" required placeholder="••••••••" />
          </div>
          <Button type="submit" size="lg" disabled={loading}>
            {loading ? "Creating workspace…" : "Create account"}
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-ink-muted">
          Already have an account?{" "}
          <Link to="/teacher/login" className="font-medium text-accent hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
