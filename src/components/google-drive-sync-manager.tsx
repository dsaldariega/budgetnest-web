"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Box, Button, Paper, Snackbar, Stack, Typography } from "@mui/material";
import { Google, LinkOffRounded } from "@mui/icons-material";
import { PortableGoogleDriveBackup } from "@/components/portable-google-drive-backup";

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
  const [token, setToken] = useState("");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<{ severity: "success" | "error"; message: string } | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [expired, setExpired] = useState(false);
  const client = useRef<{ requestAccessToken(options?: { prompt?: string }): void } | null>(null);

  useEffect(() => {
    let active = true;
    const initialize = () => {
      if (!active || !window.google?.accounts.oauth2) return;
      setReady(true);
      if (!CLIENT_ID) return;
      client.current = window.google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: "https://www.googleapis.com/auth/drive.file",
        callback: response => {
          if (response.error || !response.access_token) {
            const message = response.error || "Google authorization failed. Please try connecting again.";
            setError(message);
            setToast({ severity: "error", message: `Failed to connect to Google Drive: ${message}` });
            return;
          }
          setToken(response.access_token);
          setExpiresAt(Date.now() + (response.expires_in ?? 3600) * 1000);
          setExpired(false);
          setError("");
          setToast({ severity: "success", message: "Connected to Google Drive successfully." });
          window.dispatchEvent(new CustomEvent(GOOGLE_DRIVE_STATUS_EVENT, { detail: { connected: true } }));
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
      window.dispatchEvent(new CustomEvent(GOOGLE_DRIVE_STATUS_EVENT, { detail: { connected: false } }));
    }, remaining);
    return () => window.clearTimeout(timeoutId);
  }, [expiresAt]);

  useEffect(() => {
    const disconnect = () => {
      const activeToken = token;
      if (activeToken && window.google?.accounts.oauth2) {
        window.google.accounts.oauth2.revoke(activeToken, () => {});
      }
      setToken("");
      setExpiresAt(null);
      setExpired(false);
      setError("");
      window.dispatchEvent(new CustomEvent(GOOGLE_DRIVE_STATUS_EVENT, { detail: { connected: false } }));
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
    client.current.requestAccessToken();
  }

  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 1.5, minWidth: 0, height: "100%" }}>
      <Stack spacing={2}>
        <Box>
          <Stack direction="row" spacing={1.2} alignItems="center" justifyContent="space-between">
            <Stack direction="row" spacing={1.2} alignItems="center">
              <Google color="primary" />
              <Typography variant="h6" fontWeight={700}>Google Drive</Typography>
            </Stack>
            {token && !expired && (
              <Button
                size="small"
                color="inherit"
                startIcon={<LinkOffRounded />}
                onClick={() => window.dispatchEvent(new Event(GOOGLE_DRIVE_DISCONNECT_EVENT))}
              >
                Disconnect
              </Button>
            )}
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Save backups to your own Google Drive or import a backup you saved there.
          </Typography>
        </Box>
        {error && <Alert severity="error" onClose={() => setError("")}>{error}</Alert>}
        {!token || expired ? (
          <Button variant="outlined" startIcon={<Google />} onClick={connect} disabled={!ready}>
            {token ? "Reconnect Google Drive" : "Connect Google Drive"}
          </Button>
        ) : (
          <>
            <Alert severity="success">Google Drive is connected for this session.</Alert>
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
