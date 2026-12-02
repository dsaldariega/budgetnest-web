import { Metadata } from "next";
import { LocalSettingsManager } from "@/components/local-settings-manager";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return <LocalSettingsManager />;
}
