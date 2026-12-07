import Link from "next/link";
import { ArrowLeft, Check, Database, Monitor, ShieldCheck } from "lucide-react";

export const metadata = {
  title: "Local setup · Arden Villa",
  description:
    "Set up the Arden Villa application with local PostgreSQL on Windows 10 or 11.",
};

const steps = [
  {
    number: "01",
    title: "Install local tools",
    body: "Install a current Node.js LTS release, PostgreSQL for Windows, and pnpm. pgAdmin is an optional graphical tool for managing the local database.",
  },
  {
    number: "02",
    title: "Create a database",
    body: "In pgAdmin, create the arden_villa database and a dedicated arden_app login role. Keep that role limited to this local database; avoid using the PostgreSQL superuser in the app.",
  },
  {
    number: "03",
    title: "Set the local connection",
    body: "Copy .env.example to .env in the project folder and replace CHANGE_ME with the password for your local arden_app role. Never commit .env.",
  },
  {
    number: "04",
    title: "Apply the schema",
    body: "From PowerShell in the project folder, run pnpm install and then pnpm db:deploy. This applies the checked-in migration without resetting existing records.",
  },
  {
    number: "05",
    title: "Create the administrator",
    body: "Use the masked PowerShell password prompt in README.md to set ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD for this process, then run pnpm admin:create. The bootstrap can create only the first SUPER_ADMIN.",
  },
  {
    number: "06",
    title: "Run the app",
    body: "Run pnpm dev and open http://localhost:3000. Visit /admin/sign-in to open the staff console.",
  },
];

export default function LocalSetupPage() {
  return (
    <main className="setup-page">
      <header className="setup-header">
        <Link href="/admin">
          <ArrowLeft aria-hidden="true" /> Back to console
        </Link>
        <span>ARDEN VILLA · LOCAL SETUP</span>
      </header>
      <section className="setup-hero">
        <p className="admin-eyebrow">WINDOWS 10 / 11</p>
        <h1>
          Keep your data
          <br />
          <em>close to home.</em>
        </h1>
        <p>
          Arden Villa is configured for a local PostgreSQL database. This guide
          is for setting it up on the same Windows computer that runs the app.
        </p>
      </section>
      <section className="setup-warning" aria-label="Local database boundary">
        <span className="setup-warning__icon">
          <Database aria-hidden="true" />
        </span>
        <div>
          <strong>The v0 preview cannot reach your Windows localhost.</strong>
          <p>
            The browser preview runs in Vercel&apos;s sandbox. Its backend can
            only use a database available inside that runtime; it cannot connect
            to PostgreSQL on your PC. Run the app locally on Windows to use your
            local database. No cloud database is configured.
          </p>
        </div>
      </section>
      <section className="setup-steps" aria-labelledby="setup-steps-title">
        <div className="setup-section-title">
          <span>
            <Monitor aria-hidden="true" />
          </span>
          <div>
            <p className="admin-eyebrow">GETTING STARTED</p>
            <h2 id="setup-steps-title">Six steps to a local workspace</h2>
          </div>
        </div>
        <ol>
          {steps.map((step) => (
            <li key={step.number}>
              <span className="setup-step-number">{step.number}</span>
              <div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </div>
              <Check aria-hidden="true" />
            </li>
          ))}
        </ol>
      </section>
      <section className="setup-security">
        <ShieldCheck aria-hidden="true" />
        <div>
          <strong>Local-first by design</strong>
          <p>
            No hosted database, payment processor, email service, or booking API
            is wired in. Demo records are disabled unless you explicitly opt in,
            and the demo seed refuses to run in production.
          </p>
        </div>
      </section>
      <footer className="setup-footer">
        <Link href="/README.md">Read the full Windows setup manual</Link>
        <Link href="/">
          Return to Arden Villa <span aria-hidden="true">→</span>
        </Link>
      </footer>
    </main>
  );
}
