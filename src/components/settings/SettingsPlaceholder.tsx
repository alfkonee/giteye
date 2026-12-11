import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bot,
  Copy,
  GitBranch,
  KeyRound,
  Monitor,
  Moon,
  Palette,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Undo2,
  User,
  Trash2,
  Radio,
  Download,
  Upload,
  Wrench,
  type LucideIcon,
  Info,
} from "lucide-react";
import { useAppStore } from "../../stores/app-store";
import { gitMutations, gitQueries } from "../../lib/git-data";
import { formatAppError } from "../../lib/app-error";
import {
  gitApi,
  type AiProvider,
  type AiProviderView,
} from "../../lib/tauri-api";
import { cn } from "../../lib/cn";
import { resolveTheme, useSystemPrefersDark } from "../../lib/theme";
import type { SshKey, Theme } from "../../types/git";
import { AiModelCombobox } from "./AiModelCombobox";
import { ToolchainSettings } from "../toolchain/ToolchainSetup";
import { CliSetupControls } from "./CliSetup";
import { ExternalEditorSettings } from "./ExternalEditorSettings";
import { useNoticeStore } from "../../stores/notice-store";
import { Button, Select } from "../ui";
import { AboutSettings } from "./AboutSettings";

type SettingsTab =
  "general" | "appearance" | "toolchain" | "ai" | "security" | "about";

const settingsCard = "overflow-hidden rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-bg-secondary)]";

export function SettingsPlaceholder() {
  const route = useAppStore((s) => s.route);
  const settingsRoute = route.area === "global" && route.view === "settings" ? route : null;
  const settingsRepoPath = settingsRoute?.sourceRepoPath ?? null;
  const [activeTab, setActiveTab] = useState<SettingsTab>(settingsRoute?.section ?? "general");

  // A different scope must not inherit repository drafts or late mutation results.
  return (
    <SettingsContent
      key={settingsRepoPath}
      settingsRepoPath={settingsRepoPath}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
    />
  );
}

