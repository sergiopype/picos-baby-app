export { initializeApp } from 'firebase/app';
export { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
  doc, collection, setDoc, updateDoc, onSnapshot, query, where, orderBy, getDocs, serverTimestamp, getDoc,
  runTransaction, increment, writeBatch } from 'firebase/firestore';
