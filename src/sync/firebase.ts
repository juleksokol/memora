/** Ładowane dopiero, gdy chmura jest skonfigurowana, więc bez niej Firebase nie obciąża startu. */
import { initializeApp } from 'firebase/app'
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'
import { firebaseConfig } from './config'

const app = initializeApp(firebaseConfig as Record<string, string>)
const auth = getAuth(app)
auth.languageCode = 'pl'

export const firestore = getFirestore(app)
// Tylko do testów: npm run e2e:sync
if (import.meta.env.VITE_FIREBASE_EMULATOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(firestore, '127.0.0.1', 8080)
}

export const onUser = (fn: (u: { uid: string; email: string | null } | null) => void) => onAuthStateChanged(auth, fn)
export const signInGoogle = () => signInWithPopup(auth, new GoogleAuthProvider())
export const signInEmail = (email: string, password: string) => signInWithEmailAndPassword(auth, email, password)
export const signUpEmail = (email: string, password: string) => createUserWithEmailAndPassword(auth, email, password)
export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email)
export const logOut = () => signOut(auth)
