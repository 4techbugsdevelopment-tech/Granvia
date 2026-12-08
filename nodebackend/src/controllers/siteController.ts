import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma';
import { HttpError } from '../utils/http';
import { serializeOut, toPrismaData } from '../utils/serialize';
import { assertActiveCityState } from './locationMasterController';

// Port of App\Http\Controllers\SiteController.

// Older rows may contain a JSON-encoded address, so keep parsing it on output.
// New site forms send and store the address as a normal string.
const OUTPUT_JSON_FIELDS = ['address'];

const requiredText = (field: string) =>
  z.string({ required_error: `${field} is required.`, invalid_type_error: `${field} must be text.` })
    .trim()
    .min(1, `${field} is required.`);

const optionalText = (field: string) =>
  z.string({ invalid_type_error: `${field} must be text.` }).trim().nullish();

const mobile = z.string({
  required_error: 'Contact mobile is required.',
  invalid_type_error: 'Contact mobile must be text.',
}).trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10 digit Indian mobile number.');

const siteFields = {
  code: optionalText('Code'),
  address: requiredText('Site address'),
  latitude: z.coerce.number().min(-90, 'Latitude must be between -90 and 90.').max(90, 'Latitude must be between -90 and 90.').nullish(),
  longitude: z.coerce.number().min(-180, 'Longitude must be between -180 and 180.').max(180, 'Longitude must be between -180 and 180.').nullish(),
  site_type: optionalText('Site type'),
  city: optionalText('City'),
  state: optionalText('State'),
  pincode: z.string().trim().refine(value => value === '' || /^\d{6}$/.test(value), 'Enter a valid 6 digit pincode.').nullish(),
  contact_person: optionalText('Site contact'),
  contact_mobile: mobile,
  shift_details: optionalText('Shift details'),
  notes: optionalText('Notes'),
  location_confirmed: z.boolean().optional(),
  coordinate_source: z.enum(['address_search', 'map_pin', 'current_location', 'manual_coordinates']).nullish(),
  resolved_address: z.string().trim().max(1000).nullish(),
  locality: z.string().trim().max(200).nullish(),
  subdistrict: z.string().trim().max(200).nullish(),
  district: z.string().trim().max(200).nullish(),
  location_change_reason: z.string().trim().max(1000).nullish(),
};

const createSchema = z.object({
  company_id: z.string({ required_error: 'Company is required.' }).uuid('The selected company is invalid.'),
  site_name: requiredText('Site name'),
  status: z.enum(['draft', 'active', 'inactive']).optional(),
  ...siteFields,
}).superRefine((value, context) => {
  if (value.latitude == null || value.longitude == null || value.location_confirmed !== true) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['location_confirmed'], message: 'Confirm the exact work-site pin before saving.' });
  }
});

const updateSchema = z.object({
  site_name: requiredText('Site name'),
  status: z.enum(['draft', 'active', 'inactive']),
  ...siteFields,
}).partial();

/** GET /employer/companies/:company/sites */
export async function index(req: Request, res: Response) {
  const company = await prisma.employerCompany.findUnique({ where: { id: req.params.company } });
  if (!company) throw new HttpError(404, 'Not found.');
  if (company.employerUserId !== req.user!.id) throw new HttpError(403, 'Forbidden.');

  const sites = await prisma.companySite.findMany({
    where: { companyId: company.id },
    orderBy: { createdAt: 'desc' },
  });
  return res.json(serializeOut(sites, OUTPUT_JSON_FIELDS));
}

/** POST /employer/sites */
export async function store(req: Request, res: Response) {
  const data = createSchema.parse(req.body);
  await assertActiveCityState(data.city, data.state);

  const company = await prisma.employerCompany.findFirst({
    where: { id: data.company_id, employerUserId: req.user!.id },
  });
  if (!company) {
    throw new HttpError(404, 'Company not found or does not belong to you.');
  }

  const { location_confirmed: _confirmed, location_change_reason: reason, ...input } = data;
  const site = await prisma.$transaction(async (tx) => {
    const created = await tx.companySite.create({
      data: {
        ...toPrismaData(input),
        employerUserId: req.user!.id,
        status: data.status ?? 'draft',
        locationVerificationStatus: 'verified',
        locationVerifiedBy: req.managedCompanyActorId ?? req.user!.id,
        locationVerifiedAt: new Date(),
        coordinateSource: data.coordinate_source ?? 'map_pin',
      } as never,
    });
    await tx.companySiteLocationRevision.create({
      data: {
        siteId: created.id,
        companyId: created.companyId,
        employerUserId: created.employerUserId,
        changedBy: req.managedCompanyActorId ?? req.user!.id,
        revision: created.locationRevision,
        latitude: created.latitude,
        longitude: created.longitude,
        verificationStatus: created.locationVerificationStatus,
        coordinateSource: created.coordinateSource,
        resolvedAddress: created.resolvedAddress,
        reason: reason || 'Initial work-site position confirmed.',
      },
    });
    return created;
  });
  return res.status(201).json(serializeOut(site, OUTPUT_JSON_FIELDS));
}

