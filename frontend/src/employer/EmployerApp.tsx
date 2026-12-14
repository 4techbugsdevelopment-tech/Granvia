import ReleaseAttachments from '../components/ReleaseAttachments';
import { exitAdminEmployerAccess } from '../lib/adminEmployerAccess';
import EmployerReportingHub from './EmployerReportingHub';
import { useHiringRefresh } from '../hooks/useHiringRefresh';
import { Children, isValidElement, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3, Briefcase, Building2, CalendarCheck, CheckCircle, ClipboardList,
  CreditCard, FileText, Handshake, LayoutDashboard, LogOut, MapPin, Menu, MessageSquare,
  Plus, Search, Settings, UserCheck, Wallet, X, XCircle, ExternalLink,
  UsersRound, ArrowLeft, RefreshCw, Landmark,
} from 'lucide-react';
import NotificationBell from '../components/NotificationBell';
import GranviaLogo from '../components/GranviaLogo';
import LocationPicker from '../components/map/LocationPicker';
import type { AddressSuggestion } from '../components/map/google/googleGeocoding';
import { resolveLocationName, searchSiteAddresses } from '../services/geocodingService';
import CityStateSelect from '../components/CityStateSelect';
import MobileChrome from '../universal-mobile/MobileChrome';
import { useAuth } from '../hooks/useAuth';
import { signOut } from '../services/authService';
import { getMyEmployerProfile, updateMyEmployerProfile, updateMyProfile } from '../services/profileService';
import { listMyCompanies, createCompany, updateCompany, deleteCompany } from '../services/companyService';
import { listCompanySites, createCompanySite, updateCompanySite, deleteCompanySite } from '../services/siteService';
import { listEmployerJobs, createJobPost, updateJobPost, deleteJobPost } from '../services/jobService';
import { listEmployerApplications, updateApplicationStatus, declareAssociateAadhaar, scheduleApplicationInterview, decideLeaveRequest, releaseHiredAssociate } from '../services/applicationService';
import { getEmployerAttendanceOptions, getEmployerAttendancePage, listEmployerAttendance, listEmployerAttendanceRequests, updateAttendanceRequestStatus, updateAttendanceStatus } from '../services/attendanceService';
import { listEmployerPayments, listEmployerInvoices, createPaymentRecord, requestCashPaymentOtp, confirmCashPaymentOtp } from '../services/paymentService';
import { createEmployerWalletRechargeRequest, getEmployerWallet, listEmployerWalletRechargeRequests, listWalletTransactions, type WalletRechargeRequest } from '../services/walletService';
import {
  listInterviewRequests, updateInterviewRequest,
  listJobOffers, createJobOffer, updateJobOffer,
  listAgreements, updateAgreement, downloadAgreement,
  type InterviewRequestRecord,
} from '../services/hiringService';
import { getAssociateContact, type DiscoveryContactResponse } from '../services/associateDiscoveryService';
import { listCompanyDocuments, createDocumentRecord, updateDocumentRecord, deleteDocumentRecord } from '../services/documentService';
import {
  distanceKm,
  getCurrentPositionResult,
  requestNativeAppSettings,
  requestNativeLocationSettings,
  type LocationFailureReason,
} from '../lib/geoUtils';
import { getAadhaarStatus } from '../services/aadhaarVerificationService';
import { getErrorMessage, getValidationErrors, type ValidationErrors } from '../services/apiErrors';
import { AssociateTypeOption, listActiveAssociateTypes } from '../services/associateTypeService';
import EmailOtpAadhaarPage from './AadhaarVerificationPage';
import FeedbackPage from './FeedbackPage';
import LwfSettingsPage from './LwfSettingsPage';
import PayrollPage from './PayrollPage';
import AvailableGuardsPage from './AvailableGuardsPage';
import TeamPage from './TeamPage';
import { usePincodeAutofill } from '../hooks/usePincodeAutofill';
import { AppLayoutProvider, useAppLayout } from '../subadmin/ui';
import { addError, moneyError } from '../lib/formValidation';
import { companyLogoUrl, employerLogoUrl, previewUrl } from '../lib/fileUrls';
import SalaryStructurePanel, { validateSalaryDraft, type SalaryPaymentFrequency } from '../components/salary/SalaryStructurePanel';
import MinimumWagePanel from '../components/salary/MinimumWagePanel';
import DashboardTransactions from '../components/dashboard/DashboardTransactions';
import AdminOverviewMap from '../components/map/AdminOverviewMap';
import { getEmployerDashboardOverview, type DashboardActivity } from '../services/dashboardOverviewService';
import { formatGC } from '../components/currency/CurrencyAmount';
import { createDefaultSalaryStructure, salaryDraftFromRecord, type SalaryStructureDraft } from '../services/salaryStructureService';
import AttendanceAssociateCell from '../components/attendance/AttendanceAssociateCell';

// ── Types ─────────────────────────────────────────────────────────────────────

interface EmployerInfo {
  id: string;
  email: string;
  contactPersonName: string;
  mobile: string;
  city: string;
  state: string;
  pincode: string;
  isAadhaarVerified: boolean;
  aadhaarVerificationStatus: string;
  aadhaarLastFour: string;
  logoUrl: string;
}

const salaryPaymentFrequency = (value: string): SalaryPaymentFrequency => value === 'Daily' ? 'Daily' : value === 'Weekly' ? 'Weekly' : 'Monthly';

type EmployerPage =
  | 'dashboard' | 'profile' | 'aadhaar' | 'team' | 'companies' | 'documents' | 'sites' | 'post-job' | 'jobs' | 'applicants'
  | 'available-guards' | 'interviews' | 'agreements' | 'attendance'
  | 'payments' | 'payroll' | 'wallet' | 'invoices' | 'reports' | 'feedback' | 'support' | 'settings';

// ── Nav ───────────────────────────────────────────────────────────────────────

// `master: true` → setup / master-data / secondary entries shown in the top-left
// drawer on mobile. The non-master items (core daily views) form the bottom nav.
const navItems: { id: EmployerPage; label: string; icon: React.ReactNode; master?: boolean }[] = [
  { id: 'dashboard',   label: 'Dashboard',                icon: <LayoutDashboard size={18} /> },
  { id: 'profile',     label: 'Profile',                  icon: <UserCheck size={18} />, master: true },
  { id: 'team',        label: 'Manage Team',              icon: <UsersRound size={18} />,    master: true },
  { id: 'companies',   label: 'Manage Companies',         icon: <Building2 size={18} />,     master: true },
  { id: 'documents',   label: 'Manage Documents',         icon: <FileText size={18} />,      master: true },
  { id: 'sites',       label: 'Manage Sites',             icon: <MapPin size={18} />,        master: true },
  { id: 'jobs',        label: 'Manage Jobs',              icon: <Briefcase size={18} /> },
  { id: 'applicants',  label: 'Hired / Current Associates', icon: <ClipboardList size={18} /> },
  { id: 'available-guards', label: 'Available Associates', icon: <Search size={18} />,        master: true },
  { id: 'interviews',  label: 'Call / Interview Requests',icon: <MessageSquare size={18} />, master: true },
  { id: 'agreements',  label: 'Agreements / Onboarding',  icon: <Handshake size={18} />,     master: true },
  { id: 'attendance',  label: 'Attendance Verification',  icon: <CalendarCheck size={18} />, master: true },
  { id: 'payments',    label: 'Payments',                 icon: <CreditCard size={18} />, master: true },
  { id: 'payroll',     label: 'Payroll & LWF',             icon: <Landmark size={18} />, master: true },
  { id: 'wallet',      label: 'Wallet',                   icon: <Wallet size={18} /> },
  { id: 'invoices',    label: 'Invoices / Receipts',      icon: <FileText size={18} />,      master: true },
  { id: 'reports',     label: 'Reports',                  icon: <BarChart3 size={18} />,     master: true },
  { id: 'feedback',    label: 'Feedback',                 icon: <MessageSquare size={18} />, master: true },
  { id: 'support',     label: 'Support / Help',           icon: <MessageSquare size={18} />, master: true },
  { id: 'settings',    label: 'Settings',                 icon: <Settings size={18} />,      master: true },
];

const pageTitles: Record<EmployerPage, string> = Object.fromEntries(
  navItems.map(item => [item.id, item.label])
) as Record<EmployerPage, string>;
pageTitles['post-job'] = 'Post New Job';

// ── Root component ────────────────────────────────────────────────────────────

interface EmployerAppProps { onLogout: () => void; layout?: 'desktop' | 'mobile' }

