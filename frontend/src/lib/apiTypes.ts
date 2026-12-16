export type UserRole = 'super_admin' | 'admin_employee' | 'employer' | 'employer_employee' | 'guard' | 'sub_admin' | 'sales_executive' | 'operations' | 'finance';

export interface ProfileRow {
  id: string;
  full_name: string;
  email: string;
  mobile: string | null;
  role: UserRole;
  admin_permissions?: string[];
  admin_role_name?: string;
  admin_employer_access?: {
    actor_id: string; actor_name: string; employer_id: string;
    employer_name: string; employer_status: string;
  };
  admin_associate_access?: {
    actor_id: string; actor_name: string; associate_id: string;
    associate_name: string; associate_status: string;
  };
  profile_type: string | null;
  account_status: string;
  avatar_url: string | null;
  email_verified: boolean;
  created_at: string;
}

export interface EmployerProfileRow {
  id: string;
  user_id: string;
  contact_person_name: string | null;
  designation: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  is_aadhaar_verified: boolean;
  aadhaar_verification_status: string;
  aadhaar_verified_at: string | null;
  aadhaar_last_four: string | null;
  profile_status: string;
  verification_status: string;
  admin_remarks: string | null;
  rejection_reason: string | null;
  created_from: string | null;
}

export interface GuardProfileRow {
  id: string;
  employee_id: string;
  user_id: string;
  full_name: string | null;
  mobile: string | null;
  gender: string | null;
  dob: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  search_radius_km: number | null;
  qualification: string | null;
  skills: string[] | null;
  languages: string[] | null;
  experience: string | null;
  aadhaar_status: string;
  police_verification_status: string;
  verification_status: string;
  bank_account_number: string | null;
  bank_ifsc: string | null;
  bank_name: string | null;
  account_holder_name: string | null;
  avatar_url: string | null;
}
