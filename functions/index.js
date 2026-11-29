const { getApps, initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const Stripe = require('stripe');

if (getApps().length === 0) {
  initializeApp();
}

const stripeSecretKey = defineSecret('STRIPE_SECRET_KEY');
const stripeWebhookSecret = defineSecret('STRIPE_WEBHOOK_SECRET');
const geminiApiKey = defineSecret('GEMINI_API_KEY');
const appUrl = 'https://www.kooleriq.com';
const allowedOrigins = [
  'https://www.kooleriq.com',
  'https://kooleriq.com',
  'https://kooler-iq.web.app',
  'https://kooler-iq.firebaseapp.com',
  'http://localhost:5173',
  'http://localhost:3000',
];

function getStripe() {
  return new Stripe(stripeSecretKey.value());
}

function getSubscriptionQuantity(planTier, doorQuota, storeCount) {
  return planTier === 'pro' ? doorQuota * storeCount : storeCount;
}

function getUnitPrice(planTier, billingCycle) {
  const prices = {
    pro: { monthly: 49, annual: 39 },
    enterprise: { monthly: 119, annual: 95 },
  };
  return prices[planTier][billingCycle];
}

async function getAuthenticatedUser(req) {
  const authorization = req.get('authorization') || '';
  if (!authorization.startsWith('Bearer ')) {
    throw Object.assign(new Error('Authentication required.'), { status: 401 });
  }
  return getAuth().verifyIdToken(authorization.slice('Bearer '.length));
}

exports.visionAudit = onRequest(
  { cors: allowedOrigins, secrets: [geminiApiKey], maxInstances: 10 },
  async (req, res) => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed.' });
    }

    try {
      let user;
      try {
        user = await getAuthenticatedUser(req);
      } catch (error) {
        if (typeof error?.code === 'string' && error.code.startsWith('auth/')) {
          return res.status(401).json({ error: 'Authentication required.' });
        }
        throw error;
      }
      if (user.email_verified !== true) {
        return res.status(403).json({ error: 'Verify your email before running a cooler audit.' });
      }

      const userSnapshot = await getFirestore().doc(`users/${user.uid}`).get();
      const workspace = userSnapshot.data();
      if (
        !workspace ||
        !['pro', 'enterprise'].includes(workspace.planTier) ||
        !['active', 'trialing'].includes(workspace.subscriptionStatus)
      ) {
        return res.status(403).json({ error: 'An active Pro or Enterprise subscription is required.' });
      }

      const { imageBase64, mimeType, doorLabel, doorGridSummary } = req.body || {};
      if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
        return res.status(400).json({ error: 'Cooler shelf image payload is required.' });
      }
      const cleanedBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '').trim();
      const safeMime = ['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)
        ? mimeType
        : 'image/jpeg';
      if (
        cleanedBase64.length > 10_000_000 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanedBase64) ||
        Buffer.byteLength(cleanedBase64, 'base64') > 7_500_000
      ) {
        return res.status(400).json({ error: 'Cooler image is invalid or too large to analyze.' });
      }
      if (!geminiApiKey.value()) {
        return res.status(503).json({
          error: 'Gemini API key is not configured. Set the GEMINI_API_KEY Firebase secret.',
        });
      }

      const model = 'gemini-2.5-flash';
      const prompt = [
        `Inspect this retail cooler image for "${String(doorLabel || 'Cooler Door').slice(0, 120)}".`,
        doorGridSummary
          ? `Expected shelf/facing map:\n${String(doorGridSummary).slice(0, 6000)}`
          : '',
        'Return JSON with summary, complianceEstimatePct (0-100), detectedOosCount, and findings. Each finding must contain area, shelfIndex, facingIndex, status, observation, and recommendedAction. Use 1-based shelfIndex and facingIndex matching the map; use 0 when a precise location is not visually supported. Allowed statuses: out_of_stock, low_stock, misplaced, uncertain. Report out_of_stock only for a clearly visible empty facing; never assume stock is absent when blocked or unclear. Do not modify inventory.',
      ]
        .filter(Boolean)
        .join('\n\n');

      const geminiResponse = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': geminiApiKey.value(),
          },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text: 'You are a retail cooler vision inspector. Report only observations supported by the supplied image. Do not invent inventory status or product identities.',
                },
              ],
            },
            contents: [
              {
                role: 'user',
                parts: [
                  { inlineData: { mimeType: safeMime, data: cleanedBase64 } },
                  { text: prompt },
                ],
              },
            ],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        }
      );
      if (!geminiResponse.ok) {
        const providerError = await geminiResponse.text();
        console.error('Gemini vision audit request failed:', geminiResponse.status, providerError.slice(0, 1000));
        return res.status(502).json({ error: 'The vision service could not analyze this image.' });
      }

      const providerData = await geminiResponse.json();
      const rawText = providerData.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || '')
        .join('')
        .trim();
      if (!rawText) {
        return res.status(502).json({ error: 'The vision service returned an empty audit.' });
      }

      const parsed = JSON.parse(rawText);
      const allowedStatuses = new Set(['out_of_stock', 'low_stock', 'misplaced', 'uncertain']);
      const findings = Array.isArray(parsed.findings)
        ? parsed.findings.slice(0, 100).map((finding) => {
            const item = finding && typeof finding === 'object' ? finding : {};
            const index = (value) =>
              Number.isInteger(value) && value >= 1 && value <= 10 ? value : 0;
            return {
              area: typeof item.area === 'string' ? item.area.slice(0, 120) : 'Shelf observation',
              shelfIndex: index(item.shelfIndex),
              facingIndex: index(item.facingIndex),
              status: allowedStatuses.has(item.status) ? item.status : 'uncertain',
              observation:
                typeof item.observation === 'string'
                  ? item.observation.slice(0, 500)
                  : 'No observation details provided.',
              recommendedAction:
                typeof item.recommendedAction === 'string'
                  ? item.recommendedAction.slice(0, 300)
                  : 'Review this facing manually.',
            };
          })
        : [];
      const compliance = Number(parsed.complianceEstimatePct);
      const oosCount = Number(parsed.detectedOosCount);

      return res.json({
        audit: {
          summary: typeof parsed.summary === 'string' ? parsed.summary.slice(0, 1000) : 'Inspection complete.',
          complianceEstimatePct: Number.isFinite(compliance) ? Math.max(0, Math.min(100, compliance)) : 0,
          detectedOosCount: Number.isFinite(oosCount) ? Math.max(0, Math.min(100, Math.floor(oosCount))) : 0,
          findings,
        },
        modelUsed: model,
      });
    } catch (error) {
      const status = error.status || 500;
      if (status !== 401) {
        console.error('Vision audit error:', error);
      }
      return res.status(status).json({
        error: status === 401 ? error.message : 'AI vision inspection failed. Please try again.',
      });
    }
  }
);