/** PATCH /employer/sites/:site */
export async function update(req: Request, res: Response) {
  const site = await prisma.companySite.findUnique({ where: { id: req.params.site } });
  if (!site) throw new HttpError(404, 'Not found.');
  if (site.employerUserId !== req.user!.id) throw new HttpError(403, 'Forbidden.');

  const data = updateSchema.parse(req.body);
  await assertActiveCityState(data.city, data.state);
  const coordinatesSupplied = data.latitude !== undefined || data.longitude !== undefined;
  const nextLatitude = data.latitude === undefined ? site.latitude : data.latitude;
  const nextLongitude = data.longitude === undefined ? site.longitude : data.longitude;
  const coordinatesChanged = coordinatesSupplied
    && (Number(nextLatitude) !== Number(site.latitude) || Number(nextLongitude) !== Number(site.longitude));
  const locationMetadataChanged = data.resolved_address !== undefined && (data.resolved_address ?? null) !== site.resolvedAddress
    || data.coordinate_source !== undefined && (data.coordinate_source ?? null) !== site.coordinateSource;
  const verificationRequested = coordinatesChanged || locationMetadataChanged || (data.location_confirmed === true && site.locationVerificationStatus !== 'verified');
  if (verificationRequested && (nextLatitude == null || nextLongitude == null || data.location_confirmed !== true)) {
    throw new HttpError(422, 'Confirm the exact work-site pin after changing coordinates.', { errors: { location_confirmed: ['Confirm the exact work-site pin after changing coordinates.'] } });
  }
  const { location_confirmed: _confirmed, location_change_reason: reason, ...input } = data;
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.companySite.update({
      where: { id: site.id },
      data: {
        ...toPrismaData(input),
        ...(verificationRequested ? {
          locationVerificationStatus: 'verified',
          locationVerifiedBy: req.managedCompanyActorId ?? req.user!.id,
          locationVerifiedAt: new Date(),
          coordinateSource: data.coordinate_source ?? site.coordinateSource ?? 'map_pin',
          locationRevision: { increment: 1 },
        } : {}),
      } as never,
    });
    if (verificationRequested) {
      await tx.companySiteLocationRevision.create({
        data: {
          siteId: row.id,
          companyId: row.companyId,
          employerUserId: row.employerUserId,
          changedBy: req.managedCompanyActorId ?? req.user!.id,
          revision: row.locationRevision,
          previousLatitude: site.latitude,
          previousLongitude: site.longitude,
          latitude: row.latitude,
          longitude: row.longitude,
          verificationStatus: row.locationVerificationStatus,
          coordinateSource: row.coordinateSource,
          resolvedAddress: row.resolvedAddress,
          reason: reason || (coordinatesChanged ? 'Work-site coordinates changed and confirmed.' : 'Existing work-site coordinates confirmed.'),
        },
      });
    }
    return row;
  });
  return res.json(serializeOut(updated, OUTPUT_JSON_FIELDS));
}

/** DELETE /employer/sites/:site */
export async function destroy(req: Request, res: Response) {
  const site = await prisma.companySite.findUnique({ where: { id: req.params.site } });
  if (!site) throw new HttpError(404, 'Site not found.');
  if (site.employerUserId !== req.user!.id) throw new HttpError(403, 'Forbidden.');

  // Preserve operational history while removing references to this master row.
  await prisma.$transaction([
    prisma.jobApplication.updateMany({ where: { siteId: site.id }, data: { siteId: null } }),
    prisma.jobOffer.updateMany({ where: { siteId: site.id }, data: { siteId: null } }),
    prisma.agreement.updateMany({ where: { siteId: site.id }, data: { siteId: null } }),
    prisma.attendanceRecord.updateMany({ where: { siteId: site.id }, data: { siteId: null } }),
    prisma.jobPost.updateMany({ where: { siteId: site.id }, data: { siteId: null } }),
    prisma.companySite.delete({ where: { id: site.id } }),
  ]);

  return res.json({ message: 'Site deleted successfully.' });
}
