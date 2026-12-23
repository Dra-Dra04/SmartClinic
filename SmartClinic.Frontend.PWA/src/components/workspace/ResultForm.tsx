import { useEffect, useState } from 'react';
import { Paperclip, X } from 'lucide-react';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { sizeLabel } from './ReportFiles';

const fields = [
  ['findings','Mô tả và kết quả thực hiện'],
  ['conclusion','Kết luận'],
  ['recommendation','Đề nghị / Ghi chú']
];

function Thumbnail({file}:{file:File}){
  const [url,setUrl]=useState('');
  useEffect(()=>{
    const src=URL.createObjectURL(file);setUrl(src);
    return ()=>URL.revokeObjectURL(src);
  },[file]);
  return <img src={url} alt={file.name} className="size-16 rounded-lg object-contain"/>;
}

export function ResultForm({patient,service,busy,send,onDirty}:{
  patient:string;service:string;busy:boolean;send:(data:FormData)=>Promise<void>;onDirty:(value:boolean)=>void;
}){
  const [values,setValues]=useState<Record<string,string>>({});
  const [files,setFiles]=useState<File[]>([]);
  const [error,setError]=useState('');
  const [confirm,setConfirm]=useState(false);
  const total=files.reduce((n,f)=>n+f.size,0);
  const length=fields.reduce((n,[key])=>n+(values[key]?.length||0),0);
  const valid=!!(values.findings?.trim()||values.conclusion?.trim()||files.length);
  useEffect(()=>{
    const dirty=!!(files.length||length);
    onDirty(dirty);
    if(!dirty)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[files,length,onDirty]);
  function add(items:File[]){
    const all=[...files,...items];
    if(all.length>5||all.reduce((n,f)=>n+f.size,0)>20*1048576)return setError('Tối đa 5 tệp, tổng dung lượng 20 MB.');
    if(items.some(f=>!f.size||f.size>10*1048576||!/[.](png|jpe?g|pdf|docx?)$/i.test(f.name)||f.name.length>200))
      return setError('Kiểm tra định dạng, dung lượng và tên tệp (tối đa 200 ký tự).');
    if(new Set(all.map(f=>f.name.toLowerCase())).size!==all.length)return setError('Tên tệp trùng. Vui lòng đổi tên hoặc chọn tệp khác.');
    setError('');setFiles(all);
  }
  async function submit(){
    setConfirm(false);
    const data=new FormData();
    for(const [key] of fields)data.append(key,values[key]?.trim()||'');
    for(const file of files)data.append('files',file);
    await send(data);
  }
  return <form onSubmit={e=>{e.preventDefault();if(valid&&!busy)setConfirm(true);}}>
    <fieldset disabled={busy} className="space-y-4">
      <legend className="mb-3 font-bold">Phiếu kết quả cận lâm sàng</legend>
      <div className="grid gap-3 md:grid-cols-2">
        {fields.map(([key,label])=><label key={key} className={'flex min-w-0 flex-col text-sm font-medium '+(key==='findings'?'md:col-span-2':'')}>
          {label}<textarea rows={key==='findings'?5:3} value={values[key]??''} maxLength={3900-length+(values[key]?.length||0)}
            onChange={e=>setValues({...values,[key]:e.target.value})} className="mt-1 block w-full flex-auto resize-y rounded-xl border border-slate-300 p-3 font-normal focus:border-sky-600"/>
        </label>)}
      </div>
      <div className="flex justify-between text-xs text-slate-500"><span>Nhập kết quả, kết luận hoặc đính kèm tệp.</span><span>{length}/3900</span></div>
      <label className="block cursor-pointer rounded-xl border border-dashed border-sky-300 bg-sky-50 p-4 text-center text-sm text-sky-800 focus-within:ring-2">
        <span className="flex items-center justify-center gap-2 font-semibold"><Paperclip size={16}/>Chọn ảnh hoặc tài liệu</span>
        <span className="mt-1 block text-xs">JPG, PNG, PDF, DOC, DOCX · Tối đa 5 tệp, 10 MB/tệp, tổng 20 MB</span>
        <input type="file" multiple className="sr-only" accept=".png,.jpg,.jpeg,.pdf,.doc,.docx"
          onChange={e=>{add(Array.from(e.target.files??[]));e.target.value='';}}/>
      </label>
      {files.map((file,i)=><div key={file.name} className="flex items-center gap-3 rounded-lg border p-2 text-sm">
        {/^image[/](png|jpeg)$/.test(file.type)&&<Thumbnail file={file}/>}
        <span className="min-w-0 flex-1 break-all">{file.name} · {sizeLabel(file.size)}</span>
        <button type="button" aria-label={'Bỏ '+file.name} onClick={()=>{setError('');setFiles(files.filter((_,j)=>j!==i));}}><X size={18}/></button>
      </div>)}
      {error&&<p role="alert" className="text-red-700">{error} <button type="button" className="underline" onClick={()=>setError('')}>Bỏ qua tệp vừa chọn</button></p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <small>{files.length} tệp · {sizeLabel(total)}</small>
        <button disabled={!valid||!!error} className="rounded-xl bg-[#0084c7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy?'Đang gửi…':'Kiểm tra và trả kết quả'}</button>
      </div>
    </fieldset>
    {confirm&&<ConfirmDialog title="Xác nhận trả kết quả" busy={busy} onClose={()=>setConfirm(false)} onConfirm={()=>void submit()}>
      <strong>{patient} · {service}</strong>
      <div className="my-3 max-h-[40vh] overflow-auto break-words">
        {fields.map(([key,label])=>values[key]?.trim()&&<p className="whitespace-pre-wrap" key={key}><b>{label}: </b>{values[key]}</p>)}
        {files.map(f=><p key={f.name}>📎 {f.name}</p>)}
      </div>
      Sau khi gửi, bác sĩ khám chính có thể xem kết quả. Phiếu sẽ khóa chỉnh sửa.
    </ConfirmDialog>}
  </form>;
}
