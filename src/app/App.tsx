import { useLayoutEffect } from "react";
import { useAppStore } from "../stores/app-store";
import { RepositoryWelcome } from "../components/repository/RepositoryWelcome";
import { RepositoryWorkspace } from "../components/repository/RepositoryWorkspace";
import { Providers } from "./providers";
import { ToolchainGate } from "../components/toolchain/ToolchainSetup";
import { resolveTheme, useSystemPrefersDark } from "../lib/theme";
import "../lib/density";

export default function App() {
  const theme = useAppStore((s) => s.theme);
  const systemPrefersDark = useSystemPrefersDark();
  const resolvedTheme = resolveTheme(theme, systemPrefersDark);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
  }, [resolvedTheme]);

  return (
    <Providers>
      <ToolchainGate><AppContent /></ToolchainGate>
    </Providers>
  );
}

function AppContent() {
  const route = useAppStore((s) => s.route);

  if (route.area === "global") {
    return <RepositoryWelcome />;
  }

  return <RepositoryWorkspace />;
}
