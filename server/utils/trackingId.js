const crypto = require('crypto');
const { queryOne } = require('../config/db');

async function generateTrackingId() {
  for (let i = 0; i < 25; i++) {
    const num = crypto.randomInt(1000, 9999);
    const candidate = `VB-${num}`;
    const exists = await queryOne('SELECT id FROM complaints WHERE tracking_id = ?', [candidate]);
    if (!exists) return candidate;
  }
  const fallback = `VB-${crypto.randomInt(10000, 99999)}`;
  return fallback;
}

module.exports = { generateTrackingId };
