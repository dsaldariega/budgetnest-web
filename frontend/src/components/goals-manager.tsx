y"} label={goal.status.charAt(0).toUpperCase() + goal.status.slice(1)} />
              </Stack>
              <Typography variant="h5" fontWeight={700} letterSpacing={-0.5}>{money(current, account?.currency ?? "PHP")} <Typography component="span" color="text.secondary" variant="body2" fontWeight={500}>of {money(target, account?.currency ?? "PHP")}</Typography></Typography>
              <LinearProgress variant="determinate" value={percent} color={goal.status === "completed" ? "success" : "primary"} sx={{ height: 9, borderRadius: 99, mt: 1.6, bgcolor: "action.hover" }} />
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 1.2 }}>
                <Typography variant="caption" color="text.secondary">{percent.toFixed(0)}% saved</Typography>
                <Typography variant="body2" fontWeight={600} color="text.primary">{goal.status === "completed" ? "Target reached" : goal.status === "paused" ? "Paused" : `${money(remaining, account?.currency ?? "PHP")} to go`}</Typography>
              </Stack>
            </Paper>;
          })}
        </Box>
      )}
      <Menu anchorEl={menu?.element ?? null} open={Boolean(menu)} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => menu && openEdit(menu.goal)}><EditOutlined fontSize="small" sx={{ mr: 1 }} /> Edit goal</MenuItem>
        {menu?.goal.status !== "active" && <MenuItem onClick={() => menu && void setStatus(menu.goal, "active")}>Resume goal</MenuItem>}
        {menu?.goal.status === "active" && <MenuItem onClick={() => menu && void setStatus(menu.goal, "paused")}>Pause goal</MenuItem>}
        {menu?.goal.status !== "completed" && <MenuItem onClick={() => menu && void setStatus(menu.goal, "completed")}>Mark completed</MenuItem>}
        <Divider />
        <MenuItem sx={{ color: "error.main" }} onClick={() => { setDeleteTarget(menu?.goal ?? null); setMenu(null); }}><DeleteOutlineRounded fontSize="small" sx={{ mr: 1 }} /> Delete goal</MenuItem>
      </Menu>
      <GoalDialog open={dialogOpen} accounts={accounts.filter(a => !a.is_archived || a.id === editing?.account_id)} initial={form} saving={saving} onClose={() => setDialogOpen(false)} onSave={saveGoal} />
      <Dialog scroll="paper" open={Boolean(deleteTarget)} onClose={() => !saving && setDeleteTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>Delete this savings goal?</DialogTitle>
        <DialogContent><Typography variant="body2" color="text.secondary">This removes the goal and its progress record. Your account balance and transactions will not be affected.</Typography></DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}><Button color="inherit" onClick={() => setDeleteTarget(null)} disabled={saving}>Cancel</Button><Button color="error" variant="contained" onClick={() => void deleteGoal()} disabled={saving}>{saving ? <CircularProgress size={18} color="inherit" /> : "Delete"}</Button></DialogActions>
      </Dialog>
    </Stack>
  );
}
