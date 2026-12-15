import { motion, type Variants } from 'framer-motion';
import {
  Activity,
  AlertCircle,
  Briefcase,
  Building2,
  Clock,
  FileText,
  MapPin,
  Shield,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import FlipCard from '../FlipCard';
import AdminOverviewMap from '../map/AdminOverviewMap';
import type { DashboardActivity, DashboardOverview } from '../../services/dashboardOverviewService';
import DashboardTransactions from './DashboardTransactions';

export type DashboardSection = 'associates' | 'organizations' | 'jobs' | 'attendance' | 'applications' | 'approvals' | 'sites';

type Props = {
  role: 'admin' | 'employer';
  userName: string;
  organizationLabel: string;
  overview: DashboardOverview | null;
  loading: boolean;
  error: string;
  onNavigate: (section: DashboardSection) => void;
  onOpenActivity: (activity: DashboardActivity) => void;
  onOpenUser: (type: 'employer' | 'associate', id: string) => void;
};

const containerVariants: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.08 } },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { type: 'spring' as const, stiffness: 200 } },
};

function AnimatedCounter({ target }: { target: number }) {
  return <>{target.toLocaleString('en-IN')}</>;
}

function activityIcon(type: DashboardActivity['type']) {
  if (type === 'job') return <Briefcase size={14} />;
  if (type === 'attendance') return <Clock size={14} />;
  if (type === 'site') return <MapPin size={14} />;
  if (type === 'company') return <Building2 size={14} />;
  if (type === 'hire') return <UserCheck size={14} />;
  return <FileText size={14} />;
}

function activityColor(type: DashboardActivity['type']) {
  if (type === 'attendance') return '#1d4ed8';
  if (type === 'company' || type === 'site') return '#0f766e';
  if (type === 'hire') return '#166534';
  if (type === 'job') return '#7c2d12';
  return '#5b21b6';
}

