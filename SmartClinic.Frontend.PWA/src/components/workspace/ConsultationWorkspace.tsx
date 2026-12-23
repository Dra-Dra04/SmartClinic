import { useEffect, useState, useRef } from 'react';
import { ReportFiles, type ReportFile } from './ReportFiles';
import { ReferralJourney } from './ReferralWorkflow';
import { authErrorMessage } from '../../services/authService';
import { axiosClient } from '../../services/axiosClient';
import { clinicTime } from '../../services/clinicService';
import { ConfirmDialog } from '../common/ConfirmDialog';

type RecordRow = { diagnosis:string; clinicalNotes:string|null; prescription:string|null };
type Notes = Record<string,string>;
const measures = [
  ['pulse','Mạch','lần/phút'],['temperature','Nhiệt độ','°C'],['spo2','SpO₂','%'],
  ['heightCm','Chiều cao','cm'],['weightKg','Cân nặng','kg']
];
const fields = [
  ['history','Diễn biến bệnh hiện tại (nếu có)'],['findings','Kết quả khám lâm sàng'],['diagnosis','Chẩn đoán'],
  ['treatment','Hướng điều trị'],['prescription','Đơn thuốc'],['advice','Lời dặn']
];
function read(row?:RecordRow): Notes {
  if (!row) return {};
  try {
    const data = JSON.parse(row.clinicalNotes || '{}');
    if(data.version===1) return {...Object.fromEntries(Object.entries(data).map(([k,v])=>[k,String(v??'')])),
      pressure:data.systolic!=null||data.diastolic!=null ? [data.systolic,data.diastolic].join('/') : '',
      diagnosis:row.diagnosis, prescription:row.prescription??''};
  } catch { /* Bệnh án cũ lưu ghi chú dạng văn bản. */ }
  return {legacy:row.clinicalNotes??'',diagnosis:row.diagnosis,prescription:row.prescription??''};
}
function bmi(values:Notes) {
  const result = Number(values.weightKg) / (Number(values.heightCm)/100)**2;
  return result>0 && Number.isFinite(result) ? result.toFixed(1) : '—';
}
const input = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900 focus:border-sky-600';
const primary = 'rounded-xl bg-[#0084c7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const panel = 'space-y-3 rounded-xl border border-slate-200 bg-white p-4';
const labels:Record<string,string> = {
  Confirmed:'Chưa tiếp nhận', CheckedIn:'Chờ khám', InProgress:'Đang khám', Resumed:'Đang khám lại',
  AwaitingCLS:'Chờ thực hiện CLS', PerformingCLS:'Đang thực hiện CLS', AwaitingResults:'Chờ kết quả',
  ResultsReady:'Đã đủ kết quả', WaitingReturn:'Chờ khám lại', Completed:'Hoàn tất'
};
const priorities = ['InProgress','Resumed','WaitingReturn','ResultsReady','CheckedIn','AwaitingCLS','PerformingCLS','AwaitingResults','Confirmed','Completed'];
function stage(v:ConsultationVisit){
  if(v.status!=='AwaitingCLS') return v.status;
  const next=v.steps.find(s=>s==='Pending'||s==='Accepted');
  if(next) return next==='Accepted'?'PerformingCLS':'AwaitingCLS';
  return v.steps.every(s=>s==='Reported')?'ResultsReady':'AwaitingResults';
}
function progress(v:ConsultationVisit){
  return v.steps.length ? ' · Kết quả '+v.steps.filter(s=>s==='Reported').length+'/'+v.steps.length : '';
}
interface ConsultationVisit {
  id: string; fullName: string | null; symptom: string | null; startTime: string; status: string;
  dob: string | null; gender: string | null; address: string | null; phoneNumber: string | null;
  steps: string[]; records: RecordRow[];
  heightCm:number|null; weightKg:number|null; bloodType:string|null; allergies:string|null;
  backgroundDisease:string|null; healthInsuranceNumber:string|null; healthInsuranceExpiry:string|null;
}

