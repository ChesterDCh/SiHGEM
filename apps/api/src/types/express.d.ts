import 'express';

export interface OnboardingState {
  employeeId: string;
  employeeActive: boolean;
  contractType: string;
  roleName: string | null;
  credentialsSet: boolean;
  pendingDeletion: boolean;
  fullyActive: boolean;
}

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  email: string | null;
  department: string | null;
  idNumber: string | null;
  employeeId: string | null;
  credentialsSet: boolean;
  /** El usuario debe cambiar su contraseña antes de usar el sistema. */
  mustChangePassword: boolean;
  /** El usuario aún no ha visto el tour guiado por los módulos. */
  tourPending: boolean;
  readOnly: boolean;
  onboarding: OnboardingState | null;
  role: {
    id: string;
    code: string;
    name: string;
    department: string | null;
  };
  permissions: string[];
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}
