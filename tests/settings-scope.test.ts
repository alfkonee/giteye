import { afterEach, beforeEach, expect, test } from "bun:test";
import { useAppStore, type AppStore } from "../src/stores/app-store";

const first = "/fixtures/first";
const second = "/fixtures/second";
const state = useAppStore.getState;

let previous: AppStore;
beforeEach(() => {
  previous = state();
  useAppStore.setState(useAppStore.getInitialState(), true);
});
afterEach(() => useAppStore.setState(previous, true));

test("Settings from a repository keeps local scope without an active repository route", () => {
  state().setActiveRepoPath(first);
  state().setSelectedBranchName("topic");
  state().setGlobalView("settings");

  expect(state().route).toEqual({ area: "global", view: "settings", sourceRepoPath: first });
  expect(state().activeRepoPath).toBeNull();
  expect(state().selected.repositoryPath).toBeNull();
  expect(state().selectedBranchName).toBeNull();
});

test("Settings entered from Repo Hub stays unscoped even with repositories open", () => {
  state().setActiveRepoPath(first);
  state().setGlobalView("settings");
  state().setGlobalView("repo-hub");
  state().setGlobalView("settings");

  expect(state().openRepoPaths).toEqual([first]);
  expect(state().route).toEqual({ area: "global", view: "settings" });
});

test("the Security shortcut scopes Settings to the newly selected repository", () => {
  state().setActiveRepoPath(first);
  state().setGlobalView("settings");
  state().setActiveRepoPath(second);
  state().openGlobalSecuritySettings();

  expect(state().route).toEqual({ area: "global", view: "settings", section: "security", sourceRepoPath: second });
  expect(state().activeRepoPath).toBeNull();
});

test("closing the scoped repository keeps Settings open without falling back to a different repository", () => {
  state().setActiveRepoPath(second);
  state().setActiveRepoPath(first);
  state().openGlobalSecuritySettings();
  state().closeRepoPath(first);

  expect(state().openRepoPaths).toEqual([second]);
  expect(state().route).toEqual({ area: "global", view: "settings", section: "security" });
  expect(state().activeRepoPath).toBeNull();
  state().setGlobalView("settings");
  expect(state().route).toEqual({ area: "global", view: "settings" });
});
