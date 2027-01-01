import {
  UpmadeWorkspace,
  type IUpmadeUser,
  type UpmadeLoginConfig,
} from "@upmade/react-editor";
import { createSeedObjects } from "../../getting-started/seed-objects";

export const loginConfig: UpmadeLoginConfig = {
  title: "Sign in",
  providers: [
    { name: "google", icon: "google", label: "Continue with Google" },
    { name: "facebook", icon: "facebook", label: "Continue with Facebook" },
    { name: "github", icon: "github", label: "Continue with GitHub" },
  ],
};

export const currentUser: IUpmadeUser = {
  id: "user-current-1",
  displayName: "Ada Lovelace",
  email: "ada@example.com",
  oauthProvider: "demo",
  color: "#6fc3ff",
  isGuest: false,
};

export const collaborators: IUpmadeUser[] = [
  { id: "user-collaborator-1", displayName: "Grace Hopper", email: "grace@example.com", oauthProvider: "demo", color: "#b79cff", isGuest: false },
  { id: "user-collaborator-2", displayName: "Katherine Johnson", email: "katherine@example.com", oauthProvider: "demo", color: "#ffd60a", isGuest: false },
  { id: "user-collaborator-3", displayName: "Margaret Hamilton", email: "margaret@example.com", oauthProvider: "demo", color: "#ff9f5a", isGuest: false },
];

export function createUserManagementWorkspaces(): UpmadeWorkspace[] {
  return [new UpmadeWorkspace({ objects: createSeedObjects() })];
}

export function createAuthenticatedUser(provider: string): IUpmadeUser {
  return {
    id: `user-${provider}-1`,
    displayName: "Ada Lovelace",
    color: "#6fc3ff",
    isGuest: false,
  };
}