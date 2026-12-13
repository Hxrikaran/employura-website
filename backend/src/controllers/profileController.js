const CandidateProfile = require('../models/CandidateProfile');
const { sanitizeString, sanitizeStringArray, isValidEmail, isValidHttpUrl } = require('../middleware/validate');
const { AppError } = require('../middleware/errorHandler');

function computeCompletion(profile) {
  const checks = [
    { key: 'fullName', label: 'Full name', done: Boolean((profile.fullName || '').trim()) },
    { key: 'headline', label: 'Professional headline', done: Boolean((profile.headline || '').trim()) },
    { key: 'email', label: 'Contact email', done: isValidEmail(profile.email) },
    { key: 'location', label: 'Location preference', done: Boolean((profile.location || '').trim()) },
    { key: 'summary', label: 'Professional summary', done: (profile.summary || '').trim().length >= 20 },
    { key: 'skills', label: 'At least 3 skills', done: Array.isArray(profile.skills) && profile.skills.length >= 3 },
    { key: 'experience', label: 'Work experience', done: Array.isArray(profile.experience) && profile.experience.length > 0 },
    { key: 'education', label: 'Education entry', done: Array.isArray(profile.education) && profile.education.length > 0 },
    {
      key: 'resume',
      label: 'Resume or portfolio link',
      done: Boolean((profile.resume && (profile.resume.fileName || profile.resume.url)) || (profile.portfolioUrl || '').trim())
    }
  ];
  const completed = checks.filter(c => c.done).length;
  const percent = Math.round((completed / checks.length) * 100);
  return { percent, completed, total: checks.length, checks };
}

async function getProfile(req, res, next) {
  try {
    let profile = await CandidateProfile.findOne({ user: req.user._id });
    if (!profile) {
      profile = await CandidateProfile.create({
        user: req.user._id,
        fullName: req.user.name,
        email: req.user.email
      });
    }

    const json = profile.toJSON();
    res.json({
      success: true,
      profile: json,
      completion: computeCompletion(json)
    });
  } catch (err) {
    next(err);
  }
}

async function updateProfile(req, res, next) {
  try {
    const fullName = sanitizeString(req.body.fullName, 100);
    const headline = sanitizeString(req.body.headline, 160);
    const email = sanitizeString(req.body.email, 160).toLowerCase();
    const location = sanitizeString(req.body.location, 160);
    const portfolioUrl = sanitizeString(req.body.portfolioUrl, 400);
    const summary = sanitizeString(req.body.summary, 3000);

    if (email && !isValidEmail(email)) {
      throw new AppError(400, 'Please enter a valid email address');
    }
    if (!isValidHttpUrl(portfolioUrl)) {
      throw new AppError(400, 'Portfolio URL must start with http:// or https://');
    }

    const resumeIn = req.body.resume || {};
    const resumeUrl = sanitizeString(resumeIn.url, 400);
    if (!isValidHttpUrl(resumeUrl)) {
      throw new AppError(400, 'Resume URL must start with http:// or https://');
    }

    const experience = Array.isArray(req.body.experience)
      ? req.body.experience
          .map(e => ({
            role: sanitizeString(e.role, 120),
            company: sanitizeString(e.company, 120),
            period: sanitizeString(e.period, 80),
            summary: sanitizeString(e.summary, 600)
          }))
          .filter(e => e.role && e.company)
      : undefined;

    const education = Array.isArray(req.body.education)
      ? req.body.education
          .map(ed => ({
            degree: sanitizeString(ed.degree, 160),
            institution: sanitizeString(ed.institution, 160),
            year: sanitizeString(ed.year, 20)
          }))
          .filter(ed => ed.degree && ed.institution)
      : undefined;

    const updateDoc = {
      fullName: fullName || req.user.name,
      headline,
      email: email || req.user.email,
      location,
      portfolioUrl,
      summary,
      resume: {
        fileName: sanitizeString(resumeIn.fileName, 200),
        fileSize: sanitizeString(resumeIn.fileSize, 40),
        updatedAt: sanitizeString(resumeIn.updatedAt, 60),
        url: resumeUrl
      }
    };

    if (Array.isArray(req.body.skills)) {
      updateDoc.skills = sanitizeStringArray(req.body.skills, 40, 60);
    }
    if (experience !== undefined) updateDoc.experience = experience;
    if (education !== undefined) updateDoc.education = education;

    const profile = await CandidateProfile.findOneAndUpdate(
      { user: req.user._id },
      { $set: updateDoc },
      { new: true, upsert: true, runValidators: true }
    );

    if (fullName && fullName !== req.user.name) {
      req.user.name = fullName;
      await req.user.save();
    }

    const json = profile.toJSON();
    res.json({
      success: true,
      profile: json,
      completion: computeCompletion(json)
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getProfile,
  updateProfile,
  computeCompletion
};
