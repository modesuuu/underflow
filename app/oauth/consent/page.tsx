import { Suspense } from "react";
import type { Metadata } from "next";
import { ConsentForm } from "@/features/oauth/components/ConsentForm";

export const metadata: Metadata = {
  title: "Connect an app",
  description: "Review and approve an app connecting to your Underflow account.",
  robots: { index: false, follow: false },
};

export default function OAuthConsentPage() {
  return (
    <Suspense>
      <ConsentForm />
    </Suspense>
  );
}