export default function EmployerApp({ onLogout, layout = 'desktop' }: EmployerAppProps) {
  const { profile } = useAuth();
  const [page, setPage] = useState<EmployerPage>(() => new URLSearchParams(window.location.search).has('extended_report') ? 'reports' : 'dashboard');
  const [collapsed, setCollapsed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [employerProfile, setEmployerProfile] = useState<any>(null);
  const [companies, setCompanies] = useState<any[]>([]);
  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(null);
  const [editJobRequestId, setEditJobRequestId] = useState<string | null>(null);

  const reload = () => setRefresh(v => v + 1);

  useEffect(() => {
    getMyEmployerProfile().then(setEmployerProfile).catch(() => setEmployerProfile(null));
    listMyCompanies()
      .then(data => {
        setCompanies(data ?? []);
        setActiveCompanyId(prev => {
          if (prev && data?.some((c: any) => c.id === prev)) return prev;
          return data?.[0]?.id ?? null;
        });
      })
      .catch(console.error);
  }, [refresh]);

  if (!profile) {
    return <div className="min-h-screen grid place-items-center text-sm text-gray-500">Loading employer workspace...</div>;
  }

  const employer: EmployerInfo = {
    id: profile.id,
    email: profile.email || '',
    contactPersonName: employerProfile?.contact_person_name || profile.full_name || profile.email || '',
    mobile: profile.mobile || '',
    city: employerProfile?.city || '',
    state: employerProfile?.state || '',
    pincode: employerProfile?.pincode || '',
    isAadhaarVerified: Boolean(employerProfile?.is_aadhaar_verified),
    aadhaarVerificationStatus: employerProfile?.aadhaar_verification_status || 'pending',
    aadhaarLastFour: employerProfile?.aadhaar_last_four || '',
    logoUrl: employerLogoUrl(employerProfile?.logo_url),
  };

  const activeCompany = companies.find(c => c.id === activeCompanyId) ?? companies[0] ?? null;
  const employerBrandLogoUrl = employer.logoUrl || companyLogoUrl(activeCompany?.logo_url);
  const adminAccess = profile.admin_employer_access;
  const aadhaarVerified = !!adminAccess || (employer.isAadhaarVerified && employer.aadhaarVerificationStatus === 'verified');

  const visibleNavItems = adminAccess ? navItems : aadhaarVerified
    ? (companies.length === 0
        ? navItems.filter(item => ['dashboard', 'companies', 'profile', 'team'].includes(item.id))
        : navItems)
    : navItems.filter(item => item.id === 'profile' || item.id === 'aadhaar' || item.id === 'team');

  const currentPage = page === 'dashboard' || aadhaarVerified || page === 'profile' || page === 'aadhaar' || page === 'team'
    ? page
    : 'aadhaar';

  const switchCompany = (companyId: string) => {
    setActiveCompanyId(companyId);
    reload();
  };

  const handleLogout = () => adminAccess ? exitAdminEmployerAccess() : signOut().finally(onLogout);

  const handleJobCreated = () => {
    setPage('jobs');
    reload();
  };

  const openJobForReinitiate = (jobId: string) => {
    setEditJobRequestId(jobId);
    setPage('jobs');
  };

  const renderPage = () => {
    switch (currentPage) {
      case 'dashboard':   return <EmployerDashboard employer={employer} company={activeCompany} companies={companies} key={refresh} onNavigate={setPage} />;
      case 'profile':     return <EmployerProfile employer={employer} activeCompany={activeCompany} key={refresh} onChanged={reload} />;
      case 'aadhaar':     return <EmailOtpAadhaarPage key={refresh} onChanged={reload} onVerified={() => { reload(); setPage('dashboard'); }} />;
      case 'team':        return <TeamPage key={refresh} />;
      case 'companies':   return <CompaniesPage employer={employer} activeCompanyId={activeCompany?.id ?? null} onSwitch={switchCompany} key={refresh} onChanged={reload} />;
      case 'documents':   return aadhaarVerified && activeCompany ? <CompanyDocumentsPage employer={employer} company={activeCompany} key={refresh} onChanged={reload} /> : <CompanyRequired onNavigate={setPage} />;
      case 'sites':       return aadhaarVerified && activeCompany ? <SitesPage employer={employer} company={activeCompany} key={refresh} onChanged={reload} /> : <CompanyRequired onNavigate={setPage} />;
      case 'post-job':    return activeCompany ? <JobFormPage employer={employer} company={activeCompany} key={refresh} onSaved={handleJobCreated} onBack={() => setPage('jobs')} onDeposit={() => setPage('wallet')} /> : <CompanyRequired onNavigate={setPage} />;
      case 'jobs':        return activeCompany ? <JobsPage employer={employer} company={activeCompany} key={`${refresh}-${editJobRequestId ?? 'jobs'}`} onChanged={reload} onCreate={() => setPage('post-job')} initialEditJobId={editJobRequestId} onEditOpened={() => setEditJobRequestId(null)} /> : <CompanyRequired onNavigate={setPage} />;
      case 'applicants':  return activeCompany ? <ApplicantsPage employer={employer} company={activeCompany} key={refresh} onChanged={reload} onReinitiateJob={openJobForReinitiate} /> : <CompanyRequired onNavigate={setPage} />;
      case 'interviews':  return activeCompany ? <InterviewsPage employer={employer} company={activeCompany} key={refresh} onChanged={reload} /> : <CompanyRequired onNavigate={setPage} />;
      case 'agreements':  return activeCompany ? <AgreementsPage employer={employer} company={activeCompany} key={refresh} onChanged={reload} /> : <CompanyRequired onNavigate={setPage} />;
      case 'attendance':  return activeCompany ? <AttendancePage company={activeCompany} key={refresh} onChanged={reload} /> : <CompanyRequired onNavigate={setPage} />;
      case 'payments':    return activeCompany ? <PaymentsPage employer={employer} company={activeCompany} key={refresh} /> : <CompanyRequired onNavigate={setPage} />;
      case 'payroll':     return <PayrollPage />;
      case 'wallet':      return <WalletPage key={refresh} />;
      case 'invoices':    return activeCompany ? <InvoicesPage company={activeCompany} /> : <CompanyRequired onNavigate={setPage} />;
      case 'reports':     return <EmployerReportingHub company={activeCompany} key={activeCompany?.id ?? 'account'} onSelectCompany={() => setPage('companies')} />;
      case 'available-guards': return activeCompany ? <AvailableGuardsPage company={activeCompany} /> : <CompanyRequired onNavigate={setPage} />;
      case 'feedback':    return <FeedbackPage />;
      case 'settings':    return <LwfSettingsPage />;
      default:            return <StaticInfoPage title={pageTitles[page]} />;
    }
  };

  if (layout === 'mobile') {
    return (
      <MobileChrome
        brandLabel={`${activeCompany?.company_name ?? 'Employer'} · Aadhaar ${employer.aadhaarVerificationStatus}`}
        title={pageTitles[currentPage]}
        subtitle={activeCompany?.company_name ?? 'No company'}
        navItems={visibleNavItems}
        activeId={currentPage}
        onNavigate={id => setPage(id as EmployerPage)}
        onLogout={handleLogout}
        accent="#8b1a1a"
        brandLogoUrl={employerBrandLogoUrl}
        headerRight={(
          <div className="flex items-center gap-1">
            <NotificationBell onNavigate={destination => setPage(destination.page as EmployerPage)} />
            {aadhaarVerified && companies.length > 1 && (
              <select
                value={activeCompany?.id ?? ''}
                onChange={e => switchCompany(e.target.value)}
                className="text-xs rounded-lg px-2 py-1.5 max-w-[7.5rem] outline-none"
                style={{ border: '1px solid #e2e8f0', background: '#f8fafc', color: '#0f1e3c' }}
              >
                {companies.map((c: any) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
              </select>
            )}
          </div>
        )}
      >
        <AppLayoutProvider value="mobile">{renderPage()}</AppLayoutProvider>
      </MobileChrome>
    );
  }

  return (
    <div className="min-h-screen flex" style={{ background: '#f1f5f9' }}>
      <motion.aside
        className="fixed left-0 top-0 h-screen z-50 flex flex-col"
        style={{ background: 'linear-gradient(180deg, #0a1628, #0f1e3c 65%, #120a0a)' }}
        animate={{ width: collapsed ? 76 : 280 }}
      >
        <div className={`${collapsed ? 'px-2' : 'px-4'} py-5 border-b border-white/10 flex items-center justify-between gap-2`}>
          {!collapsed ? <GranviaLogo size={36} textColor="white" accentColor="#8b1a1a" /> : <GranviaLogo size={28} showText={false} iconColor="white" accentColor="#8b1a1a" />}
          <div className="flex items-center gap-2">
            <button onClick={() => setCollapsed(!collapsed)} className="text-white/60 hover:text-white" aria-label={collapsed ? 'Expand employer menu' : 'Collapse employer menu'}>
              <Menu size={18} />
            </button>
            {!collapsed && employerBrandLogoUrl && <img src={employerBrandLogoUrl} alt={`${activeCompany?.company_name ?? employer.contactPersonName} logo`} className="h-9 w-9 rounded-full border-2 border-white/70 bg-white object-contain p-0.5" />}
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto p-2 space-y-1">
          {visibleNavItems.map(item => {
            const active = currentPage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setPage(item.id)}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium"
                style={{
                  color: active ? 'white' : 'rgba(255,255,255,0.58)',
                  background: active ? 'linear-gradient(135deg, rgba(139,26,26,0.62), rgba(139,26,26,0.28))' : 'transparent',
                }}
              >
                {item.icon}
                {!collapsed && <span className="truncate text-left">{item.label}</span>}
              </button>
            );
          })}
        </nav>
        <div className="p-3 border-t border-white/10">
          <button onClick={handleLogout} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-white/60 hover:bg-red-900/30">
            <LogOut size={18} />
            {!collapsed && <span>{adminAccess ? 'Return to Super Admin' : 'Logout'}</span>}
          </button>
        </div>
      </motion.aside>

      <motion.main className="flex-1 min-h-screen flex flex-col" animate={{ marginLeft: collapsed ? 76 : 280 }}>
        {adminAccess && <div role="status" className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-300 bg-amber-50 px-6 py-3 text-sm text-amber-950"><div><strong>Super Admin access:</strong> managing {employer.contactPersonName} ({employer.email}). <span className="text-amber-800">Employer status: {adminAccess.employer_status}. Changes apply to this employer.</span></div><button onClick={exitAdminEmployerAccess} className="rounded-lg border border-amber-400 px-3 py-1.5 font-semibold">Return to Super Admin</button></div>}
        <header className="sticky top-0 z-40 bg-white border-b border-gray-200 px-6 py-3.5 flex items-center justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <GranviaLogo size={36} textColor="#0f1e3c" accentColor="#8b1a1a" />
            <div className="min-w-0 border-l border-gray-200 pl-3">
              <h1 className="truncate font-bold text-sm text-gray-900">{pageTitles[currentPage]}</h1>
              <p className="truncate text-xs text-gray-400">{activeCompany?.company_name ?? 'No company'} · Aadhaar {employer.aadhaarVerificationStatus}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {aadhaarVerified && companies.length > 1 && (
              <select value={activeCompany?.id ?? ''} onChange={e => switchCompany(e.target.value)} className="form-input py-2 max-w-64">
                {companies.map((c: any) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
              </select>
            )}
            <NotificationBell onNavigate={destination => setPage(destination.page as EmployerPage)} />
            <div className="hidden sm:block text-right">
              <div className="text-sm font-semibold text-gray-800">{employer.contactPersonName}</div>
              <div className="text-xs text-gray-400">{adminAccess ? 'Super Admin managing employer' : 'Employer'}</div>
            </div>
            {employerBrandLogoUrl ? <img src={employerBrandLogoUrl} alt={`${activeCompany?.company_name ?? employer.contactPersonName} logo`} className="h-10 w-10 shrink-0 rounded-full border border-gray-200 bg-white object-contain p-0.5" /> : <div className="h-10 w-10 shrink-0 rounded-full text-white flex items-center justify-center font-bold" style={{ background: 'linear-gradient(135deg, #0f1e3c, #8b1a1a)' }}>{(activeCompany?.company_name || employer.contactPersonName).charAt(0)}</div>}
          </div>
        </header>
        <div className="flex-1 overflow-y-auto">{renderPage()}</div>
      </motion.main>
    </div>
  );
}

// ── Shared UI helpers ─────────────────────────────────────────────────────────

function statusBadge(status: string) {
  const s = status?.toLowerCase() ?? '';
  const green = ['active', 'verified', 'selected', 'approved', 'accepted', 'confirmed', 'paid', 'completed', 'joined', 'hired'];
  const red = ['rejected', 'not_hired', 'blocked', 'closed', 'cancelled', 'failed', 'inactive'];
  const isGreen = green.some(v => s.includes(v));
  const isRed = red.some(v => s.includes(v));
  const bg = isGreen ? '#dcfce7' : isRed ? '#fee2e2' : '#fef9c3';
  const color = isGreen ? '#166534' : isRed ? '#7c2d12' : '#854d0e';
  return <span className="text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap capitalize" style={{ background: bg, color }}>{status}</span>;
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-white shadow-sm border border-gray-100 ${className}`}>{children}</div>;
}

function MetricCard({ label, value, icon, color, onClick }: { label: string; value: React.ReactNode; icon: React.ReactNode; color: string; onClick?: () => void }) {
  const content = (
    <>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs text-gray-400 font-semibold uppercase">{label}</p>
          <div className="text-2xl font-bold mt-2" style={{ color }}>{value}</div>
        </div>
        <div className="w-11 h-11 rounded-xl flex items-center justify-center" style={{ background: `${color}14`, color }}>{icon}</div>
      </div>
    </>
  );

  if (onClick) {
    return (
      <motion.button
        type="button"
        onClick={onClick}
        whileHover={{ y: -3, scale: 1.01 }}
        whileTap={{ scale: 0.98 }}
        aria-label={`Open ${label}`}
        className="w-full rounded-2xl border border-gray-100 bg-white p-5 text-left shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
      >
        {content}
      </motion.button>
    );
  }

  return <Card className="p-5">{content}</Card>;
}

function DataTable({ headers, children }: { headers: string[]; children: React.ReactNode }) {
  const layout = useAppLayout();
  const rows = Children.toArray(children);

  if (layout === 'mobile') {
    return (
      <div className="space-y-3">
        {rows.map((row, rowIndex) => {
          const cells = isValidElement<{ children?: React.ReactNode }>(row)
            ? Children.toArray(row.props.children)
            : [];
          const cellValue = (cell: React.ReactNode) => isValidElement<{ children?: React.ReactNode }>(cell) ? cell.props.children : cell;
          return (
            <div key={isValidElement(row) && row.key != null ? row.key : rowIndex} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
              {cells[0] && <div className="mb-3 text-sm font-bold text-gray-900 break-words">{cellValue(cells[0])}</div>}
              <div className="grid grid-cols-2 gap-x-3 gap-y-3">
                {cells.slice(1).map((cell, cellIndex) => {
                  const header = headers[cellIndex + 1] ?? '';
                  const isActions = header.toLowerCase().includes('action');
                  return (
                    <div key={cellIndex} className={`min-w-0 ${isActions ? 'col-span-2 border-t border-gray-100 pt-3' : ''}`}>
                      {!isActions && <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400">{header}</div>}
                      <div className={`text-sm text-gray-700 break-words ${isActions ? '[&>div]:flex-wrap' : ''}`}>{cellValue(cell)}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="bg-gray-50 border-b border-gray-100">
            {headers.map(h => <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">{h}</th>)}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-4 py-3 text-sm text-gray-700 align-top">{children}</td>;
}

function Input({ label, value, onChange, type = 'text', className = '', error }: { label: string; value: string; onChange: (v: string) => void; type?: string; className?: string; error?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="form-label">{label}</span>
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        className={`form-input ${error ? 'border-red-500 focus:border-red-500' : ''}`}
        aria-invalid={Boolean(error)}
      />
      {error && <span className="mt-1 block text-xs font-medium text-red-600">{error}</span>}
    </label>
  );
}

function Sel({ label, value, options, labels, onChange, error }: { label: string; value: string; options: string[]; labels?: Record<string, string>; onChange: (v: string) => void; error?: string }) {
  return (
    <label className="block">
      <span className="form-label">{label}</span>
      <select value={value} onChange={e => onChange(e.target.value)} className={`form-input ${error ? 'border-red-500 focus:border-red-500' : ''}`} aria-invalid={Boolean(error)}>
        {options.map(o => <option key={o} value={o}>{labels?.[o] ?? o}</option>)}
      </select>
      {error && <span className="mt-1 block text-xs font-medium text-red-600">{error}</span>}
    </label>
  );
}

function EmptyState({ text }: { text: string }) {
  return <div className="text-center py-10 text-sm text-gray-400">{text}</div>;
}

function LoadingState() {
  return <div className="p-8 text-center text-sm text-gray-400">Loading...</div>;
}

function SuccessBanner({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-800">
      <span><CheckCircle size={16} className="inline mr-2" />{message}</span>
      <button onClick={onClose} className="text-green-600 hover:text-green-900 font-semibold text-xs">Dismiss</button>
    </div>
  );
}

function Toolbar({ title, count, search, setSearch, action }: { title: string; count: number; search: string; setSearch: (v: string) => void; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h2 className="text-xl font-bold text-gray-900">{title}</h2>
        <p className="text-sm text-gray-500">{count} record{count === 1 ? '' : 's'}</p>
      </div>
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
        <div className="relative sm:min-w-72">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={e => setSearch(e.target.value)} className="form-input pl-9" placeholder="Search..." />
        </div>
        {action}
      </div>
    </div>
  );
}

function CompanyRequired({ onNavigate }: { onNavigate: (p: EmployerPage) => void }) {
  return (
    <div className="p-6">
      <Card className="p-8 text-center">
        <Building2 size={42} className="mx-auto mb-3 text-amber-600" />
        <h2 className="text-xl font-bold text-gray-900">Create a company first.</h2>
        <p className="text-sm text-gray-500 mt-2">Companies keep your documents, sites, jobs, applicants, and payments organised under the same account.</p>
        <button onClick={() => onNavigate('companies')} className="mt-5 px-5 py-3 rounded-xl text-sm font-semibold text-white" style={{ background: '#0f1e3c' }}>Go to Companies</button>
      </Card>
    </div>
  );
}

function StaticInfoPage({ title }: { title: string }) {
  return (
    <div className="p-6">
      <Card className="p-8">
        <h2 className="text-xl font-bold text-gray-900">{title}</h2>
        <p className="text-sm text-gray-500 mt-2">This section is ready and will be fully connected in an upcoming update.</p>
      </Card>
    </div>
  );
}

// ── Dashboard ─────────────────────────────────────────────────────────────────

function EmployerDashboard({ employer, company, companies, onNavigate }: { employer: EmployerInfo; company: any; companies: any[]; onNavigate: (p: EmployerPage) => void }) {
  const [jobs, setJobs] = useState<any[]>([]);
  const [apps, setApps] = useState<any[]>([]);
  const [wallet, setWallet] = useState<any>(null);
  const [showDepositAlert, setShowDepositAlert] = useState(false);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [sites, setSites] = useState<any[]>([]);
  const [activities, setActivities] = useState<DashboardActivity[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const cid = company?.id;
    Promise.all([
      listEmployerJobs(cid).catch(() => []),
      listEmployerApplications(cid).catch(() => []),
      getEmployerWallet().catch(() => null),
      listEmployerAttendance(cid).catch(() => []),
      listEmployerPayments(cid).catch(() => []),
      getEmployerDashboardOverview().catch(() => ({ sites: [], activities: [] })),
    ]).then(([j, a, w, at, p, overview]) => {
      setJobs(j ?? []);
      setApps(a ?? []);
      setWallet(w);
      setAttendance(at ?? []);
      setPayments(p ?? []);
      setSites(overview.sites ?? []);
      setActivities(overview.activities ?? []);
    }).finally(() => setLoading(false));
  }, [company?.id]);

  useEffect(() => {
    if (!loading && wallet && Number(wallet.deposit_balance ?? 0) < 10000) {
      setShowDepositAlert(true);
    }
  }, [loading, wallet]);

  useHiringRefresh(async () => {
    const [nextApps, nextJobs] = await Promise.all([listEmployerApplications(company?.id), listEmployerJobs(company?.id)]);
    setApps(nextApps ?? []);
    setJobs(nextJobs ?? []);
  });

  if (companies.length === 0) {
    return (
      <div className="p-6">
        <Card className="p-8 text-center">
          <Building2 size={42} className="mx-auto mb-3 text-amber-600" />
          <h2 className="text-xl font-bold text-gray-900">Create your first company to start posting jobs.</h2>
          <button onClick={() => onNavigate('companies')} className="mt-5 px-5 py-3 rounded-xl text-sm font-semibold text-white" style={{ background: '#0f1e3c' }}>Add Company</button>
        </Card>
      </div>
    );
  }

  if (loading) return <LoadingState />;

  const activeJobs = jobs.filter(j => j.status === 'active');
  const selectedApps = apps.filter(a => ['selected', 'offer_sent', 'accepted', 'joined', 'hired', 'leave_requested'].includes(a.status?.toLowerCase()));
  const pendingAttendance = attendance.filter(a => a.status === 'pending_verification');
  const pendingPayments = payments.filter(p => p.payment_status === 'pending');

  return (
    <div className="p-6 space-y-5">
      {showDepositAlert && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-black/40 p-4" onClick={() => setShowDepositAlert(false)}>
          <motion.div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} onClick={event => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-gray-900">Deposit required</h3>
                <p className="mt-2 text-sm text-gray-600">Your deposited wallet balance is below 10,000 🪙. Please deposit at least 10,000 🪙 to post jobs. Super Admin credit is separate and does not count for this requirement.</p>
              </div>
              <button onClick={() => setShowDepositAlert(false)} className="grid h-8 w-8 place-items-center rounded-full bg-gray-100 text-gray-500"><X size={16} /></button>
            </div>
            <div className="mt-5 flex justify-end gap-3">
              <button onClick={() => setShowDepositAlert(false)} className="rounded-xl bg-gray-100 px-4 py-2 text-sm font-semibold text-gray-700">Later</button>
              <button onClick={() => { setShowDepositAlert(false); onNavigate('wallet'); }} className="rounded-xl px-4 py-2 text-sm font-semibold text-white" style={{ background: '#0f1e3c' }}>Deposit</button>
            </div>
          </motion.div>
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold" style={{ color: '#0f1e3c' }}>Employer Dashboard</h2>
          <p className="text-sm text-gray-500">{company?.company_name ?? 'All companies'} overview</p>
        </div>
        <button onClick={() => onNavigate('jobs')} className="px-4 py-2.5 rounded-xl text-sm font-semibold text-white flex items-center gap-2" style={{ background: '#0f1e3c' }}>
          <Briefcase size={16} /> Manage Jobs
        </button>
      </div>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard label="Total Jobs"          value={jobs.length}          icon={<Briefcase size={20} />}      color="#0f1e3c" onClick={() => onNavigate('jobs')} />
        <MetricCard label="Total Companies"     value={companies.length}     icon={<Building2 size={20} />}      color="#334155" onClick={() => onNavigate('companies')} />
        <MetricCard label="Active Companies"    value={companies.filter(c => c.account_status === 'active').length} icon={<CheckCircle size={20} />} color="#166534" onClick={() => onNavigate('companies')} />
        <MetricCard label="Total Sites"         value={sites.length}         icon={<MapPin size={20} />}         color="#1d4ed8" onClick={() => onNavigate('sites')} />
        <MetricCard label="Active Jobs"         value={activeJobs.length}    icon={<CheckCircle size={20} />}    color="#166534" onClick={() => onNavigate('jobs')} />
        <MetricCard label="Applicants"          value={apps.length}          icon={<ClipboardList size={20} />}  color="#1d4ed8" onClick={() => onNavigate('applicants')} />
        <MetricCard label="Selected Associates" value={selectedApps.length}  icon={<UserCheck size={20} />}      color="#0f766e" onClick={() => onNavigate('applicants')} />
        <MetricCard label="Pending Attendance"  value={pendingAttendance.length} icon={<CalendarCheck size={20} />} color="#854d0e" onClick={() => onNavigate('attendance')} />
        <MetricCard label="Pending Payments"    value={pendingPayments.length}   icon={<CreditCard size={20} />}    color="#7c2d12" onClick={() => onNavigate('payments')} />
        <MetricCard label="Wallet Balance"      value={formatGC(wallet?.balance ?? 0)} icon={<Wallet size={20} />} color="#065f46" onClick={() => onNavigate('wallet')} />
        <MetricCard label="Deposited Balance"   value={formatGC(wallet?.deposit_balance ?? 0)} icon={<Wallet size={20} />} color="#0f766e" onClick={() => onNavigate('wallet')} />
        <MetricCard label="Closed Jobs"         value={jobs.filter(j => j.status === 'closed').length} icon={<XCircle size={20} />} color="#7c2d12" onClick={() => onNavigate('jobs')} />
      </div>
      <DashboardTransactions role="employer" onOpenUser={(type) => onNavigate(type === 'associate' ? 'applicants' : 'profile')} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)]">
        <Card className="p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div><h3 className="font-bold text-gray-900">Registered Sites Map</h3><p className="mt-1 text-xs text-gray-500">All sites owned by this employer account. Click a marker for company, address, allocation count, and status.</p></div>
            <span className="text-xs text-gray-400">{sites.filter(site => site.has_valid_coordinates).length} mapped · {sites.filter(site => !site.has_valid_coordinates).length} missing coordinates</span>
          </div>
          <AdminOverviewMap sites={sites} mapHeight={390} />
        </Card>
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between gap-2"><div><h3 className="font-bold text-gray-900">Recent Activity</h3><p className="mt-1 text-xs text-gray-500">Operational changes across your authorized data.</p></div><RefreshCw size={16} className="text-gray-400" /></div>
          <div className="max-h-[390px] space-y-2 overflow-y-auto pr-1">
            {activities.map(activity => <button key={activity.id} type="button" onClick={() => onNavigate(activity.destination.page as EmployerPage)} className="w-full rounded-xl border border-gray-100 p-3 text-left hover:border-blue-200 hover:bg-blue-50/40"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs font-semibold text-gray-800">{activity.description}</p>{activity.associated_user && <p className="mt-1 text-[11px] text-gray-500">{activity.associated_user}</p>}</div>{statusBadge(activity.status)}</div><p className="mt-1 text-[10px] text-gray-400">{new Date(activity.occurred_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: true })}</p></button>)}
            {activities.length === 0 && <EmptyState text="No recent activity" />}
          </div>
        </Card>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card className="p-5">
          <h3 className="font-bold text-gray-900 mb-4">Recent Applications</h3>
          {apps.slice(0, 6).map((app: any) => (
            <div key={app.id} className="flex items-center justify-between py-3 border-b border-gray-50 last:border-0">
              <div>
                <p className="text-sm font-semibold text-gray-800">{app.guard_profiles?.full_name ?? 'Associate'}</p>
                <p className="text-xs text-gray-400">{app.job_posts?.title} · {new Date(app.applied_at).toLocaleDateString('en-IN')}</p>
              </div>
              {statusBadge(app.status)}
            </div>
          ))}
          {apps.length === 0 && <EmptyState text="No applications yet" />}
        </Card>
        <Card className="p-5">
          <h3 className="font-bold text-gray-900 mb-4">Upcoming Active Jobs</h3>
          {activeJobs.slice(0, 5).map((job: any) => (
            <div key={job.id} className="flex items-center justify-between py-3 border-b border-gray-50 last:border-0">
              <div>
                <p className="text-sm font-semibold text-gray-800">{job.title}</p>
                <p className="text-xs text-gray-400">{job.company_sites?.site_name} · {job.shift_type} · {job.duty_hours}</p>
              </div>
              {statusBadge(job.status)}
            </div>
          ))}
          {activeJobs.length === 0 && <EmptyState text="No active jobs" />}
        </Card>
      </div>
    </div>
  );
}

// ── Aadhaar verification page (manual declaration by admin) ────────────────────

function AadhaarVerificationPage({ onChanged, onVerified: _onVerified }: { onChanged: () => void; onVerified?: () => void }) {
  const [status, setStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    getAadhaarStatus().then(setStatus).catch(() => setStatus(null)).finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  const state = status?.aadhaar_verification_status ?? 'pending';
  const isVerified = status?.is_aadhaar_verified && state === 'verified';
  const isRejected = state === 'rejected';

  return (
    <div className="p-6 max-w-3xl">
      <Card className="p-6">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">Aadhaar Verification</h2>
            <p className="text-sm text-gray-500 mt-1">Aadhaar verification is handled manually by the Granvia team.</p>
          </div>
          {status && statusBadge(state)}
        </div>

        {loading ? (
          <p className="text-sm text-gray-400">Loading status…</p>
        ) : isVerified ? (
          <div className="rounded-xl bg-green-50 border border-green-100 px-4 py-4 text-green-700">
            Aadhaar verified.{status.aadhaar_last_four ? <> Last four digits: <b>{status.aadhaar_last_four}</b></> : null}
          </div>
        ) : isRejected ? (
          <div className="rounded-xl bg-red-50 border border-red-100 px-4 py-4 text-red-700">
            Your Aadhaar verification was not approved. Please contact your administrator.
          </div>
        ) : (
          <div className="rounded-xl bg-amber-50 border border-amber-100 px-4 py-4 text-amber-800">
            <p className="font-semibold">Verification pending</p>
            <p className="text-sm mt-1">An administrator will verify your Aadhaar shortly. You'll get full access to employer features once approved. Self-service verification is temporarily unavailable.</p>
          </div>
        )}

        <button onClick={() => { load(); onChanged(); }} className="mt-5 px-4 py-2.5 rounded-xl text-sm font-semibold" style={{ background: '#eef2f7', color: '#0f1e3c' }}>Refresh status</button>
      </Card>
    </div>
  );
}

// ── Employer profile ──────────────────────────────────────────────────────────

function EmployerProfile({ employer, activeCompany, onChanged }: { employer: EmployerInfo; activeCompany: any; onChanged: () => void }) {
  const [form, setForm] = useState({ contactPersonName: employer.contactPersonName, mobile: employer.mobile, city: employer.city, state: employer.state, pincode: employer.pincode });
  const [docs, setDocs] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  usePincodeAutofill(form.pincode, result => {
    setForm(current => ({ ...current, city: result.city, state: result.state }));
  }, 250, false);

  useEffect(() => {
    if (activeCompany?.id) listCompanyDocuments(activeCompany.id).then(setDocs).catch(() => setDocs([]));
  }, [activeCompany?.id]);

  const save = async () => {
    setSaving(true);
    try {
      await updateMyEmployerProfile({ contact_person_name: form.contactPersonName, city: form.city, state: form.state, pincode: form.pincode });
      await updateMyProfile({ mobile: form.mobile });
      onChanged();
      setNotice('Profile saved successfully.');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally { setSaving(false); }
  };

  const uploadDoc = async (event: React.ChangeEvent<HTMLInputElement>, type: string) => {
    const file = event.target.files?.[0];
    if (!file || !activeCompany?.id) return;
    event.target.value = '';
    if (file.size > 10 * 1024 * 1024) { alert('File must be 10 MB or smaller.'); return; }
    if (!['application/pdf', 'image/png', 'image/jpeg'].includes(file.type)) { alert('Only PDF, PNG and JPG files are allowed.'); return; }
    try {
      await createDocumentRecord(activeCompany.id, type, file);
      listCompanyDocuments(activeCompany.id).then(setDocs).catch(() => null);
      setNotice(`${type} uploaded successfully. It is now pending verification.`);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Upload failed.');
    }
  };

  return (
    <div className="p-6 space-y-5">
      {notice && <SuccessBanner message={notice} onClose={() => setNotice('')} />}
      <Card className="p-5">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-xl font-bold text-gray-900">My Profile</h2>
          <button disabled={saving} onClick={save} className="px-4 py-2.5 rounded-xl text-sm font-semibold text-white" style={{ background: '#0f1e3c' }}>{saving ? 'Saving...' : 'Save Profile'}</button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Input label="Contact Person Name" value={form.contactPersonName} onChange={v => setForm({ ...form, contactPersonName: v })} />
          <Input label="Mobile" value={form.mobile} onChange={v => setForm({ ...form, mobile: v })} />
          <Input label="Email" value={employer.email} onChange={() => {}} />
          <div className="md:col-span-2">
            <CityStateSelect city={form.city} state={form.state} onCityChange={v => setForm({ ...form, city: v })} onStateChange={v => setForm({ ...form, state: v })} />
          </div>
          <Input label="Pincode" value={form.pincode} onChange={v => setForm({ ...form, pincode: v.replace(/\D/g, '').slice(0, 6) })} />
        </div>
      </Card>

      {activeCompany && (
        <Card className="p-5">
          <h3 className="font-bold text-gray-900 mb-4">Verification Documents — {activeCompany.company_name}</h3>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3 mb-5">
            {['Company Registration', 'GST Certificate', 'PAN Card', 'Authorized Person ID', 'Address Proof'].map(type => (
              <label key={type} className="rounded-xl border border-dashed border-gray-300 p-4 text-center cursor-pointer hover:border-blue-300">
                <span className="text-xs font-semibold text-gray-600">{type}</span>
                <input type="file" className="hidden" accept=".pdf,.png,.jpg,.jpeg" onChange={e => uploadDoc(e, type)} />
              </label>
            ))}
          </div>
          <DataTable headers={['Type', 'File', 'Size', 'Uploaded', 'Status', 'Action']}>
            {docs.map((doc: any) => (
              <tr key={doc.id} className="border-b border-gray-50">
                <Td>{doc.document_type}</Td>
                <Td>{doc.file_path?.split('/').pop()}</Td>
                <Td>{doc.file_size ? `${Math.round(doc.file_size / 1024)} KB` : '--'}</Td>
                <Td>{new Date(doc.created_at).toLocaleDateString('en-IN')}</Td>
                <Td>{statusBadge(doc.verification_status)}</Td>
                <Td><DocumentViewLink url={doc.download_url} /></Td>
              </tr>
            ))}
          </DataTable>
          {docs.length === 0 && <EmptyState text="No documents uploaded yet" />}
        </Card>
      )}
    </div>
  );
}

// ── Companies ─────────────────────────────────────────────────────────────────

function validateCompanyForm(form: {
  company_name: string; business_type: string; gst_number: string; pan_number: string;
  company_email: string; company_phone: string; website: string; registered_address: string;
  pincode: string;
}): ValidationErrors {
  const errors: ValidationErrors = {};
  if (form.company_name.trim().length < 2) errors.company_name = 'Company name must contain at least 2 characters.';
  if (form.business_type.trim().length < 2) errors.business_type = 'Business type is required.';
  if (form.registered_address.trim().length < 5) errors.registered_address = 'Enter a valid registered address.';
  if (form.gst_number.trim() && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i.test(form.gst_number.trim())) {
    errors.gst_number = 'Enter a valid 15-character GST number.';
  }
  if (form.pan_number.trim() && !/^[A-Z]{5}\d{4}[A-Z]$/i.test(form.pan_number.trim())) {
    errors.pan_number = 'Enter a valid PAN number (for example, ABCDE1234F).';
  }
  if (form.company_email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.company_email.trim())) {
    errors.company_email = 'Enter a valid company email address.';
  }
  if (form.company_phone.trim() && !/^[6-9]\d{9}$/.test(form.company_phone.trim())) {
    errors.company_phone = 'Enter a valid 10-digit Indian mobile number.';
  }
  if (form.pincode.trim() && !/^\d{6}$/.test(form.pincode.trim())) errors.pincode = 'Enter a valid 6-digit pincode.';
  if (form.website.trim()) {
    try {
      const value = /^https?:\/\//i.test(form.website.trim()) ? form.website.trim() : `https://${form.website.trim()}`;
      const url = new URL(value);
      if (!url.hostname.includes('.')) errors.website = 'Enter a valid website address.';
    } catch {
      errors.website = 'Enter a valid website address.';
    }
  }
  return errors;
}

function CompaniesPage({ employer, activeCompanyId, onSwitch, onChanged }: { employer: EmployerInfo; activeCompanyId: string | null; onSwitch: (id: string) => void; onChanged: () => void }) {
  const [companies, setCompanies] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [companyErrors, setCompanyErrors] = useState<ValidationErrors>({});
  const [companyError, setCompanyError] = useState('');
  const [companyNotice, setCompanyNotice] = useState('');
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);
  const [deletingCompanyId, setDeletingCompanyId] = useState<string | null>(null);
  const [form, setForm] = useState({
    company_name: '', business_type: '', registration_type: 'Private Limited', gst_number: '', pan_number: '',
    company_email: employer.email, company_phone: employer.mobile, website: '', registered_address: '', billing_address: '',
    city: employer.city, state: employer.state, pincode: employer.pincode, description: '',
  });

  usePincodeAutofill(form.pincode, result => {
    setForm(current => ({ ...current, city: result.city, state: result.state }));
  }, 250, false);

  useEffect(() => {
    listMyCompanies().then(setCompanies).catch(console.error);
  }, []);

  const saveCompany = async () => {
    const validationErrors = validateCompanyForm(form);
    setCompanyErrors(validationErrors);
    setCompanyError('');
    setCompanyNotice('');
    if (Object.keys(validationErrors).length > 0) {
      setCompanyError('Please correct the highlighted fields.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        company_name: form.company_name.trim(),
        business_type: form.business_type.trim(),
        registration_type: form.registration_type,
        gst_number: form.gst_number.trim().toUpperCase() || undefined,
        pan_number: form.pan_number.trim().toUpperCase() || undefined,
        company_email: form.company_email.trim().toLowerCase() || undefined,
        company_phone: form.company_phone.trim() || undefined,
        website: form.website.trim(),
        registered_address: form.registered_address.trim(),
        billing_address: form.billing_address.trim() || form.registered_address.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
        pincode: form.pincode.trim(),
        description: form.description.trim(),
      };
      const company = editingCompanyId
        ? await updateCompany(editingCompanyId, payload)
        : await createCompany(payload);
      setForm({ ...form, company_name: '', business_type: '', gst_number: '', pan_number: '', website: '', registered_address: '', billing_address: '', description: '' });
      setCompanyErrors({});
      setCompanyError('');
      setEditingCompanyId(null);
      setShowAddForm(false);
      const updatedCompanies = await listMyCompanies();
      setCompanies(updatedCompanies);
      if (!editingCompanyId) onSwitch(company.id);
      onChanged();
      const message = editingCompanyId ? 'Company updated successfully.' : 'Company added successfully.';
      setCompanyNotice(message);
      window.alert(message);
    } catch (err) {
      const apiErrors = getValidationErrors(err);
      setCompanyErrors(apiErrors);
      setCompanyError(Object.keys(apiErrors).length ? 'Please correct the highlighted fields.' : getErrorMessage(err, 'Failed to create company.'));
    } finally { setSaving(false); }
  };

  const startAddCompany = () => {
    setEditingCompanyId(null);
    setCompanyErrors({});
    setCompanyError('');
    setCompanyNotice('');
    setForm({
      company_name: '', business_type: '', registration_type: 'Private Limited', gst_number: '', pan_number: '',
      company_email: employer.email, company_phone: employer.mobile, website: '', registered_address: '', billing_address: '',
      city: employer.city, state: employer.state, pincode: employer.pincode, description: '',
    });
    setShowAddForm(true);
  };

  const startEditCompany = (company: any) => {
    setEditingCompanyId(company.id);
    setCompanyErrors({});
    setCompanyError('');
    setCompanyNotice('');
    setForm({
      company_name: company.company_name ?? '', business_type: company.business_type ?? '',
      registration_type: company.registration_type ?? 'Private Limited', gst_number: company.gst_number ?? '', pan_number: company.pan_number ?? '',
      company_email: company.company_email ?? '', company_phone: company.company_phone ?? '', website: company.website ?? '',
      registered_address: company.registered_address ?? '', billing_address: company.billing_address ?? '',
      city: company.city ?? '', state: company.state ?? '', pincode: company.pincode ?? '', description: company.description ?? '',
    });
    setShowAddForm(true);
  };

  const removeCompany = async (company: any) => {
    if (!window.confirm(`Delete ${company.company_name}? Its sites and document records will be deleted. Operational history will be kept without the company/site link.`)) return;
    setDeletingCompanyId(company.id);
    setCompanyError('');
    setCompanyNotice('');
    try {
      await deleteCompany(company.id);
      setCompanies(current => current.filter(item => item.id !== company.id));
      setShowAddForm(false);
      setEditingCompanyId(null);
      onChanged();
      setCompanyNotice('Company deleted successfully.');
      window.alert('Company deleted successfully.');
    } catch (err) {
      setCompanyError(getErrorMessage(err, 'Failed to delete company.'));
    } finally {
      setDeletingCompanyId(null);
    }
  };

  return (
    <div className="p-4 md:p-6 space-y-5">
      {showAddForm && !editingCompanyId ? (
        <button type="button" onClick={() => setShowAddForm(false)} className="inline-flex w-fit items-center gap-2 rounded-xl bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 shadow-sm">
          <ArrowLeft size={17} /> Back to Companies
        </button>
      ) : <div className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Companies</h2>
          <p className="mt-0.5 text-sm text-gray-500">Manage registered companies and switch the active workspace.</p>
        </div>
        <button
          type="button"
          onClick={() => showAddForm ? setShowAddForm(false) : startAddCompany()}
          className="flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-white sm:w-auto"
          style={{ background: showAddForm ? '#64748b' : '#0f1e3c' }}
        >
          {showAddForm ? <X size={16} /> : <Plus size={16} />}
          {showAddForm ? 'Close' : 'Add Company'}
        </button>
      </div>}

      {companyError && !showAddForm && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{companyError}</div>}
      {companyNotice && !showAddForm && <SuccessBanner message={companyNotice} onClose={() => setCompanyNotice('')} />}
      {showAddForm && <Card className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold text-gray-900">{editingCompanyId ? 'Edit Company' : 'Add Company'}</h2>
          <button type="button" onClick={() => { setShowAddForm(false); setEditingCompanyId(null); }} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700" aria-label="Close company form"><X size={18} /></button>
        </div>
        {companyError && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{companyError}</div>}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <Input label="Company Name" value={form.company_name} error={companyErrors.company_name} onChange={v => { setForm({ ...form, company_name: v }); setCompanyErrors(e => clearValidationError(e, 'company_name')); }} />
          <Input label="Business Type" value={form.business_type} error={companyErrors.business_type} onChange={v => { setForm({ ...form, business_type: v }); setCompanyErrors(e => clearValidationError(e, 'business_type')); }} />
          <Sel label="Registration Type" value={form.registration_type} options={['Private Limited', 'Partnership', 'Proprietorship', 'LLP', 'Trust', 'Other']} onChange={v => setForm({ ...form, registration_type: v })} />
          <Input label="GST Number (Optional)" value={form.gst_number} error={companyErrors.gst_number} onChange={v => { setForm({ ...form, gst_number: v.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15) }); setCompanyErrors(e => clearValidationError(e, 'gst_number')); }} />
          <Input label="PAN Number (Optional)" value={form.pan_number} error={companyErrors.pan_number} onChange={v => { setForm({ ...form, pan_number: v.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 10) }); setCompanyErrors(e => clearValidationError(e, 'pan_number')); }} />
          <Input label="Company Email" value={form.company_email} error={companyErrors.company_email} onChange={v => { setForm({ ...form, company_email: v }); setCompanyErrors(e => clearValidationError(e, 'company_email')); }} />
          <Input label="Company Phone" value={form.company_phone} error={companyErrors.company_phone} onChange={v => { setForm({ ...form, company_phone: v.replace(/\D/g, '').slice(0, 10) }); setCompanyErrors(e => clearValidationError(e, 'company_phone')); }} />
          <Input label="Website" value={form.website} error={companyErrors.website} onChange={v => { setForm({ ...form, website: v }); setCompanyErrors(e => clearValidationError(e, 'website')); }} />
          <div className="md:col-span-2">
            <CityStateSelect city={form.city} state={form.state} onCityChange={v => setForm({ ...form, city: v })} onStateChange={v => setForm({ ...form, state: v })} />
          </div>
          <Input label="Pincode" value={form.pincode} error={companyErrors.pincode} onChange={v => { setForm({ ...form, pincode: v.replace(/\D/g, '').slice(0, 6) }); setCompanyErrors(e => clearValidationError(e, 'pincode')); }} />
        </div>
        <Input className="mt-3" label="Registered Address" value={form.registered_address} error={companyErrors.registered_address} onChange={v => { setForm({ ...form, registered_address: v }); setCompanyErrors(e => clearValidationError(e, 'registered_address')); }} />
        <Input className="mt-3" label="Billing Address" value={form.billing_address} onChange={v => setForm({ ...form, billing_address: v })} />
        <label className="block mt-3">
          <span className="form-label">Description</span>
          <textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} className="form-input min-h-20" />
        </label>
        <button disabled={saving} onClick={saveCompany} className="mt-4 px-4 py-2.5 rounded-xl text-sm font-semibold text-white" style={{ background: '#0f1e3c' }}>{saving ? 'Saving...' : editingCompanyId ? 'Save Changes' : 'Save Company'}</button>
      </Card>}

      {(!showAddForm || Boolean(editingCompanyId)) && <Card className="p-5">
        <h3 className="font-bold text-gray-900 mb-4">Company List</h3>
        <DataTable headers={['Company', 'Registration', 'Location', 'Verification', 'Account', 'Actions']}>
          {companies.map((company: any) => (
            <tr key={company.id} className="border-b border-gray-50">
              <Td><div className="flex items-center gap-2">{company.logo_url && <img src={companyLogoUrl(company.logo_url)} alt={`${company.company_name} logo`} className="h-9 w-9 rounded-full border bg-white object-contain p-0.5" />}<div><b>{company.company_name}</b><div className="text-xs text-gray-400">{company.business_type}</div></div></div></Td>
              <Td>{company.registration_type}<div className="text-xs text-gray-400">GST {company.gst_number || '--'} / PAN {company.pan_number || '--'}</div></Td>
              <Td>{company.city}, {company.state}</Td>
              <Td>{statusBadge(company.verification_status)}</Td>
              <Td>{statusBadge(company.account_status)}</Td>
              <Td>
                <button onClick={() => onSwitch(company.id)} className="table-action tone-blue">{activeCompanyId === company.id ? 'Active' : 'Switch'}</button>
                <button onClick={() => startEditCompany(company)} className="table-action tone-blue">Edit</button>
                <button onClick={async () => { await updateCompany(company.id, { account_status: company.account_status === 'inactive' ? 'active' : 'inactive' }); listMyCompanies().then(setCompanies).catch(console.error); onChanged(); }} className="table-action">
                  {company.account_status === 'inactive' ? 'Reactivate' : 'Deactivate'}
                </button>
                <button disabled={deletingCompanyId === company.id} onClick={() => removeCompany(company)} className="table-action tone-red disabled:opacity-50">
                  {deletingCompanyId === company.id ? 'Deleting...' : 'Delete'}
                </button>
              </Td>
            </tr>
          ))}
        </DataTable>
        {companies.length === 0 && <EmptyState text="No companies yet. Use Add Company to create your first company." />}
      </Card>}
    </div>
  );
}

