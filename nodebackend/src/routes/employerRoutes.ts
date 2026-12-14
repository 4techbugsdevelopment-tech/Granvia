import { Router } from 'express';
import { createExtendedReportRouter } from './extendedReportRoutes';
import { createEmployerReportRouter } from './employerReportRoutes';
import { prisma } from '../prisma';
import multer from 'multer';
import { asyncHandler } from '../utils/http';
import { requireAuth } from '../middleware/auth';
import { requireRole } from '../middleware/role';
import { requireAadhaarApi } from '../middleware/aadhaarApi';
import * as company from '../controllers/companyController';
import * as site from '../controllers/siteController';
import * as companyDoc from '../controllers/companyDocumentController';
import * as guardDoc from '../controllers/guardDocumentController';
import * as job from '../controllers/jobController';
import * as application from '../controllers/applicationController';
import * as attendance from '../controllers/attendanceController';
import * as interview from '../controllers/interviewRequestController';
import * as offer from '../controllers/jobOfferController';
import * as agreement from '../controllers/agreementController';
import * as payment from '../controllers/paymentController';
import * as invoice from '../controllers/invoiceController';
import * as wallet from '../controllers/walletController';
import * as salary from '../controllers/salaryStructureController';
import * as lwf from '../controllers/lwfController';
import * as minimumWage from '../controllers/minimumWageController';
import * as payroll from '../controllers/payrollController';
import * as lwfLiability from '../controllers/lwfLiabilityController';
import * as aadhaar from '../controllers/employerAadhaarController';
import * as report from '../controllers/reportController';
import * as aadhaarManual from '../controllers/aadhaarManualController';
import * as team from '../controllers/employerTeamController';
import * as internalStaff from '../controllers/internalStaffController';
import * as dashboardTransactions from '../controllers/dashboardTransactionController';
import * as dashboardOverview from '../controllers/dashboardOverviewController';
import * as associateProfile from '../controllers/associateProfileController';
import * as associateDiscovery from '../controllers/associateDiscoveryController';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const router = Router();

// mirrors routes/api/employer.php — all under auth:sanctum + role:employer
router.use('/employer', requireAuth, requireRole('employer'));
router.use('/employer/reports/extended', createExtendedReportRouter(prisma, 'employer'));
router.use('/employer/reports', createEmployerReportRouter(prisma));

router.get('/employer/companies', asyncHandler(company.index));
router.get('/employer/dashboard/transactions', asyncHandler(dashboardTransactions.index));
router.get('/employer/dashboard/overview', asyncHandler(dashboardOverview.employerOverview));
router.post('/employer/companies', asyncHandler(company.store));
router.patch('/employer/companies/:company', asyncHandler(company.update));
router.delete('/employer/companies/:company', asyncHandler(company.destroy));
router.get('/employer/companies/:company/sites', asyncHandler(site.index));
router.post('/employer/sites', asyncHandler(site.store));
router.patch('/employer/sites/:site', asyncHandler(site.update));
router.delete('/employer/sites/:site', asyncHandler(site.destroy));

router.get('/employer/companies/:company/documents', asyncHandler(companyDoc.index));
router.post('/employer/companies/:company/documents', upload.single('file'), asyncHandler(companyDoc.store));
router.patch('/employer/companies/:company/documents/:document', asyncHandler(companyDoc.update));
router.delete('/employer/companies/:company/documents/:document', asyncHandler(companyDoc.destroy));

router.get('/employer/jobs', asyncHandler(job.mine));
router.post('/employer/jobs', asyncHandler(job.store));
router.patch('/employer/jobs/:job', asyncHandler(job.update));
router.delete('/employer/jobs/:job', asyncHandler(job.destroy));
router.get('/employer/salary-templates', asyncHandler(salary.templates));
router.post('/employer/salary-templates', asyncHandler(salary.storeTemplate));
router.patch('/employer/salary-templates/:template', asyncHandler(salary.updateTemplate));
router.delete('/employer/salary-templates/:template', asyncHandler(salary.deleteTemplate));
router.get('/employer/salary-statutory-rules', asyncHandler(salary.statutoryRules));
router.post('/employer/salary-statutory-rules', asyncHandler(salary.saveStatutoryRule));
router.get('/employer/lwf-setting', asyncHandler(lwf.employerSetting));
router.post('/employer/lwf-setting', asyncHandler(lwf.saveEmployerSetting));
router.delete('/employer/lwf-setting', asyncHandler(lwf.resetEmployerSetting));
router.get('/employer/lwf-policies', asyncHandler(lwf.employerPolicies));
router.get('/employer/lwf-policy-preview', asyncHandler(lwf.previewPolicy));
router.post('/employer/minimum-wages/resolve', asyncHandler(minimumWage.resolvePreview));
router.post('/employer/jobs/:job/validate-minimum-wage', asyncHandler(minimumWage.validateJob));
router.get('/employer/jobs/:job/minimum-wage-compliance', asyncHandler(minimumWage.jobCompliance));
router.get('/employer/payroll-periods', asyncHandler(payroll.periods));
router.post('/employer/payroll-periods', asyncHandler(payroll.createPeriod));
router.get('/employer/payroll-runs', asyncHandler(payroll.runs));
router.get('/employer/payroll-runs/:run', asyncHandler(payroll.showRun));
router.post('/employer/payroll-runs/preview', asyncHandler(payroll.preview));
router.post('/employer/payroll-runs/:run/approve', asyncHandler(payroll.approve));
router.post('/employer/payroll-runs/:run/finalize', asyncHandler(payroll.finalize));
router.post('/employer/payroll-runs/:run/corrections', asyncHandler(payroll.correction));
router.post('/employer/payroll-runs/:run/reversal', asyncHandler(payroll.reversal));
router.get('/employer/payslips', asyncHandler(payroll.payslips));
router.get('/employer/payslips/:result', asyncHandler(payroll.payslip));
router.post('/employer/payroll-results/:result/payment', asyncHandler(payroll.createPayment));
router.patch('/employer/payroll-payments/:payment', asyncHandler(payroll.updatePayment));
router.get('/employer/lwf-liabilities', asyncHandler(lwfLiability.liabilities));
router.get('/employer/lwf-remittances', asyncHandler(lwfLiability.remittances));
router.post('/employer/lwf-remittances', asyncHandler(lwfLiability.createRemittance));
router.post('/employer/lwf-remittances/:remittance/void', asyncHandler(lwfLiability.voidRemittance));
router.post('/employer/lwf-remittances/:remittance/attachments', upload.single('file'), asyncHandler(lwfLiability.uploadReceipt));