function SettingsContent({
  settingsRepoPath,
  activeTab,
  setActiveTab,
}: {
  settingsRepoPath: string | null;
  activeTab: SettingsTab;
  setActiveTab: (tab: SettingsTab) => void;
}) {
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const diffMode = useAppStore((s) => s.diffMode);
  const backgroundPullRequestLoading = useAppStore(
    (s) => s.backgroundPullRequestLoading,
  );
  const setBackgroundPullRequestLoading = useAppStore(
    (s) => s.setBackgroundPullRequestLoading,
  );
  const repositoryName = settingsRepoPath?.match(/[^/\\]+(?=[/\\]*$)/)?.[0];
  const queryClient = useQueryClient();
  const {
    data: gitIdentity,
    isLoading: identityLoading,
    error: identityError,
  } = useQuery(gitQueries.gitIdentity(settingsRepoPath, activeTab === "general"));
  const setGitIdentity = useMutation(
    gitMutations.setGitIdentity(queryClient, settingsRepoPath),
  );
  const {
    data: credentialConfig,
    isLoading: credentialLoading,
    error: credentialError,
  } = useQuery(gitQueries.gitCredentialConfig(settingsRepoPath, activeTab === "security"));
  const saveCredentialHelperMutation = useMutation(
    gitMutations.setGitCredentialHelper(queryClient, settingsRepoPath),
  );
  const {
    data: sshStatus,
    isLoading: sshLoading,
    error: sshError,
  } = useQuery({ ...gitQueries.sshStatus(), enabled: activeTab === "security" });
  const {
    data: aiConfig,
    isLoading: aiLoading,
    error: aiError,
  } = useQuery({ ...gitQueries.aiConfig(), enabled: activeTab === "ai" });
  const saveAiConfig = useMutation(gitMutations.saveAiConfig(queryClient));
  const generateSshKey = useMutation(gitMutations.generateSshKey(queryClient));
  const addSshKeyToAgent = useMutation(
    gitMutations.addSshKeyToAgent(queryClient),
  );
  const [localName, setLocalName] = useState("");
  const [localEmail, setLocalEmail] = useState("");
  const [credentialHelper, setCredentialHelperInput] = useState("");
  const [aiProvider, setAiProvider] = useState<AiProvider>("openai");
  const [aiModel, setAiModel] = useState("");
  const [aiApiKey, setAiApiKey] = useState("");
  const [aiApiKeyRevision, setAiApiKeyRevision] = useState(0);
  const [commitMessagePrompt, setCommitMessagePrompt] = useState("");
  const [conflictResolutionPrompt, setConflictResolutionPrompt] = useState("");
  const [mergeInheritsDefault, setMergeInheritsDefault] = useState(true);
  const [mergeProvider, setMergeProvider] = useState<AiProvider>("openai");
  const [mergeModel, setMergeModel] = useState("");
  const [mergeApiKey, setMergeApiKey] = useState("");
  const [mergeApiKeyRevision, setMergeApiKeyRevision] = useState(0);
  const [sshKeyName, setSshKeyName] = useState("id_giteye");
  const [sshKeyComment, setSshKeyComment] = useState("");
  const [copiedSshKey, setCopiedSshKey] = useState<string | null>(null);
  const [authTestResult, setAuthTestResult] = useState<{
    success: boolean;
    remote: string;
    message: string;
  } | null>(null);
  const setDiffMode = useAppStore((s) => s.setDiffMode);

  const testAuthMutation = useMutation({
    mutationFn: (repoPath: string) => gitApi.testGitAuthentication(repoPath, null),
    onSuccess: (result) => setAuthTestResult(result),
    onError: (error) =>
      setAuthTestResult({
        success: false,
        remote: "origin",
        message: `Unable to test authentication. Check your network connection. ${formatAppError(error)}`,
      }),
  });

  const clearCredentialCacheMutation = useMutation({
    mutationFn: (repoPath: string) => gitApi.clearCredentialCache(repoPath, null),
    onSuccess: (message) =>
      setAuthTestResult({ success: true, remote: "", message }),
  });

  const [exportImportMessage, setExportImportMessage] = useState<string | null>(
    null,
  );
  const exportMutation = useMutation({
    mutationFn: async () => {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const filePath = await save({
        title: "Export GitEye Settings",
        defaultPath: "giteye-settings.json",
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (!filePath) return;
      return gitApi.exportSettings(
        filePath,
        theme,
        diffMode,
        backgroundPullRequestLoading,
      );
    },
    onSuccess: (result) => setExportImportMessage(result ?? null),
    onError: (error) => setExportImportMessage(`Export failed: ${formatAppError(error)}`),
  });

  const importMutation = useMutation({
    mutationFn: async () => {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const selected = await open({
        title: "Import GitEye Settings",
        filters: [{ name: "JSON", extensions: ["json"] }],
        multiple: false,
      });
      if (!selected) return null;
      const filePath = typeof selected === "string" ? selected : selected[0];
      const bundle = await gitApi.importSettings(filePath);
      return bundle;
    },
    onSuccess: (bundle) => {
      if (!bundle) return;
      if (bundle.theme) setTheme(bundle.theme as Theme);
      if (bundle.diffMode) setDiffMode(bundle.diffMode as "unified" | "split");
      setBackgroundPullRequestLoading(bundle.backgroundPullRequestLoading);
      void queryClient.invalidateQueries({
        queryKey: ["git", "recent-repositories"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["git", "favorite-repositories"],
      });
      void queryClient.invalidateQueries({ queryKey: ["git", "ai-config"] });
      void queryClient.invalidateQueries({ queryKey: ["git", "ai-models"] });
      setExportImportMessage(
        "Settings imported successfully. Restart any open repositories to apply all changes.",
      );
    },
    onError: (error) => setExportImportMessage(`Import failed: ${formatAppError(error)}`),
  });

  const systemPrefersDark = useSystemPrefersDark();
  const isDark = resolveTheme(theme, systemPrefersDark) === "dark";
  const identityPending = identityLoading || setGitIdentity.isPending;
  const identityErrorText = identityError ?? setGitIdentity.error;
  const credentialPending =
    credentialLoading || saveCredentialHelperMutation.isPending;
  const credentialErrorText =
    credentialError ?? saveCredentialHelperMutation.error;
  const aiPending = aiLoading || saveAiConfig.isPending;
  const aiErrorText = aiError ?? saveAiConfig.error;
  const sshPending =
    sshLoading || generateSshKey.isPending || addSshKeyToAgent.isPending;
  const sshErrorText =
    sshError ?? generateSshKey.error ?? addSshKeyToAgent.error;
  const aiProviders: AiProviderView[] = aiConfig?.providers ?? [
    {
      id: "openai",
      label: "OpenAI",
      defaultModel: "gpt-4o-mini",
      models: ["gpt-4o-mini"],
      apiKeyConfigured: false,
      apiKeySource: "missing",
    },
    {
      id: "claude",
      label: "Claude",
      defaultModel: "claude-sonnet-4-20250514",
      models: ["claude-sonnet-4-20250514"],
      apiKeyConfigured: false,
      apiKeySource: "missing",
    },
    {
      id: "deepseek",
      label: "DeepSeek",
      defaultModel: "deepseek-chat",
      models: ["deepseek-chat", "deepseek-reasoner"],
      apiKeyConfigured: false,
      apiKeySource: "missing",
    },
    {
      id: "openrouter",
      label: "OpenRouter",
      defaultModel: "openai/gpt-4o-mini",
      models: ["openai/gpt-4o-mini"],
      apiKeyConfigured: false,
      apiKeySource: "missing",
    },
  ];
  const selectedAiProvider =
    aiProviders.find((provider) => provider.id === aiProvider) ??
    aiProviders[0];
  const aiModelRequest = activeTab === "ai" && aiConfig && selectedAiProvider
    ? {
      provider: aiProvider,
      apiKey: aiApiKey.trim() || null,
    }
    : null;
  const aiModelsQuery = useQuery(
    gitQueries.aiModels(
      aiModelRequest,
      selectedAiProvider.apiKeySource,
      aiApiKeyRevision,
    ),
  );
  const aiModelList =
    aiModelsQuery.data?.models ??
    selectedAiProvider.models.map((model) => ({
      id: model,
      label: model,
      contextLength: null,
    }));
  const selectedMergeProvider =
    aiProviders.find((provider) => provider.id === mergeProvider) ??
    aiProviders[0];
  const mergeModelsQuery = useQuery(
    gitQueries.aiModels(
      activeTab !== "ai" || !aiConfig || mergeInheritsDefault
        ? null
        : { provider: mergeProvider, apiKey: mergeApiKey.trim() || null },
      selectedMergeProvider.apiKeySource,
      mergeApiKeyRevision,
      "merge-resolver",
    ),
  );
  const mergeModelList =
    mergeModelsQuery.data?.models ??
    selectedMergeProvider.models.map((model) => ({
      id: model,
      label: model,
      contextLength: null,
    }));

  useEffect(() => {
    setLocalName(gitIdentity?.localName ?? "");
    setLocalEmail(gitIdentity?.localEmail ?? "");
  }, [gitIdentity?.localEmail, gitIdentity?.localName]);

  useEffect(() => {
    setCredentialHelperInput(credentialConfig?.localHelpers[0] ?? "");
  }, [credentialConfig?.localHelpers]);

  const savedAiProvider = aiConfig?.provider;
  const savedAiModel = aiConfig?.model;
  const savedCommitPrompt = aiConfig?.prompts.commitMessage;
  const savedMergePrompt = aiConfig?.prompts.conflictResolution;
  const savedMergeOverride = aiConfig?.mergeResolution;

  useEffect(() => {
    if (!savedAiProvider || savedAiModel === undefined) return;
    setAiProvider(savedAiProvider);
    setAiModel(savedAiModel);
    setAiApiKey("");
  }, [savedAiProvider, savedAiModel]);

  useEffect(() => {
    if (savedCommitPrompt !== undefined)
      setCommitMessagePrompt(savedCommitPrompt);
  }, [savedCommitPrompt]);

  useEffect(() => {
    if (savedMergePrompt !== undefined)
      setConflictResolutionPrompt(savedMergePrompt);
  }, [savedMergePrompt]);

  useEffect(() => {
    if (savedMergeOverride === undefined) return;
    setMergeInheritsDefault(savedMergeOverride === null);
    if (savedMergeOverride) {
      setMergeProvider(savedMergeOverride.provider);
      setMergeModel(savedMergeOverride.model);
    }
    setMergeApiKey("");
  }, [savedMergeOverride]);

  const saveIdentity = () => {
    setGitIdentity.mutate({
      name: localName.trim() || null,
      email: localEmail.trim() || null,
    });
  };

  const clearIdentity = () => {
    setLocalName("");
    setLocalEmail("");
    setGitIdentity.mutate({ name: null, email: null });
  };

  const saveCredentialHelper = () => {
    saveCredentialHelperMutation.mutate(credentialHelper.trim() || null);
  };

  const clearCredentialHelper = () => {
    setCredentialHelperInput("");
    saveCredentialHelperMutation.mutate(null);
  };

  const chooseAiProvider = (provider: AiProvider) => {
    const nextProvider = aiProviders.find((option) => option.id === provider);
    if (!nextProvider) return;
    setAiProvider(provider);
    setAiModel(nextProvider.defaultModel);
    setAiApiKey("");
  };

  const saveAiProviderSettings = () => {
    saveAiConfig.mutate(
      {
        provider: aiProvider,
        model: aiModel.trim(),
        apiKey: aiApiKey.trim() ? aiApiKey.trim() : null,
        prompts: { commitMessage: commitMessagePrompt },
      },
      { onSuccess: () => setAiApiKey("") },
    );
  };

  const clearStoredAiKey = () => {
    saveAiConfig.mutate(
      {
        provider: aiProvider,
        model: aiModel.trim(),
        apiKey: "",
      },
      { onSuccess: () => setAiApiKey("") },
    );
  };

  const saveMergeSettings = (clearKey = false) => {
    saveAiConfig.mutate(
      {
        mergeResolution: mergeInheritsDefault
          ? null
          : { provider: mergeProvider, model: mergeModel.trim() },
        mergeApiKey: mergeInheritsDefault
          ? null
          : clearKey
            ? ""
            : mergeApiKey.trim() || null,
        prompts: { conflictResolution: conflictResolutionPrompt },
      },
      {
        onSuccess: () => setMergeApiKey(""),
      },
    );
  };

  const createSshKey = () => {
    generateSshKey.mutate({
      name: sshKeyName.trim(),
      comment: sshKeyComment.trim() || null,
    });
  };

  const copyPublicSshKey = (key: SshKey) => {
    if (!key.publicKey) {
      return;
    }
    void navigator.clipboard
      .writeText(key.publicKey)
      .then(() => setCopiedSshKey(key.name));
  };

  const [savingPreferences, setSavingPreferences] = useState(false);

  const tabs: { id: SettingsTab; label: string; icon: LucideIcon }[] = [
    { id: "general", label: "General", icon: SlidersHorizontal },
    { id: "appearance", label: "Appearance", icon: Palette },
    { id: "toolchain", label: "Git Toolchain", icon: Wrench },
    { id: "ai", label: "AI Provider", icon: Bot },
    { id: "security", label: "Security", icon: ShieldCheck },
    { id: "about", label: "About", icon: Info },
  ];

  const savePreferences = async () => {
    setSavingPreferences(true);
    try {
      const persisted = await gitApi.getAppSettings();
      await gitApi.saveAppSettings({
        ...persisted,
        theme,
        diffMode,
        backgroundPullRequestLoading,
      });
      useNoticeStore.getState().startNotice({
        title: "Preferences saved",
        detail: "Global preferences persisted.",
        status: "success",
        category: "system",
      });
    } catch (error) {
      useNoticeStore.getState().startNotice({
        title: "Preferences not saved",
        detail: formatAppError(error),
        status: "error",
        category: "system",
      });
    } finally {
      setSavingPreferences(false);
    }
  };

  const discardChanges = async () => {
    try {
      const persisted = await gitApi.getAppSettings();
      setTheme(persisted.theme);
      setDiffMode(persisted.diffMode);
      setBackgroundPullRequestLoading(persisted.backgroundPullRequestLoading);
      useNoticeStore.getState().startNotice({
        title: "Changes discarded",
        detail: "Theme and diff mode restored from the last save.",
        status: "info",
        category: "system",
      });
    } catch {
      // Discard is best-effort; a persisted read failure leaves state unchanged.
    }
  };

  return (
    <div data-testid="settings" className="giteye-settings flex h-full min-w-0 flex-1 flex-col bg-[var(--color-bg-primary)]">
      <header className="giteye-settings-heading flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border-muted)] px-[var(--space-page)] py-[var(--space-4)]">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-[var(--color-text-primary)]">Settings</h2>
          <p className="mt-1 text-xs text-[var(--color-text-muted)]">
            {activeTab === "general" ? "Work habits, Git identity, and portable preferences."
              : activeTab === "appearance" ? "A calm interface and your default diff presentation."
              : activeTab === "ai" ? "Provider credentials, models, and reviewable AI assistance."
              : activeTab === "security" ? "Local SSH keys and HTTPS credential helpers."
              : activeTab === "toolchain" ? "User-scoped Git and Git LFS tools."
              : "Application details and local support resources."}
          </p>
          {settingsRepoPath && (activeTab === "general" || activeTab === "security") && (
            <p data-testid="settings-repository-scope" className="mt-2 break-all text-xs text-[var(--color-text-secondary)]">
              Repository scope · <span className="font-mono">{settingsRepoPath}</span>
            </p>
          )}
        </div>
        {(activeTab === "general" || activeTab === "appearance") && <div className="giteye-settings-actions flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => void discardChanges()}>
            <Undo2 className="h-3.5 w-3.5" /> Discard preferences
          </Button>
          <Button size="sm" variant="primary" onClick={() => void savePreferences()} disabled={savingPreferences}>
            <Save className="h-3.5 w-3.5" /> {savingPreferences ? "Saving…" : "Save preferences"}
          </Button>
        </div>}
      </header>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col sm:flex-row">
        <nav className="giteye-secondary-nav flex shrink-0 gap-1 overflow-x-auto border-b border-[var(--color-border-muted)] bg-[var(--color-bg-secondary)] p-[var(--space-3)] sm:w-44 sm:flex-col sm:overflow-y-auto sm:border-b-0 sm:border-r" role="tablist" aria-label="Settings sections">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return <Button key={tab.id} id={`settings-tab-${tab.id}`} variant="ghost" role="tab" aria-selected={selected} aria-controls="settings-panel" onClick={() => setActiveTab(tab.id)} className={cn(
              "min-h-[var(--size-nav-row)] shrink-0 justify-start gap-2 rounded-md px-3 text-xs font-medium",
              selected ? "bg-[var(--color-bg-selected-muted)] text-[var(--color-text-primary)]" : "text-[var(--color-text-muted)]",
            )}>
              <Icon className="h-3.5 w-3.5" />{tab.label}
            </Button>;
          })}
        </nav>
      <div key={activeTab} id="settings-panel" role="tabpanel" aria-labelledby={`settings-tab-${activeTab}`} data-settings-section={activeTab} className="giteye-settings-content min-h-0 min-w-0 flex-1 overflow-y-auto">
        <div className="giteye-settings-sections mx-auto max-w-4xl">
          {activeTab === "about" && <AboutSettings />}
          {activeTab === "appearance" && (
            <section className="overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] shadow-[var(--shadow-panel)]">
              <SettingsHeader
                icon={<Monitor className="h-4 w-4" />}
                title="Appearance"
                description="Theme and diff mode apply immediately. Save preferences to persist this choice."
              />
              <div className="divide-y divide-[var(--color-border-muted)]">
                <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--color-bg-surface)] text-[var(--color-text-muted)]">
                      {theme === "system" ? (
                        <Monitor className="h-4 w-4" />
                      ) : isDark ? (
                        <Moon className="h-4 w-4" />
                      ) : (
                        <Sun className="h-4 w-4" />
                      )}
                    </div>
                    <div>
                      <div className="text-[13px] font-medium text-[var(--color-text-primary)]">
                        Theme
                      </div>
                      <div className="text-[11px] text-[var(--color-text-muted)]">
                        {theme === "system"
                          ? "Follows system appearance"
                          : isDark
                            ? "Dark interface enabled"
                            : "Light interface enabled"}
                      </div>
                    </div>
                  </div>
                  <div className="grid w-full grid-cols-3 gap-3" aria-label="Theme">
                    <ThemeButton
                      active={theme === "light"}
                      onClick={() => setTheme("light")}
                      icon={<ThemePreview dark={false} />}
                    >
                      Light
                    </ThemeButton>
                    <ThemeButton
                      active={theme === "dark"}
                      onClick={() => setTheme("dark")}
                      icon={<ThemePreview dark />}
                    >
                      Dark
                    </ThemeButton>
                    <ThemeButton
                      active={theme === "system"}
                      onClick={() => setTheme("system")}
                      icon={<ThemePreview dark={isDark} system />}
                    >
                      System
                    </ThemeButton>
                  </div>
                </div>

                <div className="space-y-[var(--space-3)] px-4 py-3">
                  <div>
                    <div className="text-[13px] font-medium text-[var(--color-text-primary)]">
                      Diff Mode
                    </div>
                    <div className="text-[11px] text-[var(--color-text-muted)]">
                      Default viewer presentation
                    </div>
                  </div>
                  <div className="grid w-full max-w-md grid-cols-2 gap-3" aria-label="Default diff mode">
                    <ThemeButton
                      active={diffMode === "unified"}
                      onClick={() => setDiffMode("unified")}
                      icon={<DiffPreview split={false} />}
                    >
                      Unified
                    </ThemeButton>
                    <ThemeButton
                      active={diffMode === "split"}
                      onClick={() => setDiffMode("split")}
                      icon={<DiffPreview split />}
                    >
                      Split
                    </ThemeButton>
                  </div>
                </div>
              </div>
            </section>
          )}

          {activeTab === "toolchain" && (
            <section className="overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] shadow-[var(--shadow-panel)]">
              <SettingsHeader
                icon={<GitBranch className="h-4 w-4" />}
                title="Git Toolchain"
                description="Detect, install, and select user-scoped Git and Git LFS versions."
              />
              <ToolchainSettings />
            </section>
          )}

          {activeTab === "ai" && (
            <>
              <section data-testid="default-ai-settings" className={settingsCard}>
                <SettingsHeader
                  icon={<Bot className="h-4 w-4" />}
                  title="Default AI provider"
                  description="Configure default assistance without mixing provider credentials."
                />
                <div className="space-y-4 px-4 py-3 text-[12px]">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1">
                      <span className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                        Provider
                      </span>
                      <Select
                        ariaLabel="Default AI provider"
                        disabled={aiPending}
                        value={aiProvider}
                        onValueChange={(provider) =>
                          chooseAiProvider(provider as AiProvider)
                        }
                        options={aiProviders.map((item) => ({
                          value: item.id,
                          label: item.label,
                        }))}
                        className="w-full"
                      />
                    </label>
                    <div className="space-y-1">
                      <span className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                        Model
                      </span>
                      <AiModelCombobox
                        label="Default AI model"
                        value={aiModel}
                        onChange={setAiModel}
                        models={aiModelList}
                        isLoading={aiModelsQuery.isFetching}
                        warning={
                          aiModelsQuery.data?.warning ??
                          (aiModelsQuery.error
                            ? formatAppError(aiModelsQuery.error)
                            : null)
                        }
                        placeholder={selectedAiProvider.defaultModel}
                        onRefresh={() => void aiModelsQuery.refetch()}
                        disabled={aiPending}
                      />
                    </div>
                  </div>

                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                      API key
                    </span>
                    <input
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      disabled={aiPending}
                      value={aiApiKey}
                      onChange={(event) => {
                        setAiApiKey(event.target.value);
                        setAiApiKeyRevision((revision) => revision + 1);
                      }}
                      placeholder={
                        selectedAiProvider.apiKeySource === "environment"
                          ? "Configured via environment"
                          : selectedAiProvider.apiKeySource === "keychain"
                            ? "Stored in OS keychain — leave blank to keep current key"
                            : "Paste provider API key"
                      }
                      className="giteye-input w-full text-[12px]"
                    />
                  </label>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] px-3 py-2 text-[11px] text-[var(--color-text-muted)]">
                    <span>Active:{" "}
                    <span className="text-[var(--color-text-secondary)]">
                      {aiProviders.find(
                        (provider) => provider.id === aiConfig?.provider,
                      )?.label ?? "OpenAI"}{" "}
                      · {aiConfig?.model ?? "gpt-4o-mini"}
                    </span></span>
                    <span className="giteye-chip">
                      {selectedAiProvider.apiKeySource === "keychain" ? "Keychain configured" : selectedAiProvider.apiKeySource === "environment" ? "Environment configured" : "No key configured"}
                    </span>
                    <span>Environment keys take precedence.</span>
                  </div>
                  {aiErrorText ? (
                    <p className="text-[var(--color-danger)]">
                      {formatAppError(aiErrorText)}
                    </p>
                  ) : null}
                  <div className="flex justify-end gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={
                        aiPending ||
                        selectedAiProvider.apiKeySource !== "keychain"
                      }
                      onClick={clearStoredAiKey}
                    >
                      Clear stored key
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={aiPending}
                      onClick={saveAiProviderSettings}
                    >
                      {saveAiConfig.isPending ? "Saving…" : "Save AI settings"}
                    </Button>
                  </div>
                </div>
              </section>

              <section data-testid="commit-prompt-settings" className={settingsCard}>
                <SettingsHeader
                  icon={<Bot className="h-4 w-4" />}
                  title="Commit Message Prompt"
                  description="Customize commit suggestions without changing the Merge Resolver configuration."
                />
                <div className="space-y-4 px-4 py-3 text-[12px]">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                      Commit message
                    </span>
                    <textarea
                      value={commitMessagePrompt}
                      onChange={(event) =>
                        setCommitMessagePrompt(event.target.value)
                      }
                      rows={5}
                      disabled={aiPending}
                      className="giteye-input min-h-24 w-full resize-y text-[12px] leading-relaxed"
                    />
                  </label>
                  <div className="flex justify-end gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={aiPending}
                      onClick={() =>
                        setCommitMessagePrompt(
                          aiConfig?.defaultPrompts.commitMessage ?? "",
                        )
                      }
                    >
                      Restore defaults
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={aiPending}
                      onClick={() =>
                        saveAiConfig.mutate({
                          prompts: { commitMessage: commitMessagePrompt },
                        })
                      }
                    >
                      {saveAiConfig.isPending
                        ? "Saving…"
                        : "Save commit prompt"}
                    </Button>
                  </div>
                </div>
              </section>

              <section data-testid="merge-ai-settings" className={settingsCard}>
                <SettingsHeader
                  icon={<Bot className="h-4 w-4" />}
                  title="Merge Resolver"
                  description="AI only prepares reviewable proposals. It never writes, stages, or continues an operation."
                />
                <div className="space-y-4 px-4 py-3 text-[12px]">
                  <fieldset className="flex flex-wrap gap-x-5 gap-y-2" disabled={aiPending}>
                    <legend className="sr-only">Merge Resolver model configuration</legend>
                    <label className="flex items-center gap-2">
                      <input type="radio" name="merge-ai-configuration" checked={mergeInheritsDefault} onChange={() => {
                        setMergeInheritsDefault(true);
                        setMergeApiKey("");
                      }} />
                      Use default AI configuration
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="radio" name="merge-ai-configuration" checked={!mergeInheritsDefault} onChange={() => {
                        setMergeInheritsDefault(false);
                        setMergeApiKey("");
                        if (!aiConfig?.mergeResolution) {
                          setMergeProvider(aiConfig?.provider ?? "openai");
                          setMergeModel(aiConfig?.model ?? "");
                        }
                      }} />
                      Use a dedicated model
                    </label>
                  </fieldset>
                  {mergeInheritsDefault ? (
                    <p className="rounded-lg bg-[var(--color-bg-tertiary)] px-3 py-2 text-[var(--color-text-secondary)]">
                      Inherits{" "}
                      {aiProviders.find(
                        (provider) => provider.id === aiConfig?.provider,
                      )?.label ?? "OpenAI"}{" "}
                      · {aiConfig?.model ?? "gpt-4o-mini"}
                      {" · Key: "}
                      {aiConfig?.apiKeySource ?? "missing"}. Future default
                      changes apply automatically.
                    </p>
                  ) : (
                    <>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="space-y-1">
                          <span className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                            Merge provider
                          </span>
                          <Select
                            ariaLabel="Merge provider"
                            value={mergeProvider}
                            onValueChange={(value) => {
                              const provider = value as AiProvider;
                              setMergeProvider(provider);
                              setMergeModel(
                                aiProviders.find(
                                  (option) => option.id === provider,
                                )?.defaultModel ?? "",
                              );
                              setMergeApiKey("");
                              setMergeApiKeyRevision(
                                (revision) => revision + 1,
                              );
                            }}
                            options={aiProviders.map((provider) => ({
                              value: provider.id,
                              label: provider.label,
                            }))}
                            disabled={aiPending}
                            className="w-full"
                          />
                        </label>
                        <div className="space-y-1">
                          <span className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                            Merge model
                          </span>
                          <AiModelCombobox
                            label="Merge AI model"
                            value={mergeModel}
                            onChange={setMergeModel}
                            models={mergeModelList}
                            isLoading={mergeModelsQuery.isFetching}
                            warning={
                              mergeModelsQuery.data?.warning ??
                              (mergeModelsQuery.error
                                ? formatAppError(mergeModelsQuery.error)
                                : null)
                            }
                            placeholder={selectedMergeProvider.defaultModel}
                            onRefresh={() => void mergeModelsQuery.refetch()}
                            disabled={aiPending}
                          />
                        </div>
                      </div>
                      <label className="block space-y-1">
                        <span className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                          {selectedMergeProvider.label} API key
                        </span>
                        <input
                          type="password"
                          autoComplete="off"
                          spellCheck={false}
                          value={mergeApiKey}
                          disabled={aiPending}
                          onChange={(event) => {
                            setMergeApiKey(event.target.value);
                            setMergeApiKeyRevision((revision) => revision + 1);
                          }}
                          placeholder={
                            selectedMergeProvider.apiKeySource === "environment"
                              ? "Configured via environment"
                              : selectedMergeProvider.apiKeySource ===
                                "keychain"
                                ? "Stored in OS keychain — leave blank to keep"
                                : "Paste this provider's API key"
                          }
                          className="giteye-input w-full text-[12px]"
                        />
                      </label>
                      <p className="text-[11px] text-[var(--color-text-muted)]">
                        Selected provider key:{" "}
                        {selectedMergeProvider.apiKeySource}. Keys are shared
                        securely per provider, never exported. Environment keys
                        take precedence. Missing credentials or provider errors
                        never switch to another provider.
                      </p>
                    </>
                  )}
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                      Merge resolution prompt
                    </span>
                    <textarea
                      value={conflictResolutionPrompt}
                      onChange={(event) =>
                        setConflictResolutionPrompt(event.target.value)
                      }
                      rows={5}
                      disabled={aiPending}
                      className="giteye-input min-h-24 w-full resize-y text-[12px] leading-relaxed"
                    />
                  </label>
                  <p className="text-[11px] text-[var(--color-text-muted)]">
                    Saved effective configuration:{" "}
                    {aiConfig?.effectiveMergeResolution.provider ?? "openai"} ·{" "}
                    {aiConfig?.effectiveMergeResolution.model ?? "gpt-4o-mini"}{" "}
                    · Key:{" "}
                    {aiConfig?.effectiveMergeResolution.apiKeySource ??
                      "missing"}
                  </p>
                  {aiErrorText ? (
                    <p className="text-[var(--color-danger)]">
                      {formatAppError(aiErrorText)}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={aiPending}
                      onClick={() =>
                        setConflictResolutionPrompt(
                          aiConfig?.defaultPrompts.conflictResolution ?? "",
                        )
                      }
                    >
                      Restore merge prompt
                    </Button>
                    {!mergeInheritsDefault && (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={
                          aiPending ||
                          selectedMergeProvider.apiKeySource !== "keychain"
                        }
                        onClick={() => saveMergeSettings(true)}
                      >
                        Clear provider key
                      </Button>
                    )}
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={
                        aiPending ||
                        (!mergeInheritsDefault && !mergeModel.trim())
                      }
                      onClick={() => saveMergeSettings()}
                    >
                      {saveAiConfig.isPending
                        ? "Saving…"
                        : "Save Merge Resolver"}
                    </Button>
                  </div>
                </div>
              </section>
            </>
          )}

          {activeTab === "security" && (
            <>
              <section data-testid="ssh-settings" className={settingsCard}>
                <SettingsHeader
                  icon={<KeyRound className="h-4 w-4" />}
                  title="SSH Keys"
                  description="Local keys used by git remotes and GitHub SSH authentication."
                />
                <div className="space-y-4 px-4 py-3 text-[12px]">
                  <div className="rounded-lg border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] px-3 py-2 text-[11px] text-[var(--color-text-muted)]">
                    Directory:{" "}
                    <span className="text-[var(--color-text-secondary)]">
                      {sshStatus?.sshDir ?? "~/.ssh"}
                    </span>
                    <span className="mx-2">·</span>
                    ssh-keygen:{" "}
                    <span
                      className={
                        sshStatus?.sshKeygenAvailable
                          ? "text-[var(--color-success)]"
                          : "text-[var(--color-danger)]"
                      }
                    >
                      {sshStatus?.sshKeygenAvailable ? "available" : "missing"}
                    </span>
                    <span className="mx-2">·</span>
                    agent:{" "}
                    <span
                      className={
                        sshStatus?.agentAvailable
                          ? "text-[var(--color-success)]"
                          : "text-[var(--color-warning)]"
                      }
                    >
                      {sshStatus?.agentAvailable
                        ? `${sshStatus.agentIdentities.length} loaded`
                        : "unavailable"}
                    </span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                    <label className="space-y-1">
                      <span className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                        Key filename
                      </span>
                      <input
                        value={sshKeyName}
                        onChange={(event) => setSshKeyName(event.target.value)}
                        placeholder="id_giteye"
                        className="giteye-input w-full text-xs"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                        Comment
                      </span>
                      <input
                        value={sshKeyComment}
                        onChange={(event) =>
                          setSshKeyComment(event.target.value)
                        }
                        placeholder="name@example.com"
                        className="giteye-input w-full text-xs"
                      />
                    </label>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={
                        sshPending ||
                        !sshStatus?.sshKeygenAvailable ||
                        !sshKeyName.trim()
                      }
                      onClick={createSshKey}
                      className="self-end"
                    >
                      Generate
                    </Button>
                  </div>

                  {sshStatus?.agentError ? (
                    <p className="text-[var(--color-warning)]">
                      {sshStatus.agentError}
                    </p>
                  ) : null}
                  {sshErrorText ? (
                    <p className="text-[var(--color-danger)]">
                      {formatAppError(sshErrorText)}
                    </p>
                  ) : null}

                  <div className="space-y-2">
                    {sshLoading ? (
                      <p className="text-[var(--color-text-muted)]">
                        Inspecting SSH keys…
                      </p>
                    ) : null}
                    {!sshLoading && sshStatus?.keys.length === 0 ? (
                      <p className="text-[var(--color-text-muted)]">
                        No public SSH keys found.
                      </p>
                    ) : null}
                    {sshStatus?.keys.map((key) => (
                      <SshKeyCard
                        key={key.publicKeyPath}
                        keyItem={key}
                        pending={sshPending}
                        copied={copiedSshKey === key.name}
                        onAddToAgent={() => addSshKeyToAgent.mutate(key.name)}
                        onCopyPublicKey={() => copyPublicSshKey(key)}
                      />
                    ))}
                  </div>
                  <p className="text-[11px] text-[var(--color-text-muted)]">Private keys stay on this device. Only public key content can be copied.</p>
                </div>
              </section>

              <section data-testid="https-credential-settings" className={settingsCard}>
                <SettingsHeader
                  icon={<ShieldCheck className="h-4 w-4" />}
                  title="Credential Helper"
                  description={repositoryName ? `HTTPS credential helpers for ${repositoryName}.` : "Git credential helpers for HTTPS remotes."}
                />
                <div className="space-y-4 px-4 py-3 text-[12px]">
                  {!settingsRepoPath ? (
                    <p className="text-[var(--color-text-muted)]">
                      Open a repository and enter Settings from its workspace to inspect its local credential helper.
                    </p>
                  ) : (
                    <>
                      <label className="space-y-1">
                        <span className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                          Local credential.helper
                        </span>
                        <input
                          value={credentialHelper}
                          onChange={(event) =>
                            setCredentialHelperInput(event.target.value)
                          }
                          placeholder={
                            credentialConfig?.globalHelpers[0] ??
                            "cache --timeout=3600"
                          }
                          className="giteye-input w-full text-xs"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {[
                          "cache --timeout=3600",
                          "store",
                          "libsecret",
                          "manager-core",
                        ].map((helper) => (
                          <Button
                            variant="ghost"
                            size="sm"
                            key={helper}
                            onClick={() => setCredentialHelperInput(helper)}
                            className="rounded-full font-mono"
                          >
                            {helper}
                          </Button>
                        ))}
                      </div>
                      <div className="rounded-lg border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] px-3 py-2 text-[11px] text-[var(--color-text-muted)]">
                        Effective helper:{" "}
                        <span className="font-mono text-[var(--color-text-secondary)]">
                          {credentialConfig?.effectiveHelpers.join(", ") ||
                            "unset"}
                        </span>
                        <span className="mx-2">·</span>
                        Global:{" "}
                        <span className="font-mono text-[var(--color-text-secondary)]">
                          {credentialConfig?.globalHelpers.join(", ") ||
                            "unset"}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--color-text-muted)]">
                        Shell-command helpers beginning with{" "}
                        <span className="font-mono">!</span> are rejected.
                        GitEye does not display or store credential secrets.
                      </p>
                      {authTestResult ? (
                        <div
                          className={cn(
                            "rounded-lg border p-3 text-[11px]",
                            authTestResult.success
                              ? "border-[var(--color-success)]/30 bg-[var(--color-success)]/5 text-[var(--color-success)]"
                              : "border-[var(--color-warning)]/30 bg-[var(--color-warning)]/5 text-[var(--color-warning)]",
                          )}
                        >
                          {authTestResult.message}
                        </div>
                      ) : null}
                      {credentialErrorText ? (
                        <p className="text-[var(--color-danger)]">
                          {formatAppError(credentialErrorText)}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap justify-between gap-2">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={
                              credentialPending ||
                              testAuthMutation.isPending ||
                              clearCredentialCacheMutation.isPending
                            }
                            onClick={() => {
                              setAuthTestResult(null);
                              testAuthMutation.mutate(settingsRepoPath);
                            }}
                            title="Attempt a silent remote authentication check"
                          >
                            <Radio className="h-3.5 w-3.5" />
                            {testAuthMutation.isPending
                              ? "Testing…"
                              : "Test Auth"}
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={
                              credentialPending ||
                              clearCredentialCacheMutation.isPending ||
                              testAuthMutation.isPending
                            }
                            onClick={() => {
                              setAuthTestResult(null);
                              clearCredentialCacheMutation.mutate(settingsRepoPath);
                            }}
                            title="Clear cached credentials for the origin remote host"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {clearCredentialCacheMutation.isPending
                              ? "Clearing…"
                              : "Clear Cache"}
                          </Button>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={credentialPending}
                            onClick={clearCredentialHelper}
                          >
                            Use global
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={credentialPending}
                            onClick={saveCredentialHelper}
                          >
                            Save helper
                          </Button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </section>
            </>
          )}

          {activeTab === "general" && (
            <>
              <section data-testid="background-pr-settings" className={settingsCard}>
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <div>
                    <div className="text-[13px] font-medium text-[var(--color-text-primary)]">
                      Background pull request loading
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--color-text-muted)]">
                      Connect to GitHub and preload pull request metadata
                      whenever a repository opens.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={backgroundPullRequestLoading}
                    onClick={() =>
                      setBackgroundPullRequestLoading(
                        !backgroundPullRequestLoading,
                      )
                    }
                    className={cn(
                      "relative h-6 w-11 shrink-0 rounded-full border transition-colors",
                      backgroundPullRequestLoading
                        ? "border-[var(--color-accent)] bg-[var(--color-accent)]"
                        : "border-[var(--color-border)] bg-[var(--color-bg-tertiary)]",
                    )}
                  >
                    <span
                      className={cn(
                        "absolute left-0.5 top-0.5 h-4.5 w-4.5 rounded-full bg-white shadow-sm transition-transform",
                        backgroundPullRequestLoading
                          ? "translate-x-5"
                          : "translate-x-0",
                      )}
                    />
                    <span className="sr-only">
                      Load pull requests in the background
                    </span>
                  </button>
                </div>
              </section>

              <CliSetupControls />
              <ExternalEditorSettings />

              <section data-testid="identity-settings" className={settingsCard}>
                <SettingsHeader
                  icon={<User className="h-4 w-4" />}
                  title={repositoryName ? `Identity · ${repositoryName}` : "Identity"}
                  description="Git author information for commits."
                />
                <div className="space-y-4 px-4 py-3 text-[12px]">
                  {!settingsRepoPath ? (
                    <p className="text-[var(--color-text-muted)]">
                      Open a repository and enter Settings from its workspace to inspect its local Git identity.
                    </p>
                  ) : (
                    <>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="space-y-1">
                          <span className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                            Local user.name
                          </span>
                          <input
                            value={localName}
                            onChange={(event) =>
                              setLocalName(event.target.value)
                            }
                            placeholder={
                              gitIdentity?.globalName ?? "Global name not set"
                            }
                            className="giteye-input w-full text-xs"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                            Local user.email
                          </span>
                          <input
                            value={localEmail}
                            onChange={(event) =>
                              setLocalEmail(event.target.value)
                            }
                            placeholder={
                              gitIdentity?.globalEmail ?? "Global email not set"
                            }
                            className="giteye-input w-full text-xs"
                          />
                        </label>
                      </div>
                      <div className="rounded-lg border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] px-3 py-2 text-[11px] text-[var(--color-text-muted)]">
                        Effective author:{" "}
                        <span className="text-[var(--color-text-secondary)]">
                          {gitIdentity?.effectiveName ?? "unset"}
                        </span>{" "}
                        ·{" "}
                        <span className="text-[var(--color-text-secondary)]">
                          {gitIdentity?.effectiveEmail ?? "unset"}
                        </span>
                      </div>
                      {identityErrorText ? (
                        <p className="text-[var(--color-danger)]">
                          {formatAppError(identityErrorText)}
                        </p>
                      ) : null}
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={identityPending}
                          onClick={clearIdentity}
                        >
                          Use global
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={identityPending}
                          onClick={saveIdentity}
                        >
                          Save local identity
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </section>

              <section data-testid="settings-backup" className={settingsCard}>
                <SettingsHeader
                  icon={<Download className="h-4 w-4" />}
                  title="Export / Import"
                  description="Back up and restore your GitEye settings."
                />
                <div className="space-y-4 px-4 py-3 text-[12px]">
                  <p className="text-[var(--color-text-secondary)]">
                    Export settings includes your theme, diff mode, background
                    pull request loading preference, AI provider/model and
                    prompts, recent repositories, and favorites. API keys, SSH
                    private keys, and credential secrets are never exported.
                  </p>
                  {exportImportMessage ? (
                    <div className="rounded-lg border border-[var(--color-accent)]/30 bg-[var(--color-accent)]/5 p-3 text-[11px] text-[var(--color-accent)]">
                      {exportImportMessage}
                    </div>
                  ) : null}
                  <div className="flex gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={
                        exportMutation.isPending || importMutation.isPending
                      }
                      onClick={() => {
                        setExportImportMessage(null);
                        exportMutation.mutate();
                      }}
                    >
                      <Download className="h-3.5 w-3.5" />
                      {exportMutation.isPending
                        ? "Exporting…"
                        : "Export Settings"}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={
                        exportMutation.isPending || importMutation.isPending
                      }
                      onClick={() => {
                        setExportImportMessage(null);
                        importMutation.mutate();
                      }}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {importMutation.isPending
                        ? "Importing…"
                        : "Import Settings"}
                    </Button>
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
      </div>
    </div>
  );
}

