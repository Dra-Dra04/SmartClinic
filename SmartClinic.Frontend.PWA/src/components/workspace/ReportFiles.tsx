import { useEffect, useState } from 'react';
import { Download, Eye, Paperclip } from 'lucide-react';
import { axiosClient } from '../../services/axiosClient';
import { PortalDialog } from '../portal/PortalDialog';

export interface ReportFile { id:string; name:string; size:number; contentType:string }
export const sizeLabel = (size:number) => size < 1048576 ? Math.ceil(size/1024)+' KB' : (size/1048576).toFixed(1)+' MB';

export function ReportFiles({files,visitId}:{files?:ReportFile[]; visitId?:string}) {
  const [preview,setPreview]=useState<{url:string;name:string}>();
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url);},[preview]);
  async function open(file:ReportFile,view:boolean){
    setBusy(file.id);setError('');
    try {
      const {data}=await axiosClient.get<Blob>('/clinic/referrals/files/'+file.id,{
        params:{visitId},responseType:'blob',timeout:60000
      });
      const url=URL.createObjectURL(data);
      if(view) setPreview({url,name:file.name});
      else {
        const link=document.createElement('a');
        link.href=url;link.download=file.name;link.click();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
      }
    } catch {setError('Không tải được tệp. Vui lòng kiểm tra quyền truy cập và thử lại.');}
    finally {setBusy('');}
  }
  if(!files?.length)return null;
  return <div className="space-y-2 py-2">
    {files.map(file=><div key={file.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <Paperclip size={16}/><span className="min-w-0 flex-1 break-all">{file.name} · {sizeLabel(file.size)}</span>
      {busy===file.id && 'Đang tải…'}
      {file.contentType.startsWith('image/') && <button type="button" disabled={!!busy} className="flex items-center gap-1 text-sky-700" onClick={()=>void open(file,true)}><Eye size={16}/>Xem ảnh</button>}
      <button type="button" disabled={!!busy} className="flex items-center gap-1 text-sky-700" onClick={()=>void open(file,false)}><Download size={16}/>Tải về</button>
    </div>)}
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {preview && <PortalDialog title={preview.name} closeLabel="Đóng ảnh" onClose={()=>setPreview(undefined)}>
      <img className="mx-auto max-h-[70vh] max-w-full object-contain" src={preview.url} alt={preview.name}/>
    </PortalDialog>}
  </div>;
}
