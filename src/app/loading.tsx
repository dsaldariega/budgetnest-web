import { Box, CircularProgress, Stack, Typography } from "@mui/material";

export default function Loading() {
  return (
    <Box
      role="status"
      aria-live="polite"
      sx={{
        minHeight: "calc(100vh - 190px)",
        display: "grid",
        placeItems: "center",
      }}
    >
      <Stack alignItems="center" spacing={2}>
        <CircularProgress color="primary" size={34} />
        <Typography color="text.secondary" fontWeight={550}>
          Loading your workspace…
        </Typography>
      </Stack>
    </Box>
  );
}
