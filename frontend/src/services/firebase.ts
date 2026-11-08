import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  projectId: "nexusmeta",
  appId: "1:374846051753:web:ed4ec12fc76a46878720b8",
  storageBucket: "nexusmeta.firebasestorage.app",
  apiKey: "AIzaSyAA0OrUwUegqnM1RyHbhX1GRZtRqqIcj8Q",
  authDomain: "nexusmeta-120ec.firebaseapp.com",
  messagingSenderId: "374846051753"
};

export const firebaseApp = !getApps().length ? initializeApp(firebaseConfig) : getApp();
export const firestoreDb = getFirestore(firebaseApp);
