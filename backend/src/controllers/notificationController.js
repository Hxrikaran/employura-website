const Notification = require('../models/Notification');

async function listNotifications(req, res, next) {
  try {
    const notifications = await Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(20);
    res.json({
      success: true,
      preferences: req.user.notificationPrefs || { jobAlerts: true, applicationUpdates: true },
      notifications: notifications.map(n => n.toJSON())
    });
  } catch (err) {
    next(err);
  }
}

async function updatePreferences(req, res, next) {
  try {
    const prefs = {
      jobAlerts: typeof req.body.jobAlerts === 'boolean' ? req.body.jobAlerts : true,
      applicationUpdates: typeof req.body.applicationUpdates === 'boolean' ? req.body.applicationUpdates : true
    };
    req.user.notificationPrefs = prefs;
    await req.user.save();
    res.json({ success: true, preferences: prefs });
  } catch (err) {
    next(err);
  }
}

async function clearNotifications(req, res, next) {
  try {
    await Notification.deleteMany({ user: req.user._id });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listNotifications,
  updatePreferences,
  clearNotifications
};