exports.createCheckoutSession = onRequest(
  { cors: allowedOrigins, secrets: [stripeSecretKey] },
  async (req, res) => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed.' });
    }

    try {
      const user = await getAuthenticatedUser(req);
      const { planTier, billingCycle, doorQuota, storeCount } = req.body || {};
      if (!['pro', 'enterprise'].includes(planTier) || !['monthly', 'annual'].includes(billingCycle)) {
        return res.status(400).json({ error: 'A paid plan and billing cycle are required.' });
      }

      const parsedDoors = Number(doorQuota);
      const parsedStores = Number(storeCount);
      if (
        !Number.isInteger(parsedDoors) ||
        parsedDoors < 1 ||
        parsedDoors > 25 ||
        !Number.isInteger(parsedStores) ||
        parsedStores < 1 ||
        parsedStores > 100
      ) {
        return res.status(400).json({ error: 'Door or store count is outside the allowed range.' });
      }

      const monthlyUnitPrice = getUnitPrice(planTier, billingCycle);
      const interval = billingCycle === 'annual' ? 'year' : 'month';
      const unitAmount =
        interval === 'year' ? monthlyUnitPrice * 12 * 100 : monthlyUnitPrice * 100;
      const stripe = getStripe();
      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        ...(user.email ? { customer_email: user.email } : {}),
        billing_address_collection: 'required',
        payment_method_collection: 'always',
        automatic_tax: { enabled: true },
        line_items: [
          {
            quantity: getSubscriptionQuantity(planTier, parsedDoors, parsedStores),
            price_data: {
              currency: 'usd',
              unit_amount: unitAmount,
              recurring: { interval },
              product_data: {
                name: `KoolerIQ ${planTier === 'pro' ? 'Pro Operator' : 'Enterprise Fleet'}`,
              },
            },
          },
        ],
        success_url: `${appUrl}/dashboard.html?stripe_success=1`,
        cancel_url: `${appUrl}/dashboard.html?stripe_canceled=1`,
        metadata: {
          firebaseUid: user.uid,
          planTier,
          billingCycle,
          doorQuota: String(parsedDoors),
          storeCount: String(parsedStores),
        },
        subscription_data: {
          trial_period_days: 14,
          metadata: {
            firebaseUid: user.uid,
            planTier,
            billingCycle,
            doorQuota: String(parsedDoors),
            storeCount: String(parsedStores),
          },
        },
      });

      if (!session.url) {
        throw new Error('Stripe did not return a Checkout URL.');
      }
      return res.json({ url: session.url });
    } catch (error) {
      if (error.status === 401) {
        return res.status(401).json({ error: error.message });
      }
      console.error('Stripe Checkout creation failed:', error);
      return res.status(502).json({ error: 'Unable to start Stripe Checkout.' });
    }
  }
);

