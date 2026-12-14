import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

export const APPROVED_EMPLOYMENT_TEXT_VERSION = 'Employment Agreement.docx / SHA-256 BAF54B686594371E7D41D74FFA4186AF4298E3DD1D84D815C0E05BE6BCB3580C';

export interface EmploymentAgreementSnapshot {
  agreement_number: string;
  version: number;
  generated_at: string;
  company: { name: string; address: string; email?: string | null; phone?: string | null };
  employer: { name: string; designation?: string | null; email?: string | null; mobile?: string | null };
  associate: { name: string; employee_id: string; address?: string | null; email?: string | null; mobile?: string | null };
  job: { title: string; designation: string; employment_type: string; hiring_date: string; commencement_date: string; duty_hours?: string | null; shift_type?: string | null };
  site: { name: string; address: string };
  salary: Record<string, any>;
  legal_text_version: string;
}

const clauses: Array<[string, string[]]> = [
  ['1. COMMENCEMENT OF EMPLOYMENT', [
    'The Executive is hereby employed by the Company to render such services and to perform such tasks as may be assigned by the Company. The relationship between the Executive and the Company shall be governed as per the Company policies as updated from time to time and made available by the Company.',
    'The Company may, in its sole discretion, increase or reduce the duties, modify the location of work, title and job description of the Executive from time to time, and any such increase, reduction or modification shall not be deemed a termination of this Agreement.',
  ]],
  ['2. JOB TITLE', ['The position and designation are stated in the Employment Particulars section of this Agreement.']],
  ['3. LOCATION', ['The initial principal location at which the Executive shall perform services for the Company is stated in the Employment Particulars section and thereafter it may be at locations as may be identified and notified by the Company from time to time. The Company reserves the right to require the Executive to relocate and alter the place of work to any other location as the Company may deem fit and necessary for the effective performance of duties.']],
  ['4. SALARY', [
    'Cost to Company and the applicable earnings, deductions and employer contributions are detailed in Annexure A. The Annexure is an integral, versioned part of this Agreement.',
    'Any performance-linked compensation is payable only where it is expressly included in Annexure A and remains subject to the approved individual and organisation performance policy applicable to the stated period.',
  ]],
  ['5. PROBATION', ["The Executive shall initially be on probation for a period of Six months from the date of joining. This period may be extended at the discretion of the Company. During the probation period, Executive services may be terminated by the Management by providing 'Fifteen days' written notice or 'Fifteen days' Fixed Salary as per the then prevailing Salary structure/CTC in lieu of Notice thereof without assigning any reasons. Similarly, in case the Executive desires to resign, he/she shall serve on the Company 'Fifteen days' prior notice to enable the Company to effect a transition of Executive's responsibilities. In case of failure to serve the aforesaid notice, the Executive shall be liable to pay damages equivalent to 'Fifteen days' fixed salary as per the then prevailing Salary structure/CTC in lieu of the notice thereof."]],
  ['6. CONFIRMATION OF EMPLOYMENT', [
    'The Executive shall serve the Company as a full-time employee, with such duties and responsibilities as may be assigned by the Director/Authorized Signatory of the Company and as are normally associated with a position of that nature.',
    'The Executive shall devote his/her best efforts and all business time to the performance of duties under this Agreement and shall perform them faithfully, diligently and competently and in a manner consistent with the policies of the Company as determined from time to time.',
  ]],
  ['7. DEVOTION OF TIME TO EMPLOYMENT', ['The Executive shall devote her/his best efforts and substantially all of her/his working time in performing the duties. The Executive shall provide services during the normal business hours of the Company as determined by the Company. The Company may, however, require the Executive to attend to work even on non-working days and in such a case, the Executive will be duly compensated at the discretion of the Company.']],
  ['8. TERMINATION OF EMPLOYMENT', [
    "A. FOR CAUSE — The Company shall have the right to terminate this Agreement and the Executive's employment for cause, including breach of obligations under this Agreement or the non-disclosure/non-competition agreement; fraud, theft, gross malfeasance, criminal conduct, moral turpitude, sexual harassment, embezzlement or misappropriation; habitual use of drugs or intoxicants impairing duties; conduct inconsistent with the position that adversely affects the business or reputation; failure, refusal or neglect to perform duties after written notice and reasonable opportunity to cure; or breach of professional independence or conflict-of-interest standards.",
    'The Company shall not be obligated to make any further payment to the Executive other than accrued and unpaid base salary and expenses up to termination, or continue any benefit other than benefits accrued pursuant to a plan or by law.',
    "B. WITHOUT CAUSE — Management may terminate the employment of a confirmed Executive by giving 'Sixty Days' written notice or 'Sixty Days' Fixed Salary as per the then prevailing Salary structure/CTC in lieu of Notice thereof without assigning any reasons.",
    'C. RETIREMENT — The Executive will retire from the services of the Company on attaining the age of 58 years, or earlier if found unfit.',
  ]],
  ['9. COOPERATION', ["After notice of termination, the Executive shall cooperate with the Company, as requested, to effect a transition of responsibilities and to ensure that the Company is aware of all matters being handled by the Executive."]],
  ['10. SEPARATION', ['The Executive is required to submit a separation request through the authorised online portal or process. Separation shall be governed in accordance with the applicable Separation policy.']],
  ['11. RECOVERY', ['The Executive agrees and undertakes that in case of any surplus payment made to the account of the Executive, which he/she was not entitled to for any reason, the Executive shall return the same within 5 working days by an authorised payment mode. The Company may take action in case of reluctance, refusal or intentional delay in repayment.']],
  ['12. OPTION OF EXECUTIVE TO LEAVE THE COMPANY', ["Where the Executive has bound himself/herself by executing a Bond in favour of the Company, the Executive will be subject to its terms. Where no Bond has been executed or its period has expired, the confirmed Executive will serve Sixty Days' advance written notice to enable transition of responsibilities. Failure to serve the notice makes the Executive liable to pay damages equivalent to Sixty Days' fixed salary as per the then prevailing Salary structure/CTC in lieu of notice."]],
  ['13. INDEMNIFICATION', ["The Executive agrees to fully indemnify and hold the Company and its employees, directors and shareholders harmless from and against any loss, claim, damage or expense and all costs of prosecution or defence of rights hereunder arising from the Executive's breach or threatened breach of any covenant, including breach of confidentiality, fraud, negligence or wilful misconduct."]],
  ['14. COMPANY PROPERTY', ["The Executive shall maintain in good condition the Company's property entrusted for official use and return all such property before relinquishment of charge, failing which its cost may be recovered, besides any other action deemed fit."]],
  ['15. BORROWINGS/ACCEPTING GIFTS', ['The Executive shall not borrow or accept any money, gift, reward or compensation for personal gain from, or otherwise place himself/herself under pecuniary obligation to, any person or Client with whom he/she may have official dealings.']],
  ['16. MISCELLANEOUS', [
    'This Agreement shall be governed by and construed in accordance with Indian laws applicable to agreements made and performed in India.',
    'This Agreement contains a complete statement of the arrangements between the Company and the Executive with respect to its subject matter, supersedes previous agreements relating to its subject matter, and cannot be modified, amended or terminated orally. Amendments may be made if mutually agreed in writing. An executed Bond remains binding and supersedes conflicting terms of this Agreement.',
    'Any amendment, notice or other communication under this Agreement shall be in writing and considered given when received, whether delivered personally or by Registered AD Post with Return Receipt.',
    'Failure to insist upon strict adherence to a term shall not be considered a waiver. Any waiver must be in writing. Invalidity or unenforceability of one term shall not affect the remaining terms, which remain in force to the extent permitted by law.',
    'This Agreement is not assignable by either party except to a successor to the Company by merger, consolidation or acquisition of substantially all assets, provided the successor assumes the obligations. It binds and benefits permitted successors, heirs and legal representatives.',
  ]],
];

