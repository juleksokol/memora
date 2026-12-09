import { useEffect, useState } from 'react'
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth'
import { auth } from './firebase'

/** undefined = jeszcze się ładuje, null = niezalogowany */
export function useAuthUser(): User | null | undefined {
  const [user, setUser] = useState<User | null | undefined>(auth ? undefined : null)
  useEffect(() => {
    if (!auth) return
    return onAuthStateChanged(auth, setUser)
  }, [])
  return user
}

export const signInGoogle = () => signInWithPopup(auth!, new GoogleAuthProvider())
export const signInEmail = (email: string, pass: string) => signInWithEmailAndPassword(auth!, email, pass)
export const registerEmail = (email: string, pass: string) => createUserWithEmailAndPassword(auth!, email, pass)
export const signOutUser = () => signOut(auth!)
