import { HospitalBrand } from '../common/HospitalBrand';
import React, { useEffect } from 'react';
import { AccountAvatar } from '../common/AccountAvatar';
import { useAuthStore } from '../../store/useAuthStore';
import { useClinicStore } from '../../store/useClinicStore';
import { 
  Home,
  CalendarCheck, 
  UserPlus, 
  Clock, 
  Stethoscope, 
  Scan, 
  BarChart3, 
  Sparkles, 
  Database, 
  History, 
  ShieldCheck, 
  LogOut,
  ChevronRight,
  Users,
  Newspaper
} from 'lucide-react';

interface WorkspaceLayoutProps {
  children: React.ReactNode;
  onOpenPortal?: () => void;
}

export const WorkspaceLayout: React.FC<WorkspaceLayoutProps> = ({ children, onOpenPortal }) => {
  const { currentUser, activeRole, activeDoctorId, setActiveDoctorId, setDemoState, isDemo, logout } = useAuthStore();
  const { currentWorkspaceNav, setWorkspaceNav } = useClinicStore();

  const isReceptionist = activeRole === 'receptionist';
  const isDoctor = activeRole === 'doctor_primary' || activeRole === 'doctor_imaging';
  const isAdmin = activeRole === 'admin';
  const hasScrollableTable = (isReceptionist && !isDemo) || isAdmin && ['departments', 'doctors', 'services', 'schedules', 'user_management', 'news_management', 'rag_kb', 'master_data', 'audit_logs', 'appointments'].includes(currentWorkspaceNav);

  // Navigation Items per Role
  const receptionistMenu = [
    { id: 'appointments', label: 'Quản lý & Duyệt lịch hẹn', icon: <CalendarCheck className="w-4 h-4" /> },
    { id: 'walkin', label: 'Đón tiếp Khách vãng lai (Walk-in)', icon: <UserPlus className="w-4 h-4" /> },
    { id: 'queue', label: 'Tiếp nhận & Check-in', icon: <Clock className="w-4 h-4" /> },
  ];

  const doctorMenu = [
    { id: 'emr_workspace', label: 'Bàn khám Bệnh án EMR', icon: <Stethoscope className="w-4 h-4" /> },
    { id: 'subclinical_orders', label: 'Phiếu Cận lâm sàng Khoa', icon: <Scan className="w-4 h-4" /> },
  ];

  const adminMenu = [
    ...(!isDemo ? [{ id: 'appointments', label: 'Quản lý & Duyệt lịch hẹn', icon: <CalendarCheck className="w-4 h-4" /> }] : []),
    { id: 'analytics', label: 'Dashboard Thống kê HIS', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'user_management', label: 'Quản lý Tài khoản & Phân quyền', icon: <Users className="w-4 h-4" /> },
    { id: 'news_management', label: 'Quản lý Tin tức & Bài báo', icon: <Newspaper className="w-4 h-4" /> },
    ...(!isDemo ? [
      { id: 'departments', label: 'Quản lý Khoa', icon: <Database className="w-4 h-4" /> },
      { id: 'doctors', label: 'Quản lý Hồ sơ Bác sĩ', icon: <Stethoscope className="w-4 h-4" /> },
      { id: 'services', label: 'Quản lý dịch vụ y tế', icon: <Database className="w-4 h-4" /> },
      { id: 'rooms', label: 'Theo dõi phòng khám', icon: <CalendarCheck className="w-4 h-4" /> },
      { id: 'usage', label: 'Thống kê cận lâm sàng', icon: <BarChart3 className="w-4 h-4" /> },
      { id: 'schedules', label: 'Quản lý Ca khám', icon: <CalendarCheck className="w-4 h-4" /> },
    ] : []),
    { id: 'rag_kb', label: 'Quản trị Kho tri thức RAG', icon: <Sparkles className="w-4 h-4" /> },
    ...(isDemo ? [{ id: 'master_data', label: 'Quản lý Danh mục & Lịch trực', icon: <Database className="w-4 h-4" /> }] : []),
    { id: 'audit_logs', label: 'Nhật ký Kiểm toán (Audit Logs)', icon: <History className="w-4 h-4" /> },
  ];

  useEffect(() => {
    if (isDemo) return;
    setWorkspaceNav(isAdmin ? 'user_management' : isReceptionist ? 'appointments' : activeRole === 'doctor_imaging' ? 'subclinical_orders' : 'emr_workspace');
  }, [isDemo, isAdmin, isReceptionist, activeRole, setWorkspaceNav]);

  const activeMenuItems = isReceptionist ? receptionistMenu : isDoctor ? doctorMenu.filter(item => isDemo || item.id === (activeRole === 'doctor_imaging' ? 'subclinical_orders' : 'emr_workspace')) : adminMenu;

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-[#F4F6F8] text-slate-800">
      
      {/* 1. FIXED LEFT SIDEBAR (260px) */}
      {!isDoctor && <aside className="w-[260px] flex-shrink-0 bg-white border-r border-slate-200/90 flex min-h-0 flex-col overflow-hidden shadow-xs z-30">
        
        {/* Top Branding & Context Section */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {/* Logo Workspace Lockup */}
          <div className="p-4 border-b border-slate-100">
            <HospitalBrand compact />
            <p className="mt-1 pl-[50px] text-[10px] text-slate-400">
              {isReceptionist ? 'Phân hệ Tiếp đón Lễ tân' : 'Trung tâm Quản trị'}
            </p>
          </div>

          {/* Navigation Menu */}
          <nav className="p-3 space-y-1">
            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider px-2 block mb-1">
              Chức năng chuyên môn
            </span>
            {activeMenuItems.map((item) => {
              const isActive = currentWorkspaceNav === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setWorkspaceNav(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-left transition ${
                    isActive
                      ? 'bg-blue-50 text-[#005a8b] font-bold border-l-4 border-[#0084c7] shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className={isActive ? 'text-[#0084c7]' : 'text-slate-400'}>{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom User Info & Back to Public Portal */}
        <div className="shrink-0 p-3 border-t border-slate-100 bg-slate-50/50 space-y-2">
          <div className="flex items-center gap-2.5 p-2 bg-white rounded-xl border border-slate-200/80">
            <AccountAvatar src={currentUser.avatarUrl} className="size-8 rounded-lg" />
            <div className="flex-1 min-w-0">
              <h4 title={currentUser.fullName} className="text-xs font-bold text-slate-900 truncate">{currentUser.fullName}</h4>
              <p className="text-[10px] text-[#0072bc] font-semibold truncate">
                {isReceptionist ? 'Lễ tân tiếp đón' : 'Quản trị viên'}
              </p>
            </div>
          </div>

          {isAdmin && onOpenPortal && <button type="button" onClick={onOpenPortal}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-[#0084c7] hover:bg-sky-100">
            <Home className="size-4" /> Về trang chủ
          </button>}

          <button
            onClick={() => isDemo ? setDemoState(1) : logout()}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{isDemo ? 'Thoát phiên demo' : 'Đăng xuất'}</span>
          </button>
        </div>

      </aside>}

      {/* 2. RIGHT WORKSPACE CONTENT VIEWPORT */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        
        {isDoctor ? (
          <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
            <HospitalBrand />
            {isDemo && <div className="flex flex-wrap gap-2 text-xs">
              <select aria-label="Bác sĩ demo" className="rounded-lg border border-slate-200 p-2"
                value={activeDoctorId} onChange={e => setActiveDoctorId(e.target.value as typeof activeDoctorId)}>
                <option value="DOC-01">DOC-01 · Tiêu hóa</option>
                <option value="DOC-02">DOC-02 · CĐHA</option>
              </select>
              <select aria-label="Bàn làm việc demo" className="rounded-lg border border-slate-200 p-2"
                value={currentWorkspaceNav} onChange={e => setWorkspaceNav(e.target.value)}>
                {doctorMenu.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </div>}
            <div className="ml-auto flex min-w-0 items-center gap-3 text-xs">
              <AccountAvatar src={currentUser?.avatarUrl} className="size-10 shrink-0 rounded-full" />
              <div className="min-w-0">
                <div className="truncate text-sm font-bold">{currentUser?.fullName}</div>
                <div className="text-[#0084c7]">Bác sĩ {activeDoctorId && `(${activeDoctorId})`}</div>
              </div>
              <button type="button" onClick={() => isDemo ? setDemoState(1) : logout()}
                className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 font-semibold text-slate-600 hover:bg-slate-100">
                <LogOut className="size-4" />{isDemo ? 'Thoát phiên demo' : 'Đăng xuất'}
              </button>
            </div>
          </header>
        ) : (
        <header className="h-12 bg-white border-b border-slate-200/80 px-6 flex items-center justify-between gap-4 flex-shrink-0">
          
          {/* Left Breadcrumb */}
          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
            <span className="font-bold text-slate-800">
              {isReceptionist ? 'Bàn Lễ tân' : 'Quản trị Hệ thống'}
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
            <span className="text-[#005a8b] font-bold capitalize">
              {activeMenuItems.find(i => i.id === currentWorkspaceNav)?.label || currentWorkspaceNav}
            </span>
          </div>

          {/* Right Status Badges */}
          <div className="flex items-center gap-3 text-xs">
            <div className="text-slate-500 text-[11px]">
              Phòng khám: <strong>Khu vực Tiếp đón</strong>
            </div>
          </div>

        </header>
        )}

        {/* WORKSPACE MAIN BODY */}
        <div className={`flex-1 min-h-0 p-6 ${hasScrollableTable ? 'flex flex-col overflow-hidden' : 'overflow-y-auto'}`}>
          {children}
        </div>

      </div>

    </div>
  );
};
