import { SessionTextInput as TextInput } from '../components/SessionTextInput';
import { loadDoctors, type ClinicDoctor } from '../api/clinic';
import React, { useEffect, useState } from 'react';
import {
  ScrollView,
  View,
  Text,
  
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme/colors';
import { loadCatalog, type ClinicalService } from '../api/clinicalServices';
import { useMobileApp } from '../context/MobileAppContext';

export const PricingScreen: React.FC = () => {
  const { requestStartBooking } = useMobileApp();
  const [search, setSearch] = useState('');

  const [doctors, setDoctors] = useState<ClinicDoctor[]>();
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let live = true;
    loadDoctors().then(rows => { if (live) setDoctors(rows); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [revision]);
  const fees = doctors?.filter(d => (d.fullName+' '+(d.departmentName ?? '')).toLowerCase().includes(search.trim().toLowerCase()));
  const [services,setServices] = useState<ClinicalService[]>();
  const [types,setTypes] = useState<Record<string,string>>({});
  const [serviceTab,setServiceTab] = useState(false);
  const [category,setCategory] = useState('');
  const [catalogError,setCatalogError] = useState(false);
  useEffect(()=>{
    if(!serviceTab) return;
    let live = true;
    setServices(undefined); setCatalogError(false);
    loadCatalog().then(([items,groups])=>{ if(live){setServices(items); setTypes(groups);} })
      .catch(()=>{if(live)setCatalogError(true);});
    return ()=>{live=false;};
  },[revision,serviceTab]);
  const filtered = services?.filter(s=>(!category||s.serviceType===category) &&
    [s.name,s.code,s.departmentName].some(v=>v.toLowerCase().includes(search.trim().toLowerCase())));

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      <View style={styles.headerBanner}>
        <Text style={styles.headerTag}>CÔNG KHAI VIỆN PHÍ</Text>
        <Text style={styles.headerTitle}>Bảng giá phòng khám</Text>
        <Text style={styles.headerSub}>
          Tra cứu phí khám và đơn giá dịch vụ hiện hành.
        </Text>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color={COLORS.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Tìm bác sĩ, khoa hoặc dịch vụ"
            placeholderTextColor={COLORS.textMuted}
            value={search}
            onChangeText={setSearch}
          />
        </View>
      </View>

      <View style={styles.listWrap}>
        <View style={styles.topRow}>
          {['Giá khám bác sĩ','Giá dịch vụ'].map((label,i)=><TouchableOpacity key={label}
            accessibilityState={{selected:serviceTab===!!i}} style={[styles.tab,serviceTab===!!i?styles.bookSmallBtn:styles.priceBoxService]}
            onPress={()=>{setServiceTab(!!i);setSearch('');}}>
            <Text style={serviceTab===!!i?styles.bookSmallBtnText:styles.serviceVal}>{label}</Text>
          </TouchableOpacity>)}
        </View>
        <TouchableOpacity style={{paddingVertical:12}} onPress={()=>{setFailed(false);setDoctors(undefined);setRevision(x=>x+1);}}>
          <Text style={styles.serviceVal}>Tải lại bảng giá</Text>
        </TouchableOpacity>
        {!serviceTab && <>
        {failed ? <Text>Không tải được giá khám. Vui lòng thử lại.</Text> : !fees ? <Text>Đang tải…</Text> :
          !fees.length ? <Text>Không có bác sĩ phù hợp.</Text> : fees.map(d =>
            <View key={d.id} style={styles.card}>
              <Text style={styles.srvName}>{d.title} {d.fullName}</Text>
              <Text>{d.departmentName}</Text>
              <View style={styles.bottomRow}>
                <Text style={styles.serviceVal}>{d.consultationFee.toLocaleString('vi-VN')} đ</Text>
                {d.acceptingBookings ? <TouchableOpacity style={styles.bookSmallBtn} onPress={() => requestStartBooking({
                  id:d.id,fullName:d.fullName,title:d.title??'',specialtyId:String(d.departmentId),specialtyName:d.departmentName,
                  roomNumber:'',experienceYears:0,rating:0,reviewCount:0,avatarUrl:'',bio:d.bio??'',availableDays:[]
                })}><Text style={styles.bookSmallBtnText}>Đặt lịch →</Text></TouchableOpacity> : <Text>Tạm ngừng</Text>}
              </View>
            </View>)}
        </>}
        {serviceTab && <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8,paddingBottom:12}}>
            {Object.entries({'':'Tất cả',...types}).map(([key,label])=>
              <TouchableOpacity key={key} style={category===key?styles.bookSmallBtn:styles.priceBoxService} onPress={()=>setCategory(key)}>
                <Text style={category===key?styles.bookSmallBtnText:styles.serviceVal}>{label}</Text>
              </TouchableOpacity>)}
          </ScrollView>
          {catalogError?<Text>Không tải được dịch vụ. Vui lòng thử lại.</Text>:!filtered?<Text>Đang tải…</Text>:
            !filtered.length?<Text>Không có dịch vụ phù hợp.</Text>:filtered.map(s=>
              <View key={s.id} style={styles.card}>
                <View style={styles.topRow}><Text style={styles.codeBadge}>{s.code}</Text><Text style={styles.catBadge}>{types[s.serviceType]}</Text></View>
                <Text style={styles.srvName}>{s.name}</Text>
                <Text style={styles.priceLabel}>{s.departmentName}</Text>
                <Text style={styles.serviceVal}>{s.price==null?'Chưa cập nhật':s.price===0?'Miễn phí':s.price.toLocaleString('vi-VN')+' ₫'}</Text>
              </View>)}
        </>}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  headerBanner: {
    backgroundColor: COLORS.primary,
    padding: 16,
  },
  headerTag: {
    fontSize: 10,
    fontWeight: '800',
    color: '#fde68a',
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: '900',
    color: COLORS.white,
    marginTop: 2,
  },
  headerSub: {
    fontSize: 11,
    color: '#e0f2fe',
    marginTop: 4,
    marginBottom: 12,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 12,
    color: COLORS.textMain,
  },
  listWrap: {
    padding: 14,
  },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 12,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 3,
    minHeight: 40,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  codeBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.primary,
    backgroundColor: COLORS.primarySoftBg,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 5,
  },
  catBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  srvName: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textMain,
    marginBottom: 10,
  },
  priceBoxService: {
    justifyContent: 'center',
    backgroundColor: COLORS.primarySoftBg,
    padding: 8,
    borderRadius: 8,
  },
  priceLabel: {
    fontSize: 10,
    color: COLORS.textSecondary,
  },
  bhytVal: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.emeraldDark,
    marginTop: 2,
  },
  serviceVal: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.primaryDark,
    marginTop: 2,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  timeText: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  bookSmallBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  bookSmallBtnText: {
    color: COLORS.white,
    fontSize: 11,
    fontWeight: '800',
  },
});
