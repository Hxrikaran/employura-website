const mongoose = require('mongoose');
const Job = require('../models/Job');
const { AppError } = require('../middleware/errorHandler');

async function resolveJob(jobId) {
  let job = null;
  if (mongoose.Types.ObjectId.isValid(jobId)) {
    job = await Job.findById(jobId);
  }
  if (!job) {
    job = await Job.findOne({ legacyId: jobId });
  }
  return job;
}

async function listSavedJobs(req, res, next) {
  try {
    await req.user.populate({
      path: 'savedJobs',
      options: { sort: { postedTimestamp: -1 } }
    });
    const jobs = (req.user.savedJobs || []).map(j => j.toJSON());
    res.json({
      success: true,
      count: jobs.length,
      savedJobIds: jobs.map(j => j.id),
      jobs
    });
  } catch (err) {
    next(err);
  }
}

async function toggleSavedJob(req, res, next) {
  try {
    const job = await resolveJob(req.params.jobId);
    if (!job) throw new AppError(404, 'Job listing not found');

    const idStr = job._id.toString();
    const index = req.user.savedJobs.findIndex(id => id.toString() === idStr);
    let saved;

    if (index >= 0) {
      req.user.savedJobs.splice(index, 1);
      saved = false;
    } else {
      req.user.savedJobs.unshift(job._id);
      saved = true;
    }

    await req.user.save();

    res.json({
      success: true,
      saved,
      savedJobIds: req.user.savedJobs.map(id => id.toString())
    });
  } catch (err) {
    next(err);
  }
}

async function removeSavedJob(req, res, next) {
  try {
    const job = await resolveJob(req.params.jobId);
    const targetId = job ? job._id.toString() : req.params.jobId;

    req.user.savedJobs = req.user.savedJobs.filter(id => id.toString() !== targetId);
    await req.user.save();

    res.json({
      success: true,
      saved: false,
      savedJobIds: req.user.savedJobs.map(id => id.toString())
    });
  } catch (err) {
    next(err);
  }
}

async function clearSavedJobs(req, res, next) {
  try {
    req.user.savedJobs = [];
    await req.user.save();
    res.json({ success: true, savedJobIds: [] });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listSavedJobs,
  toggleSavedJob,
  removeSavedJob,
  clearSavedJobs
};
