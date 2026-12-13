const Job = require('../models/Job');
const { AppError } = require('../middleware/errorHandler');

function aggregateCompanies(jobs) {
  const map = new Map();
  jobs.forEach(job => {
    const key = job.company;
    if (!map.has(key)) {
      map.set(key, {
        name: job.company,
        logoText: job.companyLogoText || job.company.slice(0, 2).toUpperCase(),
        color: job.companyColor || '#122C51',
        verifiedCompany: Boolean(job.verifiedCompany),
        locations: new Set(),
        departments: new Set(),
        workModels: new Set(),
        perks: new Set(),
        jobs: []
      });
    }
    const entry = map.get(key);
    if (job.verifiedCompany) entry.verifiedCompany = true;
    if (job.location) entry.locations.add(job.location);
    if (job.department) entry.departments.add(job.department);
    if (job.workModel) entry.workModels.add(job.workModel);
    (job.perks || []).forEach(p => entry.perks.add(p));
    entry.jobs.push(job.toJSON());
  });

  return [...map.values()].map(c => ({
    name: c.name,
    logoText: c.logoText,
    color: c.color,
    verifiedCompany: c.verifiedCompany,
    openRoles: c.jobs.filter(j => j.status === 'active').length,
    totalRoles: c.jobs.length,
    locations: [...c.locations],
    departments: [...c.departments],
    workModels: [...c.workModels],
    perks: [...c.perks],
    jobs: c.jobs
  }));
}

async function listCompanies(_req, res, next) {
  try {
    const jobs = await Job.find({ status: 'active' }).sort({ postedTimestamp: -1 });
    const companies = aggregateCompanies(jobs).sort((a, b) => a.name.localeCompare(b.name));
    res.json({ success: true, count: companies.length, companies });
  } catch (err) {
    next(err);
  }
}

async function getCompanyByName(req, res, next) {
  try {
    const rawName = decodeURIComponent(req.params.name || '').trim();
    if (!rawName) throw new AppError(400, 'Company name is required');

    const escaped = rawName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const jobs = await Job.find({ company: new RegExp(`^${escaped}$`, 'i') }).sort({ postedTimestamp: -1 });
    if (jobs.length === 0) {
      throw new AppError(404, `No listings found for company "${rawName}"`);
    }

    const [company] = aggregateCompanies(jobs);
    res.json({ success: true, company });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listCompanies,
  getCompanyByName
};
