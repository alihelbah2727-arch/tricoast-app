import React, { Suspense } from 'react';
import { lazyRetry as lazy } from '@/lib/lazyRetry';
import { Toaster } from "@/components/ui/toaster"
import { Toaster as SonnerToaster } from "@/components/ui/sonner"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes, Navigate, useLocation } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { LanguageProvider } from '@/lib/LanguageContext';
import { NavigationGuardProvider } from '@/lib/NavigationGuardContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ProtectedRoute from '@/components/ProtectedRoute';
import Layout from '@/components/Layout';
import PullToRefresh from '@/components/PullToRefresh';
import ChunkErrorBoundary from '@/components/ChunkErrorBoundary';
import RealtimeSyncProvider from '@/components/RealtimeSyncProvider';

// Lazily-loaded pages — reduces initial bundle size for native mobile deployment.
const Login = lazy(() => import('@/pages/Login'));
const Register = lazy(() => import('@/pages/Register'));
const ForgotPassword = lazy(() => import('@/pages/ForgotPassword'));
const ResetPassword = lazy(() => import('@/pages/ResetPassword'));
const OAuthConsent = lazy(() => import('@/pages/OAuthConsent'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
// New UI: a consultant's home page is Today (what to do now), not the dashboard.
const ConsultantToday = lazy(() => import('@/pages/ConsultantToday'));
const ManagerToday = lazy(() => import('@/pages/ManagerToday'));
const MyMoney = lazy(() => import('@/pages/MyMoney'));
const Metrics = lazy(() => import('@/pages/Metrics')); // New UI
const QuoteBuilder = lazy(() => import('@/pages/QuoteBuilder'));
const QuotePreview = lazy(() => import('@/pages/QuotePreview'));
const Approvals = lazy(() => import('@/pages/Approvals'));
const MaterialOrder = lazy(() => import('@/pages/MaterialOrder'));
const MaterialOrders = lazy(() => import('@/pages/MaterialOrders'));
const MaterialOrderCreate = lazy(() => import('@/pages/MaterialOrderCreate'));
const MaterialOrderEdit = lazy(() => import('@/pages/MaterialOrderEdit'));
const ArrivedMaterialsReport = lazy(() => import('@/pages/ArrivedMaterialsReport'));
const Customers = lazy(() => import('@/pages/Customers'));
const Leads = lazy(() => import('@/pages/Leads'));
const LeadAutomation = lazy(() => import('@/pages/LeadAutomation'));
const MasterCalendar = lazy(() => import('@/pages/MasterCalendar'));
const Settings = lazy(() => import('@/pages/Settings'));
const Reporting = lazy(() => import('@/pages/Reporting'));
const ReceiptBreakdown = lazy(() => import('@/pages/ReceiptBreakdown'));
const Users = lazy(() => import('@/pages/Users'));
const ReassignmentTool = lazy(() => import('@/pages/ReassignmentTool'));
const Profile = lazy(() => import('@/pages/Profile'));
const SignContract = lazy(() => import('@/pages/SignContract'));
const MeetingRsvp = lazy(() => import('@/pages/MeetingRsvp'));
const PublicQuoteView = lazy(() => import('@/pages/PublicQuoteView'));
const ContractorReport = lazy(() => import('@/pages/ContractorReport.jsx'));
const OverduePayments = lazy(() => import('@/pages/OverduePayments'));
const PaymentSummary = lazy(() => import('@/pages/PaymentSummary'));
const PaymentMismatchReport = lazy(() => import('@/pages/PaymentMismatchReport'));
const FinancialOperations = lazy(() => import('@/pages/FinancialOperations'));
const SchedulingDashboard = lazy(() => import('@/pages/SchedulingDashboard'));
const SchedulingTemplates = lazy(() => import('@/pages/SchedulingTemplates'));
const MaterialsStatus = lazy(() => import('@/pages/MaterialsStatus'));
const SignedContracts = lazy(() => import('@/pages/SignedContracts'));
const PaymentAlerts = lazy(() => import('@/pages/PaymentAlerts'));
const PaymentHolds = lazy(() => import('@/pages/PaymentHolds'));
const Vendors = lazy(() => import('@/pages/Vendors'));
const SalesRepProfile = lazy(() => import('@/pages/SalesRepProfile'));
const SalesReps = lazy(() => import('@/pages/SalesReps'));
const ContractorDashboard = lazy(() => import('@/pages/ContractorDashboard'));
const LeadPerformance = lazy(() => import('@/pages/LeadPerformance'));
const SalesResults = lazy(() => import('@/pages/SalesResults')); // New UI: the Sales area's Overview (replaces the old Sales page)
const SalesArea = lazy(() => import('@/components/sales/SalesArea'));
const SalesManagerDashboard = lazy(() => import('@/pages/SalesManagerDashboard'));
const FinanceDashboard = lazy(() => import('@/pages/FinanceDashboard'));
const SubcontractorPayments = lazy(() => import('@/pages/SubcontractorPayments'));
const OperationsDashboard = lazy(() => import('@/pages/OperationsDashboard'));
const OperationsManagerDashboard = lazy(() => import('@/pages/OperationsManagerDashboard'));
const ProjectManagerDashboard = lazy(() => import('@/pages/ProjectManagerDashboard'));
const EmailLogs = lazy(() => import('@/pages/EmailLogs'));
const Escalations = lazy(() => import('@/pages/Escalations'));
const Warranties = lazy(() => import('@/pages/Warranties'));
const SystemDocumentation = lazy(() => import('@/pages/SystemDocumentation'));
const CustomerPortal = lazy(() => import('@/pages/CustomerPortal'));
const QuoteEngagementDashboard = lazy(() => import('@/pages/QuoteEngagementDashboard'));
const StandaloneVisualizer = lazy(() => import('@/pages/StandaloneVisualizer'));
const ContractorsManagement = lazy(() => import('@/pages/ContractorsManagement'));
const HRPortal = lazy(() => import('@/pages/HRPortal'));
const StaffDirectory = lazy(() => import('@/pages/hr/StaffDirectory'));
const InstallerDirectoryPage = lazy(() => import('@/pages/hr/InstallerDirectoryPage'));
const CompliancePage = lazy(() => import('@/pages/hr/CompliancePage'));
const LegalPage = lazy(() => import('@/pages/hr/LegalPage'));
const PurchasingVendors = lazy(() => import('@/pages/PurchasingVendors'));
const DocumentRepository = lazy(() => import('@/pages/hr/DocumentRepository'));
const RoughMaterialsAdvisor = lazy(() => import('@/pages/RoughMaterialsAdvisor'));
const SupportChat = lazy(() => import('@/pages/SupportChat'));
const SupportTickets = lazy(() => import('@/pages/SupportTickets'));
const TemplateLibrary = lazy(() => import('@/pages/TemplateLibrary.jsx'));
const StaleQuotes = lazy(() => import('@/pages/StaleQuotes'));
const DocumentTemplates = lazy(() => import('@/pages/DocumentTemplates'));
const InstallerMatching = lazy(() => import('@/pages/InstallerMatching'));
const PasscodeGate = lazy(() => import('@/pages/PasscodeGate'));
const SecurityActivityLog = lazy(() => import('@/pages/SecurityActivityLog'));
const RolePINManagement = lazy(() => import('@/pages/RolePINManagement'));
const InvoiceReconciliation = lazy(() => import('@/pages/InvoiceReconciliation'));
const POTracking = lazy(() => import('@/pages/POTracking'));
const PurchasingDashboard = lazy(() => import('@/pages/PurchasingDashboard'));
const FinanceHub = lazy(() => import('@/pages/FinanceHub'));
const TaxRateSettings = lazy(() => import('@/pages/TaxRateSettings'));
const QuotesDashboard = lazy(() => import('@/pages/QuotesDashboard'));
const HDLeadIntakeDashboard = lazy(() => import('@/pages/HDLeadIntakeDashboard'));
const SystemOverview = lazy(() => import('@/pages/SystemOverview'));
const Payroll = lazy(() => import('@/pages/Payroll'));
const AgentLearning = lazy(() => import('@/pages/AgentLearning'));
const VocResponse = lazy(() => import('@/pages/VocResponse'));
const SystemWireframe = lazy(() => import('@/pages/SystemWireframe'));
const HDIntegrationDashboard = lazy(() => import('@/pages/HDIntegrationDashboard'));
const Messages = lazy(() => import('@/pages/Messages'));
const AICalling = lazy(() => import('@/pages/AICalling'));
const OSOverviewDeck = lazy(() => import('@/pages/OSOverviewDeck'));
const RoleAccountability = lazy(() => import('@/pages/RoleAccountability'));
const DatabaseBackup = lazy(() => import('@/pages/DatabaseBackup'));
const QADashboard = lazy(() => import('@/pages/QADashboard'));
const InstallerScopeView = lazy(() => import('@/pages/InstallerScopeView'));
const SubcontractorInvoicing = lazy(() => import('@/pages/SubcontractorInvoicing'));
const MyJobs = lazy(() => import('@/pages/MyJobs'));
const Resources = lazy(() => import('@/pages/Resources'));

// New UI: consultants (role 'user') land on Today, sales managers on Team today;
// everyone else keeps the dashboard (also at /dashboard for a manager).
function HomePage() {
  const { user } = useAuth();
  if (user?.role === 'user') return <ConsultantToday user={user} />;
  if (user?.role === 'sales_manager') return <ManagerToday user={user} />;
  return <Dashboard />;
}

// New UI: the old Sales page is not a consultant page any more; send them to its replacements.
function SalesRoute() {
  const { user } = useAuth();
  const location = useLocation();
  if (user?.role === 'user') {
    const tab = new URLSearchParams(location.search).get('tab');
    return <Navigate to={tab === 'commission' ? '/my-money' : '/leads'} replace />;
  }
  return <SalesResults />;
}

function PageLoader() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="w-7 h-7 border-[3px] border-muted border-t-primary rounded-full animate-spin" />
    </div>
  );
}

