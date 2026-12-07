"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";

type LoginResponse = { user?: { role: string }; error?: string };

export function SignInForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPending(true);
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: form.get("email"),
        password: form.get("password"),
      }),
    });
    const result = await response.json().catch((): LoginResponse => ({}));
    setPending(false);
    if (!response.ok) {
      setError(result.error ?? "Unable to sign in. Please try again.");
      return;
    }
    router.replace(result.user?.role === "CUSTOMER" ? "/" : "/admin");
    router.refresh();
  }

  return (
    <main className="admin-entry admin-entry--signin">
      <section className="admin-entry-card admin-entry-card--form">
        <Link
          className="admin-entry-back admin-entry-back--top"
          href="/"
          aria-label="Back to the public site"
        >
          <ArrowLeft aria-hidden="true" /> Arden Villa
        </Link>
        <span className="admin-entry-mark">
          <LockKeyhole aria-hidden="true" />
        </span>
        <p className="admin-eyebrow">TEAM ACCESS</p>
        <h1>Welcome back.</h1>
        <p>Use your local Arden Villa account to access operations.</p>
        <form onSubmit={handleSubmit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="email">Work email</FieldLabel>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                maxLength={254}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                maxLength={128}
                required
              />
              <FieldDescription>
                Team credentials are stored only in your local PostgreSQL
                database.
              </FieldDescription>
            </Field>
          </FieldGroup>
          {error && (
            <p className="admin-form-error" role="alert">
              {error}
            </p>
          )}
          <Button
            type="submit"
            className="admin-signin-submit"
            disabled={pending}
          >
            {pending ? "Signing in…" : "Sign in to operations"}
          </Button>
        </form>
        <Link className="admin-entry-back" href="/">
          Return to the public site
        </Link>
      </section>
    </main>
  );
}
