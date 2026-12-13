const mongoose = require('mongoose');
const Job = require('../models/Job');
const JobReport = require('../models/JobReport');
const CandidateProfile = require('../models/CandidateProfile');
const Notification = require('../models/Notification');
const { registerSSEClient, broadcastSSE, getLastUpdated } = require('../utils/sse');
const { sanitizeString, sanitizeStringArray } = require('../middleware/validate');
const { AppError } = require('../middleware/errorHandler');

const SIMULATION_POOL = [
  {
    title: 'Senior Product Designer (Mobile & Interactions)',
    company: 'Linear',
    companyLogoText: 'LN',
    companyColor: '#5E6AD2',
    location: 'San Francisco, CA (or Remote)',
    workModel: 'Remote',
    jobType: 'Full-Time',
    department: 'Design & Creative',
    experience: 'Senior (5+ yrs)',
    salaryMin: 195000,
    salaryMax: 245000,
    equity: '0.25% - 0.45%',
    bonus: '$20,000 Sign-on',
    matchScore: 95,
    skills: ['Figma', 'Mobile UI', 'Interaction Design', 'Prototyping', 'Design Systems'],
    description: 'Linear is searching for a Senior Product Designer dedicated to the mobile workflow experience across iOS and Android.'
  },
  {
    title: 'Principal Distributed Systems Engineer',
    company: 'Vercel',
    companyLogoText: 'VC',
    companyColor: '#111827',
    location: 'Remote (Global)',
    workModel: 'Remote',
    jobType: 'Full-Time',
    department: 'Engineering',
    experience: 'Lead/Staff (8+ yrs)',
    salaryMin: 225000,
    salaryMax: 290000,
    equity: '0.30% - 0.55%',
    bonus: 'Annual Performance',
    matchScore: 94,
    skills: ['Rust', 'Go', 'Edge Computing', 'Distributed Systems'],
    description: 'Lead the architecture of low-latency Edge compute nodes and multi-region routing fabrics.'
  },
  {
    title: 'Staff AI Interaction & Evaluation Engineer',
    company: 'Anthropic AI',
    companyLogoText: 'AN',
    companyColor: '#D97706',
    location: 'San Francisco, CA (or Remote)',
    workModel: 'Remote',
    jobType: 'Full-Time',
    department: 'AI & Data',
    experience: 'Lead/Staff (6+ yrs)',
    salaryMin: 230000,
    salaryMax: 310000,
    equity: '0.35% - 0.60%',
    bonus: '$30,000 Sign-on',
    matchScore: 96,
    skills: ['Python', 'LLM Evaluation', 'TypeScript', 'Human Factors'],
    description: 'Design and evaluate multi-step conversational workflows and human-in-the-loop alignment evaluations.'
  }
];
let simIndex = 0;

