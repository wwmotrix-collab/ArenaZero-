// Arena Zerø — seleção de ambiente Firebase.
// Staging/local usam o projeto de validação; demais domínios preservam produção.
const productionFirebaseConfig = {
  apiKey: "AIzaSyC4lkOsawOGNwbJRxbNZbJ3Jh5vIZLolHM",
  authDomain: "arenazero-2a0fd.firebaseapp.com",
  projectId: "arenazero-2a0fd",
  storageBucket: "arenazero-2a0fd.firebasestorage.app",
  messagingSenderId: "110575183102",
  appId: "1:110575183102:web:0939bee549518e85c0b1af"
};

const stagingFirebaseConfig = {
  apiKey: "AIzaSyBsIRQtvnfCXq0ug-E5hH5FAdEKPx0fOCis",
  authDomain: "arenazero-staging-1986.firebaseapp.com",
  projectId: "arenazero-staging-1986",
  storageBucket: "arenazero-staging-1986.firebasestorage.app",
  messagingSenderId: "950775339909",
  appId: "1:950775339909:web:2879aa577ba17a988cc2ec"
};

const hostname = window.location.hostname;
const isStagingHost =
  hostname.includes("staging") ||
  hostname === "localhost" ||
  hostname === "127.0.0.1";

export const firebaseConfig = isStagingHost
  ? stagingFirebaseConfig
  : productionFirebaseConfig;
