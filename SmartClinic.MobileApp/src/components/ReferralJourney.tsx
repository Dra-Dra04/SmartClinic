import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { request } from '../api/client';

interface Journey {
  stage:string; reported:number; nextId?:string; instruction?: string;
  steps: { id: string; service: string; department: string; room?: string; assigneeName?: string; status: string }[];
}
const labels: Record<string, string> = {
  Pending: 'Chờ khoa nhận phiếu', Accepted: 'Đã nhận phiếu', Performed: 'Đã thực hiện · chờ kết quả', Reported: 'Đã trả kết quả',
};
export function ReferralJourney({ visitId, token }: { visitId: string; token: string }) {
  const [journey, setJourney] = useState<Journey>();
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const data = await request<Journey>('/api/clinic/referrals/visits/' + visitId, {}, token);
        if (live) { setJourney(data); setError(''); }
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : 'Không tải được lộ trình khám.');
      } finally {
        if (live) timer = setTimeout(refresh, 8000);
      }
    }
    void refresh();
    return () => { live = false; clearTimeout(timer); };
  }, [visitId, token]);
  if (error) return <Text accessibilityRole="alert">Không cập nhật được lộ trình. Hãy xác nhận phòng với nhân viên trước khi di chuyển.</Text>;
  if (!journey) return <Text>Đang cập nhật lộ trình…</Text>;
  return <View style={{gap: 8}}>
    <Text accessibilityLiveRegion="polite" style={{fontWeight:'700', color:'#075985'}}>{journey?.stage}{!!journey?.steps.length && ' · Kết quả '+journey.reported+'/'+journey.steps.length}</Text>
    {!!journey.nextId && <Text>Chỉ đến phòng của bước hiện tại.</Text>}
    {!!journey?.instruction && <Text style={{color: '#075985'}}>{journey.instruction}</Text>}
    {journey?.steps.map((step, i) => <View key={step.id} style={{padding:8,borderRadius:8,backgroundColor:step.id===journey.nextId?'#e0f2fe':'#f8fafc'}}>
      {step.id===journey.nextId && <Text style={{fontWeight:'700',color:'#0369a1'}}>Bước hiện tại</Text>}
      <Text>{i + 1}. {step.service} · {step.department}{step.room && ' · phòng ' + step.room}</Text>
      <Text>{labels[step.status]}{step.assigneeName && ' · BS. ' + step.assigneeName}</Text>
    </View>)}
  </View>;
}
