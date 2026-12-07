"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, UserRoundPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export function RegisterForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password !== String(form.get("confirmPassword") ?? "")) {
      setError("The passwords do not match.");
      return;
    }

    setPending(true);
    const response = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: form.get("fullName"),
        email: form.get("email"),
        password,
      }),
    });
    const result = await response.json().catch(() => ({}));
    setPending(false);
    if (!response.ok) {
      setError(
        result.error ?? "Unable to create your account. Please try again.",
      );
      return;
    }
    router.replace("/account");
    router.refresh();
  }

  return (
    <main className="admin-entry admin-entry--signin">
      <section className="admin-entry-card admin-entry-card--form">
        <Link
          className="admin-entry-back admin-entry-back--top"
          href="/"
          aria-label="Back to Arden Villa"
        >
          <ArrowLeft aria-hidden="true" /> Arden Villa
        </Link>
        <span className="admin-entry-mark">
          <UserRoundPlus aria-hidden="true" />
        </span>
        <p className="admin-eyebrow">GUEST ACCOUNT</p>
        <h1>Make room for your next stay.</h1>
        <p>
          Create a local guest account to keep reservation details together.
        </p>
        <form onSubmit={handleSubmit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="fullName">Full name</FieldLabel>
              <Input
                id="fullName"
                name="fullName"
                minLength={2}
                maxLength={120}
                autoComplete="name"
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="email">Email address</FieldLabel>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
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
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
              />
              <FieldDescription>
                Use at least 12 characters, including a letter and a number.
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="confirmPassword">
                Confirm password
              </FieldLabel>
              <Input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
              />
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
            {pending ? "Creating account…" : "Create guest account"}
          </Button>
        </form>
        <p className="register-existing">
          Already have an account? <Link href="/admin/sign-in">Sign in</Link>
        </p>
        <Link className="admin-entry-back" href="/">
          Return to Arden Villa
        </Link>
      </section>
    </main>
  );
}
