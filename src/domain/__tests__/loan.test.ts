import { strict as assert } from "node:assert";
import test from "node:test";
import { allocateLoanPayment, calculateLoanDueDate, calculateLoanPaymentPreview, calculateLoanPaymentState, loanIsPaid } from "../loan";

const loan = {
  principal: 10000,
  monthlyInterestRate: 5,
  termMonths: 12,
  interestType: "reducing_balance" as const,
  startDate: "2026-01-01",
};

test("loan due dates preserve month-end dates", () => {
  assert.equal(calculateLoanDueDate("2026-01-31", 1), "2026-02-28");
  assert.equal(calculateLoanDueDate("2026-01-15", 12), "2027-01-15");
});

test("reducing-balance payment allocates accrued interest before principal", () => {
  const state = calculateLoanPaymentState(loan, []);
  const allocation = allocateLoanPayment(loan, state, { amount: 750, paymentDate: "2026-02-01" });
  assert.equal(allocation.interestPaid, 500);
  assert.equal(allocation.principalPaid, 250);
});

test("loan payments cannot exceed remaining obligation", () => {
  const zeroInterestLoan = { ...loan, monthlyInterestRate: 0 };
  const state = calculateLoanPaymentState(zeroInterestLoan, []);
  assert.throws(() => allocateLoanPayment(zeroInterestLoan, state, { amount: 10001, paymentDate: "2026-01-01" }), /remaining loan obligation/);
});

test("loan becomes paid when principal and applicable interest are fully settled", () => {
  const zeroInterestLoan = { ...loan, monthlyInterestRate: 0 };
  const state = calculateLoanPaymentState(zeroInterestLoan, [
    { id: "p1", amount: 10000, paymentDate: "2026-01-01", principalPaid: 10000, interestPaid: 0, allocationMethod: "automatic" as const, createdAt: "2026-01-01T00:00:00.000Z" },
  ]);
  assert.equal(state.outstandingPrincipal, 0);
  assert.equal(loanIsPaid(zeroInterestLoan, state), true);
});

test("loan payment preview matches the shared allocation calculation", () => {
  const state = calculateLoanPaymentState(loan, []);
  const preview = calculateLoanPaymentPreview(loan, state, {
    amount: 750,
    paymentDate: "2026-02-01",
  });
  const allocation = allocateLoanPayment(loan, state, {
    amount: 750,
    paymentDate: "2026-02-01",
  });
  assert.deepEqual(
    { principalPaid: preview.principalPaid, interestPaid: preview.interestPaid },
    allocation,
  );
  assert.equal(preview.accruedInterestDue, 500);
  assert.equal(preview.remainingPrincipal, 9750);
});

test("flat-rate preview includes accrued and remaining fixed-term interest", () => {
  const flatLoan = { ...loan, interestType: "flat_rate" as const };
  const state = calculateLoanPaymentState(flatLoan, []);
  const preview = calculateLoanPaymentPreview(flatLoan, state, {
    amount: 1000,
    paymentDate: "2026-02-01",
  });
  assert.equal(preview.accruedInterestDue, 500);
  assert.equal(preview.principalPaid, 500);
  assert.equal(preview.interestPaid, 500);
  assert.equal(preview.maxPayable, 16000);
});
