const mongoose = require('mongoose');
const Application = require('../models/Application');
const Job = require('../models/Job');
const Notification = require('../models/Notification');
const { sanitizeString, isValidEmail, isValidHttpUrl } = require('../middleware/validate');
const { AppError } = require('../middleware/errorHandler');

const VALID_STATUSES = ['Applied', 'In Review', 'Interview', 'Offer', 'Rejected'];

async function listApplications(req, res, next) {
  try {
    const filter = {
      $or: [
        { user: req.user._id },
        { applicantEmail: req.user.email }
      ]
    };

    if (req.query.status && VALID_STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }

    const applications = await Application.find(filter).sort({ createdAt: -1 });
    res.json({
      success: true,
      count: applications.length,
      applications: applications.map(a => a.toJSON())
    });
  } catch (err) {
    next(err);
  }
}

async function createApplication(req, res, next) {
  try {
    const jobId = sanitizeString(req.body.jobId, 100);
    const applicantName = sanitizeString(req.body.applicantName, 120);
    const applicantEmail = sanitizeString(req.body.applicantEmail, 160).toLowerCase();
    const portfolioUrl = sanitizeString(req.body.portfolioUrl, 400);
    const resumeName = sanitizeString(req.body.resumeName, 200);
    const note = sanitizeString(req.body.note, 2000);

    if (!jobId) throw new AppError(400, 'Job identifier is required');
    if (applicantName.length < 2) throw new AppError(400, 'Full name must be at least 2 characters');
    if (!isValidEmail(applicantEmail)) throw new AppError(400, 'Please enter a valid email address');
    if (!isValidHttpUrl(portfolioUrl)) throw new AppError(400, 'Portfolio URL must start with http:// or https://');

    let job = null;
    if (mongoose.Types.ObjectId.isValid(jobId)) {
      job = await Job.findById(jobId);
    }
    if (!job) {
      job = await Job.findOne({ legacyId: jobId });
    }
    if (!job) {
      throw new AppError(404, 'The selected job opening was not found');
    }
    if (job.status !== 'active' || (job.expiresAt && Date.now() > new Date(job.expiresAt).getTime())) {
      throw new AppError(400, 'This job opening is closed or expired');
    }

    const existing = await Application.findOne({ job: job._id, applicantEmail });
    if (existing) {
      throw new AppError(409, 'You have already applied to this role with this email address');
    }

    const application = await Application.create({
      job: job._id,
      user: req.user ? req.user._id : null,
      role: job.title,
      company: job.company,
      location: job.location,
      workModel: job.workModel,
      salaryMin: job.salaryMin,
      salaryMax: job.salaryMax,
      applicantName,
      applicantEmail,
      portfolioUrl,
      resumeName,
      note,
      status: 'Applied',
      statusDetail: 'Application submitted',
      interviewer: job.hiringManager?.name || '',
      timeline: [{ status: 'Applied', note: 'Application submitted' }]
    });

    if (req.user) {
      await Notification.create({
        user: req.user._id,
        title: 'Application submitted',
        body: `Applied for ${job.title} at ${job.company}.`,
        type: 'success',
        link: 'applications.html'
      });
    }

    res.status(201).json({
      success: true,
      application: application.toJSON()
    });
  } catch (err) {
    next(err);
  }
}

async function updateApplicationStatus(req, res, next) {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) throw new AppError(404, 'Application not found');

    const ownsById = application.user && application.user.toString() === req.user._id.toString();
    const ownsByEmail = application.applicantEmail === req.user.email;
    if (!ownsById && !ownsByEmail) {
      throw new AppError(403, 'You do not have permission to update this application');
    }

    const status = sanitizeString(req.body.status, 40);
    if (!VALID_STATUSES.includes(status)) {
      throw new AppError(400, `Status must be one of: ${VALID_STATUSES.join(', ')}`);
    }

    const note = sanitizeString(req.body.statusDetail || req.body.note, 300);
    application.status = status;
    if (note) application.statusDetail = note;
    application.timeline.push({ status, note: note || `Moved to ${status}` });
    await application.save();

    await Notification.create({
      user: req.user._id,
      title: `Application updated: ${status}`,
      body: `${application.role} at ${application.company} is now "${status}".`,
      type: 'info',
      link: 'applications.html'
    });

    res.json({
      success: true,
      application: application.toJSON()
    });
  } catch (err) {
    next(err);
  }
}

async function deleteApplication(req, res, next) {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) throw new AppError(404, 'Application not found');

    const ownsById = application.user && application.user.toString() === req.user._id.toString();
    const ownsByEmail = application.applicantEmail === req.user.email;
    if (!ownsById && !ownsByEmail) {
      throw new AppError(403, 'You do not have permission to withdraw this application');
    }

    await application.deleteOne();
    res.json({
      success: true,
      message: 'Application withdrawn'
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listApplications,
  createApplication,
  updateApplicationStatus,
  deleteApplication
};
