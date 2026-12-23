import { ReportFiles, type ReportFile } from './ReportFiles';
import { clinicTime } from '../../services/clinicService';
import { ResultForm } from './ResultForm';
import { ChevronDown } from 'lucide-react';
import { publicServices, categories, matches, money, type Service, type Categories } from '../../services/clinicalServiceApi';
import React, { useEffect, useRef, useState } from 'react';
import { axiosClient } from '../../services/axiosClient';
import { authErrorMessage } from '../../services/authService';

const base = '/clinic/referrals';
const label: Record<string, string> = {
  Pending: 'Chờ khoa nhận phiếu', Accepted: 'Đã nhận phiếu', Performed: 'Đã thực hiện · chờ kết quả', Reported: 'Đã trả kết quả',
};
interface Step {
  files?: ReportFile[]; id: string; service: string; department: string; status: string; room?: string; assigneeName?: string; result?: string;
}
interface Journey { stage:string; nextId?:string; reported:number; instruction?: string; steps: Step[] }
interface InboxItem extends Step {
  patient: string; reason?: string; sequence: number; startTime:string; dob?:string;
  gender?:string; doctor?:string; blocked:boolean;
}

function useReferralData<T>(path: string) {
  const [data, setData] = useState<T>();
  useEffect(()=>setData(undefined),[path]);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const response = await axiosClient.get<T>(base + path, { signal: controller.signal });
        if (!controller.signal.aborted) { setData(response.data); setError(''); }
      } catch (e) {
        if (!controller.signal.aborted) setError(authErrorMessage(e));
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 8000);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [path, revision]);
  return { data, error, refresh: () => setRevision(n => n + 1) };
}

export function ReferralJourney({ visitId, writable = false, beforeSend, onCreated }: { onCreated?:()=>void; visitId: string; writable?: boolean; beforeSend?: () => Promise<boolean> }) {
  const { data, error, refresh } = useReferralData<Journey>('/visits/' + visitId);
  return <section className="space-y-2">
    {writable && <ReferralForm visitId={visitId} beforeSend={beforeSend} onSaved={()=>{refresh();onCreated?.();}} />}
    {error && <p role="alert">{error}</p>}
    {!error && data && <div aria-live="polite" className="rounded-xl border border-sky-100 bg-sky-50 p-3 text-sky-900">
      <strong>{data.stage}{data.steps.length>0 && ' · Kết quả '+data.reported+'/'+data.steps.length}</strong>
      <p>{data.instruction}</p>
      {data.nextId && <p className="mt-1 text-xs">Thực hiện theo thứ tự. Chỉ đến phòng của bước hiện tại.</p>}</div>}
    {!error && !!data?.steps.length && <><h3 className="font-bold">Lộ trình cận lâm sàng</h3>

      <ol className="list-decimal space-y-2 pl-6">{data.steps.map(step => <li key={step.id} className={step.id===data.nextId?"rounded-lg bg-sky-50 p-2 text-sky-900":"p-2"}>{!error && step.id===data.nextId && <b>Bước hiện tại · </b>}
        <strong>{step.service}</strong> · {step.department}{step.room && ' · phòng ' + step.room}
        {step.assigneeName && ' · BS. ' + step.assigneeName}<p>{label[step.status]}</p>
        {step.result && <p className="my-2 whitespace-pre-wrap break-words">{step.result}</p>}
        <ReportFiles files={step.files}/>
      </li>)}</ol></>}
  </section>;
}

