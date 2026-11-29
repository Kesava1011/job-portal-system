const path = require('path');
const fs = require('fs');
const config = require('../config/config');
const { createPdfFromText, getValidPdfBufferFromBuffer } = require('./pdfGenerator');

const UPLOADS_DIR = config.uploadDir;

/**
 * Resolves a stored file URL safely inside the uploads directory, preventing path traversal.
 * Returns null if the input is empty or invalid.
 */
function resolveSafeUploadPath(fileUrl) {
  if (!fileUrl || typeof fileUrl !== 'string') return null;
  let cleanPath = fileUrl.trim();
  if (cleanPath.includes('/uploads/')) {
    cleanPath = cleanPath.split('/uploads/').pop();
  } else if (cleanPath.includes('\\uploads\\')) {
    cleanPath = cleanPath.split('\\uploads\\').pop();
  } else {
    cleanPath = cleanPath.replace(/^[/\\]+uploads[/\\]+/, '').replace(/^[/\\]+/, '');
  }

  const safeFilename = path.basename(cleanPath);
  if (!safeFilename || safeFilename === '.' || safeFilename === '..') {
    return null;
  }

  const fullPath = path.resolve(UPLOADS_DIR, safeFilename);
  if (!fullPath.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }
  return fullPath;
}

/**
 * Generates a structured plain-text resume representation from builder JSON and seeker profile.
 */
function generateResumeText(resume, seeker = {}) {
  let data = {};
  if (resume.resume_data) {
    try {
      data = typeof resume.resume_data === 'string' ? JSON.parse(resume.resume_data) : resume.resume_data;
    } catch {
      data = {};
    }
  }

  const p = data.personalInfo || {};
  const name = p.fullName || `${seeker.first_name || ''} ${seeker.last_name || ''}`.trim() || resume.title || 'Candidate Resume';
  const email = p.email || seeker.email || seeker.candidate_email || '';
  const phone = p.phone || seeker.phone || '';
  const loc = p.location || seeker.location || '';
  const headline = p.headline || seeker.headline || '';
  const obj = data.careerObjective || seeker.bio || '';
  const skills = Array.isArray(data.skills) ? data.skills : [];
  const exp = Array.isArray(data.experience) ? data.experience : [];
  const edu = Array.isArray(data.education) ? data.education : [];
  const proj = Array.isArray(data.projects) ? data.projects : [];
  const certs = Array.isArray(data.certifications) ? data.certifications : [];
  const ach = Array.isArray(data.achievements) ? data.achievements : [];
  const langs = Array.isArray(data.languages) ? data.languages : [];

  let content = `================================================================================\n`;
  content += `CANDIDATE RESUME: ${name.toUpperCase()}\n`;
  if (headline) content += `${headline}\n`;
  const contactParts = [];
  if (email) contactParts.push(`Email: ${email}`);
  if (phone) contactParts.push(`Phone: ${phone}`);
  if (loc) contactParts.push(`Location: ${loc}`);
  if (contactParts.length > 0) content += `${contactParts.join(' | ')}\n`;
  content += `================================================================================\n\n`;

  if (obj) {
    content += `PROFESSIONAL SUMMARY:\n--------------------\n${obj}\n\n`;
  }

  if (skills.length > 0) {
    content += `KEY TECHNICAL SKILLS:\n---------------------\n${skills.join(', ')}\n\n`;
  }

  if (exp.length > 0) {
    content += `PROFESSIONAL EXPERIENCE:\n------------------------\n`;
    for (const item of exp) {
      content += `• ${item.title || 'Position'} | ${item.company || 'Company'}${item.dates ? ` (${item.dates})` : ''}\n`;
      if (item.location) content += `  Location: ${item.location}\n`;
      if (item.description) content += `  Summary: ${item.description}\n`;
      content += `\n`;
    }
  }

  if (edu.length > 0) {
    content += `EDUCATION:\n----------\n`;
    for (const item of edu) {
      content += `• ${item.degree || 'Degree'} - ${item.institution || 'Institution'}${item.years ? ` (${item.years})` : ''}\n`;
      if (item.field) content += `  Field of Study: ${item.field}\n`;
      if (item.grade) content += `  Grade/GPA: ${item.grade}\n`;
      content += `\n`;
    }
  }

  if (proj.length > 0) {
    content += `KEY PROJECTS:\n-------------\n`;
    for (const item of proj) {
      content += `• ${item.title || 'Project'}\n`;
      if (item.tech) content += `  Tech Stack: ${item.tech}\n`;
      if (item.description) content += `  Description: ${item.description}\n`;
      if (item.url) content += `  Link: ${item.url}\n`;
      content += `\n`;
    }
  }

  if (certs.length > 0) {
    content += `CERTIFICATIONS:\n---------------\n`;
    for (const item of certs) {
      content += `• ${typeof item === 'string' ? item : `${item.name || ''}${item.issuer ? ` - ${item.issuer}` : ''}${item.date ? ` (${item.date})` : ''}`}\n`;
    }
    content += `\n`;
  }

  if (ach.length > 0) {
    content += `HONORS & ACHIEVEMENTS:\n----------------------\n`;
    for (const item of ach) {
      content += `• ${item}\n`;
    }
    content += `\n`;
  }

  if (langs.length > 0) {
    content += `LANGUAGES:\n----------\n${langs.join(', ')}\n\n`;
  }

  return content;
}