const ndaClauses: Array<[string, string]> = [
  ['1. NON-DISCLOSURE OF PROPRIETARY AND CONFIDENTIAL INFORMATION', "The Executive recognizes that systems, records, documents, client information, business information and other proprietary or confidential information owned, planned or developed by the Company are confidential and the property of the Company. The Executive shall use such information only in an authorised manner in the Company's interest, shall not disclose it during or after employment without prior written permission, and shall return all such materials and connected work product on request or termination. The duty to safeguard confidential information survives expiration or termination."],
  ['2. NON-COMPETITION', "The Executive shall not engage in a business similar to or in competition with the Company during employment, use the Company's confidential information after termination, solicit the Company's clients, employees or partners, disclose trade or technical secrets, or act contrary to the best interests of the Company. The Executive acknowledges that breach may cause irreparable damage and that the Company may seek injunctive relief and other remedies available in law."],
  ['3. USE', 'The Executive shall not use Company confidential and trade secret information except to the extent necessary to provide services or goods requested by the Company.'],
  ['4. ENFORCEMENT', 'If the Executive breaches this Agreement, the Company may enforce it in a court of competent jurisdiction and may seek injunctive relief and any other rights and remedies available in law or equity.'],
  ['5. OWNERSHIP', 'All work product and intellectual property conceived, developed, created, invented, contributed to or reduced to practice by the Executive in connection with Company assignments or projects shall be the sole property of the Company. The Executive irrevocably assigns to the Company all right, title and interest in such work product and intellectual property rights on a worldwide and perpetual basis.'],
  ['6. INDEMNIFICATION', 'The Executive agrees to pay liquidated damages as reasonably determined by the Company for violation of the covenants in this Agreement. This clause survives expiration or termination of employment.'],
  ['7. BINDING AGREEMENT', 'If any part of these promises is void for any reason, it may be severed without affecting the validity or enforceability of the balance.'],
  ['8. SEVERABILITY', 'If any provision is declared illegal, unenforceable or void, the Parties shall negotiate in good faith a legal substitute as nearly as possible consistent with the original intention. The remainder remains enforceable to the extent permitted by law.'],
  ['9. GOVERNING LAW AND JURISDICTION', 'This Agreement shall be construed and governed by the laws of India and shall be subject to the jurisdiction stated by the Company in the executed document.'],
];

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(date);
}