function SshKeyCard({
  keyItem,
  pending,
  copied,
  onAddToAgent,
  onCopyPublicKey,
}: {
  keyItem: SshKey;
  pending: boolean;
  copied: boolean;
  onAddToAgent: () => void;
  onCopyPublicKey: () => void;
}) {
  return (
    <div className="space-y-2 rounded-lg border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[12px] font-semibold text-[var(--color-text-primary)]">
              {keyItem.name}
            </span>
            {keyItem.loadedInAgent ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-success-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-success)]">
                <ShieldCheck className="h-3 w-3" />
                agent
              </span>
            ) : null}
            {keyItem.keyType ? (
              <span className="text-[10px] uppercase text-[var(--color-text-muted)]">
                {keyItem.keyType}
              </span>
            ) : null}
          </div>
          <div className="mt-1 truncate text-[11px] text-[var(--color-text-muted)]">
            {keyItem.fingerprint ?? "Fingerprint unavailable"}
          </div>
          <div className="truncate text-[11px] text-[var(--color-text-muted)]">
            {keyItem.comment ?? keyItem.publicKeyPath}
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={
              pending || !keyItem.hasPrivateKey || keyItem.loadedInAgent
            }
            onClick={onAddToAgent}
          >
            Add to agent
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={!keyItem.publicKey}
            onClick={onCopyPublicKey}
          >
            <Copy className="h-3 w-3" />
            {copied ? "Copied" : "Copy public key"}
          </Button>
        </div>
      </div>
      {keyItem.publicKey ? (
        <textarea
          readOnly
          value={keyItem.publicKey}
          rows={2}
          aria-label={`${keyItem.name} public key`}
          className="giteye-input w-full resize-none font-mono text-[11px] text-[var(--color-text-muted)]"
        />
      ) : null}
    </div>
  );
}

