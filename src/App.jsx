import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes, Navigate } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { LanguageProvider } from '@/lib/LanguageContext';
import { NavigationGuardProvider } from '@/lib/NavigationGuardContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ProtectedRoute from '@/components/ProtectedRoute';
import Login from '@/pages/Login';
import Register from '@/pages/Register';
import ForgotPassword from '@/pages/ForgotPassword';
import ResetPassword from '@/pages/ResetPassword';
import Layout from '@/components/Layout';
import Dashboard from '@/pages/Dashboard';
import QuoteBuilder from '@/pages/QuoteBuilder';
import QuotePreview from '@/pages/QuotePreview';
import Approvals from '@/pages/Approvals';
import MaterialOrder from '@/pages/MaterialOrder';
import MaterialOrders from '@/pages/MaterialOrders';
import MaterialOrderCreate from '@/pages/MaterialOrderCreate';
import MaterialOrderEdit from '@/pages/MaterialOrderEdit';
import ArrivedMaterialsReport from '@/pages/ArrivedMaterialsReport';
import Customers from '@/pages/Customers';
import Leads from '@/pages/Leads';
import LeadAutomation from '@/pages/LeadAutomation';
import MasterCalendar from '@/pages/MasterCalendar';
import Settings from '@/pages/Settings';
import Reporting from '@/pages/Reporting';
import ReceiptBreakdown from '@/pages/ReceiptBreakdown';
import Users from '@/pages/Users';
import ReassignmentTool from '@/pages/ReassignmentTool';
import Profile from '@/pages/Profile';
import SignContract from '@/pages/SignContract';
import PublicQuoteView from '@/pages/PublicQuoteView';
import ContractorReport from '@/pages/ContractorReport.jsx';
import OverduePayments from '@/pages/OverduePayments';
import PaymentSummary from '@/pages/PaymentSummary';
import FinancialOperations from '@/pages/FinancialOperations';
import SchedulingDashboard from '@/pages/SchedulingDashboard';
import SchedulingTemplates from '@/pages/SchedulingTemplates';
import MaterialsStatus from '@/pages/MaterialsStatus';
import SignedContracts from '@/pages/SignedContracts';
import PaymentAlerts from '@/pages/PaymentAlerts';
import PaymentHolds from '@/pages/PaymentHolds';
import Vendors from '@/pages/Vendors';
import SalesRepProfile from '@/pages/SalesRepProfile';
import SalesReps from '@/pages/SalesReps';
import ContractorDashboard from '@/pages/ContractorDashboard';
import LeadPerformance from '@/pages/LeadPerformance';
import SalesDashboard from '@/pages/SalesDashboard';
import SalesManagerDashboard from '@/pages/SalesManagerDashboard';
import FinanceDashboard from '@/pages/FinanceDashboard';
import SubcontractorPayments from '@/pages/SubcontractorPayments';
import OperationsDashboard from '@/pages/OperationsDashboard';
import EmailLogs from '@/pages/EmailLogs';
import Escalations from '@/pages/Escalations';
import Warranties from '@/pages/Warranties';
import SystemDocumentation from '@/pages/SystemDocumentation';
import CustomerPortal from '@/pages/CustomerPortal';
import QuoteEngagementDashboard from '@/pages/QuoteEngagementDashboard';
import StandaloneVisualizer from '@/pages/StandaloneVisualizer';
import ContractorsManagement from '@/pages/ContractorsManagement';
import HRPortal from '@/pages/HRPortal';
import StaffDirectory from '@/pages/hr/StaffDirectory';
import InstallerDirectoryPage from '@/pages/hr/InstallerDirectoryPage';
import CompliancePage from '@/pages/hr/CompliancePage';
import LegalPage from '@/pages/hr/LegalPage';
import PurchasingVendors from '@/pages/PurchasingVendors';
import DocumentRepository from '@/pages/hr/DocumentRepository';
import RoughMaterialsAdvisor from '@/pages/RoughMaterialsAdvisor';
import SupportChat from '@/pages/SupportChat';
import SupportTickets from '@/pages/SupportTickets';
import TemplateLibrary from '@/pages/TemplateLibrary.jsx';
import StaleQuotes from '@/pages/StaleQuotes';
import DocumentTemplates from '@/pages/DocumentTemplates';
import InstallerMatching from '@/pages/InstallerMatching';
import PasscodeGate from '@/pages/PasscodeGate';
import SecurityActivityLog from '@/pages/SecurityActivityLog';
import RolePINManagement from '@/pages/RolePINManagement';
import InvoiceReconciliation from '@/pages/InvoiceReconciliation';
import POTracking from '@/pages/POTracking';
import PurchasingDashboard from '@/pages/PurchasingDashboard';
import FinanceHub from '@/pages/FinanceHub';
import TaxRateSettings from '@/pages/TaxRateSettings';
import QuotesDashboard from '@/pages/QuotesDashboard';
import HDLeadIntakeDashboard from '@/pages/HDLeadIntakeDashboard';
import SystemOverview from '@/pages/SystemOverview';
import Payroll from '@/pages/Payroll';
import AgentLearning from '@/pages/AgentLearning';
import VocResponse from '@/pages/VocResponse';
import SystemWireframe from '@/pages/SystemWireframe';
import HDIntegrationDashboard from '@/pages/HDIntegrationDashboard';
import Mentions from '@/pages/Mentions';
import OAuthConsent from '@/pages/OAuthConsent';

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
        <Route path="/" element={<Dashboard />} />
        <Route path="/quote/:id" element={<QuoteBuilder />} />
        <Route path="/quote-preview/:id" element={<QuotePreview />} />
        <Route path="/leads" element={<Leads />} />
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
        <Route path="/reporting" element={<Reporting />} />
        <Route path="/contractor-report" element={<ContractorReport />} />
        <Route path="/overdue-payments" element={<OverduePayments />} />
        <Route path="/payment-summary" element={<PaymentSummary />} />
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
        <Route path="/lead-performance" element={<LeadPerformance />} />
        <Route path="/sales" element={<SalesDashboard />} />
        <Route path="/sales-manager" element={<SalesManagerDashboard />} />
        <Route path="/finance" element={<FinanceHub />} />
        <Route path="/subcontractor-payments" element={<SubcontractorPayments />} />
        <Route path="/operations" element={<OperationsDashboard />} />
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
        <Route path="/quotes" element={<QuotesDashboard />} />
        <Route path="/hd-intake" element={<HDLeadIntakeDashboard />} />
        <Route path="/system-overview" element={<SystemOverview />} />
        <Route path="/payroll" element={<Payroll />} />
        <Route path="/agent-learning" element={<AgentLearning />} />
        <Route path="/hd-integration" element={<HDIntegrationDashboard />} />
        <Route path="/system-wireframe" element={<SystemWireframe />} />
        <Route path="/lead-automation" element={<LeadAutomation />} />
        <Route path="/master-calendar" element={<MasterCalendar />} />
        <Route path="/mentions" element={<Mentions />} />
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
        <Routes>
          <Route path="/sign-contract/:id" element={<SignContract />} />
          <Route path="/public-quote/:id" element={<PublicQuoteView />} />
          <Route path="/voc-response/:id" element={<VocResponse />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/passcode-gate" element={
            <AuthProvider>
              <PasscodeGate />
            </AuthProvider>
          } />
          <Route path="/*" element={
            <AuthProvider>
              <LanguageProvider>
                <NavigationGuardProvider>
                  <AuthenticatedApp />
                </NavigationGuardProvider>
              </LanguageProvider>
            </AuthProvider>
          } />
        </Routes>
        <Toaster />
      </Router>
    </QueryClientProvider>
  )
}

export default App