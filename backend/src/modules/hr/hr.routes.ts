import { Router, type Request } from 'express';
import { requireAuth, requirePermission } from '../../middleware/authenticate';
import { requireWorkspace } from '../../services/workspaces';
import { asyncRoute } from '../../middleware/asyncHandler';
import { validate } from '../../middleware/validate';
import { requestMeta } from '../../services/auditService';
import { sendReport } from '../../services/reportFiles';
import { todayIso } from '../../utils/pagination';
import {
  addApplicant,
  addAppraisal,
  addContract,
  addDiscipline,
  addOnboardingTask,
  addTraining,
  applyLeave,
  checkInSelf,
  clearExit,
  completeOnboardingTask,
  createVacancy,
  employeeLifecycle,
  getDiscipline,
  hireApplicant,
  hrReportTables,
  hrSummary,
  leaveBalances,
  listApplicants,
  listAttendance,
  listLeave,
  listLeaveTypes,
  listVacancies,
  promoteEmployee,
  recordAttendance,
  recordExit,
  resubmitLeave,
  summaryToCsv,
} from './hr.service';
import {
  applicantWriteSchema,
  appraisalSchema,
  attendanceListSchema,
  attendanceWriteSchema,
  contractSchema,
  disciplineSchema,
  employeeParamSchema,
  exitSchema,
  hireSchema,
  idParamSchema,
  leaveListSchema,
  leaveWriteSchema,
  onboardingSchema,
  promotionSchema,
  reportQuerySchema,
  analyticsParamSchema,
  analyticsQuerySchema,
  advertiseSchema,
  applicantStatusSchema,
  interviewResultSchema,
  interviewSchema,
  offerDecisionSchema,
  offerSchema,
  registerApplicantSchema,
  requisitionSchema,
  vacancyStatusSchema,
  trainingSchema,
  vacancyWriteSchema,
  documentParamSchema,
  employeeActionSchema,
  endContractSchema,
  fileUploadSchema,
  leaveTypeSchema,
  letterSchema,
  namedContractSchema,
  qualificationParamSchema,
  qualificationSchema,
} from './hr.schema';
import * as profile from './hr.profile';
import * as recruitment from './hr.recruitment';
import { reportCatalog, reportToTable, runReport } from './hr.reports';

export const hrRouter = Router();
hrRouter.use(requireAuth);
const hrDesk = requireWorkspace('hr');

function actor(req: Request) {
  return { userId: req.auth!.userId, ...requestMeta(req) };
}

function reportRange(query: { from?: string; to?: string }) {
  const today = todayIso();
  return {
    from: query.from ?? `${today.slice(0, 4)}-01-01`,
    to: query.to ?? today,
  };
}

hrRouter.get('/leave-types', requirePermission('leave.apply', 'hr.view'), asyncRoute(async (_req, res) => {
  res.json({ data: await listLeaveTypes() });
}));

hrRouter.get('/leave', requirePermission('leave.apply', 'hr.view'), validate({ query: leaveListSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await listLeave(req.auth!, req.query as never) });
}));

hrRouter.get('/leave/balances', requirePermission('leave.apply', 'hr.view'), validate({ query: leaveListSchema }), asyncRoute(async (req, res) => {
  const query = req.query as unknown as { employeeId?: number };
  res.json({ data: await leaveBalances(req.auth!, query.employeeId) });
}));

hrRouter.post('/leave', requirePermission('leave.apply', 'hr.manage'), validate({ body: leaveWriteSchema }), asyncRoute(async (req, res) => {
  const created = await applyLeave(req.auth!, req.body, actor(req));
  res.status(201).json({ data: created });
}));

hrRouter.post('/leave/:id/resubmit', requirePermission('leave.apply', 'hr.manage'), validate({ params: idParamSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await resubmitLeave(req.auth!, Number(req.params.id), actor(req)) });
}));

hrRouter.get('/attendance', requirePermission('attendance.self', 'hr.view'), validate({ query: attendanceListSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await listAttendance(req.auth!, req.query as never) });
}));

hrRouter.post('/attendance/check-in', requirePermission('attendance.self'), asyncRoute(async (req, res) => {
  res.json({ data: await checkInSelf(req.auth!, actor(req)) });
}));

hrRouter.post('/attendance', requirePermission('attendance.self', 'hr.manage'), validate({ body: attendanceWriteSchema }), asyncRoute(async (req, res) => {
  const saved = await recordAttendance(req.auth!, req.body, actor(req));
  res.status(201).json({ data: saved });
}));

hrRouter.get('/vacancies', requirePermission('hr.view'), hrDesk, asyncRoute(async (req, res) => {
  res.json({ data: await listVacancies(req.auth!) });
}));

