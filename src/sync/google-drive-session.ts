"use client";

export const GOOGLE_DRIVE_STATUS_EVENT = "budgetnest:google-drive-status";

let accessToken = "";
let connectedEmail = "";
let expiresAt: number | null = null;
let expiryTimer: ReturnType<typeof setTimeout> | undefined;

export function setGoogleDriveSession(token: string, email: string, tokenExpiresAt: number) {
  if (expiryTimer) clearTimeout(expiryTimer);
  accessToken = token;
  connectedEmail = email;
  expiresAt = tokenExpiresAt;
  expiryTimer = setTimeout(() => clearGoogleDriveSession(), Math.max(0, tokenExpiresAt - Date.now()));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(GOOGLE_DRIVE_STATUS_EVENT, {
      detail: { connected: true, email },
    }));
  }
}

export function getGoogleDriveSession() {
  return { token: accessToken, email: connectedEmail, expiresAt };
}

export function clearGoogleDriveSession() {
  if (expiryTimer) clearTimeout(expiryTimer);
  expiryTimer = undefined;
  accessToken = "";
  connectedEmail = "";
  expiresAt = null;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(GOOGLE_DRIVE_STATUS_EVENT, {
      detail: { connected: false, email: "" },
    }));
  }
}

export function revokeGoogleDriveSession(): Promise<void> {
  const token = accessToken;
  clearGoogleDriveSession();
  if (!token || typeof window === "undefined" || !window.google?.accounts.oauth2) {
    return Promise.resolve();
  }

  return new Promise(resolve => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    try {
      window.google.accounts.oauth2.revoke(token, finish);
      window.setTimeout(finish, 1200);
    } catch {
      finish();
    }
  });
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          revoke(token: string, callback?: () => void): void;
        };
      };
    };
  }
}
