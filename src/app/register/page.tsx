import { RegisterForm } from "@/components/account/register-form";

export const metadata = {
  title: "Create a guest account | Arden Villa",
  robots: { index: false, follow: false },
};

export default function RegisterPage() {
  return <RegisterForm />;
}
