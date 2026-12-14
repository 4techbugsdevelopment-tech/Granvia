import { Router } from 'express';
import { createExtendedReportRouter } from './extendedReportRoutes';
import { prisma } from '../prisma';
import multer from 'multer';
import { asyncHandler } from '../utils/http';
import { requireAuth } from '../middleware/auth';
import { requireRole } from '../middleware/role';
import { requireAadhaarApi } from '../middleware/aadhaarApi';
import * as applications from '../controllers/applicationController';
import * as jobs from '../controllers/jobController';
import * as attendance from '../controllers/attendanceController';
import * as documents from '../controllers/guardDocumentController';
import * as aadhaar from '../controllers/guardAadhaarController';
import * as surepassTest from '../controllers/surepassTestController';
import * as availability from '../controllers/availabilityController';
import * as wallet from '../controllers/walletController';
import * as withdrawal from '../controllers/withdrawalController';
import * as offer from '../controllers/jobOfferController';
import * as payroll from '../controllers/payrollController';
import * as interview from '../controllers/interviewRequestController';
import * as agreement from '../controllers/agreementController';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const router = Router();

// mirrors routes/api/guard.php — all under auth:sanctum + role:guard
router.use('/guard', requireAuth, requireRole('guard'));
router.use('/guard/reports/extended', createExtendedReportRouter(prisma, 'guard'));

router.post('/guard/jobs/:job/apply', asyncHandler(applications.apply));
router.get('/guard/jobs', asyncHandler(jobs.activeForGuard));
router.get('/guard/applications', asyncHandler(applications.mine));
router.get('/guard/applications/job-ids', asyncHandler(applications.myAppliedJobIds));
router.post('/guard/applications/:application/leave-request', asyncHandler(applications.requestLeave));
router.get('/guard/interview-requests', asyncHandler(interview.guardIndex));
router.patch('/guard/interview-requests/:interviewRequest/respond', asyncHandler(interview.guardRespond));
router.get('/guard/job-offers', asyncHandler(offer.guardIndex));
router.patch('/guard/job-offers/:jobOffer', asyncHandler(offer.guardUpdate));
router.get('/guard/employment-agreements', asyncHandler(agreement.guardIndex));
router.patch('/guard/employment-agreements/:agreement/confirm', asyncHandler(agreement.guardConfirm));
router.get('/guard/employment-agreements/:agreement/download', asyncHandler(agreement.guardDownload));

router.get('/guard/availability', asyncHandler(availability.index));
router.post('/guard/availability', asyncHandler(availability.store));
router.patch('/guard/availability/:availability', asyncHandler(availability.update));
router.delete('/guard/availability/:availability', asyncHandler(availability.destroy));

router.get('/guard/wallet', asyncHandler(wallet.guardShow));
router.get('/guard/wallet/transactions', asyncHandler(wallet.guardTransactions));
router.get('/guard/payslips', asyncHandler(payroll.payslips));
router.get('/guard/payslips/:result', asyncHandler(payroll.payslip));
router.get('/guard/withdrawals', asyncHandler(withdrawal.mine));
router.post('/guard/withdrawals', asyncHandler(withdrawal.requestWithdrawal));

router.get('/guard/attendance', asyncHandler(attendance.guardIndex));
router.post('/guard/attendance/check-in', asyncHandler(attendance.checkIn));
router.post('/guard/attendance/exception-requests', asyncHandler(attendance.requestAttendanceException));
router.post('/guard/attendance/history', asyncHandler(attendance.saveHistorical));
router.patch('/guard/attendance/:record', asyncHandler(attendance.updateOwnAttendance));
router.patch('/guard/attendance/:record/check-out', asyncHandler(attendance.checkOut));

router.get('/guard/documents', asyncHandler(documents.index));
router.post('/guard/documents', upload.single('file'), asyncHandler(documents.store));

router.get('/guard/aadhaar', asyncHandler(aadhaar.status));
// Automated/self-service verification — gated off until the real Aadhaar API is live.
router.post('/guard/aadhaar/mock-session', requireAadhaarApi, asyncHandler(surepassTest.createMockSession));
router.post('/guard/aadhaar/verify-instant', requireAadhaarApi, asyncHandler(aadhaar.instantVerify));
router.post('/guard/aadhaar/send-otp', requireAadhaarApi, asyncHandler(aadhaar.sendOtp));
router.post('/guard/aadhaar/verify-otp', requireAadhaarApi, asyncHandler(aadhaar.verifyOtp));

export default router;