function ServicePicker({ items, choice, onChange }: {
  items: Service[]; choice?: Service; onChange: (id: string) => void;
}) {
  const id = React.useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [active, setActive] = useState(0);
  const results = items.filter(s => matches(s, term));
  const describe = (s: Service) => s.code + ' · ' + s.name + ' — ' + money(s.price);
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  function choose(s: Service) {
    onChange(String(s.id));
    close();
  }
  useEffect(() => {
    if (open) document.getElementById(id + '-' + active)?.scrollIntoView({block:'nearest'});
  }, [open, active, id, term]);

  return <div className="relative min-w-0" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
  }}>
    <label htmlFor={id}>Dịch vụ</label>
    <button id={id} ref={trigger} type="button" aria-expanded={open}
      className="flex w-full items-center justify-between gap-2 rounded-lg border p-2 text-left"
      onClick={() => {
        setTerm('');
        setActive(Math.max(0, items.findIndex(s => s.id === choice?.id)));
        setOpen(!open);
      }}>
      {choice ? describe(choice) : items.length ? 'Chọn dịch vụ' : 'Không có dịch vụ phù hợp'}
      <ChevronDown aria-hidden="true" size={16} className={open ? 'rotate-180' : ''}/>
    </button>
    {open && <div className="absolute inset-x-0 top-full z-10 mt-1 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
      <input autoFocus role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls={id+'-list'}
        aria-activedescendant={results[active] ? id+'-'+active : undefined}
        aria-label="Tìm dịch vụ" placeholder="Tìm mã hoặc tên dịch vụ…" className="w-full rounded-lg border border-sky-500 p-2 outline-sky-600"
        value={term} onChange={e => {setTerm(e.target.value); setActive(0);}}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') { e.preventDefault(); close(); }
          if (e.key === 'Enter') { e.preventDefault(); if (results[active]) choose(results[active]); }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setActive(n => Math.max(0, Math.min(results.length-1, n+(e.key==='ArrowDown'?1:-1))));
          }
        }}/>
      <ul id={id+'-list'} role="listbox" aria-label="Dịch vụ" className="mt-2 max-h-56 overflow-y-auto overscroll-contain"
        onMouseDown={e => e.preventDefault()}>
        {results.map((s,i) => <li key={s.id} id={id+'-'+i} role="option" aria-selected={choice?.id===s.id}
          className={'cursor-pointer rounded-lg p-2 hover:bg-sky-100 '+(i===active?'bg-sky-50 text-sky-800':'')}
          onClick={() => choose(s)}>{describe(s)}</li>)}
      </ul>
      {!results.length && <p role="status" className="p-2 text-sm text-slate-500">Không có dịch vụ phù hợp.</p>}
    </div>}
  </div>;
}

function ReferralForm({ visitId, onSaved, beforeSend }: { visitId: string; onSaved: () => void; beforeSend?: () => Promise<boolean> }) {
  const [departments, setDepartments] = useState<{ id: number; name: string }[]>([]);
  const [services,setServices] = useState<Service[]>([]);
  const [types,setTypes] = useState<Categories>({});
  const [type,setType] = useState('');
  const [dept,setDept] = useState('');
  const [selected,setSelected] = useState('');
  const [revision,reload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const draft = useRef({ key: '', id: '' });
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setNotice('Đang tải danh mục…');
    setServices([]); setSelected('');
    Promise.all([axiosClient.get<{id:number;name:string}[]>(base+'/departments',{signal}),publicServices(signal),categories(signal)])
      .then(([{data},rows,groups])=>{
        if(signal.aborted) return;
        setDepartments(data); setTypes(groups);
        const choices = rows.filter(s=>s.serviceType!=='Consultation' && data.some(d=>d.id===s.departmentId));
        setServices(choices);
        setNotice(choices.length?'':'Chưa có dịch vụ thuộc khoa có bác sĩ cận lâm sàng đang hoạt động.');
      }).catch(e => { if (!signal.aborted) setNotice(authErrorMessage(e)); });
    return () => controller.abort();
  }, [revision]);
  const visible = services.filter(s=>(!dept||Number(dept)===s.departmentId)&&(!type||s.serviceType===type));
  const choice = visible.find(s=>s.id===Number(selected));
  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (!choice) return;
    const fields = {reason:new FormData(form).get('reason'), serviceId:choice.id, service:choice.name, departmentId:choice.departmentId};
    const key = JSON.stringify(fields);
    if (draft.current.key !== key) draft.current = { key, id: crypto.randomUUID() };
    setBusy(true);
    try {
      if (beforeSend && !await beforeSend()) { setNotice('Chưa gửi phiếu. Kiểm tra lại bản nháp.'); return; }
      await axiosClient.post(base + '/visits/' + visitId, { ...fields, departmentId: Number(fields.departmentId), id: draft.current.id });
      draft.current.key = ''; form.reset(); setSelected(''); onSaved(); setNotice('Đã tạo phiếu. Chọn “Lưu và chuyển đi CLS” để gửi các phiếu đến khoa.');
    } catch (err) { setNotice(authErrorMessage(err)); }
    finally { setBusy(false); }
  }
  return <form onSubmit={send} className="rounded-xl border p-4">
    <fieldset disabled={busy} className="grid gap-3">
      <legend className="font-bold">Chỉ định cận lâm sàng</legend>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Nhóm dịch vụ" className="rounded-lg border p-2" value={type} onChange={e=>{setType(e.target.value);setSelected('');}}>
          <option value="">Tất cả nhóm</option>{Object.entries(types).filter(([key])=>key!=='Consultation').map(([key,name])=><option key={key} value={key}>{name}</option>)}</select>
        <select aria-label="Khoa nhận phiếu" className="rounded-lg border p-2" value={dept} onChange={e=>{setDept(e.target.value);setSelected('');}}>
          <option value="">Tất cả khoa</option>{departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <button type="button" className="text-sm text-sky-700" onClick={()=>reload(x=>x+1)}>Tải lại danh mục</button>
      </div>
      <ServicePicker items={visible} choice={choice} onChange={setSelected}/>
      {choice && <p className="rounded-lg bg-sky-50 p-3 text-sky-800">Khoa nhận: {choice.departmentName} · Đơn giá: {money(choice.price)}</p>}
      <label>Lý do chỉ định<textarea name="reason" maxLength={2000} className="block w-full rounded border p-2" /></label>
      <button disabled={!choice} className="disabled:opacity-50 justify-self-start rounded bg-sky-700 px-4 py-2 text-white">Thêm phiếu chỉ định</button>
    </fieldset><p role="status">{notice}</p>
  </form>;
}


