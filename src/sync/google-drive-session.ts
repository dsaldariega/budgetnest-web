"use client";

export const GOOGLE_DRIVE_STATUS_EVENT = "budgetnest:google-drive-status";

let accessToken = "";
let connectedEmail = "";

export function setGoogleDriveSession(token: string, email: string) {
  accessToken = token;
  connectedEmail = email;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(GOOGLE_DRIVE_STATUS_EVENT, {
      detail: { connected: true, email },
    }));
  }
}

export function getGoogleDriveSession() {
  return { token: accessToken, email: connectedEmail };
}

export function clearGoogleDriveSession() {
  accessToken = "";
  connectedEmail = "";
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