exports.stripeWebhook = onRequest(
  { secrets: [stripeSecretKey, stripeWebhookSecret] },
  async (req, res) => {
    if (req.method !== 'POST') {
      return res.status(405).send('Method not allowed.');
    }

    let event;
    try {
      event = getStripe().webhooks.constructEvent(
        req.rawBody,
        req.get('stripe-signature'),
        stripeWebhookSecret.value()
      );
    } catch (error) {
      console.error('Stripe webhook signature verification failed:', error.message);
      return res.status(400).send('Invalid Stripe webhook signature.');
    }

    const firestore = getFirestore();
    try {
      if (event.type === 'checkout.session.completed') {
        const session = event.data.object;
        const metadata = session.metadata || {};
        if (
          session.mode === 'subscription' &&
          metadata.firebaseUid &&
          ['pro', 'enterprise'].includes(metadata.planTier) &&
          ['monthly', 'annual'].includes(metadata.billingCycle) &&
          ['paid', 'no_payment_required'].includes(session.payment_status)
        ) {
          const subscriptionId =
            typeof session.subscription === 'string'
              ? session.subscription
              : session.subscription?.id;
          if (!subscriptionId) {
            throw new Error('Stripe Checkout session is missing its subscription.');
          }
          const subscription = await getStripe().subscriptions.retrieve(subscriptionId);
          await firestore.doc(`users/${metadata.firebaseUid}`).set(
            {
              planTier: metadata.planTier,
              billingCycle: metadata.billingCycle,
              doorQuota: Number(metadata.doorQuota),
              storeCount: Number(metadata.storeCount),
              googlePlayLinked: false,
              subscriptionStatus: subscription.status,
              stripeCustomerId:
                typeof session.customer === 'string' ? session.customer : null,
              stripeSubscriptionId:
                typeof session.subscription === 'string' ? session.subscription : null,
              updatedAt: new Date(),
            },
            { merge: true }
          );
        }
      }

      if (
        event.type === 'customer.subscription.updated' ||
        event.type === 'customer.subscription.deleted'
      ) {
        const subscription = event.data.object;
        const uid = subscription.metadata && subscription.metadata.firebaseUid;
        if (uid) {
          await firestore.doc(`users/${uid}`).set(
            {
              subscriptionStatus:
                event.type === 'customer.subscription.deleted'
                  ? 'canceled'
                  : subscription.status,
              updatedAt: new Date(),
            },
            { merge: true }
          );
        }
      }

      if (event.type === 'invoice.paid' || event.type === 'invoice.payment_failed') {
        const invoice = event.data.object;
        const subscriptionRef = invoice.parent?.subscription_details?.subscription;
        const subscriptionId =
          typeof subscriptionRef === 'string' ? subscriptionRef : subscriptionRef?.id;
        if (subscriptionId) {
          const subscription = await getStripe().subscriptions.retrieve(subscriptionId);
          const uid = subscription.metadata && subscription.metadata.firebaseUid;
          if (uid) {
            await firestore.doc(`users/${uid}`).set(
              {
                subscriptionStatus: event.type === 'invoice.paid' ? 'active' : 'past_due',
                updatedAt: new Date(),
              },
              { merge: true }
            );
          }
        }
      }
    } catch (error) {
      console.error('Stripe webhook processing failed:', error);
      return res.status(500).send('Stripe event processing failed.');
    }

    return res.json({ received: true });
  }
);
