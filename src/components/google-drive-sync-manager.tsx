"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Paper, Stack, Typography } from "@mui/material";
import { BackupRounded } from "@mui/icons-material";
import { PortableGoogleDriveBackup } from "@/components/portable-google-drive-backup";

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(options: {
            client_id: string;
            scope: string;
            callback: (response: { access_token?: string; error?: string }) => void;
          }): { requestAccessToken(options?: { prompt?: string }): void };
        };
      };
    };
  }
}

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID ?? "";

export function GoogleDriveSyncManager() {
  const [token, setToken] = useState("");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);
  const client = useRef<{ requestAccessToken(options?: { prompt?: string }): void } | null>(null);

  useEffect(() => {
    let active = true;
    const initialize = () => {
      if (!active || !window.google?.accounts.oauth2) return;
      setReady(true);
      if (!CLIENT_ID) return;

      client.current = window.google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: "https://www.googleapis.com/auth/drive.appdata",
        callback: response => {
          if (response.error || !response.access_token) {
            setError(response.error || "Google authorization failed.");
            return;
          }
          setToken(response.access_token);
          setConnected(true);
          setError("");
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

    return () => {
      active = false;
      script.remove();
    };
  }, []);

  function connect() {
    if (!CLIENT_ID) {
      setError("Configure NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID in the frontend environment first.");
      return;
    }
    if (!client.current) {
      setError("Google sign-in is still loading. Please try again.");
      return;
    }
    client.current.requestAccessToken({ prompt: "consent" });
  }

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, borderRadius: 1.5 }}>
      <Stack spacing={2}>
        <Stack direction="row" spacing={1.2} alignItems="center">
          <BackupRounded color="primary" />
          <Stack spacing={0.25}>
            <Typography variant="h6" fontWeight={700}>Google Drive backup</Typography>
            <Typography variant="body2" color="text.secondary">
              Manually upload or restore your BudgetNest backup. Google Drive is used only as backup storage.
            </Typography>
          </Stack>
        </Stack>

        {error && <Alert severity="error" onClose={() => setError("")}>{error}</Alert>}
        {!token && (
          <Button variant="outlined" onClick={connect} disabled={!ready}>
            Connect Google Drive
          </Button>
        )}
        {connected && <Alert severity="success">Google Drive connected for this session.</Alert>}
        {token && <PortableGoogleDriveBackup token={token} />}
      </Stack>
    </Paper>
  );
}