// ── Company documents ─────────────────────────────────────────────────────────

function CompanyDocumentsPage({ employer: _employer, company, onChanged }: { employer: EmployerInfo; company: any; onChanged: () => void }) {
  const [docs, setDocs] = useState<any[]>([]);
  const [actingDocumentId, setActingDocumentId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    listCompanyDocuments(company.id).then(setDocs).catch(console.error);
  }, [company.id]);

  const uploadDoc = async (event: React.ChangeEvent<HTMLInputElement>, type: string) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    if (file.size > 10 * 1024 * 1024) { alert('File must be 10 MB or smaller.'); return; }
    if (!['application/pdf', 'image/png', 'image/jpeg'].includes(file.type)) { alert('Only PDF, PNG and JPG files are allowed.'); return; }
    setNotice('');
    setError('');
    try {
      await createDocumentRecord(company.id, type, file);
      listCompanyDocuments(company.id).then(setDocs).catch(console.error);
      onChanged();
      setNotice(`${type} uploaded successfully.`);
    } catch (err) {
      setError(getErrorMessage(err, 'Upload failed.'));
    }
  };

  const editDocument = async (doc: any) => {
    const documentType = window.prompt('Document type', doc.document_type)?.trim();
    if (!documentType || documentType === doc.document_type) return;
    setActingDocumentId(doc.id);
    setNotice('');
    setError('');
    try {
      const updated = await updateDocumentRecord(company.id, doc.id, documentType);
      setDocs(current => current.map(item => item.id === doc.id ? updated : item));
      setNotice('Document updated successfully.');
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to update the document.'));
    } finally { setActingDocumentId(null); }
  };

  const removeDocument = async (doc: any) => {
    if (!window.confirm(`Delete ${doc.document_type}? The uploaded file will be permanently removed.`)) return;
    setActingDocumentId(doc.id);
    setNotice('');
    setError('');
    try {
      await deleteDocumentRecord(company.id, doc.id);
      setDocs(current => current.filter(item => item.id !== doc.id));
      onChanged();
      setNotice('Document deleted successfully.');
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to delete the document.'));
    } finally { setActingDocumentId(null); }
  };

  return (
    <div className="p-6">
      {notice && <SuccessBanner message={notice} onClose={() => setNotice('')} />}
      {error && <ValidationBanner message={error} />}
      <Card className="p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Company Documents</h2>
            <p className="text-sm text-gray-500">{company.company_name} · {statusBadge(company.verification_status)}</p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-6 gap-3 mb-5">
          {['Company Registration', 'GST Certificate', 'PAN Card', 'Address Proof', 'Authorized Person ID', 'Other Supporting Document'].map(type => (
            <label key={type} className="rounded-xl border border-dashed border-gray-300 p-4 text-center cursor-pointer hover:border-blue-300">
              <span className="text-xs font-semibold text-gray-600">{type}</span>
              <input type="file" className="hidden" accept=".pdf,.png,.jpg,.jpeg" onChange={e => uploadDoc(e, type)} />
            </label>
          ))}
        </div>
        <DataTable headers={['Type', 'File', 'Size', 'Uploaded', 'Status', 'Remarks', 'Action']}>
          {docs.map((doc: any) => (
            <tr key={doc.id} className="border-b border-gray-50">
              <Td>{doc.document_type}</Td>
              <Td>{doc.file_path?.split('/').pop()}</Td>
              <Td>{doc.file_size ? `${Math.round(doc.file_size / 1024)} KB` : '--'}</Td>
              <Td>{new Date(doc.created_at).toLocaleDateString('en-IN')}</Td>
              <Td>{statusBadge(doc.verification_status)}</Td>
              <Td>{doc.admin_remarks || doc.rejection_reason || '--'}</Td>
              <Td>
                <div className="flex flex-wrap gap-1.5">
                  <DocumentViewLink url={doc.download_url} />
                  <button disabled={actingDocumentId === doc.id} onClick={() => editDocument(doc)} className="table-action tone-blue">Edit</button>
                  <button disabled={actingDocumentId === doc.id} onClick={() => removeDocument(doc)} className="table-action tone-red">Delete</button>
                </div>
              </Td>
            </tr>
          ))}
        </DataTable>
        {docs.length === 0 && <EmptyState text="No documents uploaded for this company" />}
      </Card>
    </div>
  );
}

// ── Sites ─────────────────────────────────────────────────────────────────────

// ── Shared site location section (add & edit both use this) ──────────────────

type SiteFormState = {
  site_name: string; site_type: string; address: string; city: string; state: string;
  pincode: string; contact_person: string; contact_mobile: string;
  latitude: string; longitude: string; shift_details: string; notes: string; status: string;
  location_confirmed: boolean; coordinate_source: 'address_search' | 'map_pin' | 'current_location' | 'manual_coordinates';
  resolved_address: string; locality: string; subdistrict: string; district: string;
  location_change_reason: string;
};

type SiteLocationPrompt = {
  kind: 'device_services' | 'app_permission';
  title: string;
  message: string;
};

function validateSiteForm(form: SiteFormState): ValidationErrors {
  const errors: ValidationErrors = {};
  if (!form.site_name.trim()) errors.site_name = 'Site name is required.';
  if (!form.address.trim()) errors.address = 'Site address is required.';
  if (!form.contact_mobile.trim()) {
    errors.contact_mobile = 'Contact mobile is required.';
  } else if (!/^[6-9]\d{9}$/.test(form.contact_mobile.trim())) {
    errors.contact_mobile = 'Enter a valid 10 digit Indian mobile number.';
  }
  if (form.pincode.trim() && !/^\d{6}$/.test(form.pincode.trim())) {
    errors.pincode = 'Enter a valid 6 digit pincode.';
  }
  const latitude = form.latitude.trim() ? Number(form.latitude) : null;
  const longitude = form.longitude.trim() ? Number(form.longitude) : null;
  if (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) {
    errors.latitude = 'Latitude must be between -90 and 90.';
  }
  if (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) {
    errors.longitude = 'Longitude must be between -180 and 180.';
  }
  if (latitude === null || longitude === null) errors.location_confirmed = 'Select and confirm the exact work-site pin.';
  else if (!form.location_confirmed) errors.location_confirmed = 'Confirm the exact work-site pin before saving.';
  return errors;
}

function validateJobForm(form: Record<string, string>): ValidationErrors {
  const errors: ValidationErrors = {};
  if (!form.title?.trim()) errors.title = 'Job title is required.';
  if (!form.site_id) errors.site_id = 'Select a site.';
  if (!form.guard_type) errors.guard_type = 'Select an associate type.';
  if (!/^[1-9]\d*$/.test(String(form.guards_required ?? '').trim())) {
    errors.guards_required = 'Associates required must be a whole number greater than 0.';
  }
  if (!form.start_date) errors.start_date = 'Start date is required.';
  if (form.start_date && form.end_date && form.end_date < form.start_date) {
    errors.end_date = 'End date cannot be before start date.';
  }
  return errors;
}

function DocumentViewLink({ url }: { url?: string }) {
  return url ? (
    <a href={previewUrl(url)} target="_blank" rel="noreferrer" className="table-action tone-blue inline-flex items-center gap-1">
      <ExternalLink size={13} /> View
    </a>
  ) : <span className="text-xs text-gray-400">Unavailable</span>;
}

function clearValidationError(errors: ValidationErrors, field: string): ValidationErrors {
  if (!errors[field]) return errors;
  const nextErrors = { ...errors };
  delete nextErrors[field];
  return nextErrors;
}

function ValidationBanner({ message }: { message: string }) {
  return <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{message}</div>;
}

