import type { Metadata } from "next";

import { WelcomeScreen } from "@/components/welcome-screen";

export const metadata: Metadata = {
  title: "Hoş geldin — Oturum",
};

export default function WelcomePage() {
  return <WelcomeScreen />;
}
