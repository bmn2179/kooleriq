const { createHash } = require('node:crypto');
const { getApps, initializeApp } = require('firebase-admin/app');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');
const { onRequest } = require('firebase-functions/v2/https');

if (getApps().length === 0) {
  initializeApp();
}

const allowedOrigins = [
  'https://www.kooleriq.com',
  'https://kooleriq.com',
  'https://kooler-iq.web.app',
  'https://kooler-iq.firebaseapp.com',
  'http://localhost:5173',
  'http://localhost:3000',
];

exports.captureDemoLead = onRequest(
  { cors: allowedOrigins },
  async (req, res) => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed.' });
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }

    try {
      const emailId = createHash('sha256').update(email).digest('hex');
      await getFirestore().collection('demoLeads').doc(emailId).set(
        {
          email,
          source: 'marketing-demo',
          requestedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      return res.json({ saved: true });
    } catch (error) {
      console.error('Demo lead capture failed:', error);
      return res.status(500).json({ error: 'Unable to save your email right now.' });
    }
  }
);
