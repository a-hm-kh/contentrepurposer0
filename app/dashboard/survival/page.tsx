import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { SurvivalStudio } from "@/components/survival/SurvivalStudio";
import { auth } from "@/lib/auth/config";

export const metadata: Metadata = {
  title: "Auto Survival",
  description: "Create and manage serialized 100-day survival stories, Shorts and long-form scripts.",
};

export default async function SurvivalPage() {
  const session = await auth();
  if (!session?.user) redirect("/auth/signin?callbackUrl=/dashboard/survival");

  return (
    <DashboardShell
      active="/dashboard/survival"
      title="Auto Survival"
      description="Build a connected 100-day survival story in saved ten-day chapters. Review every part before production."
    >
      <SurvivalStudio />
    </DashboardShell>
  );
}