function SettingsHeader({
  icon,
  title,
  description,
}: {
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="flex items-start gap-2 border-b border-[var(--color-border-muted)] px-4 py-3">
      <div className="mt-0.5 flex shrink-0 items-center justify-center text-[var(--color-text-muted)]">
        {icon}
      </div>
      <div>
        <h3 className="text-[13px] font-semibold text-[var(--color-text-primary)]">
          {title}
        </h3>
        <p className="text-[11px] text-[var(--color-text-muted)]">
          {description}
        </p>
      </div>
    </div>
  );
}

function ThemeButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-pressed={active}
      onClick={onClick}
      icon={icon}
      className={cn(
        "h-auto flex-col items-stretch justify-center gap-2 p-[var(--space-3)] text-xs font-medium transition-colors",
        active
          ? "border-[var(--color-border-accent)] bg-[var(--color-bg-selected-muted)] text-[var(--color-text-primary)]"
          : "text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]",
      )}
    >
      {children}
    </Button>
  );
}

function ThemePreview({ dark, system = false }: { dark: boolean; system?: boolean }) {
  return <span aria-hidden="true" className={cn("flex h-[calc(var(--size-control)*2.5)] w-full gap-2 overflow-hidden rounded border border-[var(--color-border-muted)] p-2", dark ? "bg-[#29242f]" : "bg-[#f8f5fa]")}>
    <span className={cn("w-1/4 rounded-sm", dark ? "bg-[#44374e]" : "bg-[#e2d8ed]")} />
    <span className="flex flex-1 flex-col gap-2 pt-1">
      {[100, 72, 84, 55].map((width) => <span key={width} className={cn("h-1.5 rounded-sm", dark ? "bg-[#86768e]" : "bg-[#c2b3cc]")} style={{ width: `${width}%` }} />)}
      {system && <Monitor className={cn("h-3 w-3 self-end", dark ? "text-[#c2b3cc]" : "text-[#65546e]")} />}
    </span>
  </span>;
}

function DiffPreview({ split }: { split: boolean }) {
  return <span aria-hidden="true" className={cn("grid h-[calc(var(--size-control)*1.75)] gap-1 rounded border border-[var(--color-border-muted)] bg-[var(--color-bg-primary)] p-2", split && "grid-cols-2")}>
    {Array.from({ length: split ? 6 : 3 }, (_, index) => <span key={index} className={cn("h-2 rounded-sm", index % 3 === 1 ? "bg-[var(--color-danger)]/15" : "bg-[var(--color-success)]/15")} />)}
  </span>;
}
