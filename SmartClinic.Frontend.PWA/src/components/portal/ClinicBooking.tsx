import { PatientResults, tabs, visitTab } from './VisitResults';
import { CalendarClock, MapPin, RefreshCw } from 'lucide-react';
import { ReferralJourney } from '../workspace/ReferralWorkflow';
import { AppointmentActions } from './AppointmentActions';
import { useEffect, useState } from 'react';
import { clinicService as api, clinicTime, type ClinicDoctor, type Slot, type ClinicAppointment } from '../../services/clinicService';
import { authErrorMessage } from '../../services/authService';
const field='w-full border border-slate-200 rounded-xl p-3';
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date());

export function ClinicBooking({doctorId,onLogin,isGuest}:{doctorId?:string;onLogin:()=>void;isGuest:boolean}) {
  const [doctors,setDoctors]=useState<ClinicDoctor[]>([]),[department,setDepartment]=useState(''),[doctor,setDoctor]=useState(doctorId??''),[date,setDate]=useState(today),[slots,setSlots]=useState<Slot[]>([]),[slot,setSlot]=useState(''),[symptom,setSymptom]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[success,setSuccess]=useState(''),[revision,setRevision]=useState(0);
  useEffect(()=>{let live=true;api.doctors().then(d=>{if(live)setDoctors(d);}).catch(e=>{if(live)setError(authErrorMessage(e));});return()=>{live=false;};},[]);
  useEffect(()=>{let live=true;setSlots([]);setSlot('');setLoading(true);if(!doctor){setLoading(false);return;}api.slots(doctor,date).then(s=>{if(live){setSlots(s);}}).catch(e=>{if(live)setError(authErrorMessage(e));}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[doctor,date,revision]);
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    setAvailableDates([]);
    if (doctor) api.availableDates(doctor).then(days => {
      if (!live) return;
      setAvailableDates(days);
      if (days.length) setDate(current => days.includes(current) ? current : days[0]);
    }).catch(e => { if (live) setError(authErrorMessage(e)); });
    return () => { live = false; };
  }, [doctor, revision]);
  const submit=async()=>{if(isGuest){onLogin();return;}setBusy(true);setError('');setSuccess('');try{await api.book(slot,symptom);setSuccess('Đặt lịch thành công. Bạn có thể xem lịch tại Lịch khám của tôi.');setRevision(x=>x+1);}catch(e){setError(authErrorMessage(e));setRevision(x=>x+1);}finally{setBusy(false);}};
  useEffect(()=>{setError('');},[doctor,date]);
  const selected=doctors.find(d=>d.id===doctor);
  return <div className="max-w-3xl mx-auto border border-slate-200 rounded-2xl p-6 space-y-5"><h1 className="text-2xl font-bold text-sky-700">Đặt lịch khám</h1><p>Chọn khoa, bác sĩ và khung giờ còn trống.</p>
    {success && <p role="status" className="text-green-700 bg-green-50 p-3 rounded-xl">{success}</p>}{error && <p role="alert" className="text-red-600">{error}</p>}
    <label className="block">Khoa<select className={field} value={department} onChange={e=>{setDepartment(e.target.value);setDoctor('');setSuccess('');}}><option value="">Tất cả khoa</option>{[...new Map(doctors.map(d=>[d.departmentId,d.departmentName])).entries()].map(([id,name])=><option key={id} value={id??''}>{name}</option>)}</select></label>
    <label className="block">Bác sĩ<select className={field} value={doctor} onChange={e=>{setDoctor(e.target.value);setSuccess('');}}><option value="">Chọn bác sĩ</option>{doctors.filter(d=>d.acceptingBookings&&(!department||d.departmentId===Number(department))).map(d=><option key={d.id} value={d.id}>{d.title} {d.fullName} — {d.departmentName}</option>)}</select></label>
    {selected && <p className="text-sky-700">Phí khám: {selected.consultationFee.toLocaleString('vi-VN')} đ</p>}
    {availableDates.length > 0 && <label className="block">Ngày còn chỗ<select className={field} value={availableDates.includes(date) ? date : ''} onChange={e => setDate(e.target.value)}>
      <option value="" disabled>Chọn ngày còn chỗ</option>{availableDates.map(day => <option key={day} value={day}>{new Date(day + 'T12:00:00+07:00').toLocaleDateString('vi-VN', {weekday:'long', day:'numeric', month:'numeric', year:'numeric', timeZone:'Asia/Ho_Chi_Minh'})}</option>)}
    </select></label>}
    <label className="block">Ngày khám<input className={field} type="date" min={today()} value={date} onChange={e=>{if(e.target.value)setDate(e.target.value);}}/></label>
    {loading?<p>Đang tải khung giờ…</p>:doctor && <div><p className="font-semibold mb-3">Khung giờ trống (giờ Việt Nam)</p><div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{slots.map(s=><button disabled={busy} key={s.id} className={'border rounded-xl p-3 text-sm '+(slot===s.id?'border-sky-600 bg-sky-50 text-sky-700':'border-slate-200')} onClick={()=>setSlot(s.id)}>{clinicTime(s.startTime)}<span className="block">Phòng {s.room}</span></button>)}</div>{slots.length===0 && <p className="text-slate-500">Bác sĩ chưa có khung giờ trống trong ngày này. Vui lòng chọn ngày khác.</p>}</div>}
    <label className="block">Lý do khám<textarea className={field} maxLength={2000} value={symptom} onChange={e=>setSymptom(e.target.value)}/></label><button disabled={busy||!slot} className="bg-[#0084c7] text-white rounded-xl px-6 py-3 disabled:opacity-50" onClick={()=>void submit()}>{busy?'Đang đặt lịch…':isGuest?'Đăng nhập để đặt lịch':'Xác nhận đặt lịch'}</button>
  </div>;
}
const visitStatuses: Record<string, [string, string]> = {
  Pending: ['Chờ xác nhận', 'bg-amber-50 text-amber-800 ring-amber-200'],
  Confirmed: ['Đã xác nhận', 'bg-teal-50 text-teal-800 ring-teal-200'],
  Rejected: ['Đã từ chối', 'bg-red-50 text-red-700 ring-red-200'],
  Declined: ['Đã từ chối', 'bg-red-50 text-red-700 ring-red-200'],
  Cancelled: ['Đã hủy', 'bg-rose-50 text-rose-700 ring-rose-200'],
  CheckedIn: ['Đã tiếp nhận', 'bg-cyan-50 text-cyan-800 ring-cyan-200'],
  InProgress: ['Đang khám', 'bg-blue-50 text-blue-700 ring-blue-200'],
  AwaitingCLS: ['Cận lâm sàng', 'bg-violet-50 text-violet-700 ring-violet-200'],
  WaitingReturn: ['Chờ khám lại', 'bg-orange-50 text-orange-800 ring-orange-200'],
  Resumed: ['Đang khám lại', 'bg-indigo-50 text-indigo-700 ring-indigo-200'],
  Completed: ['Hoàn tất', 'bg-emerald-50 text-emerald-800 ring-emerald-200'],
  NoShow: ['Không đến', 'bg-slate-100 text-slate-700 ring-slate-200'],
};

