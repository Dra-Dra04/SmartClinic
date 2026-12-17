import { RefreshCw } from 'lucide-react';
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
export function ClinicAppointments() {
  useEffect(()=>{const refresh=()=>setRevision(x=>x+1);window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[]);
  const [items,setItems]=useState<ClinicAppointment[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);
  useEffect(()=>{let live=true;setLoading(true);api.appointments().then(d=>{if(live){setItems(d);setError('');}}).catch(e=>{if(live)setError(authErrorMessage(e));}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[revision]);
  return <section className="min-h-[50vh] space-y-5 pb-16 sm:pb-24"><header className="flex items-center justify-between gap-4"><h1 className="text-2xl font-bold text-sky-700">Lịch khám của tôi</h1><button type="button" disabled={loading} aria-label="Tải lại lịch khám" title="Tải lại lịch khám" className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-sky-100 bg-sky-50 text-sky-700 transition hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:opacity-50" onClick={()=>setRevision(x=>x+1)}><RefreshCw aria-hidden="true" className={`size-4 ${loading?'animate-spin':''}`} /></button></header>{error&&<p role="alert" className="text-red-600">{error} <button onClick={()=>setRevision(x=>x+1)}>Thử lại</button></p>}{loading?<p>Đang tải…</p>:items.length===0?<p>Bạn chưa có lịch hẹn.</p>:items.map(a=><article key={a.id} className="border border-slate-200 rounded-xl p-5 space-y-2"><h2 className="font-bold">{a.doctorName} · {a.departmentName}</h2><p>{clinicTime(a.startTime)}</p><span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${a.status==='Confirmed'?'border-emerald-200 bg-emerald-50 text-emerald-700':['Rejected','Declined','Cancelled'].includes(a.status)?'border-red-200 bg-red-50 text-red-700':'border-slate-200 bg-slate-100 text-slate-600'}`}>{({Pending:'Chờ xác nhận',Confirmed:'Đã xác nhận',Rejected:'Đã từ chối',Declined:'Đã từ chối',Cancelled:'Đã hủy',CheckedIn:'Đã tiếp nhận',InProgress:'Đang khám',Completed:'Hoàn tất',NoShow:'Không đến'} as Record<string,string>)[a.status]??a.status}</span><p>{a.symptom}</p>{a.status === 'CheckedIn' && <ReferralJourney visitId={a.id} />}<AppointmentActions appointment={a} onSaved={()=>setRevision(x=>x+1)}/></article>)}</section>;
}
