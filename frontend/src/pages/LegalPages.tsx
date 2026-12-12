import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { SiteFooter } from '../components/SiteFooter';
import { PRODUCT_NAME } from '../lib/product';

function LegalFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
        <Link className="flex items-center gap-2.5" to="/">
          <img src="/brand/logo.svg" alt="" className="h-8 w-8 rounded-lg" />
          <span className="font-display font-semibold text-navy">{PRODUCT_NAME}</span>
        </Link>
        <div className="mt-8 rounded-3xl border border-line/70 bg-white p-8 shadow-card">
          <h1 className="font-display text-2xl font-bold text-navy">{title}</h1>
          <div className="mt-4 grid gap-3 text-sm leading-6 text-slate-700">{children}</div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

export function PrivacyPage() {
  return (
    <LegalFrame title="Privacy policy">
      <p>{PRODUCT_NAME} keeps the records each company enters about its organisation, people and work. Each company’s records are held in a separate database schema and are only shown to accounts signed in to that company’s workspace.</p>
      <p>Your sign-in name, email, roles, and the profile on the Settings page belong to your own account. That page does not open anyone else’s employee file.</p>
      <p>Employee records are available to Human Resources and the system administrator of your company. Confidential HR, payroll, and legal files stay with the roles that hold those permissions.</p>
      <p>Other roles see the work of their own department. A report download is available only for a report that role is already allowed to open, in CSV, Excel, or PDF.</p>
    </LegalFrame>
  );
}

export function TermsPage() {
  return (
    <LegalFrame title="Terms and conditions">
      <p>{PRODUCT_NAME} is provided to companies that register a workspace. Use the account issued for your role, and keep the password to yourself.</p>
      <p>Posted financial amounts stay on the books. A correction is a reversing journal, not a deleted or rewritten amount.</p>
      <p>Approval of your own request is not available. Expenditure approval stays with the role that holds that authority.</p>
      <p>A free trial gives full use of the product for the trial period. A workspace whose trial has ended, or that has been suspended, cannot be used until a plan is active.</p>
    </LegalFrame>
  );
}
