"use strict";

const { initializeApp, getApps, applicationDefault } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");

let cached = null;

function initFirebaseAdmin(config) {
  if (cached) return cached;

  const app = getApps().length
    ? getApps()[0]
    : initializeApp({
        projectId: config.firebaseProjectId,
        credential: applicationDefault()
      });

  const firestore = getFirestore(app, config.firestoreDatabaseId);
  firestore.settings({ ignoreUndefinedProperties: true });
  const auth = getAuth(app);

  cached = { app, firestore, auth };
  return cached;
}

/**
 * Issue a Firebase Custom Token tied to the verified @shapoorji.com employee identity.
 * Used as the cryptographic Firebase Auth proof alongside our 15-day server-managed session cookie.
 */
async function createEmployeeCustomToken(auth, employee, domain) {
  return auth.createCustomToken(employee.firebaseUid, {
    email: employee.email,
    emailVerified: true,
    domain,
    employeeName: employee.name || "",
    scope: "blog_contributor"
  });
}

module.exports = { initFirebaseAdmin, createEmployeeCustomToken };
