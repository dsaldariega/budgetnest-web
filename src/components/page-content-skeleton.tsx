"use client";

import { Box, Skeleton, Stack } from "@mui/material";

/** Content-only loading placeholder used while a destination page is prepared. */
export function PageContentSkeleton() {
  return (
    <Stack spacing={{ xs: 2, sm: 2.5 }} role="status" aria-live="polite" aria-label="Loading page content" aria-busy="true">
      <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "stretch", sm: "center" }} justifyContent="space-between" spacing={1.5}>
        <Box sx={{ flex: 1 }}>
          <Skeleton variant="text" width="min(260px, 65%)" height={38} />
          <Skeleton variant="text" width="min(420px, 90%)" height={24} />
        </Box>
        <Skeleton variant="rounded" width={132} height={40} sx={{ borderRadius: 1.5 }} />
      </Stack>

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "repeat(4, minmax(0, 1fr))" }, gap: { xs: 1.25, sm: 2 } }}>
        {Array.from({ length: 4 }).map((_, index) => (
          <Box key={index} sx={{ p: { xs: 1.5, sm: 2 }, minWidth: 0, border: 1, borderColor: "divider", borderRadius: 2, bgcolor: "background.paper" }}>
            <Skeleton variant="text" width="58%" height={20} />
            <Skeleton variant="text" width="76%" height={34} />
            <Skeleton variant="text" width="44%" height={18} />
          </Box>
        ))}
      </Box>

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1.4fr) minmax(280px, 1fr)" }, gap: { xs: 1.5, sm: 2 } }}>
        <Box sx={{ p: { xs: 1.5, sm: 2.25 }, minWidth: 0, border: 1, borderColor: "divider", borderRadius: 2, bgcolor: "background.paper" }}>
          <Skeleton variant="text" width="38%" height={26} />
          <Skeleton variant="rounded" height={190} sx={{ mt: 1, borderRadius: 1.5 }} />
        </Box>
        <Box sx={{ p: { xs: 1.5, sm: 2.25 }, minWidth: 0, border: 1, borderColor: "divider", borderRadius: 2, bgcolor: "background.paper" }}>
          <Skeleton variant="text" width="52%" height={26} />
          {Array.from({ length: 4 }).map((_, index) => (
            <Stack key={index} direction="row" alignItems="center" spacing={1.25} sx={{ py: 1 }}>
              <Skeleton variant="circular" width={34} height={34} />
              <Box sx={{ flex: 1 }}>
                <Skeleton variant="text" width="72%" />
                <Skeleton variant="text" width="46%" />
              </Box>
              <Skeleton variant="text" width={54} />
            </Stack>
          ))}
        </Box>
      </Box>

      <Box sx={{ p: { xs: 1.5, sm: 2.25 }, minWidth: 0, border: 1, borderColor: "divider", borderRadius: 2, bgcolor: "background.paper" }}>
        <Skeleton variant="text" width="34%" height={26} />
        {Array.from({ length: 4 }).map((_, index) => (
          <Stack key={index} direction="row" alignItems="center" spacing={1.5} sx={{ py: 1.1, borderBottom: index === 3 ? 0 : 1, borderColor: "divider" }}>
            <Skeleton variant="circular" width={32} height={32} />
            <Box sx={{ flex: 1 }}>
              <Skeleton variant="text" width="48%" />
              <Skeleton variant="text" width="28%" />
            </Box>
            <Skeleton variant="text" width={72} />
          </Stack>
        ))}
      </Box>
    </Stack>
  );
}