const tabs:Record<string,string>={All:'Đang xử lý',Pending:'Chờ nhận',Accepted:'Đã nhận',Performed:'Chờ trả kết quả',Reported:'Đã trả'};
const panel='rounded-2xl border border-slate-200 bg-white p-4';
const primary='rounded-xl bg-[#0084c7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40';

export function ServiceInbox(){
  const [tab,setTab]=useState('All');
  const [date,setDate]=useState(()=>new Date(Date.now()+7*3600000).toISOString().slice(0,10));
  const [term,setTerm]=useState('');
  const [selected,select]=useState('');
  const [busy,setBusy]=useState(false);
  const [dirty,setDirty]=useState(false);
  const [notice,setNotice]=useState('');
  const history=tab==='Reported';
  const {data,error,refresh}=useReferralData<InboxItem[]>(history?'/inbox?reportedDate='+date:'/inbox');
  const rows=(data??[]).filter(r=>history?r.status==='Reported':r.status!=='Reported');
  const list=rows.filter(r=>(tab==='All'||tab===r.status)&&
    [r.patient,r.service,r.id,r.room].some(v=>v?.toLowerCase().includes(term.trim().toLowerCase())));
  const current=rows.find(r=>r.id===selected);
  function leave(){
    if(busy||(dirty&&!window.confirm('Bỏ nội dung và các tệp chưa gửi của phiếu hiện tại?')))return false;
    setDirty(false);select('');setNotice('');return true;
  }
  async function act(row:InboxItem,action:'accept'|'perform'|'report',form?:FormData){
    if(busy)return;
    setBusy(true);setNotice('');
    try{
      const url=base+'/'+row.id+'/'+action;
      if(action==='report'){
        await axiosClient.post(url,form,{timeout:120000});
        setDirty(false);select('');
        setNotice('Đã trả kết quả '+row.service+' cho '+row.patient+'.');
      }else{
        await axiosClient.put(url);
        setTab('All');
        setNotice(action==='accept'?'Đã nhận phiếu tại phòng đang trực.':'Đã thực hiện. Hãy nhập kết quả hoặc đính kèm tài liệu.');
      }
    }catch(e){setNotice(authErrorMessage(e));}
    finally{setBusy(false);refresh();}
  }
  return <section className="space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-xl font-bold">Bàn khám cận lâm sàng</h1>
        <p className="text-sm text-slate-500">Tiếp nhận chỉ định, thực hiện dịch vụ và trả kết quả cho bác sĩ khám chính.</p></div>
      <button disabled={busy} onClick={refresh} className="rounded-xl border bg-white px-4 py-2 text-sm text-sky-700">Tải lại</button>
    </header>
    <div className="flex flex-wrap gap-2">
      {Object.entries(tabs).map(([key,name])=><button key={key} disabled={busy} aria-pressed={tab===key}
        className={'rounded-xl border px-4 py-2 text-sm font-semibold '+(tab===key?'border-sky-600 bg-sky-600 text-white':'border-slate-200 bg-white text-slate-600')}
        onClick={()=>{if(key!==tab&&leave()){setTab(key);setTerm('');}}}>
        {name}{!history && key!=='Reported' && data && ' · '+rows.filter(r=>key==='All'||r.status===key).length}
      </button>)}
      {history&&<label className="text-sm">Ngày khám <input className="rounded-lg border p-2" type="date" value={date}
        onChange={e=>{if(e.target.value){select('');setDate(e.target.value);}}}/></label>}
    </div>
    {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
    {!current&&notice&&<p role="status" className="rounded-xl bg-sky-50 p-3 text-sky-900">{notice}</p>}
    <div className="grid items-start gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
      <aside className={panel+' space-y-3'}>
        <h2 className="font-bold">Danh sách phiếu ({list.length})</h2>
        <input className="w-full rounded-xl border border-slate-300 p-2 text-sm" value={term} onChange={e=>setTerm(e.target.value)}
          placeholder="Bệnh nhân, dịch vụ, mã phiếu…" aria-label="Tìm phiếu"/>
        <div className="max-h-[60vh] space-y-2 overflow-y-auto">
          {!data?'Đang tải…':!list.length&&<p className="text-sm text-slate-500">Không có phiếu phù hợp.</p>}
          {list.map(r=><button key={r.id} disabled={busy} aria-pressed={selected===r.id} onClick={()=>{if(selected!==r.id&&leave())select(r.id);}}
            className={'block w-full rounded-xl border p-3 text-left text-sm '+(selected===r.id?'border-sky-500 bg-sky-50':'border-slate-200 hover:bg-slate-50')}>
            <strong>{r.patient}</strong><span className="block font-medium text-sky-800">{r.service}</span>
            <span className="block text-xs text-slate-500">{clinicTime(r.startTime)} · Bước {r.sequence}</span>
            <span className="mt-2 inline-block rounded-full bg-white px-2 py-1 text-xs font-semibold text-sky-800 ring-1 ring-sky-100">{tabs[r.status]}</span>
          </button>)}
        </div>
      </aside>
      {!current?<div className={panel+' text-slate-500'}>Chọn phiếu để xem thông tin bệnh nhân và chỉ định.</div>:
        <div key={current.id} className="min-w-0 space-y-4">
          <article className={panel+' space-y-4'}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><p className="text-xs font-semibold uppercase text-sky-700">Phiếu {current.id.slice(0,8)} · Bước {current.sequence}</p>
                <h2 className="text-lg font-bold">{current.service}</h2></div>
              <span className="rounded-full bg-sky-50 px-3 py-1 text-sm font-semibold text-sky-800">{tabs[current.status]}</span>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-3">
              {Object.entries({'Bệnh nhân':current.patient,'Ngày sinh':current.dob?.slice(0,10).split('-').reverse().join('/'),
                'Giới tính':current.gender,'Bác sĩ chỉ định':current.doctor,'Giờ hẹn':clinicTime(current.startTime),
                'Khoa thực hiện':current.department,'Phòng':current.room,'Bác sĩ thực hiện':current.assigneeName}).map(([k,v])=>
                <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-semibold">{v||'—'}</dd></div>)}
            </dl>
            <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-sm"><b>Lý do chỉ định: </b>{current.reason||'Chưa ghi nhận'}</p>
            {current.blocked&&<p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Bệnh nhân cần hoàn thành bước trước. Bạn có thể nhận phiếu và chờ đến lượt thực hiện.</p>}
            {current.status==='Pending'&&<button className={primary} disabled={busy} onClick={()=>void act(current,'accept')}>Nhận phiếu tại phòng đang trực</button>}
            {current.status==='Accepted'&&!current.blocked&&<p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-900">Đối chiếu thông tin bệnh nhân và dịch vụ. Chỉ xác nhận sau khi thực hiện xong để bệnh nhân được hướng dẫn sang bước tiếp theo.</p>}
            {current.status==='Accepted'&&<button className={primary} disabled={busy||current.blocked} onClick={()=>void act(current,'perform')}>Xác nhận đã thực hiện dịch vụ</button>}
          </article>
          {current.status==='Performed'&&<div className={panel}>
            <ResultForm patient={current.patient} service={current.service} busy={busy} onDirty={setDirty} send={form=>act(current,'report',form)}/>
          </div>}
          {notice&&<p role="status" className="rounded-xl bg-sky-50 p-3 text-sky-900">{notice}</p>}
          {current.status==='Reported'&&<article className={panel+' space-y-3'}>
            <h3 className="font-bold">Kết quả đã trả</h3><p className="whitespace-pre-wrap break-words text-sm">{current.result}</p>
            <ReportFiles files={current.files}/>
          </article>}
        </div>}
    </div>
  </section>;
}
