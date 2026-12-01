on" color="text.secondary">
                    {window.state === "upcoming"
                      ? `Begins ${dateLabel(window.start)}`
                      : window.state === "ended"
                        ? `Ended ${dateLabel(window.end)}`
                        : `${dateLabel(window.start)} – ${dateLabel(window.end)}`}
                  </Typography>
                  <Typography
                    variant="body2"
                    fontWeight={600}
                    color={remaining < 0 ? "error.main" : "text.primary"}
                  >
                    {window.state === "active"
                      ? remaining >= 0
                        ? `${money(remaining, account?.currency ?? "PHP")} left`
                        : `${money(Math.abs(remaining), account?.currency ?? "PHP")} over`
                      : window.state === "upcoming"
                        ? "Not started"
                        : "Completed period"}
                  </Typography>
                </Stack>
              </Paper>
            ),
          )}
        </Box>
      )}
      <Menu
        anchorEl={menu?.element ?? null}
        open={Boolean(menu)}
        onClose={() => setMenu(null)}
      >
        <MenuItem onClick={() => menu && openEdit(menu.budget)}>
          <EditOutlined fontSize="small" sx={{ mr: 1 }} /> Edit budget
        </MenuItem>
        <MenuItem
          sx={{ color: "error.main" }}
          onClick={() => {
            setDeleteTarget(menu?.budget ?? null);
            setMenu(null);
          }}
        >
          <DeleteOutlineRounded fontSize="small" sx={{ mr: 1 }} /> Delete budget
        </MenuItem>
      </Menu>
      <BudgetDialog
        open={dialogOpen}
        accounts={accounts.filter(
          (a) => !a.is_archived || a.id === editing?.account_id,
        )}
        initial={form}
        saving={saving}
        onClose={() => setDialogOpen(false)}
        onSave={saveBudget}
      />
      <Dialog
        scroll="paper"
        open={Boolean(deleteTarget)}
        onClose={() => !saving && setDeleteTarget(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 700 }}>Delete this budget?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            This removes the budget limit. Your transactions will not be
            affected.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button
            color="inherit"
            onClick={() => setDeleteTarget(null)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => void deleteBudget()}
            disabled={saving}
          >
            {saving ? <CircularProgress size={18} color="inherit" /> : "Delete"}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
