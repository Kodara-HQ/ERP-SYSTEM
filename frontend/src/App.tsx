import { Suspense, lazy, useEffect, type ComponentType, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Shell } from './components/Shell';
import { useAuth } from './lib/auth';
import { ForgotPasswordPage, LoginPage, PasswordPage, ResetPasswordPage } from './pages/AuthPages';
import { PRODUCT_NAME } from './lib/product';

const loadPublicSite = () => import('./pages/PublicSite');
const LandingPage = lazyPage(loadPublicSite, 'LandingPage');
const CompanySignupPage = lazyPage(loadPublicSite, 'RegisterPage');
const WelcomePage = lazyPage(loadPublicSite, 'WelcomePage');
const BillingPage = lazyPage(loadPublicSite, 'BillingPage');
const ModulesPage = lazyPage(loadPublicSite, 'ModulesPage');
const OperatorPage = lazyPage(loadPublicSite, 'OperatorPage');

/** A page loaded on demand, so opening the ERP only downloads the code for the page being shown. */
function lazyPage<M>(load: () => Promise<M>, name: keyof M) {
  return lazy(() => load().then((module) => ({ default: module[name] as ComponentType })));
}

const loadApprovalsPage = () => import('./pages/ApprovalsPage');
const ApprovalDetailPage = lazyPage(loadApprovalsPage, 'ApprovalDetailPage');
const ApprovalsPage = lazyPage(loadApprovalsPage, 'ApprovalsPage');
const loadAuditPage = () => import('./pages/AuditPage');
const AuditPage = lazyPage(loadAuditPage, 'AuditPage');
const loadChangeRequestsPage = () => import('./pages/ChangeRequestsPage');
const ChangeRequestsPage = lazyPage(loadChangeRequestsPage, 'ChangeRequestsPage');
const loadCompanyPage = () => import('./pages/CompanyPage');
const CompanyPage = lazyPage(loadCompanyPage, 'CompanyPage');
const loadDashboardPage = () => import('./pages/DashboardPage');
const DashboardPage = lazyPage(loadDashboardPage, 'DashboardPage');
const loadManagementPages = () => import('./pages/ManagementPages');
const CompanyOverviewPage = lazyPage(loadManagementPages, 'CompanyOverviewPage');
const GovernancePage = lazyPage(loadManagementPages, 'GovernancePage');
const ManagementPage = lazyPage(loadManagementPages, 'ManagementPage');
const RegisterPage = lazyPage(loadManagementPages, 'RegisterPage');
const RegistersIndexPage = lazyPage(loadManagementPages, 'RegistersIndexPage');
const loadFarmPages = () => import('./pages/FarmPages');
const FarmCropsPage = lazyPage(loadFarmPages, 'FarmCropsPage');
const FarmDailyPage = lazyPage(loadFarmPages, 'FarmDailyPage');
const FarmHarvestsPage = lazyPage(loadFarmPages, 'FarmHarvestsPage');
const FarmInspectionsPage = lazyPage(loadFarmPages, 'FarmInspectionsPage');
const FarmLocationsPage = lazyPage(loadFarmPages, 'FarmLocationsPage');
const FarmOverviewPage = lazyPage(loadFarmPages, 'FarmOverviewPage');
const FarmRecordPage = lazyPage(loadFarmPages, 'FarmRecordPage');
const FarmSchedulePage = lazyPage(loadFarmPages, 'FarmSchedulePage');
const FarmTargetsPage = lazyPage(loadFarmPages, 'FarmTargetsPage');
const FarmTeamsPage = lazyPage(loadFarmPages, 'FarmTeamsPage');
const FarmYieldPage = lazyPage(loadFarmPages, 'FarmYieldPage');
const loadFarmPages2 = () => import('./pages/FarmPages2');
const FarmDispatchPage = lazyPage(loadFarmPages2, 'FarmDispatchPage');
const FarmEquipmentPage = lazyPage(loadFarmPages2, 'FarmEquipmentPage');
const FarmIncidentsPage = lazyPage(loadFarmPages2, 'FarmIncidentsPage');
const FarmInputsPage = lazyPage(loadFarmPages2, 'FarmInputsPage');
const FarmPendingPage = lazyPage(loadFarmPages2, 'FarmPendingPage');
const FarmProducePage = lazyPage(loadFarmPages2, 'FarmProducePage');
const FarmReportsPage = lazyPage(loadFarmPages2, 'FarmReportsPage');
const FarmRequestsPage = lazyPage(loadFarmPages2, 'FarmRequestsPage');
const HaulagePage = lazyPage(loadFarmPages2, 'HaulagePage');
const loadEmployeesPage = () => import('./pages/EmployeesPage');
const EmployeeDetailPage = lazyPage(loadEmployeesPage, 'EmployeeDetailPage');
const EmployeesPage = lazyPage(loadEmployeesPage, 'EmployeesPage');
const loadHrPages = () => import('./pages/HrPages');
const AttendancePage = lazyPage(loadHrPages, 'AttendancePage');
const loadHrDeskPages = () => import('./pages/HrDeskPages');
const HrReportsPage = lazyPage(loadHrDeskPages, 'HrReportsPage');
const LeavePage = lazyPage(loadHrDeskPages, 'LeavePage');
const LifecyclePage = lazyPage(loadHrPages, 'LifecyclePage');
const RecruitmentPage = lazyPage(loadHrDeskPages, 'RecruitmentPage');
const loadHrRecordsPages = () => import('./pages/HrRecordsPages');
const ContractsPage = lazyPage(loadHrRecordsPages, 'ContractsPage');
const ExitsPage = lazyPage(loadHrRecordsPages, 'ExitsPage');
const HrSettingsPage = lazyPage(loadHrRecordsPages, 'HrSettingsPage');
const LetterPage = lazyPage(loadHrRecordsPages, 'LetterPage');
const NotificationsPage = lazyPage(loadHrRecordsPages, 'NotificationsPage');
const loadFinancePages = () => import('./pages/FinancePages');
const BudgetsPage = lazyPage(loadFinancePages, 'BudgetsPage');
const FinanceReportsPage = lazyPage(loadFinancePages, 'FinanceReportsPage');
const LedgerPage = lazyPage(loadFinancePages, 'LedgerPage');
const PaymentsPage = lazyPage(loadFinancePages, 'PaymentsPage');
const IncomePage = lazyPage(loadFinancePages, 'IncomePage');
const loadSupplyPages = () => import('./pages/SupplyPages');
const InventoryPage = lazyPage(loadSupplyPages, 'InventoryPage');
const OrdersPage = lazyPage(loadSupplyPages, 'OrdersPage');
const RequisitionsPage = lazyPage(loadSupplyPages, 'RequisitionsPage');
const StockReportsPage = lazyPage(loadSupplyPages, 'StockReportsPage');
const SuppliersPage = lazyPage(loadSupplyPages, 'SuppliersPage');
const loadOrganisationPages = () => import('./pages/OrganisationPages');
const BranchesPage = lazyPage(loadOrganisationPages, 'BranchesPage');
const DepartmentsPage = lazyPage(loadOrganisationPages, 'DepartmentsPage');
const LocationsPage = lazyPage(loadOrganisationPages, 'LocationsPage');
const PositionsPage = lazyPage(loadOrganisationPages, 'PositionsPage');
const loadRolesPage = () => import('./pages/RolesPage');
const RolesPage = lazyPage(loadRolesPage, 'RolesPage');
const loadUsersPage = () => import('./pages/UsersPage');
const UsersPage = lazyPage(loadUsersPage, 'UsersPage');
const loadLegalPages = () => import('./pages/LegalPages');
const PrivacyPage = lazyPage(loadLegalPages, 'PrivacyPage');
const TermsPage = lazyPage(loadLegalPages, 'TermsPage');
const loadLegalPage = () => import('./pages/LegalPage');
const LegalPage = lazyPage(loadLegalPage, 'LegalPage');
const loadOperationsPage = () => import('./pages/OperationsPage');
const OperationsPage = lazyPage(loadOperationsPage, 'OperationsPage');
const loadExecutivePage = () => import('./pages/ExecutivePage');
const ExecutivePage = lazyPage(loadExecutivePage, 'ExecutivePage');
const loadReportsPage = () => import('./pages/ReportsPage');
const ReportsPage = lazyPage(loadReportsPage, 'ReportsPage');
const loadPayrollPage = () => import('./pages/PayrollPage');
const PayrollPage = lazyPage(loadPayrollPage, 'PayrollPage');
const loadSelfServicePages = () => import('./pages/SelfServicePages');
const MyPayslipsPage = lazyPage(loadSelfServicePages, 'MyPayslipsPage');
const MyProfilePage = lazyPage(loadSelfServicePages, 'MyProfilePage');
const loadSettingsPage = () => import('./pages/SettingsPage');
const SettingsPage = lazyPage(loadSettingsPage, 'SettingsPage');
const loadWorkflowsPage = () => import('./pages/WorkflowsPage');
const WorkflowsPage = lazyPage(loadWorkflowsPage, 'WorkflowsPage');

