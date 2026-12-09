"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/features/auth/hooks/useAuth";
import { useSettings } from "@/shared/contexts/SettingsContext";
import { Sidebar } from "@/shared/components/layout/Sidebar";
import { MobileNav } from "@/shared/components/layout/MobileNav";
import { SocialQuickCreateSheet } from "@/shared/components/layout/SocialQuickCreateSheet";
import { SettingsTrigger } from "@/shared/components/ui/SettingsTrigger";
import { GlobalAiAssistant } from "@/shared/components/ui/GlobalAiAssistant";
import { NotificationPrompt } from "@/features/notifications/components/NotificationPrompt";
import { cn } from "@/shared/lib/utils";
import { BackgroundAnalysisProvider } from "@/features/meals/contexts/BackgroundAnalysisContext";
import { ConfirmProvider } from "@/shared/contexts/ConfirmContext";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading, activeMode } = useAuth();
  const { layout } = useSettings();
  const router = useRouter();
  const pathname = usePathname();
  const isEdgeToEdgeMobile =
    activeMode === "client" &&
    (pathname === "/dashboard" ||
      pathname === "/routines" ||
      pathname === "/progress" ||
      pathname === "/profile");

  // Solo los atletas necesitan completar onboarding; entrenadores y administradores nunca se bloquean
  const isAthlete = user?.role === "client";
  const hasCompletedOnboarding = Boolean(
    user?.onboardingCompleted ||
      (user?.anamnesisData?.discoveryCompletedAt &&
        user?.anamnesisData?.cycleStatus !== "NEEDS_DISCOVERY"),
  );
  const needsOnboarding = Boolean(user && isAthlete && !hasCompletedOnboarding);
  const isOnboardingRoute = pathname === "/onboarding";

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/login");
      return;
    }

    if (!isLoading && isAuthenticated) {
      if (needsOnboarding && !isOnboardingRoute) {
        router.replace("/onboarding");
      }
    }
  }, [isLoading, isAuthenticated, needsOnboarding, isOnboardingRoute, router]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-neutral-950">
        <div className="flex flex-col items-center gap-4">
          <div className="h-10 w-10 animate-spin rounded-full border-3 border-slate-200 border-t-primary-500 dark:border-white/10 dark:border-t-primary-400" />
          <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">Cargando...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) return null;

  // HARD GATEKEEPER: Bloqueo estricto para clientes sin onboarding
  if (needsOnboarding && !isOnboardingRoute) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-950 text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-red-500 border-t-transparent" />
          <p className="text-xs font-mono uppercase tracking-widest text-neutral-400">
            Redirigiendo a evaluación inicial...
          </p>
        </div>
      </div>
    );
  }

  // AISLAMIENTO VISUAL: /onboarding en pantalla completa sin barras ni distracciones
  if (isOnboardingRoute) {
    return (
      <div className="min-h-screen bg-[#07090c] text-white selection:bg-red-500 selection:text-white">
        {children}
      </div>
    );
  }

  return (
    <ConfirmProvider>
      <BackgroundAnalysisProvider>
        <div className="min-h-[100dvh] overflow-x-hidden bg-slate-50/60 text-slate-950 dark:bg-[#07080b] dark:text-white">
          <Sidebar />
          <main
            className={cn(
              "transition-all duration-300 min-w-0 flex flex-col",
              layout === "mini" ? "lg:pt-20 lg:pl-0" : "lg:pl-72",
            )}
          >
            <div
              className={cn(
                "mx-auto max-w-7xl min-w-0 w-full flex-1",
                isEdgeToEdgeMobile
                  ? "px-0 pt-[env(safe-area-inset-top)] pb-24 sm:px-6 sm:py-8 lg:px-8 lg:pb-12"
                  : "px-3.5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-28 sm:px-6 sm:py-8 lg:px-8 lg:pb-12",
              )}
            >
              {children}
            </div>
          </main>
          <MobileNav />
          <SocialQuickCreateSheet />
          <SettingsTrigger />
          <GlobalAiAssistant />
          <NotificationPrompt />
        </div>
      </BackgroundAnalysisProvider>
    </ConfirmProvider>
  );
}