function isExpiredDoc(job) {
  if (!job) return false;
  if (job.status === 'expired' || job.status === 'closed') return true;
  if (job.expiresAt && Date.now() > new Date(job.expiresAt).getTime()) return true;
  return false;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getAgeHoursFromJob(job) {
  const label = String(job.postedTime || '').toLowerCase();
  if (label.includes('just now') || label.includes('min')) return 0.1;
  const h = label.match(/(\d+)\s*hour/);
  if (h) return Number(h[1]);
  const d = label.match(/(\d+)\s*day/);
  if (d) return Number(d[1]) * 24;
  if (job.postedTimestamp) {
    const diff = (Date.now() - Number(job.postedTimestamp)) / 3600000;
    if (diff >= 0 && diff < 24 * 365) return diff;
  }
  return 48;
}

async function listJobs(req, res, next) {
  try {
    const {
      keyword = '',
      location = '',
      workModel = '',
      jobType = '',
      department = '',
      experience = '',
      minSalary = '0',
      datePosted = '',
      skill = '',
      company = '',
      includeExpired = 'false',
      sort = 'recent',
      page = '1',
      limit = '100'
    } = req.query;

    const query = {};
    const andConditions = [];

    if (String(includeExpired).toLowerCase() !== 'true') {
      andConditions.push({
        status: 'active',
        $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }]
      });
    }

    if (keyword.trim()) {
      const rx = new RegExp(escapeRegex(keyword.trim()), 'i');
      andConditions.push({
        $or: [
          { title: rx },
          { company: rx },
          { description: rx },
          { department: rx },
          { skills: rx }
        ]
      });
    }

    if (location.trim()) {
      const loc = location.trim();
      const rx = new RegExp(escapeRegex(loc), 'i');
      if (loc.toLowerCase() === 'remote' || loc.toLowerCase() === 'remote only') {
        andConditions.push({ $or: [{ workModel: /remote/i }, { location: /remote/i }] });
      } else {
        andConditions.push({ location: rx });
      }
    }

    if (workModel.trim()) {
      query.workModel = new RegExp(escapeRegex(workModel.trim()), 'i');
    }
    if (jobType.trim()) {
      query.jobType = new RegExp(`^${escapeRegex(jobType.trim())}$`, 'i');
    }
    if (department.trim()) {
      query.department = new RegExp(escapeRegex(department.trim()), 'i');
    }
    if (experience.trim()) {
      query.experience = new RegExp(escapeRegex(experience.trim()), 'i');
    }
    if (company.trim()) {
      query.company = new RegExp(`^${escapeRegex(company.trim())}$`, 'i');
    }
    if (skill.trim()) {
      query.skills = new RegExp(`^${escapeRegex(skill.trim())}$`, 'i');
    }

    const minSalNum = Number(minSalary) || 0;
    if (minSalNum > 0) {
      query.salaryMax = { $gte: minSalNum };
    }

    if (andConditions.length > 0) {
      query.$and = andConditions;
    }

    const sortMap = {
      recent: { postedTimestamp: -1, createdAt: -1 },
      salary: { salaryMax: -1, salaryMin: -1 },
      match: { matchScore: -1, postedTimestamp: -1 }
    };
    const sortOrder = sortMap[sort] || sortMap.recent;

    let jobs = await Job.find(query).sort(sortOrder);

    if (datePosted) {
      const maxHours = datePosted === '24h' ? 24 : (datePosted === '3d' ? 72 : 168);
      jobs = jobs.filter(j => getAgeHoursFromJob(j) <= maxHours);
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 100));
    const total = jobs.length;
    const totalPages = Math.max(1, Math.ceil(total / limitNum));
    const paginated = jobs.slice((pageNum - 1) * limitNum, pageNum * limitNum);

    res.json({
      success: true,
      count: paginated.length,
      total,
      page: pageNum,
      totalPages,
      lastUpdated: getLastUpdated(),
      jobs: paginated.map(j => j.toJSON())
    });
  } catch (err) {
    next(err);
  }
}

async function getJobById(req, res, next) {
  try {
    const { id } = req.params;
    let job = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      job = await Job.findById(id);
    }
    if (!job) {
      job = await Job.findOne({ legacyId: id });
    }
    if (!job) {
      throw new AppError(404, 'Job listing not found');
    }
    res.json({ success: true, job: job.toJSON() });
  } catch (err) {
    next(err);
  }
}

async function streamJobs(req, res, next) {
  try {
    const jobs = await Job.find({ status: 'active' }).sort({ postedTimestamp: -1, createdAt: -1 }).limit(100);
    registerSSEClient(req, res, {
      count: jobs.length,
      jobs: jobs.map(j => j.toJSON())
    });
  } catch (err) {
    next(err);
  }
}

async function createJob(req, res, next) {
  try {
    const title = sanitizeString(req.body.title, 160);
    const company = sanitizeString(req.body.company, 120);
    const location = sanitizeString(req.body.location, 160);
    const department = sanitizeString(req.body.department, 80) || 'Engineering';
    const workModel = ['Remote', 'Hybrid', 'On-site'].includes(req.body.workModel) ? req.body.workModel : 'Remote';
    const jobType = ['Full-Time', 'Part-Time', 'Contract', 'Internship'].includes(req.body.jobType) ? req.body.jobType : 'Full-Time';
    const experience = sanitizeString(req.body.experience, 80) || 'Senior (4+ yrs)';
    const salaryMin = Number(req.body.salaryMin) || 0;
    const salaryMax = Number(req.body.salaryMax) || 0;
    const description = sanitizeString(req.body.description, 5000);
    const skills = Array.isArray(req.body.skills)
      ? sanitizeStringArray(req.body.skills, 20, 60)
      : sanitizeString(req.body.skills || '', 400).split(',').map(s => s.trim()).filter(Boolean);

    if (!title || !company || !location || description.length < 10) {
      throw new AppError(400, 'Title, company, location, and description (10+ characters) are required');
    }
    if (salaryMax < salaryMin) {
      throw new AppError(400, 'Maximum salary must be greater than or equal to minimum salary');
    }

    const job = await Job.create({
      title,
      company,
      companyLogoText: company.slice(0, 2).toUpperCase(),
      companyColor: sanitizeString(req.body.companyColor, 20) || '#122C51',
      location,
      workModel,
      jobType,
      department,
      experience,
      salaryMin,
      salaryMax,
      equity: sanitizeString(req.body.equity, 60),
      bonus: sanitizeString(req.body.bonus, 60),
      postedTime: 'Just now',
      postedTimestamp: Date.now(),
      verifiedCompany: false,
      verifiedHuman: false,
      isNewListing: true,
      status: 'active',
      skills,
      description,
      responsibilities: sanitizeStringArray(req.body.responsibilities, 15, 300),
      qualifications: sanitizeStringArray(req.body.qualifications, 15, 300),
      perks: sanitizeStringArray(req.body.perks, 15, 300),
      createdBy: req.user ? req.user._id : null
    });

    const json = job.toJSON();
    broadcastSSE('job_added', json);

    res.status(201).json({
      success: true,
      job: json
    });
  } catch (err) {
    next(err);
  }
}

