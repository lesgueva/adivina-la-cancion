// Solo lo que usa la app del SDK de Firebase; se empaqueta en public/js/vendor/firebase.js (sin depender de ningún CDN).
export { initializeApp } from 'firebase/app';
export { getAuth, signInAnonymously, connectAuthEmulator } from 'firebase/auth';
export {
  getDatabase, ref, onValue, set, update, get, remove, onDisconnect,
  serverTimestamp, connectDatabaseEmulator, goOnline, goOffline
} from 'firebase/database';
