import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyBpKR8B0z4ReXP7-l7k3RnwHUjwBkjuw2c",
  authDomain: "village-kitchen-manager.firebaseapp.com",
  projectId: "village-kitchen-manager",
  storageBucket: "village-kitchen-manager.firebasestorage.app",
  messagingSenderId: "556606658079",
  appId: "1:556606658079:web:026a7e11a8a318d1f2672a",
  measurementId: "G-D3CCY5SRV7",
};

export const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(firebaseApp);

// Persistent Firestore cache supports offline reads/writes on branch devices.
// The branch LAN server will remain the local source of truth when internet is down.
export const firestore = initializeFirestore(firebaseApp, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
});
