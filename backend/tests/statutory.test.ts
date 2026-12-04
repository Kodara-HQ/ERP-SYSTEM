import { describe, expect, it } from 'vitest';
import { bandsFor, calculatePayLine, calculatePaye, GHANA_PAYE_BANDS, NegativeNetPayError } from '../src/modules/payroll/statutory';

const current = GHANA_PAYE_BANDS[0].bands;

describe('Ghana statutory payroll', () => {
  it('matches the Zentrix worked examples for PAYE on the September 2026 bands', () => {
    expect(calculatePaye(4725, current)).toBe(785.75);
    expect(calculatePaye(588, current)).toBe(0);
    const top = 80 * 0.05 + 100 * 0.1 + 2900 * 0.175 + 16000 * 0.25 + 30332 * 0.3;
    expect(calculatePaye(50000, current)).toBe(Math.round(top * 100) / 100);
  });

  it('works out SSNIT, PAYE and net pay for a month', () => {
    const line = calculatePayLine({ basicSalary: 5000, allowances: 0, deductions: 0, year: 2026, month: 9, scheme: 'GH' });
    expect(line).toMatchObject({
      grossPay: 5000,
      employeeSsnit: 275,
      employerSsnit: 650,
      tier1: 675,
      tier2: 250,
      chargeableIncome: 4725,
      paye: 785.75,
      netPay: 3939.25,
    });
  });

  it('taxes allowances and takes other deductions after tax', () => {
    const line = calculatePayLine({ basicSalary: 5000, allowances: 500, deductions: 100, year: 2026, month: 10, scheme: 'GH' });
    expect(line.chargeableIncome).toBe(5225);
    expect(line.paye).toBe(calculatePaye(5225, current));
    expect(line.netPay).toBe(Math.round((5500 - 275 - line.paye - 100) * 100) / 100);
  });

  it('uses the earlier bands for periods before September 2026', () => {
    expect(bandsFor(2026, 8)).toBe(GHANA_PAYE_BANDS[1].bands);
    expect(bandsFor(2026, 9)).toBe(current);
    expect(bandsFor(2027, 1)).toBe(current);
    // 1045 chargeable: 110 at 5%, 130 at 10%, 315 at 17.5%.
    expect(calculatePaye(1045, bandsFor(2026, 6))).toBe(73.63);
  });

  it('leaves tax out when no statutory scheme applies', () => {
    const line = calculatePayLine({ basicSalary: 1000, allowances: 100, deductions: 50, year: 2026, month: 9, scheme: 'none' });
    expect(line).toMatchObject({ employeeSsnit: 0, paye: 0, netPay: 1050 });
  });

  it('refuses a month where deductions are more than pay', () => {
    expect(() => calculatePayLine({ basicSalary: 1000, allowances: 0, deductions: 990, year: 2026, month: 9, scheme: 'GH' }))
      .toThrow(NegativeNetPayError);
  });
});
