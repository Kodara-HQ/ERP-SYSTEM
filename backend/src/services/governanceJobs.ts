import { runEscalations } from '../modules/approvals/approval.service';
import { notifyDueRecords } from '../modules/registers/registers.service';
import { runFarmNotices } from '../modules/farm/farm.jobs';
import { logger } from '../utils/logger';
import { runInTenant } from '../database/tenantContext';
import { runnableTenants, tenantContext } from '../modules/platform/tenants.service';

const HOUR = 60 * 60 * 1000;

/**
 * Hourly control jobs: escalate approvals that waited past their window and
 * warn departments about licences, hearings, and services that fall due.
 * Each job writes its own audit and notification rows.
 */
export async function runGovernanceJobs(): Promise<void> {
  const system = { userId: null, ipAddress: null, userAgent: 'governance-jobs' };
  let tenants;
  try {
    tenants = await runnableTenants();
  } catch (error) {
    logger.error('Governance jobs could not list companies.', { message: error instanceof Error ? error.message : 'Unknown error' });
    return;
  }
  // Each company's jobs run inside its own schema; one company's failure does not stop the rest.
  for (const tenant of tenants) {
    await runInTenant(tenantContext(tenant), async () => {
      try {
        const escalations = await runEscalations(system);
        const due = await notifyDueRecords();
        const farm = await runFarmNotices();
        if (escalations.escalated || due || farm) {
          logger.info('Governance jobs ran.', { workspace: tenant.slug, escalated: escalations.escalated, dueNotices: due, farmNotices: farm });
        }
      } catch (error) {
        logger.error('Governance jobs failed.', { workspace: tenant.slug, message: error instanceof Error ? error.message : 'Unknown error' });
      }
    });
  }
}

export function startGovernanceJobs(): NodeJS.Timeout {
  setTimeout(() => { void runGovernanceJobs(); }, 30_000).unref();
  const timer = setInterval(() => { void runGovernanceJobs(); }, HOUR);
  timer.unref();
  return timer;
}
