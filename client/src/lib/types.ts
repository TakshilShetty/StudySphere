/** Shapes returned by the StudySphere API. Mirrors utils/serialize.js on the server. */

export type Role = 'student' | 'senior' | 'admin';

export type CategoryValue = 'notes' | 'short_notes' | 'previous_year_questions' | 'solved_questions';

export type VerificationStatus = 'pending' | 'verified' | 'rejected' | 'changes_requested' | 'resubmitted';

export interface Category {
  value: CategoryValue;
  label: string;
  short: string;
  order: number;
}

export interface Preferences {
  scheme?: string | { id: string; name: string } | null;
  yearOfStudy?: number | null;
  group?: string | { id: string; label: string } | null;
  semester?: number | null;
  electives?: string[];
  completedSetup?: boolean;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  usn?: string;
  department?: string;
  designation?: string;
  reputation: number;
  badge?: string;
  isActive: boolean;
  preferences: Preferences;
  createdAt?: string;
  lastLoginAt?: string | null;
}

export interface Unit {
  id: string;
  number: number;
  name: string;
  titleVerified: boolean;
  materialCount: number;
  verifiedCount: number;
}

export interface Subject {
  id: string;
  name: string;
  code: string;
  slug: string;
  acronym: string;
  yearOfStudy: number;
  semester: number | null;
  electiveGroup: string;
  credits: number | null;
  unitCount: number;
  materialCount: number;
  verifiedCount: number;
  syllabusVerified: boolean;
  source: string;
  sourceUrl: string;
  note: string;
  groupId: string;
  groupName: string;
  schemeId: string;
  schemeName: string;
  units?: Unit[];
}

export interface AcademicGroup {
  id: string;
  kind: 'cycle' | 'branch' | 'cluster';
  code: string;
  label: string;
  shortLabel: string;
  slug: string;
  yearsOfStudy: number[];
  semesters: number[];
  isCatalogued: boolean;
  note: string;
  schemeId: string;
}

export interface Scheme {
  id: string;
  code: string;
  name: string;
  isCurrent: boolean;
  description: string;
  sourceUrl: string;
}

export interface Material {
  id: string;
  title: string;
  description: string;
  category: CategoryValue;
  categoryLabel: string;
  academic: {
    schemeId: string; schemeName: string;
    groupId: string; groupName: string; groupCode: string;
    subjectId: string; subjectName: string; subjectCode: string;
    unitId: string; unitNumber: number; unitName: string;
    yearOfStudy: number; semester: number | null;
  };
  examSession: string | null;
  uploader: { id: string; name: string };
  file: { originalName: string; size: number; kind: 'pdf' | 'docx' | 'pptx'; pageCount: number | null } | null;
  externalLink: { url: string; provider: string; note: string } | null;
  tags: string[];
  isVerified: boolean;
  verificationStatus: VerificationStatus;
  verificationLabel: string;
  revision: number;
  verifiedBy?: { name: string; at: string };
  stats: { avgRating: number; reviewCount: number; downloadCount: number; viewCount: number };
  createdAt: string;
  updatedAt: string;
  /** Present for the uploader and for staff. */
  moderationStatus?: string;
  reviewFeedback?: string;
  reviewedAt?: string | null;
  resubmittedAt?: string | null;
  quality?: { missing: string[]; score: number; checks: Record<string, boolean> };
  sourceLabel?: string;
  licenceNote?: string;
  isSample?: boolean;
  reportCount?: number;
}

export interface VerificationRecord {
  id: string;
  action: string;
  fromStatus: string | null;
  toStatus: string;
  comment: string;
  revision: number;
  actor: { id: string; name: string; role: string };
  materialTitle: string;
  subjectName: string;
  unitNumber: number | null;
  createdAt: string;
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string;
  materialId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface Pagination { page: number; limit: number; total: number; pages: number }
