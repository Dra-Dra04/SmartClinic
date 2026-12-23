import { StaffAppointmentsPage } from './components/workspace/StaffAppointmentsPage';
import { AUTH_EXPIRED_EVENT, watchSession } from './services/axiosClient';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { useAuthStore } from './store/useAuthStore';
import { useClinicStore } from './store/useClinicStore';
import { DemoRoleSwitcherBar } from './components/layout/DemoRoleSwitcherBar';
import { PortalLayout } from './components/layout/PortalLayout';
import { WorkspaceLayout } from './components/layout/WorkspaceLayout';
import { PortalHome } from './components/portal/PortalHome';
import { ClinicDoctors } from './components/portal/ClinicDoctors';
import { ClinicBooking, ClinicAppointments } from './components/portal/ClinicBooking';
import { BookingWizardPage } from './components/portal/BookingWizardPage';
import { OnboardingProfilePage } from './components/portal/OnboardingProfilePage';
import { DoctorFees } from './components/portal/DoctorFees';
import { PatientVisitsPage } from './components/portal/PatientVisitsPage';
import { SpecialtyDetailTemplate } from './components/portal/templates/SpecialtyDetailTemplate';
import { DoctorsDirectoryTemplate } from './components/portal/templates/DoctorsDirectoryTemplate';
import { PricingServicesTemplate } from './components/portal/templates/PricingServicesTemplate';
import { AuthModal } from './components/portal/AuthModal';
import { ReceptionistDesk } from './components/workspace/ReceptionistDesk';
import { ServiceInbox } from './components/workspace/ReferralWorkflow';
import { ConsultationWorkspace, DoctorWorkspace } from './components/workspace/DoctorWorkspace';
import { AdminWorkspace } from './components/workspace/AdminWorkspace';
import { OnboardingGuardModal } from './components/modals/OnboardingGuardModal';
import { SPECIALTIES_DATA } from './services/mockData';
import { Doctor, Specialty } from './types';

