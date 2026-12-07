"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export function GuestProfileForm({
  fullName,
  email,
  phone,
  marketingConsent,
}: {
  fullName: string;
  email: string;
  phone: string | null;
  marketingConsent: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: form.get("fullName"),
          phone: form.get("phone"),
          marketingConsent: form.get("marketingConsent") === "on",
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error ?? "Your profile could not be saved.");
      setMessage("Your account details are saved.");
      router.refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Your profile could not be saved.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      className="guest-profile-panel"
      aria-labelledby="guest-profile-title"
    >
      <div>
        <p className="admin-eyebrow">ACCOUNT DETAILS</p>
        <h2 id="guest-profile-title">Your profile</h2>
        <p>
          Update the contact details associated with your Arden Villa stays.
        </p>
      </div>
      <form onSubmit={saveProfile}>
        <label htmlFor="guest-full-name">Full name</label>
        <input
          id="guest-full-name"
          name="fullName"
          defaultValue={fullName}
          autoComplete="name"
          minLength={2}
          maxLength={100}
          required
        />
        <label htmlFor="guest-email">Email address</label>
        <input
          id="guest-email"
          value={email}
          autoComplete="email"
          readOnly
          aria-describedby="guest-email-help"
        />
        <small id="guest-email-help">
          Email changes are managed by the property team.
        </small>
        <label htmlFor="guest-phone">Phone number</label>
        <input
          id="guest-phone"
          name="phone"
          defaultValue={phone ?? ""}
          type="tel"
          autoComplete="tel"
          maxLength={40}
        />
        <label className="guest-consent">
          <input
            type="checkbox"
            name="marketingConsent"
            defaultChecked={marketingConsent}
          />
          Send me occasional Arden Villa updates
        </label>
        <div className="guest-profile-actions">
          <button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save details"}
          </button>
          {message && <p role="status">{message}</p>}
        </div>
      </form>
    </section>
  );
}