/**
 * Encodes a newly uploaded file on disk to base64 for durable DB persistence.
 */
function readUploadedFileBase64(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath).toString('base64');
}

function getMimeTypeForExt(ext) {
  if (ext === '.docx') {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (ext === '.doc') {
    return 'application/msword';
  }
  return 'application/pdf';
}

/**
 * Resolves a resume file from disk, base64 DB backup, or resume builder JSON,
 * and streams it with safe headers for inline view or attachment download.
 */
function sendResumeBinaryResponse({
  res,
  fileUrl,
  fileData,
  resumeData,
  resumeTitle,
  seekerContext = {},
  disposition = 'attachment',
  notFoundMessage = 'Resume file is not available for this record.',
}) {
  const safePath = resolveSafeUploadPath(fileUrl);
  let fileBuffer = null;
  let ext = safePath ? path.extname(safePath).toLowerCase() : '';

  if (safePath && fs.existsSync(safePath)) {
    fileBuffer = fs.readFileSync(safePath);
  } else if (fileData) {
    fileBuffer = Buffer.from(fileData, 'base64');
    if (!ext && resumeTitle) {
      ext = path.extname(resumeTitle).toLowerCase();
    }
    // Best-effort restore onto disk cache
    if (safePath) {
      try {
        if (!fs.existsSync(UPLOADS_DIR)) {
          fs.mkdirSync(UPLOADS_DIR, { recursive: true });
        }
        fs.writeFileSync(safePath, fileBuffer);
      } catch {
        // Non-fatal if container filesystem is read-only
      }
    }
  } else if (resumeData) {
    const generatedText = generateResumeText({ resume_data: resumeData, title: resumeTitle }, seekerContext);
    fileBuffer = createPdfFromText(generatedText);
    ext = '.pdf';
  } else {
    return res.status(404).json({ success: false, message: notFoundMessage });
  }

  ext = ext || '.pdf';
  const defaultTitle = `${seekerContext.first_name || 'candidate'}${seekerContext.last_name ? `_${seekerContext.last_name}` : ''}_resume`;
  const baseTitle = (resumeTitle || defaultTitle).replace(/\.[^/.]+$/, '');
  const safeTitle = baseTitle.replace(/[^a-zA-Z0-9_-]/g, '_') || 'resume';
  const fileName = `${safeTitle}${ext}`;

  const outputBuffer = ext === '.pdf' ? getValidPdfBufferFromBuffer(fileBuffer) : fileBuffer;
  res.setHeader('Content-Type', getMimeTypeForExt(ext));
  res.setHeader('Content-Disposition', `${disposition}; filename="${fileName}"`);
  res.setHeader('Content-Length', outputBuffer.length);
  return res.end(outputBuffer);
}

module.exports = {
  UPLOADS_DIR,
  resolveSafeUploadPath,
  generateResumeText,
  readUploadedFileBase64,
  sendResumeBinaryResponse,
};
