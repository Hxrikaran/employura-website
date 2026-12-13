const express = require('express');
const notificationController = require('../controllers/notificationController');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.get('/', notificationController.listNotifications);
router.patch('/preferences', notificationController.updatePreferences);
router.delete('/', notificationController.clearNotifications);

module.exports = router;
