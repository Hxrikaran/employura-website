const express = require('express');
const applicationController = require('../controllers/applicationController');
const { requireAuth, optionalAuth } = require('../middleware/auth');

const router = express.Router();

router.get('/', requireAuth, applicationController.listApplications);
router.post('/', optionalAuth, applicationController.createApplication);
router.patch('/:id', requireAuth, applicationController.updateApplicationStatus);
router.delete('/:id', requireAuth, applicationController.deleteApplication);

module.exports = router;