async function simulateJob(_req, res, next) {
  try {
    const template = SIMULATION_POOL[simIndex % SIMULATION_POOL.length];
    simIndex += 1;

    const job = await Job.create({
      ...template,
      postedTime: 'Just now',
      postedTimestamp: Date.now(),
      isNewListing: true,
      verifiedCompany: false,
      verifiedHuman: true,
      status: 'active'
    });

    const json = job.toJSON();
    broadcastSSE('job_added', json);
    const totalCount = await Job.countDocuments({ status: 'active' });

    res.json({
      success: true,
      message: 'Simulated live opening created and broadcast',
      job: json,
      totalCount
    });
  } catch (err) {
    next(err);
  }
}

async function updateJob(req, res, next) {
  try {
    const job = await Job.findById(req.params.id);
    if (!job) throw new AppError(404, 'Job listing not found');

    if (job.createdBy && job.createdBy.toString() !== req.user._id.toString()) {
      throw new AppError(403, 'You do not have permission to edit this job');
    }

    const allowedFields = ['title', 'location', 'workModel', 'jobType', 'department', 'experience', 'salaryMin', 'salaryMax', 'description', 'status'];
    allowedFields.forEach(field => {
      if (req.body[field] !== undefined) {
        job[field] = req.body[field];
      }
    });
    if (Array.isArray(req.body.skills)) {
      job.skills = sanitizeStringArray(req.body.skills, 20, 60);
    }

    await job.save();
    res.json({ success: true, job: job.toJSON() });
  } catch (err) {
    next(err);
  }
}

async function deleteJob(req, res, next) {
  try {
    const job = await Job.findById(req.params.id);
    if (!job) throw new AppError(404, 'Job listing not found');

    if (job.createdBy && job.createdBy.toString() !== req.user._id.toString()) {
      throw new AppError(403, 'You do not have permission to delete this job');
    }

    const title = job.title;
    const id = job._id.toString();
    await job.deleteOne();
    broadcastSSE('job_removed', { id, title });

    res.json({ success: true, message: 'Job listing deleted' });
  } catch (err) {
    next(err);
  }
}

async function reportJob(req, res, next) {
  try {
    const { id } = req.params;
    let job = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      job = await Job.findById(id);
    }
    if (!job) job = await Job.findOne({ legacyId: id });
    if (!job) throw new AppError(404, 'Job listing not found');

    const reason = sanitizeString(req.body.reason, 200);
    const details = sanitizeString(req.body.details, 1000);
    if (!reason) {
      throw new AppError(400, 'Please select a reason for reporting this listing');
    }

    const report = await JobReport.create({
      job: job._id,
      user: req.user ? req.user._id : null,
      reason,
      details
    });

    if (req.user) {
      await Notification.create({
        user: req.user._id,
        title: 'Job report submitted',
        body: `Reported "${job.title}" (${reason}).`,
        type: 'info'
      });
    }

    res.status(201).json({
      success: true,
      report: report.toJSON()
    });
  } catch (err) {
    next(err);
  }
}

async function getRecommendations(req, res, next) {
  try {
    let skills = [];
    if (req.query.skills) {
      skills = String(req.query.skills).split(',').map(s => s.trim()).filter(Boolean);
    } else if (req.user) {
      const profile = await CandidateProfile.findOne({ user: req.user._id });
      if (profile && Array.isArray(profile.skills)) {
        skills = profile.skills;
      }
    }

    const skillLower = new Set(skills.map(s => s.toLowerCase()));
    if (skillLower.size === 0) {
      return res.json({ success: true, items: [], userSkills: [] });
    }

    const jobs = await Job.find({ status: 'active' }).sort({ postedTimestamp: -1 });
    const items = jobs
      .filter(j => !isExpiredDoc(j))
      .map(job => {
        const matchedSkills = (job.skills || []).filter(s => skillLower.has(s.toLowerCase()));
        return { job: job.toJSON(), matchedSkills };
      })
      .filter(entry => entry.matchedSkills.length > 0)
      .sort((a, b) => b.matchedSkills.length - a.matchedSkills.length)
      .slice(0, 6);

    res.json({
      success: true,
      items,
      userSkills: skills
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listJobs,
  getJobById,
  streamJobs,
  createJob,
  simulateJob,
  updateJob,
  deleteJob,
  reportJob,
  getRecommendations
};
