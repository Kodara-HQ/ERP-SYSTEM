/**
 * Ghana statutory payroll: SSNIT contributions and graduated PAYE income tax.
 * Ported from Zentrix HR. All arithmetic is done in pesewas (cents) so totals never drift.
 *
 * - Employee SSNIT is 5.5% of basic salary and is deducted before tax.
 * - Employer SSNIT is 13% of basic salary: 8% joins the employee's 5.5% as Tier 1, 5% is Tier 2.
 * - Chargeable income is basic + allowances - employee SSNIT. Every allowance is treated as taxable.
 * - PAYE is graduated over monthly bands. The bands in force depend on the payroll period.
 */

export type TaxBand = { width: number | null; rate: number };

export interface BandSet {
  /** First payroll period (YYYY-MM) these bands apply to. */
  effectiveFrom: string;
  bands: TaxBand[];
}

export const GHANA_SSNIT = {
  employeeRate: 0.055,
  employerRate: 0.13,
  tier1EmployerRate: 0.08,
  tier2Rate: 0.05,
} as const;

/** Newest first. A period uses the first set whose effectiveFrom is on or before it. */
export const GHANA_PAYE_BANDS: BandSet[] = [
  {
    effectiveFrom: '2026-09',
    bands: [
      { width: 588, rate: 0 },
      { width: 80, rate: 0.05 },
      { width: 100, rate: 0.1 },
      { width: 2900, rate: 0.175 },
      { width: 16000, rate: 0.25 },
      { width: 30332, rate: 0.3 },
      { width: null, rate: 0.35 },
    ],
  },
  {
    effectiveFrom: '0000-01',
    bands: [
      { width: 490, rate: 0 },
      { width: 110, rate: 0.05 },
      { width: 130, rate: 0.1 },
      { width: 3000, rate: 0.175 },
      { width: 16395, rate: 0.25 },
      { width: 29875, rate: 0.3 },
      { width: null, rate: 0.35 },
    ],
  },
];

export type StatutoryScheme = 'GH' | 'none';

function toCents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100);
}

function fromCents(value: number): number {
  return value / 100;
}

export function bandsFor(year: number, month: number): TaxBand[] {
  const period = `${year}-${String(month).padStart(2, '0')}`;
  const match = GHANA_PAYE_BANDS.find((set) => set.effectiveFrom <= period);
  return (match ?? GHANA_PAYE_BANDS[GHANA_PAYE_BANDS.length - 1]).bands;
}

/** Monthly PAYE on a chargeable income, in cedis. */
export function calculatePaye(chargeableIncome: number, bands: TaxBand[]): number {
  let remaining = Math.max(0, toCents(chargeableIncome));
  let tax = 0;
  for (const band of bands) {
    if (remaining <= 0) break;
    const width = band.width == null ? remaining : toCents(band.width);
    const slice = Math.min(remaining, width);
    tax += Math.round(slice * band.rate);
    remaining -= slice;
  }
  return fromCents(tax);
}

export interface PayLineInput {
  basicSalary: number;
  allowances: number;
  /** Other deductions after tax, such as a loan repayment or a staff welfare contribution. */
  deductions: number;
  year: number;
  month: number;
  scheme: StatutoryScheme;
}

export interface PayLine {
  basicSalary: number;
  allowances: number;
  grossPay: number;
  employeeSsnit: number;
  employerSsnit: number;
  tier1: number;
  tier2: number;
  chargeableIncome: number;
  paye: number;
  deductions: number;
  netPay: number;
  statutoryScheme: StatutoryScheme;
}

/** Works out one employee's month. Throws when the deductions leave less than nothing. */
export function calculatePayLine(input: PayLineInput): PayLine {
  const basic = toCents(input.basicSalary);
  const allowances = toCents(input.allowances);
  const deductions = toCents(input.deductions);
  const gross = basic + allowances;
  let employeeSsnit = 0;
  let employerSsnit = 0;
  let tier1 = 0;
  let tier2 = 0;
  let chargeable = 0;
  let paye = 0;
  if (input.scheme === 'GH') {
    employeeSsnit = Math.round(basic * GHANA_SSNIT.employeeRate);
    employerSsnit = Math.round(basic * GHANA_SSNIT.employerRate);
    tier2 = Math.round(basic * GHANA_SSNIT.tier2Rate);
    tier1 = employeeSsnit + Math.round(basic * GHANA_SSNIT.tier1EmployerRate);
    chargeable = Math.max(0, gross - employeeSsnit);
    paye = toCents(calculatePaye(fromCents(chargeable), bandsFor(input.year, input.month)));
  }
  const net = gross - employeeSsnit - paye - deductions;
  if (net < 0) {
    throw new NegativeNetPayError();
  }
  return {
    basicSalary: fromCents(basic),
    allowances: fromCents(allowances),
    grossPay: fromCents(gross),
    employeeSsnit: fromCents(employeeSsnit),
    employerSsnit: fromCents(employerSsnit),
    tier1: fromCents(tier1),
    tier2: fromCents(tier2),
    chargeableIncome: fromCents(chargeable),
    paye: fromCents(paye),
    deductions: fromCents(deductions),
    netPay: fromCents(net),
    statutoryScheme: input.scheme,
  };
}

export class NegativeNetPayError extends Error {
  constructor() {
    super('Tax, SSNIT and deductions cannot be more than salary and allowances.');
  }
}
