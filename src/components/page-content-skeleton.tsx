"use client";

import { Box, CircularProgress, Typography } from "@mui/material";

/** Lightweight loading state constrained to the page content area. */
export function PageContentSkeleton() {
  return (
    <Box
      role="status"
      aria-live="polite"
      aria-busy="true"
      sx={{
        minHeight: { xs: 220, sm: 280 },
        width: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexDirection: "column",
        gap: 1.5,
        color: "text.secondary",
      }}
    >
      <CircularProgress size={30} thickness={4} color="primary" />
      <Typography variant="body2" color="text.secondary">Loading…</Typography>
    </Box>
  );
}