function decodeXml(value: string) {
  return value.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

function docxDocumentXml(buffer: Buffer): string {
  const eocd = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('Approved agreement template is not a valid DOCX archive.');
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  const entries = buffer.readUInt16LE(eocd + 10);
  let cursor = centralOffset;
  for (let index = 0; index < entries; index += 1) {
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');
    if (name === 'word/document.xml') {
      if (buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('Approved agreement document entry is invalid.');
      const localNameLength = buffer.readUInt16LE(localOffset + 26);
      const localExtraLength = buffer.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLength + localExtraLength;
      const compressed = buffer.subarray(start, start + compressedSize);
      return (method === 8 ? zlib.inflateRawSync(compressed) : compressed).toString('utf8');
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error('Approved agreement document.xml is missing.');
}

function approvedLegalParagraphs(): string[] {
  const candidates = [
    path.resolve(__dirname, '../documents/Employment Agreement.docx'),
    path.resolve(__dirname, '../../documents/Employment Agreement.docx'),
    path.resolve(__dirname, '../../../documents/Employment Agreement.docx'),
  ];
  const template = candidates.find(candidate => fs.existsSync(candidate));
  if (!template) {
    // Keep the local constants referenced for compiler hygiene, but fail closed instead of
    // silently substituting rewritten legal text when the approved asset is absent.
    void clauses; void ndaClauses;
    throw new Error('Approved Employment Agreement.docx is unavailable.');
  }
  const xml = docxDocumentXml(fs.readFileSync(template));
  return [...xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)]
    .map(match => [...match[0].matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map(text => decodeXml(text[1])).join('').trim())
    .filter(Boolean);
}

function renderApprovedClauseParagraphs(doc: PDFKit.PDFDocument, rows: string[]) {
  for (const text of rows) {
    const looksLikeHeading = /^\d+\.\s+[A-Z][A-Z /&-]+$/.test(text) || /^[A-C]\.\s+[A-Z][A-Z ]+$/.test(text);
    if (looksLikeHeading) title(doc, text);
    else paragraph(doc, text);
  }
}

function money(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00';
}

function paragraph(doc: PDFKit.PDFDocument, text: string, options: PDFKit.Mixins.TextOptions = {}) {
  doc.font('Helvetica').fontSize(9.5).fillColor('#172033').text(text, { align: 'justify', lineGap: 2.5, ...options }).moveDown(0.55);
}

function title(doc: PDFKit.PDFDocument, text: string) {
  doc.moveDown(0.4).font('Helvetica-Bold').fontSize(11).fillColor('#0f1e3c').text(text).moveDown(0.35);
}

function annexure(doc: PDFKit.PDFDocument, salary: Record<string, any>) {
  doc.addPage();
  doc.font('Helvetica-Bold').fontSize(15).fillColor('#0f1e3c').text('ANNEXURE A', { align: 'center' });
  doc.fontSize(10).text('Salary and Cost-to-Company Breakup', { align: 'center' }).moveDown(1);
  const components: any[] = Array.isArray(salary.components) ? salary.components.filter(row => row.enabled !== false) : [];
  const monthly = String(salary.payment_frequency ?? 'Monthly').toLowerCase() === 'monthly';
  const left = 48, widths = [28, 190, 105, 90, 90], rowHeight = 26;
  const headers = ['#', 'Component', 'Category / Remarks', monthly ? 'INR (PM)' : 'INR / Period', monthly ? 'INR (PA)' : 'Annual'];
  const drawRow = (values: string[], header = false) => {
    if (doc.y + rowHeight > doc.page.height - 70) doc.addPage();
    const y = doc.y;
    let x = left;
    values.forEach((value, index) => {
      doc.rect(x, y, widths[index], rowHeight).fillAndStroke(header ? '#0f1e3c' : '#ffffff', '#cbd5e1');
      doc.fillColor(header ? '#ffffff' : '#172033').font(header ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.5)
        .text(value, x + 4, y + 5, { width: widths[index] - 8, height: rowHeight - 8, ellipsis: true, align: index >= 3 ? 'right' : 'left' });
      x += widths[index];
    });
    doc.y = y + rowHeight;
  };
  drawRow(headers, true);
  components.forEach((component, index) => {
    const perPeriod = component.monthly_amount ?? component.fixed_amount ?? 0;
    const annual = monthly ? Number(perPeriod) * 12 : 0;
    const remark = component.calculation_type === 'percentage'
      ? `${component.percentage ?? 0}% of ${String(component.percentage_basis ?? '').replaceAll('_', ' ')}`
      : String(component.category ?? '').replaceAll('_', ' ');
    drawRow([String(index + 1), String(component.name ?? component.code), remark, money(perPeriod), monthly ? money(annual) : 'Not calculated']);
  });
  doc.moveDown(0.7);
  const summary: Array<[string, unknown]> = [
    ['Gross Earnings', salary.gross_monthly ?? salary.gross_per_period],
    ['Employee Deductions', salary.deductions_monthly ?? salary.deductions_per_period],
    ['Net / In-hand Wages', salary.net_monthly ?? salary.net_per_period],
    ['Employer Contributions', salary.employer_contributions_monthly ?? salary.employer_contributions_per_period],
    ['Employer Cost / CTC per Period', salary.employer_cost_monthly ?? salary.employer_cost_per_period],
    ['Annual CTC', monthly ? salary.annual_ctc : 'Not calculated for this frequency'],
  ];
  summary.forEach(([label, value]) => doc.font('Helvetica-Bold').fontSize(9).fillColor('#172033').text(`${label}: `, { continued: true }).font('Helvetica').text(typeof value === 'string' && value.startsWith('Not ') ? value : `INR ${money(value)}`));
  doc.moveDown().fontSize(8).fillColor('#475569').text(`Salary revision: ${salary.salary_revision_version ?? salary.version ?? 1} · Effective from: ${salary.effective_from ? formatDate(salary.effective_from) : 'As stated in the agreement'} · Calculation version: ${salary.calculation_version ?? 'legacy'}`);
}

export function generateEmploymentAgreementPdf(data: EmploymentAgreementSnapshot): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 48, right: 48, bottom: 54, left: 48 }, bufferPages: true, info: { Title: data.agreement_number, Author: data.company.name, Subject: 'Employment Agreement with Annexure A' } });
    const chunks: Buffer[] = [];
    doc.on('data', chunk => chunks.push(Buffer.from(chunk)));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    doc.font('Helvetica-Bold').fontSize(17).fillColor('#0f1e3c').text('EMPLOYMENT AGREEMENT', { align: 'center' });
    doc.font('Helvetica').fontSize(8).fillColor('#475569').text(`${data.agreement_number} · Version ${data.version}`, { align: 'center' }).moveDown(1.3);
    paragraph(doc, `This Agreement is made and executed on ${formatDate(data.generated_at)} by and between ${data.company.name}, having its address at ${data.company.address} (the “Company”), and ${data.associate.name}, Associate Employee ID ${data.associate.employee_id}${data.associate.address ? `, residing at ${data.associate.address}` : ''} (the “Executive”).`);
    paragraph(doc, 'WHEREAS the Company is desirous of employing the Executive and the Executive wishes to accept employment with the Company on the terms and subject to the conditions set forth in this Agreement.');
    title(doc, 'EMPLOYMENT PARTICULARS');
    const particulars = [
      ['Company', data.company.name], ['Company address', data.company.address], ['Employer / authorised contact', `${data.employer.name}${data.employer.designation ? ` · ${data.employer.designation}` : ''}`],
      ['Associate', `${data.associate.name} (${data.associate.employee_id})`], ['Job title', data.job.title], ['Designation', data.job.designation],
      ['Employment type', data.job.employment_type], ['Hiring date', formatDate(data.job.hiring_date)], ['Commencement date', formatDate(data.job.commencement_date)],
      ['Allocated site', `${data.site.name} · ${data.site.address}`], ['Shift / duty hours', [data.job.shift_type, data.job.duty_hours].filter(Boolean).join(' · ') || 'As notified'],
    ];
    particulars.forEach(([label, value]) => doc.font('Helvetica-Bold').fontSize(9).fillColor('#172033').text(`${label}: `, { continued: true }).font('Helvetica').text(value));
    doc.moveDown();
    const approved = approvedLegalParagraphs();
    const employmentStart = approved.findIndex(text => text === '1. COMMENCEMENT OF EMPLOYMENT');
    const annexureStart = approved.findIndex(text => text === 'ANNEXURE-A');
    const ndaStart = approved.findIndex(text => text === '1. NON-DISCLOSURE OF PROPRIETARY AND CONFIDENTIAL INFORMATION');
    const witness = approved.findIndex(text => text.startsWith('In WITNESS WHEREOF'));
    if (employmentStart < 0 || annexureStart <= employmentStart || ndaStart < 0) throw new Error('Approved agreement clause boundaries are unavailable.');
    renderApprovedClauseParagraphs(doc, approved.slice(employmentStart, annexureStart));
    annexure(doc, data.salary);
    doc.addPage();
    doc.font('Helvetica-Bold').fontSize(14).fillColor('#0f1e3c').text('NON-DISCLOSURE / NON-COMPETITION TERMS', { align: 'center' }).moveDown(1);
    renderApprovedClauseParagraphs(doc, approved.slice(ndaStart, witness > ndaStart ? witness : approved.length));
    title(doc, 'ACCEPTANCE AND SIGNATURES');
    paragraph(doc, `The parties confirm that they have reviewed this Agreement, Annexure A and the approved legal terms identified as ${data.legal_text_version}.`);
    doc.moveDown(2);
    const signatureY = doc.y;
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#172033').text(`For ${data.company.name}`, 48, signatureY, { width: 230 });
    doc.text('Executive / Associate', 320, signatureY, { width: 220 });
    doc.moveTo(48, signatureY + 58).lineTo(260, signatureY + 58).stroke('#64748b');
    doc.moveTo(320, signatureY + 58).lineTo(540, signatureY + 58).stroke('#64748b');
    doc.font('Helvetica').fontSize(8).text('Authorised Signatory · Date', 48, signatureY + 64, { width: 230 });
    doc.text(`${data.associate.name} · ${data.associate.employee_id} · Date`, 320, signatureY + 64, { width: 220 });

    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      doc.font('Helvetica').fontSize(7).fillColor('#64748b').text(`${data.agreement_number} · v${data.version} · Page ${i + 1} of ${range.count}`, 48, doc.page.height - 36, { width: doc.page.width - 96, align: 'center' });
    }
    doc.end();
  });
}
