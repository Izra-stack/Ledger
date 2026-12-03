import { cert, getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { env } from "./env.js";

const credential = env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY
  ? cert({
      projectId: env.FIREBASE_PROJECT_ID,
      clientEmail: env.FIREBASE_CLIENT_EMAIL,
      privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
    })
  : undefined;

const firebaseApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: env.FIREBASE_PROJECT_ID,
      ...(credential ? { credential } : {}),
    });

export const firebaseAuth = getAuth(firebaseApp);