hrRouter.post('/vacancies', requirePermission('hr.manage'), hrDesk, validate({ body: vacancyWriteSchema }), asyncRoute(async (req, res) => {
  const created = await createVacancy(req.auth!, req.body, actor(req));
  res.status(201).json({ data: created });
}));

hrRouter.get('/vacancies/:id/applicants', requirePermission('hr.manage'), hrDesk, validate({ params: idParamSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await listApplicants(Number(req.params.id)) });
}));

hrRouter.post('/vacancies/:id/applicants', requirePermission('hr.manage'), hrDesk, validate({ params: idParamSchema, body: applicantWriteSchema }), asyncRoute(async (req, res) => {
  const email = req.body.email ? String(req.body.email) : null;
  const created = await addApplicant({ ...req.body, vacancyId: Number(req.params.id), email });
  res.status(201).json({ data: created });
}));

hrRouter.post('/applicants/:id/hire', requirePermission('hr.manage'), hrDesk, validate({ params: idParamSchema, body: hireSchema }), asyncRoute(async (req, res) => {
  const hired = await hireApplicant(req.auth!, Number(req.params.id), req.body.startDate, actor(req));
  res.status(201).json({ data: hired });
}));

hrRouter.post('/promotions', requirePermission('hr.manage'), hrDesk, validate({ body: promotionSchema }), asyncRoute(async (req, res) => {
  const created = await promoteEmployee(req.auth!, req.body, actor(req));
  res.status(201).json({ data: created });
}));

hrRouter.post('/exits', requirePermission('hr.manage'), hrDesk, validate({ body: exitSchema }), asyncRoute(async (req, res) => {
  const recorded = await recordExit(req.auth!, req.body, actor(req));
  res.status(201).json({ data: recorded });
}));

hrRouter.post('/exits/:employeeId/clear', requirePermission('hr.manage'), hrDesk, validate({ params: employeeParamSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await clearExit(Number(req.params.employeeId), actor(req)) });
}));

hrRouter.post('/contracts', requirePermission('hr.manage'), hrDesk, validate({ body: contractSchema }), asyncRoute(async (req, res) => {
  const created = await addContract(req.auth!, req.body);
  res.status(201).json({ data: created });
}));

hrRouter.post('/disciplinary', requirePermission('hr.view_confidential'), hrDesk, validate({ body: disciplineSchema }), asyncRoute(async (req, res) => {
  const created = await addDiscipline(req.auth!, req.body);
  res.status(201).json({ data: created });
}));

hrRouter.get('/disciplinary/:id', hrDesk, validate({ params: idParamSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await getDiscipline(req.auth!, Number(req.params.id)) });
}));

hrRouter.post('/appraisals', requirePermission('hr.view_confidential'), hrDesk, validate({ body: appraisalSchema }), asyncRoute(async (req, res) => {
  const created = await addAppraisal(req.auth!, req.body);
  res.status(201).json({ data: created });
}));

hrRouter.post('/training', requirePermission('hr.manage'), hrDesk, validate({ body: trainingSchema }), asyncRoute(async (req, res) => {
  const created = await addTraining(req.auth!, req.body);
  res.status(201).json({ data: created });
}));

hrRouter.post('/onboarding', requirePermission('hr.manage'), hrDesk, validate({ body: onboardingSchema }), asyncRoute(async (req, res) => {
  const created = await addOnboardingTask(req.auth!, req.body);
  res.status(201).json({ data: created });
}));

hrRouter.post('/onboarding/:id/complete', requirePermission('hr.manage'), hrDesk, validate({ params: idParamSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await completeOnboardingTask(Number(req.params.id)) });
}));

hrRouter.get('/employees/:employeeId/lifecycle', requirePermission('hr.view', 'leave.apply'), validate({ params: employeeParamSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await employeeLifecycle(req.auth!, Number(req.params.employeeId)) });
}));

hrRouter.get('/reports.csv', requirePermission('hr.view'), hrDesk, validate({ query: reportQuerySchema }), asyncRoute(async (req, res) => {
  const range = reportRange(req.query as { from?: string; to?: string });
  const summary = await hrSummary(req.auth!, range.from, range.to);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="hr-report.csv"');
  res.send(summaryToCsv(summary));
}));

hrRouter.get('/reports.xlsx', requirePermission('hr.view'), hrDesk, validate({ query: reportQuerySchema }), asyncRoute(async (req, res) => {
  const range = reportRange(req.query as { from?: string; to?: string });
  const summary = await hrSummary(req.auth!, range.from, range.to);
  await sendReport(res, 'xlsx', 'hr-report', `HR report ${range.from} to ${range.to}`, hrReportTables(summary));
}));