function SuccessModal({ message, onClose, title = 'Action completed successfully' }: { message: string; onClose: () => void; title?: string }) {
  return (
    <div
      className="fixed inset-0 z-[2000] grid place-items-center px-4"
      style={{ background: 'rgba(15, 23, 42, 0.55)' }}
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="site-success-title"
        className="relative w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl"
        onClick={event => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close success message"
          className="absolute right-3 top-3 rounded-full p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
        >
          <X size={20} />
        </button>
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-green-100 text-green-700">
          <CheckCircle size={30} />
        </div>
        <h3 id="site-success-title" className="text-lg font-bold text-gray-900">{title}</h3>
        <p className="mt-2 text-sm text-gray-600">{message}</p>
      </div>
    </div>
  );
}

function SiteLocationSection({
  form,
  setForm,
  errors = {},
}: {
  form: SiteFormState;
  setForm: React.Dispatch<React.SetStateAction<SiteFormState>>;
  errors?: ValidationErrors;
}) {
  const [locSource, setLocSource]       = useState<'manual' | 'geocoded' | null>(
    form.latitude && form.longitude ? 'manual' : null,
  );
  const [geocoding, setGeocoding] = useState(false);
  const [geocodeMessage, setGeocodeMessage] = useState('');
  const [addressSuggestions, setAddressSuggestions] = useState<AddressSuggestion[]>([]);
  const [locationPrompt, setLocationPrompt] = useState<SiteLocationPrompt | null>(null);
  const addressSignature = [form.address, form.city, form.state, form.pincode].join('|');
  const previousAddressSignature = useRef(addressSignature);
  const nativeLocationBridgeAvailable = Boolean((window as Window & { __GRANVIA_APK__?: boolean }).__GRANVIA_APK__);

  const mapValue = form.latitude && form.longitude
    ? { lat: Number(form.latitude), lng: Number(form.longitude) }
    : null;

  useEffect(() => {
    if (previousAddressSignature.current === addressSignature) return;
    previousAddressSignature.current = addressSignature;
    setForm(current => current.location_confirmed ? { ...current, location_confirmed: false } : current);
  }, [addressSignature, setForm]);

  const searchAddress = async () => {
    const query = [form.address, form.city, form.state, form.pincode, 'India'].filter(Boolean).join(', ');
    if (!form.address.trim()) return setGeocodeMessage('Enter a site address before searching.');
    setGeocoding(true);
    setGeocodeMessage('');
    try {
      const results = await searchSiteAddresses(query);
      setAddressSuggestions(results);
      if (!results.length) setGeocodeMessage('No matching address was found. Place the pin manually and confirm it.');
    } catch {
      setAddressSuggestions([]);
      setGeocodeMessage('Address search is temporarily unavailable. Place the pin manually and confirm it.');
    } finally {
      setGeocoding(false);
    }
  };

  const locationPromptFor = (reason: LocationFailureReason | null): SiteLocationPrompt | null => {
    if (reason === 'permission_denied' || reason === 'precise_required') {
      return {
        kind: 'app_permission',
        title: 'Allow precise location',
        message: 'Granvia needs Precise Location permission to use the device position for this work site. Enable the permission, then retry.',
      };
    }
    if (reason === 'services_disabled' || reason === 'unavailable') {
      return {
        kind: 'device_services',
        title: 'Enable device location',
        message: 'Device Location/GPS is switched off or unavailable. Turn it on before using the current location for this work site.',
      };
    }
    return null;
  };

  const useCurrentSiteLocation = async () => {
    setGeocoding(true); setGeocodeMessage('Acquiring current location...');
    try {
      const result = await getCurrentPositionResult();
      if (!result.position) {
        const prompt = locationPromptFor(result.error);
        setLocationPrompt(prompt);
        setGeocodeMessage(prompt
          ? `${prompt.message} Current location cannot be used until this is enabled.`
          : result.error === 'timeout'
            ? 'Location acquisition timed out. Make sure device location is enabled, move to an open area, and retry.'
            : 'Current location is unavailable. Check device location settings or place the pin manually.');
        return;
      }
      const { lat, lng } = result.position;
      setLocationPrompt(null);
      setForm(current => ({ ...current, latitude: lat.toFixed(6), longitude: lng.toFixed(6), coordinate_source: 'current_location', location_confirmed: false }));
      setLocSource('manual');
      setGeocodeMessage('Review the current-location pin, then confirm the exact work-site position.');
    } finally { setGeocoding(false); }
  };

  const openLocationSettingsAndRetry = async () => {
    if (!locationPrompt) return;
    if (!nativeLocationBridgeAvailable) {
      setGeocodeMessage('Turn on Location/GPS in your device settings and allow location access in the browser, then press Use current location again.');
      setLocationPrompt(null);
      return;
    }

    setGeocoding(true);
    setGeocodeMessage(locationPrompt.kind === 'app_permission'
      ? 'Waiting for Precise Location permission...'
      : 'Waiting for device Location/GPS to be enabled...');
    try {
      const returnedFromSettings = locationPrompt.kind === 'app_permission'
        ? await requestNativeAppSettings()
        : await requestNativeLocationSettings();
      setLocationPrompt(null);
      if (!returnedFromSettings) {
        setGeocodeMessage('Location was not enabled. Enable it to use the current device position, or place the site pin manually.');
        return;
      }
    } finally {
      setGeocoding(false);
    }
    await useCurrentSiteLocation();
  };

  const selectSuggestion = (suggestion: AddressSuggestion) => {
    setForm(current => ({
      ...current,
      latitude: suggestion.position.lat.toFixed(6),
      longitude: suggestion.position.lng.toFixed(6),
      resolved_address: suggestion.formattedAddress,
      locality: suggestion.locality ?? '',
      subdistrict: suggestion.subdistrict ?? '',
      district: suggestion.district ?? '',
      coordinate_source: 'address_search',
      location_confirmed: false,
    }));
    setLocSource('geocoded');
    setAddressSuggestions([]);
    setGeocodeMessage('Review the pin on the map, adjust if needed, then confirm the exact work-site position.');
  };

  const handleMapChange = async ({ lat, lng }: { lat: number; lng: number }) => {
    setForm(f => ({ ...f, latitude: lat.toFixed(6), longitude: lng.toFixed(6), coordinate_source: 'map_pin', location_confirmed: false }));
    setLocSource('manual');
    setGeocodeMessage('');
    void resolveLocationName(lat, lng).then(result => {
      if (!result) return;
      setForm(current => ({ ...current, resolved_address: [result.address, result.city, result.state, result.pincode].filter(Boolean).join(', '), locality: result.locality ?? result.city ?? '', subdistrict: result.subdistrict ?? '', district: result.district ?? '' }));
    });
  };

  const handleLatInput = (v: string) => {
    setForm(f => ({ ...f, latitude: v, coordinate_source: 'manual_coordinates', location_confirmed: false }));
    if (v && form.longitude) setLocSource('manual');
    setGeocodeMessage('');
  };

  const handleLngInput = (v: string) => {
    setForm(f => ({ ...f, longitude: v, coordinate_source: 'manual_coordinates', location_confirmed: false }));
    if (form.latitude && v) setLocSource('manual');
    setGeocodeMessage('');
  };

  const clearPin = () => {
    setForm(f => ({ ...f, latitude: '', longitude: '', location_confirmed: false, resolved_address: '', locality: '', subdistrict: '', district: '' }));
    setLocSource(null);
  };

  const confirmPin = () => {
    if (!mapValue || !Number.isFinite(mapValue.lat) || !Number.isFinite(mapValue.lng)) return setGeocodeMessage('Select the exact work-site pin first.');
    setForm(current => ({ ...current, location_confirmed: true }));
    setGeocodeMessage('Exact work-site position confirmed.');
  };

  return (
    <div className="mt-4 space-y-2">
      {/* Section label */}
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">📍 Site Location</p>
        {mapValue && (
          <button onClick={clearPin} className="text-xs text-red-500 hover:underline">Clear pin</button>
        )}
      </div>

      <div className="rounded-xl border border-blue-100 bg-blue-50 p-3">
        <div className="flex gap-2">
          <button type="button" disabled={geocoding || !form.address.trim()} onClick={() => void searchAddress()} className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
            {geocoding ? 'Searching...' : 'Search address'}
          </button>
          <button type="button" disabled={geocoding} onClick={() => void useCurrentSiteLocation()} className="rounded-lg border border-blue-300 bg-white px-3 py-2 text-xs font-bold text-blue-800 disabled:opacity-50">Use current location</button>
          <span className="self-center text-[11px] text-blue-800">Review the results; no search result is saved automatically.</span>
        </div>
        {addressSuggestions.length > 0 && <div className="mt-2 space-y-1">
          {addressSuggestions.map(suggestion => (
            <button key={`${suggestion.placeId}-${suggestion.position.lat}`} type="button" onClick={() => selectSuggestion(suggestion)} className="block w-full rounded-lg bg-white px-3 py-2 text-left text-xs text-slate-700 hover:bg-blue-100">
              <span className="font-semibold">{suggestion.formattedAddress}</span>
              {(suggestion.locality || suggestion.subdistrict || suggestion.district) && <span className="mt-0.5 block text-[10px] text-slate-500">{[suggestion.locality, suggestion.subdistrict, suggestion.district].filter(Boolean).join(' · ')}</span>}
            </button>
          ))}
        </div>}
      </div>

      {/* Lat / Lng inputs */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-gray-500 mb-1">Latitude</label>
          <input
            type="number"
            step="any"
            placeholder="e.g. 19.0760"
            value={form.latitude}
            onChange={e => handleLatInput(e.target.value)}
            className={`w-full px-3 py-2 rounded-xl border text-sm outline-none ${errors.latitude ? 'border-red-500 focus:border-red-500' : 'border-gray-200 focus:border-gray-400'}`}
            aria-invalid={Boolean(errors.latitude)}
          />
          {errors.latitude && <span className="mt-1 block text-xs font-medium text-red-600">{errors.latitude}</span>}
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-500 mb-1">Longitude</label>
          <input
            type="number"
            step="any"
            placeholder="e.g. 72.8777"
            value={form.longitude}
            onChange={e => handleLngInput(e.target.value)}
            className={`w-full px-3 py-2 rounded-xl border text-sm outline-none ${errors.longitude ? 'border-red-500 focus:border-red-500' : 'border-gray-200 focus:border-gray-400'}`}
            aria-invalid={Boolean(errors.longitude)}
          />
          {errors.longitude && <span className="mt-1 block text-xs font-medium text-red-600">{errors.longitude}</span>}
        </div>
      </div>

      {/* Status chip */}
      <div className="flex items-center gap-2 text-xs">
        {locSource === 'manual' && mapValue && (
          <span className="text-green-700">✅ Manually pinned · {mapValue.lat.toFixed(5)}, {mapValue.lng.toFixed(5)}</span>
        )}
        {locSource === 'geocoded' && mapValue && (
          <span className="text-green-700">Address located on Google Maps: {mapValue.lat.toFixed(5)}, {mapValue.lng.toFixed(5)}</span>
        )}
        {geocoding && (
          <span className="text-blue-600">Locating address on Google Maps...</span>
        )}
        {!locSource && (
          <span className="text-gray-400">Enter lat/lng or click the map to place a pin</span>
        )}
      </div>
      {geocodeMessage && <p className="text-xs text-amber-700">{geocodeMessage}</p>}
      {mapValue && <p className={`text-xs font-semibold ${form.location_confirmed ? 'text-green-700' : 'text-amber-700'}`}>{form.location_confirmed ? 'Exact work-site position confirmed.' : 'Confirmation required before this site can be saved.'}</p>}
      {errors.location_confirmed && <p className="text-xs font-medium text-red-600">{errors.location_confirmed}</p>}

      {locationPrompt && (
        <div className="fixed inset-0 z-[3000] grid place-items-center bg-slate-950/60 px-4" role="presentation">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="site-location-required-title"
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-amber-100 text-amber-700">
              <MapPin size={24} />
            </div>
            <h3 id="site-location-required-title" className="mt-3 text-center text-lg font-bold text-slate-900">{locationPrompt.title}</h3>
            <p className="mt-2 text-center text-sm leading-6 text-slate-600">{locationPrompt.message}</p>
            <button
              type="button"
              disabled={geocoding}
              onClick={() => void openLocationSettingsAndRetry()}
              className="mt-5 w-full rounded-xl bg-blue-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
            >
              {nativeLocationBridgeAvailable
                ? locationPrompt.kind === 'app_permission' ? 'Open App Settings' : 'Open Location Settings'
                : 'I will enable location'}
            </button>
            <button
              type="button"
              disabled={geocoding}
              onClick={() => setLocationPrompt(null)}
              className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600 disabled:opacity-50"
            >
              Cancel and place pin manually
            </button>
          </div>
        </div>
      )}

      {/* Map */}
      <div style={{ height: 280, borderRadius: 12, overflow: 'hidden', border: '1px solid #e2e8f0' }}>
        <LocationPicker
          value={mapValue}
          onChange={handleMapChange}
          zoom={5}
        />
      </div>
      <p className="text-xs text-gray-400">
        Click anywhere on the map to drop a pin · Drag the pin to adjust · Or type coordinates above
      </p>
      {form.resolved_address && <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600"><span className="font-semibold">Resolved location:</span> {form.resolved_address}</p>}
      <button type="button" disabled={!mapValue || form.location_confirmed} onClick={confirmPin} className="w-full rounded-xl bg-green-700 px-4 py-3 text-sm font-bold text-white disabled:bg-slate-300">
        {form.location_confirmed ? 'Exact work-site position confirmed' : 'Confirm exact work-site position'}
      </button>
    </div>
  );
}

// ── SitesPage ─────────────────────────────────────────────────────────────────

function SitesPage({ employer, company, onChanged }: { employer: EmployerInfo; company: any; onChanged: () => void }) {
  const [sites, setSites]           = useState<any[]>([]);
  const [saving, setSaving]         = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingSite, setEditingSite] = useState<any | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [formErrors, setFormErrors] = useState<ValidationErrors>({});
  const [formError, setFormError] = useState('');
  const [editErrors, setEditErrors] = useState<ValidationErrors>({});
  const [editError, setEditError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [successTitle, setSuccessTitle] = useState('Site added successfully');
  const [deletingSiteId, setDeletingSiteId] = useState<string | null>(null);

  const blankForm = (): SiteFormState => ({
    site_name: '', site_type: 'Office', address: '', city: company.city ?? '', state: company.state ?? '',
    pincode: company.pincode ?? '', contact_person: employer.contactPersonName,
    contact_mobile: company.company_phone ?? employer.mobile,
    latitude: '', longitude: '', shift_details: '', notes: '', status: 'active',
    location_confirmed: false, coordinate_source: 'map_pin', resolved_address: '', locality: '', subdistrict: '', district: '', location_change_reason: '',
  });

  const [form, setForm] = useState<SiteFormState>(blankForm);
  const [editForm, setEditForm] = useState<SiteFormState>(blankForm);

  usePincodeAutofill(form.pincode, result => {
    setForm(current => ({ ...current, city: result.city, state: result.state }));
  }, 250, false);
  usePincodeAutofill(editForm.pincode, result => {
    setEditForm(current => ({ ...current, city: result.city, state: result.state }));
  }, 250, false);

  const reloadSites = () => listCompanySites(company.id).then(setSites).catch(console.error);

  useEffect(() => { reloadSites(); }, [company.id]);

  const saveSite = async () => {
    const validationErrors = validateSiteForm(form);
    setFormErrors(validationErrors);
    setFormError('');
    if (Object.keys(validationErrors).length > 0) {
      setFormError('Please correct the highlighted fields.');
      return;
    }
    setSaving(true);
    try {
      const savedSiteName = form.site_name.trim();
      await createCompanySite({
        company_id: company.id,
        site_name: form.site_name.trim(),
        site_type: form.site_type,
        address: form.address.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
        pincode: form.pincode.trim(),
        contact_person: form.contact_person.trim(),
        contact_mobile: form.contact_mobile.trim(),
        latitude: form.latitude ? Number(form.latitude) : null,
        longitude: form.longitude ? Number(form.longitude) : null,
        shift_details: form.shift_details.trim(),
        notes: form.notes.trim(),
        status: 'active',
        location_confirmed: form.location_confirmed,
        coordinate_source: form.coordinate_source,
        resolved_address: form.resolved_address || null,
        locality: form.locality || null,
        subdistrict: form.subdistrict || null,
        district: form.district || null,
        location_change_reason: form.location_change_reason || 'Initial site confirmation',
      });
      setForm(blankForm());
      await reloadSites();
      setShowAddForm(false);
      setSuccessTitle('Site added successfully');
      setSuccessMessage(`${savedSiteName} is now available in your site list.`);
    } catch (err) {
      const validationErrors = getValidationErrors(err);
      setFormErrors(validationErrors);
      setFormError(getErrorMessage(err, 'Failed to save site.'));
    } finally { setSaving(false); }
  };

  const openEdit = (site: any) => {
    setEditErrors({});
    setEditError('');
    setEditingSite(site);
    setEditForm({
      site_name:       site.site_name ?? '',
      site_type:       site.site_type ?? 'Office',
      address:         site.address ?? '',
      city:            site.city ?? '',
      state:           site.state ?? '',
      pincode:         site.pincode ?? '',
      contact_person:  site.contact_person ?? '',
      contact_mobile:  site.contact_mobile ?? '',
      latitude:        site.latitude != null ? String(site.latitude) : '',
      longitude:       site.longitude != null ? String(site.longitude) : '',
      shift_details:   site.shift_details ?? '',
      notes:           site.notes ?? '',
      status:          site.status ?? 'active',
      location_confirmed: site.location_verification_status === 'verified',
      coordinate_source: site.coordinate_source ?? 'map_pin',
      resolved_address: site.resolved_address ?? '',
      locality: site.locality ?? '',
      subdistrict: site.subdistrict ?? '',
      district: site.district ?? '',
      location_change_reason: '',
    });
  };

  const saveEdit = async () => {
    if (!editingSite) return;
    const validationErrors = validateSiteForm(editForm);
    setEditErrors(validationErrors);
    setEditError('');
    if (Object.keys(validationErrors).length > 0) {
      setEditError('Please correct the highlighted fields.');
      return;
    }
    setEditSaving(true);
    try {
      await updateCompanySite(editingSite.id, {
        site_name:      editForm.site_name.trim(),
        site_type:      editForm.site_type,
        address:        editForm.address.trim(),
        city:           editForm.city.trim(),
        state:          editForm.state.trim(),
        pincode:        editForm.pincode.trim(),
        contact_person: editForm.contact_person.trim(),
        contact_mobile: editForm.contact_mobile.trim(),
        latitude:       editForm.latitude ? Number(editForm.latitude) : null,
        longitude:      editForm.longitude ? Number(editForm.longitude) : null,
        shift_details:  editForm.shift_details.trim(),
        notes:          editForm.notes.trim(),
        location_confirmed: editForm.location_confirmed,
        coordinate_source: editForm.coordinate_source,
        resolved_address: editForm.resolved_address || null,
        locality: editForm.locality || null,
        subdistrict: editForm.subdistrict || null,
        district: editForm.district || null,
        location_change_reason: editForm.location_change_reason || 'Employer confirmed site location',
      });
      setEditingSite(null);
      await reloadSites();
      setSuccessTitle('Site updated successfully');
      setSuccessMessage(`${editForm.site_name.trim()} has been updated.`);
    } catch (err) {
      const validationErrors = getValidationErrors(err);
      setEditErrors(validationErrors);
      setEditError(getErrorMessage(err, 'Failed to update site.'));
    } finally { setEditSaving(false); }
  };

  const removeSite = async (site: any) => {
    const confirmed = window.confirm(`Delete ${site.site_name}? Existing jobs and attendance history will be kept, but will no longer be linked to this site.`);
    if (!confirmed) return;
    setDeletingSiteId(site.id);
    setFormError('');
    try {
      await deleteCompanySite(site.id);
      setSites(current => current.filter(item => item.id !== site.id));
      if (editingSite?.id === site.id) setEditingSite(null);
      setSuccessTitle('Site deleted successfully');
      setSuccessMessage(`${site.site_name} has been deleted.`);
    } catch (err) {
      setFormError(getErrorMessage(err, 'Failed to delete site.'));
    } finally {
      setDeletingSiteId(null);
    }
  };

  const editDocument = async (doc: any) => {
    const documentType = window.prompt('Document type', doc.document_type)?.trim();
    if (!documentType || documentType === doc.document_type) return;
    setActingDocumentId(doc.id);
    try {
      const updated = await updateDocumentRecord(company.id, doc.id, documentType);
      setDocs(current => current.map(item => item.id === doc.id ? updated : item));
    } catch (err) {
      alert(getErrorMessage(err, 'Failed to update the document.'));
    } finally { setActingDocumentId(null); }
  };

  const removeDocument = async (doc: any) => {
    if (!window.confirm(`Delete ${doc.document_type}? The uploaded file will be permanently removed.`)) return;
    setActingDocumentId(doc.id);
    try {
      await deleteDocumentRecord(company.id, doc.id);
      setDocs(current => current.filter(item => item.id !== doc.id));
      onChanged();
    } catch (err) {
      alert(getErrorMessage(err, 'Failed to delete the document.'));
    } finally { setActingDocumentId(null); }
  };

  return (
    <div className="p-4 md:p-6 space-y-5">
      {successMessage && (
        <SuccessModal
          message={successMessage}
          title={successTitle}
          onClose={() => {
            setSuccessMessage('');
            onChanged();
          }}
        />
      )}
      {showAddForm ? (
        <button type="button" onClick={() => setShowAddForm(false)} className="inline-flex w-fit items-center gap-2 rounded-xl bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 shadow-sm">
          <ArrowLeft size={17} /> Back to Sites
        </button>
      ) : <div className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Sites</h2>
          <p className="mt-0.5 text-sm text-gray-500">Manage locations for {company.company_name}.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm(open => !open)}
          className="flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-white sm:w-auto"
          style={{ background: showAddForm ? '#64748b' : '#0f1e3c' }}
        >
          {showAddForm ? <X size={16} /> : <Plus size={16} />}
          {showAddForm ? 'Close' : 'Add Site'}
        </button>
      </div>}
      {formError && !showAddForm && <ValidationBanner message={formError} />}
      {/* ── Add site form ── */}
      {showAddForm && <Card className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold text-gray-900">Add Site / Location</h2>
          <button type="button" onClick={() => setShowAddForm(false)} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700" aria-label="Close add site form"><X size={18} /></button>
        </div>
        {formError && <ValidationBanner message={formError} />}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <Input label="Site Name"      value={form.site_name}       error={formErrors.site_name} onChange={v => setForm(f => ({ ...f, site_name: v }))} />
          <Sel   label="Site Type"      value={form.site_type}       error={formErrors.site_type} options={['Office','Mall','Warehouse','Factory','Society','Event','Hospital','School']} onChange={v => setForm(f => ({ ...f, site_type: v }))} />
          <div className="md:col-span-2">
            <CityStateSelect city={form.city} state={form.state} cityError={formErrors.city} stateError={formErrors.state} onCityChange={v => setForm(f => ({ ...f, city: v }))} onStateChange={v => setForm(f => ({ ...f, state: v }))} />
          </div>
          <Input label="Pincode"        value={form.pincode}         error={formErrors.pincode} onChange={v => setForm(f => ({ ...f, pincode: v.replace(/\D/g, '').slice(0, 6) }))} />
          <Input label="Site Contact"   value={form.contact_person}  error={formErrors.contact_person} onChange={v => setForm(f => ({ ...f, contact_person: v }))} />
          <Input label="Contact Mobile" value={form.contact_mobile}  error={formErrors.contact_mobile} onChange={v => setForm(f => ({ ...f, contact_mobile: v }))} />
        </div>
        <Input
          className="mt-3"
          label="Site Address"
          value={form.address}
          error={formErrors.address}
          onChange={v => {
            setForm(f => ({ ...f, address: v }));
            setFormErrors(errors => clearValidationError(errors, 'address'));
          }}
        />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mt-3">
          <Input label="Shift Details" value={form.shift_details} onChange={v => setForm(f => ({ ...f, shift_details: v }))} />
          <Input label="Notes"         value={form.notes}         onChange={v => setForm(f => ({ ...f, notes: v }))} />
        </div>

        {/* Location section with map */}
        <SiteLocationSection form={form} setForm={setForm} errors={formErrors} />

        <button
          disabled={saving}
          onClick={saveSite}
          className="mt-4 px-4 py-2.5 rounded-xl text-sm font-semibold text-white"
          style={{ background: '#0f1e3c' }}
        >
          {saving ? 'Saving…' : 'Save Site'}
        </button>
      </Card>}

      {/* ── Sites table ── */}
      {!showAddForm && <Card className="p-5">
        <h3 className="font-bold text-gray-900 mb-4">Sites</h3>
        <DataTable headers={['Site', 'Type', 'Location', 'Contact', 'Status', 'Actions']}>
          {sites.map((site: any) => (
            <tr key={site.id} className="border-b border-gray-50">
              <Td><b>{site.site_name}</b></Td>
              <Td>{site.site_type}</Td>
              <Td>
                {site.city}{site.state ? `, ${site.state}` : ''}
                <div className="text-xs text-gray-400">
                  {site.latitude && site.longitude
                    ? `📍 ${Number(site.latitude).toFixed(4)}, ${Number(site.longitude).toFixed(4)}`
                    : <span className="text-amber-500">No coordinates</span>}
                </div>
                <div className={`mt-1 text-[10px] font-semibold ${site.location_verification_status === 'verified' ? 'text-green-700' : 'text-amber-700'}`}>
                  {site.location_verification_status === 'verified' ? `Verified location · revision ${site.location_revision ?? 1}` : 'Location verification pending'}
                </div>
              </Td>
              <Td>
                {site.contact_person}
                <div className="text-xs text-gray-400">{site.contact_mobile}</div>
              </Td>
              <Td>{statusBadge(site.status)}</Td>
              <Td>
                <div className="flex gap-1.5">
                  <button onClick={() => openEdit(site)} className="table-action tone-blue">Edit</button>
                  <button
                    onClick={async () => {
                      await updateCompanySite(site.id, { status: site.status === 'active' ? 'inactive' : 'active' });
                      reloadSites();
                      onChanged();
                    }}
                    className="table-action"
                  >
                    {site.status === 'active' ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    disabled={deletingSiteId === site.id}
                    onClick={() => removeSite(site)}
                    className="table-action tone-red disabled:opacity-50"
                  >
                    {deletingSiteId === site.id ? 'Deleting...' : 'Delete'}
                  </button>
                </div>
              </Td>
            </tr>
          ))}
        </DataTable>
        {sites.length === 0 && <EmptyState text="No sites added yet" />}
      </Card>}

      {/* ── Edit site drawer ── */}
      {editingSite && (
        <div
          className="fixed inset-0 flex items-end md:items-center justify-center"
          style={{ background: 'rgba(0,0,0,0.45)', zIndex: 1500 }}
          onClick={() => setEditingSite(null)}
        >
          <div
            className="bg-white w-full md:max-w-2xl rounded-t-3xl md:rounded-2xl shadow-2xl overflow-y-auto"
            style={{ maxHeight: '92vh', zIndex: 1501, isolation: 'isolate' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex justify-center pt-3 pb-1 md:hidden">
              <div className="w-10 h-1 rounded-full bg-gray-200" />
            </div>
            <div className="px-6 pt-4 pb-8">
              <h3 className="font-bold text-gray-900 text-lg mb-4">Edit Site</h3>
              {editError && <ValidationBanner message={editError} />}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
                <Input label="Site Name"      value={editForm.site_name}       error={editErrors.site_name} onChange={v => setEditForm(f => ({ ...f, site_name: v }))} />
                <Sel   label="Site Type"      value={editForm.site_type}       options={['Office','Mall','Warehouse','Factory','Society','Event','Hospital','School']} onChange={v => setEditForm(f => ({ ...f, site_type: v }))} />
                <div className="md:col-span-2">
                  <CityStateSelect city={editForm.city} state={editForm.state} cityError={editErrors.city} stateError={editErrors.state} onCityChange={v => setEditForm(f => ({ ...f, city: v }))} onStateChange={v => setEditForm(f => ({ ...f, state: v }))} />
                </div>
                <Input label="Pincode"        value={editForm.pincode}         error={editErrors.pincode} onChange={v => setEditForm(f => ({ ...f, pincode: v.replace(/\D/g, '').slice(0, 6) }))} />
                <Input label="Site Contact"   value={editForm.contact_person}  onChange={v => setEditForm(f => ({ ...f, contact_person: v }))} />
                <Input label="Contact Mobile" value={editForm.contact_mobile}  error={editErrors.contact_mobile} onChange={v => setEditForm(f => ({ ...f, contact_mobile: v }))} />
                <Input label="Shift Details"  value={editForm.shift_details}   onChange={v => setEditForm(f => ({ ...f, shift_details: v }))} />
                <Input label="Notes"          value={editForm.notes}           onChange={v => setEditForm(f => ({ ...f, notes: v }))} />
              </div>
              <Input
                className="mt-3"
                label="Site Address"
                value={editForm.address}
                error={editErrors.address}
                onChange={v => {
                  setEditForm(f => ({ ...f, address: v }));
                  setEditErrors(errors => clearValidationError(errors, 'address'));
                }}
              />

              {/* Location section with map */}
              <SiteLocationSection form={editForm} setForm={setEditForm} errors={editErrors} />

              <div className="flex gap-3 mt-5">
                <button
                  onClick={() => setEditingSite(null)}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={saveEdit}
                  disabled={editSaving}
                  className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white"
                  style={{ background: editSaving ? '#94a3b8' : '#0f1e3c' }}
                >
                  {editSaving ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Post job ──────────────────────────────────────────────────────────────────

function JobFormPage({ employer: _employer, company, onSaved, onBack, onDeposit }: { employer: EmployerInfo; company: any; onSaved: () => void; onBack: () => void; onDeposit: () => void }) {
  const [sites, setSites] = useState<any[]>([]);
  const [associateTypes, setAssociateTypes] = useState<AssociateTypeOption[]>([]);
  const [wallet, setWallet] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [creatingSite, setCreatingSite] = useState(false);
  const [siteErrors, setSiteErrors] = useState<ValidationErrors>({});
  const [siteError, setSiteError] = useState('');
  const [jobErrors, setJobErrors] = useState<ValidationErrors>({});
  const [jobError, setJobError] = useState('');
  const [siteSuccessMessage, setSiteSuccessMessage] = useState('');
  const [salaryStructure, setSalaryStructure] = useState<SalaryStructureDraft>(() => createDefaultSalaryStructure());
  const [siteForm, setSiteForm] = useState<SiteFormState>({
    site_name: '', site_type: 'Office', address: '', city: company.city ?? '', state: company.state ?? '',
    pincode: company.pincode ?? '', contact_person: _employer.contactPersonName,
    contact_mobile: company.company_phone ?? _employer.mobile,
    latitude: '', longitude: '', shift_details: '', notes: '', status: 'active',
    location_confirmed: false, coordinate_source: 'map_pin', resolved_address: '', locality: '', subdistrict: '', district: '', location_change_reason: '',
  });
  const [job, setJob] = useState({
    title: '', site_id: '', guards_required: '1', category: 'Associate', guard_type: '',
    gender_preference: 'Any', experience_required: '0-1 years', qualification_required: '12th Pass', payment_type: 'Monthly', custom_payment_days: '', custom_salary_amount: '',
    duty_hours: '8 hours', shift_type: 'Day', start_date: '', end_date: '',
    required_skills: 'Security,Patrolling', language_requirements: 'Hindi,English',
    police_verification_required: true, uniform_required: true, food_facility: false, accommodation_facility: false,
    description: '', special_instructions: '', status: 'active',
  });

  usePincodeAutofill(siteForm.pincode, result => {
    setSiteForm(current => ({ ...current, city: result.city, state: result.state }));
  }, 250, false);

  useEffect(() => {
    listCompanySites(company.id).then(data => {
      const active = (data ?? []).filter((s: any) => s.status === 'active');
      setSites(active);
      if (active.length > 0) setJob(j => ({ ...j, site_id: active[0].id }));
    }).catch(console.error);
  }, [company.id]);

  useEffect(() => {
    listActiveAssociateTypes()
      .then(rows => {
        setAssociateTypes(rows);
        setJob(current => current.guard_type ? current : { ...current, guard_type: rows[0]?.code ?? '' });
      })
      .catch(() => setAssociateTypes([]));
  }, []);

  useEffect(() => {
    getEmployerWallet().then(setWallet).catch(() => setWallet(null));
  }, []);

  const saveSiteInline = async () => {
    const validationErrors = validateSiteForm(siteForm);
    setSiteErrors(validationErrors);
    setSiteError('');
    if (Object.keys(validationErrors).length > 0) {
      setSiteError('Please correct the highlighted fields.');
      return;
    }
    setCreatingSite(true);
    try {
      const savedSiteName = siteForm.site_name.trim();
      const created = await createCompanySite({
        company_id: company.id,
        site_name: siteForm.site_name.trim(),
        site_type: siteForm.site_type,
        address: siteForm.address.trim(),
        city: siteForm.city.trim(),
        state: siteForm.state.trim(),
        pincode: siteForm.pincode.trim(),
        contact_person: siteForm.contact_person.trim(),
        contact_mobile: siteForm.contact_mobile.trim(),
        latitude: siteForm.latitude ? Number(siteForm.latitude) : null,
        longitude: siteForm.longitude ? Number(siteForm.longitude) : null,
        shift_details: siteForm.shift_details.trim(),
        notes: siteForm.notes.trim(),
        status: 'active',
        location_confirmed: siteForm.location_confirmed,
        coordinate_source: siteForm.coordinate_source,
        resolved_address: siteForm.resolved_address || null,
        locality: siteForm.locality || null,
        subdistrict: siteForm.subdistrict || null,
        district: siteForm.district || null,
        location_change_reason: 'Initial site confirmation',
      });

      const nextSites = await listCompanySites(company.id).then(data => (data ?? []).filter((s: any) => s.status === 'active'));
      setSites(nextSites);
      setSiteForm({
        site_name: '', site_type: 'Office', address: '', city: company.city ?? '', state: company.state ?? '',
        pincode: company.pincode ?? '', contact_person: _employer.contactPersonName,
        contact_mobile: company.company_phone ?? _employer.mobile,
        latitude: '', longitude: '', shift_details: '', notes: '', status: 'active',
        location_confirmed: false, coordinate_source: 'map_pin', resolved_address: '', locality: '', subdistrict: '', district: '', location_change_reason: '',
      });
      setJob(j => ({ ...j, site_id: created?.id ?? nextSites[0]?.id ?? j.site_id }));
      setSiteSuccessMessage(`${savedSiteName} was added and selected for this job.`);
    } catch (err) {
      const validationErrors = getValidationErrors(err);
      setSiteErrors(validationErrors);
      setSiteError(getErrorMessage(err, 'Failed to save site.'));
    } finally {
      setCreatingSite(false);
    }
  };

  const saveJob = async () => {
    const validationErrors = validateJobForm(job as Record<string, string>);
    if (job.payment_type === 'Custom') {
      if (!job.start_date) validationErrors.start_date = 'Custom-duration jobs require a commencement date.';
      if (!Number.isInteger(Number(job.custom_payment_days)) || Number(job.custom_payment_days) < 1 || Number(job.custom_payment_days) > 366) validationErrors.custom_payment_days = 'Enter 1 to 366 days.';
      if (!(Number(job.custom_salary_amount) > 0)) validationErrors.custom_salary_amount = 'Enter the full Custom-period salary amount.';
    } else {
      const salaryError = validateSalaryDraft(salaryStructure, salaryPaymentFrequency(job.payment_type));
      if (salaryError) validationErrors.salary_structure = salaryError;
    }
    setJobErrors(validationErrors);
    setJobError('');
    if (Object.keys(validationErrors).length > 0) {
      setJobError('Please correct the highlighted fields.');
      return;
    }
    if (!wallet || Number(wallet.deposit_balance ?? 0) < 10000) {
      setJobError('Please deposit at least 10,000 🪙 in your wallet before posting a job. Super Admin credit cannot be used for this minimum deposit requirement.');
      onDeposit();
      return;
    }
    setSaving(true);
    try {
      await createJobPost({
        company_id: company.id,
        site_id: job.site_id,
        title: job.title,
        category: job.category,
        guard_type: job.guard_type,
        guards_required: Number(job.guards_required),
        gender_preference: job.gender_preference,
        experience_required: job.experience_required,
        qualification_required: job.qualification_required,
        ...(job.payment_type === 'Custom' ? { salary_amount: Number(job.custom_salary_amount), custom_payment_days: Number(job.custom_payment_days) } : { salary_structure: salaryStructure, custom_payment_days: null }),
        payment_type: job.payment_type,
        duty_hours: job.duty_hours,
        shift_type: job.shift_type,
        start_date: job.start_date || null,
        end_date: job.end_date || null,
        required_skills: job.required_skills.split(',').map(s => s.trim()).filter(Boolean),
        language_requirements: job.language_requirements.split(',').map(s => s.trim()).filter(Boolean),
        police_verification_required: job.police_verification_required,
        uniform_required: job.uniform_required,
        food_facility: job.food_facility,
        accommodation_facility: job.accommodation_facility,
        description: job.description,
        special_instructions: job.special_instructions,
        status: job.status,
      });
      window.alert('Job created successfully.');
      onSaved();
    } catch (err) {
      const validationErrors = getValidationErrors(err);
      setJobErrors(validationErrors);
      setJobError(getErrorMessage(err, 'Failed to create job.'));
    } finally { setSaving(false); }
  };

  if (sites.length === 0) {
    return (
      <div className="p-6">
        <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-2 rounded-xl bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 shadow-sm"><ArrowLeft size={17} /> Back to Manage Jobs</button>
        {siteSuccessMessage && <SuccessModal message={siteSuccessMessage} onClose={() => setSiteSuccessMessage('')} />}
        <Card className="p-5">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="text-xl font-bold text-gray-900">Add a Site First</h2>
              <p className="text-sm text-gray-500 mt-1">Create the site location here, then continue posting the job.</p>
            </div>
          </div>
          {siteError && <ValidationBanner message={siteError} />}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <Input label="Site Name" value={siteForm.site_name} error={siteErrors.site_name} onChange={v => setSiteForm(f => ({ ...f, site_name: v }))} />
            <Sel label="Site Type" value={siteForm.site_type} error={siteErrors.site_type} options={['Office','Mall','Warehouse','Factory','Society','Event','Hospital','School']} onChange={v => setSiteForm(f => ({ ...f, site_type: v }))} />
            <div className="md:col-span-2">
              <CityStateSelect city={siteForm.city} state={siteForm.state} cityError={siteErrors.city} stateError={siteErrors.state} onCityChange={v => setSiteForm(f => ({ ...f, city: v }))} onStateChange={v => setSiteForm(f => ({ ...f, state: v }))} />
            </div>
            <Input label="Pincode" value={siteForm.pincode} error={siteErrors.pincode} onChange={v => setSiteForm(f => ({ ...f, pincode: v.replace(/\D/g, '').slice(0, 6) }))} />
            <Input label="Site Contact" value={siteForm.contact_person} onChange={v => setSiteForm(f => ({ ...f, contact_person: v }))} />
            <Input label="Contact Mobile" value={siteForm.contact_mobile} error={siteErrors.contact_mobile} onChange={v => setSiteForm(f => ({ ...f, contact_mobile: v }))} />
          </div>
          <Input
            className="mt-3"
            label="Site Address"
            value={siteForm.address}
            error={siteErrors.address}
            onChange={v => {
              setSiteForm(f => ({ ...f, address: v }));
              setSiteErrors(errors => clearValidationError(errors, 'address'));
            }}
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
            <Input label="Shift Details" value={siteForm.shift_details} onChange={v => setSiteForm(f => ({ ...f, shift_details: v }))} />
            <Input label="Notes" value={siteForm.notes} onChange={v => setSiteForm(f => ({ ...f, notes: v }))} />
          </div>
          <SiteLocationSection form={siteForm} setForm={setSiteForm} errors={siteErrors} />
          <div className="flex justify-end mt-5">
            <button
              onClick={saveSiteInline}
              disabled={creatingSite}
              className="px-5 py-3 rounded-xl text-sm font-semibold text-white"
              style={{ background: creatingSite ? '#94a3b8' : '#0f1e3c' }}
            >
              {creatingSite ? 'Saving Site...' : 'Save Site and Continue'}
            </button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-6">
      <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-2 rounded-xl bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 shadow-sm"><ArrowLeft size={17} /> Back to Manage Jobs</button>
      {siteSuccessMessage && <SuccessModal message={siteSuccessMessage} onClose={() => setSiteSuccessMessage('')} />}
      <Card className="p-5">
        <h2 className="text-xl font-bold text-gray-900 mb-4">Post New Job</h2>
        {Number(wallet?.deposit_balance ?? 0) < 10000 && (
          <div className="mb-4 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 sm:flex-row sm:items-center sm:justify-between">
            <span>Deposited wallet balance is below 10,000 🪙. Deposit is required before posting a job.</span>
            <button type="button" onClick={onDeposit} className="rounded-lg px-3 py-2 text-xs font-bold text-white" style={{ background: '#0f1e3c' }}>Deposit</button>
          </div>
        )}
        {jobError && <ValidationBanner message={jobError} />}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <Input label="Job Title" value={job.title} error={jobErrors.title} onChange={v => setJob({ ...job, title: v })} />
          <Sel label="Site / Location" value={job.site_id} error={jobErrors.site_id} options={sites.map(s => s.id)} labels={Object.fromEntries(sites.map(s => [s.id, s.site_name]))} onChange={v => setJob({ ...job, site_id: v })} />
          <Input label="Associates Required" value={job.guards_required} error={jobErrors.guards_required} onChange={v => setJob({ ...job, guards_required: v.replace(/\D/g, '') })} />
          <Input label="Category" value={job.category} onChange={v => setJob({ ...job, category: v })} />
          <Sel
            label="Associate Type"
            value={job.guard_type}
            error={jobErrors.guard_type}
            options={associateTypes.map(type => type.code)}
            labels={Object.fromEntries(associateTypes.map(type => [type.code, type.name]))}
            onChange={v => setJob({ ...job, guard_type: v })}
          />
          <Sel label="Gender Preference" value={job.gender_preference} options={['Any', 'Male', 'Female']} onChange={v => setJob({ ...job, gender_preference: v })} />
          <Input label="Experience" value={job.experience_required} onChange={v => setJob({ ...job, experience_required: v })} />
          <Sel label="Qualification" value={job.qualification_required} options={['Any', 'Below 10th', '10th Pass', '12th Pass', 'Graduate', 'Post Graduate']} onChange={v => setJob({ ...job, qualification_required: v })} />
          <Sel label="Payment Type" value={job.payment_type} error={jobErrors.payment_type} options={['Monthly', 'Weekly', 'Daily', 'Custom']} onChange={v => setJob({ ...job, payment_type: v })} />
          {job.payment_type === 'Custom' && <Input label="Custom duration (days)" value={job.custom_payment_days} error={jobErrors.custom_payment_days} onChange={v => setJob({ ...job, custom_payment_days: v.replace(/\D/g, '') })} />}
          {job.payment_type === 'Custom' && <Input label="Full Custom-period salary" value={job.custom_salary_amount} error={jobErrors.custom_salary_amount} onChange={v => setJob({ ...job, custom_salary_amount: v.replace(/[^\d.]/g, '') })} />}
          <Input label="Duty Hours" value={job.duty_hours} onChange={v => setJob({ ...job, duty_hours: v })} />
          <Sel label="Shift Type" value={job.shift_type} options={['Day', 'Night', 'Rotational']} onChange={v => setJob({ ...job, shift_type: v })} />
          <Input label="Start Date" type="date" value={job.start_date} error={jobErrors.start_date} onChange={v => setJob({ ...job, start_date: v })} />
          <Input label="End Date" type="date" value={job.end_date} error={jobErrors.end_date} onChange={v => setJob({ ...job, end_date: v })} />
          <Sel label="Status" value={job.status} options={['draft', 'active']} onChange={v => setJob({ ...job, status: v })} />
          <Input label="Required Skills" value={job.required_skills} onChange={v => setJob({ ...job, required_skills: v })} />
          <Input label="Languages" value={job.language_requirements} onChange={v => setJob({ ...job, language_requirements: v })} />
        </div>
        {job.payment_type !== 'Custom' && <div className="mt-5">
          <SalaryStructurePanel value={salaryStructure} onChange={setSalaryStructure} paymentFrequency={salaryPaymentFrequency(job.payment_type)} policyContext={{ state: sites.find(site => site.id === job.site_id)?.state, effective_date: job.start_date || undefined, establishment_type: company.business_type || undefined, employee_category: job.guard_type || undefined }} />
          <MinimumWagePanel scope="employer" state={sites.find(site => site.id === job.site_id)?.state ?? company.state} district={sites.find(site => site.id === job.site_id)?.city ?? company.city} jobRole={job.guard_type} employmentCategory={job.category} effectiveDate={job.start_date} paymentType={job.payment_type} salaryStructure={salaryStructure} />
          {jobErrors.salary_structure && <p className="mt-2 text-sm text-red-600">{jobErrors.salary_structure}</p>}
        </div>}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mt-4">
          {([['Police Verification Required', 'police_verification_required'], ['Uniform Required', 'uniform_required'], ['Food Facility', 'food_facility'], ['Accommodation Facility', 'accommodation_facility']] as const).map(([label, key]) => (
            <label key={key} className="flex items-center gap-2 text-sm text-gray-700 rounded-xl bg-gray-50 px-3 py-3">
              <input type="checkbox" checked={Boolean(job[key as keyof typeof job])} onChange={e => setJob({ ...job, [key]: e.target.checked })} />
              {label}
            </label>
          ))}
        </div>
        <label className="block mt-4">
          <span className="form-label">Job Description</span>
          <textarea value={job.description} onChange={e => setJob({ ...job, description: e.target.value })} className="form-input min-h-24" />
        </label>
        <label className="block mt-4">
          <span className="form-label">Special Instructions</span>
          <textarea value={job.special_instructions} onChange={e => setJob({ ...job, special_instructions: e.target.value })} className="form-input min-h-20" />
        </label>
        <button disabled={saving} onClick={saveJob} className="mt-5 px-5 py-3 rounded-xl text-sm font-semibold text-white" style={{ background: '#0f1e3c' }}>{saving ? 'Saving...' : 'Save Job'}</button>
      </Card>
    </div>
  );
}

// ── Manage jobs ───────────────────────────────────────────────────────────────

function JobsPage({ employer: _employer, company, onChanged, onCreate, initialEditJobId, onEditOpened }: { employer: EmployerInfo; company: any; onChanged: () => void; onCreate: () => void; initialEditJobId?: string | null; onEditOpened?: () => void }) {
  const [jobs, setJobs]           = useState<any[]>([]);
  const [sites, setSites]         = useState<any[]>([]);
  const [associateTypes, setAssociateTypes] = useState<AssociateTypeOption[]>([]);
  const [search, setSearch]       = useState('');
  const [editingJob, setEditingJob] = useState<any | null>(null);
  const [viewingJob, setViewingJob] = useState<any | null>(null);
  const [editForm, setEditForm]   = useState<Record<string, any>>({});
  const [editSalaryStructure, setEditSalaryStructure] = useState<SalaryStructureDraft | null>(null);
  const [saving, setSaving]       = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [jobsError, setJobsError] = useState('');
  const [jobNotice, setJobNotice] = useState('');
  const [editErrors, setEditErrors] = useState<ValidationErrors>({});
  const [editError, setEditError] = useState('');

  const reload = () => {
    setJobsError('');
    return listEmployerJobs(company.id)
      .then(setJobs)
      .catch(err => setJobsError(getErrorMessage(err, 'Unable to load jobs. Please try again.')))
      .finally(() => setLoadingJobs(false));
  };

  useEffect(() => {
    reload();
    listCompanySites(company.id).then(data => setSites((data ?? []).filter((s: any) => s.status === 'active'))).catch(console.error);
    listActiveAssociateTypes().then(setAssociateTypes).catch(() => setAssociateTypes([]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company.id]);

  useEffect(() => {
    if (!initialEditJobId || jobs.length === 0) return;
    const job = jobs.find((row: any) => row.id === initialEditJobId);
    if (!job) return;
    openEdit(job);
    onEditOpened?.();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEditJobId, jobs]);

  const associateTypeLabel = (code: string | null | undefined) =>
    associateTypes.find(type => type.code === code)?.name ?? code ?? '--';

  const openEdit = (job: any) => {
    setEditingJob(job);
    setEditSalaryStructure(salaryDraftFromRecord(job.salary_structure));
    setEditErrors({});
    setEditError('');
    setEditForm({
      title:               job.title ?? '',
      site_id:             job.site_id ?? '',
      guards_required:     String(job.guards_required ?? 1),
      payment_type:        job.payment_type ?? 'Monthly',
      custom_payment_days: job.custom_payment_days != null ? String(job.custom_payment_days) : '',
      custom_salary_amount: job.payment_type === 'Custom' && job.salary_amount != null ? String(job.salary_amount) : '',
      status:              job.status === 'draft' ? 'draft' : 'active',
      shift_type:          job.shift_type ?? 'Day',
      duty_hours:          job.duty_hours ?? '8 hours',
      start_date:          job.start_date ?? '',
      end_date:            job.end_date ?? '',
      experience_required: job.experience_required ?? '',
      guard_type:          job.guard_type ?? associateTypes[0]?.code ?? '',
      description:         job.description ?? '',
      required_skills:     Array.isArray(job.required_skills) ? job.required_skills.join(', ') : (job.required_skills ?? ''),
    });
  };

  const saveEdit = async () => {
    if (!editingJob) return;
    const validationErrors = validateJobForm(editForm);
    if (editForm.payment_type === 'Custom') {
      if (!editForm.start_date) validationErrors.start_date = 'Custom-duration jobs require a commencement date.';
      if (!(Number(editForm.custom_payment_days) >= 1 && Number(editForm.custom_payment_days) <= 366)) validationErrors.custom_payment_days = 'Enter 1 to 366 days.';
      if (!(Number(editForm.custom_salary_amount) > 0)) validationErrors.custom_salary_amount = 'Enter the full Custom-period salary amount.';
    } else if (editSalaryStructure) {
      const salaryError = validateSalaryDraft(editSalaryStructure, salaryPaymentFrequency(editForm.payment_type));
      if (salaryError) validationErrors.salary_structure = salaryError;
      if (!['Monthly', 'Weekly', 'Daily'].includes(editForm.payment_type)) validationErrors.payment_type = 'Salary structures require Monthly, Weekly or Daily payment type.';
    }
    setEditErrors(validationErrors);
    setEditError('');
    if (Object.keys(validationErrors).length > 0) {
      setEditError('Please correct the highlighted fields.');
      return;
    }
    setSaving(true);
    try {
      await updateJobPost(editingJob.id, {
        title:               editForm.title,
        site_id:             editForm.site_id,
        guards_required:     Number(editForm.guards_required),
        ...(editForm.payment_type === 'Custom' ? { salary_amount: Number(editForm.custom_salary_amount), custom_payment_days: Number(editForm.custom_payment_days) } : { ...(editSalaryStructure ? { salary_structure: editSalaryStructure } : {}), custom_payment_days: null }),
        payment_type:        editForm.payment_type,
        shift_type:          editForm.shift_type,
        duty_hours:          editForm.duty_hours,
        start_date:          editForm.start_date || null,
        end_date:            editForm.end_date || null,
        experience_required: editForm.experience_required,
        guard_type:          editForm.guard_type,
        description:         editForm.description,
        required_skills:     editForm.required_skills.split(',').map((s: string) => s.trim()).filter(Boolean),
        status:              editForm.status,
      });
      setEditingJob(null);
      reload();
      onChanged();
      setJobNotice('Job updated successfully.');
      window.alert('Job updated successfully.');
    } catch (err) {
      const validationErrors = getValidationErrors(err);
      setEditErrors(validationErrors);
      setEditError(getErrorMessage(err, 'Failed to save.'));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async (jobId: string) => {
    setDeletingId(jobId);
    try {
      const result = await deleteJobPost(jobId);
      setConfirmDeleteId(null);
      reload();
      onChanged();
      setJobNotice(result.message || (result.archived ? 'Job archived successfully.' : 'Job deleted successfully.'));
      window.alert(result.message || (result.archived ? 'Job archived successfully.' : 'Job deleted successfully.'));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete.');
    } finally {
      setDeletingId(null);
    }
  };

  const filtered = jobs.filter(j =>
    j.title?.toLowerCase().includes(search.toLowerCase()) ||
    j.company_sites?.site_name?.toLowerCase().includes(search.toLowerCase())
  );

  const ef = editForm;
  const set = (k: string) => (v: string) => setEditForm(p => ({ ...p, [k]: v }));

  return (
    <div className="p-4 md:p-6 space-y-4">
      <Toolbar
        title="Manage Jobs"
        count={jobs.length}
        search={search}
        setSearch={setSearch}
        action={(
          <button
            type="button"
            onClick={onCreate}
            className="inline-flex w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-90"
            style={{ background: '#0f1e3c' }}
          >
            <Plus size={17} />
            Create Job
          </button>
        )}
      />
      {jobsError && (
        <div className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 sm:flex-row sm:items-center sm:justify-between">
          <span>{jobsError}</span>
          <button type="button" onClick={() => { setLoadingJobs(true); void reload(); }} className="font-semibold text-red-800">Try again</button>
        </div>
      )}
      {jobNotice && <SuccessBanner message={jobNotice} onClose={() => setJobNotice('')} />}
      <Card className="p-5">
        {loadingJobs && <LoadingState />}
        {!loadingJobs && !jobsError && (
          <>
        <DataTable headers={['Job', 'Site', 'Type', 'Openings', 'Pay', 'Shift', 'Status', 'Actions']}>
          {filtered.map((job: any) => (
            <tr key={job.id} className="border-b border-gray-50">
              <Td><b>{job.title}</b></Td>
              <Td>
                {job.company_sites?.site_name}
                <div className="text-xs text-gray-400">{job.company_sites?.city}</div>
              </Td>
              <Td>{associateTypeLabel(job.guard_type)}</Td>
              <Td>{job.guards_required}</Td>
              <Td>
                {job.salary_amount} 🪙
                <div className="text-xs text-gray-400">Gross / {job.payment_type === 'Daily' ? 'Day' : job.payment_type === 'Weekly' ? 'Week' : job.payment_type}</div>
                {job.salary_structure && <div className="text-xs text-gray-400">Net {job.salary_structure.net_monthly} 🪙 / {job.payment_type === 'Daily' ? 'day' : job.payment_type === 'Weekly' ? 'week' : 'month'}{job.payment_type === 'Monthly' ? ` · CTC ${job.salary_structure.annual_ctc} 🪙/yr` : ''}</div>}
              </Td>
              <Td>{job.shift_type}</Td>
              <Td>{statusBadge(job.status)}</Td>
              <Td>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => setViewingJob(job)}
                    className="table-action"
                  >
                    View
                  </button>
                  <button
                    onClick={() => openEdit(job)}
                    className="table-action tone-blue"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => setConfirmDeleteId(job.id)}
                    className="table-action"
                    style={{ color: '#7c2d12', borderColor: '#fca5a5' }}
                  >
                    Delete
                  </button>
                </div>
              </Td>
            </tr>
          ))}
        </DataTable>
        {filtered.length === 0 && <EmptyState text="No jobs found" />}
          </>
        )}
      </Card>

      {viewingJob && (
        <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center" style={{ background: 'rgba(0,0,0,0.4)' }} onClick={() => setViewingJob(null)}>
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl md:max-w-4xl md:rounded-2xl" onClick={event => event.stopPropagation()}>
            <div className="mb-5 flex items-start justify-between gap-4">
              <div><h3 className="text-xl font-bold text-gray-900">{viewingJob.title}</h3><p className="text-sm text-gray-500">{viewingJob.company_sites?.site_name} · {associateTypeLabel(viewingJob.guard_type)}</p></div>
              <button type="button" onClick={() => setViewingJob(null)} className="rounded-lg border p-2" aria-label="Close job details"><X size={18} /></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl bg-gray-50 p-3"><p className="text-xs text-gray-500">Openings</p><p className="font-bold">{viewingJob.guards_required}</p></div>
              <div className="rounded-xl bg-gray-50 p-3"><p className="text-xs text-gray-500">Shift</p><p className="font-bold">{viewingJob.shift_type}</p></div>
              <div className="rounded-xl bg-gray-50 p-3"><p className="text-xs text-gray-500">Duty hours</p><p className="font-bold">{viewingJob.duty_hours}</p></div>
              <div className="rounded-xl bg-gray-50 p-3"><p className="text-xs text-gray-500">Status</p><div className="mt-1">{statusBadge(viewingJob.status)}</div></div>
            </div>
            {viewingJob.salary_structure ? <>
              <h4 className="mb-3 mt-6 font-bold text-gray-900">Salary Structure</h4>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {[
                  [`Gross ${viewingJob.payment_type}`, viewingJob.salary_structure.gross_monthly],
                  [`${viewingJob.payment_type} Deductions`, viewingJob.salary_structure.deductions_monthly],
                  [`Estimated Net ${viewingJob.payment_type}`, viewingJob.salary_structure.net_monthly],
                  [`${viewingJob.payment_type} Employer Cost`, viewingJob.salary_structure.employer_cost_monthly],
                  ...(viewingJob.payment_type === 'Monthly' ? [['Annual CTC', viewingJob.salary_structure.annual_ctc]] : []),
                ].map(([label, value]) => <div key={label} className="rounded-xl bg-slate-900 p-3 text-white"><p className="text-xs text-slate-300">{label}</p><p className="mt-1 font-bold">{value} 🪙</p></div>)}
              </div>
              <div className="mt-4 overflow-x-auto"><table className="min-w-full text-sm"><thead><tr className="border-b text-left text-gray-500"><th className="p-2">Component</th><th className="p-2">Category</th><th className="p-2">Calculation</th><th className="p-2 text-right">{viewingJob.payment_type}</th></tr></thead><tbody>{viewingJob.salary_structure.components.filter((row: any) => row.enabled).map((row: any) => <tr key={row.id ?? row.code} className="border-b"><td className="p-2 font-medium">{row.name}</td><td className="p-2 capitalize">{String(row.category).replace('_', ' ')}</td><td className="p-2">{row.calculation_type === 'percentage' ? `${row.percentage}% of ${String(row.percentage_basis).replaceAll('_', ' ')}` : 'Fixed'}</td><td className="p-2 text-right">{row.monthly_amount} 🪙</td></tr>)}</tbody></table></div>
            </> : <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Historical salary record: gross {viewingJob.salary_amount} 🪙. No component breakdown is stored for this job.</div>}
            {!!viewingJob.salary_revisions?.length && <div className="mt-6"><h4 className="mb-2 font-bold text-gray-900">Salary Revision History</h4><p className="mb-3 text-xs text-gray-500">Effective-dated snapshots remain fixed for historical employment records.</p><div className="overflow-x-auto"><table className="min-w-full text-sm"><thead><tr className="border-b text-left text-gray-500"><th className="p-2">Version</th><th className="p-2">Effective period</th><th className="p-2 text-right">Gross</th><th className="p-2 text-right">Net</th><th className="p-2 text-right">Employer cost</th><th className="p-2">Reason</th></tr></thead><tbody>{viewingJob.salary_revisions.map((revision: any) => <tr key={revision.id} className="border-b"><td className="p-2 font-semibold">v{revision.version}</td><td className="p-2">{String(revision.effective_from).slice(0, 10)} to {revision.effective_until ? String(revision.effective_until).slice(0, 10) : 'Current'}</td><td className="p-2 text-right">{revision.gross_amount} 🪙</td><td className="p-2 text-right">{revision.net_amount} 🪙</td><td className="p-2 text-right">{revision.employer_cost} 🪙</td><td className="p-2">{revision.change_reason || '--'}</td></tr>)}</tbody></table></div></div>}
            {viewingJob.minimum_wage_snapshots?.[0] && <div className={`mt-5 rounded-xl border p-4 text-sm ${viewingJob.minimum_wage_snapshots[0].compliance_status === 'COMPLIANT' ? 'border-green-200 bg-green-50 text-green-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}><h4 className="font-bold">Minimum Wage</h4><p className="mt-1">{String(viewingJob.minimum_wage_snapshots[0].compliance_status).replaceAll('_',' ')} · {String(viewingJob.minimum_wage_snapshots[0].resolution_status).replaceAll('_',' ')}{viewingJob.minimum_wage_snapshots[0].applied_wage_floor ? ` · Required ${viewingJob.minimum_wage_snapshots[0].applied_wage_floor} 🪙` : ''}{viewingJob.minimum_wage_snapshots[0].shortfall && Number(viewingJob.minimum_wage_snapshots[0].shortfall) > 0 ? ` · Shortfall ${viewingJob.minimum_wage_snapshots[0].shortfall} 🪙` : ''}</p></div>}
            {viewingJob.description && <div className="mt-5"><h4 className="font-bold text-gray-900">Description</h4><p className="mt-1 whitespace-pre-wrap text-sm text-gray-600">{viewingJob.description}</p></div>}
          </div>
        </div>
      )}

      {/* ── Delete confirmation overlay ── */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.4)' }}
          onClick={() => setConfirmDeleteId(null)}>
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm mx-4 shadow-2xl"
            onClick={e => e.stopPropagation()}>
            <h3 className="font-bold text-gray-900 text-lg mb-2">Delete this job?</h3>
            <p className="text-sm text-gray-500 mb-5">This action cannot be undone. All associated applications will also be removed.</p>
            <div className="flex gap-3">
              <button onClick={() => setConfirmDeleteId(null)}
                className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50">
                Cancel
              </button>
              <button
                onClick={() => confirmDelete(confirmDeleteId)}
                disabled={deletingId === confirmDeleteId}
                className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white"
                style={{ background: '#7c2d12' }}
              >
                {deletingId === confirmDeleteId ? 'Deleting…' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Edit job drawer ── */}
      {editingJob && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center"
          style={{ background: 'rgba(0,0,0,0.4)' }}
          onClick={() => setEditingJob(null)}>
          <div
            className="bg-white w-full md:max-w-5xl rounded-t-3xl md:rounded-2xl overflow-y-auto shadow-2xl"
            style={{ maxHeight: '90vh' }}
            onClick={e => e.stopPropagation()}
          >
            {/* Handle */}
            <div className="flex justify-center pt-3 pb-1 md:hidden">
              <div className="w-10 h-1 rounded-full bg-gray-200" />
            </div>
            <div className="px-6 pt-4 pb-6">
              <h3 className="font-bold text-gray-900 text-lg mb-4">Edit Job</h3>
              {editError && <ValidationBanner message={editError} />}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input label="Job Title"       value={ef.title}               error={editErrors.title} onChange={set('title')} />
                <Sel   label="Site"            value={ef.site_id}             error={editErrors.site_id} options={sites.map(s => s.id)} labels={Object.fromEntries(sites.map(s => [s.id, s.site_name]))} onChange={set('site_id')} />
                <Input label="Associates Required" value={ef.guards_required} error={editErrors.guards_required} onChange={v => set('guards_required')(v.replace(/\D/g, ''))} />
                <Sel   label="Associate Type"  value={ef.guard_type}          error={editErrors.guard_type} options={associateTypes.map(type => type.code)} labels={Object.fromEntries(associateTypes.map(type => [type.code, type.name]))} onChange={set('guard_type')} />
                <Sel   label="Payment Type"    value={ef.payment_type}        error={editErrors.payment_type} options={['Monthly','Weekly','Daily','Custom']} labels={{Monthly:'Monthly',Weekly:'Weekly',Daily:'Daily',Custom:'Custom duration'}} onChange={set('payment_type')} />
                {ef.payment_type === 'Custom' && <Input label="Custom duration (days)" value={ef.custom_payment_days} error={editErrors.custom_payment_days} onChange={set('custom_payment_days')} />}
                {ef.payment_type === 'Custom' && <Input label="Full Custom-period salary" value={ef.custom_salary_amount} error={editErrors.custom_salary_amount} onChange={set('custom_salary_amount')} />}
                <Sel   label="Job Status"      value={ef.status}              error={editErrors.status} options={['draft','active']} labels={{draft:'Draft',active:'Active'}} onChange={set('status')} />
                <Sel   label="Shift"           value={ef.shift_type}          options={['Day','Night','Rotating']} labels={{Day:'Day',Night:'Night',Rotating:'Rotating'}} onChange={set('shift_type')} />
                <Input label="Duty Hours"      value={ef.duty_hours}          onChange={set('duty_hours')} />
                <Input label="Start Date"      value={ef.start_date}          error={editErrors.start_date} onChange={set('start_date')} />
                <Input label="End Date"        value={ef.end_date}            error={editErrors.end_date} onChange={set('end_date')} />
                <Input label="Experience"      value={ef.experience_required} onChange={set('experience_required')} />
                <Input label="Skills (comma-separated)" value={ef.required_skills} onChange={set('required_skills')} />
              </div>
              {ef.payment_type !== 'Custom' && <div className="mt-5">
                <SalaryStructurePanel value={editSalaryStructure} legacySalary={editingJob.salary_amount} paymentFrequency={salaryPaymentFrequency(ef.payment_type)} onChange={value => { if (!editSalaryStructure && !['Monthly', 'Weekly', 'Daily'].includes(ef.payment_type)) setEditForm(current => ({ ...current, payment_type: 'Monthly' })); setEditSalaryStructure(value); }} policyContext={{ state: sites.find(site => site.id === ef.site_id)?.state, effective_date: ef.start_date || undefined, establishment_type: company.business_type || undefined, employee_category: ef.guard_type || undefined }} />
                <MinimumWagePanel scope="employer" state={sites.find(site => site.id === ef.site_id)?.state ?? company.state} district={sites.find(site => site.id === ef.site_id)?.city ?? company.city} jobRole={ef.guard_type} employmentCategory={editingJob.category} effectiveDate={ef.start_date} paymentType={ef.payment_type} salaryStructure={editSalaryStructure} />
                {editErrors.salary_structure && <p className="mt-2 text-sm text-red-600">{editErrors.salary_structure}</p>}
              </div>}
              <div className="mt-3">
                <label className="block text-xs font-semibold text-gray-500 mb-1">Description</label>
                <textarea
                  value={ef.description}
                  onChange={e => set('description')(e.target.value)}
                  rows={3}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm outline-none focus:border-gray-400 resize-none"
                />
              </div>
              <div className="flex gap-3 mt-5">
                <button onClick={() => setEditingJob(null)}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50">
                  Cancel
                </button>
                <button
                  onClick={saveEdit}
                  disabled={saving}
                  className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white"
                  style={{ background: saving ? '#94a3b8' : '#0f1e3c' }}
                >
                  {saving ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Applicants ────────────────────────────────────────────────────────────────

function profileValue(value: unknown, fallback = '--') {
  if (value == null) return fallback;
  const text = String(value).trim();
  return text || fallback;
}

function profileList(value: unknown) {
  if (Array.isArray(value)) return value.filter(Boolean).join(', ') || '--';
  return profileValue(value);
}

function profileDate(value: unknown) {
  if (!value) return '--';
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? '--' : date.toLocaleDateString('en-IN');
}

function companyInterviewAddress(company: any) {
  return profileValue(company?.registered_address || company?.billing_address, 'company address');
}

function companyGoogleMapsLink(company: any) {
  const address = companyInterviewAddress(company);
  const query = [company?.company_name, address].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function interviewMessageSample(company: any) {
  return `Interview scheduled at ${company?.company_name ?? 'our company'} office.
Address: ${companyInterviewAddress(company)}
Google Maps: ${companyGoogleMapsLink(company)}
Please visit on the scheduled date and carry your ID proof and relevant documents.`;
}

function ApplicantDetailItem({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl bg-gray-50 p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">{label}</p>
      <div className="min-w-0 text-right text-sm font-medium text-gray-800 break-words">{value}</div>
    </div>
  );
}

function associateVerificationBadge(profile: any) {
  const status = String(profile?.verification_status ?? '').trim().toLowerCase();
  const verified = status === 'verified';
  const label = verified ? 'Verified' : 'Not verified';
  const bg = verified ? '#dcfce7' : '#fee2e2';
  const color = verified ? '#166534' : '#991b1b';

  return (
    <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: bg, color }}>
      {label}
    </span>
  );
}

function ApplicantsPage({ employer: _employer, company, onChanged, onReinitiateJob }: { employer: EmployerInfo; company: any; onChanged: () => void; onReinitiateJob: (jobId: string) => void }) {
  const [jobs, setJobs] = useState<any[]>([]);
  const [jobSearch, setJobSearch] = useState('');
  const [selectedJob, setSelectedJob] = useState<any | null>(null);
  const [apps, setApps] = useState<any[]>([]);
  const [appsLoading, setAppsLoading] = useState(false);
  const [appsError, setAppsError] = useState<string | null>(null);
  const appsRequest = useRef(0);
  const loadApplicants = async (jobId: string, initialLoad = false) => {
    const request = ++appsRequest.current;
    if (initialLoad) setAppsLoading(true);
    setAppsError(null);
    try {
      const data = await listEmployerApplications(company.id, jobId);
      if (request === appsRequest.current) setApps(data ?? []);
    } catch (error) {
      if (request === appsRequest.current) {
        setAppsError(getErrorMessage(error, 'Unable to load associates for this job.'));
      }
    } finally {
      if (request === appsRequest.current) setAppsLoading(false);
    }
  };
  const [filter, setFilter] = useState<'all' | 'shortlisted' | 'scheduled' | 'selected'>('all');
  const [detailsApp, setDetailsApp] = useState<any | null>(null);
  const [revealedApplicantContact, setRevealedApplicantContact] = useState<DiscoveryContactResponse | null>(null);
  const [contactLoading, setContactLoading] = useState(false);
  const [contactError, setContactError] = useState('');
  useEffect(() => { setRevealedApplicantContact(null); setContactError(''); }, [detailsApp?.id]);
  const revealApplicantContact = async () => {
    if (!detailsApp?.guard_user_id) return;
    setContactLoading(true);
    setContactError('');
    try {
      setRevealedApplicantContact(await getAssociateContact(detailsApp.guard_user_id, company.id));
    } catch (cause) {
      setContactError(getErrorMessage(cause, 'Unable to reveal Associate contact number.'));
    } finally {
      setContactLoading(false);
    }
  };
  const [interviewApp, setInterviewApp] = useState<any | null>(null);
  const [interviewRemarks, setInterviewRemarks] = useState('');
  const [interviewScheduledAt, setInterviewScheduledAt] = useState('');
  const [savingInterview, setSavingInterview] = useState(false);
  const [decisionApp, setDecisionApp] = useState<{ app: any; action: 'leave_accept' | 'leave_reject' | 'release' } | null>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const [decisionFiles, setDecisionFiles] = useState<File[]>([]);
  useEffect(() => { setDecisionFiles([]); }, [decisionApp]);
  const [savingDecision, setSavingDecision] = useState(false);

  useEffect(() => {
    listEmployerJobs(company.id).then(data => setJobs(data ?? [])).catch(console.error);
  }, [company.id]);

  useEffect(() => {
    setApps([]);
    setAppsError(null);
    if (selectedJob) void loadApplicants(selectedJob.id, true);
    else setAppsLoading(false);
    return () => { appsRequest.current += 1; };
  }, [company.id, selectedJob?.id]);

  const [decisionFeedback, setDecisionFeedback] = useState<string | null>(null);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const manualRefreshBusy = useRef(false);
  const manualRefresh = async () => {
    if (manualRefreshBusy.current) return;
    manualRefreshBusy.current = true;
    setManualRefreshing(true);
    try {
      const [nextJobs] = await Promise.all([
        listEmployerJobs(company.id),
        selectedJob ? loadApplicants(selectedJob.id) : Promise.resolve(),
      ]);
      setJobs(nextJobs ?? []);
    } catch (error) {
      setAppsError(getErrorMessage(error, 'Unable to refresh jobs.'));
    } finally {
      manualRefreshBusy.current = false;
      setManualRefreshing(false);
    }
  };
  const refreshButton = <button type="button" onClick={() => void manualRefresh()} disabled={manualRefreshing || appsLoading} aria-label="Refresh jobs and associates" title="Refresh" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-50"><RefreshCw size={17} className={manualRefreshing ? 'animate-spin' : ''} /></button>;

  const updateStatus = async (appId: string, status: string) => {
    await updateApplicationStatus(appId, status);
    if (selectedJob) await loadApplicants(selectedJob.id);
    setDecisionFeedback(status === 'hired' ? 'Hiring proposal sent. Awaiting the associate’s Yes or No decision.' : 'Application updated.');
  };

  const refresh = () => {
    if (selectedJob) void loadApplicants(selectedJob.id);
  };

  const markAadhaar = async (app: any, status: 'verified' | 'rejected') => {
    await declareAssociateAadhaar(app.guard_user_id, status);
    refresh();
    onChanged();
  };

  const sendOffer = async (app: any) => {
    await createJobOffer({
      application_id: app.id,
      job_id: app.job_id,
      guard_user_id: app.guard_user_id,
      company_id: company.id,
      site_id: app.site_id,
      offered_salary: app.job_posts?.salary_amount ?? 0,
      duty_hours: app.job_posts?.duty_hours ?? '8 hours',
      shift_type: app.job_posts?.shift_type ?? 'Day',
      start_date: app.job_posts?.start_date ?? null,
      terms_summary: `Offer for ${app.job_posts?.title} at ${company.company_name}`,
      status: 'sent',
    });
    await updateStatus(app.id, 'offer_sent');
  };

  const scheduleInterview = async () => {
    if (!interviewApp || !interviewRemarks.trim()) return;
    setSavingInterview(true);
    try {
      await scheduleApplicationInterview(interviewApp.id, interviewRemarks.trim(), new Date(interviewScheduledAt).toISOString());
      setInterviewApp(null);
      setInterviewRemarks('');
      setInterviewScheduledAt('');
      refresh();
      onChanged();
    } finally {
      setSavingInterview(false);
    }
  };

  const submitDecision = async () => {
    if (!decisionApp || !decisionReason.trim()) return;
    setSavingDecision(true);
    try {
      let result: any;
      if (decisionApp.action === 'release') {
        result = await releaseHiredAssociate(decisionApp.app.id, decisionReason.trim(), decisionFiles);
      } else {
        result = await decideLeaveRequest(
          decisionApp.app.id,
          decisionApp.action === 'leave_accept' ? 'accepted' : 'rejected',
          decisionReason.trim(),
        );
      }
      const shouldAsk = decisionApp.action === 'release' || decisionApp.action === 'leave_accept';
      const jobId = result?.job_id ?? decisionApp.app.job_id;
      setDecisionApp(null);
      setDecisionReason('');
      setDecisionFiles([]);
      alert('Decision submitted successfully.');
      refresh();
      onChanged();
      if (shouldAsk && jobId && window.confirm('Do you want to reinitiate this job requirement?')) {
        onReinitiateJob(jobId);
      }
    } catch (err) {
      alert(getErrorMessage(err, 'Failed to update job release request.'));
    } finally {
      setSavingDecision(false);
    }
  };

  const visibleApps = filter === 'shortlisted'
    ? apps.filter((app: any) => app.status === 'shortlisted')
    : filter === 'scheduled'
      ? apps.filter((app: any) => app.status === 'scheduled')
    : filter === 'selected'
      ? apps.filter((app: any) => ['selected', 'offer_sent', 'accepted', 'joined', 'hired', 'leave_requested'].includes(app.status))
      : apps;
  return (
    <div className="p-6">
      {decisionFeedback && <div role="status" className="mb-3 rounded-xl bg-green-50 p-3 text-sm text-green-800">{decisionFeedback}</div>}
      <Card className="mb-4 p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><h2 className="text-xl font-bold text-gray-900">Hired / Current Associates</h2><p className="text-sm text-gray-500">Associates are grouped by assigned role or job designation. Expand a group to use its existing management actions.</p></div><div className="flex items-center gap-2"><input value={jobSearch} onChange={event => setJobSearch(event.target.value)} className="form-input py-2" placeholder="Search role or site" aria-label="Search role or designation groups" />{refreshButton}</div></div>
        {appsError && !selectedJob && <p role="alert" className="mb-3 text-sm text-red-700">{appsError}</p>}
        <div className="space-y-2">
          {jobs.filter(job => `${job.guard_type ?? ''} ${job.title ?? ''} ${job.company_sites?.site_name ?? ''}`.toLowerCase().includes(jobSearch.trim().toLowerCase())).map(job => {
            const expanded = selectedJob?.id === job.id;
            const count = Number(job._count?.applications ?? 0);
            return <button key={job.id} type="button" aria-expanded={expanded} onClick={() => { setFilter('all'); setSelectedJob(expanded ? null : job); }} className={`w-full rounded-2xl border p-4 text-left transition ${expanded ? 'border-blue-300 bg-blue-50/60' : 'border-gray-100 bg-white hover:border-blue-200'}`}><div className="flex items-center justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-bold text-gray-900">{job.guard_type ?? job.title}</p><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">{count} associate{count === 1 ? '' : 's'}</span></div><p className="mt-1 text-xs text-gray-500">{job.title}{job.company_sites?.site_name ? ` · ${job.company_sites.site_name}` : ''}</p></div><span className="text-xl font-semibold text-slate-500" aria-hidden="true">{expanded ? '−' : '+'}</span></div></button>;
          })}
          {jobs.length === 0 && <EmptyState text="No jobs posted yet" />}
        </div>
      </Card>
      {selectedJob && <Card className="p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><button onClick={() => setSelectedJob(null)} className="mb-2 flex items-center gap-1 text-xs font-semibold text-blue-700"><ArrowLeft size={13} /> All jobs</button><h2 className="text-xl font-bold text-gray-900">{selectedJob.title}</h2><p className="text-sm text-gray-500">Review current associates and application history for this job.</p></div>
          <div className="flex flex-wrap items-center gap-2">
            {refreshButton}
            {(['all', 'shortlisted', 'scheduled', 'selected'] as const).map(value => <button key={value} onClick={() => setFilter(value)} className="rounded-xl px-3 py-2 text-xs font-semibold capitalize" style={{ background: filter === value ? '#0f1e3c' : '#f1f5f9', color: filter === value ? 'white' : '#64748b' }}>{value === 'all' ? 'All' : value === 'scheduled' ? 'Interview scheduled' : value}</button>)}
          </div>
        </div>
        {appsLoading && <p role="status" className="py-6 text-center text-sm text-gray-500">Loading associates...</p>}
        {appsError && <div role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700"><p>{appsError}</p><button onClick={() => void loadApplicants(selectedJob.id)} className="mt-2 font-semibold underline">Retry</button></div>}
        {!appsLoading && <DataTable headers={['Associate', 'Job', 'Experience', 'Verification', 'Status', 'Actions']}>
          {visibleApps.map((app: any) => {
            const alreadyHired = Boolean(app.associate_already_hired);
            const status = String(app.status ?? '').toLowerCase();
            return (
            <tr key={app.id} className="border-b border-gray-50">
              <Td>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <b className="break-words">{app.guard_profiles?.full_name ?? 'Associate'}</b>
                      {associateVerificationBadge(app.guard_profiles)}
                      {alreadyHired && statusBadge('Already hired')}
                    </div>
                    <div className="text-xs text-gray-400">{app.guard_profiles?.city ?? 'Location not set'}</div>
                  </div>
                  <button onClick={() => setDetailsApp(app)} className="table-action tone-blue shrink-0">View details</button>
                </div>
              </Td>
              <Td>{app.job_posts?.title}</Td>
              <Td>{app.guard_profiles?.skills?.join(', ') ?? '--'}</Td>
              <Td>
                <div className="mb-1">{associateVerificationBadge(app.guard_profiles)}</div>
                <div className="text-xs">Profile: {app.guard_profiles?.verification_status ?? '--'}</div>
                <div className="text-xs">Aadhaar: {app.guard_profiles?.aadhaar_status ?? '--'}</div>
                <div className="text-xs">Police: {app.guard_profiles?.police_verification_status ?? '--'}</div>
              </Td>
              <Td>{alreadyHired ? statusBadge('Already hired') : statusBadge(app.status)}</Td>
              <Td>
                {status === 'leave_requested' ? (
                  <>
                    <button onClick={() => { setDecisionApp({ app, action: 'leave_accept' }); setDecisionReason(''); }} className="table-action tone-green">Accept leave</button>
                    <button onClick={() => { setDecisionApp({ app, action: 'leave_reject' }); setDecisionReason(''); }} className="table-action tone-red">Reject leave</button>
                  </>
                ) : status === 'hired' ? (
                  <button onClick={() => { setDecisionApp({ app, action: 'release' }); setDecisionReason(''); }} className="table-action tone-red">Release / Terminate</button>
                ) : alreadyHired ? (
                  <span className="text-xs font-semibold text-gray-500">Associate already hired</span>
                ) : (
                  <>
                <button onClick={() => updateStatus(app.id, 'shortlisted')} className="table-action tone-blue">Shortlist</button>
                <button onClick={() => updateStatus(app.id, 'rejected')} className="table-action tone-red">Reject</button>
                <button onClick={() => updateStatus(app.id, 'selected')} className="table-action tone-green">Select</button>
                {app.guard_profiles?.aadhaar_status !== 'verified' && (
                  <button onClick={() => markAadhaar(app, 'verified')} className="table-action tone-green" title="Manually declare Aadhaar verified">Aadhaar ✓</button>
                )}
                <button onClick={() => { setInterviewApp(app); setInterviewRemarks(interviewMessageSample(company)); setInterviewScheduledAt(''); }} className="table-action">Schedule interview</button>
                <button onClick={() => updateStatus(app.id, 'hired')} className="table-action tone-green">Send hiring proposal</button>
                <button onClick={() => updateStatus(app.id, 'not_hired')} className="table-action tone-red">Not hired</button>
                <button onClick={() => sendOffer(app)} className="table-action">Offer</button>
                  </>
                )}
              </Td>
            </tr>
            );
          })}
        </DataTable>}
        {!appsLoading && !appsError && visibleApps.length === 0 && <EmptyState text="No applicants in this view" />}
      </Card>}
      <AnimatePresence>
        {detailsApp && <motion.div className="fixed inset-0 z-[80] grid place-items-center bg-black/40 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDetailsApp(null)}><motion.div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl" initial={{ scale: .96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} onClick={event => event.stopPropagation()}><div className="mb-4 flex items-start justify-between gap-3"><div><h3 className="text-lg font-bold text-gray-900">{detailsApp.guard_profiles?.full_name ?? 'Associate Partner'}</h3><p className="text-xs text-gray-500">{detailsApp.guard_profiles?.employee_id ? `${detailsApp.guard_profiles.employee_id} · ` : ''}{detailsApp.job_posts?.title ?? selectedJob.title} application details</p></div><button onClick={() => setDetailsApp(null)} className="grid h-9 w-9 place-items-center rounded-full bg-gray-100 text-gray-500"><X size={18} /></button></div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><ApplicantDetailItem label="Mobile" value={revealedApplicantContact ? <div className="flex flex-wrap items-center gap-2"><span className="font-mono font-bold text-slate-900">{revealedApplicantContact.mobile}</span><a href={revealedApplicantContact.tel_url} className="rounded-lg bg-green-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-green-800">Call</a></div> : <div><button type="button" disabled={contactLoading} onClick={() => void revealApplicantContact()} className="text-sm font-bold text-blue-700 hover:underline disabled:opacity-50">{contactLoading ? 'Revealing…' : 'Reveal Phone Number'}</button>{contactError && <p className="mt-1 text-xs text-red-600">{contactError}</p>}</div>} /><ApplicantDetailItem label="City" value={profileValue(detailsApp.guard_profiles?.city)} /><ApplicantDetailItem label="State" value={profileValue(detailsApp.guard_profiles?.state)} /><ApplicantDetailItem label="Address" value={profileValue(detailsApp.guard_profiles?.address)} /><ApplicantDetailItem label="Pincode" value={profileValue(detailsApp.guard_profiles?.pincode)} /><ApplicantDetailItem label="Gender" value={profileValue(detailsApp.guard_profiles?.gender)} /><ApplicantDetailItem label="Date of birth" value={profileDate(detailsApp.guard_profiles?.dob)} /><ApplicantDetailItem label="Skills" value={profileList(detailsApp.guard_profiles?.skills)} /><ApplicantDetailItem label="Languages" value={profileList(detailsApp.guard_profiles?.languages)} /><ApplicantDetailItem label="Experience" value={profileValue(detailsApp.guard_profiles?.experience)} /><ApplicantDetailItem label="Qualification" value={profileValue(detailsApp.guard_profiles?.qualification)} /><ApplicantDetailItem label="Profile verification" value={statusBadge(detailsApp.guard_profiles?.verification_status ?? 'pending')} /><ApplicantDetailItem label="Aadhaar" value={statusBadge(detailsApp.guard_profiles?.aadhaar_status ?? 'pending')} /><ApplicantDetailItem label="Police verification" value={statusBadge(detailsApp.guard_profiles?.police_verification_status ?? 'pending')} /><ApplicantDetailItem label="Application status" value={statusBadge(detailsApp.status)} /><ApplicantDetailItem label="Applied on" value={profileDate(detailsApp.applied_at)} /><ApplicantDetailItem label="Notes" value={profileValue(detailsApp.notes)} /><ApplicantDetailItem label="Release documents" value={<ReleaseAttachments application={detailsApp} role="employer" />} /></div><div className="mt-5 flex justify-end"><button onClick={() => setDetailsApp(null)} className="rounded-xl bg-[#0f1e3c] px-4 py-2 text-sm font-semibold text-white">Close</button></div></motion.div></motion.div>}
        {interviewApp && <motion.div className="fixed inset-0 z-[80] grid place-items-center bg-black/40 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => !savingInterview && setInterviewApp(null)}><motion.div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl" initial={{ scale: .96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} onClick={event => event.stopPropagation()}><div className="flex items-center justify-between"><div><h3 className="font-bold text-gray-900">Schedule interview</h3><p className="text-xs text-gray-500">{interviewApp.guard_profiles?.full_name ?? 'Associate Partner'}</p></div><button onClick={() => setInterviewApp(null)}><X size={18} className="text-gray-400" /></button></div><label className="mt-4 block"><span className="form-label">Date and time</span><input type="datetime-local" value={interviewScheduledAt} onChange={event => setInterviewScheduledAt(event.target.value)} className="form-input mt-1" /></label><textarea value={interviewRemarks} onChange={event => setInterviewRemarks(event.target.value)} placeholder={interviewMessageSample(company)} rows={5} className="mt-4 w-full rounded-xl border border-gray-200 p-3 text-sm outline-none focus:border-blue-400" /><div className="mt-4 flex justify-end gap-2"><button onClick={() => setInterviewApp(null)} className="rounded-xl px-4 py-2 text-sm text-gray-600">Cancel</button><button onClick={() => void scheduleInterview()} disabled={savingInterview || !interviewRemarks.trim() || !interviewScheduledAt} className="rounded-xl bg-[#0f1e3c] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{savingInterview ? 'Saving...' : 'Schedule interview'}</button></div></motion.div></motion.div>}
        {decisionApp && <motion.div className="fixed inset-0 z-[90] grid place-items-center bg-black/40 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => !savingDecision && setDecisionApp(null)}><motion.div className="max-h-[90dvh] overflow-y-auto w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl" initial={{ scale: .96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} onClick={event => event.stopPropagation()}><div className="flex items-center justify-between"><div><h3 className="font-bold text-gray-900">{decisionApp.action === 'release' ? 'Release / terminate associate' : decisionApp.action === 'leave_accept' ? 'Accept leave request' : 'Reject leave request'}</h3><p className="text-xs text-gray-500">{decisionApp.app.guard_profiles?.full_name ?? 'Associate Partner'} · {decisionApp.app.job_posts?.title ?? selectedJob.title}</p></div><button disabled={savingDecision} onClick={() => setDecisionApp(null)}><X size={18} className="text-gray-400" /></button></div><textarea disabled={savingDecision} value={decisionReason} onChange={event => setDecisionReason(event.target.value)} placeholder="Enter reason" rows={5} className="mt-4 w-full rounded-xl border border-gray-200 p-3 text-sm outline-none focus:border-blue-400" />{decisionApp.action === 'release' && <div className="mt-3"><label className="block text-sm font-semibold text-gray-700">Supporting documents (optional)<input type="file" multiple accept="application/pdf,image/*" disabled={savingDecision} className="mt-2 block w-full text-sm" onChange={event => { const files = Array.from(event.target.files ?? []); if (files.length > 5 || files.some(file => file.size > 10 * 1024 * 1024)) { alert('Select up to 5 files, maximum 10 MB each.'); event.target.value = ''; setDecisionFiles([]); return; } setDecisionFiles(files); }} /></label><p className="mt-1 text-xs text-gray-500">PDF or image files · Up to 5 files · 10 MB each. Shared with the Associate.</p>{decisionFiles.map((file, index) => <div key={index} className="mt-1 flex items-center justify-between gap-2 text-xs"><span className="truncate">{file.name}</span><button type="button" disabled={savingDecision} onClick={() => setDecisionFiles(files => files.filter((_, i) => i !== index))} className="text-red-600">Remove</button></div>)}</div>}<div className="mt-4 flex justify-end gap-2"><button disabled={savingDecision} onClick={() => setDecisionApp(null)} className="rounded-xl px-4 py-2 text-sm text-gray-600">Cancel</button><button onClick={() => void submitDecision()} disabled={savingDecision || !decisionReason.trim()} className="rounded-xl bg-[#0f1e3c] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{savingDecision ? 'Submitting...' : 'Submit'}</button></div></motion.div></motion.div>}
      </AnimatePresence>
    </div>
  );
}

// ── Interviews ────────────────────────────────────────────────────────────────

function InterviewsPage({ employer: _employer, company, onChanged }: { employer: EmployerInfo; company: any; onChanged: () => void }) {
  const [requests, setRequests] = useState<InterviewRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actingRequest, setActingRequest] = useState<{ request: InterviewRequestRecord; mode: 'schedule' | 'complete' } | null>(null);
  const [scheduledAtInput, setScheduledAtInput] = useState('');
  const [feedbackInput, setFeedbackInput] = useState('');
  const [outcomeInput, setOutcomeInput] = useState<'selected' | 'not_selected' | 'on_hold' | 'completed'>('completed');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setRequests(await listInterviewRequests(company.id));
    } catch (cause) {
      setError(getErrorMessage(cause, 'Unable to load interview requests.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, [company.id]);

  const cancel = async (request: InterviewRequestRecord) => {
    if (!window.confirm(`Cancel this interview request for ${request.guard_profile?.full_name ?? 'Associate'}?`)) return;
    setError('');
    try {
      await updateInterviewRequest(request.id, { status: 'cancelled' });
      await load();
      onChanged();
    } catch (cause) {
      setError(getErrorMessage(cause, 'Unable to cancel interview request.'));
    }
  };

  const submitAction = async () => {
    if (!actingRequest) return;
    setSaving(true);
    setError('');
    try {
      if (actingRequest.mode === 'schedule') {
        if (!scheduledAtInput) return;
        await updateInterviewRequest(actingRequest.request.id, {
          status: 'scheduled',
          scheduled_at: new Date(scheduledAtInput).toISOString(),
        });
      } else {
        await updateInterviewRequest(actingRequest.request.id, {
          status: 'completed',
          feedback: feedbackInput.trim() || null,
          outcome: outcomeInput,
        });
      }
      setActingRequest(null);
      await load();
      onChanged();
    } catch (cause) {
      setError(getErrorMessage(cause, 'Unable to update interview request.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 space-y-4">
      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-gray-900">Call / Interview Requests</h2>
            <p className="text-xs text-gray-500">Manage scheduled interviews, outcomes, audit history, and authorized Associate contact.</p>
          </div>
          <button type="button" onClick={() => void load()} className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200">Refresh</button>
        </div>
        {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {loading ? (
          <p className="py-8 text-center text-sm text-gray-400">Loading interview requests…</p>
        ) : (
          <DataTable headers={['Associate', 'Job & Designation', 'Type & Schedule', 'Details & Audit', 'Status', 'Actions']}>
            {requests.map((r) => {
              const profile = r.guard_profile ?? r.guard_profiles;
              const job = r.job ?? r.job_posts;
              const status = String(r.status === 'requested' ? 'pending' : r.status).toLowerCase();
              const isActive = ['pending', 'accepted', 'scheduled'].includes(status);
              return (
                <tr key={r.id} className="border-b border-gray-50 align-top">
                  <Td>
                    <div className="flex items-start gap-2.5">
                      <div className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-slate-900 text-xs font-bold text-white">
                        {profile?.avatar_url ? <img src={profile.avatar_url} alt={profile.full_name ?? 'Associate'} className="h-full w-full object-cover" /> : (profile?.full_name?.[0] ?? 'A')}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-gray-900">{profile?.full_name ?? 'Associate'}</p>
                        {profile?.employee_id && <p className="font-mono text-[11px] font-semibold text-blue-700">{profile.employee_id}</p>}
                        {profile?.mobile && isActive && (
                          <a href={`tel:${profile.mobile.replace(/[^+\d]/g, '')}`} className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-green-700 hover:underline">
                            {profile.mobile}
                          </a>
                        )}
                      </div>
                    </div>
                  </Td>
                  <Td>
                    <p className="font-medium text-gray-900">{job?.title ?? 'General interview'}</p>
                    <p className="text-xs text-gray-500">{job?.guard_type ?? profile?.designation ?? 'Associate'}</p>
                  </Td>
                  <Td>
                    <p className="font-medium text-gray-800">{r.request_type}</p>
                    <p className="text-[11px] text-gray-400">Requested: {new Date(r.created_at).toLocaleDateString('en-IN')}</p>
                    {r.scheduled_at && <p className="mt-0.5 text-xs font-semibold text-blue-700">Scheduled: {new Date(r.scheduled_at).toLocaleString('en-IN')}</p>}
                    {!r.scheduled_at && (r.preferred_date || r.preferred_time) && (
                      <p className="mt-0.5 text-xs text-gray-500">Preferred: {r.preferred_date ? new Date(r.preferred_date).toLocaleDateString('en-IN') : ''} {r.preferred_time ?? ''}</p>
                    )}
                  </Td>
                  <Td>
                    {r.message && <p className="max-w-xs text-xs text-gray-600">{r.message}</p>}
                    {r.outcome && <p className="mt-1 text-xs font-semibold text-slate-800">Outcome: {String(r.outcome).split('_').join(' ')}{r.feedback ? ` — ${r.feedback}` : ''}</p>}
                    {!!r.audit_events?.length && (
                      <details className="mt-1.5">
                        <summary className="cursor-pointer text-[11px] font-semibold text-blue-700">Audit ({r.audit_events.length})</summary>
                        <div className="mt-1 space-y-1 text-[11px] text-gray-500">
                          {r.audit_events.map(audit => (
                            <div key={audit.id} className="capitalize">
                              {String(audit.action).split('_').join(' ')} · {new Date(audit.created_at).toLocaleString('en-IN')}
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                  </Td>
                  <Td>{statusBadge(status)}</Td>
                  <Td>
                    <div className="flex flex-wrap gap-1.5">
                      {isActive && (
                        <button onClick={() => { setActingRequest({ request: r, mode: 'schedule' }); setScheduledAtInput(r.scheduled_at ? new Date(r.scheduled_at).toISOString().slice(0, 16) : ''); }} className="table-action">
                          {status === 'scheduled' ? 'Reschedule' : 'Schedule'}
                        </button>
                      )}
                      {status === 'scheduled' && (
                        <button onClick={() => { setActingRequest({ request: r, mode: 'complete' }); setFeedbackInput(r.feedback ?? ''); setOutcomeInput('completed'); }} className="table-action tone-green">
                          Complete
                        </button>
                      )}
                      {isActive && (
                        <button onClick={() => void cancel(r)} className="table-action tone-red">Cancel</button>
                      )}
                    </div>
                  </Td>
                </tr>
              );
            })}
          </DataTable>
        )}
        {!loading && requests.length === 0 && <EmptyState text="No interview requests" />}
      </Card>

      <AnimatePresence>
        {actingRequest && (
          <motion.div className="fixed inset-0 z-[90] grid place-items-center bg-black/45 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => !saving && setActingRequest(null)}>
            <motion.div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl" initial={{ scale: 0.96 }} animate={{ scale: 1 }} onClick={event => event.stopPropagation()}>
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-gray-900">{actingRequest.mode === 'schedule' ? 'Schedule / Reschedule Interview' : 'Complete Interview'}</h3>
                <button type="button" disabled={saving} onClick={() => setActingRequest(null)}><X size={18} className="text-gray-400" /></button>
              </div>
              {actingRequest.mode === 'schedule' ? (
                <label className="block">
                  <span className="form-label">Interview Date & Time</span>
                  <input type="datetime-local" className="form-input mt-1" value={scheduledAtInput} onChange={event => setScheduledAtInput(event.target.value)} />
                </label>
              ) : (
                <div className="space-y-3">
                  <label className="block">
                    <span className="form-label">Outcome</span>
                    <select className="form-input mt-1" value={outcomeInput} onChange={event => setOutcomeInput(event.target.value as typeof outcomeInput)}>
                      <option value="selected">Selected</option>
                      <option value="on_hold">On Hold</option>
                      <option value="not_selected">Not Selected</option>
                      <option value="completed">Completed</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="form-label">Feedback</span>
                    <textarea rows={4} className="form-input mt-1" value={feedbackInput} onChange={event => setFeedbackInput(event.target.value)} placeholder="Interview notes and feedback" />
                  </label>
                </div>
              )}
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" disabled={saving} onClick={() => setActingRequest(null)} className="rounded-xl px-4 py-2 text-sm text-gray-600">Close</button>
                <button type="button" disabled={saving || (actingRequest.mode === 'schedule' && !scheduledAtInput)} onClick={() => void submitAction()} className="rounded-xl bg-[#0f1e3c] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  {saving ? 'Saving…' : actingRequest.mode === 'schedule' ? 'Save Schedule' : 'Complete Interview'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Agreements / Onboarding ───────────────────────────────────────────────────

function AgreementsPage({ employer: _employer, company, onChanged }: { employer: EmployerInfo; company: any; onChanged: () => void }) {
  const [offers, setOffers] = useState<any[]>([]);
  const [agreements, setAgreements] = useState<any[]>([]);

  useEffect(() => {
    Promise.all([listJobOffers(company.id).catch(() => []), listAgreements(company.id).catch(() => [])]).then(([o, a]) => {
      setOffers(o ?? []);
      setAgreements(a ?? []);
    });
  }, [company.id]);

  return (
    <div className="p-6 space-y-5">
      <Card className="p-5">
        <h2 className="font-bold text-gray-900 mb-4">Job Offers</h2>
        <DataTable headers={['Associate', 'Job', 'Salary', 'Shift', 'Status', 'Actions']}>
          {offers.map((offer: any) => (
            <tr key={offer.id} className="border-b border-gray-50">
              <Td>{offer.guard_profiles?.full_name ?? 'Associate'}</Td>
              <Td>{offer.job_posts?.title}</Td>
              <Td>{offer.offered_salary} 🪙</Td>
              <Td>{offer.shift_type}</Td>
              <Td>{statusBadge(offer.status)}</Td>
              <Td>
                {offer.status === 'sent' && <span className="text-xs text-amber-700">Awaiting Associate decision</span>}
                <button onClick={async () => { await updateJobOffer(offer.id, { status: 'cancelled' }); listJobOffers(company.id).then(setOffers).catch(console.error); onChanged(); }} className="table-action tone-red">Cancel</button>
              </Td>
            </tr>
          ))}
        </DataTable>
        {offers.length === 0 && <EmptyState text="No job offers yet" />}
      </Card>
      <Card className="p-5">
        <h2 className="font-bold text-gray-900 mb-4">Agreements / Onboarding</h2>
        <DataTable headers={['Associate', 'Job', 'Version / Salary', 'Confirmation', 'Actions']}>
          {agreements.map((ag: any) => (
            <tr key={ag.id} className="border-b border-gray-50">
              <Td>{ag.guard_profile?.full_name ?? ag.guard_profiles?.full_name ?? 'Associate'}<div className="text-xs text-gray-400">{ag.guard_profile?.employee_id ?? ''}</div></Td>
              <Td>{ag.job?.title ?? ag.job_posts?.title}</Td>
              <Td>v{ag.version ?? 1}<div className="text-xs text-gray-500">Gross: {ag.employment_snapshot?.salary?.gross_monthly ?? ag.employment_snapshot?.salary?.gross_per_period ?? '--'} 🪙</div></Td>
              <Td>{statusBadge(ag.status)}<div className="text-xs text-gray-400">Employer: {ag.employer_confirmation_status} · Associate: {ag.guard_confirmation_status}</div></Td>
              <Td>
                <button onClick={() => void downloadAgreement(ag.id, ag.agreement_number, ag.version ?? 1, true)} className="table-action tone-blue">Preview PDF</button>
                <button onClick={() => void downloadAgreement(ag.id, ag.agreement_number, ag.version ?? 1)} className="table-action">Download</button>
                {ag.employer_confirmation_status !== 'confirmed' && ag.status !== 'superseded' && <button onClick={async () => { await updateAgreement(ag.id, { employer_confirmation_status: 'confirmed' }); listAgreements(company.id).then(setAgreements).catch(console.error); onChanged(); }} className="table-action tone-green">Confirm</button>}
              </Td>
            </tr>
          ))}
        </DataTable>
        {agreements.length === 0 && <EmptyState text="No agreements generated" />}
      </Card>
    </div>
  );
}

// ── Attendance ────────────────────────────────────────────────────────────────

function attendanceDateLabel(value: string | null | undefined) {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})(?:T|$)/);
  return match ? match[3] + '/' + match[2] + '/' + match[1] : '--';
}

function AttendanceGps({ lat, lng, fallback = '--' }: { lat: any; lng: any; fallback?: string }) {
  if (lat == null || lng == null) return <span className="text-xs text-gray-400">{fallback}</span>;
  const latitude = Number(lat);
  const longitude = Number(lng);
  return (
    <a
      href={`https://www.google.com/maps?q=${latitude},${longitude}`}
      target="_blank"
      rel="noreferrer"
      className="text-xs text-blue-600 hover:underline whitespace-nowrap"
      title={`${latitude.toFixed(6)}, ${longitude.toFixed(6)}`}
    >
      {latitude.toFixed(5)}, {longitude.toFixed(5)}
    </a>
  );
}

function AttendanceLocation({ lat, lng, name, site, siteLat: snapshotLat, siteLng: snapshotLng, accuracy, acquiredAt, validationStatus, fallback = '--' }: { lat: any; lng: any; name?: string | null; site: any; siteLat?: any; siteLng?: any; accuracy?: any; acquiredAt?: string | null; validationStatus?: string | null; fallback?: string }) {
  const siteLat = snapshotLat != null ? Number(snapshotLat) : site?.latitude == null ? null : Number(site.latitude);
  const siteLng = snapshotLng != null ? Number(snapshotLng) : site?.longitude == null ? null : Number(site.longitude);
  const currentLat = lat == null ? null : Number(lat);
  const currentLng = lng == null ? null : Number(lng);
  const distance = currentLat != null && currentLng != null && siteLat != null && siteLng != null
    ? Math.round(distanceKm({ lat: currentLat, lng: currentLng }, { lat: siteLat, lng: siteLng }) * 1000)
    : null;
  return (
    <div className="space-y-1">
      <div className="text-[10px] font-semibold text-slate-500">Device: <AttendanceGps lat={lat} lng={lng} fallback={fallback} /></div>
      {name && <div className="max-w-48 text-[10px] leading-snug text-slate-600">{name}</div>}
      {distance != null && <div className="text-[10px] text-gray-600">{distance} m from site</div>}
      {accuracy != null && <div className="text-[10px] text-gray-600">GPS accuracy: approximately {Math.round(Number(accuracy))} m</div>}
      {validationStatus && <div className="text-[10px] font-medium text-slate-600">Verification: {String(validationStatus).replace(/_/g, ' ')}</div>}
      {acquiredAt && <div className="text-[10px] text-gray-400">Acquired {new Date(acquiredAt).toLocaleString('en-IN', { hour12: true })}</div>}
      {siteLat != null && siteLng != null && <div className="text-[10px] text-gray-400">Site: <AttendanceGps lat={siteLat} lng={siteLng} /></div>}
    </div>
  );
}

function AttendancePage({ company, onChanged }: { company: any; onChanged: () => void }) {
  const [records, setRecords] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [flashError, setFlashError] = useState<{ message: string } | null>(null);
  const emptyFilters = { site_id: '', guard_id: '', date_from: '', date_to: '' };
  const [filters, setFilters] = useState(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState(emptyFilters);
  const [filterOptions, setFilterOptions] = useState<{ sites: any[]; associates: any[] }>({ sites: [], associates: [] });
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, page_size: 25, total: 0, total_pages: 1 });

  const showAttendanceError = (cause: unknown, fallback: string) => {
    const message = getErrorMessage(cause, fallback);
    setError(message);
    setFlashError({ message });
  };

  useEffect(() => {
    if (!flashError) return;
    const timer = window.setTimeout(() => setFlashError(null), 8000);
    return () => window.clearTimeout(timer);
  }, [flashError]);

  const loadAttendanceReview = () => Promise.all([
    getEmployerAttendancePage(company.id, { ...appliedFilters, page, page_size: 25 }),
    listEmployerAttendanceRequests(company.id),
  ]).then(([attendancePage, requestRows]) => {
    setRecords(attendancePage.items);
    setPagination(attendancePage.pagination);
    setRequests(requestRows);
  });

  useEffect(() => {
    getEmployerAttendanceOptions(company.id).then(setFilterOptions).catch(() => setFilterOptions({ sites: [], associates: [] }));
  }, [company.id]);

  useEffect(() => {
    const load = () => loadAttendanceReview().catch(err => {
      showAttendanceError(err, 'Unable to load attendance.');
    });
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') void load(); };
    void load();
    const timer = window.setInterval(load, 60_000);
    window.addEventListener('focus', load);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', load);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [company.id, page, appliedFilters.site_id, appliedFilters.guard_id, appliedFilters.date_from, appliedFilters.date_to]);

  const update = async (record: any, status: 'approved' | 'rejected') => {
    const remarks = status === 'rejected'
      ? window.prompt('Enter rejection remarks for this attendance:')
      : 'Approved by employer';
    if (remarks === null) return;
    setBusyId(record.id);
    setError('');
    setFlashError(null);
    setNotice('');
    try {
      await updateAttendanceStatus(record.id, status, remarks);
      await loadAttendanceReview();
      const message = status === 'approved' ? 'Attendance approved successfully.' : 'Attendance rejected successfully.';
      setNotice(message);
      window.alert(message);
      onChanged();
    } catch (err: any) {
      showAttendanceError(err, 'Unable to update attendance.');
    } finally {
      setBusyId(null);
    }
  };

  const decideRequest = async (request: any, status: 'approved' | 'rejected') => {
    const remarks = window.prompt(status === 'approved' ? 'Approval remarks for this attendance request:' : 'Enter rejection reason for this attendance request:');
    if (remarks === null) return;
    if (remarks.trim().length < 3) return showAttendanceError(new Error('Review remarks are required.'), 'Review remarks are required.');
    setBusyId(request.id);
    setError('');
    setFlashError(null);
    setNotice('');
    try {
      await updateAttendanceRequestStatus(request.id, status, remarks.trim());
      await loadAttendanceReview();
      const message = status === 'approved'
        ? 'Attendance request approved and wallet settlement started.'
        : 'Attendance request rejected.';
      setNotice(message);
      window.alert(message);
      onChanged();
    } catch (err: any) {
      showAttendanceError(err, 'Unable to update attendance request.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="p-6">
      <AnimatePresence>
        {flashError && (
          <motion.div
            role="alert"
            className="fixed top-4 left-4 right-4 z-[120] mx-auto flex max-w-xl items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-800 shadow-xl"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
          >
            <XCircle size={22} className="mt-0.5 flex-shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold">Attendance action failed</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm">{flashError.message}</p>
            </div>
            <button type="button" aria-label="Dismiss attendance error" onClick={() => setFlashError(null)} className="rounded-lg p-1 text-red-700 hover:bg-red-100">
              <X size={18} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <Card className="p-5">
        <div className="mb-4">
          <h2 className="font-bold text-gray-900">Attendance Verification</h2>
          <p className="mt-1 text-sm text-gray-500">Review completed associate attendance and approve valid shifts for payment.</p>
          {error && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{error}</p>}
          {notice && <div className="mt-2"><SuccessBanner message={notice} onClose={() => setNotice('')} /></div>}
        </div>
        <div className="mb-5 rounded-2xl border border-slate-100 bg-slate-50 p-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="text-xs font-semibold text-slate-600">Site<select className="form-input mt-1" value={filters.site_id} onChange={event => setFilters(current => ({ ...current, site_id: event.target.value }))}><option value="">All sites</option>{filterOptions.sites.map(site => <option key={site.id} value={site.id}>{site.label}</option>)}</select></label>
            <label className="text-xs font-semibold text-slate-600">Associate / person<select className="form-input mt-1" value={filters.guard_id} onChange={event => setFilters(current => ({ ...current, guard_id: event.target.value }))}><option value="">All associates</option>{filterOptions.associates.map(associate => <option key={associate.id} value={associate.id}>{associate.label} · {associate.employee_id}</option>)}</select></label>
            <label className="text-xs font-semibold text-slate-600">From date<input type="date" className="form-input mt-1" value={filters.date_from} max={filters.date_to || undefined} onChange={event => setFilters(current => ({ ...current, date_from: event.target.value }))} /></label>
            <label className="text-xs font-semibold text-slate-600">To date<input type="date" className="form-input mt-1" value={filters.date_to} min={filters.date_from || undefined} onChange={event => setFilters(current => ({ ...current, date_to: event.target.value }))} /></label>
          </div>
          <div className="mt-3 flex flex-wrap justify-end gap-2"><button type="button" className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-slate-600 shadow-sm" onClick={() => { setFilters(emptyFilters); setAppliedFilters(emptyFilters); setPage(1); }}>Clear filters</button><button type="button" className="rounded-xl bg-[#0f1e3c] px-4 py-2 text-sm font-semibold text-white" onClick={() => { setAppliedFilters(filters); setPage(1); }}>Apply filters</button></div>
        </div>
        <div className="mb-5 rounded-2xl border border-amber-100 bg-amber-50/60 p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-amber-900">Attendance Requests</h3>
              <p className="text-xs text-amber-800">Location exception requests submitted by Associates.</p>
            </div>
            <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-amber-800">{requests.filter((request: any) => request.status === 'pending').length} pending</span>
          </div>
          {requests.length === 0 ? (
            <p className="rounded-xl bg-white/70 px-3 py-3 text-center text-xs text-amber-800">No attendance requests.</p>
          ) : (
            <div className="space-y-3">
              {requests.map((request: any) => (
                <div key={request.id} className="rounded-xl bg-white p-3 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-gray-900">{request.guard_profiles?.full_name ?? 'Associate'}</p>
                      <p className="text-xs text-gray-500">{request.job?.title ?? 'Job'} · {String(request.request_type).replace('_', ' ')} · {new Date(request.created_at).toLocaleString('en-IN')}</p>
                    </div>
                    {statusBadge(request.status)}
                  </div>
                  <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">{request.message}</p>
                  {request.failure_reason && <p className="mt-2 text-xs font-semibold text-red-700">{request.failure_reason}</p>}
                  <div className="mt-2 grid gap-2 text-[11px] text-slate-500 md:grid-cols-2">
                    <div>Device: <AttendanceGps lat={request.device_latitude} lng={request.device_longitude} fallback="Not captured" /></div>
                    <div>Site: <AttendanceGps lat={request.site_latitude} lng={request.site_longitude} fallback="Not set" /></div>
                    {request.device_location_name && <div className="md:col-span-2">{request.device_location_name}</div>}
                    {request.distance_meters != null && <div>{Math.round(Number(request.distance_meters))} m from site, allowed {request.radius_meters ?? '--'} m</div>}
                    {request.accuracy_meters != null && <div>GPS accuracy: approximately {Math.round(Number(request.accuracy_meters))} m</div>}
                    {request.acquired_at && <div>Acquired: {new Date(request.acquired_at).toLocaleString('en-IN', { hour12: true })}</div>}
                    {request.validation_code && <div>Location result: {String(request.validation_code).replace(/_/g, ' ')}</div>}
                    {request.employer_remarks && <div className="md:col-span-2">Employer reason: {request.employer_remarks}</div>}
                  </div>
                  {request.status === 'pending' && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button disabled={busyId === request.id} onClick={() => decideRequest(request, 'approved')} className="table-action tone-green">Approve & Settle</button>
                      <button disabled={busyId === request.id} onClick={() => decideRequest(request, 'rejected')} className="table-action tone-red">Reject</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        <DataTable headers={['Associate / allocation', 'Job', 'Date', 'In / Out', 'Check-in Location', 'Check-out Location', 'Hours', 'Associate submission reason', 'Status', 'Actions']}>
          {records.map((r: any) => {
            const hasValidHours = r.in_time && r.out_time && Number(r.total_hours ?? 0) > 0;
            const decided = ['approved', 'verified', 'rejected'].includes(String(r.status ?? '').toLowerCase());
            const actionable = hasValidHours && !decided;
            return (
            <tr key={r.id} className="border-b border-gray-50">
              <Td><AttendanceAssociateCell record={r} /></Td>
              <Td>{r.job_posts?.title}</Td>
              <Td>{attendanceDateLabel(r.attendance_date)}</Td>
              <Td>{r.in_time ? new Date(r.in_time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '--'} / {r.out_time ? new Date(r.out_time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '--'}</Td>
              <Td><AttendanceLocation lat={r.check_in_latitude} lng={r.check_in_longitude} name={r.check_in_location_name} site={r.job_posts?.site} siteLat={r.check_in_site_latitude} siteLng={r.check_in_site_longitude} accuracy={r.check_in_accuracy_meters} acquiredAt={r.check_in_acquired_at} validationStatus={r.check_in_location_validation_status} /></Td>
              <Td><AttendanceLocation lat={r.check_out_latitude} lng={r.check_out_longitude} name={r.check_out_location_name} site={r.job_posts?.site} siteLat={r.check_out_site_latitude} siteLng={r.check_out_site_longitude} accuracy={r.check_out_accuracy_meters} acquiredAt={r.check_out_acquired_at} validationStatus={r.check_out_location_validation_status} fallback={r.checkout_method === 'automatic' ? 'Auto checkout - unavailable' : '--'} /></Td>
              <Td>{r.total_hours ?? '--'}</Td>
              <Td>
                <div className="min-w-40 max-w-72 whitespace-pre-wrap break-words text-xs text-slate-700">
                  {r.guard_remarks?.trim() || 'No reason provided'}
                </div>
              </Td>
              <Td>
                {statusBadge(r.status)}
                {r.checkout_method === 'automatic' && <div className="text-[10px] text-purple-600 mt-1">Auto checkout</div>}
                {r.entry_mode === 'historical_manual' && <div className="text-[10px] text-amber-600 mt-1">Past-date submission / correction</div>}
                {r.entry_mode === 'associate_edited' && <div className="text-[10px] text-blue-600 mt-1">Edited / resubmitted by Associate</div>}
                {r.employer_remarks && <div className="mt-1 max-w-48 whitespace-pre-wrap break-words text-[10px] text-gray-500">Employer remarks: {r.employer_remarks}</div>}
              </Td>
              <Td>
                {actionable ? (
                  <div className="flex flex-wrap gap-1.5">
                    <button disabled={busyId === r.id} onClick={() => update(r, 'approved')} className="table-action tone-green">Approve</button>
                    <button disabled={busyId === r.id} onClick={() => update(r, 'rejected')} className="table-action tone-red">Reject</button>
                  </div>
                ) : (
                  <span className="text-xs text-gray-400">{decided ? 'Decision recorded' : 'Awaiting checkout'}</span>
                )}
              </Td>
            </tr>
            );
          })}
        </DataTable>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500"><span>{pagination.total.toLocaleString('en-IN')} record{pagination.total === 1 ? '' : 's'} · Page {pagination.page} of {pagination.total_pages}</span><div className="flex gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))} className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-semibold disabled:opacity-40">Previous</button><button type="button" disabled={page >= pagination.total_pages} onClick={() => setPage(value => Math.min(pagination.total_pages, value + 1))} className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-semibold disabled:opacity-40">Next</button></div></div>
        {records.length === 0 && <EmptyState text="No attendance to verify" />}
      </Card>
    </div>
  );
}

// ── Payments — demo mode ──────────────────────────────────────────────────────

function PaymentsPage({ employer: _employer, company }: { employer: EmployerInfo; company: any }) {
  const [apps, setApps] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [paid, setPaid] = useState<Set<string>>(new Set());
  const [successMsg, setSuccessMsg] = useState('');
  const [otpFlow, setOtpFlow] = useState<{ appId: string; paymentId: string; guardName: string; sentTo: string } | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpErr, setOtpErr] = useState('');

  const refreshPayments = () => listEmployerPayments(company.id).then(setPayments).catch(console.error);

  useEffect(() => {
    listEmployerApplications(company.id)
      .then(data => setApps((data ?? []).filter((a: any) => ['hired', 'joined', 'leave_requested'].includes(a.status))))
      .catch(console.error);
    refreshPayments();
  }, [company.id]);

  const handlePay = async (app: any, guardName: string) => {
    setOtpErr('');
    try {
      const payment = await createPaymentRecord({
        guard_user_id: app.guard_user_id,
        job_id: app.job_id,
        application_id: app.id,
        amount: app.job_posts?.salary_amount ?? 0,
        payment_method: 'wallet_otp',
      });
      const res = await requestCashPaymentOtp(payment.id);
      setOtpInput('');
      setOtpFlow({ appId: app.id, paymentId: payment.id, guardName, sentTo: res.sent_to });
    } catch (e: any) {
      setSuccessMsg('');
      setOtpErr(e?.response?.data?.message || e.message);
    }
  };

  const confirmOtp = async () => {
    if (!otpFlow || otpInput.length < 4) return;
    setOtpBusy(true); setOtpErr('');
    try {
      await confirmCashPaymentOtp(otpFlow.paymentId, otpInput);
      setPaid(prev => new Set([...prev, otpFlow.appId]));
      setSuccessMsg(`Cash payment confirmed for ${otpFlow.guardName}.`);
      setOtpFlow(null);
      refreshPayments();
    } catch (e: any) {
      setOtpErr(e?.response?.data?.message || e.message);
    } finally {
      setOtpBusy(false);
    }
  };

  return (
    <div className="p-6 space-y-5">
      {successMsg && <SuccessBanner message={successMsg} onClose={() => setSuccessMsg('')} />}
      <Card className="p-5">
        <h2 className="font-bold text-gray-900 mb-4">Process Payments</h2>
        <DataTable headers={['Associate', 'Job', 'Amount', 'Action']}>
          {apps.map((app: any) => {
            const alreadyPaid = paid.has(app.id);
            const configuredFrequency = String(app.job_posts?.payment_type ?? '').toLowerCase();
            const frequencyManaged = ['daily', 'weekly', 'monthly'].includes(configuredFrequency);
            return (
              <tr key={app.id} className="border-b border-gray-50">
                <Td>{app.guard_profiles?.full_name ?? 'Associate'}</Td>
                <Td>{app.job_posts?.title}</Td>
                <Td>{app.job_posts?.salary_amount == null ? '--' : `${app.job_posts.salary_amount} 🪙`}</Td>
                <Td>
                  {frequencyManaged
                    ? <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-3 py-1 rounded-full">{configuredFrequency === 'daily' ? 'Settled from approved attendance' : `Use ${app.job_posts?.payment_type} Payroll & LWF`}</span>
                    : alreadyPaid
                    ? <span className="text-xs font-semibold text-green-700 bg-green-50 px-3 py-1 rounded-full">Payment Done</span>
                    : <button onClick={() => handlePay(app, app.guard_profiles?.full_name ?? 'Associate')} className="table-action tone-green">Pay from Wallet (OTP)</button>}
                </Td>
              </tr>
            );
          })}
        </DataTable>
        {apps.length === 0 && <EmptyState text="No selected associates awaiting payment" />}
      </Card>

      <Card className="p-5">
        <h2 className="font-bold text-gray-900 mb-4">Payment History</h2>
        <DataTable headers={['Associate', 'Job', 'Amount', 'Method', 'Status']}>
          {payments.map((p: any) => (
            <tr key={p.id} className="border-b border-gray-50">
              <Td>{p.guard_profiles?.full_name ?? '--'}</Td>
              <Td>{p.job_posts?.title ?? '--'}</Td>
              <Td>{p.amount} 🪙</Td>
              <Td>{p.payment_method ?? '--'}</Td>
              <Td>{statusBadge(p.payment_status)}</Td>
            </tr>
          ))}
        </DataTable>
        {payments.length === 0 && <EmptyState text="No payment history" />}
      </Card>

      {otpErr && !otpFlow && <div className="rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-700">{otpErr}</div>}

      {otpFlow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: 'rgba(15,30,60,0.55)' }} onClick={() => setOtpFlow(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl p-6" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-gray-900">Confirm wallet payment</h3>
            <p className="text-xs text-gray-500 mt-1">A confirmation code was emailed to <b>{otpFlow.guardName}</b> ({otpFlow.sentTo}). Enter it to debit wallet balance and mark the payment received.</p>
            <input autoFocus inputMode="numeric" value={otpInput} onChange={e => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="w-full mt-3 px-3 py-3 rounded-lg text-center text-lg font-bold tracking-[0.4em] outline-none" style={{ background: '#f7f8fa', border: '1.5px solid #e2e8f0', color: '#0f1e3c' }} placeholder="••••••" />
            {otpErr && <p className="text-red-600 text-xs bg-red-50 px-3 py-2 rounded-lg border border-red-100 mt-2">{otpErr}</p>}
            <div className="flex gap-3 mt-4">
              <button onClick={() => setOtpFlow(null)} className="flex-1 py-2.5 rounded-xl text-sm font-semibold border border-gray-300 text-gray-700">Cancel</button>
              <button onClick={confirmOtp} disabled={otpBusy || otpInput.length < 4} className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white disabled:opacity-50" style={{ background: 'linear-gradient(135deg, #166534, #15803d)' }}>{otpBusy ? 'Confirming…' : 'Confirm payment'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Wallet — demo mode ────────────────────────────────────────────────────────

function WalletPage() {
  const [wallet, setWallet] = useState<any>(null);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [rechargeRequests, setRechargeRequests] = useState<WalletRechargeRequest[]>([]);
  const [amount, setAmount] = useState('1000');
  const [remarks, setRemarks] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const reloadWallet = useCallback(() => {
    getEmployerWallet().then(setWallet).catch(() => setWallet({ balance: 0 }));
    listWalletTransactions().then(setTransactions).catch(() => setTransactions([]));
    listEmployerWalletRechargeRequests().then(setRechargeRequests).catch(() => setRechargeRequests([]));
  }, []);

  useEffect(() => {
    reloadWallet();
    const timer = window.setInterval(reloadWallet, 20_000);
    return () => window.clearInterval(timer);
  }, [reloadWallet]);

  const submitRechargeRequest = async () => {
    const amountMessage = moneyError(amount, 'Recharge amount', true);
    if (amountMessage) {
      setSuccessMsg('');
      setError(amountMessage);
      return;
    }
    if (remarks.length > 500) {
      setSuccessMsg('');
      setError('Recharge note must be 500 characters or fewer.');
      return;
    }
    const value = Number(amount);
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      await createEmployerWalletRechargeRequest(value, remarks.trim() || undefined);
      await listEmployerWalletRechargeRequests().then(setRechargeRequests);
      setSuccessMsg(`Recharge request for ${value.toLocaleString('en-IN')} 🪙 submitted to Super Admin.`);
      setAmount('');
      setRemarks('');
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to submit wallet recharge request.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-6 space-y-5">
      {successMsg && <SuccessBanner message={successMsg} onClose={() => setSuccessMsg('')} />}
      {error && <div className="rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-700">{error}</div>}
      <Card className="p-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <WalletStat label="Wallet Balance" value={wallet?.balance ?? 0} color="#0f1e3c" />
          <WalletStat label="Deposited" value={wallet?.deposit_balance ?? 0} color="#065f46" />
          <WalletStat label="Admin Credit" value={wallet?.credit_balance ?? 0} color="#1d4ed8" />
          <WalletStat label="Debited" value={wallet?.total_debited ?? 0} color="#7c2d12" />
        </div>
        <div className="mt-6 grid max-w-3xl grid-cols-1 gap-3 md:grid-cols-[180px_1fr_auto]">
          <input inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d.]/g, ''))} className="form-input" placeholder="Amount" />
          <input value={remarks} maxLength={500} onChange={e => setRemarks(e.target.value)} className="form-input" placeholder="Request note" />
          <button onClick={submitRechargeRequest} disabled={busy} className="rounded-xl px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" style={{ background: '#0f1e3c' }}>
            {busy ? 'Submitting...' : 'Request Recharge'}
          </button>
        </div>
        <p className="mt-3 text-xs text-gray-500">Your wallet will be credited after Super Admin allocates the requested amount.</p>
      </Card>
      <Card className="p-5">
        <h3 className="font-bold text-gray-900 mb-4">Recharge Requests</h3>
        <DataTable headers={['Amount', 'Note', 'Requested', 'Completed', 'Status']}>
          {rechargeRequests.map(request => (
            <tr key={request.id} className="border-b border-gray-50">
              <Td>{Number(request.amount).toLocaleString('en-IN')} 🪙</Td>
              <Td>{request.remarks || '--'}</Td>
              <Td>{new Date(request.created_at).toLocaleString('en-IN')}</Td>
              <Td>{request.completed_at ? new Date(request.completed_at).toLocaleString('en-IN') : '--'}</Td>
              <Td><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${request.status === 'completed' ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'}`}>{request.status}</span></Td>
            </tr>
          ))}
        </DataTable>
        {rechargeRequests.length === 0 && <EmptyState text="No recharge requests" />}
      </Card>
      <Card className="p-5">
        <h3 className="font-bold text-gray-900 mb-4">Balance Statement</h3>
        <DataTable headers={['Type', 'Amount', 'Purpose', 'Source', 'Balance', 'Date']}>
          {transactions.map((tx: any) => (
            <tr key={tx.id} className="border-b border-gray-50">
              <Td>{tx.transaction_type}</Td>
              <Td>{tx.transaction_type === 'debit' ? '-' : '+'}{tx.amount} 🪙</Td>
              <Td>{tx.purpose}</Td>
              <Td>{walletSourceLabel(tx.source)}</Td>
              <Td>{tx.balance_after == null ? '--' : `${tx.balance_after} 🪙`}</Td>
              <Td>{new Date(tx.posted_at || tx.created_at).toLocaleString('en-IN')}</Td>
            </tr>
          ))}
        </DataTable>
        {transactions.length === 0 && <EmptyState text="No wallet transactions" />}
      </Card>
    </div>
  );
}

function WalletStat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
      <p className="text-xs font-semibold uppercase text-gray-400">{label}</p>
      <div className="mt-2 text-2xl font-bold" style={{ color }}>{Number(value || 0).toLocaleString('en-IN')} 🪙</div>
    </div>
  );
}

function walletSourceLabel(source?: string) {
  if (source === 'mock_gateway_recharge') return 'Mock gateway';
  if (source === 'admin_recharge_allocation') return 'Recharge allocation';
  if (source === 'admin_credit') return 'Super Admin credit';
  if (source === 'job_payment') return 'Job payment';
  return source || '--';
}

// ── Invoices ──────────────────────────────────────────────────────────────────

function InvoicesPage({ company }: { company: any }) {
  const [invoices, setInvoices] = useState<any[]>([]);

  useEffect(() => {
    listEmployerInvoices(company.id).then(setInvoices).catch(console.error);
  }, [company.id]);

  return (
    <div className="p-6">
      <Card className="p-5">
        <h2 className="font-bold text-gray-900 mb-4">Invoices / Receipts</h2>
        <DataTable headers={['Invoice No.', 'Amount', 'Tax', 'Total', 'Status', 'Date']}>
          {invoices.map((inv: any) => (
            <tr key={inv.id} className="border-b border-gray-50">
              <Td>{inv.invoice_number ?? inv.id.slice(0, 8)}</Td>
              <Td>{inv.amount} 🪙</Td>
              <Td>{inv.tax_amount} 🪙</Td>
              <Td>{inv.total_amount} 🪙</Td>
              <Td>{statusBadge(inv.payment_status)}</Td>
              <Td>{new Date(inv.invoice_date).toLocaleDateString('en-IN')}</Td>
            </tr>
          ))}
        </DataTable>
        {invoices.length === 0 && <EmptyState text="No invoices yet" />}
      </Card>
    </div>
  );
}

// ── Reports ───────────────────────────────────────────────────────────────────