export function ClinicAppointments() {
  const [tab,setTab]=useState<number>();
  useEffect(()=>{const refresh=()=>setRevision(x=>x+1);window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[]);
  const [items,setItems]=useState<ClinicAppointment[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);
  useEffect(()=>{let live=true;setLoading(true);const load=()=>api.appointments().then(d=>{if(live){setItems(d);setError('');}}).catch(e=>{if(live)setError(authErrorMessage(e));}).finally(()=>{if(live)setLoading(false);});void load();const timer=setInterval(load,10000);return()=>{live=false;clearInterval(timer);};},[revision]);
  const active=tab ?? (items.some(a=>visitTab(a.status)===1) ? 1 :
    items.length && items.every(a=>visitTab(a.status)===2) ? 2 : 0);
  const visible=items.filter(a=>visitTab(a.status)===active);
  return <section className="min-h-[50vh] space-y-5 pb-16 sm:pb-24"><header className="flex items-center justify-between gap-4"><h1 className="text-2xl font-bold text-sky-700">Lịch khám của tôi</h1><button type="button" disabled={loading} aria-label="Tải lại lịch khám" title="Tải lại lịch khám" className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-sky-100 bg-sky-50 text-sky-700 transition hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:opacity-50" onClick={()=>setRevision(x=>x+1)}><RefreshCw aria-hidden="true" className={`size-4 ${loading?'animate-spin':''}`} /></button></header>
    <div className="flex flex-wrap gap-2 rounded-xl bg-slate-100 p-1">
      {tabs.map((label,i)=><button type="button" key={label} aria-pressed={active===i} onClick={()=>setTab(i)}
        className={'flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold '+(active===i?'bg-white text-sky-700 shadow-sm':'text-slate-600')}>
        {label} ({items.filter(a=>visitTab(a.status)===i).length})
      </button>)}
    </div>
    {error&&<p role="alert" className="text-red-600">{error} <button onClick={()=>setRevision(x=>x+1)}>Thử lại</button></p>}{loading&&!items.length?<p>Đang tải…</p>:!visible.length?<p>{["Bạn chưa có lịch hẹn.","Không có lượt khám đang diễn ra.","Chưa có lần khám hoàn tất."][active]}</p>:visible.map(a=>{
      const [label,color]=visitStatuses[a.status] ?? [a.status,'bg-slate-100 text-slate-700 ring-slate-200'];
      const summary=<div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5"><CalendarClock size={16} className="text-sky-600"/>{clinicTime(a.startTime)}</span>
          <span className="inline-flex items-center gap-1.5"><MapPin size={16} className="text-sky-600"/>Phòng {a.room || 'chưa phân'}</span>
        </div>
        {a.symptom && <p className="break-words text-sm text-slate-700 [overflow-wrap:anywhere]">{a.symptom}</p>}
      </div>;
      return <article key={a.id} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3 sm:items-center">
          <h2 className="min-w-0 font-bold text-slate-900">{a.doctorName}{a.departmentName && <> · {a.departmentName}</>}</h2>
          <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${color}`}>
            <span aria-hidden="true" className="size-1.5 rounded-full bg-current"/>{label}
          </span>
        </div>
        {active===2 ? <PatientResults id={a.id}>{summary}</PatientResults> : <>
          {summary}
          {active===1 && <ReferralJourney visitId={a.id}/>}
          <AppointmentActions appointment={a} onSaved={()=>setRevision(x=>x+1)}/>
        </>}
      </article>;
    })}
  </section>;
}
