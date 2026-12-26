const express = require('express');
const publicController = require('../controllers/publicController');

const router = express.Router();

router.get('/overview', publicController.getPublicOverview);
router.get('/departments', publicController.getPublicDepartments);

module.exports = router;