hrRouter.get('/reports.pdf', requirePermission('hr.view'), hrDesk, validate({ query: reportQuerySchema }), asyncRoute(async (req, res) => {
  const range = reportRange(req.query as { from?: string; to?: string });
  const summary = await hrSummary(req.auth!, range.from, range.to);
  await sendReport(res, 'pdf', 'hr-report', `HR report ${range.from} to ${range.to}`, hrReportTables(summary));
}));

hrRouter.get('/reports', requirePermission('hr.view'), hrDesk, validate({ query: reportQuerySchema }), asyncRoute(async (req, res) => {
  const range = reportRange(req.query as { from?: string; to?: string });
  res.json({ data: { ...await hrSummary(req.auth!, range.from, range.to), from: range.from, to: range.to } });
}));

hrRouter.get('/analytics', requirePermission('hr.view'), hrDesk, asyncRoute(async (req, res) => {
  res.json({ data: reportCatalog(req.auth!) });
}));

hrRouter.get('/analytics/:name', requirePermission('hr.view'), hrDesk, validate({ params: analyticsParamSchema, query: analyticsQuerySchema }), asyncRoute(async (req, res) => {
  const filters = req.query as { departmentId?: number; from?: string; to?: string; format?: 'xlsx' | 'pdf' };
  const report = await runReport(req.auth!, String(req.params.name), filters);
  if (!filters.format) {
    res.json({ data: report });
    return;
  }
  const range = [filters.from, filters.to].filter(Boolean).join(' to ');
  await sendReport(res, filters.format, `hr-${report.name}`, range ? `${report.title}, ${range}` : report.title, [reportToTable(report)]);
}));

// ---- Recruitment: requisition, vacancy, applicants, interviews, offers ----

hrRouter.get('/recruitment', requirePermission('hr.view'), hrDesk, asyncRoute(async (req, res) => {
  res.json({ data: await recruitment.listRecruitment(req.auth!) });
}));

hrRouter.get('/recruitment/metrics', requirePermission('hr.view'), hrDesk, asyncRoute(async (req, res) => {
  res.json({ data: await recruitment.recruitmentMetrics(req.auth!) });
}));

hrRouter.post('/recruitment/requisitions', requirePermission('hr.manage'), hrDesk, validate({ body: requisitionSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await recruitment.createRequisition(req.auth!, req.body, actor(req)) });
}));

hrRouter.post('/recruitment/vacancies/:id/advertise', requirePermission('hr.manage'), hrDesk, validate({ params: idParamSchema, body: advertiseSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await recruitment.advertiseVacancy(req.auth!, Number(req.params.id), req.body, actor(req)) });
}));

hrRouter.post('/recruitment/vacancies/:id/status', requirePermission('hr.manage'), hrDesk, validate({ params: idParamSchema, body: vacancyStatusSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await recruitment.setVacancyStatus(req.auth!, Number(req.params.id), req.body.status, actor(req)) });
}));

hrRouter.get('/recruitment/applicants', requirePermission('hr.manage'), hrDesk, asyncRoute(async (req, res) => {
  const vacancyId = Number(req.query.vacancyId) || undefined;
  res.json({ data: await recruitment.listAllApplicants(req.auth!, vacancyId) });
}));

hrRouter.post('/recruitment/applicants', requirePermission('hr.manage'), hrDesk, validate({ body: registerApplicantSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await recruitment.registerApplicant(req.auth!, req.body, actor(req)) });
}));

hrRouter.post('/recruitment/applicants/:id/status', requirePermission('hr.manage'), hrDesk, validate({ params: idParamSchema, body: applicantStatusSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await recruitment.setApplicantStatus(req.auth!, Number(req.params.id), req.body, actor(req)) });
}));

hrRouter.post('/recruitment/applicants/:id/interviews', requirePermission('hr.manage'), hrDesk, validate({ params: idParamSchema, body: interviewSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await recruitment.scheduleInterview(req.auth!, Number(req.params.id), req.body, actor(req)) });
}));

hrRouter.post('/recruitment/interviews/:id/result', requirePermission('hr.manage'), hrDesk, validate({ params: idParamSchema, body: interviewResultSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await recruitment.recordInterviewResult(req.auth!, Number(req.params.id), req.body, actor(req)) });
}));

hrRouter.post('/recruitment/applicants/:id/offers', requirePermission('hr.manage'), hrDesk, validate({ params: idParamSchema, body: offerSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await recruitment.makeOffer(req.auth!, Number(req.params.id), req.body, actor(req)) });
}));

hrRouter.post('/recruitment/offers/:id/decision', requirePermission('hr.manage'), hrDesk, validate({ params: idParamSchema, body: offerDecisionSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await recruitment.respondToOffer(req.auth!, Number(req.params.id), req.body, actor(req)) });
}));

// ---- HR round 1: employee profile, contracts and letters, exits, settings ----

