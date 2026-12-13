const express = require('express');
const savedJobController = require('../controllers/savedJobController');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.get('/', savedJobController.listSavedJobs);
router.delete('/', savedJobController.clearSavedJobs);
router.post('/:jobId/toggle', savedJobController.toggleSavedJob);
router.delete('/:jobId', savedJobController.removeSavedJob);

module.exports = router;
