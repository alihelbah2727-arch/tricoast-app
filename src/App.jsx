import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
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
import Settings from '@/pages/Settings';
import Reporting from '@/pages/Reporting';
import ReceiptBreakdown from '@/pages/ReceiptBreakdown';
import Users from '@/pages/Users';
import Profile from '@/pages/Profile';
import SignContract from '@/pages/SignContract';
import PublicQuoteView from '@/pages/PublicQuoteView';
import ContractorReport from '@/pages/ContractorReport.jsx';
import OverduePayments from '@/pages/OverduePayments';
import PaymentSummary from '@/pages/PaymentSummary';
import SchedulingDashboard from '@/pages/SchedulingDashboard';
import MaterialsStatus from '@/pages/MaterialsStatus';
import SignedContracts from '@/pages/SignedContracts';
import PaymentAlerts from '@/pages/PaymentAlerts';
import Vendors from '@/pages/Vendors';
import SalesRepProfile from '@/pages/SalesRepProfile';
import SalesReps from '@/pages/SalesReps';
import ContractorDashboard from '@/pages/ContractorDashboard';
import LeadPerformance from '@/pages/LeadPerformance';
import SalesDashboard from '@/pages/SalesDashboard';
import SalesManagerDashboard from '@/pages/SalesManagerDashboard';
import FinanceDashboard from '@/pages/FinanceDashboard';
import OperationsDashboard from '@/pages/OperationsDashboard';
import EmailLogs from '@/pages/EmailLogs';
import Escalations from '@/pages/Escalations';
import Warranties from '@/pages/Warranties';
import SystemDocumentation from '@/pages/SystemDocumentation';
import CustomerPortal from '@/pages/CustomerPortal';
import QuoteEngagementDashboard from '@/pages/QuoteEngagementDashboard';
import StandaloneVisualizer from '@/pages/StandaloneVisualizer';
import ContractorsManagement from '@/pages/ContractorsManagement';

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin } = useAuth();

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      // Redirect to login automatically
      navigateToLogin();
      return null;
    }
  }

  // Render the main app
  return (
    <Routes>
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
        <Route path="/settings" element={<Settings />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/reporting" element={<Reporting />} />
        <Route path="/sign-contract/:id" element={<SignContract />} />
        <Route path="/contractor-report" element={<ContractorReport />} />
        <Route path="/overdue-payments" element={<OverduePayments />} />
        <Route path="/payment-summary" element={<PaymentSummary />} />
        <Route path="/scheduling" element={<SchedulingDashboard />} />
        <Route path="/materials-status" element={<MaterialsStatus />} />
        <Route path="/signed-contracts" element={<SignedContracts />} />
        <Route path="/payment-alerts" element={<PaymentAlerts />} />
        <Route path="/vendors" element={<Vendors />} />
        <Route path="/sales-reps" element={<SalesReps />} />
        <Route path="/sales-rep/:email" element={<SalesRepProfile />} />
        <Route path="/contractor-dashboard" element={<ContractorDashboard />} />
        <Route path="/lead-performance" element={<LeadPerformance />} />
        <Route path="/sales" element={<SalesDashboard />} />
        <Route path="/sales-manager" element={<SalesManagerDashboard />} />
        <Route path="/finance" element={<FinanceDashboard />} />
        <Route path="/operations" element={<OperationsDashboard />} />
        <Route path="/email-logs" element={<EmailLogs />} />
        <Route path="/escalations" element={<Escalations />} />
        <Route path="/warranties" element={<Warranties />} />
        <Route path="/system-docs" element={<SystemDocumentation />} />
        <Route path="/quote-engagement" element={<QuoteEngagementDashboard />} />
        <Route path="/visualizer/:tab" element={<StandaloneVisualizer />} />
        <Route path="/contractors" element={<ContractorsManagement />} />
      </Route>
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
          <Route path="/*" element={
            <AuthProvider>
              <AuthenticatedApp />
            </AuthProvider>
          } />
        </Routes>
        <Toaster />
      </Router>
    </QueryClientProvider>
  )
}

export default App