export { initializeApp, deleteApp } from 'firebase/app';
export { getAuth, connectAuthEmulator, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signInWithCredential,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signOut } from 'firebase/auth';
export { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator, terminate, clearIndexedDbPersistence, waitForPendingWrites,
  doc, collection, setDoc, updateDoc, onSnapshot, query, orderBy, limit, getDoc, getDocFromServer, writeBatch, deleteField, arrayUnion, arrayRemove, serverTimestamp, Timestamp } from 'firebase/firestore';