router.get('/employer/applications', asyncHandler(application.employerIndex));
router.patch('/employer/applications/:application/status', asyncHandler(application.updateStatus));
router.post('/employer/applications/:application/schedule-interview', asyncHandler(application.scheduleInterview));
router.post('/employer/applications/:application/leave-decision', asyncHandler(application.decideLeaveRequest));
router.post('/employer/applications/:application/release', upload.array('files', 5), asyncHandler(application.releaseAssociate));

router.get('/employer/staff', asyncHandler(team.listStaff));
router.post('/employer/staff', asyncHandler(team.storeStaff));
router.patch('/employer/staff/:staff', asyncHandler(team.updateStaff));
router.delete('/employer/staff/:staff', asyncHandler(team.destroyStaff));
router.get('/employer/operations-users', asyncHandler(internalStaff.employerIndex));
router.post('/employer/operations-users', asyncHandler(internalStaff.employerStore));

router.get('/employer/subadmins', asyncHandler(team.listSubAdmins));
router.post('/employer/subadmins', asyncHandler(team.storeSubAdmin));
router.patch('/employer/subadmins/:subAdmin', asyncHandler(team.updateSubAdmin));
router.delete('/employer/subadmins/:subAdmin', asyncHandler(team.destroySubAdmin));

router.patch('/employer/associates/:guard/aadhaar', asyncHandler(aadhaarManual.employerDeclareAssociate));
router.get('/employer/associates/discover', asyncHandler(associateDiscovery.index));
router.get('/employer/associates/:guard/discovery-profile', asyncHandler(associateDiscovery.show));
router.get('/employer/associates/:guard/contact', asyncHandler(associateDiscovery.contact));
router.get('/employer/associates/:guard/profile', asyncHandler(associateProfile.show));
router.post('/employer/guard-documents/:document/email', asyncHandler(guardDoc.emailDocument));

router.get('/employer/attendance', asyncHandler(attendance.employerIndex));
router.get('/employer/attendance/options', asyncHandler(attendance.employerAttendanceOptions));
router.get('/employer/attendance/exception-requests', asyncHandler(attendance.employerExceptionRequests));
router.patch('/employer/attendance/exception-requests/:request/status', asyncHandler(attendance.decideExceptionRequest));
router.patch('/employer/attendance/:record/status', asyncHandler(attendance.updateStatus));

router.get('/employer/interview-requests', asyncHandler(interview.index));
router.post('/employer/interview-requests', asyncHandler(interview.store));
router.patch('/employer/interview-requests/:interviewRequest', asyncHandler(interview.update));

router.get('/employer/job-offers', asyncHandler(offer.index));
router.post('/employer/job-offers', asyncHandler(offer.store));
router.patch('/employer/job-offers/:jobOffer', asyncHandler(offer.update));

router.get('/employer/agreements', asyncHandler(agreement.index));
router.post('/employer/agreements', asyncHandler(agreement.store));
router.post('/employer/agreements/regenerate', asyncHandler(agreement.regenerate));
router.patch('/employer/agreements/:agreement', asyncHandler(agreement.update));
router.get('/employer/agreements/:agreement/download', asyncHandler(agreement.employerDownload));

router.get('/employer/payments', asyncHandler(payment.index));
router.post('/employer/payments', asyncHandler(payment.store));
router.post('/employer/payments/:payment/request-otp', asyncHandler(payment.requestCashOtp));
router.post('/employer/payments/:payment/confirm-otp', asyncHandler(payment.confirmCashOtp));

router.get('/employer/invoices', asyncHandler(invoice.index));

router.get('/employer/wallet', asyncHandler(wallet.show));
router.get('/employer/wallet/transactions', asyncHandler(wallet.transactions));
router.get('/employer/wallet/recharge-requests', asyncHandler(wallet.rechargeRequests));
router.post('/employer/wallet/recharge-requests', asyncHandler(wallet.requestRecharge));

router.get('/employer/aadhaar', asyncHandler(aadhaar.status));
// Automated/self-service verification — gated off until the real Aadhaar API is live.
router.post('/employer/aadhaar/verify-instant', requireAadhaarApi, asyncHandler(aadhaar.instantVerify));
router.post('/employer/aadhaar/send-otp', requireAadhaarApi, asyncHandler(aadhaar.sendOtp));
router.post('/employer/aadhaar/verify-otp', requireAadhaarApi, asyncHandler(aadhaar.verifyOtp));

router.get('/employer/reports/counts', asyncHandler(report.counts));

export default router;