/** After the first page is on screen, fetch the other pages quietly so later clicks open at once. */
export function prefetchPages(): void {
  for (const load of [loadApprovalsPage, loadAuditPage, loadChangeRequestsPage, loadCompanyPage, loadDashboardPage, loadManagementPages, loadFarmPages, loadFarmPages2, loadEmployeesPage, loadHrPages, loadHrRecordsPages, loadFinancePages, loadSupplyPages, loadOrganisationPages, loadRolesPage, loadUsersPage, loadLegalPages, loadLegalPage, loadOperationsPage, loadExecutivePage, loadReportsPage, loadPayrollPage, loadSelfServicePages, loadSettingsPage, loadWorkflowsPage]) load().catch(() => undefined);
}

function Guard({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  useEffect(() => {
    if (!user) return;
    const idle = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 1500));
    idle(() => prefetchPages());
  }, [user]);
  if (!ready) {
    return <div className="grid min-h-screen place-items-center text-sm text-slate-500">Loading {PRODUCT_NAME}…</div>;
  }
  // Visitors who are not signed in see the product's home page at the root, and sign in for anything else.
  if (!user) return location.pathname === '/' ? <LandingPage /> : <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <Navigate to="/account/password" replace />;
  return children;
}

export function App() {
  return (
    <Suspense fallback={null}>
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<CompanySignupPage />} />
      <Route path="/operator" element={<OperatorPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/account/password" element={<PasswordPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route element={<Guard><Shell /></Guard>}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/welcome" element={<WelcomePage />} />
        <Route path="/billing" element={<BillingPage />} />
        <Route path="/admin/modules" element={<ModulesPage />} />
        <Route path="/company" element={<CompanyPage />} />
        <Route path="/company-overview" element={<CompanyOverviewPage />} />
        <Route path="/management" element={<ManagementPage />} />
        <Route path="/registers" element={<RegistersIndexPage />} />
        <Route path="/registers/:code" element={<RegisterPage />} />
        <Route path="/admin/governance" element={<GovernancePage />} />
        <Route path="/organisation/branches" element={<BranchesPage />} />
        <Route path="/organisation/locations" element={<LocationsPage />} />
        <Route path="/organisation/departments" element={<DepartmentsPage />} />
        <Route path="/organisation/positions" element={<PositionsPage />} />
        <Route path="/organisation/changes" element={<ChangeRequestsPage />} />
        <Route path="/approvals" element={<ApprovalsPage />} />
        <Route path="/approvals/workflows" element={<WorkflowsPage />} />
        <Route path="/approvals/:id" element={<ApprovalDetailPage />} />
        <Route path="/hr" element={<LeavePage />} />
        <Route path="/hr/attendance" element={<AttendancePage />} />
        <Route path="/hr/recruitment" element={<RecruitmentPage />} />
        <Route path="/hr/lifecycle" element={<LifecyclePage />} />
        <Route path="/hr/reports" element={<HrReportsPage />} />
        <Route path="/hr/contracts" element={<ContractsPage />} />
        <Route path="/hr/exits" element={<ExitsPage />} />
        <Route path="/hr/settings" element={<HrSettingsPage />} />
        <Route path="/hr/letters/:id" element={<LetterPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/procurement" element={<RequisitionsPage />} />
        <Route path="/procurement/orders" element={<OrdersPage />} />
        <Route path="/procurement/suppliers" element={<SuppliersPage />} />
        <Route path="/inventory" element={<InventoryPage />} />
        <Route path="/inventory/reports" element={<StockReportsPage />} />
        <Route path="/finance" element={<LedgerPage />} />
        <Route path="/finance/income" element={<IncomePage />} />
        <Route path="/finance/payments" element={<PaymentsPage />} />
        <Route path="/finance/budgets" element={<BudgetsPage />} />
        <Route path="/finance/reports" element={<FinanceReportsPage />} />
        <Route path="/payroll" element={<PayrollPage />} />
        <Route path="/my/payslips" element={<MyPayslipsPage />} />
        <Route path="/my/profile" element={<MyProfilePage />} />
        <Route path="/legal" element={<LegalPage />} />
        <Route path="/operations" element={<OperationsPage />} />
        <Route path="/farm" element={<FarmOverviewPage />} />
        <Route path="/farm/locations" element={<FarmLocationsPage />} />
        <Route path="/farm/locations/:id" element={<FarmRecordPage />} />
        <Route path="/farm/teams" element={<FarmTeamsPage />} />
        <Route path="/farm/schedule" element={<FarmSchedulePage />} />
        <Route path="/farm/daily" element={<FarmDailyPage />} />
        <Route path="/farm/inspections" element={<FarmInspectionsPage />} />
        <Route path="/farm/crops" element={<FarmCropsPage />} />
        <Route path="/farm/targets" element={<FarmTargetsPage />} />
        <Route path="/farm/harvests" element={<FarmHarvestsPage />} />
        <Route path="/farm/yield" element={<FarmYieldPage />} />
        <Route path="/farm/equipment" element={<FarmEquipmentPage />} />
        <Route path="/farm/inputs" element={<FarmInputsPage />} />
        <Route path="/farm/requests" element={<FarmRequestsPage />} />
        <Route path="/farm/produce" element={<FarmProducePage />} />
        <Route path="/farm/pending" element={<FarmPendingPage />} />
        <Route path="/farm/incidents" element={<FarmIncidentsPage />} />
        <Route path="/farm/dispatch" element={<FarmDispatchPage />} />
        <Route path="/farm/reports" element={<FarmReportsPage />} />
        <Route path="/haulage" element={<HaulagePage />} />
        <Route path="/executive" element={<ExecutivePage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/employees" element={<EmployeesPage />} />
        <Route path="/employees/:id" element={<EmployeeDetailPage />} />
        <Route path="/admin/users" element={<UsersPage />} />
        <Route path="/admin/roles" element={<RolesPage />} />
        <Route path="/admin/audit" element={<AuditPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
    </Routes>
    </Suspense>
  );
}
