import { initializeApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAxSKW5wtD-cr6Pp9wLWXrWO7bsWU9Sl8E",
  authDomain: "meeting-date-open.firebaseapp.com",
  projectId: "meeting-date-open",
  storageBucket: "meeting-date-open.firebasestorage.app",
  messagingSenderId: "147129557348",
  appId: "1:147129557348:web:be36a7d593ccfa26715a71"
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.apiKey !== "YOUR_API_KEY" &&
  firebaseConfig.projectId &&
  firebaseConfig.projectId !== "YOUR_PROJECT_ID"
);

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