const AuthenticatedApp = () => {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/oauth/consent" element={<OAuthConsent />} />
      <Route element={<ProtectedRoute unauthenticatedElement={<Navigate to="/login" replace />} />}>
      <Route element={<Layout />}>
        <Route path="/" element={<PullToRefresh><HomePage /></PullToRefresh>} />
        {/* New UI: a consultant's old dashboard (sold-job progress / Job Search, approvals, cycle time),
            reached from the account menu now that their home page is Today. */}
        <Route path="/dashboard" element={<PullToRefresh><Dashboard /></PullToRefresh>} />
        <Route path="/metrics" element={<SalesArea><Metrics /></SalesArea>} />
        <Route path="/metrics/:section" element={<SalesArea><Metrics /></SalesArea>} />
        <Route path="/quote/:id" element={<QuoteBuilder />} />
        <Route path="/quote-preview/:id" element={<QuotePreview />} />
        <Route path="/leads" element={<PullToRefresh><Leads /></PullToRefresh>} />
        <Route path="/customers" element={<Customers />} />
        <Route path="/approvals" element={<Approvals />} />
        <Route path="/material-order/:id" element={<MaterialOrder />} />
        <Route path="/material-orders" element={<MaterialOrders />} />
        <Route path="/material-order-create" element={<MaterialOrderCreate />} />
        <Route path="/material-order-edit/:id" element={<MaterialOrderEdit />} />
        <Route path="/arrived-materials" element={<ArrivedMaterialsReport />} />
        <Route path="/receipts" element={<ReceiptBreakdown />} />
        <Route path="/users" element={<Users />} />
        <Route path="/reassignment-tool" element={<ReassignmentTool />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/reporting" element={<SalesArea><Reporting /></SalesArea>} />
        <Route path="/contractor-report" element={<ContractorReport />} />
        <Route path="/overdue-payments" element={<OverduePayments />} />
        <Route path="/payment-summary" element={<PaymentSummary />} />
        <Route path="/payment-mismatch-report" element={<PaymentMismatchReport />} />
        <Route path="/financial-operations" element={<FinancialOperations />} />
        <Route path="/scheduling" element={<SchedulingDashboard />} />
        <Route path="/scheduling-templates" element={<SchedulingTemplates />} />
        <Route path="/materials-status" element={<MaterialsStatus />} />
        <Route path="/signed-contracts" element={<SignedContracts />} />
        <Route path="/payment-alerts" element={<PaymentAlerts />} />
        <Route path="/payment-holds" element={<PaymentHolds />} />
        <Route path="/subcontractors" element={<Vendors />} />
        <Route path="/vendors" element={<PurchasingVendors />} />
        <Route path="/sales-reps" element={<SalesReps />} />
        <Route path="/sales-rep/:email" element={<SalesRepProfile />} />
        <Route path="/contractor-dashboard" element={<ContractorDashboard />} />
        <Route path="/my-jobs" element={<MyJobs />} />
        <Route path="/resources" element={<Resources />} />
        <Route path="/invoicing" element={<SubcontractorInvoicing />} />
        <Route path="/lead-performance" element={<LeadPerformance />} />
        <Route path="/sales" element={<SalesRoute />} />
        <Route path="/my-money" element={<MyMoney />} />
        <Route path="/sales-manager" element={<SalesManagerDashboard />} />
        <Route path="/finance" element={<FinanceHub />} />
        <Route path="/subcontractor-payments" element={<SubcontractorPayments />} />
        <Route path="/operations" element={<OperationsDashboard />} />
        <Route path="/operations-manager" element={<OperationsManagerDashboard />} />
        <Route path="/project-manager" element={<ProjectManagerDashboard />} />
        <Route path="/email-logs" element={<EmailLogs />} />
        <Route path="/escalations" element={<Escalations />} />
        <Route path="/warranties" element={<Warranties />} />
        <Route path="/system-docs" element={<SystemDocumentation />} />
        <Route path="/quote-engagement" element={<QuoteEngagementDashboard />} />
        <Route path="/visualizer/:tab" element={<StandaloneVisualizer />} />
        <Route path="/contractors" element={<ContractorsManagement />} />
        <Route path="/hr" element={<HRPortal />} />
        <Route path="/hr/staff" element={<StaffDirectory />} />
        <Route path="/hr/installers" element={<InstallerDirectoryPage />} />
        <Route path="/hr/compliance" element={<CompliancePage />} />
        <Route path="/hr/legal" element={<LegalPage />} />
        <Route path="/hr/documents" element={<DocumentRepository />} />

        <Route path="/rough-materials-advisor" element={<RoughMaterialsAdvisor />} />
        <Route path="/support" element={<SupportChat />} />
        <Route path="/support-tickets" element={<SupportTickets />} />
        <Route path="/template-library" element={<TemplateLibrary />} />
        <Route path="/stale-quotes" element={<StaleQuotes />} />
        <Route path="/document-templates" element={<DocumentTemplates />} />
        <Route path="/installer-matching" element={<InstallerMatching />} />
        <Route path="/security-logs" element={<SecurityActivityLog />} />
        <Route path="/role-pin-management" element={<RolePINManagement />} />
        <Route path="/invoice-reconciliation" element={<InvoiceReconciliation />} />
        <Route path="/po-tracking" element={<POTracking />} />
        <Route path="/purchasing" element={<PurchasingDashboard />} />
        <Route path="/tax-rates" element={<TaxRateSettings />} />
        <Route path="/quotes" element={<PullToRefresh><QuotesDashboard /></PullToRefresh>} />
        <Route path="/hd-intake" element={<HDLeadIntakeDashboard />} />
        <Route path="/system-overview" element={<SystemOverview />} />
        <Route path="/payroll" element={<Payroll />} />
        <Route path="/agent-learning" element={<AgentLearning />} />
        <Route path="/hd-integration" element={<HDIntegrationDashboard />} />
        <Route path="/system-wireframe" element={<SystemWireframe />} />
        <Route path="/lead-automation" element={<LeadAutomation />} />
        <Route path="/master-calendar" element={<MasterCalendar />} />
        <Route path="/messages" element={<Messages />} />
        <Route path="/ai-calling" element={<AICalling />} />
        <Route path="/os-overview" element={<OSOverviewDeck />} />
        <Route path="/role-accountability" element={<RoleAccountability />} />
        <Route path="/database-backup" element={<DatabaseBackup />} />
        <Route path="/qa" element={<QADashboard />} />
        <Route path="/mentions" element={<Navigate to="/messages" replace />} />
      </Route>
      </Route>{/* end ProtectedRoute */}
      <Route path="/customer-portal" element={<CustomerPortal />} />
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};


function App() {

  return (
    <QueryClientProvider client={queryClientInstance}>
      <Router>
        <ChunkErrorBoundary>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/sign-contract/:id" element={<SignContract />} />
            <Route path="/sign-contract/:id/:token" element={<SignContract />} />
            <Route path="/public-quote/:id" element={<PublicQuoteView />} />
            <Route path="/public-quote/:id/:token" element={<PublicQuoteView />} />
            {/* Tolerates a duplicated trailing segment from an already-sent link */}
            <Route path="/public-quote/:id/:token/*" element={<PublicQuoteView />} />
            <Route path="/voc-response/:id" element={<VocResponse />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/installer-scope/:token" element={<InstallerScopeView />} />
            <Route path="/rsvp/:token" element={<MeetingRsvp />} />
            <Route path="/passcode-gate" element={
              <AuthProvider>
                <PasscodeGate />
              </AuthProvider>
            } />
            <Route path="/*" element={
              <AuthProvider>
                <LanguageProvider>
                  <NavigationGuardProvider>
                    <RealtimeSyncProvider>
                      <AuthenticatedApp />
                    </RealtimeSyncProvider>
                  </NavigationGuardProvider>
                </LanguageProvider>
              </AuthProvider>
            } />
          </Routes>
        </Suspense>
        </ChunkErrorBoundary>
        <Toaster />
        <SonnerToaster position="top-right" richColors closeButton />
      </Router>
    </QueryClientProvider>
  )
}

export default App