export function ConsultationWorkspace() {
  const [date, setDate] = useState(() => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10));
  const [visits, setVisits] = useState<ConsultationVisit[]>([]);
  const [selected, setSelected] = useState('');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [notes,setNotes] = useState<Notes>({});
  const [dirty,setDirty] = useState(false);
  const [confirm,setConfirm] = useState(false);
  const visit = visits.find(item => item.id === selected);

  const [filter,setFilter]=useState('');
  const [search,setSearch]=useState('');
  const [queueError,setQueueError]=useState('');
  const [alert,setAlert]=useState<ConsultationVisit[]>([]);
  const seen=useRef(new Set<string>());
  const current=useRef({selected,dirty,saving});
  current.current={selected,dirty,saving};
  const [tick,poll]=useState(0);
  useEffect(()=>{
    if (!date) { setLoading(false); return; }
    const ctl=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function fetchVisits(){
      try {
        const {data}=await axiosClient.get<ConsultationVisit[]>('/clinic/doctor/visits',{params:{date},signal:ctl.signal});
        if(ctl.signal.aborted||current.current.saving)return;
        const ready=data.filter(v=>stage(v)==='ResultsReady');
        const fresh=ready.filter(v=>!seen.current.has(v.id+'/'+v.steps.length));
        for(const v of fresh) seen.current.add(v.id+'/'+v.steps.length);
        setAlert(items=>[...items.filter(x=>ready.some(v=>v.id===x.id)),...fresh]);
        setVisits(data);
        if(!current.current.dirty) setNotes(read(data.find(v=>v.id===current.current.selected)?.records[0]));
        setQueueError('');
      } catch {
        if(!ctl.signal.aborted) setQueueError('Không cập nhật được hàng đợi. Hệ thống sẽ tự thử lại.');
      } finally {
        if(!ctl.signal.aborted){setLoading(false);timer=setTimeout(fetchVisits,8000);}
      }
    }
    void fetchVisits();
    return ()=>{ctl.abort();clearTimeout(timer);};
  },[date,revision,tick]);

  useEffect(()=>{
    if(!dirty) return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[dirty]);
  const canLeave = () => !dirty || window.confirm('Bệnh án có thay đổi chưa lưu. Bỏ các thay đổi này?');
  function update(key:string,value:string) {
    setNotes(current=>({...current,[key]:value}));
    setDirty(true); setMessage('');
  }
  const pressure = notes.pressure?.trim() ?? '';
  const pair = /^([1-9][0-9]{0,2})\s*\/\s*([1-9][0-9]{0,2})$/.exec(pressure);
  const pressureError = pressure && !pair ? 'Nhập tâm thu/tâm trương, ví dụ 120/70, hoặc để trống.' : '';
  async function write(action:'start'|'draft'|'conclusion'|'dispatch'|'return'|'resume') {
    if(!visit||saving||loading) return false;
    setConfirm(false);
    setMessage('');
    if (pressureError && (action==='draft'||action==='dispatch'||action==='conclusion')) {
      setMessage(pressureError);
      return false;
    }
    setSaving(true);
    try {
      const payload = {
        revision:notes.revision||null,
        systolic:pair ? Number(pair[1]) : null,
        diastolic:pair ? Number(pair[2]) : null,
        ...Object.fromEntries(fields.map(([key])=>[key,notes[key]||null])),
        ...Object.fromEntries(measures.map(([key])=>[key,notes[key]?Number(notes[key]):null]))
      };
      const url='/clinic/doctor/visits/'+visit.id+'/';
      let record=visit.records[0];
      if(action==='draft'||action==='conclusion'||(action==='dispatch'&&(dirty||!record))){
        record=(await axiosClient.put<RecordRow>(url+(action==='conclusion'?'conclusion':'draft'),payload)).data;
        setNotes(read(record));setDirty(false);
        setVisits(items=>items.map(v=>v.id===visit.id?{...v,records:[record]}:v));
      }
      if(action!=='draft'&&action!=='conclusion') await axiosClient.put(url+action);
      const status={start:'InProgress',draft:visit.status,conclusion:'Completed',dispatch:'AwaitingCLS',return:'WaitingReturn',resume:'Resumed'}[action];
      setVisits(items=>items.map(v=>v.id===visit.id?{...v,status}:v));
      setMessage({start:'Đã bắt đầu khám.',draft:'Đã lưu bản nháp.',conclusion:'Đã hoàn tất bệnh án.',
        dispatch:'Đã chuyển đi cận lâm sàng. Bạn có thể khám bệnh nhân kế tiếp.',return:'Đã xác nhận bệnh nhân quay lại.',resume:'Đã tiếp tục khám.'}[action]);
      poll(x=>x+1);
      return true;
    } catch(e) {setMessage(authErrorMessage(e));return false;}
    finally {setSaving(false);}
  }
  const editing=visit?.status==='InProgress'||visit?.status==='Resumed';
  const active=visits.find(v=>v.status==='InProgress'||v.status==='Resumed');
  const visible=visits.filter(v=>(!filter||stage(v)===filter)&&
    [v.fullName,v.phoneNumber].some(x=>(x??'').toLowerCase().includes(search.trim().toLowerCase())))
    .sort((a,b)=>priorities.indexOf(stage(a))-priorities.indexOf(stage(b))||a.startTime.localeCompare(b.startTime));
  async function select(v:ConsultationVisit){
    if(v.id===selected||saving||loading)return;
    if(dirty&&!await write('draft'))return;
    setSelected(v.id);setNotes(read(v.records[0]));setDirty(false);setMessage('');
    if(!visible.some(item=>item.id===v.id)){setFilter('');setSearch('');}
  }
  const disabled=saving||loading;
  return <section className="space-y-4">
    <header className="flex flex-wrap items-center gap-3">
      <h1 className="mr-auto text-xl font-bold">Bàn khám bệnh án</h1>
      <label className="text-sm">Ngày khám <input type="date" value={date} disabled={disabled}
        className="rounded-lg border p-2" onChange={e=>{
          if(!canLeave())return;
          setAlert([]);setFilter('');setSearch('');setDate(e.target.value);setVisits([]);setSelected('');setMessage('');setDirty(false);
        }}/></label>
      <button className="text-sm font-semibold text-sky-700" disabled={disabled} onClick={()=>{
        if(canLeave()){setDirty(false);setMessage('');setRevision(v=>v+1);}
      }}>Tải lại danh sách</button>
    </header>
    {queueError && <p role="alert" className="text-red-700">{queueError}</p>}
    <div className="flex flex-wrap gap-2">
      {priorities.map(key=>({key,count:visits.filter(v=>stage(v)===key).length})).filter(x=>x.count||x.key===filter).map(({key,count})=>
        <button key={key} onClick={()=>setFilter(key===filter?'':key)} className={'rounded-xl border px-3 py-2 text-sm '+(key===filter?'bg-sky-700 text-white':'bg-white')}>
          {labels[key]} <b>{count}</b></button>)}
    </div>
    <div aria-live="polite" className="fixed bottom-5 right-5 z-30 max-h-[30vh] w-[min(28rem,90vw)] space-y-2 overflow-y-auto shadow-lg">{alert.map(v=><div key={v.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
      <strong>{v.fullName} · Đã đủ kết quả{progress(v)}</strong>
      <button className="ml-auto underline" disabled={disabled} onClick={async()=>{await select(v);setAlert(items=>items.filter(x=>x.id!==v.id));}}>Xem kết quả</button>
      <button onClick={()=>setAlert(items=>items.filter(x=>x.id!==v.id))}>Để sau</button>
    </div>)}</div>
    <div className="grid items-start gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
      <aside className={panel+' xl:sticky xl:top-0'}>
        <h2 className="font-semibold">Hàng đợi ({visible.length}/{visits.length})</h2>
        <input className={input} placeholder="Tìm tên hoặc số điện thoại" aria-label="Tìm bệnh nhân" value={search} onChange={e=>setSearch(e.target.value)}/>
        <select className={input} aria-label="Lọc trạng thái" value={filter} onChange={e=>setFilter(e.target.value)}>
          <option value="">Tất cả trạng thái</option>{priorities.map(k=><option key={k} value={k}>{labels[k]}</option>)}
        </select>
        {loading?'Đang tải…':!visible.length && <p className="text-sm text-slate-500">Không có lượt khám phù hợp.</p>}
        <ul className="max-h-[55vh] space-y-2 overflow-y-auto" aria-label="Lịch khám được phân công">
          {visible.map((v,index)=><li key={v.id}>
            {(index===0||stage(visible[index-1])!==stage(v)) && <h3 className="mb-1 mt-2 text-xs font-bold uppercase text-slate-500">{labels[stage(v)]}</h3>}
            <button className={'w-full rounded-xl border p-3 text-left text-sm '+(selected===v.id?'border-sky-500 bg-sky-50':'border-slate-200 hover:bg-slate-50')}
              disabled={disabled} aria-pressed={selected===v.id} onClick={()=>void select(v)}>
              <strong>{v.fullName||'Chưa có họ tên'}</strong>
              <span className="block text-xs text-slate-500">{clinicTime(v.startTime)}</span>
              <span className="font-medium text-sky-700">{labels[stage(v)]}{progress(v)}{v.status!=='Completed'&&v.records.length>0?' · Nháp':''}</span>
            </button>
          </li>)}
        </ul>
      </aside>
      {!visit?<p className={panel} role="status">{message||'Chọn bệnh nhân để xem hồ sơ và bắt đầu khám.'}</p>:
      <div key={visit.id} className="min-w-0 space-y-4">
        <div className="sticky top-0 z-20 space-y-1 rounded-xl border border-sky-100 bg-white p-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <div className="mr-auto"><strong>{visit.fullName}</strong>
              <p className="text-xs text-slate-600">{labels[stage(visit)]}{progress(visit)} · {clinicTime(visit.startTime)}</p></div>
            {visit.status==='CheckedIn' && <button disabled={disabled||!!active} className={primary} onClick={()=>void write('start')}>Bắt đầu khám</button>}
            {stage(visit)==='ResultsReady' && <button className={primary} disabled={disabled} onClick={()=>void write('return')}>Xác nhận đã quay lại</button>}
            {visit.status==='WaitingReturn' && <button className={primary} disabled={disabled||!!active} onClick={()=>void write('resume')}>Tiếp tục khám</button>}
            {editing && <>
              {visit.steps.some(s=>s!=='Reported') && <button className={primary} disabled={disabled} onClick={()=>void write('dispatch')}>Lưu và chuyển đi CLS</button>}
              <button disabled={disabled||!dirty} className="rounded-xl border border-sky-600 px-4 py-2 text-sm font-semibold text-sky-700 disabled:opacity-40" onClick={()=>void write('draft')}>Lưu nháp</button>
              <button disabled={disabled||visit.steps.some(s=>s!=='Reported')} className={primary} type="submit" form="clinical-note">Hoàn tất khám</button>
            </>}
          </div>
          {active && !editing && <button className="text-sm text-sky-700 underline" onClick={()=>void select(active)}>Quay lại hồ sơ đang khám · {active.fullName}</button>}
          {editing && <p className={'text-xs '+(dirty?'text-amber-700':'text-slate-500')}>{dirty?'Có thay đổi chưa lưu':notes.savedAt?'Đã lưu nháp lúc '+clinicTime(notes.savedAt):'Chưa có bản nháp'}</p>}
          <p role="status" className="text-sm font-medium">{saving?'Đang lưu…':message}</p>
        </div>
        <section className={panel}>
          <h2 className="font-bold">Hồ sơ bệnh nhân</h2>
          <p>Lý do khám: {visit.symptom||'Chưa ghi nhận'}</p>
          <div className="grid gap-2 text-sm sm:grid-cols-2">
            <p className={'rounded-lg p-3 '+(visit.allergies?'bg-amber-50 text-amber-900':'bg-slate-50')}><b>Dị ứng: </b>{visit.allergies||'Chưa khai báo'}</p>
            {visit.backgroundDisease?.trim() && <p className="rounded-lg bg-slate-50 p-3 whitespace-pre-wrap"><b>Tiền sử bệnh: </b>{visit.backgroundDisease}</p>}
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-3">
            {Object.entries({'Ngày sinh':visit.dob?.slice(0,10).split('-').reverse().join('/'),'Giới tính':visit.gender,
              'Nhóm máu':visit.bloodType,'Chiều cao trong hồ sơ':visit.heightCm!=null?visit.heightCm+' cm':null,
              'Cân nặng trong hồ sơ':visit.weightKg!=null?visit.weightKg+' kg':null,'Điện thoại':visit.phoneNumber,
              'Địa chỉ':visit.address,'Số BHYT':visit.healthInsuranceNumber,'Hạn BHYT':visit.healthInsuranceExpiry?.slice(0,10).split('-').reverse().join('/')
            }).map(([label,value])=><div key={label}><dt className="text-slate-500">{label}</dt><dd className="break-words font-medium">{value||'Chưa cập nhật'}</dd></div>)}
          </dl>
          {visit.status!=='Confirmed' && <VisitHistory key={visit.id} visitId={visit.id}/>}
        </section>
        {editing && <form id="clinical-note" className={panel} onSubmit={e=>{e.preventDefault();if(pressureError){setMessage(pressureError);return;}setConfirm(true);}}>
          <fieldset disabled={disabled} className="space-y-4">
            <legend className="font-bold">Chỉ số sinh tồn và thể trạng</legend>
            <div className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
              <label>Huyết áp (mmHg)
                <input type="text" className={input} value={notes.pressure??''}
                  aria-invalid={!!pressureError} aria-describedby="pressure-help" onChange={e=>update('pressure',e.target.value)}/>
                <span id="pressure-help" className={pressureError?'text-xs text-red-700':'text-xs text-slate-500'}>
                  {pressureError||'Tâm thu / Tâm trương'}
                </span>
              </label>
              {measures.map(([key,label,unit])=><label key={key}>{label} ({unit})
                <input type="number" min={['temperature','spo2'].includes(key)?0:key==='pulse'?1:0.01} max={['temperature','spo2'].includes(key)?100:999}
                  step={key==='pulse'?1:'any'} className={input} value={notes[key]??''} onChange={e=>update(key,e.target.value)}/>
              </label>)}
              <div className="rounded-lg bg-sky-50 p-3 text-sky-800">BMI (kg/m²)<strong className="block text-xl">{bmi(notes)}</strong></div>
            </div>
            <h2 className="font-bold">Nội dung khám</h2>
            <p className="text-xs text-slate-500">Các trường có dấu * cần được điền khi hoàn tất. Bản nháp được lưu trước khi gửi chỉ định.</p>
            <div className="grid gap-3 text-sm md:grid-cols-2">
              {fields.map(([key,label])=><label key={key}>{label}{(key==='findings'||key==='diagnosis')?' *':''}
                <textarea rows={3} required={key==='findings'||key==='diagnosis'} maxLength={key==='diagnosis'?500:4000} className={input}
                  value={notes[key]??''} onChange={e=>update(key,e.target.value)}/></label>)}
            </div>
          </fieldset>
        </form>}
        {!editing && visit.records.map((record,index)=>{
          const data=read(record);
          return <article key={index} className={panel}>
            <h2 className="font-bold">{visit.status==='Completed'?'Bệnh án đã hoàn tất':'Bản nháp đã lưu'}</h2>
            <RecordDetails data={data}/>
          </article>;
        })}
        {(editing||visit.steps.length>0) && <div className={panel}>
          <ReferralJourney visitId={visit.id} writable={editing} onCreated={()=>poll(x=>x+1)} beforeSend={async()=>!disabled&&(!dirty||await write('draft'))}/>
        </div>}
        {confirm && <ConfirmDialog title="Hoàn tất lượt khám?" busy={saving} onClose={()=>setConfirm(false)} onConfirm={()=>void write('conclusion')}>
          Bệnh án của {visit.fullName} sẽ được lưu và khóa chỉnh sửa. Hãy kiểm tra chẩn đoán và kết quả cận lâm sàng trước khi xác nhận.
        </ConfirmDialog>}
      </div>}
    </div>
  </section>;
}

function RecordDetails({data}:{data:Notes}) {
  return <>
            {data.savedAt && <p className="text-sm text-slate-500">{clinicTime(data.savedAt)}</p>}
            {data.legacy && <p className="whitespace-pre-wrap">{data.legacy}</p>}
            <div className="flex flex-wrap gap-2 text-sm">
              {data.pressure && <span className="rounded-lg bg-slate-50 p-2">Huyết áp: {data.pressure} mmHg</span>}
              {measures.filter(([key])=>data[key]).map(([key,label,unit])=><span key={key} className="rounded-lg bg-slate-50 p-2">{label}: {data[key]} {unit}</span>)}
              {bmi(data)!=='—' && <span className="p-2">BMI: {bmi(data)}</span>}
            </div>
            {fields.map(([key,label])=>data[key]&&<div key={key}><strong>{label}</strong><p className="whitespace-pre-wrap break-words">{data[key]}</p></div>)}
  </>;
}

type PriorVisit = {
  id:string; startTime:string; doctor:string|null; department:string|null; symptom:string|null;
  records:RecordRow[]; results:{service:string;result:string;files?:ReportFile[]}[];
};

function VisitHistory({visitId}:{visitId:string}) {
  const [history,setHistory]=useState<PriorVisit[]>([]);
  const [failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setFailed(false);
    axiosClient.get<PriorVisit[]>('/clinic/doctor/visits/'+visitId+'/history',{signal:controller.signal})
      .then(({data})=>{if(!controller.signal.aborted)setHistory(data);})
      .catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return ()=>controller.abort();
  },[visitId,retry]);
  if(failed) return <p role="alert" className="text-sm text-red-700">Không tải được lịch sử khám. <button className="underline" onClick={()=>setRetry(n=>n+1)}>Thử lại</button></p>;
  if(!history.length) return null;
  return <section className="space-y-2 border-t border-slate-100 pt-3 text-sm">
    <h3 className="font-bold">Lịch sử khám bệnh ({history.length} lần)</h3>
    <div className="max-h-80 space-y-2 overflow-y-auto">
      {history.map(v=><details key={v.id} className="rounded-xl border border-slate-200 p-3">
        <summary className="cursor-pointer text-sky-800">
          <strong>{[clinicTime(v.startTime),v.department,v.doctor].filter(Boolean).join(' · ')}</strong>
          <span className="mt-1 block break-words text-slate-800">Chẩn đoán: {v.records.map(r=>r.diagnosis).join(', ')}</span>
        </summary>
        <div className="mt-3 space-y-3 border-t pt-3">
          {v.symptom && <p>Lý do khám: {v.symptom}</p>}
          {v.records.map((record,index)=><RecordDetails key={index} data={read(record)}/>)}
          {v.results.map((r,index)=><div key={index}><strong>{r.service}</strong><p className="whitespace-pre-wrap break-words">{r.result}</p><ReportFiles files={r.files} visitId={visitId}/></div>)}
        </div>
      </details>)}
    </div>
  </section>;
}
