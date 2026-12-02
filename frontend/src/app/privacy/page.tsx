import type { Metadata } from "next";
import { ArrowBackRounded, BackupOutlined, LockOutlined, StorageRounded } from "@mui/icons-material";
import { Box, Button, Grid, Paper, Stack, Typography } from "@mui/material";

export const metadata: Metadata = { title: "Privacy Policy" };

const sections = [
  {
    icon: <StorageRounded />,
    title: "Local storage",
    paragraphs: [
      "BudgetNest stores financial records in IndexedDB in the browser profile where you use the app. Normal use does not require a BudgetNest account, Express API, Supabase database, or hosted financial-data service.",
      "People with access to your unlocked device and browser profile may be able to access the local app data. Use your device's security controls and avoid using BudgetNest on a shared or public browser profile.",
      "Clearing browser site data, removing the browser profile, or losing the device may permanently remove local records. Export backups regularly and keep them somewhere private."
    ],
  },
  {
    icon: <LockOutlined />,
    title: "Information you enter",
    paragraphs: [
      "You may enter account names, balances, income, expenses, transfers, budgets, savings goals, loans, repayments, subscriptions, schedules, and activity history. These records are used by the app to calculate and display your financial workspace.",
      "BudgetNest does not connect to your bank or e-wallet, fetch balances from financial institutions, initiate payments, or ask for bank passwords, card PINs, or banking credentials. Do not put secrets in descriptions or notes.",
      "The web application may load its static application assets from its hosting provider. This is separate from storing your financial records in a BudgetNest backend."
    ],
  },
  {
    icon: <BackupOutlined />,
    title: "Backups and external services",
    paragraphs: [
      "You can export a complete versioned JSON backup and transaction CSV files from Settings. Exported files may contain sensitive financial information; protect them and delete copies you no longer need.",
      "Optional Google Drive backup is an external feature and is not needed for normal local use. If you connect it, Google handles its own account, authorization, and data policies. Review the permissions and backup status before use.",
      "A backup file stored outside this browser is governed by the security and retention controls of the location where you choose to keep it."
    ],
  },
  {
    icon: <StorageRounded />,
    title: "Retention and deletion",
    paragraphs: [
      "Your local records remain in the browser profile until you delete them through available app controls or clear the browser's site data. Browser and device backups may retain separate copies.",
      "BudgetNest does not maintain a central user account or hosted financial-record database for ordinary app use. Removing the app from a device does not necessarily remove exported backup files or copies held by your browser or operating-system backup tools."
    ],
  },
];

export default function PrivacyPage() {
  return (
    <Stack spacing={3}>
      <Box>
        <Button href="/about" startIcon={<ArrowBackRounded />} color="inherit" sx={{ mb: 1 }}>Back to About & Help</Button>
        <Typography variant="h4" fontWeight={700} letterSpacing={-0.8}>Privacy policy</Typography>
        <Typography color="text.secondary" sx={{ mt: 0.7 }}>How BudgetNest stores local records and how you can protect your data.</Typography>
      </Box>
      <Paper variant="outlined" sx={{ p: { xs: 2.5, md: 3 }, borderRadius: 1.5 }}>
        <Typography variant="body2" color="text.secondary" lineHeight={1.8}>
          <strong>Last updated: December 2, 2026.</strong> This product notice describes the intended local-first behavior of BudgetNest. It is not legal advice.
        </Typography>
      </Paper>
      <Grid container spacing={2}>
        {sections.map(section => (
          <Grid key={section.title} size={{ xs: 12, md: 6 }}>
            <Paper variant="outlined" sx={{ height: "100%", p: { xs: 2.5, md: 3 }, borderRadius: 2, display: "flex", flexDirection: "column" }}>
              <Stack direction="row" spacing={1.2} alignItems="center" sx={{ mb: 1.5 }}>
                <Box sx={{ width: 40, height: 40, borderRadius: 1.25, display: "grid", placeItems: "center", bgcolor: "action.hover", color: "primary.main", flexShrink: 0 }}>{section.icon}</Box>
                <Typography variant="h6" fontWeight={700}>{section.title}</Typography>
              </Stack>
              <Stack spacing={1.4} sx={{ flexGrow: 1 }}>
                {section.paragraphs.map(paragraph => <Typography key={paragraph} variant="body2" color="text.secondary" lineHeight={1.8}>{paragraph}</Typography>)}
              </Stack>
            </Paper>
          </Grid>
        ))}
      </Grid>
      <Paper sx={{ p: { xs: 2.5, md: 3 }, borderRadius: 1.5, bgcolor: "action.hover" }}>
        <Typography fontWeight={700}>Protect your backups</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, lineHeight: 1.8 }}>
          Keep JSON and CSV exports in a private location. Anyone who obtains an unprotected export may be able to read the financial information it contains.
        </Typography>
        <Button href="/settings" variant="outlined" sx={{ mt: 1.5 }}>Open Settings</Button>
      </Paper>
    </Stack>
  );
}