export default function RoleDashboard({
  role,
  userName,
  organizationLabel,
  overview,
  loading,
  error,
  onNavigate,
  onOpenActivity,
  onOpenUser,
}: Props) {
  const metrics = overview?.metrics;
  const areaStats = overview?.area_stats ?? [];
  const activities = overview?.activities ?? [];
  const sites = overview?.sites ?? [];
  const associateStatus = overview?.associate_status;
  const maxAssociates = Math.max(1, ...areaStats.map(area => area.associates));
  const maxJobs = Math.max(1, ...areaStats.map(area => area.jobs));
  const kpis = [
    { label: 'Total Associates', value: metrics?.total_associates ?? 0, icon: <Users size={20} />, color: '#0f1e3c', section: 'associates' as const },
    { label: 'Active Associates', value: metrics?.active_associates ?? 0, icon: <Shield size={20} />, color: '#166534', section: 'associates' as const },
    { label: organizationLabel, value: metrics?.organizations ?? 0, icon: <UserCheck size={20} />, color: '#0f766e', section: 'organizations' as const },
    { label: 'Jobs Posted', value: metrics?.jobs_posted ?? 0, icon: <Briefcase size={20} />, color: '#7c2d12', section: 'jobs' as const },
    { label: 'Open Positions', value: metrics?.open_positions ?? 0, icon: <MapPin size={20} />, color: '#1d4ed8', section: 'jobs' as const },
    { label: 'Today Attendance', value: metrics?.attendance_today ?? 0, icon: <Clock size={20} />, color: '#1e3a5f', section: 'attendance' as const },
    { label: 'Applications', value: metrics?.applications ?? 0, icon: <FileText size={20} />, color: '#5b21b6', section: 'applications' as const },
    { label: 'Pending Approvals', value: metrics?.pending_approvals ?? 0, icon: <TrendingUp size={20} />, color: '#854d0e', section: 'approvals' as const },
  ];

  return (
    <motion.div variants={containerVariants} initial="hidden" animate="show" className="p-6 space-y-6">
      <motion.div variants={itemVariants} className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: '#0f1e3c' }}>Dashboard</h1>
          <p className="text-sm text-gray-500 mt-0.5">Welcome back, {userName}</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-gray-400">
          <Activity size={14} style={{ color: '#22c55e' }} />
          <span>Live</span>
          <motion.div className="w-2 h-2 rounded-full bg-green-500" animate={{ opacity: [1, 0.3, 1] }} transition={{ duration: 2, repeat: Infinity }} />
        </div>
      </motion.div>

      {error && (
        <motion.div variants={itemVariants} className="flex items-center gap-2 px-4 py-3 rounded-xl bg-red-50 text-red-600 text-sm">
          <AlertCircle size={15} className="flex-shrink-0" />{error}
        </motion.div>
      )}

      {loading && <motion.p variants={itemVariants} className="text-sm text-gray-400">Loading dashboard...</motion.p>}

      <motion.div variants={containerVariants} className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map(kpi => (
          <motion.div key={kpi.label} variants={itemVariants}>
            <FlipCard icon={kpi.icon} label={kpi.label} value={<AnimatedCounter target={kpi.value} />} color={kpi.color} onTap={() => onNavigate(kpi.section)} />
          </motion.div>
        ))}
      </motion.div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <motion.div variants={itemVariants} className="xl:col-span-2 rounded-2xl p-6" style={{ background: 'white', boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
          <div className="flex items-center justify-between mb-5">
            <h2 className="font-bold text-gray-900 flex items-center gap-2"><MapPin size={16} style={{ color: '#8b1a1a' }} />Area-wise Stats</h2>
            <span className="text-xs text-gray-400">Top {areaStats.length} Cities</span>
          </div>
          {areaStats.length === 0 ? <p className="text-sm text-gray-400 py-6 text-center">No location data yet</p> : (
            <div className="space-y-4">
              {areaStats.map(area => (
                <div key={area.city} className="flex items-center gap-4">
                  <div className="w-24 text-sm font-medium text-gray-700 truncate">{area.city}</div>
                  <div className="flex-1 flex gap-2">
                    <div className="flex-1">
                      <div className="flex justify-between text-xs text-gray-400 mb-1"><span>Associates</span><span>{area.associates}</span></div>
                      <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden"><motion.div className="h-full rounded-full" style={{ background: '#0f1e3c' }} initial={{ width: 0 }} animate={{ width: `${(area.associates / maxAssociates) * 100}%` }} transition={{ duration: 0.8, delay: 0.3 }} /></div>
                    </div>
                    <div className="flex-1">
                      <div className="flex justify-between text-xs text-gray-400 mb-1"><span>Jobs</span><span>{area.jobs}</span></div>
                      <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden"><motion.div className="h-full rounded-full" style={{ background: '#8b1a1a' }} initial={{ width: 0 }} animate={{ width: `${(area.jobs / maxJobs) * 100}%` }} transition={{ duration: 0.8, delay: 0.4 }} /></div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </motion.div>

        <motion.div variants={itemVariants} className="rounded-2xl p-6" style={{ background: 'white', boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
          <h2 className="font-bold text-gray-900 flex items-center gap-2 mb-5"><Activity size={16} style={{ color: '#8b1a1a' }} />Recent Activity</h2>
          {activities.length === 0 ? <p className="text-sm text-gray-400 py-6 text-center">No recent activity</p> : (
            <div className="space-y-4 max-h-80 overflow-y-auto pr-1">
              {activities.map((activity, index) => {
                const color = activityColor(activity.type);
                return (
                  <motion.button key={activity.id} type="button" onClick={() => onOpenActivity(activity)} className="flex w-full gap-3 items-start text-left" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * 0.05 }}>
                    <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5" style={{ background: `${color}15`, color }}>{activityIcon(activity.type)}</div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-gray-700 leading-snug">{activity.description}</p>
                      {activity.associated_user && <p className="text-xs text-gray-500 mt-0.5">{activity.associated_user}</p>}
                      <p className="text-xs text-gray-400 mt-0.5">{new Date(activity.occurred_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })}</p>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          )}
        </motion.div>
      </div>

      <motion.div variants={itemVariants}><DashboardTransactions role={role} onOpenUser={onOpenUser} /></motion.div>

      <motion.div variants={itemVariants} className="rounded-2xl p-6" style={{ background: 'white', boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-bold text-gray-900 flex items-center gap-2"><MapPin size={16} style={{ color: '#8b1a1a' }} />Registered Sites Map</h2>
          <div className="flex gap-3 text-xs text-gray-400">
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-700 inline-block" /> {sites.filter(site => site.has_valid_coordinates).length} mapped sites</span>
            {sites.some(site => !site.has_valid_coordinates) && <span>{sites.filter(site => !site.has_valid_coordinates).length} without valid coordinates</span>}
          </div>
        </div>
        <AdminOverviewMap sites={sites} mapHeight={380} />
      </motion.div>

      <motion.div variants={itemVariants} className="rounded-2xl p-6" style={{ background: 'linear-gradient(135deg, #0f1e3c, #1a2d50)', boxShadow: '0 8px 32px rgba(15,30,60,0.2)' }}>
        <h2 className="font-bold text-white flex items-center gap-2 mb-4"><Shield size={16} style={{ color: '#8b1a1a' }} />Associate Status Overview</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Active', value: associateStatus?.active ?? 0, color: '#22c55e' },
            { label: 'Blocked', value: associateStatus?.blocked ?? 0, color: '#ef4444' },
            { label: 'Fully Verified', value: associateStatus?.fully_verified ?? 0, color: '#38bdf8' },
            { label: 'Pending Verification', value: associateStatus?.pending_verification ?? 0, color: '#f59e0b' },
          ].map(stat => (
            <button key={stat.label} type="button" onClick={() => onNavigate('associates')} className="text-center">
              <motion.div className="text-3xl font-bold" style={{ color: stat.color }} initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', delay: 0.5 }}>{stat.value}</motion.div>
              <div className="text-xs text-white/50 mt-1">{stat.label}</div>
              <motion.div className="h-0.5 rounded-full mt-2 mx-auto" style={{ background: stat.color }} initial={{ width: 0 }} animate={{ width: '60%' }} transition={{ delay: 0.7, duration: 0.5 }} />
            </button>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}
