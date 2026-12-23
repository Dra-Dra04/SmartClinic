import { request } from './client';

export interface ClinicalService {
  id:number;
  code:string;
  name:string;
  serviceType:string;
  departmentName:string;
  price:number|null;
}
export const loadCatalog = () => Promise.all([
  request<ClinicalService[]>('/api/clinical-services'),
  request<Record<string,string>>('/api/clinical-services/types'),
]);
