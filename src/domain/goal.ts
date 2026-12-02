export type GoalContributionAmount = { amount: number };

/** Returns the total saved amount, including separately recorded contributions. */
export function calculateGoalSavedAmount(
  startingAmount: number,
  contributions: readonly GoalContributionAmount[],
): number {
  return contributions.reduce(
    (total, contribution) => total + Number(contribution.amount),
    Number(startingAmount),
  );
}
