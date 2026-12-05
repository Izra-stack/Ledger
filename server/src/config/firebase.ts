import { cert, getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { env } from "./env.js";

const normalizePrivateKey = (raw: string) =>
  raw
    .trim()
    .replace(/^["']|["']$/g, "")
    .replace(/\\n/g, "\n");

const credential = env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY
  ? cert({
      projectId: env.FIREBASE_PROJECT_ID,
      clientEmail: env.FIREBASE_CLIENT_EMAIL,
      privateKey: normalizePrivateKey(env.FIREBASE_PRIVATE_KEY),
    })
  : undefined;

const firebaseApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: env.FIREBASE_PROJECT_ID,
      ...(credential ? { credential } : {}),
    });

export const firebaseAuth = getAuth(firebaseApp);
