import { Router, Request, Response } from 'express';
import { requireAuth } from '../middleware/auth';
import { requireAdminModule } from '../middleware/adminPanel';
import { asyncHandler } from '../utils/http';
import { companyStorage } from '../services/adminCompanyAccess';
import * as controller from '../controllers/adminCompanyController';

const router = Router();
const wrap = (handler: (req: Request, res: Response) => Promise<unknown>) => asyncHandler((req, res) => companyStorage(() => handler(req, res)));

router.use('/company-allocations', requireAuth, asyncHandler(requireAdminModule('platform.access')));
router.get('/company-allocations/options', wrap(controller.options));
router.get('/company-allocations', wrap(controller.assignments));
router.post('/company-allocations', wrap(controller.assign));
router.delete('/company-allocations/:assignment', wrap(controller.unassign));

router.use('/managed-companies', requireAuth);
router.get('/managed-companies', wrap(controller.mine));
router.get('/managed-companies/:company/hr/associates/discover', wrap(controller.discovery));
router.get('/managed-companies/:company/hr/associates/:guard/discovery-profile', wrap(controller.discoveryProfile));
router.get('/managed-companies/:company/hr/associates/:guard/contact', wrap(controller.discoveryContact));
router.get('/managed-companies/:company/hr/interview-requests', wrap(controller.interviews));
router.get('/managed-companies/:company/:department', wrap(controller.workspace));
router.post('/managed-companies/:company/:department/:resource', wrap(controller.create));
router.post('/managed-companies/:company/:department/:resource/:record/:operation', wrap(controller.operation));
router.patch('/managed-companies/:company/:department/:resource/:record', wrap(controller.action));
router.delete('/managed-companies/:company/:department/:resource/:record', wrap(controller.destroy));

export default router;