type Sent = { contentType: string; fileName: string; content: Buffer };
function sendFile(res: import('express').Response, file: Sent) {
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `${file.contentType.startsWith('image/') ? 'inline' : 'attachment'}; filename="${file.fileName.replace(/"/g, '')}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.send(file.content);
}

hrRouter.get('/employees/:id/profile', validate({ params: idParamSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await profile.employeeProfile(req.auth!, Number(req.params.id)) });
}));

hrRouter.post('/employees/:id/actions', requirePermission('hr.manage'), hrDesk, validate({ params: idParamSchema, body: employeeActionSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await profile.employeeAction(req.auth!, Number(req.params.id), req.body, actor(req)) });
}));

hrRouter.post('/employees/:id/qualifications', validate({ params: idParamSchema, body: qualificationSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await profile.addQualification(req.auth!, Number(req.params.id), req.body) });
}));

hrRouter.delete('/employees/:id/qualifications/:qualificationId', validate({ params: qualificationParamSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await profile.removeQualification(req.auth!, Number(req.params.id), Number(req.params.qualificationId)) });
}));

hrRouter.get('/employees/:id/photo', validate({ params: idParamSchema }), asyncRoute(async (req, res) => {
  sendFile(res, await profile.photoContent(req.auth!, Number(req.params.id)));
}));

hrRouter.post('/employees/:id/photo', validate({ params: idParamSchema, body: fileUploadSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await profile.savePhoto(req.auth!, Number(req.params.id), req.body) });
}));

hrRouter.get('/employees/:id/documents', validate({ params: idParamSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await profile.employeeDocuments(req.auth!, Number(req.params.id)) });
}));

hrRouter.post('/employees/:id/documents', requirePermission('hr.manage'), hrDesk, validate({ params: idParamSchema, body: fileUploadSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await profile.addEmployeeDocument(req.auth!, Number(req.params.id), req.body) });
}));

hrRouter.get('/employees/:id/documents/:documentId', validate({ params: documentParamSchema }), asyncRoute(async (req, res) => {
  sendFile(res, await profile.employeeDocumentContent(req.auth!, Number(req.params.id), Number(req.params.documentId)));
}));

hrRouter.get('/contract-records', requirePermission('hr.view'), hrDesk, asyncRoute(async (_req, res) => {
  res.json({ data: await profile.listContracts() });
}));

hrRouter.post('/contract-records', requirePermission('hr.manage'), hrDesk, validate({ body: namedContractSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await profile.createContract(req.auth!, req.body, actor(req)) });
}));

hrRouter.post('/contract-records/:id/end', requirePermission('hr.manage'), hrDesk, validate({ params: idParamSchema, body: endContractSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await profile.endContract(req.auth!, Number(req.params.id), req.body.reason, actor(req)) });
}));

hrRouter.post('/contract-records/:id/documents', requirePermission('hr.manage'), hrDesk, validate({ params: idParamSchema, body: fileUploadSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await profile.addContractDocument(req.auth!, Number(req.params.id), req.body) });
}));

hrRouter.get('/contract-records/:id/documents', validate({ params: idParamSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await profile.contractDocuments(req.auth!, Number(req.params.id)) });
}));

hrRouter.get('/contract-records/:id/documents/:documentId', validate({ params: documentParamSchema }), asyncRoute(async (req, res) => {
  sendFile(res, await profile.contractDocumentContent(req.auth!, Number(req.params.id), Number(req.params.documentId)));
}));

hrRouter.get('/letters', requirePermission('hr.view'), hrDesk, asyncRoute(async (_req, res) => {
  res.json({ data: await profile.listLetters() });
}));

hrRouter.post('/letters', requirePermission('hr.manage'), hrDesk, validate({ body: letterSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await profile.createLetter(req.auth!, req.body, actor(req)) });
}));

hrRouter.get('/letters/:id', validate({ params: idParamSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await profile.getLetter(req.auth!, Number(req.params.id)) });
}));

hrRouter.get('/exits', requirePermission('hr.view'), hrDesk, asyncRoute(async (_req, res) => {
  res.json({ data: await profile.listExits() });
}));

hrRouter.get('/settings/leave-types', requirePermission('hr.view'), hrDesk, asyncRoute(async (_req, res) => {
  res.json({ data: await profile.listAllLeaveTypes() });
}));

hrRouter.post('/settings/leave-types', requirePermission('hr.manage'), hrDesk, validate({ body: leaveTypeSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await profile.saveLeaveType(req.auth!, null, req.body, actor(req)) });
}));

hrRouter.patch('/settings/leave-types/:id', requirePermission('hr.manage'), hrDesk, validate({ params: idParamSchema, body: leaveTypeSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await profile.saveLeaveType(req.auth!, Number(req.params.id), req.body, actor(req)) });
}));
