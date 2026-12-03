"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Box, Button, CircularProgress, Paper, Snackbar, Stack, Typography } from "@mui/material";
import { Google, LinkOffRounded } from "@mui/icons-material";
import { PortableGoogleDriveBackup } from "@/components/portable-google-drive-backup";
import { clearGoogleDriveSession, getGoogleDriveSession, setGoogleDriveSession, revokeGoogleDriveSession } from "@/sync/google-drive-session";

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(options: {
            client_id: string;
            scope: string;
            callback: (response: { access_token?: string; error?: string; expires_in?: number }) => void;
          }): { requestAccessToken(options?: { prompt?: string }): void };
          revoke(token: string, callback?: () => void): void;
        };
      };
    };
  }
}

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID ?? "";
const GOOGLE_DRIVE_STATUS_EVENT = "budgetnest:google-drive-status";
const GOOGLE_DRIVE_DISCONNECT_EVENT = "budgetnest:google-drive-disconnect";

export function GoogleDriveSyncManager() {
  const [token, setToken] = useState(() => getGoogleDriveSession().token);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<{ severity: "success" | "error"; message: string } | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(() => getGoogleDriveSession().expiresAt);
  const [expired, setExpired] = useState(() => !getGoogleDriveSession().token);
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const client = useRef<{ requestAccessToken(options?: { prompt?: string }): void } | null>(null);

  useEffect(() => {
    let active = true;
    const initialize = () => {
      if (!active || !window.google?.accounts.oauth2) return;
      setReady(true);
      if (!CLIENT_ID) return;
      client.current = window.google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: "https://www.googleapis.com/auth/drive.file openid email",
        callback: async response => {
          if (response.error || !response.access_token) {
            setConnecting(false);
            const message = response.error || "Google authorization failed. Please try connecting again.";
            setError(message);
            setToast({ severity: "error", message: `Failed to connect to Google Drive: ${message}` });
            return;
          }
          try {
            const profileResponse = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
              headers: { Authorization: `Bearer ${response.access_token}` },
            });
            if (!profileResponse.ok) throw new Error("Google connected, but the account email could not be retrieved.");
            const profile = await profileResponse.json() as { email?: string };
            const email = typeof profile.email === "string" ? profile.email : "";
            const tokenExpiresAt = Date.now() + (response.expires_in ?? 3600) * 1000;
            setToken(response.access_token);
            setGoogleDriveSession(response.access_token, email, tokenExpiresAt);
            setExpiresAt(tokenExpiresAt);
            setExpired(false);
            setError("");
            setToast({ severity: "success", message: email ? `Connected to Google Drive as ${email}.` : "Connected to Google Drive successfully." });
          } catch (cause) {
            const message = cause instanceof Error ? cause.message : "Unable to verify the connected Google account.";
            setError(message);
            setToast({ severity: "error", message: `Failed to connect to Google Drive: ${message}` });
          } finally {
            setConnecting(false);
          }
        },
      });
    };

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = initialize;
    document.head.appendChild(script);
    if (window.google?.accounts.oauth2) initialize();
    return () => { active = false; script.remove(); };
  }, []);

  useEffect(() => {
    if (expiresAt === null) return;
    const remaining = Math.max(0, expiresAt - Date.now());
    const timeoutId = window.setTimeout(() => {
      setExpired(true);
      clearGoogleDriveSession();
    }, remaining);
    return () => window.clearTimeout(timeoutId);
  }, [expiresAt]);

  useEffect(() => {
    const handleSessionStatus = (event: Event) => {
      const connected = (event as CustomEvent<{ connected?: boolean }>).detail?.connected === true;
      if (!connected) {
        setToken("");
        setExpiresAt(null);
        setExpired(false);
      }
    };
    window.addEventListener(GOOGLE_DRIVE_STATUS_EVENT, handleSessionStatus);
    return () => window.removeEventListener(GOOGLE_DRIVE_STATUS_EVENT, handleSessionStatus);
  }, []);

  useEffect(() => {
    const disconnect = async () => {
      setDisconnecting(true);
      await Promise.all([
        revokeGoogleDriveSession(),
        new Promise<void>((resolve) => window.setTimeout(resolve, 650)),
      ]);
      setToken("");
      setExpiresAt(null);
      setExpired(false);
      setError("");
      setToast({ severity: "success", message: "Google Drive disconnected successfully." });
      setDisconnecting(false);
    };
    window.addEventListener(GOOGLE_DRIVE_DISCONNECT_EVENT, disconnect);
    return () => window.removeEventListener(GOOGLE_DRIVE_DISCONNECT_EVENT, disconnect);
  }, [token]);

  function connect() {
    if (!CLIENT_ID) {
      const message = "Configure NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID in the frontend environment first.";
      setError(message);
      setToast({ severity: "error", message: `Failed to connect to Google Drive: ${message}` });
      return;
    }
    if (!client.current) {
      const message = "Google authorization is still loading. Please try again.";
      setError(message);
      setToast({ severity: "error", message: `Failed to connect to Google Drive: ${message}` });
      return;
    }
    setConnecting(true);
    try {
      client.current.requestAccessToken();
    } catch {
      setConnecting(false);
      const message = "Google authorization could not be started. Please try again.";
      setError(message);
      setToast({ severity: "error", message: `Failed to connect to Google Drive: ${message}` });
    }
  }

  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 1.5, minWidth: 0 }}>
      <Stack spacing={1.5}>
        <Box>
          <Stack direction="row" spacing={1.2} alignItems="center" justifyContent="space-between">
            <Stack direction="row" spacing={1.2} alignItems="center">
              <Google color="primary" />
              <Typography variant="subtitle1" fontWeight={700}>Google Drive</Typography>
            </Stack>
            {token && !expired && (
              <Button
                size="small"
                color="inherit"
                startIcon={disconnecting ? <CircularProgress size={14} /> : <LinkOffRounded />}
                disabled={disconnecting || connecting}
                onClick={() => window.dispatchEvent(new Event(GOOGLE_DRIVE_DISCONNECT_EVENT))}
              >
                {disconnecting ? "Disconnecting…" : "Disconnect"}
              </Button>
            )}
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Save backups to your own Google Drive or import a backup you saved there.
          </Typography>
        </Box>
        {error && <Alert severity="error" onClose={() => setError("")}>{error}</Alert>}
        {!token || expired ? (
          <Button variant="outlined" startIcon={connecting ? <CircularProgress size={16} /> : <Google />} onClick={connect} disabled={!ready || connecting || disconnecting}>
            {connecting ? "Connecting to Google…" : token ? "Reconnect Google Drive" : "Connect Google Drive"}
          </Button>
        ) : (
          <>
            <PortableGoogleDriveBackup token={token} />
          </>
        )}
      </Stack>
      <Snackbar open={Boolean(toast)} autoHideDuration={4500} onClose={() => setToast(null)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
        {toast ? <Alert severity={toast.severity} variant="filled" onClose={() => setToast(null)} sx={{ width: "100%" }}>{toast.message}</Alert> : undefined}
      </Snackbar>
    </Paper>
  );
}
