export type Role = 'admin' | 'checker' | 'maker' | 'viewer';
export type User = {
  id: number;
  email: string;
  name: string;
  roles: Role[];
  restrictProjects: boolean;
  projectIds: number[];
  totpEnabled: boolean;
  mustChangePassword: boolean;
};
