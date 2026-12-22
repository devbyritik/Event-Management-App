// Lets a System Admin create Organisation Admin / Head accounts, and an
// Organisation Admin create Head accounts — WITHOUT logging the admin out.
//
// createUserWithEmailAndPassword() normally signs the app in as the new
// account. To avoid that, we create the account on a separate, in-memory
// Firebase app instance, then write the profile with the admin's own session
// (the Firestore rules check the admin is allowed to give that role).
import { getApp, getApps, initializeApp } from 'firebase/app';
import { createUserWithEmailAndPassword, deleteUser, inMemoryPersistence, initializeAuth, sendEmailVerification, signOut } from 'firebase/auth';
import { collection, doc, getDocs, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { ROLES, isOrgAdmin, isSysAdmin } from '../constants/roles';
import { db, firebaseConfig } from '../firebaseConfig';
import { normalizeIndianMobile } from '../utils/phone';
import { emailProblem, normalizeEmail, registerEmail } from './emailIndex';
import { nameSearchFields } from './userSearch';

const SECONDARY = 'account-creator';
let secondaryAuth = null;

const getSecondaryAuth = () => {
  if (secondaryAuth) return secondaryAuth;
  const app = getApps().some((a) => a.name === SECONDARY) ? getApp(SECONDARY) : initializeApp(firebaseConfig, SECONDARY);
  secondaryAuth = initializeAuth(app, { persistence: inMemoryPersistence });
  return secondaryAuth;
};

// Which roles each admin may create accounts for.
export const creatableRoles = (actorRole) => {
  if (isSysAdmin(actorRole)) return [ROLES.ORGADMIN, ROLES.HEAD];
  if (isOrgAdmin(actorRole)) return [ROLES.HEAD];
  return [];
};

// Same login format as sign-up: an Institute ID becomes `${id}@techfest.app`.
export const loginEmailFor = (id) => (id.includes('@') ? id.toLowerCase() : `${id}@techfest.app`);

export async function createStaffAccount({ actor, fullName, instituteId, phoneNumber, department, role, password, orgId, orgName }) {
  if (!creatableRoles(actor.role).includes(role)) {
    throw new Error('You are not allowed to create this type of account.');
  }
  if (!orgId) throw new Error('Choose the organisation this account belongs to.');
  // Organisation Admins can only add people to their own organisation.
  if (isOrgAdmin(actor.role) && orgId !== actor.orgId) {
    throw new Error('You can only create accounts in your own organisation.');
  }
  const phone = normalizeIndianMobile(phoneNumber);
  // New accounts always log in with a real email inbox (verified on first login).
  const problem = emailProblem(instituteId);
  if (problem) {
    const e = new Error(problem);
    e.code = 'auth/invalid-email';
    throw e;
  }
  const email = normalizeEmail(instituteId);

  // Phone numbers must stay unique across accounts.
  const dup = await getDocs(query(collection(db, 'users'), where('phoneNumber', 'in', [phone, `+91${phone}`])));
  if (!dup.empty) {
    const e = new Error('This phone number is already linked to another account.');
    e.code = 'app/phone-in-use';
    throw e;
  }

  const sAuth = getSecondaryAuth();
  const { user: newUser } = await createUserWithEmailAndPassword(sAuth, email, password);
  let verificationSent = false;
  try {
    await setDoc(doc(db, 'users', newUser.uid), {
      uid: newUser.uid,
      fullName: fullName.trim(),
      ...nameSearchFields(fullName),
      instituteId: '',
      email,
      requiresEmailVerification: true,
      phoneNumber: phone,
      orgId,
      orgName,
      department: role === ROLES.HEAD ? department : (department || ''),
      role,
      createdBy: actor.uid,
      createdByName: actor.fullName || '',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // Don't leave a login without a profile behind.
    await deleteUser(newUser).catch(() => {});
    await signOut(sAuth).catch(() => {});
    throw err;
  }
  try {
    // Send the verification link from the new account's own session (before signing it out).
    // A failure here doesn't undo the account; the share message then simply
    // doesn't claim a link was sent.
    await sendEmailVerification(newUser);
    verificationSent = true;
  } catch (e) {
    console.warn('Verification email failed:', e?.code);
  } finally {
    await signOut(sAuth).catch(() => {});
  }
  // Real email → "Forgot password?" can find this account.
  await registerEmail(email).catch((e) => console.warn('Email index write failed:', e?.code || e?.message));
  return { uid: newUser.uid, email, verificationSent };
}