export default function App() {
  const [sessionNotice, setSessionNotice] = useState('');
  useEffect(() => watchSession(setSessionNotice), []);
  const { currentUser, activeRole, isDemo, isInitializing, initializeAuth, logout, enterDemo, exitDemo, isLoading, profileLoading, error } = useAuthStore();
  useEffect(() => {
    void initializeAuth();
    const expired = () => { logout(); useAuthStore.setState({ error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' }); };
    window.addEventListener(AUTH_EXPIRED_EVENT, expired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, expired);
  }, [initializeAuth, logout]);
  const { currentPortalNav, setPortalNav } = useClinicStore();

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalNotice, setAuthModalNotice] = useState<string>('');
  const [selectedDoctorForBooking, setSelectedDoctorForBooking] = useState<Doctor | undefined>(undefined);
  const [clinicDoctorId, setClinicDoctorId] = useState<string>();
  const openClinicBooking = (id: string) => { setClinicDoctorId(id); setPortalNav('booking'); };
  const [selectedSpecialty, setSelectedSpecialty] = useState<Specialty>(SPECIALTIES_DATA[0]);

  const handlePromptLogin = (customMessage?: string) => {
    setAuthModalNotice(
      customMessage || 'Vui lòng đăng nhập hoặc đăng ký tài khoản bệnh nhân để tiến hành đặt lịch khám!'
    );
    setIsAuthModalOpen(true);
  };

  const handleOpenBooking = (doctor?: Doctor) => {
    if (!isDemo) setClinicDoctorId(undefined);
    if (activeRole === 'guest') {
      handlePromptLogin('Vui lòng đăng nhập hoặc đăng ký tài khoản để tiến hành đặt lịch khám.');
      return;
    }
    setSelectedDoctorForBooking(doctor);
    setPortalNav('booking');
  };

  const [adminPortalOpen, setAdminPortalOpen] = useState(false);
  useEffect(() => { setAdminPortalOpen(false); }, [activeRole]);
  const isPortalMode = activeRole === 'guest' || activeRole === 'patient' || (activeRole === 'admin' && adminPortalOpen);

  if (isInitializing) return <div role="status" className="p-8">Đang kiểm tra phiên đăng nhập và tải hồ sơ…</div>;
  return (
    <div className={`${isPortalMode ? 'min-h-screen' : 'h-dvh overflow-hidden'} flex flex-col font-sans antialiased text-slate-800 bg-white`}>
      {/* 1. DEMO ROLE SWITCHER BAR (Sticky at topmost edge for exam grading & demonstration) */}
      {sessionNotice && <div role="status" className="bg-amber-50 p-2 text-center">{sessionNotice}</div>}
      {isDemo && <div className="bg-slate-900 text-white p-3 text-sm flex flex-wrap gap-4 items-center">
        <span>{isDemo ? 'CHẾ ĐỘ DEMO — dữ liệu giả, thao tác không lưu vào máy chủ' : 'CHẾ ĐỘ THẬT — đăng nhập và hồ sơ lưu trên máy chủ; danh mục công khai còn là dữ liệu mẫu'}</span>
        <button disabled={isLoading || profileLoading} className="underline" onClick={() => { setIsAuthModalOpen(false); setPortalNav('home'); if (isDemo) void exitDemo(); else enterDemo(); }}>{isDemo ? 'Quay về chế độ thật' : 'Mở chế độ demo'}</button>
      </div>}
      {isDemo && <DemoRoleSwitcherBar />}
      {!isDemo && error && <div role="alert" className="p-3 bg-red-50">{error} <button className="underline" onClick={() => void initializeAuth()}>Thử lại kết nối</button></div>}


      {/* 3. STRICT LAYOUT ISOLATION ROUTING */}
      {isPortalMode ? (
        /* =========================================================================
           ROOT LAYOUT A: PORTAL LAYOUT (GUEST & PATIENTS ONLY)
           Features: Top Utility Bar + Sticky Navbar + Portal Content + Footer +
           Messenger AI RAG Chat Widget
        ========================================================================= */
        <PortalLayout
          onOpenAdminWorkspace={() => setAdminPortalOpen(false)}
          onOpenAuthModal={() => handlePromptLogin()}
          onOpenBookingWizard={() => handleOpenBooking()}
        >
          {/* Template 1: Main Portal Home (Hero, 4 Quick Actions, 8 Specialties, Doctors, Pricing, FAQ) */}
          {(currentPortalNav === 'home' || currentPortalNav === 'instructions') && (
            <PortalHome 
              onOpenBookingWizard={handleOpenBooking} 
              onBookClinicDoctor={openClinicBooking}
              onSelectSpecialty={(spec) => {
                setSelectedSpecialty(spec);
                // Giữ nguyên ở Trang chủ với hiệu ứng phóng to / thu nhỏ tại chỗ theo yêu cầu
              }}
              onOpenAuthModal={() => handlePromptLogin('Vui lòng đăng nhập hoặc đăng ký tài khoản để tiến hành đặt lịch khám.')}
            />
          )}

          {/* Template 2: Dedicated Specialty Detail View (Specialty info + doctors in this specialty) */}
          {currentPortalNav === 'specialties' && (
            !isDemo ? <ClinicDoctors onBook={openClinicBooking}/> : <SpecialtyDetailTemplate
              specialty={selectedSpecialty}
              onBack={() => setPortalNav('home')}
              onSelectDoctor={(doc) => handleOpenBooking(doc)}
              onBookSpecialty={(spec) => {
                setSelectedSpecialty(spec);
                handleOpenBooking();
              }}
            />
          )}

          {/* Template 3: Doctors Directory View */}
          {currentPortalNav === 'doctors' && (
            !isDemo ? <ClinicDoctors onBook={openClinicBooking}/> : <DoctorsDirectoryTemplate
              onBack={() => setPortalNav('home')}
              onSelectDoctor={(doc) => handleOpenBooking(doc)}
            />
          )}

          {/* Template 4: Pricing & Clinical Services Table View */}
          {currentPortalNav === 'pricing' && (
            !isDemo ? <DoctorFees onBook={openClinicBooking}/> :
              <PricingServicesTemplate onBack={()=>setPortalNav('home')} onBookService={()=>handleOpenBooking()}/>
          )}

          {/* Template 5: Booking 3-Step Wizard with Login Prompt / Onboarding Gate & Overbooking Guard */}
          {currentPortalNav === 'booking' && (
            <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
              {!isDemo ? <ClinicBooking doctorId={clinicDoctorId} isGuest={activeRole==='guest'} onLogin={()=>handlePromptLogin()} /> : <BookingWizardPage
                initialDoctor={selectedDoctorForBooking} 
                onOpenAuthModal={() => handlePromptLogin('Vui lòng đăng nhập hoặc đăng ký tài khoản để tiến hành đặt lịch khám.')}
              />}
            </div>
          )}

          {/* Template 6: Patient Medical Visits, 5-Step Live Stepper & EMR Prescriptions */}
          {currentPortalNav === 'my-visits' && (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
              {!isDemo ? <ClinicAppointments key={currentUser.id}/> : <PatientVisitsPage />}
            </div>
          )}

          {/* Template 7: Patient Personal & Health Profile Onboarding */}
          {currentPortalNav === 'profile' && (
            <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
              <OnboardingProfilePage />
            </div>
          )}
        </PortalLayout>
      ) : (
        /* =========================================================================
           ROOT LAYOUT B: WORKSPACE LAYOUT (CLINICAL DESKS & ADMIN ONLY)
           Features: Fixed 260px Sidebar + Thin Topbar (Breadcrumb + Gateway Status) +
           High-Density Workspace.
           NO Banner, NO Hospital Footer, NO Patient Chat Widget.
        ========================================================================= */
        (isDemo || ['admin', 'receptionist', 'doctor_primary', 'doctor_imaging'].includes(activeRole)) ? <WorkspaceLayout onOpenPortal={() => { setPortalNav('home'); setAdminPortalOpen(true); }}>
          {/* Receptionist Desk */}
          {activeRole === 'receptionist' && (isDemo ? <ReceptionistDesk /> : <StaffAppointmentsPage />)}

          {/* Clinical Doctor Workspace (DOC-01 Primary & DOC-02 Imaging) */}
          {(activeRole === 'doctor_primary' || activeRole === 'doctor_imaging') && (
            !isDemo && activeRole === 'doctor_primary' ? <ConsultationWorkspace /> : !isDemo && activeRole === 'doctor_imaging' ? <ServiceInbox /> : <DoctorWorkspace />
          )}

          {/* Admin Workspace (HIS Dashboard Analytics, RAG Knowledge Base, Master Data, Audit Logs with Diff) */}
          {activeRole === 'admin' && <AdminWorkspace />}
        </WorkspaceLayout> : <div className="p-8 space-y-4"><p>{activeRole === 'doctor' ? 'Workspace bác sĩ chưa được kết nối API phân công.' : 'Workspace quản trị chưa kết nối máy chủ. Hãy dùng chế độ demo để xem.'}</p><button className="underline" onClick={logout}>Đăng xuất</button></div>
      )}

      {/* Global Modals for Portal Interactions */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        noticeMessage={authModalNotice}
      />

      <OnboardingGuardModal />
    </div>
  );
}
