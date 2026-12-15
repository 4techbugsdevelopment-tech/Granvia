import { useEffect, useState } from 'react';
import RoleDashboard, { type DashboardSection } from '../../components/dashboard/RoleDashboard';
import { useAuth } from '../../hooks/useAuth';
import { getAdminDashboardOverview, type DashboardActivity, type DashboardOverview } from '../../services/dashboardOverviewService';
import type { AdminPage } from '../Sidebar';

interface DashboardProps {
  onNavigate: (page: AdminPage) => void;
}

const sectionPage: Record<DashboardSection, AdminPage> = {
  associates: 'guards',
  organizations: 'employers',
  jobs: 'jobs',
  attendance: 'attendance',
  applications: 'hiring',
  approvals: 'jobs',
  sites: 'employers',
};

function activityPage(activity: DashboardActivity): AdminPage {
  if (activity.type === 'job') return 'jobs';
  if (activity.type === 'attendance') return 'attendance';
  if (activity.type === 'application' || activity.type === 'hire' || activity.type === 'interview') return 'hiring';
  return 'employers';
}

export default function Dashboard({ onNavigate }: DashboardProps) {
  const { profile } = useAuth();
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    getAdminDashboardOverview()
      .then(setOverview)
      .catch(cause => setError(cause?.response?.data?.message || cause.message || 'Unable to load dashboard.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <RoleDashboard
      role="admin"
      userName={profile?.full_name || 'Admin'}
      organizationLabel="Employers"
      overview={overview}
      loading={loading}
      error={error}
      onNavigate={section => onNavigate(sectionPage[section])}
      onOpenActivity={activity => onNavigate(activityPage(activity))}
      onOpenUser={type => onNavigate(type === 'associate' ? 'guards' : 'employers')}
    />
  );
}
