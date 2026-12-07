import { SignInForm } from "@/components/admin/sign-in-form";

export const metadata = {
  title: "Team sign in | Arden Villa",
  robots: { index: false, follow: false },
};

export default function AdminSignInPage() {
  return <SignInForm />;
}
