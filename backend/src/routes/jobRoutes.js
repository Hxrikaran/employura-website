const express = require('express');
const jobController = require('../controllers/jobController');
const { requireAuth, optionalAuth } = require('../middleware/auth');

const router = express.Router();

router.get('/stream', jobController.streamJobs);
router.get('/recommended', optionalAuth, jobController.getRecommendations);
router.post('/simulate', jobController.simulateJob);

router.get('/', jobController.listJobs);
router.post('/', optionalAuth, jobController.createJob);
router.get('/:id', jobController.getJobById);
router.put('/:id', requireAuth, jobController.updateJob);
router.delete('/:id', requireAuth, jobController.deleteJob);
router.post('/:id/report', optionalAuth, jobController.reportJob);

module.exports = router;
