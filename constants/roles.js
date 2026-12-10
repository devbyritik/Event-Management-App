// Role-based access control (RBAC) for HeckFest.
//
//   sysadmin  → System Admin        (top level, full control)
//   orgadmin  → Organisation Admin  (college-level admin)
//   head      → Department Head
//   user      → Normal user (student)
//
// The legacy role 'admin' (from before RBAC) is treated as System Admin so
// existing admin accounts keep working. The Firestore rules mirror these
// helpers — the rules are the real protection, these only drive the UI.
import { Brand } from './brand';

export const ROLES = {
  SYSADMIN: 'sysadmin',
  ORGADMIN: 'orgadmin',
  HEAD: 'head',
  USER: 'user',
};

export const ROLE_META = {
  sysadmin: { label: 'System Admin', short: 'SYS ADMIN', icon: 'planet-outline', color: Brand.error, bg: Brand.errorBg, level: 4 },
  orgadmin: { label: 'Organisation Admin', short: 'ORG ADMIN', icon: 'business-outline', color: Brand.accentText, bg: Brand.accentSoft, level: 3 },
  head: { label: 'Department Head', short: 'HEAD', icon: 'school-outline', color: Brand.violet, bg: Brand.violetSoft, level: 2 },
  user: { label: 'User', short: 'USER', icon: 'person-outline', color: Brand.textMuted, bg: Brand.surfaceAlt, level: 1 },
};

// Normalise any stored role (including legacy 'admin' or missing) to one of the 4 roles.
export const normalizeRole = (role) => {
  if (role === 'admin' || role === ROLES.SYSADMIN) return ROLES.SYSADMIN;
  if (role === ROLES.ORGADMIN || role === ROLES.HEAD) return role;
  return ROLES.USER;
};

export const roleMeta = (role) => ROLE_META[normalizeRole(role)];

export const isSysAdmin = (role) => normalizeRole(role) === ROLES.SYSADMIN;
export const isOrgAdmin = (role) => normalizeRole(role) === ROLES.ORGADMIN;
export const isHead = (role) => normalizeRole(role) === ROLES.HEAD;

// Only System Admin and Organisation Admin can approve / reject events.
export const canApproveEvents = (role) => isSysAdmin(role) || isOrgAdmin(role);

// Head, Organisation Admin and System Admin can create events directly.
// Normal users raise an event request to their department head instead.
export const canCreateEvents = (role) => canApproveEvents(role) || isHead(role);

// Who can review event requests raised by users.
export const canReviewRequests = canCreateEvents;

// Admin panel (approvals + role management).
export const canManageRoles = canApproveEvents;

// Which roles the current user may hand out.
//  - System Admin: any role.
//  - Organisation Admin: Head or User (cannot create/remove admins).
export const assignableRoles = (role) => {
  if (isSysAdmin(role)) return [ROLES.SYSADMIN, ROLES.ORGADMIN, ROLES.HEAD, ROLES.USER];
  if (isOrgAdmin(role)) return [ROLES.HEAD, ROLES.USER];
  return [];
};

// Whether `actorRole` may change the role of a user whose current role is `targetRole`.
export const canEditUserRole = (actorRole, targetRole) => {
  if (isSysAdmin(actorRole)) return true;
  if (isOrgAdmin(actorRole)) return [ROLES.HEAD, ROLES.USER].includes(normalizeRole(targetRole));
  return false;
};

// ---------------- Organisations ----------------
// Every Org Admin and Head belongs to one organisation (users.orgId).
// Users may belong to one, or be "external" (orgId = '').
// Events carry the organiser's orgId; '' means a platform-wide event.

export const orgOf = (x) => x?.orgId || '';

// Who may approve / moderate a particular event:
//   • event of an organisation → ONLY that organisation's Org Admin
//   • platform event (no organisation) → System Admin
export const canApproveEvent = (user, event) => {
  if (!user) return false;
  const org = orgOf(event);
  if (org) return isOrgAdmin(user.role) && orgOf(user) === org;
  return isSysAdmin(user.role);
};

// Who reviews a user's event request:
//   • request inside an organisation → that org's Head of the same department, or that org's Org Admin
//   • request from an external user  → System Admin
export const canReviewRequest = (user, req) => {
  if (!user || !req) return false;
  const org = orgOf(req);
  if (!org) return isSysAdmin(user.role);
  if (orgOf(user) !== org) return false;
  if (isOrgAdmin(user.role)) return true;
  return isHead(user.role) && (user.department || '') === (req.department || '');
};
