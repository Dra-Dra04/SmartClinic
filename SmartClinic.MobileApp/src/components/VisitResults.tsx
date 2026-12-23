import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, SafeAreaView, Text, TouchableOpacity, View, StyleSheet } from 'react-native';
import * as FS from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { API_URL, downloadToken, request } from '../api/client';

export const tabs = ['Lịch hẹn', 'Đang khám', 'Lịch sử khám'];
export function visitTab(status: string) {
  if (status === 'Completed') return 2;
  return ['CheckedIn','InProgress','AwaitingCLS','WaitingReturn','Resumed'].includes(status) ? 1 : 0;
}

interface Attachment { id:string; name:string; contentType:string; size:number }
interface VisitResults {
  records: Record<string,string>[];
  results: { id:string; service:string; result?:string; files:Attachment[] }[];
}

function ResultFile({file,token}:{file:Attachment;token:string}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const [preview,setPreview]=useState('');
  useEffect(()=>()=>{if(preview) void FS.deleteAsync(preview,{idempotent:true}).catch(()=>{});},[preview]);
  async function open(view:boolean) {
    setBusy(true);
    setError(false);
    const uri=FS.cacheDirectory+'result-'+file.id+'-'+Date.now()+'.'+file.name.split('.').pop()?.toLowerCase();
    let keep=false;
    try {
      if (!FS.cacheDirectory) throw new Error();
      const key=await downloadToken(token);
      const response=await FS.downloadAsync(API_URL+'/api/clinic/referrals/files/'+file.id,uri,
        {headers:{Authorization:'Bearer '+key}});
      if(response.status!==200) throw new Error();
      if(view) {
        keep=true;
        setPreview(uri);
      } else {
        if(!await Sharing.isAvailableAsync()) throw new Error();
        await Sharing.shareAsync(uri,{mimeType:file.contentType,dialogTitle:file.name});
      }
    } catch { setError(true); }
    finally {
      if(!keep) await FS.deleteAsync(uri,{idempotent:true}).catch(()=>{});
      setBusy(false);
    }
  }
  return <View style={s.file}>
    <Text>{file.name} · {Math.ceil(file.size/1024)} KB</Text>
    <View style={{flexDirection:'row',gap:18}}>
      {file.contentType.startsWith('image/') && <TouchableOpacity disabled={busy} onPress={()=>open(true)}><Text style={s.link}>Xem ảnh</Text></TouchableOpacity>}
      <TouchableOpacity disabled={busy} onPress={()=>open(false)}><Text style={s.link}>Mở / Lưu tệp</Text></TouchableOpacity>
      {busy && <ActivityIndicator/>}
    </View>
    {error && <Text style={s.error}>Không mở được tệp. Vui lòng thử lại.</Text>}
    {!!preview && <Modal visible onRequestClose={()=>setPreview('')}>
      <SafeAreaView style={{flex:1}}>
        <TouchableOpacity style={{padding:16}} onPress={()=>setPreview('')}><Text style={s.link}>Đóng ảnh</Text></TouchableOpacity>
        <Image source={{uri:preview}} resizeMode="contain" style={{flex:1}} onError={()=>{setPreview('');setError(true);}}/>
      </SafeAreaView>
    </Modal>}
  </View>;
}

export function PatientResults({id,token}:{id:string;token:string}) {
  const [data,setData]=useState<VisitResults>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  async function toggle() {
    if(data) return setData(undefined);
    setBusy(true);
    setError(false);
    try { setData(await request<VisitResults>('/api/clinic/appointments/'+id+'/results',{},token)); }
    catch { setError(true); }
    finally { setBusy(false); }
  }
  return <View style={{gap:10}}>
    <TouchableOpacity disabled={busy} onPress={toggle} style={s.button}>
      <Text style={{color:'white',fontWeight:'700'}}>{busy?'Đang tải…':data?'Thu gọn kết quả':'Xem kết quả khám'}</Text>
    </TouchableOpacity>
    {error && <Text style={s.error}>Không tải được kết quả. Vui lòng thử lại.</Text>}
    {data && <>
      {data.records.map((record,i)=><View key={i} style={{gap:8}}>
        <Text style={s.title}>Kết quả khám bệnh</Text>
        {Object.entries(record).map(([label,value])=><Text key={label} style={{lineHeight:21}}>
          <Text style={{fontWeight:'600'}}>{label}: </Text>{value}
        </Text>)}
      </View>)}
      {data.results.length>0 && <Text style={s.title}>Kết quả cận lâm sàng ({data.results.length})</Text>}
      {data.results.map(r=><View key={r.id} style={s.report}>
        <Text style={{fontWeight:'700'}}>{r.service}</Text>
        {!!r.result && <Text style={{lineHeight:21}}>{r.result}</Text>}
        {r.files.map(file=><ResultFile key={file.id} file={file} token={token}/>)}
      </View>)}
      {!data.records.length && !data.results.length && <Text>Chưa có dữ liệu kết quả cho lần khám này.</Text>}
    </>}
  </View>;
}
const s=StyleSheet.create({
  button:{backgroundColor:'#0084c7',borderRadius:12,padding:12,alignItems:'center'},
  title:{fontSize:16,fontWeight:'700',color:'#075985',marginTop:6},
  report:{backgroundColor:'#f0f9ff',borderRadius:12,padding:12,gap:8},
  file:{backgroundColor:'white',borderRadius:10,padding:10,gap:6},
  link:{color:'#0072bc',fontWeight:'700',paddingVertical:8},
  error:{color:'#b91c1c'}
});
