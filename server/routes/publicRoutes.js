const express = require('express');
const publicController = require('../controllers/publicController');

const router = express.Router();

router.get('/overview', publicController.getPublicOverview);

module.exports = router;
